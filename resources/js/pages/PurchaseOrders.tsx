import Layout from "@/components/Layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, Plus, Download, Edit, Trash2, Eye, Printer, ShoppingCart, Paperclip, FileText, Receipt, MoreVertical, Ban, Send, Clock, AlertTriangle, Package, Loader2, ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import axios from "axios";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import ItemAutocompleteInput, { AutocompleteItem } from "@/components/purchase/ItemAutocompleteInput";
import CreateBillDialog from "@/components/purchase/CreateBillDialog";

interface LineItem {
  id: string;
  num: number;
  itemCode: string;
  itemType?: string;
  description: string;
  hsnSac: string;
  hsnCode?: string; // --- IGNORE ---
  gstRate: number;
  quantity: number;
  price: number;
  amount: number;
  cgst: number;
  sgst: number;
  igst: number;
  tax: number;
  totalCost: number;
  uom?: string;
  promisedDate?: string;
  needBy?: string;
  originalPromise?: string;
  cess?: number;
   taxType?: string;
  placeOfSupply?: string;
  gstType?: "IGST" | "CGST_SGST";
}

interface TaxConfig {
  taxType: string;
  placeOfSupply: string;
  gstType: "IGST" | "CGST_SGST";
  addCess: boolean;
  cessPercent: number;
}


