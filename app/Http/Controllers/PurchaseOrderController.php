<?php

namespace App\Http\Controllers;

use App\Models\PurchaseOrder;
use App\Models\GRN;
use App\Models\GRNItem;
use App\Models\User;
use App\Models\Vendor;
use App\Mail\PurchaseOrderMail;
use App\Services\PurchaseOrderStatusService;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB; // ✅ Add this import
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Mail;


class PurchaseOrderController extends Controller
{

      public function __construct()
    {
        $this->middleware('web');
    }

    public function index(Request $request)
{
    $userId = Auth::id();

    $query = PurchaseOrder::with(['lines','shipments','taxes','documents'])
        ->where('user_id', $userId);

    // Callers (PO view, GRN search, Inventory's open-PO lookups) already
    // send po_number/status query params — this previously ignored all of
    // them and returned every PO unfiltered, which is why opening one PO
    // could silently show a different one (whichever came back first).
    if ($request->filled('po_number')) {
        $query->where('po_number', $request->query('po_number'));
    }

    if ($request->filled('status')) {
        $status = $request->query('status');
        if (is_array($status)) {
            $query->whereIn('status', $status);
        } else {
            $query->where('status', $status);
        }
    }

    return $query->get();
}

    public function show($id)
{
    $userId = Auth::id();

    $po = PurchaseOrder::with(['lines','shipments','taxes','documents'])
        ->where('user_id', $userId)
        ->findOrFail($id);

    return response()->json($po);
}

    /**
     * Per-line billable quantity for the "Create Vendor Bill" form: how
     * much of each line can still be billed right now, and why (received
     * vs ordered, and how much has already been billed).
     */
    public function billableItems($id)
    {
        $po = PurchaseOrder::with('lines')
            ->where('user_id', Auth::id())
            ->findOrFail($id);

        $allowWithoutGrn = (bool) config('billing.allow_billing_without_grn');

        $items = $po->lines->map(function ($line) use ($allowWithoutGrn) {
            $ordered = (float) $line->quantity;
            $received = (float) $line->received_qty;
            $billed = (float) $line->billed_qty;

            $ceiling = $allowWithoutGrn ? $ordered : $received;
            $available = max(0, $ceiling - $billed);

            return [
                'po_line_id' => $line->id,
                'item_code' => $line->item_code,
                'description' => $line->description,
                'uom' => $line->uom,
                'unit_price' => (float) $line->unit_price,
                'ordered_qty' => $ordered,
                'received_qty' => $received,
                'billed_qty' => $billed,
                'available_qty' => $available,
            ];
        });

        return response()->json([
            'allow_billing_without_grn' => $allowWithoutGrn,
            'currency' => $po->currency ?: 'INR',
            'items' => $items,
        ]);
    }

    public function store(Request $request)
{
    $po = PurchaseOrder::create([
        'user_id'         => Auth::id(),
        'po_number'       => $request->po_number,
        'operating_unit'  => $request->operating_unit,
        'po_rev'          => $request->po_rev ?? 0,
        'type'            => $request->type,
        'vendor'          => $request->vendor,
        'site'            => $request->site,
        'currency'        => $request->currency,
        'contact'         => $request->contact,
        'ship_to'         => $request->ship_to,
        'bill_to'         => $request->bill_to,
        'expected_date'   => $request->expected_date,
        'status'          => $request->status,
        'subtotal'        => $request->subtotal,
        'tax'             => $request->tax,
        'total'           => $request->total,
        'description'     => $request->description,
        'payment_terms'   => $request->payment_terms,
        'notes'           => $request->notes,
        'line_items_count'=> $request->line_items_count,
    ]);

    return response()->json($po);
}

//    public function update(Request $request, $id)
 //   {
 //       $po = PurchaseOrder::findOrFail($id);

 //       $po->update($request->all());

 //       return $po;
//    }

    public function destroy($id)
{
    $po = PurchaseOrder::where('user_id', Auth::id())
            ->findOrFail($id);

    // A Completed or Partial PO already has real GRN receipts against it —
    // deleting it would orphan that receiving history, so block it the
    // same way Invoices block deleting anything with recorded payments.
    if (in_array($po->status, ['Completed', 'Partial'])) {
        return response()->json([
            'message' => 'This purchase order has receipts recorded against it and cannot be deleted.',
        ], 422);
    }

    // Previously this deleted only the PO row, silently orphaning its
    // lines/taxes/shipments/documents (no DB-level cascade exists) —
    // mirrors update()'s existing lines()/taxes()/shipments() cleanup.
    $po->lines()->delete();
    $po->taxes()->delete();
    $po->shipments()->delete();
    $po->documents()->delete();
    $po->delete();

    return response()->json([
        'message' => 'Deleted successfully'
    ]);
}

