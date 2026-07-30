<?php

namespace App\Http\Controllers;

use App\Models\BomHeader;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\DB;
use App\Models\BomComponent;
use App\Models\BomOperation;
use App\Models\BomDeletionLog;
use App\Models\InventoryStock;
use App\Models\Department;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Auth;


class BomHeaderController extends Controller
{

    public function __construct()
    {
        $this->middleware('web');
    }

   public function index(Request $request)
{
    $query = BomHeader::where('user_id', auth()->id());

    if ($request->filled('status')) {
        $query->where('status', $request->query('status'));
    }

    if ($request->filled('item_code')) {
        $query->where('item_code', $request->query('item_code'));
    }

    return $query->get();
}

    public function show($id)
    {
       try {
           return BomHeader::with(['components', 'operations'])
                ->where('user_id', auth()->id())
                ->findOrFail($id);

    } catch (\Exception $e) {
        Log::error("BOM show error: " . $e->getMessage());
        return response()->json(['error' => $e->getMessage()], 500);
    }
    }

    public function store(Request $request)
    {
        $data = $request->validate([

            'item_type' => 'nullable|string',
            'item_code' => 'required|string',
            'item_name' => 'required|string',
            'vendor' => 'nullable|string',
            'alternate' => 'nullable|string',
            'revision' => 'nullable|string',
            'uom' => 'nullable|string',
            'implemented_only' => 'boolean',
            'effective_date' => 'nullable|date',
            'remarks' => 'nullable|string',
            'created_at' => 'nullable|date',
            'updated_at' => 'nullable|date',
            'created_by' => 'nullable|string',
            'revision_reason' => 'nullable|string',
            'parent_bom_id' => 'nullable|string',
            'revision_number' => 'nullable|integer',
            'document' => 'nullable|string',
        ]);

        if (!empty($data['revision'])) {
            $duplicate = BomHeader::where('organization_id', auth()->user()->organization_id)
                ->where('item_code', $data['item_code'])
                ->where('revision', $data['revision'])
                ->exists();
            if ($duplicate) {
                return response()->json([
                    'message' => "Revision {$data['revision']} already exists for {$data['item_code']}.",
                ], 422);
            }
        }

        $data['id'] = Str::uuid()->toString();
        $data['user_id'] = auth()->id();
        $data['item_type'] = $data['item_type'] ?? '';
        $data['bom_number'] = $this->generateBomNumber();
        // A BOM is never Active on create — it must pass activate()'s
        // validation first (see activate() below). Any 'status' the client
        // sent is intentionally ignored here.
        $data['status'] = 'Draft';

        return BomHeader::create($data);
    }

    private function generateBomNumber(): string
    {
        $count = BomHeader::where('organization_id', auth()->user()->organization_id)->count();
        return 'BOM-' . str_pad((string) ($count + 1), 6, '0', STR_PAD_LEFT);
    }

