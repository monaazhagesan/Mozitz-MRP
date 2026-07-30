import { useState, useEffect, useMemo, useRef } from "react";
import Layout from "@/components/Layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Search, Plus, ChevronRight, ChevronDown, Trash2, Package,
  Boxes, Layers, Component as CompIcon, AlertTriangle, CheckCircle2, X,
  ShieldCheck, Lock, History, ArrowRight, Download, Upload,
} from "lucide-react";
import * as XLSX from "xlsx";
import { useToast } from "@/hooks/use-toast";
import axios from "axios";
import { BomMaterialsEditor } from "@/components/bom/BomMaterialsEditor";
import { BomOperationsEditor } from "@/components/bom/BomOperationsEditor";
import RevisionCompareDialog from "@/components/bom/RevisionCompareDialog";
import type { NewMaterialRow, NewOperationRow, OperationMasterRow, PendingRowEditorHandle } from "@/components/bom/types";

// ─────────────────── types ───────────────────
type BomHeader = {
  id: string;
  bom_number?: string;
  item_code: string;
  item_name: string;
  item_type: string;
  uom: string;
  revision: string;
  status: string;
  effective_date?: string;
  remarks?: string;
  parent_bom_id?: string | null;
  revision_number?: number | null;
  created_at?: string;
};
type BomComponentRow = {
  id: string;
  bom_id: string;
  component: string;
  description: string;
  quantity: number;
  uom: string;
  type: string;
  item_seq: number;
  scrap_percent?: number;
};
type BomImportIssue = {
  row: number;
  item_name: string;
  messages?: string[];
  action?: "skipped" | "updated" | "created_new";
};
type BomImportResult = {
  total: number;
  imported: number;
  updated: number;
  skipped: number;
  failed: number;
  errors: BomImportIssue[];
  duplicates: BomImportIssue[];
};
type EnterpriseImportResult = {
  items: BomImportResult;
  boms: BomImportResult;
};
type StockMap = Record<string, number>;
type TreeNode = {
  key: string;
  code: string;
  name: string;
  type: string;
  qty: number;
  unit: string;
  stock: number;
  bomId?: string;       // bom_components row id (if from a BOM)
  parentBomId?: string; // header id of the BOM where this row lives
  children: TreeNode[];
};

// Checked before the generic "component" substring match below:
// "Manufacturing Component (MC)" contains the substring "component" and
// would otherwise render with the purchased-style amber badge instead of
// the manufactured-style emerald one it actually behaves as.
const typeBadge = (type: string) => {
  const t = (type || "").toLowerCase();
  if (t.includes("manufacturing component") || t.includes("(mc)")) return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (t.includes("consumable")) return "bg-blue-50 text-blue-700 border-blue-200";
  if (t.includes("product")) return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (t.includes("assembly")) return "bg-teal-50 text-teal-700 border-teal-200";
  if (t.includes("component")) return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-blue-50 text-blue-700 border-blue-200"; // material/default
};
const typeIcon = (type: string) => {
  const t = (type || "").toLowerCase();
  if (t.includes("manufacturing component") || t.includes("(mc)")) return <Package className="h-3.5 w-3.5 text-emerald-600" />;
  if (t.includes("consumable")) return <Boxes className="h-3.5 w-3.5 text-blue-600" />;
  if (t.includes("product")) return <Package className="h-3.5 w-3.5 text-emerald-600" />;
  if (t.includes("assembly")) return <Layers className="h-3.5 w-3.5 text-teal-600" />;
  if (t.includes("component")) return <CompIcon className="h-3.5 w-3.5 text-amber-600" />;
  return <Boxes className="h-3.5 w-3.5 text-blue-600" />;
};
const stockColor = (stock: number, need: number) => {
  if (stock <= 0 || stock < need) return "text-red-600";
  if (stock < need * 2) return "text-amber-600";
  return "text-emerald-600";
};
const statusBadge = (status: string) => {
  if (status === "Active") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (status === "Draft") return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-muted text-muted-foreground border-border"; // Inactive
};

