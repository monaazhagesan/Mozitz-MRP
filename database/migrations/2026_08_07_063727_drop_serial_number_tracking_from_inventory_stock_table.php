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
        Schema::table('inventory_stock', function (Blueprint $table) {
            $table->dropColumn(['auto_generate_serial', 'serial_number_format']);
        });

        Schema::dropIfExists('item_serials');
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('inventory_stock', function (Blueprint $table) {
            $table->boolean('auto_generate_serial')->default(false);
            $table->string('serial_number_format')->nullable();
        });

        Schema::create('item_serials', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->foreignId('organization_id')->nullable()->constrained()->nullOnDelete();
            $table->unsignedBigInteger('user_id')->nullable();
            $table->string('item_code');
            $table->string('serial_number');
            $table->uuid('location_id')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->foreign('location_id')->references('id')->on('locations')->nullOnDelete();
            $table->index('item_code');
            $table->index('serial_number');
        });
    }
};
