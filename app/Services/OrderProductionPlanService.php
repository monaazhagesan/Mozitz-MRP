<?php

namespace App\Services;

use App\Models\BomHeader;
use App\Models\InventoryStock;
use App\Models\Job;
use App\Models\PurchaseOrderLine;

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

        // A shortage reported as just "MC-003 short 4" tells nobody what to
        // actually go get — so any direct BOM component that's itself
        // manufactured (a Manufacturing Component) gets its own Active BOM
        // loaded one level down, so the shortage can be explained in terms
        // of the real Raw Materials/Consumables it's built from. Doesn't
        // recurse further than this one extra level.
        $mcCodes = [];
        foreach ($rmCodes as $code => $_) {
            $stock = $stockByCode[$code] ?? null;
            if ($stock && self::normalizeItemType($stock->item_type) === 'Product') {
                $mcCodes[$code] = true;
            }
        }
        $mcCodes = array_keys($mcCodes);

        $mcActiveBomByItemCode = [];
        $mcComponentCodes = [];
        if (!empty($mcCodes)) {
            $mcBoms = BomHeader::whereIn('item_code', $mcCodes)
                ->where('status', 'Active')
                ->with('components')
                ->get()
                ->keyBy('item_code');

            foreach ($mcBoms as $itemCode => $bom) {
                $mcActiveBomByItemCode[$itemCode] = $bom;
                foreach ($bom->components as $component) {
                    if ($component->component) {
                        $mcComponentCodes[$component->component] = true;
                    }
                }
            }
        }

        if (!empty($mcComponentCodes)) {
            $allCodes = array_unique(array_merge($allCodes, array_keys($mcComponentCodes)));
            $stockByCode = InventoryStock::whereIn('item_code', $allCodes)->get()->keyBy('item_code');
        }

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
            self::applyOrder($order, $bomsByItemCode, $activeBomByItemCode, $stockByCode, $openProductionByItem, $mcActiveBomByItemCode);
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

    private static function applyOrder($order, $bomsByItemCode, array $activeBomByItemCode, $stockByCode, array $openProductionByItem, array $mcActiveBomByItemCode = []): void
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
        // Same aggregation, but for BOM components that are themselves
        // manufactured (Product / Manufacturing Component) rather than
        // purchasable (Raw Material / Consumable / Component) — these can't
        // be bought on a PO, so they're tracked separately from
        // $requiredByComponent instead of being folded into the same
        // "Buy Required" / rm_shortages bucket, which used to tell a
        // customer to purchase a sub-assembly and report "no open PO"
        // against it (nonsensical — it needs its own Job, not a PO).
        $requiredByManufacturedComponent = [];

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
                    'mc_shortages' => [],
                    'mc_status_lines' => [],
                    'rm_status_lines' => [],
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
                    'mc_shortages' => [],
                    'mc_status_lines' => [],
                    'rm_status_lines' => [],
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
                    'mc_shortages' => [],
                    'mc_status_lines' => [],
                    'rm_status_lines' => [],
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
            $coveredByOpenProduction = $netShortage <= 0;

            // Raw-material availability is checked against fgShortage (the
            // qty this order still needs from *some* production run) even
            // when an already-open Job is expected to cover that gap —
            // otherwise Raw Material Stock silently reports "Not Applicable"
            // for an order that's actually depending on an open job whose
            // own materials might not be there, which reads as a
            // contradiction (e.g. Production "Blocked" next to Raw Material
            // Stock "N/A"). fgShortage, not the smaller netShortage, is used
            // so the check reflects the material actually needed for the
            // still-outstanding production, not just the residual after
            // crediting a job that may itself be short.
            $fgPartial = $atp > 0;
            $hasRouting = $activeBom->operations->isNotEmpty();

            foreach ($activeBom->components as $component) {
                if (!$component->component) {
                    continue;
                }
                $required = (float) $component->quantity * $fgShortage;

                // bom_components.type is unreliable — blank on BOMs created
                // through import paths that never populated it, which
                // silently defaulted every such component to purchasable
                // and let Manufacturing Components leak into "Buy Required".
                // The item master (already loaded into $stockByCode for
                // every component code) is the authoritative source for
                // what an item actually is.
                $componentItemType = ($stockByCode[$component->component]->item_type ?? null) ?? $component->type;

                if (self::normalizeItemType($componentItemType) === 'Product') {
                    $requiredByManufacturedComponent[$component->component] =
                        ($requiredByManufacturedComponent[$component->component] ?? 0) + $required;
                } else {
                    $requiredByComponent[$component->component] =
                        ($requiredByComponent[$component->component] ?? 0) + $required;
                }
            }

            $ctx += [
                'fg_stock_status' => $fgAvailable > 0 ? 'Partial' : 'Shortage',
                'fg_shortage' => $fgShortage,
                'balance_qty' => $netShortage,
                'open_production_qty' => $openProduction,
                'covered_by_open_production' => $coveredByOpenProduction,
                'fg_partial' => $fgPartial,
                'has_routing' => $hasRouting,
                'needs_rm_check' => true,
            ];
            $lineContexts[] = $ctx;
        }

        // Resolve the order-level raw-material aggregate once. rm_status
        // covers every RM/Consumable this order needs — sufficient or not —
        // since the Ingredients Status column needs to show the full
        // Required/Available/Open PO picture, not just the deficits; rm_shortages
        // (used by Raw Material Stock and the "Buy Required" PO action) is
        // just the subset of that where shortage > 0. Both get the nearest
        // open PO (if any) attached, so a real shortage isn't shown as a
        // dead end when replenishment is already on order.
        $rmStatus = [];
        foreach ($requiredByComponent as $componentCode => $required) {
            $available = self::availableStock($stockByCode, $componentCode);
            $shortage = max(0.0, $required - $available);
            $rmStatus[] = [
                'component' => $componentCode,
                'item_name' => optional($stockByCode[$componentCode] ?? null)->item_name,
                'required' => $required,
                'available' => $available,
                'shortage' => $shortage,
                'status' => $shortage > 0 ? 'Shortage' : 'Sufficient',
            ];
        }
        self::attachOpenPurchaseOrders($rmStatus);
        $rmShortages = array_values(array_filter($rmStatus, fn ($r) => $r['shortage'] > 0));
        $rmSufficient = empty($rmShortages);

        // Same idea as rm_status above, but for manufactured (Product/MC)
        // components — every direct MC this order needs, sufficient or not,
        // since the Manufacturing Components panel shows Req/Available for
        // all of them, not just the deficits. No open-PO lookup: a PO can't
        // cover something that has to be built, not bought.
        $mcStatus = [];
        foreach ($requiredByManufacturedComponent as $componentCode => $required) {
            $available = self::availableStock($stockByCode, $componentCode);
            $shortage = max(0.0, $required - $available);
            $mcStatus[] = [
                'component' => $componentCode,
                'item_name' => optional($stockByCode[$componentCode] ?? null)->item_name,
                'required' => $required,
                'available' => $available,
                'shortage' => $shortage,
                'status' => $shortage > 0 ? 'Shortage' : 'Sufficient',
            ];
        }

        // A shortage like "MC-003 short 4" doesn't tell anyone what to
        // actually source — explode that MC's own Active BOM (one level
        // down only) against its shortage qty, so each entry also lists the
        // real Raw Materials/Consumables it's built from. Only worth doing
        // for entries that are actually short.
        foreach ($mcStatus as &$mc) {
            if ($mc['shortage'] <= 0) {
                $mc['sub_components'] = [];
                $mc['has_own_active_bom'] = null;
                continue;
            }
            $subBom = $mcActiveBomByItemCode[$mc['component']] ?? null;
            // Distinguishes "this MC has no Active BOM of its own" (nothing
            // to explode — a real, explainable gap, e.g. MC-004/MC-005
            // sitting as unactivated Drafts) from "it has one, this just
            // isn't short" — the frontend needs to tell those apart instead
            // of silently showing nothing either way.
            $mc['has_own_active_bom'] = $subBom !== null;
            $subComponents = [];

            if ($subBom) {
                foreach ($subBom->components as $subComponent) {
                    if (!$subComponent->component) {
                        continue;
                    }

                    $subStock = $stockByCode[$subComponent->component] ?? null;
                    $subItemType = $subStock->item_type ?? $subComponent->type;
                    if (self::normalizeItemType($subItemType) === 'Product') {
                        // Don't recurse a third level deep for this view.
                        continue;
                    }

                    $subRequired = (float) $subComponent->quantity * $mc['shortage'];
                    $subAvailable = self::availableStock($stockByCode, $subComponent->component);

                    $subComponents[] = [
                        'component' => $subComponent->component,
                        'item_name' => $subStock->item_name ?? $subComponent->component,
                        'item_type' => $subItemType,
                        'required' => $subRequired,
                        'available' => $subAvailable,
                        'shortage' => max(0.0, $subRequired - $subAvailable),
                    ];
                }
            }

            $mc['sub_components'] = $subComponents;
        }
        unset($mc);

        $mcShortages = array_values(array_filter($mcStatus, fn ($mc) => $mc['shortage'] > 0));

        // Second pass: finalize every line that deferred its RM/production
        // status pending the order-level aggregate above.
        foreach ($lineContexts as $i => $ctx) {
            if (empty($ctx['needs_rm_check'])) {
                continue;
            }

            $fgPartial = $ctx['fg_partial'];
            $hasRouting = $ctx['has_routing'];
            $ingredientsStatus = $rmSufficient ? 'Ready' : 'Buy Required';
            $lineContexts[$i]['mc_shortages'] = $mcShortages;
            $lineContexts[$i]['mc_status_lines'] = $mcStatus;
            $lineContexts[$i]['rm_status_lines'] = $rmStatus;

            // The direct RM/Consumable check can pass — or have nothing to
            // check at all, when every direct component is a Manufacturing
            // Component — while those MCs are themselves short. Reporting
            // "Sufficient" in that case is actively misleading (this line's
            // own screenshot: RM Stock "Sufficient" next to five short MCs),
            // so it's flagged as "Awaiting Item" instead: RM-wise nothing is
            // blocking, but the sub-assemblies this line depends on aren't
            // there yet.
            $rmStockStatusValue = !$rmSufficient
                ? 'Shortage'
                : (!empty($mcShortages) ? 'Awaiting Item' : 'Sufficient');

            if (!$hasRouting) {
                $lineContexts[$i]['fg_stock_status'] = 'No Routing Available';
                $lineContexts[$i]['rm_stock_status'] = $rmStockStatusValue;
                $lineContexts[$i]['rm_shortages'] = $rmShortages;
                $lineContexts[$i]['production_status'] = 'Routing Missing';
                $lineContexts[$i]['ingredients_status'] = $ingredientsStatus;
                $lineContexts[$i]['recommendation'] = 'Define Production Operations';
            } elseif ($ctx['covered_by_open_production']) {
                // FG-wise this order is already covered by a Job in
                // progress — production_status/recommendation still reflect
                // that (no NEW production needs to be started), but the RM
                // columns report the real picture regardless, since the
                // open job's own materials aren't guaranteed to be on hand.
                $lineContexts[$i]['rm_stock_status'] = $rmStockStatusValue;
                $lineContexts[$i]['rm_shortages'] = $rmShortages;
                $lineContexts[$i]['production_status'] = 'Ready';
                $lineContexts[$i]['ingredients_status'] = $ingredientsStatus;
                $lineContexts[$i]['recommendation'] = $rmSufficient
                    ? 'Covered by production already in progress'
                    : 'Covered by production already in progress, but its raw materials are short — purchase to avoid delay';
            } else {
                $productionStatus = $rmSufficient
                    ? ($fgPartial ? 'Make (Balance Qty)' : 'Make')
                    : ($fgPartial ? 'Make & Buy (Balance Qty)' : 'Make & Buy');
                $recommendation = $rmSufficient
                    ? ($fgPartial ? 'Produce only the shortage quantity' : 'Produce using available materials')
                    : ($fgPartial
                        ? 'Purchase shortage materials and produce remaining quantity'
                        : 'Purchase raw materials and start production');

                $lineContexts[$i]['rm_stock_status'] = $rmStockStatusValue;
                $lineContexts[$i]['rm_shortages'] = $rmShortages;
                $lineContexts[$i]['production_status'] = $productionStatus;
                $lineContexts[$i]['ingredients_status'] = $ingredientsStatus;
                $lineContexts[$i]['recommendation'] = $recommendation;
            }

            unset($lineContexts[$i]['fg_partial'], $lineContexts[$i]['has_routing'], $lineContexts[$i]['needs_rm_check'], $lineContexts[$i]['covered_by_open_production']);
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

    /**
     * Mutates each entry of $rmShortages in place, attaching open_po_number/
     * open_po_qty/open_po_expected_date when a Purchase Order not yet
     * Completed/Cancel already has pending (ordered - received) quantity for
     * that component — mirrors PurchaseOrderStatusService::syncOpenPoForItems'
     * definition of "open" so this agrees with what InventoryStock.open_po
     * shows elsewhere. When more than one open PO covers a component, the
     * one with the nearest expected_date wins (that's the one that actually
     * resolves the shortage soonest); its pending qty is summed with any
     * other open PO for the same component.
     */
    private static function attachOpenPurchaseOrders(array &$rmShortages): void
    {
        if (empty($rmShortages)) {
            return;
        }

        $codes = array_column($rmShortages, 'component');

        $openByComponent = [];
        PurchaseOrderLine::whereIn('item_code', $codes)
            ->whereHas('purchaseOrder', function ($q) {
                $q->whereNotIn('status', ['Completed', 'Cancel']);
            })
            ->with('purchaseOrder:id,po_number,expected_date,status')
            ->get()
            ->each(function ($line) use (&$openByComponent) {
                $po = $line->purchaseOrder;
                if (!$po) {
                    return;
                }
                $pending = max(0.0, (float) $line->quantity - (float) $line->received_qty);
                if ($pending <= 0) {
                    return;
                }

                $existing = $openByComponent[$line->item_code] ?? null;
                $isNearer = $existing === null
                    || ($po->expected_date && (!$existing['expected_date'] || $po->expected_date < $existing['expected_date']));

                $openByComponent[$line->item_code] = [
                    'po_number' => $isNearer ? $po->po_number : $existing['po_number'],
                    'expected_date' => $isNearer ? $po->expected_date : $existing['expected_date'],
                    'pending_qty' => ($existing['pending_qty'] ?? 0) + $pending,
                ];
            });

        foreach ($rmShortages as &$shortage) {
            $open = $openByComponent[$shortage['component']] ?? null;
            $shortage['open_po_number'] = $open['po_number'] ?? null;
            $shortage['open_po_qty'] = $open['pending_qty'] ?? 0;
            $shortage['open_po_expected_date'] = $open['expected_date'] ?? null;
        }
        unset($shortage);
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
