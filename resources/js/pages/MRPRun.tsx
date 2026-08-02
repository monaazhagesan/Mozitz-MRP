import { useState, useEffect } from "react";
import Layout from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import axios from "axios";
import { Play, FileText, ShoppingCart, AlertTriangle, CheckCircle, Zap, Loader2, TrendingUp, Clock, Layers, Calendar, Hammer, AlertCircle, ExternalLink } from "lucide-react";
import { format, addDays } from "date-fns";
import { useNavigate } from "react-router-dom";
import ForecastingTab from "@/components/mrp/ForecastingTab";
import { explodeBomWithSubAssemblies } from "@/lib/bomExplosion";
import { cn } from "@/lib/utils";

interface AllocationDetail {
  source: "order" | "job";
  reference: string; // order_no or job_number
  linkedTo: string; // customer name, or the assembly the job is building
  status: string;
  qty: number;
}

interface OpenPoDetail {
  po_number: string;
  vendor: string;
  status: string;
  expected_date: string | null;
  ordered: number;
  received: number;
  pending: number;
}

interface MRPItem {
  id: string;
  item_code: string;
  item_name: string;
  item_type: string | null;
  on_hand: number;
  allocated: number;
  available: number; // can be negative
  bom_req: number;
  open_po: number;
  safety_stock: number | null;
  reorder_point: number | null;
  lead_time_days: number | null;
  net_requirement: number;
  shortage_qty: number;
  suggestion: "Sufficient" | "Below Reorder" | "Deficit";
  order_suggestion: { quantity: number; expected_arrival: Date | null } | null;
  flags: string[];
  default_supplier: string | null;
  allocation_details: AllocationDetail[];
  open_po_details: OpenPoDetail[];
}

interface InventoryItem {
  id: string;
  item_code: string;
  item_name: string;
  item_type: string | null;
  quantity_on_hand: number | null;
  allocated_quantity: number | null;
  committed_quantity: number | null;
  available_quantity: number | null;
  expected_from_jobs: number | null;
  reorder_point: number | null;
  safety_stock?: number | null;
  lead_time_days?: number | null;
  default_supplier: string | null;
}

interface Job {
  id: string;
  job_number: string;
  assembly: string;
  product_name: string | null;
  start: number;
  status: string;
}

// Manufacturing Component (MC) is a manufactured type same as Product — both
// carry Sales Order demand and get exploded through their own BOM, same
// convention used across the rest of the app (Orders.tsx, JobCardDialog).
const isManufacturedType = (type: string | null | undefined) => {
  const normalized = (type || "").trim().toLowerCase();
  return normalized === "product" || normalized.includes("manufacturing component");
};


