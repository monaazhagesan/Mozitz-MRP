<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use App\Models\StockAdjustment;
use App\Models\StockAdjustmentItem;
use App\Models\InventoryStock;
use App\Models\StockTransaction;
use App\Services\InventoryStockGuard;
use Illuminate\Support\Facades\Auth;

class StockAdjustmentController extends Controller
{
     public function __construct()
    {
        $this->middleware('web');
    }
    
    public function store(Request $request)
    {
        $request->validate([
            'id' => 'required|string',
            'adjustment_date' => 'required',
            'status' => 'required|in:draft,completed',
            'items' => 'required|array|min:1',
        ]);

        // A draft never touches stock, so only a completed adjustment needs
        // checking. Validated up front, before anything is written, so a
        // negative-quantity line anywhere in the submission blocks the
        // whole adjustment rather than partially applying the others —
        // this is the fix for the on-hand-went-negative bug (an adjustment
        // used to apply unconditionally, see the loop below).
        if ($request->status === 'completed') {
            $errors = [];

            foreach ($request->items as $item) {
                $adjustQty = (float) ($item['adjustmentQty'] ?? 0);
                if ($adjustQty >= 0) {
                    continue;
                }

                $inventory = InventoryStock::where('item_code', $item['itemCode'])->first();
                if ($inventory && InventoryStockGuard::wouldGoNegative($inventory, $adjustQty)) {
                    $errors[] = [
                        'item_code' => $item['itemCode'],
                        'message' => InventoryStockGuard::message($inventory, $adjustQty),
                    ];
                }
            }

            if (!empty($errors)) {
                return response()->json([
                    'message' => 'This transaction cannot be completed because it would result in negative inventory. Please verify the available stock quantity before proceeding.',
                    'errors' => $errors,
                ], 422);
            }
        }

        DB::beginTransaction();

        try {
            // Generate the adjustment number server-side rather than trusting
            // the client's count-based "SA-0001" guess, which goes stale
            // whenever the dialog opens before the initial list has loaded
            // (or after a delete shifts the count) and collides with an
            // existing adjustment_number, failing the insert below.
            $lastNumber = StockAdjustment::where('user_id', auth()->id())
                ->lockForUpdate()
                ->orderByDesc('adjustment_number')
                ->value('adjustment_number');

            $nextSeq = 1;
            if ($lastNumber && preg_match('/(\d+)$/', $lastNumber, $m)) {
                $nextSeq = ((int) $m[1]) + 1;
            }
            $adjustmentNumber = 'SA-' . str_pad((string) $nextSeq, 4, '0', STR_PAD_LEFT);

            // ✅ 1. Create master adjustment
            $adjustment = StockAdjustment::create([
                 'user_id' => auth()->id(),
                'id' => $request->id,
                'adjustment_number' => $adjustmentNumber,
                'adjustment_date' => $request->adjustment_date,
                'reason' => $request->reason,
                'additional_info' => $request->additional_info,
                'status' => $request->status,
                'total_value' => $request->total_value ?? 0,
            ]);

            // ✅ 2. Loop items
            foreach ($request->items as $item) {

                $inventory = InventoryStock::where('item_code', $item['itemCode'])->first();

                $inStock = $inventory->quantity_on_hand ?? 0;
                $adjustQty = (int) $item['adjustmentQty'];
                $cost = (float) ($item['costPerUnit'] ?? 0);

                $adjustValue = $adjustQty * $cost;

                // ✅ Save item snapshot (FULL DATA)
                StockAdjustmentItem::create([
                    'adjustment_id' => $adjustment->id,
                    'item_code' => $item['itemCode'],
                    'item_name' => $item['itemName'] ?? null,
                    'barcode' => $item['barcode'] ?? null,
                    'in_stock' => $inStock,
                    'adjustment_qty' => $adjustQty,
                    'cost_per_unit' => $cost,
                    'adjustment_value' => $adjustValue,
                ]);

                // ✅ Only apply stock changes if COMPLETED
                if ($request->status === 'completed' && $inventory) {

                    $newQty = $inStock + $adjustQty;

                    $inventory->update([
                        'quantity_on_hand' => $newQty,
                        'last_transaction_date' => now(),
                    ]);

                    StockTransaction::create([
                        'user_id' => auth()->id(),
                        'item_code' => $item['itemCode'],
                        'transaction_type' => $adjustQty > 0
                            ? 'Adjustment In'
                            : 'Adjustment Out',
                        'quantity' => abs($adjustQty),
                        'unit_cost' => $cost,
                        'reference_type' => 'Stock Adjustment',
                        'reference_number' => $request->adjustment_number,
                        'notes' => $request->reason,
                        'additional_info' => $request->additional_info,
                    ]);
                }
            }

            DB::commit();

            return response()->json([
                'message' => $request->status === 'completed'
                    ? 'Adjustment completed successfully'
                    : 'Adjustment saved as draft',
                'adjustment_id' => $adjustment->id
            ]);

        } catch (\Exception $e) {

            DB::rollBack();

            return response()->json([
                'message' => 'Error saving adjustment',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    public function index(Request $request)
{
    try {

        $query = StockAdjustment::with('items')
    ->where('user_id', auth()->id());

        // ✅ FILTER: status
        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        // ✅ FILTER: search (adjustment number / reason)
        if ($request->filled('search')) {
            $search = $request->search;

            $query->where(function ($q) use ($search) {
                $q->where('adjustment_number', 'like', "%{$search}%")
                  ->orWhere('reason', 'like', "%{$search}%");
            });
        }

        // ✅ FILTER: date range
        if ($request->filled('from') && $request->filled('to')) {
            $query->whereBetween('adjustment_date', [
                $request->from,
                $request->to
            ]);
        }

        // ✅ latest first
        $adjustments = $query
            ->orderBy('adjustment_date', 'desc')
            ->paginate(20);

        return response()->json($adjustments);

    } catch (\Exception $e) {
        return response()->json([
            'message' => 'Failed to fetch adjustments',
            'error' => $e->getMessage()
        ], 500);
    }
}

public function destroy($id)
{
     StockAdjustment::where('user_id', auth()->id())
        ->where('id', $id)
        ->delete();

    return response()->json([
        'message' => 'Adjustment deleted successfully'
    ]);
}
}