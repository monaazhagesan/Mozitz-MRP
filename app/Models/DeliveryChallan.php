<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

class DeliveryChallan extends Model
{
    use BelongsToOrganization;

    protected $table = 'delivery_challans';

    protected $fillable = [
        'user_id',
        'dc_number',
        'order_package_id',
        'order_number',
        'customer_name',
        'dc_date',
        'carrier',
        'transporter_name',
        'vehicle_no',
        'items',
        'notes',
        'invoice_number',
    ];

    protected $casts = [
        'items' => 'array',
        'dc_date' => 'date',
    ];

    public function orderPackage()
    {
        return $this->belongsTo(OrderPackage::class, 'order_package_id');
    }
}
