<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bills', function (Blueprint $table) {
            $table->uuid('id')->primary();

            $table->unsignedBigInteger('organization_id')->nullable();
            $table->unsignedBigInteger('user_id')->nullable();

            $table->string('bill_number')->unique();

            $table->uuid('po_id')->nullable();
            $table->string('po_number')->nullable();
            $table->string('vendor');

            $table->date('bill_date');
            $table->date('due_date')->nullable();

            // Approval workflow, separate from payment progress.
            $table->string('status')->default('Draft');
            $table->string('payment_status')->default('Unpaid');

            $table->decimal('subtotal', 14, 2)->default(0);
            $table->decimal('tax', 14, 2)->default(0);
            $table->decimal('total', 14, 2)->default(0);
            $table->decimal('amount_paid', 14, 2)->default(0);
            $table->decimal('balance_due', 14, 2)->default(0);

            $table->string('attachment_path')->nullable();
            $table->string('attachment_name')->nullable();
            $table->unsignedBigInteger('attachment_size')->nullable();

            $table->text('notes')->nullable();

            $table->timestamps();

            $table->foreign('po_id')
                ->references('id')
                ->on('purchase_orders')
                ->onDelete('set null');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bills');
    }
};
