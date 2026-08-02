import { useState } from "react";
import { Check, ChevronsUpDown, Globe2, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { TOP_COUNTRIES, findCountryByName } from "@/lib/countries";

interface CountryComboboxProps {
  value: string;
  onChange: (country: string, dial?: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

/**
 * Searchable country picker showing the top 20 most common vendor
 * countries by default, plus an "Other" option that swaps in a free-text
 * input for anything not on the list — the value passed to onChange is
 * always the final country name either way.
 */
export function CountryCombobox({ value, onChange, placeholder = "Select country...", disabled }: CountryComboboxProps) {
  const [open, setOpen] = useState(false);
  const matched = findCountryByName(value);
  // Custom mode: there's a value, but it isn't one of the top 20 — either
  // the user picked "Other" and is typing, or an existing vendor's saved
  // country simply isn't in the list.
  const [customMode, setCustomMode] = useState(!!value && !matched);

  if (customMode) {
    return (
      <div className="flex gap-2">
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Enter country name"
          autoFocus
          disabled={disabled}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          title="Choose from list instead"
          onClick={() => { setCustomMode(false); onChange(""); }}
          disabled={disabled}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
      </div>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="w-full justify-between font-normal"
        >
          <span className={cn("flex items-center gap-2 truncate", !value && "text-muted-foreground")}>
            <Globe2 className="h-4 w-4 shrink-0 text-muted-foreground" />
            {value || placeholder}
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0 bg-background z-50" align="start">
        <Command>
          <CommandInput placeholder="Search countries..." />
          <CommandList>
            <CommandEmpty>No country found.</CommandEmpty>
            <CommandGroup heading="Top countries" className="max-h-64 overflow-auto">
              {TOP_COUNTRIES.map((c) => (
                <CommandItem
                  key={c.iso}
                  value={c.name}
                  onSelect={() => {
                    onChange(c.name, c.dial);
                    setOpen(false);
                  }}
                  className="cursor-pointer"
                >
                  <Check className={cn("mr-2 h-4 w-4", value === c.name ? "opacity-100" : "opacity-0")} />
                  {c.name}
                  <span className="ml-auto text-xs text-muted-foreground">{c.dial}</span>
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandGroup>
              <CommandItem
                value="Other"
                onSelect={() => {
                  setCustomMode(true);
                  onChange("");
                  setOpen(false);
                }}
                className="cursor-pointer text-muted-foreground"
              >
                Other (type a country name)
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
