<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\PurchaseOrder;
use App\Models\SupplierPayable;
use App\Models\Vendor;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Log;

class VendorController extends Controller
{

   public function __construct()
    {
        $this->middleware('web');
    }

   public function index(Request $request)
{
    $query = Vendor::where('user_id', Auth::id());

    if ($request->filled('status')) {
        $query->where('status', $request->query('status'));
    }

    $vendors = $query->get();

    // Purchase Orders and Supplier Payables both store the vendor as a
    // plain name (no vendor_id foreign key), so match on vendor_name —
    // matching the "Vendor Details" panel's own Purchase Statistics
    // fields, which were never actually populated before this.
    $ordersByVendor = PurchaseOrder::where('user_id', Auth::id())
        ->where('status', '!=', 'Cancel')
        ->get()
        ->groupBy('vendor');

    $pendingByVendor = SupplierPayable::where('user_id', Auth::id())
        ->get()
        ->groupBy('vendor')
        ->map(fn ($rows) => (float) $rows->sum('balance'));

    $vendors->each(function ($vendor) use ($ordersByVendor, $pendingByVendor) {
        $orders = $ordersByVendor->get($vendor->vendor_name, collect());
        $vendor->orders_count = $orders->count();
        $vendor->total_purchases = (float) $orders->sum('total');
        $vendor->pending_payments = (float) ($pendingByVendor->get($vendor->vendor_name) ?? 0);
    });

    return response()->json($vendors);
}

  public function store(Request $request)
{
    $data = $request->validate([
        'vendor_id' => 'nullable|string',
        'company' => 'nullable|string',
        'vendor_name' => 'nullable|string',
        'contact_person' => 'nullable|string',
        'email' => 'nullable|email',
        'phone' => 'nullable|string',
        'total_orders' => 'nullable|string',
        'country' => 'nullable|string',
        'currency' => 'nullable|string',
        'rating' => 'nullable|string',
        'status' => 'nullable|string',
        'business_registration' => 'nullable|string',
        'business_number' => 'nullable|string',
        'incorporation_details' => 'nullable|string',
        'gst_number' => 'nullable|string',
        'other_tax_details' => 'nullable|string',
        'billing_address' => 'nullable|string',
        'shipping_address' => 'nullable|string',
        'bank_name' => 'nullable|string',
        'account_number' => 'nullable|string',
        'ifsc_code' => 'nullable|string',
        'branch' => 'nullable|string',

        'vendor_type' => 'nullable|string',
        'notes' => 'nullable|string',
        'tags' => 'nullable|string',
        // 51200 KB = 50 MB, matches the client-side check and the same
        // limit used for purchase order document uploads.
        'attachments' => 'nullable|array',
        'attachments.*' => 'file|max:51200',
        'gst_certificate' => 'nullable|file|max:51200',
        'pan_copy' => 'nullable|file|max:51200',
        'agreement' => 'nullable|file|max:51200',
        'kyc_documents' => 'nullable|array',
        'kyc_documents.*' => 'file|max:51200',
    ]);

    $data['user_id'] = Auth::id();
    
    // Handle file uploads
    if ($request->hasFile('gst_certificate')) {
        $data['gst_certificate'] = $request->file('gst_certificate')->store('vendors/gst');
    }
    if ($request->hasFile('pan_copy')) {
        $data['pan_copy'] = $request->file('pan_copy')->store('vendors/pan');
    }
    if ($request->hasFile('agreement')) {
        $data['agreement'] = $request->file('agreement')->store('vendors/agreements');
    }

    if ($request->hasFile('attachments')) {
    $attachmentPaths = [];

    foreach ($request->file('attachments') as $file) {
        $path = $file->store('vendors/attachments');
        $attachmentPaths[] = $path;
    }

    $data['attachments'] = json_encode($attachmentPaths);
}

    // Handle multiple kyc documents
if ($request->hasFile('kyc_documents')) {
    $kycPaths = [];

    foreach ($request->file('kyc_documents') as $file) {
        $path = $file->store('vendors/kyc');
        $kycPaths[] = $path;
    }

    $data['kyc_documents'] = json_encode($kycPaths);
}

    $vendor = Vendor::create($data);

    return response()->json([
        'message' => 'Vendor created successfully',
        'data' => $vendor
    ], 201);
}

