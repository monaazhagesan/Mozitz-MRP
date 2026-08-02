<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

class ItemBatchTransaction extends Model
{
    use BelongsToOrganization;
    protected $table = 'item_batch_transactions';

    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'user_id',
        'item_code',
        'batch_number',
        'transaction_type',
        'quantity',
        'balance_after',
        'reference_type',
        'reference_number',
        'notes',
    ];

    protected $casts = [
        'quantity' => 'float',
        'balance_after' => 'float',
    ];
}