const PurchaseOrders = () => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [taxConfigOpen, setTaxConfigOpen] = useState(false);
  const [inventoryItems, setInventoryItems] = useState<AutocompleteItem[]>([]);
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<any[]>([]);
  const [selectedPO, setSelectedPO] = useState<any>(null);
  const [poBills, setPoBills] = useState<any[]>([]);
  const [createBillOpen, setCreateBillOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("lines");
  const [vendors, setVendors] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [poDocuments, setPoDocuments] = useState<any[]>([]);
  const [pendingDocumentFiles, setPendingDocumentFiles] = useState<File[]>([]);
  const [uploadingDocument, setUploadingDocument] = useState(false);
  const MAX_DOCUMENT_SIZE_BYTES = 50 * 1024 * 1024;
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(10);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  type PoSortField = "po_number" | "vendor" | "date" | "items" | "amount";
  const [sortField, setSortField] = useState<PoSortField>("date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const { toast } = useToast();
  const [currentPO, setCurrentPO] = useState<any | null>(null);
  // Track which PO is being edited
const [editingPO, setEditingPO] = useState<any>(null);

  // Tax configuration state
  const [taxConfig, setTaxConfig] = useState<TaxConfig>({
    taxType: "None",
    placeOfSupply: "",
    gstType: "IGST",
    addCess: false,
    cessPercent: 0,
  });

  // Global currencies list
  const currencies = [
    { code: "INR", name: "Indian Rupee", symbol: "₹" },
    { code: "USD", name: "US Dollar", symbol: "$" },
    { code: "EUR", name: "Euro", symbol: "€" },
    { code: "GBP", name: "British Pound", symbol: "£" },
    { code: "JPY", name: "Japanese Yen", symbol: "¥" },
    { code: "CNY", name: "Chinese Yuan", symbol: "¥" },
    { code: "AUD", name: "Australian Dollar", symbol: "A$" },
    { code: "CAD", name: "Canadian Dollar", symbol: "C$" },
    { code: "CHF", name: "Swiss Franc", symbol: "CHF" },
    { code: "HKD", name: "Hong Kong Dollar", symbol: "HK$" },
    { code: "SGD", name: "Singapore Dollar", symbol: "S$" },
    { code: "SEK", name: "Swedish Krona", symbol: "kr" },
    { code: "KRW", name: "South Korean Won", symbol: "₩" },
    { code: "NOK", name: "Norwegian Krone", symbol: "kr" },
    { code: "NZD", name: "New Zealand Dollar", symbol: "NZ$" },
    { code: "MXN", name: "Mexican Peso", symbol: "$" },
    { code: "ZAR", name: "South African Rand", symbol: "R" },
    { code: "BRL", name: "Brazilian Real", symbol: "R$" },
    { code: "RUB", name: "Russian Ruble", symbol: "₽" },
    { code: "AED", name: "UAE Dirham", symbol: "د.إ" },
    { code: "SAR", name: "Saudi Riyal", symbol: "﷼" },
    { code: "THB", name: "Thai Baht", symbol: "฿" },
    { code: "MYR", name: "Malaysian Ringgit", symbol: "RM" },
    { code: "IDR", name: "Indonesian Rupiah", symbol: "Rp" },
    { code: "PHP", name: "Philippine Peso", symbol: "₱" },
    { code: "PLN", name: "Polish Zloty", symbol: "zł" },
    { code: "TRY", name: "Turkish Lira", symbol: "₺" },
    { code: "DKK", name: "Danish Krone", symbol: "kr" },
    { code: "CZK", name: "Czech Koruna", symbol: "Kč" },
    { code: "HUF", name: "Hungarian Forint", symbol: "Ft" },
    { code: "ILS", name: "Israeli Shekel", symbol: "₪" },
    { code: "CLP", name: "Chilean Peso", symbol: "$" },
    { code: "COP", name: "Colombian Peso", symbol: "$" },
    { code: "ARS", name: "Argentine Peso", symbol: "$" },
    { code: "VND", name: "Vietnamese Dong", symbol: "₫" },
    { code: "EGP", name: "Egyptian Pound", symbol: "£" },
    { code: "PKR", name: "Pakistani Rupee", symbol: "₨" },
    { code: "BDT", name: "Bangladeshi Taka", symbol: "৳" },
    { code: "NGN", name: "Nigerian Naira", symbol: "₦" },
    { code: "KES", name: "Kenyan Shilling", symbol: "KSh" },
    { code: "QAR", name: "Qatari Riyal", symbol: "﷼" },
    { code: "KWD", name: "Kuwaiti Dinar", symbol: "د.ك" },
    { code: "BHD", name: "Bahraini Dinar", symbol: "BD" },
    { code: "OMR", name: "Omani Rial", symbol: "﷼" },
  ];

  // Form state
  const [formData, setFormData] = useState({
    operatingUnit: "",
    poNumber: "",
    revision: "0",
    type: "Purchase Order",
    supplier: "",
    site: "",
    shipTo: "L1 - LeaseQA",
    billTo: "L1 - LeaseQA",
    buyer: "",
      status: "Awaiting Approval",
    description: "",
    contact: "",
    total: "0.00",
    createdDate: new Date().toLocaleString(),
    expectedDate: "",
    paymentTerms: "",
    notes: "",
    discountType: "flat" as "flat" | "percentage",
    discountValue: 0,
    currency: "INR",
  });

  useEffect(() => {
    fetchPurchaseOrders();
    fetchVendors();
    fetchLocations();
    fetchInventoryItems();
    // Generate PO number
    setFormData(prev => ({
      ...prev,
      poNumber: `PO-${Date.now().toString().slice(-6)}`,
    }));
    
    const urlParams = new URLSearchParams(window.location.search);
    const quoteId = urlParams.get('quote');
    if (quoteId) {
      loadQuotationAndCreatePO(quoteId);
    }
  }, []);

 const fetchLocations = async () => {
  try {
    const response = await axios.get("/api/locations");
    const data = response.data?.data ?? response.data ?? [];
    setLocations(Array.isArray(data) ? data : []);
  } catch (error: any) {
    console.error("Error fetching locations:", error?.response?.data || error.message);
    setLocations([]);
  }
};

 const fetchInventoryItems = async () => {
  try {
    const response = await axios.get("/api/inventory-stock");
    const data = Array.isArray(response.data?.items)
      ? response.data.items.map((item: any) => ({
          id: item.id,
          item_code: item.itemCode || "-",
          item_name: item.itemName || item.description || "-",
          item_type: item.itemType || "",
          hsn_code: item.hsnCode || "",
          description: item.description || "-",
          unit_cost: item.purchasePrice ?? 0,
        }))
      : [];
    setInventoryItems(data);
  } catch (error: any) {
    console.error("Error fetching inventory items:", error?.response?.data || error.message);
    setInventoryItems([]);
  }
};

 const fetchVendors = async () => {
  try {
    console.log("Fetching vendors...");

    const response = await axios.get("/api/vendors", {
      params: { status: "Active" }
    });

    console.log("Full API Response:", response);
    console.log("Response Data:", response.data);

    const data = response.data;

    // Ensure vendors is always an array
    if (Array.isArray(data)) {
      console.log("Vendors Array:", data);
      setVendors(data);
    } else if (Array.isArray(data?.vendors)) {
      console.log("Vendors from data.vendors:", data.vendors);
      setVendors(data.vendors);
    } else {
      console.warn("Unexpected vendor response format:", data);
      setVendors([]);
    }

  } catch (error: any) {
    console.error(
      "Error fetching vendors:",
      error?.response?.data || error.message
    );
  }
};


  const loadQuotationAndCreatePO = async (quoteId: string) => {
  try {
    // Fetch quotation using Axios
    const response = await axios.get("/api/vendor_quotations", {
      params: { id: quoteId },
    });

    const quotation = response.data;

    if (!quotation) {
      throw new Error("Quotation not found");
    }

    // Populate form data
    setFormData(prev => ({
      ...prev,
      supplier: quotation.vendor_name,
      paymentTerms: quotation.terms || "Net 30",
    }));

    // Calculate line totals and taxes
    const lineTotal = quotation.quantity * quotation.quoted_price;
    const lineTax = lineTotal * 0.1; // 10% tax

    const newItem: LineItem = {
      id: Date.now().toString(),
      num: 1,
      itemCode: quotation.item_code,
      description: quotation.item_name,
      hsnSac: quotation.hsn || "",
      hsnCode: quotation.hsn_code || "", // --- IGNORE ---
      gstRate: 18,
      quantity: quotation.quantity,
      price: quotation.quoted_price,
      amount: lineTotal,
      cgst: 0,
      sgst: 0,
      igst: 0,
      tax: lineTax,
      totalCost: lineTotal + lineTax,
    };

    setLineItems([newItem]);
    setOpen(true);

    toast({
      title: "Quotation Loaded",
      description: "Complete PO details to create purchase order.",
    });
  } catch (error: any) {
    toast({
      title: "Error",
      description: error.response?.data?.message || error.message,
      variant: "destructive",
    });
  }
};


 const fetchPurchaseOrders = async () => {
  setLoading(true);
  try {
    const res = await axios.get("/api/purchase-orders");

    const orders = Array.isArray(res.data) ? res.data : res.data?.data || [];

    setPurchaseOrders(orders);
  } catch (err) {
    if (err.response) {
      console.error("Server Error:", err.response.data);
    } else {
      console.error("Failed to fetch POs:", err);
    }
    setPurchaseOrders([]);
  } finally {
    setLoading(false);
  }
};

const viewPurchaseOrder = async (poNumber: string) => {
  try {
    console.log("Fetching PO for number:", poNumber);

    // Fetch the PO by number
    const response = await axios.get("/api/purchase-orders", {
      params: { po_number: poNumber },
    });

    console.log("PO response:", response.data);

    const data = response.data;
    const po = Array.isArray(data) ? data[0] : data;

    if (!po) {
      toast({
        title: "PO Not Found",
        description: `Purchase order ${poNumber} could not be found.`,
        variant: "destructive",
      });
      return;
    }

    console.log("PO found:", po);

    // ✅ Fetch the line items from the separate table
    const linesResponse = await axios.get("/api/purchase-order-lines", {
      params: { po_id: po.id },
    });

    console.log("Line items response:", linesResponse.data);

    // /api/purchase-order-lines returns a plain array, filtered to this PO
    const lineItems = Array.isArray(linesResponse.data) ? linesResponse.data : [];

    // Format PO with lines and dates
    const formattedPO = {
      ...po,
      po_date: po.po_date ? new Date(po.po_date).toISOString().split("T")[0] : "-",
      expected_date: po.expected_date
        ? new Date(po.expected_date).toISOString().split("T")[0]
        : "-",
      purchase_order_items: lineItems,
      subtotal: po.subtotal || 0,
      tax: po.tax || 0,
      total: po.total || 0,
    };

    console.log("Formatted PO:", formattedPO);

    setSelectedPO(formattedPO);
    setViewOpen(true);

    // A PO can now have several bills against it (partial billing), so
    // fetch all of them for the "Bills" list in the dialog.
    fetchPoBills(po.id);
  } catch (error: any) {
    console.error("Error loading PO:", error);
    toast({
      title: "Error Loading PO",
      description: error.response?.data?.message || error.message || "Unknown error",
      variant: "destructive",
    });
  }
};

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "Completed":
        return <Badge className="bg-success/15 text-success border-success/30 hover:bg-success/15">Completed</Badge>;
      case "Partial":
        return <Badge className="bg-warning/15 text-warning border-warning/30 hover:bg-warning/15">Partial</Badge>;
      case "Sent":
        return <Badge variant="outline" className="bg-blue-100 text-blue-800 border-blue-200">Sent</Badge>;
      case "Awaiting to Send":
        return <Badge variant="outline" className="bg-amber-100 text-amber-800 border-amber-200">Awaiting to Send</Badge>;
      case "Approved":
        return <Badge>Approved</Badge>;
      case "Cancel":
        return <Badge variant="destructive">Cancel</Badge>;
      case "Awaiting Approval":
        return <Badge variant="outline">Awaiting Approval</Badge>;
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const approvalStatusBadge = (status: string) => {
    switch (status) {
      case "Approved":
        return <Badge>Approved</Badge>;
      case "Void":
        return <Badge variant="destructive">Void</Badge>;
      default:
        return <Badge variant="outline">Draft</Badge>;
    }
  };

  const paymentStatusBadge = (status: string) => {
    switch (status) {
      case "Paid":
        return <Badge className="bg-success/15 text-success border-success/30 hover:bg-success/15">Paid</Badge>;
      case "Partial":
        return <Badge className="bg-warning/15 text-warning border-warning/30 hover:bg-warning/15">Partial</Badge>;
      default:
        return <Badge variant="secondary">Unpaid</Badge>;
    }
  };

  const poStats = useMemo(() => {
    const active = purchaseOrders.filter((po) => po.status !== "Cancel");
    const today = new Date().toISOString().split("T")[0];
    return {
      total: purchaseOrders.length,
      totalValue: active.reduce((sum, po) => sum + Number(po.total || 0), 0),
      awaitingApproval: purchaseOrders.filter((po) => po.status === "Awaiting Approval").length,
      overdue: purchaseOrders.filter(
        (po) => po.expected_date && po.expected_date < today && !["Completed", "Cancel"].includes(po.status)
      ).length,
    };
  }, [purchaseOrders]);

  const filteredPOs = useMemo(() => {
    const filtered = purchaseOrders.filter((po) => {
      if (statusFilter !== "all" && po.status !== statusFilter) return false;

      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matches =
          po.po_number?.toLowerCase().includes(query) ||
          po.vendor?.toLowerCase().includes(query);
        if (!matches) return false;
      }

      // po.expected_date is stored/displayed as an ISO date string, so a
      // plain string comparison against the date-input values is safe here.
      if (dateFrom && (!po.expected_date || po.expected_date < dateFrom)) return false;
      if (dateTo && (!po.expected_date || po.expected_date > dateTo)) return false;

      return true;
    });

    const direction = sortDirection === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortField) {
        case "po_number":
          return direction * (a.po_number || "").localeCompare(b.po_number || "");
        case "vendor":
          return direction * (a.vendor || "").localeCompare(b.vendor || "");
        case "date":
          return direction * (a.expected_date || "").localeCompare(b.expected_date || "");
        case "items":
          return direction * ((a.line_items_count ?? 0) - (b.line_items_count ?? 0));
        case "amount":
          return direction * (Number(a.total || 0) - Number(b.total || 0));
        default:
          return 0;
      }
    });
  }, [purchaseOrders, searchQuery, statusFilter, dateFrom, dateTo, sortField, sortDirection]);

  const handleExportCSV = () => {
    const csvContent = [
      ["PO Number", "Vendor", "Type", "Status", "PO Date", "Expected Date", "Currency", "Items", "Total"],
      ...filteredPOs.map((po: any) => [
        po.po_number,
        po.vendor,
        po.type,
        po.status,
        po.po_date || "",
        po.expected_date || "",
        po.currency || "INR",
        po.line_items_count ?? 0,
        po.total ?? 0,
      ]),
    ].map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");

    const blob = new Blob([csvContent], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "purchase_orders.csv";
    a.click();
    window.URL.revokeObjectURL(url);

    toast({ title: "Exported", description: "Purchase orders exported to CSV." });
  };

  const handleSort = (field: PoSortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
      return;
    }
    setSortField(field);
    setSortDirection(field === "date" ? "desc" : "asc");
  };

  const sortIcon = (field: PoSortField) => {
    if (sortField !== field) return <ArrowUpDown className="h-3.5 w-3.5" />;
    return sortDirection === "asc" ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />;
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, dateFrom, dateTo]);

 const printPDF = async (poNumber: string) => {
  try {
    toast({
      title: "Generating PDF",
      description: "Please wait while we generate your PDF...",
    });

    // Call your API endpoint to generate PDF
    const response = await axios.post("/api/generate-po-pdf", { poNumber });
    const data = response.data;

    // Open PDF in a new window for printing
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(data.html);
      printWindow.document.close();
      printWindow.focus();
      setTimeout(() => {
        printWindow.print();
      }, 500);
    }

    toast({
      title: "PDF Generated",
      description: "Your PDF is ready for printing.",
    });
  } catch (error: any) {
    console.error("PDF generation error:", error);
    toast({
      title: "Error Generating PDF",
      description: error.response?.data?.message || error.message || "Failed to generate PDF",
      variant: "destructive",
    });
  }
};

  // A real downloadable .pdf file — distinct from printPDF() above, which
  // only opens server-rendered HTML in a new tab for the browser's own
  // print-to-PDF. This hits export-pdf's dompdf-backed response directly.
  const handleDownloadPDF = (poId: string) => {
    const a = document.createElement("a");
    a.href = `/api/purchase-orders/${poId}/export-pdf`;
    a.click();
  };

  const fetchPoBills = async (poId: string) => {
    try {
      const res = await axios.get("/api/bills", { params: { po_id: poId } });
      setPoBills(Array.isArray(res.data) ? res.data : []);
    } catch {
      setPoBills([]);
    }
  };

  const addLineItem = () => {
    const newItem: LineItem = {
      id: Date.now().toString(),
      num: lineItems.length + 1,
      itemCode: "",
      itemType: "",
      description: "",
      hsnSac: "",
      hsnCode: "",
      gstRate: 18,
      quantity: 1,
      price: 0,
      amount: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      tax: 0,
      totalCost: 0,
    };
    setLineItems([...lineItems, newItem]);
  };

  const removeLineItem = (id: string) => {
    setLineItems(lineItems.filter(item => item.id !== id));
  };

  const handleSupplierChange = (supplierName: string) => {
    // Vendor records key off vendor_name (there is no "name" field), and the
    // Contact field holds a phone number — vendor.phone, not contact_person
    // (a person's name). Both were mismatched here, so Ship-To/Bill-To/
    // Contact never actually auto-filled from the vendor master.
    const selectedVendor = vendors.find(v => v.vendor_name === supplierName);
    setFormData(prev => ({
      ...prev,
      supplier: supplierName,
      billTo: selectedVendor?.billing_address || prev.billTo,
      shipTo: selectedVendor?.shipping_address || prev.shipTo,
      contact: selectedVendor?.phone || prev.contact,
      currency: selectedVendor?.currency || prev.currency,
    }));
  };

  const updateLineItem = (id: string, field: keyof LineItem, value: string | number) => {
    setLineItems(lineItems.map(item => {
      if (item.id === id) {
        const updatedItem = { ...item, [field]: value };
        // Recalculate amounts when quantity, price, or gstRate changes
        if (field === 'quantity' || field === 'price' || field === 'gstRate') {
          const lineSubtotal = updatedItem.quantity * updatedItem.price;
          updatedItem.amount = lineSubtotal;
          const gstAmount = lineSubtotal * (updatedItem.gstRate / 100);
          
          if (taxConfig.taxType === "GST (India)" && taxConfig.gstType === "CGST_SGST") {
            updatedItem.cgst = gstAmount / 2;
            updatedItem.sgst = gstAmount / 2;
            updatedItem.igst = 0;
            updatedItem.tax = gstAmount;
          } else if (taxConfig.taxType === "GST (India)" && taxConfig.gstType === "IGST") {
            updatedItem.igst = gstAmount;
            updatedItem.cgst = 0;
            updatedItem.sgst = 0;
            updatedItem.tax = gstAmount;
          } else {
            updatedItem.tax = lineSubtotal * 0.1; // 10% default tax
            updatedItem.cgst = 0;
            updatedItem.sgst = 0;
            updatedItem.igst = 0;
          }
          updatedItem.totalCost = lineSubtotal + updatedItem.tax;
        }
        return updatedItem;
      }
      return item;
    }));
  };

  const handleItemSelect = (lineItemId: string, item: { item_code: string; item_name: string; item_type?: string; hsn_code?: string; description: string | null; unit_cost: number | null }) => {
    setLineItems(lineItems.map(lineItem => {
      if (lineItem.id === lineItemId) {
        const price = item.unit_cost || 0;
        const quantity = lineItem.quantity || 1;
        const lineSubtotal = quantity * price;
        const gstAmount = lineSubtotal * (lineItem.gstRate / 100);

        return {
          ...lineItem,
          itemCode: item.item_code,
          itemType: item.item_type || "",
          hsnCode: item.hsn_code ?? "",
          description: item.item_name || item.description || "",
          price: price,
          amount: lineSubtotal,
          tax: gstAmount,
          totalCost: lineSubtotal + gstAmount,
        };
      }
      return lineItem;
    }));
  };

  const calculateTotals = () => {
    const subtotal = lineItems.reduce((sum, item) => sum + (item.quantity * item.price), 0);
    const totalTax = lineItems.reduce((sum, item) => sum + item.tax, 0);
    const totalCgst = lineItems.reduce((sum, item) => sum + item.cgst, 0);
    const totalSgst = lineItems.reduce((sum, item) => sum + item.sgst, 0);
    const totalIgst = lineItems.reduce((sum, item) => sum + item.igst, 0);
    const totalCost = subtotal + totalTax;
    
    // Calculate discount
    let discountAmount = 0;
    if (formData.discountType === 'flat') {
      discountAmount = formData.discountValue;
    } else {
      discountAmount = (totalCost * formData.discountValue) / 100;
    }
    
    const grandTotal = Math.max(0, totalCost - discountAmount);
    return { subtotal, tax: totalTax, totalCgst, totalSgst, totalIgst, totalCost, discountAmount, grandTotal };
  };

