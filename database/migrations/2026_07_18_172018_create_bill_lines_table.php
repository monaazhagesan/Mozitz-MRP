<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bill_lines', function (Blueprint $table) {
            $table->uuid('id')->primary();

            $table->unsignedBigInteger('organization_id')->nullable();

            $table->uuid('bill_id');

            $table->string('item_code')->nullable();
            $table->string('description')->nullable();
            $table->decimal('quantity', 14, 2)->default(0);
            $table->string('uom')->default('Each');
            $table->decimal('unit_price', 14, 2)->default(0);
            $table->decimal('amount', 14, 2)->default(0);
            $table->decimal('total', 14, 2)->default(0);

            $table->timestamps();

            $table->foreign('bill_id')
                ->references('id')
                ->on('bills')
                ->onDelete('cascade');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bill_lines');
    }
};
