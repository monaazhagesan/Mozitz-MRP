<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class BillLine extends Model
{
    use BelongsToOrganization;

    protected $table = 'bill_lines';

    protected $primaryKey = 'id';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'organization_id',
        'bill_id',
        'po_line_id',
        'item_code',
        'description',
        'quantity',
        'uom',
        'unit_price',
        'amount',
        'total',
    ];

    protected static function boot()
    {
        parent::boot();

        static::creating(function ($model) {
            if (!$model->id) {
                $model->id = (string) Str::uuid();
            }
        });
    }

    public function bill()
    {
        return $this->belongsTo(Bill::class, 'bill_id');
    }

    public function poLine()
    {
        return $this->belongsTo(PurchaseOrderLine::class, 'po_line_id');
    }
}
