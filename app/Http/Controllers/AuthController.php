<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use App\Models\User;
use App\Models\Organization;
use App\Models\Permission;
use App\Models\Role;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use App\Mail\UserResetPasswordMail;
use Illuminate\Support\Facades\Mail;
use Laravel\Sanctum\HasApiTokens;
use Laravel\Socialite\Facades\Socialite;


class AuthController extends Controller
{
    /**
     * India requires an exact 10-digit mobile number; every other country
     * gets a generic 7-15 digit range (the general length real phone
     * numbers fall into worldwide) since no per-country validation library
     * is installed. Returns null when valid, or an error message string.
     */
    private function validatePhoneForCountry(?string $countryCode, ?string $phone): ?string
    {
        if (!$phone) {
            return null;
        }

        $phone = trim($phone);
        $isIndia = trim((string) $countryCode) === '91';
        $pattern = $isIndia ? '/^\d{10}$/' : '/^\d{7,15}$/';

        if (!preg_match($pattern, $phone)) {
            return 'Please enter a valid phone number for the selected country.';
        }

        return null;
    }

public function getProfile()
{
    $user = Auth::user();

    if (!$user) {
        return response()->json([
            'message' => 'Unauthenticated'
        ], 401);
    }

    return response()->json($user);
}
    // Register
    public function register(Request $request)
{
    $request->validate([
        'email' => 'required|email|unique:users',
        'password' => 'required|min:6',
        'first_name' => 'nullable|string|max:255',
        'last_name' => 'nullable|string|max:255',
        'company' => 'nullable|string|max:255',
        'phone' => 'nullable|string|max:20',
        'country_code' => 'nullable|string|max:5',
        'country' => 'nullable|string|max:100',
        'currency' => 'nullable|string|max:10',
    ]);

    if ($phoneError = $this->validatePhoneForCountry($request->country_code, $request->phone)) {
        return response()->json(['message' => $phoneError], 422);
    }

    $user = User::create([
        'email' => $request->email,
        'password' => Hash::make($request->password),

        // ✅ NEW FIELDS
        'first_name' => $request->first_name,
        'last_name' => $request->last_name,
        'company' => $request->company,
         'phone' => $request->phone,
         'country_code' => $request->country_code,
         'country' => $request->country,
        'currency' => $request->currency,
    ]);

    // Every login needs an organization for the BelongsToOrganization/
    // OrganizationScope data-sharing model to work — a signup starts as the
    // sole member of a fresh organization, matching how existing users were
    // backfilled (see 2026_07_14_144403_add_organization_id_to_users_table).
    $organization = Organization::create([
        'name' => $request->company ?: (($request->first_name ?: $request->email) . "'s Organization"),
    ]);
    $user->organization_id = $organization->id;

    $superAdminRoleId = $this->seedDefaultRoles($organization->id);
    $user->role_id = $superAdminRoleId;
    $user->save();

    Auth::login($user);

    return response()->json([
        'user' => $user->load(['role.permissions', 'departments', 'organization'])
    ]);
}

/**
 * Mirrors 2026_07_14_160209_seed_default_roles_and_assign_super_admin —
 * every organization needs this same starting role set, whether it was
 * backfilled for an existing login or created fresh here at signup.
 * Returns the new Super Admin role's id.
 */
private function seedDefaultRoles(int $organizationId): string
{
    $allModules = ['module.accounting', 'module.procurement', 'module.inventory', 'module.production', 'module.analytics', 'module.approvals', 'module.settings'];
    $allShopfloor = ['shopfloor.view', 'shopfloor.start', 'shopfloor.move', 'shopfloor.reject', 'shopfloor.scrap', 'shopfloor.log_delay'];
    $allSettings = ['settings.manage_team', 'settings.manage_roles', 'settings.manage_departments', 'settings.manage_general'];

    $definitions = [
        'Super Admin' => ['is_system' => true, 'permissions' => array_merge($allModules, $allShopfloor, $allSettings)],
        'Admin' => ['is_system' => false, 'permissions' => array_merge($allModules, $allShopfloor, $allSettings)],
        'Production Planner' => ['is_system' => false, 'permissions' => ['module.production', 'module.inventory', 'module.accounting']],
        'Department Supervisor' => ['is_system' => false, 'permissions' => array_merge(['module.production'], $allShopfloor)],
        'Operator' => ['is_system' => false, 'permissions' => array_merge(['module.production'], $allShopfloor)],
        'Production Manager' => ['is_system' => false, 'permissions' => array_merge(['module.production', 'module.analytics', 'module.approvals'], $allShopfloor)],
    ];

    $permissionIdsByKey = Permission::pluck('id', 'key');
    $superAdminRoleId = null;

    foreach ($definitions as $name => $def) {
        $role = Role::create([
            'id' => (string) Str::uuid(),
            'organization_id' => $organizationId,
            'name' => $name,
            'is_system' => $def['is_system'],
        ]);

        $ids = collect($def['permissions'])->map(fn ($key) => $permissionIdsByKey[$key] ?? null)->filter();
        $role->permissions()->sync($ids);

        if ($name === 'Super Admin') {
            $superAdminRoleId = $role->id;
        }
    }

    return $superAdminRoleId;
}


public function updateProfile(Request $request)
{
    /** @var \App\Models\User $user */
$user = Auth::user();

    if (!$user) {
        return response()->json([
            'message' => 'Unauthenticated user'
        ], 401);
    }

    $request->validate([
        'first_name' => 'nullable|string|max:255',
        'last_name' => 'nullable|string|max:255',
        'company' => 'nullable|string|max:255',
        'country' => 'nullable|string|max:100',
        'currency' => 'nullable|string|max:10',
        'phone' => 'nullable|string|max:20',
        'country_code' => 'nullable|string|max:5',
        'gstin' => 'nullable|string|max:50',
        'pan' => 'nullable|string|max:50',
        'address' => 'nullable|string|max:255',
        'bank_account_name' => 'nullable|string|max:255',
        'bank_account_number' => 'nullable|string|max:50',
        'ifsc' => 'nullable|string|max:20',
        'account_type' => 'nullable|string|max:50',
        'bank_name' => 'nullable|string|max:255',
        'branch' => 'nullable|string|max:255',
    ]);

    if ($phoneError = $this->validatePhoneForCountry($request->country_code, $request->phone)) {
        return response()->json(['message' => $phoneError], 422);
    }

     if ($request->filled('password')) {

    // 1. current password required
    if (!$request->filled('current_password')) {
        return response()->json([
            'message' => 'Current password is required'
        ], 422);
    }

    // 2. check current password
    if (!Hash::check($request->current_password, $user->password)) {
        return response()->json([
            'message' => 'Current password is incorrect'
        ], 422);
    }

    // 3. new password must differ from the current one
    if (Hash::check($request->password, $user->password)) {
        return response()->json([
            'message' => 'The new password must be different from your current password.'
        ], 422);
    }

    // 4. check confirm password match
    if ($request->password !== $request->confirm_password) {
        return response()->json([
            'message' => 'New password and confirm password do not match'
        ], 422);
    }

    // 5. update password
    $user->password = Hash::make($request->password);
}

    $user->update($request->only([
        'first_name',
        'last_name',
        'company',
        'country',
        'currency',
        'phone',
        'country_code',
        'gstin',
        'pan',
        'address',
        'bank_account_name',
        'bank_account_number',
        'ifsc',
        'account_type',
        'bank_name',
        'branch',
    ]));

    return response()->json([
        'message' => 'Profile updated successfully',
        'user' => $user
    ]);
}

