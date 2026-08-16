import Layout from "@/components/Layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Search, Plus, Mail, Phone, Download, Upload, Edit, Trash2, Eye,
  Building2, Users, Star, IndianRupee, MapPin, Globe2, FileText, Paperclip,
} from "lucide-react";
import axios from "axios";
import { Money } from "@/components/Money";
import StatCard from "@/components/StatCard";
import { Checkbox } from "@/components/ui/checkbox";
import { CountryCombobox } from "@/components/vendor/CountryCombobox";
import { PhoneField } from "@/components/vendor/PhoneField";
import { findCountryByName, validatePhoneDigits } from "@/lib/countries";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useState, useEffect, useRef } from "react";


interface Vendor {
  id: string;
  vendor_id: string;
  vendor_name: string;
  company: string;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  country: string | null;
  currency: string | null;
  rating: string | null;
  status: string | null;
  orders_count: number | null;
  total_purchases: number | null;
  pending_payments: number | null;
  business_number: string | null;
  incorporation_details: string | null;
  gst_number: string | null;
  other_tax_details: string | null;
  billing_address: string | null;
  shipping_address: string | null;
  bank_name: string | null;
  account_number: string | null;
  ifsc_code: string | null;
  branch: string | null;

  vendor_type?: string | null;
  // Stored file paths, as returned by the API — gst_certificate/pan_copy/
  // agreement are single paths, attachments/kyc_documents are JSON-encoded
  // arrays of paths (see VendorController::store/update).
  attachments?: string | null;
  gst_certificate?: string | null;
  pan_copy?: string | null;
  agreement?: string | null;
  kyc_documents?: string | null;

  // Optional text fields
  notes: string;
  tags: string;
}

interface ImportRowIssue {
  row: number;
  vendor_name: string;
  messages?: string[];
  action?: "skipped";
  matched?: string;
}

interface ImportResult {
  total: number;
  imported: number;
  skipped: number;
  failed: number;
  errors: ImportRowIssue[];
  duplicates: ImportRowIssue[];
}

