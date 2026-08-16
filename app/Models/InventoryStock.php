<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use App\Models\User;

class InventoryStock extends Model
{
    use BelongsToOrganization;
    protected $table = 'inventory_stock';

    protected $fillable = [
         'user_id',
        'location_id',
        'item_code',
        'parent_item_code',
        'sku',
        'item_name',
        'variant_name',
        'variant_attributes',
        'description',
        'item_type',
        'item_mode',
        'quantity_on_hand',
        'allocated_quantity',
        'committed_quantity',
        'available_quantity',
        'unit_cost',
        'selling_price',
        'reorder_point',
        'lead_time_days',
        'safety_stock',
        'open_po',
        'expected_from_jobs',
        'uom',
'qty_to_add',

'receipt_type',
'receipt_date',
'po_grn_reference',
        'last_transaction_date',
        'barcode',
        'location',
    ];

    protected $casts = [
        'quantity_on_hand' => 'float',
        'allocated_quantity' => 'float',
        'committed_quantity' => 'float',
        'unit_cost' => 'float',
        'selling_price' => 'float',
        'reorder_point' => 'float',
        'lead_time_days' => 'integer',
        'safety_stock' => 'integer',
        'last_transaction_date' => 'datetime',
        'categories' => 'array',
        'variant_attributes' => 'array',
        'qty_to_add' => 'integer',
'receipt_date' => 'date',
    ];

    /**
     * available_quantity is a stored column, not an accessor, so it has to be
     * kept in sync by hand. Recomputing it here (rather than in every
     * controller that touches on-hand/allocated qty) is what keeps job
     * allocation and material issue from drifting out of sync with it.
     */
    protected static function booted(): void
    {
        static::saving(function (InventoryStock $stock) {
            $touchedOnHandOrAllocated = $stock->isDirty('quantity_on_hand') || $stock->isDirty('allocated_quantity');
            // Skip when the caller already set available_quantity itself
            // (e.g. Stocktake completion also nets out committed_quantity),
            // so this only fills the gap for call sites that forget to.
            if ($touchedOnHandOrAllocated && !$stock->isDirty('available_quantity')) {
                $stock->available_quantity = (float) $stock->quantity_on_hand - (float) $stock->allocated_quantity;
            }
        });
    }

    public function location()
{
    return $this->belongsTo(Location::class, 'location_id');
}

 public function user()
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    public function receipts()
{
    return $this->hasMany(StockReceipt::class, 'item_id');
}

public function boms()
{
    return $this->hasMany(BomHeader::class, 'item_code', 'item_code');
}

public function stock_transactions()
{
    return $this->hasMany(StockTransaction::class, 'item_code', 'item_code');
}

// Generated variant rows of this item (see InventoryStockController::generateVariants).
public function variants()
{
    return $this->hasMany(InventoryStock::class, 'parent_item_code', 'item_code');
}
}