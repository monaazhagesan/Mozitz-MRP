<?php

namespace App\Http\Controllers;

use App\Models\Customer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class CustomerController extends Controller
{
    // List all customers

    public function __construct()
    {
        $this->middleware('web');
    }

    public function index()
{
    return response()->json(
        Customer::where('user_id', Auth::id())->get()
    );
}

    // Show a single customer
    public function show($id)
{
    $customer = Customer::where('id', $id)
        ->where('user_id', Auth::id())
        ->firstOrFail();

    return response()->json($customer);
}

    // Create a new customer
    public function store(Request $request)
    {
        $data = $request->validate([
            'customer_name' => 'required|string',
            'customer_code' => 'nullable|string|unique:customers,customer_code,NULL,id,user_id,' . Auth::id(),
            'customer_type' => 'nullable|string',
            'contact_person' => 'nullable|string',
            'primary_contact' => 'nullable|string',
            'mobile' => 'nullable|string',
            'email' => 'nullable|email',
            'phone' => 'nullable|string',
            'billing_address' => 'nullable|string',
            'shipping_address' => 'nullable|string',
            'address_line1' => 'nullable|string',
            'address_line2' => 'nullable|string',
            'city' => 'nullable|string',
            'state' => 'nullable|string',
            'postal_code' => 'nullable|string',
            'country' => 'nullable|string',
            'currency' => 'nullable|string',

             'shipping_address_line1' => 'nullable|string',
        'shipping_address_line2' => 'nullable|string',
        'shipping_city' => 'nullable|string',
        'shipping_state' => 'nullable|string',
        'shipping_country' => 'nullable|string',
        'shipping_postal_code' => 'nullable|string',

        'same_as_billing' => 'nullable|boolean',

            'gst_number' => 'nullable|string',
            'tax_id' => 'nullable|string',
            'tier' => 'nullable|string',
            'status' => 'nullable|string',
            'company_name' => 'nullable|string',
            'pan_number' => 'nullable|string',
            'cin' => 'nullable|string',
            'industry_type' => 'nullable|string',
            'website' => 'nullable|string',
        ]);

         $data['user_id'] = Auth::id(); // ✅ correct place

        $customer = Customer::create($data);

        return response()->json($customer, 201);
    }

    // Update an existing customer
    public function update(Request $request, $id)
    {
         $customer = Customer::where('id', $id)
        ->where('user_id', Auth::id())
        ->firstOrFail();

        $data = $request->validate([
            'customer_name' => 'required|string',
            'customer_code' => 'nullable|string|unique:customers,customer_code,' . $customer->id . ',id,user_id,' . Auth::id(),
            'customer_type' => 'nullable|string',
            'contact_person' => 'nullable|string',
            'primary_contact' => 'nullable|string',
            'mobile' => 'nullable|string',
            'email' => 'nullable|email',
            'phone' => 'nullable|string',
            'billing_address' => 'nullable|string',
            'shipping_address' => 'nullable|string',
            'address_line1' => 'nullable|string',
            'address_line2' => 'nullable|string',
            'city' => 'nullable|string',
            'state' => 'nullable|string',
            'postal_code' => 'nullable|string',
            'country' => 'nullable|string',

             'shipping_address_line1' => 'nullable|string',
        'shipping_address_line2' => 'nullable|string',
        'shipping_city' => 'nullable|string',
        'shipping_state' => 'nullable|string',
        'shipping_country' => 'nullable|string',
        'shipping_postal_code' => 'nullable|string',

        'same_as_billing' => 'nullable|boolean',

            'currency' => 'nullable|string',
            'gst_number' => 'nullable|string',
            'tax_id' => 'nullable|string',
            'tier' => 'nullable|string',
            'status' => 'nullable|string',
            'company_name' => 'nullable|string',
            'pan_number' => 'nullable|string',
            'cin' => 'nullable|string',
            'industry_type' => 'nullable|string',
            'website' => 'nullable|string',
        ]);

        $customer->update($data);

        return response()->json($customer);
    }

    // Delete a customer
    public function destroy($id)
    {
        $customer = Customer::where('id', $id)
        ->where('user_id', Auth::id())
        ->firstOrFail();

        $customer->delete();

        return response()->json(['message' => 'Customer deleted successfully']);
    }

    // Column headers used by the sample template, export, and import, so
    // all three always stay in lockstep — what you export/download is
    // exactly what you can re-import (same pattern as Item Master).
    private function importExportColumns(): array
    {
        return [
            'Customer Name', 'Customer Code', 'Customer Type', 'Contact Person',
            'Primary Contact', 'Mobile', 'Email', 'Company Name',
            'Billing Address', 'Shipping Address', 'City', 'State', 'Postal Code',
            'Country', 'Currency', 'GST Number', 'PAN Number', 'CIN',
            'Industry Type', 'Website', 'Status',
        ];
    }

    // Note: 'Phone', 'Tax ID', and 'Tier' are deliberately NOT included here
    // even though they're in Customer::$fillable and store()/update()'s
    // validation — the `customers` table itself has no such columns (a
    // pre-existing mismatch between the model and the real schema), so
    // Customer::create() throws "Unknown column" if they're ever actually
    // populated. The live Add Customer form never sends them, which is why
    // this has stayed invisible until CSV import started populating every
    // mapped column explicitly.
    private function importColumnMap(): array
    {
        return [
            'customer name' => 'customer_name',
            'customer code' => 'customer_code',
            'customer type' => 'customer_type',
            'contact person' => 'contact_person',
            'primary contact' => 'primary_contact',
            'mobile' => 'mobile',
            'email' => 'email',
            'company name' => 'company_name',
            'billing address' => 'billing_address',
            'shipping address' => 'shipping_address',
            'city' => 'city',
            'state' => 'state',
            'postal code' => 'postal_code',
            'country' => 'country',
            'currency' => 'currency',
            'gst number' => 'gst_number',
            'pan number' => 'pan_number',
            'cin' => 'cin',
            'industry type' => 'industry_type',
            'website' => 'website',
            'status' => 'status',
        ];
    }

    // Downloadable CSV showing the exact columns/format the importer expects.
    public function sampleTemplate()
    {
        $columns = $this->importExportColumns();
        $sampleRow = [
            'Acme Retail Pvt Ltd', 'CUST-0001', 'Business', 'Priya Sharma', 'Priya Sharma',
            '+91 9876500000', 'priya@acmeretail.com', 'Acme Retail Pvt Ltd',
            '221B Industrial Area, Mumbai', '221B Industrial Area, Mumbai', 'Mumbai', 'Maharashtra',
            '400001', 'India', 'INR', '27ABCDE1234F1Z5', 'ABCDE1234F', '', 'Retail',
            'https://acmeretail.com', 'Active',
        ];

        return response()->streamDownload(function () use ($columns, $sampleRow) {
            $out = fopen('php://output', 'w');
            fputcsv($out, $columns);
            fputcsv($out, $sampleRow);
            fclose($out);
        }, 'customer_sample_template.csv', ['Content-Type' => 'text/csv']);
    }

    // Export every customer belonging to the current user to CSV.
    public function export()
    {
        $columns = $this->importExportColumns();
        $userId = Auth::id();

        return response()->streamDownload(function () use ($columns, $userId) {
            $out = fopen('php://output', 'w');
            fputcsv($out, $columns);

            Customer::where('user_id', $userId)
                ->orderBy('customer_name')
                ->chunk(200, function ($chunk) use ($out) {
                    foreach ($chunk as $c) {
                        fputcsv($out, [
                            $c->customer_name, $c->customer_code, $c->customer_type, $c->contact_person,
                            $c->primary_contact, $c->mobile, $c->email, $c->company_name,
                            $c->billing_address, $c->shipping_address, $c->city, $c->state, $c->postal_code,
                            $c->country, $c->currency, $c->gst_number, $c->pan_number, $c->cin,
                            $c->industry_type, $c->website, $c->status,
                        ]);
                    }
                });

            fclose($out);
        }, 'customers_export_' . now()->format('Y-m-d_His') . '.csv', ['Content-Type' => 'text/csv']);
    }

    // Bulk-create customers from an uploaded CSV. Duplicate customer_code
    // (or, failing that, customer_name) rows are skipped rather than
    // erroring, so a re-run of the same file is safe.
    public function import(Request $request)
    {
        $request->validate([
            'file' => 'required|file|mimes:csv,txt',
        ]);

        $userId = Auth::id();
        $handle = fopen($request->file('file')->getRealPath(), 'r');

        // Detect the delimiter from the header line — Excel in many locales
        // (including India) exports CSV with semicolons instead of commas
        // when the system's decimal separator is a comma. Left at a fixed
        // comma, that makes fgetcsv read the whole header as one
        // unrecognized column and fail every row with a misleading
        // "required field missing" error that has nothing to do with the
        // actual data.
        $delimiter = $this->detectDelimiter($handle);

        $headerRow = fgetcsv($handle, 0, $delimiter);

        if ($headerRow === false) {
            fclose($handle);
            return response()->json(['message' => 'The CSV file is empty.'], 422);
        }

        $columnMap = $this->importColumnMap();
        // Excel commonly prepends a UTF-8 BOM when saving a CSV, which
        // otherwise silently breaks matching the first column's header
        // (typically Customer Name) and fails every row.
        $header = array_map(fn ($h) => strtolower(trim(preg_replace('/^\xEF\xBB\xBF/', '', (string) $h))), $headerRow);

        // If literally none of the header cells matched a recognized
        // column, the file doesn't match the expected format at all (wrong
        // template, unsupported delimiter, stray encoding) — one clear
        // message here beats a wall of per-row "required field" errors
        // that all trace back to the same root cause.
        if (empty(array_intersect($header, array_keys($columnMap)))) {
            fclose($handle);
            return response()->json([
                'message' => 'None of the columns in this file were recognized. Please use the "Sample Format" download as your starting point — column headers must match it (e.g. "Customer Name", "Email").',
            ], 422);
        }

        $summary = [
            'total' => 0,
            'imported' => 0,
            'skipped' => 0,
            'failed' => 0,
            'errors' => [],
            'duplicates' => [],
        ];

        $rowNumber = 1;

        while (($row = fgetcsv($handle, 0, $delimiter)) !== false) {
            $rowNumber++;

            if (count(array_filter($row, fn ($v) => trim((string) $v) !== '')) === 0) {
                continue;
            }

            $summary['total']++;

            $data = [];
            foreach ($header as $index => $key) {
                if (isset($columnMap[$key])) {
                    $data[$columnMap[$key]] = trim((string) ($row[$index] ?? ''));
                }
            }

            $label = $data['customer_name'] ?? "Row {$rowNumber}";

            if (empty($data['customer_name'])) {
                $summary['failed']++;
                $summary['errors'][] = ['row' => $rowNumber, 'customer_name' => $label, 'messages' => ['Customer Name is required']];
                continue;
            }

            $existing = null;
            if (!empty($data['customer_code'])) {
                $existing = Customer::where('user_id', $userId)->where('customer_code', $data['customer_code'])->first();
            }
            if (!$existing) {
                $existing = Customer::where('user_id', $userId)
                    ->whereRaw('LOWER(customer_name) = ?', [strtolower($data['customer_name'])])
                    ->first();
            }

            if ($existing) {
                $summary['skipped']++;
                $summary['duplicates'][] = [
                    'row' => $rowNumber,
                    'customer_name' => $label,
                    'action' => 'skipped',
                    'matched' => $existing->customer_code
                        ? "existing customer code {$existing->customer_code}"
                        : "existing customer named \"{$existing->customer_name}\"",
                ];
                continue;
            }

            try {
                $data['user_id'] = $userId;
                $data['customer_code'] = $data['customer_code'] ?: null;
                Customer::create($data);
                $summary['imported']++;
            } catch (\Exception $e) {
                $summary['failed']++;
                $summary['errors'][] = ['row' => $rowNumber, 'customer_name' => $label, 'messages' => [$e->getMessage()]];
            }
        }

        fclose($handle);

        return response()->json($summary);
    }

    // Sniffs the delimiter from the header line rather than assuming comma
    // — Excel exports semicolon-delimited CSVs in many regional locales.
    private function detectDelimiter($handle): string
    {
        $firstLine = fgets($handle);
        rewind($handle);

        if ($firstLine === false) {
            return ',';
        }

        $candidates = [
            ',' => substr_count($firstLine, ','),
            ';' => substr_count($firstLine, ';'),
            "\t" => substr_count($firstLine, "\t"),
        ];
        arsort($candidates);
        $best = array_key_first($candidates);

        return $candidates[$best] > 0 ? $best : ',';
    }
}
