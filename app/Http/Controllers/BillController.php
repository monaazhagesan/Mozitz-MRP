<?php

namespace App\Http\Controllers;

use App\Models\Bill;
use App\Models\BillLine;
use App\Models\BillPayment;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderLine;
use App\Models\SupplierPayable;
use App\Models\User;
use App\Services\PurchaseOrderStatusService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class BillController extends Controller
{
    public function __construct()
    {
        $this->middleware('web');
    }

    public function index(Request $request)
    {
        $query = Bill::with(['lines', 'payments'])
            ->where('user_id', Auth::id());

        if ($request->filled('po_id')) {
            $query->where('po_id', $request->query('po_id'));
        }

        return $query->latest('bill_date')->get();
    }

    public function show($id)
    {
        return Bill::with(['lines', 'payments'])
            ->where('user_id', Auth::id())
            ->findOrFail($id);
    }

    public function generatePDF(Request $request)
    {
        $billId = $request->input('bill_id');

        $bill = Bill::with(['lines', 'payments'])
            ->where('user_id', Auth::id())
            ->find($billId);

        if (!$bill) {
            return response()->json(['error' => 'Bill not found'], 404);
        }

        $company = User::find($bill->user_id);

        $html = view('pdf.bill', compact('bill', 'company'))->render();

        return response()->json(['html' => $html]);
    }

    /**
     * Create a Vendor Bill against specific PO lines/quantities (not
     * necessarily the whole PO) — a PO can be billed multiple times as
     * more GRNs come in, as long as each request stays within
     * received_qty - billed_qty per line (or ordered_qty - billed_qty if
     * config('billing.allow_billing_without_grn') is on, for service POs /
     * advance billing with no goods receipt).
     *
     * Also creates a matching Supplier Payable so the existing AP ledger
     * picks up this Bill as an amount owed, the same way it already does
     * for GRN receipts.
     */
    public function store(Request $request)
    {
        $data = $request->validate([
            'po_id' => 'required|string|exists:purchase_orders,id',
            'bill_date' => 'nullable|date',
            'due_date' => 'nullable|date',
            'notes' => 'nullable|string',
            'items' => 'required|array|min:1',
            'items.*.po_line_id' => 'required|string|exists:purchase_order_lines,id',
            'items.*.quantity' => 'required|numeric|min:0.01',
        ]);

        $po = PurchaseOrder::with('lines')
            ->where('user_id', Auth::id())
            ->findOrFail($data['po_id']);

        $allowWithoutGrn = (bool) config('billing.allow_billing_without_grn');

        // Validate every requested line up front — collect ALL problems
        // rather than failing on the first one, so the user sees every
        // over-limit item at once.
        $linesById = $po->lines->keyBy('id');
        $errors = [];
        $billable = [];

        foreach ($data['items'] as $requested) {
            $line = $linesById->get($requested['po_line_id']);

            if (!$line) {
                $errors[] = "Line {$requested['po_line_id']} does not belong to this purchase order.";
                continue;
            }

            $ceiling = $allowWithoutGrn ? (float) $line->quantity : (float) $line->received_qty;
            $available = max(0, $ceiling - (float) $line->billed_qty);
            $requestedQty = (float) $requested['quantity'];

            if ($requestedQty > $available) {
                $errors[] = "{$line->item_code}: requested {$requestedQty}, but only {$available} is available to bill"
                    . ($allowWithoutGrn ? ' (of the ordered quantity).' : ' (received but not yet billed).');
                continue;
            }

            $billable[] = ['line' => $line, 'quantity' => $requestedQty];
        }

        if (!empty($errors)) {
            return response()->json([
                'message' => 'Requested quantity exceeds what can be billed.',
                'errors' => $errors,
            ], 422);
        }

        DB::beginTransaction();

        try {
            $billNumber = 'BILL-' . now()->format('ymd') . '-' . strtoupper(substr(uniqid(), -5));

            $subtotal = 0;
            $tax = 0;

            $lineInserts = [];
            foreach ($billable as $entry) {
                $line = $entry['line'];
                $qty = $entry['quantity'];

                $lineAmount = (float) $line->unit_price * $qty;
                // The PO line's own total already includes its tax; derive
                // that line's effective tax rate and apply it proportionally
                // to the quantity actually being billed now.
                $lineOrderedAmount = (float) $line->amount;
                $taxRate = $lineOrderedAmount > 0
                    ? ((float) $line->total - $lineOrderedAmount) / $lineOrderedAmount
                    : 0;
                $lineTax = $lineAmount * $taxRate;

                $subtotal += $lineAmount;
                $tax += $lineTax;

                $lineInserts[] = [
                    'po_line_id' => $line->id,
                    'item_code' => $line->item_code,
                    'description' => $line->description,
                    'quantity' => $qty,
                    'uom' => $line->uom,
                    'unit_price' => $line->unit_price,
                    'amount' => $lineAmount,
                    'total' => $lineAmount + $lineTax,
                ];
            }

            $total = $subtotal + $tax;

            $bill = Bill::create([
                'user_id' => Auth::id(),
                'bill_number' => $billNumber,
                'po_id' => $po->id,
                'po_number' => $po->po_number,
                'vendor' => $po->vendor,
                // Always derived from the PO being billed, not trusted from
                // client input — a Bill must always be in the same currency
                // as its originating Purchase Order.
                'currency' => $po->currency ?: 'INR',
                'bill_date' => $data['bill_date'] ?? now()->toDateString(),
                'due_date' => $data['due_date'] ?? null,
                'status' => 'Draft',
                'payment_status' => 'Unpaid',
                'subtotal' => $subtotal,
                'tax' => $tax,
                'total' => $total,
                'amount_paid' => 0,
                'balance_due' => $total,
                'notes' => $data['notes'] ?? null,
            ]);

            foreach ($lineInserts as $insert) {
                BillLine::create(array_merge($insert, ['bill_id' => $bill->id]));

                // Lock the PO line while bumping billed_qty so two bills
                // created back-to-back against the same PO can't both read
                // a stale billed_qty and jointly overshoot the limit.
                $poLine = PurchaseOrderLine::where('id', $insert['po_line_id'])
                    ->lockForUpdate()
                    ->first();
                $poLine->billed_qty = (float) $poLine->billed_qty + $insert['quantity'];
                $poLine->save();
            }

            SupplierPayable::create([
                'user_id' => Auth::id(),
                'vendor' => $po->vendor,
                'reference_type' => 'Bill',
                'reference_number' => $bill->bill_number,
                'po_number' => $po->po_number,
                'transaction_date' => $bill->bill_date,
                'due_date' => $bill->due_date,
                'debit' => 0,
                'credit' => $bill->total,
                'balance' => $bill->total,
                'total_amount' => $bill->total,
                'paid_amount' => 0,
                'status' => 'Pending',
                'payment_status' => 'Unpaid',
                'notes' => "Bill {$bill->bill_number} for PO {$po->po_number}",
            ]);

            PurchaseOrderStatusService::recalculateStatus($po->fresh());

            DB::commit();

            return response()->json($bill->load('lines'), 201);
        } catch (\Throwable $e) {
            DB::rollBack();

            return response()->json([
                'message' => 'Failed to create bill',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    public function update(Request $request, $id)
    {
        $bill = Bill::where('user_id', Auth::id())->findOrFail($id);

        $data = $request->validate([
            'status' => 'sometimes|in:Draft,Approved,Void',
            'due_date' => 'sometimes|nullable|date',
            'notes' => 'sometimes|nullable|string',
        ]);

        $bill->update($data);

        return response()->json($bill);
    }

    /**
     * Dedicated approve/reject endpoints — mirrors
     * InvoiceController::approveInvoice/rejectInvoice's shape, adapted to
     * Bill's flat status field (Draft/Approved/Void, no separate
     * approval_status column).
     */
    public function approve($id)
    {
        $bill = Bill::where('user_id', Auth::id())->findOrFail($id);

        if ($bill->status !== 'Draft') {
            return response()->json(['message' => 'Only a Draft bill can be approved.'], 422);
        }

        $bill->status = 'Approved';
        $bill->save();

        return response()->json($bill);
    }

    public function reject($id)
    {
        $bill = Bill::where('user_id', Auth::id())->findOrFail($id);

        if ($bill->status !== 'Draft') {
            return response()->json(['message' => 'Only a Draft bill can be rejected.'], 422);
        }

        $bill->status = 'Void';
        $bill->save();

        return response()->json($bill);
    }

    /**
     * Record a payment against a Bill — updates the Bill's own running
     * totals and keeps the linked Supplier Payable (matched by reference
     * Bill/{bill_number}) in sync, since that's the ledger users actually
     * work from for AP.
     */
    public function recordPayment(Request $request, $id)
    {
        $bill = Bill::where('user_id', Auth::id())->findOrFail($id);

        if ($bill->status !== 'Approved') {
            return response()->json([
                'message' => 'This bill must be approved before recording a payment.',
            ], 422);
        }

        $data = $request->validate([
            'amount' => 'required|numeric|min:0.01',
            'payment_date' => 'nullable|date',
            'method' => 'nullable|string',
            'notes' => 'nullable|string',
        ]);

        DB::beginTransaction();

        try {
            BillPayment::create([
                'bill_id' => $bill->id,
                'amount' => $data['amount'],
                'payment_date' => $data['payment_date'] ?? now()->toDateString(),
                'method' => $data['method'] ?? null,
                'notes' => $data['notes'] ?? null,
            ]);

            $bill->amount_paid = (float) $bill->amount_paid + (float) $data['amount'];
            $bill->balance_due = max(0, (float) $bill->total - (float) $bill->amount_paid);
            $bill->payment_status = $bill->balance_due <= 0
                ? 'Paid'
                : ($bill->amount_paid > 0 ? 'Partial' : 'Unpaid');
            $bill->save();

            $payable = SupplierPayable::where('reference_type', 'Bill')
                ->where('reference_number', $bill->bill_number)
                ->first();

            if ($payable) {
                $payable->paid_amount = (float) $payable->paid_amount + (float) $data['amount'];
                $payable->balance = max(0, (float) $payable->total_amount - (float) $payable->paid_amount);
                $payable->payment_status = $bill->payment_status;
                $payable->save();
            }

            DB::commit();

            return response()->json($bill->load(['lines', 'payments']));
        } catch (\Throwable $e) {
            DB::rollBack();

            return response()->json([
                'message' => 'Failed to record payment',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    public function uploadAttachment(Request $request, $id)
    {
        $bill = Bill::where('user_id', Auth::id())->findOrFail($id);

        $request->validate([
            // 51200 KB = 50 MB
            'file' => 'required|file|max:51200',
        ]);

        if ($bill->attachment_path) {
            Storage::delete($bill->attachment_path);
        }

        $file = $request->file('file');
        $path = $file->store('bills/attachments');

        $bill->update([
            'attachment_path' => $path,
            'attachment_name' => $file->getClientOriginalName(),
            'attachment_size' => $file->getSize(),
        ]);

        return response()->json($bill);
    }

    /**
     * Streams a Bill's attachment back for viewing (inline) or downloading
     * (?download=1) — mirrors VendorController::downloadFile /
     * PurchaseOrderDocumentController::download.
     */
    public function downloadAttachment(Request $request, $id)
    {
        $bill = Bill::where('user_id', Auth::id())->findOrFail($id);

        if (!$bill->attachment_path || !Storage::exists($bill->attachment_path)) {
            abort(404, 'No attachment found for this bill');
        }

        return $request->boolean('download')
            ? Storage::download($bill->attachment_path, $bill->attachment_name)
            : Storage::response($bill->attachment_path, $bill->attachment_name);
    }

    public function destroy($id)
    {
        $bill = Bill::where('user_id', Auth::id())->findOrFail($id);

        if ($bill->status !== 'Draft' || (float) $bill->amount_paid > 0) {
            return response()->json([
                'message' => 'Only a Draft bill with no payments recorded can be deleted.',
            ], 409);
        }

        if ($bill->attachment_path) {
            Storage::delete($bill->attachment_path);
        }

        SupplierPayable::where('reference_type', 'Bill')
            ->where('reference_number', $bill->bill_number)
            ->delete();

        $bill->delete();

        return response()->json(['message' => 'Bill deleted successfully']);
    }
}
