import Layout from "@/components/Layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, Plus, Eye, Edit, Trash2, FileText, DollarSign, X, ChevronDown, ChevronRight, IndianRupee, AlertCircle, CheckCircle2, Receipt, Settings, RefreshCw, Bell, Calendar, Clock, Send, Mail, MoreVertical, Ban } from "lucide-react";
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Switch } from "@/components/ui/switch";
import axios, { AxiosResponse } from "axios";
import { Money } from "@/components/Money";
import { formatMoney } from "@/utils/formatMoney";
import { useCurrency } from "@/hooks/useCurrency";
import currencyCodes from "currency-codes";
import getSymbolFromCurrency from "currency-symbol-map";
import currencies from "currency-list";
import jsPDF from "jspdf";
import "jspdf-autotable";
import "jspdf-autotable";
import html2pdf from "html2pdf.js";
import html2canvas from "html2canvas";
import autoTable from "jspdf-autotable";
import { createPortal } from "react-dom";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import InvoiceReports from "@/components/invoices/InvoiceReports";



interface InvoiceItem {
  id: string;
  description: string;
  hsn: string;
  material: string;
  batchNumber?: string;
  quantity: number;
  rate: number;
  amount: number;
  sgst: number;
  cgst: number;
  tds?: number;
  discount?: number;

  sgst_percent: number;
  sgst_amount: number;
  cgst_percent: number;
  cgst_amount: number;
  igst_percent: number;
  igst_amount: number;
  vat_percent: number;
  vat_amount: number;
  sales_tax_percent: number;
  sales_tax_amount: number;
  tds_amount?: number;
  total?: number;

}

interface InvoiceTaxConfig {
  taxType: "VAT" | "Sales Tax" | "GST (India)";

  // For VAT & Sales Tax
  taxPercent?: number;

  // For GST
  gstType?: "IGST" | "CGST_SGST";
  gstPercent?: number;

  // Optional existing fields
  placeOfSupply?: string;
  addCess?: boolean;
  cessPercent?: number;
}



interface Payment {
  id: string;
  date: string;
  amount: number;
  method: string;
  reference: string;
}

interface Invoice {
  id: string;
  invoiceNo: string;
  invoiceDate: string;
  invoice_number?: string;
  dueDate: string;
  referenceNo: string;
  customerName: string;
  customerGSTIN: string;
  customerAddress: string;
  customerPhone: string;
  businessName: string;
  businessGSTIN: string;
  businessPAN: string;
  businessAddress: string;
  businessPhone: string;
  contactPhone: string;
  contactEmail: string;

  bankAccountName: string;
  bankAccountNumber: string;
  bankIFSC: string;
  bankName: string;
  bankBranch: string;
  bankAccountType: "Current" | "Savings";

  terms: string;
  signatory: string;
  items: InvoiceItem[];
  subtotal: number;
  sgstTotal: number;
  cgstTotal: number;
  tdsTotal: number;
  total: number;
  amountPaid: number;
  payments: Payment[];
  status: "Draft" | "Sent" | "Paid" | "Pending" | "Overdue" | "Void";
  isProforma?: boolean;
  type?: string;
  approvalStatus?: "none" | "pending" | "approved" | "rejected";
  rejectionReason?: string | null;
  approvedBy?: number | null;
  approvedAt?: string | null;
  sentAt?: string | null;
  formCustomerEmail?: string;
  formContactPerson?: string;
  formShipAddress?: string;
  formOrderRef?: string;
  formNotes?: string;
  currency?: string;
  exchangeRate?: number;
  exchange_rate?: number;
  formExchangeRate: number;
  taxType?: string;
  placeOfSupply?: string;
  gstType?: string;
  cessPercentage?: number;

  // Recurring / Frequency
  frequency?: string;
  startDate?: string;
  endAfter?: number;
  endDate?: string;

  // Reminder Fields
  beforeDueDays?: number;
  overdueReminderDays?: number;
}

const currencyData = currencies.getAll("en_US");

const CURRENCY_OPTIONS: { code: string; sym: string; name: string; rate: number }[] = [
  { code: "INR", sym: "₹", name: "Indian Rupee", rate: 1 },
  { code: "USD", sym: "$", name: "US Dollar", rate: 83.5 },
  { code: "EUR", sym: "€", name: "Euro", rate: 90.2 },
  { code: "GBP", sym: "£", name: "British Pound", rate: 105.8 },
  { code: "AED", sym: "د.إ", name: "UAE Dirham", rate: 22.7 },
  { code: "SGD", sym: "S$", name: "Singapore Dollar", rate: 62.3 },
  { code: "JPY", sym: "¥", name: "Japanese Yen", rate: 0.55 },
];

interface BankDetails {
  accountName: string;
  accountNumber: string;
  ifsc: string;
  bankName: string;
  branch: string;
  accountType: "Current" | "Savings" | "";
}

interface RecurringInvoice {
  id: string;
  customer_name: string;
  customer_email: string | null;
  frequency: string;
  total_amount: number;
  next_invoice_date: string;
  status: string;
  completed_occurrences: number;
  occurrences: number;
  end_type: string;
  end_date: string | null;
  start_date: string;
  created_at: string;
}

const Invoices = () => {
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [deliveryChallanId, setDeliveryChallanId] = useState<number | null>(null);
  const [pendingCustomerEmail, setPendingCustomerEmail] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("invoices");
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isPaymentDialogOpen, setIsPaymentDialogOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [viewInvoice, setViewInvoice] = useState<Invoice | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [paymentReference, setPaymentReference] = useState("");

  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");

  const [businessName, setBusinessName] = useState("");
  const [businessGSTIN, setBusinessGSTIN] = useState("");
  const [businessAddress, setBusinessAddress] = useState("");
  const [businessPhone, setBusinessPhone] = useState("");
  const [businessPAN, setBusinessPAN] = useState("");

  const [customerName, setCustomerName] = useState("");
  const [customerGSTIN, setCustomerGSTIN] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");

  const [terms, setTerms] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [signatory, setSignatory] = useState("");
  const [useDigitalSignature, setUseDigitalSignature] = useState(false);
  const [recurring, setRecurring] = useState(false);
  const [reminder, setReminder] = useState(false);

  // Bank Details States
  const [bankAccountName, setBankAccountName] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankIFSC, setBankIFSC] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankBranch, setBankBranch] = useState("");
  const [bankAccountType, setBankAccountType] = useState<"Current" | "Savings" | "">("");

  const [tdsAmount, setTdsAmount] = useState(0);

  // For example, fetched from API or stored in state
  const [inventoryItems, setInventoryItems] = useState<{ id: number; itemName: string }[]>([]);
  const [dropdownOpenId, setDropdownOpenId] = useState<string | null>(null);

