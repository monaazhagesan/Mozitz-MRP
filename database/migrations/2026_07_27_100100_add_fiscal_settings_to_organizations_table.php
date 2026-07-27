<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('organizations', function (Blueprint $table) {
            $table->unsignedTinyInteger('financial_year_start_month')->nullable()->default(4);
            $table->string('base_currency', 10)->nullable()->default('INR');
            $table->string('date_format', 20)->nullable()->default('DD/MM/YYYY');
        });
    }

    public function down(): void
    {
        Schema::table('organizations', function (Blueprint $table) {
            $table->dropColumn(['financial_year_start_month', 'base_currency', 'date_format']);
        });
    }
};