    // Login
    public function login(Request $request)
    {
         $request->validate([
            'email' => 'required|email',
            'password' => 'required',
        ]);

        $user = User::where('email', $request->email)->first();

        if (!$user || !Hash::check($request->password, $user->password)) {
            return response()->json([
                'message' => 'Invalid credentials'
            ], 401);
        }

        if (!$user->is_active) {
            return response()->json([
                'message' => 'This account has been deactivated. Contact your organization admin.'
            ], 403);
        }

        Auth::login($user);
        $request->session()->regenerate();

        return response()->json([
            'user' => Auth::user()->load(['role.permissions', 'departments', 'organization'])
        ]);
    }


     public function checkSession(Request $request)
    {
        $user = Auth::user();

        return response()->json([
            'logged_in' => Auth::check(),
            'user' => $user ? $user->load(['role.permissions', 'departments', 'organization']) : null,
        ]);
    }

    // Logout
    public function logout(Request $request)
    {
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json([
            'message' => 'Logged out'
        ]);
    }

    public function forgotPassword(Request $request)
    {
       $request->validate([
        'email' => 'required|email',
    ]);

        $user = User::where('email', $request->email)->first();

         // ✅ FIX: prevent null crash
    if (!$user) {
        return response()->json([
            'message' => 'Email is not registered'
        ], 404);
    }

         $token = Password::createToken($user);

        Mail::to($user->email)->send(new UserResetPasswordMail($token, $user->email));

        return response()->json([
            'message' => 'Password reset link sent successfully.'
        ]);
    }


