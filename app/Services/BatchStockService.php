<?php

namespace App\Services;

use App\Models\InventoryStock;
use App\Models\ItemBatch;
use App\Models\ItemBatchTransaction;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;

/**
 * Keeps `item_batches` quantities in sync with real stock movement, for
 * items that have batch tracking enabled (`inventory_stock.item_mode ===
 * 'batch'`). Every caller that changes `InventoryStock.quantity_on_hand`
 * (GRN receipt, Job production receipt, Material Issue, and — in a later
 * phase — Dispatch/Stock Adjustment/Stocktake) calls the matching method
 * here right alongside that change, inside the same transaction.
 *
 * For items without batch tracking enabled, both methods are a no-op —
 * every other flow in the app is completely unaffected.
 *
 * Every quantity change this service makes also writes an
 * `item_batch_transactions` row, so a batch's full history (not just its
 * current quantity) is always reconstructable.
 */
class BatchStockService
{
    /**
     * Stock coming IN (GRN receipt, Job production receipt). If
     * $batchNumber is given, adds to that batch (creating it if it doesn't
     * exist yet); otherwise auto-generates one so the receipt still gets a
     * traceable batch instead of silently not being tracked.
     *
     * $locationId tags the batch to a warehouse when the caller knows it.
     * Note: `inventory_stock.quantity_on_hand` itself is not split per
     * warehouse in this app today, so this only makes the *batch* record
     * location-correct — it does not make on-hand availability
     * location-aware. See consume()'s $locationId doc for the consumption
     * side of that same limitation.
     */
    public static function receive(
        string $itemCode,
        float $qty,
        ?string $batchNumber = null,
        ?string $expirationDate = null,
        ?string $locationId = null,
        ?string $referenceType = null,
        ?string $referenceNumber = null
    ): ?ItemBatch {
        if ($qty <= 0 || !self::isBatchTracked($itemCode)) {
            return null;
        }

        $batchNumber = $batchNumber ?: self::generateBatchNumber($itemCode);

        $batch = ItemBatch::where('item_code', $itemCode)
            ->where('batch_number', $batchNumber)
            ->lockForUpdate()
            ->first();

        if ($batch) {
            $batch->quantity = (float) $batch->quantity + $qty;
            if ($expirationDate) {
                $batch->expiration_date = $expirationDate;
            }
            if ($locationId) {
                $batch->location_id = $locationId;
            }
            $batch->save();
        } else {
            $batch = ItemBatch::create([
                'id' => (string) Str::uuid(),
                'user_id' => Auth::id(),
                'item_code' => $itemCode,
                'batch_number' => $batchNumber,
                'batch_date' => now()->toDateString(),
                'quantity' => $qty,
                'location_id' => $locationId,
                'expiration_date' => $expirationDate,
            ]);
        }

        self::logTransaction(
            $itemCode,
            $batchNumber,
            'Receipt',
            $qty,
            (float) $batch->quantity,
            $referenceType,
            $referenceNumber
        );

        return $batch;
    }

