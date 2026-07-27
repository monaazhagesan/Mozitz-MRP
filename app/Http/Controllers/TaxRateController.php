<?php

namespace App\Http\Controllers;

use App\Models\Organization;
use App\Models\TaxRate;
use Illuminate\Http\Request;

class TaxRateController extends Controller
{
    public function __construct()
    {
        $this->middleware('web');
    }

    public function index()
    {
        $taxRates = TaxRate::orderBy('created_at', 'desc')->get();

        return response()->json([
            'success' => true,
            'data' => $taxRates,
        ]);
    }

    public function show($id)
    {
        return TaxRate::findOrFail($id);
    }

    public function store(Request $request)
    {
        $data = $this->validateData($request);
        $data['user_id'] = auth()->id();

        $taxRate = TaxRate::create($data);

        return response()->json($taxRate, 201);
    }

    public function update(Request $request, $id)
    {
        $taxRate = TaxRate::findOrFail($id);
        $data = $this->validateData($request, $id);
        $taxRate->update($data);

        return response()->json($taxRate);
    }

    public function destroy($id)
    {
        $taxRate = TaxRate::findOrFail($id);

        $organization = Organization::find(auth()->user()->organization_id);
        $referencedAs = collect([
            'default sales tax rate' => $organization?->default_sales_tax_rate_id,
            'default purchase tax rate' => $organization?->default_purchase_tax_rate_id,
        ])->filter(fn ($taxRateId) => $taxRateId === $id)->keys();

        if ($referencedAs->isNotEmpty()) {
            return response()->json([
                'message' => "Cannot delete: this tax rate is set as the {$referencedAs->join(', ')}. Change that setting first.",
            ], 409);
        }

        $taxRate->delete();

        return response()->json(['message' => 'Tax rate deleted successfully']);
    }

    private function validateData(Request $request, $id = null)
    {
        return $request->validate([
            'name' => 'required|string|max:100',
            'rate' => 'required|numeric|min:0|max:100',
            'is_default' => 'sometimes|boolean',
        ]);
    }
}
