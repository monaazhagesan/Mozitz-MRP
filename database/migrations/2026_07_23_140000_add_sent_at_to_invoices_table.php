<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('invoices', function (Blueprint $table) {
            $table->timestamp('sent_at')->nullable()->after('approved_at');
        });

        // Invoices that already left literal "Draft" status before this
        // column existed were effectively already handed to the customer
        // through the old (untracked) flow — backfill sent_at so the new
        // "What's next? Send / Mark as Sent" prompt doesn't retroactively
        // appear on invoices already in active use.
        DB::table('invoices')
            ->where('status', '!=', 'Draft')
            ->update(['sent_at' => DB::raw('updated_at')]);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('invoices', function (Blueprint $table) {
            $table->dropColumn('sent_at');
        });
    }
};