const Vendors = () => {
  const { toast } = useToast();
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [selectedVendor, setSelectedVendor] = useState<Vendor | null>(null);
  const [vendorsData, setVendorsData] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const initialVendorState = {
    name: "",
    contact: "",
    vendor_name: "",
    email: "",
    phone: "",
    phoneCode: "+91",
    country: "",
    currency: "",
    rating: "Standard",
    status: "Active",
    businessNumber: "",
    incorporationDetails: "",
    gstNumber: "",
    taxDetails: "",
    billingAddress: "",
    shippingAddress: "",
    shippingSameAsBilling: true,
    bankName: "",
    bankAccountNumber: "",
    bankIfscCode: "",
    bankBranch: "",

    vendor_type: "",
    notes: "",
    tags: "",
    attachments: null as FileList | null,
    gstCertificate: null as File | null,
    panCopy: null as File | null,
    agreement: null as File | null,
    kycDocuments: null as FileList | null,
  };

  const [newVendor, setNewVendor] = useState(initialVendorState);
  const [editVendor, setEditVendor] = useState(initialVendorState);

  useEffect(() => {
    fetchVendors();
  }, []);


  const fetchVendors = async () => {
    try {
      setLoading(true);

      const res = await axios.get("/api/vendors");

      setVendorsData(res.data || []);
    } catch (error: any) {
      toast({
        title: "Error fetching vendors",
        description: error.response?.data?.message || error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  // 50MB — matches the backend's max:51200 (KB) rule on every vendor file
  // field, so a too-large file is rejected immediately instead of only
  // after the upload finishes.
  const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024;
  const MAX_FILE_SIZE_LABEL = "50MB";

  const validateSingleFile = (file: File | null): boolean => {
    if (file && file.size > MAX_FILE_SIZE_BYTES) {
      toast({
        title: "File too large",
        description: `${file.name} is over the ${MAX_FILE_SIZE_LABEL} limit.`,
        variant: "destructive",
      });
      return false;
    }
    return true;
  };

  const validateFileList = (files: FileList | null): boolean => {
    if (!files) return true;
    for (const file of Array.from(files)) {
      if (file.size > MAX_FILE_SIZE_BYTES) {
        toast({
          title: "File too large",
          description: `${file.name} is over the ${MAX_FILE_SIZE_LABEL} limit.`,
          variant: "destructive",
        });
        return false;
      }
    }
    return true;
  };

  // attachments/kyc_documents come back from the API as a JSON-encoded
  // array of storage paths (see VendorController::store/update).
  const parseFilePaths = (json?: string | null): string[] => {
    if (!json) return [];
    try {
      const parsed = JSON.parse(json);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const fileNameFromPath = (path: string) => path.split("/").pop() || path;

  const vendorFileUrl = (vendorId: string, path: string, download = false) =>
    `/api/vendors/${vendorId}/file?path=${encodeURIComponent(path)}${download ? "&download=1" : ""}`;

  const FileLink = ({ vendorId, path }: { vendorId: string; path: string }) => (
    <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
      <span className="flex items-center gap-2 min-w-0 truncate">
        <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
        <span className="truncate">{fileNameFromPath(path)}</span>
      </span>
      <div className="flex items-center gap-1 shrink-0">
        <Button variant="ghost" size="sm" className="h-7 hover:bg-blue-50 hover:text-blue-600" asChild>
          <a href={vendorFileUrl(vendorId, path)} target="_blank" rel="noopener noreferrer">View</a>
        </Button>
        <Button variant="ghost" size="sm" className="h-7 hover:bg-emerald-50 hover:text-emerald-600" asChild>
          <a href={vendorFileUrl(vendorId, path, true)}><Download className="h-3.5 w-3.5" /></a>
        </Button>
      </div>
    </div>
  );

  const getRatingBadge = (rating?: string | null) => {
    const value = rating || "Standard";

    const colors: Record<string, string> = {
      Premium: "bg-purple-100 text-purple-800 border-purple-200",
      Standard: "bg-blue-100 text-blue-800 border-blue-200",
      Basic: "bg-gray-100 text-gray-800 border-gray-200",
    };
    return (
      <Badge variant="outline" className={colors[value]}>
        {value}
      </Badge>
    );
  };

  const getStatusBadge = (status?: string | null) => {
    const value = status || "Active";

    return (
      <Badge variant={value === "Active" ? "default" : "outline"}>
        {value}
      </Badge>
    );
  };

  const handleAddVendor = async () => {
    if (submittingRef.current) return;


    try {
      const missingFields: string[] = [];

      if (!(newVendor.name ?? "").trim()) missingFields.push("Name");
      if (!(newVendor.email ?? "").trim()) missingFields.push("Email");
      if (!(newVendor.phone ?? "").trim()) missingFields.push("Mobile");
      if (!(newVendor.country ?? "").trim()) missingFields.push("Country");
      if (!(newVendor.billingAddress ?? "").trim()) missingFields.push("Billing Address");

      const phoneError = validatePhoneDigits(newVendor.country, newVendor.phone);
      if (phoneError) {
        toast({
          title: "Invalid Phone Number",
          description: phoneError,
          variant: "destructive",
        });
        return;
      }

      // Only validate GST if the field is non-empty
      if (newVendor.gstNumber && newVendor.gstNumber.trim() !== "") {
        const gstNumber = newVendor.gstNumber.trim().toUpperCase();
        const gstRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

        if (!gstRegex.test(gstNumber)) {
          toast({
            title: "Invalid GST Number",
            description: "GST number must be 15 characters in correct format (e.g., 27ABCDE1234F1Z5)",
            variant: "destructive",
          });
          return;
        }
      }


      // Email format validation
      if (newVendor.email) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(newVendor.email)) {
          toast({
            title: "Invalid Email",
            description: "Please enter correct Email",
            variant: "destructive",
          });
          return;
        }
      }

      if (missingFields.length > 0) {
        toast({
          title: "Missing Required Fields",
          description: `Please fill in: ${missingFields.join(", ")}`,
          variant: "destructive",
        });
        return;
      }

      // 🔎 Duplicate Validation

      // Email duplicate check
      const emailExists = vendorsData.some(
        (vendor) =>
          vendor.email?.trim().toLowerCase() === newVendor.email?.trim().toLowerCase()
      );


      // Email duplicate check
      if (
        newVendor.email?.trim() &&
        vendorsData.some(
          (vendor) => vendor.email?.toLowerCase() === newVendor.email.toLowerCase()
        )
      ) {
        toast({
          title: "Duplicate Email",
          description: "This email is already registered for another vendor.",
          variant: "destructive",
        });
        return;
      }

      // Phone duplicate check — compared with country code included, since
      // that's how the number is stored (two vendors can share a local
      // number in different countries).
      const composedPhone = `${newVendor.phoneCode} ${newVendor.phone}`.trim();
      if (
        newVendor.phone?.trim() &&
        vendorsData.some(
          (vendor) => vendor.phone?.trim() === composedPhone
        )
      ) {
        toast({
          title: "Duplicate Phone Number",
          description: "This phone number is already registered for another vendor.",
          variant: "destructive",
        });
        return;
      }

      // Company name duplicate check (optional field)
      if (newVendor.name?.trim()) {
        const newCompany = newVendor.name.trim().toLowerCase();
        const companyExists = vendorsData.some(vendor => {
          const company = (vendor.company || vendor.vendor_name || "").trim().toLowerCase();
          return company === newCompany;
        });

        if (companyExists) {
          toast({
            title: "Duplicate Company Name",
            description: "This company name already exists for another vendor.",
            variant: "destructive",
          });
          return;
        }
      }

      submittingRef.current = true;
      setIsSubmitting(true);


      const vendorCode = `VEN-${Date.now().toString().slice(-6)}`;

      // Use FormData to handle files
      const formData = new FormData();
      formData.append('vendor_id', vendorCode);
      formData.append('company', newVendor.name);
      formData.append('vendor_name', newVendor.vendor_name);
      formData.append('contact_person', newVendor.contact);
      formData.append('email', newVendor.email);
      formData.append('phone', composedPhone);
      formData.append('country', newVendor.country);
      formData.append('currency', newVendor.currency);
      formData.append('status', newVendor.status);
      formData.append('rating', newVendor.rating);
      formData.append('business_number', newVendor.businessNumber || '');
      formData.append('incorporation_details', newVendor.incorporationDetails || '');
      formData.append('gst_number', newVendor.gstNumber || '');
      formData.append('other_tax_details', newVendor.taxDetails || '');
      formData.append('billing_address', newVendor.billingAddress || '');
      formData.append('shipping_address', newVendor.shippingAddress || '');
      formData.append('bank_name', newVendor.bankName || '');
      formData.append('account_number', newVendor.bankAccountNumber || '');
      formData.append('ifsc_code', newVendor.bankIfscCode || '');
      formData.append('branch', newVendor.bankBranch || '');

      // New fields
      formData.append('vendor_type', newVendor.vendor_type || '');
      formData.append('notes', newVendor.notes || '');
      formData.append('tags', newVendor.tags || '');

      // Single files
      if (newVendor.gstCertificate) formData.append('gst_certificate', newVendor.gstCertificate);
      if (newVendor.panCopy) formData.append('pan_copy', newVendor.panCopy);
      if (newVendor.agreement) formData.append('agreement', newVendor.agreement);

      // Multiple files (attachments & KYC documents)
      if (newVendor.attachments) {
        Array.from(newVendor.attachments).forEach(file => {
          formData.append('attachments[]', file);
        });
      }
      if (newVendor.kycDocuments) {
        Array.from(newVendor.kycDocuments).forEach(file => {
          formData.append('kyc_documents[]', file);
        });
      }

      // Axios request with multipart/form-data
      const response = await axios.post("/api/vendors", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      toast({
        title: "Success",
        description: "Vendor added successfully",
      });

      await fetchVendors();
      setNewVendor(initialVendorState);
      setIsAddDialogOpen(false);
      setSearchTerm("");

    } catch (error: any) {
      console.log(error.response?.data);

      if (error.response?.status === 422) {
        const errors = error.response.data?.errors as Record<string, string[]>;
        const firstError = Object.values(errors)?.[0]?.[0] || "Validation error";
        toast({
          title: "Validation Error",
          description: firstError,
          variant: "destructive",
        });
      } else {
        toast({
          title: "Error adding vendor",
          description: error.response?.data?.message || error.message,
          variant: "destructive",
        });
      }
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };



  const handleEditVendor = (vendor: Vendor) => {
    setSelectedVendor(vendor);

    // Stored phone is "+code digits" (see composedPhone above) — split it
    // back apart for the code dropdown + number input. Older rows saved
    // before this feature just have raw digits with no code, so fall back
    // to the vendor's country dial code (or +91) in that case.
    const rawPhone = (vendor.phone || "").trim();
    const phoneMatch = rawPhone.match(/^(\+\d{1,4})\s*(.*)$/);
    const phoneCode = phoneMatch ? phoneMatch[1] : (findCountryByName(vendor.country || "")?.dial || "+91");
    const phoneDigits = (phoneMatch ? phoneMatch[2] : rawPhone).replace(/\D/g, "");

    const billing = vendor.billing_address || "";
    const shipping = vendor.shipping_address || "";

    setEditVendor({
      name: vendor.company || "",
      vendor_name: vendor.vendor_name || "",
      contact: vendor.contact_person || "",
      email: vendor.email || "",
      phone: phoneDigits,
      phoneCode,
      country: vendor.country || "",
      currency: vendor.currency || "",
      rating: vendor.rating || "Standard",
      status: vendor.status || "Active",
      businessNumber: vendor.business_number || "",
      incorporationDetails: vendor.incorporation_details || "",
      gstNumber: vendor.gst_number || "",
      taxDetails: vendor.other_tax_details || "",
      billingAddress: billing,
      shippingAddress: shipping,
      shippingSameAsBilling: !!billing && billing === shipping,
      bankName: vendor.bank_name || "",
      bankAccountNumber: vendor.account_number || "",
      bankIfscCode: vendor.ifsc_code || "",
      bankBranch: vendor.branch || "",

      vendor_type: vendor.vendor_type || "",
      notes: vendor.notes || "",
      tags: vendor.tags || "",
      attachments: null, // files cannot be pre-filled
      gstCertificate: null,
      panCopy: null,
      agreement: null,
      kycDocuments: null,
    });
    setIsEditDialogOpen(true);
  };

  const handleUpdateVendor = async () => {
    if (!selectedVendor) return;

    const vendorData = editVendor; // Use the edit form state for validation

    // Required fields validation
    const missingFields: string[] = [];
    if (!(vendorData.name?.trim())) missingFields.push("Name");
    if (!(vendorData.email?.trim())) missingFields.push("Email");
    if (!(vendorData.phone?.trim())) missingFields.push("Mobile");
    if (!(vendorData.country ?? "").trim()) missingFields.push("Country");
    if (!(vendorData.billingAddress ?? "").trim()) missingFields.push("Billing Address");

    if (missingFields.length > 0) {
      toast({
        title: "Missing Required Fields",
        description: `Please fill in: ${missingFields.join(", ")}`,
        variant: "destructive",
      });
      return;
    }

    // Phone validation
    const phoneError = validatePhoneDigits(vendorData.country, vendorData.phone);
    if (phoneError) {
      toast({
        title: "Invalid Phone Number",
        description: phoneError,
        variant: "destructive",
      });
      return;
    }
    const composedEditPhone = `${vendorData.phoneCode} ${vendorData.phone}`.trim();

    // GST validation (optional)
    if (vendorData.gstNumber?.trim()) {
      const gstRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
      if (!gstRegex.test(vendorData.gstNumber.toUpperCase())) {
        toast({
          title: "Invalid GST Number",
          description: "GST number must be 15 characters in correct format (e.g., 27ABCDE1234F1Z5)",
          variant: "destructive",
        });
        return;
      }
    }

    // Email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (vendorData.email && !emailRegex.test(vendorData.email)) {
      toast({
        title: "Invalid Email",
        description: "Please enter a valid Email",
        variant: "destructive",
      });
      return;
    }

    // Duplicate checks (exclude current vendor)
    const emailExists = vendorsData.some(
      (v) => v.id !== selectedVendor.id && v.email?.trim().toLowerCase() === vendorData.email?.trim().toLowerCase()
    );
    if (emailExists) {
      toast({
        title: "Duplicate Email",
        description: "This email is already registered for another vendor.",
        variant: "destructive",
      });
      return;
    }

    const phoneExists = vendorsData.some(
      (v) => v.id !== selectedVendor.id && v.phone?.trim() === composedEditPhone
    );
    if (phoneExists) {
      toast({
        title: "Duplicate Phone Number",
        description: "This phone number is already registered for another vendor.",
        variant: "destructive",
      });
      return;
    }

    const companyExists = vendorsData.some(
      (v) => v.id !== selectedVendor.id && v.company?.trim().toLowerCase() === vendorData.name?.trim().toLowerCase()
    );
    if (companyExists) {
      toast({
        title: "Duplicate Company Name",
        description: "This company name already exists for another vendor.",
        variant: "destructive",
      });
      return;
    }

    // ✅ All validations passed, send API request
    try {
      await axios.put(`/api/vendors/${selectedVendor.id}`, {

        company: vendorData.name,
        vendor_name: vendorData.vendor_name,
        contact_person: vendorData.contact,
        email: vendorData.email,
        phone: composedEditPhone,
        country: vendorData.country || null,
        currency: vendorData.currency || null,
        status: vendorData.status,
        rating: vendorData.rating,
        business_number: vendorData.businessNumber || null,
        incorporation_details: vendorData.incorporationDetails || null,
        gst_number: vendorData.gstNumber || null,
        other_tax_details: vendorData.taxDetails || null,
        billing_address: vendorData.billingAddress || null,
        shipping_address: vendorData.shippingAddress || null,
        bank_name: vendorData.bankName || null,
        account_number: vendorData.bankAccountNumber || null,
        ifsc_code: vendorData.bankIfscCode || null,
        branch: vendorData.bankBranch || null,
        vendor_type: vendorData.vendor_type || null,
        notes: vendorData.notes || null,
        tags: vendorData.tags || null,
        updated_at: new Date().toISOString(),

      });


      toast({
        title: "Success",
        description: "Vendor updated successfully",
      });

      await fetchVendors();
      setIsEditDialogOpen(false);
      setSelectedVendor(null);
    } catch (error: any) {
      toast({
        title: "Error updating vendor",
        description: error.message || "Something went wrong",
        variant: "destructive",
      });
    }
  };


  const handleDeleteVendor = async () => {
    if (!selectedVendor) return;

    try {
      const response = await axios.delete(
        `/api/vendors/${selectedVendor.id}`
      );

      toast({
        title: "Success",
        description: response.data?.message || "Vendor deleted successfully",
      });

      await fetchVendors();
      setIsDeleteDialogOpen(false);
      setSelectedVendor(null);

    } catch (error: any) {
      toast({
        title: "Error deleting vendor",
        description: error.response?.data?.message || error.message,
        variant: "destructive",
      });
    }
  };

  const filteredVendors = vendorsData.filter((vendor) => {
    const search = searchTerm.toLowerCase();

    return (
      vendor.vendor_name?.toLowerCase().includes(search) ||
      vendor.contact_person?.toLowerCase().includes(search) ||
      vendor.company?.toLowerCase().includes(search) ||
      vendor.email?.toLowerCase().includes(search) ||
      vendor.phone?.toLowerCase().includes(search) ||
      vendor.vendor_id?.toLowerCase().includes(search)
    );
  });

  const vendorStats = {
    total: vendorsData.length,
    active: vendorsData.filter((v) => (v.status || "Active") === "Active").length,
    premium: vendorsData.filter((v) => v.rating === "Premium").length,
    totalPurchases: vendorsData.reduce((sum, v) => sum + Number(v.total_purchases || 0), 0),
  };

  const vendorInitials = (vendor: Vendor) =>
    (vendor.vendor_name || vendor.company || "?")
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("");

  // Both of these now hit real backend endpoints (VendorController::export /
  // sampleTemplate) instead of building a CSV client-side from whatever's
  // currently loaded in memory — export always reflects the full, current
  // server data, and the sample template is generated from the exact same
  // column list the importer reads, so the two can never drift apart.
  const handleExport = () => {
    window.location.href = "/api/vendors/export";
  };

  const handleDownloadSample = () => {
    window.location.href = "/api/vendors/sample-template";
  };

  const handleImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    try {
      const { data } = await axios.post<ImportResult>("/api/vendors/import", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      });

      setImportResult(data);
      await fetchVendors();
    } catch (error: any) {
      toast({
        title: "Import Failed",
        description: error.response?.data?.message || error.message,
        variant: "destructive",
      });
    } finally {
      event.target.value = "";
    }
  };


  return (
    <Layout>
      <div className="p-8 space-y-8">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-bold text-foreground">Vendors</h1>
            <p className="text-muted-foreground mt-2">
              Manage your vendor relationships
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={handleExport} className="shadow-sm">
              <Download className="h-4 w-4 mr-2" />
              Export
            </Button>
            <Button variant="outline" onClick={handleDownloadSample} title="Download a sample CSV showing the expected import format">
              <FileText className="h-4 w-4 mr-2" />
              Sample Format
            </Button>
            <Button variant="outline" asChild>
              <label htmlFor="import-file" className="cursor-pointer">
                <Upload className="h-4 w-4 mr-2" />
                Import
                <input
                  id="import-file"
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={handleImport}
                />
              </label>
            </Button>
            <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="h-4 w-4 mr-2" />
                  Add Vendor
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Add New Vendor</DialogTitle>
                </DialogHeader>
                <Tabs defaultValue="general" className="w-full">
                  <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="general">General Info</TabsTrigger>
                    <TabsTrigger value="business">Business Info</TabsTrigger>
                    <TabsTrigger value="additional">Additional Info</TabsTrigger>
                  </TabsList>

                  <TabsContent value="general" className="space-y-4 mt-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="customer">Vendor Name </Label>
                        <Input
                          id="customer"
                          value={newVendor.vendor_name}
                          onChange={(e) => setNewVendor({ ...newVendor, vendor_name: e.target.value })}
                          placeholder="Enter vendor name"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="customer">Vendor type</Label>
                        <Select
                          value={newVendor.vendor_type || undefined}
                          onValueChange={(value) =>
                            setNewVendor({ ...newVendor, vendor_type: value })
                          }
                        >
                          <SelectTrigger id="customer_type">
                            <SelectValue placeholder="Select customer type" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Individual">Individual</SelectItem>
                            <SelectItem value="Business/Company">Business/Company</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="company">Company Name</Label>
                        <Input
                          id="company"
                          value={newVendor.name}
                          onChange={(e) => setNewVendor({ ...newVendor, name: e.target.value })}
                          placeholder="Enter company name"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="contact">Contact Person</Label>
                        <Input
                          id="contact"
                          value={newVendor.contact}
                          onChange={(e) => setNewVendor({ ...newVendor, contact: e.target.value })}
                          placeholder="Enter contact person"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="email">Email *</Label>
                        <Input
                          id="email"
                          type="email"
                          value={newVendor.email}
                          onChange={(e) => setNewVendor({ ...newVendor, email: e.target.value })}
                          placeholder="Enter email"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="country">Country *</Label>
                        <CountryCombobox
                          value={newVendor.country}
                          onChange={(country, dial) =>
                            setNewVendor({ ...newVendor, country, ...(dial ? { phoneCode: dial } : {}) })
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="phone">Phone *</Label>
                        <PhoneField
                          dial={newVendor.phoneCode}
                          onDialChange={(phoneCode) => setNewVendor({ ...newVendor, phoneCode })}
                          number={newVendor.phone}
                          onNumberChange={(phone) => setNewVendor({ ...newVendor, phone })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="currency">Currency </Label>
                        <Input
                          id="currency"
                          value={newVendor.currency}
                          onChange={(e) => setNewVendor({ ...newVendor, currency: e.target.value })}
                          placeholder="Enter currency (e.g., INR, USD)"
                          list="currencies-list"
                        />
                        <datalist id="currencies-list">
                          <option value="INR" />
                          <option value="USD" />
                          <option value="GBP" />
                          <option value="EUR" />
                          <option value="AUD" />
                          <option value="CAD" />
                          <option value="JPY" />
                          <option value="CNY" />
                          <option value="SGD" />
                        </datalist>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="rating">Rating</Label>
                        <Select
                          value={newVendor.rating}
                          onValueChange={(value) => setNewVendor({ ...newVendor, rating: value })}
                        >
                          <SelectTrigger id="rating">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Basic">Basic</SelectItem>
                            <SelectItem value="Standard">Standard</SelectItem>
                            <SelectItem value="Premium">Premium</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="status">Status</Label>
                        <Select
                          value={newVendor.status}
                          onValueChange={(value) => setNewVendor({ ...newVendor, status: value })}
                        >
                          <SelectTrigger id="status">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Active">Active</SelectItem>
                            <SelectItem value="Inactive">Inactive</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </TabsContent>

                  <TabsContent value="business" className="space-y-6 mt-4">
                    {/* Business Registration */}
                    <div className="space-y-4">
                      <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Business Registration</h3>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="businessNumber">Business Number / CIN</Label>
                          <Input
                            id="businessNumber"
                            value={newVendor.businessNumber}
                            onChange={(e) => setNewVendor({ ...newVendor, businessNumber: e.target.value })}
                            placeholder="Enter business registration number"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="incorporationDetails">Incorporation Details</Label>
                          <Input
                            id="incorporationDetails"
                            value={newVendor.incorporationDetails}
                            onChange={(e) => setNewVendor({ ...newVendor, incorporationDetails: e.target.value })}
                            placeholder="Enter incorporation details"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Tax Details */}
                    <div className="space-y-4">
                      <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Tax Details</h3>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="gstNumber">GST Number</Label>
                          <Input
                            id="gstNumber"
                            value={newVendor.gstNumber}
                            onChange={(e) => setNewVendor({ ...newVendor, gstNumber: e.target.value })}
                            placeholder="Enter GST number"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="taxDetails">Other Tax Details</Label>
                          <Input
                            id="taxDetails"
                            value={newVendor.taxDetails}
                            onChange={(e) => setNewVendor({ ...newVendor, taxDetails: e.target.value })}
                            placeholder="Enter other tax details (PAN, TAN, etc.)"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Addresses */}
                    <div className="space-y-4">
                      <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Addresses</h3>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="billingAddress">Billing Address *</Label>
                          <Textarea
                            id="billingAddress"
                            value={newVendor.billingAddress}
                            onChange={(e) => {
                              const billingAddress = e.target.value;
                              setNewVendor((v) => ({
                                ...v,
                                billingAddress,
                                shippingAddress: v.shippingSameAsBilling ? billingAddress : v.shippingAddress,
                              }));
                            }}
                            placeholder="Enter complete billing address"
                            rows={3}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="shippingAddress">Shipping Address</Label>
                          <Textarea
                            id="shippingAddress"
                            value={newVendor.shippingAddress}
                            onChange={(e) => setNewVendor({ ...newVendor, shippingAddress: e.target.value })}
                            placeholder="Enter complete shipping address"
                            rows={3}
                            disabled={newVendor.shippingSameAsBilling}
                            className={newVendor.shippingSameAsBilling ? "bg-muted/50 text-muted-foreground" : ""}
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id="shipSameAsBilling"
                          checked={newVendor.shippingSameAsBilling}
                          onCheckedChange={(checked) =>
                            setNewVendor((v) => ({
                              ...v,
                              shippingSameAsBilling: !!checked,
                              shippingAddress: checked ? v.billingAddress : v.shippingAddress,
                            }))
                          }
                        />
                        <Label htmlFor="shipSameAsBilling" className="text-sm font-normal cursor-pointer">
                          Shipping Address is same as Billing Address
                        </Label>
                      </div>
                    </div>

                    {/* Bank Details */}
                    <div className="space-y-4">
                      <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Bank Details</h3>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="bankName">Bank Name</Label>
                          <Input
                            id="bankName"
                            value={newVendor.bankName}
                            onChange={(e) => setNewVendor({ ...newVendor, bankName: e.target.value })}
                            placeholder="Enter bank name"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="bankAccountNumber">Account Number</Label>
                          <Input
                            id="bankAccountNumber"
                            value={newVendor.bankAccountNumber}
                            onChange={(e) => setNewVendor({ ...newVendor, bankAccountNumber: e.target.value })}
                            placeholder="Enter account number"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="bankIfscCode">IFSC Code</Label>
                          <Input
                            id="bankIfscCode"
                            value={newVendor.bankIfscCode}
                            onChange={(e) => setNewVendor({ ...newVendor, bankIfscCode: e.target.value })}
                            placeholder="Enter IFSC code"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="bankBranch">Branch</Label>
                          <Input
                            id="bankBranch"
                            value={newVendor.bankBranch}
                            onChange={(e) => setNewVendor({ ...newVendor, bankBranch: e.target.value })}
                            placeholder="Enter branch name"
                          />
                        </div>
                      </div>
                    </div>
                  </TabsContent>

                  {/* Additional Info Tab */}
                  <TabsContent value="additional" className="space-y-6 mt-4">
                    <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                    </h3>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2 col-span-2">
                        <Label htmlFor="notes">Notes / Remarks</Label>
                        <Textarea
                          id="notes"
                          value={newVendor.notes}
                          onChange={(e) => setNewVendor({ ...newVendor, notes: e.target.value })}
                          placeholder="Enter any notes or remarks"
                          rows={3}
                        />
                      </div>

                      <div className="space-y-2 col-span-2">
                        <Label>Tags / Categories</Label>
                        <Input
                          value={newVendor.tags}
                          onChange={(e) => setNewVendor({ ...newVendor, tags: e.target.value })}
                          placeholder="Enter tags or categories (comma separated)"
                        />
                      </div>

                      <div className="space-y-2 col-span-2">
                        <Label>Attachments</Label>
                        <Input
                          type="file"
                          multiple
                          onChange={(e) => {
                            if (!validateFileList(e.target.files)) { e.target.value = ""; return; }
                            setNewVendor({ ...newVendor, attachments: e.target.files });
                          }}
                        />
                        <p className="text-xs text-muted-foreground">Max file size: {MAX_FILE_SIZE_LABEL} each</p>
                      </div>

                      <div className="space-y-2">
                        <Label>GST Certificate</Label>
                        <Input
                          type="file"
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            if (!validateSingleFile(file)) { e.target.value = ""; return; }
                            setNewVendor({ ...newVendor, gstCertificate: file });
                          }}
                        />
                        <p className="text-xs text-muted-foreground">Max file size: {MAX_FILE_SIZE_LABEL}</p>
                      </div>

                      <div className="space-y-2">
                        <Label>PAN Copy</Label>
                        <Input
                          type="file"
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            if (!validateSingleFile(file)) { e.target.value = ""; return; }
                            setNewVendor({ ...newVendor, panCopy: file });
                          }}
                        />
                        <p className="text-xs text-muted-foreground">Max file size: {MAX_FILE_SIZE_LABEL}</p>
                      </div>

                      <div className="space-y-2">
                        <Label>Agreement</Label>
                        <Input
                          type="file"
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            if (!validateSingleFile(file)) { e.target.value = ""; return; }
                            setNewVendor({ ...newVendor, agreement: file });
                          }}
                        />
                        <p className="text-xs text-muted-foreground">Max file size: {MAX_FILE_SIZE_LABEL}</p>
                      </div>

                      <div className="space-y-2">
                        <Label>KYC Documents</Label>
                        <Input
                          type="file"
                          multiple
                          onChange={(e) => {
                            if (!validateFileList(e.target.files)) { e.target.value = ""; return; }
                            setNewVendor({ ...newVendor, kycDocuments: e.target.files });
                          }}
                        />
                        <p className="text-xs text-muted-foreground">Max file size: {MAX_FILE_SIZE_LABEL} each</p>
                      </div>
                    </div>
                  </TabsContent>
                </Tabs>

                <div className="flex justify-end gap-2 mt-4">
                  <Button variant="outline" onClick={() => setIsAddDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button onClick={handleAddVendor} disabled={isSubmitting}>
                    {isSubmitting ? "Creating..." : "Add Vendor"}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {/* Stats */}
        <div className="grid gap-4 md:grid-cols-4">
          <StatCard title="Total Vendors" value={vendorStats.total} icon={Building2} />
          <StatCard title="Active Vendors" value={vendorStats.active} icon={Users} variant="success" />
          <StatCard title="Premium Vendors" value={vendorStats.premium} icon={Star} variant="accent" />
          <StatCard title="Total Purchases" value={`₹${vendorStats.totalPurchases.toLocaleString("en-IN")}`} icon={IndianRupee} variant="warning" />
        </div>

        {/* Search */}
        <Card className="shadow-sm">
          <CardContent className="pt-6">
            <div className="flex gap-3">
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by vendor name, contact, email, phone, or vendor ID..."
                  className="pl-10 h-10"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <Button variant="outline" onClick={() => setSearchTerm("")} disabled={!searchTerm}>
                Clear
              </Button>
            </div>
            {searchTerm && (
              <p className="text-xs text-muted-foreground mt-2">
                {filteredVendors.length} of {vendorsData.length} vendors match "{searchTerm}"
              </p>
            )}
          </CardContent>
        </Card>

        {/* Vendors Table */}
        <Card className="shadow-sm overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle>All Vendors</CardTitle>
            <Badge variant="secondary" className="font-normal">
              {filteredVendors.length} vendor{filteredVendors.length === 1 ? "" : "s"}
            </Badge>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="text-[11px] uppercase tracking-wide text-muted-foreground">Vendor ID</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wide text-muted-foreground">Vendor</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wide text-muted-foreground">Contact Person</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wide text-muted-foreground">Email</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wide text-muted-foreground">Phone</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wide text-muted-foreground">Country</TableHead>
                  <TableHead className="text-right text-[11px] uppercase tracking-wide text-muted-foreground">Orders</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wide text-muted-foreground">Rating</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wide text-muted-foreground">Status</TableHead>
                  <TableHead className="text-right text-[11px] uppercase tracking-wide text-muted-foreground">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredVendors.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="text-center text-sm text-muted-foreground py-10">
                      {searchTerm ? "No vendors match your search." : "No vendors yet. Click Add Vendor to create one."}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredVendors.map((vendor) => (
                  <TableRow key={vendor.id} className="hover:bg-muted/40 transition-colors">
                    <TableCell className="font-mono text-xs text-muted-foreground">{vendor.vendor_id}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <div className="h-8 w-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-semibold shrink-0">
                          {vendorInitials(vendor)}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{vendor.vendor_name}</p>
                          {vendor.company && vendor.company !== vendor.vendor_name && (
                            <p className="text-xs text-muted-foreground truncate">{vendor.company}</p>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{vendor.contact_person || "—"}</TableCell>
                    <TableCell>
                      {vendor.email ? (
                        <div className="flex items-center gap-1.5 text-muted-foreground">
                          <Mail className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{vendor.email}</span>
                        </div>
                      ) : "—"}
                    </TableCell>
                    <TableCell>
                      {vendor.phone ? (
                        <div className="flex items-center gap-1.5 text-muted-foreground">
                          <Phone className="h-3.5 w-3.5 shrink-0" />
                          <span className="whitespace-nowrap">{vendor.phone}</span>
                        </div>
                      ) : "—"}
                    </TableCell>
                    <TableCell>
                      {vendor.country ? (
                        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                          <Globe2 className="h-3.5 w-3.5 shrink-0" />
                          {vendor.country}
                        </span>
                      ) : "—"}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{vendor.orders_count || 0}</TableCell>
                    <TableCell>{getRatingBadge(vendor.rating || 'Standard')}</TableCell>
                    <TableCell>{getStatusBadge(vendor.status || 'Active')}</TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Dialog>
                          <DialogTrigger asChild>
                            <Button variant="ghost" size="sm" className="hover:bg-blue-50 hover:text-blue-600" title="View"><Eye className="h-4 w-4" /></Button>
                          </DialogTrigger>
                          <DialogContent className="max-w-4xl w-[95vw] max-h-[90vh] overflow-auto">
                            <DialogHeader>
                              <DialogTitle className="text-2xl">
                                {vendor.company} - Vendor Details
                              </DialogTitle>
                            </DialogHeader>

                            <Tabs defaultValue="overview" className="w-full">
                              <TabsList className="grid w-full grid-cols-4">
                                <TabsTrigger value="overview">Overview</TabsTrigger>
                                <TabsTrigger value="general">General Info</TabsTrigger>
                                <TabsTrigger value="business">Business Info</TabsTrigger>
                                <TabsTrigger value="additional">Additional Info</TabsTrigger>
                              </TabsList>

                              <TabsContent value="overview" className="space-y-6 mt-4">
                                <Card>
                                  <CardHeader>
                                    <CardTitle>Contact Information</CardTitle>
                                  </CardHeader>
                                  <CardContent className="grid grid-cols-2 gap-4">
                                    <div>
                                      <p className="text-sm text-muted-foreground">Contact Person</p>
                                      <p className="font-medium">{vendor.contact_person || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Email</p>
                                      <p className="font-medium">{vendor.email || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Phone</p>
                                      <p className="font-medium">{vendor.phone || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Vendor ID</p>
                                      <p className="font-medium">{vendor.vendor_id}</p>
                                    </div>
                                  </CardContent>
                                </Card>

                                <Card>
                                  <CardHeader>
                                    <CardTitle>Purchase Statistics</CardTitle>
                                  </CardHeader>
                                  <CardContent className="grid grid-cols-3 gap-4">
                                    <div>
                                      <p className="text-sm text-muted-foreground">Total Orders</p>
                                      <p className="text-2xl font-bold">{vendor.orders_count || 0}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Total Purchases</p>
                                      <p className="text-2xl font-bold"><Money value={vendor.total_purchases || 0} /></p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Pending Payments</p>
                                      <p className="text-2xl font-bold text-orange-600">
                                         <Money value={vendor.pending_payments || 0} />
                                      </p>
                                    </div>
                                  </CardContent>
                                </Card>

                                <Card>
                                  <CardHeader>
                                    <CardTitle>Status & Rating</CardTitle>
                                  </CardHeader>
                                  <CardContent className="grid grid-cols-2 gap-4">
                                    <div>
                                      <p className="text-sm text-muted-foreground mb-2">Status</p>
                                      {getStatusBadge(vendor.status)}
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground mb-2">Rating</p>
                                      {getRatingBadge(vendor.rating)}
                                    </div>
                                  </CardContent>
                                </Card>
                              </TabsContent>

                              <TabsContent value="general" className="mt-4">
                                <Card>
                                  <CardContent className="grid grid-cols-2 gap-4 pt-6">
                                    <div>
                                      <p className="text-sm text-muted-foreground">Vendor Name</p>
                                      <p className="font-medium">{vendor.vendor_name || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Vendor Type</p>
                                      <p className="font-medium">{vendor.vendor_type || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Company Name</p>
                                      <p className="font-medium">{vendor.company || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Contact Person</p>
                                      <p className="font-medium">{vendor.contact_person || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Email</p>
                                      <p className="font-medium">{vendor.email || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Phone</p>
                                      <p className="font-medium">{vendor.phone || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Country</p>
                                      <p className="font-medium">{vendor.country || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Currency</p>
                                      <p className="font-medium">{vendor.currency || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground mb-1">Rating</p>
                                      {getRatingBadge(vendor.rating)}
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground mb-1">Status</p>
                                      {getStatusBadge(vendor.status)}
                                    </div>
                                  </CardContent>
                                </Card>
                              </TabsContent>

                              <TabsContent value="business" className="space-y-6 mt-4">
                                <Card>
                                  <CardHeader><CardTitle className="text-sm">Business Registration</CardTitle></CardHeader>
                                  <CardContent className="grid grid-cols-2 gap-4">
                                    <div>
                                      <p className="text-sm text-muted-foreground">Business Number / CIN</p>
                                      <p className="font-medium">{vendor.business_number || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Incorporation Details</p>
                                      <p className="font-medium">{vendor.incorporation_details || "—"}</p>
                                    </div>
                                  </CardContent>
                                </Card>

                                <Card>
                                  <CardHeader><CardTitle className="text-sm">Tax Details</CardTitle></CardHeader>
                                  <CardContent className="grid grid-cols-2 gap-4">
                                    <div>
                                      <p className="text-sm text-muted-foreground">GST Number</p>
                                      <p className="font-medium">{vendor.gst_number || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Other Tax Details</p>
                                      <p className="font-medium">{vendor.other_tax_details || "—"}</p>
                                    </div>
                                  </CardContent>
                                </Card>

                                <Card>
                                  <CardHeader><CardTitle className="text-sm">Addresses</CardTitle></CardHeader>
                                  <CardContent className="grid grid-cols-2 gap-4">
                                    <div>
                                      <p className="text-sm text-muted-foreground">Billing Address</p>
                                      <p className="font-medium whitespace-pre-wrap">{vendor.billing_address || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Shipping Address</p>
                                      <p className="font-medium whitespace-pre-wrap">{vendor.shipping_address || "—"}</p>
                                    </div>
                                  </CardContent>
                                </Card>

                                <Card>
                                  <CardHeader><CardTitle className="text-sm">Bank Details</CardTitle></CardHeader>
                                  <CardContent className="grid grid-cols-2 gap-4">
                                    <div>
                                      <p className="text-sm text-muted-foreground">Bank Name</p>
                                      <p className="font-medium">{vendor.bank_name || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Account Number</p>
                                      <p className="font-medium">{vendor.account_number || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">IFSC Code</p>
                                      <p className="font-medium">{vendor.ifsc_code || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Branch</p>
                                      <p className="font-medium">{vendor.branch || "—"}</p>
                                    </div>
                                  </CardContent>
                                </Card>
                              </TabsContent>

                              <TabsContent value="additional" className="space-y-6 mt-4">
                                <Card>
                                  <CardHeader><CardTitle className="text-sm">Notes & Tags</CardTitle></CardHeader>
                                  <CardContent className="space-y-4">
                                    <div>
                                      <p className="text-sm text-muted-foreground">Notes / Remarks</p>
                                      <p className="font-medium whitespace-pre-wrap">{vendor.notes || "—"}</p>
                                    </div>
                                    <div>
                                      <p className="text-sm text-muted-foreground">Tags / Categories</p>
                                      <p className="font-medium">{vendor.tags || "—"}</p>
                                    </div>
                                  </CardContent>
                                </Card>

                                <Card>
                                  <CardHeader className="flex flex-row items-center gap-2">
                                    <Paperclip className="h-4 w-4 text-muted-foreground" />
                                    <CardTitle className="text-sm">Attachments</CardTitle>
                                  </CardHeader>
                                  <CardContent className="space-y-4">
                                    {(() => {
                                      const singleFiles: { label: string; path: string | null | undefined }[] = [
                                        { label: "GST Certificate", path: vendor.gst_certificate },
                                        { label: "PAN Copy", path: vendor.pan_copy },
                                        { label: "Agreement", path: vendor.agreement },
                                      ].filter(f => f.path);
                                      const attachmentPaths = parseFilePaths(vendor.attachments);
                                      const kycPaths = parseFilePaths(vendor.kyc_documents);
                                      const nothing = singleFiles.length === 0 && attachmentPaths.length === 0 && kycPaths.length === 0;

                                      if (nothing) {
                                        return <p className="text-sm text-muted-foreground">No files uploaded for this vendor.</p>;
                                      }

                                      return (
                                        <>
                                          {singleFiles.map(f => (
                                            <div key={f.label}>
                                              <p className="text-xs text-muted-foreground mb-1">{f.label}</p>
                                              <FileLink vendorId={vendor.id} path={f.path as string} />
                                            </div>
                                          ))}
                                          {attachmentPaths.length > 0 && (
                                            <div>
                                              <p className="text-xs text-muted-foreground mb-1">Attachments</p>
                                              <div className="space-y-2">
                                                {attachmentPaths.map(p => <FileLink key={p} vendorId={vendor.id} path={p} />)}
                                              </div>
                                            </div>
                                          )}
                                          {kycPaths.length > 0 && (
                                            <div>
                                              <p className="text-xs text-muted-foreground mb-1">KYC Documents</p>
                                              <div className="space-y-2">
                                                {kycPaths.map(p => <FileLink key={p} vendorId={vendor.id} path={p} />)}
                                              </div>
                                            </div>
                                          )}
                                        </>
                                      );
                                    })()}
                                  </CardContent>
                                </Card>
                              </TabsContent>
                            </Tabs>
                          </DialogContent>
                        </Dialog>
                        <Button variant="ghost" size="sm" className="hover:bg-amber-50 hover:text-amber-600" title="Edit" onClick={() => handleEditVendor(vendor)}>
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="hover:bg-red-50"
                          title="Delete"
                          onClick={() => {
                            setSelectedVendor(vendor);
                            setIsDeleteDialogOpen(true);
                          }}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* Edit Vendor Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Edit Vendor</DialogTitle>
            </DialogHeader>
            <Tabs defaultValue="general" className="w-full">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="general">General Info</TabsTrigger>
                <TabsTrigger value="business">Business Info</TabsTrigger>
                <TabsTrigger value="additional">Additional Info</TabsTrigger>
              </TabsList>

              <TabsContent value="general" className="space-y-4 mt-4">
                <div className="grid grid-cols-2 gap-4">

                  <div className="space-y-2">
                    <Label>Vendor Name </Label>
                    <Input
                      value={editVendor.vendor_name}
                      onChange={(e) =>
                        setEditVendor({ ...editVendor, vendor_name: e.target.value })
                      }
                      placeholder="Enter vendor name"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Vendor Type</Label>
                    <Select
                      value={editVendor.vendor_type || ""}
                      onValueChange={(value) =>
                        setEditVendor({ ...editVendor, vendor_type: value })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select vendor type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Individual">Individual</SelectItem>
                        <SelectItem value="Business/Company">Business/Company</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label>Company Name *</Label>
                    <Input
                      value={editVendor.name}
                      onChange={(e) => setEditVendor({ ...editVendor, name: e.target.value })}
                      placeholder="Enter company name"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Contact Person *</Label>
                    <Input
                      value={editVendor.contact}
                      onChange={(e) => setEditVendor({ ...editVendor, contact: e.target.value })}
                      placeholder="Enter contact person"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Email *</Label>
                    <Input
                      type="email"
                      value={editVendor.email}
                      onChange={(e) => setEditVendor({ ...editVendor, email: e.target.value })}
                      placeholder="Enter email"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Country *</Label>
                    <CountryCombobox
                      value={editVendor.country}
                      onChange={(country, dial) =>
                        setEditVendor({ ...editVendor, country, ...(dial ? { phoneCode: dial } : {}) })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Phone *</Label>
                    <PhoneField
                      dial={editVendor.phoneCode}
                      onDialChange={(phoneCode) => setEditVendor({ ...editVendor, phoneCode })}
                      number={editVendor.phone}
                      onNumberChange={(phone) => setEditVendor({ ...editVendor, phone })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Currency</Label>
                    <Input
                      value={editVendor.currency}
                      onChange={(e) => setEditVendor({ ...editVendor, currency: e.target.value })}
                      placeholder="Enter currency"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Rating</Label>
                    <Select
                      value={editVendor.rating}
                      onValueChange={(value) => setEditVendor({ ...editVendor, rating: value })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Basic">Basic</SelectItem>
                        <SelectItem value="Standard">Standard</SelectItem>
                        <SelectItem value="Premium">Premium</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Status</Label>
                    <Select
                      value={editVendor.status}
                      onValueChange={(value) => setEditVendor({ ...editVendor, status: value })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Active">Active</SelectItem>
                        <SelectItem value="Inactive">Inactive</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="business" className="space-y-6 mt-4">
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Business Registration</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Business Number / CIN</Label>
                      <Input
                        value={editVendor.businessNumber}
                        onChange={(e) => setEditVendor({ ...editVendor, businessNumber: e.target.value })}
                        placeholder="Enter business number"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Incorporation Details</Label>
                      <Input
                        value={editVendor.incorporationDetails}
                        onChange={(e) => setEditVendor({ ...editVendor, incorporationDetails: e.target.value })}
                        placeholder="Enter incorporation details"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Tax Details</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>GST Number</Label>
                      <Input
                        value={editVendor.gstNumber}
                        onChange={(e) => setEditVendor({ ...editVendor, gstNumber: e.target.value })}
                        placeholder="Enter GST number"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Other Tax Details</Label>
                      <Input
                        value={editVendor.taxDetails}
                        onChange={(e) => setEditVendor({ ...editVendor, taxDetails: e.target.value })}
                        placeholder="Enter other tax details"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Addresses</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Billing Address *</Label>
                      <Textarea
                        value={editVendor.billingAddress}
                        onChange={(e) => {
                          const billingAddress = e.target.value;
                          setEditVendor((v) => ({
                            ...v,
                            billingAddress,
                            shippingAddress: v.shippingSameAsBilling ? billingAddress : v.shippingAddress,
                          }));
                        }}
                        placeholder="Enter billing address"
                        rows={3}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Shipping Address</Label>
                      <Textarea
                        value={editVendor.shippingAddress}
                        onChange={(e) => setEditVendor({ ...editVendor, shippingAddress: e.target.value })}
                        placeholder="Enter shipping address"
                        rows={3}
                        disabled={editVendor.shippingSameAsBilling}
                        className={editVendor.shippingSameAsBilling ? "bg-muted/50 text-muted-foreground" : ""}
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="editShipSameAsBilling"
                      checked={editVendor.shippingSameAsBilling}
                      onCheckedChange={(checked) =>
                        setEditVendor((v) => ({
                          ...v,
                          shippingSameAsBilling: !!checked,
                          shippingAddress: checked ? v.billingAddress : v.shippingAddress,
                        }))
                      }
                    />
                    <Label htmlFor="editShipSameAsBilling" className="text-sm font-normal cursor-pointer">
                      Shipping Address is same as Billing Address
                    </Label>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Bank Details</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Bank Name</Label>
                      <Input
                        value={editVendor.bankName}
                        onChange={(e) => setEditVendor({ ...editVendor, bankName: e.target.value })}
                        placeholder="Enter bank name"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Account Number</Label>
                      <Input
                        value={editVendor.bankAccountNumber}
                        onChange={(e) => setEditVendor({ ...editVendor, bankAccountNumber: e.target.value })}
                        placeholder="Enter account number"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>IFSC Code</Label>
                      <Input
                        value={editVendor.bankIfscCode}
                        onChange={(e) => setEditVendor({ ...editVendor, bankIfscCode: e.target.value })}
                        placeholder="Enter IFSC code"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Branch</Label>
                      <Input
                        value={editVendor.bankBranch}
                        onChange={(e) => setEditVendor({ ...editVendor, bankBranch: e.target.value })}
                        placeholder="Enter branch"
                      />
                    </div>
                  </div>
                </div>
              </TabsContent>
              {/* Additional Info Tab */}
              <TabsContent value="additional" className="space-y-6 mt-4">
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                </h3>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2 col-span-2">
                    <Label htmlFor="edit-notes">Notes / Remarks</Label>
                    <Textarea
                      id="edit-notes"
                      value={editVendor.notes}
                      onChange={(e) =>
                        setEditVendor({ ...editVendor, notes: e.target.value })
                      }
                      placeholder="Enter any notes or remarks"
                      rows={3}
                    />
                  </div>

                  <div className="space-y-2 col-span-2">
                    <Label>Tags / Categories</Label>
                    <Input
                      value={editVendor.tags}
                      onChange={(e) =>
                        setEditVendor({ ...editVendor, tags: e.target.value })
                      }
                      placeholder="Enter tags or categories (comma separated)"
                    />
                  </div>

                  <div className="space-y-2 col-span-2">
                    <Label>Attachments</Label>
                    <Input
                      type="file"
                      multiple
                      onChange={(e) => {
                        if (!validateFileList(e.target.files)) { e.target.value = ""; return; }
                        setEditVendor({ ...editVendor, attachments: e.target.files });
                      }}
                    />
                    <p className="text-xs text-muted-foreground">Max file size: {MAX_FILE_SIZE_LABEL} each</p>
                  </div>

                  <div className="space-y-2">
                    <Label>GST Certificate</Label>
                    <Input
                      type="file"
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        if (!validateSingleFile(file)) { e.target.value = ""; return; }
                        setEditVendor({ ...editVendor, gstCertificate: file });
                      }}
                    />
                    <p className="text-xs text-muted-foreground">Max file size: {MAX_FILE_SIZE_LABEL}</p>
                  </div>

                  <div className="space-y-2">
                    <Label>PAN Copy</Label>
                    <Input
                      type="file"
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        if (!validateSingleFile(file)) { e.target.value = ""; return; }
                        setEditVendor({ ...editVendor, panCopy: file });
                      }}
                    />
                    <p className="text-xs text-muted-foreground">Max file size: {MAX_FILE_SIZE_LABEL}</p>
                  </div>

                  <div className="space-y-2">
                    <Label>Agreement</Label>
                    <Input
                      type="file"
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        if (!validateSingleFile(file)) { e.target.value = ""; return; }
                        setEditVendor({ ...editVendor, agreement: file });
                      }}
                    />
                    <p className="text-xs text-muted-foreground">Max file size: {MAX_FILE_SIZE_LABEL}</p>
                  </div>

                  <div className="space-y-2">
                    <Label>KYC Documents</Label>
                    <Input
                      type="file"
                      multiple
                      onChange={(e) => {
                        if (!validateFileList(e.target.files)) { e.target.value = ""; return; }
                        setEditVendor({ ...editVendor, kycDocuments: e.target.files });
                      }}
                    />
                    <p className="text-xs text-muted-foreground">Max file size: {MAX_FILE_SIZE_LABEL} each</p>
                  </div>
                </div>
              </TabsContent>
            </Tabs>
            <div className="flex justify-end gap-2 mt-4">
              <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleUpdateVendor}>
                Update Vendor
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation Dialog */}
        <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete Vendor</DialogTitle>
            </DialogHeader>
            <p className="text-muted-foreground">
              Are you sure you want to delete <strong>{selectedVendor?.company}</strong>? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2 mt-4">
              <Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={handleDeleteVendor}>
                Delete
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={!!importResult} onOpenChange={(open) => !open && setImportResult(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Import complete</DialogTitle>
            </DialogHeader>
            {importResult && (
              <div className="space-y-3">
                <div className="grid grid-cols-4 gap-2 text-center rounded-md border p-3">
                  <div>
                    <div className="text-lg font-semibold">{importResult.total}</div>
                    <div className="text-xs text-muted-foreground">Total</div>
                  </div>
                  <div>
                    <div className="text-lg font-semibold text-green-700">{importResult.imported}</div>
                    <div className="text-xs text-muted-foreground">Imported</div>
                  </div>
                  <div>
                    <div className="text-lg font-semibold text-destructive">{importResult.failed}</div>
                    <div className="text-xs text-muted-foreground">Failed</div>
                  </div>
                  <div>
                    <div className="text-lg font-semibold text-amber-600">{importResult.duplicates.length}</div>
                    <div className="text-xs text-muted-foreground">Duplicates</div>
                  </div>
                </div>

                {importResult.errors.length > 0 && (
                  <div>
                    <div className="text-sm font-medium mb-1">Failed rows — what's missing</div>
                    <div className="max-h-40 overflow-y-auto space-y-1">
                      {importResult.errors.map((e, idx) => (
                        <div key={idx} className="text-xs rounded bg-destructive/10 text-destructive p-2">
                          Row {e.row}{e.vendor_name ? ` (${e.vendor_name})` : ""}: {(e.messages ?? []).join("; ")}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {importResult.duplicates.length > 0 && (
                  <div>
                    <div className="text-sm font-medium mb-1">Skipped — already exist</div>
                    <div className="max-h-32 overflow-y-auto space-y-1">
                      {importResult.duplicates.map((d, idx) => (
                        <div key={idx} className="text-xs rounded bg-amber-500/10 text-amber-700 p-2">
                          Row {d.row} ({d.vendor_name}) — matches {d.matched}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
};

export default Vendors;
