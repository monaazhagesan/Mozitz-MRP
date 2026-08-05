import { useEffect, useState } from "react";
import axios from "axios";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Receipt, Loader2, AlertCircle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface BillableItem {
  po_line_id: string;
  item_code: string;
  description: string;
  uom: string;
  unit_price: number;
  ordered_qty: number;
  received_qty: number;
  billed_qty: number;
  available_qty: number;
}

interface CreateBillDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  po: { id: string; po_number: string; currency?: string; currencySymbol?: string } | null;
  onCreated: (bill: any) => void;
}

export default function CreateBillDialog({ open, onOpenChange, po, onCreated }: CreateBillDialogProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [items, setItems] = useState<BillableItem[]>([]);
  const [allowWithoutGrn, setAllowWithoutGrn] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [billDate, setBillDate] = useState(new Date().toISOString().split("T")[0]);
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (open && po) {
      fetchBillableItems();
    }
  }, [open, po]);

  const fetchBillableItems = async () => {
    if (!po) return;
    setLoading(true);
    setErrors([]);
    try {
      const res = await axios.get(`/api/purchase-orders/${po.id}/billable-items`);
      const fetchedItems: BillableItem[] = res.data?.items || [];
      setItems(fetchedItems);
      setAllowWithoutGrn(!!res.data?.allow_billing_without_grn);
      // Default each row's Bill Qty to the full available amount.
      const initial: Record<string, string> = {};
      fetchedItems.forEach((item) => {
        initial[item.po_line_id] = item.available_qty > 0 ? String(item.available_qty) : "";
      });
      setQuantities(initial);
      setBillDate(new Date().toISOString().split("T")[0]);
      setDueDate("");
      setNotes("");
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to load billable items",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const updateQuantity = (item: BillableItem, value: string) => {
    const numeric = Number(value);
    if (value !== "" && (Number.isNaN(numeric) || numeric < 0)) return;
    // Cap client-side at the available quantity — the backend enforces the
    // same ceiling authoritatively, this is just to avoid a round trip for
    // the common case of overtyping.
    if (numeric > item.available_qty) {
      setQuantities((prev) => ({ ...prev, [item.po_line_id]: String(item.available_qty) }));
      return;
    }
    setQuantities((prev) => ({ ...prev, [item.po_line_id]: value }));
  };

  const handleSubmit = async () => {
    if (!po) return;
    setErrors([]);

    const selectedItems = items
      .map((item) => ({ item, qty: Number(quantities[item.po_line_id] || 0) }))
      .filter(({ qty }) => qty > 0)
      .map(({ item, qty }) => ({ po_line_id: item.po_line_id, quantity: qty }));

    if (selectedItems.length === 0) {
      toast({
        title: "Nothing to bill",
        description: "Enter a quantity for at least one item.",
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);
    try {
      const response = await axios.post("/api/bills", {
        po_id: po.id,
        bill_date: billDate,
        due_date: dueDate || null,
        notes: notes || null,
        items: selectedItems,
      });

      toast({
        title: "Bill Created",
        description: `${response.data.bill_number} has been created from ${po.po_number}.`,
      });
      onCreated(response.data);
      onOpenChange(false);
    } catch (error: any) {
      if (error.response?.status === 422 && error.response.data?.errors) {
        setErrors(error.response.data.errors);
      } else {
        toast({
          title: "Error Creating Bill",
          description: error.response?.data?.message || error.message,
          variant: "destructive",
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const anyAvailable = items.some((i) => i.available_qty > 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Receipt className="h-5 w-5 text-primary" />
            Create Vendor Bill
          </DialogTitle>
          <DialogDescription>
            {po?.po_number} — bill quantity is capped at what's{" "}
            {allowWithoutGrn ? "ordered" : "been received via GRN"} but not yet billed.
          </DialogDescription>
        </DialogHeader>

        {errors.length > 0 && (
          <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 space-y-1">
            <div className="flex items-center gap-2 text-sm font-medium text-destructive">
              <AlertCircle className="h-4 w-4" />
              Requested quantity exceeds what can be billed
            </div>
            <ul className="text-xs text-destructive list-disc pl-5 space-y-0.5">
              {errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="border rounded-lg overflow-hidden">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead className="text-right">Available</TableHead>
                <TableHead className="text-right w-32">Bill Qty</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                    Loading billable items...
                  </TableCell>
                </TableRow>
              ) : items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                    This purchase order has no line items.
                  </TableCell>
                </TableRow>
              ) : (
                items.map((item) => (
                  <TableRow key={item.po_line_id} className={item.available_qty <= 0 ? "opacity-50" : ""}>
                    <TableCell>
                      <div className="font-medium">{item.item_code}</div>
                      <div className="text-xs text-muted-foreground">{item.description}</div>
                      {item.available_qty <= 0 && (
                        <Badge variant="secondary" className="mt-1 text-[10px]">
                          {item.billed_qty >= item.received_qty && item.received_qty > 0
                            ? "Fully billed"
                            : "Nothing received yet"}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">{po?.currencySymbol || '₹'}{Number(item.unit_price).toFixed(2)}</TableCell>
                    <TableCell className="text-right">
                      {item.available_qty} {item.uom}
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        min={0}
                        max={item.available_qty}
                        step="0.01"
                        value={quantities[item.po_line_id] ?? ""}
                        onChange={(e) => updateQuantity(item, e.target.value)}
                        disabled={item.available_qty <= 0}
                        className="h-8 text-right"
                      />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {!loading && items.length > 0 && !anyAvailable && (
          <p className="text-sm text-muted-foreground text-center">
            Nothing is currently billable on this PO — every line is either fully billed or hasn't been received yet.
          </p>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Bill Date</Label>
            <Input type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Due Date</Label>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">Notes</Label>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional notes" />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={submitting || loading || !anyAvailable}>
            {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Create Bill
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
