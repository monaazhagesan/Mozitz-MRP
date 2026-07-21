<?php

namespace App\Http\Controllers;

use App\Models\PurchaseOrder;
use App\Models\GRN;
use App\Models\GRNItem;
use App\Models\User;
use App\Services\PurchaseOrderStatusService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB; // ✅ Add this import
use Illuminate\Support\Facades\Auth;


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
        'status' => 'required|in:Approved,Cancel,Partial,Completed',
    ]);

    $po = PurchaseOrder::with('lines')
            ->where('user_id', Auth::id())
            ->findOrFail($id);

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