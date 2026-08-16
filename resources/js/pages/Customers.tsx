import Layout from "@/components/Layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, Plus, Mail, Phone, Pencil, Trash2, RotateCcw, Eye, DollarSign, Clock, CreditCard, Download, Upload, FileText } from "lucide-react";
import axios from "axios";
import { Money } from "@/components/Money";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/components/ui/tabs";

import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useState, useEffect, useRef } from "react";
import CustomerDetailDialog from "@/components/customers/CustomerDetailDialog";
import { CountryCombobox } from "@/components/vendor/CountryCombobox";
import { PhoneField } from "@/components/vendor/PhoneField";
import { findCountryByName, validatePhoneDigits } from "@/lib/countries";

interface Customer {
  id: string;
  customer_name: string;
  customer_code: string;
  contact_person: string | null;
  email: string | null;
  billing_address: string | null;
  shipping_address: string | null;
  country: string | null;
  currency: string | null;
  gst_number?: string | null;
  status: string;
  customer_type?: string | null;
  primary_contact?: string | null;
  mobile?: string | null;
  mobileCode?: string;
  company_name?: string | null;
  pan_number?: string | null;
  cin?: string | null;
  industry_type?: string | null;
  website?: string | null;
  address_line1?: string | null;
  address_line2?: string | null;
  city?: string;
  state?: string;
  postal_code?: string;
  sameAsBilling?: boolean;
  separateShipping?: boolean;

  shipping_address_line1?: string | null;
  shipping_address_line2?: string | null;
  shipping_city?: string;
  shipping_state?: string;
  shipping_country?: string | null;
  shipping_postal_code?: string;
}

interface CustomerDetailDialogProps {
  customer: Customer | null; // ✅ allow null
  open: boolean;
  onOpenChange: (open: boolean) => void;
}