    public function showByNumber($po_number)
{
    $userId = Auth::id();

    $po = PurchaseOrder::with(['lines.taxes', 'shipments', 'taxes', 'documents'])
        ->where('user_id', $userId)
        ->where('po_number', $po_number)
        ->firstOrFail();

    return response()->json($po);
}

public function updateStatus(Request $request, $id)
{
    $request->validate([
        'status' => 'required|in:Awaiting to Send,Sent,Cancel,Partial,Completed',
    ]);

    $po = PurchaseOrder::with('lines')
            ->where('user_id', Auth::id())
            ->findOrFail($id);

    // Cancel is a one-way, terminal action (mirrors Invoice's Void rules) —
    // block it once the PO is already fully received or already
    // cancelled. Every other transition (Approved/Partial/Completed) is
    // left unguarded since other flows (e.g. GRN receiving) already drive
    // those automatically.
    if ($request->status === 'Cancel') {
        if ($po->status === 'Completed') {
            return response()->json([
                'message' => 'Cannot cancel a Completed purchase order.',
            ], 422);
        }
        if ($po->status === 'Cancel') {
            return response()->json([
                'message' => 'This purchase order is already cancelled.',
            ], 422);
        }
    }

    // Only update the status field
    $po->status = $request->status;
    $po->save();

    // open_po excludes Completed/Cancel POs, so a status change here
    // changes what counts as "open" for every item on this PO.
    PurchaseOrderStatusService::syncOpenPoForItems(
        $po->lines->pluck('item_code')->all()
    );

    return response()->json([
        'message' => "PO status updated successfully",
        'po' => $po
    ]);
}

/**
 * Recompute a PO's status from its actual GRN receipts — called after a
 * GRN is created. Previously this comparison ran client-side against
 * PurchaseOrderLine.received_quantity, a column that was never migrated
 * and so was always 0/undefined; the status could never advance past
 * "Partial" no matter how much had actually been received. The real
 * source of truth for received quantity is the sum of accepted_quantity
 * across every GRNItem belonging to a GRN against this PO.
 */
public function recalculateStatus(Request $request)
{
    $request->validate([
        'po_number' => 'required|string',
    ]);

    $po = PurchaseOrder::where('user_id', Auth::id())
        ->where('po_number', $request->po_number)
        ->first();

    if (!$po) {
        return response()->json(['message' => 'Purchase order not found'], 404);
    }

    $po = PurchaseOrderStatusService::syncReceivedQuantities($po);

    return response()->json(['po' => $po]);
}

public function generatePDF(Request $request)
{
    $poNumber = $request->input('poNumber');

    $po = PurchaseOrder::with(['lines'])
        ->where('user_id', Auth::id())
        ->where('po_number', $poNumber)
        ->first();

    if (!$po) {
        return response()->json([
            'error' => 'Purchase order not found'
        ], 404);
    }

    $company = User::find($po->user_id);

    // Same per-line received-quantity computation used by the View Purchase
    // Order screen, so the PDF's status column matches what's shown there.
    $grnIds = GRN::where('po_number', $po->po_number)->pluck('id');
    $receivedByItem = GRNItem::whereIn('grn_id', $grnIds)
        ->get()
        ->groupBy('item_code')
        ->map(fn ($items) => (float) $items->sum('accepted_quantity'));

    $po->lines->each(function ($line) use ($receivedByItem) {
        $line->received_quantity = (float) ($receivedByItem[$line->item_code] ?? 0);
    });

    $html = view('pdf.purchase-order', compact('po', 'company'))->render();

    return response()->json(['html' => $html]);
}

/**
 * A real downloadable .pdf file, as opposed to generatePDF() above (which
 * returns HTML for the browser's own print-to-PDF). Reuses the exact
 * rendering call already proven in PurchaseOrderMail — same Blade view,
 * same received-quantity enrichment — so this is pixel-identical to the
 * emailed/browser-printed copies, just delivered as an attachment.
 */
public function exportPDF($id)
{
    $po = PurchaseOrder::with(['lines'])
        ->where('user_id', Auth::id())
        ->findOrFail($id);

    $company = User::find($po->user_id);

    $grnIds = GRN::where('po_number', $po->po_number)->pluck('id');
    $receivedByItem = GRNItem::whereIn('grn_id', $grnIds)
        ->get()
        ->groupBy('item_code')
        ->map(fn ($items) => (float) $items->sum('accepted_quantity'));

    $po->lines->each(function ($line) use ($receivedByItem) {
        $line->received_quantity = (float) ($receivedByItem[$line->item_code] ?? 0);
    });

    $pdf = Pdf::loadView('pdf.purchase-order', compact('po', 'company'));

    return $pdf->download("{$po->po_number}.pdf");
}

// Blocks Send PO while a PO hasn't been approved yet or has been
// cancelled or already sent. "Approved" is accepted alongside "Awaiting
// to Send" as a backward-compatible synonym for rows that were approved
// before this status rename shipped.
private function blockIfPoNotSendable(PurchaseOrder $po)
{
    if (!in_array($po->status, ['Awaiting to Send', 'Approved'])) {
        return response()->json(['message' => 'Only an approved purchase order can be sent.'], 422);
    }
    if ($po->sent_at !== null) {
        return response()->json(['message' => 'This purchase order has already been sent.'], 422);
    }
    return null;
}

public function sendPO($id)
{
    $po = PurchaseOrder::with('lines')->where('user_id', Auth::id())->findOrFail($id);

    if ($blocked = $this->blockIfPoNotSendable($po)) {
        return $blocked;
    }

    // PurchaseOrder only stores the vendor's name as a plain string (no
    // vendor_id FK), so the vendor's email has to be looked up from the
    // Vendor master by matching that name against company/vendor_name.
    $vendor = Vendor::where('company', $po->vendor)
        ->orWhere('vendor_name', $po->vendor)
        ->first();

    if (!$vendor || empty($vendor->email)) {
        return response()->json([
            'message' => 'No email on file for this vendor. Add one in Vendor Master before sending this purchase order.',
        ], 422);
    }

    $claimed = PurchaseOrder::where('id', $id)->where('user_id', Auth::id())->whereNull('sent_at')->update(['sent_at' => now()]);
    if (!$claimed) {
        return response()->json(['message' => 'This purchase order has already been sent.'], 422);
    }

    $company = Auth::user();

    try {
        Mail::to($vendor->email)->send(new PurchaseOrderMail($po, $company));
    } catch (\Exception $e) {
        PurchaseOrder::where('id', $id)->update(['sent_at' => null]);
        return response()->json(['message' => 'Failed to send email: ' . $e->getMessage()], 500);
    }

    // Send PO is the one action that advances a PO out of "Awaiting to
    // Send" — the status itself now records that, rather than only the
    // separate sent_at timestamp.
    $po->status = 'Sent';
    $po->save();

    return response()->json($po->fresh(['lines']));
}

