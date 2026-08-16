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
        Schema::table('organizations', function (Blueprint $table) {
            // Master org-wide switch for allowing a manual batch number
            // override at job creation. Off by default — the batch number is
            // decided at Production Receipt (see JobController::updateMoves),
            // not job creation, unless this AND the user's permission both
            // allow overriding it.
            $table->boolean('job_batch_number_manual_entry_enabled')->default(false);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('organizations', function (Blueprint $table) {
            $table->dropColumn('job_batch_number_manual_entry_enabled');
        });
    }
};