    /**
     * Activates a Draft BOM after validating it's actually usable for
     * production, then retires any other Active BOM for the same product
     * (only one Active BOM per product is allowed). Also cascades: any
     * component that is itself a manufactured sub-assembly with its own
     * Draft BOM gets activated too (recursively), so activating a
     * top-level product activates its whole multi-level structure in one
     * click instead of requiring every sub-assembly to be activated by
     * hand. A sub-assembly that fails its own activation checks is left
     * as Draft and reported back rather than blocking the rest.
     */
    public function activate($id)
    {
        $bom = BomHeader::with(['components', 'operations'])
            ->where('user_id', auth()->id())
            ->findOrFail($id);

        $activated = [$bom->item_code];
        $skipped = [];
        $warnings = [];

        try {
            DB::transaction(function () use ($bom, &$activated, &$skipped, &$warnings) {
                $this->ensureDefaultOperationForProduct($bom, $warnings);

                $error = $this->validateBomForActivation($bom);
                if ($error) {
                    throw new \RuntimeException($error);
                }

                $this->activateOne($bom);

                $visitedItemCodes = [$bom->item_code => true];
                $this->cascadeActivateComponents($bom, $visitedItemCodes, $activated, $skipped, $warnings);
            });
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        $message = 'BOM activated';
        $subActivated = array_slice($activated, 1);
        if (!empty($subActivated)) {
            $message .= '. Also activated sub-assembly BOM(s): ' . implode(', ', $subActivated);
        }
        if (!empty($warnings)) {
            $message .= '. ' . implode(' ', $warnings);
        }
        if (!empty($skipped)) {
            $message .= '. Left as Draft (needs attention): ' . implode('; ', array_map(
                fn ($s) => "{$s['item_code']} — {$s['reason']}",
                $skipped
            ));
        }

        return response()->json([
            'message' => $message,
            'bom' => $bom->fresh(['components', 'operations']),
            'activated_item_codes' => $activated,
            'skipped' => $skipped,
            'warnings' => $warnings,
        ]);
    }

    // A Finished Good (Product) with no operations defined gets a default
    // "Assembly" operation created automatically instead of being blocked
    // from activation — a Product's own routing is often just final
    // assembly, and requiring it to be spelled out shouldn't gate
    // production planning. This intentionally does NOT apply to a
    // Manufacturing Component: its operations are real shop-floor routing
    // (cutting, machining, etc.), not a placeholder, so it must still be
    // defined explicitly.
    private function ensureDefaultOperationForProduct(BomHeader $bom, array &$warnings): void
    {
        if (strtolower(trim($bom->item_type ?? '')) !== 'product' || $bom->operations->isNotEmpty()) {
            return;
        }

        BomOperation::create([
            'id' => Str::uuid()->toString(),
            'user_id' => auth()->id(),
            'bom_id' => $bom->id,
            'operation_seq' => 10,
            'operation_code' => 'Assembly',
            'description' => 'Assembly',
            'setup_time' => 0,
            'run_time' => 1,
            'qc_required' => false,
        ]);

        $bom->load('operations');
        $warnings[] = "{$bom->item_code}: no operations were defined — a default \"Assembly\" operation was added automatically.";
    }

    // Every check a BOM must pass before it can go Active. Returns an
    // error string, or null if the BOM is good to activate.
    private function validateBomForActivation(BomHeader $bom): ?string
    {
        if ($bom->components->isEmpty()) {
            return 'This BOM has no materials. Add at least one material before activating.';
        }

        if ($bom->operations->isEmpty()) {
            return 'This BOM has no operations. Add at least one operation before activating.';
        }

        $itemCodes = $bom->components->pluck('component')->filter();
        $existingItemCodes = InventoryStock::whereIn('item_code', $itemCodes)->pluck('item_code');
        $missingItemCodes = $itemCodes->diff($existingItemCodes);
        if ($missingItemCodes->isNotEmpty()) {
            return 'Cannot activate: material(s) no longer exist in the Item Master: ' . $missingItemCodes->implode(', ');
        }

        $departmentNames = $bom->operations->pluck('department')->filter();
        if ($departmentNames->isNotEmpty()) {
            $activeDepartmentNames = Department::where('organization_id', auth()->user()->organization_id)
                ->where('is_active', true)
                ->whereIn('name', $departmentNames)
                ->pluck('name');
            $inactiveDepartments = $departmentNames->unique()->diff($activeDepartmentNames);
            if ($inactiveDepartments->isNotEmpty()) {
                return 'Cannot activate: operation department(s) are missing or inactive: ' . $inactiveDepartments->implode(', ');
            }
        }

        if ($bom->components->contains(fn ($c) => (float) $c->quantity <= 0)) {
            return 'Cannot activate: every material must have a quantity greater than zero.';
        }

        if ($bom->operations->contains(fn ($o) => (float) $o->run_time <= 0)) {
            return 'Cannot activate: every operation must have a cycle time greater than zero.';
        }

        $duplicateItemCodes = $bom->components->pluck('component')->duplicates();
        if ($duplicateItemCodes->isNotEmpty()) {
            return 'Cannot activate: duplicate material(s) found: ' . $duplicateItemCodes->unique()->implode(', ');
        }

        $duplicateSeqs = $bom->operations->pluck('operation_seq')->duplicates();
        if ($duplicateSeqs->isNotEmpty()) {
            return 'Cannot activate: duplicate operation sequence number(s) found: ' . $duplicateSeqs->unique()->implode(', ');
        }

        // Only one Draft revision should ever be "in flight" for a given
        // product at a time — if another Draft exists alongside this one,
        // that ambiguity (which one is the real pending revision?) has to
        // be resolved by the user (delete/finish the other one) before
        // either can be activated.
        $otherDraft = BomHeader::where('organization_id', auth()->user()->organization_id)
            ->where('item_code', $bom->item_code)
            ->where('status', 'Draft')
            ->where('id', '!=', $bom->id)
            ->first();
        if ($otherDraft) {
            return "Cannot activate: another Draft revision ({$otherDraft->revision}) exists for {$bom->item_code}. Resolve or delete it first.";
        }

        return null;
    }

    private function activateOne(BomHeader $bom): void
    {
        BomHeader::where('organization_id', auth()->user()->organization_id)
            ->where('item_code', $bom->item_code)
            ->where('status', 'Active')
            ->where('id', '!=', $bom->id)
            ->update(['status' => 'Inactive']);

        $bom->update(['status' => 'Active']);
    }

    // Recursively activates Draft BOMs for any of $bom's components that
    // are themselves manufactured sub-assemblies with their own BOM. If a
    // component has more than one Draft BOM (e.g. left over from an
    // import run twice), the most recently created one is used. Anything
    // that fails validateBomForActivation() is left Draft and reported
    // back in $skipped instead of aborting the cascade.
    private function cascadeActivateComponents(BomHeader $bom, array &$visitedItemCodes, array &$activated, array &$skipped, array &$warnings): void
    {
        $componentCodes = $bom->components->pluck('component')->unique()->filter();

        foreach ($componentCodes as $itemCode) {
            if (isset($visitedItemCodes[$itemCode])) {
                continue; // already processed this cascade, or a circular reference
            }
            $visitedItemCodes[$itemCode] = true;

            $subBom = BomHeader::with(['components', 'operations'])
                ->where('user_id', auth()->id())
                ->where('item_code', $itemCode)
                ->where('status', 'Draft')
                ->orderBy('created_at', 'desc')
                ->first();

            if (!$subBom) {
                continue; // no Draft BOM for this item — already Active/Inactive, or a raw material with no BOM of its own
            }

            $this->ensureDefaultOperationForProduct($subBom, $warnings);

            $error = $this->validateBomForActivation($subBom);
            if ($error) {
                $skipped[] = ['item_code' => $itemCode, 'reason' => $error];
                continue;
            }

            $this->activateOne($subBom);
            $activated[] = $itemCode;

            $this->cascadeActivateComponents($subBom, $visitedItemCodes, $activated, $skipped, $warnings);
        }
    }

    public function destroy($id)
{
    // Find the BOM header to get the item_code
    $bom = BomHeader::where('user_id', auth()->id())
            ->findOrFail($id);

    $itemCode = $bom->item_code;

    // Get all BOM headers with the same item_code
     $boms = BomHeader::where('user_id', auth()->id())
            ->where('item_code', $itemCode)
            ->get();

    $totalComponentsDeleted = 0;
    $totalBomsDeleted = $boms->count();

    foreach ($boms as $bom) {
        // Delete all related components for each BOM
         $deletedComponents = BomComponent::where('user_id', auth()->id())
                ->where('bom_id', $bom->id)
                ->delete();

        $totalComponentsDeleted += $deletedComponents;

        // Delete the BOM itself
        $bom->delete();
    }

    return response()->json([
        'message' => "All BOMs with item_code '$itemCode' ($totalBomsDeleted BOM(s)) and $totalComponentsDeleted component(s) deleted successfully."
    ]);
}
public function update(Request $request, $id)
{
    // Validate incoming data
    $data = $request->validate([
        'item_type' => 'nullable|string',
        'item_code' => 'nullable|string',
        'item_name' => 'nullable|string',
        'vendor' => 'nullable|string',
        'alternate' => 'nullable|string',
        'revision' => 'nullable|string',
        'uom' => 'nullable|string',
        'implemented_only' => 'nullable|boolean',
        'effective_date' => 'nullable|date',
        'remarks' => 'nullable|string',
        'updated_at' => 'nullable|date',
        'created_by' => 'nullable|string',
        'revision_reason' => 'nullable|string',
        'parent_bom_id' => 'nullable|string',
        'revision_number' => 'nullable|integer',
        'document' => 'nullable|string',
    ]);

    // Find the BOM by ID
     $bom = BomHeader::where('user_id', auth()->id())
            ->findOrFail($id);

    // Only a Draft BOM's header fields can be edited — Active is
    // immutable (create a new revision instead) and Inactive is retained
    // purely for history/traceability.
    if ($bom->status !== 'Draft') {
        return response()->json([
            'message' => $bom->status === 'Active'
                ? 'This BOM is Active and cannot be edited directly. Create a new revision instead.'
                : 'This BOM is Inactive and cannot be edited — it is retained for history only.',
        ], 403);
    }

    // Log the previous state for revision before updating
    BomDeletionLog::create([
        'id' => \Illuminate\Support\Str::uuid()->toString(),
        'bom_id' => $bom->id, // same BOM ID
        'item_code' => $bom->item_code,
        'item_name' => $bom->item_name,
        'revision' => $bom->revision,
        'deleted_by' => $data['created_by'] ?? 'Unknown',
        'deleted_at' => now(),
        'reason' => $data['revision_reason'] ?? 'No reason provided',
    ]);

      if ($request->hasFile('document_file')) {
        // Delete old file if exists
        if ($bom->document) {
            Storage::delete($bom->document);
        }

        // Store new file and set path in data
        $data['document'] = $request->file('document_file')->store('bom/documents');
    }
    // Update the existing BOM with new data
    $bom->update($data);

    return response()->json([
        'message' => 'BOM updated successfully',
        'bom' => $bom,
    ]);
}

    // ─────────────────────────────────────────────────────────
    // CSV / Excel Import & Export
    //
    // Format: one row per component, with the parent BOM's header
    // fields (item code/name/type/uom/revision/effective date/remarks)
    // repeated on every row belonging to that BOM. Rows are grouped by
    // (item_code, revision) to reconstruct one BomHeader + its
    // BomComponent list per group. Operations/routing are intentionally
    // out of scope — they don't map to a component's flat row and stay
    // editable via the in-app "Edit Operations" flow after import.
    // ─────────────────────────────────────────────────────────

    private function bomImportExportColumns(): array
    {
        return [
            'Item Code', 'Item Name', 'Item Type', 'BOM UOM', 'Revision',
            'Effective Date', 'Remarks', 'Component Item Code',
            'Component Description', 'Component Quantity', 'Component UOM', 'Scrap %',
        ];
    }

    private function bomImportColumnMap(): array
    {
        return [
            'item code' => 'parent_item_code',
            'item name' => 'parent_item_name',
            'item type' => 'parent_item_type',
            'bom uom' => 'parent_uom',
            'revision' => 'revision',
            'effective date' => 'effective_date',
            'remarks' => 'remarks',
            'component item code' => 'component_item_code',
            'component description' => 'component_description',
            'component quantity' => 'component_quantity',
            'component uom' => 'component_uom',
            'scrap %' => 'scrap_percent',
        ];
    }

    public function sampleTemplate()
    {
        $columns = $this->bomImportExportColumns();
        $sampleRows = [
            ['PRD-0001', 'Gearbox Assembly', 'Product', 'Nos', 'A', '2026-01-01', 'Initial release', 'RM-0001', 'Steel Rod 10mm', '2', 'Kg', '5'],
            ['PRD-0001', 'Gearbox Assembly', 'Product', 'Nos', 'A', '2026-01-01', 'Initial release', 'MAT-0002', 'Bearing 6202', '4', 'Nos', '0'],
        ];

        return response()->streamDownload(function () use ($columns, $sampleRows) {
            $out = fopen('php://output', 'w');
            fputcsv($out, $columns);
            foreach ($sampleRows as $row) {
                fputcsv($out, $row);
            }
            fclose($out);
        }, 'bom_sample_template.csv', ['Content-Type' => 'text/csv']);
    }

    public function export()
    {
        $columns = $this->bomImportExportColumns();
        $userId = auth()->id();

        return response()->streamDownload(function () use ($columns, $userId) {
            $out = fopen('php://output', 'w');
            fputcsv($out, $columns);

            BomHeader::where('user_id', $userId)
                ->orderBy('item_code')
                ->orderBy('revision')
                ->with('components')
                ->chunk(100, function ($boms) use ($out) {
                    foreach ($boms as $bom) {
                        $components = $bom->components->sortBy('item_seq');

                        if ($components->isEmpty()) {
                            fputcsv($out, [
                                $bom->item_code, $bom->item_name, $bom->item_type, $bom->uom,
                                $bom->revision, $bom->effective_date, $bom->remarks,
                                '', '', '', '', '',
                            ]);
                            continue;
                        }

                        foreach ($components as $c) {
                            fputcsv($out, [
                                $bom->item_code, $bom->item_name, $bom->item_type, $bom->uom,
                                $bom->revision, $bom->effective_date, $bom->remarks,
                                $c->component, $c->description, $c->quantity, $c->uom, $c->scrap_percent,
                            ]);
                        }
                    }
                });

            fclose($out);
        }, 'bom_export_' . now()->format('Y-m-d_His') . '.csv', ['Content-Type' => 'text/csv']);
    }

    // Bulk-create/update BOMs (header + materials) from an uploaded CSV.
    // $duplicateAction controls what happens when a (item_code, revision)
    // group matches an existing BOM: 'skip' (default), 'update' its
    // materials in place (Draft BOMs only — Active ones are immutable, same
    // rule as the manual editor), or 'create' a new BOM under an
    // auto-suffixed revision so it can't collide.
    public function import(Request $request)
    {
        $request->validate([
            'file' => 'required|file|mimes:csv,txt',
            'duplicate_action' => 'nullable|in:skip,update,create',
        ]);

        $duplicateAction = $request->input('duplicate_action', 'skip');
        $userId = auth()->id();
        $organizationId = auth()->user()->organization_id;

        $handle = fopen($request->file('file')->getRealPath(), 'r');
        $headerRow = fgetcsv($handle);

        if ($headerRow === false) {
            fclose($handle);
            return response()->json(['message' => 'The CSV file is empty.'], 422);
        }

        $columnMap = $this->bomImportColumnMap();
        $header = array_map(fn ($h) => strtolower(trim((string) $h)), $headerRow);

        $rows = [];
        $rowNumber = 1; // header row

        while (($raw = fgetcsv($handle)) !== false) {
            $rowNumber++;

            if (count(array_filter($raw, fn ($v) => trim((string) $v) !== '')) === 0) {
                continue; // blank line
            }

            $data = [];
            foreach ($header as $index => $key) {
                if (isset($columnMap[$key])) {
                    $data[$columnMap[$key]] = trim((string) ($raw[$index] ?? ''));
                }
            }

            $rows[] = ['row' => $rowNumber, 'data' => $data];
        }

        fclose($handle);

        if (empty($rows)) {
            return response()->json(['message' => 'The CSV file has no data rows.'], 422);
        }

        // Per-row structural validation
        $rowErrors = [];
        foreach ($rows as $r) {
            $errors = $this->validateBomImportRow($r['data']);
            if (!empty($errors)) {
                $rowErrors[$r['row']] = $errors;
            }
        }

        // Batch-check every referenced item code against the Item Master in one query
        $referencedCodes = collect($rows)->flatMap(fn ($r) => [
            $r['data']['parent_item_code'] ?? null,
            $r['data']['component_item_code'] ?? null,
        ])->filter()->unique()->values();

        $existingCodes = InventoryStock::where('user_id', $userId)
            ->whereIn('item_code', $referencedCodes)
            ->pluck('item_code')
            ->flip();

        foreach ($rows as $r) {
            $data = $r['data'];
            if (!empty($data['parent_item_code']) && !$existingCodes->has($data['parent_item_code'])) {
                $rowErrors[$r['row']][] = "Parent item '{$data['parent_item_code']}' was not found in the Item Master";
            }
            if (!empty($data['component_item_code']) && !$existingCodes->has($data['component_item_code'])) {
                $rowErrors[$r['row']][] = "Component item '{$data['component_item_code']}' was not found in the Item Master";
            }
        }

        // Group rows into one BOM per (item_code, revision) — a row with a
        // validation error fails its whole group, so a BOM is never
        // partially imported with silently-missing materials.
        $groups = [];
        foreach ($rows as $r) {
            $itemCode = $r['data']['parent_item_code'] ?? '';
            $revision = ($r['data']['revision'] ?? '') !== '' ? $r['data']['revision'] : 'A';
            $key = $itemCode . '||' . $revision;
            $groups[$key]['item_code'] = $itemCode;
            $groups[$key]['revision'] = $revision;
            $groups[$key]['rows'][] = $r;
        }

        $summary = [
            'total' => 0,
            'imported' => 0,
            'updated' => 0,
            'skipped' => 0,
            'failed' => 0,
            'errors' => [],
            'duplicates' => [],
        ];

        foreach ($groups as $group) {
            $summary['total']++;
            $groupRowNumbers = array_column($group['rows'], 'row');
            $itemCode = $group['item_code'];
            $revision = $group['revision'];
            $label = "{$itemCode} (rev {$revision})";

            $groupErrors = [];
            foreach ($groupRowNumbers as $rn) {
                foreach ($rowErrors[$rn] ?? [] as $msg) {
                    $groupErrors["Row {$rn}: {$msg}"] = true;
                }
            }

            if (!empty($groupErrors)) {
                $summary['failed']++;
                $summary['errors'][] = [
                    'row' => $groupRowNumbers[0],
                    'item_name' => $label,
                    'messages' => array_keys($groupErrors),
                ];
                continue;
            }

            $existing = BomHeader::where('organization_id', $organizationId)
                ->where('item_code', $itemCode)
                ->where('revision', $revision)
                ->first();

            try {
                if ($existing) {
                    if ($duplicateAction === 'update') {
                        if ($existing->status === 'Active') {
                            $summary['failed']++;
                            $summary['errors'][] = [
                                'row' => $groupRowNumbers[0],
                                'item_name' => $label,
                                'messages' => ["BOM {$label} is Active and cannot be edited directly. Create a new revision instead."],
                            ];
                            continue;
                        }

                        DB::transaction(function () use ($existing, $group) {
                            $first = $group['rows'][0]['data'];
                            $existing->update([
                                'item_name' => $first['parent_item_name'],
                                'item_type' => $first['parent_item_type'] ?: $existing->item_type,
                                'uom' => $first['parent_uom'] ?: $existing->uom,
                                'effective_date' => $first['effective_date'] ?: null,
                                'remarks' => $first['remarks'] ?: null,
                            ]);
                            BomComponent::where('bom_id', $existing->id)->delete();
                            $this->createBomComponents($existing->id, $group['rows']);
                        });

                        $summary['updated']++;
                        $summary['duplicates'][] = ['row' => $groupRowNumbers[0], 'item_name' => $label, 'action' => 'updated'];
                        continue;
                    }

                    if ($duplicateAction !== 'create') {
                        $summary['skipped']++;
                        $summary['duplicates'][] = ['row' => $groupRowNumbers[0], 'item_name' => $label, 'action' => 'skipped'];
                        continue;
                    }

                    // 'create': generate a fresh, non-colliding revision so it can't collide
                    $revision = $this->nextAvailableRevision($organizationId, $itemCode, $revision);
                    $label = "{$itemCode} (rev {$revision})";
                    $summary['duplicates'][] = ['row' => $groupRowNumbers[0], 'item_name' => $label, 'action' => 'created_new'];
                }

                DB::transaction(function () use ($group, $itemCode, $revision, $userId) {
                    $first = $group['rows'][0]['data'];

                    $bom = BomHeader::create([
                        'id' => Str::uuid()->toString(),
                        'user_id' => $userId,
                        'item_type' => $first['parent_item_type'] ?: '',
                        'item_code' => $itemCode,
                        'item_name' => $first['parent_item_name'],
                        'revision' => $revision,
                        'uom' => $first['parent_uom'] ?: null,
                        'effective_date' => $first['effective_date'] ?: null,
                        'remarks' => $first['remarks'] ?: null,
                        'bom_number' => $this->generateBomNumber(),
                        'status' => 'Draft',
                    ]);

                    $this->createBomComponents($bom->id, $group['rows']);
                });

                $summary['imported']++;
            } catch (\Exception $e) {
                $summary['failed']++;
                $summary['errors'][] = [
                    'row' => $groupRowNumbers[0],
                    'item_name' => $label,
                    'messages' => [$e->getMessage()],
                ];
            }
        }

        return response()->json($summary);
    }

    // ─────────────────────────────────────────────────────────
    // Enterprise 3-sheet import: Item Master + BOM Structure +
    // Operations & Routing, parsed client-side (SheetJS) and posted as
    // JSON. Unlike import() above, this creates the referenced items
    // itself and needs no "Item Code repeated on every row" flat format —
    // any code that appears as a Parent Code in the BOM Structure sheet
    // gets its own BomHeader, so multi-level structures (a component that
    // is itself a manufactured sub-assembly) fall out for free: the
    // existing tree UI already resolves a component code against
    // BomHeader.item_code to render it as an expandable sub-assembly.
    // ─────────────────────────────────────────────────────────

    public function importEnterprise(Request $request, \App\Services\ItemMasterImportService $importService)
    {
        $request->validate([
            'duplicate_action' => 'nullable|in:skip,update,create',
            'items' => 'nullable|array',
            'bom_structure' => 'nullable|array',
            'operations' => 'nullable|array',
        ]);

        $duplicateAction = $request->input('duplicate_action', 'skip');
        $userId = auth()->id();
        $organizationId = auth()->user()->organization_id;

        $itemSummary = $this->importEnterpriseItems(
            $request->input('items', []),
            $duplicateAction,
            $userId,
            $importService
        );

        // Valid item codes = anything now in this user's Item Master
        // (pre-existing or just created/updated above).
        $validCodes = InventoryStock::where('user_id', $userId)
            ->pluck('item_code')
            ->filter()
            ->unique()
            ->flip();
        $itemNameByCode = InventoryStock::where('user_id', $userId)
            ->pluck('item_name', 'item_code');
        $itemMasterByCode = InventoryStock::where('user_id', $userId)
            ->get()
            ->keyBy('item_code');

        [$structureByParent, $structureErrorsByParent] = $this->groupEnterpriseStructureRows(
            $request->input('bom_structure', []),
            $validCodes
        );
        [$operationsByParent, $operationErrorsByParent] = $this->groupEnterpriseOperationRows(
            $request->input('operations', []),
            $validCodes
        );

        $bomSummary = [
            'total' => 0,
            'imported' => 0,
            'updated' => 0,
            'skipped' => 0,
            'failed' => 0,
            'errors' => [],
            'duplicates' => [],
        ];

        $parentCodes = array_unique(array_merge(
            array_keys($structureByParent),
            array_keys($operationsByParent),
            array_keys($structureErrorsByParent),
            array_keys($operationErrorsByParent)
        ));

        foreach ($parentCodes as $itemCode) {
            $bomSummary['total']++;
            $revision = 'A';
            $label = $itemCode;

            $groupErrors = array_merge(
                $structureErrorsByParent[$itemCode] ?? [],
                $operationErrorsByParent[$itemCode] ?? []
            );
            if (!empty($groupErrors)) {
                $bomSummary['failed']++;
                $bomSummary['errors'][] = ['row' => 0, 'item_name' => $label, 'messages' => $groupErrors];
                continue;
            }

            $componentRows = $structureByParent[$itemCode] ?? [];
            $opRows = $operationsByParent[$itemCode] ?? [];

            $existing = BomHeader::where('organization_id', $organizationId)
                ->where('item_code', $itemCode)
                ->where('revision', $revision)
                ->first();

            try {
                if ($existing) {
                    if ($duplicateAction === 'update') {
                        if ($existing->status === 'Active') {
                            $bomSummary['failed']++;
                            $bomSummary['errors'][] = [
                                'row' => 0,
                                'item_name' => $label,
                                'messages' => ["BOM {$label} is Active and cannot be edited directly. Create a new revision instead."],
                            ];
                            continue;
                        }

                        DB::transaction(function () use ($existing, $componentRows, $opRows, $itemNameByCode) {
                            BomComponent::where('bom_id', $existing->id)->delete();
                            BomOperation::where('bom_id', $existing->id)->delete();
                            $this->createBomComponentsFromStructure($existing->id, $componentRows, $opRows, $itemNameByCode);
                            $this->createBomOperationsFromRows($existing->id, $opRows);
                        });

                        $bomSummary['updated']++;
                        $bomSummary['duplicates'][] = ['row' => 0, 'item_name' => $label, 'action' => 'updated'];
                        continue;
                    }

                    if ($duplicateAction !== 'create') {
                        $bomSummary['skipped']++;
                        $bomSummary['duplicates'][] = ['row' => 0, 'item_name' => $label, 'action' => 'skipped'];
                        continue;
                    }

                    $revision = $this->nextAvailableRevision($organizationId, $itemCode, $revision);
                    $label = "{$itemCode} (rev {$revision})";
                    $bomSummary['duplicates'][] = ['row' => 0, 'item_name' => $label, 'action' => 'created_new'];
                }

                $masterItem = $itemMasterByCode->get($itemCode);

                DB::transaction(function () use ($itemCode, $revision, $userId, $masterItem, $componentRows, $opRows, $itemNameByCode) {
                    $bom = BomHeader::create([
                        'id' => Str::uuid()->toString(),
                        'user_id' => $userId,
                        'item_type' => $masterItem->item_type ?? '',
                        'item_code' => $itemCode,
                        'item_name' => $masterItem->item_name ?? $itemCode,
                        'revision' => $revision,
                        'uom' => $masterItem->uom ?? null,
                        'bom_number' => $this->generateBomNumber(),
                        'status' => 'Draft',
                    ]);

                    $this->createBomComponentsFromStructure($bom->id, $componentRows, $opRows, $itemNameByCode);
                    $this->createBomOperationsFromRows($bom->id, $opRows);
                });

                $bomSummary['imported']++;
            } catch (\Exception $e) {
                $bomSummary['failed']++;
                $bomSummary['errors'][] = ['row' => 0, 'item_name' => $label, 'messages' => [$e->getMessage()]];
            }
        }

        return response()->json(['items' => $itemSummary, 'boms' => $bomSummary]);
    }

    private function importEnterpriseItems(array $rows, string $duplicateAction, $userId, \App\Services\ItemMasterImportService $importService): array
    {
        $summary = [
            'total' => 0,
            'imported' => 0,
            'updated' => 0,
            'skipped' => 0,
            'failed' => 0,
            'errors' => [],
            'duplicates' => [],
        ];

        $locationsByName = \App\Models\Location::pluck('id', 'location_name')
            ->mapWithKeys(fn ($id, $name) => [strtolower(trim((string) $name)) => $id]);

        foreach ($rows as $index => $raw) {
            $rowNumber = $index + 2; // header row + 1-index

            if (count(array_filter($raw, fn ($v) => trim((string) $v) !== '')) === 0) {
                continue; // blank row
            }

            $summary['total']++;

            $procurementType = strtolower(trim((string) ($raw['procurement_type'] ?? '')));
            $data = [
                'item_code' => trim((string) ($raw['item_code'] ?? '')),
                'item_name' => trim((string) ($raw['item_name'] ?? '')),
                'item_type' => trim((string) ($raw['item_type'] ?? '')),
                'uom' => trim((string) ($raw['uom'] ?? '')),
                'categories' => trim((string) ($raw['category'] ?? '')),
                'usability_make' => $procurementType === 'manufactured' ? 'true' : '',
                'usability_buy' => $procurementType === 'purchased' ? 'true' : '',
            ];

            $itemLabel = $data['item_name'] ?: ($data['item_code'] ?: "Row {$rowNumber}");
            $errors = $importService->validateRow($data);

            if (!empty($errors)) {
                $summary['failed']++;
                $summary['errors'][] = ['row' => $rowNumber, 'item_name' => $itemLabel, 'messages' => $errors];
                continue;
            }

            $existing = null;
            if ($data['item_code'] !== '') {
                $existing = InventoryStock::where('user_id', $userId)->where('item_code', $data['item_code'])->first();
            }
            if (!$existing && $data['item_name'] !== '') {
                $existing = InventoryStock::where('user_id', $userId)
                    ->whereRaw('LOWER(item_name) = ?', [strtolower($data['item_name'])])
                    ->first();
            }

            try {
                if ($existing) {
                    if ($duplicateAction === 'update') {
                        $importService->applyRow($existing, $data, $locationsByName, $userId, false);
                        $existing->save();
                        $summary['updated']++;
                        $summary['duplicates'][] = ['row' => $rowNumber, 'item_name' => $itemLabel, 'action' => 'updated'];
                        continue;
                    }

                    if ($duplicateAction !== 'create') {
                        $summary['skipped']++;
                        $summary['duplicates'][] = ['row' => $rowNumber, 'item_name' => $itemLabel, 'action' => 'skipped'];
                        continue;
                    }

                    $data['item_code'] = null;
                    $summary['duplicates'][] = ['row' => $rowNumber, 'item_name' => $itemLabel, 'action' => 'created_new'];
                }

                $item = new InventoryStock();
                $importService->applyRow($item, $data, $locationsByName, $userId, true);
                $item->save();
                $summary['imported']++;
            } catch (\Exception $e) {
                $summary['failed']++;
                $summary['errors'][] = ['row' => $rowNumber, 'item_name' => $itemLabel, 'messages' => [$e->getMessage()]];
            }
        }

        return $summary;
    }

    // Groups + validates BOM Structure rows by Parent Code. Returns
    // [rowsByParent, errorsByParent] — a parent with any invalid row fails
    // as a whole group, same "no silently-partial BOM" rule as import().
    private function groupEnterpriseStructureRows(array $rows, $validCodes): array
    {
        $byParent = [];
        $errorsByParent = [];

        foreach ($rows as $index => $row) {
            $rowNumber = $index + 2;
            $parent = trim((string) ($row['parent_code'] ?? ''));
            $component = trim((string) ($row['component_code'] ?? ''));
            $quantity = $row['quantity'] ?? '';

            $errors = [];
            if ($parent === '' && $component === '') {
                // Both blank but the row still has other data (qty/uom/etc)
                // — almost always a stray leftover row rather than a
                // genuinely missing pair, so say so instead of just
                // repeating "required" twice.
                $hasOtherData = $quantity !== ''
                    || trim((string) ($row['uom'] ?? '')) !== ''
                    || trim((string) ($row['operation'] ?? '')) !== '';
                $errors[] = $hasOtherData
                    ? 'Parent Code and Component Code are both blank, but this row has other data (quantity/UOM/etc) — looks like a stray/incomplete row. Delete it if it is not needed, or fill in both codes.'
                    : 'Parent Code and Component Code are required';
            } else {
                if ($parent === '') {
                    $errors[] = 'Parent Code is required';
                }
                if ($component === '') {
                    $errors[] = 'Component Code is required';
                }
            }
            if ($parent !== '' && $parent === $component) {
                $errors[] = "'{$parent}' cannot be a component of itself";
            }
            if ($parent !== '' && !$validCodes->has($parent)) {
                $errors[] = "Parent item '{$parent}' was not found in the Item Master";
            }
            if ($component !== '' && !$validCodes->has($component)) {
                $errors[] = "Component item '{$component}' was not found in the Item Master";
            }
            if ($quantity === '' || !is_numeric($quantity) || (float) $quantity <= 0) {
                $errors[] = 'Quantity must be a number greater than zero';
            }

            $key = $parent !== '' ? $parent : "Row {$rowNumber}";
            if (!empty($errors)) {
                $errorsByParent[$key][] = "Row {$rowNumber}: " . implode('; ', $errors);
                continue;
            }

            $byParent[$parent][] = $row;
        }

        return [$byParent, $errorsByParent];
    }

    // Groups + validates Operations & Routing rows by Parent Code.
    private function groupEnterpriseOperationRows(array $rows, $validCodes): array
    {
        $byParent = [];
        $errorsByParent = [];

        foreach ($rows as $index => $row) {
            $rowNumber = $index + 2;
            $parent = trim((string) ($row['parent_code'] ?? ''));

            $errors = [];
            if ($parent === '') {
                $errors[] = 'Parent Code is required';
            } elseif (!$validCodes->has($parent)) {
                $errors[] = "Parent item '{$parent}' was not found in the Item Master";
            }
            if (($row['setup_time'] ?? '') !== '' && !is_numeric($row['setup_time'])) {
                $errors[] = 'Setup Time must be a number';
            }
            if (($row['cycle_time'] ?? '') !== '' && !is_numeric($row['cycle_time'])) {
                $errors[] = 'Cycle Time must be a number';
            }

            $key = $parent !== '' ? $parent : "Row {$rowNumber}";
            if (!empty($errors)) {
                $errorsByParent[$key][] = "Row {$rowNumber}: " . implode('; ', $errors);
                continue;
            }

            $byParent[$parent][] = $row;
        }

        return [$byParent, $errorsByParent];
    }

    // Mirrors createBomComponents() but sources fields from BOM Structure
    // sheet rows: description comes from the Item Master (single source of
    // truth) rather than a sheet column, and operation_seq is soft-resolved
    // from the matching Operations-sheet row for this parent (by operation
    // name) so a component shows up under the right routing step.
    private function createBomComponentsFromStructure(string $bomId, array $componentRows, array $opRows, $itemNameByCode): void
    {
        $opSeqByName = [];
        foreach ($opRows as $index => $op) {
            $name = strtolower(trim((string) ($op['operation'] ?? '')));
            if ($name === '' || isset($opSeqByName[$name])) {
                continue;
            }
            $opSeqByName[$name] = (($op['operation_seq'] ?? '') !== '') ? (int) $op['operation_seq'] : ($index + 1) * 10;
        }

        foreach ($componentRows as $index => $row) {
            $quantity = (float) $row['quantity'];
            $scrapPercent = ($row['scrap_percent'] ?? '') !== '' ? (float) $row['scrap_percent'] : 0;
            $productionQty = 1;
            $componentCode = trim((string) $row['component_code']);
            $opName = strtolower(trim((string) ($row['operation'] ?? '')));
            $operationSeq = $opName !== '' ? ($opSeqByName[$opName] ?? 0) : 0;

            BomComponent::create([
                'id' => Str::uuid()->toString(),
                'user_id' => auth()->id(),
                'bom_id' => $bomId,
                'item_seq' => ($index + 1) * 10,
                'operation_seq' => $operationSeq,
                'component' => $componentCode,
                'description' => $itemNameByCode[$componentCode] ?? $componentCode,
                'quantity' => $quantity,
                'uom' => $row['uom'] ?: '',
                'basis' => 'Standard',
                'type' => '',
                'status' => 'Active',
                'planning_percent' => 100,
                'yield_percent' => 100,
                'scrap_percent' => $scrapPercent,
                'include_in_cost_rollup' => 0,
                'unit_cost' => 0,
                'total_cost' => 0,
                'production_qty' => $productionQty,
                'total_quantity' => $quantity * $productionQty * (1 + $scrapPercent / 100),
            ]);
        }
    }

    // Mirrors BomOperationController's row shape. "Resource/Machine" and
    // "Labor Time" columns from the sheet are intentionally not
    // persisted here: machine/resource assignment is a Job/Shop-Floor
    // concern (see resources/js/components/bom/types.ts), and there's no
    // labor-*time* column on bom_operations (only labor_cost, a currency
    // field), so neither has a schema home yet.
    private function createBomOperationsFromRows(string $bomId, array $opRows): void
    {
        foreach ($opRows as $index => $row) {
            $seq = (($row['operation_seq'] ?? '') !== '') ? (int) $row['operation_seq'] : ($index + 1) * 10;
            $operationName = trim((string) ($row['operation'] ?? ''));

            BomOperation::create([
                'id' => Str::uuid()->toString(),
                'user_id' => auth()->id(),
                'bom_id' => $bomId,
                'operation_seq' => $seq,
                'operation_code' => $operationName,
                'description' => $operationName,
                'department' => $row['department'] ?: null,
                'work_center' => $row['work_center'] ?: null,
                'setup_time' => ($row['setup_time'] ?? '') !== '' ? (float) $row['setup_time'] : 0,
                'run_time' => ($row['cycle_time'] ?? '') !== '' ? (float) $row['cycle_time'] : 0,
                'qc_required' => filter_var($row['qc_required'] ?? false, FILTER_VALIDATE_BOOLEAN),
            ]);
        }
    }

    private function validateBomImportRow(array $data): array
    {
        $errors = [];

        if (empty($data['parent_item_code'])) {
            $errors[] = 'Item Code is required';
        }
        if (empty($data['parent_item_name'])) {
            $errors[] = 'Item Name is required';
        }
        if (empty($data['component_item_code'])) {
            $errors[] = 'Component Item Code is required';
        }

        if (!isset($data['component_quantity']) || $data['component_quantity'] === '') {
            $errors[] = 'Component Quantity is required';
        } elseif (!is_numeric($data['component_quantity'])) {
            $errors[] = 'Component Quantity must be a number';
        } elseif ((float) $data['component_quantity'] <= 0) {
            $errors[] = 'Component Quantity must be greater than zero';
        }

        if (($data['scrap_percent'] ?? '') !== '' && !is_numeric($data['scrap_percent'])) {
            $errors[] = 'Scrap % must be a number';
        }

        if (!empty($data['effective_date']) && strtotime($data['effective_date']) === false) {
            $errors[] = 'Effective Date is not a valid date';
        }

        return $errors;
    }

    // Mirrors BomComponentController::storeMany()'s defaulting so imported
    // components behave the same as ones added through the Materials editor.
    private function createBomComponents(string $bomId, array $groupRows): void
    {
        foreach ($groupRows as $index => $r) {
            $data = $r['data'];
            $quantity = (float) $data['component_quantity'];
            $scrapPercent = ($data['scrap_percent'] ?? '') !== '' ? (float) $data['scrap_percent'] : 0;
            $productionQty = 1;

            BomComponent::create([
                'id' => Str::uuid()->toString(),
                'user_id' => auth()->id(),
                'bom_id' => $bomId,
                'item_seq' => ($index + 1) * 10,
                'operation_seq' => 0,
                'component' => $data['component_item_code'],
                'description' => $data['component_description'] ?: '',
                'quantity' => $quantity,
                'uom' => $data['component_uom'] ?: '',
                'basis' => 'Standard',
                'type' => '',
                'status' => 'Active',
                'planning_percent' => 100,
                'yield_percent' => 100,
                'scrap_percent' => $scrapPercent,
                'include_in_cost_rollup' => 0,
                'unit_cost' => 0,
                'total_cost' => 0,
                'production_qty' => $productionQty,
                'total_quantity' => $quantity * $productionQty * (1 + $scrapPercent / 100),
            ]);
        }
    }

    private function nextAvailableRevision(?string $organizationId, string $itemCode, string $baseRevision): string
    {
        $candidate = $baseRevision;
        $suffix = 2;
        while (BomHeader::where('organization_id', $organizationId)->where('item_code', $itemCode)->where('revision', $candidate)->exists()) {
            $candidate = "{$baseRevision}-{$suffix}";
            $suffix++;
        }
        return $candidate;
    }

    public function getByItemCode(Request $request)
{
    try {
        $itemCode = $request->query('item_code');

        if (!$itemCode) {
            return response()->json(['data' => []]);
        }

        $userId = auth()->id();

        if (!$userId) {
            return response()->json(['data' => []]);
        }

        $data = BomHeader::where('user_id', $userId)
            ->where('item_code', $itemCode)
            ->latest('revision_number')
            ->get();

        return response()->json(['data' => $data]);

    } catch (\Throwable $e) {
        Log::error($e->getMessage());

        return response()->json([
            'data' => [],
            'error' => $e->getMessage()
        ], 500);
    }
}
}