   public function show($id)
{
    $vendor = Vendor::where('id', $id)
        ->where('user_id', Auth::id())
        ->firstOrFail();

    return response()->json($vendor);
}

public function update(Request $request, $id)
{
     $vendor = Vendor::where('id', $id)
        ->where('user_id', Auth::id())
        ->firstOrFail();

    // Validate text fields
    $data = $request->validate([
        'vendor_id' => 'nullable|string',
        'company' => 'nullable|string',
        'vendor_name' => 'nullable|string',
        'contact_person' => 'nullable|string',
        'email' => 'nullable|email',
        'phone' => 'nullable|string',
        'total_orders' => 'nullable|string',
        'country' => 'nullable|string',
        'currency' => 'nullable|string',
        'rating' => 'nullable|string',
        'status' => 'nullable|string',
        'business_registration' => 'nullable|string',
        'business_number' => 'nullable|string',
        'incorporation_details' => 'nullable|string',
        'gst_number' => 'nullable|string',
        'other_tax_details' => 'nullable|string',
        'billing_address' => 'nullable|string',
        'shipping_address' => 'nullable|string',
        'bank_name' => 'nullable|string',
        'account_number' => 'nullable|string',
        'ifsc_code' => 'nullable|string',
        'branch' => 'nullable|string',
        'vendor_type' => 'nullable|string',
        'notes' => 'nullable|string',
        'tags' => 'nullable|string',

        // Single files — 51200 KB = 50 MB, matches the client-side check.
        'gst_certificate' => 'nullable|file|max:51200',
        'pan_copy' => 'nullable|file|max:51200',
        'agreement' => 'nullable|file|max:51200',

        // Multiple files
        'attachments' => 'nullable',
        'attachments.*' => 'file|max:51200',
        'kyc_documents' => 'nullable',
        'kyc_documents.*' => 'file|max:51200',
    ]);

    // ---------- Single files ----------
    if ($request->hasFile('gst_certificate')) {
        if ($vendor->gst_certificate) Storage::delete($vendor->gst_certificate);
        $data['gst_certificate'] = $request->file('gst_certificate')->store('vendors/gst');
    }

    if ($request->hasFile('pan_copy')) {
        if ($vendor->pan_copy) Storage::delete($vendor->pan_copy);
        $data['pan_copy'] = $request->file('pan_copy')->store('vendors/pan');
    }

    if ($request->hasFile('agreement')) {
        if ($vendor->agreement) Storage::delete($vendor->agreement);
        $data['agreement'] = $request->file('agreement')->store('vendors/agreements');
    }

    // ---------- Multiple files ----------
    if ($request->hasFile('attachments')) {
        $existing = $vendor->attachments ? json_decode($vendor->attachments, true) : [];
        $newFiles = [];
        foreach ($request->file('attachments') as $file) {
            $newFiles[] = $file->store('vendors/attachments');
        }
        $data['attachments'] = json_encode(array_merge($existing, $newFiles));
    }

    if ($request->hasFile('kyc_documents')) {
        $existing = $vendor->kyc_documents ? json_decode($vendor->kyc_documents, true) : [];
        $newFiles = [];
        foreach ($request->file('kyc_documents') as $file) {
            $newFiles[] = $file->store('vendors/kyc');
        }
        $data['kyc_documents'] = json_encode(array_merge($existing, $newFiles));
    }

    $vendor->update($data);

    return response()->json([
        'message' => 'Vendor updated successfully',
        'data' => $vendor
    ]);
}

/**
 * Streams a previously-uploaded vendor file back for viewing (inline) or
 * downloading (?download=1). $path must be one of this vendor's own
 * stored file paths — checked against an explicit allow-list built from
 * the vendor's own columns, so a caller can't substitute an arbitrary
 * storage path to read another vendor's (or another user's) files.
 */
public function downloadFile(Request $request, $id)
{
    $vendor = Vendor::where('id', $id)
        ->where('user_id', Auth::id())
        ->firstOrFail();

    $path = $request->query('path');

    $singleFiles = array_filter([$vendor->gst_certificate, $vendor->pan_copy, $vendor->agreement]);
    $attachmentFiles = $vendor->attachments ? (json_decode($vendor->attachments, true) ?: []) : [];
    $kycFiles = $vendor->kyc_documents ? (json_decode($vendor->kyc_documents, true) ?: []) : [];
    $allowedPaths = array_merge($singleFiles, $attachmentFiles, $kycFiles);

    if (!$path || !in_array($path, $allowedPaths, true) || !Storage::exists($path)) {
        abort(404, 'File not found');
    }

    $filename = basename($path);

    return $request->boolean('download')
        ? Storage::download($path, $filename)
        : Storage::response($path, $filename);
}

public function destroy($id)
{
    $vendor = Vendor::where('id', $id)
        ->where('user_id', Auth::id())
        ->firstOrFail();


    if (!$vendor) {
        return response()->json([
            'message' => 'Vendor not found'
        ], 404);
    }

    // Delete files if they exist
    if ($vendor->gst_certificate) Storage::delete($vendor->gst_certificate);
    if ($vendor->pan_copy) Storage::delete($vendor->pan_copy);
    if ($vendor->agreement) Storage::delete($vendor->agreement);

    if ($vendor->attachments) {
        $attachments = json_decode($vendor->attachments, true);
        foreach ($attachments as $file) {
            Storage::delete($file);
        }
    }

    if ($vendor->kyc_documents) {
        $kycDocs = json_decode($vendor->kyc_documents, true);
        foreach ($kycDocs as $file) {
            Storage::delete($file);
        }
    }

    $vendor->delete();

    return response()->json([
        'message' => 'Vendor deleted successfully'
    ]);
}



