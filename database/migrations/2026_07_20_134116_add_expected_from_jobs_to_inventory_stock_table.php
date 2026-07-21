<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('inventory_stock', function (Blueprint $table) {
            // Pending quantity from open Jobs whose assembly is this item —
            // the production-side counterpart to open_po (which tracks
            // pending quantity from open Purchase Orders on the buy side).
            $table->decimal('expected_from_jobs', 14, 2)->default(0)->after('open_po');
        });
    }

    public function down(): void
    {
        Schema::table('inventory_stock', function (Blueprint $table) {
            $table->dropColumn('expected_from_jobs');
        });
    }
};