const currencySymbol = getSymbolFromCurrency(
  viewInvoice?.currency || selectedInvoice?.currency || "INR"
);

  const [customers, setCustomers] = useState<{
    id: string;
    customer_name: string;
    gst_number?: string;
    customer_gstin?: string;
    customer_phone?: string;
    customer_address?: string;
    billing_address?: string;
    mobile?: string;
    customer_code?: string;
    gstin?: string;
    address?: string;
    phone?: string;
    email?: string;
    contact_person?: string;
    address_line1?: string;
    address_line2?: string;
    city?: string;
    state?: string;
    postal_code?: string;
    country?: string;
    same_as_billing?: boolean;
    shipping_address?: string;
    shipping_address_line1?: string;
    shipping_address_line2?: string;
    shipping_city?: string;
    shipping_state?: string;
    shipping_postal_code?: string;
    shipping_country?: string;
    currency?: string;
  }[]>([]);

  const [customerId, setCustomerId] = useState("");
  const [isSavingInvoice, setIsSavingInvoice] = useState(false);
  const [isSendingInvoice, setIsSendingInvoice] = useState(false);

  const [formIsProforma, setFormIsProforma] = useState(false);
  const [formCurrency, setFormCurrency] = useState("INR");
  const [formExchangeRate, setFormExchangeRate] = useState<number>(1);
  const [formOrderRef, setFormOrderRef] = useState("");
  const [formContactPerson, setFormContactPerson] = useState("");
  const [formCustomerEmail, setFormCustomerEmail] = useState("");
  const [formShipAddress, setFormShipAddress] = useState("");
  const [formDeliveryDate, setFormDeliveryDate] = useState("");
  const [formDispatchVia, setFormDispatchVia] = useState("");
  const [formTaxScheme, setFormTaxScheme] = useState<"gst" | "igst" | "vat" | "none" | "custom">("gst");
  const [formTaxRate, setFormTaxRate] = useState<string>("18");
  const [formCustomTaxRate, setFormCustomTaxRate] = useState<number>(0);
  const [formFreight, setFormFreight] = useState<number>(0);
  const [formOtherCharges, setFormOtherCharges] = useState<number>(0);
  const [formPaymentTerms, setFormPaymentTerms] = useState("30 Days Net");
  const [formBankInfo, setFormBankInfo] = useState("");
  const [formInternalRemarks, setFormInternalRemarks] = useState("");
  const [formInvoiceNo, setFormInvoiceNo] = useState("");
  const [formInvoiceDate, setFormInvoiceDate] = useState("");

  const [formDueDate, setFormDueDate] = useState("");
  const [formReferenceNo, setFormReferenceNo] = useState("");
  const [formCustomerName, setFormCustomerName] = useState("");
  const [formCustomerGSTIN, setFormCustomerGSTIN] = useState("");
  const [formCustomerAddress, setFormCustomerAddress] = useState("");
  const [formCustomerPhone, setFormCustomerPhone] = useState("");
  const [formBusinessName, setFormBusinessName] = useState("");
  const [formBusinessGSTIN, setFormBusinessGSTIN] = useState("");
  const [formBusinessAddress, setFormBusinessAddress] = useState("");
  const [formBusinessPhone, setFormBusinessPhone] = useState("");
  const [formTerms, setFormTerms] = useState("");
  const [formContactEmail, setFormContactEmail] = useState("");
  const [formContactPhone, setFormContactPhone] = useState("");
  const [formSignatory, setFormSignatory] = useState("");
  const [formDigitalSignature, setFormDigitalSignature] = useState(false);
  const [formNotes, setFormNotes] = useState("");
  const currency = useCurrency();

  const [customerEmail, setCustomerEmail] = useState("");
  const [contactPerson, setContactPerson] = useState("");

  const [billingAddress, setBillingAddress] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");

  const [deliveryDate, setDeliveryDate] = useState("");
  const [dispatchType, setDispatchType] = useState("");

  const [remarks, setRemarks] = useState("");

  const [invoiceItems, setInvoiceItems] = useState<InvoiceItem[]>([
    {
      id: "1",
      description: "",
      hsn: "",
      material: "",
      quantity: 1,
      rate: 0,
      amount: 0,
      sgst: 0,
      cgst: 0,
      tds: 0,

      sgst_percent: 9,
      sgst_amount: 0,
      cgst_percent: 9,
      cgst_amount: 0,
      igst_percent: 0,
      igst_amount: 0,
      vat_percent: 0,
      vat_amount: 0,
      sales_tax_percent: 0,
      sales_tax_amount: 0,

    },
  ]);

  const [bankDetails, setBankDetails] = useState<BankDetails>({
    accountName: "",
    accountNumber: "",
    ifsc: "",
    bankName: "",
    branch: "",
    accountType: "",
  });

  const [filterStatus, setFilterStatus] = useState("All");
  const [filterClient, setFilterClient] = useState("");
  const [filterStartDate, setFilterStartDate] = useState("");
  const [filterEndDate, setFilterEndDate] = useState("");
  const [isFiltersOpen, setIsFiltersOpen] = useState(true);
  const [isSummaryOpen, setIsSummaryOpen] = useState(true);
  const [isGraphOpen, setIsGraphOpen] = useState(false);

  const [taxConfigOpen, setTaxConfigOpen] = useState(false);
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurringFrequency, setRecurringFrequency] = useState("monthly");
  const [recurringStartDate, setRecurringStartDate] = useState("");
  const [recurringEndDate, setRecurringEndDate] = useState("");
  const [recurringOccurrences, setRecurringOccurrences] = useState("12");
  const [recurringEndType, setRecurringEndType] = useState("occurrences");
  const [sendReminders, setSendReminders] = useState(false);
  const [reminderDaysBefore, setReminderDaysBefore] = useState("3");
  const [reminderOnDueDate, setReminderOnDueDate] = useState(true);
  const [reminderDaysAfter, setReminderDaysAfter] = useState("7");
  const [reminderAfterEnabled, setReminderAfterEnabled] = useState(true);

  const [editDropdownOpen, setEditDropdownOpen] = useState(false);
  const [taxType, setTaxType] = useState(""); // e.g., GST, VAT
  const [placeOfSupply, setPlaceOfSupply] = useState("");
  const [gstType, setGstType] = useState(""); // CGST+SGST, IGST
  const [cessPercentage, setCessPercentage] = useState(0);

  // Consumes the "Create Invoice" prefill sent from a Delivery Challan
  // (DeliveryChallanTab.tsx) — mirrors Planning.tsx's reworkJob pattern:
  // populate the Create dialog, open it for review, then clear the route
  // state so refreshing/revisiting doesn't re-trigger it. Deliberately
  // does NOT set taxType/gstType — the source Order carries no GST
  // configuration at all, so the user picks that here rather than the
  // invoice being saved with a guessed tax scheme.
  useEffect(() => {
    const prefill = (location.state as any)?.prefillInvoice;
    const dcId = (location.state as any)?.deliveryChallanId;
    if (prefill) {
      const customer = prefill.customer || {};
      // Don't guess customerId's type here — the Customer Name <Select>
      // matches by the exact value type customers[] items carry (number
      // vs string mismatches leave it showing blank even though the
      // other fields below are correctly filled). Match by email once
      // customers[] has loaded instead (see the effect right below).
      if (customer.email) {
        setPendingCustomerEmail(customer.email);
      }
      setFormCustomerName(customer.customer_name || "");
      setFormCustomerGSTIN(customer.gst_number || "");
      setFormCustomerAddress(
        customer.billing_address ||
          buildAddressFromParts(
            customer.address_line1,
            customer.address_line2,
            customer.city,
            customer.state,
            customer.postal_code,
            customer.country
          )
      );
      if (customer.same_as_billing === false) {
        setFormShipAddress(
          customer.shipping_address ||
            buildAddressFromParts(
              customer.shipping_address_line1,
              customer.shipping_address_line2,
              customer.shipping_city,
              customer.shipping_state,
              customer.shipping_postal_code,
              customer.shipping_country
            )
        );
      } else {
        setFormShipAddress("");
      }
      setFormCustomerPhone(customer.mobile || customer.phone || "");
      setFormCustomerEmail(customer.email || "");
      setFormContactPerson(customer.contact_person || "");
      setFormCurrency(customer.currency || currency);
      setFormOrderRef(prefill.order_reference || "");

      const items: InvoiceItem[] = (prefill.items || []).map((item: any, index: number) => ({
        id: `dc-${Date.now()}-${index}`,
        description: item.description || "",
        hsn: item.hsn || "",
        material: item.material || "",
        batchNumber: item.batch_number || "",
        quantity: Number(item.quantity) || 0,
        rate: Number(item.rate) || 0,
        amount: Number(item.amount) || 0,
        sgst: 0,
        cgst: 0,
        tds: 0,
        discount: 0,
        sgst_percent: Number(item.sgst_percent) || 0,
        sgst_amount: 0,
        cgst_percent: Number(item.cgst_percent) || 0,
        cgst_amount: 0,
        igst_percent: Number(item.igst_percent) || 0,
        igst_amount: 0,
        vat_percent: Number(item.vat_percent) || 0,
        vat_amount: 0,
        sales_tax_percent: Number(item.sales_tax_percent) || 0,
        sales_tax_amount: 0,
      }));
      if (items.length > 0) {
        setInvoiceItems(items);
      }

      setDeliveryChallanId(dcId ? Number(dcId) : null);
      setIsCreateDialogOpen(true);

      toast({
        title: "Invoice pre-filled",
        description: `From ${prefill.dc_number}. Review and set the tax type before saving.`,
      });

      navigate(location.pathname, { replace: true, state: {} });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  // Completes the customerId sync once customers[] has actually loaded —
  // matching against a real entry's own `id` (whatever type it carries)
  // is what makes the Customer Name <Select> (value={cust.id}) actually
  // show the matched name instead of blank.
  useEffect(() => {
    if (pendingCustomerEmail && customers.length > 0) {
      const match = customers.find((c: any) => c.email === pendingCustomerEmail);
      if (match) {
        setCustomerId((match as any).id);
      }
      setPendingCustomerEmail(null);
    }
  }, [customers, pendingCustomerEmail]);

  const [frequency, setFrequency] = useState(""); // Monthly, Quarterly
  const [startDate, setStartDate] = useState("");
  const [endAfter, setEndAfter] = useState<number | null>(null); // number of occurrences
  const [endDate, setEndDate] = useState("");

  const [beforeDueDays, setBeforeDueDays] = useState<number | null>(null); // reminder before due
  const [overdueReminderDays, setOverdueReminderDays] = useState<number | null>(null); // reminder after overdue

  const [invoiceTaxConfig, setInvoiceTaxConfig] = useState<InvoiceTaxConfig>({
    taxType: "GST (India)",
    placeOfSupply: "",
    gstType: "CGST_SGST",
    addCess: false,
    gstPercent: 18,
    cessPercent: 0,
  });

  const [paymentDate, setPaymentDate] = useState("");

  const [invoices, setInvoices] = useState<Invoice[]>([]);

  const tdsTotal = invoiceItems.reduce((sum, i) => sum + (i.tds || 0), 0);

  const [searchTerm, setSearchTerm] = useState("");

  // Helper function to auto-generate invoice number
  const generateInvoiceNumber = (invoices: Invoice[]): string => {
    const year = new Date().getFullYear();

    // Filter invoices for the current year
    const currentYearInvoices = invoices.filter(inv =>
      inv.invoiceNo?.startsWith(`INV/${year}/`)
    );

    // Find the last sequence number
    let lastSeq = 0;
    currentYearInvoices.forEach(inv => {
      if (!inv.invoiceNo) return;
      const parts = inv.invoiceNo.split("/"); // ["INV", "2026", "001"]
      const seq = parseInt(parts[2], 10);
      if (!isNaN(seq) && seq > lastSeq) lastSeq = seq;
    });

    const nextSeq = (lastSeq + 1).toString().padStart(3, "0"); // "001", "002", etc.
    return `INV/${year}/${nextSeq}`;
  };

  const [recurringInvoices, setRecurringInvoices] = useState<RecurringInvoice[]>([]);
  const [recurringLoading, setRecurringLoading] = useState(false);

  // Fetch recurring invoices from database
  const fetchRecurringInvoices = async () => {
    setRecurringLoading(true);

    try {
      const response = await axios.get("/api/recurring-invoices");

      setRecurringInvoices(response.data);
    } catch (error: any) {
      toast({
        title: "Error",
        description:
          error?.response?.data?.message ||
          "Failed to fetch recurring invoices.",
        variant: "destructive",
      });
    } finally {
      setRecurringLoading(false);
    }
  };

  // Save recurring invoice to database
  const saveRecurringInvoice = async (invoice: any) => {
    if (!recurringStartDate) {
      toast({
        title: "Error",
        description: "Please set a start date for recurring invoice.",
        variant: "destructive",
      });
      return;
    }

    try {
      console.log("🔍 Full invoice object received:", invoice);

      // ✅ FIX: Use UUID directly (NO Number(), NO integer check)
      const invoiceId = invoice?.id;

      if (!invoiceId) {
        throw new Error("Invalid invoice ID");
      }

      console.log("✅ Using invoice_id =", invoiceId);

      const payload = {
        invoice_id: invoiceId, // ✅ UUID STRING

        customer_name: formCustomerName?.trim() || "Customer",
        customer_email: formCustomerEmail || null,
        customer_gstin: formCustomerGSTIN || null,
        customer_address: formCustomerAddress || null,

        items: invoiceItems.map((item) => ({
          description: item.description || "",
          hsn: item.hsn || "",
          material: item.material || "",
          batch_number: item.batchNumber || (item as any).batch_number || "",
          quantity: Number(item.quantity) || 0,
          rate: Number(item.rate) || 0,
          amount: Number(item.amount) || 0,
          sgst: Number(item.sgst) || 0,
          cgst: Number(item.cgst) || 0,
          tds: Number(item.tds) || 0,
        })),

        tax_type: invoiceTaxConfig.taxType || "GST (India)",
        tax_config: invoiceTaxConfig || {},

        subtotal: formSubtotal,

        tax_amount: formTaxAmount,

        total_amount: formGrandTotal,

        frequency: recurringFrequency,
        start_date: recurringStartDate,
        end_type: recurringEndType || "never",

        occurrences:
          recurringEndType === "occurrences"
            ? parseInt(recurringOccurrences || "0", 10)
            : null,

        end_date: recurringEndType === "date" ? recurringEndDate : null,

        next_invoice_date: recurringStartDate,
        status: "active",

        notes: formNotes || null,

        send_reminders: Boolean(sendReminders),
        reminder_days_before: parseInt(reminderDaysBefore || "0", 10),
        reminder_on_due_date: Boolean(reminderOnDueDate),
        reminder_days_after: parseInt(reminderDaysAfter || "0", 10),
      };

      console.log("📦 Final Payload:", JSON.stringify(payload, null, 2));

      await axios.post("/api/recurring-invoices", payload);

      toast({
        title: "Recurring Invoice Created",
        description: `Recurring ${recurringFrequency} invoice set up successfully.`,
      });

      fetchRecurringInvoices();
    } catch (error: any) {
      console.error("❌ saveRecurringInvoice ERROR:", error);

      toast({
        title: "Recurring Save Failed",
        description:
          error?.response?.data?.message ||
          error.message ||
          "Failed to create recurring invoice.",
        variant: "destructive",
      });
    }
  };

  // Pause/Resume recurring invoice
  const toggleRecurringStatus = async (id: string, currentStatus: string) => {
    try {
      const newStatus = currentStatus === "active" ? "paused" : "active";

      await axios.patch(`/api/recurring-invoices/${id}/status`, {
        status: newStatus,
      });

      toast({
        title: "Updated",
        description: `Recurring invoice ${newStatus}.`,
      });

      fetchRecurringInvoices();
    } catch (error: any) {
      toast({
        title: "Error",
        description:
          error?.response?.data?.message ||
          "Failed to update recurring status.",
        variant: "destructive",
      });
    }
  };

  // Cancel recurring invoice
  const cancelRecurring = async (id: string) => {
    try {
      await axios.patch(`/api/recurring-invoices/${id}/cancel`);

      toast({
        title: "Cancelled",
        description: "Recurring invoice cancelled.",
      });

      fetchRecurringInvoices();
    } catch (error: any) {
      toast({
        title: "Error",
        description:
          error?.response?.data?.message ||
          "Failed to cancel recurring invoice.",
        variant: "destructive",
      });
    }
  };

  // Trigger manual processing of recurring invoices
  const processRecurringNow = async () => {
    try {
      await axios.post("/api/recurring-invoices/process");

      toast({
        title: "Processed",
        description: "Recurring invoices processed successfully.",
      });

      fetchRecurringInvoices();
    } catch (err: any) {
      toast({
        title: "Error",
        description:
          err?.response?.data?.message || "Failed to process.",
        variant: "destructive",
      });
    }
  };

  useEffect(() => {
    fetchRecurringInvoices();
  }, []);



  useEffect(() => {
    const fetchExchangeRate = async () => {
      console.log("currency (base):", currency);
      console.log("formCurrency (target):", formCurrency);

      if (!formCurrency || !currency) {
        setFormExchangeRate(1);
        return;
      }

      const base = currency.toUpperCase();
      const target = formCurrency.toUpperCase();

      // Same currency as the company base — no conversion, no API call.
      if (base === target) {
        setFormExchangeRate(1);
        return;
      }

      try {

        // fxapi supports BASE/TARGET.json format
        const url = `https://fxapi.app/api/${base}/${target}.json`;

        const res = await fetch(url);

        if (!res.ok) {
          throw new Error(`API error: ${res.status}`);
        }

        const data = await res.json();

        console.log("FULL API RESPONSE:", data);

        /**
         * Expected response format (typical fxapi):
         * {
         *   "rate": 83.12,
         *   "base": "USD",
         *   "target": "INR"
         * }
         */

        const rate =
          Number(data?.rate ?? data?.value ?? 1);

        console.log(`1 ${base} = ${rate} ${target}`);

        setFormExchangeRate(rate);
      } catch (err) {
        console.error("Exchange rate error:", err);
        setFormExchangeRate(1);
      }
    };

    fetchExchangeRate();
  }, [formCurrency, currency]);


  const calculateInvoiceStatus = (invoice: Invoice): Invoice["status"] => {
    if (invoice.status === "Void") {
      return "Void";
    }

    const today = new Date();
    const dueDate = new Date(invoice.dueDate);
    const amountDue = invoice.total - invoice.amountPaid;

    if (amountDue <= 0) {
      return "Paid";
    } else if (today > dueDate) {
      return "Overdue";
    } else if (invoice.amountPaid > 0) {
      return "Pending";
    }
    return invoice.status;
  };

  // Filtered invoices based on active filters
  const filteredInvoices = invoices.filter((inv) => {
    if (inv.isProforma) return false;
    const currentStatus = calculateInvoiceStatus(inv);
    if (filterStatus !== "All" && currentStatus !== filterStatus) return false;
    if (filterClient && !inv.customerName.toLowerCase().includes(filterClient.toLowerCase())) return false;
    if (filterStartDate && new Date(inv.invoiceDate) < new Date(filterStartDate)) return false;
    if (filterEndDate && new Date(inv.invoiceDate) > new Date(filterEndDate)) return false;
    return true;
  });

  const getStatusBadge = (status: string) => {
    const colors: Record<string, string> = {
      Draft: "bg-gray-100 text-gray-800 border-gray-200",
      Sent: "bg-blue-100 text-blue-800 border-blue-200",
      Paid: "bg-green-100 text-green-800 border-green-200",
      Pending: "bg-yellow-100 text-yellow-800 border-yellow-200",
      Overdue: "bg-red-100 text-red-800 border-red-200",
      Void: "bg-slate-100 text-slate-600 border-slate-300",
    };
    return (
      <Badge variant="outline" className={colors[status]}>
        {status}
      </Badge>
    );
  };

  // Payment Status, derived purely from amounts (Unpaid/Partially Paid/
  // Paid) — distinct from the legacy Draft/Sent/Overdue workflow status
  // above, which stays in use only for the "Select Invoice Status" filter.
  const getPaymentStatusBadge = (invoice: { total: number; amountPaid: number; status?: string }) => {
    if (invoice.status === "Void") {
      return (
        <Badge variant="outline" className="bg-slate-200 text-slate-700 border-slate-400">
          Void
        </Badge>
      );
    }
    const total = Number(invoice.total || 0);
    const paid = Number(invoice.amountPaid || 0);
    let label: string;
    let className: string;
    if (paid <= 0) {
      label = "Unpaid";
      className = "bg-gray-100 text-gray-800 border-gray-200";
    } else if (paid < total) {
      label = "Partially Paid";
      className = "bg-amber-100 text-amber-800 border-amber-200";
    } else {
      label = "Paid";
      className = "bg-green-100 text-green-800 border-green-200";
    }
    return (
      <Badge variant="outline" className={className}>
        {label}
      </Badge>
    );
  };

  const getApprovalBadge = (approvalStatus?: string) => {
    if (!approvalStatus || approvalStatus === "none") return null;
    const colors: Record<string, string> = {
      pending: "bg-amber-100 text-amber-800 border-amber-200",
      approved: "bg-green-100 text-green-800 border-green-200",
      rejected: "bg-red-100 text-red-800 border-red-200",
    };
    const labels: Record<string, string> = {
      pending: "Pending Approval",
      approved: "Approved",
      rejected: "Rejected",
    };
    return (
      <Badge variant="outline" className={colors[approvalStatus]}>
        {labels[approvalStatus] || approvalStatus}
      </Badge>
    );
  };

  const getSentBadge = (invoice: { sentAt?: string | null }) => {
    if (invoice.sentAt) {
      return (
        <Badge variant="outline" className="bg-blue-100 text-blue-800 border-blue-200">
          Sent
        </Badge>
      );
    }
    return (
      <Badge variant="outline" className="bg-gray-100 text-gray-800 border-gray-200">
        Unsent
      </Badge>
    );
  };

  // Mirrors the backend's InvoiceController::blockIfInvoiceLocked() —
  // Paid, Void, or Approved invoices are locked for audit compliance.
  // (Void doesn't clear approval_status, so a voided invoice that was
  // already Approved would already be "locked" by that check alone — but
  // an unapproved Draft/Pending invoice can be voided too, and that must
  // lock it just the same.)
  const isInvoiceLocked = (invoice: any) => {
    const status = (invoice.status || "").toLowerCase();
    return status === "paid" || status === "void" || invoice.approvalStatus === "approved";
  };

  const getInvoiceLockMessage = (invoice: any) => {
    const status = (invoice.status || "").toLowerCase();
    if (status === "void") {
      return "This invoice has been voided and cannot be edited.";
    }
    if (status === "paid" && invoice.approvalStatus === "approved") {
      return "This invoice is Paid and Approved and cannot be edited.";
    }
    if (status === "paid") {
      return "This invoice is Paid and cannot be edited.";
    }
    return "This invoice is Approved and cannot be edited.";
  };

  const handleConvertToInvoice = async (invoice: Invoice) => {
    if (!window.confirm(`Convert ${invoice.invoiceNo} to a real invoice? It will be assigned a new invoice number.`)) {
      return;
    }
    try {
      const { data } = await axios.post(`/api/invoices/${invoice.id}/convert-to-invoice`);
      toast({
        title: "Converted to Invoice",
        description: `Now ${data.invoice_number}`,
      });
      setViewInvoice((prev) =>
        prev && prev.id === invoice.id
          ? { ...prev, type: "invoice", isProforma: false, invoiceNo: data.invoice_number }
          : prev
      );
      await fetchInvoices();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.response?.data?.message || "Failed to convert invoice",
        variant: "destructive",
      });
    }
  };

  const handleSubmitForApproval = async (invoice: Invoice) => {
    try {
      await axios.post(`/api/invoices/${invoice.id}/submit-for-approval`);
      toast({ title: "Submitted for approval" });
      setViewInvoice((prev) =>
        prev && prev.id === invoice.id ? { ...prev, approvalStatus: "pending" } : prev
      );
      await fetchInvoices();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.response?.data?.message || "Failed to submit for approval",
        variant: "destructive",
      });
    }
  };

  const handleMarkAsSent = async (invoice: Invoice) => {
    if (isSendingInvoice) return;
    setIsSendingInvoice(true);
    try {
      await axios.post(`/api/invoices/${invoice.id}/mark-as-sent`);
      toast({ title: "Invoice marked as sent" });
      setViewInvoice((prev) =>
        prev && prev.id === invoice.id ? { ...prev, sentAt: new Date().toISOString() } : prev
      );
      await fetchInvoices();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.response?.data?.message || "Failed to mark invoice as sent",
        variant: "destructive",
      });
    } finally {
      setIsSendingInvoice(false);
    }
  };

  const handleSendInvoice = async (invoice: Invoice) => {
    if (isSendingInvoice) return;
    setIsSendingInvoice(true);
    try {
      await axios.post(`/api/invoices/${invoice.id}/send`);
      toast({ title: "Invoice emailed to customer" });
      setViewInvoice((prev) =>
        prev && prev.id === invoice.id ? { ...prev, sentAt: new Date().toISOString() } : prev
      );
      await fetchInvoices();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.response?.data?.message || "Failed to send invoice",
        variant: "destructive",
      });
    } finally {
      setIsSendingInvoice(false);
    }
  };

  const handleVoidInvoice = async (invoice: Invoice) => {
    if (!window.confirm(`Void invoice ${invoice.invoiceNo}? This keeps the record but marks it invalid.`)) {
      return;
    }
    try {
      await axios.post(`/api/invoices/${invoice.id}/void`);
      toast({ title: "Invoice voided" });
      setViewInvoice((prev) => (prev && prev.id === invoice.id ? { ...prev, status: "Void" } : prev));
      await fetchInvoices();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.response?.data?.message || "Failed to void invoice",
        variant: "destructive",
      });
    }
  };

  const handleDeleteInvoice = async (invoice: Invoice) => {
    if (!window.confirm(`Delete invoice ${invoice.invoiceNo}? This cannot be undone.`)) {
      return;
    }
    try {
      await axios.delete(`/api/invoices/${invoice.id}`);
      toast({ title: "Invoice deleted" });
      if (viewInvoice?.id === invoice.id) {
        setViewInvoice(null);
      }
      await fetchInvoices();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.response?.data?.message || "Failed to delete invoice",
        variant: "destructive",
      });
    }
  };

  useEffect(() => {
    const fetchCustomers = async () => {
      try {
        const res = await fetch("/api/customers");
        if (!res.ok) throw new Error("Failed to fetch customers");
        const data = await res.json();
        // assuming API returns [{ id: "acme", name: "Acme Corp" }, ...]
        setCustomers(data);
      } catch (err) {
        console.error(err);
      }
    };


    fetchCustomers();
  }, []);


  useEffect(() => {
    // Only when creating NEW invoice (not editing)
    if (isCreateDialogOpen && !selectedInvoice) {
      const nextInvoiceNo = generateInvoiceNumber(invoices);
      setInvoiceNumber(nextInvoiceNo);

    }
  }, [isCreateDialogOpen, selectedInvoice, invoices]);

  useEffect(() => {
    const fetchCompanyDetails = async () => {
      try {
        const { data } = await axios.get("/api/company");

        if (data) {
          setBusinessName(data.name || "");
          setBusinessGSTIN(data.gstin || "");
          setBusinessPAN(data.pan || "");
          setBusinessAddress(data.address || "");
          setBusinessPhone(data.phone || "");
          setContactEmail(data.email || "");

          setBankAccountName(data.bank_account_name || "");
          setBankAccountNumber(data.bank_account_number || "");
          setBankIFSC(data.ifsc || "");
          setBankAccountType(
            data.account_type
              ? (data.account_type.charAt(0).toUpperCase() + data.account_type.slice(1) as "Current" | "Savings")
              : ""
          );
          setBankName(data.bank_name || "");
          setBankBranch(data.branch || "");
        }
      } catch (error: any) {
        console.error("Failed to load company details:", error);
      }
    };

    fetchCompanyDetails();
  }, []);

  useEffect(() => {
    const fetchInventoryItems = async () => {
      try {
        const response = await fetch("/api/inventory-stock"); // Your API endpoint
        if (!response.ok) {
          const errorData = await response.json();
          console.error("Failed to fetch inventory items:", errorData.message);
          return;
        }

        const data = await response.json();
        console.log("Raw API data:", data);
        console.log("Keys:", Object.keys(data));
        setInventoryItems(Array.isArray(data.items) ? data.items : []);
      } catch (error) {
        console.error("Error fetching inventory items:", error);
      }
    };

    fetchInventoryItems();
  }, []);


  useEffect(() => {
    if (!customerId) {
      setCustomerName("");
      setCustomerGSTIN("");
      setCustomerAddress("");
      setCustomerPhone("");
      setContactEmail("");
      return;
    }

    const customer = customers.find(c => c.id === customerId);
    if (customer) {
      setCustomerName(customer.customer_name);
      setCustomerGSTIN(customer.gst_number || "");
      setCustomerAddress(customer.billing_address || "");
      setCustomerPhone(customer.mobile || "");
    }
  }, [customerId, customers]);

  useEffect(() => {
    console.log("Customers:", customers);
  }, [customers]);

  const handleRecordPayment = async () => {
    if (!selectedInvoice || !paymentAmount || !paymentMethod) return;

    const amount = parseFloat(paymentAmount);
    const amountDue = selectedInvoice.total - selectedInvoice.amountPaid;

    if (!(amount > 0)) {
      toast({
        title: "Invalid Amount",
        description: "Payment amount must be greater than zero.",
        variant: "destructive",
      });
      return;
    }
    if (amount > amountDue) {
      toast({
        title: "Amount Exceeds Balance Due",
        description: `Payment of ${amount.toLocaleString()} exceeds the amount due (${amountDue.toLocaleString()}).`,
        variant: "destructive",
      });
      return;
    }

    const paymentData: Payment = {
      id: `PAY-${Date.now()}`, // ✅ ADD THIS
      amount,
      method: paymentMethod,
      reference: paymentReference || `REF-${Date.now()}`,
      date: new Date().toISOString().split("T")[0],
    };

    try {
      await axios.post(
        `/api/invoices/${selectedInvoice.id}/payments`,
        paymentData
      );

      setInvoices((currentInvoices) =>
        currentInvoices.map((inv) => {
          if (inv.id !== selectedInvoice.id) return inv;

          const updatedInvoice: Invoice = {
            ...inv,
            amountPaid: inv.amountPaid + amount,
            payments: [...inv.payments, paymentData],
          };

          return {
            ...updatedInvoice,
            status: calculateInvoiceStatus(updatedInvoice),
          };
        })
      );

      toast({
        title: "Payment Recorded",
        description: `₹${amount.toLocaleString()} recorded for ${selectedInvoice.invoiceNo}`,
      });

      setIsPaymentDialogOpen(false);
      setPaymentAmount("");
      setPaymentMethod("");
      setPaymentReference("");
      setSelectedInvoice(null);
    } catch (error) {
      console.error(error);
      toast({
        title: "Error",
        description: "Failed to record payment.",
        variant: "destructive",
      });
    }
  };


  useEffect(() => {
    console.log("viewInvoice changed:", viewInvoice);
  }, [viewInvoice]);

  const openPaymentDialog = (invoice: Invoice) => {
    setSelectedInvoice(invoice);
    setIsPaymentDialogOpen(true);
  };

  const handleViewInvoice = (invoice: Invoice) => {
    setViewInvoice(invoice);
  };

  const canEditInvoice = (invoice: any) => {
    return invoice.status === "Draft" || invoice.amountPaid === 0;
  };


  const handleDownloadPDF = async (invoice: Invoice) => {
    const formatDate = (dateStr: string) => {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    };

    const amountDue = invoice.total - invoice.amountPaid;
    const docCurrency = invoice.currency || currency;

    const formatPrintMoney = (value: number) => {
      return formatMoney(Number(value || 0), docCurrency);
    };

    const statusColors: Record<string, { bg: string; fg: string }> = {
      Draft: { bg: "#f1f3f4", fg: "#5f6368" },
      Sent: { bg: "#e8f0fe", fg: "#1a56c4" },
      Pending: { bg: "#fff4e0", fg: "#a15c00" },
      Paid: { bg: "#e6f4ea", fg: "#1e7e34" },
      Overdue: { bg: "#fce8e6", fg: "#c5221f" },
    };
    const printStatus = calculateInvoiceStatus(invoice);
    const statusColor = statusColors[printStatus] || statusColors.Draft;
    const isProformaDoc = invoice.type === "proforma";

    const numberToWords = (num: number): string => {
      const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
        'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
      const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
      if (num === 0) return 'Zero';
      const convert = (n: number): string => {
        if (n < 20) return ones[n];
        if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
        if (n < 1000) return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + convert(n % 100) : '');
        if (n < 100000) return convert(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 ? ' ' + convert(n % 1000) : '');
        if (n < 10000000) return convert(Math.floor(n / 100000)) + ' Lakh' + (n % 100000 ? ' ' + convert(n % 100000) : '');
        return convert(Math.floor(n / 10000000)) + ' Crore' + (n % 10000000 ? ' ' + convert(n % 10000000) : '');
      };
      const rupees = Math.floor(num);
      const paise = Math.round((num - rupees) * 100);
      let result = convert(rupees) + ' Rupees';
      if (paise > 0) result += ' and ' + convert(paise) + ' Paise';
      return result + ' Only';
    };


    const html = `
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>${isProformaDoc ? 'Proforma Invoice' : 'Invoice'} - ${invoice.invoiceNo}</title>

<style>
    * {
        box-sizing: border-box;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
    }

    body {
        font-family: 'Segoe UI', Arial, sans-serif;
        margin: 0;
        padding: 0;
        color: #2c333a;
        background: #f3f4f6;
        -webkit-font-smoothing: antialiased;
    }

    @media print {
        .page { padding: 0; }
        .container { box-shadow: none; border-radius: 0; width: 100%; }
    }

    .page {
        width: 100%;
        display: flex;
        justify-content: center;
        padding: 32px 0;
    }

    .container {
        width: 760px;
        background: #ffffff;
        border-radius: 10px;
        box-shadow: 0 1px 3px rgba(0,0,0,0.08), 0 8px 24px rgba(0,0,0,0.06);
        overflow: hidden;
    }

    .accent-bar {
        height: 6px;
        background: linear-gradient(90deg, #16233d, #2c4a7c);
    }

    .content {
        padding: 36px 40px 32px;
    }

    p { margin: 4px 0; font-size: 13px; line-height: 1.6; }

    /* HEADER */
    .header-row {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        padding-bottom: 22px;
        margin-bottom: 26px;
        border-bottom: 1px solid #e8eaed;
    }

    .brand-mark {
        width: 42px;
        height: 42px;
        border-radius: 9px;
        background: linear-gradient(135deg, #16233d, #2c4a7c);
        color: #fff;
        font-weight: 700;
        font-size: 14px;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-bottom: 12px;
    }

    .header-row h1 {
        margin: 0 0 4px;
        font-size: 22px;
        font-weight: 700;
        letter-spacing: 0.5px;
        color: #16233d;
    }

    .header-row .doc-number {
        margin: 0 0 10px;
        font-size: 12.5px;
        color: #6b7280;
    }

    .status-badge {
        display: inline-block;
        padding: 4px 12px;
        border-radius: 20px;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.3px;
        background: ${statusColor.bg};
        color: ${statusColor.fg};
    }

    .company-block {
        text-align: right;
        font-size: 12px;
        color: #6b7280;
    }

    .company-block .company-name {
        font-size: 14px;
        font-weight: 700;
        color: #16233d;
        margin-bottom: 4px;
    }

    /* META STRIP */
    .meta-strip {
        width: 100%;
        border-collapse: collapse;
        background: #f8f9fb;
        border-radius: 8px;
        margin-bottom: 24px;
    }

    .meta-strip td {
        padding: 14px 18px;
        font-size: 13px;
        vertical-align: top;
        border-right: 1px solid #e8eaed;
    }

    .meta-strip td:last-child { border-right: none; }

    .meta-strip .label {
        display: block;
        font-size: 10px;
        color: #9aa0a6;
        text-transform: uppercase;
        letter-spacing: 0.6px;
        margin-bottom: 4px;
        font-weight: 600;
    }

    .meta-strip .value {
        font-weight: 600;
        color: #16233d;
    }

    /* CARDS */
    .card-row {
        width: 100%;
        border-collapse: separate;
        border-spacing: 12px 0;
        margin: 0 -12px 24px;
    }

    .card-row td {
        width: 50%;
        vertical-align: top;
        border: 1px solid #e8eaed;
        border-left: 3px solid #2c4a7c;
        border-radius: 6px;
        padding: 16px;
        font-size: 13px;
    }

    .card-title {
        font-size: 10.5px;
        font-weight: 700;
        margin-bottom: 8px;
        color: #9aa0a6;
        text-transform: uppercase;
        letter-spacing: 0.6px;
    }

    .card-row .primary-name {
        font-size: 14px;
        font-weight: 700;
        color: #16233d;
        margin-bottom: 4px;
    }

    /* ITEMS TABLE */
    .section-title {
        font-size: 10.5px;
        font-weight: 700;
        margin-bottom: 10px;
        color: #9aa0a6;
        text-transform: uppercase;
        letter-spacing: 0.6px;
    }

    .items-table {
        width: 100%;
        border-collapse: collapse;
        border-radius: 8px;
        overflow: hidden;
    }

    .items-table th {
        background: #16233d;
        color: #fff;
        padding: 11px 12px;
        text-align: left;
        font-size: 11.5px;
        font-weight: 600;
        letter-spacing: 0.2px;
    }

    .items-table td {
        border-bottom: 1px solid #eef0f2;
        padding: 12px;
        font-size: 12.5px;
    }

    .items-table tbody tr:last-child td { border-bottom: none; }

    .items-table td.num, .items-table th.num { text-align: right; }

    .items-table tbody tr:nth-child(even) { background: #fafbfc; }

    /* TOTALS */
    .totals-wrap {
        display: flex;
        justify-content: flex-end;
        margin-top: 18px;
    }

    .totals-table {
        width: 280px;
        border-collapse: collapse;
        background: #f8f9fb;
        border-radius: 8px;
        overflow: hidden;
    }

    .totals-table td {
        padding: 9px 18px;
        font-size: 13px;
    }

    .totals-table td:first-child { color: #6b7280; }
    .totals-table td:last-child { text-align: right; font-weight: 600; color: #16233d; }

    .totals-table .grand-total {
        background: #16233d;
    }

    .totals-table .grand-total td {
        color: #fff;
        font-weight: 700;
        font-size: 15px;
        padding: 13px 18px;
    }

    .totals-table .grand-total td:first-child { color: #cbd5e1; font-weight: 600; }
    .totals-table .grand-total td:last-child { color: #fff; }

    /* NOTES / AMOUNT IN WORDS / BANK */
    .notes-box {
        margin-top: 24px;
        padding: 14px 16px;
        background: #f8f9fb;
        border-radius: 6px;
        font-size: 12.5px;
    }

    .notes-box .card-title { margin-bottom: 6px; }

    .bank-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; margin-top: 4px; }
    .bank-grid .item { display: flex; gap: 8px; font-size: 12px; }
    .bank-grid .item .label { color: #6b7280; min-width: 110px; }
    .bank-grid .item .value { font-weight: 600; color: #16233d; }

    /* SIGNATURE */
    .signature-row {
        width: 100%;
        border-collapse: collapse;
        margin-top: 48px;
    }

    .signature-row td {
        width: 50%;
        padding-top: 32px;
        border-top: 1px solid #d1d5db;
        font-size: 11.5px;
        color: #6b7280;
    }

    .signature-row td:first-child { padding-right: 30px; }
    .signature-row td:last-child { padding-left: 30px; }

    /* FOOTER */
    .footer {
        margin-top: 32px;
        padding-top: 14px;
        border-top: 1px solid #eef0f2;
        font-size: 11px;
        color: #9aa0a6;
        text-align: center;
    }
</style>
</head>

<body>

<div class="page">
<div class="container">
    <div class="accent-bar"></div>
    <div class="content">

        <!-- HEADER -->
        <div class="header-row">
            <div>
                <div class="brand-mark">${isProformaDoc ? 'PF' : 'INV'}</div>
                <h1>${isProformaDoc ? 'PROFORMA INVOICE' : 'TAX INVOICE'}</h1>
                <p class="doc-number">${isProformaDoc ? 'Proforma' : 'Invoice'} # <strong>${invoice.invoiceNo}</strong></p>
                <span class="status-badge">${printStatus}</span>
            </div>
            <div class="company-block">
                <p class="company-name">${invoice.businessName || 'N/A'}</p>
                ${invoice.businessAddress ? `<p>${invoice.businessAddress}</p>` : ''}
                ${invoice.contactEmail ? `<p>${invoice.contactEmail}</p>` : ''}
                ${invoice.businessPhone ? `<p>${invoice.businessPhone}</p>` : ''}
                ${invoice.businessGSTIN ? `<p>GSTIN: ${invoice.businessGSTIN}</p>` : ''}
            </div>
        </div>

        <!-- META -->
        <table class="meta-strip">
            <tr>
                <td>
                    <span class="label">Invoice Date</span>
                    <span class="value">${formatDate(invoice.invoiceDate)}</span>
                </td>
                <td>
                    <span class="label">Due Date</span>
                    <span class="value">${formatDate(invoice.dueDate)}</span>
                </td>
                <td>
                    <span class="label">Reference</span>
                    <span class="value">${invoice.referenceNo || 'N/A'}</span>
                </td>
                <td>
                    <span class="label">Type</span>
                    <span class="value">${isProformaDoc ? 'Proforma' : 'Tax Invoice'}</span>
                </td>
            </tr>
        </table>

        <!-- BILL TO / SHIP TO -->
        <table class="card-row">
            <tr>
                <td>
                    <div class="card-title">Bill To</div>
                    <div class="primary-name">${invoice.customerName}</div>
                    ${invoice.customerAddress ? `<p>${invoice.customerAddress}</p>` : ''}
                    ${invoice.customerGSTIN ? `<p>GSTIN: ${invoice.customerGSTIN}</p>` : ''}
                    ${invoice.customerPhone ? `<p>Phone: ${invoice.customerPhone}</p>` : ''}
                </td>
                <td>
                    <div class="card-title">Ship To</div>
                    <p>${invoice.formShipAddress || invoice.customerAddress || 'N/A'}</p>
                </td>
            </tr>
        </table>

        <!-- ITEMS -->
        <div class="section-title">Items &amp; Description</div>

        <table class="items-table">
            <thead>
                <tr>
                    <th style="width:34%;">Description</th>
                    <th class="num" style="width:12%;">Qty</th>
                    <th class="num" style="width:18%;">Rate</th>
                    <th class="num" style="width:18%;">Tax</th>
                    <th class="num" style="width:18%;">Total</th>
                </tr>
            </thead>
            <tbody>
                ${invoice.items.length > 0 ? invoice.items.map((item) => {
                  const itemTax = (invoice.taxType === "GST (India)" && invoice.gstType === "CGST_SGST")
                    ? (Number(item.sgst_amount ?? 0) + Number(item.cgst_amount ?? 0))
                    : (invoice.taxType === "GST (India)" && invoice.gstType === "IGST")
                    ? Number(item.igst_amount ?? 0)
                    : invoice.taxType === "VAT"
                    ? Number(item.vat_amount ?? 0)
                    : invoice.taxType === "Sales Tax"
                    ? Number(item.sales_tax_amount ?? 0)
                    : 0;
                  return `
                <tr>
                    <td>
                        <strong>${item.description}</strong>
                        ${item.hsn ? `<br><span style="color:#8a9099;">HSN: ${item.hsn}</span>` : ''}
                        ${(item.batchNumber || (item as any).batch_number) ? `<br><span style="color:#8a9099;">Batch: ${item.batchNumber || (item as any).batch_number}</span>` : ''}
                    </td>
                    <td class="num">${item.quantity}</td>
                    <td class="num">${formatPrintMoney(item.rate)}</td>
                    <td class="num">${formatPrintMoney(itemTax)}</td>
                    <td class="num">${formatPrintMoney(item.total ?? (item.quantity * item.rate))}</td>
                </tr>`;
                }).join('') : `
                <tr>
                    <td colspan="5" style="text-align:center; color:#9aa0a6; padding:24px;">No line items</td>
                </tr>`}
            </tbody>
        </table>

        <div class="totals-wrap">
            <table class="totals-table">
                <tr>
                    <td>Subtotal</td>
                    <td>${formatPrintMoney(invoice.subtotal)}</td>
                </tr>
                ${invoice.taxType === "GST (India)" && invoice.gstType === "CGST_SGST" ? `
                <tr>
                    <td>SGST</td>
                    <td>${formatPrintMoney(invoice.items.reduce((t, i) => t + Number(i.sgst_amount ?? 0), 0))}</td>
                </tr>
                <tr>
                    <td>CGST</td>
                    <td>${formatPrintMoney(invoice.items.reduce((t, i) => t + Number(i.cgst_amount ?? 0), 0))}</td>
                </tr>` : ''}
                ${invoice.taxType === "GST (India)" && invoice.gstType === "IGST" ? `
                <tr>
                    <td>IGST</td>
                    <td>${formatPrintMoney(invoice.items.reduce((t, i) => t + Number(i.igst_amount ?? 0), 0))}</td>
                </tr>` : ''}
                ${invoice.taxType === "VAT" ? `
                <tr>
                    <td>VAT</td>
                    <td>${formatPrintMoney(invoice.items.reduce((t, i) => t + Number(i.vat_amount ?? 0), 0))}</td>
                </tr>` : ''}
                ${invoice.taxType === "Sales Tax" ? `
                <tr>
                    <td>Sales Tax</td>
                    <td>${formatPrintMoney(invoice.items.reduce((t, i) => t + Number(i.sales_tax_amount ?? 0), 0))}</td>
                </tr>` : ''}
                ${invoice.items.some(i => Number(i.tds_amount ?? 0) > 0) ? `
                <tr>
                    <td>TDS</td>
                    <td>${formatPrintMoney(invoice.items.reduce((t, i) => t + Number(i.tds_amount ?? 0), 0))}</td>
                </tr>` : ''}
                <tr class="grand-total">
                    <td>Grand Total</td>
                    <td>${formatPrintMoney(invoice.total)}</td>
                </tr>
            </table>
        </div>

        <div class="notes-box">
            <div class="card-title">Total In Words</div>
            <p>${numberToWords(invoice.total)}</p>
        </div>

        <div class="notes-box">
            <div class="card-title">Bank Details</div>
            <div class="bank-grid">
                <div class="item"><span class="label">Account Name:</span><span class="value">${invoice.bankAccountName || 'N/A'}</span></div>
                <div class="item"><span class="label">Account Number:</span><span class="value">${invoice.bankAccountNumber || 'N/A'}</span></div>
                <div class="item"><span class="label">IFSC:</span><span class="value">${invoice.bankIFSC || 'N/A'}</span></div>
                <div class="item"><span class="label">Account Type:</span><span class="value">${invoice.bankAccountType || 'N/A'}</span></div>
                <div class="item"><span class="label">Bank:</span><span class="value">${invoice.bankName || 'N/A'}</span></div>
                <div class="item"><span class="label">Branch:</span><span class="value">${invoice.bankBranch || 'N/A'}</span></div>
            </div>
        </div>

        ${invoice.terms ? `
        <div class="notes-box">
            <div class="card-title">Terms &amp; Conditions</div>
            <p>${invoice.terms}</p>
        </div>` : ''}

        <!-- SIGNATURE -->
        <table class="signature-row">
            <tr>
                <td>${invoice.signatory || 'Prepared By'}</td>
                <td>Authorized Signatory</td>
            </tr>
        </table>

        <!-- FOOTER -->
        <div class="footer">
            <p>Invoice ${invoice.invoiceNo} | ${formatDate(invoice.invoiceDate)} | ${invoice.customerName} — generated on ${new Date().toLocaleDateString('en-IN')}</p>
        </div>

    </div>
</div>
</div>

</body>
</html>`;

    // Create a temporary container for your invoice HTML
    const container = document.createElement("div");
    container.style.position = "fixed";
    container.style.left = "-9999px";
    container.innerHTML = html;
    document.body.appendChild(container);

    const element = container.querySelector(".page") as HTMLElement;
    if (!element) return;

    // html2pdf options
    const options = {
      margin: 10,
      filename: `Invoice-${invoice.invoiceNo}.pdf`,
      image: { type: 'png', quality: 1 },
      html2canvas: { scale: 2, useCORS: true, allowTaint: true },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'] } // automatically split pages
    };

    // Generate PDF
    html2pdf().set(options).from(element).save().finally(() => {
      document.body.removeChild(container);

      toast({
        title: "Invoice Downloaded",
        description: `Invoice ${invoice.invoiceNo} downloaded as PDF.`,
      });
    });
  };

  const addInvoiceItem = () => {
    setInvoiceItems([
      ...invoiceItems,
      {
        id: String(Date.now()),
        description: "",
        hsn: "",
        material: "",
        quantity: 1,
        rate: 0,
        amount: 0,
        sgst: 0,
        cgst: 0,
        tds: 0,
        discount: 0,

        sgst_percent: 9,
        sgst_amount: 0,
        cgst_percent: 9,
        cgst_amount: 0,
        igst_percent: 0,
        igst_amount: 0,
        vat_percent: 0,
        vat_amount: 0,
        sales_tax_percent: 0,
        sales_tax_amount: 0,
      },
    ]);
  };

  const removeInvoiceItem = (id: string) => {
    setInvoiceItems(invoiceItems.filter((item) => item.id !== id));
  };

  const updateInvoiceItem = (id: string, patch: Partial<InvoiceItem>) => {
    setInvoiceItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, ...patch } : it))
    );
  };

  // Computed totals for the Create Invoice form (live summary)
  const calcLineAmount = (it: InvoiceItem) => {
    const gross = (Number(it.quantity) || 0) * (Number(it.rate) || 0);
    const disc = (Number(it.discount) || 0) / 100;
    return gross * (1 - disc);
  };
  const formSubtotal = invoiceItems.reduce((s, it) => s + calcLineAmount(it), 0);
  const effectiveTaxRate =
    formTaxScheme === "none"
      ? 0
      : formTaxRate === "custom"
        ? Number(formCustomTaxRate) || 0
        : Number(formTaxRate) || 0;
  const formTaxableBase = formSubtotal + (Number(formFreight) || 0) + (Number(formOtherCharges) || 0);
  const formTaxAmount = (formTaxableBase * effectiveTaxRate) / 100;
  const formGrandTotal = formTaxableBase + formTaxAmount;
  const currencySym = getSymbolFromCurrency(formCurrency);
  const fmt = (n: number) =>
    `${currencySym}${(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;


  const calculateItemTotal = (quantity: number, rate: number) => {
    const amount = quantity * rate;
    let sgst = 0, cgst = 0, igst = 0;

    if (invoiceTaxConfig.taxType === "GST (India)") {
      const gstRate = 0.18; // 18% GST default
      const gstAmount = amount * gstRate;
      if (invoiceTaxConfig.gstType === "CGST_SGST") {
        sgst = gstAmount / 2;
        cgst = gstAmount / 2;
      } else {
        igst = gstAmount;
      }
    } else if (invoiceTaxConfig.taxType === "VAT") {
      sgst = amount * 0.09;
      cgst = amount * 0.09;
    }

    const total = amount + sgst + cgst + igst;
    return { amount, sgst, cgst, igst, total };
  };

  /* useEffect(() => {
     if (selectedInvoice) {
       // Customer Info
       setCustomerName(selectedInvoice.customerName || "");
       setCustomerPhone(selectedInvoice.customerPhone || "");
       setCustomerAddress(selectedInvoice.customerAddress || "");
       setCustomerGSTIN(selectedInvoice.customerGSTIN || "");

       // Company Info
       setBusinessName(selectedInvoice.businessName || "");
       setBusinessPhone(selectedInvoice.businessPhone || "");
       setBusinessAddress(selectedInvoice.businessAddress || "");
       setBusinessGSTIN(selectedInvoice.businessGSTIN || "");
       setBusinessPAN(selectedInvoice.businessPAN || "");

       // Invoice Dates & Reference
       setInvoiceDate(selectedInvoice.invoiceDate || "");
       setDueDate(selectedInvoice.dueDate || "");
       setReferenceNumber(selectedInvoice.referenceNumber || "");

       // Contact Info
       setContactPhone(selectedInvoice.contactPhone || "");
       setContactEmail(selectedInvoice.contactEmail || "");

       // Bank Info
       setBankAccountName(selectedInvoice.bankAccountName || "");
       setBankAccountNumber(selectedInvoice.bankAccountNumber || "");
       setBankIFSC(selectedInvoice.bankIFSC || "");
       setBankName(selectedInvoice.bankName || "");
       setBankBranch(selectedInvoice.bankBranch || "");
       setBankAccountType(selectedInvoice.bankAccountType || "");

       // Invoice items
       setInvoiceItems(selectedInvoice.items || []);

       // Terms & Signatory
       setTerms(selectedInvoice.terms || "");
       setSignatory(selectedInvoice.signatory || "");

       // Tax Info
       setInvoiceTaxConfig({
         taxType: selectedInvoice.taxType || "None",
         gstType: selectedInvoice.gstType || "",
         placeOfSupply: selectedInvoice.placeOfSupply || "",
         cessPercent: selectedInvoice.cessPercentage || 0,
       });

       // Recurring Info
       setIsRecurring(selectedInvoice.recurring || false);
       setRecurringFrequency(selectedInvoice.frequency || "");
       setRecurringStartDate(selectedInvoice.startDate || "");
       setRecurringEndType(selectedInvoice.endAfter ? "occurrences" : selectedInvoice.endDate ? "date" : "");
       setRecurringOccurrences(selectedInvoice.endAfter || 0);
       setRecurringEndDate(selectedInvoice.endDate || "");

       // Reminders
       setSendReminders(selectedInvoice.reminder || false);
       setReminderDaysBefore(selectedInvoice.reminderDaysBefore || 0);
       setReminderOnDueDate(selectedInvoice.reminderOnDueDate || false);
       setReminderAfterEnabled(selectedInvoice.reminderDaysAfter ? true : false);
       setReminderDaysAfter(selectedInvoice.reminderDaysAfter || 0);
     } else {
       // Clear fields for new invoice
       setCustomerName("");
       setCustomerPhone("");
       setCustomerAddress("");
       setCustomerGSTIN("");

       setBusinessName("");
       setBusinessPhone("");
       setBusinessAddress("");
       setBusinessGSTIN("");
       setBusinessPAN("");

       setInvoiceDate("");
       setDueDate("");
       setReferenceNumber("");

       setContactPhone("");
       setContactEmail("");

       setBankAccountName("");
       setBankAccountNumber("");
       setBankIFSC("");
       setBankName("");
       setBankBranch("");
       setBankAccountType("");

       setInvoiceItems([]);

       setTerms("");
       setSignatory("");

       setTaxType("");
       setPlaceOfSupply("");
       setGstType("");
       setCessPercentage(0);

       setIsRecurring(false);
       setRecurringFrequency("");
       setRecurringStartDate("");
       setRecurringEndType("");
       setRecurringOccurrences(0);
       setRecurringEndDate("");

       setSendReminders(false);
       setFormIsProforma(false);
     setFormCurrency("INR");
     setFormExchangeRate(1);
      setFormOrderRef("");
     setFormContactPerson("");
     setFormCustomerEmail("");
     setFormShipAddress("");
     setFormDeliveryDate("");
     setFormDispatchVia("");
     setFormTaxScheme("gst");
     setFormTaxRate("18");
     setFormCustomTaxRate(0);
     setFormFreight(0);
     setFormOtherCharges(0);
     setFormPaymentTerms("30 Days Net");
     setFormBankInfo("");
     setFormInternalRemarks("");
       setReminderDaysBefore(0);
       setReminderOnDueDate(false);
       setReminderAfterEnabled(false);
       setReminderDaysAfter(0);
     }
   }, [selectedInvoice]);
 */


  const openEditInvoice = (invoice: any) => {

    console.log("Full Invoice Object:", invoice);
    console.log("Invoice object passed to edit:", invoice);
    console.log("invoice.order_reference:", invoice.recurringEndDate);
    setSelectedInvoice(invoice);

    setCustomerId(invoice.customerId || "");

    // Prefill all form states
    setFormCustomerName(invoice.customerName || "");
    setCustomerPhone(invoice.customerPhone || "");
    setFormCustomerAddress(invoice.customerAddress || "");
    setFormCustomerGSTIN(invoice.customerGSTIN || "");
    setFormShipAddress(invoice.formShipAddress || "");

    setBusinessName(invoice.businessName || "");
    setBusinessPhone(invoice.businessPhone || "");
    setBusinessAddress(invoice.businessAddress || "");
    setBusinessGSTIN(invoice.businessGSTIN || "");
    setBusinessPAN(invoice.businessPAN || "");

    setInvoiceNumber(invoice.invoiceNo || "");
    setInvoiceDate(invoice.invoiceDate.split("T")[0]); // simplest
    setDueDate(invoice.dueDate.split("T")[0]);
    setReferenceNumber(invoice.referenceNumber || "");

    setContactPhone(invoice.ontactPhone || "");
    setContactEmail(invoice.ontactEmail || "");


    setFormOrderRef(invoice.formOrderRef ?? "");


    setBankAccountName(invoice.bankAccountName || "");
    setBankAccountNumber(invoice.bankAccountNumber || "");
    setBankIFSC(invoice.bankIFSC || "");
    setBankName(invoice.bankName || "");
    setBankBranch(invoice.bankBranch || "");
    setBankAccountType(invoice.bankAccountType || "");

    setInvoiceItems(invoice.items || []);

    setTerms(invoice.terms || "");
    setSignatory(invoice.signatory || "");

    setInvoiceTaxConfig({
      taxType: invoice.taxType || "None",
      gstType: invoice.gstType || "",
      placeOfSupply: invoice.placeOfSupply || "",
      cessPercent: invoice.cessPercentage || 0,
    });


    setFormDeliveryDate(invoice.formDeliveryDate.split("T")[0] || "");
    setFormDispatchVia(invoice.formDispatchVia || "");

    setFormContactPerson(invoice.formContactPerson || "");
    setFormCustomerEmail(invoice.formCustomerEmail || "");

    setFormFreight(invoice.formFreight || 0);
    setFormOtherCharges(invoice.formOtherCharges || 0);
    setFormNotes(invoice.formNotes || "");
    setFormInternalRemarks(invoice.formInternalRemarks || "");


    setIsRecurring(invoice.recurring || true);
    setRecurringFrequency(invoice.recurringFrequency || "");
    setRecurringStartDate(invoice.recurringStartDate.split("T")[0] || "");
    setRecurringEndType(invoice.recurringEndType ? "occurrences" : invoice.endDate ? "date" : "");
    setRecurringOccurrences(invoice.recurringOccurrences || 0);
    setRecurringEndDate(invoice.recurringEndDate?.split("T")[0] || "");

    setSendReminders(invoice.reminder || true);
    setReminderDaysBefore(invoice.reminderDaysBefore || 0);
    setReminderOnDueDate(invoice.reminderOnDueDate || false);
    setReminderAfterEnabled(invoice.reminderDaysAfter ? true : false);
    setReminderDaysAfter(invoice.reminderDaysAfter || 0);

    setFormIsProforma(
      invoice.type === "proforma" ||
      invoice.formIsProforma === "proforma"
    );
    setFormCurrency(invoice.formCurrency || "INR");
    setFormExchangeRate(invoice.formExchangeRate ?? 1);
    setIsCreateDialogOpen(true); // finally open modal
  };

  const handleSaveInvoice = async (
    status: "Draft" | "Pending" = "Pending"
  ) => {
    // Guards against a double-click (or a slow request the user retries by
    // clicking again) firing this twice — each call used to succeed
    // independently and create two separate real invoices with identical
    // data, since the server assigns each its own valid, unique number.
    if (isSavingInvoice) return;
    setIsSavingInvoice(true);

    const getErrorMessage = (error: any): string => {
      if (error.response) {
        const data = error.response.data;

        if (data?.message) return data.message;

        if (data?.errors) {
          return Object.entries(data.errors)
            .map(([field, msg]: [string, any]) =>
              `${field}: ${Array.isArray(msg) ? msg.join(", ") : msg}`
            )
            .join("; ");
        }

        return JSON.stringify(data);
      }

      return error.message || "An unknown error occurred.";
    };

    try {
      // ========================
      // 1️⃣ VALIDATION
      // ========================
      if (!invoiceItems || invoiceItems.length === 0) {
        toast({
          title: "Error",
          description: "Add at least one invoice item.",
          variant: "destructive",
        });
        return;
      }

      if (!invoiceDate || !dueDate) {
        toast({
          title: "Missing Date",
          description: "Invoice date and due date are required.",
          variant: "destructive",
        });
        return;
      }

      const invoiceDt = new Date(invoiceDate);
      const dueDt = new Date(dueDate);

      if (Number.isNaN(invoiceDt.getTime()) || Number.isNaN(dueDt.getTime())) {
        toast({
          title: "Invalid Date",
          description: "Please select valid dates.",
          variant: "destructive",
        });
        return;
      }

      if (dueDt < invoiceDt) {
        toast({
          title: "Invalid Due Date",
          description: "Due date cannot be before invoice date.",
          variant: "destructive",
        });
        return;
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (formCustomerEmail && !emailRegex.test(formCustomerEmail)) {
        toast({
          title: "Invalid Email",
          description: "Enter a valid email address.",
          variant: "destructive",
        });
        return;
      }

      // ========================
      // 2️⃣ ITEM CALCULATION
      // ========================

      const itemsWithTotals = invoiceItems.map((item) => {
        const quantity = Number(item.quantity) || 0;
        const rate = Number(item.rate) || 0;
        const shipping = Number(item.shipping) || 0;

        const amount = quantity * rate;

        let cgst_amount = 0,
          sgst_amount = 0,
          igst_amount = 0,
          vat_amount = 0,
          sales_tax_amount = 0;

        if (invoiceTaxConfig.taxType === "GST (India)") {
          if (invoiceTaxConfig.gstType === "CGST_SGST") {
            cgst_amount = amount * 0.09;
            sgst_amount = amount * 0.09;
          } else {
            igst_amount = amount * 0.18;
          }
        } else if (invoiceTaxConfig.taxType === "VAT") {
          vat_amount = amount * 0.12;
        } else if (invoiceTaxConfig.taxType === "Sales Tax") {
          sales_tax_amount = amount * 0.1;
        }

        const tax_amount =
          cgst_amount +
          sgst_amount +
          igst_amount +
          vat_amount +
          sales_tax_amount;

        const tds_amount = Number(item.tds) || 0;

        const total = amount + tax_amount - tds_amount + shipping;

        return {
          ...item,
          quantity,
          rate,
          amount,
          shipping,
          cgst_amount,
          sgst_amount,
          igst_amount,
          vat_amount,
          sales_tax_amount,
          tax_amount,
          tds_amount,
          total: +total.toFixed(2),
        };
      });

      // ========================
      // 3️⃣ TOTALS
      // ========================

      const subtotal = itemsWithTotals.reduce((s, i) => s + i.amount, 0);

      const sgstTotal = itemsWithTotals.reduce((s, i) => s + i.sgst_amount, 0);
      const cgstTotal = itemsWithTotals.reduce((s, i) => s + i.cgst_amount, 0);
      const igstTotal = itemsWithTotals.reduce((s, i) => s + i.igst_amount, 0);
      const vatTotal = itemsWithTotals.reduce((s, i) => s + i.vat_amount, 0);
      const salesTaxTotal = itemsWithTotals.reduce(
        (s, i) => s + i.sales_tax_amount,
        0
      );

      const tdsTotal = itemsWithTotals.reduce((s, i) => s + i.tds_amount, 0);
      const shippingTotal = itemsWithTotals.reduce((s, i) => s + i.shipping, 0);

      const taxAmount =
        sgstTotal + cgstTotal + igstTotal + vatTotal + salesTaxTotal;

      const freight = Number(formFreight) || 0;
      const otherCharges = Number(formOtherCharges) || 0;

      const baseTotal =
        subtotal +
        taxAmount -
        tdsTotal +
        shippingTotal +
        freight +
        otherCharges;

      // Line items are entered in formCurrency's context (a USD customer's
      // "Unit Price" is understood as $, not ₹), so baseTotal already IS
      // the invoice's own-currency total — no conversion belongs here.
      // exchange_rate is saved separately purely so a base-currency
      // equivalent can be derived later (e.g. for reporting).
      const totalAmount = baseTotal;

      // ========================
      // 4️⃣ INVOICE NUMBER
      // ========================

      const invoiceNumber =
        selectedInvoice?.invoice_number ||
        generateInvoiceNumber(invoices);

      // ========================
      // 5️⃣ PAYLOAD
      // ========================

      const payload: any = {
        invoice_date: invoiceDate,
        due_date: dueDate,
        delivery_date: formDeliveryDate || null,
        dispatch_type: formDispatchVia || null,

        customer_id: customerId ? Number(customerId) : null,
        customer_name: formCustomerName,
        customer_phone: formCustomerPhone,
        customer_email: formCustomerEmail || null,
        contact_person: formContactPerson || null,

        customer_address: formCustomerAddress,
        billing_address: formCustomerAddress || null,
        delivery_address: formShipAddress || null,
        customer_gstin: formCustomerGSTIN,

        company_name: businessName,
        company_phone: businessPhone,
        company_address: businessAddress,
        company_gstin: businessGSTIN,
        company_pan: businessPAN,

        contact_phone: contactPhone,
        contact_email: contactEmail,

        bank_name: bankName,
        notes: formNotes,

        currency: formCurrency || "INR",
        exchange_rate: formExchangeRate,
        order_reference: (formOrderRef ?? "").trim() || null,

        tax_type: invoiceTaxConfig.taxType,
        gst_type: invoiceTaxConfig.gstType,

        items: itemsWithTotals,

        invoice_number: invoiceNumber,

        subtotal,
        tax_amount: taxAmount,
        total_amount: totalAmount,

        sgst_total: sgstTotal,
        cgst_total: cgstTotal,
        igst_total: igstTotal,
        vat_total: vatTotal,
        sales_tax_total: salesTaxTotal,
        tds_total: tdsTotal,

        shipping_charge: formFreight || 0,
        freight,
        other_charges: otherCharges,

        amount_paid: 0,
        payments: [],

        terms,
        signatory,
        remarks: formInternalRemarks || null,
        status: status,

        // Recurring fields - Safer handling to avoid 422
        frequency: isRecurring ? recurringFrequency : null,
        start_date: isRecurring && recurringStartDate ? recurringStartDate : null,
        end_after: isRecurring && recurringEndType === "occurrences" && recurringOccurrences
          ? Number(recurringOccurrences)
          : null,
        end_date: isRecurring && recurringEndType === "date" && recurringEndDate
          ? recurringEndDate
          : null,

        reminder: Boolean(sendReminders),
        before_due_days: sendReminders && reminderDaysBefore ? Number(reminderDaysBefore) : null,
        reminder_on_due_date: Boolean(sendReminders && reminderOnDueDate),
        overdue_reminder_days: reminderAfterEnabled && reminderDaysAfter
          ? Number(reminderDaysAfter)
          : null,

        type: formIsProforma ? "proforma" : "invoice",

        // Links this invoice back to the Delivery Challan it was
        // pre-filled from (see the prefillInvoice effect above) — only
        // set once actually saved, so cancelling the form doesn't wrongly
        // mark the DC as invoiced.
        delivery_challan_id: deliveryChallanId || undefined,
      };

      // ========================
      // 6️⃣ API CALL
      // ========================

      let response: AxiosResponse<Invoice>;

      if (selectedInvoice?.id) {
        response = await axios.put(`/api/invoices/${selectedInvoice.id}`, payload);
        setInvoices((prev) =>
          prev.map((inv) => (inv.id === selectedInvoice.id ? response.data : inv))
        );
      } else {
        response = await axios.post("/api/invoices", payload);
        setInvoices((prev) => [...prev, response.data]);
        setDeliveryChallanId(null);
      }

      // Save Recurring if enabled
      if (isRecurring) {
        try {
          await saveRecurringInvoice(response.data);
        } catch (recErr) {
          console.warn("Recurring save warning:", recErr);
        }
      }

      // Refresh both lists
      await fetchInvoices();
      await fetchRecurringInvoices();

      // Success Message


      // ========================
      // 7️⃣ RESET
      // ========================
      setIsCreateDialogOpen(false);
      setInvoiceItems([]);
      setSelectedInvoice(null);
      setIsRecurring(false);

    } catch (error: any) {
      console.error("❌ INVOICE SAVE ERROR:", error);
      toast({
        title: "Failed to save invoice",
        description: getErrorMessage(error),
        variant: "destructive",
      });
    } finally {
      setIsSavingInvoice(false);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, []);

  // Customer records store address as separate parts (address_line1/2,
  // city, state, postal_code, country) rather than one combined string —
  // `billing_address`/`shipping_address` are legacy fields that are null on
  // every real customer, which is why the Bill To/Ship To fields silently
  // stayed empty on customer select. Assemble a display string from the
  // parts that actually hold data.
  const buildAddressFromParts = (...parts: Array<string | null | undefined>) =>
    parts.filter((p) => p && p.trim()).join(", ");

  const handleCustomerChange = (id) => {
    console.log("👉 Selected Customer ID:", id);
    console.log("👉 ID type:", typeof id);

    setCustomerId(id);

    const customer = customers.find(
      c => String(c.id) === String(id)
    );

    if (customer) {

      setFormCustomerName(customer.customer_name || "");

      setFormCustomerGSTIN(
        customer.gst_number ||
        customer.customer_gstin ||
        customer.gstin ||
        ""
      );

      setFormCustomerAddress(
        customer.billing_address ||
        customer.address ||
        buildAddressFromParts(
          customer.address_line1,
          customer.address_line2,
          customer.city,
          customer.state,
          customer.postal_code,
          customer.country
        )
      );

      // Ship To stays blank when the customer's own records say it's the
      // same as billing (matches the field's "leave blank if same as
      // billing" placeholder) — only populate it when there's a genuinely
      // distinct shipping address on file.
      if (!customer.same_as_billing) {
        setFormShipAddress(
          customer.shipping_address ||
          buildAddressFromParts(
            customer.shipping_address_line1,
            customer.shipping_address_line2,
            customer.shipping_city,
            customer.shipping_state,
            customer.shipping_postal_code,
            customer.shipping_country
          )
        );
      } else {
        setFormShipAddress("");
      }

      setFormCustomerPhone(
        customer.mobile ||
        customer.phone ||
        ""
      );

      setFormCustomerEmail(customer.email || "");
      setFormContactPerson(customer.contact_person || "");

      // Invoice currency follows the customer's own default currency
      // (Customer Master) — falls back to the company's base currency if
      // the customer has none set. The exchange-rate effect below reacts
      // to this automatically; no manual currency/rate entry needed.
      setFormCurrency(customer.currency || currency);
    }
  };

  const fetchInvoices = async () => {
    try {
      const response = await axios("/api/invoices");
      console.log("Invoice response:", response.data);
      const formatted = response.data.map((inv: any) => ({
        id: inv.id,
        customerId: inv.customer_id,
        invoiceNo: inv.invoice_number,
        referenceNumber: inv.reference_number,
        invoiceDate: inv.invoice_date,
        dueDate: inv.due_date,
        referenceNo: inv.reference_number,
        customerName: inv.customer_name,
        customerGSTIN: inv.customer_gstin,
        customerAddress: inv.customer_address,
        customerPhone: inv.customer_phone,
        businessName: inv.company_name,
        businessGSTIN: inv.company_gstin,
        businessAddress: inv.company_address,
        businessPhone: inv.company_phone,
        businessPAN: inv.company_pan,
        bankAccountName: inv.account_name || "",
        bankAccountNumber: inv.account_number || "",
        bankIFSC: inv.ifsc_code || "",
        bankName: inv.bank_name || "",
        bankBranch: inv.branch_name || "",
        bankAccountType: inv.account_type || "",
        items: inv.items || [],
        terms: inv.terms || "",
        signatory: inv.signatory || "",
        subtotal: parseFloat(inv.subtotal),
        tds_amount: parseFloat(inv.tds_total || 0),
        sgstTotal: parseFloat(inv.tax_amount) / 2,
        cgstTotal: parseFloat(inv.tax_amount) / 2,
        igstTotal: parseFloat(inv.igst_total || 0),
        vatTotal: parseFloat(inv.vat_total || 0),
        salesTaxTotal: parseFloat(inv.sales_tax_total || 0),
        total: parseFloat(inv.total_amount),
        amountPaid: parseFloat(inv.amount_paid),
        taxType: inv.tax_type,
        gstType: inv.gst_type,
        placeOfSupply: inv.place_of_supply,
        contactEmail: inv.contact_email,     // <-- ADD THIS
        formCustomerEmail: inv.customer_email,
        contactPhone: inv.contact_phone,
        formFreight: parseFloat(inv.shipping_charge || 0),
        formOtherCharges: parseFloat(inv.other_charges || 0),
        formNotes: inv.notes || "",
        formInternalRemarks: inv.remarks || "",
        recurringFrequency: inv.frequency || "",
        recurringOccurrences: inv.end_after || 0,
        recurringStartDate: inv.start_date || "",
        reminderDaysBefore: inv.before_due_days || 0,
        reminderOnDueDate: inv.reminder_on_due_date || false,
        reminderDaysAfter: inv.overdue_reminder_days || 0,
        reminderAfterEnabled: inv.overdue_reminder_days ? true : false,
        recurringEndType: inv.end_after ? "occurrences" : inv.end_date ? "date" : "",
        recuringEndDate: inv.end_date || "",
        reccuringEndAfter: inv.end_after || 0,

        cessPercentage: inv.cess_percentage || 0,
        tdsTotal: parseFloat(inv.tds_total || 0),
        formOrderRef: inv.order_reference || "",
        formContactPerson: inv.contact_person || "",
        formShipAddress: inv.delivery_address || "",
        formDeliveryDate: inv.delivery_date || "",
        currency: inv.currency || "INR",
        formCurrency: inv.currency || "INR",
        formExchangeRate: inv.exchange_rate || 1,

        formDispatchVia: inv.dispatch_type || "",
        type: inv.type || null,
        isProforma: inv.type === "proforma" || inv.is_proforma === true,
        formIsProforma: inv.type === "proforma",
        approvalStatus: inv.approval_status || "none",
        rejectionReason: inv.rejection_reason || null,
        approvedBy: inv.approved_by || null,
        approvedAt: inv.approved_at || null,
        sentAt: inv.sent_at || null,
        payments: (inv.payments || []).map((p: any) => ({
          id: p.id,
          amount: parseFloat(p.amount),
          method: p.method,
          reference: p.reference,
          date: p.date || p.payment_date || p.created_at, // handle all cases
        })),
        status: inv.status,
      }));
      setInvoices(formatted);
    } catch (error) {
      console.error(error);
    }
  };


  return (
    <Layout>
      <div className="p-4 sm:p-6 lg:p-8 space-y-4 sm:space-y-6 lg:space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-foreground">Invoices</h1>
            <p className="text-muted-foreground mt-2">
              Manage and track all invoices
            </p>
          </div>
          <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="h-4 w-4 mr-2" />
                Create Invoice
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-[95vw] xl:max-w-7xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="text-xl sm:text-2xl">Create New Invoice</DialogTitle>
              </DialogHeader>

              <div className="space-y-4 sm:space-y-6">
                {/* Two-column layout: form (left) + sticky live summary (right) */}
                <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-4 items-start">
                  {/* LEFT: form sections */}
                  <div className="space-y-4">
                    {/* Invoice Details */}
                    <Card>
                      <CardHeader className="p-4 sm:p-6 flex flex-row items-center justify-between">
                        <CardTitle className="text-base sm:text-lg flex items-center gap-2">
                          <span className="text-amber-500">✦</span>
                          Invoice Details
                          {formIsProforma && (
                            <Badge variant="secondary" className="ml-1">Pro-forma</Badge>
                          )}
                        </CardTitle>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">
                            {formIsProforma ? "Pro-forma Invoice" : "Standard Invoice"}
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setFormIsProforma((p) => !p);
                              const nextProforma = !formIsProforma;
                              if (!formInvoiceNo || formInvoiceNo.startsWith("PF-") || formInvoiceNo.startsWith("INV-")) {
                                const seq = String(invoices.length + 1).padStart(4, "0");
                                setFormInvoiceNo(nextProforma ? `PF-${seq}` : `INV-${seq}`);
                              }
                            }}
                          >
                            {formIsProforma ? "Set Standard" : "Set Pro-forma"}
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 p-4 sm:p-6 pt-0 sm:pt-0">
                        <div className="space-y-2">
                          <Label>Invoice No*</Label>
                          <Input
                            placeholder="INV/2025/001"
                            value={selectedInvoice ? invoiceNumber : `${invoiceNumber} (provisional)`}
                            readOnly
                          />
                          {!selectedInvoice && (
                            <p className="text-[11px] text-muted-foreground">
                              Assigned by the server when you save — this is just a preview.
                            </p>
                          )}
                        </div>
                        <div className="space-y-2">
                          <Label>Invoice Date</Label>
                          <Input
                            type="date"
                            value={invoiceDate}
                            onChange={(e) => setInvoiceDate(e.target.value)}
                          />                        </div>
                        <div className="space-y-2">
                          <Label>Due Date</Label>
                          <Input
                            type="date"
                            value={dueDate}
                            onChange={(e) => setDueDate(e.target.value)}
                          />                        </div>
                        <div className="space-y-2">
                          <Label>Currency</Label>
                          <Input
                            readOnly
                            value={
                              formCurrency
                                ? `${formCurrency} - ${currencyData[formCurrency]?.name ?? ""}`
                                : "Select a customer first"
                            }
                          />
                          <p className="text-[11px] text-muted-foreground">
                            Set automatically from the customer's default currency.
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label>Applied Exchange Rate</Label>
                          <Input
                            readOnly
                            className="font-mono"
                            value={
                              formCurrency && formCurrency !== currency
                                ? `1 ${currency} = ${Number(formExchangeRate).toFixed(4)} ${formCurrency}`
                                : `1 ${currency} = 1.0000 ${currency}`
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Order Reference</Label>
                          <Input
                            placeholder="SO-0001 / manual"
                            value={formOrderRef}
                            onChange={(e) => setFormOrderRef(e.target.value)}
                          />
                        </div>
                      </CardContent>
                    </Card>

                    {/* Bill To & Ship To */}
                    <Card>
                      <CardContent className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div>
                          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                            Bill To
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-2">
                              <Label>Customer Name *</Label>

                              {/* ✅ Select Customer */}
                              <Select value={customerId} onValueChange={handleCustomerChange}>
                                <SelectTrigger>
                                  <SelectValue placeholder="Select Customer" />
                                </SelectTrigger>

                                <SelectContent>
                                  {customers.map((cust) => (
                                    <SelectItem key={cust.id} value={cust.id}>
                                      {cust.customer_name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>


                            </div>
                            <div className="space-y-2">
                              <Label>GSTIN / VAT No.</Label>
                              <Input
                                placeholder="Tax ID"
                                value={formCustomerGSTIN}
                                onChange={(e) => setFormCustomerGSTIN(e.target.value)}
                              />
                            </div>
                            <div className="space-y-2 sm:col-span-2">
                              <Label>Billing Address</Label>
                              <Textarea
                                rows={2}
                                placeholder="Street, City, State, PIN"
                                value={formCustomerAddress}
                                onChange={(e) => setFormCustomerAddress(e.target.value)}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Contact Person</Label>
                              <Input
                                placeholder="Name"
                                value={formContactPerson}
                                onChange={(e) => setFormContactPerson(e.target.value)}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Email</Label>
                              <Input
                                type="email"
                                placeholder="email@company.com"
                                value={formCustomerEmail}
                                onChange={(e) => setFormCustomerEmail(e.target.value)}
                              />
                            </div>
                          </div>
                        </div>
                        <div>
                          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                            Ship To (if different)
                          </div>
                          <div className="space-y-3">
                            <div className="space-y-2">
                              <Label>Delivery Address</Label>
                              <Textarea
                                rows={2}
                                placeholder="Leave blank if same as billing"
                                value={formShipAddress}
                                onChange={(e) => setFormShipAddress(e.target.value)}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Delivery Date</Label>
                              <Input
                                type="date"
                                value={formDeliveryDate}
                                onChange={(e) => setFormDeliveryDate(e.target.value)}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Dispatch Via</Label>
                              <Input
                                placeholder="Transport / courier"
                                value={formDispatchVia}
                                onChange={(e) => setFormDispatchVia(e.target.value)}
                              />
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    {/* Items */}
                    <Card>
                      <CardHeader className="flex flex-row items-center justify-between p-4 sm:p-6">
                        <CardTitle className="text-base sm:text-lg flex items-center gap-2">
                          <span className="text-emerald-500">◈</span>
                          Items
                          <span className="text-xs font-normal text-muted-foreground">
                            ({invoiceItems.length})
                          </span>
                        </CardTitle>
                        <Button size="sm" onClick={addInvoiceItem}>
                          <Plus className="h-4 w-4 mr-1" /> Add Item
                        </Button>
                      </CardHeader>
                      <CardContent className="p-4 sm:p-6 pt-0 sm:pt-0 space-y-2">
                        {invoiceItems.length === 0 ? (
                          <div className="text-center py-8 text-muted-foreground text-sm">
                            <FileText className="h-8 w-8 mx-auto mb-2 opacity-30" />
                            Click <b className="text-foreground">+ Add Item</b> to begin
                          </div>
                        ) : (
                          <>
                            <div className="hidden md:grid grid-cols-[2fr_0.8fr_1fr_0.8fr_1fr_40px] gap-2 px-1 text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
                              <span>Description</span>
                              <span>Qty</span>
                              <span>Unit Price</span>
                              <span>Disc %</span>
                              <span className="text-right">Amount</span>
                              <span></span>
                            </div>
                            {invoiceItems.map((item) => (
                              <div
                                key={item.id}
                                className="grid grid-cols-1 md:grid-cols-[2fr_0.8fr_1fr_0.8fr_1fr_40px] gap-2 items-center border rounded-md p-2 md:border-0 md:p-0"
                              >
                                <Input
                                  placeholder="Item description"
                                  value={item.description}
                                  onChange={(e) => updateInvoiceItem(item.id, { description: e.target.value })}
                                />
                                <Input
                                  type="number"
                                  min={0}
                                  value={item.quantity}
                                  onChange={(e) => updateInvoiceItem(item.id, { quantity: parseFloat(e.target.value) || 0 })}
                                />
                                <Input
                                  type="number"
                                  min={0}
                                  value={item.rate}
                                  onChange={(e) => updateInvoiceItem(item.id, { rate: parseFloat(e.target.value) || 0 })}
                                />
                                <Input
                                  type="number"
                                  min={0}
                                  max={100}
                                  value={item.discount ?? 0}
                                  onChange={(e) => updateInvoiceItem(item.id, { discount: parseFloat(e.target.value) || 0 })}
                                />
                                <div className="text-right font-mono text-sm font-semibold">
                                  {formatMoney(calcLineAmount(item), formCurrency)}
                                </div>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => removeInvoiceItem(item.id)}
                                  aria-label="Remove item"
                                >
                                  <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                              </div>
                            ))}
                          </>
                        )}
                      </CardContent>
                    </Card>

                    {/* Tax & Charges */}
                    <Card>
                      <CardHeader className="flex flex-row items-center justify-between p-4 sm:p-6">
                        <CardTitle className="text-base sm:text-lg flex items-center gap-2">
                          <span className="text-purple-500">%</span>
                          Tax & Charges
                        </CardTitle>
                        <span className="text-xs text-muted-foreground uppercase">
                          {formTaxScheme === "gst" && "GST Mode"}
                          {formTaxScheme === "igst" && "IGST Mode"}
                          {formTaxScheme === "vat" && "VAT Mode"}
                          {formTaxScheme === "none" && "Tax Exempt"}
                          {formTaxScheme === "custom" && "Custom Tax"}
                        </span>
                      </CardHeader>
                      <CardContent className="p-4 sm:p-6 pt-0 sm:pt-0 space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-2">
                            <Label>Tax Scheme</Label>
                            <Select
                              value={formTaxScheme}
                              onValueChange={(v) => setFormTaxScheme(v as typeof formTaxScheme)}
                            >
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="gst">GST (India)</SelectItem>
                                <SelectItem value="igst">IGST (Inter-state India)</SelectItem>
                                <SelectItem value="vat">VAT (International)</SelectItem>
                                <SelectItem value="none">No Tax / Tax Exempt</SelectItem>
                                <SelectItem value="custom">Custom Tax</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <Label>Tax Rate (%)</Label>
                            <Select
                              value={formTaxRate}
                              onValueChange={setFormTaxRate}
                              disabled={formTaxScheme === "none"}
                            >
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="0">0% (Exempt)</SelectItem>
                                <SelectItem value="5">5%</SelectItem>
                                <SelectItem value="12">12%</SelectItem>
                                <SelectItem value="18">18%</SelectItem>
                                <SelectItem value="28">28%</SelectItem>
                                <SelectItem value="custom">Custom %</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          {formTaxRate === "custom" && formTaxScheme !== "none" && (
                            <div className="space-y-2">
                              <Label>Custom Tax Rate %</Label>
                              <Input
                                type="number"
                                min={0}
                                max={100}
                                value={formCustomTaxRate}
                                onChange={(e) => setFormCustomTaxRate(parseFloat(e.target.value) || 0)}
                              />
                            </div>
                          )}
                        </div>

                        {/* Tax breakdown */}
                        <div className="bg-muted/50 border rounded-md p-3 text-sm space-y-1">
                          {formTaxScheme === "gst" ? (
                            <>
                              <div className="flex justify-between">
                                <span className="text-muted-foreground">CGST ({(effectiveTaxRate / 2).toFixed(2)}%)</span>
                                <span className="font-mono">{formatMoney(Math.round((formTaxAmount / 2) * 100) / 100, formCurrency)}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-muted-foreground">SGST ({(effectiveTaxRate / 2).toFixed(2)}%)</span>
                                <span className="font-mono">{formatMoney(formTaxAmount / 2, formCurrency)}</span>
                              </div>
                            </>
                          ) : formTaxScheme === "none" ? (
                            <div className="text-muted-foreground">No tax applied.</div>
                          ) : (
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">
                                {formTaxScheme === "igst" ? "IGST" : formTaxScheme === "vat" ? "VAT" : "Tax"} ({effectiveTaxRate}%)
                              </span>
                              <span className="font-mono">{fmt(formTaxAmount)}</span>
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-2">
                            <Label>Shipping / Freight</Label>
                            <Input
                              type="number"
                              min={0}
                              value={formFreight}
                              onChange={(e) => setFormFreight(parseFloat(e.target.value) || 0)}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Other Charges</Label>
                            <Input
                              type="number"
                              min={0}
                              value={formOtherCharges}
                              onChange={(e) => setFormOtherCharges(parseFloat(e.target.value) || 0)}
                            />
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    {/* Notes & Terms */}
                    <Card>
                      <CardHeader className="p-4 sm:p-6">
                        <CardTitle className="text-base sm:text-lg">📝 Notes & Terms</CardTitle>
                      </CardHeader>
                      <CardContent className="p-4 sm:p-6 pt-0 sm:pt-0 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-2">
                          <Label>Payment Terms</Label>
                          <Select value={formPaymentTerms} onValueChange={setFormPaymentTerms}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="30 Days Net">30 Days Net</SelectItem>
                              <SelectItem value="45 Days Net">45 Days Net</SelectItem>
                              <SelectItem value="60 Days Net">60 Days Net</SelectItem>
                              <SelectItem value="Advance Payment">Advance Payment</SelectItem>
                              <SelectItem value="COD">COD</SelectItem>
                              <SelectItem value="LC at Sight">LC at Sight</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label>Bank / Payment Info</Label>
                          <Input
                            placeholder="Bank name, A/C, IFSC"
                            value={bankName}
                            onChange={(e) => setBankName(e.target.value)}
                          />
                        </div>
                        <div className="space-y-2 sm:col-span-2">
                          <Label>Notes to Customer</Label>
                          <Textarea
                            rows={2}
                            placeholder="Thank you for your business. Any special instructions..."
                            value={formNotes}
                            onChange={(e) => setFormNotes(e.target.value)}
                          />
                        </div>
                        <div className="space-y-2 sm:col-span-2">
                          <Label>Internal Remarks</Label>
                          <Textarea
                            rows={2}
                            placeholder="Internal notes (not shown on invoice)..."
                            value={formInternalRemarks}
                            onChange={(e) => setFormInternalRemarks(e.target.value)}
                          />
                        </div>
                      </CardContent>
                    </Card>
                  </div>

                  {/* RIGHT: Sticky Live Summary + Currency panels */}
                  <div className="space-y-4 xl:sticky xl:top-4">
                    <Card>
                      <CardHeader className="p-4">
                        <CardTitle className="text-base flex items-center gap-2">
                          <span className="text-amber-500">◆</span> Live Summary
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="p-4 pt-0 text-sm">
                        {invoiceItems.length === 0 ? (
                          <div className="text-center text-muted-foreground py-3">
                            Add items to see totals
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">Subtotal</span>
                              <span className="font-mono">{formatMoney(formSubtotal, formCurrency)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">Freight</span>
                              <span className="font-mono">{formatMoney(Number(formFreight) || 0, formCurrency)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">Other</span>
                              <span className="font-mono">{formatMoney(Number(formOtherCharges) || 0, formCurrency)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">
                                Tax ({effectiveTaxRate}%)
                              </span>
                              <span className="font-mono">{formatMoney(formTaxAmount, formCurrency)}</span>
                            </div>
                            <div className="border-t mt-2 pt-2 flex justify-between text-base font-bold">
                              <span>Total</span>
                              <span className="font-mono">{formatMoney(formGrandTotal, formCurrency)}</span>
                            </div>
                            {formCurrency && formCurrency !== currency && (
                              <div className="text-xs text-muted-foreground text-right">
                                ≈ {formatMoney(formGrandTotal / (Number(formExchangeRate) || 1), currency)}
                              </div>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>

                  </div>
                </div>


                {/* Signature */}
                <Card>
                  <CardHeader>
                    <CardTitle>Signature</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="space-y-2">
                      <Label>Authorized Signatory</Label>
                      <Input
                        placeholder="Name of signatory"
                        value={signatory}
                        onChange={(e) => setSignatory(e.target.value)}
                      />
                    </div>
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="digital-signature"
                        checked={useDigitalSignature}
                        onCheckedChange={(checked) => setUseDigitalSignature(Boolean(checked))}
                      />
                      <label htmlFor="digital-signature" className="text-sm">
                        Use digital signature
                      </label>
                    </div>
                  </CardContent>
                </Card>

                {/* Advanced Options - Recurring & Reminders */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Recurring Payment */}
                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between py-3 px-4 sm:px-6">
                      <div className="flex items-center gap-2">
                        <RefreshCw className="h-4 w-4 text-primary" />
                        <CardTitle className="text-base">Recurring Invoice</CardTitle>
                      </div>
                      <Switch checked={isRecurring} onCheckedChange={setIsRecurring} />
                    </CardHeader>
                    {isRecurring && (
                      <CardContent className="space-y-4 pt-0 px-4 sm:px-6">
                        <div className="space-y-2">
                          <Label>Frequency</Label>
                          <Select value={recurringFrequency} onValueChange={setRecurringFrequency}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="weekly">Weekly</SelectItem>
                              <SelectItem value="biweekly">Bi-Weekly</SelectItem>
                              <SelectItem value="monthly">Monthly</SelectItem>
                              <SelectItem value="quarterly">Quarterly</SelectItem>
                              <SelectItem value="halfyearly">Half-Yearly</SelectItem>
                              <SelectItem value="yearly">Yearly</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label>Start Date</Label>
                          <Input type="date" value={recurringStartDate} onChange={(e) => setRecurringStartDate(e.target.value)} />
                        </div>
                        <div className="space-y-2">
                          <Label>Ends</Label>
                          <RadioGroup value={recurringEndType} onValueChange={setRecurringEndType} className="space-y-2">
                            <div className="flex items-center gap-2">
                              <RadioGroupItem value="never" id="end-never" />
                              <Label htmlFor="end-never" className="font-normal">Never</Label>
                            </div>
                            <div className="flex items-center gap-2">
                              <RadioGroupItem value="occurrences" id="end-occ" />
                              <Label htmlFor="end-occ" className="font-normal">After</Label>
                              {recurringEndType === "occurrences" && (
                                <Input type="number" className="w-20 h-8" value={recurringOccurrences} onChange={(e) => setRecurringOccurrences(e.target.value)} />
                              )}
                              <span className="text-sm text-muted-foreground">occurrences</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <RadioGroupItem value="date" id="end-date" />
                              <Label htmlFor="end-date" className="font-normal">On date</Label>
                              {recurringEndType === "date" && (
                                <Input type="date" className="w-auto h-8" value={recurringEndDate} onChange={(e) => setRecurringEndDate(e.target.value)} />
                              )}
                            </div>
                          </RadioGroup>
                        </div>
                        <div className="bg-muted/50 rounded-md p-3">
                          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5" />
                            Next invoice will be generated on {recurringStartDate || "the selected start date"}, repeating {recurringFrequency}.
                          </p>
                        </div>
                      </CardContent>
                    )}
                  </Card>

                  {/* Payment Reminders */}
                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between py-3 px-4 sm:px-6">
                      <div className="flex items-center gap-2">
                        <Bell className="h-4 w-4 text-primary" />
                        <CardTitle className="text-base">Payment Reminders</CardTitle>
                      </div>
                      <Switch checked={sendReminders} onCheckedChange={setSendReminders} />
                    </CardHeader>
                    {sendReminders && (
                      <CardContent className="space-y-4 pt-0 px-4 sm:px-6">
                        {/* Before Due Date */}
                        <div className="space-y-2">
                          <Label className="flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5" />
                            Before Due Date
                          </Label>
                          <div className="flex items-center gap-2">
                            <Input type="number" className="w-20" value={reminderDaysBefore} onChange={(e) => setReminderDaysBefore(e.target.value)} />
                            <span className="text-sm text-muted-foreground">days before due date</span>
                          </div>
                        </div>

                        {/* On Due Date */}
                        <div className="flex items-center justify-between">
                          <Label className="font-normal">Send reminder on due date</Label>
                          <Switch checked={reminderOnDueDate} onCheckedChange={setReminderOnDueDate} />
                        </div>

                        {/* After Due Date */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <Label className="font-normal flex items-center gap-1.5">
                              <AlertCircle className="h-3.5 w-3.5 text-destructive" />
                              Overdue Reminder
                            </Label>
                            <Switch checked={reminderAfterEnabled} onCheckedChange={setReminderAfterEnabled} />
                          </div>
                          {reminderAfterEnabled && (
                            <div className="flex items-center gap-2 pl-5">
                              <span className="text-sm text-muted-foreground">Every</span>
                              <Input type="number" className="w-20" value={reminderDaysAfter} onChange={(e) => setReminderDaysAfter(e.target.value)} />
                              <span className="text-sm text-muted-foreground">days after due date</span>
                            </div>
                          )}
                        </div>

                        <div className="bg-muted/50 rounded-md p-3 space-y-1">
                          <p className="text-xs font-medium text-foreground">Reminder Schedule:</p>
                          <p className="text-xs text-muted-foreground">• {reminderDaysBefore} days before due date</p>
                          {reminderOnDueDate && <p className="text-xs text-muted-foreground">• On due date</p>}
                          {reminderAfterEnabled && <p className="text-xs text-muted-foreground">• Every {reminderDaysAfter} days after due date (overdue)</p>}
                        </div>
                      </CardContent>
                    )}
                  </Card>
                </div>

                {/* Actions */}
                <div className="flex justify-end gap-3">
                  <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button variant="secondary" disabled={isSavingInvoice} onClick={() => handleSaveInvoice("Draft")}>
                    {isSavingInvoice ? "Saving..." : "Save as Draft"}
                  </Button>
                  <Button disabled={isSavingInvoice} onClick={() => handleSaveInvoice("Pending")}>
                    {isSavingInvoice ? "Saving..." : "Save & Continue"}
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="invoices">All Invoices</TabsTrigger>
            <TabsTrigger value="proforma">
              Pro-forma
              <Badge variant="secondary" className="ml-2">
                {invoices.filter(i => i.isProforma).length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="recurring">
              Recurring Invoices
              {recurringInvoices.filter(r => r.status === "active").length > 0 && (
                <Badge variant="secondary" className="ml-1.5 h-5 px-1.5 text-xs">
                  {recurringInvoices.filter(r => r.status === "active").length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="reports">Reports</TabsTrigger>
          </TabsList>

          <TabsContent value="invoices" className="space-y-4 sm:space-y-6">

            {/* Filters Section */}
            <Card>
              <Collapsible open={isFiltersOpen} onOpenChange={setIsFiltersOpen}>
                <CollapsibleTrigger asChild>
                  <CardHeader className="cursor-pointer flex flex-row items-center justify-between py-4">
                    <div className="flex items-center gap-2">
                      {isFiltersOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      <CardTitle className="text-base">Filters</CardTitle>
                    </div>
                    {(filterStatus !== "All" || filterClient || filterStartDate || filterEndDate) && (
                      <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={(e) => {
                        e.stopPropagation();
                        setFilterStatus("All");
                        setFilterClient("");
                        setFilterStartDate("");
                        setFilterEndDate("");
                      }}>
                        <X className="h-3 w-3 mr-1" /> Clear All Filters
                      </Button>
                    )}
                  </CardHeader>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <CardContent className="pt-0 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <Label className="text-sm text-muted-foreground">Select Invoice Status</Label>
                        <Select value={filterStatus} onValueChange={setFilterStatus}>
                          <SelectTrigger>
                            <SelectValue placeholder="All" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="All">All</SelectItem>
                            <SelectItem value="Draft">Draft</SelectItem>
                            <SelectItem value="Sent">Sent</SelectItem>
                            <SelectItem value="Paid">Paid</SelectItem>
                            <SelectItem value="Pending">Pending</SelectItem>
                            <SelectItem value="Overdue">Overdue</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-sm text-muted-foreground">Search Client</Label>
                        <div className="relative">
                          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          <Input
                            placeholder="All Clients"
                            className="pl-10"
                            value={filterClient}
                            onChange={(e) => setFilterClient(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-sm text-muted-foreground">Select Date Range</Label>
                        <div className="flex gap-2">
                          <Input type="date" placeholder="Start date" value={filterStartDate} onChange={(e) => setFilterStartDate(e.target.value)} />
                          <Input type="date" placeholder="End date" value={filterEndDate} onChange={(e) => setFilterEndDate(e.target.value)} />
                        </div>
                      </div>
                    </div>
                    {(filterStatus !== "All" || filterClient || filterStartDate || filterEndDate) && (
                      <div className="text-sm text-muted-foreground">
                        Applied Filters: {filterStatus !== "All" && <Badge variant="secondary" className="mr-1">{filterStatus}</Badge>}
                        {filterClient && <Badge variant="secondary" className="mr-1">{filterClient}</Badge>}
                        {(filterStartDate || filterEndDate) && <Badge variant="secondary">{filterStartDate} - {filterEndDate}</Badge>}
                      </div>
                    )}
                    <Button size="sm" className="bg-primary">Apply Filters</Button>
                  </CardContent>
                </CollapsibleContent>
              </Collapsible>
            </Card>

            {/* Invoice Summary */}
            <Card>
              <Collapsible open={isSummaryOpen} onOpenChange={setIsSummaryOpen}>
                <CollapsibleTrigger asChild>
                  <CardHeader className="cursor-pointer flex flex-row items-center gap-2 py-4">
                    {isSummaryOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    <CardTitle className="text-base">Invoice Summary</CardTitle>
                  </CardHeader>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <CardContent className="pt-0">
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                      {(() => {
                        const totalAmount = filteredInvoices.reduce((s, i) => s + i.total, 0);
                        const amountDue = filteredInvoices.reduce((s, i) => s + (i.total - i.amountPaid), 0);
                        const paymentReceived = filteredInvoices.reduce((s, i) => s + i.amountPaid, 0);
                        const gstAmount = filteredInvoices.reduce(
                          (s, i) =>
                            s + (i.items?.reduce(
                              (sum, item) => sum +
                                (Number(item.sgst_amount || 0) +
                                  Number(item.cgst_amount || 0) +
                                  Number(item.igst_amount || 0) +
                                  Number(item.vat_amount || 0) +
                                  Number(item.sales_tax_amount || 0)),
                              0
                            ) || 0),
                          0
                        );
                        const tdsAmount = filteredInvoices.reduce(
                          (s, i) => s + (i.items?.reduce((sum, item) => sum + Number(item.tds_amount || 0), 0) || 0),
                          0
                        );
                        return (
                          <>
                            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
                              <div className="h-10 w-10 rounded-full bg-blue-100 flex items-center justify-center">
                                <Receipt className="h-5 w-5 text-blue-600" />
                              </div>
                              <div>
                                <p className="text-xs text-muted-foreground">Invoices</p>
                                <p className="text-lg font-bold">{filteredInvoices.length}</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
                              <div className="h-10 w-10 rounded-full bg-blue-100 flex items-center justify-center">
                                <IndianRupee className="h-5 w-5 text-blue-600" />
                              </div>
                              <div>
                                <p className="text-xs text-muted-foreground">Total Amount</p>
                                <p className="text-lg font-bold"><Money value={totalAmount} /></p>
                              </div>
                            </div>
                            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
                              <div className="h-10 w-10 rounded-full bg-orange-100 flex items-center justify-center">
                                <AlertCircle className="h-5 w-5 text-orange-600" />
                              </div>
                              <div>
                                <p className="text-xs text-muted-foreground">Amount Due</p>
                                <p className="text-lg font-bold text-orange-600"> <Money value={amountDue} /></p>
                              </div>
                            </div>
                            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
                              <div className="h-10 w-10 rounded-full bg-green-100 flex items-center justify-center">
                                <CheckCircle2 className="h-5 w-5 text-green-600" />
                              </div>
                              <div>
                                <p className="text-xs text-muted-foreground">Payment Received</p>
                                <p className="text-lg font-bold text-green-600"><Money value={paymentReceived} /></p>
                              </div>
                            </div>
                            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
                              <div className="h-10 w-10 rounded-full bg-yellow-100 flex items-center justify-center">
                                <span className="text-xs font-bold text-yellow-700">GST</span>
                              </div>
                              <div>
                                <p className="text-xs text-muted-foreground">GST Amount</p>
                                <p className="text-lg font-bold"><Money value={gstAmount} /></p>
                              </div>
                            </div>

                          </>
                        );
                      })()}
                    </div>
                  </CardContent>
                </CollapsibleContent>
              </Collapsible>
            </Card>

            {/* Invoice Graph */}
            <Card>
              <Collapsible open={isGraphOpen} onOpenChange={setIsGraphOpen}>
                <CollapsibleTrigger asChild>
                  <CardHeader className="cursor-pointer flex flex-row items-center gap-2 py-4">
                    {isGraphOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    <CardTitle className="text-base">Invoice Graph</CardTitle>
                  </CardHeader>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <CardContent className="pt-0">
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={filteredInvoices.map(inv => ({
                          name: inv.invoiceNo,
                          total: inv.total,
                          paid: inv.amountPaid,
                          due: inv.total - inv.amountPaid,
                        }))}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="name" fontSize={11} />
                          <YAxis fontSize={11} />
                          <Tooltip formatter={(value?: number) => `₹${(value ?? 0).toLocaleString('en-IN')}`} />
                          <Legend />
                          <Bar dataKey="total" fill="hsl(var(--primary))" name="Total" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="paid" fill="hsl(142, 76%, 36%)" name="Paid" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="due" fill="hsl(25, 95%, 53%)" name="Due" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </CollapsibleContent>
              </Collapsible>
            </Card>


            {/* Invoices Table */}
            <Card>
              <CardHeader>
                <CardTitle>All Invoices</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <Table className="min-w-[800px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invoice No</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Invoice Date</TableHead>
                      <TableHead>Due Date</TableHead>
                      <TableHead>Total Amount</TableHead>

                      <TableHead>Paid</TableHead>
                      <TableHead>Due</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {filteredInvoices.map((invoice) => {
                      const currentStatus = calculateInvoiceStatus(invoice);
                      const amountDue = invoice.total - invoice.amountPaid;
                      // Each invoice's total/paid/due are already stored in
                      // that invoice's own currency (not the base currency),
                      // so they render as-is — no further conversion, and
                      // the symbol must come from this row's own currency,
                      // not whatever currency the Create dialog last had
                      // open (that was the actual bug: every row rendering
                      // with the dialog's leftover `formCurrency`/`currencySym`).
                      const rowSym = getSymbolFromCurrency(invoice.currency || currency) || currency;
                      const fmt = (n: number) =>
                        rowSym + Number(n ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                      return (
                        <TableRow key={invoice.id}>
                          <TableCell className="font-medium">
                            <button
                              type="button"
                              className="text-primary hover:underline"
                              onClick={() => handleViewInvoice(invoice)}
                            >
                              {invoice.invoiceNo}
                            </button>
                          </TableCell>
                          <TableCell>{invoice.customerName}</TableCell>
                          <TableCell>{(invoice.invoiceDate ?? "").split("T")[0]}</TableCell>
                          <TableCell>{(invoice.dueDate ?? "").split("T")[0]}</TableCell>
                          <TableCell className="font-semibold">{fmt(invoice.total)}</TableCell>
                          <TableCell className="text-green-600">{fmt(invoice.amountPaid)}</TableCell>
                          <TableCell className="text-red-600">{fmt(amountDue)}</TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {getPaymentStatusBadge(invoice)}
                              {getApprovalBadge(invoice.approvalStatus)}
                              {getSentBadge(invoice)}
                            </div>
                          </TableCell>
                          <TableCell>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" title="Actions">
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => handleViewInvoice(invoice)}>
                                  <Eye className="h-4 w-4 mr-2" /> View
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => {
                                    const status = (invoice.status || "").toLowerCase();

                                    if (isInvoiceLocked(invoice)) {
                                      toast({
                                        title: "Cannot Edit Invoice",
                                        description: getInvoiceLockMessage(invoice),
                                        variant: "destructive",
                                      });
                                      return;
                                    }

                                    if (status === "partially paid") {
                                      toast({
                                        title: "Cannot Edit Invoice",
                                        description: "This invoice is partially paid and cannot be edited.",
                                        variant: "destructive",
                                      });
                                      return;
                                    }

                                    openEditInvoice(invoice);
                                  }}
                                >
                                  <Edit className="h-4 w-4 mr-2" /> Edit
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handleDownloadPDF(invoice)}>
                                  <FileText className="h-4 w-4 mr-2" /> Download PDF
                                </DropdownMenuItem>
                                {currentStatus !== "Paid" && currentStatus !== "Void" && invoice.approvalStatus === "approved" && (
                                  <DropdownMenuItem onClick={() => openPaymentDialog(invoice)}>
                                    <DollarSign className="h-4 w-4 mr-2" /> Record Payment
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuSeparator />
                                {currentStatus !== "Paid" && currentStatus !== "Void" && (
                                  <DropdownMenuItem
                                    onClick={() => handleVoidInvoice(invoice)}
                                    className="text-amber-600 focus:text-amber-700"
                                  >
                                    <Ban className="h-4 w-4 mr-2" /> Void
                                  </DropdownMenuItem>
                                )}
                                {!isInvoiceLocked(invoice) && invoice.amountPaid <= 0 && (
                                  <DropdownMenuItem
                                    onClick={() => handleDeleteInvoice(invoice)}
                                    className="text-red-600 focus:text-red-700"
                                  >
                                    <Trash2 className="h-4 w-4 mr-2" /> Delete
                                  </DropdownMenuItem>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {/* Record Payment Dialog */}
            <Dialog open={isPaymentDialogOpen} onOpenChange={setIsPaymentDialogOpen}>
              <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Record Payment</DialogTitle>
                </DialogHeader>
                {selectedInvoice && (
                  <div className="space-y-4">
                    <div className="bg-muted p-4 rounded-lg space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Invoice:</span>
                        <span className="font-medium">{selectedInvoice.invoiceNo}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Customer:</span>
                        <span className="font-medium">{selectedInvoice.customerName}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Total Amount:</span>
                        <span className="font-medium">
                          {formatMoney(Number(selectedInvoice.total || 0), selectedInvoice.currency || currency)}
                        </span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Amount Paid:</span>
                        <span className="font-medium text-green-600">
                          {formatMoney(Number(selectedInvoice.amountPaid || 0), selectedInvoice.currency || currency)}
                        </span>
                      </div>
                      <div className="flex justify-between text-sm pt-2 border-t">
                        <span className="text-muted-foreground">Amount Due:</span>
                        <span className="font-bold text-red-600">
                          {formatMoney(
                            Number(selectedInvoice.total || 0) - Number(selectedInvoice.amountPaid || 0),
                            selectedInvoice.currency || currency
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label>Payment Amount*</Label>
                      <Input
                        type="number"
                        placeholder="Enter amount"
                        value={paymentAmount}
                        onChange={(e) => setPaymentAmount(e.target.value)}
                        max={selectedInvoice.total - selectedInvoice.amountPaid}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Payment Method*</Label>
                      <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select payment method" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="cash">Cash</SelectItem>
                          <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                          <SelectItem value="cheque">Cheque</SelectItem>
                          <SelectItem value="upi">UPI</SelectItem>
                          <SelectItem value="card">Card</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label>Reference Number</Label>
                      <Input
                        placeholder="Transaction reference (optional)"
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                      />
                    </div>

                    {selectedInvoice.payments.length > 0 && (
                      <div className="space-y-2">
                        <Label>Payment History</Label>
                        <div className="border rounded-lg overflow-hidden">
                          <Table>
                            <TableHeader>
                              <TableRow className="bg-muted/50">
                                <TableHead className="text-xs">Date</TableHead>
                                <TableHead className="text-xs">Amount</TableHead>
                                <TableHead className="text-xs">Method</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {selectedInvoice.payments.map((payment) => (
                                <TableRow key={payment.id}>
                                  <TableCell className="text-xs">{payment.date}</TableCell>
                                  <TableCell className="text-xs">₹{payment.amount.toLocaleString()}</TableCell>
                                  <TableCell className="text-xs capitalize">{payment.method}</TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-4">
                      <Button variant="outline" onClick={() => setIsPaymentDialogOpen(false)}>
                        Cancel
                      </Button>
                      <Button onClick={handleRecordPayment}>
                        Record Payment
                      </Button>
                    </div>
                  </div>
                )}
              </DialogContent>
            </Dialog>



            {/* Configure Tax Dialog */}
            <Dialog open={taxConfigOpen} onOpenChange={setTaxConfigOpen}>
              <DialogContent className="max-w-md p-0">
                <div className="flex items-center justify-between px-6 py-4 border-b">
                  <DialogTitle className="text-lg font-semibold">Configure Tax</DialogTitle>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 w-6 p-0"
                    onClick={() => setTaxConfigOpen(false)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                <div className="px-6 py-4 space-y-6">
                  {/* 1. Select Tax Type */}
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">
                      1. Select Tax Type<span className="text-destructive">*</span>
                    </Label>
                    <Select
                      value={invoiceTaxConfig.taxType}
                      onValueChange={(v) => setInvoiceTaxConfig(prev => ({ ...prev, taxType: v }))}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select tax type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="None">None / Tax Exempt</SelectItem>
                        <SelectItem value="GST (India)">GST (India)</SelectItem>
                        <SelectItem value="IGST (Inter-state)">IGST (Inter-state India)</SelectItem>
                        <SelectItem value="VAT">VAT (International)</SelectItem>
                        <SelectItem value="Sales Tax">Sales Tax</SelectItem>
                        <SelectItem value="Custom">Custom Tax</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {invoiceTaxConfig.taxType === "GST (India)" && (
                    <>
                      {/* 2. Place of Supply */}
                      <div className="space-y-2">
                        <Label className="text-sm font-medium">
                          2. Place of Supply<span className="text-destructive">*</span>
                        </Label>
                        <Select
                          value={invoiceTaxConfig.placeOfSupply}
                          onValueChange={(v) => setInvoiceTaxConfig(prev => ({ ...prev, placeOfSupply: v }))}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Select state" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Tamil Nadu">Tamil Nadu</SelectItem>
                            <SelectItem value="Karnataka">Karnataka</SelectItem>
                            <SelectItem value="Maharashtra">Maharashtra</SelectItem>
                            <SelectItem value="Gujarat">Gujarat</SelectItem>
                            <SelectItem value="Delhi">Delhi</SelectItem>
                            <SelectItem value="Kerala">Kerala</SelectItem>
                            <SelectItem value="Andhra Pradesh">Andhra Pradesh</SelectItem>
                            <SelectItem value="Telangana">Telangana</SelectItem>
                            <SelectItem value="West Bengal">West Bengal</SelectItem>
                            <SelectItem value="Uttar Pradesh">Uttar Pradesh</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* 3. GST Type */}
                      <div className="space-y-3">
                        <Label className="text-sm font-medium">
                          3. GST Type<span className="text-destructive">*</span>
                        </Label>
                        <RadioGroup
                          value={invoiceTaxConfig.gstType}
                          onValueChange={(v: "IGST" | "CGST_SGST") => setInvoiceTaxConfig(prev => ({ ...prev, gstType: v }))}
                          className="flex gap-6"
                        >
                          <div className="flex items-center space-x-2">
                            <RadioGroupItem value="IGST" id="inv-igst" />
                            <Label htmlFor="inv-igst" className="text-sm font-normal cursor-pointer">IGST</Label>
                          </div>
                          <div className="flex items-center space-x-2">
                            <RadioGroupItem value="CGST_SGST" id="inv-cgst-sgst" />
                            <Label htmlFor="inv-cgst-sgst" className="text-sm font-normal cursor-pointer">CGST & SGST</Label>
                          </div>
                        </RadioGroup>

                        <Button
                          variant="link"
                          className="text-sm text-primary p-0 h-auto"
                          onClick={() => setInvoiceTaxConfig(prev => ({ ...prev, addCess: !prev.addCess }))}
                        >
                          + Add Cess
                        </Button>

                        {invoiceTaxConfig.addCess && (
                          <div className="flex items-center gap-2 mt-2">
                            <Label className="text-sm">Cess %:</Label>
                            <Input
                              type="number"
                              value={invoiceTaxConfig.cessPercent}
                              onChange={(e) => setInvoiceTaxConfig(prev => ({ ...prev, cessPercent: Number(e.target.value) }))}
                              className="w-20 h-8"
                              min={0}
                              step={0.5}
                            />
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {/* 4. Other Options */}
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">4. Other Options</Label>
                    <p className="text-sm text-muted-foreground">Additional tax options can be configured here.</p>
                  </div>
                </div>

                <div className="flex items-center justify-between px-6 py-4 border-t">
                  <Button
                    variant="ghost"
                    onClick={() => setTaxConfigOpen(false)}
                    className="text-sm"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={() => {
                      // Recalculate all invoice items with new tax config
                      setInvoiceItems(invoiceItems.map(item => {
                        const lineSubtotal = item.quantity * item.rate;
                        const gstRate = 0.18;
                        const gstAmount = lineSubtotal * gstRate;

                        if (invoiceTaxConfig.taxType === "GST (India)" && invoiceTaxConfig.gstType === "CGST_SGST") {
                          return {
                            ...item,
                            amount: lineSubtotal,
                            sgst: gstAmount / 2,
                            cgst: gstAmount / 2,
                            cost: lineSubtotal + gstAmount,
                          };
                        } else if (invoiceTaxConfig.taxType === "GST (India)" && invoiceTaxConfig.gstType === "IGST") {
                          return {
                            ...item,
                            amount: lineSubtotal,
                            sgst: 0,
                            cgst: 0,
                            cost: lineSubtotal + gstAmount,
                          };
                        } else {
                          return {
                            ...item,
                            amount: lineSubtotal,
                            sgst: 0,
                            cgst: 0,
                            cost: lineSubtotal,
                          };
                        }
                      }));
                      setTaxConfigOpen(false);
                      toast({
                        title: "Tax Configuration Saved",
                        description: "Tax settings have been applied to the invoice.",
                      });
                    }}
                  >
                    Save Changes
                  </Button>
                </div>
              </DialogContent>
            </Dialog>

          </TabsContent>

          <TabsContent value="recurring" className="space-y-4 sm:space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Recurring Invoice Schedules</h2>
              <Button variant="outline" size="sm" onClick={processRecurringNow}>
                <RefreshCw className="h-4 w-4 mr-2" />
                Process Now
              </Button>
            </div>

            {recurringLoading ? (
              <Card><CardContent className="p-8 text-center text-muted-foreground">Loading...</CardContent></Card>
            ) : recurringInvoices.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center">
                  <RefreshCw className="h-12 w-12 mx-auto mb-4 text-muted-foreground/50" />
                  <h3 className="text-lg font-semibold mb-2">No Recurring Invoices</h3>
                  <p className="text-muted-foreground mb-4">Create an invoice with recurring enabled to set up automatic invoicing.</p>
                  <Button onClick={() => { setActiveTab("invoices"); setIsCreateDialogOpen(true); }}>
                    <Plus className="h-4 w-4 mr-2" />
                    Create Recurring Invoice
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Customer</TableHead>
                        <TableHead>Frequency</TableHead>
                        <TableHead>Amount</TableHead>
                        <TableHead>Next Invoice</TableHead>
                        <TableHead>Progress</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {recurringInvoices.map((rec) => (
                        <TableRow key={rec.id}>
                          <TableCell>
                            <div>
                              <p className="font-medium">{rec.customer_name}</p>
                              {rec.customer_email && (
                                <p className="text-xs text-muted-foreground">{rec.customer_email}</p>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="capitalize">{rec.frequency}</TableCell>
                          <TableCell className="font-semibold">₹{rec.total_amount.toLocaleString("en-IN")}</TableCell>
                          <TableCell>{rec.next_invoice_date.split("T")[0]}</TableCell>
                          <TableCell>
                            {rec.end_type === "occurrences" ? (
                              <span className="text-sm">{rec.occurrences}</span>
                            ) : rec.end_type === "date" ? (
                              <span className="text-sm text-muted-foreground">Until {rec.end_date.split("T")[0]}</span>
                            ) : (
                              <span className="text-sm text-muted-foreground">Ongoing</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant={rec.status === "active" ? "default" : rec.status === "paused" ? "secondary" : "outline"}>
                              {rec.status}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex gap-1">
                              {(rec.status === "active" || rec.status === "paused") && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => toggleRecurringStatus(rec.id, rec.status)}
                                  title={rec.status === "active" ? "Pause" : "Resume"}
                                >
                                  {rec.status === "active" ? "Pause" : "Resume"}
                                </Button>
                              )}
                              {rec.status !== "cancelled" && rec.status !== "completed" && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-destructive"
                                  onClick={() => cancelRecurring(rec.id)}
                                >
                                  Cancel
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="proforma" className="space-y-4 sm:space-y-6">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-base sm:text-lg">Pro-forma Invoices</CardTitle>
                <Button
                  size="sm"
                  onClick={() => {
                    setFormIsProforma(true);
                    setIsCreateDialogOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4 mr-2" /> New Pro-forma
                </Button>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invoice #</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Currency</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invoices.filter(i => i.type === "proforma" || i.formIsProforma === true || i.formIsProforma === "proforma").length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                          No pro-forma invoices found.<br />
                          Toggle "Pro-forma Invoice" when creating a new invoice.
                        </TableCell>
                      </TableRow>
                    ) : (
                      invoices
                        .filter(i => i.type === "proforma" || i.formIsProforma === true || i.formIsProforma === "proforma")
                        .map((inv) => (
                          <TableRow key={inv.id}>
                            <TableCell className="font-medium">
                              <button
                                type="button"
                                className="text-primary hover:underline"
                                onClick={() => handleViewInvoice(inv)}
                              >
                                {inv.invoiceNo}
                              </button>
                            </TableCell>
                            <TableCell>{inv.customerName}</TableCell>
                            <TableCell>{inv.invoiceDate?.split("T")[0] || "-"}</TableCell>
                            <TableCell>
                              <Badge variant="outline">{inv.formCurrency || "INR"}</Badge>
                            </TableCell>
                            <TableCell className="text-right font-mono font-semibold">
                              ₹{Number(inv.total || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                            </TableCell>
                            <TableCell>{getStatusBadge(calculateInvoiceStatus(inv))}</TableCell>
                            <TableCell className="text-right space-x-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  console.log("clicked proforma:", inv);
                                  setViewInvoice({ ...inv });
                                }}   // ← Use the existing function
                                title="View Invoice"
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  if (isInvoiceLocked(inv)) {
                                    toast({
                                      title: "Cannot Edit Invoice",
                                      description: getInvoiceLockMessage(inv),
                                      variant: "destructive",
                                    });
                                    return;
                                  }
                                  openEditInvoice(inv);
                                }}
                                title="Edit"
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="reports" className="space-y-4 sm:space-y-6">
            <InvoiceReports invoices={invoices as any} />
          </TabsContent>
        </Tabs>
        {/* View Invoice Dialog */}
        <Dialog open={!!viewInvoice} onOpenChange={(open) => !open && setViewInvoice(null)}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            {viewInvoice && (
              <>
                <DialogHeader>
                  <div className="flex flex-wrap items-center gap-2">
                    <DialogTitle className="text-xl">
                      {viewInvoice.type === "proforma" ? "Proforma Invoice" : "Invoice"}
                    </DialogTitle>
                    <span className="text-muted-foreground font-mono text-sm">{viewInvoice.invoiceNo}</span>
                    {getPaymentStatusBadge(viewInvoice)}
                    {getApprovalBadge(viewInvoice.approvalStatus)}
                    {getSentBadge(viewInvoice)}
                  </div>
                </DialogHeader>

                {/* Action toolbar */}
                <div className="flex flex-wrap items-center gap-1 border-y py-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const inv = viewInvoice;
                      if (isInvoiceLocked(inv)) {
                        toast({
                          title: "Cannot Edit Invoice",
                          description: getInvoiceLockMessage(inv),
                          variant: "destructive",
                        });
                        return;
                      }
                      setViewInvoice(null);
                      openEditInvoice(inv);
                    }}
                  >
                    <Edit className="h-4 w-4 mr-1" /> Edit
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => handleDownloadPDF(viewInvoice)}>
                    <FileText className="h-4 w-4 mr-1" /> PDF / Print
                  </Button>
                  {viewInvoice.type === "proforma" && (
                    <Button variant="ghost" size="sm" onClick={() => handleConvertToInvoice(viewInvoice)}>
                      <RefreshCw className="h-4 w-4 mr-1" /> Convert to Invoice
                    </Button>
                  )}
                  {viewInvoice.type !== "proforma" && calculateInvoiceStatus(viewInvoice) !== "Paid" && calculateInvoiceStatus(viewInvoice) !== "Void" && viewInvoice.approvalStatus === "approved" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const inv = viewInvoice;
                        setViewInvoice(null);
                        openPaymentDialog(inv);
                      }}
                    >
                      <DollarSign className="h-4 w-4 mr-1" /> Record Payment
                    </Button>
                  )}
                  {(!viewInvoice.approvalStatus ||
                    viewInvoice.approvalStatus === "none" ||
                    viewInvoice.approvalStatus === "rejected") && (
                    <Button variant="ghost" size="sm" onClick={() => handleSubmitForApproval(viewInvoice)}>
                      <CheckCircle2 className="h-4 w-4 mr-1" />
                      {viewInvoice.approvalStatus === "rejected" ? "Resubmit for Approval" : "Submit for Approval"}
                    </Button>
                  )}
                </div>

                {viewInvoice.approvalStatus === "approved" && !viewInvoice.sentAt && viewInvoice.status !== "Void" && (
                  <div className="flex items-center justify-between gap-3 text-sm bg-primary/5 border border-primary/20 rounded-md px-3 py-2">
                    <span>
                      <strong>What's next?</strong> Send this invoice to your customer or mark it as sent.
                    </span>
                    <div className="flex gap-2 shrink-0">
                      <Button size="sm" disabled={isSendingInvoice} onClick={() => handleSendInvoice(viewInvoice)}>
                        <Send className="h-4 w-4 mr-1" /> {isSendingInvoice ? "Sending..." : "Send Invoice"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isSendingInvoice}
                        onClick={() => handleMarkAsSent(viewInvoice)}
                      >
                        <Mail className="h-4 w-4 mr-1" /> Mark As Sent
                      </Button>
                    </div>
                  </div>
                )}

                {viewInvoice.approvalStatus === "rejected" && viewInvoice.rejectionReason && (
                  <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                    <strong>Rejected:</strong> {viewInvoice.rejectionReason}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                  <div>
                    <Label className="text-muted-foreground">Invoice Date</Label>
                    <p className="font-medium">{viewInvoice.invoiceDate?.split("T")[0]}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground">Due Date</Label>
                    <p className="font-medium">{viewInvoice.dueDate?.split("T")[0]}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground">Reference</Label>
                    <p className="font-medium">{viewInvoice.referenceNo || viewInvoice.formOrderRef || "—"}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground">Type</Label>
                    <p className="font-medium">{viewInvoice.type === "proforma" ? "Proforma" : "Standard Invoice"}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Customer</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-1.5 text-sm">
                      <p className="font-medium">{viewInvoice.customerName}</p>
                      {viewInvoice.customerGSTIN && (
                        <p className="text-muted-foreground">GSTIN: {viewInvoice.customerGSTIN}</p>
                      )}
                      {viewInvoice.customerPhone && (
                        <p className="text-muted-foreground">{viewInvoice.customerPhone}</p>
                      )}
                      {viewInvoice.formCustomerEmail && (
                        <p className="text-muted-foreground">{viewInvoice.formCustomerEmail}</p>
                      )}
                      {viewInvoice.formContactPerson && (
                        <p className="text-muted-foreground">Contact: {viewInvoice.formContactPerson}</p>
                      )}
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Billing / Delivery Address</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-1.5 text-sm">
                      <p className="whitespace-pre-line">{viewInvoice.customerAddress || "—"}</p>
                      {viewInvoice.formShipAddress && (
                        <>
                          <p className="text-xs text-muted-foreground uppercase tracking-wide mt-2">Ship To</p>
                          <p className="whitespace-pre-line">{viewInvoice.formShipAddress}</p>
                        </>
                      )}
                    </CardContent>
                  </Card>
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Items</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Description</TableHead>
                          <TableHead>HSN</TableHead>
                          <TableHead className="text-right">Qty</TableHead>
                          <TableHead className="text-right">Rate</TableHead>
                          <TableHead className="text-right">Tax</TableHead>
                          <TableHead className="text-right">Amount</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(viewInvoice.items || []).map((item: any, idx: number) => {
                          const itemTax =
                            Number(item.sgst_amount ?? 0) +
                            Number(item.cgst_amount ?? 0) +
                            Number(item.igst_amount ?? 0) +
                            Number(item.vat_amount ?? 0) +
                            Number(item.sales_tax_amount ?? 0);
                          return (
                            <TableRow key={item.id ?? idx}>
                              <TableCell>{item.description || item.item}</TableCell>
                              <TableCell>{item.hsn || "—"}</TableCell>
                              <TableCell className="text-right">{item.quantity}</TableCell>
                              <TableCell className="text-right">
                                {formatMoney(Number(item.rate ?? 0), viewInvoice.currency || currency)}
                              </TableCell>
                              <TableCell className="text-right">
                                {formatMoney(itemTax, viewInvoice.currency || currency)}
                              </TableCell>
                              <TableCell className="text-right">
                                {formatMoney(Number(item.total ?? item.amount ?? 0), viewInvoice.currency || currency)}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Amount Details</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <div className="flex justify-between">
                      <span>Subtotal:</span>
                      <span className="font-semibold">
                        {formatMoney(Number(viewInvoice.subtotal || 0), viewInvoice.currency || currency)}
                      </span>
                    </div>

                    {/* Show SGST & CGST if GST (CGST/SGST) */}
                    {viewInvoice.taxType === "GST (India)" && viewInvoice.gstType === "CGST_SGST" && (
                      <>
                        <div className="flex justify-between">
                          <span>SGST:</span>
                          <span className="font-semibold">
                            {formatMoney(Number(viewInvoice.sgstTotal || 0), viewInvoice.currency || currency)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>CGST:</span>
                          <span className="font-semibold">
                            {formatMoney(Number(viewInvoice.cgstTotal || 0), viewInvoice.currency || currency)}
                          </span>
                        </div>
                      </>
                    )}

                    {/* Show IGST if GST (IGST) */}
                    {viewInvoice.taxType === "GST (India)" && viewInvoice.gstType === "IGST" && (
                      <div className="flex justify-between">
                        <span>IGST:</span>
                        <span className="font-semibold">
                          {formatMoney(
                            viewInvoice.items.reduce((total, item) => total + (item.igst_amount ?? 0), 0),
                            viewInvoice.currency || currency
                          )}
                        </span>
                      </div>
                    )}

                    {/* Show VAT */}
                    {viewInvoice.taxType === "VAT" && (
                      <div className="flex justify-between">
                        <span>VAT:</span>
                        <span className="font-semibold">
                          {formatMoney(
                            viewInvoice.items.reduce((total, item) => total + (item.vat_amount ?? 0), 0),
                            viewInvoice.currency || currency
                          )}
                        </span>
                      </div>
                    )}

                    {/* Show Sales Tax */}
                    {viewInvoice.taxType === "Sales Tax" && (
                      <div className="flex justify-between">
                        <span>Sales Tax:</span>
                        <span className="font-semibold">
                          {formatMoney(
                            viewInvoice.items.reduce((total, item) => total + (item.sales_tax_amount ?? 0), 0),
                            viewInvoice.currency || currency
                          )}
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between text-lg border-t pt-2">
                      <span className="font-bold">Total:</span>
                      <span className="font-bold">
                        {formatMoney(Number(viewInvoice.total || 0), viewInvoice.currency || currency)}
                      </span>
                    </div>
                    <div className="flex justify-between text-green-600">
                      <span>Amount Paid:</span>
                      <span className="font-semibold">
                        {formatMoney(Number(viewInvoice.amountPaid || 0), viewInvoice.currency || currency)}
                      </span>
                    </div>
                    <div className="flex justify-between text-red-600 text-lg border-t pt-2">
                      <span className="font-bold">Amount Due:</span>
                      <span className="font-bold">
                        {formatMoney(
                          Number(viewInvoice.total || 0) - Number(viewInvoice.amountPaid || 0),
                          viewInvoice.currency || currency
                        )}
                      </span>
                    </div>
                  </CardContent>
                </Card>

                {(viewInvoice.formNotes || viewInvoice.terms) && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Notes & Terms</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm text-muted-foreground">
                      {viewInvoice.formNotes && <p>{viewInvoice.formNotes}</p>}
                      {viewInvoice.terms && <p>{viewInvoice.terms}</p>}
                    </CardContent>
                  </Card>
                )}

                {viewInvoice.payments.length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Payment History</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Amount</TableHead>
                            <TableHead>Method</TableHead>
                            <TableHead>Reference</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {viewInvoice.payments.map((payment) => (
                            <TableRow key={payment.id}>
                              <TableCell>{payment.date.split("T")[0]}</TableCell>
                              <TableCell>₹{payment.amount.toLocaleString()}</TableCell>
                              <TableCell className="capitalize">{payment.method}</TableCell>
                              <TableCell>{payment.reference}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>
                )}
              </>
            )}
          </DialogContent>
        </Dialog>

      </div>
    </Layout>
  );
};

export default Invoices;