    // Column headers used by the sample template, export, and import, so
    // all three always stay in lockstep — what you export/download is
    // exactly what you can re-import (same pattern as Item Master).
    private function importExportColumns(): array
    {
        return [
            'Vendor ID', 'Vendor Name', 'Company', 'Contact Person', 'Email', 'Phone',
            'Country', 'Currency', 'Rating', 'Status', 'Vendor Type', 'GST Number',
            'Business Registration', 'Business Number', 'Billing Address',
            'Shipping Address', 'Bank Name', 'Account Number', 'IFSC Code', 'Branch', 'Notes',
        ];
    }

    private function importColumnMap(): array
    {
        return [
            'vendor id' => 'vendor_id',
            'vendor name' => 'vendor_name',
            'company' => 'company',
            'contact person' => 'contact_person',
            'email' => 'email',
            'phone' => 'phone',
            'country' => 'country',
            'currency' => 'currency',
            'rating' => 'rating',
            'status' => 'status',
            'vendor type' => 'vendor_type',
            'gst number' => 'gst_number',
            'business registration' => 'business_registration',
            'business number' => 'business_number',
            'billing address' => 'billing_address',
            'shipping address' => 'shipping_address',
            'bank name' => 'bank_name',
            'account number' => 'account_number',
            'ifsc code' => 'ifsc_code',
            'branch' => 'branch',
            'notes' => 'notes',
        ];
    }

    // Downloadable CSV showing the exact columns/format the importer expects.
    public function sampleTemplate()
    {
        $columns = $this->importExportColumns();
        $sampleRow = [
            'VEN-0001', 'Acme Supplies', 'Acme Supplies Pvt Ltd', 'Ravi Kumar', 'ravi@acmesupplies.com',
            '+91 9876543210', 'India', 'INR', 'Standard', 'Active', 'Manufacturer', '27ABCDE1234F1Z5',
            '', '', '221B Industrial Area, Pune', '221B Industrial Area, Pune', 'HDFC Bank',
            '', '', 'Pune Branch', '',
        ];

        return response()->streamDownload(function () use ($columns, $sampleRow) {
            $out = fopen('php://output', 'w');
            fputcsv($out, $columns);
            fputcsv($out, $sampleRow);
            fclose($out);
        }, 'vendor_sample_template.csv', ['Content-Type' => 'text/csv']);
    }

