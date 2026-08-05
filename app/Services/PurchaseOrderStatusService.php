<?php

namespace App\Services;

use App\Models\GRN;
use App\Models\GRNItem;
use App\Models\InventoryStock;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderLine;
use Illuminate\Support\Collection;

/**
 * Single source of truth for things that GRN receipts, Bill creation, and
 * PO line/status mutations all depend on:
 *   - keeping PurchaseOrderLine.received_qty in sync with actual GRN
 *     receipts (accepted_quantity),
 *   - recalculating the PO's own Approved/Partial/Completed status from
 *     that received quantity, and
 *   - keeping InventoryStock.open_po in sync with actual pending PO
 *     quantity, per item.
 */
class PurchaseOrderStatusService
{
    /**
     * Recompute InventoryStock.open_po for each given item_code as the sum
     * of (ordered - received) across every PO line for that item on a PO
     * that isn't Completed or Cancel. This is a stored column read
     * directly by the Inventory page (item.open_po) — nothing previously
     * kept it in sync with actual PO activity, so it always showed 0/stale
     * regardless of what purchase orders existed or changed.
     *
     * Call this after anything that changes which POs/lines are open for
     * an item: creating/editing/deleting PO lines, a PO's status changing,
     * or a GRN receipt reducing the pending quantity.
     */
    public static function syncOpenPoForItems(array $itemCodes): void
    {
        $itemCodes = array_values(array_unique(array_filter($itemCodes)));
        if (empty($itemCodes)) {
            return;
        }

        $openByItem = PurchaseOrderLine::whereIn('item_code', $itemCodes)
            ->whereHas('purchaseOrder', function ($q) {
                $q->whereNotIn('status', ['Completed', 'Cancel']);
            })
            ->get()
            ->groupBy('item_code')
            ->map(function ($lines) {
                return $lines->sum(function ($line) {
                    return max(0, (float) $line->quantity - (float) $line->received_qty);
                });
            });

        foreach ($itemCodes as $itemCode) {
            InventoryStock::where('item_code', $itemCode)
                ->update(['open_po' => (float) ($openByItem[$itemCode] ?? 0)]);
        }
    }


    /**
     * Recompute received_qty on every line of this PO from real GRN data
     * (sum of accepted_quantity across every GRN raised against this PO's
     * po_number, grouped by item_code), then recalculate PO status.
     *
     * Called after any GRN item is recorded — this codebase has no
     * separate "approve this GRN" step, so a GRN item being recorded with
     * an accepted_quantity IS the approval event.
     */
    public static function syncReceivedQuantities(PurchaseOrder $po): PurchaseOrder
    {
        $grnIds = GRN::where('po_number', $po->po_number)->pluck('id');

        $receivedByItem = GRNItem::whereIn('grn_id', $grnIds)
            ->get()
            ->groupBy('item_code')
            ->map(fn ($items) => (float) $items->sum('accepted_quantity'));

        $lines = PurchaseOrderLine::where('po_id', $po->id)->get();

        foreach ($lines as $line) {
            $received = (float) ($receivedByItem[$line->item_code] ?? 0);
            if ((float) $line->received_qty != $received) {
                $line->received_qty = $received;
                $line->save();
            }
        }

        static::syncOpenPoForItems($lines->pluck('item_code')->all());

        return static::recalculateStatus($po, $lines);
    }

    /**
     * Recalculate Sent/Partial/Completed purely from received vs ordered
     * quantity on each line. Leaves Awaiting Approval / Awaiting to Send /
     * Cancel untouched — those don't transition based on receipts. "Sent"
     * is the qualifying pre-receipt state under the current workflow
     * (Awaiting Approval -> Awaiting to Send -> Sent -> Partial ->
     * Completed); "Approved" is still accepted here too as a
     * backward-compatible synonym for rows written before this rename.
     */
    public static function recalculateStatus(PurchaseOrder $po, ?Collection $lines = null): PurchaseOrder
    {
        if (!in_array($po->status, ['Sent', 'Approved', 'Partial', 'Completed'])) {
            return $po;
        }

        $lines = $lines ?? PurchaseOrderLine::where('po_id', $po->id)->get();

        $anyReceived = false;
        $allFullyReceived = $lines->isNotEmpty();

        foreach ($lines as $line) {
            $received = (float) $line->received_qty;
            $ordered = (float) $line->quantity;
            if ($received > 0) {
                $anyReceived = true;
            }
            if ($received < $ordered) {
                $allFullyReceived = false;
            }
        }

        $newStatus = $allFullyReceived ? 'Completed' : ($anyReceived ? 'Partial' : $po->status);

        if ($po->status !== $newStatus) {
            $po->status = $newStatus;
            $po->save();
        }

        return $po;
    }
}
