import { useState, useEffect, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Search, ClipboardList, Package, CheckCircle, AlertTriangle, BarChart3, ScanLine, FileText, Trash2, Play, Eye, Download, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import axios from "axios";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

interface Stocktake {
  id: string;
  stocktakeNo: string;
  name: string;
  status: "Draft" | "In Progress" | "Completed" | "Cancelled";
  createdAt: string;
  completedAt?: string;
  location: string;
  location_id?: string;
  countedItems: number;
  totalItems: number;
  varianceValue: number;
  notes?: string;
  items: StocktakeItem[];
}

interface StocktakeItem {
  id: string;
  itemCode: string;
  itemName: string;
  systemQty: number;
  countedQty: number | null;
  variance: number;
  varianceValue: number;
  unitCost: number;
  uom: string;
  counted: boolean;
  barcode?: string;
  itemMode?: string | null;
  batchNumber?: string;
}

// item_code -> its available batches — mirrors the picker already built for
// DeliveryChallanTab.tsx / JobMaterialIssueTab.tsx.
interface AvailableBatch {
  batch_number: string;
  quantity: number;
  expiration_date: string | null;
}

const StocktakesTab = () => {
  const { toast } = useToast();
  const [stocktakes, setStocktakes] = useState<Stocktake[]>(() => {
    const saved = localStorage.getItem("stocktakes");
    return saved ? JSON.parse(saved) : [];
  });
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isCountDialogOpen, setIsCountDialogOpen] = useState(false);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
  const [selectedStocktake, setSelectedStocktake] = useState<Stocktake | null>(null);
  const [locations, setLocations] = useState<{ id: string; location_name: string }[]>([]);
  const [inventoryItems, setInventoryItems] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "Draft" | "In Progress" | "Completed" | "Cancelled">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [barcodeInput, setBarcodeInput] = useState("");
  const barcodeInputRef = useRef<HTMLInputElement>(null);

  // Form states for new stocktake
  const [newStocktakeName, setNewStocktakeName] = useState("");
  const [newStocktakeLocation, setNewStocktakeLocation] = useState("All Locations");
  const [newStocktakeNotes, setNewStocktakeNotes] = useState("");

  // Count dialog states
  const [countItems, setCountItems] = useState<StocktakeItem[]>([]);
  const [countSearchTerm, setCountSearchTerm] = useState("");
  const [scanMode, setScanMode] = useState(false);
  const [batchesByItem, setBatchesByItem] = useState<Map<string, AvailableBatch[]>>(new Map());

  const loadBatchesByItem = async () => {
    try {
      const res = await axios.get("/api/batches");
      const grouped = new Map<string, AvailableBatch[]>();
      (res.data?.batches || []).forEach((b: any) => {
        const list = grouped.get(b.item_code) || [];
        list.push({
          batch_number: b.batch_number,
          quantity: Number(b.quantity),
          expiration_date: b.expiration_date,
        });
        grouped.set(b.item_code, list);
      });
      grouped.forEach((list) => list.sort((a, b) => {
        if (!a.expiration_date) return 1;
        if (!b.expiration_date) return -1;
        return a.expiration_date.localeCompare(b.expiration_date);
      }));
      setBatchesByItem(grouped);
    } catch {
      setBatchesByItem(new Map());
    }
  };

  const normalizeInventoryItem = (item: any): StocktakeItem => ({
    id: item.id ?? `item-${Date.now()}`,
    itemCode: item.item_code ?? item.itemCode ?? "",
    itemName: item.item_name ?? item.itemName ?? "",
    systemQty: Number(item.quantity_on_hand ?? item.systemQty ?? 0),
    countedQty: item.countedQty ?? null,
    variance: item.variance ?? 0,
    varianceValue: Number(
      item.varianceValue ??
      item.variance_value ??
      ((item.countedQty ?? 0) - (item.systemQty ?? 0)) * (item.unitCost ?? 0)
    ),

    unitCost: Number(item.unit_cost ?? item.unitCost ?? 0),
    uom: item.uom ?? "EA",
    counted: Boolean(item.counted ?? false),
    barcode: item.barcode ?? "",
    itemMode: item.itemMode ?? item.item_mode ?? null,
    batchNumber: item.batch_number ?? item.batchNumber ?? undefined,
  });

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [locsRes, itemsRes] = await Promise.all([
          axios.get("/api/locations"),
          axios.get("/api/inventory-stock"),
        ]);

        console.log("RAW locations:", locsRes.data);
        console.log("RAW inventory:", itemsRes.data);

        // ✅ FIXED parsing (handles multiple backend formats)
        const locs = Array.isArray(locsRes.data)
          ? locsRes.data
          : locsRes.data?.data || locsRes.data?.items || [];

        const rawItems = itemsRes.data;

        const items = Array.isArray(rawItems)
          ? rawItems
          : rawItems?.data || rawItems?.items || [];

        console.log("Parsed locations:", locs);
        console.log("Parsed inventory:", items);

        setLocations(locs);
        setInventoryItems(items);
      } catch (error: any) {
        console.error("Fetch error:", error);
        toast({
          title: "Error",
          description: error.message || "Failed to load data",
          variant: "destructive",
        });
      }
    };

    fetchData();
  }, []);

  useEffect(() => {
    const fetchStocktakes = async () => {
      try {
        const res = await axios.get("/api/stocktakes");

        const data = (res.data || []).map((s: any) => ({
          id: s.id,
          stocktakeNo: s.stocktake_no,
          name: s.name,
          status: s.status,
          createdAt: s.created_at,
          location: s.location,
          location_id: s.location_id,
          countedItems: s.counted_items,
          totalItems: s.total_items,
          variance: s.variance ?? 0,
          varianceValue: s.variance_value,
          notes: s.notes,
          items: (s.items ?? []).map(normalizeInventoryItem),
        }));

        setStocktakes(data);
      } catch (error: any) {
        console.error("Error loading stocktakes:", error);
      }
    };

    fetchStocktakes();
  }, []);

  const generateStocktakeNo = () => {
    const prefix = "STK";
    const existingNumbers = stocktakes.map((s) => {
      const match = s.stocktakeNo.match(/STK-(\d+)/);
      return match ? parseInt(match[1]) : 0;
    });
    const nextNumber = Math.max(0, ...existingNumbers) + 1;
    return `${prefix}-${String(nextNumber).padStart(5, "0")}`;
  };

  const selectedLocationId =
    locations.find(
      (l) =>
        l.location_name?.trim().toLowerCase() ===
        newStocktakeLocation?.trim().toLowerCase()
    )?.id;

  console.log("Selected Location:", newStocktakeLocation);
  console.log("Selected Location ID:", selectedLocationId);
  console.log("Inventory Items:", inventoryItems.length);

  const itemCount = inventoryItems.filter((item) => {
    if (newStocktakeLocation === "All Locations") return true;
    if (!selectedLocationId) return false;
    return item.location_id === selectedLocationId;
  }).length;