    // Export every vendor belonging to the current user to CSV.
    public function export()
    {
        $columns = $this->importExportColumns();
        $userId = Auth::id();

        return response()->streamDownload(function () use ($columns, $userId) {
            $out = fopen('php://output', 'w');
            fputcsv($out, $columns);

            Vendor::where('user_id', $userId)
                ->orderBy('vendor_name')
                ->chunk(200, function ($chunk) use ($out) {
                    foreach ($chunk as $v) {
                        fputcsv($out, [
                            $v->vendor_id, $v->vendor_name, $v->company, $v->contact_person, $v->email,
                            $v->phone, $v->country, $v->currency, $v->rating, $v->status, $v->vendor_type,
                            $v->gst_number, $v->business_registration, $v->business_number,
                            $v->billing_address, $v->shipping_address, $v->bank_name, $v->account_number,
                            $v->ifsc_code, $v->branch, $v->notes,
                        ]);
                    }
                });

            fclose($out);
        }, 'vendors_export_' . now()->format('Y-m-d_His') . '.csv', ['Content-Type' => 'text/csv']);
    }

    // Bulk-create vendors from an uploaded CSV. Header-based column mapping
    // (rather than the old fixed-position reading) so a reordered or
    // partial column set still imports correctly. Duplicate vendor_id (or,
    // failing that, vendor_name) rows are skipped, so re-running the same
    // file is safe.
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
        // and fails every row.
        $header = array_map(fn ($h) => strtolower(trim(preg_replace('/^\xEF\xBB\xBF/', '', (string) $h))), $headerRow);

        // If literally none of the header cells matched a recognized
        // column, the file doesn't match the expected format at all (wrong
        // template, unsupported delimiter, stray encoding) — one clear
        // message here beats a wall of per-row "required field" errors
        // that all trace back to the same root cause.
        if (empty(array_intersect($header, array_keys($columnMap)))) {
            fclose($handle);
            return response()->json([
                'message' => 'None of the columns in this file were recognized. Please use the "Sample Format" download as your starting point — column headers must match it (e.g. "Vendor Name", "Email").',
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

            $label = $data['vendor_name'] ?? ($data['company'] ?? "Row {$rowNumber}");

            if (empty($data['vendor_name']) && empty($data['company'])) {
                $summary['failed']++;
                $summary['errors'][] = ['row' => $rowNumber, 'vendor_name' => $label, 'messages' => ['Vendor Name or Company is required']];
                continue;
            }

            $existing = null;
            if (!empty($data['vendor_id'])) {
                $existing = Vendor::where('user_id', $userId)->where('vendor_id', $data['vendor_id'])->first();
            }
            if (!$existing && !empty($data['vendor_name'])) {
                $existing = Vendor::where('user_id', $userId)
                    ->whereRaw('LOWER(vendor_name) = ?', [strtolower($data['vendor_name'])])
                    ->first();
            }

            if ($existing) {
                $summary['skipped']++;
                $summary['duplicates'][] = [
                    'row' => $rowNumber,
                    'vendor_name' => $label,
                    'action' => 'skipped',
                    'matched' => $existing->vendor_id
                        ? "existing vendor ID {$existing->vendor_id}"
                        : "existing vendor named \"{$existing->vendor_name}\"",
                ];
                continue;
            }

            try {
                $data['user_id'] = $userId;
                Vendor::create($data);
                $summary['imported']++;
            } catch (\Exception $e) {
                $summary['failed']++;
                $summary['errors'][] = ['row' => $rowNumber, 'vendor_name' => $label, 'messages' => [$e->getMessage()]];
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
