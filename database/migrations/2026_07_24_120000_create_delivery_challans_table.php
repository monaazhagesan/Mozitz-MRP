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
        Schema::create('delivery_challans', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('organization_id')->nullable();
            $table->unsignedBigInteger('user_id');

            $table->string('dc_number');

            // One Delivery Challan per Package — order_packages uses a plain
            // bigint id (no UUID), matching the rest of this table cluster
            // (orders, order_packages, inventory_stock, stock_transactions).
            $table->unsignedBigInteger('order_package_id')->unique();
            $table->foreign('order_package_id')->references('id')->on('order_packages')->cascadeOnDelete();

            $table->string('order_number');
            $table->string('customer_name');
            $table->date('dc_date');

            $table->string('carrier')->nullable();
            $table->string('transporter_name')->nullable();
            $table->string('vehicle_no')->nullable();

            // Snapshot of the source package's items at generation time —
            // deliberately not a live relation, so the DC stays an accurate
            // record even if the package is edited afterward.
            $table->json('items')->nullable();

            $table->text('notes')->nullable();

            $table->timestamps();

            $table->unique(['user_id', 'dc_number']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('delivery_challans');
    }
};
