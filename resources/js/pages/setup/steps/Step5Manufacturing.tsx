import { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { PartyPopper } from "lucide-react";

interface Props {
  onFinish: () => Promise<void>;
}

const Step5Manufacturing = ({ onFinish }: Props) => {
  const [department, setDepartment] = useState("");
  const [operationName, setOperationName] = useState("");
  const [machine, setMachine] = useState("");
  const [perHrCost, setPerHrCost] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [finishing, setFinishing] = useState(false);

  const handleSave = async () => {
    if (!department.trim() || !operationName.trim()) {
      toast.error("Please enter a department and an operation name");
      return;
    }

    setSaving(true);
    try {
      await axios.post("/api/operations", {
        department: department.trim(),
        operation_name: operationName.trim(),
        machine: machine.trim() || null,
        per_hr_cost: perHrCost ? Number(perHrCost) : null,
      });

      // Also register it as a real Department (Settings > Team's grouping
      // table) so it shows up there too, not just under Operations —
      // ignore a duplicate-name conflict since that just means it already
      // exists.
      await axios.post("/api/departments", { name: department.trim() }).catch(() => {});

      setDone(true);
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Failed to save operation");
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = () => {
    // Manufacturing Setup is optional — a department/operation can always
    // be added later from Settings, so skipping just moves straight to the
    // same completion screen without creating anything.
    setDone(true);
  };

  const handleFinish = async () => {
    setFinishing(true);
    try {
      await onFinish();
    } catch (error: any) {
      toast.error("Failed to complete setup — please try again");
      setFinishing(false);
    }
  };

  if (done) {
    return (
      <div className="flex flex-col items-center text-center gap-4 py-6">
        <PartyPopper className="h-14 w-14 text-primary" />
        <div>
          <h2 className="text-lg font-semibold">Your company is now ready</h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-sm">
            You're all set to start managing Procurement, Inventory, Production, and Accounting.
          </p>
        </div>
        <Button onClick={handleFinish} disabled={finishing}>
          {finishing ? "Taking you to the dashboard..." : "Go to Dashboard"}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Manufacturing Setup</h2>
        <p className="text-sm text-muted-foreground">
          Add one department and one operation to get production routing started. This step is optional — you can skip it and set it up later from Settings.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Department *</Label>
          <Input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Machining" />
        </div>
        <div className="space-y-2">
          <Label>Operation Name *</Label>
          <Input value={operationName} onChange={(e) => setOperationName(e.target.value)} placeholder="CNC Turning" />
        </div>
        <div className="space-y-2">
          <Label>Machine</Label>
          <Input value={machine} onChange={(e) => setMachine(e.target.value)} placeholder="CNC-01" />
        </div>
        <div className="space-y-2">
          <Label>Per Hr Cost</Label>
          <Input type="number" min={0} value={perHrCost} onChange={(e) => setPerHrCost(e.target.value)} placeholder="0.00" />
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={handleSkip} disabled={saving}>
          Skip for now
        </Button>
        <Button onClick={handleSave} disabled={saving}>
          {saving ? "Saving..." : "Save Operation"}
        </Button>
      </div>
    </div>
  );
};

export default Step5Manufacturing;