const handleSubmit = async () => {
  if (lineItems.length === 0) {
    toast({
      title: "Validation Error",
      description: "Please add at least one line item",
      variant: "destructive",
    });
    return;
  }

  if (!formData.supplier) {
    toast({
      title: "Validation Error",
      description: "Please select a supplier",
      variant: "destructive",
    });
    return;
  }

  const totals = calculateTotals();

  try {
    let poData;

    if (editingPO?.id) {
      // ---------------------------
      // ✅ Update existing PO
      // ---------------------------
      const updateResponse = await axios.put(`/api/purchase-orders/${editingPO.id}`, {
        po_number: formData.poNumber,
        operating_unit: formData.operatingUnit,
        po_rev: formData.revision || 0,
        type: formData.type || "Standard Purchase Order",
        vendor: formData.supplier,
        site: formData.site || null,
        currency: formData.currency || "INR",
        contact: formData.contact || null,
        ship_to: formData.shipTo,
        bill_to: formData.billTo || formData.shipTo,
        expected_date: formData.expectedDate || null,
        status: formData.status || "Awaiting Approval",
        subtotal: totals.subtotal,
        tax: totals.tax,
        total: totals.grandTotal,
        description: formData.description || null,
        payment_terms: formData.paymentTerms || null,
        notes: formData.notes || null,
        line_items_count: lineItems.length,
      });

      poData = updateResponse.data;

      // ---------------------------
      // Update line items
      // Here we can PUT or PATCH each line by ID or delete all old lines & insert new
      // For simplicity, delete old lines and insert new
      await axios.delete(`/api/purchase-order-lines/by-po/${editingPO.id}`); // delete all lines
    } else {
      // ---------------------------
      // ✅ Create new PO
      // ---------------------------
      const createResponse = await axios.post("/api/purchase-orders", {
        po_number: formData.poNumber,
        operating_unit: formData.operatingUnit,
        po_rev: formData.revision || 0,
        type: formData.type || "Standard Purchase Order",
        vendor: formData.supplier,
        site: formData.site || null,
        currency: formData.currency || "INR",
        contact: formData.contact || null,
        ship_to: formData.shipTo,
        bill_to: formData.billTo || formData.shipTo,
        expected_date: formData.expectedDate || null,
        status: formData.status || "Awaiting Approval",
        subtotal: totals.subtotal,
        tax: totals.tax,
        total: totals.grandTotal,
        description: formData.description || null,
        payment_terms: formData.paymentTerms || null,
        notes: formData.notes || null,
        line_items_count: lineItems.length,
      });

      poData = createResponse.data;
    }

    // ---------------------------
    // Insert line items
    // ---------------------------
    const poId = editingPO ? editingPO.id : poData.id;
    const linesToInsert = lineItems.map((item, index) => ({
     po_id: poId,
      line_num: index + 1,
      item_code: item.itemCode,
      item_type: item.itemType || null,
      hsn_code: item.hsnCode,
      description: item.description || null,
      quantity: item.quantity,
      unit_price: item.price,
      amount: item.quantity * item.price,
      total: item.quantity * item.price + (item.tax || 0),
      uom: item.uom || "Each",
    }));

    await axios.post("/api/purchase-order-lines", { items: linesToInsert });

    // ---------------------------
    // Insert taxes — cgst/sgst/igst come straight from each line's own
    // already-computed values (set per-line by the Configure Tax dialog's
    // "Save Changes" handler, since GST rate is chosen per line item, not
    // globally). Cess still applies at the PO-wide rate from taxConfig.
    // ---------------------------
    const taxesToInsert = lineItems.map((item, index) => {
      const lineSubtotal = item.quantity * item.price;
      const cess = taxConfig.addCess ? (lineSubtotal * taxConfig.cessPercent) / 100 : 0;

      return {
        po_id: poId,
        line_num: index + 1,
        tax_type: taxConfig.taxType || "None",
        place_of_supply: taxConfig.taxType === "GST (India)" ? taxConfig.placeOfSupply : null,
        cgst: item.cgst || 0,
        sgst: item.sgst || 0,
        igst: item.igst || 0,
        cess,
        tax_total: (item.cgst || 0) + (item.sgst || 0) + (item.igst || 0) + cess,
      };
    });

    await axios.post("/api/purchase-order-taxes", { taxes: taxesToInsert });

    // ---------------------------
    // Upload any reference documents staged before the PO existed
    // ---------------------------
    if (pendingDocumentFiles.length > 0) {
      for (const file of pendingDocumentFiles) {
        await uploadDocument(poId, file);
      }
    }

    // ---------------------------
    // Success
    // ---------------------------
    toast({
      title: editingPO ? "Purchase Order Updated" : "Purchase Order Created",
      description: `${formData.poNumber} has been successfully ${editingPO ? "updated" : "created"}.`,
    });

    resetForm();
    setOpen(false);
    setEditingPO(null); // reset editing state
    fetchPurchaseOrders();

  } catch (error) {
    let message = "Failed to save PO";

    if (axios.isAxiosError(error)) {
      message = error.response?.data?.message || error.message || message;
    }

    console.error("Error saving PO:", error);

    toast({
      title: "Error",
      description: message,
      variant: "destructive",
    });
  }
};

  const resetForm = () => {
    setFormData({
      operatingUnit: "",
      poNumber: `PO-${Date.now().toString().slice(-6)}`,
      revision: "0",
      type: "Purchase Order",
      supplier: "",
      site: "",
      shipTo: "L1 - LeaseQA",
      billTo: "L1 - LeaseQA",
      buyer: "",
      status: "Awaiting Approval",
      description: "",
      contact: "",
      total: "0.00",
      createdDate: new Date().toLocaleString(),
      expectedDate: "",
      paymentTerms: "",
      notes: "",
      discountType: "flat",
      discountValue: 0,
      currency: "INR",
    });
    setTaxConfig({
      taxType: "None",
      placeOfSupply: "",
      gstType: "IGST",
      addCess: false,
      cessPercent: 0,
    });
    // Initialize with two default empty rows
    setLineItems([
      {
        id: Date.now().toString(),
        num: 1,
        itemCode: "",
        description: "",
        hsnSac: "",
        hsnCode: "",
        gstRate: 18,
        quantity: 1,
        price: 0,
        amount: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        tax: 0,
        totalCost: 0,
      },

    ]);
    setActiveTab("lines");
    setPoDocuments([]);
    setPendingDocumentFiles([]);
  };


 const handleEdit = (poNumber: string) => {
  const poDetails = purchaseOrders.find(po => po.po_number === poNumber);

  if (!poDetails) {
    toast({
      title: "Error",
      description: "Purchase order not found.",
      variant: "destructive",
    });
    return;
  }

  // 🔹 Debug: Check if the PO is found
  console.log("PO Details found:", poDetails);

  // Merge existing formData with the PO details
  setFormData(prev => {
    const newFormData = {
      ...prev,
      operatingUnit: poDetails.operating_unit || "",
      poNumber: poDetails.po_number,
      revision: String(poDetails.po_rev ?? 0),
      type: poDetails.type || "Standard Purchase Order",
      supplier: poDetails.vendor || "",
      site: poDetails.site || "",
      currency: poDetails.currency || "INR",
      contact: poDetails.contact || "",
      shipTo: poDetails.ship_to || "",
      billTo: poDetails.bill_to || poDetails.ship_to || "",
      expectedDate: poDetails.expected_date || "",
      status: poDetails.status || "Awaiting Approval",
      subtotal: poDetails.subtotal || 0,
      tax: poDetails.tax || 0,
      total: poDetails.total || 0,
      description: poDetails.description || "",
      paymentTerms: poDetails.payment_terms || "",
      notes: poDetails.notes || "",
      discountType: poDetails.discount_type || "flat",
      discountValue: poDetails.discount_value || 0,
      lineItemsCount: poDetails.line_items_count || 0,
    };
    console.log("Form data set:", newFormData); // 🔹 Debug formData
    return newFormData;
  });

  // Populate line items safely
  const mappedLineItems = (poDetails.lines || []).map((item: any, index: number) => ({
  id: item.id || index,
  itemCode: item.item_code || "",
  itemType: item.item_type || "",
  hsnCode: item.hsn_code || "",
  description: item.description || "",
  quantity: Number(item.quantity) || 0,
  price: Number(item.unit_price) || 0,
  amount: Number(item.amount) || Number(item.quantity) * Number(item.unit_price) || 0,
  total: Number(item.total) || Number(item.quantity) * Number(item.unit_price) || 0,
  tax: Number(item.tax) || 0,
  uom: item.uom || "Each",
  lineNum: index + 1,
}));

console.log("Mapped Line Items:", mappedLineItems); // 🔹 Debug
setLineItems(mappedLineItems);

  // Debug tax config
  const newTaxConfig = {
    taxType: poDetails.tax_type || "None",
    gstType: poDetails.gst_type || "CGST_SGST",
    placeOfSupply: poDetails.place_of_supply || "",
    addCess: poDetails.add_cess || false,
    cessPercent: poDetails.cess_percent || 0,
  };
  console.log("Tax config set:", newTaxConfig); // 🔹 Debug tax
  setTaxConfig(newTaxConfig);

  // Mark editing PO
  setEditingPO(poDetails);
  console.log("Editing PO set:", poDetails); // 🔹 Debug editing PO

  setPendingDocumentFiles([]);
  fetchDocuments(poDetails.id);

  // Open the dialog
  setOpen(true);
};

