<?php

namespace App\Services;

use App\Models\InventoryStock;

/**
 * Single source of truth for the "on-hand quantity must never go negative"
 * rule, applied consistently across every stock-reducing transaction
 * (Stock Adjustment, Delivery Challan/Sales Dispatch, Material Issue,
 * Stock Transfer, Job material issue, Stocktake). Mirrors the same
 * static-method shape as BatchStockService, this codebase's existing
 * convention for shared stock-quantity logic.
 */
class InventoryStockGuard
{
    public static function wouldGoNegative(InventoryStock $item, float $delta): bool
    {
        return ((float) $item->quantity_on_hand + $delta) < -0.0001;
    }

    public static function message(InventoryStock $item, float $delta): string
    {
        $resulting = round((float) $item->quantity_on_hand + $delta, 3);

        return "This transaction cannot be completed because it would result in negative inventory. "
            . "Please verify the available stock quantity before proceeding. "
            . "({$item->item_code}: {$item->quantity_on_hand} on hand, this would take it to {$resulting}.)";
    }
}
