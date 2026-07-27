import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { MapPin, Plus } from "lucide-react";

interface LocationRow {
  id: string;
  location_name: string | null;
  address: string | null;
}

interface Props {
  // Re-checks the server (not just this component's local list) before
  // advancing — returns false and lets the caller show the "mandatory"
  // error if there still isn't at least one location.
  onTryNext: () => Promise<boolean>;
}

const Step2LocationSetup = ({ onTryNext }: Props) => {
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [locationName, setLocationName] = useState("");
  const [address, setAddress] = useState("");
  const [adding, setAdding] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [blockedMessage, setBlockedMessage] = useState("");

  const loadLocations = async () => {
    try {
      const { data } = await axios.get("/api/locations");
      setLocations(Array.isArray(data?.data) ? data.data : []);
    } catch {
      // non-fatal — the mandatory-advance check re-verifies anyway
    }
  };

  useEffect(() => {
    loadLocations();
  }, []);

  const handleAddLocation = async () => {
    if (!locationName.trim()) {
      toast.error("Please enter a location name");
      return;
    }

    setAdding(true);
    try {
      await axios.post("/api/locations", {
        location_name: locationName.trim(),
        address: address.trim() || null,
        sell_enabled: true,
        make_enabled: true,
        buy_enabled: true,
      });

      // The first location doubles as the organization's primary warehouse
      // identifier shown in Settings > General — keeps that screen from
      // looking empty/out of sync with what was just set up here.
      if (locations.length === 0) {
        await axios.put("/api/organization-settings", { warehouse_name: locationName.trim() }).catch(() => {});
      }

      setLocationName("");
      setAddress("");
      setBlockedMessage("");
      await loadLocations();
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Failed to add location");
    } finally {
      setAdding(false);
    }
  };

  const handleNext = async () => {
    setAdvancing(true);
    const ok = await onTryNext();
    setAdvancing(false);
    if (!ok) {
      setBlockedMessage("At least one location is required before you can continue.");
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Location Setup</h2>
        <p className="text-sm text-muted-foreground">
          Create at least one Location/Warehouse — e.g. "Main Warehouse". This step can't be skipped.
        </p>
      </div>

      {locations.length > 0 && (
        <div className="space-y-2">
          {locations.map((loc) => (
            <div key={loc.id} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
              <MapPin className="h-4 w-4 text-muted-foreground" />
              <span className="font-medium">{loc.location_name || "Untitled location"}</span>
              {loc.address && <span className="text-muted-foreground">— {loc.address}</span>}
            </div>
          ))}
        </div>
      )}

      <div className="border rounded-md p-4 space-y-3 bg-muted/30">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label>Location Name *</Label>
            <Input value={locationName} onChange={(e) => setLocationName(e.target.value)} placeholder="Main Warehouse" />
          </div>
          <div className="space-y-2">
            <Label>Address</Label>
            <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, City, State" />
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={handleAddLocation} disabled={adding}>
          <Plus className="h-4 w-4 mr-1" /> {adding ? "Adding..." : "Add Location"}
        </Button>
      </div>

      {blockedMessage && <p className="text-sm text-destructive">{blockedMessage}</p>}

      <div className="flex justify-end pt-2">
        <Button onClick={handleNext} disabled={advancing || locations.length === 0}>
          {advancing ? "Checking..." : "Next: Fiscal & Business Settings"}
        </Button>
      </div>
    </div>
  );
};

export default Step2LocationSetup;