const handleVoidPO = async (po: any) => {
  if (!window.confirm(`Cancel purchase order ${po.po_number}? This cannot be undone.`)) {
    return;
  }
  try {
    await axios.patch(`/api/purchase-orders/${po.id}/status`, { status: "Cancel" });
    toast({ title: "Purchase order cancelled" });
    fetchPurchaseOrders();
  } catch (error: any) {
    toast({
      title: "Error",
      description: error?.response?.data?.message || "Failed to cancel purchase order",
      variant: "destructive",
    });
  }
};

const handleDeletePO = async (po: any) => {
  if (!window.confirm(`Delete purchase order ${po.po_number}? This cannot be undone.`)) {
    return;
  }
  try {
    await axios.delete(`/api/purchase-orders/${po.id}`);
    toast({ title: "Purchase order deleted" });
    fetchPurchaseOrders();
  } catch (error: any) {
    toast({
      title: "Error",
      description: error?.response?.data?.message || "Failed to delete purchase order",
      variant: "destructive",
    });
  }
};

const handleSendPO = async (po: any) => {
  try {
    await axios.post(`/api/purchase-orders/${po.id}/send`);
    toast({ title: "Purchase order emailed to vendor" });
    fetchPurchaseOrders();
    // Keep the View dialog in sync if this PO is the one currently open —
    // otherwise it would keep showing "Awaiting to Send" and the Send PO
    // button until closed and reopened.
    if (viewOpen && selectedPO?.po_number === po.po_number) {
      viewPurchaseOrder(po.po_number);
    }
  } catch (error: any) {
    toast({
      title: "Error",
      description: error?.response?.data?.message || "Failed to send purchase order",
      variant: "destructive",
    });
  }
};

const fetchDocuments = async (poId: string) => {
  try {
    const response = await axios.get("/api/purchase-order-documents", {
      params: { po_id: poId },
    });
    setPoDocuments(Array.isArray(response.data) ? response.data : []);
  } catch (error: any) {
    console.error("Error fetching PO documents:", error?.response?.data || error.message);
    setPoDocuments([]);
  }
};

