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
        Schema::table('delivery_challans', function (Blueprint $table) {
            // Set only once an invoice is actually saved from this DC's
            // prefilled data (not just previewed) — lets the "Create
            // Invoice" action flip to "View Invoice" once one exists,
            // mirroring the Package -> Delivery Challan pattern.
            $table->string('invoice_number')->nullable()->after('items');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('delivery_challans', function (Blueprint $table) {
            $table->dropColumn('invoice_number');
        });
    }
};
