<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // Invoices created before the approval workflow existed were never
        // stamped with an approval_status, so they sit at the column
        // default ('none'). Under the new Record Payment gate (approved
        // invoices only), leaving them at 'none' would suddenly lock out
        // payment recording on real, already-in-progress invoices. Treat
        // them as already-trusted/operational by grandfathering them in.
        DB::table('invoices')
            ->where('approval_status', 'none')
            ->update(['approval_status' => 'approved']);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        // Irreversible — rows that were originally 'none' can no longer be
        // distinguished from rows that were genuinely approved.
    }
};
