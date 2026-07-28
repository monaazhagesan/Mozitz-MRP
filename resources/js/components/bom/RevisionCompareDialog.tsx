import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowRight, Plus, Minus, Equal } from "lucide-react";
import axios from "axios";

interface RevisionCompareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  revisions: any[];
  itemCode: string;
}

const RevisionCompareDialog = ({ open, onOpenChange, revisions, itemCode }: RevisionCompareDialogProps) => {
  const [leftRevisionId, setLeftRevisionId] = useState<string>("");
  const [rightRevisionId, setRightRevisionId] = useState<string>("");
  const [leftBOM, setLeftBOM] = useState<any>(null);
  const [rightBOM, setRightBOM] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  // Auto-select the two most recent revisions when dialog opens
  useEffect(() => {
    if (open && revisions.length >= 2) {
      setLeftRevisionId(revisions[1]?.id || "");
      setRightRevisionId(revisions[0]?.id || "");
    }
  }, [open, revisions]);

  // Fetch BOM data when revisions are selected
 useEffect(() => {
  // Laravel serializes decimal columns as strings (e.g. "20000.00") — coerce
  // every numeric field once here so both the diff logic and .toFixed()
  // calls downstream always see real numbers, not strings.
  const normalizeBom = (data: any) => ({
    ...data,
    components: (data.components ?? []).map((c: any) => ({
      ...c,
      quantity: Number(c.quantity) || 0,
      unit_cost: Number(c.unit_cost) || 0,
    })),
    operations: (data.operations ?? []).map((o: any) => ({
      ...o,
      labor_cost: Number(o.labor_cost) || 0,
      machine_cost: Number(o.machine_cost) || 0,
      overhead_cost: Number(o.overhead_cost) || 0,
      setup_time: Number(o.setup_time) || 0,
      run_time: Number(o.run_time) || 0,
    })),
  });

  const fetchBOMData = async (id: string, setter: (data: any) => void) => {
    if (!id) return;

    try {
      const response = await axios.get(`/api/bom-headers/${id}?include=components,operations`);
      const data = response.data;
      if (data) {
        setter(normalizeBom(data));
      }
    } catch (error: any) {
      console.error("Failed to fetch BOM data:", error?.response?.data?.message || error.message);
    }
  };

  if (leftRevisionId) {
    fetchBOMData(leftRevisionId, setLeftBOM);
  }
  if (rightRevisionId) {
    fetchBOMData(rightRevisionId, setRightBOM);
  }
}, [leftRevisionId, rightRevisionId]);


  // Compare components and find differences
  const compareComponents = () => {
    if (!leftBOM?.components || !rightBOM?.components) return { added: [], removed: [], changed: [], unchanged: [] };

    const leftComps = leftBOM.components || [];
    const rightComps = rightBOM.components || [];

    const leftMap = new Map(leftComps.map((c: any) => [c.component, c]));
    const rightMap = new Map(rightComps.map((c: any) => [c.component, c]));

    const added: any[] = [];
    const removed: any[] = [];
    const changed: any[] = [];
    const unchanged: any[] = [];

    // Check for removed and changed items
    leftComps.forEach((leftComp: any) => {
      const rightComp = rightMap.get(leftComp.component) as any;
      if (!rightComp) {
        removed.push(leftComp);
      } else if (
        leftComp.quantity !== rightComp.quantity ||
        leftComp.unit_cost !== rightComp.unit_cost ||
        leftComp.uom !== rightComp.uom
      ) {
        changed.push({ left: leftComp, right: rightComp });
      } else {
        unchanged.push(leftComp);
      }
    });

    // Check for added items
    rightComps.forEach((rightComp: any) => {
      if (!leftMap.has(rightComp.component)) {
        added.push(rightComp);
      }
    });

    return { added, removed, changed, unchanged };
  };

  // Compare operations and find differences
  const compareOperations = () => {
    if (!leftBOM?.operations || !rightBOM?.operations) return { added: [], removed: [], changed: [], unchanged: [] };

    const leftOps = leftBOM.operations || [];
    const rightOps = rightBOM.operations || [];

    const leftMap = new Map(leftOps.map((o: any) => [o.operation_code, o]));
    const rightMap = new Map(rightOps.map((o: any) => [o.operation_code, o]));

    const added: any[] = [];
    const removed: any[] = [];
    const changed: any[] = [];
    const unchanged: any[] = [];

    leftOps.forEach((leftOp: any) => {
      const rightOp = rightMap.get(leftOp.operation_code) as any;
      if (!rightOp) {
        removed.push(leftOp);
      } else if (
        leftOp.labor_cost !== rightOp.labor_cost ||
        leftOp.machine_cost !== rightOp.machine_cost ||
        leftOp.overhead_cost !== rightOp.overhead_cost
      ) {
        changed.push({ left: leftOp, right: rightOp });
      } else {
        unchanged.push(leftOp);
      }
    });

    rightOps.forEach((rightOp: any) => {
      if (!leftMap.has(rightOp.operation_code)) {
        added.push(rightOp);
      }
    });

    return { added, removed, changed, unchanged };
  };

  const componentDiff = compareComponents();
  const operationDiff = compareOperations();

  const getRevisionLabel = (rev: any) => `Rev ${rev.revision} (${rev.status})`;

  // Flattens each diff bucket into one row per atomic change — an Add/Remove
  // is one row, but an Update produces one row per field that actually
  // changed (a component can have its Qty AND its UOM change at once), so
  // the log reads as a plain history of what changed rather than a wide
  // table repeating every field for every row regardless of relevance.
  type ChangeRow = { type: "Add" | "Remove" | "Update"; item: string; oldValue: string; newValue: string };

  const buildComponentChangeRows = (): ChangeRow[] => {
    const rows: ChangeRow[] = [];
    componentDiff.added.forEach((c: any) => {
      rows.push({ type: "Add", item: c.component, oldValue: "—", newValue: c.description || c.component });
    });
    componentDiff.removed.forEach((c: any) => {
      rows.push({ type: "Remove", item: c.component, oldValue: c.description || c.component, newValue: "—" });
    });
    componentDiff.changed.forEach(({ left, right }: any) => {
      if (left.quantity !== right.quantity) {
        rows.push({ type: "Update", item: `${left.component} — Qty`, oldValue: String(left.quantity), newValue: String(right.quantity) });
      }
      if (left.uom !== right.uom) {
        rows.push({ type: "Update", item: `${left.component} — UOM`, oldValue: left.uom, newValue: right.uom });
      }
      if (left.unit_cost !== right.unit_cost) {
        rows.push({
          type: "Update",
          item: `${left.component} — Cost`,
          oldValue: `$${(left.unit_cost || 0).toFixed(2)}`,
          newValue: `$${(right.unit_cost || 0).toFixed(2)}`,
        });
      }
    });
    return rows;
  };

  const buildOperationChangeRows = (): ChangeRow[] => {
    const rows: ChangeRow[] = [];
    operationDiff.added.forEach((op: any) => {
      rows.push({ type: "Add", item: op.operation_code, oldValue: "—", newValue: op.description || op.operation_code });
    });
    operationDiff.removed.forEach((op: any) => {
      rows.push({ type: "Remove", item: op.operation_code, oldValue: op.description || op.operation_code, newValue: "—" });
    });
    operationDiff.changed.forEach(({ left, right }: any) => {
      if (left.labor_cost !== right.labor_cost) {
        rows.push({
          type: "Update",
          item: `${left.operation_code} — Labor Cost`,
          oldValue: `$${(left.labor_cost || 0).toFixed(2)}`,
          newValue: `$${(right.labor_cost || 0).toFixed(2)}`,
        });
      }
      if (left.machine_cost !== right.machine_cost) {
        rows.push({
          type: "Update",
          item: `${left.operation_code} — Machine Cost`,
          oldValue: `$${(left.machine_cost || 0).toFixed(2)}`,
          newValue: `$${(right.machine_cost || 0).toFixed(2)}`,
        });
      }
      if (left.overhead_cost !== right.overhead_cost) {
        rows.push({
          type: "Update",
          item: `${left.operation_code} — Overhead Cost`,
          oldValue: `$${(left.overhead_cost || 0).toFixed(2)}`,
          newValue: `$${(right.overhead_cost || 0).toFixed(2)}`,
        });
      }
    });
    return rows;
  };

  const componentChangeRows = buildComponentChangeRows();
  const operationChangeRows = buildOperationChangeRows();

  const changeTypeBadgeClass = (type: ChangeRow["type"]) =>
    type === "Add" ? "bg-green-600" : type === "Remove" ? "bg-destructive" : "bg-amber-600";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Compare BOM Revisions</DialogTitle>
          <DialogDescription>
            Compare two revisions of {itemCode} side-by-side to see what changed
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Revision Selectors */}
          <div className="grid grid-cols-2 gap-8">
            <div className="space-y-2">
              <label className="text-sm font-medium">Left Revision (Older)</label>
              <Select value={leftRevisionId} onValueChange={setLeftRevisionId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select revision" />
                </SelectTrigger>
                <SelectContent>
                  {revisions.map((rev) => (
                    <SelectItem key={rev.id} value={rev.id} disabled={rev.id === rightRevisionId}>
                      Rev {rev.revision} - {rev.status}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Right Revision (Newer)</label>
              <Select value={rightRevisionId} onValueChange={setRightRevisionId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select revision" />
                </SelectTrigger>
                <SelectContent>
                  {revisions.map((rev) => (
                    <SelectItem key={rev.id} value={rev.id} disabled={rev.id === leftRevisionId}>
                      Rev {rev.revision} - {rev.status}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Summary Cards */}
          {leftBOM && rightBOM && (
            <div className="grid grid-cols-4 gap-4">
              <Card>
                <CardContent className="pt-4">
                  <div className="flex items-center gap-2">
                    <Plus className="h-4 w-4 text-green-600" />
                    <span className="text-sm text-muted-foreground">Added</span>
                  </div>
                  <p className="text-2xl font-bold text-green-600">
                    {componentDiff.added.length + operationDiff.added.length}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-4">
                  <div className="flex items-center gap-2">
                    <Minus className="h-4 w-4 text-red-600" />
                    <span className="text-sm text-muted-foreground">Removed</span>
                  </div>
                  <p className="text-2xl font-bold text-red-600">
                    {componentDiff.removed.length + operationDiff.removed.length}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-4">
                  <div className="flex items-center gap-2">
                    <ArrowRight className="h-4 w-4 text-amber-600" />
                    <span className="text-sm text-muted-foreground">Changed</span>
                  </div>
                  <p className="text-2xl font-bold text-amber-600">
                    {componentDiff.changed.length + operationDiff.changed.length}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-4">
                  <div className="flex items-center gap-2">
                    <Equal className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">Unchanged</span>
                  </div>
                  <p className="text-2xl font-bold">
                    {componentDiff.unchanged.length + operationDiff.unchanged.length}
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Comparison Tabs */}
          {leftBOM && rightBOM && (
            <Tabs defaultValue="components" className="w-full">
              <TabsList>
                <TabsTrigger value="components">
                  Components
                  {(componentDiff.added.length + componentDiff.removed.length + componentDiff.changed.length) > 0 && (
                    <Badge variant="secondary" className="ml-2">
                      {componentDiff.added.length + componentDiff.removed.length + componentDiff.changed.length}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="operations">
                  Operations
                  {(operationDiff.added.length + operationDiff.removed.length + operationDiff.changed.length) > 0 && (
                    <Badge variant="secondary" className="ml-2">
                      {operationDiff.added.length + operationDiff.removed.length + operationDiff.changed.length}
                    </Badge>
                  )}
                </TabsTrigger>
              </TabsList>

              <TabsContent value="components" className="mt-4 space-y-4">
                <div>
                  <h4 className="text-sm font-semibold mb-2">Change Details</h4>
                  <div className="border rounded-lg overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Change Type</TableHead>
                          <TableHead>Item</TableHead>
                          <TableHead>Old Value</TableHead>
                          <TableHead>New Value</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {componentChangeRows.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={4} className="text-center text-muted-foreground">
                              No component changes between these revisions
                            </TableCell>
                          </TableRow>
                        ) : (
                          componentChangeRows.map((row, idx) => (
                            <TableRow key={idx}>
                              <TableCell>
                                <Badge className={changeTypeBadgeClass(row.type)}>{row.type}</Badge>
                              </TableCell>
                              <TableCell className="font-medium">{row.item}</TableCell>
                              <TableCell className="text-muted-foreground">{row.oldValue}</TableCell>
                              <TableCell className="font-medium">{row.newValue}</TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="operations" className="mt-4 space-y-4">
                <div>
                  <h4 className="text-sm font-semibold mb-2">Change Details</h4>
                  <div className="border rounded-lg overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Change Type</TableHead>
                          <TableHead>Item</TableHead>
                          <TableHead>Old Value</TableHead>
                          <TableHead>New Value</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {operationChangeRows.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={4} className="text-center text-muted-foreground">
                              No operation changes between these revisions
                            </TableCell>
                          </TableRow>
                        ) : (
                          operationChangeRows.map((row, idx) => (
                            <TableRow key={idx}>
                              <TableCell>
                                <Badge className={changeTypeBadgeClass(row.type)}>{row.type}</Badge>
                              </TableCell>
                              <TableCell className="font-medium">{row.item}</TableCell>
                              <TableCell className="text-muted-foreground">{row.oldValue}</TableCell>
                              <TableCell className="font-medium">{row.newValue}</TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default RevisionCompareDialog;
