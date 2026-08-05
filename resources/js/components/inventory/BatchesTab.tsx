import { Fragment, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import StatCard from "@/components/StatCard";
import {
  Plus, X, Package as PackageIcon, AlertTriangle, TrendingDown, Download, FileText, Trash2, Eye, Pencil,
  PackageSearch, Check, ToggleRight, Truck, Layers, Send, History, ArrowRight, ArrowUpDown,
  Boxes, CheckCircle2, Warehouse, Wrench, MapPin,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import axios from "axios";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

type LocationRow = { id: string; location_name: string };

type BatchRow = {
  id: string;
  item_code: string;
  item_name: string;
  item_type: string;
  batch_number: string;
  batch_date: string | null;
  quantity: number;
  location_id: string | null;
  location_name: string | null;
  expiration_date: string | null;
  days_to_expiry: number | null;
  notes: string | null;
  created_at: string;
  is_synthetic: false;
};

type UnbatchedRow = {
  id: number | string;
  item_code: string;
  item_name: string;
  item_type: string;
  item_mode: string | null;
  uom: string | null;
  quantity: number;
  has_batches: boolean;
  show_by_default: boolean;
  is_synthetic: true;
};

type Row = BatchRow | UnbatchedRow;

type Stats = { total_batches: number; active_batches: number; expiring_soon: number; total_stock: number };

type GroupItem = { item_code: string; item_name: string; quantity: number; expiration_date: string };

type BatchTransaction = {
  id: string;
  item_code: string;
  batch_number: string;
  transaction_type: string;
  quantity: number;
  balance_after: number;
  reference_type: string | null;
  reference_number: string | null;
  created_at: string;
};

const round3 = (n: number) => Math.round(n * 1000) / 1000;

// Colored icon per reference type, matching each source flow — mirrors the
// "colored circle per document type" convention (Transfer Order, Invoice,
// Inventory Adjustment, ...) from the batch history reference UI this
// section is modeled on.
const referenceStyle = (referenceType: string | null) => {
  switch (referenceType) {
    case "GRN":
      return { Icon: Truck, bg: "bg-emerald-100", fg: "text-emerald-700" };
    case "Job":
      return { Icon: Wrench, bg: "bg-blue-100", fg: "text-blue-700" };
    default:
      return { Icon: FileText, bg: "bg-purple-100", fg: "text-purple-700" };
  }
};

const HistoryRow = ({ t }: { t: BatchTransaction }) => {
  const { Icon, bg, fg } = referenceStyle(t.reference_type);
  return (
    <div className="flex items-center gap-3 px-3 py-2.5 text-sm">
      <div className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${bg} ${fg}`}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-medium truncate">
          {t.reference_type && t.reference_number ? `${t.reference_type} · ${t.reference_number}` : "Manual adjustment"}
        </p>
        <p className="text-xs text-muted-foreground mt-0.5 font-mono">{t.item_code}</p>
        <p className="text-xs text-muted-foreground">{new Date(t.created_at).toLocaleString()}</p>
      </div>
      <div className="text-right shrink-0">
        <p className={`font-semibold tabular-nums ${t.quantity < 0 ? "text-red-600" : "text-emerald-600"}`}>
          {t.quantity > 0 ? "+" : ""}{t.quantity}
        </p>
        <p className="text-xs text-muted-foreground">bal. {t.balance_after}</p>
      </div>
    </div>
  );
};

const BatchesTab = () => {
  const { toast } = useToast();
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [unbatched, setUnbatched] = useState<UnbatchedRow[]>([]);
  const [stats, setStats] = useState<Stats>({ total_batches: 0, active_batches: 0, expiring_soon: 0, total_stock: 0 });
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [trackingEnabled, setTrackingEnabled] = useState(true);

  const [enablePickerOpen, setEnablePickerOpen] = useState(false);
  const [enablePickItemCode, setEnablePickItemCode] = useState("");
  const [enabling, setEnabling] = useState(false);

  const [typeFilter, setTypeFilter] = useState<"all" | "Product" | "Material">("all");
  const [showEmpty, setShowEmpty] = useState(false);
  const [locationFilter, setLocationFilter] = useState<string>("all");
  const [sortByExpiry, setSortByExpiry] = useState(false);
  const [colName, setColName] = useState("");
  const [colItemCode, setColItemCode] = useState("");
  const [colBatchNumber, setColBatchNumber] = useState("");
  const [colInStock, setColInStock] = useState("");
  const [colExpiration, setColExpiration] = useState("");
  const [colCreated, setColCreated] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingBatchNumber, setEditingBatchNumber] = useState<string | null>(null);
  const [editingOriginalRows, setEditingOriginalRows] = useState<BatchRow[]>([]);
  const [viewingBatchNumber, setViewingBatchNumber] = useState<string | null>(null);
  const [historyRows, setHistoryRows] = useState<BatchTransaction[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [batchNumber, setBatchNumber] = useState("");
  const [batchDate, setBatchDate] = useState("");
  const [batchLocationId, setBatchLocationId] = useState<string>("none");
  const [notes, setNotes] = useState("");
  const [groupItems, setGroupItems] = useState<GroupItem[]>([]);
  const [pick, setPick] = useState({ item_code: "", quantity: 0, expiration_date: "" });
  const [saving, setSaving] = useState(false);

  const loadBatches = async () => {
    try {
      setLoading(true);
      const res = await axios.get("/api/batches");
      setBatches(res.data?.batches ?? []);
      setUnbatched(res.data?.unbatched ?? []);
      setStats(res.data?.stats ?? { total_batches: 0, active_batches: 0, expiring_soon: 0, total_stock: 0 });
      setTrackingEnabled(!!res.data?.tracking_enabled);
    } catch (error: any) {
      toast({ title: "Failed to load batches", description: error.response?.data?.message || error.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const loadLocations = async () => {
    const res = await axios.get("/api/locations");
    setLocations(res.data?.data ?? []);
  };

  useEffect(() => { loadBatches(); loadLocations(); }, []);

  // When editing an existing group, its own current quantities are still
  // "available" to keep — the server frees them the moment the group is
  // replaced, so add them back on top of the normal unbatched remainder.
  const eligibleItems = useMemo(() => {
    // Matches ItemBatchController::validateLine — only items with batch
    // tracking actually enabled can be tagged into a batch (this used to be
    // looser than the backend check, letting a pick through here that the
    // server would then reject on submit).
    return unbatched
      .filter(u => u.item_mode === "batch")
      .map(u => {
        const heldByThisGroup = editingOriginalRows.find(r => r.item_code === u.item_code)?.quantity ?? 0;
        return { ...u, quantity: round3(u.quantity + heldByThisGroup) };
      })
      .filter(u => u.quantity > 0.0001);
  }, [unbatched, editingOriginalRows]);

  // Items already added to this group reduce what's still pickable for the rest of the group.
  const availableForPick = useMemo(
    () => eligibleItems
      .filter(i => !groupItems.some(g => g.item_code === i.item_code))
      .map(i => ({ ...i })),
    [eligibleItems, groupItems]
  );

  // Tracking-enabled items that don't show up in the picker above because
  // they have zero on-hand stock — nothing to manually tag yet. These fill
  // in automatically (no manual tagging needed) the moment they receive
  // real stock via GRN or a completed job.
  const zeroStockTrackedItems = useMemo(
    () => unbatched.filter(u => u.item_mode === "batch" && u.quantity <= 0.0001),
    [unbatched]
  );

  const resetDialog = () => {
    setEditingBatchNumber(null);
    setEditingOriginalRows([]);
    setBatchNumber(`B-${Date.now().toString().slice(-8)}`);
    setBatchDate(new Date().toISOString().slice(0, 10));
    setBatchLocationId("none");
    setNotes("");
    setGroupItems([]);
    setPick({ item_code: "", quantity: 0, expiration_date: "" });
  };

  const openDialog = () => {
    resetDialog();
    setDialogOpen(true);
  };

  const openEditDialog = (batchNum: string) => {
    const rows = batches.filter(b => b.batch_number === batchNum);
    if (rows.length === 0) return;
    setEditingBatchNumber(batchNum);
    setEditingOriginalRows(rows);
    setBatchNumber(rows[0].batch_number);
    setBatchDate(rows[0].batch_date ?? "");
    setBatchLocationId(rows[0].location_id ?? "none");
    setNotes(rows[0].notes ?? "");
    setGroupItems(rows.map(r => ({
      item_code: r.item_code, item_name: r.item_name, quantity: r.quantity, expiration_date: r.expiration_date ?? "",
    })));
    setPick({ item_code: "", quantity: 0, expiration_date: "" });
    setDialogOpen(true);
  };

  const addItemRow = () => {
    const src = eligibleItems.find(i => i.item_code === pick.item_code);
    if (!src || pick.quantity <= 0) {
      toast({ title: "Select an item and enter a quantity greater than zero", variant: "destructive" });
      return;
    }
    if (pick.quantity > src.quantity + 0.0001) {
      toast({ title: `Only ${src.quantity} of ${src.item_code} is unbatched`, variant: "destructive" });
      return;
    }
    if (groupItems.some(g => g.item_code === src.item_code)) {
      toast({ title: "This item is already in the batch", variant: "destructive" });
      return;
    }
    setGroupItems(prev => [...prev, {
      item_code: src.item_code, item_name: src.item_name, quantity: pick.quantity, expiration_date: pick.expiration_date,
    }]);
    setPick({ item_code: "", quantity: 0, expiration_date: "" });
  };

  const removeItemRow = (itemCode: string) => setGroupItems(prev => prev.filter(g => g.item_code !== itemCode));

  const saveBatch = async () => {
    if (!batchNumber.trim()) {
      toast({ title: "Enter a batch number", variant: "destructive" });
      return;
    }
    if (groupItems.length === 0) {
      toast({ title: "Add at least one item to this batch", variant: "destructive" });
      return;
    }

    const payload = {
      batch_number: batchNumber,
      batch_date: batchDate || null,
      location_id: batchLocationId === "none" ? null : batchLocationId,
      notes: notes || null,
      items: groupItems.map(g => ({
        item_code: g.item_code,
        quantity: g.quantity,
        expiration_date: g.expiration_date || null,
      })),
    };

    setSaving(true);
    try {
      if (editingBatchNumber) {
        await axios.put(`/api/batches/by-number/${encodeURIComponent(editingBatchNumber)}`, payload);
        toast({ title: "Batch updated" });
      } else {
        await axios.post("/api/batches", payload);
        toast({ title: groupItems.length > 1 ? "Batch created with " + groupItems.length + " items" : "Batch created" });
      }
      setDialogOpen(false);
      resetDialog();
      await loadBatches();
    } catch (error: any) {
      toast({ title: "Failed to save batch", description: error.response?.data?.message || error.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const deleteBatch = async (id: string) => {
    try {
      await axios.delete(`/api/batches/${id}`);
      toast({ title: "Batch item deleted" });
      await loadBatches();
    } catch (error: any) {
      toast({ title: "Failed to delete", description: error.response?.data?.message || error.message, variant: "destructive" });
    }
  };

  const deleteGroup = async (batchNum: string) => {
    try {
      await axios.delete(`/api/batches/by-number/${encodeURIComponent(batchNum)}`);
      toast({ title: "Batch deleted" });
      await loadBatches();
    } catch (error: any) {
      toast({ title: "Failed to delete batch", description: error.response?.data?.message || error.message, variant: "destructive" });
    }
  };

  const viewingRows = useMemo(
    () => viewingBatchNumber ? batches.filter(b => b.batch_number === viewingBatchNumber) : [],
    [viewingBatchNumber, batches]
  );

  const openView = async (batchNumber: string) => {
    setViewingBatchNumber(batchNumber);
    setHistoryRows([]);
    setHistoryLoading(true);
    try {
      const res = await axios.get(`/api/batches/by-number/${encodeURIComponent(batchNumber)}/history`);
      setHistoryRows(res.data?.transactions ?? []);
    } catch {
      setHistoryRows([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const closeView = () => {
    setViewingBatchNumber(null);
    setHistoryRows([]);
  };

  // Candidates for "Choose an item for batch tracking" — anything not
  // already explicitly enabled.
  const trackingCandidates = useMemo(
    () => unbatched.filter(u => u.item_mode !== "batch" && u.item_mode !== "variant"),
    [unbatched]
  );

  const confirmEnableTracking = async () => {
    const target = trackingCandidates.find(i => i.item_code === enablePickItemCode);
    if (!target) {
      toast({ title: "Select an item", variant: "destructive" });
      return;
    }
    setEnabling(true);
    try {
      await axios.patch(`/api/inventory-stock/${target.id}/enable-batch-tracking`);
      toast({ title: `Batch tracking enabled for ${target.item_code}` });
      setEnablePickerOpen(false);
      setEnablePickItemCode("");
      await loadBatches();
    } catch (error: any) {
      toast({ title: "Failed to enable batch tracking", description: error.response?.data?.message || error.message, variant: "destructive" });
    } finally {
      setEnabling(false);
    }
  };

  const mergedRows: Row[] = useMemo(() => {
    // "Show empty batches" — a batch fully consumed down to 0 still exists
    // as a row (for history/traceability, see BatchStockService), but is
    // hidden by default same as an unbatched remainder of 0 would be.
    const batchRows: Row[] = batches.filter(b => b.quantity > 0.0001 || showEmpty);
    const unbatchedRows: Row[] = unbatched
      .filter(u => u.show_by_default || showEmpty)
      .map(u => ({ ...u }));
    return [...batchRows, ...unbatchedRows];
  }, [batches, unbatched, showEmpty]);

  const filteredRows = useMemo(() => {
    return mergedRows.filter(r => {
      if (typeFilter !== "all" && r.item_type !== typeFilter) return false;
      if (locationFilter !== "all") {
        if (r.is_synthetic) return false;
        if (r.location_id !== locationFilter) return false;
      }
      if (colName && !r.item_name?.toLowerCase().includes(colName.toLowerCase())) return false;
      if (colItemCode && !r.item_code?.toLowerCase().includes(colItemCode.toLowerCase())) return false;
      if (colBatchNumber) {
        const bn = r.is_synthetic ? "unbatched" : r.batch_number.toLowerCase();
        if (!bn.includes(colBatchNumber.toLowerCase())) return false;
      }
      if (colInStock && Number(r.quantity) < Number(colInStock)) return false;
      if (colExpiration) {
        const exp = r.is_synthetic ? null : r.expiration_date;
        if (!exp || exp < colExpiration) return false;
      }
      if (colCreated) {
        const created = r.is_synthetic ? null : r.created_at;
        if (!created || created.slice(0, 10) < colCreated) return false;
      }
      return true;
    });
  }, [mergedRows, typeFilter, locationFilter, colName, colItemCode, colBatchNumber, colInStock, colExpiration, colCreated]);

  const hasColumnFilters = !!(colName || colItemCode || colBatchNumber || colInStock || colExpiration || colCreated);

  // Real batch rows sharing a batch_number were created together — group them
  // under one header with a bulk-delete action; single-item batches and the
  // synthetic "Unbatched" rows render as plain rows, unchanged.
  const { groupedBatches, syntheticRows } = useMemo(() => {
    const real = filteredRows.filter((r): r is BatchRow => !r.is_synthetic);
    const synthetic = filteredRows.filter((r): r is UnbatchedRow => r.is_synthetic);
    const byNumber = new Map<string, BatchRow[]>();
    real.forEach(r => {
      const arr = byNumber.get(r.batch_number) ?? [];
      arr.push(r);
      byNumber.set(r.batch_number, arr);
    });
    let entries = Array.from(byNumber.entries());
    if (sortByExpiry) {
      // Soonest-to-expire first, per group — rank a group by the nearest
      // expiry among its own rows; groups with no expiry at all sort last.
      const soonest = (rows: BatchRow[]) => {
        const days = rows.map(r => r.days_to_expiry).filter((d): d is number => d !== null);
        return days.length ? Math.min(...days) : Infinity;
      };
      entries = [...entries].sort(([, a], [, b]) => soonest(a) - soonest(b));
    }
    return { groupedBatches: entries, syntheticRows: synthetic };
  }, [filteredRows, sortByExpiry]);

  // Shared urgency styling for a batch's expiry — used on the "Expires In"
  // column so urgency is visible in the row itself, no separate panel.
  const expiryBadge = (days: number | null) => {
    if (days === null) return <span className="text-muted-foreground text-xs">No expiry</span>;
    const urgency = days < 0 || days <= 7 ? "destructive" : days <= 30 ? "secondary" : "outline";
    return <Badge variant={urgency as any}>{days < 0 ? `Expired ${Math.abs(days)}d ago` : `${days}d left`}</Badge>;
  };

  const exportRows = () =>
    filteredRows.map(r => ({
      Name: r.item_name,
      "Item code": r.item_code,
      "Batch number": r.is_synthetic ? "Unbatched" : r.batch_number,
      "In stock": r.quantity,
      "Expiration date": r.is_synthetic ? "-" : (r.expiration_date ?? "-"),
      "Created date": r.is_synthetic ? "-" : new Date(r.created_at).toLocaleDateString(),
    }));

  const exportXLSX = () => {
    const rows = exportRows();
    if (!rows.length) {
      toast({ title: "No data", description: "Nothing to export for this filter.", variant: "destructive" });
      return;
    }
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(workbook, worksheet, "Batches");
    XLSX.writeFile(workbook, `batches_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast({ title: "Exported", description: "Batches exported to XLSX." });
  };

  const exportPDF = () => {
    const rows = exportRows();
    if (!rows.length) {
      toast({ title: "No data", description: "Nothing to export for this filter.", variant: "destructive" });
      return;
    }
    const doc = new jsPDF({ orientation: "landscape" });
    doc.setFontSize(14);
    doc.text("Batches", 14, 15);
    const head = [Object.keys(rows[0])];
    const body = rows.map(r => Object.values(r).map(v => String(v ?? "")));
    autoTable(doc, { head, body, startY: 22, styles: { fontSize: 8, cellPadding: 2 }, headStyles: { fillColor: [37, 99, 235] } });
    doc.save(`batches_${new Date().toISOString().slice(0, 10)}.pdf`);
    toast({ title: "Exported", description: "Batches exported to PDF." });
  };

  const totalRowCount = filteredRows.length;

  const enableTrackingDialog = (
    <Dialog open={enablePickerOpen} onOpenChange={(o) => { setEnablePickerOpen(o); if (!o) setEnablePickItemCode(""); }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Choose an item for batch tracking</DialogTitle></DialogHeader>
        <div>
          <Label className="text-xs">Item</Label>
          <Select value={enablePickItemCode} onValueChange={setEnablePickItemCode}>
            <SelectTrigger><SelectValue placeholder="Select item…" /></SelectTrigger>
            <SelectContent>
              {trackingCandidates.length === 0 ? (
                <SelectItem value="none" disabled>All items already have batch tracking enabled</SelectItem>
              ) : (
                trackingCandidates.map(i => (
                  <SelectItem key={i.item_code} value={i.item_code}>
                    {i.item_code} — {i.item_name} ({i.item_type})
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setEnablePickerOpen(false)} disabled={enabling}>Cancel</Button>
          <Button onClick={confirmEnableTracking} disabled={enabling}>{enabling ? "Enabling…" : "Enable Batch Tracking"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  if (loading) {
    return <div className="p-6 text-center text-sm text-muted-foreground">Loading…</div>;
  }

  if (!trackingEnabled) {
    return (
      <div className="space-y-4">
        <div className="bg-white rounded-xl border p-8 md:p-10">
          <div className="flex items-start gap-4 mb-6">
            <div className="h-14 w-14 rounded-full bg-blue-50 flex items-center justify-center shrink-0">
              <PackageSearch className="h-7 w-7 text-blue-600" />
            </div>
            <div>
              <h2 className="text-2xl font-semibold">Batch tracking</h2>
              <p className="text-muted-foreground mt-1 max-w-md">
                Live, end-to-end batch tracking — batch quantities update automatically with every real
                stock movement, so what you see here always matches what actually happened on the floor.
              </p>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-8">
            <div className="space-y-3">
              {[
                "Every GRN receipt, job completion, and material issue updates batch quantities automatically — no manual syncing",
                "Materials are drawn FEFO (nearest expiry first) by default, with a manual batch override when you need one",
                "Every movement is logged to that batch's history, and upcoming expirations surface in the Expiry Alerts panel",
                "Batches can be tagged to a warehouse location, so consumption draws from the right site's stock",
              ].map(text => (
                <div key={text} className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                  <span className="text-sm">{text}</span>
                </div>
              ))}
            </div>

            <div>
              <h3 className="text-sm font-semibold mb-3">How batch tracking works:</h3>
              <div className="space-y-3">
                {[
                  "Enable batch tracking for a product or material — no existing stock is required to turn it on",
                  "Receive it via GRN, or complete a job that produces it — a batch is created (or topped up) automatically with quantity, expiry, and location",
                  "Issue materials against a job — batches are consumed FEFO by default, or pick a specific batch yourself; either way it's recorded against that exact batch",
                  "Use New Batch only to tag stock that already existed before tracking was turned on — everything after that point is automatic",
                ].map((text, idx) => (
                  <div key={text} className="flex items-start gap-3">
                    <div className="h-5 w-5 rounded-full bg-blue-600 text-white text-xs flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </div>
                    <span className="text-sm">{text}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t">
            <h3 className="text-sm font-semibold mb-4">The flow, end to end:</h3>
            <div className="flex flex-wrap items-center gap-2">
              {[
                { icon: ToggleRight, label: "Enable tracking", sub: "on the item" },
                { icon: Truck, label: "Receive stock", sub: "GRN or job completion" },
                { icon: Layers, label: "Batch auto-updates", sub: "quantity, expiry, location" },
                { icon: Send, label: "Issue stock", sub: "FEFO, or pick a batch" },
                { icon: History, label: "History & alerts", sub: "every move logged" },
              ].map((step, idx, arr) => (
                <Fragment key={step.label}>
                  <div className="flex items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 min-w-[132px]">
                    <div className="h-8 w-8 rounded-full bg-blue-50 flex items-center justify-center shrink-0">
                      <step.icon className="h-4 w-4 text-blue-600" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium leading-tight">{step.label}</p>
                      <p className="text-[11px] text-muted-foreground leading-tight truncate">{step.sub}</p>
                    </div>
                  </div>
                  {idx < arr.length - 1 && (
                    <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  )}
                </Fragment>
              ))}
            </div>

            <Button className="mt-6" onClick={() => setEnablePickerOpen(true)}>
              Choose an item for batch tracking
            </Button>
          </div>
        </div>

        {enableTrackingDialog}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-4">
        <StatCard title="Total Batches" value={stats.total_batches} icon={Boxes} />
        <StatCard title="Active Batches" value={stats.active_batches} icon={CheckCircle2} variant="success" />
        <StatCard title="Expiring Soon" value={stats.expiring_soon} icon={AlertTriangle} variant="warning" />
        <StatCard title="Total Stock" value={stats.total_stock} icon={Warehouse} variant="accent" />
      </div>


      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3 bg-card border rounded-xl p-3">
          <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
            <Button
              size="sm" variant="ghost"
              className={typeFilter === "all" ? "bg-background shadow-sm" : "text-muted-foreground"}
              onClick={() => setTypeFilter("all")}
            >All</Button>
            <Button
              size="sm" variant="ghost"
              className={typeFilter === "Product" ? "bg-background shadow-sm" : "text-muted-foreground"}
              onClick={() => setTypeFilter("Product")}
            ><PackageIcon className="h-3.5 w-3.5 mr-1.5" />Products</Button>
            <Button
              size="sm" variant="ghost"
              className={typeFilter === "Material" ? "bg-background shadow-sm" : "text-muted-foreground"}
              onClick={() => setTypeFilter("Material")}
            ><Wrench className="h-3.5 w-3.5 mr-1.5" />Materials</Button>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <Switch id="show-empty" checked={showEmpty} onCheckedChange={setShowEmpty} />
              <Label htmlFor="show-empty" className="text-sm text-muted-foreground">Show empty batches</Label>
            </div>
            <Select value={locationFilter} onValueChange={setLocationFilter}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All locations</SelectItem>
                {locations.map(l => <SelectItem key={l.id} value={l.id}>{l.location_name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button
              variant={sortByExpiry ? "default" : "outline"}
              size="sm"
              title="Sort by soonest expiry"
              onClick={() => setSortByExpiry(v => !v)}
            >
              <ArrowUpDown className="h-3.5 w-3.5 mr-1.5" /> Sort by expiry
            </Button>
            <div className="flex items-center gap-1 border rounded-lg p-1">
              <Button variant="ghost" size="sm" title="Export as spreadsheet" onClick={exportXLSX} className="text-muted-foreground">
                <Download className="h-3.5 w-3.5 mr-1.5" /> XLSX
              </Button>
              <div className="w-px h-4 bg-border" />
              <Button variant="ghost" size="sm" title="Export as PDF" onClick={exportPDF} className="text-muted-foreground">
                <FileText className="h-3.5 w-3.5 mr-1.5" /> PDF
              </Button>
            </div>
            <Button variant="outline" onClick={() => setEnablePickerOpen(true)}>
              <PackageSearch className="h-4 w-4 mr-1.5" /> Enable Tracking
            </Button>
            <Button onClick={openDialog} className="shadow-sm">
              <Plus className="h-4 w-4 mr-1.5" /> New Batch
            </Button>
          </div>
        </div>

        <div className="border rounded-xl overflow-hidden shadow-sm">
          <div className="flex items-center justify-between p-3 border-b bg-muted/30">
            <Badge variant="secondary" className="font-normal">{totalRowCount} row{totalRowCount === 1 ? "" : "s"}</Badge>
          </div>
          <div className="overflow-x-auto">
            {loading ? (
              <div className="p-6 text-center text-sm text-muted-foreground">Loading…</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead>
                      <span className="text-[11px] uppercase tracking-wide text-muted-foreground">Name</span>
                      <Input placeholder="Filter" className="h-7 mt-1 text-xs" value={colName} onChange={(e) => setColName(e.target.value)} />
                    </TableHead>
                    <TableHead>
                      <span className="text-[11px] uppercase tracking-wide text-muted-foreground">Item code</span>
                      <Input placeholder="Filter" className="h-7 mt-1 text-xs" value={colItemCode} onChange={(e) => setColItemCode(e.target.value)} />
                    </TableHead>
                    <TableHead>
                      <span className="text-[11px] uppercase tracking-wide text-muted-foreground">Batch number</span>
                      <Input placeholder="Filter" className="h-7 mt-1 text-xs" value={colBatchNumber} onChange={(e) => setColBatchNumber(e.target.value)} />
                    </TableHead>
                    <TableHead className="text-right">
                      <span className="text-[11px] uppercase tracking-wide text-muted-foreground">In stock</span>
                      <Input placeholder="Min qty" type="number" className="h-7 mt-1 text-xs" value={colInStock} onChange={(e) => setColInStock(e.target.value)} />
                    </TableHead>
                    <TableHead>
                      <span className="text-[11px] uppercase tracking-wide text-muted-foreground">Expiration date</span>
                      <Input type="date" className="h-7 mt-1 text-xs" value={colExpiration} onChange={(e) => setColExpiration(e.target.value)} />
                    </TableHead>
                    <TableHead className="text-right">
                      <span className="text-[11px] uppercase tracking-wide text-muted-foreground">Expires in</span>
                    </TableHead>
                    <TableHead>
                      <span className="text-[11px] uppercase tracking-wide text-muted-foreground">Created date</span>
                      <Input type="date" className="h-7 mt-1 text-xs" value={colCreated} onChange={(e) => setColCreated(e.target.value)} />
                    </TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wide text-muted-foreground">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {totalRowCount === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center text-sm text-muted-foreground py-8">
                        {hasColumnFilters || typeFilter !== "all" || locationFilter !== "all"
                          ? "No batches match the selected filters."
                          : "No batches yet. Click New Batch to tag stock into a batch."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    <>
                      {groupedBatches.map(([batchNum, rows]) => (
                        <Fragment key={`group-${batchNum}`}>
                          {rows.length > 1 && (
                            <TableRow className="bg-muted/20 hover:bg-muted/30">
                              <TableCell colSpan={2} className="font-semibold text-xs">
                                <span className="inline-flex items-center gap-1.5">
                                  <Layers className="h-3.5 w-3.5 text-muted-foreground" />
                                  <span className="font-mono">{batchNum}</span>
                                </span>
                                <span className="text-muted-foreground font-normal ml-2">({rows.length} items)</span>
                              </TableCell>
                              <TableCell><Badge variant="outline" className="text-[10px]">Group</Badge></TableCell>
                              <TableCell colSpan={4} />
                              <TableCell className="text-right whitespace-nowrap">
                                <Button size="icon" variant="ghost" className="h-7 w-7 hover:bg-blue-50 hover:text-blue-600" title="View" onClick={() => openView(batchNum)}>
                                  <Eye className="h-3.5 w-3.5" />
                                </Button>
                                <Button size="icon" variant="ghost" className="h-7 w-7 hover:bg-amber-50 hover:text-amber-600" title="Edit" onClick={() => openEditDialog(batchNum)}>
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button size="icon" variant="ghost" className="h-7 w-7 hover:bg-red-50 text-red-600" title="Delete whole batch" onClick={() => deleteGroup(batchNum)}>
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </TableCell>
                            </TableRow>
                          )}
                          {rows.map(r => (
                            <TableRow key={r.id} className="hover:bg-muted/40 transition-colors">
                              <TableCell className={rows.length > 1 ? "pl-9" : ""}>
                                <div className="flex items-center gap-2.5">
                                  {rows.length <= 1 && (
                                    <div className={`h-7 w-7 rounded-full flex items-center justify-center shrink-0 ${r.item_type === "Material" ? "bg-orange-50 text-orange-600" : "bg-blue-50 text-blue-600"}`}>
                                      {r.item_type === "Material" ? <Wrench className="h-3.5 w-3.5" /> : <PackageIcon className="h-3.5 w-3.5" />}
                                    </div>
                                  )}
                                  <button type="button" className="text-primary hover:underline text-left font-medium" onClick={() => openView(r.batch_number)}>
                                    {r.item_name}
                                  </button>
                                </div>
                              </TableCell>
                              <TableCell className="text-muted-foreground font-mono text-xs">{r.item_code}</TableCell>
                              <TableCell><Badge variant="outline" className="font-mono text-[11px] font-normal">{r.batch_number}</Badge></TableCell>
                              <TableCell className="text-right">
                                <span className="font-semibold tabular-nums">{r.quantity}</span>
                              </TableCell>
                              <TableCell className="text-muted-foreground">{r.expiration_date ?? "—"}</TableCell>
                              <TableCell className="text-right">{expiryBadge(r.days_to_expiry)}</TableCell>
                              <TableCell className="text-muted-foreground">{new Date(r.created_at).toLocaleDateString()}</TableCell>
                              <TableCell className="text-right whitespace-nowrap">
                                {rows.length === 1 && (
                                  <>
                                    <Button size="icon" variant="ghost" className="h-7 w-7 hover:bg-blue-50 hover:text-blue-600" title="View" onClick={() => openView(r.batch_number)}>
                                      <Eye className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button size="icon" variant="ghost" className="h-7 w-7 hover:bg-amber-50 hover:text-amber-600" title="Edit" onClick={() => openEditDialog(r.batch_number)}>
                                      <Pencil className="h-3.5 w-3.5" />
                                    </Button>
                                  </>
                                )}
                                <Button size="icon" variant="ghost" className="h-7 w-7 hover:bg-red-50 text-red-600" title="Delete" onClick={() => deleteBatch(r.id)}>
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </Fragment>
                      ))}
                      {syntheticRows.map(r => (
                        <TableRow key={`unbatched-${r.item_code}`} className="hover:bg-muted/40 transition-colors">
                          <TableCell>
                            <div className="flex items-center gap-2.5">
                              <div className={`h-7 w-7 rounded-full flex items-center justify-center shrink-0 ${r.item_type === "Material" ? "bg-orange-50 text-orange-600" : "bg-blue-50 text-blue-600"}`}>
                                {r.item_type === "Material" ? <Wrench className="h-3.5 w-3.5" /> : <PackageIcon className="h-3.5 w-3.5" />}
                              </div>
                              <span className="font-medium">{r.item_name}</span>
                            </div>
                          </TableCell>
                          <TableCell className="text-muted-foreground font-mono text-xs">{r.item_code}</TableCell>
                          <TableCell><Badge variant="secondary" className="font-normal">Unbatched</Badge></TableCell>
                          <TableCell className="text-right">
                            <span className="font-semibold tabular-nums">{r.quantity}</span>
                          </TableCell>
                          <TableCell className="text-muted-foreground">—</TableCell>
                          <TableCell className="text-right text-muted-foreground">—</TableCell>
                          <TableCell className="text-muted-foreground">—</TableCell>
                          <TableCell className="text-right" />
                        </TableRow>
                      ))}
                    </>
                  )}
                </TableBody>
              </Table>
            )}
          </div>
        </div>
      </div>

      {/* New / Edit Batch dialog */}
      <Dialog open={dialogOpen} onOpenChange={(o) => { setDialogOpen(o); if (!o) resetDialog(); }}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editingBatchNumber ? "Edit Batch" : "New Batch"}</DialogTitle></DialogHeader>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label className="text-xs">Batch Number *</Label>
              <Input value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Batch Date</Label>
              <Input type="date" value={batchDate} onChange={(e) => setBatchDate(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Location</Label>
              <Select value={batchLocationId} onValueChange={setBatchLocationId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No location</SelectItem>
                  {locations.map(l => <SelectItem key={l.id} value={l.id}>{l.location_name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Items</Label>
            {groupItems.length > 0 && (
              <div className="border rounded-md divide-y">
                {groupItems.map(g => (
                  <div key={g.item_code} className="flex items-center gap-2 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-xs font-semibold">{g.item_code}</div>
                      <div className="text-[11px] text-muted-foreground truncate">{g.item_name}</div>
                    </div>
                    <div className="text-[11px] text-muted-foreground w-24">{g.expiration_date || "no expiry"}</div>
                    <div className="text-sm font-medium w-20 text-right">{g.quantity}</div>
                    <Button size="icon" variant="ghost" className="h-6 w-6 text-red-600" onClick={() => removeItemRow(g.item_code)}>
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <div className="border rounded-md p-3 bg-muted/30 space-y-2">
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <Select value={pick.item_code} onValueChange={(v) => setPick(p => ({ ...p, item_code: v }))}>
                    <SelectTrigger><SelectValue placeholder="Select item…" /></SelectTrigger>
                    <SelectContent>
                      {availableForPick.length === 0 ? (
                        <SelectItem value="none" disabled>No unbatched stock available</SelectItem>
                      ) : (
                        availableForPick.map(i => (
                          <SelectItem key={i.item_code} value={i.item_code}>
                            {i.item_code} — {i.item_name} [{i.quantity} available]
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <Input
                  type="number"
                  min={0.001}
                  step={0.001}
                  placeholder="Qty"
                  className="w-24 shrink-0"
                  value={pick.quantity || ""}
                  onChange={(e) => setPick(p => ({ ...p, quantity: Number(e.target.value) }))}
                />
                <Input
                  type="date"
                  className="w-40 shrink-0"
                  title="Expiration date (optional)"
                  value={pick.expiration_date}
                  onChange={(e) => setPick(p => ({ ...p, expiration_date: e.target.value }))}
                />
                <Button size="icon" variant="outline" className="shrink-0" title="Add item to batch" onClick={addItemRow}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
              {availableForPick.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  No items with batch tracking enabled have unbatched stock.{" "}
                  <button type="button" className="text-primary underline" onClick={() => { setDialogOpen(false); setEnablePickerOpen(true); }}>
                    Enable tracking for an item
                  </button>
                </p>
              )}
              {zeroStockTrackedItems.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {zeroStockTrackedItems.length} tracked item{zeroStockTrackedItems.length === 1 ? "" : "s"} not shown — zero stock on hand, nothing to tag yet
                  ({zeroStockTrackedItems.map(i => i.item_code).join(", ")}). They'll appear here automatically once received via GRN or a completed job — no manual tagging needed.
                </p>
              )}
            </div>
          </div>

          <div>
            <Label className="text-xs">Notes</Label>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional notes about this batch…" />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={saveBatch} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Batch side panel — a Sheet rather than a centered modal, so the
          list stays visible/scrollable behind it while viewing a batch. */}
      <Sheet open={!!viewingBatchNumber} onOpenChange={(o) => { if (!o) closeView(); }}>
        <SheetContent className="w-full sm:max-w-xl overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="font-mono">{viewingBatchNumber}</SheetTitle>
          </SheetHeader>
          {viewingRows.length > 0 && (
            <div className="space-y-6 mt-4">
              <div className="grid grid-cols-3 gap-4 p-4 bg-muted rounded-lg">
                <div>
                  <p className="text-sm text-muted-foreground">Batch Date</p>
                  <p className="font-medium">{viewingRows[0].batch_date ?? "-"}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Location</p>
                  <p className="font-medium">{viewingRows[0].location_name ?? "-"}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Total Items</p>
                  <p className="font-medium">{viewingRows.length}</p>
                </div>
              </div>

              <div>
                <h3 className="font-semibold mb-2 text-sm">Items</h3>
                <div className="border rounded-lg overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Item Code</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead className="text-right">Quantity</TableHead>
                        <TableHead>Expiration</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {viewingRows.map(r => (
                        <TableRow key={r.id}>
                          <TableCell className="font-mono text-xs">{r.item_code}</TableCell>
                          <TableCell>{r.item_name}</TableCell>
                          <TableCell className="text-right">{r.quantity}</TableCell>
                          <TableCell>{r.expiration_date ?? "-"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>

              {viewingRows[0].notes && (
                <div>
                  <h3 className="font-semibold mb-2 text-sm">Notes</h3>
                  <p className="text-sm text-muted-foreground p-3 bg-muted rounded-lg">{viewingRows[0].notes}</p>
                </div>
              )}

              <div className="space-y-4">
                <h3 className="font-semibold text-sm flex items-center gap-1.5">
                  <History className="h-4 w-4 text-muted-foreground" />
                  History
                </h3>
                {historyLoading ? (
                  <p className="text-sm text-muted-foreground p-3">Loading…</p>
                ) : historyRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground p-3 bg-muted rounded-lg">No movements recorded for this batch yet.</p>
                ) : (
                  <>
                    {(() => {
                      const inRows = historyRows.filter(t => t.quantity > 0);
                      const outRows = historyRows.filter(t => t.quantity < 0);
                      return (
                        <>
                          {inRows.length > 0 && (
                            <div>
                              <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium mb-1.5">In transactions</p>
                              <div className="divide-y rounded-lg border">
                                {inRows.map(t => <HistoryRow key={t.id} t={t} />)}
                              </div>
                            </div>
                          )}
                          {outRows.length > 0 && (
                            <div>
                              <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium mb-1.5">Out transactions</p>
                              <div className="divide-y rounded-lg border">
                                {outRows.map(t => <HistoryRow key={t.id} t={t} />)}
                              </div>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {enableTrackingDialog}
    </div>
  );
};

export default BatchesTab;