interface ImportRowIssue {
  row: number;
  customer_name: string;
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

const Customers = () => {
  const { toast } = useToast();
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [refundsByCustomer, setRefundsByCustomer] = useState<Record<string, { count: number; total: number }>>({});
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const [newCustomer, setNewCustomer] = useState<Partial<Customer> & {
    sameAsBilling: boolean;
    separateShipping: boolean;
    city?: string;
    state?: string;
    postal_code?: string;
  }>({
    customer_name: "",
    customer_type: undefined,
    contact_person: "",
    primary_contact: "",
    mobile: "",
    mobileCode: "+91",
    email: "",
    billing_address: "",
    shipping_address: "",
    address_line1: "",
    address_line2: "",
    city: "",
    state: "",
    postal_code: "",
    country: "",
    currency: "",
    gst_number: "",
    status: "Active",
    company_name: "",
    pan_number: "",
    cin: "",
    industry_type: "",
    website: "",
    sameAsBilling: false,
    separateShipping: false,

    shipping_address_line1: "",
    shipping_address_line2: "",
    shipping_city: "",
    shipping_state: "",
    shipping_country: "",
    shipping_postal_code: "",
  });


  // Fetch customers and refund data

  const [financialData, setFinancialData] = useState({ totalSales: 0, pendingPayments: 0, creditBalance: 0 });

  useEffect(() => {
    fetchCustomers();
    loadRefundData();
    loadFinancialData();
  }, []);

  const loadFinancialData = async () => {
    try {
      // Fetch invoices and credit notes in parallel
      const [invoicesRes, creditNotesRes] = await Promise.all([
        fetch("/api/invoices"),
        fetch("/api/credit-notes"),
      ]);

      // Check response status
      if (!invoicesRes.ok) throw new Error("Failed to fetch invoices");
      if (!creditNotesRes.ok) throw new Error("Failed to fetch credit notes");

      // Parse JSON
      const invoicesData = await invoicesRes.json();
      const creditNotesData = await creditNotesRes.json();


      // Normalize invoices
      const invoices = Array.isArray(invoicesData)
        ? invoicesData
        : Array.isArray(invoicesData?.data)
          ? invoicesData.data
          : [];

      // Normalize credit notes safely
      let creditNotes = [];

      if (Array.isArray(creditNotesData)) {
        creditNotes = creditNotesData;
      } else if (Array.isArray(creditNotesData?.data)) {
        creditNotes = creditNotesData.data;
      } else if (Array.isArray(creditNotesData?.creditNotes)) {
        creditNotes = creditNotesData.creditNotes;
      }

      // Calculate total sales
      const totalSales = invoices.reduce(
        (sum, i) => sum + Number(i.total_amount || 0),
        0
      );

      // Calculate total paid
      const totalPaid = invoices.reduce(
        (sum, i) => sum + Number(i.amount_paid || 0),
        0
      );

      // Calculate credit balance safely
      const creditBalance = creditNotes
        .filter((cn) => (cn.status || "").toLowerCase() !== "cancelled")
        .reduce(
          (sum, cn) =>
            sum +
            (Number(cn.total_amount || 0) - Number(cn.applied_amount || 0)),
          0
        );


      // Update state
      setFinancialData({
        totalSales,
        pendingPayments: totalSales - totalPaid,
        creditBalance,
      });
    } catch (error) {
      console.error("Failed to load financial data:", error);

      setFinancialData({
        totalSales: 0,
        pendingPayments: 0,
        creditBalance: 0,
      });
    }
  };

  // Load refund data from localStorage
  const loadRefundData = () => {
    try {
      const saved = localStorage.getItem("orderRefunds");
      if (saved) {
        const refunds = JSON.parse(saved);
        const refundMap: Record<string, { count: number; total: number }> = {};

        refunds.forEach((refund: any) => {
          if (refund.status === "processed") {
            const customerName = refund.customerName;
            if (!refundMap[customerName]) {
              refundMap[customerName] = { count: 0, total: 0 };
            }
            refundMap[customerName].count += 1;
            refundMap[customerName].total += refund.refundAmount || 0;
          }
        });

        setRefundsByCustomer(refundMap);
      }
    } catch (e) {
      console.error("Failed to load refund data:", e);
    }
  };

  const fetchCustomers = async () => {
    setLoading(true);

    try {
      const { data } = await axios.get("/api/customers");

      // Handle both possible API formats:
      // 1. Direct array []
      // 2. { data: [] }
      const customersList = Array.isArray(data) ? data : data?.data ?? [];

      setCustomers(customersList);
    } catch (error: any) {
      toast({
        title: "Error",
        description:
          error.response?.data?.message ||
          error.message ||
          "Failed to fetch customers",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleExportCustomers = () => {
    window.location.href = "/api/customers/export";
  };

  const handleDownloadCustomerSample = () => {
    window.location.href = "/api/customers/sample-template";
  };

  const handleImportCustomers = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    try {
      const { data } = await axios.post<ImportResult>("/api/customers/import", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setImportResult(data);
      await fetchCustomers();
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

  const generateCustomerCode = () => {
    if (!customers.length) return "CUST-001";

    const maxNumber = Math.max(
      ...customers.map((cust) => {
        const match = cust.customer_code?.match(/\d+$/);
        return match ? parseInt(match[0], 10) : 0;
      })
    );

    const nextNumber = maxNumber + 1;

    return `CUST-${String(nextNumber).padStart(3, "0")}`;
  };

  const getStatusBadge = (status: string) => {
    return (
      <Badge variant={status === "Active" ? "default" : "outline"}>
        {status}
      </Badge>
    );
  };

  const handleAddCustomer = async (e?: any) => {
    e?.preventDefault?.();
    if (submittingRef.current || isSubmitting) return;

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const missingFields: string[] = [];

      if (!(newCustomer.customer_name ?? "").trim()) missingFields.push("Name");
      if (!(newCustomer.email ?? "").trim()) missingFields.push("Email");
      if (!(newCustomer.mobile ?? "").trim()) missingFields.push("Mobile");

      // Required address fields
      if (!(newCustomer.address_line1 ?? "").trim()) missingFields.push("Address Line 1");
      if (!(newCustomer.city ?? "").trim()) missingFields.push("City");
      if (!(newCustomer.state ?? "").trim()) missingFields.push("State");
      if (!(newCustomer.country ?? "").trim()) missingFields.push("Country");
      if (!(newCustomer.postal_code ?? "").trim()) missingFields.push("Postal Code");

      if (!(newCustomer.shipping_address_line1 ?? "").trim())
        missingFields.push("Shipping Address Line 1");

      if (!(newCustomer.shipping_city ?? "").trim())
        missingFields.push("Shipping City");

      if (!(newCustomer.shipping_state ?? "").trim())
        missingFields.push("Shipping State");

      if (!(newCustomer.shipping_country ?? "").trim())
        missingFields.push("Shipping Country");

      if (!(newCustomer.shipping_postal_code ?? "").trim())
        missingFields.push("Shipping Postal Code");

      const phoneError = validatePhoneDigits(newCustomer.country || "", newCustomer.mobile || "");
      if (phoneError) {
        toast({
          title: "Invalid Phone Number",
          description: phoneError,
          variant: "destructive",
        });
        submittingRef.current = false;
        setIsSubmitting(false);
        return;
      }
      const composedMobile = `${newCustomer.mobileCode || "+91"} ${newCustomer.mobile || ""}`.trim();

      // Only validate GST if the field is non-empty
      if (newCustomer.gst_number && newCustomer.gst_number.trim() !== "") {
        const gstNumber = newCustomer.gst_number.trim().toUpperCase();
        const gstRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

        if (!gstRegex.test(gstNumber)) {
          toast({
            title: "Invalid GST Number",
            description: "GST number must be 15 characters in correct format (e.g., 27ABCDE1234F1Z5)",
            variant: "destructive",
          });
          submittingRef.current = false;   // ✅ ADD THIS
          setIsSubmitting(false);
          return;
        }
      }


      const postalCodeRegex = /^\d{5,6}$/;
      if (newCustomer.postal_code && !postalCodeRegex.test(newCustomer.postal_code)) {
        toast({
          title: "Invalid Postal Code",
          description: "Postal code must be 5 or 6 digits",
          variant: "destructive",
        });
        submittingRef.current = false;   // ✅ ADD THIS
        setIsSubmitting(false);
        return;
      }

      const shippingPostalRegex = /^\d{5,6}$/;
      if (
        newCustomer.shipping_postal_code &&
        !shippingPostalRegex.test(newCustomer.shipping_postal_code)
      ) {
        toast({
          title: "Invalid Shipping Postal Code",
          description: "Postal code must be 5 or 6 digits",
          variant: "destructive",
        });
        submittingRef.current = false;   // ✅ ADD THIS
        setIsSubmitting(false);
        return;
      }

      // Email format validation
      if (newCustomer.email) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(newCustomer.email)) {
          toast({
            title: "Invalid Email",
            description: "Please enter correct Email",
            variant: "destructive",
          });
          submittingRef.current = false;   // ✅ ADD THIS
          setIsSubmitting(false);
          return;
        }
      }

      if (missingFields.length > 0) {
        toast({
          title: "Missing Required Fields",
          description: `Please fill in: ${missingFields.join(", ")}`,
          variant: "destructive",
        });
        submittingRef.current = false;   // ✅ ADD THIS
        setIsSubmitting(false);
        return;
      }

      // 🔎 Duplicate Validation

      // Email duplicate check
      const emailExists = customers.some(
        (cust) =>
          cust.email &&
          newCustomer.email &&
          cust.email.toLowerCase() === newCustomer.email.toLowerCase()
      );

      if (emailExists) {
        toast({
          title: "Duplicate Email",
          description: "This email is already registered.",
          variant: "destructive",
        });
        submittingRef.current = false;   // ✅ ADD THIS
        setIsSubmitting(false);
        return;
      }

      // Mobile duplicate check — compared with country code included, since
      // that's how the number is stored.
      const mobileExists = customers.some(
        (cust) =>
          cust.mobile &&
          newCustomer.mobile &&
          cust.mobile === composedMobile
      );

      if (mobileExists) {
        toast({
          title: "Duplicate Mobile Number",
          description: "This mobile number is already registered.",
          variant: "destructive",
        });
        submittingRef.current = false;   // ✅ ADD THIS
        setIsSubmitting(false);
        return;
      }

      // Company name duplicate check (optional field)
      if (newCustomer.company_name?.trim()) {
        const companyExists = customers.some(
          (cust) =>
            cust.company_name &&
            cust.company_name.toLowerCase() ===
            newCustomer.company_name?.toLowerCase()
        );

        if (companyExists) {
          toast({
            title: "Duplicate Company Name",
            description: "This company name already exists.",
            variant: "destructive",
          });
          submittingRef.current = false;   // ✅ ADD THIS
          setIsSubmitting(false);
          return;
        }
      }

      await axios.post("/api/customers", {
        ...newCustomer,
        mobile: composedMobile,
        customer_code: generateCustomerCode(),
        same_as_billing: newCustomer.sameAsBilling,
      });

      toast({
        title: "Success",
        description: "Customer added successfully",
      });

      // Reset form
      setNewCustomer({
        customer_name: "",
        customer_type: "",
        contact_person: "",
        mobile: "",
        mobileCode: "+91",
        email: "",
        billing_address: "",
        shipping_address: "",
        address_line1: "",
        address_line2: "",
        country: "",
        currency: "",
        gst_number: "",
        status: "Active",
        company_name: "",
        pan_number: "",
        cin: "",
        industry_type: "",
        website: "",
        sameAsBilling: false,
        separateShipping: false,

        shipping_address_line1: "",
        shipping_address_line2: "",
        shipping_city: "",
        shipping_state: "",
        shipping_country: "",
        shipping_postal_code: "",
      });


      setIsAddDialogOpen(false);
      setSearchTerm("");
      fetchCustomers();
    } catch (error: any) {
      toast({
        title: "Error",
        description:
          error.response?.data?.message ||
          error.message ||
          "Failed to add customer",
        variant: "destructive",
      });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleEditCustomer = async () => {

    if (!selectedCustomer) return;

    const missingFields: string[] = [];

    if (!(selectedCustomer.customer_name ?? "").trim()) missingFields.push("Name");
    if (!(selectedCustomer.email ?? "").trim()) missingFields.push("Email");
    if (!(selectedCustomer.mobile ?? "").trim()) missingFields.push("Mobile");

    // Required address fields
    if (!(selectedCustomer.address_line1 ?? "").trim()) missingFields.push("Address Line 1");
    if (!(selectedCustomer.city ?? "").trim()) missingFields.push("City");
    if (!(selectedCustomer.state ?? "").trim()) missingFields.push("State");
    if (!(selectedCustomer.country ?? "").trim()) missingFields.push("Country");
    if (!(selectedCustomer.postal_code ?? "").trim()) missingFields.push("Postal Code");

    if (!(selectedCustomer.shipping_address_line1 ?? "").trim())
      missingFields.push("Shipping Address Line 1");

    if (!(selectedCustomer.shipping_city ?? "").trim())
      missingFields.push("Shipping City");

    if (!(selectedCustomer.shipping_state ?? "").trim())
      missingFields.push("Shipping State");

    if (!(selectedCustomer.shipping_country ?? "").trim())
      missingFields.push("Shipping Country");

    if (!(selectedCustomer.shipping_postal_code ?? "").trim())
      missingFields.push("Shipping Postal Code");

    // Phone validation
    const phoneError = validatePhoneDigits(selectedCustomer.country || "", selectedCustomer.mobile || "");
    if (phoneError) {
      toast({
        title: "Invalid Phone Number",
        description: phoneError,
        variant: "destructive",
      });
      return;
    }
    const composedEditMobile = `${selectedCustomer.mobileCode || "+91"} ${selectedCustomer.mobile || ""}`.trim();

    // GST validation (only if provided)
    if (selectedCustomer.gst_number?.trim()) {
      const gstNumber = selectedCustomer.gst_number.trim().toUpperCase();
      const gstRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

      if (!gstRegex.test(gstNumber)) {
        toast({
          title: "Invalid GST Number",
          description:
            "GST number must be 15 characters in correct format (e.g., 27ABCDE1234F1Z5)",
          variant: "destructive",
        });
        return;
      }
    }

    // Postal Code validation
    const postalCodeRegex = /^\d{5,6}$/;
    if (selectedCustomer.postal_code && !postalCodeRegex.test(selectedCustomer.postal_code)) {
      toast({
        title: "Invalid Postal Code",
        description: "Postal code must be 5 or 6 digits",
        variant: "destructive",
      });
      return;
    }

    const shippingPostalRegex = /^\d{5,6}$/;
    if (
      selectedCustomer.shipping_postal_code &&
      !shippingPostalRegex.test(selectedCustomer.shipping_postal_code)
    ) {
      toast({
        title: "Invalid Shipping Postal Code",
        description: "Postal code must be 5 or 6 digits",
        variant: "destructive",
      });
      return;
    }

    // Email validation
    if (selectedCustomer.email) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(selectedCustomer.email)) {
        toast({
          title: "Invalid Email",
          description: "Please enter correct Email",
          variant: "destructive",
        });
        return;
      }
    }

    // Missing required fields
    if (missingFields.length > 0) {
      toast({
        title: "Missing Required Fields",
        description: `Please fill in: ${missingFields.join(", ")}`,
        variant: "destructive",
      });
      return;
    }

    const emailExists = customers.some(
      (cust) =>
        cust.id !== selectedCustomer.id &&
        cust.email?.trim().toLowerCase() === selectedCustomer.email?.trim().toLowerCase()
    );

    if (emailExists) {
      toast({
        title: "Duplicate Email",
        description: "This email is already registered.",
        variant: "destructive",
      });
      return;
    }

    const mobileExists = customers.some(
      (cust) =>
        cust.id !== selectedCustomer.id &&
        cust.mobile?.trim() === composedEditMobile
    );

    if (mobileExists) {
      toast({
        title: "Duplicate Mobile Number",
        description: "This mobile number is already registered.",
        variant: "destructive",
      });
      return;
    }

    if (selectedCustomer.company_name?.trim()) {
      const companyExists = customers.some(
        (cust) =>
          cust.id !== selectedCustomer.id &&
          cust.company_name?.trim().toLowerCase() === selectedCustomer.company_name?.trim().toLowerCase()
      );

      if (companyExists) {
        toast({
          title: "Duplicate Company Name",
          description: "This company name already exists.",
          variant: "destructive",
        });
        return;
      }
    }


    try {
      await axios.put(`/api/customers/${selectedCustomer.id}`, {
        customer_name: selectedCustomer.customer_name,
        customer_type: selectedCustomer.customer_type || "",
        contact_person: selectedCustomer.contact_person || "",
        email: selectedCustomer.email || "",
        mobile: composedEditMobile,
        billing_address: selectedCustomer.billing_address || "",
        shipping_address_line1: selectedCustomer.shipping_address_line1 || "",
        shipping_address_line2: selectedCustomer.shipping_address_line2 || "",
        shipping_city: selectedCustomer.shipping_city || "",
        shipping_state: selectedCustomer.shipping_state || "",
        shipping_country: selectedCustomer.shipping_country || "",
        shipping_postal_code: selectedCustomer.shipping_postal_code || "",
        address_line1: selectedCustomer.address_line1 || "",
        address_line2: selectedCustomer.address_line2 || "",
        city: selectedCustomer.city || "",
        state: selectedCustomer.state || "",
        country: selectedCustomer.country || "",
        postal_code: selectedCustomer.postal_code || "",
        currency: selectedCustomer.currency || "",
        status: selectedCustomer.status || "Active",
        company_name: selectedCustomer.company_name || "",
        gst_number: selectedCustomer.gst_number || "",
        pan_number: selectedCustomer.pan_number || "",
        cin: selectedCustomer.cin || "",
        industry_type: selectedCustomer.industry_type || "",
        website: selectedCustomer.website || "",

        same_as_billing: Boolean(selectedCustomer.sameAsBilling),
      });

      toast({
        title: "Success",
        description: "Customer updated successfully",
      });

      setIsEditDialogOpen(false);
      setSelectedCustomer(null);
      fetchCustomers();
    } catch (error: any) {
      toast({
        title: "Error",
        description:
          error.response?.data?.message ||
          error.message ||
          "Failed to update customer",
        variant: "destructive",
      });
    }
  };


  const handleDeleteCustomer = async (id: string) => {
    if (!confirm("Are you sure you want to delete this customer?")) return;

    try {
      await axios.delete(`/api/customers/${id}`);

      toast({
        title: "Success",
        description: "Customer deleted successfully",
      });

      fetchCustomers();
    } catch (error: any) {
      toast({
        title: "Error",
        description:
          error.response?.data?.message ||
          error.message ||
          "Failed to delete customer",
        variant: "destructive",
      });
    }
  };


  const filteredCustomers = customers.filter((customer) =>
    customer.customer_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    customer.customer_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
    customer.email?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <Layout>
      <div className="p-8 space-y-8">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-bold text-foreground">Customers</h1>
            <p className="text-muted-foreground mt-2">
              Manage your customer relationships
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={handleExportCustomers} className="shadow-sm">
              <Download className="h-4 w-4 mr-2" />
              Export
            </Button>
            <Button variant="outline" onClick={handleDownloadCustomerSample} title="Download a sample CSV showing the expected import format">
              <FileText className="h-4 w-4 mr-2" />
              Sample Format
            </Button>
            <Button variant="outline" asChild>
              <label htmlFor="customer-import-file" className="cursor-pointer">
                <Upload className="h-4 w-4 mr-2" />
                Import
                <input
                  id="customer-import-file"
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={handleImportCustomers}
                />
              </label>
            </Button>
            <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="h-4 w-4 mr-2" />
                Add Customer
              </Button>
            </DialogTrigger>

            <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Add New Customer</DialogTitle>
              </DialogHeader>

              <Tabs defaultValue="general" className="w-full">
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="general">General Info</TabsTrigger>
                  <TabsTrigger value="address">Address Details</TabsTrigger>
                  <TabsTrigger value="business">Business Details</TabsTrigger>
                </TabsList>

                {/* ================= GENERAL INFO ================= */}
                <TabsContent value="general" className="space-y-4 mt-4">
                  <div className="grid grid-cols-2 gap-4">

                    <div className="space-y-2">
                      <Label htmlFor="customer_name">Customer Name *</Label>
                      <Input
                        id="customer_name"
                        value={newCustomer.customer_name}
                        onChange={(e) =>
                          setNewCustomer({ ...newCustomer, customer_name: e.target.value })
                        }
                        placeholder="Enter customer name"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="customer_type">Customer Type</Label>
                      <Select
                        value={newCustomer.customer_type || undefined}
                        onValueChange={(value) =>
                          setNewCustomer({ ...newCustomer, customer_type: value })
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
                      <Label htmlFor="primary_contact">Primary Contact Person</Label>
                      <Input
                        id="primary_contact"
                        value={newCustomer.contact_person || ""}
                        onChange={(e) =>
                          setNewCustomer({ ...newCustomer, contact_person: e.target.value })
                        }
                        placeholder="Enter primary contact person"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="mobile">Mobile Number *</Label>
                      <PhoneField
                        dial={newCustomer.mobileCode || "+91"}
                        onDialChange={(mobileCode) => setNewCustomer({ ...newCustomer, mobileCode })}
                        number={newCustomer.mobile || ""}
                        onNumberChange={(mobile) => setNewCustomer({ ...newCustomer, mobile })}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="currency">Currency *</Label>
                      <Input
                        id="currency"
                        value={newCustomer.currency || ""}
                        onChange={(e) =>
                          setNewCustomer({ ...newCustomer, currency: e.target.value })
                        }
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
                      <Label htmlFor="email">Email *</Label>
                      <Input
                        id="email"
                        type="email"
                        value={newCustomer.email || ""}
                        onChange={(e) =>
                          setNewCustomer({ ...newCustomer, email: e.target.value })
                        }
                        placeholder="Enter email"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="status">Status</Label>
                      <Select
                        value={newCustomer.status}
                        onValueChange={(value) =>
                          setNewCustomer({ ...newCustomer, status: value })
                        }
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

                <TabsContent value="address" className="space-y-6 mt-4">

                  {/* BILLING ADDRESS */}
                  <div className="border rounded-lg p-4 space-y-4">
                    <h3 className="text-lg font-semibold">Billing Address</h3>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                      <div className="space-y-2">
                        <Label>Address Line 1 *</Label>
                        <Input
                          value={newCustomer.address_line1 || ""}
                          onChange={(e) => {
                            const value = e.target.value;
                            setNewCustomer((prev) => ({
                              ...prev,
                              address_line1: value,
                              ...(prev.sameAsBilling ? { shipping_address_line1: value } : {}),
                            }));
                          }}
                          placeholder="Enter address line 1"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Address Line 2 (Optional)</Label>
                        <Input
                          value={newCustomer.address_line2 || ""}
                          onChange={(e) => {
                            const value = e.target.value;
                            setNewCustomer((prev) => ({
                              ...prev,
                              address_line2: value,
                              ...(prev.sameAsBilling ? { shipping_address_line2: value } : {}),
                            }));
                          }}
                          placeholder="Enter address line 2"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="city">City *</Label>
                        <Input
                          id="city"
                          value={newCustomer.city}
                          onChange={(e) => {
                            const value = e.target.value;
                            setNewCustomer((prev) => ({
                              ...prev,
                              city: value,
                              ...(prev.sameAsBilling ? { shipping_city: value } : {}),
                            }));
                          }}
                          placeholder="Enter City"
                        />
                      </div>


                      <div className="space-y-2">
                        <Label>State *</Label>
                        <Input
                          value={newCustomer.state || ""}
                          onChange={(e) => {
                            const value = e.target.value;
                            setNewCustomer((prev) => ({
                              ...prev,
                              state: value,
                              ...(prev.sameAsBilling ? { shipping_state: value } : {}),
                            }));
                          }}
                          placeholder="Enter State"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="country">Country *</Label>
                        <CountryCombobox
                          value={newCustomer.country || ""}
                          onChange={(country, dial) =>
                            setNewCustomer((prev) => ({
                              ...prev,
                              country,
                              ...(dial ? { mobileCode: dial } : {}),
                              ...(prev.sameAsBilling ? { shipping_country: country } : {}),
                            }))
                          }
                        />
                      </div>


                      <div className="space-y-2">
                        <Label>Postal Code *</Label>
                        <Input
                          value={newCustomer.postal_code || ""}
                          onChange={(e) => {
                            const value = e.target.value;
                            setNewCustomer((prev) => ({
                              ...prev,
                              postal_code: value,
                              ...(prev.sameAsBilling ? { shipping_postal_code: value } : {}),
                            }));
                          }}
                          placeholder="Enter Postal Code"
                        />
                      </div>
                    </div>
                  </div>

                  {/* SHIPPING ADDRESS */}
                  <div className="border rounded-lg p-4 space-y-4">

                    <div className="flex items-center justify-between">
                      <h3 className="text-lg font-semibold">Shipping Address</h3>

                      <label className="inline-flex items-center space-x-2">
                        <input
                          type="checkbox"
                          checked={newCustomer.sameAsBilling || false}
                          onChange={(e) => {
                            const checked = e.target.checked;

                            setNewCustomer({
                              ...newCustomer,
                              sameAsBilling: checked,

                              shipping_address_line1: checked
                                ? newCustomer.address_line1
                                : "",

                              shipping_address_line2: checked
                                ? newCustomer.address_line2
                                : "",

                              shipping_city: checked
                                ? newCustomer.city
                                : "",

                              shipping_state: checked
                                ? newCustomer.state
                                : "",

                              shipping_country: checked
                                ? newCustomer.country
                                : "",

                              shipping_postal_code: checked
                                ? newCustomer.postal_code
                                : "",
                            });
                          }}
                        />

                        <span>Same as Billing</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                      <div className="space-y-2">
                        <Label>Address Line 1 *</Label>
                        <Input
                          disabled={newCustomer.sameAsBilling}
                          value={newCustomer.shipping_address_line1 || ""}
                          onChange={(e) =>
                            setNewCustomer({
                              ...newCustomer,
                              shipping_address_line1: e.target.value,
                            })
                          }
                          placeholder="Enter Address Line 1"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Address Line 2</Label>
                        <Input
                          disabled={newCustomer.sameAsBilling}
                          value={newCustomer.shipping_address_line2 || ""}
                          onChange={(e) =>
                            setNewCustomer({
                              ...newCustomer,
                              shipping_address_line2: e.target.value,
                            })
                          }
                          placeholder="Enter Address Line 2"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>City *</Label>
                        <Input
                          disabled={newCustomer.sameAsBilling}
                          value={newCustomer.shipping_city || ""}
                          onChange={(e) =>
                            setNewCustomer({
                              ...newCustomer,
                              shipping_city: e.target.value,
                            })
                          }
                          placeholder="Enter City"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>State *</Label>
                        <Input
                          disabled={newCustomer.sameAsBilling}
                          value={newCustomer.shipping_state || ""}
                          onChange={(e) =>
                            setNewCustomer({
                              ...newCustomer,
                              shipping_state: e.target.value,
                            })
                          }
                          placeholder="Enter State"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Country *</Label>
                        <CountryCombobox
                          disabled={newCustomer.sameAsBilling}
                          value={newCustomer.shipping_country || ""}
                          onChange={(shipping_country) =>
                            setNewCustomer({ ...newCustomer, shipping_country })
                          }
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Postal Code *</Label>
                        <Input
                          disabled={newCustomer.sameAsBilling}
                          value={newCustomer.shipping_postal_code || ""}
                          onChange={(e) =>
                            setNewCustomer({
                              ...newCustomer,
                              shipping_postal_code: e.target.value,
                            })
                          }
                          placeholder="Enter Postal Code"
                        />
                      </div>

                    </div>
                  </div>

                </TabsContent>

                {/* ================= BUSINESS DETAILS ================= */}
                <TabsContent value="business" className="space-y-4 mt-4">
                  <div className="grid grid-cols-2 gap-4">

                    <div className="space-y-2">
                      <Label htmlFor="company_name">Company Name</Label>
                      <Input
                        id="company_name"
                        value={newCustomer.company_name || ""}
                        onChange={(e) =>
                          setNewCustomer({ ...newCustomer, company_name: e.target.value })
                        }
                        placeholder="Enter company name"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="gst">GST Number</Label>
                      <Input
                        id="gst"
                        value={newCustomer.gst_number || ""}
                        onChange={(e) =>
                          setNewCustomer({ ...newCustomer, gst_number: e.target.value })
                        }
                        placeholder="Enter GST number"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="pan">PAN Number</Label>
                      <Input
                        id="pan"
                        value={newCustomer.pan_number || ""}
                        onChange={(e) =>
                          setNewCustomer({ ...newCustomer, pan_number: e.target.value })
                        }
                        placeholder="Enter PAN number"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="cin">CIN (Optional)</Label>
                      <Input
                        id="cin"
                        value={newCustomer.cin || ""}
                        onChange={(e) =>
                          setNewCustomer({ ...newCustomer, cin: e.target.value })
                        }
                        placeholder="Enter CIN"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="industry">Industry Type</Label>
                      <Input
                        id="industry"
                        value={newCustomer.industry_type || ""}
                        onChange={(e) =>
                          setNewCustomer({ ...newCustomer, industry_type: e.target.value })
                        }
                        placeholder="Enter industry type"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="website">Website (Optional)</Label>
                      <Input
                        id="website"
                        value={newCustomer.website || ""}
                        onChange={(e) =>
                          setNewCustomer({ ...newCustomer, website: e.target.value })
                        }
                        placeholder="Enter website URL"
                      />
                    </div>

                  </div>
                </TabsContent>
              </Tabs>

              <div className="flex justify-end gap-2 mt-4">
                <Button
                  variant="outline"
                  onClick={() => setIsAddDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleAddCustomer}
                  disabled={isSubmitting}
                  className={isSubmitting ? "pointer-events-none opacity-60" : ""}
                >
                  {isSubmitting ? "Loading..." : "Add Customer"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
          </div>
        </div>

        {/* Financial Panel */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardContent className="p-5 flex items-center gap-4">
              <div className="p-3 rounded-xl bg-green-100 dark:bg-green-900/30">
                <DollarSign className="h-6 w-6 text-green-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Sales</p>
                <p className="text-2xl font-bold"> <Money value={financialData.totalSales} /></p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5 flex items-center gap-4">
              <div className="p-3 rounded-xl bg-orange-100 dark:bg-orange-900/30">
                <Clock className="h-6 w-6 text-orange-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Pending Payments</p>
                <p className="text-2xl font-bold"><Money value={financialData.pendingPayments} /></p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5 flex items-center gap-4">
              <div className="p-3 rounded-xl bg-purple-100 dark:bg-purple-900/30">
                <CreditCard className="h-6 w-6 text-purple-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Credit Notes Balance</p>
                <p className="text-2xl font-bold"> <Money value={financialData.creditBalance} /></p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Search */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex gap-4">
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by customer name, code, or email..."
                  className="pl-10"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Customers Table */}
        <Card>
          <CardHeader>
            <CardTitle>All Customers</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Customer Code</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Contact Person</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Mobile</TableHead>
                  <TableHead className="text-right">Refunds</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8">
                      Loading customers...
                    </TableCell>
                  </TableRow>
                ) : filteredCustomers.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8">
                      No customers found
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredCustomers.map((customer) => (
                    <TableRow key={customer.id}>
                      <TableCell className="font-medium">{customer.customer_code}</TableCell>
                      <TableCell className="font-semibold">{customer.customer_name}</TableCell>
                      <TableCell>{customer.contact_person || "-"}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Mail className="h-4 w-4 text-muted-foreground" />
                          {customer.email || "-"}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Phone className="h-4 w-4 text-muted-foreground" />
                          {customer.mobile || "-"}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        {refundsByCustomer[customer.customer_name] ? (
                          <div className="flex items-center justify-end gap-2">
                            <RotateCcw className="h-4 w-4 text-orange-500" />
                            <div className="text-right">
                              <p className="font-medium text-orange-600">
                                ₹{refundsByCustomer[customer.customer_name].total.toFixed(2)}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {refundsByCustomer[customer.customer_name].count} refund(s)
                              </p>
                            </div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </TableCell>
                      <TableCell>{getStatusBadge(customer.status)}</TableCell>
                      <TableCell>
                        <div className="flex gap-2">
                          {/* VIEW BUTTON */}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedCustomer(customer);
                              setIsViewDialogOpen(true);
                            }}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              // Stored mobile is "+code digits" — split it back apart for the
                              // code dropdown + number input. Rows saved before this feature
                              // existed just have raw digits with no code, so fall back to the
                              // customer's country dial code (or +91) in that case.
                              const rawMobile = (customer.mobile || "").trim();
                              const mobileMatch = rawMobile.match(/^(\+\d{1,4})\s*(.*)$/);
                              const mobileCode = mobileMatch
                                ? mobileMatch[1]
                                : (findCountryByName(customer.country || "")?.dial || "+91");
                              const mobileDigits = (mobileMatch ? mobileMatch[2] : rawMobile).replace(/\D/g, "");

                              setSelectedCustomer({
                                ...customer,
                                mobile: mobileDigits,
                                mobileCode,
                                sameAsBilling:
                                  customer.address_line1 === customer.shipping_address_line1 &&
                                  customer.city === customer.shipping_city &&
                                  customer.state === customer.shipping_state &&
                                  customer.country === customer.shipping_country &&
                                  customer.postal_code === customer.shipping_postal_code,
                              });

                              setIsEditDialogOpen(true);
                            }}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteCustomer(customer.id)}
                          >
                            <Trash2 className="h-4 w-4" />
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


        {/* ================= EDIT CUSTOMER DIALOG ================= */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Edit Customer</DialogTitle>
            </DialogHeader>

            {selectedCustomer && (
              <Tabs defaultValue="general" className="w-full">
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="general">General Info</TabsTrigger>
                  <TabsTrigger value="address">Address Details</TabsTrigger>
                  <TabsTrigger value="business">Business Details</TabsTrigger>
                </TabsList>

                {/* ================= GENERAL INFO ================= */}
                <TabsContent value="general" className="space-y-4 mt-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="edit_customer_name">Customer Name *</Label>
                      <Input
                        id="edit_customer_name"
                        value={selectedCustomer.customer_name || ""}
                        onChange={(e) =>
                          setSelectedCustomer({ ...selectedCustomer, customer_name: e.target.value })
                        }
                        placeholder="Enter customer name"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="edit_customer_type">Customer Type</Label>
                      <Select
                        value={selectedCustomer.customer_type || undefined}
                        onValueChange={(value) =>
                          setSelectedCustomer({ ...selectedCustomer, customer_type: value })
                        }
                      >
                        <SelectTrigger id="edit_customer_type">
                          <SelectValue placeholder="Select customer type" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Individual">Individual</SelectItem>
                          <SelectItem value="Business/Company">Business/Company</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="edit_contact_person">Primary Contact Person</Label>
                      <Input
                        id="edit_contact_person"
                        value={selectedCustomer.contact_person || ""}
                        onChange={(e) =>
                          setSelectedCustomer({ ...selectedCustomer, contact_person: e.target.value })
                        }
                        placeholder="Enter primary contact person"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="edit_mobile">Mobile Number *</Label>
                      <PhoneField
                        dial={selectedCustomer.mobileCode || "+91"}
                        onDialChange={(mobileCode) => setSelectedCustomer({ ...selectedCustomer, mobileCode })}
                        number={selectedCustomer.mobile || ""}
                        onNumberChange={(mobile) => setSelectedCustomer({ ...selectedCustomer, mobile })}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="edit_currency">Currency *</Label>
                      <Input
                        id="edit_currency"
                        value={selectedCustomer.currency || ""}
                        onChange={(e) =>
                          setSelectedCustomer({ ...selectedCustomer, currency: e.target.value })
                        }
                        placeholder="Enter currency (e.g., INR, USD)"
                        list="edit-currencies-list"
                      />
                      <datalist id="edit-currencies-list">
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
                      <Label htmlFor="edit_email">Email *</Label>
                      <Input
                        id="edit_email"
                        type="email"
                        value={selectedCustomer.email || ""}
                        onChange={(e) =>
                          setSelectedCustomer({ ...selectedCustomer, email: e.target.value })
                        }
                        placeholder="Enter email"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="edit_status">Status</Label>
                      <Select
                        value={selectedCustomer.status || "Active"}
                        onValueChange={(value) =>
                          setSelectedCustomer({ ...selectedCustomer, status: value })
                        }
                      >
                        <SelectTrigger id="edit_status">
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

                {/* ================= ADDRESS INFO ================= */}
                {/* ================= ADDRESS INFO ================= */}
                <TabsContent value="address" className="space-y-6 mt-4">

                  {/* BILLING ADDRESS */}
                  <div className="border rounded-lg p-4 space-y-4">
                    <h3 className="text-lg font-semibold">Billing Address</h3>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                      <div className="space-y-2">
                        <Label>Address Line 1 *</Label>
                        <Input
                          value={selectedCustomer.address_line1 || ""}
                          onChange={(e) => {
                            const value = e.target.value;
                            setSelectedCustomer({
                              ...selectedCustomer,
                              address_line1: value,
                              ...(selectedCustomer.sameAsBilling ? { shipping_address_line1: value } : {}),
                            });
                          }}
                          placeholder="Enter address line 1"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Address Line 2</Label>
                        <Input
                          value={selectedCustomer.address_line2 || ""}
                          onChange={(e) => {
                            const value = e.target.value;
                            setSelectedCustomer({
                              ...selectedCustomer,
                              address_line2: value,
                              ...(selectedCustomer.sameAsBilling ? { shipping_address_line2: value } : {}),
                            });
                          }}
                          placeholder="Enter address line 2"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>City *</Label>
                        <Input
                          value={selectedCustomer.city || ""}
                          onChange={(e) => {
                            const value = e.target.value;
                            setSelectedCustomer({
                              ...selectedCustomer,
                              city: value,
                              ...(selectedCustomer.sameAsBilling ? { shipping_city: value } : {}),
                            });
                          }}
                          placeholder="Enter city"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>State *</Label>
                        <Input
                          value={selectedCustomer.state || ""}
                          onChange={(e) => {
                            const value = e.target.value;
                            setSelectedCustomer({
                              ...selectedCustomer,
                              state: value,
                              ...(selectedCustomer.sameAsBilling ? { shipping_state: value } : {}),
                            });
                          }}
                          placeholder="Enter state"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Country *</Label>
                        <CountryCombobox
                          value={selectedCustomer.country || ""}
                          onChange={(country, dial) =>
                            setSelectedCustomer({
                              ...selectedCustomer,
                              country,
                              ...(dial ? { mobileCode: dial } : {}),
                              ...(selectedCustomer.sameAsBilling ? { shipping_country: country } : {}),
                            })
                          }
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Postal Code *</Label>
                        <Input
                          value={selectedCustomer.postal_code || ""}
                          onChange={(e) =>
                            setSelectedCustomer({
                              ...selectedCustomer,
                              postal_code: e.target.value,
                              ...(selectedCustomer.sameAsBilling ? { shipping_postal_code: e.target.value } : {}),
                            })
                          }
                          placeholder="Enter postal code"
                        />
                      </div>

                    </div>
                  </div>

                  {/* SHIPPING ADDRESS */}
                  <div className="border rounded-lg p-4 space-y-4">

                    <div className="flex items-center justify-between">
                      <h3 className="text-lg font-semibold">Shipping Address</h3>

                      <label className="inline-flex items-center space-x-2">
                        <input
                          type="checkbox"
                          checked={selectedCustomer.sameAsBilling || false}
                          onChange={(e) => {
                            const checked = e.target.checked;

                            setSelectedCustomer({
                              ...selectedCustomer,
                              sameAsBilling: checked,

                              shipping_address_line1: checked ? selectedCustomer.address_line1 : "",
                              shipping_address_line2: checked ? selectedCustomer.address_line2 : "",
                              shipping_city: checked ? selectedCustomer.city : "",
                              shipping_state: checked ? selectedCustomer.state : "",
                              shipping_country: checked ? selectedCustomer.country : "",
                              shipping_postal_code: checked ? selectedCustomer.postal_code : "",
                            });
                          }}
                        />
                        <span>Same as Billing</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                      <div className="space-y-2">
                        <Label>Address Line 1 *</Label>
                        <Input
                          disabled={selectedCustomer.sameAsBilling}
                          value={selectedCustomer.shipping_address_line1 || ""}
                          onChange={(e) =>
                            setSelectedCustomer({
                              ...selectedCustomer,
                              shipping_address_line1: e.target.value,
                            })
                          }
                          placeholder="Enter address line 1"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Address Line 2</Label>
                        <Input
                          disabled={selectedCustomer.sameAsBilling}
                          value={selectedCustomer.shipping_address_line2 || ""}
                          onChange={(e) =>
                            setSelectedCustomer({
                              ...selectedCustomer,
                              shipping_address_line2: e.target.value,
                            })
                          }
                          placeholder="Enter address line 2"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>City *</Label>
                        <Input
                          disabled={selectedCustomer.sameAsBilling}
                          value={selectedCustomer.shipping_city || ""}
                          onChange={(e) =>
                            setSelectedCustomer({
                              ...selectedCustomer,
                              shipping_city: e.target.value,
                            })
                          }
                          placeholder="Enter city"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>State *</Label>
                        <Input
                          disabled={selectedCustomer.sameAsBilling}
                          value={selectedCustomer.shipping_state || ""}
                          onChange={(e) =>
                            setSelectedCustomer({
                              ...selectedCustomer,
                              shipping_state: e.target.value,
                            })
                          }
                          placeholder="Enter state"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Country *</Label>
                        <CountryCombobox
                          disabled={selectedCustomer.sameAsBilling}
                          value={selectedCustomer.shipping_country || ""}
                          onChange={(shipping_country) =>
                            setSelectedCustomer({ ...selectedCustomer, shipping_country })
                          }
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Postal Code *</Label>
                        <Input
                          disabled={selectedCustomer.sameAsBilling}
                          value={selectedCustomer.shipping_postal_code || ""}
                          onChange={(e) =>
                            setSelectedCustomer({
                              ...selectedCustomer,
                              shipping_postal_code: e.target.value,
                            })
                          }
                          placeholder="Enter postal code"
                        />
                      </div>

                    </div>
                  </div>

                </TabsContent>

                {/* ================= BUSINESS DETAILS ================= */}
                <TabsContent value="business" className="space-y-4 mt-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="edit_company_name">Company Name</Label>
                      <Input
                        id="edit_company_name"
                        value={selectedCustomer.company_name || ""}
                        onChange={(e) =>
                          setSelectedCustomer({ ...selectedCustomer, company_name: e.target.value })
                        }
                        placeholder="Enter company name"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="edit_gst">GST Number</Label>
                      <Input
                        id="edit_gst"
                        value={selectedCustomer.gst_number || ""}
                        onChange={(e) =>
                          setSelectedCustomer({ ...selectedCustomer, gst_number: e.target.value })
                        }
                        placeholder="Enter GST number"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="edit_pan">PAN Number</Label>
                      <Input
                        id="edit_pan"
                        value={selectedCustomer.pan_number || ""}
                        onChange={(e) =>
                          setSelectedCustomer({ ...selectedCustomer, pan_number: e.target.value })
                        }
                        placeholder="Enter PAN number"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="edit_cin">CIN (Optional)</Label>
                      <Input
                        id="edit_cin"
                        value={selectedCustomer.cin || ""}
                        onChange={(e) =>
                          setSelectedCustomer({ ...selectedCustomer, cin: e.target.value })
                        }
                        placeholder="Enter CIN"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="edit_industry">Industry Type</Label>
                      <Input
                        id="edit_industry"
                        value={selectedCustomer.industry_type || ""}
                        onChange={(e) =>
                          setSelectedCustomer({ ...selectedCustomer, industry_type: e.target.value })
                        }
                        placeholder="Enter industry type"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="edit_website">Website (Optional)</Label>
                      <Input
                        id="edit_website"
                        value={selectedCustomer.website || ""}
                        onChange={(e) =>
                          setSelectedCustomer({ ...selectedCustomer, website: e.target.value })
                        }
                        placeholder="Enter website URL"
                      />
                    </div>
                  </div>
                </TabsContent>
              </Tabs>
            )}

            {/* Footer Buttons */}
            <div className="flex justify-end gap-2 mt-4">
              <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleEditCustomer}>Save Changes</Button>
            </div>
          </DialogContent>
        </Dialog>

        <CustomerDetailDialog
          customer={selectedCustomer}
          open={isViewDialogOpen}
          onOpenChange={setIsViewDialogOpen}
        />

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
                          Row {e.row}{e.customer_name ? ` (${e.customer_name})` : ""}: {(e.messages ?? []).join("; ")}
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
                          Row {d.row} ({d.customer_name}) — matches {d.matched}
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

export default Customers;