    /**
     * Stock going OUT (Material Issue, and — in a later phase —
     * Dispatch/negative Stock Adjustment). Returns the breakdown of which
     * batch(es) were actually drawn from, e.g.
     *   [['batch_number' => 'B-001', 'quantity' => 4], ['batch_number' => 'B-002', 'quantity' => 6]]
     * so the caller can record exactly what was consumed. Empty array means
     * either the item isn't batch-tracked, or $qty was zero.
     *
     * $locationId, when given, restricts both the manual-override lookup
     * and the FEFO scan to batches tagged with that location — so drawing
     * against a specific warehouse only pulls from batches actually
     * received there. Batches created before locations were tracked (or by
     * flows that don't pass one) have a null location_id and won't match a
     * location-scoped call; any such shortfall degrades the same way an
     * ordinary FEFO shortfall does (see below), it does not throw.
     *
     * @throws \RuntimeException if $preferredBatchNumber is given but doesn't have enough quantity.
     */
    public static function consume(
        string $itemCode,
        float $qty,
        ?string $preferredBatchNumber = null,
        ?string $locationId = null,
        ?string $referenceType = null,
        ?string $referenceNumber = null
    ): array {
        if ($qty <= 0 || !self::isBatchTracked($itemCode)) {
            return [];
        }

        // Manual override: draw only from the named batch, exactly as much
        // as requested — no silent fallback to other batches, since the
        // user deliberately picked this one.
        if ($preferredBatchNumber) {
            $query = ItemBatch::where('item_code', $itemCode)
                ->where('batch_number', $preferredBatchNumber);
            if ($locationId) {
                $query->where('location_id', $locationId);
            }
            $batch = $query->lockForUpdate()->first();

            if (!$batch || (float) $batch->quantity < $qty - 0.0001) {
                $available = $batch ? (float) $batch->quantity : 0;
                throw new \RuntimeException(
                    "Batch {$preferredBatchNumber} for {$itemCode} only has {$available} available, cannot draw {$qty}."
                );
            }

            $balanceAfter = self::decrementOrDelete($batch, $qty);
            self::logTransaction($itemCode, $preferredBatchNumber, 'Consumption', -$qty, $balanceAfter, $referenceType, $referenceNumber);

            return [['batch_number' => $preferredBatchNumber, 'quantity' => $qty]];
        }

        // FEFO: nearest expiration first, no-expiration batches last —
        // consume across as many batches as it takes to cover $qty.
        $batchesQuery = ItemBatch::where('item_code', $itemCode)
            ->where('quantity', '>', 0);
        if ($locationId) {
            $batchesQuery->where('location_id', $locationId);
        }
        $batches = $batchesQuery
            ->orderByRaw('expiration_date IS NULL, expiration_date ASC')
            ->lockForUpdate()
            ->get();

        $remaining = $qty;
        $drawn = [];

        foreach ($batches as $batch) {
            if ($remaining <= 0.0001) {
                break;
            }

            $take = min($remaining, (float) $batch->quantity);
            $balanceAfter = self::decrementOrDelete($batch, $take);
            self::logTransaction($itemCode, $batch->batch_number, 'Consumption', -$take, $balanceAfter, $referenceType, $referenceNumber);

            $drawn[] = ['batch_number' => $batch->batch_number, 'quantity' => $take];
            $remaining -= $take;
        }

        // A shortfall here (batches don't fully cover $qty) does NOT throw:
        // it means some of this item's on-hand stock predates batch
        // tracking, or otherwise isn't attributed to a batch yet (or, when
        // $locationId is given, isn't attributed to *that location's*
        // batches). The caller already validated real on-hand availability
        // separately — failing the whole transaction over a bookkeeping gap
        // would block real production/dispatch. The unattributed remainder
        // is simply consumed without a batch reference, same as it would be
        // today.

        return $drawn;
    }

    /**
     * A batch fully consumed down to zero stays as a row (quantity 0)
     * rather than being deleted — its history (item_batch_transactions)
     * and identity need to remain visible/traceable (the "Show empty
     * batches" toggle in the Batches UI depends on this), and a later
     * receive() against the same batch_number should top it back up
     * instead of silently creating a duplicate.
     */
    private static function decrementOrDelete(ItemBatch $batch, float $qty): float
    {
        $newQty = max(0, round((float) $batch->quantity - $qty, 3));
        $batch->quantity = $newQty;
        $batch->save();
        return $newQty;
    }

    private static function logTransaction(
        string $itemCode,
        string $batchNumber,
        string $transactionType,
        float $quantity,
        float $balanceAfter,
        ?string $referenceType,
        ?string $referenceNumber
    ): void {
        ItemBatchTransaction::create([
            'id' => (string) Str::uuid(),
            'user_id' => Auth::id(),
            'item_code' => $itemCode,
            'batch_number' => $batchNumber,
            'transaction_type' => $transactionType,
            'quantity' => $quantity,
            'balance_after' => $balanceAfter,
            'reference_type' => $referenceType,
            'reference_number' => $referenceNumber,
        ]);
    }

    private static function isBatchTracked(string $itemCode): bool
    {
        return InventoryStock::where('item_code', $itemCode)
            ->where('item_mode', 'batch')
            ->exists();
    }

    private static function generateBatchNumber(string $itemCode): string
    {
        return "AUTO-{$itemCode}-" . now()->format('Ymd');
    }
}
