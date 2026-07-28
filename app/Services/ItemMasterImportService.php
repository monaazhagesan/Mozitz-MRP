<?php

namespace App\Services;

use App\Models\InventoryStock;

/**
 * Row-level validation and creation logic for Item Master CSV/Excel
 * imports. Extracted from InventoryStockController so the single-sheet
 * item import and the multi-sheet "Enterprise" BOM import (whose Sheet 1
 * is also an Item Master) share one implementation instead of two copies
 * that could drift.
 */
class ItemMasterImportService
{
    // Allowed values for item_type, shared between the manual form validation
    // and the CSV import row validation.
    public const ALLOWED_ITEM_TYPES = [
        'Product',
        'Component',
        'Material',
        'N/A',
        'Raw Material (RM)',
        'Manufacturing Component (MC)',
        'Consumable',
    ];

    public function validateRow(array $data): array
    {
        $errors = [];

        if (empty($data['item_name'])) {
            $errors[] = 'Item Name is required';
        }

        if (empty($data['item_type'])) {
            $errors[] = 'Item Type is required';
        } elseif (!in_array($data['item_type'], self::ALLOWED_ITEM_TYPES, true)) {
            $errors[] = 'Item Type must be one of: ' . implode(', ', self::ALLOWED_ITEM_TYPES);
        }

        if (empty($data['uom'])) {
            $errors[] = 'UOM is required';
        }

        $numericFields = [
            'quantity_on_hand' => 'Quantity On Hand',
            'unit_cost' => 'Unit Cost',
            'selling_price' => 'Selling Price',
            'reorder_point' => 'Reorder Point',
            'lead_time_days' => 'Lead Time Days',
            'safety_stock' => 'Safety Stock',
            'tax_rate' => 'Tax Rate',
        ];

        foreach ($numericFields as $field => $label) {
            if (isset($data[$field]) && $data[$field] !== '' && !is_numeric($data[$field])) {
                $errors[] = "{$label} must be a number";
            }
        }

        if (!empty($data['item_code']) && strlen($data['item_code']) > 50) {
            $errors[] = 'Item Code must be 50 characters or fewer';
        }

        return $errors;
    }

    // Applies one parsed row onto a (new or existing) InventoryStock model
    // via direct attribute assignment, mirroring the manual create/update
    // field handling (auto item_code/barcode, location name resolution,
    // available_quantity recompute) so imported rows behave the same as
    // manually-entered ones.
    public function applyRow(InventoryStock $item, array $data, $locationsByName, $userId, bool $isNew): void
    {
        if ($isNew) {
            $item->user_id = $userId;
        }

        $item->item_name = $data['item_name'];
        $item->item_type = $data['item_type'];
        $item->uom = $data['uom'];

        if (!empty($data['item_code'])) {
            $item->item_code = $data['item_code'];
        } elseif ($isNew) {
            $item->item_code = $this->generateItemCode($data['item_type']);
        }

        foreach (['sku', 'description', 'hsn_code', 'default_supplier'] as $field) {
            if (($data[$field] ?? '') !== '') {
                $item->$field = $data[$field];
            }
        }

        if (($data['barcode'] ?? '') !== '') {
            $item->barcode = $data['barcode'];
        } elseif ($isNew) {
            $item->barcode = $this->generateBarcode();
        }

        if (($data['categories'] ?? '') !== '') {
            $item->categories = array_values(array_filter(array_map('trim', explode(',', $data['categories']))));
        }

        foreach (['quantity_on_hand', 'unit_cost', 'selling_price', 'reorder_point', 'tax_rate'] as $field) {
            if (($data[$field] ?? '') !== '') {
                $item->$field = (float) $data[$field];
            } elseif ($isNew) {
                $item->$field = 0;
            }
        }

        foreach (['lead_time_days', 'safety_stock'] as $field) {
            if (($data[$field] ?? '') !== '') {
                $item->$field = (int) $data[$field];
            } elseif ($isNew) {
                $item->$field = 0;
            }
        }

        foreach (['grn_required', 'usability_make', 'usability_buy', 'usability_sell'] as $field) {
            if (($data[$field] ?? '') !== '') {
                $item->$field = filter_var($data[$field], FILTER_VALIDATE_BOOLEAN);
            }
        }

        if (!empty($data['location'])) {
            $locationId = $locationsByName->get(strtolower($data['location']));
            if ($locationId) {
                $item->location_id = $locationId;
            }
            $item->location = $data['location'];
        } elseif ($isNew) {
            $item->location = '-';
        }

        $item->allocated_quantity = $item->allocated_quantity ?? 0;
        $item->available_quantity = (float) $item->quantity_on_hand - (float) $item->allocated_quantity;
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
}
