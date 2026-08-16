import { useState, useEffect, useRef } from "react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Search, Check, X, Plus, Trash2, CheckCircle2, CircleAlert } from "lucide-react";
import axios from "axios";
import { explodeBomWithSubAssemblies } from "@/lib/bomExplosion";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";


interface JobCardDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pendingOrders: any[];
  orders: any[];
  nextJobNumber?: string;
  // Pre-fills a new job (item, quantity, sales order, notes) — used by the
  // "Create Rework Job" action (source: "rework", the default when
  // unspecified) and by the Order Status dashboard's "Make" action
  // (source: "make") so either flow can requeue/create a job without
  // re-typing everything.
  initialData?: {
    itemCode: string;
    itemName: string;
    quantity: number;
    salesOrderNum: string;
    notes?: string;
    source?: "rework" | "make";
  } | null;
  onCreateJob: (jobData: any, operations: any[], bomItems: any[], jobSplits: any[], moveQuantities: any) => void;
  generateJobNumber: () => string;
  calculateInProgressJobQty: (orderId: string) => number;
  calculatePendingJobQty: (order: any) => number;
}

export const JobCardDialog = ({
  open,
  onOpenChange,
  pendingOrders,
  orders,
  initialData,
  onCreateJob,
  generateJobNumber,
  calculateInProgressJobQty,
  calculatePendingJobQty,
}: JobCardDialogProps) => {
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [activeTab, setActiveTab] = useState("components");
  // Manual batch number entry is off by default — both the org setting and
  // the user's permission must allow it before the checkbox can be
  // unchecked. Fetched once when the dialog opens rather than threaded
  // through Planning.tsx's props.
  const [manualBatchEntryEnabledOrgWide, setManualBatchEntryEnabledOrgWide] = useState(false);
  const canEnterManualBatch =
    manualBatchEntryEnabledOrgWide && hasPermission("production.enter_manual_batch_number");
  const [jobData, setJobData] = useState({
    orderId: "",
    jobNumber: "",
    salesOrderNum: "",
    customerId: "",
    customerName: "",
    productName: "",
    itemCode: "",
    itemDescription: "",
    uom: "EA",
    quantity: "",
    dueDate: "",
    priority: "Medium",
    notes: "",
    routingAvailable: false,
    jobType: "Standard",
    jobClass: "STANDARD",
    status: "Released",
    firm: false,
    startDate: new Date().toISOString().slice(0, 16),
    completionDate: "",
    mrpNet: "0",
    lotNum: "",
    autoGenerateBatch: true,
    buildSeq: "",
    task: "",
    alternate: "",
  revision: "",
  });

  // loadItemData is async and, since it now walks the full multi-level BOM
  // (many sequential requests), can take long enough for the user to edit
  // Start Qty while it's still in flight. A plain function parameter
  // snapshots jobData.quantity at call time, so if it changes mid-load the
  // "Required" figures would get computed from a stale quantity with
  // nothing left to correct them afterward (the recalc effect below only
  // fires on quantity changes, and by the time this load finishes that
  // change has already happened). This ref always holds the latest value
  // so loadItemData can read it right when it actually needs it.
  const jobQuantityRef = useRef(jobData.quantity);
  useEffect(() => {
    jobQuantityRef.current = jobData.quantity;
  }, [jobData.quantity]);

  useEffect(() => {
    if (!open) return;
    axios
      .get("/api/organization-settings")
      .then((res) => setManualBatchEntryEnabledOrgWide(!!res.data?.job_batch_number_manual_entry_enabled))
      .catch(() => setManualBatchEntryEnabledOrgWide(false));
  }, [open]);

  const [operations, setOperations] = useState<any[]>([]);
  const [bomItems, setBomItems] = useState<any[]>([]);

  const [moveQuantities, setMoveQuantities] = useState<{
    [seq: number]: {
      inQueue: number;
      running: number;
      toMove: number;
      rejected: number;
      scrapped: number;
      completed: number;
    };
  }>({});

  useEffect(() => {
    const qty = parseInt(jobData.quantity) || 0;
    const sequences = operations.length > 0
      ? operations.map((op, idx) => op.sequence || (idx + 1) * 10)
      : [10, 20, 30];

    const initialQuantities: typeof moveQuantities = {};
    sequences.forEach((seq, idx) => {
      initialQuantities[seq] = {
        inQueue: idx === 0 ? qty : 0,
        running: 0,
        toMove: 0,
        rejected: 0,
        scrapped: 0,
        completed: 0,
      };
    });
    setMoveQuantities(initialQuantities);
  }, [jobData.quantity, operations]);

  const handleMoveTransaction = () => {
    const sequences = Object.keys(moveQuantities).map(Number).sort((a, b) => a - b);
    let hasChanges = false;

    const newQuantities = { ...moveQuantities };

    sequences.forEach((seq, idx) => {
      const current = newQuantities[seq];

      if (current.toMove > 0) {
        hasChanges = true;
        if (idx < sequences.length - 1) {
          const nextSeq = sequences[idx + 1];
          newQuantities[nextSeq] = {
            ...newQuantities[nextSeq],
            inQueue: (newQuantities[nextSeq]?.inQueue || 0) + current.toMove,
          };
        } else {
          newQuantities[seq] = {
            ...current,
            completed: (current.completed || 0) + current.toMove,
            toMove: 0,
          };
          return;
        }
        newQuantities[seq] = { ...current, toMove: 0 };
      }
    });

    if (hasChanges) {
      setMoveQuantities(newQuantities);

      if (jobData.status === "Released") {
        setJobData(prev => ({ ...prev, status: "In Progress" }));
      }

      toast({
        title: "Move Transaction Completed",
        description: "Quantities moved successfully.",
      });
    } else {
      toast({
        title: "No Quantities to Move",
        description: "Enter quantities in 'To Move' column first.",
        variant: "destructive",
      });
    }
  };

  const updateMoveQuantity = (seq: number, field: keyof typeof moveQuantities[number], value: number) => {
    setMoveQuantities(prev => ({
      ...prev,
      [seq]: {
        ...prev[seq],
        [field]: value,
      },
    }));
  };

  const [bomQuantities, setBomQuantities] = useState<any[]>([]);
  const [jobSplits, setJobSplits] = useState<any[]>([]);

  // Auto-recalculate Required Quantities when Job Quantity changes
  useEffect(() => {
    if (bomQuantities.length > 0) {
      const jobQty = parseFloat(jobData.quantity) || 0;
      const updatedQuantities = bomQuantities.map((item) => {
        const required = item.perAssembly * jobQty;
        const open = required - item.issued;
        return {
          ...item,
          required: required,
          open: open,
        };
      });
      setBomQuantities(updatedQuantities);
    }
  }, [jobData.quantity]);
  const [filteredOrders, setFilteredOrders] = useState<any[]>([]);

  // Real Sales Orders (from the orders table via /api/orders), used to
  // auto-fetch the Customer when a Sales Order number is entered. Fetched
  // fresh whenever the dialog opens, independent of the `orders`/`pendingOrders`
  // props (which are sourced from a legacy localStorage cache used elsewhere
  // in this component for an unrelated reverse lookup).
  const [salesOrdersList, setSalesOrdersList] = useState<any[]>([]);
  const [salesOrderLookupStatus, setSalesOrderLookupStatus] = useState<"idle" | "found" | "not-found">("idle");

  useEffect(() => {
    if (!open) return;
    axios.get("/api/orders").then((res) => {
      const list = res.data?.data ?? res.data ?? [];
      setSalesOrdersList(Array.isArray(list) ? list : []);
    }).catch(() => setSalesOrdersList([]));
  }, [open]);

  // Applies an Assembly selection (item code + name) and loads its BOM —
  // shared by the item-search combobox and the "Use this item" buttons in
  // the Sales Order product-line picker below.
  const selectAssemblyItem = async (code: string, itemName: string) => {
    if (!code) return;

    setJobData((prev) => ({
      ...prev,
      itemCode: code,
      productName: itemName,
    }));

    try {
      // Fetch every BOM revision for this item (not just Active ones) so a
      // Draft-only BOM can be called out by name instead of the job silently
      // getting created with zero components — a job creation flow that has
      // repeatedly caught users off guard (they only discover the empty
      // Quantities tab after the job already exists).
      const res = await axios.get("/api/bom-headers", {
        params: { item_code: code, limit: 1 },
      });

      const headers = Array.isArray(res.data) ? res.data : res.data?.data || [];
      const activeBom = headers.find((h: any) => h.status === "Active");

      if (activeBom?.id) {
        loadItemData(code, parseFloat(jobData.quantity) || 1);
      } else {
        setBomItems([]);
        setBomQuantities([]);
        setOperations([]);

        toast({
          title: headers.length > 0 ? "BOM Not Active" : "No BOM Found",
          description:
            headers.length > 0
              ? `${code} has a BOM in "${headers[0].status}" status but no Active revision. This job will be created with no components — activate the BOM first if it should carry materials.`
              : `${code} has no BOM defined. This job will be created with no components.`,
          variant: "destructive",
        });
      }
    } catch (err) {
      console.error("BOM check failed", err);
    }
  };

  // Product lines on the looked-up Sales Order, each flagged with whether a
  // Job already exists for that item under this same order number.
  const [salesOrderProductLines, setSalesOrderProductLines] = useState<
    Array<{ item_code: string; item_name: string; quantity: number; hasJob: boolean; existingJobNumber?: string }>
  >([]);

  // Set when "Use this item" is clicked for a line that already has a Job —
  // holds the line so the "Job Already Exists" warning can reference it,
  // instead of silently letting a duplicate Job get created.
  const [duplicateJobLine, setDuplicateJobLine] = useState<
    { item_code: string; item_name: string; existingJobNumber?: string } | null
  >(null);

  // Looks up the Customer for the entered Sales Order, and — since one order
  // can contain several manufactured products — surfaces every Product line
  // so the user can pick which one this Job is for. Deliberately does NOT
  // auto-select Item Code, Quantity, or Due Date; those still require an
  // explicit choice (via "Use this item" below, or the Assembly search).
  const handleSalesOrderLookup = async (rawOrderNo: string) => {
    const orderNo = rawOrderNo.trim();
    if (!orderNo) {
      setSalesOrderLookupStatus("idle");
      setSalesOrderProductLines([]);
      setJobData((prev) => ({ ...prev, customerId: "", customerName: "" }));
      return;
    }

    const order = salesOrdersList.find(
      (o: any) => (o.order_no || "").toLowerCase() === orderNo.toLowerCase()
    );

    if (!order) {
      setSalesOrderLookupStatus("not-found");
      setSalesOrderProductLines([]);
      setJobData((prev) => ({ ...prev, customerId: "", customerName: "" }));
      return;
    }

    setJobData((prev) => ({
      ...prev,
      salesOrderNum: order.order_no || orderNo,
      customerId: order.customer_id ? String(order.customer_id) : "",
      customerName: order.customer || "",
    }));

    setSalesOrderLookupStatus("found");

    // Gather every Product line on the order (fall back to the order's own
    // legacy single-item fields for orders with no order_items relation).
    const items = Array.isArray(order.items) ? order.items : [];
    const productLines = items.filter((i: any) => ["Product", "Manufacturing Component (MC)"].includes(i.item_type));
    const lines = (productLines.length > 0
      ? productLines
      : order.item_code
        ? [{ item_code: order.item_code, item_name: order.item_name, quantity: order.quantity }]
        : []
    ).map((i: any) => ({
      item_code: i.item_code,
      item_name: i.item_name || "",
      quantity: Number(i.quantity) || 0,
    }));

    if (lines.length === 0) {
      setSalesOrderProductLines([]);
      return;
    }

    // Check which of these items already have a Job under this order number.
    try {
      const jobsRes = await axios.get("/api/jobs", {
        params: { sales_order_number: order.order_no || orderNo },
      });
      const existingJobs = jobsRes.data?.data ?? jobsRes.data ?? [];
      const jobNumberByItemCode = new Map<string, string>(
        (Array.isArray(existingJobs) ? existingJobs : []).map((j: any) => [j.assembly, j.jobNumber || j.job_number])
      );

      setSalesOrderProductLines(
        lines.map((line: any) => ({
          ...line,
          hasJob: jobNumberByItemCode.has(line.item_code),
          existingJobNumber: jobNumberByItemCode.get(line.item_code),
        }))
      );
    } catch (err) {
      console.error("Failed to check existing jobs for order:", err);
      setSalesOrderProductLines(lines.map((line: any) => ({ ...line, hasJob: false })));
    }
  };

  const [itemCodeOpen, setItemCodeOpen] = useState(false);
  const [itemSearchQuery, setItemSearchQuery] = useState("");
  const [itemSuggestions, setItemSuggestions] = useState<Array<{
    item_code: string;
    item_name: string;
    description: string | null;
    hasBom: boolean;
  }>>([]);
  const [isSearchingItems, setIsSearchingItems] = useState(false);

  const [loadingOps, setLoadingOps] = useState(false);
const [opsLoaded, setOpsLoaded] = useState(false);


  useEffect(() => {
    if (open) {
      const newJobNumber = generateJobNumber();
      setJobData({
        orderId: "",
        jobNumber: newJobNumber,
        salesOrderNum: initialData?.salesOrderNum || "",
        customerId: "",
        customerName: "",
        productName: initialData?.itemName || "",
        itemCode: initialData?.itemCode || "",
        itemDescription: "",
        uom: "EA",
        quantity: initialData?.quantity ? String(initialData.quantity) : "",
        dueDate: "",
        priority: "Medium",
        notes: initialData?.notes || "",
        routingAvailable: false,
        jobType: initialData && initialData.source !== "make" ? "Rework" : "Standard",
        jobClass: "STANDARD",
        status: "Released",
        firm: false,
        startDate: new Date().toISOString().slice(0, 16),
        completionDate: "",
        mrpNet: "0",
        lotNum: "",
        autoGenerateBatch: true,
        buildSeq: "",
        task: "",
        alternate: "",
  revision: "",
      });
      setOperations([]);
      setBomItems([]);
      setBomQuantities([]);
      setJobSplits([]);
      setFilteredOrders([]);
      setActiveTab("components");
      setSalesOrderLookupStatus("idle");
      setSalesOrderProductLines([]);

      if (initialData?.itemCode) {
        selectAssemblyItem(initialData.itemCode, initialData.itemName || "");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, generateJobNumber, initialData]);

  // The Sales Order lookup depends on `salesOrdersList`, which is fetched
  // asynchronously in a separate effect below — this waits for that list to
  // actually be populated before looking up a prefilled order number, to
  // avoid a race where the lookup runs against an empty list and silently
  // reports "not found" for an order that genuinely exists.
  useEffect(() => {
    if (open && initialData?.salesOrderNum && salesOrdersList.length > 0) {
      handleSalesOrderLookup(initialData.salesOrderNum);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialData, salesOrdersList]);

 useEffect(() => {
  const searchItems = async () => {
    if (itemSearchQuery.length < 2) {
      console.log("🔎 Query too short, clearing suggestions");
      setItemSuggestions([]);
      return;
    }

    console.log("🚀 Searching items for:", itemSearchQuery);
    setIsSearchingItems(true);

    try {
      // -------------------------
      // 1. FETCH BOM ITEMS
      // -------------------------
      const bomRes = await axios.get("/api/bom-headers", {
        params: {
          search: itemSearchQuery,
          status: "Active",
          limit: 10,
        },
      });

      const bomItems = Array.isArray(bomRes.data)
        ? bomRes.data
        : bomRes.data?.data || [];

      console.log("📦 BOM Items:", bomItems);

      // -------------------------
      // 2. BUILD BOM LOOKUP MAP
      // -------------------------
      const bomMap = new Map<string, boolean>();

      for (const item of bomItems) {
        const code = item.item_code || item.itemCode;
        if (code) bomMap.set(code, true);
      }

      console.log("🎯 BOM Map:", [...bomMap.keys()]);

      // -------------------------
      // 3. FETCH INVENTORY ITEMS
      // -------------------------
      const inventoryRes = await axios.get("/api/inventory-stock", {
        params: {
          search: itemSearchQuery,
          limit: 10,
        },
      });

      const inventoryItems = Array.isArray(inventoryRes.data)
        ? inventoryRes.data
        : inventoryRes.data?.data ||
          inventoryRes.data?.items ||
          inventoryRes.data?.results ||
          [];

      console.log("🏭 Inventory Items:", inventoryItems);

      // -------------------------
      // 4. NORMALIZER
      // -------------------------
      const normalizeItem = (item: any) => ({
        item_code: item.item_code || item.itemCode,
        item_name: item.item_name || item.itemName,
        description: item.description || null,
      });

      // -------------------------
      // 5. MERGE ITEMS (ALL SHOWN)
      // -------------------------
      const combined: any[] = [];
      const seenCodes = new Set<string>();

      // BOM first
      for (const item of bomItems) {
        const normalized = normalizeItem(item);

        if (normalized.item_code && !seenCodes.has(normalized.item_code)) {
          seenCodes.add(normalized.item_code);

          combined.push({
            ...normalized,
            hasBom: true,
          });
        }
      }

      // Inventory second
      for (const item of inventoryItems) {
        const normalized = normalizeItem(item);

        if (normalized.item_code && !seenCodes.has(normalized.item_code)) {
          seenCodes.add(normalized.item_code);

          combined.push({
            ...normalized,
            hasBom: bomMap.has(normalized.item_code),
          });
        }
      }

      console.log("✅ Final Suggestions:", combined);

      setItemSuggestions(combined);
    } catch (error) {
      console.error("❌ Error searching items:", error);
      setItemSuggestions([]);
    } finally {
      setIsSearchingItems(false);
      console.log("🏁 Search complete");
    }
  };

  const debounceTimer = setTimeout(searchItems, 300);
  return () => clearTimeout(debounceTimer);
}, [itemSearchQuery]);


const loadItemData = async (itemCode: string, quantity: number) => {
  try {

    setLoadingOps(true);
setOpsLoaded(false);
setOperations([]); // clear previous routing immediately
    // 1. Filter orders locally (unchanged logic)
    const openOrders = orders.filter((order: any) => {
      if (!Array.isArray(order.items)) return false;

      return order.items.some(
        (item: any) =>
          item.itemCode === itemCode && ["Product", "Manufacturing Component (MC)"].includes(item.itemType)
      );
    });

    setFilteredOrders(openOrders);

    // 2. Fetch BOM header
    const bomRes = await axios.get("/api/bom-headers", {
      params: {
        item_code: itemCode,
        status: "Active",
        limit: 1,
      },
    });

    const bomHeaders = bomRes.data || [];

    if (bomHeaders.length > 0) {
    const bomHeader = Array.isArray(bomHeaders)
  ? bomHeaders.find((b: any) => b.item_code === itemCode)
  : null;

if (!bomHeader) {
  console.log("❌ BOM header not found for item:", itemCode);
  setBomItems([]);
  setBomQuantities([]);
  setOperations([]);
  return;
}

setJobData((prev) => ({
  ...prev,
  productName: bomHeader.item_name ?? "",
  itemDescription: `${bomHeader.item_name ?? ""} ${bomHeader.item_code ?? ""}`,
  uom: bomHeader.uom ?? "EA",
  routingAvailable: true,
  bomId: bomHeader.id,
}));

      // 3. Fetch components — fully exploded down to leaf Raw
      // Material/Consumable requirements, not just this item's direct BOM
      // rows. A multi-level product's direct components are often
      // themselves Manufacturing Components with their own BOM (e.g.
      // PRD-001 -> MC-002 -> RM-010/RM-011/CM-001); explodeBomWithSubAssemblies
      // recurses through every such sub-assembly so the raw materials
      // actually needed to build the job show up here too, instead of
      // stopping at the first level — but unlike a fully-collapsed
      // explosion, it also keeps each MC itself as its own informational
      // row (isSubAssembly: true) so the display shows which sub-assembly
      // each material belongs to. Only the non-subassembly rows are real
      // materials and get sent to reserveComponents on job creation (see
      // handleCreateJob below) — an MC itself is never reserved as stock.
      const explodedMaterials = await explodeBomWithSubAssemblies(itemCode);

      // NOTE: `quantity` here is the per-assembly BOM figure, NOT scaled by
      // job quantity. This is what gets sent to the backend as component.qty
      // (JobController::reserveComponents multiplies by job qty itself), and
      // it must stay stable regardless of when the Start Quantity field is
      // edited relative to BOM load — the scaled "Required" figure belongs
      // on the Quantities tab (bomQuantities), which recalculates live as
      // job quantity changes.
      const mappedComponents = explodedMaterials.map((m, index) => ({
        id: index + 1,
        itemSeq: (index + 1) * 10,
        operationSeq: 10,
        component: m.component,
        description: m.description,
        quantity: m.quantityPerUnit,
        uom: m.uom || "EA",
        status: m.isSubAssembly ? "Sub-Assembly" : "Available",
        isSubAssembly: m.isSubAssembly,
      }));

      setBomItems(mappedComponents);

      // 4. Fetch inventory stock for the exploded materials
      const componentCodes = explodedMaterials.map((m) => m.component);

      const invRes = await axios.get("/api/inventory-stock", {
        params: {
          items: componentCodes.join(","),
        },
      });

      const inventoryData = Array.isArray(invRes.data)
  ? invRes.data
  : invRes.data?.data ||
    invRes.data?.items ||
    invRes.data?.results ||
    [];

      // Read the Start Qty fresh here rather than trusting the `quantity`
      // parameter — this load walks the full multi-level BOM and can take
      // a while, so by the time this actually runs the user may have
      // already changed Start Qty past whatever was passed in above.
      const currentJobQty = parseFloat(jobQuantityRef.current) || quantity;

      const quantitiesData = explodedMaterials.map((m) => {
        const inventory = inventoryData.find((inv: any) => {
  const code = inv.item_code || inv.itemCode;
  return code === m.component;
});

        const perAssembly = m.quantityPerUnit;
        const required = perAssembly * currentJobQty;
        const onHand =
  inventory?.quantityOnHand ??
  inventory?.quantity_on_hand ??
  inventory?.availableQuantity ??
  inventory?.quantity_available ??
  0;

        return {
          component: m.component,
          uom: m.uom || "EA",
          basisType: m.isSubAssembly ? "Sub-Assembly" : (m.basis || "Item"),
          perAssembly,
          inverseUsage: perAssembly ? (1 / perAssembly).toFixed(4) : "0",
          yield: m.yieldPercent || 100,
          required,
          issued: 0,
          open: required,
          onHand,
          isSubAssembly: m.isSubAssembly,
        };
      });

      setBomQuantities(quantitiesData);

      // 5. Fetch operations
      const opsRes = await axios.get("/api/bom-operations", {
        params: {
          bom_id: bomHeader.id,
        },
      });


      const ops = Array.isArray(opsRes.data)
  ? opsRes.data
  : opsRes.data?.data || [];



      const mappedOps = ops.map((op: any) => ({
        id: op.id,
        sequence: op.operation_seq,
        operationCode: op.operation_code,
        name: op.description,
        description: op.description,
        duration: op.run_time || 0,
        runTime: op.run_time,
        workCenter: op.work_center,
        department: op.department,
        status: "Pending",
      }));

      setOperations(mappedOps);
setOpsLoaded(true);
    }
  } catch (error) {
    setOperations([]);
setOpsLoaded(true);
  }
  finally {
  setLoadingOps(false);
}
};



const checkAndLoadBom = async (code: string) => {
  try {
    const res = await axios.get("/api/bom-headers", {
      params: {
        item_code: code,
        status: "Active",
        limit: 1,
      },
    });

    const bom = Array.isArray(res.data)
      ? res.data[0]
      : res.data?.data?.[0];

    if (bom?.id) {
      console.log("✅ BOM FOUND → loading routing");
      await loadItemData(code, parseFloat(jobData.quantity) || 1);
    } else {
      console.log("❌ No BOM found");

      setBomItems([]);
      setBomQuantities([]);
      setOperations([]);
    }
  } catch (err) {
    console.error("BOM check failed:", err);
  }
};

 const handleCreateJob = () => {
  if (!jobData.itemCode?.trim()) {
    toast({
      title: "Validation Error",
      description: "Assembly (Item Code) is required",
      variant: "destructive",
    });
    return;
  }

  if (!jobData.quantity || Number(jobData.quantity) <= 0) {
    toast({
      title: "Validation Error",
      description: "Start quantity is required and must be greater than 0",
      variant: "destructive",
    });
    return;
  }

  if (!jobData.startDate) {
    toast({
      title: "Validation Error",
      description: "Start date is required",
      variant: "destructive",
    });
    return;
  }

  if (!jobData.completionDate) {
    toast({
      title: "Validation Error",
      description: "Completion date is required",
      variant: "destructive",
    });
    return;
  }

  // loadItemData (triggered by selecting the Assembly) fetches the BOM
  // header, then recursively explodes every sub-assembly's own materials —
  // several sequential/parallel requests that can still be in flight when
  // a user selects the item and clicks Create Job right away. Submitting
  // mid-fetch used to silently create the job with bomItems still at its
  // initial empty state — a real job (JOB-000007, PRD-001) got created with
  // zero components this way despite its BOM having 5 components, purely
  // because the click landed before loadItemData resolved.
  if (loadingOps) {
    toast({
      title: "Still loading this item's BOM",
      description: "Hang on a moment — materials and routing are still being fetched for this assembly.",
      variant: "destructive",
    });
    return;
  }

  // bomItems includes sub-assembly (MC) rows purely for display — only
  // the actual materials should ever be reserved as stock for this job.
  onCreateJob(
    jobData,
    operations,
    bomItems.filter((item: any) => !item.isSubAssembly),
    jobSplits,
    moveQuantities
  );

  // Close only after successful validation
  onOpenChange(false);
};

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl p-0 gap-0 overflow-hidden bg-background rounded-lg shadow-xl border">
        {/* Header */}
        <DialogHeader className="px-6 py-4 border-b bg-primary text-primary-foreground">
          <DialogTitle className="text-lg font-semibold">Create Discrete Job</DialogTitle>
        </DialogHeader>


        {/* Main Form Content */}
        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* Job Details Grid */}
          <div className="grid grid-cols-2 gap-6">
            {/* Left Column */}
            <div className="space-y-4">
              <div className="grid grid-cols-3 items-center gap-3">
                <Label className="text-sm font-medium text-right">Job Number</Label>
                <Input
                  value={jobData.jobNumber}
                  onChange={(e) => setJobData({ ...jobData, jobNumber: e.target.value })}
                  className="col-span-2"
                />
              </div>

              <div className="grid grid-cols-3 items-center gap-3">
                <Label className="text-sm font-medium text-right">Sales Order</Label>
                <div className="col-span-2 space-y-1">
                  <Input
                    value={jobData.salesOrderNum}
                    onChange={(e) => {
                      setJobData({ ...jobData, salesOrderNum: e.target.value });
                      setSalesOrderLookupStatus("idle");
                    }}
                    onBlur={(e) => handleSalesOrderLookup(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSalesOrderLookup(jobData.salesOrderNum);
                      }
                    }}
                    placeholder="Sales Order Number (e.g. SO-2026-00004)"
                  />
                  {salesOrderLookupStatus === "found" && (
                    <p className="text-xs text-green-600">Order found — customer auto-filled below.</p>
                  )}
                  {salesOrderLookupStatus === "not-found" && (
                    <p className="text-xs text-muted-foreground">No matching order found — you can still create this job manually.</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 items-center gap-3">
                <Label className="text-sm font-medium text-right">Assembly</Label>
                <div className="col-span-2 flex gap-2">
                  {jobData.jobType === "Non-standard" ? (
                    <>
                      <Input
                        value={jobData.itemCode}
                        onChange={(e) => setJobData({ ...jobData, itemCode: e.target.value })}
                        placeholder="Item Code"
                        className="flex-1"
                      />
                      <Input
                        value={jobData.itemDescription}
                        onChange={(e) => setJobData({ ...jobData, itemDescription: e.target.value })}
                        placeholder="Description"
                        className="flex-1"
                      />
                    </>
                  ) : (
                    <>
                      <Popover open={itemCodeOpen} onOpenChange={setItemCodeOpen}>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            role="combobox"
                            className="flex-1 justify-between font-normal"
                          >
                            <span className="truncate">{jobData.itemCode || "Search items..."}</span>
                            <Search className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[350px] p-0" align="start">
                          <Command shouldFilter={false}>
                            <CommandInput
                              placeholder="Type 2+ characters..."
                              value={itemSearchQuery}
                              onValueChange={setItemSearchQuery}
                            />
                            <CommandList>
                              {isSearchingItems && (
                                <div className="py-4 text-center text-sm text-muted-foreground">
                                  Searching...
                                </div>
                              )}
                              {!isSearchingItems && itemSearchQuery.length < 2 && (
                                <CommandEmpty>Type at least 2 characters</CommandEmpty>
                              )}
                              {!isSearchingItems && itemSearchQuery.length >= 2 && itemSuggestions.length === 0 && (
                                <CommandEmpty>No items found</CommandEmpty>
                              )}
                              {itemSuggestions.length > 0 && (
                                <CommandGroup heading="Items">
                                  {itemSuggestions.map((item) => (
                                    <CommandItem
                                      key={item.item_code}
                                      value={item.item_code}
                                   onSelect={async () => {
  if (!item?.item_code) return;
  setItemCodeOpen(false);
  setItemSearchQuery("");
  await selectAssemblyItem(item.item_code, item.item_name ?? "");
}}
                                    >
                                      <Check
                                        className={`mr-2 h-4 w-4 ${
                                          jobData.itemCode === item.item_code ? "opacity-100" : "opacity-0"
                                        }`}
                                      />
                                      <div className="flex flex-col">
                                        <span className="font-medium">{item.item_code}</span>
                                        <span className="text-xs text-muted-foreground">{item.item_name}</span>
                                      </div>
                                    </CommandItem>
                                  ))}
                                </CommandGroup>
                              )}
                            </CommandList>
                          </Command>
                        </PopoverContent>
                      </Popover>
                      <Input
                        value={jobData.productName}
                        readOnly
                        placeholder="Description"
                        className="flex-1 bg-muted"
                      />
                    </>
                  )}
                </div>
              </div>

              {initialData ? (
                <div className="grid grid-cols-3 items-start gap-3">
                  <Label className="text-sm font-medium text-right pt-2">
                    {initialData.source === "make" ? "Order Details" : "Rejected Details"}
                  </Label>
                  <div className="col-span-2 rounded-md border bg-muted/50 px-3 py-2 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <CircleAlert className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                      <span className="text-sm font-medium">{initialData.itemCode}</span>
                      <span className="text-xs text-muted-foreground truncate">{initialData.itemName}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground pl-5">
                      {initialData.source === "make"
                        ? `Required Qty ${initialData.quantity} · from Sales Order ${initialData.salesOrderNum}`
                        : `Rejected Qty ${initialData.quantity} · from Sales Order ${initialData.salesOrderNum}`}
                    </p>
                    {initialData.notes && (
                      <p className="text-[11px] text-muted-foreground pl-5">{initialData.notes}</p>
                    )}
                  </div>
                </div>
              ) : (
                salesOrderLookupStatus === "found" && salesOrderProductLines.length > 0 && (
                  <div className="grid grid-cols-3 items-start gap-3">
                    <Label className="text-sm font-medium text-right pt-2">Order Items</Label>
                    <div className="col-span-2 rounded-md border divide-y">
                      {salesOrderProductLines.length > 1 && (
                        <div className="px-3 py-1.5 bg-muted/50 text-xs text-muted-foreground">
                          This order has {salesOrderProductLines.length} products — a separate Job is needed for each.
                        </div>
                      )}
                      {salesOrderProductLines.map((line) => (
                        <div key={line.item_code} className="flex items-center justify-between gap-2 px-3 py-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {line.hasJob ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-green-600 shrink-0" />
                              ) : (
                                <CircleAlert className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                              )}
                              <span className="text-sm font-medium truncate">{line.item_code}</span>
                              <span className="text-xs text-muted-foreground truncate">{line.item_name}</span>
                            </div>
                            <p className="text-[11px] text-muted-foreground pl-5">
                              Qty {line.quantity} · {line.hasJob ? "Job already created" : "Needs a job"}
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant={jobData.itemCode === line.item_code ? "secondary" : "outline"}
                            className="h-7 text-xs shrink-0"
                            onClick={() =>
                              line.hasJob
                                ? setDuplicateJobLine({
                                    item_code: line.item_code,
                                    item_name: line.item_name,
                                    existingJobNumber: line.existingJobNumber,
                                  })
                                : selectAssemblyItem(line.item_code, line.item_name)
                            }
                          >
                            {jobData.itemCode === line.item_code ? "Selected" : "Use this item"}
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              )}

              <div className="grid grid-cols-3 items-center gap-3">
                <Label className="text-sm font-medium text-right">Customer</Label>
                <Input
                  value={jobData.customerName}
                  readOnly
                  placeholder="Auto-filled from Sales Order"
                  className="col-span-2 bg-muted"
                />
              </div>

              <div className="grid grid-cols-3 items-center gap-3">
                <Label className="text-sm font-medium text-right">Class</Label>
                <Select value={jobData.jobClass} onValueChange={(v) => setJobData({ ...jobData, jobClass: v })}>
                  <SelectTrigger className="col-span-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="STANDARD">Standard</SelectItem>
                    <SelectItem value="REWORK">Rework</SelectItem>
                    <SelectItem value="MAINTENANCE">Maintenance</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-3 items-center gap-3">
                <Label className="text-sm font-medium text-right">Status</Label>
                <Select value={jobData.status} onValueChange={(v) => setJobData({ ...jobData, status: v })}>
                  <SelectTrigger className="col-span-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Released">Released</SelectItem>
                    <SelectItem value="In Progress">In Progress</SelectItem>
                    <SelectItem value="Ready for Dispatch">Ready for Dispatch</SelectItem>
                    <SelectItem value="Completed">Completed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Right Column */}
            <div className="space-y-4">
              <div className="grid grid-cols-3 items-center gap-3">
                <Label className="text-sm font-medium text-right">Type</Label>
                <Select
                  value={jobData.jobType}
                  onValueChange={(v) => setJobData({ ...jobData, jobType: v })}
                  disabled={!!initialData && initialData.source !== "make"}
                >
                  <SelectTrigger className="col-span-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Standard">Standard</SelectItem>
                    <SelectItem value="Non-standard">Non-standard</SelectItem>
                    <SelectItem value="Rework">Rework</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-3 items-center gap-3">
                <Label className="text-sm font-medium text-right">UOM</Label>
                <Input
                  value={jobData.uom}
                  onChange={(e) => setJobData({ ...jobData, uom: e.target.value })}
                  className="col-span-2"
                />
              </div>

              <div className="grid grid-cols-3 items-center gap-3">
                <div></div>
                <div className="col-span-2 flex items-center gap-2">
                  <Checkbox
                    id="firm"
                    checked={jobData.firm}
                    onCheckedChange={(checked) => setJobData({ ...jobData, firm: Boolean(checked),})}
                  />
                  <label htmlFor="firm" className="text-sm cursor-pointer">Mark as Firm</label>
                </div>
              </div>
            </div>
          </div>

          {/* Quantities and Dates */}
          <div className="grid grid-cols-2 gap-6">
            <Card>
              <CardContent className="p-4 space-y-3">
                <h4 className="text-sm font-semibold text-foreground">Quantities</h4>
                <div className="grid grid-cols-3 items-center gap-3">
                  <Label className="text-sm text-right">Start</Label>
                  <Input
                    type="number"
                    value={jobData.quantity}
                    onChange={(e) => {
                      jobQuantityRef.current = e.target.value;
                      setJobData({ ...jobData, quantity: e.target.value });
                    }}
                    className="col-span-2"
                  />
                </div>
                <div className="grid grid-cols-3 items-center gap-3">
                  <Label className="text-sm text-right">MRP Net</Label>
                  <Input
                    type="number"
                    value={jobData.mrpNet ?? 0}
                    onChange={(e) => setJobData({ ...jobData, mrpNet: e.target.value })}
                    className="col-span-2"
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4 space-y-3">
                <h4 className="text-sm font-semibold text-foreground">Dates</h4>
                <div className="grid grid-cols-3 items-center gap-3">
                  <Label className="text-sm text-right">Start</Label>
                  <Input
                    type="datetime-local"
                    value={jobData.startDate}
                    onChange={(e) => setJobData({ ...jobData, startDate: e.target.value })}
                    className="col-span-2"
                  />
                </div>
                <div className="grid grid-cols-3 items-center gap-3">
                  <Label className="text-sm text-right">Completion</Label>
                  <Input
                    type="datetime-local"
                    value={jobData.completionDate}
                    onChange={(e) => setJobData({ ...jobData, completionDate: e.target.value })}
                    className="col-span-2"
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Tabs Section */}
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="w-full justify-start bg-muted rounded-lg p-1">
              {["Components", "Quantities", "Routing", "Job Move", "LOT", "Scheduling", "More"].map((tab) => (
                <TabsTrigger
                  key={tab}
                  value={tab.toLowerCase().replace(" ", "-")}
                  className="px-4 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
                >
                  {tab}
                </TabsTrigger>
              ))}
            </TabsList>

            <div className="mt-4 min-h-[200px]">
              <TabsContent value="components" className="m-0">
                <Card>
                  <CardContent className="p-4 space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                     <div className="flex items-center gap-3">
  <Label className="text-sm w-24">Alternate</Label>
  <Input
    className="flex-1"
    value={jobData.alternate}
    onChange={(e) =>
      setJobData({ ...jobData, alternate: e.target.value })
    }
  />
</div>

<div className="flex items-center gap-3">
  <Label className="text-sm w-24">Revision</Label>
  <Input
    className="flex-1"
    value={jobData.revision}
    onChange={(e) =>
      setJobData({ ...jobData, revision: e.target.value })
    }
  />
</div>

                    </div>

                    {jobData.jobType === "Non-standard" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const newSeq = bomItems.length > 0 ? Math.max(...bomItems.map((b: any) => b.itemSeq || 0)) + 10 : 10;
                          setBomItems([...bomItems, {
                            id: Date.now(),
                            itemSeq: newSeq,
                            operationSeq: 10,
                            component: "",
                            description: "",
                            quantity: 1,
                            uom: "EA",
                            status: "Available"
                          }]);
                        }}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Component
                      </Button>
                    )}

                    {(bomItems.length > 0 || jobData.jobType === "Non-standard") && (
                      <div className="border rounded-lg overflow-hidden">
                        <Table>
                          <TableHeader>
                            <TableRow className="bg-muted">
                              <TableHead className="text-xs">Seq</TableHead>
                              <TableHead className="text-xs">Component</TableHead>
                              <TableHead className="text-xs">Description</TableHead>
                              <TableHead className="text-xs">Qty</TableHead>
                              <TableHead className="text-xs">UOM</TableHead>
                              <TableHead className="text-xs">Status</TableHead>
                              {jobData.jobType === "Non-standard" && (
                                <TableHead className="text-xs w-10"></TableHead>
                              )}
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {bomItems.length === 0 && jobData.jobType === "Non-standard" ? (
                              <TableRow>
                                <TableCell colSpan={7} className="text-center text-sm text-muted-foreground py-8">
                                  Click "Add Component" to add components manually.
                                </TableCell>
                              </TableRow>
                            ) : (
                              bomItems.map((item: any, index: number) => (
                                <TableRow key={item.id}>
                                  {jobData.jobType === "Non-standard" ? (
                                    <>
                                      <TableCell>
                                        <Input
                                          type="number"
                                          value={item.itemSeq}
                                          onChange={(e) => {
                                            const updated = [...bomItems];
                                            updated[index] = { ...updated[index], itemSeq: parseInt(e.target.value) || 0 };
                                            setBomItems(updated);
                                          }}
                                          className="w-16 h-8"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={item.component}
                                          onChange={(e) => {
                                            const updated = [...bomItems];
                                            updated[index] = { ...updated[index], component: e.target.value };
                                            setBomItems(updated);
                                          }}
                                          className="h-8"
                                          placeholder="Component Code"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={item.description}
                                          onChange={(e) => {
                                            const updated = [...bomItems];
                                            updated[index] = { ...updated[index], description: e.target.value };
                                            setBomItems(updated);
                                          }}
                                          className="h-8"
                                          placeholder="Description"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          type="number"
                                          value={item.quantity}
                                          onChange={(e) => {
                                            const updated = [...bomItems];
                                            updated[index] = { ...updated[index], quantity: parseFloat(e.target.value) || 0 };
                                            setBomItems(updated);
                                          }}
                                          className="w-20 h-8"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={item.uom}
                                          onChange={(e) => {
                                            const updated = [...bomItems];
                                            updated[index] = { ...updated[index], uom: e.target.value };
                                            setBomItems(updated);
                                          }}
                                          className="w-16 h-8"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Badge variant="outline" className="text-xs">{item.status}</Badge>
                                      </TableCell>
                                      <TableCell>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-8 w-8 text-destructive hover:text-destructive"
                                          onClick={() => setBomItems(bomItems.filter((_: any, i: number) => i !== index))}
                                        >
                                          <Trash2 className="h-4 w-4" />
                                        </Button>
                                      </TableCell>
                                    </>
                                  ) : (
                                    <>
                                      <TableCell className="text-sm">{item.itemSeq}</TableCell>
                                      <TableCell className="text-sm font-medium">{item.component}</TableCell>
                                      <TableCell className="text-sm">{item.description}</TableCell>
                                      <TableCell className="text-sm">{item.quantity}</TableCell>
                                      <TableCell className="text-sm">{item.uom}</TableCell>
                                      <TableCell>
                                        <Badge variant="outline" className="text-xs">{item.status}</Badge>
                                      </TableCell>
                                    </>
                                  )}
                                </TableRow>
                              ))
                            )}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="quantities" className="m-0">
                <Card>
                  <CardContent className="p-4">
                    <div className="border rounded-lg overflow-auto">
                      <Table>
                        <TableHeader>
                          <TableRow className="bg-muted">
                            <TableHead className="text-xs">Component</TableHead>
                            <TableHead className="text-xs">UOM</TableHead>
                            <TableHead className="text-xs">Basis</TableHead>
                            <TableHead className="text-xs text-right">Per Assembly</TableHead>
                            <TableHead className="text-xs text-right">Inverse</TableHead>
                            <TableHead className="text-xs text-right">Yield</TableHead>
                            <TableHead className="text-xs text-right bg-warning/10">Required</TableHead>
                            <TableHead className="text-xs text-right">Issued</TableHead>
                            <TableHead className="text-xs text-right">Open</TableHead>
                            <TableHead className="text-xs text-right">On Hand</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {bomQuantities.length > 0 ? (
                            bomQuantities.map((item: any, index: number) => (
                              <TableRow key={index}>
                                <TableCell className="text-sm font-medium">{item.component}</TableCell>
                                <TableCell className="text-sm">{item.uom}</TableCell>
                                <TableCell className="text-sm">{item.basisType}</TableCell>
                                <TableCell className="text-sm text-right">{item.perAssembly}</TableCell>
                                <TableCell className="text-sm text-right">{item.inverseUsage}</TableCell>
                                <TableCell className="text-sm text-right">{item.yield}</TableCell>
                                <TableCell className="text-sm text-right font-medium bg-warning/10">{item.required}</TableCell>
                                <TableCell className="text-sm text-right">{item.issued}</TableCell>
                                <TableCell className="text-sm text-right">{item.open}</TableCell>
                                <TableCell className={`text-sm text-right font-medium ${item.onHand < item.required ? 'text-destructive' : ''}`}>
                                  {item.onHand}
                                </TableCell>
                              </TableRow>
                            ))
                          ) : (
                            <TableRow>
                              <TableCell colSpan={10} className="text-center text-sm text-muted-foreground py-8">
                                Select an item to view component quantities.
                              </TableCell>
                            </TableRow>
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="routing" className="m-0">
                <Card>
                  <CardContent className="p-4 space-y-4">
                    {jobData.jobType === "Non-standard" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const newSeq = operations.length > 0 ? Math.max(...operations.map((o: any) => o.sequence || 0)) + 10 : 10;
                          setOperations([...operations, {
                            id: Date.now(),
                            sequence: newSeq,
                            operationCode: "",
                            name: "",
                            description: "",
                            duration: 0,
                            runTime: 0,
                            workCenter: "",
                            department: "",
                            status: "Pending"
                          }]);
                        }}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Operation
                      </Button>
                    )}

                    {(operations.length > 0 || jobData.jobType === "Non-standard") && (
                      <div className="border rounded-lg overflow-hidden">
                        <Table>
                          <TableHeader>
                            <TableRow className="bg-muted">
                              <TableHead className="text-xs">Seq</TableHead>
                              <TableHead className="text-xs">Operation</TableHead>
                              <TableHead className="text-xs">Description</TableHead>
                              <TableHead className="text-xs">Duration</TableHead>
                              <TableHead className="text-xs">Work Center</TableHead>
                              <TableHead className="text-xs">Department</TableHead>
                              {jobData.jobType === "Non-standard" && (
                                <TableHead className="text-xs w-10"></TableHead>
                              )}
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {operations.length === 0 && jobData.jobType === "Non-standard" ? (
                              <TableRow>
                                <TableCell colSpan={7} className="text-center text-sm text-muted-foreground py-8">
                                  Click "Add Operation" to add routing operations.
                                </TableCell>
                              </TableRow>
                            ) : (
                              operations.map((op: any, index: number) => (
                                <TableRow key={op.id}>
                                  {jobData.jobType === "Non-standard" ? (
                                    <>
                                      <TableCell>
                                        <Input
                                          type="number"
                                          value={op.sequence}
                                          onChange={(e) => {
                                            const updated = [...operations];
                                            updated[index] = { ...updated[index], sequence: parseInt(e.target.value) || 0 };
                                            setOperations(updated);
                                          }}
                                          className="w-16 h-8"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={op.operationCode || op.name}
                                          onChange={(e) => {
                                            const updated = [...operations];
                                            updated[index] = { ...updated[index], operationCode: e.target.value, name: e.target.value };
                                            setOperations(updated);
                                          }}
                                          className="h-8"
                                          placeholder="Operation Code"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={op.description}
                                          onChange={(e) => {
                                            const updated = [...operations];
                                            updated[index] = { ...updated[index], description: e.target.value };
                                            setOperations(updated);
                                          }}
                                          className="h-8"
                                          placeholder="Description"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          type="number"
                                          value={op.duration || op.runTime || 0}
                                          onChange={(e) => {
                                            const updated = [...operations];
                                            updated[index] = { ...updated[index], duration: parseFloat(e.target.value) || 0, runTime: parseFloat(e.target.value) || 0 };
                                            setOperations(updated);
                                          }}
                                          className="w-20 h-8"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={op.workCenter || ""}
                                          onChange={(e) => {
                                            const updated = [...operations];
                                            updated[index] = { ...updated[index], workCenter: e.target.value };
                                            setOperations(updated);
                                          }}
                                          className="h-8"
                                          placeholder="Work Center"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={op.department || ""}
                                          onChange={(e) => {
                                            const updated = [...operations];
                                            updated[index] = { ...updated[index], department: e.target.value };
                                            setOperations(updated);
                                          }}
                                          className="h-8"
                                          placeholder="Department"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-8 w-8 text-destructive hover:text-destructive"
                                          onClick={() => setOperations(operations.filter((_: any, i: number) => i !== index))}
                                        >
                                          <Trash2 className="h-4 w-4" />
                                        </Button>
                                      </TableCell>
                                    </>
                                  ) : (
                                    <>
                                      <TableCell className="text-sm">{op.sequence}</TableCell>
                                      <TableCell className="text-sm font-medium">{op.operationCode || op.name}</TableCell>
                                      <TableCell className="text-sm">{op.description}</TableCell>
                                      <TableCell className="text-sm">{op.duration || op.runTime || "-"}</TableCell>
                                      <TableCell className="text-sm">{op.workCenter || "-"}</TableCell>
                                      <TableCell className="text-sm">{op.department || "-"}</TableCell>
                                    </>
                                  )}
                                </TableRow>
                              ))
                            )}
                          </TableBody>
                        </Table>
                      </div>
                    )}

                    {loadingOps ? (
  <p className="text-sm text-muted-foreground">
    Loading routing operations...
  </p>
) : opsLoaded && operations.length === 0 && jobData.jobType !== "Non-standard" ? (
  <p className="text-sm text-muted-foreground">
    No routing operations found for this item
  </p>
) : operations.length === 0 && jobData.jobType !== "Non-standard" ? (
  <p className="text-sm text-muted-foreground">
    Select an item to load routing operations
  </p>
) : null}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="job-move" className="m-0">
                <Card>
                  <CardContent className="p-4 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <Button
                          variant="default"
                          size="sm"
                          onClick={handleMoveTransaction}
                        >
                          Move Transaction
                        </Button>
                        <Button variant="outline" size="sm">
                          View History
                        </Button>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-muted-foreground">Status:</span>
                        <Badge
                          variant={jobData.status === "In Progress" ? "default" : "secondary"}
                        >
                          {jobData.status}
                        </Badge>
                      </div>
                    </div>

                    {operations.length === 0 ? (
                      <div className="border rounded-lg py-8 text-center text-sm text-muted-foreground">
                        No routing operations defined for this assembly — add operations to its BOM before creating move transactions.
                      </div>
                    ) : (
                    <div className="border rounded-lg overflow-auto">
                      <Table>
                        <TableHeader>
                          <TableRow className="bg-muted">
                            <TableHead className="text-xs w-16">Seq</TableHead>
                            <TableHead className="text-xs">Operation</TableHead>
                            <TableHead className="text-xs">In Queue</TableHead>
                            <TableHead className="text-xs">Running</TableHead>
                            <TableHead className="text-xs bg-accent/10">To Move</TableHead>
                            <TableHead className="text-xs">Rejected</TableHead>
                            <TableHead className="text-xs">Scrapped</TableHead>
                            <TableHead className="text-xs">Completed</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {(() => {
                            const sequences = operations.map((op, idx) => ({ seq: op.sequence || (idx + 1) * 10, op }));

                            return sequences.map(({ seq, op }) => (
                              <TableRow key={seq}>
                                <TableCell className="text-sm font-medium">{seq}</TableCell>
                                <TableCell className="text-sm">
                                  {op.name || op.operationCode || "-"}
                                </TableCell>
                                <TableCell>
                                  <Input
                                    type="number"
                                    value={moveQuantities[seq]?.inQueue || 0}
                                    onChange={(e) => updateMoveQuantity(seq, 'inQueue', parseInt(e.target.value) || 0)}
                                    className="h-8"
                                  />
                                </TableCell>
                                <TableCell>
                                  <Input
                                    type="number"
                                    value={moveQuantities[seq]?.running || 0}
                                    onChange={(e) => updateMoveQuantity(seq, 'running', parseInt(e.target.value) || 0)}
                                    className="h-8"
                                  />
                                </TableCell>
                                <TableCell className="bg-accent/5">
                                  <Input
                                    type="number"
                                    value={moveQuantities[seq]?.toMove || 0}
                                    onChange={(e) => updateMoveQuantity(seq, 'toMove', parseInt(e.target.value) || 0)}
                                    className="h-8"
                                  />
                                </TableCell>
                                <TableCell>
                                  <Input
                                    type="number"
                                    value={moveQuantities[seq]?.rejected || 0}
                                    onChange={(e) => updateMoveQuantity(seq, 'rejected', parseInt(e.target.value) || 0)}
                                    className="h-8"
                                  />
                                </TableCell>
                                <TableCell>
                                  <Input
                                    type="number"
                                    value={moveQuantities[seq]?.scrapped || 0}
                                    onChange={(e) => updateMoveQuantity(seq, 'scrapped', parseInt(e.target.value) || 0)}
                                    className="h-8"
                                  />
                                </TableCell>
                                <TableCell>
                                  <Input
                                    type="number"
                                    value={moveQuantities[seq]?.completed || 0}
                                    readOnly
                                    className="h-8 bg-muted"
                                  />
                                </TableCell>
                              </TableRow>
                            ));
                          })()}
                        </TableBody>
                      </Table>
                    </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="lot" className="m-0">
                <Card>
                  <CardContent className="p-4">
                    <div className="mb-4">
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id="auto-generate-batch"
                          checked={jobData.autoGenerateBatch}
                          disabled={!canEnterManualBatch}
                          title={
                            !canEnterManualBatch
                              ? "Manual batch numbers require the \"Enter Manual Batch Number\" permission and must be enabled in Settings"
                              : undefined
                          }
                          onCheckedChange={(checked) => {
                            const isAuto = checked === true;
                            setJobData({
                              ...jobData,
                              autoGenerateBatch: isAuto,
                              lotNum: isAuto ? "" : jobData.lotNum,
                            });
                          }}
                        />
                        <Label htmlFor="auto-generate-batch" className="text-sm cursor-pointer">
                          Auto-generate batch number
                        </Label>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1 ml-6">
                        {jobData.autoGenerateBatch
                          ? "The batch number is decided automatically when production output is received, not now."
                          : "Used as the batch number when production output is received."}
                      </p>
                      {!jobData.autoGenerateBatch && (
                        <div className="flex items-center gap-3 mt-2 ml-6">
                          <Label className="text-sm w-24">Batch Number</Label>
                          <Input
                            value={jobData.lotNum}
                            onChange={(e) => setJobData({ ...jobData, lotNum: e.target.value })}
                            className="flex-1 max-w-xs"
                            placeholder="e.g. B-2026-0001"
                          />
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="flex items-center gap-3">
                        <Label className="text-sm w-24">Build Seq</Label>
                        <Input
  className="flex-1"
  value={jobData.buildSeq}
  onChange={(e) =>
    setJobData({ ...jobData, buildSeq: e.target.value })
  }
/>
                      </div>
                      <div className="flex items-center gap-3">
                        <Label className="text-sm w-24">Task</Label>
                        <Input
                          className="flex-1"
                          value={jobData.task}
                          onChange={(e) =>
                            setJobData({ ...jobData, task: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="scheduling" className="m-0">
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Configure scheduling parameters.</p>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="more" className="m-0">
                <Card>
                  <CardContent className="p-4 space-y-4">
                    <div className="flex items-center gap-3">
                      <Label className="text-sm w-24">Priority</Label>
                      <Select value={jobData.priority} onValueChange={(v) => setJobData({ ...jobData, priority: v })}>
                        <SelectTrigger className="w-40">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Low">Low</SelectItem>
                          <SelectItem value="Medium">Medium</SelectItem>
                          <SelectItem value="High">High</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex items-start gap-3">
                      <Label className="text-sm w-24 pt-2">Notes</Label>
                      <textarea
                        value={jobData.notes}
                        onChange={(e) => setJobData({ ...jobData, notes: e.target.value })}
                        className="flex-1 h-24 px-3 py-2 text-sm border rounded-md bg-background resize-none focus:outline-none focus:ring-2 focus:ring-ring"
                        placeholder="Enter additional notes..."
                      />
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </div>
          </Tabs>
        </div>

        {/* Footer Actions */}
        <div className="flex justify-end gap-3 px-6 py-4 border-t bg-muted/30">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleCreateJob} disabled={loadingOps}>
            {loadingOps ? "Loading BOM…" : "Create Job"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>

    <AlertDialog open={!!duplicateJobLine} onOpenChange={(v) => !v && setDuplicateJobLine(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Job Already Exists</AlertDialogTitle>
          <AlertDialogDescription>
            A job has already been created for this Sales Order item
            {duplicateJobLine?.existingJobNumber ? ` (${duplicateJobLine.existingJobNumber})` : ""}.
            Do you want to create an additional job for extra quantity or continue with the existing job?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel
            onClick={() => {
              if (duplicateJobLine?.existingJobNumber) {
                toast({
                  title: "Existing Job",
                  description: `Find ${duplicateJobLine.existingJobNumber} in the Jobs list to continue with it.`,
                });
              }
              setDuplicateJobLine(null);
            }}
          >
            Continue with Existing Job
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              if (duplicateJobLine) {
                selectAssemblyItem(duplicateJobLine.item_code, duplicateJobLine.item_name);
              }
              setDuplicateJobLine(null);
            }}
          >
            Create Additional Job
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
};

export default JobCardDialog;
