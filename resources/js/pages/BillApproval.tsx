import Layout from "@/components/Layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import axios from "axios";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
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
import { useState, useEffect } from "react";
import { useToast } from "@/hooks/use-toast";
import { CheckCircle, XCircle, RefreshCw, Eye, FileText, Download, Paperclip } from "lucide-react";

// Same code->symbol pairs used in Bills.tsx/PurchaseOrders.tsx — duplicated
// here rather than shared, matching this codebase's convention.
const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: "₹", USD: "$", EUR: "€", GBP: "£", JPY: "¥", CNY: "¥", AUD: "A$",
  CAD: "C$", CHF: "CHF", HKD: "HK$", SGD: "S$", AED: "د.إ", SAR: "﷼",
};
const currencySymbol = (code?: string | null) => (code && CURRENCY_SYMBOLS[code]) || "₹";

const BillApproval = () => {
  const [pendingBills, setPendingBills] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    billId: string | null;
    billNumber: string;
    action: "approve" | "reject";
  }>({ open: false, billId: null, billNumber: "", action: "approve" });

  const [viewOpen, setViewOpen] = useState(false);
  const [viewLoading, setViewLoading] = useState(false);
  const [viewingBill, setViewingBill] = useState<any | null>(null);

  useEffect(() => {
    fetchPendingBills();
    const intervalId = setInterval(fetchPendingBills, 50000);
    return () => clearInterval(intervalId);
  }, []);

  const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return "-";
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? "-" : d.toISOString().split("T")[0];
  };

  const fetchPendingBills = async () => {
    try {
      setLoading(true);
      const response = await axios.get("/api/bills");
      const data = Array.isArray(response.data) ? response.data : [];
      setPendingBills(data.filter((b: any) => b.status === "Draft"));
    } catch (error: any) {
      toast({
        title: "Error Fetching Bills",
        description: error.response?.data?.message || error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const openConfirmDialog = (billId: string, billNumber: string, action: "approve" | "reject") => {
    setConfirmDialog({ open: true, billId, billNumber, action });
  };

  const handleConfirmAction = async () => {
    const { billId, billNumber, action } = confirmDialog;
    setConfirmDialog({ open: false, billId: null, billNumber: "", action: "approve" });

    try {
      await axios.post(`/api/bills/${billId}/${action}`);
      toast({
        title: "Status Updated",
        description: `Bill ${billNumber} has been ${action === "approve" ? "approved" : "rejected"}.`,
      });
      setViewOpen(false);
      fetchPendingBills();
    } catch (error: any) {
      toast({
        title: "Error Updating Bill",
        description: error.response?.data?.message || error.message,
        variant: "destructive",
      });
    }
  };

  const openView = async (bill: any) => {
    setViewOpen(true);
    setViewLoading(true);
    setViewingBill(null);
    try {
      const res = await axios.get(`/api/bills/${bill.id}`);
      setViewingBill(res.data || bill);
    } catch (error: any) {
      toast({
        title: "Error loading bill",
        description: error.response?.data?.message || error.message,
        variant: "destructive",
      });
    } finally {
      setViewLoading(false);
    }
  };

  const attachmentUrl = (bill: any, download = false) =>
    `/api/bills/${bill.id}/attachment/download${download ? "?download=1" : ""}`;

  return (
    <Layout>
      <div className="p-8">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Bill Approval</h1>
            <p className="text-muted-foreground mt-2">Review and approve vendor bills before payment</p>
          </div>
          <Button variant="outline" onClick={fetchPendingBills} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Vendor Bills Awaiting Approval</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Bill Number</TableHead>
                  <TableHead>PO Number</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Bill Date</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                      Loading pending bills...
                    </TableCell>
                  </TableRow>
                ) : pendingBills.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                      No vendor bills pending approval.
                    </TableCell>
                  </TableRow>
                ) : (
                  pendingBills.map((bill) => (
                    <TableRow key={bill.id}>
                      <TableCell className="font-medium">{bill.bill_number}</TableCell>
                      <TableCell>{bill.po_number || "-"}</TableCell>
                      <TableCell>{bill.vendor}</TableCell>
                      <TableCell>{formatDate(bill.bill_date)}</TableCell>
                      <TableCell className="text-right">
                        {currencySymbol(bill.currency)}{Number(bill.total || 0).toFixed(2)}
                      </TableCell>
                      <TableCell><Badge variant="outline">Draft</Badge></TableCell>
                      <TableCell className="text-right">
                        <div className="flex gap-2 justify-end">
                          <Button variant="outline" size="sm" onClick={() => openView(bill)}>
                            <Eye className="h-4 w-4 mr-1" />
                            View
                          </Button>
                          <Button
                            variant="default"
                            size="sm"
                            onClick={() => openConfirmDialog(bill.id, bill.bill_number, "approve")}
                          >
                            <CheckCircle className="h-4 w-4 mr-1" />
                            Approve
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => openConfirmDialog(bill.id, bill.bill_number, "reject")}
                          >
                            <XCircle className="h-4 w-4 mr-1" />
                            Reject
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* View Bill Dialog */}
      <Dialog open={viewOpen} onOpenChange={setViewOpen}>
        <DialogContent className="max-w-3xl w-[95vw] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-2xl">{viewingBill?.bill_number || "Vendor Bill"}</DialogTitle>
            <DialogDescription>
              {viewingBill?.vendor} — review the full bill before approving or rejecting.
            </DialogDescription>
          </DialogHeader>

          {viewLoading ? (
            <div className="py-12 text-center text-sm text-muted-foreground">Loading bill…</div>
          ) : viewingBill ? (
            <div className="space-y-6">
              <Card>
                <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6">
                  <div>
                    <p className="text-sm text-muted-foreground">PO Number</p>
                    <p className="font-medium">{viewingBill.po_number || "—"}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Bill Date</p>
                    <p className="font-medium">{formatDate(viewingBill.bill_date)}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Due Date</p>
                    <p className="font-medium">{formatDate(viewingBill.due_date)}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Total</p>
                    <p className="font-medium">{currencySymbol(viewingBill.currency)}{Number(viewingBill.total || 0).toFixed(2)}</p>
                  </div>
                </CardContent>
              </Card>

              <div>
                <h3 className="text-sm font-semibold mb-2">Line Items</h3>
                <div className="border rounded-lg overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40">
                        <TableHead>Item</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        <TableHead className="text-right">Rate</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(viewingBill.lines || []).length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center text-sm text-muted-foreground py-6">
                            No line items on this bill.
                          </TableCell>
                        </TableRow>
                      ) : (
                        (viewingBill.lines || []).map((line: any) => (
                          <TableRow key={line.id}>
                            <TableCell>
                              <div className="font-medium">{line.item_code}</div>
                              <div className="text-xs text-muted-foreground">{line.description}</div>
                            </TableCell>
                            <TableCell className="text-right">{line.quantity} {line.uom}</TableCell>
                            <TableCell className="text-right">{currencySymbol(viewingBill.currency)}{Number(line.unit_price || 0).toFixed(2)}</TableCell>
                            <TableCell className="text-right font-medium">{currencySymbol(viewingBill.currency)}{Number(line.total || 0).toFixed(2)}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
                  <Paperclip className="h-4 w-4 text-muted-foreground" />
                  Attachment
                </h3>
                {!viewingBill.attachment_path ? (
                  <p className="text-sm text-muted-foreground">No attachment on this bill.</p>
                ) : (
                  <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="truncate">{viewingBill.attachment_name || "Attachment"}</span>
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button variant="ghost" size="sm" className="h-7 hover:bg-blue-50 hover:text-blue-600" asChild>
                        <a href={attachmentUrl(viewingBill)} target="_blank" rel="noopener noreferrer">View</a>
                      </Button>
                      <Button variant="ghost" size="sm" className="h-7 hover:bg-emerald-50 hover:text-emerald-600" asChild>
                        <a href={attachmentUrl(viewingBill, true)}><Download className="h-3.5 w-3.5" /></a>
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-muted-foreground">Bill not found.</div>
          )}

          {viewingBill && viewingBill.status === "Draft" && (
            <DialogFooter className="gap-2">
              <Button
                variant="destructive"
                onClick={() => openConfirmDialog(viewingBill.id, viewingBill.bill_number, "reject")}
              >
                <XCircle className="h-4 w-4 mr-1" />
                Reject
              </Button>
              <Button onClick={() => openConfirmDialog(viewingBill.id, viewingBill.bill_number, "approve")}>
                <CheckCircle className="h-4 w-4 mr-1" />
                Approve
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog */}
      <AlertDialog open={confirmDialog.open} onOpenChange={(open) => setConfirmDialog((prev) => ({ ...prev, open }))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmDialog.action === "approve" ? "Approve Vendor Bill" : "Reject Vendor Bill"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDialog.action === "approve"
                ? `Are you sure you want to approve bill ${confirmDialog.billNumber}? It will become payable.`
                : `Are you sure you want to reject bill ${confirmDialog.billNumber}? This action cannot be undone.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>No, go back</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmAction}
              className={confirmDialog.action === "reject" ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : ""}
            >
              {confirmDialog.action === "approve" ? "Yes, approve" : "Yes, reject"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
};

export default BillApproval;
