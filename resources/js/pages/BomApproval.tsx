import { useState, useEffect } from "react";
import Layout from "@/components/Layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { useToast } from "@/hooks/use-toast";
import axios from "axios";
import { CheckCircle, RefreshCw } from "lucide-react";

type DraftBom = {
  id: string;
  item_code: string;
  item_name: string;
  item_type: string;
  revision: string;
  created_at?: string;
  componentCount: number;
  operationCount: number;
};

// Same badge convention as BOM.tsx's typeBadge — kept local here rather
// than imported since it's a small, presentational-only helper and this
// page has no other dependency on the BOM page's internals.
const typeBadge = (type: string) => {
  const t = (type || "").toLowerCase();
  if (t.includes("manufacturing component") || t.includes("(mc)")) return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (t.includes("consumable")) return "bg-blue-50 text-blue-700 border-blue-200";
  if (t.includes("product")) return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (t.includes("assembly")) return "bg-teal-50 text-teal-700 border-teal-200";
  if (t.includes("component")) return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-blue-50 text-blue-700 border-blue-200";
};

const formatDate = (dateStr: string | null | undefined) => {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? "-" : d.toISOString().split("T")[0];
};

export default function BomApproval() {
  const { toast } = useToast();
  const [drafts, setDrafts] = useState<DraftBom[]>([]);
  const [loading, setLoading] = useState(true);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<DraftBom | null>(null);

  const fetchDrafts = async () => {
    setLoading(true);
    try {
      const res = await axios.get("/api/bom-headers", { params: { status: "Draft" } });
      const headers = Array.isArray(res.data) ? res.data : res.data?.data ?? [];

      // Per-header detail fetch for component/operation counts — same call
      // RevisionCompareDialog.tsx already makes; the Draft list is small by
      // nature so N+1 here is acceptable rather than adding a new bulk
      // endpoint just for this.
      const withCounts: DraftBom[] = await Promise.all(
        headers.map(async (h: any) => {
          try {
            const detail = await axios.get(`/api/bom-headers/${h.id}`);
            const data = detail.data?.data ?? detail.data;
            return {
              id: h.id,
              item_code: h.item_code,
              item_name: h.item_name,
              item_type: h.item_type,
              revision: h.revision,
              created_at: h.created_at,
              componentCount: data?.components?.length ?? 0,
              operationCount: data?.operations?.length ?? 0,
            };
          } catch {
            return {
              id: h.id,
              item_code: h.item_code,
              item_name: h.item_name,
              item_type: h.item_type,
              revision: h.revision,
              created_at: h.created_at,
              componentCount: 0,
              operationCount: 0,
            };
          }
        })
      );

      setDrafts(withCounts);
    } catch (error: any) {
      toast({
        title: "Error loading Draft BOMs",
        description: error?.response?.data?.message || error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDrafts();
  }, []);

  const handleApprove = async () => {
    if (!confirmTarget) return;
    const target = confirmTarget;
    setConfirmTarget(null);
    setApprovingId(target.id);

    try {
      const res = await axios.post(`/api/bom-headers/${target.id}/activate`);
      const cascaded = (res.data?.activated_item_codes ?? []).slice(1);
      const skipped = res.data?.skipped ?? [];
      const warnings = res.data?.warnings ?? [];

      toast({
        title: `${target.item_code} approved`,
        description: [
          cascaded.length > 0 ? `Also activated: ${cascaded.join(", ")}` : null,
          ...warnings,
          skipped.length > 0 ? `Left as Draft (needs attention): ${skipped.map((s: any) => s.item_code).join(", ")}` : null,
        ].filter(Boolean).join(" · ") || undefined,
        variant: skipped.length > 0 ? "destructive" : "default",
      });

      fetchDrafts();
    } catch (error: any) {
      toast({
        title: "Cannot approve",
        description: error?.response?.data?.message || error.message,
        variant: "destructive",
      });
    } finally {
      setApprovingId(null);
    }
  };

  return (
    <Layout>
      <div className="p-8">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-foreground">BOM Approval</h1>
            <p className="text-muted-foreground mt-2">
              Review and approve Draft BOMs — Products and Manufacturing Components — before they can be used for production planning and job creation.
            </p>
          </div>
          <Button variant="outline" onClick={fetchDrafts} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>BOMs Awaiting Approval</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item Code</TableHead>
                  <TableHead>Item Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Revision</TableHead>
                  <TableHead className="text-right">Components</TableHead>
                  <TableHead className="text-right">Operations</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center text-muted-foreground py-8">
                      Loading Draft BOMs...
                    </TableCell>
                  </TableRow>
                ) : drafts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center text-muted-foreground py-8">
                      No BOMs pending approval.
                    </TableCell>
                  </TableRow>
                ) : (
                  drafts.map((d) => (
                    <TableRow key={d.id}>
                      <TableCell className="font-mono font-medium">{d.item_code}</TableCell>
                      <TableCell>{d.item_name}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={`text-[10px] ${typeBadge(d.item_type)}`}>{d.item_type}</Badge>
                      </TableCell>
                      <TableCell>{d.revision}</TableCell>
                      <TableCell className="text-right">{d.componentCount}</TableCell>
                      <TableCell className="text-right">{d.operationCount}</TableCell>
                      <TableCell>{formatDate(d.created_at)}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-700 border-amber-200">Draft</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="default"
                          size="sm"
                          disabled={approvingId === d.id}
                          onClick={() => setConfirmTarget(d)}
                        >
                          <CheckCircle className="h-4 w-4 mr-1" />
                          {approvingId === d.id ? "Approving..." : "Approve"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <AlertDialog open={!!confirmTarget} onOpenChange={(open) => !open && setConfirmTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Approve {confirmTarget?.item_code}?</AlertDialogTitle>
            <AlertDialogDescription>
              This will set {confirmTarget?.item_code} — {confirmTarget?.item_name} to Active. Any Draft sub-assembly
              BOMs it uses will also be activated automatically where possible. This becomes the revision used for
              new production jobs; existing jobs are unaffected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>No, go back</AlertDialogCancel>
            <AlertDialogAction onClick={handleApprove}>Yes, approve</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
}
