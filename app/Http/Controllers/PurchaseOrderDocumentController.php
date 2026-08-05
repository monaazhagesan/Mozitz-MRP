<?php

namespace App\Http\Controllers;

use App\Models\PurchaseOrderDocument;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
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

    /**
     * Streams a previously-uploaded PO document back for viewing (inline)
     * or downloading (?download=1) — mirrors VendorController::downloadFile.
     * Authorized by checking the document's parent PO belongs to the
     * requesting user, since PurchaseOrderDocument itself carries no
     * user_id.
     */
    public function download(Request $request, $id)
    {
        $document = PurchaseOrderDocument::with('purchaseOrder')->findOrFail($id);

        if (!$document->purchaseOrder || $document->purchaseOrder->user_id !== Auth::id()) {
            abort(404, 'Document not found');
        }

        if (!Storage::exists($document->file_path)) {
            abort(404, 'File not found');
        }

        return $request->boolean('download')
            ? Storage::download($document->file_path, $document->file_name)
            : Storage::response($document->file_path, $document->file_name);
    }

    public function destroy($id)
    {
        $document = PurchaseOrderDocument::findOrFail($id);

        Storage::delete($document->file_path);
        $document->delete();

        return response()->json(['message' => 'Document deleted successfully']);
    }
}
