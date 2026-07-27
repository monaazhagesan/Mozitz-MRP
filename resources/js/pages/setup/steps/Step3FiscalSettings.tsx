import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import currencyCodes from "currency-codes";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2 } from "lucide-react";

interface Props {
  onNext: () => void;
}

interface TaxRow {
  tempId: number;
  name: string;
  rate: string;
}

const DATE_FORMATS = ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"];

const currencyOptions = currencyCodes.data.map((c) => ({
  label: `${c.code} - ${c.currency}`,
  value: c.code,
}));

let nextTaxRowId = 1;
const newTaxRow = (name = "", rate = ""): TaxRow => ({ tempId: nextTaxRowId++, name, rate });

const Step3FiscalSettings = ({ onNext }: Props) => {
  const [baseCurrency, setBaseCurrency] = useState("INR");
  const [currencyQuery, setCurrencyQuery] = useState("INR - Indian Rupee");
  const [showCurrencyList, setShowCurrencyList] = useState(false);
  const [timezone, setTimezone] = useState("");
  const [dateFormat, setDateFormat] = useState("DD/MM/YYYY");
  const [taxRows, setTaxRows] = useState<TaxRow[]>([newTaxRow("GST", "18")]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    axios
      .get("/api/organization-settings")
      .then(({ data }) => {
        if (!data) return;
        if (data.base_currency) {
          setBaseCurrency(data.base_currency);
          const match = currencyOptions.find((c) => c.value === data.base_currency);
          if (match) setCurrencyQuery(match.label);
        }
        if (data.timezone) setTimezone(data.timezone);
        if (data.date_format) setDateFormat(data.date_format);
      })
      .catch(() => {});
  }, []);

  const updateTaxRow = (tempId: number, field: "name" | "rate", value: string) => {
    setTaxRows((rows) => rows.map((r) => (r.tempId === tempId ? { ...r, [field]: value } : r)));
  };

  const addTaxRow = () => setTaxRows((rows) => [...rows, newTaxRow()]);

  const removeTaxRow = (tempId: number) => setTaxRows((rows) => rows.filter((r) => r.tempId !== tempId));

  const handleNext = async () => {
    const validRows = taxRows.filter((r) => r.name.trim() && r.rate.trim());
    if (validRows.length === 0) {
      toast.error("Please add at least one tax with a name and rate");
      return;
    }

    setSaving(true);
    try {
      await axios.put("/api/organization-settings", {
        base_currency: baseCurrency,
        timezone,
        date_format: dateFormat,
      });
      await Promise.all(
        validRows.map((row, index) =>
          axios.post("/api/tax-rates", {
            name: row.name.trim(),
            rate: Number(row.rate),
            is_default: index === 0,
          })
        )
      );
      onNext();
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Failed to save fiscal settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Fiscal & Business Settings</h2>
        <p className="text-sm text-muted-foreground">Configure how your company tracks finances.</p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2 relative">
          <Label>Base Currency</Label>
          <Input
            value={currencyQuery}
            onChange={(e) => {
              setCurrencyQuery(e.target.value);
              setShowCurrencyList(true);
            }}
            placeholder="Search currency..."
          />
          {showCurrencyList && currencyQuery && (
            <div className="absolute z-50 w-full mt-1 max-h-48 overflow-auto bg-popover border rounded-lg shadow">
              {currencyOptions
                .filter((c) => c.label.toLowerCase().includes(currencyQuery.toLowerCase()))
                .slice(0, 10)
                .map((c) => (
                  <div
                    key={c.value}
                    onClick={() => {
                      setBaseCurrency(c.value);
                      setCurrencyQuery(c.label);
                      setShowCurrencyList(false);
                    }}
                    className="px-3 py-2 text-sm hover:bg-muted cursor-pointer"
                  >
                    {c.label}
                  </div>
                ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <Label>Time Zone</Label>
          <Input value={timezone} onChange={(e) => setTimezone(e.target.value)} placeholder="Asia/Kolkata" />
        </div>

        <div className="space-y-2 col-span-2">
          <Label>Date Format</Label>
          <Select value={dateFormat} onValueChange={setDateFormat}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DATE_FORMATS.map((f) => (
                <SelectItem key={f} value={f}>
                  {f}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="border rounded-md p-4 space-y-3 bg-muted/30">
        <div className="flex items-center justify-between">
          <Label className="text-sm font-medium">Tax Configuration</Label>
          <Button type="button" variant="outline" size="sm" onClick={addTaxRow}>
            <Plus className="h-4 w-4 mr-1" /> Add Tax
          </Button>
        </div>

        <div className="space-y-2">
          {taxRows.map((row, index) => (
            <div key={row.tempId} className="grid grid-cols-[1fr_1fr_auto] gap-3 items-end">
              <div className="space-y-1">
                {index === 0 && <Label className="text-xs">Tax Name</Label>}
                <Input value={row.name} onChange={(e) => updateTaxRow(row.tempId, "name", e.target.value)} placeholder="GST" />
              </div>
              <div className="space-y-1">
                {index === 0 && <Label className="text-xs">Rate (%)</Label>}
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={row.rate}
                  onChange={(e) => updateTaxRow(row.tempId, "rate", e.target.value)}
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-destructive"
                onClick={() => removeTaxRow(row.tempId)}
                disabled={taxRows.length === 1}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <Button onClick={handleNext} disabled={saving}>
          {saving ? "Saving..." : "Next"}
        </Button>
      </div>
    </div>
  );
};

export default Step3FiscalSettings;
