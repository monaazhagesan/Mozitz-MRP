import Layout from "@/components/Layout";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, Plus, Download, Eye, CheckCircle, XCircle, Printer, Filter, X, ChevronLeft, ChevronRight, PackageSearch, Receipt } from "lucide-react";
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useState, useEffect, useMemo } from "react";
import { useToast } from "@/hooks/use-toast";
import GRNPrintReceipt from "@/components/grn/GRNPrintReceipt";
import { FindGRNDialog, GRNFilters } from "@/components/grn/FindGRNDialog";

interface POLineItem {
  id: string;
  itemCode: string;
  description: string;
  poQuantity: number;
  receivedQuantity: number;
  pendingQuantity: number;
  unitPrice: number;
  uom: string;
  destinationType: string;
  rev: string;
  selected: boolean;
  receiveQty: number;
  acceptedQty: number;
  rejectedQty: number;
  rejectionReason: string;
  batchNumber: string;
  expirationDate: string;
  locationId: string;
}

type LocationOption = { id: string; location_name: string };

interface PODetails {
  poNumber: string;
  vendor: string;
  supplierSite: string;
  orderType: string;
  dueDate: string;
}

const GRN = () => {
  const [open, setOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [selectedGRN, setSelectedGRN] = useState<any>(null);
  const [existingGRNs, setExistingGRNs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  // Find Expected Receipts state
  const [searchPONumber, setSearchPONumber] = useState("");
  const [supplierDetails, setSupplierDetails] = useState<PODetails | null>(null);
  const [poLines, setPOLines] = useState<POLineItem[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [locations, setLocations] = useState<LocationOption[]>([]);
  
  // Receipt details
  const [receiptDate, setReceiptDate] = useState(new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState("");
  
  // Receipt number state
  const [receiptNumber, setReceiptNumber] = useState<string | null>(null);
  const [showReceiptMode, setShowReceiptMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [filterVendor, setFilterVendor] = useState<string>("all");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterGrnFrom, setFilterGrnFrom] = useState("");
  const [filterGrnTo, setFilterGrnTo] = useState("");
  const [filterPoNumber, setFilterPoNumber] = useState("");
  const [findGRNOpen, setFindGRNOpen] = useState(false);


  const safeExistingGRNs = Array.isArray(existingGRNs) ? existingGRNs : [];


  // Get unique vendors for filter dropdown
  const uniqueVendors = useMemo(() => {
  const vendors = safeExistingGRNs.map(grn => grn.vendor).filter(Boolean); // remove undefined/null
  return [...new Set(vendors)].sort();
}, [safeExistingGRNs]);

 // Filter GRNs based on search and filters
const filteredGRNs = useMemo(() => {
  return safeExistingGRNs.filter(grn => {
    // Search query filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      const matchesSearch =
        grn.grn_number?.toLowerCase().includes(query) ||
        grn.po_number?.toLowerCase().includes(query) ||
        grn.vendor?.toLowerCase().includes(query);
      if (!matchesSearch) return false;
    }

    // GRN range filter
    if (filterGrnFrom || filterGrnTo) {
      const grnNum = grn.grn_number?.toLowerCase() || "";
      if (filterGrnFrom && grnNum < filterGrnFrom.toLowerCase()) return false;
      if (filterGrnTo && grnNum > filterGrnTo.toLowerCase()) return false;
    }

    // PO Number filter
    if (filterPoNumber) {
      const poNum = grn.po_number?.toLowerCase() || "";
      if (!poNum.includes(filterPoNumber.toLowerCase())) return false;
    }

    // Vendor filter
    if (filterVendor && filterVendor !== "all" && grn.vendor !== filterVendor) {
      return false;
    }

    // Date range filter
    const receiptDate = new Date(grn.receipt_date);
    if (filterDateFrom) {
      const fromDate = new Date(filterDateFrom);
      fromDate.setHours(0, 0, 0, 0);
      if (receiptDate < fromDate) return false;
    }
    if (filterDateTo) {
      const toDate = new Date(filterDateTo);
      toDate.setHours(23, 59, 59, 999);
      if (receiptDate > toDate) return false;
    }

    return true;
  });
}, [
  safeExistingGRNs,
  searchQuery,
  filterVendor,
  filterDateFrom,
  filterDateTo,
  filterGrnFrom,
  filterGrnTo,
  filterPoNumber,
]);

  const hasActiveFilters = filterVendor !== "all" || filterDateFrom || filterDateTo || filterGrnFrom || filterGrnTo || filterPoNumber;

  // Handle Find GRN dialog
  const handleFindGRN = (filters: GRNFilters) => {
    setFilterGrnFrom(filters.grnFrom);
    setFilterGrnTo(filters.grnTo);
    setFilterDateFrom(filters.dateFrom);
    setFilterDateTo(filters.dateTo);
    setFilterVendor(filters.supplier || "all");
    setFilterPoNumber(filters.poNumber);
    setCurrentPage(1);
  };

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filterVendor, filterDateFrom, filterDateTo]);

  // Paginated GRNs
  const paginatedGRNs = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredGRNs.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredGRNs, currentPage, itemsPerPage]);

  const totalPages = Math.ceil(filteredGRNs.length / itemsPerPage);

  const clearFilters = () => {
    setFilterVendor("all");
    setFilterDateFrom("");
    setFilterDateTo("");
    setFilterGrnFrom("");
    setFilterGrnTo("");
    setFilterPoNumber("");
  };

  // Fetch existing GRNs from database
  useEffect(() => {
    fetchGRNs();
  }, []);

  useEffect(() => {
    axios.get("/api/locations")
      .then(res => setLocations(res.data?.data ?? []))
      .catch(() => setLocations([]));
  }, []);

 const fetchGRNs = async () => {
  try {
    setLoading(true);

    const response = await axios.get("/api/grn");

    const data = response.data;

    console.log("Fetched GRNs:", data); // <-- log the response

    setExistingGRNs(data || []);
  } catch (error: any) {
    console.error("Error fetching GRNs:", error); // <-- log the error
    toast({
      title: "Error Fetching GRNs",
      description: error.message,
      variant: "destructive",
    });
  } finally {
    setLoading(false);
  }
};

