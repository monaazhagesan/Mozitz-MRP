<?php

namespace App\Http\Controllers;

use App\Models\DeliveryChallan;
use App\Models\OrderPackage;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Customer;
use App\Models\InventoryStock;
use App\Models\StockTransaction;
use App\Models\User;
use App\Services\BatchStockService;
use App\Services\InventoryStockGuard;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Auth;

class DeliveryChallanController extends Controller
{
    public function __construct()
    {
        $this->middleware('web');
    }

    public function index()
    {
        return DeliveryChallan::where('user_id', Auth::id())
            ->latest()
            ->get();
    }

    public function show($id)
    {
        return DeliveryChallan::where('user_id', Auth::id())
            ->findOrFail($id);
    }

    // Shapes everything the "Create Invoice" prefill flow needs, so the
    // frontend doesn't have to do DC-specific field mapping beyond what
    // it already does for a normal customer/item selection. DC -> Order
    // has no FK (order_number is a loose string match, same looseness as
    // other cross-references in this app), and DC items carry no
    // pricing, so rate/tax is joined in from OrderItem by item_code.
    public function invoiceData($id)
    {
        $dc = DeliveryChallan::where('user_id', Auth::id())->findOrFail($id);

        $order = Order::where('user_id', Auth::id())
            ->where('order_no', $dc->order_number)
            ->first();

        $customer = null;
        if ($order && $order->customer_id) {
            $customer = Customer::where('user_id', Auth::id())
                ->where('id', $order->customer_id)
                ->first();
        }

        $orderItemsByCode = $order
            ? OrderItem::where('order_id', $order->id)->get()->keyBy('item_code')
            : collect();

        $items = collect($dc->items ?? [])->map(function ($item) use ($orderItemsByCode) {
            $itemCode = $item['item_code'] ?? null;
            $orderItem = $itemCode ? $orderItemsByCode->get($itemCode) : null;
            $rate = $orderItem ? (float) $orderItem->rate : 0;
            $qty = (float) ($item['packed_quantity'] ?? 0);

            return [
                'description' => $item['item_name'] ?? $itemCode ?? '',
                'hsn' => '',
                'material' => $itemCode ?? '',
                'batch_number' => $item['batch_number'] ?? null,
                'quantity' => $qty,
                'rate' => $rate,
                'amount' => $qty * $rate,
                'sgst_percent' => 9,
                'cgst_percent' => 9,
                'igst_percent' => 0,
                'vat_percent' => 0,
                'sales_tax_percent' => 0,
            ];
        })->values();

        return response()->json([
            'dc_number' => $dc->dc_number,
            'order_reference' => $dc->order_number,
            'customer' => $customer ? [
                'id' => $customer->id,
                'customer_name' => $customer->customer_name,
                'gst_number' => $customer->gst_number,
                'billing_address' => $customer->billing_address,
                'address_line1' => $customer->address_line1,
                'address_line2' => $customer->address_line2,
                'city' => $customer->city,
                'state' => $customer->state,
                'postal_code' => $customer->postal_code,
                'country' => $customer->country,
                'same_as_billing' => $customer->same_as_billing,
                'shipping_address' => $customer->shipping_address,
                'shipping_address_line1' => $customer->shipping_address_line1,
                'shipping_address_line2' => $customer->shipping_address_line2,
                'shipping_city' => $customer->shipping_city,
                'shipping_state' => $customer->shipping_state,
                'shipping_postal_code' => $customer->shipping_postal_code,
                'shipping_country' => $customer->shipping_country,
                'mobile' => $customer->mobile,
                'phone' => $customer->phone,
                'email' => $customer->email,
                'contact_person' => $customer->contact_person,
                'currency' => $customer->currency,
            ] : [
                'customer_name' => $dc->customer_name,
            ],
            'items' => $items,
        ]);
    }

    // Mirrors InvoiceController::generateInvoiceNumber() — same
    // lockForUpdate + regex-parse-trailing-digits pattern, just with the
    // DC/ prefix, so numbering stays safe under concurrency the same way.
    private function generateDeliveryChallanNumber(): string
    {
        $prefix = 'DC/' . now()->year . '/';

        $lastNumber = DeliveryChallan::where('user_id', Auth::id())
            ->where('dc_number', 'like', "{$prefix}%")
            ->lockForUpdate()
            ->orderByDesc('dc_number')
            ->value('dc_number');

        $nextSeq = 1;
        if ($lastNumber && preg_match('/(\d+)$/', $lastNumber, $m)) {
            $nextSeq = ((int) $m[1]) + 1;
        }

        return $prefix . str_pad((string) $nextSeq, 3, '0', STR_PAD_LEFT);
    }

