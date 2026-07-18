import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { Printer } from "lucide-react";

interface GRNSearchResultsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grns: any[];
  onOpen?: (grn: any) => void;
  onPrint?: (grn: any) => void;
  onPrintAll?: (grns: any[]) => void;
}

const qcStatusBadge = (status: string) => {
  const variants: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
    Accepted: "default",
    Rejected: "destructive",
    "Partially Accepted": "outline",
    Pending: "secondary",
  };
  return <Badge variant={variants[status] || "secondary"}>{status || "Pending"}</Badge>;
};

export function GRNSearchResultsDialog({
  open,
  onOpenChange,
  grns,
  onOpen,
  onPrint,
  onPrintAll,
}: GRNSearchResultsDialogProps) {
  const [selectedGrnId, setSelectedGrnId] = useState<string | null>(null);

  const handleRowClick = (grnId: string) => {
    setSelectedGrnId(grnId);
  };

  const handleDoubleClick = (grn: any) => {
    onOpen?.(grn);
  };

  const selectedGrn = grns.find((grn) => grn.id === selectedGrnId);

  const formatDate = (dateString: string) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString();
  };

  const handlePrintAll = () => {
    if (grns.length === 0) return;

    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    const generateGRNHtml = (grn: any) => {
      const acceptedItems = grn.grn_items?.filter(
        (item: any) => Number(item.accepted_quantity) > 0
      ) || [];

      const totalAmount = acceptedItems.reduce(
        (sum: number, item: any) => sum + (Number(item.accepted_quantity) * Number(item.unit_price)),
        0
      );

      return `
        <div class="grn-page">
          <div class="header">
            <h1>YOUR COMPANY NAME</h1>
            <h2>GOODS RECEIPT NOTE</h2>
          </div>

          <div class="info-grid">
            <div class="info-left">
              <div class="info-row">
                <span class="info-label">Vendor</span>
                <span class="info-value">${grn.vendor || ""}</span>
              </div>
              <div class="info-row">
                <span class="info-label">PO Number</span>
                <span class="info-value">${grn.po_number || ""}</span>
              </div>
            </div>
            <div class="info-right">
              <div class="info-row">
                <span class="info-label">GRN/Receipt No</span>
                <span class="info-value">${grn.grn_number || ""}</span>
              </div>
              <div class="info-row">
                <span class="info-label">GRN/Receipt Date</span>
                <span class="info-value">${grn.receipt_date ? format(new Date(grn.receipt_date), "dd-MMM-yy").toUpperCase() : ""}</span>
              </div>
              <div class="info-row">
                <span class="info-label">Creation Date</span>
                <span class="info-value">${grn.created_at ? format(new Date(grn.created_at), "dd-MMM-yy").toUpperCase() : ""}</span>
              </div>
            </div>
          </div>

          <table class="items-table">
            <thead>
              <tr>
                <th>LPO No.</th>
                <th>Item Description</th>
                <th class="right">Qty</th>
                <th>Unit</th>
                <th class="right">Rate</th>
                <th class="right">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${acceptedItems.map((item: any) => `
                <tr>
                  <td>${grn.po_number || ""}</td>
                  <td>${item.item_code} - ${item.description || ""}</td>
                  <td class="right">${Number(item.accepted_quantity).toFixed(0)}</td>
                  <td>Each</td>
                  <td class="right">${Number(item.unit_price).toFixed(2)}</td>
                  <td class="right">${(Number(item.accepted_quantity) * Number(item.unit_price)).toFixed(2)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>

          <div class="total-row">
            <span class="total-label">Total GRN Amount</span>
            <span>${totalAmount.toFixed(2)}</span>
          </div>

          <div class="signature-section">
            <div class="signature-line">Approved by</div>
          </div>
        </div>
      `;
    };

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>GRN Receipts - All</title>
          <style>
            * {
              margin: 0;
              padding: 0;
              box-sizing: border-box;
            }
            body {
              font-family: 'Courier New', monospace;
              padding: 20px;
              font-size: 12px;
              line-height: 1.4;
            }
            .grn-page {
              page-break-after: always;
              margin-bottom: 40px;
            }
            .grn-page:last-child {
              page-break-after: auto;
            }
            .header {
              text-align: center;
              margin-bottom: 20px;
            }
            .header h1 {
              font-size: 14px;
              font-weight: bold;
              margin-bottom: 5px;
            }
            .header h2 {
              font-size: 13px;
              font-weight: bold;
              margin-bottom: 15px;
            }
            .info-grid {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 0;
              margin-bottom: 20px;
            }
            .info-left, .info-right {
              padding: 2px 0;
            }
            .info-row {
              display: flex;
              margin-bottom: 2px;
            }
            .info-label {
              min-width: 140px;
            }
            .info-value {
              font-weight: normal;
            }
            .items-table {
              width: 100%;
              border-collapse: collapse;
              margin-bottom: 15px;
            }
            .items-table th,
            .items-table td {
              border-top: 1px dashed #000;
              border-bottom: 1px dashed #000;
              padding: 5px 8px;
              text-align: left;
            }
            .items-table th {
              font-weight: bold;
              background: transparent;
            }
            .items-table td.right,
            .items-table th.right {
              text-align: right;
            }
            .total-row {
              border-top: 1px dashed #000;
              padding: 10px 8px;
              text-align: right;
              font-weight: bold;
            }
            .total-label {
              display: inline-block;
              min-width: 120px;
              text-align: right;
              margin-right: 20px;
            }
            .signature-section {
              margin-top: 60px;
              text-align: center;
            }
            .signature-line {
              border-top: 1px solid #000;
              width: 200px;
              margin: 0 auto;
              padding-top: 5px;
            }
            @media print {
              body {
                padding: 10px;
              }
            }
          </style>
        </head>
        <body>
          ${grns.map(grn => generateGRNHtml(grn)).join("")}
        </body>
      </html>
    `);

    printWindow.document.close();
    printWindow.focus();

    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 250);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Goods Receipt Notes — Search Results</DialogTitle>
          <DialogDescription>
            {grns.length} record{grns.length === 1 ? "" : "s"} found. Select a row, then Open or Print.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-auto border rounded-lg">
          <Table>
            <TableHeader className="sticky top-0 bg-muted/40">
              <TableRow>
                <TableHead className="text-xs">GRN Number</TableHead>
                <TableHead className="text-xs">Receipt Date</TableHead>
                <TableHead className="text-xs">PO Number</TableHead>
                <TableHead className="text-xs">Vendor</TableHead>
                <TableHead className="text-xs">QC Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {grns.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                    No GRNs found matching your criteria.
                  </TableCell>
                </TableRow>
              ) : (
                grns.map((grn) => (
                  <TableRow
                    key={grn.id}
                    onClick={() => handleRowClick(grn.id)}
                    onDoubleClick={() => handleDoubleClick(grn)}
                    className={cn(
                      "cursor-pointer",
                      selectedGrnId === grn.id && "bg-accent"
                    )}
                  >
                    <TableCell className="font-medium">{grn.grn_number || ""}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{formatDate(grn.receipt_date)}</TableCell>
                    <TableCell className="text-sm">{grn.po_number || ""}</TableCell>
                    <TableCell className="text-sm">{grn.vendor || ""}</TableCell>
                    <TableCell>{qcStatusBadge(grn.qc_status)}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={handlePrintAll}
            disabled={grns.length === 0}
          >
            <Printer className="h-4 w-4 mr-2" />
            Print All
          </Button>
          <Button
            variant="outline"
            onClick={() => selectedGrn && onPrint?.(selectedGrn)}
            disabled={!selectedGrn}
          >
            <Printer className="h-4 w-4 mr-2" />
            Print
          </Button>
          <Button
            onClick={() => selectedGrn && onOpen?.(selectedGrn)}
            disabled={!selectedGrn}
          >
            Open
          </Button>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