export default function BOM() {
  const { toast } = useToast();
  const [headers, setHeaders] = useState<BomHeader[]>([]);
  const [allComponents, setAllComponents] = useState<BomComponentRow[]>([]);
  const [stock, setStock] = useState<StockMap>({});
  const [inventoryItems, setInventoryItems] = useState<{ item_code: string; item_name: string; item_type: string | null; quantity_on_hand: number | null; uom: string | null }[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedProductCode, setSelectedProductCode] = useState<string | null>(null);

  // ui state
  const [tab, setTab] = useState("tree");
  const [search, setSearch] = useState("");
  const [selectedHeaderId, setSelectedHeaderId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  // explosion
  const [expBomId, setExpBomId] = useState<string>("");
  const [expQty, setExpQty] = useState<number>(1);

  // where used
  const [wuCode, setWuCode] = useState<string>("");

  // modals
  const [bomModalOpen, setBomModalOpen] = useState(false);
  const [compModalOpen, setCompModalOpen] = useState(false);
  const [addParentBomId, setAddParentBomId] = useState<string | null>(null);

  // import/export
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [duplicateAction, setDuplicateAction] = useState<"skip" | "update" | "create">("skip");
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<BomImportResult | null>(null);

  // enterprise (3-sheet) import
  const [enterpriseImportOpen, setEnterpriseImportOpen] = useState(false);
  const [enterpriseImportFile, setEnterpriseImportFile] = useState<File | null>(null);
  const [enterpriseDuplicateAction, setEnterpriseDuplicateAction] = useState<"skip" | "update" | "create">("skip");
  const [enterpriseImporting, setEnterpriseImporting] = useState(false);
  const [enterpriseImportResult, setEnterpriseImportResult] = useState<EnterpriseImportResult | null>(null);

  const [bomForm, setBomForm] = useState({
    code: "", name: "", type: "Product", uom: "", revision: "A",
    effective_date: "", remarks: "",
  });
  const [compForm, setCompForm] = useState({ code: "", name: "", type: "Material", qty: 1, unit: "pcs" });

  // ── New BOM dialog: Header / Materials / Operations tabs ──
  const [newBomTab, setNewBomTab] = useState<"header" | "materials" | "operations">("header");
  const [revisingFromId, setRevisingFromId] = useState<string | null>(null);
  const [revisionBaseline, setRevisionBaseline] = useState<{ materials: string; operations: string } | null>(null);
  // "existing" = pick an already-created Product from Inventory (the only
  // option this dialog originally supported). "new" = create the Product
  // item itself as part of building its BOM, so a brand-new product doesn't
  // require a separate trip to Inventory first.
  const [productMode, setProductMode] = useState<"existing" | "new">("existing");

  const generateProductCode = () => {
    const numbers = inventoryItems
      .filter((i) => i.item_code?.startsWith("PRD"))
      .map((i) => Number(i.item_code.split("-")[1]))
      .filter((n) => !isNaN(n));
    const next = (numbers.length ? Math.max(...numbers) : 0) + 1;
    return `PRD-${String(next).padStart(4, "0")}`;
  };

  const [materialRows, setMaterialRows] = useState<NewMaterialRow[]>([]);
  const [operationRows, setOperationRows] = useState<NewOperationRow[]>([]);
  // Lets each Save handler pull in a filled-but-not-yet-"Add Row"-ed
  // material/operation before building the payload — see PendingRowEditorHandle.
  const materialsEditorRef = useRef<PendingRowEditorHandle<NewMaterialRow>>(null);
  const operationsEditorRef = useRef<PendingRowEditorHandle<NewOperationRow>>(null);
  const editOpsEditorRef = useRef<PendingRowEditorHandle<NewOperationRow>>(null);
  const [operationsMaster, setOperationsMaster] = useState<OperationMasterRow[]>([]);
  const [activating, setActivating] = useState(false);
  const [historyDialogOpen, setHistoryDialogOpen] = useState(false);
  const [compareDialogOpen, setCompareDialogOpen] = useState(false);

  // Operations shown/edited for the currently-selected header in the tree view
  const [viewOperations, setViewOperations] = useState<NewOperationRow[]>([]);
  const [editOpsDialogOpen, setEditOpsDialogOpen] = useState(false);
  const [editOpsRows, setEditOpsRows] = useState<NewOperationRow[]>([]);
  const [savingOps, setSavingOps] = useState(false);

  // ─────────────────── load ───────────────────
  const loadAll = async () => {
    try {
      setLoading(true);

      const [h, c, inv, ops] = await Promise.all([
        axios.get("/api/bom-headers"),
        axios.get("/api/bom-components"),
        axios.get("/api/inventory-stock"),
        axios.get("/api/operations"),
      ]);

      const opsData = Array.isArray(ops.data) ? ops.data : ops.data?.data ?? [];
      setOperationsMaster(opsData.map((o: any) => ({ operation_name: o.operation_name, department: o.department })));

      // ✅ Normalize all responses safely
      const headersData = Array.isArray(h.data)
        ? h.data
        : h.data?.data ?? [];

      const componentsData = Array.isArray(c.data)
        ? c.data
        : c.data?.data ?? [];

      const inventoryData =
        inv.data?.data ??
        inv.data?.items ??
        inv.data ??
        [];

      // ✅ Set state
      setHeaders(headersData);
      setAllComponents(componentsData);
      const normalized = (inventoryData || []).map((r: any) => ({
        item_code: r.item_code ?? r.itemCode,
        item_name: r.item_name ?? r.itemName,
        item_type: r.item_type ?? r.itemType,
        quantity_on_hand: r.quantity_on_hand ?? r.quantityOnHand,
        uom: r.uom ?? null,
      }));

      setInventoryItems(normalized);

      // ✅ Build stock map safely
      const map: StockMap = {};

      inventoryData.forEach((r: any, index: number) => {


        const code = r?.itemCode;
        const qty = Number(r?.quantityOnHand ?? 0);

        if (code) {
          map[code] = qty;
        }
      });

      console.log("FINAL STOCK MAP:", map);

      setStock(map);

    } catch (error: any) {
      console.error("LOAD ERROR:", error);

      toast({
        title: "Failed to load data",
        description: error?.response?.data?.message || error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAll(); }, []);

  // ─────────────────── import / export ───────────────────
  const downloadBomSampleTemplate = () => {
    window.location.href = "/api/bom-headers/sample-template";
  };

  const exportBoms = () => {
    window.location.href = "/api/bom-headers/export";
  };

  // Excel files are parsed client-side and converted to CSV before upload,
  // so the backend only ever has to deal with one format.
  const bomFileToCsv = async (file: File): Promise<File> => {
    const isExcel = /\.(xlsx|xls)$/i.test(file.name);
    if (!isExcel) return file;

    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const csv = XLSX.utils.sheet_to_csv(sheet);
    return new File([csv], file.name.replace(/\.(xlsx|xls)$/i, ".csv"), { type: "text/csv" });
  };

  const handleBomImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportFile(e.target.files?.[0] ?? null);
    setImportResult(null);
  };

  const runBomImport = async () => {
    if (!importFile) {
      toast({ title: "Please choose a CSV or Excel file to import", variant: "destructive" });
      return;
    }
    setImporting(true);
    try {
      const fileToUpload = await bomFileToCsv(importFile);
      const formData = new FormData();
      formData.append("file", fileToUpload);
      formData.append("duplicate_action", duplicateAction);
      const res = await axios.post<BomImportResult>("/api/bom-headers/import", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setImportResult(res.data);
      await loadAll();
      if (res.data.failed === 0) {
        toast({ title: `Imported ${res.data.imported + res.data.updated} BOM(s) successfully` });
      } else {
        toast({
          title: `Import finished with ${res.data.failed} failed BOM(s)`,
          description: "See details below",
          variant: "destructive",
        });
      }
    } catch (error: any) {
      toast({
        title: "Import failed",
        description: error?.response?.data?.message || error.message,
        variant: "destructive",
      });
    } finally {
      setImporting(false);
    }
  };

  const closeBomImportDialog = () => {
    setImportOpen(false);
    setImportFile(null);
    setImportResult(null);
    setDuplicateAction("skip");
  };

  // ─────────────────── enterprise (3-sheet) import ───────────────────
  // Item Master + BOM Structure + Operations & Routing in one workbook.
  // Parsed entirely client-side with the same `xlsx` package used above —
  // there's no server-side Excel reader in this repo, and multi-sheet
  // support doesn't survive the CSV conversion `bomFileToCsv` does for the
  // single-sheet importer, so this posts parsed JSON instead of a file.
  const enterpriseColumnMaps = {
    items: {
      "item code": "item_code",
      "item name": "item_name",
      "item type": "item_type",
      "procurement type": "procurement_type",
      "uom": "uom",
      "category": "category",
    },
    bom_structure: {
      "parent code": "parent_code",
      "component code": "component_code",
      "quantity": "quantity",
      "uom": "uom",
      "operation": "operation",
      "scrap %": "scrap_percent",
    },
    operations: {
      "parent code": "parent_code",
      "operation seq": "operation_seq",
      "operation": "operation",
      "department": "department",
      "work center": "work_center",
      "setup time": "setup_time",
      "cycle time": "cycle_time",
      "qc required": "qc_required",
    },
  } as const;

  const sheetToRows = (sheet: XLSX.WorkSheet, columnMap: Record<string, string>) => {
    const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
    return raw
      .map((row) => {
        const out: Record<string, string> = {};
        Object.entries(row).forEach(([key, value]) => {
          const mapped = columnMap[key.trim().toLowerCase()];
          if (mapped) out[mapped] = String(value ?? "").trim();
        });
        return out;
      })
      .filter((row) => Object.values(row).some((v) => v !== ""));
  };

  const parseEnterpriseWorkbook = async (file: File) => {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer);
    // Sheets are read by position, not exact tab name, so a minor rename
    // (e.g. "1. Item Master") doesn't break the import.
    const [s1, s2, s3] = workbook.SheetNames;
    return {
      items: s1 ? sheetToRows(workbook.Sheets[s1], enterpriseColumnMaps.items) : [],
      bom_structure: s2 ? sheetToRows(workbook.Sheets[s2], enterpriseColumnMaps.bom_structure) : [],
      operations: s3 ? sheetToRows(workbook.Sheets[s3], enterpriseColumnMaps.operations) : [],
    };
  };

  const downloadEnterpriseTemplate = () => {
    const itemMasterRows = [
      { "Item Code": "PRD-001", "Item Name": "Office Table", "Item Type": "Product", "Procurement Type": "Manufactured", "UOM": "Nos", "Category": "Furniture" },
      { "Item Code": "MC-001", "Item Name": "Table Top", "Item Type": "Manufacturing Component (MC)", "Procurement Type": "Manufactured", "UOM": "Nos", "Category": "Wood" },
      { "Item Code": "MC-002", "Item Name": "Drawer Assembly", "Item Type": "Manufacturing Component (MC)", "Procurement Type": "Manufactured", "UOM": "Nos", "Category": "Wood" },
      { "Item Code": "RM-001", "Item Name": "Metal Leg", "Item Type": "Raw Material (RM)", "Procurement Type": "Purchased", "UOM": "Nos", "Category": "Metal" },
      { "Item Code": "RM-010", "Item Name": "Drawer Side Panel", "Item Type": "Raw Material (RM)", "Procurement Type": "Purchased", "UOM": "Nos", "Category": "Wood" },
      { "Item Code": "RM-011", "Item Name": "Wood Screw", "Item Type": "Raw Material (RM)", "Procurement Type": "Purchased", "UOM": "Nos", "Category": "Hardware" },
      { "Item Code": "CM-001", "Item Name": "Adhesive", "Item Type": "Consumable", "Procurement Type": "Purchased", "UOM": "Kg", "Category": "Chemical" },
    ];

    const bomStructureRows = [
      { "Parent Code": "PRD-001", "Component Code": "MC-001", "Quantity": 1, "UOM": "Nos", "Operation": "Assembly", "Scrap %": 0 },
      { "Parent Code": "PRD-001", "Component Code": "MC-002", "Quantity": 2, "UOM": "Nos", "Operation": "Assembly", "Scrap %": 0 },
      { "Parent Code": "PRD-001", "Component Code": "RM-001", "Quantity": 4, "UOM": "Nos", "Operation": "Assembly", "Scrap %": 0 },
      { "Parent Code": "MC-002", "Component Code": "RM-010", "Quantity": 2, "UOM": "Nos", "Operation": "Cutting", "Scrap %": 0 },
      { "Parent Code": "MC-002", "Component Code": "RM-011", "Quantity": 12, "UOM": "Nos", "Operation": "Assembly", "Scrap %": 0 },
      { "Parent Code": "MC-002", "Component Code": "CM-001", "Quantity": 0.25, "UOM": "Kg", "Operation": "Assembly", "Scrap %": 2 },
    ];

    const operationsRows = [
      { "Parent Code": "PRD-001", "Operation Seq": 10, "Operation": "Assembly", "Department": "Assembly", "Work Center": "Assembly WC", "Setup Time": 10, "Cycle Time": 15, "QC Required": "Yes" },
      { "Parent Code": "MC-001", "Operation Seq": 10, "Operation": "Cutting", "Department": "Cutting", "Work Center": "CNC WC", "Setup Time": 5, "Cycle Time": 8, "QC Required": "No" },
      { "Parent Code": "MC-002", "Operation Seq": 10, "Operation": "Cutting", "Department": "Cutting", "Work Center": "Panel WC", "Setup Time": 5, "Cycle Time": 6, "QC Required": "No" },
      { "Parent Code": "MC-002", "Operation Seq": 20, "Operation": "Assembly", "Department": "Assembly", "Work Center": "Assembly WC", "Setup Time": 5, "Cycle Time": 10, "QC Required": "Yes" },
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(itemMasterRows), "1_Item_Master");
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(bomStructureRows), "2_BOM_Structure");
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(operationsRows), "3_Operations_Routing");
    XLSX.writeFile(workbook, "Mozizsuite_Enterprise_Import_Template.xlsx");
  };

  const handleEnterpriseFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEnterpriseImportFile(e.target.files?.[0] ?? null);
    setEnterpriseImportResult(null);
  };

  const runEnterpriseImport = async () => {
    if (!enterpriseImportFile) {
      toast({ title: "Please choose the 3-sheet Excel template to import", variant: "destructive" });
      return;
    }
    setEnterpriseImporting(true);
    try {
      const { items, bom_structure, operations } = await parseEnterpriseWorkbook(enterpriseImportFile);
      const res = await axios.post<EnterpriseImportResult>("/api/bom-headers/import-enterprise", {
        duplicate_action: enterpriseDuplicateAction,
        items,
        bom_structure,
        operations,
      });
      setEnterpriseImportResult(res.data);
      await loadAll();
      const itemsOk = res.data.items.imported + res.data.items.updated;
      const bomsOk = res.data.boms.imported + res.data.boms.updated;
      const failed = res.data.items.failed + res.data.boms.failed;
      if (failed === 0) {
        toast({ title: `Imported ${itemsOk} item(s) and ${bomsOk} BOM(s) successfully` });
      } else {
        toast({
          title: `Import finished with ${failed} failure(s)`,
          description: "See details below",
          variant: "destructive",
        });
      }
    } catch (error: any) {
      toast({
        title: "Import failed",
        description: error?.response?.data?.message || error.message,
        variant: "destructive",
      });
    } finally {
      setEnterpriseImporting(false);
    }
  };

  const closeEnterpriseImportDialog = () => {
    setEnterpriseImportOpen(false);
    setEnterpriseImportFile(null);
    setEnterpriseImportResult(null);
    setEnterpriseDuplicateAction("skip");
  };

  // Same stat/error/duplicate layout as the single-sheet import's result
  // panel, parameterized so it can render once for Items and once for
  // BOMs & Routing.
  const renderImportSummary = (summary: BomImportResult, totalLabel: string, failedLabel: string, duplicateLabel: string) => (
    <div className="space-y-3 rounded-md border p-3">
      <div className="grid grid-cols-4 gap-2 text-center">
        <div>
          <div className="text-lg font-semibold">{summary.total}</div>
          <div className="text-xs text-muted-foreground">{totalLabel}</div>
        </div>
        <div>
          <div className="text-lg font-semibold text-green-700">{summary.imported + summary.updated}</div>
          <div className="text-xs text-muted-foreground">Imported</div>
        </div>
        <div>
          <div className="text-lg font-semibold text-destructive">{summary.failed}</div>
          <div className="text-xs text-muted-foreground">Failed</div>
        </div>
        <div>
          <div className="text-lg font-semibold text-amber-600">{summary.duplicates.length}</div>
          <div className="text-xs text-muted-foreground">Duplicates</div>
        </div>
      </div>

      {summary.errors.length > 0 && (
        <div>
          <div className="text-sm font-medium mb-1">{failedLabel}</div>
          <div className="max-h-40 overflow-y-auto space-y-1">
            {summary.errors.map((e, idx) => (
              <div key={idx} className="text-xs rounded bg-destructive/10 text-destructive p-2">
                {e.item_name}{e.row ? ` (row ${e.row})` : ""}: {(e.messages ?? []).join("; ")}
              </div>
            ))}
          </div>
        </div>
      )}

      {summary.duplicates.length > 0 && (
        <div>
          <div className="text-sm font-medium mb-1">{duplicateLabel}</div>
          <div className="max-h-32 overflow-y-auto space-y-1">
            {summary.duplicates.map((d, idx) => (
              <div key={idx} className="text-xs rounded bg-amber-500/10 text-amber-700 p-2">
                {d.item_name}{d.row ? ` (row ${d.row})` : ""} —{" "}
                {d.action === "skipped" ? "skipped" : d.action === "updated" ? "updated" : "created as new revision"}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  // item_type lookup by item_code (Inventory master) — used as a fallback
  // when a bom_components row has no type of its own, so a Product/MC
  // added as a component still badges correctly even before it has a BOM.
  const itemTypeByCode = useMemo(() => {
    const m: Record<string, string> = {};
    inventoryItems.forEach(i => { if (i.item_type) m[i.item_code] = i.item_type; });
    return m;
  }, [inventoryItems]);

  // header lookup by item_code (so a component referencing another product is treated as a sub-assembly)
  const headerByCode = useMemo(() => {
    const m: Record<string, BomHeader> = {};
    headers.forEach(h => { m[h.item_code] = h; });
    return m;
  }, [headers]);

  const componentsByBomId = useMemo(() => {
    const m: Record<string, BomComponentRow[]> = {};
    allComponents.forEach(c => {
      (m[c.bom_id] ||= []).push(c);
    });
    Object.values(m).forEach(arr => arr.sort((a, b) => (a.item_seq ?? 0) - (b.item_seq ?? 0)));
    return m;
  }, [allComponents]);

  // A component only counts as an expandable sub-assembly if it's a type
  // that's actually manufactured (Product / Manufacturing Component) —
  // matches the "(Sub-Assembly)" convention already used in the Add
  // Component picker. Without this, a Raw Material/Consumable that has a
  // stray BOM header of its own (e.g. bad import/test data) gets rendered
  // as if it were a sub-assembly, showing the same item twice — once as
  // the plain component row, once expanded into its own bogus "children".
  const isSubAssemblyType = (type: string | null | undefined) =>
    ["Product", "Manufacturing Component (MC)"].includes(type || "");

  // build a recursive tree from a BOM header
  const buildTree = (header: BomHeader, prefix = "", visited = new Set<string>()): TreeNode => {
    const node: TreeNode = {
      key: prefix + header.id,
      code: header.item_code,
      name: header.item_name,
      type: header.item_type || "Product",
      qty: 1,
      unit: header.uom,
      stock: stock[header.item_code] ?? 0,
      parentBomId: header.id,
      children: [],
    };
    if (visited.has(header.id)) return node;
    const nextVisited = new Set(visited).add(header.id);
    const rows = componentsByBomId[header.id] ?? [];
    node.children = rows.map((r) => {
      const subHeader = headerByCode[r.component];
      if (subHeader && subHeader.id !== header.id && isSubAssemblyType(subHeader.item_type)) {
        const sub = buildTree(subHeader, prefix + r.id + "/", nextVisited);
        sub.qty = Number(r.quantity) || 0;
        sub.unit = r.uom || sub.unit;
        sub.bomId = r.id;
        sub.key = prefix + r.id;
        return sub;
      }
      return {
        key: prefix + r.id,
        code: r.component,
        name: r.description,
        type: r.type || itemTypeByCode[r.component] || "Material",
        qty: Number(r.quantity) || 0,
        unit: r.uom || "pcs",
        stock: stock[r.component] ?? 0,
        bomId: r.id,
        parentBomId: header.id,
        children: [],
      };
    });
    return node;
  };

  const filteredHeaders = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return headers;
    return headers.filter(h =>
      h.item_code.toLowerCase().includes(q) || h.item_name.toLowerCase().includes(q)
    );
  }, [headers, search]);

  // One entry per product, not per revision — every revision of the same
  // item_code is grouped together so switching revisions doesn't look like
  // switching to an unrelated BOM. Only finished Products are listed here;
  // a BOM belonging to a Manufacturing Component, Raw Material, or
  // Consumable (e.g. a sub-assembly authored on its own before being used
  // as a component) only shows up once you drill into a product's tree,
  // not as a top-level entry of its own.
  const productGroups = useMemo(() => {
    const groups = new Map<string, BomHeader[]>();
    filteredHeaders
      .filter(h => (h.item_type || "").trim().toLowerCase() === "product")
      .forEach(h => {
        const arr = groups.get(h.item_code) ?? [];
        arr.push(h);
        groups.set(h.item_code, arr);
      });
    groups.forEach(arr => arr.sort((a, b) => (b.revision_number ?? 0) - (a.revision_number ?? 0)));
    return Array.from(groups.values());
  }, [filteredHeaders]);

  const revisionsForItemCode = (itemCode: string) =>
    headers
      .filter(h => h.item_code === itemCode)
      .sort((a, b) => (b.revision_number ?? 0) - (a.revision_number ?? 0));

  const selectProduct = (group: BomHeader[]) => {
    const preferred = group.find(h => h.status === "Active") ?? group[0];
    setSelectedHeaderId(preferred.id);
  };

  const selectedHeader = headers.find(h => h.id === selectedHeaderId) || null;
  const tree = selectedHeader ? buildTree(selectedHeader) : null;

  const mapApiOpsToRows = (ops: any[]): NewOperationRow[] =>
    ops.map((o: any) => ({
      tempId: crypto.randomUUID(),
      operation_seq: o.operation_seq,
      operation_code: o.operation_code || "",
      department: o.department || "",
      work_center: o.work_center || "",
      setup_time: Number(o.setup_time) || 0,
      run_time: Number(o.run_time) || 0,
      labor_cost: Number(o.labor_cost) || 0,
      qc_required: !!o.qc_required,
    }));

  // Operations aren't embedded on the header the way components are —
  // load them separately whenever the selected BOM changes.
  useEffect(() => {
    if (!selectedHeaderId) {
      setViewOperations([]);
      return;
    }
    let cancelled = false;
    axios.get("/api/bom-operations", { params: { bom_id: selectedHeaderId } })
      .then(res => {
        if (cancelled) return;
        const ops = Array.isArray(res.data) ? res.data : res.data?.data ?? [];
        setViewOperations(mapApiOpsToRows(ops));
      })
      .catch(() => { if (!cancelled) setViewOperations([]); });
    return () => { cancelled = true; };
  }, [selectedHeaderId]);

  const openEditOperations = () => {
    setEditOpsRows(viewOperations.map(r => ({ ...r })));
    setEditOpsDialogOpen(true);
  };

  const saveOperationsEdit = async () => {
    if (!selectedHeader) return;
    setSavingOps(true);
    try {
      await axios.post("/api/bom-operations/delete-by-bom", { bom_id: selectedHeader.id });

      const finalEditOpsRows = editOpsEditorRef.current?.flushPending() ?? editOpsRows;
      const validRows = finalEditOpsRows.filter(r => r.operation_code.trim());
      if (validRows.length > 0) {
        await axios.post("/api/bom-operations", validRows.map(r => ({
          bom_id: selectedHeader.id,
          operation_seq: r.operation_seq,
          operation_code: r.operation_code,
          department: r.department,
          work_center: r.work_center,
          setup_time: r.setup_time,
          run_time: r.run_time,
          labor_cost: r.labor_cost,
          qc_required: r.qc_required,
        })));
      }

      const res = await axios.get("/api/bom-operations", { params: { bom_id: selectedHeader.id } });
      const ops = Array.isArray(res.data) ? res.data : res.data?.data ?? [];
      setViewOperations(mapApiOpsToRows(ops));

      toast({ title: "Operations updated" });
      setEditOpsDialogOpen(false);
    } catch (error: any) {
      toast({
        title: "Failed to update operations",
        description: error.response?.data?.message || error.message,
        variant: "destructive",
      });
    } finally {
      setSavingOps(false);
    }
  };

  // stats
  const stats = useMemo(() => {
    const uniqueComps = new Set(allComponents.map(c => c.component)).size;
    let maxLvls = 0;
    headers.forEach(h => {
      const t = buildTree(h);
      const depth = (n: TreeNode, d = 0): number => n.children.length === 0 ? d : Math.max(...n.children.map(c => depth(c, d + 1)));
      maxLvls = Math.max(maxLvls, depth(t));
    });
    let gaps = 0;
    allComponents.forEach(c => {
      if ((stock[c.component] ?? 0) < Number(c.quantity)) gaps++;
    });
    return { boms: headers.length, comps: uniqueComps, lvls: maxLvls, gaps };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headers, allComponents, stock]);

  // ─────────────────── tree renderer ───────────────────
  const toggle = (key: string) => {
    setCollapsed(prev => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key); else n.add(key);
      return n;
    });
  };

  const renderRow = (node: TreeNode, level = 0) => {
    const hasChildren = node.children.length > 0;
    const isOpen = !collapsed.has(node.key);
    const totalNeed = node.qty;
    return (
      <div key={node.key}>
        <div
          className="group flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-muted/50 border border-transparent hover:border-border transition-colors"
          style={{ marginLeft: level * 18 }}
        >
          {hasChildren ? (
            <button onClick={() => toggle(node.key)} className="h-5 w-5 inline-flex items-center justify-center rounded border bg-background hover:border-primary hover:text-primary">
              {isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            </button>
          ) : (
            <span className="h-5 w-5 inline-block" />
          )}
          <span className="h-6 w-6 inline-flex items-center justify-center rounded border bg-card">
            {typeIcon(node.type)}
          </span>
          <span className="font-mono text-xs font-semibold min-w-[90px]">{node.code}</span>
          <span className="text-xs text-muted-foreground flex-1 truncate">{node.name}</span>
          <Badge variant="outline" className={`text-[10px] uppercase ${typeBadge(node.type)}`}>{node.type}</Badge>
          <span className="text-xs font-medium text-amber-600 min-w-[44px] text-right">{node.qty}</span>
          <span className="text-[10px] text-muted-foreground min-w-[28px]">{node.unit}</span>
          <span className={`text-xs font-medium min-w-[60px] text-right ${stockColor(node.stock, totalNeed)}`}>
            [{node.stock}]
          </span>
          <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            {selectedHeader?.status === "Draft" ? (
              <>
                {(node.parentBomId || headerByCode[node.code]) && (
                  <Button size="icon" variant="ghost" className="h-6 w-6"
                    onClick={() => openAddComp(headerByCode[node.code]?.id || node.parentBomId!)}>
                    <Plus className="h-3 w-3" />
                  </Button>
                )}
                {node.bomId && (
                  <Button size="icon" variant="ghost" className="h-6 w-6 text-red-600 hover:text-red-700"
                    onClick={() => deleteComponent(node.bomId!)}>
                    <X className="h-3 w-3" />
                  </Button>
                )}
              </>
            ) : (
              <Lock className="h-3 w-3 text-muted-foreground" />
            )}
          </div>
        </div>
        {hasChildren && isOpen && (
          <div className="border-l border-dashed border-border ml-3">
            {node.children.map(c => renderRow(c, level + 1))}
          </div>
        )}
      </div>
    );
  };

  const expandAll = () => setCollapsed(new Set());
  const collapseAll = () => {
    if (!tree) return;
    const all = new Set<string>();
    const walk = (n: TreeNode) => { if (n.children.length) { all.add(n.key); n.children.forEach(walk); } };
    walk(tree);
    setCollapsed(all);
  };

  // ─────────────────── actions ───────────────────
  const openAddComp = (bomId: string) => {
    setAddParentBomId(bomId);
    setCompForm({ code: "", name: "", type: "Material", qty: 1, unit: "pcs" });
    setCompModalOpen(true);
  };

  const autoFillComp = (code: string) => {
    setCompForm(f => ({ ...f, code }));
    const item = inventoryItems.find(i => i.item_code.toLowerCase() === code.toLowerCase());
    if (item) {
      setCompForm(f => ({
        ...f,
        code: item.item_code,
        name: item.item_name,
        type: item.item_type || f.type,
      }));
    }
  };

  const resetNewBomDialog = () => {
    setBomForm({ code: "", name: "", type: "Product", uom: "", revision: "A", effective_date: "", remarks: "" });
    setMaterialRows([]);
    setOperationRows([]);
    setNewBomTab("header");
    setRevisingFromId(null);
    setRevisionBaseline(null);
    setProductMode("existing");
  };

  // Order-independent, field-only snapshot so reordering rows doesn't count
  // as a "change" but any real edit (or add/remove) does.
  const snapshotMaterials = (rows: NewMaterialRow[]) =>
    JSON.stringify(
      [...rows]
        .map(r => ({ component: r.component, quantity: r.quantity, uom: r.uom, scrap_percent: r.scrap_percent }))
        .sort((a, b) => a.component.localeCompare(b.component))
    );

  const snapshotOperations = (rows: NewOperationRow[]) =>
    JSON.stringify(
      [...rows]
        .map(r => ({
          operation_code: r.operation_code,
          department: r.department,
          work_center: r.work_center,
          setup_time: r.setup_time,
          run_time: r.run_time,
          labor_cost: r.labor_cost,
          qc_required: r.qc_required,
        }))
        .sort((a, b) => a.operation_code.localeCompare(b.operation_code))
    );

  const openNewBomDialog = () => {
    resetNewBomDialog();
    setBomModalOpen(true);
  };

  const saveBOM = async () => {
    if (productMode === "existing" && !bomForm.code) {
      toast({ title: "Select a Product Code", variant: "destructive" });
      setNewBomTab("header");
      return;
    }
    if (productMode === "new" && (!bomForm.code.trim() || !bomForm.name.trim())) {
      toast({ title: "Enter a Product Code and Name", variant: "destructive" });
      setNewBomTab("header");
      return;
    }

    // Commit anything sitting in the Add Material/Add Operation picker
    // fields that was never explicitly added via "Add Row" — otherwise a
    // fully-filled-in row typed right before clicking Save/Create is
    // silently dropped.
    const finalMaterialRows = materialsEditorRef.current?.flushPending() ?? materialRows;
    const finalOperationRows = operationsEditorRef.current?.flushPending() ?? operationRows;

    if (finalMaterialRows.length === 0) {
      toast({ title: "Add at least one material before creating the BOM", variant: "destructive" });
      setNewBomTab("materials");
      return;
    }
    if (finalOperationRows.length === 0) {
      toast({ title: "Add at least one operation before creating the BOM", variant: "destructive" });
      setNewBomTab("operations");
      return;
    }
    if (
      revisingFromId &&
      revisionBaseline &&
      snapshotMaterials(finalMaterialRows) === revisionBaseline.materials &&
      snapshotOperations(finalOperationRows) === revisionBaseline.operations
    ) {
      toast({
        title: "No changes made",
        description: "A new revision must include at least one change to materials or operations.",
        variant: "destructive",
      });
      return;
    }

    try {
      // In "new product" mode the Product doesn't exist in Inventory yet —
      // create it first, then build its BOM against the resulting item_code.
      if (productMode === "new") {
        await axios.post("/api/inventory-stock", {
          item_code: bomForm.code.trim(),
          item_name: bomForm.name.trim(),
          item_type: "Product",
          uom: bomForm.uom || "Nos",
          location: "Default",
          quantity_on_hand: 0,
          allocated_quantity: 0,
          available_quantity: 0,
        });
      }

      const headerRes = await axios.post("/api/bom-headers", {
        item_code: bomForm.code,
        item_name: bomForm.name,
        item_type: bomForm.type,
        uom: bomForm.uom,
        revision: bomForm.revision,
        effective_date: bomForm.effective_date || null,
        remarks: bomForm.remarks || null,
        parent_bom_id: revisingFromId || null,
        revision_number: nextRevisionNumber(bomForm.code),
      });
      const bomId = headerRes.data.id;

      await axios.post("/api/bom-components/bulk", finalMaterialRows.map(r => ({
        bom_id: bomId,
        component: r.component,
        description: r.description,
        quantity: r.quantity,
        uom: r.uom,
        scrap_percent: r.scrap_percent,
        type: r.item_type || "",
      })));

      await axios.post("/api/bom-operations", finalOperationRows.map(r => ({
        bom_id: bomId,
        operation_seq: r.operation_seq,
        operation_code: r.operation_code,
        department: r.department,
        work_center: r.work_center,
        setup_time: r.setup_time,
        run_time: r.run_time,
        labor_cost: r.labor_cost,
        qc_required: r.qc_required,
      })));

      toast({ title: revisingFromId ? "Revision created as Draft" : "BOM created as Draft" });

      setBomModalOpen(false);
      resetNewBomDialog();

      await loadAll();
      setSelectedHeaderId(bomId);
    } catch (error: any) {
      toast({
        title: "Failed",
        description: error.response?.data?.message || error.message,
        variant: "destructive",
      });
    }
  };

  const activateBom = async (id: string) => {
    setActivating(true);
    try {
      const res = await axios.post(`/api/bom-headers/${id}/activate`);
      const cascaded = (res.data?.activated_item_codes ?? []).slice(1);
      const skipped = res.data?.skipped ?? [];
      const warnings = res.data?.warnings ?? [];
      toast({
        title: "BOM activated",
        description: [
          cascaded.length > 0 ? `Also activated: ${cascaded.join(", ")}` : null,
          ...warnings,
          skipped.length > 0 ? `Left as Draft (needs attention): ${skipped.map((s: any) => s.item_code).join(", ")}` : null,
        ].filter(Boolean).join(" · ") || undefined,
        variant: skipped.length > 0 ? "destructive" : "default",
      });
      await loadAll();
    } catch (error: any) {
      toast({
        title: "Cannot activate",
        description: error.response?.data?.message || error.message,
        variant: "destructive",
      });
    } finally {
      setActivating(false);
    }
  };

  // Computed from every existing revision of this product, not just the one
  // being revised — revising from an older revision (e.g. Rev A when a Rev B
  // already exists) must not produce a second "Rev B".
  const nextRevisionLabel = (itemCode: string) => {
    const used = new Set(headers.filter(h => h.item_code === itemCode).map(h => h.revision));
    let code = "A".charCodeAt(0);
    while (used.has(String.fromCharCode(code)) && code < "Z".charCodeAt(0)) code++;
    const letter = String.fromCharCode(code);
    return used.has(letter) ? `REV-${headers.filter(h => h.item_code === itemCode).length + 1}` : letter;
  };

  const nextRevisionNumber = (itemCode: string) =>
    headers.filter(h => h.item_code === itemCode).length + 1;

  const createRevision = async (header: BomHeader) => {
    try {
      const opsRes = await axios.get("/api/bom-operations", { params: { bom_id: header.id } });
      const ops = Array.isArray(opsRes.data) ? opsRes.data : opsRes.data?.data ?? [];
      const comps = componentsByBomId[header.id] ?? [];

      resetNewBomDialog();
      setBomForm({
        code: header.item_code,
        name: header.item_name,
        type: header.item_type,
        uom: header.uom,
        revision: nextRevisionLabel(header.item_code),
        effective_date: "",
        remarks: header.remarks || "",
      });
      const initialMaterials: NewMaterialRow[] = comps.map(c => ({
        tempId: crypto.randomUUID(),
        component: c.component,
        description: c.description,
        uom: c.uom,
        quantity: Number(c.quantity) || 0,
        scrap_percent: Number(c.scrap_percent) || 0,
        stock: stock[c.component] ?? 0,
        item_type: c.type || null,
      }));
      const initialOperations = mapApiOpsToRows(ops);
      setMaterialRows(initialMaterials);
      setOperationRows(initialOperations);
      setRevisionBaseline({
        materials: snapshotMaterials(initialMaterials),
        operations: snapshotOperations(initialOperations),
      });
      setRevisingFromId(header.id);
      setBomModalOpen(true);
    } catch (error: any) {
      toast({
        title: "Failed to load BOM for revision",
        description: error.response?.data?.message || error.message,
        variant: "destructive",
      });
    }
  };

  const saveComp = async () => {
    if (!addParentBomId || !compForm.code || !compForm.name) {
      toast({ title: "Code and name required", variant: "destructive" });
      return;
    }

    const existing = componentsByBomId[addParentBomId] ?? [];

    if (
      existing.some(
        (c) => c.component.toLowerCase() === compForm.code.toLowerCase()
      )
    ) {
      toast({
        title: "Component already exists",
        variant: "destructive",
      });
      return;
    }

    const nextSeq =
      (existing.reduce((m, r) => Math.max(m, r.item_seq || 0), 0) || 0) + 10;

    try {
      await axios.post("/api/bom-components", {
        bom_id: addParentBomId,
        component: compForm.code,
        description: compForm.name,
        type: compForm.type,
        quantity: compForm.qty,
        uom: compForm.unit,
        item_seq: nextSeq,
        operation_seq: 10,
      });

      toast({ title: "Component added" });
      setCompModalOpen(false);
      await loadAll();
    } catch (error: any) {
      toast({
        title: "Failed",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const deleteComponent = async (rowId: string) => {
    try {
      await axios.delete(`/api/bom-components/${rowId}`);

      toast({ title: "Component removed" });
      await loadAll();
    } catch (error: any) {
      toast({
        title: "Delete failed",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  // ─────────────────── explosion ───────────────────
  const explosion = useMemo(() => {
    if (!expBomId) return [];
    const header = headers.find(h => h.id === expBomId);
    if (!header) return [];
    const root = buildTree(header);
    // flatten leaves only (materials/components without sub-bom)
    const acc: Record<string, { code: string; name: string; type: string; unit: string; need: number; stock: number }> = {};
    const walk = (n: TreeNode, mult: number) => {
      if (n.children.length === 0) {
        const need = n.qty * mult;
        if (!acc[n.code]) acc[n.code] = { code: n.code, name: n.name, type: n.type, unit: n.unit, need: 0, stock: stock[n.code] ?? 0 };
        acc[n.code].need += need;
      } else {
        n.children.forEach(c => walk(c, mult * (c === n ? 1 : 1)));
        // for sub-assemblies: child quantities are absolute per parent unit, multiply by qty
        // re-walk children with their qty as multiplier:
      }
    };
    // Correct multi-level explosion
    const walk2 = (n: TreeNode, mult: number) => {
      if (n.children.length === 0) {
        if (!acc[n.code]) acc[n.code] = { code: n.code, name: n.name, type: n.type, unit: n.unit, need: 0, stock: stock[n.code] ?? 0 };
        acc[n.code].need += n.qty * mult;
        return;
      }
      n.children.forEach(c => walk2(c, mult * n.qty));
    };
    // root.qty is 1 for the assembly; user's expQty multiplies the root
    root.children.forEach(c => walk2(c, expQty));
    return Object.values(acc).sort((a, b) => a.code.localeCompare(b.code));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expBomId, expQty, headers, allComponents, stock]);

  // ─────────────────── where used ───────────────────
  const allComponentCodes = useMemo(() => {
    const s = new Set<string>();
    allComponents.forEach(c => s.add(c.component));
    return Array.from(s).sort();
  }, [allComponents]);

  const whereUsed = useMemo(() => {
    if (!wuCode) return [];
    const rows = allComponents.filter(c => c.component === wuCode);
    return rows.map(r => {
      const h = headers.find(x => x.id === r.bom_id);
      return h ? { headerId: h.id, parentCode: h.item_code, parentName: h.item_name, qty: Number(r.quantity), unit: r.uom } : null;
    }).filter(Boolean) as any[];
  }, [wuCode, allComponents, headers]);

  // ─────────────────── render ───────────────────
  return (
    <Layout>
      <div className="min-h-[calc(100vh-4rem)] bg-[#e8eef4] p-4 md:p-6">
        <div className="max-w-[1600px] mx-auto space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">BOM Manager</h1>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">Bill of Materials · MRP</p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={exportBoms}>
                <Download className="h-4 w-4 mr-1" /> Export BOMs
              </Button>
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <Upload className="h-4 w-4 mr-1" /> Import BOMs
              </Button>
              <Button variant="outline" onClick={() => setEnterpriseImportOpen(true)}>
                <Upload className="h-4 w-4 mr-1" /> Enterprise Import
              </Button>
              <Button onClick={openNewBomDialog}>
                <Plus className="h-4 w-4 mr-1" /> New BOM
              </Button>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatCard label="Total BOMs" value={stats.boms} accent="bg-blue-500" />
            <StatCard label="Unique Components" value={stats.comps} accent="bg-teal-500" />
            <StatCard label="Max BOM Levels" value={stats.lvls} accent="bg-emerald-500" />
            <StatCard label="Stock Gaps" value={stats.gaps} accent="bg-amber-500" />
          </div>

          {/* Tabs */}
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="tree">BOM Tree</TabsTrigger>
              <TabsTrigger value="explosion">BOM Explosion</TabsTrigger>
              <TabsTrigger value="whereused">Where Used</TabsTrigger>
            </TabsList>

            {/* ── Tree tab ── */}
            <TabsContent value="tree" className="mt-4">
              <div className="grid grid-cols-1 md:grid-cols-[300px_1fr] gap-4">
                {/* Left list */}
                <Card>
                  <CardHeader className="py-3">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <Package className="h-4 w-4 text-emerald-600" /> Products / Assemblies
                      </CardTitle>
                    </div>
                  </CardHeader>
                  <div className="px-3 pb-2">
                    <div className="relative">
                      <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        placeholder="Search BOMs..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="pl-8 h-9 text-sm"
                      />
                    </div>
                  </div>
                  <CardContent className="p-0 max-h-[calc(100vh-360px)] overflow-y-auto">
                    {loading ? (
                      <div className="p-6 text-center text-sm text-muted-foreground">Loading…</div>
                    ) : productGroups.length === 0 ? (
                      <div className="p-6 text-center text-sm text-muted-foreground">No BOMs found</div>
                    ) : productGroups.map(group => {
                      const active = group.find(h => h.status === "Active");
                      const isSelected = group.some(h => h.id === selectedHeaderId);
                      const rep = active ?? group[0];
                      return (
                        <button
                          key={rep.item_code}
                          onClick={() => {
                            selectProduct(group);
                            setSelectedProductCode(rep.item_code);
                          }}
                          className={`w-full text-left px-3 py-2.5 border-b flex items-center gap-2.5 hover:bg-muted/50 ${isSelected ? "bg-primary/10 border-l-2 border-l-primary" : ""}`}
                        >
                          <span className="h-7 w-7 inline-flex items-center justify-center rounded border bg-card">
                            {typeIcon(rep.item_type)}
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="font-mono text-xs font-semibold truncate">{rep.item_code}</div>
                            <div className="text-[11px] text-muted-foreground truncate">{rep.item_name}</div>
                            <div className="flex gap-1 mt-0.5 items-center">
                              <Badge variant="outline" className={`text-[9px] ${typeBadge(rep.item_type)}`}>{rep.item_type}</Badge>
                              {active ? (
                                <Badge variant="outline" className={`text-[9px] ${statusBadge("Active")}`}>Rev {active.revision} · Active</Badge>
                              ) : (
                                <Badge variant="outline" className="text-[9px] bg-muted text-muted-foreground">No active revision</Badge>
                              )}
                              {group.length > 1 && (
                                <span className="text-[9px] text-muted-foreground">{group.length} revisions</span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </CardContent>
                </Card>

                {/* Right tree */}
                <Card>
                  <CardHeader className="py-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <CardTitle className="text-sm flex items-center gap-2">
                        {selectedHeader ? (
                          <>
                            {typeIcon(selectedHeader.item_type)}
                            <span className="font-mono">{selectedHeader.item_code}</span>
                            <span className="text-muted-foreground font-normal">— {selectedHeader.item_name}</span>
                          </>
                        ) : (
                          <span className="text-muted-foreground">Select a product</span>
                        )}
                      </CardTitle>
                      {selectedHeader && (
                        <div className="flex gap-2 items-center">
                          <Badge variant="outline" className={`text-[10px] ${statusBadge(selectedHeader.status)}`}>{selectedHeader.status}</Badge>
                          {revisionsForItemCode(selectedHeader.item_code).length > 1 && (
                            <Select value={selectedHeader.id} onValueChange={setSelectedHeaderId}>
                              <SelectTrigger className="h-8 w-40 text-xs"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {revisionsForItemCode(selectedHeader.item_code).map(rev => (
                                  <SelectItem key={rev.id} value={rev.id}>
                                    Rev {rev.revision} — {rev.status}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => setHistoryDialogOpen(true)}>
                            <History className="h-3.5 w-3.5 mr-1" /> History
                          </Button>
                          {revisionsForItemCode(selectedHeader.item_code).length > 1 && (
                            <Button size="sm" variant="ghost" onClick={() => setCompareDialogOpen(true)}>
                              <ArrowRight className="h-3.5 w-3.5 mr-1" /> Compare
                            </Button>
                          )}
                          <Button size="sm" variant="outline" onClick={expandAll}>Expand All</Button>
                          <Button size="sm" variant="outline" onClick={collapseAll}>Collapse</Button>
                          {selectedHeader.status === "Draft" && (
                            <>
                              <Button size="sm" onClick={() => openAddComp(selectedHeader.id)}>
                                <Plus className="h-3.5 w-3.5 mr-1" /> Component
                              </Button>
                              <Button size="sm" variant="outline" onClick={openEditOperations}>
                                <Layers className="h-3.5 w-3.5 mr-1" /> Edit Operations
                              </Button>
                              <Button size="sm" variant="outline" className="text-emerald-700 border-emerald-300"
                                disabled={activating} onClick={() => activateBom(selectedHeader.id)}>
                                <ShieldCheck className="h-3.5 w-3.5 mr-1" /> {activating ? "Releasing…" : "Release"}
                              </Button>
                            </>
                          )}
                          {selectedHeader.status === "Active" && (
                            <Button size="sm" variant="outline" onClick={() => createRevision(selectedHeader)}>
                              <Layers className="h-3.5 w-3.5 mr-1" /> Create Revision
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="max-h-[calc(100vh-340px)] overflow-y-auto">
                    {!tree ? (
                      <div className="text-center py-16 text-muted-foreground text-sm">
                        <Layers className="h-10 w-10 mx-auto mb-3 opacity-30" />
                        Select a product from the list to view its Bill of Materials
                      </div>
                    ) : tree.children.length === 0 ? (
                      <div className="text-center py-12 text-muted-foreground text-sm">
                        {selectedHeader?.status === "Draft"
                          ? <>No components yet. Click <strong>+ Component</strong> to add one.</>
                          : "No components on this BOM."}
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        {tree.children.map(c => renderRow(c, 0))}
                      </div>
                    )}

                    {tree && (
                      <div className="mt-6 pt-4 border-t">
                        <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                          Operations
                        </div>
                        {viewOperations.length === 0 ? (
                          <div className="text-center py-8 text-muted-foreground text-sm">
                            {selectedHeader?.status === "Draft"
                              ? <>No operations yet. Click <strong>Edit Operations</strong> to add some.</>
                              : "No operations on this BOM."}
                          </div>
                        ) : (
                          <BomOperationsEditor
                            rows={viewOperations}
                            onRowsChange={() => {}}
                            operationsMaster={operationsMaster}
                            readOnly
                          />
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            {/* ── Explosion tab ── */}
            <TabsContent value="explosion" className="mt-4">
              <Card>
                <CardHeader className="py-3">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Layers className="h-4 w-4 text-amber-600" /> BOM Explosion — Net Requirements
                    </CardTitle>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Label className="text-xs text-muted-foreground">Produce Qty:</Label>
                      <Input type="number" min={1} value={expQty}
                        onChange={(e) => setExpQty(Math.max(1, Number(e.target.value) || 1))}
                        className="w-24 h-9" />
                      <Select value={expBomId} onValueChange={setExpBomId}>
                        <SelectTrigger className="w-[280px] h-9">
                          <SelectValue placeholder="Select a BOM…" />
                        </SelectTrigger>
                        <SelectContent>
                          {headers.map(h => (
                            <SelectItem key={h.id} value={h.id}>{h.item_code} — {h.item_name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  {!expBomId ? (
                    <div className="text-center py-12 text-muted-foreground text-sm">Select a BOM to explode.</div>
                  ) : explosion.length === 0 ? (
                    <div className="text-center py-12 text-muted-foreground text-sm">No leaf components found.</div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Code</TableHead>
                          <TableHead>Name</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead className="text-right">Total Need</TableHead>
                          <TableHead className="text-right">On Hand</TableHead>
                          <TableHead className="text-right">Shortage</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {explosion.map(r => {
                          const short = Math.max(0, r.need - r.stock);
                          const status = r.stock <= 0 || r.stock < r.need
                            ? { label: "Short", cls: "bg-red-100 text-red-700 border-red-200", icon: <X className="h-3 w-3" /> }
                            : r.stock < r.need * 2
                              ? { label: "Low", cls: "bg-amber-100 text-amber-700 border-amber-200", icon: <AlertTriangle className="h-3 w-3" /> }
                              : { label: "OK", cls: "bg-emerald-100 text-emerald-700 border-emerald-200", icon: <CheckCircle2 className="h-3 w-3" /> };
                          return (
                            <TableRow key={r.code}>
                              <TableCell className="font-mono text-xs font-semibold">{r.code}</TableCell>
                              <TableCell>{r.name}</TableCell>
                              <TableCell>
                                <Badge variant="outline" className={`text-[10px] ${typeBadge(r.type)}`}>{r.type}</Badge>
                              </TableCell>
                              <TableCell className="text-right font-medium">{r.need} {r.unit}</TableCell>
                              <TableCell className={`text-right font-medium ${stockColor(r.stock, r.need)}`}>{r.stock}</TableCell>
                              <TableCell className={`text-right font-medium ${short > 0 ? "text-red-600" : "text-muted-foreground"}`}>{short}</TableCell>
                              <TableCell>
                                <Badge variant="outline" className={`gap-1 ${status.cls}`}>
                                  {status.icon} {status.label}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* ── Where Used tab ── */}
            <TabsContent value="whereused" className="mt-4">
              <Card>
                <CardHeader className="py-3">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <CompIcon className="h-4 w-4 text-purple-600" /> Where Used
                    </CardTitle>
                    <Select value={wuCode} onValueChange={setWuCode}>
                      <SelectTrigger className="w-[280px] h-9">
                        <SelectValue placeholder="Select component…" />
                      </SelectTrigger>
                      <SelectContent>
                        {allComponentCodes.map(c => (
                          <SelectItem key={c} value={c}>{c}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </CardHeader>
                <CardContent>
                  {!wuCode ? (
                    <div className="text-center py-12 text-muted-foreground text-sm">Select a component to see which BOMs use it.</div>
                  ) : whereUsed.length === 0 ? (
                    <div className="text-center py-12 text-muted-foreground text-sm">Not used in any BOM.</div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Used In (BOM)</TableHead>
                          <TableHead>Parent Name</TableHead>
                          <TableHead className="text-right">Qty</TableHead>
                          <TableHead>Unit</TableHead>
                          <TableHead className="text-right">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {whereUsed.map((r, i) => (
                          <TableRow key={i}>
                            <TableCell className="font-mono text-xs font-semibold">{r.parentCode}</TableCell>
                            <TableCell>{r.parentName}</TableCell>
                            <TableCell className="text-right">{r.qty}</TableCell>
                            <TableCell>{r.unit}</TableCell>
                            <TableCell className="text-right">
                              <Button size="sm" variant="outline" onClick={() => { setSelectedHeaderId(r.headerId); setTab("tree"); }}>
                                View BOM
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </div>

      {/* ── New BOM modal (Header / Materials / Operations) ── */}
      <Dialog open={bomModalOpen} onOpenChange={(o) => { setBomModalOpen(o); if (!o) resetNewBomDialog(); }}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{revisingFromId ? "Create Revision" : "New BOM"}</DialogTitle>
          </DialogHeader>

          <Tabs value={newBomTab} onValueChange={(v) => setNewBomTab(v as any)}>
            <TabsList>
              <TabsTrigger value="header">Header</TabsTrigger>
              <TabsTrigger value="materials">
                Materials {materialRows.length > 0 && <Badge variant="outline" className="ml-1.5 text-[10px]">{materialRows.length}</Badge>}
              </TabsTrigger>
              <TabsTrigger value="operations">
                Operations {operationRows.length > 0 && <Badge variant="outline" className="ml-1.5 text-[10px]">{operationRows.length}</Badge>}
              </TabsTrigger>
            </TabsList>

            {/* ── Header tab ── */}
            <TabsContent value="header" className="mt-4 space-y-3">
              {!revisingFromId && (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={productMode === "existing" ? "default" : "outline"}
                    onClick={() => setProductMode("existing")}
                  >
                    Existing Product
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={productMode === "new" ? "default" : "outline"}
                    onClick={() => {
                      setProductMode("new");
                      setBomForm(prev => ({ ...prev, code: generateProductCode(), name: "", uom: prev.uom || "Nos" }));
                    }}
                  >
                    New Product
                  </Button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">Product Code *</Label>
                  {productMode === "existing" ? (
                    <Select
                      value={bomForm.code || ""}
                      disabled={!!revisingFromId}
                      onValueChange={(value) => {
                        const item = inventoryItems.find(i => i.item_code === value);
                        setBomForm(prev => ({
                          ...prev,
                          code: value,
                          name: item?.item_name || "",
                          uom: item?.uom || prev.uom,
                          type: item?.item_type || prev.type,
                        }));
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select product code" />
                      </SelectTrigger>
                      <SelectContent>
                        {inventoryItems
                          .filter(item => item.item_code?.startsWith("PRD"))
                          .map((item) => (
                            <SelectItem key={item.item_code} value={item.item_code}>
                              {item.item_code}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      value={bomForm.code}
                      onChange={(e) => setBomForm({ ...bomForm, code: e.target.value })}
                      placeholder="e.g. PRD-0008"
                    />
                  )}
                </div>
                <div>
                  <Label className="text-xs">Status</Label>
                  <div className="h-10 flex items-center">
                    <Badge variant="outline" className={`text-[10px] ${statusBadge("Draft")}`}>Draft</Badge>
                    <span className="text-[10px] text-muted-foreground ml-2">Activate once materials & operations are added</span>
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Product Name{productMode === "new" ? " *" : ""}</Label>
                  {productMode === "new" ? (
                    <Input
                      value={bomForm.name}
                      onChange={(e) => setBomForm({ ...bomForm, name: e.target.value })}
                      placeholder="e.g. Gearbox Assembly"
                    />
                  ) : (
                    <div className="h-10 flex items-center px-3 rounded-md border bg-muted text-sm">
                      {bomForm.name || <span className="text-muted-foreground">— select a product code —</span>}
                    </div>
                  )}
                </div>
                <div>
                  <Label className="text-xs">UoM</Label>
                  {productMode === "new" ? (
                    <Input value={bomForm.uom} onChange={(e) => setBomForm({ ...bomForm, uom: e.target.value })} placeholder="Nos" />
                  ) : (
                    <div className="h-10 flex items-center px-3 rounded-md border bg-muted text-sm">
                      {bomForm.uom || <span className="text-muted-foreground">—</span>}
                    </div>
                  )}
                </div>
                <div>
                  <Label className="text-xs">Revision</Label>
                  <Input value={bomForm.revision} onChange={(e) => setBomForm({ ...bomForm, revision: e.target.value })} />
                </div>
                <div>
                  <Label className="text-xs">Effective Date</Label>
                  <Input type="date" value={bomForm.effective_date} onChange={(e) => setBomForm({ ...bomForm, effective_date: e.target.value })} />
                </div>
                <div className="col-span-2">
                  <Label className="text-xs">Remarks</Label>
                  <Textarea rows={2} value={bomForm.remarks} onChange={(e) => setBomForm({ ...bomForm, remarks: e.target.value })} placeholder="Optional notes about this BOM…" />
                </div>
              </div>
            </TabsContent>

            {/* ── Materials tab ── */}
            <TabsContent value="materials" className="mt-4">
              <BomMaterialsEditor
                ref={materialsEditorRef}
                rows={materialRows}
                onRowsChange={setMaterialRows}
                inventoryItems={inventoryItems}
                stock={stock}
                excludeItemCode={bomForm.code}
              />
            </TabsContent>

            {/* ── Operations tab ── */}
            <TabsContent value="operations" className="mt-4">
              <BomOperationsEditor
                ref={operationsEditorRef}
                rows={operationRows}
                onRowsChange={setOperationRows}
                operationsMaster={operationsMaster}
              />
            </TabsContent>
          </Tabs>

          <DialogFooter>
            <Button variant="outline" onClick={() => { setBomModalOpen(false); resetNewBomDialog(); }}>Cancel</Button>
            <Button onClick={saveBOM}>{revisingFromId ? "Create Revision" : "Create BOM"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Add Component modal ── */}
      <Dialog open={compModalOpen} onOpenChange={setCompModalOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Component</DialogTitle></DialogHeader>
          <div className="text-xs text-muted-foreground bg-muted rounded-md px-3 py-2 mb-2">
            Adding to: <span className="font-mono font-semibold text-foreground">
              {headers.find(h => h.id === addParentBomId)?.item_code ?? "—"}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Component Code *</Label>

              <Select
                value={compForm.code}
                onValueChange={(value) => {
                  const item = inventoryItems.find(i => i.item_code === value);

                  setCompForm(f => ({
                    ...f,
                    code: item?.item_code || "",
                    name: item?.item_name || "",
                    type: item?.item_type || f.type,
                  }));
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select code" />
                </SelectTrigger>

                <SelectContent>
                  {inventoryItems
                    .filter(item =>
                      [
                        "Material",
                        "Raw Material (RM)",
                        "Consumable",
                        "Component",
                        "Product",
                        "Manufacturing Component (MC)",
                      ].includes(item.item_type ?? "") &&
                      item.item_code !== headers.find(h => h.id === addParentBomId)?.item_code
                    )
                    .map((item) => (
                      <SelectItem key={item.item_code} value={item.item_code}>
                        {item.item_code}{["Product", "Manufacturing Component (MC)"].includes(item.item_type ?? "") ? " (Sub-Assembly)" : ""}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>

              <p className="text-[10px] text-muted-foreground mt-1">
                Select a component to auto-fill details — Products appear here too, as sub-assemblies
              </p>
            </div>
            <div>
              <Label className="text-xs">Component Name *</Label>
              <Input value={compForm.name} onChange={(e) => setCompForm({ ...compForm, name: e.target.value })} placeholder="Bearing 10010" />
            </div>
            <div>
              <Label className="text-xs">Type</Label>
              <Select value={compForm.type} onValueChange={(v) => setCompForm({ ...compForm, type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Material">Material</SelectItem>
                  <SelectItem value="Component">Component</SelectItem>
                  <SelectItem value="Assembly">Assembly</SelectItem>
                  <SelectItem value="Product">Product</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Qty Required *</Label>
              <Input type="number" min={0.001} step={0.001}
                value={compForm.qty}
                onChange={(e) => setCompForm({ ...compForm, qty: Number(e.target.value) })} />
            </div>
            <div>
              <Label className="text-xs">Unit of Measure</Label>
              <Select value={compForm.unit} onValueChange={(v) => setCompForm({ ...compForm, unit: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["pcs", "kg", "m", "l", "set", "lot", "Ea"].map(u => <SelectItem key={u} value={u}>{u}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCompModalOpen(false)}>Cancel</Button>
            <Button onClick={saveComp}>Add Component</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Operations (Draft BOMs only) */}
      <Dialog open={editOpsDialogOpen} onOpenChange={setEditOpsDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Operations — {selectedHeader?.item_code}</DialogTitle>
          </DialogHeader>
          <BomOperationsEditor
            ref={editOpsEditorRef}
            rows={editOpsRows}
            onRowsChange={setEditOpsRows}
            operationsMaster={operationsMaster}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpsDialogOpen(false)} disabled={savingOps}>Cancel</Button>
            <Button onClick={saveOperationsEdit} disabled={savingOps}>{savingOps ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Revision History */}
      <Dialog open={historyDialogOpen} onOpenChange={setHistoryDialogOpen}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Revision History — {selectedHeader?.item_code}</DialogTitle>
          </DialogHeader>
          {selectedHeader && (() => {
            const revisions = [...revisionsForItemCode(selectedHeader.item_code)].reverse(); // oldest first
            const byId = new Map(revisions.map(r => [r.id, r]));
            return (
              <div className="space-y-3">
                {revisions.map(rev => {
                  const parent = rev.parent_bom_id ? byId.get(rev.parent_bom_id) : null;
                  return (
                    <div key={rev.id} className={`border rounded-md p-3 ${rev.id === selectedHeader.id ? "border-primary bg-primary/5" : ""}`}>
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold">Rev {rev.revision}</span>
                        <Badge variant="outline" className={`text-[9px] ${statusBadge(rev.status)}`}>{rev.status}</Badge>
                      </div>
                      <div className="text-xs text-muted-foreground mt-1">
                        {rev.bom_number && <>{rev.bom_number} · </>}
                        {rev.created_at ? new Date(rev.created_at).toLocaleString() : "—"}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {parent ? <>Created from Rev {parent.revision}</> : "Original revision"}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {selectedHeader && (
        <RevisionCompareDialog
          open={compareDialogOpen}
          onOpenChange={setCompareDialogOpen}
          revisions={revisionsForItemCode(selectedHeader.item_code)}
          itemCode={selectedHeader.item_code}
        />
      )}

      <Dialog open={importOpen} onOpenChange={(open) => (open ? setImportOpen(true) : closeBomImportDialog())}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Import BOMs</DialogTitle>
            <p className="text-sm text-muted-foreground">
              Upload a CSV or Excel (.xlsx/.xls) file to bulk-create or update Bills of Materials.
              One row per component/material; rows sharing the same Item Code + Revision are grouped
              into a single BOM. Operations/routing are not imported — add those afterward via
              "Edit Operations".
            </p>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-md border border-dashed p-3">
              <div className="text-sm text-muted-foreground">
                Need the correct column format?
              </div>
              <Button variant="outline" size="sm" onClick={downloadBomSampleTemplate}>
                <Download className="h-4 w-4 mr-2" /> Download Sample CSV
              </Button>
            </div>

            <div className="space-y-2">
              <Label>CSV or Excel file</Label>
              <Input
                type="file"
                accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                onChange={handleBomImportFileChange}
              />
              {importFile && (
                <p className="text-xs text-muted-foreground">Selected: {importFile.name}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label>If a BOM matches an existing one (by Item Code + Revision)</Label>
              <Select value={duplicateAction} onValueChange={(v) => setDuplicateAction(v as typeof duplicateAction)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="skip">Skip duplicate BOMs</SelectItem>
                  <SelectItem value="update">Update materials on the existing Draft BOM</SelectItem>
                  <SelectItem value="create">Create as a new revision</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {importResult && (
              <div className="space-y-3 rounded-md border p-3">
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div>
                    <div className="text-lg font-semibold">{importResult.total}</div>
                    <div className="text-xs text-muted-foreground">Total BOMs</div>
                  </div>
                  <div>
                    <div className="text-lg font-semibold text-green-700">
                      {importResult.imported + importResult.updated}
                    </div>
                    <div className="text-xs text-muted-foreground">Imported</div>
                  </div>
                  <div>
                    <div className="text-lg font-semibold text-destructive">{importResult.failed}</div>
                    <div className="text-xs text-muted-foreground">Failed</div>
                  </div>
                  <div>
                    <div className="text-lg font-semibold text-amber-600">{importResult.duplicates.length}</div>
                    <div className="text-xs text-muted-foreground">Duplicates</div>
                  </div>
                </div>

                {importResult.errors.length > 0 && (
                  <div>
                    <div className="text-sm font-medium mb-1">Failed BOMs</div>
                    <div className="max-h-40 overflow-y-auto space-y-1">
                      {importResult.errors.map((e, idx) => (
                        <div key={idx} className="text-xs rounded bg-destructive/10 text-destructive p-2">
                          {e.item_name} (starting row {e.row}): {(e.messages ?? []).join("; ")}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {importResult.duplicates.length > 0 && (
                  <div>
                    <div className="text-sm font-medium mb-1">Duplicate BOMs</div>
                    <div className="max-h-32 overflow-y-auto space-y-1">
                      {importResult.duplicates.map((d, idx) => (
                        <div key={idx} className="text-xs rounded bg-amber-500/10 text-amber-700 p-2">
                          {d.item_name} (row {d.row}) —{" "}
                          {d.action === "skipped"
                            ? "skipped"
                            : d.action === "updated"
                            ? "updated existing BOM"
                            : "created as new revision"}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={closeBomImportDialog}>Close</Button>
            <Button onClick={runBomImport} disabled={!importFile || importing}>
              {importing ? "Importing..." : "Import"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={enterpriseImportOpen} onOpenChange={(open) => (open ? setEnterpriseImportOpen(true) : closeEnterpriseImportDialog())}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Enterprise Import — Items + Multi-Level BOM + Routing</DialogTitle>
            <p className="text-sm text-muted-foreground">
              Upload one Excel workbook with 3 sheets: Item Master, BOM Structure (Parent Code →
              Component Code), and Operations &amp; Routing. Any code used as a Parent Code gets its
              own BOM, so a component that's itself a manufactured sub-assembly automatically becomes
              a multi-level structure — no separate step needed.
            </p>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-md border border-dashed p-3">
              <div className="text-sm text-muted-foreground">
                Need the correct 3-sheet format?
              </div>
              <Button variant="outline" size="sm" onClick={downloadEnterpriseTemplate}>
                <Download className="h-4 w-4 mr-2" /> Download Template
              </Button>
            </div>

            <div className="space-y-2">
              <Label>Excel file (.xlsx)</Label>
              <Input
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={handleEnterpriseFileChange}
              />
              {enterpriseImportFile && (
                <p className="text-xs text-muted-foreground">Selected: {enterpriseImportFile.name}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label>If an item or BOM matches an existing one</Label>
              <Select value={enterpriseDuplicateAction} onValueChange={(v) => setEnterpriseDuplicateAction(v as typeof enterpriseDuplicateAction)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="skip">Skip duplicates</SelectItem>
                  <SelectItem value="update">Update existing (Draft BOMs only)</SelectItem>
                  <SelectItem value="create">Create as new (new item code / new BOM revision)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {enterpriseImportResult && (
              <div className="space-y-3">
                <div>
                  <div className="text-sm font-semibold mb-1">Item Master</div>
                  {renderImportSummary(enterpriseImportResult.items, "Total Rows", "Failed Rows", "Duplicate Items")}
                </div>
                <div>
                  <div className="text-sm font-semibold mb-1">BOM Structure &amp; Routing</div>
                  {renderImportSummary(enterpriseImportResult.boms, "Total BOMs", "Failed BOMs", "Duplicate BOMs")}
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={closeEnterpriseImportDialog}>Close</Button>
            <Button onClick={runEnterpriseImport} disabled={!enterpriseImportFile || enterpriseImporting}>
              {enterpriseImporting ? "Importing..." : "Import"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Layout>
  );
}

function StatCard({ label, value, accent }: { label: string; value: number; accent: string }) {
  return (
    <Card className="relative overflow-hidden">
      <div className={`absolute top-0 left-0 right-0 h-0.5 ${accent}`} />
      <CardContent className="p-4">
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">{label}</div>
        <div className="text-2xl font-bold">{value}</div>
      </CardContent>
    </Card>
  );
}