const handleCreateStocktake = async () => {
  if (!newStocktakeName.trim()) {
    toast({
      title: "Validation Error",
      description: "Please enter a stocktake name",
      variant: "destructive",
    });
    return;
  }

  const selectedLoc = locations.find(
    (l) => l.location_name === newStocktakeLocation
  );

  const filteredInventory = inventoryItems.filter((item) => {
    if (!selectedLocationId) return true;
    return item.location_id === selectedLocationId;
  });

  const items = filteredInventory.map((item) => ({
    id: item.id,
    itemCode: item.item_code ?? item.itemCode ?? "",
    itemName: item.item_name ?? item.itemName ?? "",
    systemQty: Number(item.quantityOnHand ?? 0),
    countedQty: null,
    variance: 0,
    varianceValue: 0,
    unitCost: Number(item.unit_cost ?? 0),
    uom: item.uom ?? "EA",
    counted: false,
    barcode: item.barcode ?? "",
  }));

  const payload = {
    id: crypto.randomUUID(),
    stocktake_no: generateStocktakeNo(),
    name: newStocktakeName,
    status: "Draft",
    createdAt: new Date().toISOString(),
    location: newStocktakeLocation,
    location_id: selectedLoc?.id,
    countedItems: 0,
    totalItems: items.length,
    varianceValue: 0,
    notes: newStocktakeNotes,
    items,
  };

  try {
    // ✅ AXIOS CALL (replaces fetch)
    const { data: savedRaw } = await axios.post(
      "/api/stocktakes",
      payload,
      {
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
      }
    );

    const saved = {
      id: savedRaw.id,
      stocktakeNo: savedRaw.stocktake_no,
      name: savedRaw.name,
      status: savedRaw.status,
      createdAt: savedRaw.created_at,
      location: savedRaw.location,
      location_id: savedRaw.location_id,
      countedItems: savedRaw.counted_items,
      totalItems: savedRaw.total_items,
      variance: savedRaw.variance ?? 0,
      varianceValue: savedRaw.variance_value,
      notes: savedRaw.notes,
      items: savedRaw.items ?? [],
    };

    setStocktakes((prev) => [...prev, saved]);

    toast({
      title: "Stocktake Created",
      description: `${saved.stocktakeNo} created with ${saved.totalItems} items`,
    });

    setNewStocktakeName("");
    setNewStocktakeLocation("All Locations");
    setNewStocktakeNotes("");
    setIsCreateDialogOpen(false);

  } catch (error: any) {
    console.error("Error creating stocktake:", error);

    toast({
      title: "Error",
      description:
        error?.response?.data?.message || error.message || "Failed to create stocktake",
      variant: "destructive",
    });
  }
};
  const handleStartCount = (stocktake: Stocktake) => {
    console.log("====================================");
    console.log("👉 RAW STOCKTAKE:", stocktake);
    console.log("👉 STOCKTAKE ITEMS:", stocktake.items);
    console.log("👉 INVENTORY ITEMS COUNT:", inventoryItems.length);
    console.log("====================================");

    setSelectedStocktake(stocktake);

    const enrichedItems = (stocktake.items || []).map((item) => {
      console.log("RAW ITEM:", item);

      // 🔥 FIX: support multiple backend formats
      const itemCode = item.item_code ?? item.itemCode ?? "";
      const itemName = item.item_name ?? item.itemName ?? "";

      const master = inventoryItems.find(
        (i) => (i.item_code ?? i.itemCode) === itemCode
      );

      const systemQty =
        item.systemQty ??
        item.quantity_on_hand ??
        item.qty ??
        0;

      const countedQty = item.countedQty ?? 0;

      const variance = countedQty - systemQty;

      const unitCost =
        item.unitCost ??
        master?.unit_cost ??
        0;

      const itemMode =
        item.itemMode ??
        item.item_mode ??
        master?.itemMode ??
        master?.item_mode ??
        null;

      return {
        ...item,

        // ✅ guaranteed fields for table
        itemCode: itemCode || "MISSING_CODE",
        itemName: itemName || master?.item_name || "MISSING_NAME",

        systemQty,
        countedQty,

        variance,
        varianceValue: variance * unitCost,

        unitCost,
        itemMode,
        batchNumber: item.batch_number ?? item.batchNumber ?? undefined,

        counted: item.counted ?? false,

        status:
          countedQty === systemQty
            ? "Matched"
            : countedQty > systemQty
              ? "Over"
              : countedQty < systemQty && countedQty > 0
                ? "Short"
                : "Pending",
      };
    });

    console.log("🔥 FINAL ENRICHED ITEMS ARRAY:", enrichedItems);

    setCountItems(enrichedItems);
    setIsCountDialogOpen(true);
    loadBatchesByItem();

    // update status
    if (stocktake.status === "Draft") {
      setStocktakes((prev) =>
        prev.map((s) =>
          s.id === stocktake.id ? { ...s, status: "In Progress" } : s
        )
      );
    }

    console.log("====================================");
  };

  const handleViewStocktake = (stocktake: Stocktake) => {
    setSelectedStocktake(stocktake);
    setIsViewDialogOpen(true);
  };

  const handleCountQtyChange = (itemId: string, qty: number | null) => {
    setCountItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        // A physical count can't be negative — the input's min={0} is only
        // a spinner hint and doesn't stop someone typing "-2" directly.
        const countedQty = qty !== null ? Math.max(0, qty) : null;
        const variance = countedQty !== null ? countedQty - item.systemQty : 0;
        const varianceValue = variance * item.unitCost;
        return {
          ...item,
          countedQty,
          variance,
          varianceValue,
          counted: countedQty !== null,
        };
      })
    );
  };

  const handleBatchNumberChange = (itemId: string, batchNumber: string) => {
    setCountItems((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, batchNumber: batchNumber === "none" ? undefined : batchNumber } : item
      )
    );
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput.trim()) return;

    const matchedItem = countItems.find(
      (item) =>
        item.barcode?.toLowerCase() === barcodeInput.toLowerCase() ||
        item.itemCode.toLowerCase() === barcodeInput.toLowerCase()
    );

    if (matchedItem) {
      // Increment count by 1 or set to 1 if not counted
      const newQty = (matchedItem.countedQty ?? 0) + 1;
      handleCountQtyChange(matchedItem.id, newQty);
      toast({
        title: "Item Scanned",
        description: `${matchedItem.itemCode} - Count: ${newQty}`,
      });
    } else {
      toast({
        title: "Item Not Found",
        description: `No item found with barcode/code: ${barcodeInput}`,
        variant: "destructive",
      });
    }

    setBarcodeInput("");
    barcodeInputRef.current?.focus();
  };

  const handleSaveCount = async () => {
    if (!selectedStocktake) return;

    const countedCount = countItems.filter((i) => i.counted).length;
    const totalVariance = countItems.reduce((sum, i) => sum + i.varianceValue, 0);

    const updatedStocktake: Stocktake = {
      ...selectedStocktake,
      items: countItems,
      status: selectedStocktake.status === "Draft" ? "In Progress" : selectedStocktake.status,
      countedItems: countedCount,
      varianceValue: totalVariance,
    };

    try {
      // Previously this only updated local React state — a refresh or
      // closing the dialog silently lost any partial count. Persisting via
      // the same PUT the completion flow uses (just without status
      // "Completed", which is what gates the stock-posting logic
      // server-side) is what actually makes "count some now, come back
      // later" work.
      await axios.put(`/api/stocktakes/${selectedStocktake.id}`, {
        status: updatedStocktake.status,
        countedItems: countedCount,
        variance: countItems.reduce((sum, i) => sum + (i.variance || 0), 0),
        varianceValue: totalVariance,
        items: countItems.map((i) => ({
          id: i.id,
          itemCode: i.itemCode,
          itemName: i.itemName,
          systemQty: i.systemQty,
          countedQty: i.countedQty,
          variance: i.variance,
          varianceValue: i.varianceValue,
          unitCost: i.unitCost,
          uom: i.uom,
          counted: i.counted,
          batch_number: i.batchNumber || undefined,
        })),
      });

      setStocktakes((prev) => prev.map((s) => (s.id === selectedStocktake.id ? updatedStocktake : s)));
      setSelectedStocktake(updatedStocktake);

      toast({
        title: "Count Saved",
        description: `${countedCount}/${countItems.length} items counted`,
      });
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.response?.data?.message || "Failed to save progress",
        variant: "destructive",
      });
    }
  };

  const handleCompleteStocktake = async () => {
    console.log("🚀 START COMPLETE STOCKTAKE");

    if (!selectedStocktake) {
      console.warn("❌ selectedStocktake is null");
      return;
    }

    const uncountedItems = countItems.filter((i) => !i.counted);

    if (uncountedItems.length > 0) {
      toast({
        title: "Incomplete Count",
        description: `${uncountedItems.length} items have not been counted yet`,
        variant: "destructive",
      });
      return;
    }

    try {
      console.log("🔄 Completing stocktake...");

      // Posting counted quantities to real InventoryStock rows (and
      // logging the StockTransaction for each variance) now happens
      // server-side, atomically, keyed by item_code — see
      // StocktakeController::update(). This used to be a non-atomic loop
      // of GET/PUT calls from here, keyed on a client-side item id that
      // was fake for items added mid-count, so those silently failed to
      // post; a single PUT below is all that's needed now.
      for (const item of countItems) {
        const systemQty = item.systemQty ?? 0;
        const countedQty = item.countedQty ?? systemQty;
        const variance = countedQty - systemQty;
        const varianceValue = variance * (item.unitCost || 0);

        item.countedQty = countedQty;
        item.variance = variance;
        item.varianceValue = varianceValue;
        item.status =
          countedQty === systemQty
            ? "Matched"
            : countedQty > systemQty
              ? "Over"
              : "Short";
      }

      const totalVariance = countItems.reduce(
        (sum, i) => sum + (i.variance || 0),
        0
      );

      // -------------------------------
      // 🔥 SAVE STOCKTAKE TO BACKEND
      // -------------------------------
      const response = await axios.put(`/api/stocktakes/${selectedStocktake.id}`, {
        status: "Completed",
        completedAt: new Date().toISOString(),
        countedItems: countItems.filter((i) => i.counted).length,
        variance: totalVariance,
        varianceValue: countItems.reduce(
          (sum, i) => sum + (i.varianceValue || 0),
          0
        ),
        items: countItems.map((i) => ({
          id: i.id,
          itemCode: i.itemCode,
          itemName: i.itemName,
          systemQty: i.systemQty,
          countedQty: i.countedQty,
          variance: i.variance,
          varianceValue: ((i.countedQty ?? 0) - (i.systemQty ?? 0)) * (i.unitCost || 0),
          unitCost: i.unitCost,
          uom: i.uom,
          counted: i.counted,
          batch_number: i.batchNumber || undefined,
        })), // 👈 THIS SAVES COUNTED QTY + VARIANCE + STATUS
      });

      // The backend recalculates variance against LIVE stock rather than
      // trusting our (possibly stale, days-old) systemQty snapshot — if
      // stock moved since this stocktake was created, it tells us here
      // instead of silently posting against the stale number.
      const staleWarnings: Array<{ item_code: string; item_name: string; expected: number; actual: number }> =
        response.data?.stale_warnings ?? [];
      if (staleWarnings.length > 0) {
        toast({
          title: "Some quantities changed since this count started",
          description: staleWarnings
            .map((w) => `${w.item_name || w.item_code}: expected ${w.expected}, now ${w.actual} — variance recalculated`)
            .join("; "),
        });
      }

      // -------------------------------
      // 🔥 UPDATE UI
      // -------------------------------
      const completedStocktake = {
        ...selectedStocktake,
        items: countItems,
        status: "Completed",
        completedAt: new Date().toISOString(),
        countedItems: countItems.length,
        varianceValue: countItems.reduce(
          (sum, i) => sum + (i.varianceValue || 0),
          0
        ),
      };

      setStocktakes((prev) =>
        prev.map((s) =>
          s.id === selectedStocktake.id ? completedStocktake : s
        )
      );

      toast({
        title: "Stocktake Completed",
        description: "Inventory + Stocktake updated successfully",
      });

      setIsCountDialogOpen(false);
      setSelectedStocktake(null);
    } catch (error: any) {
      console.error("❌ ERROR completing stocktake");
      console.error(error.response?.data || error.message);

      toast({
        title: "Error",
        description: error.message || "Failed to complete stocktake",
        variant: "destructive",
      });
    }
  };

  const handleDeleteStocktake = async (id: string) => {
    try {
      await axios.delete(`/api/stocktakes/${id}`);

      setStocktakes((prev) => prev.filter((s) => s.id !== id));

      toast({
        title: "Stocktake Deleted",
        description: "Stocktake has been removed successfully",
      });
    } catch (error: any) {
      console.error("Delete error:", error);

      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to delete stocktake",
        variant: "destructive",
      });
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
      Draft: "outline",
      "In Progress": "secondary",
      Completed: "default",
      Cancelled: "destructive",
    };
    return <Badge variant={variants[status] || "outline"}>{status}</Badge>;
  };

  const search = (countSearchTerm ?? "").toLowerCase();

  const filteredCountItems = countItems.filter((item) => {
    const code = item.itemCode?.toLowerCase() ?? "";
    const name = item.itemName?.toLowerCase() ?? "";

    return code.includes(search) || name.includes(search);
  });

  // Find inventory items that match search but aren't in count items yet (for adding)
