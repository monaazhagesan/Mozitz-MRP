<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('bill_lines', function (Blueprint $table) {
            // Traces this billed line back to the exact PO line it was
            // billed against — needed to keep purchase_order_lines.billed_qty
            // accurate (matching by item_code alone breaks if a PO has the
            // same item on more than one line).
            $table->uuid('po_line_id')->nullable()->after('bill_id');

            $table->foreign('po_line_id')
                ->references('id')
                ->on('purchase_order_lines')
                ->onDelete('set null');
        });
    }

    public function down(): void
    {
        Schema::table('bill_lines', function (Blueprint $table) {
            $table->dropForeign(['po_line_id']);
            $table->dropColumn('po_line_id');
        });
    }
};