     public function showResetForm(Request $request)
    {
        return view('user.reset-password-form', [
            'token' => $request->token,
            'email' => $request->email,
        ]);
    }

    // ✅ Handle form submission and save new password
   public function submitNewPassword(Request $request)
{
    $request->validate([
        'token' => 'required|string',
        'email' => 'required|email|exists:users,email',
        'password' => 'required|string|min:8|confirmed',
    ]);

    $existingUser = User::where('email', $request->email)->first();
    if ($existingUser && Hash::check($request->password, $existingUser->password)) {
        return response()->json([
            'success' => false,
            'message' => 'Your new password cannot be the same as your previous password.',
        ], 422);
    }

    $status = Password::broker('users')->reset(
        $request->only('email', 'password', 'password_confirmation', 'token'),
        function ($admin, $password) {
            $admin->password = Hash::make($password);
            $admin->save();
        }
    );

    if ($status === Password::PASSWORD_RESET) {
        // ✅ Return JSON response for React SPA
        return response()->json([
            'success' => true,
            'message' => 'Password reset successfully. You can now log in.',
        ]);
    }

    return response()->json([
        'success' => false,
        'message' => 'Invalid token or email.',
    ], 400);
}

    // Get authenticated user
    public function user()
    {
        return response()->json(Auth::user());
    }

    // Step 1: frontend fetches the Google consent URL and navigates to it itself.
    public function redirectToGoogle()
    {
        $url = Socialite::driver('google')->redirect()->getTargetUrl();

        return response()->json(['url' => $url]);
    }

    // Step 2: Google redirects the browser here after consent. Finds a user
    // by google_id, else links an existing account by matching email, else
    // creates a brand-new one through the same org/role setup register() uses.
    public function handleGoogleCallback(Request $request)
    {
        try {
            $googleUser = Socialite::driver('google')->user();
        } catch (\Exception $e) {
            return redirect('/auth?error=google_failed');
        }

        $user = User::where('google_id', $googleUser->getId())->first();

        if (!$user) {
            $user = User::where('email', $googleUser->getEmail())->first();
            if ($user) {
                $user->google_id = $googleUser->getId();
                $user->save();
            }
        }

        if (!$user) {
            [$firstName, $lastName] = array_pad(explode(' ', $googleUser->getName() ?? '', 2), 2, '');

            $user = User::create([
                'email' => $googleUser->getEmail(),
                'google_id' => $googleUser->getId(),
                'password' => null,
                'first_name' => $firstName,
                'last_name' => $lastName,
            ]);

            $organization = Organization::create([
                'name' => ($firstName ?: $googleUser->getEmail()) . "'s Organization",
            ]);
            $user->organization_id = $organization->id;
            $user->role_id = $this->seedDefaultRoles($organization->id);
            $user->save();
        }

        if (!$user->is_active) {
            return redirect('/auth?error=account_deactivated');
        }

        Auth::login($user);
        $request->session()->regenerate();

        return redirect('/');
    }
}
