<?php

namespace App\Http\Controllers;

use App\Models\GRN;
use App\Models\GRNItem;
use App\Models\InventoryStock;
use App\Models\PurchaseOrder;
use App\Models\StockTransaction;
use App\Services\BatchStockService;
use App\Services\PurchaseOrderStatusService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

class GRNItemController extends Controller
{
    public function index(Request $request)
    {
        $itemCode = $request->query('item_code');

        $query = GRNItem::with('grn');

        if ($itemCode) {
            $query->where('item_code', $itemCode);
        }

        return response()->json($query->get());
    }


  public function store(Request $request)
{
    $data = $request->validate([
        'grn_id' => 'required|exists:grns,id', // must exist
        'item_code' => 'required|string',
        'description' => 'nullable|string',
        'po_quantity' => 'required|numeric',
        'received_quantity' => 'required|numeric',
        'accepted_quantity' => 'required|numeric',
        'rejected_quantity' => 'required|numeric',
        'balance_quantity' => 'required|numeric',
        'unit_price' => 'required|numeric',
        'total_amount' => 'required|numeric',
        'rejection_reason' => 'nullable|string',
        'batch_number' => 'nullable|string|max:100',
        'expiration_date' => 'nullable|date',
        'location_id' => 'nullable|string|exists:locations,id',
    ]);

    $grn = GRN::find($data['grn_id']);

    $item = DB::transaction(function () use ($data, $grn) {
        $item = GRNItem::create($data);

        // A GRN item being recorded with an accepted_quantity IS the
        // receipt event — this used to only sync the PO's received_qty/
        // open_po counters and never actually add the accepted quantity to
        // on-hand stock, so goods receipt never moved real inventory.
        // Rejected units don't count as received, hence accepted_quantity
        // (not received_quantity) here.
        $acceptedQty = (float) $data['accepted_quantity'];
        if ($acceptedQty > 0) {
            $stock = InventoryStock::where('user_id', Auth::id())
                ->where('item_code', $data['item_code'])
                ->lockForUpdate()
                ->first();

            if ($stock) {
                $stock->quantity_on_hand = (float) $stock->quantity_on_hand + $acceptedQty;
                $stock->available_quantity = (float) $stock->quantity_on_hand - (float) $stock->allocated_quantity;
                $stock->save();

                StockTransaction::create([
                    'user_id' => Auth::id(),
                    'item_code' => $data['item_code'],
                    'transaction_type' => 'Receipt',
                    'reference_type' => 'GRN',
                    'reference_number' => $grn->grn_number ?? $data['grn_id'],
                    'quantity' => $acceptedQty,
                    'notes' => "Received via GRN item {$item->id}",
                ]);

                BatchStockService::receive(
                    $data['item_code'],
                    $acceptedQty,
                    $data['batch_number'] ?? null,
                    $data['expiration_date'] ?? null,
                    $data['location_id'] ?? null,
                    'GRN',
                    $grn->grn_number ?? $data['grn_id']
                );
            }
        }

        return $item;
    });

    // This codebase has no separate "approve this GRN" step — a GRN item
    // being recorded with an accepted_quantity IS the approval event, so
    // sync the linked PO's received_qty/status right here rather than
    // relying on the frontend to remember to call a separate endpoint.
    if ($grn && $grn->po_number) {
        $po = PurchaseOrder::where('po_number', $grn->po_number)->first();
        if ($po) {
            PurchaseOrderStatusService::syncReceivedQuantities($po);
        }
    }

    return $item;
}

    public function destroy($id)
    {
        GRNItem::findOrFail($id)->delete();

        return response()->json(['message' => 'Item deleted']);
    }
}
