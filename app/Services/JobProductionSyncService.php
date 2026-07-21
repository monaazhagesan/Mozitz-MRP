<?php

namespace App\Services;

use App\Models\InventoryStock;
use App\Models\Job;
use App\Models\JobComponent;

/**
 * Keeps InventoryStock.expected_from_jobs in sync with actual open Jobs —
 * the production-side counterpart to PurchaseOrderStatusService's open_po
 * (which tracks pending quantity from open Purchase Orders on the buy
 * side). Previously nothing computed this at all: a Job existing to build
 * a Product never showed up anywhere in that item's Inventory numbers.
 */
class JobProductionSyncService
{
    // Statuses where a Job is no longer actively producing — matches
    // JobController::TERMINAL_STATUSES.
    private const TERMINAL_STATUSES = ['Completed', 'Closed', 'Cancelled', 'Ready for Dispatch'];

    /**
     * Recompute expected_from_jobs for each given item_code as the sum,
     * across every non-terminal Job whose assembly is that item, of
     * (planned qty - completed qty so far).
     */
    public static function syncExpectedFromJobs(array $itemCodes): void
    {
        $itemCodes = array_values(array_unique(array_filter($itemCodes)));
        if (empty($itemCodes)) {
            return;
        }

        $jobs = Job::whereIn('assembly', $itemCodes)
            ->whereNotIn('status', self::TERMINAL_STATUSES)
            ->with('moves')
            ->get();

        $expectedByItem = [];
        foreach ($jobs as $job) {
            $completed = (float) $job->moves->sum('completed');
            $remaining = max(0, (float) $job->start - $completed);
            $expectedByItem[$job->assembly] = ($expectedByItem[$job->assembly] ?? 0) + $remaining;
        }

        foreach ($itemCodes as $itemCode) {
            InventoryStock::where('item_code', $itemCode)
                ->update(['expected_from_jobs' => (float) ($expectedByItem[$itemCode] ?? 0)]);
        }
    }

    /**
     * Recompute committed_quantity (shown in the MRP Planner as "BOM Req")
     * for each given item_code as the sum, across every JobComponent row
     * belonging to a non-terminal Job, of (per-assembly qty * job start qty)
     * — the gross material demand these open jobs place on that component,
     * independent of how much of it actually got reserved (reservation is
     * capped by available stock at job-creation time; this isn't).
     */
    public static function syncBomRequirements(array $itemCodes): void
    {
        $itemCodes = array_values(array_unique(array_filter($itemCodes)));
        if (empty($itemCodes)) {
            return;
        }

        $components = JobComponent::whereIn('component', $itemCodes)
            ->whereHas('job', fn ($q) => $q->whereNotIn('status', self::TERMINAL_STATUSES))
            ->with('job:id,start')
            ->get();

        $requiredByItem = [];
        foreach ($components as $component) {
            $required = (float) $component->qty * (float) ($component->job->start ?? 0);
            $requiredByItem[$component->component] = ($requiredByItem[$component->component] ?? 0) + $required;
        }

        foreach ($itemCodes as $itemCode) {
            InventoryStock::where('item_code', $itemCode)
                ->update(['committed_quantity' => (float) ($requiredByItem[$itemCode] ?? 0)]);
        }
    }
}
