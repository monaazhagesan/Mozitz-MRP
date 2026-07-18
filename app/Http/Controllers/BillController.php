<?php

namespace App\Http\Controllers;

use App\Models\Bill;
use App\Models\BillLine;
use App\Models\BillPayment;
use App\Models\PurchaseOrder;
use App\Models\SupplierPayable;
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

    /**
     * Convert a Purchase Order into a Bill — copies the PO's vendor/lines
     * into a new Bill (a point-in-time snapshot, not a live reference), and
     * creates a matching Supplier Payable so the existing AP ledger picks
     * up this Bill as an amount owed, the same way it already does for GRN
     * receipts.
     */
    public function store(Request $request)
    {
        $data = $request->validate([
            'po_id' => 'required|string|exists:purchase_orders,id',
            'bill_date' => 'nullable|date',
            'due_date' => 'nullable|date',
            'notes' => 'nullable|string',
        ]);

        $po = PurchaseOrder::with('lines')
            ->where('user_id', Auth::id())
            ->findOrFail($data['po_id']);

        $existing = Bill::where('po_id', $po->id)->first();
        if ($existing) {
            return response()->json([
                'message' => 'This purchase order has already been converted to a bill.',
                'bill' => $existing,
            ], 409);
        }

        DB::beginTransaction();

        try {
            $billNumber = 'BILL-' . now()->format('ymd') . '-' . strtoupper(substr(uniqid(), -5));

            $bill = Bill::create([
                'user_id' => Auth::id(),
                'bill_number' => $billNumber,
                'po_id' => $po->id,
                'po_number' => $po->po_number,
                'vendor' => $po->vendor,
                'bill_date' => $data['bill_date'] ?? now()->toDateString(),
                'due_date' => $data['due_date'] ?? null,
                'status' => 'Draft',
                'payment_status' => 'Unpaid',
                'subtotal' => $po->subtotal ?? 0,
                'tax' => $po->tax ?? 0,
                'total' => $po->total ?? 0,
                'amount_paid' => 0,
                'balance_due' => $po->total ?? 0,
                'notes' => $data['notes'] ?? null,
            ]);

            foreach ($po->lines as $line) {
                BillLine::create([
                    'bill_id' => $bill->id,
                    'item_code' => $line->item_code,
                    'description' => $line->description,
                    'quantity' => $line->quantity,
                    'uom' => $line->uom,
                    'unit_price' => $line->unit_price,
                    'amount' => $line->amount,
                    'total' => $line->total,
                ]);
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

            DB::commit();

            return response()->json($bill->load('lines'), 201);
        } catch (\Throwable $e) {
            DB::rollBack();

            return response()->json([
                'message' => 'Failed to convert purchase order to bill',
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
     * Record a payment against a Bill — updates the Bill's own running
     * totals and keeps the linked Supplier Payable (matched by reference
     * Bill/{bill_number}) in sync, since that's the ledger users actually
     * work from for AP.
     */
    public function recordPayment(Request $request, $id)
    {
        $bill = Bill::where('user_id', Auth::id())->findOrFail($id);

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
