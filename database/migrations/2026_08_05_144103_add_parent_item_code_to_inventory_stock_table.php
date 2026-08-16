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
            // Links a generated variant row back to the base item it was
            // generated from (e.g. "TST-0001-RED-L" -> "TST-0001"). Each
            // variant is otherwise a full, standalone inventory_stock row.
            $table->string('parent_item_code')->nullable()->after('item_code');
            $table->index('parent_item_code');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('inventory_stock', function (Blueprint $table) {
            $table->dropIndex(['parent_item_code']);
            $table->dropColumn('parent_item_code');
        });
    }
};
