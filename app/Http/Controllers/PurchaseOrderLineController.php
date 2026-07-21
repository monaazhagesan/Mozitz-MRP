<?php

namespace App\Http\Controllers;

use App\Models\GRN;
use App\Models\GRNItem;
use App\Models\PurchaseOrderLine;
use App\Services\PurchaseOrderStatusService;
use Illuminate\Http\Request;

class PurchaseOrderLineController extends Controller
{
    public function store(Request $request)
    {
        $items = [];

        foreach ($request->items as $item) {

            $items[] = PurchaseOrderLine::create($item);
        }

        // Inventory's "Expected"/open-PO quantity is a stored column
        // (InventoryStock.open_po) that nothing previously kept in sync
        // with actual PO activity — recompute it for every item just
        // ordered so it reflects this PO immediately.
        PurchaseOrderStatusService::syncOpenPoForItems(
            collect($items)->pluck('item_code')->all()
        );

        return response()->json($items);
    }


        public function index(Request $request)
{
    try {
        $query = \App\Models\PurchaseOrderLine::with('purchaseOrder');

        if ($request->filled('po_id')) {
            $query->where('po_id', $request->query('po_id'));
        }

        $lines = $query
            ->get()
            ->filter(function ($line) {
                return optional($line->purchaseOrder)->status !== 'Cancel';
            })
            ->values();

        // When scoped to a single PO, attach each line's actual received
        // quantity (summed accepted_quantity across every GRN raised against
        // this PO) so callers like the PO view screen can show real
        // per-line receipt status instead of just the ordered quantity.
        if ($request->filled('po_id') && $lines->isNotEmpty()) {
            $poNumber = optional($lines->first()->purchaseOrder)->po_number;
            $grnIds = GRN::where('po_number', $poNumber)->pluck('id');
            $receivedByItem = GRNItem::whereIn('grn_id', $grnIds)
                ->get()
                ->groupBy('item_code')
                ->map(fn ($items) => (float) $items->sum('accepted_quantity'));

            $lines->each(function ($line) use ($receivedByItem) {
                $line->received_quantity = (float) ($receivedByItem[$line->item_code] ?? 0);
            });
        }

        return response()->json($lines);

    } catch (\Exception $e) {
        return response()->json([
            'message' => 'Error fetching purchase order lines',
            'error' => $e->getMessage()
        ], 500);
    }
}

    public function update(Request $request, $id) {
    $line = PurchaseOrderLine::findOrFail($id);
    $previousItemCode = $line->item_code;

    $line->update($request->all());

    PurchaseOrderStatusService::syncOpenPoForItems([$previousItemCode, $line->item_code]);

    return response()->json($line);
}

public function destroy($id) {
    $line = PurchaseOrderLine::findOrFail($id);
    $itemCode = $line->item_code;

    $line->delete();

    PurchaseOrderStatusService::syncOpenPoForItems([$itemCode]);

    return response()->json(['message' => 'Line deleted']);
}

public function deleteByPO($po_id)
{
    $itemCodes = PurchaseOrderLine::where('po_id', $po_id)->pluck('item_code')->all();

    $deleted = PurchaseOrderLine::where('po_id', $po_id)->delete();

    PurchaseOrderStatusService::syncOpenPoForItems($itemCodes);

    return response()->json([
        'status' => 'success',
        'deleted' => $deleted,
        'message' => "All lines for PO $po_id deleted"
    ]);
}
}
