import { useEffect, useRef, useState } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface AutocompleteItem {
  id: string;
  item_code: string;
  item_name: string;
  item_type?: string;
  hsn_code?: string;
  description: string | null;
  unit_cost: number | null;
}

interface ItemAutocompleteInputProps {
  items: AutocompleteItem[];
  value: string;
  onChange: (value: string) => void;
  onSelect: (item: AutocompleteItem) => void;
  placeholder?: string;
  className?: string;
}

// Type-ahead item picker: typing filters a dropdown of matching inventory
// items (name + SKU + purchase rate), replacing the old "open a modal to
// pick an item" flow with an inline suggestion list.
//
// Built on Radix's Popover (not a hand-rolled portal) because this field
// lives inside a Dialog: Dialog and Popover share Radix's DismissableLayer
// stack, so a Popover opened here is correctly recognized as a *nested*
// layer. A plain `createPortal(..., document.body)` div sits outside that
// stack entirely — Radix's modal focus trap then treats it as inert,
// silently blocking clicks and scroll-drag on it.
export default function ItemAutocompleteInput({
  items,
  value,
  onChange,
  onSelect,
  placeholder,
  className,
}: ItemAutocompleteInputProps) {
  const [open, setOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const blurTimeout = useRef<ReturnType<typeof setTimeout>>();

  const query = value.trim().toLowerCase();
  const filtered = query
    ? items.filter(
        (i) =>
          i.item_code?.toLowerCase().includes(query) ||
          i.item_name?.toLowerCase().includes(query)
      )
    : items;
  const results = filtered.slice(0, 20);

  useEffect(() => {
    setHighlightIndex(0);
  }, [value, open]);

  useEffect(() => () => clearTimeout(blurTimeout.current), []);

  const selectItem = (item: AutocompleteItem) => {
    onSelect(item);
    setOpen(false);
  };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Anchor asChild>
        <Input
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            blurTimeout.current = setTimeout(() => setOpen(false), 150);
          }}
          onKeyDown={(e) => {
            if (!open) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setHighlightIndex((i) => Math.min(i + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlightIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (results[highlightIndex]) selectItem(results[highlightIndex]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          placeholder={placeholder || "Type or click to select an item…"}
          className={className}
        />
      </PopoverPrimitive.Anchor>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          // Keep keyboard focus on the input so the user can keep typing —
          // Popover would otherwise move focus into the content on open.
          onOpenAutoFocus={(e) => e.preventDefault()}
          style={{ width: "var(--radix-popover-trigger-width)" }}
          className="z-[100] max-h-72 overflow-auto rounded-md border bg-popover p-0 shadow-md"
        >
          {results.length === 0 ? (
            <div className="px-3 py-4 text-sm text-muted-foreground text-center">No items found</div>
          ) : (
            results.map((item, index) => (
              <div
                key={item.id}
                // onMouseDown (not onClick) fires before the input's onBlur,
                // so the selection registers before the dropdown closes.
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectItem(item);
                }}
                onMouseEnter={() => setHighlightIndex(index)}
                className={cn(
                  "cursor-pointer px-3 py-2",
                  index === highlightIndex
                    ? "bg-primary text-primary-foreground"
                    : "hover:bg-muted"
                )}
              >
                <div className="text-sm font-medium">{item.item_name || item.item_code}</div>
                <div className={cn("text-xs", index === highlightIndex ? "opacity-90" : "text-muted-foreground")}>
                  SKU: {item.item_code || "-"}  Purchase Rate: ₹{Number(item.unit_cost || 0).toFixed(2)}
                </div>
              </div>
            ))
          )}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
