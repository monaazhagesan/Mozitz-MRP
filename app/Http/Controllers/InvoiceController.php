<?php

namespace App\Http\Controllers;

use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Payment;
use App\Mail\InvoiceMail;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Mail;

class InvoiceController extends Controller
{

     public function __construct()
    {
        $this->middleware('web');
    }
    // 🔹 Get All Invoices
   public function index(Request $request)
{
    $customerId = $request->query('customer_id');

      $query = Invoice::with(['items', 'payments'])
        ->where('user_id', Auth::id()); // 👈 important


    if ($customerId) {
        $query->where('customer_id', $customerId);
    }

    return $query->latest()->get();
}

    public function update(Request $request, $id)
    {
        $request->validate([
            'invoice_date' => 'sometimes|required|date',
            'due_date' => 'sometimes|required|date|after_or_equal:invoice_date',
            'customer_name' => 'sometimes|required|string',
            'items' => 'sometimes|array|min:1',
            'items.*.description' => 'required|string',
            'items.*.quantity' => 'required|numeric',
            'items.*.rate' => 'required|numeric',
        ]);

        $invoice = Invoice::where('user_id', Auth::id())
    ->findOrFail($id);

        if ($blocked = $this->blockIfInvoiceLocked($invoice)) {
            return $blocked;
        }

        DB::beginTransaction();

        try {
            // Update main invoice fields
            $invoice->update($request->only([
                'invoice_date',
                'due_date',
                'customer_id',
                'customer_name',
                'customer_gstin',
                'customer_address',
                'customer_phone',
                'company_name',
                'company_gstin',
                'company_address',
                'company_phone',
                'company_pan',
                'contact_phone',
                'contact_email',
                'terms',
                'signatory',
                'reference_number',
                'subtotal',
                'tax_amount',
                'total_amount',
                'notes',

                // Bank & account details
                'account_name',
                'bank_name',
                'account_number',
                'ifsc_code',
                'branch_name',
                'account_type',

                // Flags
                'use_digital_signature',

                // Tax/GST Fields
                'tax_type',
                'place_of_supply',
                'gst_type',
                'cess_percentage',

                // Recurring/Frequency
                'frequency',
                'start_date',
                'end_after',
                'end_date',

                // Reminder Fields
                'before_due_days',
                'overdue_reminder_days',

                // =========================
                // ✅ ADDED MISSING FIELDS
                // =========================
                'currency',
                'exchange_rate',
                'order_reference',

                'customer_email',
                'contact_person',

                'billing_address',
                'delivery_address',

                'delivery_date',
                'dispatch_type',

                'remarks',

                'shipping_charge',
                'other_charges',
                 'type',
                 'status',
            ]));

            // Update items
            if ($request->has('items')) {
                // Delete existing items and recreate
                $invoice->items()->delete();
                foreach ($request->items as $item) {
                    $invoice->items()->create($item);
                }
            }

            $invoice->updateStatus();

            DB::commit();

            return response()->json($invoice->load('items'), 200);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['error' => $e->getMessage()], 500);
        }
    }
    // 🔹 Store Invoice with Items
    public function store(Request $request)
    {
        $request->validate([
            'invoice_date' => 'required|date',
            'due_date' => 'required|date|after_or_equal:invoice_date',
            'customer_name' => 'required|string',
            'items' => 'required|array|min:1',
            'items.*.description' => 'required|string',
            'items.*.quantity' => 'required|numeric',
            'items.*.rate' => 'required|numeric',
        ]);

        DB::beginTransaction();

        try {
            // Generate the invoice number server-side rather than trusting
            // the client's count-based "INV/{year}/001" guess (computed by
            // scanning already-loaded state), which goes stale and collides
            // under the same conditions that caused duplicate Stock
            // Adjustment numbers earlier — see StockAdjustmentController::store().
            // Proforma invoices get their own "PF/" sequence, separate from
            // real "INV/" tax invoices, matching standard accounting
            // practice (quotes numbered separately) — see convertToInvoice()
            // for how a Proforma is later assigned a real INV number.
            $prefix = $request->input('type') === 'proforma' ? 'PF/' : 'INV/';
            $invoiceNumber = $this->generateInvoiceNumber($prefix);

            $invoice = Invoice::create(array_merge(
            $request->only([
                'invoice_date',
                'due_date',
                'customer_id',
                'customer_name',
                'customer_gstin',
                'customer_address',
                'customer_phone',
                'company_name',
                'company_gstin',
                'company_address',
                'company_phone',
                'company_pan',
                'contact_phone',
                'contact_email',
                'terms',
                'signatory',
                'reference_number',
                'subtotal',
                'tax_amount',
                'total_amount',
                'notes',

                // Bank & account details
                'account_name',
                'bank_name',
                'account_number',
                'ifsc_code',
                'branch_name',
                'account_type',

                // Flags
                'use_digital_signature',

                // Tax/GST Fields
                'tax_type',
                'place_of_supply',
                'gst_type',
                'cess_percentage',

                // Recurring/Frequency
                'frequency',
                'start_date',
                'end_after',
                'end_date',

                // Reminder Fields
                'before_due_days',
                'overdue_reminder_days',

                // =========================
                // ✅ ADDED MISSING FIELDS
                // =========================
                'currency',
                'exchange_rate',
                'order_reference',

                'customer_email',
                'contact_person',

                'billing_address',
                'delivery_address',

                'delivery_date',
                'dispatch_type',

                'remarks',

                'shipping_charge',
                'other_charges',
                 'type',
                 'status',
            ]),
            [
                'user_id' => Auth::id(), // ✅ THIS IS NOW SAVED
                'invoice_number' => $invoiceNumber,
                // Every new invoice/proforma starts in the approval queue —
                // Record Payment stays blocked (see recordPayment()) until
                // an approver acts on it.
                'approval_status' => 'pending',
            ]
        ));
            // Save Items
            foreach ($request->items as $item) {
                $invoice->items()->create($item);
            }

            $invoice->updateStatus();

            // If this invoice was created from a Delivery Challan's
            // "Create Invoice" prefill flow, link the two now that the
            // invoice is actually saved (not just previewed) — flips
            // that DC's action from "Create Invoice" to "View Invoice".
            if ($request->filled('delivery_challan_id')) {
                \App\Models\DeliveryChallan::where('id', $request->delivery_challan_id)
                    ->where('user_id', Auth::id())
                    ->update(['invoice_number' => $invoice->invoice_number]);
            }

            DB::commit();

            return response()->json($invoice->load('items'), 201);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['error' => $e->getMessage()], 500);
        }
    }

    // 🔹 Show Single Invoice
   public function show($id)
{
    return Invoice::with(['items', 'payments'])
        ->where('user_id', Auth::id())
        ->findOrFail($id);
}

    // 🔹 Record Payment
    public function recordPayment(Request $request, $id)
    {
       $invoice = Invoice::where('user_id', Auth::id())
    ->findOrFail($id);

        if ($invoice->approval_status !== 'approved') {
            return response()->json([
                'message' => 'Only Approved invoices can receive payments.',
            ], 403);
        }
        if ($invoice->status === 'Void') {
            return response()->json([
                'message' => 'This invoice has been voided and cannot receive payments.',
            ], 422);
        }

        $request->validate([
            'amount' => 'required|numeric|min:0.01',
        ]);

        $amountDue = (float) $invoice->total_amount - (float) $invoice->amount_paid;
        if ((float) $request->amount > $amountDue) {
            return response()->json([
                'message' => 'Payment amount (' . number_format($request->amount, 2) . ') exceeds the amount due (' . number_format($amountDue, 2) . ').',
            ], 422);
        }

        DB::beginTransaction();

        try {

            $payment = $invoice->payments()->create([
                'payment_date' => $request->payment_date ?? now(),
                'amount' => $request->amount,
                'method' => $request->method,
                'reference' => $request->reference,
            ]);

            $invoice->amount_paid += $request->amount;
            $invoice->save();

            $invoice->updateStatus();

            DB::commit();

            return response()->json([
                'message' => 'Payment recorded successfully',
                'invoice' => $invoice->load('payments')
            ]);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['error' => $e->getMessage()], 500);
        }
    }

    // Locks the current user's matching-prefix rows, parses the trailing
    // sequence off the highest existing number, and returns the next one
    // zero-padded to 3 digits — e.g. generateInvoiceNumber('INV/2026/')
    // returns "INV/2026/004". Shared by store() (new invoices/proformas)
    // and convertToInvoice() (assigning a real number on conversion).
    private function generateInvoiceNumber(string $prefix): string
    {
        $prefix = $prefix . now()->year . '/';

        $lastNumber = Invoice::where('user_id', Auth::id())
            ->where('invoice_number', 'like', "{$prefix}%")
            ->lockForUpdate()
            ->orderByDesc('invoice_number')
            ->value('invoice_number');

        $nextSeq = 1;
        if ($lastNumber && preg_match('/(\d+)$/', $lastNumber, $m)) {
            $nextSeq = ((int) $m[1]) + 1;
        }

        return $prefix . str_pad((string) $nextSeq, 3, '0', STR_PAD_LEFT);
    }

    // 🔹 Convert a Proforma into a real Invoice. Unlike PO→Bill (a PO can
    // spawn many Bills, kept as separate linked rows), a Proforma converts
    // 1:1 into exactly one Invoice, so this mutates the same row in place —
    // its old "PF/..." number is superseded by a freshly assigned "INV/..."
    // one rather than creating a second record.
    public function convertToInvoice($id)
    {
        $invoice = Invoice::where('user_id', Auth::id())->findOrFail($id);

        if ($invoice->type !== 'proforma') {
            return response()->json([
                'message' => 'Only a Proforma invoice can be converted to an Invoice.',
            ], 422);
        }

        DB::beginTransaction();

        try {
            $invoice->type = 'invoice';
            $invoice->invoice_number = $this->generateInvoiceNumber('INV/');
            $invoice->save();

            DB::commit();

            return response()->json($invoice->load('items'));
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['error' => $e->getMessage()], 500);
        }
    }

    // Moves a Draft invoice out of Draft without emailing it — for invoices
    // handed to the customer through another channel (in person, WhatsApp,
    // etc.). Mirrors sendInvoice()'s gating but skips the Mail dispatch.
    public function markAsSent($id)
    {
        $invoice = Invoice::where('user_id', Auth::id())->findOrFail($id);

        if ($invoice->status === 'Void') {
            return response()->json(['message' => 'This invoice has been voided and cannot be sent.'], 422);
        }
        if ($invoice->approval_status !== 'approved') {
            return response()->json(['message' => 'Only an Approved invoice can be marked as sent.'], 422);
        }

        // Atomic claim: whoever's request lands first (e.g. a double-click
        // firing two near-simultaneous requests) wins the `whereNull` row;
        // the other gets affected=0 and a clean "already sent" 422 instead
        // of a race where both read sent_at=null before either saves.
        $claimed = Invoice::where('id', $id)->where('user_id', Auth::id())->whereNull('sent_at')->update(['sent_at' => now()]);
        if (!$claimed) {
            return response()->json(['message' => 'This invoice has already been sent.'], 422);
        }

        $invoice->refresh();
        if ($invoice->status === 'Draft') {
            $invoice->status = 'Sent';
            $invoice->save();
        }

        return response()->json($invoice->load('items'));
    }

    // Emails the invoice (with a PDF attached, generated the same way as
    // RFQMail does for RFQs — see app/Mail/InvoiceMail.php) to the
    // customer, then marks it Sent.
    public function sendInvoice($id)
    {
        $invoice = Invoice::where('user_id', Auth::id())->with('items')->findOrFail($id);

        if ($invoice->status === 'Void') {
            return response()->json(['message' => 'This invoice has been voided and cannot be sent.'], 422);
        }
        if ($invoice->approval_status !== 'approved') {
            return response()->json(['message' => 'Only an Approved invoice can be sent.'], 422);
        }
        if (empty($invoice->customer_email)) {
            return response()->json(['message' => 'This customer has no email address on file.'], 422);
        }

        // See markAsSent() for why this is an atomic conditional update
        // rather than a read-then-save.
        $claimed = Invoice::where('id', $id)->where('user_id', Auth::id())->whereNull('sent_at')->update(['sent_at' => now()]);
        if (!$claimed) {
            return response()->json(['message' => 'This invoice has already been sent.'], 422);
        }

        $company = Auth::user();

        try {
            Mail::to($invoice->customer_email)->send(new InvoiceMail($invoice, $company));
        } catch (\Exception $e) {
            // Release the claim so a transient failure (e.g. SMTP hiccup) can be retried.
            Invoice::where('id', $id)->update(['sent_at' => null]);
            return response()->json(['message' => 'Failed to send email: ' . $e->getMessage()], 500);
        }

        $invoice->refresh();
        if ($invoice->status === 'Draft') {
            $invoice->status = 'Sent';
            $invoice->save();
        }

        return response()->json($invoice->load('items'));
    }

    // Blocks edits to a Paid or Approved invoice — mirrors
    // BomComponentController::blockIfBomActive()'s guard pattern for
    // locking financial/audit-relevant records once finalized.
    private function blockIfInvoiceLocked(Invoice $invoice)
    {
        if ($invoice->status === 'Void') {
            return response()->json([
                'message' => 'This invoice has been voided and cannot be edited.',
            ], 403);
        }
        if ($invoice->status === 'Paid' || $invoice->approval_status === 'approved') {
            return response()->json([
                'message' => 'This invoice is Paid or Approved and cannot be edited. Financial records are locked for audit compliance.',
            ], 403);
        }
        return null;
    }

    // 🔹 Delete — same audit-integrity rule as edits (blockIfInvoiceLocked),
    // plus a stricter check: even an unapproved invoice that already has
    // payment history shouldn't be deleted, since that would orphan its
    // Payment records.
    public function destroy($id)
    {
        $invoice = Invoice::where('user_id', Auth::id())->findOrFail($id);

        if ($blocked = $this->blockIfInvoiceLocked($invoice)) {
            return $blocked;
        }
        if ((float) $invoice->amount_paid > 0) {
            return response()->json([
                'message' => 'This invoice has recorded payments and cannot be deleted.',
            ], 422);
        }

        $invoice->items()->delete();
        $invoice->payments()->delete();
        $invoice->delete();

        return response()->json(['message' => 'Invoice deleted.']);
    }

    // 🔹 Void — invalidates an invoice without deleting it (keeps the
    // number/record for audit). Deliberately does NOT reuse
    // blockIfInvoiceLocked(): voiding an Approved-but-unpaid invoice is a
    // normal real-world action (customer cancelled after approval), so
    // approval status doesn't block it — only already-Paid or already-Void
    // does.
    public function voidInvoice($id)
    {
        $invoice = Invoice::where('user_id', Auth::id())->findOrFail($id);

        if ($invoice->status === 'Paid') {
            return response()->json([
                'message' => 'Cannot void a Paid invoice — issue a credit note instead.',
            ], 422);
        }
        if ($invoice->status === 'Void') {
            return response()->json([
                'message' => 'This invoice has already been voided.',
            ], 422);
        }

        $invoice->status = 'Void';
        $invoice->save();

        return response()->json($invoice->load('items'));
    }

    // 🔹 Approval workflow — simple submit/approve/reject; approveInvoice()
    // now also locks the invoice against edits via blockIfInvoiceLocked()
    // in update().
    public function submitForApproval($id)
    {
        $invoice = Invoice::where('user_id', Auth::id())->findOrFail($id);

        if (!in_array($invoice->approval_status, ['none', 'rejected'])) {
            return response()->json([
                'message' => 'This invoice is already pending or approved.',
            ], 422);
        }

        $invoice->approval_status = 'pending';
        $invoice->rejection_reason = null;
        $invoice->save();

        return response()->json($invoice);
    }

    public function approveInvoice($id)
    {
        $invoice = Invoice::where('user_id', Auth::id())->findOrFail($id);

        $invoice->approval_status = 'approved';
        $invoice->approved_by = Auth::id();
        $invoice->approved_at = now();
        $invoice->rejection_reason = null;
        $invoice->save();

        return response()->json($invoice);
    }

    public function rejectInvoice(Request $request, $id)
    {
        $request->validate([
            'reason' => 'required|string',
        ]);

        $invoice = Invoice::where('user_id', Auth::id())->findOrFail($id);

        $invoice->approval_status = 'rejected';
        $invoice->rejection_reason = $request->reason;
        $invoice->approved_by = null;
        $invoice->approved_at = null;
        $invoice->save();

        return response()->json($invoice);
    }
}
