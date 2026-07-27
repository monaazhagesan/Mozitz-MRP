import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

interface Props {
  onNext: () => void;
}

const Step1CompanyInfo = ({ onNext }: Props) => {
  const [name, setName] = useState("");
  const [gstin, setGstin] = useState("");
  const [pan, setPan] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // Company Name, Phone, and Email were already collected at signup
    // (users.company/phone/email) — prefill from there so this step is
    // just "confirm or edit," not "type it all again." If the wizard was
    // already saved once before (company_details has a row), those values
    // win since they're the more recently-edited ones.
    Promise.all([
      axios.get("/api/profile").catch(() => ({ data: null })),
      axios.get("/api/company").catch(() => ({ data: null })),
    ]).then(([profileRes, companyRes]) => {
      const profile = profileRes.data;
      const company = companyRes.data;

      setName(company?.name || profile?.company || "");
      setGstin(company?.gstin || "");
      setPan(company?.pan || "");
      setPhone(company?.phone || profile?.phone || "");
      setEmail(company?.email || profile?.email || "");
      setAddress(company?.address || profile?.address || "");
    });
  }, []);

  const handleNext = async () => {
    if (!name.trim()) {
      toast.error("Please enter your company name");
      return;
    }
    if (!phone.trim()) {
      toast.error("Please enter a phone number");
      return;
    }
    if (!email.trim()) {
      toast.error("Please enter an email address");
      return;
    }
    if (!address.trim()) {
      toast.error("Please enter your company address");
      return;
    }

    setSaving(true);
    try {
      await axios.post("/api/company", {
        name: name.trim(),
        gstin: gstin.trim() || null,
        pan: pan.trim() || null,
        phone: phone.trim(),
        email: email.trim(),
        address: address.trim(),
      });
      onNext();
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Failed to save company information");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Company Information</h2>
        <p className="text-sm text-muted-foreground">Tell us about your company.</p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2 space-y-2">
          <Label>Company Name *</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Manufacturing" />
        </div>
        <div className="space-y-2">
          <Label>GSTIN (optional)</Label>
          <Input value={gstin} onChange={(e) => setGstin(e.target.value)} placeholder="22AAAAA0000A1Z5" />
        </div>
        <div className="space-y-2">
          <Label>PAN (optional)</Label>
          <Input value={pan} onChange={(e) => setPan(e.target.value)} placeholder="AAAAA0000A" />
        </div>
        <div className="space-y-2">
          <Label>Phone Number *</Label>
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9876543210" />
        </div>
        <div className="space-y-2">
          <Label>Email *</Label>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="contact@acme.com" />
        </div>
        <div className="col-span-2 space-y-2">
          <Label>Address *</Label>
          <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, City, State, ZIP" />
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <Button onClick={handleNext} disabled={saving}>
          {saving ? "Saving..." : "Next: Location Setup"}
        </Button>
      </div>
    </div>
  );
};

export default Step1CompanyInfo;
