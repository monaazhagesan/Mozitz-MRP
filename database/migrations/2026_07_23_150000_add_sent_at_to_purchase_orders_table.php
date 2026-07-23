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
        Schema::table('purchase_orders', function (Blueprint $table) {
            $table->timestamp('sent_at')->nullable()->after('status');
        });

        // Any PO that has already moved past "Awaiting Approval" was
        // already effectively handed to the vendor through the old
        // (untracked) flow — backfill sent_at so the new "Send PO / Mark
        // as Sent" prompt doesn't retroactively appear on POs already in
        // active use (same reasoning as the Invoice sent_at backfill).
        DB::table('purchase_orders')
            ->where('status', '!=', 'Awaiting Approval')
            ->update(['sent_at' => DB::raw('updated_at')]);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('purchase_orders', function (Blueprint $table) {
            $table->dropColumn('sent_at');
        });
    }
};