const handleFind = async () => {
  if (!searchPONumber.trim()) {
    toast({
      title: "Validation Error",
      description: "Please enter a PO Number to search",
      variant: "destructive",
    });
    return;
  }

  setIsSearching(true);
  setHasSearched(true);

  try {
    // You can filter by multiple statuses or remove the filter
    const statusFilter = ["Approved", "Sent", "Partial", "Awaiting Approval"]; 

    console.log("Searching PO Number:", searchPONumber);
    console.log("Using status filter:", statusFilter);

    const response = await axios.get("/api/purchase-orders", {
      params: {
        po_number: searchPONumber.trim(),
        status: statusFilter, // Send as array if API supports it
      },
    });

    console.log("Raw API response:", response.data);

    const poData = response.data.find(
      (po: any) => po.po_number === searchPONumber.trim()
    );

    if (!poData) {
      setSupplierDetails(null);
      setPOLines([]);
      toast({
        title: "No PO Found",
        description: `No purchase order found with number: ${searchPONumber}`,
        variant: "destructive",
      });
      return;
    }

    // Supplier details
    setSupplierDetails({
      poNumber: poData.po_number,
      vendor: poData.vendor,
      supplierSite: poData.shipping_address || poData.site || "Main Site",
      orderType: poData.type || "Standard",
      dueDate: poData.delivery_date
        ? new Date(poData.delivery_date).toLocaleDateString()
        : "N/A",
    });

    // Use the correct property for PO items
    const poItems = poData.purchase_order_items || poData.lines || [];

    const lines: POLineItem[] = poItems
      .filter((item: any) => Number(item.quantity) - Number(item.received_quantity || 0) > 0)
      .map((item: any) => ({
        id: item.id,
        itemCode: item.item_code || item.itemCode,
        description: item.description || "",
        poQuantity: Number(item.quantity),
        receivedQuantity: Number(item.received_quantity || 0),
        pendingQuantity: Number(item.quantity) - Number(item.received_quantity || 0),
        unitPrice: Number(item.unit_price || 0),
        uom: "Each",
        destinationType: "Inventory",
        rev: "A",
        selected: false,
        receiveQty: 0,
        acceptedQty: 0,
        rejectedQty: 0,
        rejectionReason: "",
        batchNumber: "",
        expirationDate: "",
        locationId: "",
      }));

    console.log("Pending PO lines:", lines);

    setPOLines(lines);

    if (lines.length === 0) {
      toast({
        title: "No Pending Lines",
        description: "All items in this PO have been fully received",
      });
    }
  } catch (error: any) {
    console.error("Error fetching PO:", error);
    toast({
      title: "Search Error",
      description: error.response?.data?.message || error.message,
      variant: "destructive",
    });
  } finally {
    setIsSearching(false);
  }
};

