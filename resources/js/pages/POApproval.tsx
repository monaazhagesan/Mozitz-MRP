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

interface PODocument {
  id: string;
  file_name: string;
  file_path: string;
}

const POApproval = () => {
  const [pendingPOs, setPendingPOs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
     poId: number | null;
    poNumber: string;
    action: "Awaiting to Send" | "Cancel";
  }>({ open: false,  poId: null, poNumber: "", action: "Awaiting to Send" });
  const { toast } = useToast();

  // View dialog state
  const [viewOpen, setViewOpen] = useState(false);
  const [viewLoading, setViewLoading] = useState(false);
  const [viewingPO, setViewingPO] = useState<any | null>(null);
  const [viewLines, setViewLines] = useState<any[]>([]);
  const [viewDocuments, setViewDocuments] = useState<PODocument[]>([]);

 useEffect(() => {
  // Use the outer fetchPendingPOs (the one that sets state)
  fetchPendingPOs(); // initial fetch
  const intervalId = setInterval(fetchPendingPOs, 50000); // poll every 5 sec
  return () => clearInterval(intervalId);
}, []);

 const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? '-' : d.toISOString().split('T')[0];
  };

 const fetchPendingPOs = async () => {
  try {
    setLoading(true);

     console.log("Fetching pending POs...");

    // Fetch pending purchase orders with related items
    const response = await axios.get('/api/purchase-orders', {
      params: {
        status: 'Awaiting Approval',
      },
    });

    const data = response.data;

    console.log("Raw POs from API:", data);

  const formattedPOs = data?.map((po: any) => {
  const totalAmount =
    po.lines?.length
      ? po.lines.reduce((sum: number, line: any) => sum + Number(line.total || 0), 0)
      : Number(po.total || 0); // fallback if lines are empty

  return {
    id: po.id,
    poNumber: po.po_number,
    vendor: po.vendor,
    date: po.expected_date,
    amount: `$${totalAmount.toFixed(2)}`,  // make sure this is defined
    status: po.status,
    items: po.lines?.length || po.line_items_count || 0,
    deliveryDate: po.promised_date
      ? new Date(po.expected_date).toISOString().split("T")[0]
      : "-",
  };
}) || [];
    setPendingPOs(formattedPOs);
  } catch (error: any) {
    toast({
      title: 'Error Fetching POs',
      description: error.message,
      variant: 'destructive',
    });
  } finally {
    setLoading(false);
  }
};

  const openConfirmDialog = (poId: number,poNumber: string, action: "Awaiting to Send" | "Cancel") => {
    setConfirmDialog({ open: true, poId, poNumber, action });
  };

  const handleConfirmAction = async () => {
  const { poId, poNumber, action } = confirmDialog;

  // Close the confirmation dialog
  setConfirmDialog({ open: false,  poId: null, poNumber: "", action: "Awaiting to Send" });

  try {
    // Make an API call to update the PO status
    await axios.patch(`/api/purchase-orders/${poId}/status`, {

      status: action,
    });

    // Map action to user-friendly messages
    const statusMessages: Record<string, string> = {
      "Awaiting to Send": "approved — awaiting send",
      Cancel: "rejected",
    };

    toast({
      title: "Status Updated",
      description: `PO ${poNumber} has been ${statusMessages[action] || 'updated'}`,
    });

    // Close the detail view too, if it was open for this PO.
    setViewOpen(false);

    // Refresh the pending POs
    fetchPendingPOs();
  } catch (error: any) {
    toast({
      title: "Error Updating Status",
      description: error.message,
      variant: "destructive",
    });
  }
};

  const getStatusBadge = (status: string) => {
    const variants: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
      "Awaiting Approval": "outline",
      "Approved": "default",
      "Cancel": "destructive",
    };
    return <Badge variant={variants[status] || "secondary"}>{status}</Badge>;
  };

  const openView = async (po: any) => {
    setViewOpen(true);
    setViewLoading(true);
    setViewingPO(null);
    setViewLines([]);
    setViewDocuments([]);

    try {
      const [poRes, linesRes, docsRes] = await Promise.all([
        axios.get("/api/purchase-orders", { params: { po_number: po.poNumber } }),
        axios.get("/api/purchase-order-lines", { params: { po_id: po.id } }),
        axios.get("/api/purchase-order-documents", { params: { po_id: po.id } }),
      ]);

      const data = poRes.data;
      const fullPO = Array.isArray(data) ? data[0] : data;
      setViewingPO(fullPO || po);
      setViewLines(Array.isArray(linesRes.data) ? linesRes.data : []);
      setViewDocuments(Array.isArray(docsRes.data) ? docsRes.data : []);
    } catch (error: any) {
      toast({
        title: "Error loading purchase order",
        description: error.response?.data?.message || error.message,
        variant: "destructive",
      });
    } finally {
      setViewLoading(false);
    }
  };

  const documentUrl = (doc: PODocument, download = false) =>
    `/api/purchase-order-documents/${doc.id}/download${download ? "?download=1" : ""}`;

  return (
    <Layout>
      <div className="p-8">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-foreground">PO Approval</h1>
            <p className="text-muted-foreground mt-2">Review and approve pending purchase orders</p>
          </div>
          <Button
            variant="outline"
            onClick={fetchPendingPOs}
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Purchase Orders Awaiting Approval</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>PO Number</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>PO Date</TableHead>
                  <TableHead>Delivery Date</TableHead>
                  <TableHead>Items</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                      Loading pending purchase orders...
                    </TableCell>
                  </TableRow>
                ) : pendingPOs.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                      No purchase orders pending approval.
                    </TableCell>
                  </TableRow>
                ) : (
                  pendingPOs.map((po) => (
                    <TableRow key={po.poNumber}>
                      <TableCell className="font-medium">{po.poNumber}</TableCell>
                      <TableCell>{po.vendor}</TableCell>
                      <TableCell>{po.date}</TableCell>
                      <TableCell>{po.deliveryDate}</TableCell>
                      <TableCell>{po.items}</TableCell>
                      <TableCell>{po.amount}</TableCell>
                      <TableCell>{getStatusBadge(po.status)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex gap-2 justify-end">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openView(po)}
                          >
                            <Eye className="h-4 w-4 mr-1" />
                            View
                          </Button>
                          <Button
                            variant="default"
                            size="sm"
                            onClick={() => openConfirmDialog(po.id, po.poNumber, "Awaiting to Send")}
                          >
                            <CheckCircle className="h-4 w-4 mr-1" />
                            Approve
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => openConfirmDialog(po.id, po.poNumber, "Cancel")}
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

      {/* View Purchase Order Dialog */}
      <Dialog open={viewOpen} onOpenChange={setViewOpen}>
        <DialogContent className="max-w-4xl w-[95vw] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-2xl">
              {viewingPO?.po_number || "Purchase Order"}
            </DialogTitle>
            <DialogDescription>
              {viewingPO?.vendor} — review the full order before approving or rejecting.
            </DialogDescription>
          </DialogHeader>

          {viewLoading ? (
            <div className="py-12 text-center text-sm text-muted-foreground">Loading purchase order…</div>
          ) : viewingPO ? (
            <div className="space-y-6">
              <Card>
                <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6">
                  <div>
                    <p className="text-sm text-muted-foreground">Vendor</p>
                    <p className="font-medium">{viewingPO.vendor || "—"}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Status</p>
                    <div className="mt-0.5">{getStatusBadge(viewingPO.status)}</div>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Expected Date</p>
                    <p className="font-medium">{formatDate(viewingPO.expected_date)}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Total</p>
                    <p className="font-medium">{viewingPO.currency || "INR"} {Number(viewingPO.total || 0).toFixed(2)}</p>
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
                        <TableHead className="text-right">Price</TableHead>
                        <TableHead className="text-right">Tax</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {viewLines.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center text-sm text-muted-foreground py-6">
                            No line items on this purchase order.
                          </TableCell>
                        </TableRow>
                      ) : (
                        viewLines.map((line: any) => {
                          const amount = Number(line.amount || 0);
                          const total = Number(line.total || 0);
                          const tax = total - amount;
                          return (
                            <TableRow key={line.id}>
                              <TableCell>
                                <div className="font-medium">{line.item_code}</div>
                                <div className="text-xs text-muted-foreground">{line.description}</div>
                              </TableCell>
                              <TableCell className="text-right">{line.quantity} {line.uom}</TableCell>
                              <TableCell className="text-right">{Number(line.unit_price || 0).toFixed(2)}</TableCell>
                              <TableCell className="text-right">{tax.toFixed(2)}</TableCell>
                              <TableCell className="text-right font-medium">{total.toFixed(2)}</TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
                  <Paperclip className="h-4 w-4 text-muted-foreground" />
                  Attachments
                </h3>
                {viewDocuments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No documents attached to this purchase order.</p>
                ) : (
                  <div className="space-y-2">
                    {viewDocuments.map((doc) => (
                      <div key={doc.id} className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                        <span className="flex items-center gap-2 min-w-0 truncate">
                          <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                          <span className="truncate">{doc.file_name}</span>
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button variant="ghost" size="sm" className="h-7 hover:bg-blue-50 hover:text-blue-600" asChild>
                            <a href={documentUrl(doc)} target="_blank" rel="noopener noreferrer">View</a>
                          </Button>
                          <Button variant="ghost" size="sm" className="h-7 hover:bg-emerald-50 hover:text-emerald-600" asChild>
                            <a href={documentUrl(doc, true)}><Download className="h-3.5 w-3.5" /></a>
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-muted-foreground">Purchase order not found.</div>
          )}

          {viewingPO && viewingPO.status === "Awaiting Approval" && (
            <DialogFooter className="gap-2">
              <Button
                variant="destructive"
                onClick={() => openConfirmDialog(viewingPO.id, viewingPO.po_number, "Cancel")}
              >
                <XCircle className="h-4 w-4 mr-1" />
                Reject
              </Button>
              <Button onClick={() => openConfirmDialog(viewingPO.id, viewingPO.po_number, "Awaiting to Send")}>
                <CheckCircle className="h-4 w-4 mr-1" />
                Approve
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog */}
      <AlertDialog open={confirmDialog.open} onOpenChange={(open) => setConfirmDialog(prev => ({ ...prev, open }))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmDialog.action === "Awaiting to Send" ? "Approve Purchase Order" : "Reject Purchase Order"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDialog.action === "Awaiting to Send"
                ? `Are you sure you want to approve PO ${confirmDialog.poNumber}? It will move to "Awaiting to Send".`
                : `Are you sure you want to reject PO ${confirmDialog.poNumber}? This action cannot be undone.`
              }
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>No, go back</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmAction}
              className={confirmDialog.action === "Cancel" ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : ""}
            >
              {confirmDialog.action === "Awaiting to Send" ? "Yes, approve" : "Yes, reject PO"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
};

export default POApproval;
