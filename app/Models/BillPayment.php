<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class BillPayment extends Model
{
    use BelongsToOrganization;

    protected $table = 'bill_payments';

    protected $primaryKey = 'id';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'organization_id',
        'bill_id',
        'amount',
        'payment_date',
        'method',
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

    public function bill()
    {
        return $this->belongsTo(Bill::class, 'bill_id');
    }
}