const handleClear = () => {
  setSearchPONumber("");
  setSupplierDetails(null);
  setPOLines([]);
  setHasSearched(false);
  setNotes("");
  setReceiptNumber(null);
  setShowReceiptMode(false);
  setIsSubmitting(false);
};


  const handleReceipt = () => {
    // Generate receipt number automatically
    const generatedNumber = `GRN-${Date.now().toString().slice(-8)}`;
    setReceiptNumber(generatedNumber);
    setShowReceiptMode(true);
  };

  const toggleLineSelection = (id: string) => {
    setPOLines(lines => lines.map(line => 
      line.id === id ? { ...line, selected: !line.selected } : line
    ));
  };

  const updateLineField = (id: string, field: keyof POLineItem, value: number | string) => {
    setPOLines(lines => lines.map(line => {
      if (line.id !== id) return line;
      
      const updated = { ...line, [field]: value };
      
      if (field === 'receiveQty') {
        const qty = Number(value);
        if (qty > line.pendingQuantity) {
          toast({
            title: "Validation Error",
            description: `Cannot exceed pending quantity (${line.pendingQuantity})`,
            variant: "destructive",
          });
          return line;
        }
        updated.acceptedQty = qty;
        updated.rejectedQty = 0;
        updated.selected = qty > 0;
      }
      
      if (field === 'acceptedQty' || field === 'rejectedQty') {
        const accepted = field === 'acceptedQty' ? Number(value) : updated.acceptedQty;
        const rejected = field === 'rejectedQty' ? Number(value) : updated.rejectedQty;
        
        if (accepted + rejected > updated.receiveQty) {
          toast({
            title: "Validation Error",
            description: "Accepted + Rejected cannot exceed Received quantity",
            variant: "destructive",
          });
          return line;
        }
      }
      
      return updated;
    }));
  };

  const calculateQCStatus = (lines: POLineItem[]) => {
    const receivedLines = lines.filter(l => l.receiveQty > 0);
    
    if (receivedLines.length === 0) return "Pending";
    
    const hasRejected = receivedLines.some(l => l.rejectedQty > 0);
    const totalReceived = receivedLines.reduce((sum, l) => sum + l.receiveQty, 0);
    const totalAccepted = receivedLines.reduce((sum, l) => sum + l.acceptedQty, 0);
    const totalRejected = receivedLines.reduce((sum, l) => sum + l.rejectedQty, 0);
    
    // QC status based on acceptance/rejection, not on partial receipt
    if (totalRejected > 0 && totalAccepted > 0) return "Partially Accepted";
    if (totalRejected > 0 && totalAccepted === 0) return "Rejected";
    if (totalAccepted === totalReceived) return "Accepted";
    return "Pending";
  };


