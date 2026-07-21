<?php

namespace App\Http\Controllers;

use App\Models\GRN;
use App\Models\GRNItem;
use App\Models\PurchaseOrder;
use App\Services\PurchaseOrderStatusService;
use Illuminate\Http\Request;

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
    ]);

    $item = GRNItem::create($data);

    // This codebase has no separate "approve this GRN" step — a GRN item
    // being recorded with an accepted_quantity IS the approval event, so
    // sync the linked PO's received_qty/status right here rather than
    // relying on the frontend to remember to call a separate endpoint.
    $grn = GRN::find($data['grn_id']);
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
