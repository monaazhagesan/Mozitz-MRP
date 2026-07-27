import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, FileText, Printer, Receipt } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface DeliveryChallanItem {
  item_code?: string;
  item_name?: string;
  ordered_quantity?: number;
  packed_quantity?: number;
  uom?: string;
}

interface DeliveryChallan {
  id: number;
  dc_number: string;
  order_package_id: number;
  order_number: string;
  customer_name: string;
  dc_date: string;
  carrier?: string;
  transporter_name?: string;
  vehicle_no?: string;
  items: DeliveryChallanItem[];
  invoice_number?: string | null;
}

interface EligiblePackage {
  id: string;
  order_number: string;
  customer_name: string;
  package_slip: string;
  status: string;
}

const DeliveryChallanTab = () => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [challans, setChallans] = useState<DeliveryChallan[]>([]);
  const [loading, setLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [eligiblePackages, setEligiblePackages] = useState<EligiblePackage[]>([]);
  const [selectedPackageId, setSelectedPackageId] = useState<string>("");
  const [generating, setGenerating] = useState(false);
  const [creatingInvoiceFor, setCreatingInvoiceFor] = useState<number | null>(null);

  const fetchChallans = async () => {
    setLoading(true);
    try {
      const res = await axios.get("/api/delivery-challans");
      setChallans(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error("Failed to fetch delivery challans:", err);
      setChallans([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchChallans();
  }, []);

  const dcPackageIds = useMemo(
    () => new Set(challans.map((dc) => String(dc.order_package_id))),
    [challans]
  );

  const openCreateDialog = async () => {
    try {
      const res = await axios.get("/api/order-packages");
      const packages: EligiblePackage[] = (res.data?.data || []).filter(
        (pkg: EligiblePackage) =>
          ["shipped", "delivered"].includes(pkg.status) && !dcPackageIds.has(String(pkg.id))
      );
      setEligiblePackages(packages);
      setSelectedPackageId("");
      setCreateOpen(true);
    } catch (err) {
      toast({
        title: "Error",
        description: "Failed to load shipped packages.",
        variant: "destructive",
      });
    }
  };

  const handleGenerate = async () => {
    if (!selectedPackageId) return;
    setGenerating(true);
    try {
      await axios.post("/api/delivery-challans", { order_package_id: selectedPackageId });
      toast({ title: "Delivery Challan generated" });
      setCreateOpen(false);
      await fetchChallans();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.response?.data?.message || "Failed to generate Delivery Challan",
        variant: "destructive",
      });
    } finally {
      setGenerating(false);
    }
  };

  const printPDF = async (dcNumber: string) => {
    try {
      const response = await axios.post("/api/generate-delivery-challan-pdf", { dcNumber });
      const printWindow = window.open("", "_blank");
      if (printWindow) {
        printWindow.document.write(response.data.html);
        printWindow.document.close();
        printWindow.focus();
        setTimeout(() => printWindow.print(), 500);
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to generate Delivery Challan PDF.",
        variant: "destructive",
      });
    }
  };

  // Fetches everything the Create Invoice form needs (customer billing
  // details + item rates joined in from the linked Sales Order) and
  // opens the Invoices page with that dialog pre-filled for review — see
  // resources/js/pages/Invoices.tsx's prefillInvoice effect. The invoice
  // isn't actually created here; it only becomes linked (and this DC's
  // action flips to "View Invoice") once the user reviews and saves it.
  const handleCreateInvoice = async (dc: DeliveryChallan) => {
    setCreatingInvoiceFor(dc.id);
    try {
      const res = await axios.get(`/api/delivery-challans/${dc.id}/invoice-data`);
      navigate("/accounting/invoices", {
        state: { prefillInvoice: res.data, deliveryChallanId: dc.id },
      });
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.response?.data?.message || "Failed to load invoice data from this Delivery Challan",
        variant: "destructive",
      });
    } finally {
      setCreatingInvoiceFor(null);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Delivery Challans</CardTitle>
        <Button size="sm" onClick={openCreateDialog}>
          <Plus className="h-4 w-4 mr-1" /> Create Delivery Challan
        </Button>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>DC Number</TableHead>
              <TableHead>Order #</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Carrier</TableHead>
              <TableHead>Items</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                  Loading delivery challans...
                </TableCell>
              </TableRow>
            ) : challans.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                  No delivery challans yet. Generate one from a shipped package.
                </TableCell>
              </TableRow>
            ) : (
              challans.map((dc) => (
                <TableRow key={dc.id}>
                  <TableCell className="font-medium">{dc.dc_number}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{dc.order_number}</Badge>
                  </TableCell>
                  <TableCell>{dc.customer_name}</TableCell>
                  <TableCell>{dc.dc_date?.split("T")[0]}</TableCell>
                  <TableCell>{dc.carrier || "—"}</TableCell>
                  <TableCell>{dc.items?.length ?? 0}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Print / View PDF"
                        onClick={() => printPDF(dc.dc_number)}
                      >
                        <Printer className="h-4 w-4" />
                      </Button>
                      {dc.invoice_number ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="gap-1 text-xs"
                          title={`View Invoice ${dc.invoice_number}`}
                          onClick={() => navigate("/accounting/invoices")}
                        >
                          <Receipt className="h-4 w-4" />
                          View Invoice
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="gap-1 text-xs"
                          disabled={creatingInvoiceFor === dc.id}
                          onClick={() => handleCreateInvoice(dc)}
                        >
                          <Receipt className="h-4 w-4" />
                          {creatingInvoiceFor === dc.id ? "Loading..." : "Create Invoice"}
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

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Delivery Challan</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <p className="text-sm text-muted-foreground">
              Pick a shipped package to generate its Delivery Challan. This will deduct the
              delivered quantities from inventory stock.
            </p>
            <Select value={selectedPackageId} onValueChange={setSelectedPackageId}>
              <SelectTrigger>
                <SelectValue placeholder="Select a shipped package" />
              </SelectTrigger>
              <SelectContent>
                {eligiblePackages.length === 0 ? (
                  <div className="px-2 py-4 text-sm text-muted-foreground text-center">
                    No shipped packages without a Delivery Challan.
                  </div>
                ) : (
                  eligiblePackages.map((pkg) => (
                    <SelectItem key={pkg.id} value={String(pkg.id)}>
                      {pkg.package_slip} — {pkg.order_number} ({pkg.customer_name})
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!selectedPackageId || generating} onClick={handleGenerate}>
              <FileText className="h-4 w-4 mr-1" />
              {generating ? "Generating..." : "Generate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
};

export default DeliveryChallanTab;
