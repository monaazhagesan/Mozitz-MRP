import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DIAL_CODES } from "@/lib/countries";

interface PhoneFieldProps {
  dial: string;
  onDialChange: (dial: string) => void;
  number: string;
  onNumberChange: (digits: string) => void;
}

/**
 * Country-code dropdown + phone number input. The code auto-fills from the
 * selected Country field (see Vendors.tsx), but stays independently
 * editable here — picking "Other" swaps in a free-text code input for
 * anything not in the common list.
 */
export function PhoneField({ dial, onDialChange, number, onNumberChange }: PhoneFieldProps) {
  const isKnownDial = DIAL_CODES.includes(dial);
  const [customDial, setCustomDial] = useState(!!dial && !isKnownDial);

  return (
    <div className="flex gap-2">
      {customDial ? (
        <div className="flex gap-1 shrink-0">
          <Input
            value={dial}
            onChange={(e) => onDialChange(e.target.value.replace(/[^\d+]/g, ""))}
            placeholder="+xx"
            className="w-16"
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            title="Choose from list instead"
            onClick={() => { setCustomDial(false); onDialChange(""); }}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </div>
      ) : (
        <Select
          value={isKnownDial ? dial : undefined}
          onValueChange={(v) => {
            if (v === "__other__") {
              setCustomDial(true);
              onDialChange("");
            } else {
              onDialChange(v);
            }
          }}
        >
          <SelectTrigger className="w-24 shrink-0">
            <SelectValue placeholder="Code" />
          </SelectTrigger>
          <SelectContent>
            {DIAL_CODES.map((d) => (
              <SelectItem key={d} value={d}>{d}</SelectItem>
            ))}
            <SelectItem value="__other__">Other</SelectItem>
          </SelectContent>
        </Select>
      )}
      <Input
        value={number}
        onChange={(e) => onNumberChange(e.target.value.replace(/\D/g, ""))}
        placeholder="Phone number"
        inputMode="numeric"
        className="flex-1"
      />
    </div>
  );
}