export default function MRPRun() {
  const [mrpItems, setMrpItems] = useState<MRPItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [availabilityDialogItem, setAvailabilityDialogItem] = useState<MRPItem | null>(null);
  const [openPoDialogItem, setOpenPoDialogItem] = useState<MRPItem | null>(null);
  const [lastRunTime, setLastRunTime] = useState<Date | null>(null);
  const { toast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    runMRP();
  }, []);


  const runMRP = async () => {
    setRunning(true);
    try {
      // 1. Fetch all inventory items with new fields
      const invRes = await axios.get("/api/inventory-stock");
      const inventory: InventoryItem[] = (invRes.data?.items || [])
        .map((r: any) => ({
          id: r.id,
          item_code: r.itemCode ?? r.item_code ?? "",
          item_name: r.itemName ?? r.item_name ?? "",
          item_type: r.item_type ?? null,
          quantity_on_hand: Number(r.quantityOnHand ?? r.quantity_on_hand ?? 0),
          allocated_quantity: Number(r.allocatedQuantity ?? r.allocated_quantity ?? 0),
          committed_quantity: Number(r.committedQuantity ?? r.committed_quantity ?? 0),
          available_quantity: Number(r.availableQuantity ?? r.available_quantity ?? 0),
          expected_from_jobs: Number(r.expected_from_jobs ?? 0),
          reorder_point: r.reorderPoint ?? r.reorder_point ?? null,
          safety_stock: r.safety_stock ?? r.safetyStock ?? null,
          lead_time_days: r.lead_time_days ?? r.leadTimeDays ?? null,
          default_supplier: r.defaultSupplier ?? r.default_supplier ?? null,
        }))
        .sort((a: InventoryItem, b: InventoryItem) => a.item_code.localeCompare(b.item_code));

      if (!inventory || inventory.length === 0) {
        setMrpItems([]);
        setLastRunTime(new Date());
        setRunning(false);
        setLoading(false);
        return;
      }

      const onHandByItem = new Map<string, number>();
      const expectedFromJobsByItem = new Map<string, number>();
      inventory.forEach((item) => {
        onHandByItem.set(item.item_code, item.quantity_on_hand || 0);
        expectedFromJobsByItem.set(item.item_code, item.expected_from_jobs || 0);
      });

      // 2. Open (non-terminal) Jobs — from the API, not localStorage, so this
      // reflects real production state instead of a stale local cache.
      const jobsRes = await axios.get("/api/jobs");
      const allJobs: Job[] = (jobsRes.data?.data ?? jobsRes.data ?? []).map((j: any) => ({
        id: j.id,
        job_number: j.job_number,
        assembly: j.assembly,
        product_name: j.product_name ?? null,
        start: Number(j.start || 0),
        status: j.status,
      }));
      const TERMINAL_JOB_STATUSES = ["Completed", "Closed", "Cancelled", "Ready for Dispatch"];
      const openJobs = allJobs.filter((job) => !TERMINAL_JOB_STATUSES.includes(job.status));
      const jobByNumber = new Map(allJobs.map((j) => [j.job_number, j]));

      // 3. Open Sales Orders' manufactured (Product / MC) line items — this is
      // the actual demand driving what needs to be built and, from there,
      // exploded into Manufacturing Component / Raw Material requirements.
      // "Allocated" for a manufactured item is this confirmed order demand,
      // not job-component reservations (a Product isn't a job's component,
      // it's the job's output).
      const ordersRes = await axios.get("/api/orders");
      const allOrders = ordersRes.data?.data ?? ordersRes.data ?? [];
      const openOrders = allOrders.filter((o: any) => o.status !== "Cancelled");

      const orderDemandByItem = new Map<string, { qty: number; lines: AllocationDetail[] }>();
      openOrders.forEach((order: any) => {
        (Array.isArray(order.items) ? order.items : [])
          .filter((line: any) => isManufacturedType(line.item_type))
          .forEach((line: any) => {
            const qty = Number(line.quantity || 0);
            if (!line.item_code || qty <= 0) return;
            const entry = orderDemandByItem.get(line.item_code) || { qty: 0, lines: [] };
            entry.qty += qty;
            entry.lines.push({
              source: "order",
              reference: order.order_no,
              linkedTo: order.customer || "-",
              status: order.status,
              qty,
            });
            orderDemandByItem.set(line.item_code, entry);
          });
      });

      // 4. Explode every manufactured item's still-outstanding order demand
      // (net of on-hand + what's already being built) down through its own
      // BOM — Product -> MC -> Raw Material/Consumable, however many levels
      // deep — accumulating the real gross requirement for every component
      // that appears anywhere in that tree, not just the direct one level.
      const explodedReqByComponent = new Map<string, number>();
      for (const [itemCode, demand] of orderDemandByItem.entries()) {
        const onHand = onHandByItem.get(itemCode) || 0;
        const expectedFromJobs = expectedFromJobsByItem.get(itemCode) || 0;
        const shortage = Math.max(0, demand.qty - onHand - expectedFromJobs);
        if (shortage <= 0) continue;

        try {
          const exploded = await explodeBomWithSubAssemblies(itemCode);
          exploded.forEach((row) => {
            const required = row.quantityPerUnit * shortage;
            explodedReqByComponent.set(
              row.component,
              (explodedReqByComponent.get(row.component) || 0) + required
            );
          });
        } catch {
          // No resolvable BOM for this item — nothing further to explode.
        }
      }

      // 5. Job-component allocations — still the right allocation source for
      // Manufacturing Components/Raw Materials/Consumables (they're what a
      // Job actually reserves and consumes), just no longer used for the
      // manufactured items themselves (step 3 covers those).
      const activeJobNumbers = [...new Set(openJobs.map((j) => j.job_number).filter(Boolean))];
      const jobAllocationsByItem = new Map<string, AllocationDetail[]>();

      if (activeJobNumbers.length > 0) {
        try {
          const allocRes = await axios.post("/api/job-allocations/active", {
            job_numbers: activeJobNumbers,
          });
          const rows = allocRes.data?.data || [];
          rows.forEach((r: any) => {
            const qty = Number(r.allocated_quantity || 0);
            if (qty <= 0 || !r.item_code) return;
            const job = jobByNumber.get(r.job_number);
            const list = jobAllocationsByItem.get(r.item_code) || [];
            list.push({
              source: "job",
              reference: r.job_number,
              linkedTo: job ? `Building ${job.assembly}${job.product_name ? ` (${job.product_name})` : ""}` : "-",
              status: r.status || "allocated",
              qty,
            });
            jobAllocationsByItem.set(r.item_code, list);
          });
        } catch (e) {
          console.error("Failed to load job allocations:", e);
        }
      }

      // 6. Open Purchase Orders (not received/completed) — kept per-line so
      // the Open PO drill-down can show exactly which POs and vendors are
      // covering a shortage, not just a summed quantity.
      const openPoDetailsByItem = new Map<string, OpenPoDetail[]>();
      try {
        const poRes = await axios.get("/api/purchase-orders");
        const allPOs = Array.isArray(poRes.data) ? poRes.data : poRes.data?.data || [];
        const openStatuses = new Set(["Approved", "Partial"]);

        allPOs
          .filter((po: any) => openStatuses.has(po.status))
          .forEach((po: any) => {
            (po.lines || []).forEach((line: any) => {
              const ordered = Number(line.quantity || 0);
              const received = Number(line.received_qty || 0);
              const pending = Math.max(0, ordered - received);
              if (pending <= 0 || !line.item_code) return;

              const list = openPoDetailsByItem.get(line.item_code) || [];
              list.push({
                po_number: po.po_number,
                vendor: po.vendor || "-",
                status: po.status,
                expected_date: po.expected_date || null,
                ordered,
                received,
                pending,
              });
              openPoDetailsByItem.set(line.item_code, list);
            });
          });
      } catch (e) {
        console.error("Failed to load purchase orders:", e);
      }

      // 7. Process each inventory item per MRP spec
      const today = new Date();
      const processedItems: MRPItem[] = inventory.map((item: InventoryItem) => {
        const onHand = Math.round(item.quantity_on_hand || 0);
        const manufactured = isManufacturedType(item.item_type);
        const orderDemand = orderDemandByItem.get(item.item_code);

        // Manufactured items (Product/MC): Allocated = confirmed Sales Order
        // demand. Everything else (Raw Material/Consumable/purchased
        // Component): Allocated = what open Jobs have actually reserved.
        const allocated = manufactured
          ? Math.round(orderDemand?.qty || 0)
          : Math.round((jobAllocationsByItem.get(item.item_code) || []).reduce((s, a) => s + a.qty, 0));

        const allocationDetails = manufactured
          ? orderDemand?.lines || []
          : jobAllocationsByItem.get(item.item_code) || [];

        const openPoDetails = openPoDetailsByItem.get(item.item_code) || [];
        const openPo = Math.round(openPoDetails.reduce((s, p) => s + p.pending, 0));

        const reorderPoint = item.reorder_point != null ? Math.round(item.reorder_point) : null;
        const safetyStockRaw = (item as any).safety_stock;
        const safetyStock = safetyStockRaw != null ? Math.round(safetyStockRaw) : null;
        const leadTimeRaw = (item as any).lead_time_days;
        const leadTimeDays = leadTimeRaw != null && leadTimeRaw > 0 ? Math.round(leadTimeRaw) : null;
        const expectedFromJobs = Math.round(item.expected_from_jobs || 0);

        // BOM Req: for a manufactured item itself this is 0 (its own row
        // isn't a "component" of anything at this level); for everything
        // else it's the order-driven exploded requirement from step 4.
        const bomReq = manufactured ? 0 : Math.round(explodedReqByComponent.get(item.item_code) || 0);

        // 1. AVAILABLE (can be negative)
        const available = onHand - allocated;

        // 2. NET_REQUIREMENT — compares gross requirement against raw On
        // Hand (not Available) plus incoming supply, so Allocated stock
        // already on hand isn't double-counted; matches the Inventory
        // module's MRP Planner formula.
        const safetyForCalc = safetyStock ?? 0;
        const netRequirement = Math.max(
          0,
          bomReq + safetyForCalc - (onHand + openPo + expectedFromJobs)
        );

        // 3. SHORTAGE_QTY
        const shortageQty = available;

        // 4. SUGGESTION (priority: Deficit > Below Reorder > Sufficient).
        // Over-allocated (available < 0, e.g. order demand exceeds on-hand
        // for a Product) and a genuine unmet requirement (netRequirement > 0,
        // e.g. zero stock against BOM Req) are both real deficits.
        let suggestion: "Sufficient" | "Below Reorder" | "Deficit" = "Sufficient";
        if (available < 0 || netRequirement > 0) {
          suggestion = "Deficit";
        } else if (reorderPoint != null && onHand < reorderPoint) {
          suggestion = "Below Reorder";
        }

        // 5. ORDER_SUGGESTION
        let orderSuggestion: { quantity: number; expected_arrival: Date | null } | null = null;
        if (netRequirement > 0) {
          orderSuggestion = {
            quantity: netRequirement,
            expected_arrival: leadTimeDays ? addDays(today, leadTimeDays) : null,
          };
        }

        // VALIDATION FLAGS
        const flags: string[] = [];
        if (!item.item_code || !item.item_name) flags.push("Incomplete Record");
        if (allocated > onHand) flags.push("Over-allocated");
        if (openPo > 0 && leadTimeDays == null) flags.push("Lead time missing, cannot estimate arrival");

        return {
          id: item.id,
          item_code: item.item_code,
          item_name: item.item_name,
          item_type: item.item_type,
          on_hand: onHand,
          allocated: allocated,
          available: available,
          bom_req: bomReq,
          open_po: openPo,
          safety_stock: safetyStock,
          reorder_point: reorderPoint,
          lead_time_days: leadTimeDays,
          net_requirement: netRequirement,
          shortage_qty: shortageQty,
          suggestion,
          order_suggestion: orderSuggestion,
          flags,
          default_supplier: item.default_supplier,
          allocation_details: allocationDetails,
          open_po_details: openPoDetails,
        };
      });

      // Sort: Deficit > Below Reorder > Sufficient; then item_code
      const suggestionRank: Record<string, number> = { Deficit: 0, "Below Reorder": 1, Sufficient: 2 };
      processedItems.sort((a, b) => {
        const r = suggestionRank[a.suggestion] - suggestionRank[b.suggestion];
        if (r !== 0) return r;
        return a.item_code.localeCompare(b.item_code);
      });

      setMrpItems(processedItems);
      setLastRunTime(new Date());
    } catch (error: any) {
      toast({
        title: "MRP Run Failed",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setRunning(false);
      setLoading(false);
    }
  };

  const toggleItemSelection = (id: string) => {
    setSelectedItems((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const selectAllShortage = () => {
    const shortageIds = mrpItems
      .filter((item) => item.suggestion !== "Sufficient")
      .map((item) => item.id);
    setSelectedItems(shortageIds);
  };

  const createRFQFromSelected = () => {
    if (selectedItems.length === 0) {
      toast({
        title: "No Items Selected",
        description: "Please select items to create RFQ",
        variant: "destructive",
      });
      return;
    }
    
    const selectedMrpItems = mrpItems.filter((item) => selectedItems.includes(item.id));
    const itemParams = selectedMrpItems.map(item => `${item.item_code}:${item.net_requirement || item.reorder_point}`).join(",");
    
    navigate(`/purchase/rfq-management?items=${itemParams}`);
  };

  const processSelected = async () => {
    if (selectedItems.length === 0) {
      toast({
        title: "No Items Selected",
        description: "Please select shortage items to process",
        variant: "destructive",
      });
      return;
    }

    setProcessing(true);
    try {
      const selectedMrpItems = mrpItems.filter((item) => selectedItems.includes(item.id));
      
      // Group items by default supplier
      const vendorItemsMap = new Map<string, MRPItem[]>();
      const noVendorItems: MRPItem[] = [];

      selectedMrpItems.forEach((item) => {
        if (item.default_supplier) {
          const existing = vendorItemsMap.get(item.default_supplier) || [];
          existing.push(item);
          vendorItemsMap.set(item.default_supplier, existing);
        } else {
          noVendorItems.push(item);
        }
      });

      // Fetch vendor details
      const vendorNames = Array.from(vendorItemsMap.keys());
      let vendorDetailsMap = new Map<string, { email: string | null; contact: string | null }>();

      const vendorsRes = await axios.get("/api/vendors");
      (vendorsRes.data || []).forEach((v: any) => {
        if (vendorNames.includes(v.vendor_name)) {
          vendorDetailsMap.set(v.vendor_name, { email: v.email, contact: v.contact_person });
        }
      });

      let createdRfqCount = 0;

      // Create RFQs grouped by vendor
      for (const [vendorName, items] of vendorItemsMap.entries()) {
        const rfqNumber = `RFQ-MRP-${Date.now()}-${createdRfqCount + 1}`;
        const vendorDetails = vendorDetailsMap.get(vendorName) || { email: null, contact: null };

        await axios.post("/api/rfqs", {
          rfq_number: rfqNumber,
          title: `MRP Auto-Generated RFQ for ${vendorName}`,
          status: "sent",
          payment_terms: "Net 30",
          notes: `[AUTO-GENERATED] Created from MRP Run for ${items.length} item(s). Lead time considered.`,
          items: items.map((item) => ({
            item_code: item.item_code,
            item_name: item.item_name,
            description: item.bom_req > 0 ? `BOM requirement: ${item.bom_req}` : "",
            quantity: item.net_requirement > 0 ? item.net_requirement : (item.reorder_point ?? 1),
            required_date: addDays(new Date(), item.lead_time_days ?? 7).toISOString().split("T")[0],
          })),
          vendors: [
            {
              vendor_name: vendorName,
              vendor_email: vendorDetails.email,
              vendor_contact: vendorDetails.contact,
              status: "sent",
            },
          ],
        });

        createdRfqCount++;
      }

      // Handle items without a matched vendor
      if (noVendorItems.length > 0) {
        const rfqNumber = `RFQ-MRP-${Date.now()}-PENDING`;

        await axios.post("/api/rfqs", {
          rfq_number: rfqNumber,
          title: `MRP Auto-Generated RFQ (Vendor Required)`,
          status: "draft",
          payment_terms: "Net 30",
          notes: `[AUTO-GENERATED] Created from MRP Run. Items require vendor assignment.`,
          items: noVendorItems.map((item) => ({
            item_code: item.item_code,
            item_name: item.item_name,
            description: item.bom_req > 0 ? `BOM requirement: ${item.bom_req}` : "",
            quantity: item.net_requirement > 0 ? item.net_requirement : (item.reorder_point ?? 1),
            required_date: addDays(new Date(), item.lead_time_days ?? 7).toISOString().split("T")[0],
          })),
          vendors: [],
        });

        createdRfqCount++;
      }

      toast({
        title: "RFQs Created Successfully",
        description: `Created ${createdRfqCount} RFQ(s) for ${selectedItems.length} item(s).`,
      });

      setSelectedItems([]);
      runMRP();
    } catch (error: any) {
      toast({
        title: "Processing Failed",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setProcessing(false);
    }
  };

  const getSuggestionBadge = (item: MRPItem) => {
    if (item.suggestion === "Sufficient") {
      return (
        <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">
          <CheckCircle className="h-3 w-3 mr-1" />
          Sufficient
        </Badge>
      );
    }
    if (item.suggestion === "Below Reorder") {
      return (
        <Badge variant="secondary" className="bg-orange-50 text-orange-700 border-orange-200">
          <Clock className="h-3 w-3 mr-1" />
          Below Reorder
        </Badge>
      );
    }
    // Deficit
    return (
      <Badge variant="secondary" className="bg-red-50 text-red-700 border-red-200">
        <AlertCircle className="h-3 w-3 mr-1" />
        Deficit
      </Badge>
    );
  };

  const totalItems = mrpItems.length;
  const sufficientCount = mrpItems.filter((i) => i.suggestion === "Sufficient").length;
  const deficitCount = mrpItems.filter((i) => i.suggestion === "Deficit").length;
  const reorderCount = mrpItems.filter((i) => i.suggestion === "Below Reorder").length;
  const flaggedCount = mrpItems.filter((i) => i.flags.length > 0).length;
  const totalNetRequirement = mrpItems.reduce((sum, i) => sum + i.net_requirement, 0);

  return (
    <Layout>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">Material Requirements Planning</h1>
            <p className="text-muted-foreground mt-1">
              BOM explosion, inventory analysis, lead time planning, and procurement suggestions
            </p>
          </div>
          <div className="flex items-center gap-3">
            {lastRunTime && (
              <span className="text-sm text-muted-foreground">
                Last run: {format(lastRunTime, "PPp")}
              </span>
            )}
            <Button onClick={runMRP} disabled={running} size="lg">
              <Play className="mr-2 h-4 w-4" />
              {running ? "Running MRP..." : "Run MRP"}
            </Button>
          </div>
        </div>

        {/* Tabs */}
        <Tabs defaultValue="planning" className="space-y-6">
          <TabsList>
            <TabsTrigger value="planning" className="flex items-center gap-2">
              <Layers className="h-4 w-4" />
              Planning
            </TabsTrigger>
            <TabsTrigger value="forecasting" className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4" />
              Forecasting
            </TabsTrigger>
          </TabsList>

          <TabsContent value="planning" className="space-y-6">
            {/* Summary Cards */}
            <div className="grid grid-cols-6 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Total Items
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{totalItems}</div>
                  <p className="text-xs text-muted-foreground">In inventory</p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Sufficient
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-green-600">{sufficientCount}</div>
                  <p className="text-xs text-muted-foreground">No action needed</p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Deficit
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-red-600">{deficitCount}</div>
                  <p className="text-xs text-muted-foreground">Over-allocated</p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Flagged
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-yellow-600">{flaggedCount}</div>
                  <p className="text-xs text-muted-foreground">With validation flags</p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Below Reorder
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-orange-600">{reorderCount}</div>
                  <p className="text-xs text-muted-foreground">Need replenishment</p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Net Requirement
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-blue-600">{totalNetRequirement}</div>
                  <p className="text-xs text-muted-foreground">Units to procure</p>
                </CardContent>
              </Card>
            </div>

            {/* Actions Bar */}
            {mrpItems.length > 0 && (
              <div className="flex items-center justify-between bg-muted/50 rounded-lg p-3">
                <div className="flex items-center gap-3">
                  <Button variant="outline" size="sm" onClick={selectAllShortage}>
                    Select All Shortage Items
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setSelectedItems([])}>
                    Clear Selection
                  </Button>
                  <span className="text-sm text-muted-foreground">
                    {selectedItems.length} items selected
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={createRFQFromSelected}
                    disabled={selectedItems.length === 0}
                  >
                    <FileText className="mr-2 h-4 w-4" />
                    Create RFQ (Manual)
                  </Button>
                  <Button
                    variant="default"
                    size="sm"
                    onClick={processSelected}
                    disabled={selectedItems.length === 0 || processing}
                  >
                    {processing ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Zap className="mr-2 h-4 w-4" />
                    )}
                    {processing ? "Processing..." : "Process Selected"}
                  </Button>
                </div>
              </div>
            )}

            {/* MRP Results Table */}
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">Select</TableHead>
                    <TableHead>Item Code</TableHead>
                    <TableHead>Item Name</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">On Hand</TableHead>
                    <TableHead className="text-right">Allocated</TableHead>
                    <TableHead className="text-right">
                      <Tooltip>
                        <TooltipTrigger className="cursor-help underline decoration-dotted">
                          Available
                        </TooltipTrigger>
                        <TooltipContent>On Hand − Allocated (can be negative)</TooltipContent>
                      </Tooltip>
                    </TableHead>
                    <TableHead className="text-right">
                      <Tooltip>
                        <TooltipTrigger className="cursor-help underline decoration-dotted">
                          BOM Req
                        </TooltipTrigger>
                        <TooltipContent>Required by BOM explosion of open jobs</TooltipContent>
                      </Tooltip>
                    </TableHead>
                    <TableHead className="text-right">Open PO</TableHead>
                    <TableHead className="text-right">Safety</TableHead>
                    <TableHead className="text-right">Reorder Pt</TableHead>
                    <TableHead className="text-right">Lead Time</TableHead>
                    <TableHead className="text-right">
                      <Tooltip>
                        <TooltipTrigger className="cursor-help underline decoration-dotted">
                          Net Req
                        </TooltipTrigger>
                        <TooltipContent>MAX(0, (BOM + Safety) − (Available + Open PO))</TooltipContent>
                      </Tooltip>
                    </TableHead>
                    <TableHead>Order Suggestion</TableHead>
                    <TableHead>Suggestion</TableHead>
                    <TableHead>Flags</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={15} className="text-center py-8">
                        <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" />
                        Running MRP analysis...
                      </TableCell>
                    </TableRow>
                  ) : mrpItems.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={15} className="text-center py-8 text-muted-foreground">
                        No inventory items found. Add items to inventory first.
                      </TableCell>
                    </TableRow>
                  ) : (
                    mrpItems.map((item) => (
                      <TableRow
                        key={item.id}
                        className={
                          item.suggestion === "Deficit"
                            ? "bg-red-50/50"
                            : item.suggestion === "Below Reorder"
                              ? "bg-orange-50/50"
                              : ""
                        }
                      >
                        <TableCell>
                          <Checkbox
                            checked={selectedItems.includes(item.id)}
                            onCheckedChange={() => toggleItemSelection(item.id)}
                            disabled={item.suggestion === "Sufficient"}
                          />
                        </TableCell>
                        <TableCell className="font-medium">{item.item_code}</TableCell>
                        <TableCell>{item.item_name}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-xs">
                            {item.item_type || "N/A"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">{item.on_hand}</TableCell>
                        <TableCell className="text-right">
                          {item.allocated > 0 ? (
                            <span className="text-amber-600 font-medium">{item.allocated}</span>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          <button
                            type="button"
                            className={cn(
                              "underline decoration-dotted underline-offset-2 hover:text-primary",
                              item.available < 0 && "text-red-600"
                            )}
                            onClick={() => setAvailabilityDialogItem(item)}
                          >
                            {item.available}
                          </button>
                        </TableCell>
                        <TableCell className="text-right">
                          {item.bom_req > 0 ? (
                            <span className="text-purple-600 font-medium">{item.bom_req}</span>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {item.open_po > 0 ? (
                            <button
                              type="button"
                              className="text-blue-600 underline decoration-dotted underline-offset-2 hover:text-primary"
                              onClick={() => setOpenPoDialogItem(item)}
                            >
                              {item.open_po}
                            </button>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {item.safety_stock != null ? item.safety_stock : <span className="text-muted-foreground">-</span>}
                        </TableCell>
                        <TableCell className="text-right">
                          {item.reorder_point != null ? item.reorder_point : <span className="text-muted-foreground">-</span>}
                        </TableCell>
                        <TableCell className="text-right">
                          {item.lead_time_days != null ? (
                            <span className="flex items-center justify-end gap-1">
                              <Calendar className="h-3 w-3 text-muted-foreground" />
                              {item.lead_time_days}d
                            </span>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {item.net_requirement > 0 ? (
                            <span className="text-red-600 font-medium flex items-center justify-end gap-1">
                              <AlertTriangle className="h-3 w-3" />
                              {item.net_requirement}
                            </span>
                          ) : (
                            <span className="text-green-600">0</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {item.order_suggestion ? (
                            <div className="text-xs">
                              <div className="font-medium">Order {item.order_suggestion.quantity}</div>
                              {item.order_suggestion.expected_arrival ? (
                                <div className="text-muted-foreground">
                                  Arrives {format(item.order_suggestion.expected_arrival, "MMM d")}
                                </div>
                              ) : (
                                <div className="text-muted-foreground italic">No lead time</div>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </TableCell>
                        <TableCell>{getSuggestionBadge(item)}</TableCell>
                        <TableCell>
                          {item.flags.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {item.flags.map((f, idx) => (
                                <Badge key={idx} variant="outline" className="text-xs bg-yellow-50 text-yellow-700 border-yellow-200">
                                  {f}
                                </Badge>
                              ))}
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </Card>
          </TabsContent>

          <TabsContent value="forecasting">
            <ForecastingTab />
          </TabsContent>
        </Tabs>

        {/* Availability Details — On Hand / Allocated / Available breakdown,
            plus exactly what's allocating this item: confirmed Sales Order
            demand for a Product/MC, or open Job reservations for everything
            else. */}
        <Dialog open={!!availabilityDialogItem} onOpenChange={(open) => !open && setAvailabilityDialogItem(null)}>
          <DialogContent className="max-w-2xl">
            {availabilityDialogItem && (
              <>
                <DialogHeader>
                  <DialogTitle>Availability Details — {availabilityDialogItem.item_code}</DialogTitle>
                  <p className="text-sm text-muted-foreground">{availabilityDialogItem.item_name}</p>
                </DialogHeader>

                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg border p-3">
                    <div className="text-xs text-muted-foreground">On Hand</div>
                    <div className="mt-1 text-2xl font-semibold">{availabilityDialogItem.on_hand}</div>
                  </div>
                  <div className="rounded-lg border p-3">
                    <div className="text-xs text-muted-foreground">Allocated</div>
                    <div className="mt-1 text-2xl font-semibold text-amber-600">{availabilityDialogItem.allocated}</div>
                  </div>
                  <div className="rounded-lg border p-3">
                    <div className="text-xs text-muted-foreground">Available</div>
                    <div className={cn("mt-1 text-2xl font-semibold", availabilityDialogItem.available < 0 && "text-red-600")}>
                      {availabilityDialogItem.available}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">Available = On Hand − Allocated</p>

                <div className="space-y-2">
                  <p className="text-sm font-medium">
                    {isManufacturedType(availabilityDialogItem.item_type)
                      ? "Allocations from confirmed orders"
                      : "Allocations from open Jobs"}
                  </p>
                  {availabilityDialogItem.allocation_details.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nothing is currently allocating this item.</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{isManufacturedType(availabilityDialogItem.item_type) ? "Order" : "Job"}</TableHead>
                          <TableHead>{isManufacturedType(availabilityDialogItem.item_type) ? "Customer" : "Building"}</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="text-right">Qty</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {availabilityDialogItem.allocation_details.map((a, idx) => (
                          <TableRow key={`${a.reference}-${idx}`}>
                            <TableCell className="font-medium">{a.reference}</TableCell>
                            <TableCell>{a.linkedTo}</TableCell>
                            <TableCell>
                              <Badge variant="outline" className="text-xs">{a.status}</Badge>
                            </TableCell>
                            <TableCell className="text-right">{a.qty}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>

        {/* Open PO Details — every open Purchase Order line still covering
            this item's shortage. */}
        <Dialog open={!!openPoDialogItem} onOpenChange={(open) => !open && setOpenPoDialogItem(null)}>
          <DialogContent className="max-w-3xl">
            {openPoDialogItem && (
              <>
                <DialogHeader>
                  <DialogTitle>Open PO Details — {openPoDialogItem.item_code}</DialogTitle>
                  <p className="text-sm text-muted-foreground">{openPoDialogItem.item_name}</p>
                </DialogHeader>

                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg border p-3">
                    <div className="text-xs text-muted-foreground">Open POs</div>
                    <div className="mt-1 text-2xl font-semibold">{openPoDialogItem.open_po_details.length}</div>
                  </div>
                  <div className="rounded-lg border p-3">
                    <div className="text-xs text-muted-foreground">Pending Qty</div>
                    <div className="mt-1 text-2xl font-semibold text-blue-600">{openPoDialogItem.open_po}</div>
                  </div>
                  <div className="rounded-lg border p-3">
                    <div className="text-xs text-muted-foreground">Lead Time</div>
                    <div className="mt-1 text-2xl font-semibold">
                      {openPoDialogItem.lead_time_days != null ? `${openPoDialogItem.lead_time_days}d` : "—"}
                    </div>
                  </div>
                </div>

                {openPoDialogItem.open_po_details.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No open Purchase Orders for this item.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>PO No.</TableHead>
                        <TableHead>Vendor</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Delivery</TableHead>
                        <TableHead className="text-right">Ordered</TableHead>
                        <TableHead className="text-right">Received</TableHead>
                        <TableHead className="text-right">Pending</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {openPoDialogItem.open_po_details.map((po, idx) => (
                        <TableRow key={`${po.po_number}-${idx}`}>
                          <TableCell className="font-medium">{po.po_number}</TableCell>
                          <TableCell>{po.vendor}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-xs">{po.status}</Badge>
                          </TableCell>
                          <TableCell>{po.expected_date || "—"}</TableCell>
                          <TableCell className="text-right">{po.ordered}</TableCell>
                          <TableCell className="text-right">{po.received}</TableCell>
                          <TableCell className="text-right font-medium">{po.pending}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}

                <Button variant="outline" onClick={() => navigate("/purchase/purchase-orders")}>
                  <ExternalLink className="mr-2 h-4 w-4" />
                  Go to Purchase Orders
                </Button>
              </>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
}
