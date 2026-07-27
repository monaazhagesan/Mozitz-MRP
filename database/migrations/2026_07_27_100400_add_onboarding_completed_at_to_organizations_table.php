<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('organizations', function (Blueprint $table) {
            $table->timestamp('onboarding_completed_at')->nullable();
        });

        // Organizations that already existed before the Setup Wizard shipped
        // have real data already (they didn't go through it) — treat them as
        // already onboarded so this feature only gates brand-new signups,
        // not every existing account on next login.
        DB::table('organizations')->update(['onboarding_completed_at' => now()]);
    }

    public function down(): void
    {
        Schema::table('organizations', function (Blueprint $table) {
            $table->dropColumn('onboarding_completed_at');
        });
    }
};