 public function update(Request $request, $id)
    {
        DB::beginTransaction();

        try {
            // 1️⃣ Fetch PO
           $po = PurchaseOrder::where('user_id', Auth::id())
        ->findOrFail($id);

            // 2️⃣ Update PO header
            $po->update([
                'po_number'        => $request->po_number,
                'operating_unit'   => $request->operating_unit,
                'po_rev'           => $request->po_rev ?? 0,
                'type'             => $request->type,
                'vendor'           => $request->vendor,
                'site'             => $request->site,
                'currency'         => $request->currency,
                'contact'          => $request->contact,
                'ship_to'          => $request->ship_to,
                'bill_to'          => $request->bill_to,
                'expected_date'    => $request->expected_date,
                'status'           => $request->status,
                'subtotal'         => $request->subtotal,
                'tax'              => $request->tax,
                'total'            => $request->total,
                'description'      => $request->description,
                'payment_terms'    => $request->payment_terms,
                'notes'            => $request->notes,
                'line_items_count' => $request->line_items_count,
            ]);

            // 3️⃣ Delete old lines, taxes, shipments
            $po->lines()->delete();
            $po->taxes()->delete();
            $po->shipments()->delete();

            // 4️⃣ Insert new lines
            if ($request->has('lines') && is_array($request->lines)) {
                foreach ($request->lines as $line) {
                    $po->lines()->create($line);
                }
            }

            // 5️⃣ Insert new taxes
            if ($request->has('taxes') && is_array($request->taxes)) {
                foreach ($request->taxes as $tax) {
                    $po->taxes()->create($tax);
                }
            }

            // 6️⃣ Insert new shipments
            if ($request->has('shipments') && is_array($request->shipments)) {
                foreach ($request->shipments as $shipment) {
                    $po->shipments()->create($shipment);
                }
            }

            DB::commit();

            $po->load(['lines', 'taxes', 'shipments']);

            // Header edits (including a status change) can affect what
            // counts as "open" for this PO's items.
            PurchaseOrderStatusService::syncOpenPoForItems(
                $po->lines->pluck('item_code')->all()
            );

            return response()->json([
                'message' => 'Purchase Order updated successfully',
                'po'      => $po,
            ]);

        } catch (\Exception $e) {
            DB::rollBack();

            return response()->json([
                'message' => 'Error updating PO',
                'error'   => $e->getMessage(), // ✅ include exact error
            ], 500);
        }
    }
}