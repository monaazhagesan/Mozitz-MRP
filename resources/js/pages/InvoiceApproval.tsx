import { useEffect, useState } from "react";
import Layout from "@/components/Layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { CheckCircle2, XCircle, Clock, Eye } from "lucide-react";
import axios from "axios";
import { useToast } from "@/hooks/use-toast";
import { useNavigate } from "react-router-dom";

interface ApprovalInvoice {
  id: string;
  invoice_number: string;
  customer_name: string;
  total_amount: number;
  type: string;
  updated_at: string;
}

const InvoiceApproval = () => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [invoices, setInvoices] = useState<ApprovalInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [rejectTarget, setRejectTarget] = useState<ApprovalInvoice | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);

  const fetchPending = async () => {
    setLoading(true);
    try {
      const { data } = await axios.get("/api/invoices");
      const pending = (Array.isArray(data) ? data : []).filter(
        (inv: any) => inv.approval_status === "pending"
      );
      setInvoices(pending);
    } catch (error) {
      console.error("Failed to load invoice approvals:", error);
      toast({ title: "Error", description: "Failed to load pending invoices", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPending();
  }, []);

  const handleApprove = async (invoice: ApprovalInvoice) => {
    setProcessingId(invoice.id);
    try {
      await axios.post(`/api/invoices/${invoice.id}/approve`);
      toast({ title: "Approved", description: `${invoice.invoice_number} approved` });
      setInvoices((prev) => prev.filter((i) => i.id !== invoice.id));
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.response?.data?.message || "Failed to approve",
        variant: "destructive",
      });
    } finally {
      setProcessingId(null);
    }
  };

  const openReject = (invoice: ApprovalInvoice) => {
    setRejectTarget(invoice);
    setRejectReason("");
  };

  const handleReject = async () => {
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      toast({ title: "Reason required", description: "Enter a reason for rejecting this invoice.", variant: "destructive" });
      return;
    }
    setProcessingId(rejectTarget.id);
    try {
      await axios.post(`/api/invoices/${rejectTarget.id}/reject`, { reason: rejectReason.trim() });
      toast({ title: "Rejected", description: `${rejectTarget.invoice_number} rejected` });
      setInvoices((prev) => prev.filter((i) => i.id !== rejectTarget.id));
      setRejectTarget(null);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.response?.data?.message || "Failed to reject",
        variant: "destructive",
      });
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <Layout>
      <div className="p-4 sm:p-6 lg:p-8 space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Invoice Approval</h1>
          <p className="text-muted-foreground mt-2">Review and approve invoices submitted for approval</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card>
            <CardContent className="p-4 flex items-center gap-3">
              <Clock className="h-8 w-8 text-amber-500" />
              <div>
                <div className="text-2xl font-bold">{invoices.length}</div>
                <div className="text-xs text-muted-foreground">Pending Approval</div>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Pending Invoices</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice No</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                      {loading ? "Loading..." : "No invoices are waiting for approval."}
                    </TableCell>
                  </TableRow>
                ) : (
                  invoices.map((invoice) => (
                    <TableRow key={invoice.id}>
                      <TableCell className="font-mono">{invoice.invoice_number}</TableCell>
                      <TableCell>{invoice.customer_name}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{invoice.type === "proforma" ? "Proforma" : "Invoice"}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        ₹{Number(invoice.total_amount ?? 0).toLocaleString("en-IN")}
                      </TableCell>
                      <TableCell>
                        {invoice.updated_at ? new Date(invoice.updated_at).toLocaleDateString("en-IN") : "—"}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            title="View"
                            onClick={() => navigate("/accounting/invoices")}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Approve"
                            disabled={processingId === invoice.id}
                            onClick={() => handleApprove(invoice)}
                          >
                            <CheckCircle2 className="h-4 w-4 text-green-600" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Reject"
                            disabled={processingId === invoice.id}
                            onClick={() => openReject(invoice)}
                          >
                            <XCircle className="h-4 w-4 text-destructive" />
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

      <Dialog open={!!rejectTarget} onOpenChange={(open) => !open && setRejectTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject {rejectTarget?.invoice_number}</DialogTitle>
            <DialogDescription>Provide a reason so the invoice can be corrected and resubmitted.</DialogDescription>
          </DialogHeader>
          <Textarea
            placeholder="e.g. Missing PO reference, incorrect tax rate..."
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            rows={4}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={processingId === rejectTarget?.id} onClick={handleReject}>
              Reject Invoice
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Layout>
  );
};

export default InvoiceApproval;
