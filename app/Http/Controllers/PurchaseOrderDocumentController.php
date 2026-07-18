<?php

namespace App\Http\Controllers;

use App\Models\PurchaseOrderDocument;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class PurchaseOrderDocumentController extends Controller
{
    public function __construct()
    {
        $this->middleware('web');
    }

    public function index(Request $request)
    {
        $query = PurchaseOrderDocument::query();

        if ($request->filled('po_id')) {
            $query->where('po_id', $request->query('po_id'));
        }

        return response()->json($query->latest()->get());
    }

    public function store(Request $request)
    {
        $request->validate([
            'po_id' => 'required|string|exists:purchase_orders,id',
            // 51200 KB = 50 MB, matches the client-side check.
            'file' => 'required|file|max:51200',
        ]);

        $file = $request->file('file');
        $path = $file->store('purchase-orders/documents');

        $document = PurchaseOrderDocument::create([
            'po_id' => $request->po_id,
            'file_name' => $file->getClientOriginalName(),
            'file_path' => $path,
            'file_size' => $file->getSize(),
            'mime_type' => $file->getClientMimeType(),
        ]);

        return response()->json($document, 201);
    }

    public function destroy($id)
    {
        $document = PurchaseOrderDocument::findOrFail($id);

        Storage::delete($document->file_path);
        $document->delete();

        return response()->json(['message' => 'Document deleted successfully']);
    }
}
