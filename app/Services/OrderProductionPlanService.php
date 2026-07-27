<?php

namespace App\Services;

use App\Models\BomHeader;
use App\Models\InventoryStock;
use App\Models\Job;

/**
 * Computes the Make/Buy readiness matrix (Ready / Make / Make & Buy /
 * BOM Missing / Routing Missing / Setup Required, plus the underlying FG
 * and RM stock statuses) for each manufactured line on a Sales Order, and
 * rolls it up to one worst-case status per order for the Orders Dashboard.
 *
 * "Ready" is decided on Available-to-Promise (on-hand FG stock plus the
 * still-unfinished quantity of any open Job already producing that item),
 * not on FG stock alone — otherwise an order whose shortfall is already
 * being built would wrongly get told to "Make" it a second time.
 */
class OrderProductionPlanService
{
    // Mirrors JobProductionSyncService::TERMINAL_STATUSES — a Job in one of
    // these states is no longer actively producing, so it can't contribute
    // to Available-to-Promise.
    private const TERMINAL_JOB_STATUSES = ['Completed', 'Closed', 'Cancelled', 'Ready for Dispatch'];

    // Worst wins when rolling multiple manufactured lines up to one
    // order-level status. Lower number = worse / takes priority.
    private const PRIORITY = [
        'Setup Required' => 0,
        'BOM Missing' => 1,
        'Routing Missing' => 2,
        'Make & Buy (Balance Qty)' => 3,
        'Make & Buy' => 3,
        'Make (Balance Qty)' => 4,
        'Make' => 4,
        'Ready' => 5,
    ];

    /**
     * Mutates each Order in $orders in place, attaching:
     *   fg_stock_status, rm_stock_status, production_plan_status,
     *   ingredients_plan_status, plan_recommendation, plan_line_breakdown
     * Expects each Order's `items` relation to already be eager-loaded.
     */
    public static function attachToOrders(iterable $orders): void
    {
        $orders = is_array($orders) ? $orders : collect($orders)->all();

        $productCodes = [];
        foreach ($orders as $order) {
            foreach ($order->items as $item) {
                if (self::normalizeItemType($item->item_type) === 'Product' && $item->item_code) {
                    $productCodes[$item->item_code] = true;
                }
            }
        }
        $productCodes = array_keys($productCodes);

        if (empty($productCodes)) {
            foreach ($orders as $order) {
                self::applyPurchasedOnlyDefaults($order);
            }
            return;
        }

        // Load every BOM (any status) per item_code, not just Active ones,
        // so "no BOM row exists at all" (Setup Required) can be told apart
        // from "a BOM exists but was never activated" (BOM Missing).
        $bomsByItemCode = BomHeader::whereIn('item_code', $productCodes)
            ->with(['components', 'operations'])
            ->get()
            ->groupBy('item_code');

        $activeBomByItemCode = [];
        foreach ($bomsByItemCode as $itemCode => $boms) {
            $active = $boms->firstWhere('status', 'Active');
            if ($active) {
                $activeBomByItemCode[$itemCode] = $active;
            }
        }

        $rmCodes = [];
        foreach ($activeBomByItemCode as $bom) {
            foreach ($bom->components as $component) {
                if ($component->component) {
                    $rmCodes[$component->component] = true;
                }
            }
        }
        $allCodes = array_unique(array_merge($productCodes, array_keys($rmCodes)));
        $stockByCode = InventoryStock::whereIn('item_code', $allCodes)->get()->keyBy('item_code');

        // Open production per manufactured item: sum of (planned - completed)
        // across every non-terminal Job building that item — the same
        // "remaining" quantity JobProductionSyncService keeps in
        // InventoryStock.expected_from_jobs, computed fresh here instead of
        // trusting that stored column.
        $openProductionByItem = [];
        $jobs = Job::whereIn('assembly', $productCodes)
            ->whereNotIn('status', self::TERMINAL_JOB_STATUSES)
            ->with('moves')
            ->get();
        foreach ($jobs as $job) {
            $completed = (float) $job->moves->sum('completed');
            $remaining = max(0.0, (float) $job->start - $completed);
            $openProductionByItem[$job->assembly] = ($openProductionByItem[$job->assembly] ?? 0) + $remaining;
        }

        foreach ($orders as $order) {
            self::applyOrder($order, $bomsByItemCode, $activeBomByItemCode, $stockByCode, $openProductionByItem);
        }
    }

    private static function applyPurchasedOnlyDefaults($order): void
    {
        $order->fg_stock_status = 'Not Applicable';
        $order->rm_stock_status = 'Not Applicable';
        $order->production_plan_status = 'Ready';
        $order->ingredients_plan_status = 'Not Applicable';
        $order->plan_recommendation = 'Ship from existing stock';
        $order->plan_line_breakdown = [];
    }

