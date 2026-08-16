<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('inventory_stock', function (Blueprint $table) {
            // Scoped like item_code's uniqueness (validateData()'s
            // Rule::unique(...)->where('user_id', ...)) rather than a
            // plain global unique column — each user/org has its own item
            // master. MySQL allows multiple NULLs under a unique index, so
            // existing items without an sku are unaffected.
            $table->unique(['user_id', 'sku'], 'inventory_stock_user_id_sku_unique');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('inventory_stock', function (Blueprint $table) {
            $table->dropUnique('inventory_stock_user_id_sku_unique');
        });
    }
};
