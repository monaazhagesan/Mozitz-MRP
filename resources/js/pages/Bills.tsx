import Layout from "@/components/Layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Search,
  Eye,
  Trash2,
  CheckCircle2,
  XCircle,
  Paperclip,
  Receipt,
  Wallet,
  Clock,
  AlertCircle,
  Printer,
} from "lucide-react";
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
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useState, useEffect, useMemo } from "react";
import { useToast } from "@/hooks/use-toast";
import StatCard from "@/components/StatCard";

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

// Same code->symbol pairs as the `currencies` list in PurchaseOrders.tsx —
// duplicated here rather than shared, matching this codebase's convention
// of per-page constants over cross-file shared lists.
const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: "₹", USD: "$", EUR: "€", GBP: "£", JPY: "¥", CNY: "¥", AUD: "A$",
  CAD: "C$", CHF: "CHF", HKD: "HK$", SGD: "S$", AED: "د.إ", SAR: "﷼",
};
const currencySymbol = (code?: string | null) => (code && CURRENCY_SYMBOLS[code]) || "₹";

const Bills = () => {
  const { toast } = useToast();
  const [bills, setBills] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [approvalFilter, setApprovalFilter] = useState("all");

  const [selectedBill, setSelectedBill] = useState<any>(null);
  const [viewOpen, setViewOpen] = useState(false);

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split("T")[0]);
  const [paymentNotes, setPaymentNotes] = useState("");
  const [submittingPayment, setSubmittingPayment] = useState(false);

  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  const fetchBills = async () => {
    setLoading(true);
    try {
      const res = await axios.get("/api/bills");
      setBills(Array.isArray(res.data) ? res.data : []);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to load bills",
        variant: "destructive",
      });
      setBills([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBills();
  }, []);

  const printPDF = async (bill: any) => {
    try {
      toast({
        title: "Generating PDF",
        description: "Please wait while we generate your PDF...",
      });

      const response = await axios.post("/api/generate-bill-pdf", { bill_id: bill.id });
      const data = response.data;

      const printWindow = window.open("", "_blank");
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
      toast({
        title: "Error Generating PDF",
        description: error.response?.data?.message || error.message || "Failed to generate PDF",
        variant: "destructive",
      });
    }
  };

  const stats = useMemo(() => {
    const outstanding = bills.reduce((sum, b) => sum + Number(b.balance_due || 0), 0);
    const today = new Date().toISOString().split("T")[0];
    const overdue = bills.filter(
      (b) => b.due_date && b.due_date < today && b.payment_status !== "Paid"
    ).length;
    const paid = bills.filter((b) => b.payment_status === "Paid").length;
    return { total: bills.length, outstanding, overdue, paid };
  }, [bills]);

  const filteredBills = useMemo(() => {
    return bills.filter((b) => {
      if (paymentFilter !== "all" && b.payment_status !== paymentFilter) return false;
      if (approvalFilter !== "all" && b.status !== approvalFilter) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const matches =
          b.bill_number?.toLowerCase().includes(q) ||
          b.po_number?.toLowerCase().includes(q) ||
          b.vendor?.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [bills, searchQuery, paymentFilter, approvalFilter]);

  const openView = (bill: any) => {
    setSelectedBill(bill);
    setViewOpen(true);
  };

  const openPaymentDialog = (bill: any) => {
    setSelectedBill(bill);
    setPaymentAmount("");
    setPaymentMethod("");
    setPaymentDate(new Date().toISOString().split("T")[0]);
    setPaymentNotes("");
    setPaymentOpen(true);
  };

  const handleApprove = async (bill: any) => {
    try {
      const res = await axios.post(`/api/bills/${bill.id}/approve`);
      setBills((prev) => prev.map((b) => (b.id === bill.id ? { ...b, ...res.data } : b)));
      toast({ title: "Bill Approved", description: `${bill.bill_number} is now approved.` });
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to approve bill",
        variant: "destructive",
      });
    }
  };

  const handleReject = async (bill: any) => {
    if (!window.confirm(`Reject bill ${bill.bill_number}? This cannot be undone.`)) return;
    try {
      const res = await axios.post(`/api/bills/${bill.id}/reject`);
      setBills((prev) => prev.map((b) => (b.id === bill.id ? { ...b, ...res.data } : b)));
      toast({ title: "Bill Rejected", description: `${bill.bill_number} has been voided.` });
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to reject bill",
        variant: "destructive",
      });
    }
  };

  const handleDelete = async (bill: any) => {
    try {
      await axios.delete(`/api/bills/${bill.id}`);
      setBills((prev) => prev.filter((b) => b.id !== bill.id));
      toast({ title: "Bill Deleted", description: `${bill.bill_number} has been deleted.` });
    } catch (error: any) {
      toast({
        title: "Cannot Delete",
        description: error.response?.data?.message || "Failed to delete bill",
        variant: "destructive",
      });
    }
  };

  const handleRecordPayment = async () => {
    if (!selectedBill) return;
    const amount = Number(paymentAmount);
    if (!amount || amount <= 0) {
      toast({ title: "Validation Error", description: "Enter a valid payment amount", variant: "destructive" });
      return;
    }
    if (amount > Number(selectedBill.balance_due)) {
      toast({
        title: "Validation Error",
        description: `Amount exceeds balance due (${Number(selectedBill.balance_due).toFixed(2)})`,
        variant: "destructive",
      });
      return;
    }

    setSubmittingPayment(true);
    try {
      const res = await axios.post(`/api/bills/${selectedBill.id}/payments`, {
        amount,
        payment_date: paymentDate,
        method: paymentMethod || null,
        notes: paymentNotes || null,
      });
      setBills((prev) => prev.map((b) => (b.id === selectedBill.id ? res.data : b)));
      toast({ title: "Payment Recorded", description: `Payment of ${amount.toFixed(2)} recorded against ${selectedBill.bill_number}.` });
      setPaymentOpen(false);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to record payment",
        variant: "destructive",
      });
    } finally {
      setSubmittingPayment(false);
    }
  };

  const handleAttachmentChange = async (bill: any, file: File | null) => {
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      toast({ title: "File too large", description: "Attachment must be 50 MB or smaller.", variant: "destructive" });
      return;
    }

    setUploadingAttachment(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await axios.post(`/api/bills/${bill.id}/attachment`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setBills((prev) => prev.map((b) => (b.id === bill.id ? res.data : b)));
      if (selectedBill?.id === bill.id) setSelectedBill(res.data);
      toast({ title: "Attachment Uploaded", description: file.name });
    } catch (error: any) {
      toast({
        title: "Upload Failed",
        description: error.response?.data?.message || "Failed to attach file",
        variant: "destructive",
      });
    } finally {
      setUploadingAttachment(false);
    }
  };

  return (
    <Layout>
      <div className="p-8 space-y-8">
        <div>
          <h1 className="text-4xl font-bold text-foreground">Bills</h1>
          <p className="text-muted-foreground mt-2">
            Vendor bills generated from purchase orders, and payments against them
          </p>
        </div>

        {/* Stats */}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard title="Total Bills" value={stats.total} icon={Receipt} />
          <StatCard
            title="Outstanding"
            value={`₹${stats.outstanding.toFixed(2)}`}
            icon={Wallet}
            variant="warning"
          />
          <StatCard title="Overdue" value={stats.overdue} icon={AlertCircle} variant="warning" />
          <StatCard title="Paid" value={stats.paid} icon={CheckCircle2} variant="success" />
        </div>

        {/* Search & Filters */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-wrap gap-4">
              <div className="flex-1 min-w-[240px]">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by bill number, PO number, or vendor…"
                    className="pl-10"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
              </div>
              <Select value={paymentFilter} onValueChange={setPaymentFilter}>
                <SelectTrigger className="w-44">
                  <SelectValue placeholder="Payment Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Payment Statuses</SelectItem>
                  <SelectItem value="Unpaid">Unpaid</SelectItem>
                  <SelectItem value="Partial">Partial</SelectItem>
                  <SelectItem value="Paid">Paid</SelectItem>
                </SelectContent>
              </Select>
              <Select value={approvalFilter} onValueChange={setApprovalFilter}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="Draft">Draft</SelectItem>
                  <SelectItem value="Approved">Approved</SelectItem>
                  <SelectItem value="Void">Void</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Bills Table */}
        <Card>
          <CardHeader>
            <CardTitle>All Bills</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Bill Number</TableHead>
                  <TableHead>PO Number</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Bill Date</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                  <TableHead>Payment</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={10} className="text-center text-muted-foreground py-8">
                      Loading bills...
                    </TableCell>
                  </TableRow>
                ) : filteredBills.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="text-center text-muted-foreground py-8">
                      {bills.length === 0
                        ? 'No bills yet. Use "Convert to Bill" on an approved Purchase Order to create one.'
                        : "No bills match the current search/filter."}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredBills.map((bill) => (
                    <TableRow key={bill.id}>
                      <TableCell className="font-medium">{bill.bill_number}</TableCell>
                      <TableCell>{bill.po_number || "-"}</TableCell>
                      <TableCell>{bill.vendor}</TableCell>
                      <TableCell className="text-sm">{bill.bill_date ? new Date(bill.bill_date).toLocaleDateString() : "-"}</TableCell>
                      <TableCell className="text-sm">{bill.due_date ? new Date(bill.due_date).toLocaleDateString() : "-"}</TableCell>
                      <TableCell className="text-right">{currencySymbol(bill.currency)}{Number(bill.total || 0).toFixed(2)}</TableCell>
                      <TableCell className="text-right font-medium">{currencySymbol(bill.currency)}{Number(bill.balance_due || 0).toFixed(2)}</TableCell>
                      <TableCell>{paymentStatusBadge(bill.payment_status)}</TableCell>
                      <TableCell>{approvalStatusBadge(bill.status)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex gap-1 justify-end">
                          {bill.status === "Draft" && (
                            <>
                              <Button variant="ghost" size="sm" onClick={() => handleApprove(bill)} title="Approve">
                                <CheckCircle2 className="h-4 w-4" />
                              </Button>
                              <Button variant="ghost" size="sm" onClick={() => handleReject(bill)} title="Reject">
                                <XCircle className="h-4 w-4 text-destructive" />
                              </Button>
                            </>
                          )}
                          {bill.payment_status !== "Paid" && bill.status !== "Void" && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openPaymentDialog(bill)}
                              disabled={bill.status !== "Approved"}
                              title={bill.status !== "Approved" ? "Approve this bill before recording a payment" : "Record Payment"}
                            >
                              <Wallet className="h-4 w-4" />
                            </Button>
                          )}
                          <Button variant="ghost" size="sm" onClick={() => openView(bill)} title="View">
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => printPDF(bill)} title="Print PDF">
                            <Printer className="h-4 w-4" />
                          </Button>
                          {bill.status === "Draft" && Number(bill.amount_paid || 0) === 0 && (
                            <Button variant="ghost" size="sm" onClick={() => handleDelete(bill)} title="Delete">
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

        {/* View Bill Dialog */}
        <Dialog open={viewOpen} onOpenChange={setViewOpen}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            {selectedBill && (
              <>
                <DialogHeader className="flex-row items-start justify-between space-y-0">
                  <div>
                    <DialogTitle className="flex items-center gap-2">
                      <Receipt className="h-5 w-5 text-primary" />
                      {selectedBill.bill_number}
                    </DialogTitle>
                    <DialogDescription>From Purchase Order {selectedBill.po_number || "N/A"}</DialogDescription>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => printPDF(selectedBill)}>
                    <Printer className="h-4 w-4 mr-2" />
                    PDF / Print
                  </Button>
                </DialogHeader>

                <div className="space-y-6">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-muted/50 rounded-lg text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">Vendor</p>
                      <p className="font-medium">{selectedBill.vendor}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Bill Date</p>
                      <p className="font-medium">{selectedBill.bill_date ? new Date(selectedBill.bill_date).toLocaleDateString() : "N/A"}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Due Date</p>
                      <p className="font-medium">{selectedBill.due_date ? new Date(selectedBill.due_date).toLocaleDateString() : "N/A"}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Status</p>
                      <div className="mt-0.5">{approvalStatusBadge(selectedBill.status)}</div>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold mb-2">Line Items</h3>
                    <div className="border rounded-lg overflow-hidden">
                      <Table>
                        <TableHeader className="bg-muted/40">
                          <TableRow>
                            <TableHead>Item</TableHead>
                            <TableHead className="text-right">Qty</TableHead>
                            <TableHead className="text-right">Rate</TableHead>
                            <TableHead className="text-right">Total</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {(selectedBill.lines || []).map((line: any) => (
                            <TableRow key={line.id}>
                              <TableCell>
                                <div className="font-medium">{line.item_code}</div>
                                <div className="text-xs text-muted-foreground">{line.description}</div>
                              </TableCell>
                              <TableCell className="text-right">{line.quantity} {line.uom}</TableCell>
                              <TableCell className="text-right">{currencySymbol(selectedBill.currency)}{Number(line.unit_price || 0).toFixed(2)}</TableCell>
                              <TableCell className="text-right font-medium">{currencySymbol(selectedBill.currency)}{Number(line.total || 0).toFixed(2)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <div className="w-64 space-y-2 text-sm">
                      <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>{currencySymbol(selectedBill.currency)}{Number(selectedBill.subtotal || 0).toFixed(2)}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">Tax</span><span>{currencySymbol(selectedBill.currency)}{Number(selectedBill.tax || 0).toFixed(2)}</span></div>
                      <div className="flex justify-between font-bold border-t pt-2"><span>Total</span><span>{currencySymbol(selectedBill.currency)}{Number(selectedBill.total || 0).toFixed(2)}</span></div>
                      <div className="flex justify-between text-success"><span>Paid</span><span>{currencySymbol(selectedBill.currency)}{Number(selectedBill.amount_paid || 0).toFixed(2)}</span></div>
                      <div className="flex justify-between font-medium"><span>Balance Due</span><span>{currencySymbol(selectedBill.currency)}{Number(selectedBill.balance_due || 0).toFixed(2)}</span></div>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold mb-2">Payment History</h3>
                    {(selectedBill.payments || []).length === 0 ? (
                      <p className="text-sm text-muted-foreground">No payments recorded yet.</p>
                    ) : (
                      <div className="border rounded-lg divide-y">
                        {selectedBill.payments.map((p: any) => (
                          <div key={p.id} className="flex items-center justify-between px-4 py-2 text-sm">
                            <div>
                              <span className="font-medium">{currencySymbol(selectedBill.currency)}{Number(p.amount).toFixed(2)}</span>
                              <span className="text-muted-foreground"> — {p.payment_date ? new Date(p.payment_date).toLocaleDateString() : ""}</span>
                              {p.method && <span className="text-muted-foreground"> ({p.method})</span>}
                            </div>
                            {p.notes && <span className="text-xs text-muted-foreground">{p.notes}</span>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold mb-2">Attachment</h3>
                    {selectedBill.attachment_name ? (
                      <div className="flex items-center gap-2 text-sm border rounded-lg px-4 py-2">
                        <Paperclip className="h-4 w-4 text-muted-foreground" />
                        <span>{selectedBill.attachment_name}</span>
                        <span className="text-xs text-muted-foreground">
                          ({((selectedBill.attachment_size || 0) / (1024 * 1024)).toFixed(2)} MB)
                        </span>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No invoice document attached.</p>
                    )}
                    <div className="mt-2">
                      <input
                        type="file"
                        id="bill-attachment-upload"
                        className="hidden"
                        onChange={(e) => handleAttachmentChange(selectedBill, e.target.files?.[0] || null)}
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={uploadingAttachment}
                        onClick={() => document.getElementById("bill-attachment-upload")?.click()}
                      >
                        <Paperclip className="h-4 w-4 mr-2" />
                        {uploadingAttachment ? "Uploading..." : selectedBill.attachment_name ? "Replace Attachment" : "Attach Invoice"}
                      </Button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>

        {/* Record Payment Dialog */}
        <Dialog open={paymentOpen} onOpenChange={setPaymentOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Wallet className="h-5 w-5 text-primary" />
                Record Payment
              </DialogTitle>
              <DialogDescription>
                {selectedBill && `${selectedBill.bill_number} — Balance due ${currencySymbol(selectedBill.currency)}${Number(selectedBill.balance_due || 0).toFixed(2)}`}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Amount</Label>
                <Input
                  type="number"
                  min={0}
                  step={0.01}
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Payment Date</Label>
                  <Input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Method</Label>
                  <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                    <SelectTrigger><SelectValue placeholder="Select method" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                      <SelectItem value="Cash">Cash</SelectItem>
                      <SelectItem value="Cheque">Cheque</SelectItem>
                      <SelectItem value="Card">Card</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Notes</Label>
                <Textarea value={paymentNotes} onChange={(e) => setPaymentNotes(e.target.value)} placeholder="Optional notes" />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setPaymentOpen(false)}>Cancel</Button>
              <Button onClick={handleRecordPayment} disabled={submittingPayment}>
                {submittingPayment ? "Recording..." : "Record Payment"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
};

export default Bills;
