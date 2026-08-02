<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('item_batch_transactions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignId('organization_id')->nullable()->constrained()->nullOnDelete();
            $table->unsignedBigInteger('user_id')->nullable();
            $table->string('item_code');
            $table->string('batch_number');
            $table->string('transaction_type');
            $table->decimal('quantity', 15, 3);
            $table->decimal('balance_after', 15, 3);
            $table->string('reference_type')->nullable();
            $table->string('reference_number')->nullable();
            $table->string('notes')->nullable();
            $table->timestamps();

            $table->index(['item_code', 'batch_number']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('item_batch_transactions');
    }
};