const normalizedSearchTerm = countSearchTerm.trim().toLowerCase();

const matchingInventoryItems = normalizedSearchTerm
  ? inventoryItems.filter((inv) => {
      const code = (inv.item_code ?? "").toLowerCase();
      const name = (inv.item_name ?? "").toLowerCase();

      return (
        (code.includes(normalizedSearchTerm) ||
          name.includes(normalizedSearchTerm)) &&
        !countItems.some((ci) => ci.itemCode === inv.item_code)
      );
    })
  : [];

  // Add item from inventory to stocktake count
  const handleAddItemToCount = (inventoryItem: any) => {
    const newItem: StocktakeItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      itemCode: inventoryItem.item_code,
      itemName: inventoryItem.item_name,
      systemQty: inventoryItem.quantity_on_hand || 0,
      countedQty: null,
      variance: 0,
      varianceValue: 0,
      unitCost: inventoryItem.unit_cost || 0,
      uom: "EA",
      counted: false,
      barcode: inventoryItem.barcode || "",
    };
    setCountItems((prev) => [...prev, newItem]);
    setCountSearchTerm(""); // Clear search after adding
    toast({
      title: "Item Added",
      description: `${inventoryItem.item_code} added to stocktake`,
    });
  };

  const filteredStocktakes = stocktakes.filter((s) => {
    const search = searchTerm.toLowerCase();
    if (search && !(s.stocktakeNo?.toLowerCase().includes(search) || s.name?.toLowerCase().includes(search))) return false;
    if (statusFilter !== "all" && s.status !== statusFilter) return false;
    if (dateFrom || dateTo) {
      const d = s.createdAt ? new Date(s.createdAt) : null;
      if (!d || isNaN(d.getTime())) return false;
      if (dateFrom) {
        const from = new Date(dateFrom);
        from.setHours(0, 0, 0, 0);
        if (d < from) return false;
      }
      if (dateTo) {
        const to = new Date(dateTo);
        to.setHours(23, 59, 59, 999);
        if (d > to) return false;
      }
    }
    return true;
  });

  const hasActiveFilters = !!searchTerm || statusFilter !== "all" || !!dateFrom || !!dateTo;

  const clearFilters = () => {
    setSearchTerm("");
    setStatusFilter("all");
    setDateFrom("");
    setDateTo("");
  };

  const exportRows = () =>
    filteredStocktakes.map((s) => ({
      "Stocktake No": s.stocktakeNo,
      Name: s.name,
      Location: s.location,
      Status: s.status,
      Progress: `${s.countedItems}/${s.totalItems}`,
      Variance: Number(s.varianceValue ?? 0),
      Created: s.createdAt ? format(new Date(s.createdAt), "MMM dd, yyyy") : "-",
    }));

  const exportXLSX = () => {
    const rows = exportRows();
    if (!rows.length) {
      toast({ title: "No data", description: "Nothing to export for this filter.", variant: "destructive" });
      return;
    }
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(workbook, worksheet, "Stocktakes");
    XLSX.writeFile(workbook, `stocktakes_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast({ title: "Exported", description: "Stocktakes exported to XLSX." });
  };

  const exportPDF = () => {
    const rows = exportRows();
    if (!rows.length) {
      toast({ title: "No data", description: "Nothing to export for this filter.", variant: "destructive" });
      return;
    }
    const doc = new jsPDF({ orientation: "landscape" });
    doc.setFontSize(14);
    doc.text("Stocktakes", 14, 15);
    const head = [Object.keys(rows[0])];
    const body = rows.map((r) => Object.values(r).map((v) => String(v ?? "")));
    autoTable(doc, { head, body, startY: 22, styles: { fontSize: 8, cellPadding: 2 }, headStyles: { fillColor: [37, 99, 235] } });
    doc.save(`stocktakes_${new Date().toISOString().slice(0, 10)}.pdf`);
    toast({ title: "Exported", description: "Stocktakes exported to PDF." });
  };

  const stats = {
    total: stocktakes.length,
    inProgress: stocktakes.filter((s) => s.status === "In Progress").length,
    completed: stocktakes.filter((s) => s.status === "Completed").length,
    totalVariance: stocktakes
      .filter((s) => s.status === "Completed")
     .reduce((sum, s) => sum + Number(s.varianceValue || 0), 0),
  };

  return (
    <div className="space-y-4">
      {/* Stats Cards */}
      <div className="grid grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <ClipboardList className="h-8 w-8 text-primary" />
              <div>
                <p className="text-sm text-muted-foreground">Total Stocktakes</p>
                <p className="text-2xl font-bold">{stats.total}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <Play className="h-8 w-8 text-blue-500" />
              <div>
                <p className="text-sm text-muted-foreground">In Progress</p>
                <p className="text-2xl font-bold">{stats.inProgress}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <CheckCircle className="h-8 w-8 text-green-500" />
              <div>
                <p className="text-sm text-muted-foreground">Completed</p>
                <p className="text-2xl font-bold">{stats.completed}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <BarChart3 className={`h-8 w-8 ${stats.totalVariance < 0 ? "text-destructive" : "text-green-500"}`} />
              <div>
                <p className="text-sm text-muted-foreground">Total Variance</p>
                <p className={`text-2xl font-bold ${stats.totalVariance < 0 ? "text-destructive" : ""}`}>
                  ${Number(stats.totalVariance || 0).toFixed(2)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h3 className="text-lg font-semibold">Stocktakes</h3>
          <p className="text-sm text-muted-foreground">Physical inventory counts and adjustments</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" title="Export XLSX" onClick={exportXLSX}>
            <Download className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" title="Export PDF" onClick={exportPDF}>
            <FileText className="h-4 w-4" />
          </Button>
          <Button onClick={() => setIsCreateDialogOpen(true)}>
            <Plus className="h-4 w-4 mr-2" />
            New Stocktake
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search stocktakes..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex items-center gap-1 flex-wrap">
          {(["all", "Draft", "In Progress", "Completed", "Cancelled"] as const).map((s) => (
            <Button key={s} size="sm" variant={statusFilter === s ? "default" : "outline"} onClick={() => setStatusFilter(s)}>
              {s === "all" ? "All" : s}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <div>
            <Label className="text-[10px] text-muted-foreground">From</Label>
            <Input type="date" className="h-8 w-36" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </div>
          <div>
            <Label className="text-[10px] text-muted-foreground">To</Label>
            <Input type="date" className="h-8 w-36" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
        </div>
        {hasActiveFilters && (
          <Button size="sm" variant="ghost" onClick={clearFilters}>
            <X className="h-3.5 w-3.5 mr-1" /> Clear
          </Button>
        )}
      </div>

      {/* Stocktakes List */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Stocktake No</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Progress</TableHead>
                <TableHead>Variance</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredStocktakes.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    {hasActiveFilters
                      ? "No stocktakes match the selected filters."
                      : 'No stocktakes found. Click "New Stocktake" to create one.'}
                  </TableCell>
                </TableRow>
              ) : (
                filteredStocktakes.map((stocktake) => (
                  <TableRow key={stocktake.id}>
                    <TableCell className="font-mono">{stocktake.stocktakeNo}</TableCell>
                    <TableCell>{stocktake.name}</TableCell>
                    <TableCell>{stocktake.location}</TableCell>
                    <TableCell>{getStatusBadge(stocktake.status)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className="w-24 h-2 bg-muted rounded-full overflow-hidden">
                          <div
                            className="h-full bg-primary transition-all"
                            style={{
                              width: `${stocktake.totalItems > 0 ? (stocktake.countedItems / stocktake.totalItems) * 100 : 0}%`,
                            }}
                          />
                        </div>
                        <span className="text-sm text-muted-foreground">
                          {stocktake.countedItems}/{stocktake.totalItems}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className={stocktake.varianceValue < 0 ? "text-destructive" : ""}>
                      ${Number(stocktake.varianceValue ?? 0).toFixed(2)}
                    </TableCell>
                    <TableCell>
                      {stocktake.createdAt
                        ? format(new Date(stocktake.createdAt), "MMM dd, yyyy")
                        : "--"}
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        {stocktake.status !== "Completed" && stocktake.status !== "Cancelled" && (
                          <Button variant="outline" size="sm" onClick={() => handleStartCount(stocktake)}>
                            <ScanLine className="h-4 w-4 mr-1" />
                            Count
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => handleViewStocktake(stocktake)}>
                          <Eye className="h-4 w-4" />
                        </Button>
                        {stocktake.status === "Draft" && (
                          <Button variant="ghost" size="sm" onClick={() => handleDeleteStocktake(stocktake.id)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Create Stocktake Dialog */}
      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create New Stocktake</DialogTitle>
            <DialogDescription>Set up a new physical inventory count</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Stocktake Name *</Label>
              <Input
                value={newStocktakeName}
                onChange={(e) => setNewStocktakeName(e.target.value)}
                placeholder="e.g., Monthly Full Count - January 2026"
              />
            </div>

            <div className="space-y-2">
              <Label>Location</Label>
              <Select value={newStocktakeLocation} onValueChange={setNewStocktakeLocation}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All Locations">All Locations</SelectItem>
                  {locations.filter(loc => loc.location_name).map((loc) => (
                    <SelectItem key={loc.id} value={loc.location_name}>
                      {loc.location_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Notes</Label>
              <Textarea
                value={newStocktakeNotes}
                onChange={(e) => setNewStocktakeNotes(e.target.value)}
                placeholder="Any additional notes..."
                rows={3}
              />
            </div>

            <div className="bg-muted/50 p-3 rounded-lg">
              <p className="text-sm text-muted-foreground">
                <Package className="h-4 w-4 inline mr-1" />
                {itemCount} items will be included in this stocktake
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateStocktake}>Create Stocktake</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Count Dialog */}
      <Dialog open={isCountDialogOpen} onOpenChange={setIsCountDialogOpen}>
        <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5" />
              {selectedStocktake?.stocktakeNo} - {selectedStocktake?.name}
            </DialogTitle>
            <DialogDescription>
              Count physical inventory and record quantities
            </DialogDescription>
          </DialogHeader>

          <Tabs defaultValue="count" className="flex-1 flex flex-col min-h-0">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="count">
                <Package className="h-4 w-4 mr-2" />
                Item List
              </TabsTrigger>
              <TabsTrigger value="scan">
                <ScanLine className="h-4 w-4 mr-2" />
                Barcode Scan
              </TabsTrigger>
            </TabsList>

            <TabsContent value="count" className="flex-1 flex flex-col min-h-0 mt-4">
              <div className="flex items-center gap-2 mb-4">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={countSearchTerm}
                    onChange={(e) => setCountSearchTerm(e.target.value)}
                    placeholder="Search or enter item code to add..."
                    className="pl-9"
                  />
                </div>
                <Badge variant="outline">
                  {countItems.filter((i) => i.counted).length}/{countItems.length} Counted
                </Badge>
              </div>

              {/* Show matching inventory items to add */}
              {matchingInventoryItems.length > 0 && (
                <Card className="mb-4 border-primary/50 bg-primary/5">
                  <CardContent className="p-3">
                    <p className="text-sm font-medium mb-2 flex items-center gap-2">
                      <Plus className="h-4 w-4" />
                      Add items from inventory:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {matchingInventoryItems.slice(0, 5).map((inv) => (
                        <Button
                          key={inv.id}
                          variant="outline"
                          size="sm"
                          onClick={() => handleAddItemToCount(inv)}
                          className="text-xs"
                        >
                          <Plus className="h-3 w-3 mr-1" />
                          {inv.item_code} - {inv.item_name}
                        </Button>
                      ))}
                      {matchingInventoryItems.length > 5 && (
                        <span className="text-xs text-muted-foreground self-center">
                          +{matchingInventoryItems.length - 5} more
                        </span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Show message when no items match */}
              {countSearchTerm.trim() && filteredCountItems.length === 0 && matchingInventoryItems.length === 0 && (
                <Card className="mb-4 border-amber-500/50 bg-amber-500/5">
                  <CardContent className="p-3">
                    <p className="text-sm text-amber-700 dark:text-amber-400">
                      <AlertTriangle className="h-4 w-4 inline mr-2" />
                      No items found matching "{countSearchTerm}"
                    </p>
                  </CardContent>
                </Card>
              )}

              <ScrollArea className="flex-1 border rounded-lg">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead>Item Code</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">System Qty</TableHead>
                      <TableHead className="text-right">Counted Qty</TableHead>
                      <TableHead className="text-right">Variance</TableHead>
                      <TableHead className="text-right">Variance Value</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Batch</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredCountItems.length === 0 && !countSearchTerm.trim() && (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                          No items in stocktake. Use the search field to add items.
                        </TableCell>
                      </TableRow>
                    )}
                    {filteredCountItems.map((item) => (
                      <TableRow
                        key={item.id}
                        className={
                          item.counted
                            ? item.variance !== 0
                              ? "bg-amber-50 dark:bg-amber-950/20"
                              : "bg-green-50 dark:bg-green-950/20"
                            : ""
                        }
                      >
                        <TableCell className="font-mono">{item.itemCode}</TableCell>
                        <TableCell>{item.itemName}</TableCell>
                        <TableCell className="text-right">{item.systemQty}</TableCell>
                        <TableCell className="text-right">
                          <Input
                            type="number"
                            min={0}
                            value={item.countedQty ?? ""}
                            onChange={(e) =>
                              handleCountQtyChange(
                                item.id,
                                e.target.value === "" ? null : parseFloat(e.target.value) || 0
                              )
                            }
                            className="w-24 text-right"
                            placeholder="--"
                          />
                        </TableCell>
                        <TableCell
                          className={`text-right font-medium ${item.variance < 0
                              ? "text-destructive"
                              : item.variance > 0
                                ? "text-green-600"
                                : ""
                            }`}
                        >
                          {item.countedQty !== null
                            ? (item.variance > 0 ? "+" : "") + item.variance
                            : "--"}
                        </TableCell>
                        <TableCell
                          className={`text-right ${item.varianceValue < 0 ? "text-destructive" : ""}`}
                        >
                          {item.countedQty !== null
                            ? `$${(item.varianceValue ?? 0).toFixed(2)}`
                            : "--"}
                        </TableCell>
                        <TableCell>
                          {item.counted ? (
                            item.variance === 0 ? (
                              <CheckCircle className="h-4 w-4 text-green-500" />
                            ) : (
                              <AlertTriangle className="h-4 w-4 text-amber-500" />
                            )
                          ) : (
                            <span className="text-muted-foreground">--</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {item.itemMode === "batch" ? (
                            (() => {
                              const available = batchesByItem.get(item.itemCode);
                              if (!available || available.length === 0) {
                                return <span className="text-xs text-muted-foreground">—</span>;
                              }
                              return (
                                <Select
                                  value={item.batchNumber || "none"}
                                  onValueChange={(v) => handleBatchNumberChange(item.id, v)}
                                >
                                  <SelectTrigger className="h-8 w-36 text-xs">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="none">Not attributed</SelectItem>
                                    {available.map((b) => (
                                      <SelectItem key={b.batch_number} value={b.batch_number}>
                                        {b.batch_number} ({b.quantity})
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              );
                            })()
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollArea>
            </TabsContent>

            <TabsContent value="scan" className="flex-1 flex flex-col min-h-0 mt-4">
              <Card className="mb-4">
                <CardContent className="p-4">
                  <form onSubmit={handleBarcodeSubmit} className="flex gap-2">
                    <div className="flex-1">
                      <Label className="text-sm text-muted-foreground mb-1 block">
                        Scan barcode or enter item code
                      </Label>
                      <Input
                        ref={barcodeInputRef}
                        value={barcodeInput}
                        onChange={(e) => setBarcodeInput(e.target.value)}
                        placeholder="Scan barcode..."
                        className="text-lg"
                        autoFocus
                      />
                    </div>
                    <Button type="submit" className="self-end">
                      <ScanLine className="h-4 w-4 mr-2" />
                      Add Count
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card className="flex-1">
                <CardHeader className="py-3">
                  <CardTitle className="text-sm">Recently Scanned</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <ScrollArea className="h-[300px]">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Item Code</TableHead>
                          <TableHead>Description</TableHead>
                          <TableHead className="text-right">Count</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {countItems
                          .filter((i) => i.counted)
                          .map((item) => (
                            <TableRow key={item.id}>
                              <TableCell className="font-mono">{item.itemCode}</TableCell>
                              <TableCell>{item.itemName}</TableCell>
                              <TableCell className="text-right font-bold">{item.countedQty}</TableCell>
                            </TableRow>
                          ))}
                      </TableBody>
                    </Table>
                  </ScrollArea>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>

          {/* Footer */}
          <div className="flex items-center justify-between pt-4 border-t mt-4">
            <div className="text-sm text-muted-foreground">
              Total Variance:{" "}
              <span className={countItems.reduce((sum, i) => sum + i.varianceValue, 0) < 0 ? "text-destructive" : "text-green-600"}>
                {`$${countItems.reduce((sum, i) => sum + (i.varianceValue ?? 0), 0).toFixed(2)}`}
              </span>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setIsCountDialogOpen(false)}>
                Close
              </Button>
              <Button variant="secondary" onClick={handleSaveCount}>
                <FileText className="h-4 w-4 mr-2" />
                Save Progress
              </Button>
              <Button onClick={handleCompleteStocktake}>
                <CheckCircle className="h-4 w-4 mr-2" />
                Complete & Post Adjustments
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* View Dialog */}
      <Dialog open={isViewDialogOpen} onOpenChange={setIsViewDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>
              {selectedStocktake?.stocktakeNo} - {selectedStocktake?.name}
            </DialogTitle>
            <DialogDescription>
              {selectedStocktake?.status === "Completed"
                ? `Completed on ${selectedStocktake?.completedAt ? format(new Date(selectedStocktake.completedAt), "MMM dd, yyyy HH:mm") : "N/A"}`
                : `Status: ${selectedStocktake?.status}`}
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="flex-1">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item Code</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">System Qty</TableHead>
                  <TableHead className="text-right">Counted Qty</TableHead>
                  <TableHead className="text-right">Variance</TableHead>
                  <TableHead className="text-right">Variance Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {selectedStocktake?.items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-mono">{item.itemCode}</TableCell>
                    <TableCell>{item.itemName}</TableCell>
                    <TableCell className="text-right">{item.systemQty}</TableCell>
                    <TableCell className="text-right">{item.countedQty ?? "--"}</TableCell>
                    <TableCell
                      className={`text-right ${item.variance < 0 ? "text-destructive" : item.variance > 0 ? "text-green-600" : ""
                        }`}
                    >
                      {item.countedQty !== null
                        ? (item.variance > 0 ? "+" : "") + item.variance
                        : "--"}
                    </TableCell>
                    <TableCell className={`text-right ${item.varianceValue < 0 ? "text-destructive" : ""}`}>
                      {item.countedQty !== null
                        ? `$${Number(item.varianceValue || 0).toFixed(2)}`
                        : "--"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ScrollArea>

          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setIsViewDialogOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default StocktakesTab;
