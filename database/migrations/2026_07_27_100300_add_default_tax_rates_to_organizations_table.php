<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('organizations', function (Blueprint $table) {
            $table->string('default_sales_tax_rate_id')->nullable();
            $table->string('default_purchase_tax_rate_id')->nullable();

            $table->foreign('default_sales_tax_rate_id')->references('id')->on('tax_rates')->nullOnDelete();
            $table->foreign('default_purchase_tax_rate_id')->references('id')->on('tax_rates')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('organizations', function (Blueprint $table) {
            $table->dropForeign(['default_sales_tax_rate_id']);
            $table->dropForeign(['default_purchase_tax_rate_id']);
            $table->dropColumn(['default_sales_tax_rate_id', 'default_purchase_tax_rate_id']);
        });
    }
};
