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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Search } from "lucide-react";
import { GRNSearchResultsDialog } from "./GRNSearchResultsDialog";
import axios from "axios";


interface FindGRNDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vendors: string[];
  onViewGRN?: (grn: any) => void;
  onPrintGRN?: (grn: any) => void;
}

export interface GRNFilters {
  grnFrom: string;
  grnTo: string;
  dateFrom: string;
  dateTo: string;
  supplier: string;
  poNumber: string;
}

const initialFilters: GRNFilters = {
  grnFrom: "",
  grnTo: "",
  dateFrom: "",
  dateTo: "",
  supplier: "",
  poNumber: "",
};

export function FindGRNDialog({ open, onOpenChange, vendors, onViewGRN, onPrintGRN }: FindGRNDialogProps) {
  const [filters, setFilters] = useState<GRNFilters>(initialFilters);
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [resultsOpen, setResultsOpen] = useState(false);

  const handleClear = () => {
    setFilters(initialFilters);
  };

 const handleFind = async () => {
  setIsSearching(true);

  try {

    const params: any = {};

    // Apply filters
    if (filters.grnFrom) {
      params.grnFrom = filters.grnFrom;
    }

    if (filters.grnTo) {
      params.grnTo = filters.grnTo;
    }

    if (filters.dateFrom) {
      params.dateFrom = filters.dateFrom;
    }

    if (filters.dateTo) {
      params.dateTo = filters.dateTo;
    }

    if (filters.supplier) {
      params.supplier = filters.supplier;
    }

    if (filters.poNumber) {
      params.poNumber = filters.poNumber;
    }

    const response = await axios.get("/api/grn", {
      params
    });

    const data = response.data;

    setSearchResults(data || []);
    setResultsOpen(true);
    onOpenChange(false);

  } catch (error: any) {
    console.error("Search error:", error);
  } finally {
    setIsSearching(false);
  }
};

  const updateFilter = (key: keyof GRNFilters, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };

  const handleOpenGRN = (grn: any) => {
    setResultsOpen(false);
    onViewGRN?.(grn);
  };

  const handlePrintGRN = (grn: any) => {
    onPrintGRN?.(grn);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Search className="h-5 w-5 text-primary" />
              Find Goods Receipt Notes
            </DialogTitle>
            <DialogDescription>
              Search existing GRNs by number, date, supplier, or purchase order.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* GRN Range */}
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">GRN Number Range</Label>
              <div className="flex items-center gap-2">
                <Input
                  value={filters.grnFrom}
                  onChange={(e) => updateFilter("grnFrom", e.target.value)}
                  placeholder="From"
                />
                <span className="text-muted-foreground text-sm">–</span>
                <Input
                  value={filters.grnTo}
                  onChange={(e) => updateFilter("grnTo", e.target.value)}
                  placeholder="To"
                />
              </div>
            </div>

            {/* Date Range */}
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Receipt Date Range</Label>
              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  value={filters.dateFrom}
                  onChange={(e) => updateFilter("dateFrom", e.target.value)}
                />
                <span className="text-muted-foreground text-sm">–</span>
                <Input
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) => updateFilter("dateTo", e.target.value)}
                />
              </div>
            </div>

            {/* Supplier */}
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Supplier</Label>
              <Select value={filters.supplier || "all"} onValueChange={(v) => updateFilter("supplier", v === "all" ? "" : v)}>
                <SelectTrigger>
                  <SelectValue placeholder="All Suppliers" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Suppliers</SelectItem>
                  {vendors.map((vendor) => (
                    <SelectItem key={vendor} value={vendor}>
                      {vendor}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* PO Number */}
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">PO Number</Label>
              <Input
                value={filters.poNumber}
                onChange={(e) => updateFilter("poNumber", e.target.value)}
                placeholder="Enter PO Number"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={handleClear}>
              Clear
            </Button>
            <Button onClick={handleFind} disabled={isSearching}>
              <Search className="h-4 w-4 mr-2" />
              {isSearching ? "Searching..." : "Find"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <GRNSearchResultsDialog
        open={resultsOpen}
        onOpenChange={setResultsOpen}
        grns={searchResults}
        onOpen={handleOpenGRN}
        onPrint={handlePrintGRN}
      />
    </>
  );
}