    // Generates a Delivery Challan from an already-shipped Package: copies
    // its items/order info, assigns a DC number, and — this is the actual
    // point outbound stock finally gets deducted, since neither Order nor
    // OrderPackage do that anywhere today — decrements InventoryStock for
    // each item using the same lock -> clamp -> save -> StockTransaction
    // audit pattern as MaterialIssueController::store().
    public function store(Request $request)
    {
        $request->validate([
            'order_package_id' => 'required',
            'batch_selections' => 'sometimes|array',
        ]);

        DB::beginTransaction();

        try {
            $package = OrderPackage::where('user_id', Auth::id())
                ->lockForUpdate()
                ->findOrFail($request->order_package_id);

            if (!in_array($package->status, ['shipped', 'delivered'])) {
                DB::rollBack();
                return response()->json([
                    'message' => 'Only a shipped package can generate a Delivery Challan.',
                ], 422);
            }

            if (DeliveryChallan::where('order_package_id', $package->id)->exists()) {
                DB::rollBack();
                return response()->json([
                    'message' => 'A Delivery Challan has already been generated for this package.',
                ], 422);
            }

            // order_packages has no working order_id FK — look the Order up
            // by order_number, same as OrderPackageController::update() does.
            $order = Order::where('order_no', $package->order_number)
                ->where('user_id', Auth::id())
                ->first();

            $items = is_array($package->items) ? $package->items : (json_decode($package->items, true) ?: []);

            // Validate every line can actually be dispatched before touching
            // any of them — a partially-applied Delivery Challan (some
            // items dispatched, one silently short) would be worse than
            // rejecting the whole thing up front.
            $errors = [];
            foreach ($items as $item) {
                $itemCode = $item['item_code'] ?? null;
                $packedQty = (float) ($item['packed_quantity'] ?? 0);
                if (!$itemCode || $packedQty <= 0) {
                    continue;
                }

                $stock = InventoryStock::where('user_id', Auth::id())->where('item_code', $itemCode)->first();
                if ($stock && InventoryStockGuard::wouldGoNegative($stock, -$packedQty)) {
                    $errors[] = ['item_code' => $itemCode, 'message' => InventoryStockGuard::message($stock, -$packedQty)];
                }
            }

            if (!empty($errors)) {
                DB::rollBack();
                return response()->json([
                    'message' => 'This transaction cannot be completed because it would result in negative inventory. Please verify the available stock quantity before proceeding.',
                    'errors' => $errors,
                ], 422);
            }

            $dcNumber = $this->generateDeliveryChallanNumber();

            foreach ($items as $index => $item) {
                $itemCode = $item['item_code'] ?? null;
                $packedQty = (float) ($item['packed_quantity'] ?? 0);

                if (!$itemCode || $packedQty <= 0) {
                    continue;
                }

                $stock = InventoryStock::where('user_id', Auth::id())
                    ->where('item_code', $itemCode)
                    ->lockForUpdate()
                    ->first();

                if ($stock) {
                    // Already validated above — no more max(0, …) masking a
                    // shortfall that should have been blocked instead.
                    $stock->quantity_on_hand = (float) $stock->quantity_on_hand - $packedQty;
                    $stock->save();
                }

                // Draws down the Batch Master (item_batches) alongside the
                // aggregate stock decrement above — a no-op for items
                // without batch tracking enabled. Manual pick if the user
                // chose one, otherwise FEFO across the item's batches. The
                // breakdown returned here is what actually went out, so
                // it's recorded against this DC everywhere the batch needs
                // to be traceable later (the transaction ledger, the DC's
                // own item line, and from there the invoice).
                $drawn = BatchStockService::consume(
                    $itemCode,
                    $packedQty,
                    $request->input("batch_selections.$itemCode"),
                    null,
                    'Delivery Challan',
                    $dcNumber
                );
                $batchNumber = !empty($drawn) ? implode(', ', array_column($drawn, 'batch_number')) : null;

                StockTransaction::create([
                    'user_id' => Auth::id(),
                    'item_code' => $itemCode,
                    'transaction_type' => 'Delivery',
                    'reference_type' => 'Delivery Challan',
                    'reference_number' => $dcNumber,
                    'batch_number' => $batchNumber,
                    'quantity' => -$packedQty,
                    'transaction_date' => now(),
                    'notes' => "Delivered {$packedQty} via package {$package->package_slip}",
                ]);

                $items[$index]['batch_number'] = $batchNumber;
            }

            $dc = DeliveryChallan::create([
                'user_id' => Auth::id(),
                'dc_number' => $dcNumber,
                'order_package_id' => $package->id,
                'order_number' => $package->order_number,
                'customer_name' => $package->customer_name,
                'dc_date' => now()->toDateString(),
                'carrier' => $package->carrier,
                'transporter_name' => $order->transporter_name ?? null,
                'vehicle_no' => $order->vehicle_no ?? null,
                'items' => $items,
            ]);

            DB::commit();

            return response()->json($dc, 201);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['error' => $e->getMessage()], 500);
        }
    }

    public function generatePDF(Request $request)
    {
        $dc = DeliveryChallan::where('user_id', Auth::id())
            ->where('dc_number', $request->input('dcNumber'))
            ->first();

        if (!$dc) {
            return response()->json(['error' => 'Delivery Challan not found'], 404);
        }

        $company = User::find($dc->user_id);

        $html = view('pdf.delivery-challan', compact('dc', 'company'))->render();

        return response()->json(['html' => $html]);
    }
}
