<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

return new class extends Migration
{
    /**
     * Adds the permission that lets a user type a manual batch number at
     * job creation instead of leaving it to auto-generate at Production
     * Receipt (still also gated by the org's
     * job_batch_number_manual_entry_enabled setting). Granted to every role
     * that already holds shopfloor.move — the closest existing "can perform
     * physical production actions" permission — same pattern as
     * 2026_07_14_183620_add_manage_general_permission.php.
     */
    public function up(): void
    {
        $now = now();
        $permissionId = (string) Str::uuid();

        DB::table('permissions')->insert([
            'id' => $permissionId,
            'key' => 'production.enter_manual_batch_number',
            'label' => 'Enter Manual Batch Number',
            'module' => 'Production',
            // "workflow" = an action a role can take, matching every other
            // shopfloor.* permission — not "visibility" (the column default).
            'category' => 'workflow',
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $roleIdsWithShopfloorMove = DB::table('permission_role')
            ->join('permissions', 'permissions.id', '=', 'permission_role.permission_id')
            ->where('permissions.key', 'shopfloor.move')
            ->pluck('permission_role.role_id');

        $pivotRows = $roleIdsWithShopfloorMove->map(fn ($roleId) => [
            'role_id' => $roleId,
            'permission_id' => $permissionId,
            'created_at' => $now,
            'updated_at' => $now,
        ])->all();

        if (!empty($pivotRows)) {
            DB::table('permission_role')->insert($pivotRows);
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        $permission = DB::table('permissions')->where('key', 'production.enter_manual_batch_number')->first();
        if ($permission) {
            DB::table('permission_role')->where('permission_id', $permission->id)->delete();
            DB::table('permissions')->where('id', $permission->id)->delete();
        }
    }
};