const formatFileSize = (bytes: number) => {
  if (!bytes) return "0 KB";
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(2)} MB` : `${(bytes / 1024).toFixed(0)} KB`;
};

const uploadDocument = async (poId: string, file: File) => {
  const uploadData = new FormData();
  uploadData.append("po_id", poId);
  uploadData.append("file", file);

  const response = await axios.post("/api/purchase-order-documents", uploadData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

  return response.data;
};

const handleDocumentFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
  const files = e.target.files;
  if (!files || files.length === 0) return;

  const oversized = Array.from(files).filter((f) => f.size > MAX_DOCUMENT_SIZE_BYTES);
  if (oversized.length > 0) {
    toast({
      title: "File too large",
      description: `${oversized.map((f) => f.name).join(", ")} exceed${oversized.length === 1 ? "s" : ""} the 50 MB limit.`,
      variant: "destructive",
    });
    e.target.value = "";
    return;
  }

  // Editing an existing PO — a po_id already exists, so upload right away.
  if (editingPO?.id) {
    setUploadingDocument(true);
    try {
      for (const file of Array.from(files)) {
        await uploadDocument(editingPO.id, file);
      }
      await fetchDocuments(editingPO.id);
      toast({ title: "Document attached", description: "Reference document uploaded successfully." });
    } catch (error: any) {
      toast({
        title: "Upload failed",
        description: error.response?.data?.message || error.message,
        variant: "destructive",
      });
    } finally {
      setUploadingDocument(false);
    }
  } else {
    // New PO — no po_id yet, so stage the file and upload it once the PO
    // is created (see handleSubmit).
    setPendingDocumentFiles((prev) => [...prev, ...Array.from(files)]);
  }

  e.target.value = "";
};

const handleRemoveStagedDocument = (index: number) => {
  setPendingDocumentFiles((prev) => prev.filter((_, i) => i !== index));
};

const handleDeletePersistedDocument = async (documentId: string) => {
  try {
    await axios.delete(`/api/purchase-order-documents/${documentId}`);
    setPoDocuments((prev) => prev.filter((d) => d.id !== documentId));
  } catch (error: any) {
    toast({
      title: "Error",
      description: error.response?.data?.message || "Failed to delete document",
      variant: "destructive",
    });
  }
};

  const totals = calculateTotals();

  return (
    <Layout>
      <div className="p-8 space-y-8">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-bold text-foreground">Purchase Orders</h1>
            <p className="text-muted-foreground mt-2">
              Manage purchase orders and vendor transactions
            </p>
          </div>
          <div className="flex gap-3">
            <Button variant="outline" onClick={handleExportCSV}>
              <Download className="h-4 w-4 mr-2" />
              Export
            </Button>
            <Button onClick={() => { resetForm(); setOpen(true); }}>
              <Plus className="h-4 w-4 mr-2" />
              Create PO
            </Button>
          </div>
        </div>

        {/* Stat cards */}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Total Purchase Orders", value: poStats.total, icon: ShoppingCart, tone: "primary" as const },
            { label: "Total Value", value: `₹${poStats.totalValue.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`, icon: Receipt, tone: "success" as const },
            { label: "Awaiting Approval", value: poStats.awaitingApproval, icon: Clock, tone: "warning" as const },
            { label: "Overdue", value: poStats.overdue, icon: AlertTriangle, tone: "destructive" as const },
          ].map(({ label, value, icon: Icon, tone }) => (
            <div
              key={label}
              className="flex items-center gap-4 rounded-lg border bg-card p-4 shadow-sm transition-shadow hover:shadow-md"
            >
              <div
                className={cn(
                  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full",
                  tone === "primary" && "bg-primary/10 text-primary",
                  tone === "success" && "bg-success/10 text-success",
                  tone === "warning" && "bg-warning/10 text-warning",
                  tone === "destructive" && "bg-destructive/10 text-destructive"
                )}
              >
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-muted-foreground">{label}</div>
                <div className={cn("mt-0.5 text-2xl font-semibold tabular-nums", tone === "destructive" && poStats.overdue > 0 && "text-destructive")}>
                  {value}
                </div>
              </div>
            </div>
          ))}
        </div>


        {/* Create/Edit PO Dialog */}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-w-6xl max-h-[92vh] p-0 overflow-hidden flex flex-col gap-0">
            <DialogHeader className="px-6 py-4 border-b">
              <DialogTitle className="flex items-center gap-2 text-lg">
                <ShoppingCart className="h-5 w-5 text-primary" />
                {editingPO ? `Edit Purchase Order — ${formData.poNumber}` : "Create Purchase Order"}
              </DialogTitle>
              <DialogDescription>
                Build a purchase order with line items and tax details.
              </DialogDescription>
            </DialogHeader>

            <div className="p-6 space-y-6 overflow-y-auto flex-1">
              {/* Header Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Warehouse</Label>
                  <Select
                    value={formData.operatingUnit}
                    onValueChange={(v) => setFormData(prev => ({ ...prev, operatingUnit: v }))}
                  >
                    <SelectTrigger><SelectValue placeholder="Select warehouse" /></SelectTrigger>
                    <SelectContent>
                      {locations
                        .filter((location: any) => location.location_name)
                        .map((location: any) => (
                          <SelectItem key={location.id} value={location.location_name}>
                            {location.location_name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Type</Label>
                  <Select
                    value={formData.type}
                    onValueChange={(v) => setFormData(prev => ({ ...prev, type: v }))}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Purchase Order">Purchase Order</SelectItem>
                      <SelectItem value="Request for Quotation (RFQ)">Request for Quotation (RFQ)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">PO Number</Label>
                  <Input value={formData.poNumber} readOnly className="bg-muted/50 text-muted-foreground" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Supplier</Label>
                  <Select value={formData.supplier} onValueChange={handleSupplierChange}>
                    <SelectTrigger><SelectValue placeholder="Select supplier" /></SelectTrigger>
                    <SelectContent>
                      {Array.isArray(vendors) &&
                        vendors.map((vendor: any) => (
                          <SelectItem key={vendor.id} value={String(vendor.vendor_name)}>
                            {vendor.vendor_name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Site</Label>
                  <Input value={formData.site} onChange={(e) => setFormData(prev => ({ ...prev, site: e.target.value }))} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Currency</Label>
                  <Select value={formData.currency} onValueChange={(v) => setFormData(prev => ({ ...prev, currency: v }))}>
                    <SelectTrigger><SelectValue placeholder="Select currency" /></SelectTrigger>
                    <SelectContent className="max-h-60">
                      {currencies.map((currency) => (
                        <SelectItem key={currency.code} value={currency.code}>
                          {currency.code} - {currency.name} ({currency.symbol})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Contact</Label>
                  <Input
                    value={formData.contact}
                    onChange={(e) => setFormData(prev => ({ ...prev, contact: e.target.value }))}
                    placeholder="Auto-filled from vendor's phone"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Ship-To</Label>
                  <Input
                    value={formData.shipTo}
                    onChange={(e) => setFormData(prev => ({ ...prev, shipTo: e.target.value }))}
                    placeholder="Shipping address"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Bill-To</Label>
                  <Input
                    value={formData.billTo}
                    onChange={(e) => setFormData(prev => ({ ...prev, billTo: e.target.value }))}
                    placeholder="Billing address"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Expected Date</Label>
                  <Input
                    type="date"
                    value={formData.expectedDate || ""}
                    onChange={(e) => setFormData((prev) => ({ ...prev, expectedDate: e.target.value }))}
                    onClick={(e: any) => e.currentTarget.showPicker?.()}
                    className="cursor-pointer"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Status</Label>
                  <Input value={formData.status} readOnly className="bg-muted/50 text-muted-foreground" />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Created</Label>
                  <Input value={formData.createdDate} readOnly className="bg-muted/50 text-muted-foreground" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Total</Label>
                  <Input value={totals.grandTotal.toFixed(2)} readOnly className="bg-muted/50 text-muted-foreground" />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs text-muted-foreground">Subject</Label>
                  <Input
                    value={formData.description}
                    onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                    placeholder="Enter PO subject"
                  />
                </div>
              </div>

              {/* Tabs */}
              <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                <TabsList>
                  <TabsTrigger value="lines">Lines</TabsTrigger>
                  <TabsTrigger value="reference-docs">Reference Documents</TabsTrigger>
                  <TabsTrigger value="more">Terms</TabsTrigger>
                  <TabsTrigger value="configure-tax">Configure Tax</TabsTrigger>
                </TabsList>

                <TabsContent value="lines" className="mt-4 space-y-4">
                  <div className="border rounded-lg overflow-auto max-h-[300px]">
                    <Table>
                      <TableHeader className="sticky top-0 bg-muted/40">
                        <TableRow>
                          <TableHead className="text-xs w-28">Item Type</TableHead>
                          <TableHead className="text-xs w-10">#</TableHead>
                          <TableHead className="text-xs">Item Code</TableHead>
                          {taxConfig.taxType === "GST (India)" && (
                            <TableHead className="text-xs">HSN/SAC</TableHead>
                          )}
                          <TableHead className="text-xs">Description</TableHead>
                          {taxConfig.taxType === "GST (India)" && (
                            <TableHead className="text-xs">GST Rate</TableHead>
                          )}
                          <TableHead className="text-xs">Quantity</TableHead>
                          <TableHead className="text-xs">Rate</TableHead>
                          <TableHead className="text-xs">Amount</TableHead>
                          {taxConfig.taxType === "GST (India)" && taxConfig.gstType === "CGST_SGST" && (
                            <>
                              <TableHead className="text-xs">CGST</TableHead>
                              <TableHead className="text-xs">SGST</TableHead>
                            </>
                          )}
                          {taxConfig.taxType === "GST (India)" && taxConfig.gstType === "IGST" && (
                            <TableHead className="text-xs">IGST</TableHead>
                          )}
                          {taxConfig.taxType !== "GST (India)" && taxConfig.taxType !== "None" && (
                            <TableHead className="text-xs">Tax</TableHead>
                          )}
                          <TableHead className="text-xs">Total</TableHead>
                          <TableHead className="w-10"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {lineItems.map((item, index) => (
                          <TableRow key={item.id}>
                            <TableCell>
                              <Select
                                value={item.itemType || undefined}
                                onValueChange={(v) => updateLineItem(item.id, 'itemType', v)}
                              >
                                <SelectTrigger className="h-8 w-24 text-xs">
                                  <SelectValue placeholder="Type" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Product">Product</SelectItem>
                                  <SelectItem value="Component">Component</SelectItem>
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">{index + 1}</TableCell>
                            <TableCell className="min-w-[220px]">
                              <ItemAutocompleteInput
                                items={inventoryItems}
                                value={item.itemCode}
                                onChange={(v) => updateLineItem(item.id, 'itemCode', v)}
                                onSelect={(inv) => handleItemSelect(item.id, inv)}
                                className="h-8"
                              />
                            </TableCell>
                            {taxConfig.taxType === "GST (India)" && (
                              <TableCell>
                                <Input
                                  value={item.hsnCode || ""}
                                  onChange={(e) => updateLineItem(item.id, 'hsnCode', e.target.value)}
                                  className="h-8"
                                  placeholder="HSN/SAC"
                                />
                              </TableCell>
                            )}
                            <TableCell>
                              <Input
                                value={item.description}
                                onChange={(e) => updateLineItem(item.id, 'description', e.target.value)}
                                className="h-8"
                                placeholder="Description"
                              />
                            </TableCell>
                            {taxConfig.taxType === "GST (India)" && (
                              <TableCell>
                                <Select
                                  value={item.gstRate.toString()}
                                  onValueChange={(v) => updateLineItem(item.id, 'gstRate', Number(v))}
                                >
                                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="0">0%</SelectItem>
                                    <SelectItem value="5">5%</SelectItem>
                                    <SelectItem value="12">12%</SelectItem>
                                    <SelectItem value="18">18%</SelectItem>
                                    <SelectItem value="28">28%</SelectItem>
                                  </SelectContent>
                                </Select>
                              </TableCell>
                            )}
                            <TableCell>
                              <Input
                                type="number"
                                value={item.quantity}
                                onChange={(e) => updateLineItem(item.id, 'quantity', Number(e.target.value))}
                                className="h-8 w-20"
                                min={1}
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                value={item.price}
                                onChange={(e) => updateLineItem(item.id, 'price', Number(e.target.value))}
                                className="h-8 w-24"
                                min={0}
                                step={0.01}
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                value={Number(item.amount || 0).toFixed(2)}
                                readOnly
                                className="h-8 w-24 bg-muted/50 text-muted-foreground"
                              />
                            </TableCell>
                            {taxConfig.taxType === "GST (India)" && taxConfig.gstType === "CGST_SGST" && (
                              <>
                                <TableCell>
                                  <Input
                                    type="number"
                                    value={item.cgst.toFixed(2)}
                                    readOnly
                                    className="h-8 w-20 bg-muted/50 text-muted-foreground"
                                  />
                                </TableCell>
                                <TableCell>
                                  <Input
                                    type="number"
                                    value={item.sgst.toFixed(2)}
                                    readOnly
                                    className="h-8 w-20 bg-muted/50 text-muted-foreground"
                                  />
                                </TableCell>
                              </>
                            )}
                            {taxConfig.taxType === "GST (India)" && taxConfig.gstType === "IGST" && (
                              <TableCell>
                                <Input
                                  type="number"
                                  value={item.igst.toFixed(2)}
                                  readOnly
                                  className="h-8 w-20 bg-muted/50 text-muted-foreground"
                                />
                              </TableCell>
                            )}
                            {taxConfig.taxType !== "GST (India)" && taxConfig.taxType !== "None" && (
                              <TableCell>
                                <Input
                                  type="number"
                                  value={item.tax.toFixed(2)}
                                  onChange={(e) => updateLineItem(item.id, 'tax', Number(e.target.value))}
                                  className="h-8 w-24"
                                  min={0}
                                  step={0.01}
                                />
                              </TableCell>
                            )}
                            <TableCell>
                              <Input
                                type="number"
                                value={Number(item.totalCost || 0).toFixed(2)}
                                readOnly
                                className="h-8 w-28 bg-muted/50 text-muted-foreground font-medium"
                              />
                            </TableCell>
                            <TableCell>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 p-0"
                                onClick={() => removeLineItem(item.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-destructive" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                        {lineItems.length === 0 && (
                          <TableRow>
                            <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                              No line items. Click "Add Item" below to add one.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>

                  <Button type="button" variant="outline" size="sm" onClick={addLineItem}>
                    <Plus className="h-4 w-4 mr-1" />
                    Add Item
                  </Button>

                  {/* Summary */}
                  <div className="flex justify-end">
                    <div className="w-full sm:w-80 space-y-2 rounded-lg border bg-muted/20 p-4">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Amount</span>
                        <span className="font-medium">₹{totals.subtotal.toFixed(2)}</span>
                      </div>

                      {taxConfig.taxType === "GST (India)" && taxConfig.gstType === "CGST_SGST" && (
                        <>
                          <div className="flex items-center justify-between text-sm">
                            <span className="text-muted-foreground">CGST</span>
                            <span className="font-medium">₹{totals.totalCgst.toFixed(2)}</span>
                          </div>
                          <div className="flex items-center justify-between text-sm">
                            <span className="text-muted-foreground">SGST</span>
                            <span className="font-medium">₹{totals.totalSgst.toFixed(2)}</span>
                          </div>
                        </>
                      )}

                      {taxConfig.taxType === "GST (India)" && taxConfig.gstType === "IGST" && (
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">IGST</span>
                          <span className="font-medium">₹{totals.totalIgst.toFixed(2)}</span>
                        </div>
                      )}

                      {taxConfig.taxType !== "GST (India)" && taxConfig.taxType !== "None" && (
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Tax</span>
                          <span className="font-medium">₹{totals.tax.toFixed(2)}</span>
                        </div>
                      )}

                      <div className="flex items-center justify-between text-sm pt-2 border-t">
                        <span className="font-medium">Total Cost</span>
                        <span className="font-medium">₹{totals.totalCost.toFixed(2)}</span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-medium">Discount</span>
                        <div className="flex items-center gap-2">
                          <Select
                            value={formData.discountType}
                            onValueChange={(v: "flat" | "percentage") => setFormData(prev => ({ ...prev, discountType: v }))}
                          >
                            <SelectTrigger className="h-8 w-24"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="flat">Flat (₹)</SelectItem>
                              <SelectItem value="percentage">Percent (%)</SelectItem>
                            </SelectContent>
                          </Select>
                          <Input
                            type="number"
                            value={formData.discountValue}
                            onChange={(e) => setFormData(prev => ({ ...prev, discountValue: Number(e.target.value) }))}
                            className="h-8 w-20 text-right"
                            min={0}
                            step={formData.discountType === 'percentage' ? 1 : 0.01}
                          />
                        </div>
                      </div>

                      {formData.discountValue > 0 && (
                        <div className="flex items-center justify-between text-sm text-muted-foreground">
                          <span>Discount Amount</span>
                          <span>- ₹{totals.discountAmount.toFixed(2)}</span>
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-2 border-t">
                        <span className="text-base font-semibold">Grand Total</span>
                        <span className="text-base font-semibold text-primary">₹{totals.grandTotal.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="reference-docs" className="mt-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium">Attachments</p>
                      <p className="text-xs text-muted-foreground">
                        Attach supporting documents (quotes, contracts, specs). Max 50 MB per file.
                      </p>
                    </div>
                    <div>
                      <input
                        type="file"
                        id="po-document-upload"
                        className="hidden"
                        multiple
                        onChange={handleDocumentFileChange}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={uploadingDocument}
                        onClick={() => document.getElementById("po-document-upload")?.click()}
                      >
                        <Paperclip className="h-4 w-4 mr-2" />
                        {uploadingDocument ? "Uploading..." : "Attach Document"}
                      </Button>
                    </div>
                  </div>

                  <div className="border rounded-lg divide-y">
                    {poDocuments.length === 0 && pendingDocumentFiles.length === 0 && (
                      <div className="py-8 text-center text-sm text-muted-foreground">
                        No documents attached yet.
                      </div>
                    )}
                    {poDocuments.map((doc: any) => (
                      <div key={doc.id} className="flex items-center justify-between px-4 py-2 text-sm">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                          <span className="truncate">{doc.file_name}</span>
                          <span className="text-xs text-muted-foreground shrink-0">{formatFileSize(doc.file_size)}</span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0"
                          onClick={() => handleDeletePersistedDocument(doc.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    ))}
                    {pendingDocumentFiles.map((file, index) => (
                      <div key={`pending-${index}`} className="flex items-center justify-between px-4 py-2 text-sm bg-muted/20">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                          <span className="truncate">{file.name}</span>
                          <span className="text-xs text-muted-foreground shrink-0">{formatFileSize(file.size)}</span>
                          <Badge variant="outline" className="text-[10px]">Pending save</Badge>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0"
                          onClick={() => handleRemoveStagedDocument(index)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </TabsContent>

                <TabsContent value="more" className="mt-4 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Payment Terms</Label>
                      <Select
                        value={formData.paymentTerms}
                        onValueChange={(v) => setFormData(prev => ({ ...prev, paymentTerms: v }))}
                      >
                        <SelectTrigger><SelectValue placeholder="Select terms" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Net 30">Net 30</SelectItem>
                          <SelectItem value="Net 60">Net 60</SelectItem>
                          <SelectItem value="Net 90">Net 90</SelectItem>
                          <SelectItem value="Due on Receipt">Due on Receipt</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Notes</Label>
                    <Textarea
                      value={formData.notes}
                      onChange={(e) => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                      className="min-h-[80px]"
                      placeholder="Additional notes"
                    />
                  </div>
                </TabsContent>

                <TabsContent value="configure-tax" className="mt-4">
                  <div className="rounded-lg border bg-muted/20 p-6 text-center space-y-3">
                    <p className="text-sm text-muted-foreground">
                      {taxConfig.taxType === "None"
                        ? "No tax configuration applied yet."
                        : `Tax Type: ${taxConfig.taxType} | ${taxConfig.gstType === "CGST_SGST" ? "CGST & SGST" : "IGST"} | Place: ${taxConfig.placeOfSupply || "Not set"}`
                      }
                    </p>
                    <Button variant="outline" onClick={() => setTaxConfigOpen(true)}>
                      Configure Tax Settings
                    </Button>
                  </div>
                </TabsContent>
              </Tabs>
            </div>

            <DialogFooter className="px-6 py-4 border-t sm:justify-end">
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleSubmit}>
                  {editingPO ? "Save Changes" : "Create PO"}
                </Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Configure Tax Dialog */}
        <Dialog open={taxConfigOpen} onOpenChange={setTaxConfigOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Configure Tax</DialogTitle>
              <DialogDescription>Set the tax type and GST breakdown applied to this purchase order.</DialogDescription>
            </DialogHeader>

            <div className="space-y-6">
              {/* 1. Select Tax Type */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">
                  1. Select Tax Type<span className="text-red-500">*</span>
                </Label>
                <Select 
                  value={taxConfig.taxType} 
                  onValueChange={(v) => setTaxConfig(prev => ({ ...prev, taxType: v }))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select tax type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="None">None</SelectItem>
                    <SelectItem value="GST (India)">GST (India)</SelectItem>
                    <SelectItem value="VAT">VAT</SelectItem>
                    <SelectItem value="Sales Tax">Sales Tax</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {taxConfig.taxType === "GST (India)" && (
                <>
                  {/* 2. Place of Supply */}
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">
                      2. Place of Supply<span className="text-red-500">*</span>
                    </Label>
                    <Select 
                      value={taxConfig.placeOfSupply} 
                      onValueChange={(v) => setTaxConfig(prev => ({ ...prev, placeOfSupply: v }))}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select state" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Tamil Nadu">Tamil Nadu</SelectItem>
                        <SelectItem value="Karnataka">Karnataka</SelectItem>
                        <SelectItem value="Maharashtra">Maharashtra</SelectItem>
                        <SelectItem value="Gujarat">Gujarat</SelectItem>
                        <SelectItem value="Delhi">Delhi</SelectItem>
                        <SelectItem value="Kerala">Kerala</SelectItem>
                        <SelectItem value="Andhra Pradesh">Andhra Pradesh</SelectItem>
                        <SelectItem value="Telangana">Telangana</SelectItem>
                        <SelectItem value="West Bengal">West Bengal</SelectItem>
                        <SelectItem value="Uttar Pradesh">Uttar Pradesh</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* 3. GST Type */}
                  <div className="space-y-3">
                    <Label className="text-sm font-medium">
                      3. GST Type<span className="text-red-500">*</span>
                    </Label>
                    <RadioGroup 
                      value={taxConfig.gstType} 
                      onValueChange={(v: "IGST" | "CGST_SGST") => setTaxConfig(prev => ({ ...prev, gstType: v }))}
                      className="flex gap-6"
                    >
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="IGST" id="igst" />
                        <Label htmlFor="igst" className="text-sm font-normal cursor-pointer">IGST</Label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="CGST_SGST" id="cgst-sgst" />
                        <Label htmlFor="cgst-sgst" className="text-sm font-normal cursor-pointer">CGST & SGST</Label>
                      </div>
                    </RadioGroup>
                    
                    <Button
                      variant="link"
                      className="text-sm text-primary p-0 h-auto"
                      onClick={() => setTaxConfig(prev => ({ ...prev, addCess: !prev.addCess }))}
                    >
                      + Add Cess
                    </Button>
                    
                    {taxConfig.addCess && (
                      <div className="flex items-center gap-2 mt-2">
                        <Label className="text-sm">Cess %:</Label>
                        <Input 
                          type="number"
                          value={taxConfig.cessPercent}
                          onChange={(e) => setTaxConfig(prev => ({ ...prev, cessPercent: Number(e.target.value) }))}
                          className="w-20 h-8"
                          min={0}
                          step={0.5}
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* 4. Other Options */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">4. Other Options</Label>
                <p className="text-sm text-muted-foreground">Additional tax options can be configured here.</p>
              </div>
            </div>

            <DialogFooter>
              <Button
                variant="ghost"
                onClick={() => setTaxConfigOpen(false)}
              >
                Cancel
              </Button>
              <Button
                onClick={() => {
                  // Recalculate all line items with new tax config
                  setLineItems(lineItems.map(item => {
                    const lineSubtotal = item.quantity * item.price;
                    const gstAmount = lineSubtotal * (item.gstRate / 100);
                    
                    if (taxConfig.taxType === "GST (India)" && taxConfig.gstType === "CGST_SGST") {
                      return {
                        ...item,
                        amount: lineSubtotal,
                        cgst: gstAmount / 2,
                        sgst: gstAmount / 2,
                        igst: 0,
                        tax: gstAmount,
                        totalCost: lineSubtotal + gstAmount
                      };
                    } else if (taxConfig.taxType === "GST (India)" && taxConfig.gstType === "IGST") {
                      return {
                        ...item,
                        amount: lineSubtotal,
                        igst: gstAmount,
                        cgst: 0,
                        sgst: 0,
                        tax: gstAmount,
                        totalCost: lineSubtotal + gstAmount
                      };
                    } else {
                      return {
                        ...item,
                        amount: lineSubtotal,
                        tax: lineSubtotal * 0.1,
                        cgst: 0,
                        sgst: 0,
                        igst: 0,
                        totalCost: lineSubtotal + (lineSubtotal * 0.1)
                      };
                    }
                  }));
                  setTaxConfigOpen(false);
                  toast({
                    title: "Tax Configuration Saved",
                    description: "Tax settings have been applied to the purchase order.",
                  });
                }}
              >
                Save Changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Search & Filters */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-wrap items-center gap-4">
              <div className="min-w-[220px] flex-1">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by PO number or vendor…"
                    className="pl-10"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Label className="text-xs text-muted-foreground whitespace-nowrap">Delivery date</Label>
                <Input
                  type="date"
                  className="w-40"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  onClick={(e: any) => e.currentTarget.showPicker?.()}
                />
                <span className="text-xs text-muted-foreground">to</span>
                <Input
                  type="date"
                  className="w-40"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  onClick={(e: any) => e.currentTarget.showPicker?.()}
                />
                {(dateFrom || dateTo) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-9 px-2 text-xs"
                    onClick={() => { setDateFrom(""); setDateTo(""); }}
                  >
                    Clear
                  </Button>
                )}
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="Awaiting Approval">Awaiting Approval</SelectItem>
                  <SelectItem value="Awaiting to Send">Awaiting to Send</SelectItem>
                  <SelectItem value="Sent">Sent</SelectItem>
                  <SelectItem value="Approved">Approved</SelectItem>
                  <SelectItem value="Partial">Partial</SelectItem>
                  <SelectItem value="Completed">Completed</SelectItem>
                  <SelectItem value="Cancel">Cancel</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Purchase Orders Table */}
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between border-b bg-portal-fieldset py-4">
            <div className="flex items-center gap-2">
              <CardTitle className="text-sm font-semibold">Purchase Orders</CardTitle>
              {!loading && (
                <Badge variant="secondary" className="h-5 rounded-full px-2 text-[11px] font-medium tabular-nums">
                  {filteredPOs.length}
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <button className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => handleSort("po_number")}>
                      PO Number {sortIcon("po_number")}
                    </button>
                  </TableHead>
                  <TableHead className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <button className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => handleSort("vendor")}>
                      Vendor {sortIcon("vendor")}
                    </button>
                  </TableHead>
                  <TableHead className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <button className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => handleSort("date")}>
                      Date {sortIcon("date")}
                    </button>
                  </TableHead>
                  <TableHead className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Status</TableHead>
                  <TableHead className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground text-right">
                    <button className="inline-flex items-center gap-1 hover:text-foreground ml-auto" onClick={() => handleSort("items")}>
                      Items {sortIcon("items")}
                    </button>
                  </TableHead>
                  <TableHead className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground text-right">
                    <button className="inline-flex items-center gap-1 hover:text-foreground ml-auto" onClick={() => handleSort("amount")}>
                      Amount {sortIcon("amount")}
                    </button>
                  </TableHead>
                  <TableHead className="text-right text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center text-muted-foreground py-10">
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Loading purchase orders…
                      </span>
                    </TableCell>
                  </TableRow>
                ) : filteredPOs.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center">
                      <div className="flex flex-col items-center gap-1.5 text-muted-foreground">
                        <Package className="h-8 w-8 opacity-40" />
                        <p className="text-sm font-medium text-foreground">
                          {purchaseOrders.length === 0 ? "No purchase orders yet" : "No matching purchase orders"}
                        </p>
                        <p className="text-xs">
                          {purchaseOrders.length === 0
                            ? "Create your first PO to get started."
                            : "Try a different search term or status filter."}
                        </p>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredPOs
                    .slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
                    .map((po) => {
                    const totalAmount = po.purchase_order_items?.reduce((sum: number, item: any) =>
                      sum + Number(item.total || 0), 0
                    ) || 0;
                    const itemCount = po.purchase_order_items?.length || 0;

                    return (
                      <TableRow key={po.po_number} className="hover:bg-muted/40">
                        <TableCell className="font-medium">
                          <button
                            type="button"
                            className="font-mono text-xs font-semibold text-primary hover:underline"
                            onClick={() => viewPurchaseOrder(po.po_number)}
                          >
                            {po.po_number}
                          </button>
                        </TableCell>
                        <TableCell className="font-medium">{po.vendor}</TableCell>
                        <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                        {po.expected_date ? new Date(po.expected_date).toISOString().split('T')[0] : 'N/A'}
                      </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {getStatusBadge(po.status)}
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{po.line_items_count ?? 0}</TableCell>
                      <TableCell className="text-right tabular-nums font-medium">
                            {po.total != null
                              ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(po.total)
                              : '₹0.00'}
                          </TableCell>
                              <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" title="Actions">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => viewPurchaseOrder(po.po_number)}>
                                <Eye className="h-4 w-4 mr-2" /> View
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleEdit(po.po_number)}>
                                <Edit className="h-4 w-4 mr-2" /> Edit
                              </DropdownMenuItem>
                              {["Awaiting to Send", "Approved", "Sent", "Partial", "Completed"].includes(po.status) && (
                                <>
                                  <DropdownMenuItem onClick={() => printPDF(po.po_number)}>
                                    <Printer className="h-4 w-4 mr-2" /> Print PDF
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => handleDownloadPDF(po.id)}>
                                    <Download className="h-4 w-4 mr-2" /> Download PDF
                                  </DropdownMenuItem>
                                </>
                              )}
                              {["Awaiting to Send", "Approved"].includes(po.status) && !po.sent_at && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem onClick={() => handleSendPO(po)}>
                                    <Send className="h-4 w-4 mr-2" /> Send PO
                                  </DropdownMenuItem>
                                </>
                              )}
                              <DropdownMenuSeparator />
                              {!["Completed", "Cancel"].includes(po.status) && (
                                <DropdownMenuItem
                                  onClick={() => handleVoidPO(po)}
                                  className="text-amber-600 focus:text-amber-700"
                                >
                                  <Ban className="h-4 w-4 mr-2" /> Void
                                </DropdownMenuItem>
                              )}
                              {!["Completed", "Partial"].includes(po.status) && (
                                <DropdownMenuItem
                                  onClick={() => handleDeletePO(po)}
                                  className="text-red-600 focus:text-red-700"
                                >
                                  <Trash2 className="h-4 w-4 mr-2" /> Delete
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>

            {/* Pagination */}
            {filteredPOs.length > 0 && (
              <div className="flex items-center justify-between mt-4 pt-4 border-t">
                <div className="text-sm text-muted-foreground">
                  Showing {((currentPage - 1) * itemsPerPage) + 1} to {Math.min(currentPage * itemsPerPage, filteredPOs.length)} of {filteredPOs.length} entries
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(1)}
                    disabled={currentPage === 1}
                  >
                    First
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                    disabled={currentPage === 1}
                  >
                    Previous
                  </Button>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: Math.ceil(filteredPOs.length / itemsPerPage) }, (_, i) => i + 1)
                      .filter(page => {
                        const totalPages = Math.ceil(filteredPOs.length / itemsPerPage);
                        if (totalPages <= 5) return true;
                        if (page === 1 || page === totalPages) return true;
                        if (Math.abs(page - currentPage) <= 1) return true;
                        return false;
                      })
                      .map((page, index, arr) => (
                        <span key={page} className="flex items-center">
                          {index > 0 && arr[index - 1] !== page - 1 && (
                            <span className="px-1 text-muted-foreground">...</span>
                          )}
                          <Button
                            variant={currentPage === page ? "default" : "outline"}
                            size="sm"
                            className="w-8 h-8 p-0"
                            onClick={() => setCurrentPage(page)}
                          >
                            {page}
                          </Button>
                        </span>
                      ))}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.min(prev + 1, Math.ceil(filteredPOs.length / itemsPerPage)))}
                    disabled={currentPage === Math.ceil(filteredPOs.length / itemsPerPage)}
                  >
                    Next
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(Math.ceil(filteredPOs.length / itemsPerPage))}
                    disabled={currentPage === Math.ceil(filteredPOs.length / itemsPerPage)}
                  >
                    Last
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* View PO Dialog */}
        <Dialog open={viewOpen} onOpenChange={setViewOpen}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            {selectedPO && (() => {
              const currencySymbol =
                currencies.find((c) => c.code === selectedPO.currency)?.symbol || selectedPO.currency || "₹";

              const lineStatusBadge = (item: any) => {
                const ordered = Number(item.quantity ?? 0);
                const received = Number(item.received_quantity ?? 0);
                if (ordered > 0 && received >= ordered) {
                  return <Badge className="bg-success/15 text-success border-success/30 hover:bg-success/15">Received</Badge>;
                }
                if (received > 0) {
                  return <Badge className="bg-warning/15 text-warning border-warning/30 hover:bg-warning/15">Partial</Badge>;
                }
                return <Badge variant="secondary">Pending</Badge>;
              };

              const canConvertToBill = ["Sent", "Partial", "Completed"].includes(selectedPO.status);
              const canSend = ["Awaiting to Send", "Approved"].includes(selectedPO.status) && !selectedPO.sent_at;

              return (
                <>
                  <DialogHeader className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <DialogTitle className="text-2xl">Purchase Order</DialogTitle>
                        <p className="text-sm text-muted-foreground mt-1">{selectedPO.po_number}</p>
                        <div className="mt-2">{getStatusBadge(selectedPO.status)}</div>
                      </div>
                    </div>

                    {/* Action toolbar */}
                    <div className="flex flex-wrap items-center gap-2 border-y py-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setViewOpen(false);
                          handleEdit(selectedPO.po_number);
                        }}
                      >
                        <Edit className="h-4 w-4 mr-2" />
                        Edit
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => printPDF(selectedPO.po_number)}>
                        <Printer className="h-4 w-4 mr-2" />
                        PDF / Print
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => handleDownloadPDF(selectedPO.id)}>
                        <Download className="h-4 w-4 mr-2" />
                        Download PDF
                      </Button>
                      {canSend && (
                        <Button variant="ghost" size="sm" onClick={() => handleSendPO(selectedPO)}>
                          <Send className="h-4 w-4 mr-2" />
                          Send PO
                        </Button>
                      )}
                      {canConvertToBill && (
                        <Button variant="ghost" size="sm" onClick={() => setCreateBillOpen(true)}>
                          <Receipt className="h-4 w-4 mr-2" />
                          Create Vendor Bill
                        </Button>
                      )}
                    </div>
                  </DialogHeader>

                  <div className="space-y-6">
                    {/* Complete Your Purchase banner — only before the first bill exists */}
                    {canConvertToBill && poBills.length === 0 && (
                      <div className="flex items-center justify-between gap-4 rounded-lg border bg-muted/30 p-4">
                        <div className="flex items-center gap-3">
                          <div className="rounded-md bg-background border p-2">
                            <ShoppingCart className="h-5 w-5 text-primary" />
                          </div>
                          <div>
                            <p className="text-sm font-medium">Complete Your Purchase</p>
                            <p className="text-xs text-muted-foreground">
                              Create a Bill for what's been received on this order, to track payment against it.
                              A PO can be billed more than once as further GRNs come in.
                            </p>
                          </div>
                        </div>
                        <Button size="sm" onClick={() => setCreateBillOpen(true)}>
                          Create Vendor Bill
                        </Button>
                      </div>
                    )}

                    {/* Bills already created against this PO */}
                    {poBills.length > 0 && (
                      <div className="rounded-lg border divide-y">
                        <div className="px-4 py-2 bg-muted/30 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Bills ({poBills.length})
                        </div>
                        {poBills.map((bill) => (
                          <div
                            key={bill.id}
                            className="flex items-center justify-between px-4 py-2 text-sm cursor-pointer hover:bg-muted/30"
                            onClick={() => navigate("/purchase/bills")}
                          >
                            <div>
                              <span className="font-medium">{bill.bill_number}</span>
                              <span className="text-muted-foreground"> — {bill.bill_date ? new Date(bill.bill_date).toLocaleDateString() : ""}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-muted-foreground">₹{Number(bill.total || 0).toFixed(2)}</span>
                              {approvalStatusBadge(bill.status)}
                              {paymentStatusBadge(bill.payment_status)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Dates + Terms */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                      <div>
                        <p className="text-xs text-muted-foreground">Order Date</p>
                        <p className="font-medium">
                          {selectedPO.created_at ? new Date(selectedPO.created_at).toLocaleDateString() : "N/A"}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Expected Delivery</p>
                        <p className="font-medium">
                          {selectedPO.expected_date && selectedPO.expected_date !== "-"
                            ? new Date(selectedPO.expected_date).toLocaleDateString()
                            : "N/A"}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Payment Terms</p>
                        <p className="font-medium">{selectedPO.payment_terms || "N/A"}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Type</p>
                        <p className="font-medium">{selectedPO.type || "N/A"}</p>
                      </div>
                    </div>

                    {/* Vendor + Delivery Address */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="rounded-lg border p-4 space-y-1">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Vendor</p>
                        <p className="font-semibold text-primary">{selectedPO.vendor || "N/A"}</p>
                        {selectedPO.site && <p className="text-sm text-muted-foreground">Site: {selectedPO.site}</p>}
                        {selectedPO.contact && <p className="text-sm text-muted-foreground">Contact: {selectedPO.contact}</p>}
                        <p className="text-sm text-muted-foreground">Bill To: {selectedPO.bill_to || "N/A"}</p>
                      </div>
                      <div className="rounded-lg border p-4 space-y-1">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Delivery Address</p>
                        <p className="text-sm">{selectedPO.ship_to || "N/A"}</p>
                      </div>
                    </div>

                    {/* Items */}
                    <div>
                      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-3">
                        Items &amp; Description
                      </h3>
                      <div className="border rounded-lg overflow-hidden">
                        <Table>
                          <TableHeader className="bg-muted/40">
                            <TableRow>
                              <TableHead>Item</TableHead>
                              <TableHead className="text-right">Ordered</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead className="text-right">Rate</TableHead>
                              <TableHead className="text-right">Amount</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {Array.isArray(selectedPO.purchase_order_items) &&
                            selectedPO.purchase_order_items.length > 0 ? (
                              selectedPO.purchase_order_items.map((item: any) => (
                                <TableRow key={item.id}>
                                  <TableCell>
                                    <div className="font-medium">{item.item_code || "-"}</div>
                                    <div className="text-xs text-muted-foreground">{item.description || "-"}</div>
                                  </TableCell>
                                  <TableCell className="text-right">
                                    {item.quantity ?? 0} {item.uom || "Each"}
                                  </TableCell>
                                  <TableCell>{lineStatusBadge(item)}</TableCell>
                                  <TableCell className="text-right">
                                    {currencySymbol}{item.unit_price != null ? Number(item.unit_price).toFixed(2) : "0.00"}
                                  </TableCell>
                                  <TableCell className="text-right font-medium">
                                    {currencySymbol}{item.total != null ? Number(item.total).toFixed(2) : "0.00"}
                                  </TableCell>
                                </TableRow>
                              ))
                            ) : (
                              <TableRow>
                                <TableCell colSpan={5} className="text-center text-muted-foreground py-4">
                                  No line items found
                                </TableCell>
                              </TableRow>
                            )}
                          </TableBody>
                        </Table>
                      </div>
                    </div>

                    {/* Totals */}
                    <div className="flex justify-end">
                      <div className="w-64 space-y-2">
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Subtotal:</span>
                          <span className="font-medium">{currencySymbol}{Number(selectedPO.subtotal || 0).toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Tax:</span>
                          <span className="font-medium">{currencySymbol}{Number(selectedPO.tax || 0).toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between text-lg font-bold border-t pt-2">
                          <span>Total:</span>
                          <span>{currencySymbol}{Number(selectedPO.total || 0).toFixed(2)}</span>
                        </div>
                      </div>
                    </div>

                    {(selectedPO.description || selectedPO.notes) && (
                      <div className="p-4 bg-muted/50 rounded-lg space-y-1">
                        {selectedPO.description && (
                          <p className="text-sm"><span className="text-muted-foreground">Subject: </span>{selectedPO.description}</p>
                        )}
                        {selectedPO.notes && (
                          <p className="text-sm">{selectedPO.notes}</p>
                        )}
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </DialogContent>
        </Dialog>

        {/* Create Vendor Bill Dialog */}
        <CreateBillDialog
          open={createBillOpen}
          onOpenChange={setCreateBillOpen}
          po={selectedPO ? {
            id: selectedPO.id,
            po_number: selectedPO.po_number,
            currency: selectedPO.currency,
            currencySymbol: currencies.find((c) => c.code === selectedPO.currency)?.symbol || selectedPO.currency || "₹",
          } : null}
          onCreated={() => {
            if (selectedPO?.id) fetchPoBills(selectedPO.id);
          }}
        />
      </div>
    </Layout>
  );
};

export default PurchaseOrders;