    private static function applyOrder($order, $bomsByItemCode, array $activeBomByItemCode, $stockByCode, array $openProductionByItem): void
    {
        $manufacturedLines = [];
        foreach ($order->items as $item) {
            if (self::normalizeItemType($item->item_type) === 'Product') {
                $manufacturedLines[] = $item;
            }
        }

        if (empty($manufacturedLines)) {
            self::applyPurchasedOnlyDefaults($order);
            return;
        }

        $lineContexts = [];
        // Required qty per raw-material component, aggregated across every
        // manufactured line in this order that needs a BOM explosion — a
        // shared raw material must be checked once against the combined
        // requirement, not independently per line (which would let two
        // lines each claim "sufficient" against the same stock pool).
        $requiredByComponent = [];

        foreach ($manufacturedLines as $item) {
            $code = $item->item_code;
            $orderedQty = (float) $item->quantity;
            $fgAvailable = self::availableStock($stockByCode, $code);
            $openProduction = $openProductionByItem[$code] ?? 0.0;

            $boms = $bomsByItemCode[$code] ?? null;
            $hasAnyBom = $boms && $boms->isNotEmpty();
            $activeBom = $activeBomByItemCode[$code] ?? null;

            $ctx = [
                'item_code' => $code,
                'item_name' => $item->item_name,
                'ordered_qty' => $orderedQty,
                'fg_available' => $fgAvailable,
            ];

            if (!$hasAnyBom) {
                $ctx += [
                    'fg_stock_status' => 'Manufactured Item + No BOM + No Routing',
                    'fg_shortage' => max(0, $orderedQty - $fgAvailable),
                    'balance_qty' => 0,
                    'rm_stock_status' => 'Not Applicable',
                    'rm_shortages' => [],
                    'production_status' => 'Setup Required',
                    'ingredients_status' => 'Not Applicable',
                    'recommendation' => 'Complete Product Setup',
                ];
                $lineContexts[] = $ctx;
                continue;
            }

            if (!$activeBom) {
                $ctx += [
                    'fg_stock_status' => 'No BOM Available',
                    'fg_shortage' => max(0, $orderedQty - $fgAvailable),
                    'balance_qty' => 0,
                    'rm_stock_status' => 'Not Applicable',
                    'rm_shortages' => [],
                    'production_status' => 'BOM Missing',
                    'ingredients_status' => 'Not Applicable',
                    'recommendation' => 'Create BOM before planning',
                ];
                $lineContexts[] = $ctx;
                continue;
            }

            $fgShortage = max(0, $orderedQty - $fgAvailable);
            $fgCoversFully = $fgAvailable >= $orderedQty;

            if ($fgCoversFully) {
                $ctx += [
                    'fg_stock_status' => 'Sufficient',
                    'fg_shortage' => 0,
                    'balance_qty' => 0,
                    'rm_stock_status' => 'Not Applicable',
                    'rm_shortages' => [],
                    'production_status' => 'Ready',
                    'ingredients_status' => 'Not Applicable',
                    'recommendation' => 'Ship from existing stock',
                ];
                $lineContexts[] = $ctx;
                continue;
            }

            // FG stock alone is short/zero — but if a Job is already open
            // for this item, its still-unfinished quantity counts toward
            // covering the order before we recommend making anything new.
            $atp = $fgAvailable + $openProduction;
            $netShortage = max(0, $orderedQty - $atp);

            if ($netShortage <= 0) {
                $ctx += [
                    'fg_stock_status' => $fgAvailable > 0 ? 'Partial' : 'Shortage',
                    'fg_shortage' => $fgShortage,
                    'balance_qty' => 0,
                    'open_production_qty' => $openProduction,
                    'rm_stock_status' => 'Not Applicable',
                    'rm_shortages' => [],
                    'production_status' => 'Ready',
                    'ingredients_status' => 'Not Applicable',
                    'recommendation' => 'Covered by production already in progress',
                ];
                $lineContexts[] = $ctx;
                continue;
            }

            // Still short after crediting open production: explode the
            // remaining (net) quantity against the Active BOM's components,
            // and fold the requirement into the order-level aggregate to be
            // resolved once all manufactured lines have been scanned.
            $fgPartial = $atp > 0;
            $hasRouting = $activeBom->operations->isNotEmpty();

            foreach ($activeBom->components as $component) {
                if (!$component->component) {
                    continue;
                }
                $required = (float) $component->quantity * $netShortage;
                $requiredByComponent[$component->component] =
                    ($requiredByComponent[$component->component] ?? 0) + $required;
            }

            $ctx += [
                'fg_stock_status' => $fgAvailable > 0 ? 'Partial' : 'Shortage',
                'fg_shortage' => $fgShortage,
                'balance_qty' => $netShortage,
                'open_production_qty' => $openProduction,
                'fg_partial' => $fgPartial,
                'has_routing' => $hasRouting,
                'needs_rm_check' => true,
            ];
            $lineContexts[] = $ctx;
        }

        // Resolve the order-level raw-material aggregate once.
        $rmShortages = [];
        foreach ($requiredByComponent as $componentCode => $required) {
            $available = self::availableStock($stockByCode, $componentCode);
            if ($required > $available) {
                $rmShortages[] = [
                    'component' => $componentCode,
                    'required' => $required,
                    'available' => $available,
                    'shortage' => $required - $available,
                ];
            }
        }
        $rmSufficient = empty($rmShortages);

        // Second pass: finalize every line that deferred its RM/production
        // status pending the order-level aggregate above.
        foreach ($lineContexts as $i => $ctx) {
            if (empty($ctx['needs_rm_check'])) {
                continue;
            }

            $fgPartial = $ctx['fg_partial'];
            $hasRouting = $ctx['has_routing'];
            $ingredientsStatus = $rmSufficient ? 'Ready' : 'Buy Required';

            if (!$hasRouting) {
                $lineContexts[$i]['fg_stock_status'] = 'No Routing Available';
                $lineContexts[$i]['rm_stock_status'] = $rmSufficient ? 'Sufficient' : 'Shortage';
                $lineContexts[$i]['rm_shortages'] = $rmShortages;
                $lineContexts[$i]['production_status'] = 'Routing Missing';
                $lineContexts[$i]['ingredients_status'] = $ingredientsStatus;
                $lineContexts[$i]['recommendation'] = 'Define Production Operations';
            } else {
                $productionStatus = $rmSufficient
                    ? ($fgPartial ? 'Make (Balance Qty)' : 'Make')
                    : ($fgPartial ? 'Make & Buy (Balance Qty)' : 'Make & Buy');
                $recommendation = $rmSufficient
                    ? ($fgPartial ? 'Produce only the shortage quantity' : 'Produce using available materials')
                    : ($fgPartial
                        ? 'Purchase shortage materials and produce remaining quantity'
                        : 'Purchase raw materials and start production');

                $lineContexts[$i]['rm_stock_status'] = $rmSufficient ? 'Sufficient' : 'Shortage';
                $lineContexts[$i]['rm_shortages'] = $rmShortages;
                $lineContexts[$i]['production_status'] = $productionStatus;
                $lineContexts[$i]['ingredients_status'] = $ingredientsStatus;
                $lineContexts[$i]['recommendation'] = $recommendation;
            }

            unset($lineContexts[$i]['fg_partial'], $lineContexts[$i]['has_routing'], $lineContexts[$i]['needs_rm_check']);
        }

        // Roll up to one worst-case status for the order row.
        $worst = null;
        foreach ($lineContexts as $ctx) {
            $rank = self::PRIORITY[$ctx['production_status']] ?? 5;
            if ($worst === null || $rank < self::PRIORITY[$worst['production_status']]) {
                $worst = $ctx;
            }
        }

        $order->fg_stock_status = $worst['fg_stock_status'];
        $order->rm_stock_status = $worst['rm_stock_status'];
        $order->production_plan_status = $worst['production_status'];
        $order->ingredients_plan_status = $worst['ingredients_status'];
        $order->plan_recommendation = $worst['recommendation'];
        $order->plan_line_breakdown = $lineContexts;
    }

    private static function availableStock($stockByCode, string $code): float
    {
        $stock = $stockByCode[$code] ?? null;
        if (!$stock) {
            return 0.0;
        }
        return max(0.0, (float) $stock->quantity_on_hand - (float) $stock->allocated_quantity);
    }

    private static function normalizeItemType(?string $value): string
    {
        $raw = trim((string) $value);
        $type = strtolower($raw);

        // Checked before the generic "component"/"material" substring
        // matches below: "Manufacturing Component (MC)" contains the
        // substring "component" and would otherwise be misread as the
        // purchased "Component" bucket instead of manufactured; likewise
        // "Consumable" must resolve to the purchased "Material" bucket
        // even though it doesn't contain "material" at all.
        if (str_contains($type, 'manufacturing component') || str_contains($type, '(mc)')) {
            return 'Product';
        }
        if (str_contains($type, 'consumable')) {
            return 'Material';
        }
        if (str_contains($type, 'product')) {
            return 'Product';
        }
        if (str_contains($type, 'component')) {
            return 'Component';
        }
        if (str_contains($type, 'material')) {
            return 'Material';
        }
        return $raw ?: 'Material';
    }
}
