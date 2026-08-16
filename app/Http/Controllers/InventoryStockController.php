<?php

namespace App\Http\Controllers;

use App\Models\InventoryStock;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Illuminate\Support\Facades\Log;
use Carbon\Carbon;
use Illuminate\Support\Facades\Auth;
use App\Models\BomHeader;
use App\Models\BomComponent;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class InventoryStockController extends Controller
{


    public function __construct()
    {
        $this->middleware('web');
    }
   public function index(Request $request)
{
    $query = InventoryStock::where('user_id', auth()->id());

    // ✅ FIX: proper grouped search
    if ($request->has('search')) {
        $search = $request->query('search');

        $query->where(function ($q) use ($search) {
            $q->where('item_name', 'like', "%{$search}%")
              ->orWhere('item_code', 'like', "%{$search}%");
        });
    }

    // Item codes with at least one generated variant, so the item form
    // knows to show the variant table instead of the "set up variants"
    // prompt without a per-row round trip.
    $parentCodesWithVariants = InventoryStock::where('user_id', auth()->id())
        ->whereNotNull('parent_item_code')
        ->pluck('parent_item_code')
        ->unique();

    $items = $query->get()->map(function ($item) use ($parentCodesWithVariants) {

        $quantityOnHand = (float) ($item->quantity_on_hand ?? 0);
        $allocated = (float) ($item->allocated_quantity ?? 0);
        $committed = (float) ($item->committed_quantity ?? 0);

        $unitCost = (float) ($item->unit_cost ?? 0);
        $sellingPrice = (float) ($item->selling_price ?? 0);

        // ✅ FIX: ALWAYS compute fresh (do NOT trust DB field)
        $availableQuantity = $quantityOnHand - $allocated;

        $expectedQuantity = (float) ($item->expected_quantity ?? 0);
        $potential = $availableQuantity + $expectedQuantity;

        return [
            'id' => $item->id,
            // missing
'location_id' => $item->location_id,
            'itemCode' => $item->item_code,
            'itemName' => $item->item_name,
            'sku' => $item->sku,
            'item_type' => $item->item_type ?? 'Product',
            'itemMode' => $item->item_mode,
            'parentItemCode' => $item->parent_item_code,
            'variantName' => $item->variant_name,
            'hasVariants' => $parentCodesWithVariants->contains($item->item_code),

            'uom' => $item->uom ?? '',
            'defaultSupplier' => $item->default_supplier ?? '-',
            'open_po' => (float) ($item->open_po ?? 0),
            'expected_from_jobs' => (float) ($item->expected_from_jobs ?? 0),

            'unit_cost' => $unitCost,
            'defaultSalesPrice' => $sellingPrice,
            'sellingPrice' => $sellingPrice,

            'quantityOnHand' => $quantityOnHand,
            'allocatedQuantity' => $allocated,
            'committedQuantity' => $committed,

            'availableQuantity' => $availableQuantity,
            'expectedQuantity' => $expectedQuantity,
            'potentialQuantity' => $potential,

            'reorderPoint' => (float) ($item->reorder_point ?? 0),
            'safety_stock' => (float) ($item->safety_stock ?? 0),
            'lead_time_days' => (int) ($item->lead_time_days ?? 0),

            // ✅ SAFE BOOLEAN OUTPUT
            'usabilityMake' => (bool) $item->usability_make,
            'usabilityBuy' => (bool) $item->usability_buy,
            'usabilitySell' => (bool) $item->usability_sell,

            'location' => $item->location ?? '-',
            'grnRequired' => (bool) $item->grn_required,
            'locationTracking' => (bool) $item->location_tracking,

            'hsnCode' => $item->hsn_code,
            'taxRate' => (float) ($item->tax_rate ?? 0),
            'barcode' => $item->barcode ?? '',

            'lastTransactionDate' => $item->last_transaction_date,
            'description' => $item->description ?? '',
            'categories' => $item->categories ?? '',
        ];
    });

    return response()->json([
        'items' => $items,
    ]);
}
    // Get single inventory item
    public function show($id)
    {
        $item = InventoryStock::where('user_id', auth()->id())
        ->findOrFail($id);

        return response()->json($item, 200);
    }

    // Create inventory item
  public function store(Request $request)
{
    try {

        $data = $this->validateData($request);

        // Defaults
        $data['item_type'] = $data['item_type'] ?? 'Product';
        $data['sku'] = $data['sku'] ?? null;
        $data['location'] = $data['location'] ?? '-';

        $data['selling_price'] = (float) ($data['selling_price'] ?? 0);
        $data['unit_cost'] = (float) ($data['unit_cost'] ?? 0);
        $data['tax_rate'] = (float) ($data['tax_rate'] ?? 0);

        $data['quantity_on_hand'] = (float) ($data['quantity_on_hand'] ?? 0);
        $data['allocated_quantity'] = (float) ($data['allocated_quantity'] ?? 0);
        $data['committed_quantity'] = (float) ($data['committed_quantity'] ?? 0);
        $data['available_quantity'] = $data['quantity_on_hand'] - $data['allocated_quantity'];
        $data['open_po'] = (float) ($data['open_po'] ?? 0);

        // ✅ STOCK RECEIPT
$data['uom'] = $data['uom'] ?? 'Nos';


        $data['user_id'] = auth()->id();

        // ✅ AUTO ITEM CODE
        if (empty($data['item_code'])) {
            $data['item_code'] = $this->generateItemCode($data['item_type']);
        }

        // ✅ AUTO SKU — mandatory for every item; generated whenever the
        // request didn't supply one (the "Auto Generate" choice on the
        // item creation screen sends none), so every item ends up with a
        // unique sku regardless of what the caller sent.
        if (empty($data['sku'])) {
            $data['sku'] = $this->generateSku();
        }

        // ✅ AUTO BARCODE
if (empty($data['barcode'])) {
    $data['barcode'] = $this->generateBarcode();
}

// ✅ Resolve location name from ID
if (!empty($data['location_id'])) {
    $location = \App\Models\Location::find($data['location_id']);

    if ($location) {
        $data['location'] = $location->location_name; // store name
    }
}

        // ✅ BOOLEAN FIX
        foreach ([
            'auto_reorder',
            'grn_required',
            'usability_make',
            'usability_buy',
            'usability_sell',
            'location_tracking',
        ] as $field) {
            $data[$field] = filter_var($request->input($field), FILTER_VALIDATE_BOOLEAN);
        }


        $item = InventoryStock::create($data);

        return response()->json($item, 201);

    } catch (ValidationException $e) {
        return response()->json([
            'message' => 'Validation Failed',
            'errors' => $e->errors()
        ], 422);

    } catch (\Exception $e) {
        return response()->json([
            'message' => 'Server Error',
            'error' => $e->getMessage()
        ], 500);
    }
}
    // Update inventory item
     public function update(Request $request, $id)
{
    $item = InventoryStock::where('user_id', auth()->id())
    ->findOrFail($id);

    try {

        $data = $this->validateData($request, $id);

        // fallback values
        foreach ([
            'quantity_on_hand',
            'allocated_quantity',
            'open_po',
            'committed_quantity',
            'unit_cost',
            'selling_price',

        ] as $field) {
            $data[$field] = isset($data[$field])
                ? (float) $data[$field]
                : (float) $item->$field;
        }

        $data['uom'] =
    $data['uom'] ?? $item->uom;


        $data['unit_cost'] = isset($data['unit_cost'])
    ? (float) $data['unit_cost']
    : (float) $item->unit_cost;

        // recalc
        $data['available_quantity'] =
            $data['quantity_on_hand']
            - $data['allocated_quantity']
            ;

        // booleans
        foreach ([
            'auto_reorder',
            'grn_required',
            'usability_make',
            'usability_buy',
            'usability_sell',
            'location_tracking',
        ] as $field) {
            $data[$field] = filter_var(
                $request->input($field),
                FILTER_VALIDATE_BOOLEAN
            );
        }

        if ($request->filled('last_transaction_date')) {
    $data['last_transaction_date'] = Carbon::parse($request->input('last_transaction_date'))
        ->timezone('Asia/Kolkata')
        ->format('Y-m-d H:i:s');
}

if (empty($item->barcode)) {
    $data['barcode'] = $this->generateBarcode();
}

// ✅ Resolve location name from ID
if (!empty($data['location_id'])) {
    $location = \App\Models\Location::find($data['location_id']);

    if ($location) {
        $data['location'] = $location->location_name; // store name
    }
}

        $item->update($data);

        return response()->json($item, 200);

    } catch (ValidationException $e) {
        return response()->json([
            'message' => 'Validation Failed',
            'errors' => $e->errors()
        ], 422);

    } catch (\Exception $e) {
        return response()->json([
            'message' => 'Update failed',
            'error' => $e->getMessage()
        ], 500);
    }
}
    // Narrow update by item_code — used by allocation-sync jobs that only
    // ever need to correct allocated_quantity, without touching every other
    // field the way the full update() endpoint does.
    public function updateByCode(Request $request, $code)
    {
        $item = InventoryStock::where('user_id', auth()->id())
            ->where('item_code', $code)
            ->firstOrFail();

        $data = $request->validate([
            'allocated_quantity' => 'required|numeric|min:0',
        ]);

        $item->allocated_quantity = (float) $data['allocated_quantity'];
        $item->available_quantity = (float) $item->quantity_on_hand - $item->allocated_quantity;
        $item->save();

        return response()->json($item, 200);
    }

    // Narrow update — flips only item_mode (used by the Batch Tracking
    // onboarding flow), without touching any other field the way the full
    // update() endpoint does.
    public function enableBatchTracking($id)
    {
        $item = InventoryStock::where('user_id', auth()->id())->findOrFail($id);
        $item->item_mode = 'batch';
        $item->save();

        return response()->json($item, 200);
    }

    // Every generated variant of this item — each is a full, standalone
    // inventory_stock row (see generateVariants()), linked back here only
    // by parent_item_code.
    public function variants($id)
    {
        $parent = InventoryStock::where('user_id', auth()->id())->findOrFail($id);

        $variants = InventoryStock::where('user_id', auth()->id())
            ->where('parent_item_code', $parent->item_code)
            ->orderBy('variant_name')
            ->get();

        return response()->json(['data' => $variants]);
    }

    // Creates one full inventory_stock row per combination of the given
    // variant options (cartesian product) — e.g. Color:[Red,Blue] x
    // Size:[S,M] -> 4 rows — each sharing the parent's item details but
    // with its own item_code/SKU and its own stock, so it behaves exactly
    // like any other item everywhere else (BOMs, POs, batches, etc.).
    // Refuses to run again once variants exist — delete them first to
    // regenerate with different options.
    public function generateVariants(Request $request, $id)
    {
        $parent = InventoryStock::where('user_id', auth()->id())->findOrFail($id);

        $data = $request->validate([
            'options' => 'required|array|min:1',
            'options.*.name' => 'required|string|max:50',
            'options.*.values' => 'required|array|min:1',
            'options.*.values.*' => 'required|string|max:50',
        ]);

        $alreadyHasVariants = InventoryStock::where('user_id', auth()->id())
            ->where('parent_item_code', $parent->item_code)
            ->exists();

        if ($alreadyHasVariants) {
            return response()->json([
                'message' => 'Variants already exist for this item — delete them first to regenerate.',
            ], 422);
        }

        $combinations = [[]];
        foreach ($data['options'] as $option) {
            $next = [];
            foreach ($combinations as $combo) {
                foreach ($option['values'] as $value) {
                    $next[] = [...$combo, trim($value)];
                }
            }
            $combinations = $next;
        }

        $optionNames = array_map(fn ($o) => trim($o['name']), $data['options']);
        $created = [];

        DB::beginTransaction();
        try {
            foreach ($combinations as $combo) {
                $variantLabel = implode(' / ', $combo);

                $variant = new InventoryStock();
                $variant->user_id = auth()->id();
                $variant->parent_item_code = $parent->item_code;
                $variant->item_code = $this->generateVariantItemCode($parent->item_code, $combo);
                $variant->item_name = trim($parent->item_name . ' - ' . $variantLabel, ' -');
                $variant->variant_name = $variantLabel;
                $variant->variant_attributes = array_combine($optionNames, $combo);
                $variant->item_type = $parent->item_type;
                $variant->uom = $parent->uom;
                $variant->unit_cost = $parent->unit_cost;
                $variant->selling_price = $parent->selling_price;
                $variant->hsn_code = $parent->hsn_code;
                $variant->tax_rate = $parent->tax_rate;
                $variant->location = $parent->location;
                $variant->location_id = $parent->location_id;
                $variant->default_supplier = $parent->default_supplier;
                $variant->reorder_point = $parent->reorder_point;
                $variant->safety_stock = $parent->safety_stock;
                $variant->lead_time_days = $parent->lead_time_days;
                $variant->quantity_on_hand = 0;
                $variant->allocated_quantity = 0;
                $variant->available_quantity = 0;
                $variant->barcode = $this->generateBarcode();
                $variant->save();

                $created[] = $variant;
            }

            // Reuses the existing item_mode='variant' guard that already
            // disables Batch tracking for it (ItemBatchController::validateLine).
            $parent->item_mode = 'variant';
            $parent->save();

            DB::commit();
        } catch (\Exception $e) {
            DB::rollBack();

            return response()->json([
                'message' => 'Failed to generate variants',
                'error' => $e->getMessage(),
            ], 500);
        }

        return response()->json([
            'message' => count($created) . ' variant(s) created',
            'data' => $created,
        ], 201);
    }

    // Removes every generated variant of this item and clears its
    // item_mode back to unset — the counterpart to generateVariants(),
    // used when "Does this item have variants?" is unchecked again.
    public function deleteVariants($id)
    {
        $parent = InventoryStock::where('user_id', auth()->id())->findOrFail($id);

        InventoryStock::where('user_id', auth()->id())
            ->where('parent_item_code', $parent->item_code)
            ->delete();

        if ($parent->item_mode === 'variant') {
            $parent->item_mode = null;
            $parent->save();
        }

        return response()->json(['message' => 'Variants deleted']);
    }

    private function generateVariantItemCode(string $parentCode, array $combo): string
    {
        $suffix = implode('-', array_map(function ($value) {
            return strtoupper(preg_replace('/[^A-Za-z0-9]/', '', substr($value, 0, 3)));
        }, $combo));

        $base = $parentCode . '-' . $suffix;
        $code = $base;
        $i = 2;
        while (InventoryStock::where('item_code', $code)->exists()) {
            $code = $base . '-' . $i;
            $i++;
        }

        return $code;
    }

    // Delete inventory item
   public function destroy($id)
{
    DB::beginTransaction();

    try {

        $stock = InventoryStock::where('user_id', auth()->id())
            ->findOrFail($id);

        $itemCode = $stock->item_code;

        // get BOMs
        $boms = BomHeader::where('user_id', auth()->id())
            ->where('item_code', $itemCode)
            ->get();

        foreach ($boms as $bom) {

            // delete components first
            BomComponent::where('user_id', auth()->id())
                ->where('bom_id', $bom->id)
                ->delete();

            // delete header
            $bom->delete();
        }

        // delete stock
        $stock->delete();

        DB::commit();

        return response()->json([
            'message' => 'Stock + BOM + Components deleted successfully'
        ]);

    } catch (\Exception $e) {

        DB::rollBack();

        return response()->json([
            'message' => 'Delete failed',
            'error' => $e->getMessage()
        ], 500);
    }
}

    // Column headers used by both the export and the sample template, so the
    // two always stay in lockstep (what you export is what you can re-import).
    private function importExportColumns(): array
    {
        return [
            'Item Code', 'Item Name', 'SKU', 'Description', 'Item Type', 'UOM',
            'Quantity On Hand', 'Unit Cost', 'Selling Price', 'Reorder Point',
            'Lead Time Days', 'Safety Stock', 'HSN Code', 'Tax Rate', 'Location',
            'Barcode', 'Default Supplier', 'Categories', 'GRN Required',
            'Usability Make', 'Usability Buy', 'Usability Sell',
        ];
    }

    private function importColumnMap(): array
    {
        return [
            'item code' => 'item_code',
            'item name' => 'item_name',
            'sku' => 'sku',
            'description' => 'description',
            'item type' => 'item_type',
            'uom' => 'uom',
            'quantity on hand' => 'quantity_on_hand',
            'unit cost' => 'unit_cost',
            'selling price' => 'selling_price',
            'reorder point' => 'reorder_point',
            'lead time days' => 'lead_time_days',
            'safety stock' => 'safety_stock',
            'hsn code' => 'hsn_code',
            'tax rate' => 'tax_rate',
            'location' => 'location',
            'barcode' => 'barcode',
            'default supplier' => 'default_supplier',
            'categories' => 'categories',
            'grn required' => 'grn_required',
            'usability make' => 'usability_make',
            'usability buy' => 'usability_buy',
            'usability sell' => 'usability_sell',
        ];
    }

    // Downloadable CSV showing the exact columns/format the importer expects.
    // One sample row per item type (Raw Material, Manufacturing Component,
    // Product) so the customer can see how each is meant to be filled in.
    public function sampleTemplate()
    {
        $columns = $this->importExportColumns();
        $sampleRows = [
            // Raw Material (RM): bought from a supplier, received via GRN.
            [
                'RM-0001', 'Steel Rod 10mm', 'SKU-1001', 'High tensile steel rod, 10mm diameter',
                'Raw Material (RM)', 'Kg', '100', '250.50', '0', '20', '7', '10', '7308', '18',
                'Main Warehouse', '', 'Acme Steels', 'Raw Materials', 'TRUE', 'FALSE', 'TRUE', 'FALSE',
            ],
            // Manufacturing Component (MC): built in-house from raw materials, consumed in a BOM.
            [
                'MC-0001', 'Welded Frame Assembly', 'SKU-2001', 'Sub-assembly frame welded from steel rods, used in final product assembly',
                'Manufacturing Component (MC)', 'Nos', '40', '850.00', '0', '10', '3', '5', '7326', '18',
                'Main Warehouse', '', '', 'Sub-Assemblies', 'FALSE', 'TRUE', 'FALSE', 'FALSE',
            ],
            // Product: finished good sold to customers.
            [
                'PRD-0001', 'Office Chair - Model X', 'SKU-3001', 'Ergonomic office chair, finished good ready for sale',
                'Product', 'Nos', '25', '1800.00', '3499.00', '5', '5', '3', '9401', '18',
                'Finished Goods Store', '', '', 'Finished Goods', 'FALSE', 'TRUE', 'FALSE', 'TRUE',
            ],
        ];

        return response()->streamDownload(function () use ($columns, $sampleRows) {
            $out = fopen('php://output', 'w');
            fputcsv($out, $columns);
            foreach ($sampleRows as $row) {
                fputcsv($out, $row);
            }
            fclose($out);
        }, 'item_master_sample_template.csv', ['Content-Type' => 'text/csv']);
    }

    // Export every item belonging to the current user to CSV.
    public function export()
    {
        $columns = $this->importExportColumns();
        $userId = auth()->id();

        return response()->streamDownload(function () use ($columns, $userId) {
            $out = fopen('php://output', 'w');
            fputcsv($out, $columns);

            InventoryStock::where('user_id', $userId)
                ->orderBy('item_name')
                ->chunk(200, function ($chunk) use ($out) {
                    foreach ($chunk as $item) {
                        $categories = $item->categories;
                        if (is_array($categories)) {
                            $categories = implode(', ', $categories);
                        }

                        fputcsv($out, [
                            $item->item_code,
                            $item->item_name,
                            $item->sku,
                            $item->description,
                            $item->item_type,
                            $item->uom,
                            $item->quantity_on_hand,
                            $item->unit_cost,
                            $item->selling_price,
                            $item->reorder_point,
                            $item->lead_time_days,
                            $item->safety_stock,
                            $item->hsn_code,
                            $item->tax_rate,
                            $item->location,
                            $item->barcode,
                            $item->default_supplier,
                            $categories,
                            $item->grn_required ? 'TRUE' : 'FALSE',
                            $item->usability_make ? 'TRUE' : 'FALSE',
                            $item->usability_buy ? 'TRUE' : 'FALSE',
                            $item->usability_sell ? 'TRUE' : 'FALSE',
                        ]);
                    }
                });

            fclose($out);
        }, 'item_master_export_' . now()->format('Y-m-d_His') . '.csv', ['Content-Type' => 'text/csv']);
    }

    // Bulk-create/update items from an uploaded CSV. $duplicateAction controls
    // what happens when a row matches an existing item by item_code or
    // item_name: 'skip' (default), 'update' the existing record, or 'create'
    // a brand new item alongside it (with a fresh auto-generated item_code).
    public function import(Request $request, \App\Services\ItemMasterImportService $importService)
    {
        $request->validate([
            'file' => 'required|file|mimes:csv,txt',
            'duplicate_action' => 'nullable|in:skip,update,create',
        ]);

        $duplicateAction = $request->input('duplicate_action', 'skip');
        $userId = auth()->id();

        $handle = fopen($request->file('file')->getRealPath(), 'r');
        $headerRow = fgetcsv($handle);

        if ($headerRow === false) {
            fclose($handle);
            return response()->json(['message' => 'The CSV file is empty.'], 422);
        }

        $columnMap = $this->importColumnMap();
        // Excel commonly prepends a UTF-8 BOM when saving a CSV, which
        // otherwise silently breaks matching the first column's header
        // and fails every row.
        $header = array_map(fn ($h) => strtolower(trim(preg_replace('/^\xEF\xBB\xBF/', '', (string) $h))), $headerRow);

        $locationsByName = \App\Models\Location::pluck('id', 'location_name')
            ->mapWithKeys(fn ($id, $name) => [strtolower(trim((string) $name)) => $id]);

        $summary = [
            'total' => 0,
            'imported' => 0,
            'updated' => 0,
            'skipped' => 0,
            'failed' => 0,
            'errors' => [],
            'duplicates' => [],
        ];

        $rowNumber = 1; // header row

        while (($row = fgetcsv($handle)) !== false) {
            $rowNumber++;

            if (count(array_filter($row, fn ($v) => trim((string) $v) !== '')) === 0) {
                continue; // blank line
            }

            $summary['total']++;

            $data = [];
            foreach ($header as $index => $key) {
                if (isset($columnMap[$key])) {
                    $data[$columnMap[$key]] = trim((string) ($row[$index] ?? ''));
                }
            }

            $itemLabel = $data['item_name'] ?? ($data['item_code'] ?? "Row {$rowNumber}");
            $errors = $importService->validateRow($data);

            if (!empty($errors)) {
                $summary['failed']++;
                $summary['errors'][] = ['row' => $rowNumber, 'item_name' => $itemLabel, 'messages' => $errors];
                continue;
            }

            $existing = null;
            if (!empty($data['item_code'])) {
                $existing = InventoryStock::where('user_id', $userId)->where('item_code', $data['item_code'])->first();
            }
            if (!$existing && !empty($data['item_name'])) {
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

                    // 'create': force a fresh auto-generated item_code so it can't collide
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

        fclose($handle);

        return response()->json($summary);
    }

    // Centralized validation
     private function validateData(Request $request, $id = null)
    {
        return $request->validate([
            'location_id' => 'nullable|uuid',
            'item_code' => [
    'nullable',
    'string',
    'max:50',
    Rule::unique('inventory_stock', 'item_code')
        ->ignore($id)
        ->where('user_id', auth()->id()),
],
            'item_name' => 'nullable|string|max:100',
            'sku' => [
                'nullable',
                'string',
                'max:50',
                Rule::unique('inventory_stock', 'sku')
                    ->ignore($id)
                    ->where('user_id', auth()->id()),
            ],
            'description' => 'nullable|string|max:500',
            'item_type' => 'nullable|string|in:Product,Component,Material,N/A,Raw Material (RM),Manufacturing Component (MC),Consumable',
            'quantity_on_hand' => 'nullable|numeric|min:0',
            'allocated_quantity' => 'nullable|numeric|min:0',
            'open_po' => 'nullable|numeric|min:0',
            'uom' => 'nullable|string|max:50',
            'unit_cost' => 'nullable|numeric|min:0',
            'selling_price' => 'nullable|numeric|min:0',
            'hsn_code' => 'nullable|string|max:20',
            'tax_rate' => 'nullable|numeric|min:0|max:100',
            'location' => 'nullable|string|max:100',
            'reorder_point' => 'nullable|numeric|min:0',
            'last_transaction_date' => 'nullable|date',
            'committed_quantity' => 'nullable|numeric|min:0',
            'barcode' => 'nullable|string|max:50',
            'item_mode' => 'nullable|string|in:batch,variant',
            'variant_name' => 'nullable|string|max:100',
            'variant_attributes' => 'nullable|string|max:200',
            'default_supplier' => 'nullable|string|max:100',
            'auto_reorder' => 'nullable|boolean',
            'grn_required' => 'nullable|boolean',
            'categories' => 'nullable|string',
            'usability_make' => 'nullable|boolean',
            'usability_buy' => 'nullable|boolean',
            'usability_sell' => 'nullable|boolean',
            'location_tracking' => 'nullable|boolean',
            'lead_time_days' => 'nullable|integer|min:0',
            'safety_stock' => 'nullable|integer|min:0',
        ], [
            'quantity_on_hand.min' => 'This transaction cannot be completed because it would result in negative inventory. Please verify the available stock quantity before proceeding.',
        ]);
    }
    private function toBool($request, $field)
{
    return filter_var($request->input($field), FILTER_VALIDATE_BOOLEAN);
}


public function allocate(Request $request)
{
    $request->validate([
        'itemCode' => 'required|string',
        'quantity' => 'required|numeric|min:0.01',
    ]);

    $item = InventoryStock::where('user_id', auth()->id())
    ->where('item_code', $request->itemCode)
    ->firstOrFail();

    $allocated = (float) ($item->allocated_quantity ?? 0);
    $quantity = (float) $request->quantity;

    $item->allocated_quantity = $allocated + $quantity;
    $item->save();

    return response()->json([
        'message' => 'Allocated successfully',
        'item' => $item
    ]);
}


private function generateItemCode(?string $itemType): string
{
    $prefix = match ($itemType) {
        'Product' => 'PRD',
        'Manufacturing Component (MC)' => 'MC',
        'Component' => 'MAT',
        'Raw Material (RM)' => 'RM',
        'Consumable' => 'CON',
        'Material' => 'MAT',
        default => 'IT'
    };

    $last = InventoryStock::orderBy('id', 'desc')->first();

    $lastNumber = 0;
    if ($last && preg_match('/-(\d+)$/', $last->item_code, $m)) {
        $lastNumber = (int) $m[1];
    }

    return $prefix . '-' . str_pad($lastNumber + 1, 4, '0', STR_PAD_LEFT);
}

private function generateBarcode()
{
    do {
        $barcode = 'BC' . now()->format('ymdHis') . rand(100, 999);
    } while (InventoryStock::where('barcode', $barcode)->exists());

    return $barcode;
}

// SKU is mandatory for every item (see store()) — this is the Auto
// Generate path, used whenever the request didn't supply one. Scoped by
// user_id, matching how sku's uniqueness is validated in validateData().
private function generateSku(): string
{
    $userId = auth()->id();
    $lastNumber = 0;

    $last = InventoryStock::where('user_id', $userId)
        ->where('sku', 'like', 'SKU-%')
        ->orderByDesc('sku')
        ->first();

    if ($last && preg_match('/-(\d+)$/', $last->sku, $m)) {
        $lastNumber = (int) $m[1];
    }

    do {
        $lastNumber++;
        $sku = 'SKU-' . str_pad($lastNumber, 4, '0', STR_PAD_LEFT);
    } while (InventoryStock::where('user_id', $userId)->where('sku', $sku)->exists());

    return $sku;
}


public function checkStock(Request $request)
{
    $request->validate([
        'item_code' => 'required|string'
    ]);

    $stock = InventoryStock::where('user_id', auth()->id())
    ->where('item_code', $request->item_code)
    ->first();

    if (!$stock) {
        return response()->json([
            'message' => 'Stock not found'
        ], 404);
    }

    $available = (float)$stock->quantity_on_hand - (float)$stock->allocated_quantity;

    return response()->json([
        'itemCode' => $stock->item_code,
        'itemName' => $stock->item_name,
        'quantityOnHand' => (float)$stock->quantity_on_hand,
        'allocatedQuantity' => (float)$stock->allocated_quantity,
        'availableQuantity' => $available
    ]);
}
}