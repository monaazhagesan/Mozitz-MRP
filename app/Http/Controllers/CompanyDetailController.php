<?php

namespace App\Http\Controllers;

use App\Models\CompanyDetail;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class CompanyDetailController extends Controller
{

    public function __construct()
    {
        $this->middleware('web');
    }

     public function index()
    {
        // No manual user_id filter here — CompanyDetail's BelongsToOrganization
        // global scope already restricts this to the caller's organization,
        // and one company record is shared by every user in that organization
        // (mirrors the fix already applied to LocationController).
        $company = CompanyDetail::first();

        return response()->json($company);
    }

    public function store(Request $request)
{
    $data = $request->validate([
        'name' => 'required|string',
        'email' => 'nullable|email',
        'phone' => 'nullable|string',
        'gstin' => 'nullable|string',
        'pan' => 'nullable|string',
        'address' => 'nullable|string',
        'bank_account_name' => 'nullable|string',
        'bank_account_number' => 'nullable|string',
        'ifsc' => 'nullable|string',
        'account_type' => 'nullable|string',
        'bank_name' => 'nullable|string',
        'branch' => 'nullable|string',
    ]);

    $company = CompanyDetail::first();

    $data['user_id'] = Auth::id(); // who last edited it, not the lookup key

    if ($company) {
        $company->update($data);
    } else {
        $company = CompanyDetail::create($data);
    }

    return response()->json($company);
}
}