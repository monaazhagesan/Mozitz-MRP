<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class Bill extends Model
{
    use BelongsToOrganization;

    protected $table = 'bills';

    protected $primaryKey = 'id';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'organization_id',
        'user_id',
        'bill_number',
        'po_id',
        'po_number',
        'vendor',
        'currency',
        'bill_date',
        'due_date',
        'status',
        'payment_status',
        'subtotal',
        'tax',
        'total',
        'amount_paid',
        'balance_due',
        'attachment_path',
        'attachment_name',
        'attachment_size',
        'notes',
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

    public function lines()
    {
        return $this->hasMany(BillLine::class, 'bill_id');
    }

    public function payments()
    {
        return $this->hasMany(BillPayment::class, 'bill_id');
    }

    public function purchaseOrder()
    {
        return $this->belongsTo(PurchaseOrder::class, 'po_id');
    }
}