const handleCreateReceipt = async () => {
  if (isSubmitting) return; // prevent double submission

  // 1️⃣ Filter lines with received qty > 0
  const selectedLines = poLines.filter(l => l.receiveQty > 0);

  if (selectedLines.length === 0) {
    toast({
      title: "Validation Error",
      description: "Please enter received quantity for at least one line",
      variant: "destructive",
    });
    return;
  }

  if (!supplierDetails) return;

  setIsSubmitting(true);

  try {
    const qcStatus = calculateQCStatus(selectedLines);

    const grnNumberToUse = receiptNumber || `GRN-${Date.now().toString().slice(-8)}`;

    // 2️⃣ Create GRN on backend
    const grnRes = await axios.post("/api/grn", {
      grn_number: grnNumberToUse,
      po_number: supplierDetails.poNumber,
      vendor: supplierDetails.vendor,
      receipt_date: receiptDate,
      qc_status: qcStatus,
      notes: notes,
    });

    const grnData = grnRes.data;
    console.log("Created GRN:", grnData);

    // 3️⃣ Insert GRN items individually
   for (const item of selectedLines) {
  const payload = {
    grn_id: grnData.id,                       // must exist
    item_code: item.itemCode,                 // match backend
    description: item.description || null,
    po_quantity: Number(item.pendingQuantity),
    received_quantity: Number(item.receiveQty),
    accepted_quantity: Number(item.acceptedQty),
    rejected_quantity: Number(item.rejectedQty),
    balance_quantity: Number(item.pendingQuantity - item.receiveQty),
    unit_price: Number(item.unitPrice),
    total_amount: Number(item.acceptedQty * item.unitPrice),
    rejection_reason: item.rejectionReason || null,
    batch_number: item.batchNumber || null,
    expiration_date: item.expirationDate || null,
    location_id: item.locationId || null,
  };

  console.log("Posting GRN item:", payload); // <-- check payload before sending

  try {
    await axios.post("/api/grn-items", payload, {
      headers: { "Content-Type": "application/json" }, // ensure JSON
    });
  } catch (err: any) {
    console.error("Failed GRN item:", payload.item_code, err.response?.data || err.message);
  }
}

   // 4️⃣ Update inventory and stock transactions
    for (const item of selectedLines.filter(l => l.acceptedQty > 0)) {
      try {
        const stockRes = await axios.get("/api/inventory-stock", {
          params: { item_code: item.itemCode },
        });

        const existingStock = stockRes.data.items?.find(
          (i: any) => i.itemCode === item.itemCode
        );

       if (existingStock) {
  // quantity_on_hand was already incremented server-side by
  // POST /api/grn-items above (GRNItemController::store), which also
  // logged the StockTransaction and updated the batch — re-adding
  // acceptedQty here would double-count it. Only sync unit_cost.
  await axios.put(`/api/inventory-stock/${existingStock.id}`, {
    item_code: existingStock.itemCode,
    item_name: existingStock.itemName, // REQUIRED
    item_type: existingStock.itemType ,
    location: existingStock.location,   // REQUIRED
    quantity_on_hand: Number(existingStock.quantityOnHand),
    unit_cost: item.unitPrice,
    last_transaction_date: new Date().toISOString().slice(0, 19).replace('T', ' '),
  });
        } else {
          // No InventoryStock row exists yet for this item, so the GRN
          // item's server-side stock increment silently no-oped (it can
          // only update a row that already exists) — create it here with
          // the accepted quantity so the receipt isn't lost.
          await axios.post("/api/inventory-stock", {
    item_code: item.itemCode,
    item_name: item.description,
    description: item.description,
    location: "Default Location", // REQUIRED
    quantity_on_hand: item.acceptedQty,
    unit_cost: item.unitPrice,
    item_type: item.itemType,
    last_transaction_date: new Date().toISOString().slice(0, 19).replace('T', ' '),
  });
        }
      } catch (err: any) {
        console.error("Failed inventory update for item:", item.itemCode, err.response?.data || err.message);
      }
    }

    // 5️⃣ Create supplier payable
    const totalPayable = selectedLines
      .filter(l => l.acceptedQty > 0)
      .reduce((sum, item) => sum + item.acceptedQty * item.unitPrice, 0);

    if (totalPayable > 0) {
      try {
        await axios.post("/api/supplier-payables", {
          vendor: supplierDetails.vendor,
          reference_type: "GRN",
          reference_number: grnNumberToUse,
          grn_number: grnNumberToUse,
          po_number: supplierDetails.poNumber,
          transaction_date: receiptDate,
          total_amount: totalPayable,
          paid_amount: 0,
          credit: totalPayable,
          debit: 0,
          balance: totalPayable,
          status: "Pending",
          payment_status: "Unpaid",
          notes: `GRN for PO ${supplierDetails.poNumber}`,
        });
      } catch (err: any) {
        console.error("Failed to create supplier payable:", err.response?.data || err.message);
      }
    } 

    // 6️⃣ Update PO status — recomputed server-side from actual GRN
    // receipts (accepted_quantity summed across every GRN against this PO),
    // rather than a per-line received_quantity that was never tracked here.
  const updatePOStatus = async (poNumber: string) => {
  try {
    await axios.post("/api/purchase-orders/recalculate-status", {
      po_number: poNumber,
    });
  } catch (err: any) {
    console.error("Failed to update PO status:", err.response?.data || err.message);
  }
};
    await updatePOStatus(supplierDetails.poNumber);

    // 7️⃣ Success toast
    toast({
      title: "Receipt Created Successfully",
      description: `${grnNumberToUse} created. Inventory updated, payables recorded.`,
    });

    // 8️⃣ Reset frontend state & hide form
    handleClear();
    setOpen(false);
    setReceiptNumber("");
    setShowReceiptMode(false);
    fetchGRNs();

  } catch (error: any) {
    toast({
      title: "Error Creating Receipt",
      description: error.response?.data?.message || error.message,
      variant: "destructive",
    });
  } finally {
    setIsSubmitting(false);
  }
};

  const handleViewGRN = (grn: any) => {
    setSelectedGRN(grn);
    setViewOpen(true);
  };

  const handlePrintGRN = (grn: any) => {
    setSelectedGRN(grn);
    setPrintOpen(true);
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
      "Pending": "secondary",
      "Accepted": "default",
      "Awaiting": "secondary",
      "Partially Accepted": "outline",
      "Rejected": "destructive",
    };
    
    const icons: Record<string, React.ReactNode> = {
      "Accepted": <CheckCircle className="h-3 w-3 mr-1" />,
      "Rejected": <XCircle className="h-3 w-3 mr-1" />,
    };
    
    return (
      <Badge variant={variants[status]} className="flex items-center w-fit">
        {icons[status]}
        {status}
      </Badge>
    );
  };

  return (
    <Layout>
      <div className="p-8 space-y-8">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-bold text-foreground">Goods Receipt Note (GRN)</h1>
            <p className="text-muted-foreground mt-2">
              Receive materials against purchase orders and manage quality checks
            </p>
          </div>
          <div className="flex gap-3">
            <Button variant="outline">
              <Download className="h-4 w-4 mr-2" />
              Export
            </Button>
            <Button onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Create Receipt
            </Button>
          </div>
        </div>

        {/* Create Goods Receipt Dialog */}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-w-6xl max-h-[92vh] overflow-hidden flex flex-col p-0 gap-0">
            <DialogHeader className="px-6 py-4 border-b space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <DialogTitle className="flex items-center gap-2 text-lg">
                    <PackageSearch className="h-5 w-5 text-primary" />
                    Create Goods Receipt
                  </DialogTitle>
                  <DialogDescription>
                    Search a purchase order and record what's been received against it.
                  </DialogDescription>
                </div>
                {hasSearched && poLines.length > 0 && !showReceiptMode && (
                  <Button onClick={handleReceipt} size="sm" variant="secondary">
                    <Receipt className="h-4 w-4 mr-2" />
                    Generate Receipt No.
                  </Button>
                )}
              </div>

              {showReceiptMode && receiptNumber && (
                <div className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2">
                  <Receipt className="h-4 w-4 text-primary shrink-0" />
                  <span className="text-sm text-muted-foreground">Receipt Number:</span>
                  <span className="text-sm font-semibold text-primary">{receiptNumber}</span>
                </div>
              )}
            </DialogHeader>

            <div className="flex flex-col flex-1 overflow-y-auto">
              {/* Search Criteria */}
              <div className="p-6 border-b bg-muted/20">
                <h3 className="text-sm font-semibold text-foreground mb-4">Search Criteria</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Operating Unit</Label>
                    <Input value="Vision Operations" readOnly className="bg-muted/50 text-muted-foreground" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Source Type</Label>
                    <Input value="All" readOnly className="bg-muted/50 text-muted-foreground" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Purchase Order</Label>
                    <Input
                      value={searchPONumber}
                      onChange={(e) => setSearchPONumber(e.target.value)}
                      placeholder="Enter PO Number"
                      onKeyDown={(e) => e.key === 'Enter' && handleFind()}
                      autoFocus
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Supplier</Label>
                    <Input
                      value={supplierDetails?.vendor || ""}
                      readOnly
                      placeholder="Auto-filled after search"
                      className="bg-muted/50 text-muted-foreground"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 mt-4">
                  <Button variant="outline" onClick={handleClear}>Clear</Button>
                  <Button onClick={handleFind} disabled={isSearching}>
                    <Search className="h-4 w-4 mr-2" />
                    {isSearching ? "Finding..." : "Find"}
                  </Button>
                </div>
              </div>

              {/* Results Section */}
              {hasSearched && poLines.length > 0 && (
                <div className="flex-1 flex flex-col overflow-hidden">
                  {/* PO Summary */}
                  <div className="flex flex-wrap items-center gap-x-8 gap-y-2 px-6 py-3 border-b bg-card text-sm">
                    <div>
                      <span className="text-xs text-muted-foreground block">PO Number</span>
                      <span className="font-medium">{supplierDetails?.poNumber}</span>
                    </div>
                    <div>
                      <span className="text-xs text-muted-foreground block">Supplier</span>
                      <span className="font-medium">{supplierDetails?.vendor}</span>
                    </div>
                    <div>
                      <span className="text-xs text-muted-foreground block">Supplier Site</span>
                      <span className="font-medium">{supplierDetails?.supplierSite}</span>
                    </div>
                    <div>
                      <span className="text-xs text-muted-foreground block">Order Type</span>
                      <span className="font-medium">{supplierDetails?.orderType}</span>
                    </div>
                    <div>
                      <span className="text-xs text-muted-foreground block">Due Date</span>
                      <span className="font-medium">{supplierDetails?.dueDate}</span>
                    </div>
                  </div>

                  {/* Lines Table */}
                  <div className="flex-1 overflow-auto">
                    <Table>
                      <TableHeader className="sticky top-0 bg-muted/40 z-10">
                        <TableRow>
                          <TableHead className="w-10"></TableHead>
                          <TableHead className="text-xs">Item</TableHead>
                          <TableHead className="text-xs">Description</TableHead>
                          <TableHead className="text-xs">Rev</TableHead>
                          <TableHead className="text-xs">UOM</TableHead>
                          <TableHead className="text-xs text-right">Pending Qty</TableHead>
                          <TableHead className="text-xs">Receive Qty</TableHead>
                          <TableHead className="text-xs">Accepted</TableHead>
                          <TableHead className="text-xs">Rejected</TableHead>
                          <TableHead className="text-xs">Rejection Reason</TableHead>
                          <TableHead className="text-xs">Batch Number</TableHead>
                          <TableHead className="text-xs">Expiration</TableHead>
                          <TableHead className="text-xs">Location</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {poLines.map((line) => (
                          <TableRow key={line.id} className={line.selected ? "bg-accent/40" : ""}>
                            <TableCell>
                              <Checkbox
                                checked={line.selected}
                                onCheckedChange={() => toggleLineSelection(line.id)}
                              />
                            </TableCell>
                            <TableCell className="text-sm font-medium text-primary whitespace-nowrap">{line.itemCode}</TableCell>
                            <TableCell className="text-sm max-w-[220px] truncate">{line.description}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">{line.rev}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">{line.uom}</TableCell>
                            <TableCell className="text-sm text-right">{line.pendingQuantity}</TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                value={line.receiveQty || ''}
                                onChange={(e) => updateLineField(line.id, 'receiveQty', Number(e.target.value))}
                                className="h-8 w-20"
                                min={0}
                                max={line.pendingQuantity}
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                value={line.acceptedQty || ''}
                                onChange={(e) => updateLineField(line.id, 'acceptedQty', Number(e.target.value))}
                                className="h-8 w-16"
                                min={0}
                                max={line.receiveQty}
                                disabled={line.receiveQty === 0}
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                value={line.rejectedQty || ''}
                                onChange={(e) => updateLineField(line.id, 'rejectedQty', Number(e.target.value))}
                                className="h-8 w-16"
                                min={0}
                                max={line.receiveQty}
                                disabled={line.receiveQty === 0}
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                value={line.rejectionReason}
                                onChange={(e) => updateLineField(line.id, 'rejectionReason', e.target.value)}
                                className="h-8 min-w-[140px]"
                                placeholder="Reason"
                                disabled={line.rejectedQty === 0}
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                value={line.batchNumber}
                                onChange={(e) => updateLineField(line.id, 'batchNumber', e.target.value)}
                                className="h-8 w-28"
                                placeholder="Auto"
                                disabled={line.acceptedQty === 0}
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                type="date"
                                value={line.expirationDate}
                                onChange={(e) => updateLineField(line.id, 'expirationDate', e.target.value)}
                                className="h-8 w-36"
                                disabled={line.acceptedQty === 0}
                              />
                            </TableCell>
                            <TableCell>
                              <Select
                                value={line.locationId || "none"}
                                onValueChange={(v) => updateLineField(line.id, 'locationId', v === "none" ? "" : v)}
                                disabled={line.acceptedQty === 0}
                              >
                                <SelectTrigger className="h-8 w-32 text-xs">
                                  <SelectValue placeholder="Location" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="none">—</SelectItem>
                                  {locations.map((loc) => (
                                    <SelectItem key={loc.id} value={loc.id}>{loc.location_name}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Receipt Details + Submit */}
                  <div className="border-t bg-muted/20 px-6 py-4 space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">Receipt Date</Label>
                        <Input
                          type="date"
                          value={receiptDate}
                          onChange={(e) => setReceiptDate(e.target.value)}
                          className="h-9"
                        />
                      </div>
                      <div>
                        <span className="text-xs text-muted-foreground block">Operating Unit</span>
                        <span className="text-sm font-medium">Vision Operations</span>
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <Button onClick={handleCreateReceipt} disabled={isSubmitting}>
                        <CheckCircle className="h-4 w-4 mr-2" />
                        {isSubmitting ? "Creating..." : "Create Receipt"}
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {/* No Results Message */}
              {hasSearched && poLines.length === 0 && !isSearching && (
                <div className="flex-1 flex flex-col items-center justify-center gap-2 p-8 text-muted-foreground">
                  <PackageSearch className="h-8 w-8 opacity-40" />
                  <p className="text-sm">No pending PO lines found for the specified criteria.</p>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* Search and Filters */}
        <Card className="p-4">
          <div className="flex items-center gap-4">
            <Button 
              variant="outline" 
              onClick={() => setFindGRNOpen(true)}
              className="bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-700"
            >
              <Search className="h-4 w-4 mr-2" />
              Find GRN
            </Button>
            <Popover open={filterOpen} onOpenChange={setFilterOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" className="relative">
                  <Filter className="h-4 w-4 mr-2" />
                  Filter
                  {hasActiveFilters && (
                    <span className="absolute -top-1 -right-1 h-3 w-3 bg-primary rounded-full" />
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-80 bg-background border shadow-lg z-50" align="end">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-medium">Filters</h4>
                    {hasActiveFilters && (
                      <Button variant="ghost" size="sm" onClick={clearFilters} className="h-auto p-1 text-xs">
                        <X className="h-3 w-3 mr-1" />
                        Clear
                      </Button>
                    )}
                  </div>
                  
                  {/* Vendor Filter */}
                  <div className="space-y-2">
                    <Label className="text-sm">Vendor</Label>
                    <Select value={filterVendor} onValueChange={setFilterVendor}>
                      <SelectTrigger className="bg-background">
                        <SelectValue placeholder="All Vendors" />
                      </SelectTrigger>
                      <SelectContent className="bg-background border shadow-lg z-50">
                        <SelectItem value="all">All Vendors</SelectItem>
                        {uniqueVendors.map((vendor) => (
                          <SelectItem key={vendor} value={vendor}>
                            {vendor}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  
                  {/* Date Range Filter */}
                  <div className="space-y-2">
                    <Label className="text-sm">Receipt Date Range</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-xs text-muted-foreground">From</Label>
                        <Input
                          type="date"
                          value={filterDateFrom}
                          onChange={(e) => setFilterDateFrom(e.target.value)}
                          className="h-8"
                        />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground">To</Label>
                        <Input
                          type="date"
                          value={filterDateTo}
                          onChange={(e) => setFilterDateTo(e.target.value)}
                          className="h-8"
                        />
                      </div>
                    </div>
                  </div>
                  
                  <Button 
                    className="w-full" 
                    size="sm"
                    onClick={() => setFilterOpen(false)}
                  >
                    Apply Filters
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
          </div>
          
          {/* Active Filters Display */}
          {hasActiveFilters && (
            <div className="flex items-center gap-2 mt-3 flex-wrap">
              <span className="text-sm text-muted-foreground">Active filters:</span>
              {filterVendor && filterVendor !== "all" && (
                <Badge variant="secondary" className="gap-1">
                  Vendor: {filterVendor}
                  <X 
                    className="h-3 w-3 cursor-pointer" 
                    onClick={() => setFilterVendor("all")} 
                  />
                </Badge>
              )}
              {filterDateFrom && (
                <Badge variant="secondary" className="gap-1">
                  From: {filterDateFrom}
                  <X 
                    className="h-3 w-3 cursor-pointer" 
                    onClick={() => setFilterDateFrom("")} 
                  />
                </Badge>
              )}
              {filterDateTo && (
                <Badge variant="secondary" className="gap-1">
                  To: {filterDateTo}
                  <X 
                    className="h-3 w-3 cursor-pointer" 
                    onClick={() => setFilterDateTo("")} 
                  />
                </Badge>
              )}
              {filterGrnFrom && (
                <Badge variant="secondary" className="gap-1">
                  GRN From: {filterGrnFrom}
                  <X 
                    className="h-3 w-3 cursor-pointer" 
                    onClick={() => setFilterGrnFrom("")} 
                  />
                </Badge>
              )}
              {filterGrnTo && (
                <Badge variant="secondary" className="gap-1">
                  GRN To: {filterGrnTo}
                  <X 
                    className="h-3 w-3 cursor-pointer" 
                    onClick={() => setFilterGrnTo("")} 
                  />
                </Badge>
              )}
              {filterPoNumber && (
                <Badge variant="secondary" className="gap-1">
                  PO: {filterPoNumber}
                  <X 
                    className="h-3 w-3 cursor-pointer" 
                    onClick={() => setFilterPoNumber("")} 
                  />
                </Badge>
              )}
            </div>
          )}
        </Card>

        {/* Find GRN Dialog */}
        <FindGRNDialog
          open={findGRNOpen}
          onOpenChange={setFindGRNOpen}
          vendors={uniqueVendors}
          onViewGRN={(grn) => {
            setSelectedGRN(grn);
            setViewOpen(true);
          }}
          onPrintGRN={(grn) => {
            setSelectedGRN(grn);
            setPrintOpen(true);
          }}
        />

        {/* View GRN Dialog */}
        <Dialog open={viewOpen} onOpenChange={setViewOpen}>
          <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>GRN Details - {selectedGRN?.grn_number}</DialogTitle>
            </DialogHeader>
            {selectedGRN && (
              <div className="space-y-6">
                {/* Header Info */}
                <div className="grid grid-cols-3 gap-4 p-4 bg-muted rounded-lg">
                  <div>
                    <p className="text-sm text-muted-foreground">PO Number</p>
                    <p className="font-medium">{selectedGRN.po_number}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Vendor</p>
                    <p className="font-medium">{selectedGRN.vendor}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Receipt Date</p>
                    <p className="font-medium">{new Date(selectedGRN.receipt_date).toLocaleDateString()}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">QC Status</p>
                    <div className="mt-1">{getStatusBadge(selectedGRN.qc_status)}</div>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Created At</p>
                    <p className="font-medium">{new Date(selectedGRN.created_at).toLocaleString()}</p>
                  </div>
                 <div>
                    <p className="text-sm text-muted-foreground">Total Amount</p>
                    <p className="font-medium">
                      ${(
                        selectedGRN?.items?.reduce(
                          (sum: number, item: any) => sum + Number(item?.total_amount || 0),
                          0
                        ) || 0
                      ).toFixed(2)}
                    </p>
                  </div>
                </div>

                {/* Items Table */}
                <div>
                  <h3 className="font-semibold mb-3">Items</h3>
                  <div className="border rounded-lg overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Item Code</TableHead>
                          <TableHead>Description</TableHead>
                          <TableHead className="text-right">PO Qty</TableHead>
                          <TableHead className="text-right">Received</TableHead>
                          <TableHead className="text-right">Accepted</TableHead>
                          <TableHead className="text-right">Rejected</TableHead>
                          <TableHead className="text-right">Balance</TableHead>
                          <TableHead className="text-right">Unit Price</TableHead>
                          <TableHead className="text-right">Total</TableHead>
                          <TableHead>Rejection Reason</TableHead>
                        </TableRow>
                      </TableHeader>
                     <TableBody>
  {selectedGRN?.items?.map((item: any) => (
    <TableRow key={item.id}>
      <TableCell className="font-medium">{item.item_code}</TableCell>
      <TableCell>{item.description || '-'}</TableCell>
      <TableCell className="text-right">{Number(item.po_quantity).toFixed(0)}</TableCell>
      <TableCell className="text-right">{Number(item.received_quantity).toFixed(0)}</TableCell>
      <TableCell className="text-right">{Number(item.accepted_quantity).toFixed(0)}</TableCell>
      <TableCell className="text-right">{Number(item.rejected_quantity).toFixed(0)}</TableCell>
      <TableCell className="text-right">{Number(item.balance_quantity || 0).toFixed(0)}</TableCell>
      <TableCell className="text-right">${Number(item.unit_price).toFixed(2)}</TableCell>
      <TableCell className="text-right">${Number(item.total_amount || 0).toFixed(2)}</TableCell>
      <TableCell>{item.rejection_reason || '-'}</TableCell>
    </TableRow>
  ))}
</TableBody>
                    </Table>
                  </div>
                </div>

                {/* Notes */}
                {selectedGRN.notes && (
                  <div>
                    <h3 className="font-semibold mb-2">Notes</h3>
                    <p className="text-sm text-muted-foreground p-3 bg-muted rounded-lg">
                      {selectedGRN.notes}
                    </p>
                  </div>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* Print Receipt Dialog */}
        <GRNPrintReceipt
          open={printOpen}
          onOpenChange={setPrintOpen}
          grn={selectedGRN}
        />

        {/* GRN List */}
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                  <TableHead>GRN Number</TableHead>
                  <TableHead>PO Number</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Receipt Date</TableHead>
                  <TableHead>Total Amount</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    Loading GRNs...
                  </TableCell>
                </TableRow>
              ) : filteredGRNs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    {existingGRNs.length === 0 
                      ? "No GRNs found. Create your first GRN to get started."
                      : "No GRNs match the current filters."}
                  </TableCell>
                </TableRow>
              ) : (
                paginatedGRNs.map((grn) => {
                  const totalAmount = grn.items?.reduce(
  (sum: number, item: any) => sum + Number(item.total_amount || 0),
  0
) || 0;
                  
                  return (
                    <TableRow key={grn.id}>
                      <TableCell className="font-medium">{grn.grn_number}</TableCell>
                      <TableCell>{grn.po_number}</TableCell>
                      <TableCell>{grn.vendor}</TableCell>
                      <TableCell>{new Date(grn.receipt_date).toLocaleDateString()}</TableCell>
                      <TableCell className="font-medium">${totalAmount.toFixed(2)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="sm" onClick={() => handleViewGRN(grn)} title="View GRN">
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => handlePrintGRN(grn)} title="Print Receipt">
                            <Printer className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
          
          {/* Pagination */}
          {filteredGRNs.length > 0 && (
            <div className="flex items-center justify-between px-4 py-3 border-t">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span>Showing</span>
                <Select value={itemsPerPage.toString()} onValueChange={(val) => { setItemsPerPage(Number(val)); setCurrentPage(1); }}>
                  <SelectTrigger className="h-8 w-16 bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-background border shadow-lg z-50">
                    <SelectItem value="5">5</SelectItem>
                    <SelectItem value="10">10</SelectItem>
                    <SelectItem value="25">25</SelectItem>
                    <SelectItem value="50">50</SelectItem>
                  </SelectContent>
                </Select>
                <span>of {filteredGRNs.length} entries</span>
              </div>
              
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage(1)}
                  disabled={currentPage === 1}
                  className="h-8 px-2"
                >
                  First
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                  className="h-8 px-2"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                
                <div className="flex items-center gap-1 px-2">
                  <span className="text-sm">
                    Page {currentPage} of {totalPages || 1}
                  </span>
                </div>
                
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={currentPage === totalPages || totalPages === 0}
                  className="h-8 px-2"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage(totalPages)}
                  disabled={currentPage === totalPages || totalPages === 0}
                  className="h-8 px-2"
                >
                  Last
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </Layout>
  );
};

export default GRN;
