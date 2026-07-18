<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>Purchase Order - {{ $po->po_number }}</title>

<style>
    body {
        font-family: Arial, sans-serif;
        margin: 0;
        padding: 0;
        color: #333;
        background: #fff;
    }

    .page {
        width: 100%;
        display: flex;
        justify-content: center;
    }

    .container {
        width: 700px;
        padding: 25px;
    }

    p {
        margin: 4px 0;
        font-size: 13px;
        line-height: 1.6;
    }

    .header-row {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        border-bottom: 2px solid #1f2d3d;
        padding-bottom: 16px;
        margin-bottom: 20px;
    }

    .header-row h1 {
        margin: 0;
        font-size: 24px;
        letter-spacing: 1px;
        color: #1f2d3d;
    }

    .header-row .po-number {
        margin: 4px 0;
        font-size: 13px;
        color: #666;
    }

    .status-badge {
        display: inline-block;
        margin-top: 4px;
        padding: 3px 10px;
        border-radius: 4px;
        font-size: 11px;
        font-weight: bold;
        background: #eef1f4;
        color: #1f2d3d;
    }

    .company-block {
        text-align: right;
        font-size: 12px;
        color: #555;
    }

    .section {
        margin-top: 24px;
    }

    .title {
        font-size: 12px;
        font-weight: bold;
        margin-bottom: 8px;
        color: #888;
        text-transform: uppercase;
        letter-spacing: 0.5px;
    }

    .two-col {
        width: 100%;
        border-collapse: collapse;
    }

    .two-col td {
        width: 50%;
        vertical-align: top;
        border: 1px solid #ddd;
        padding: 12px;
        font-size: 13px;
    }

    .dates-row {
        width: 100%;
        border-collapse: collapse;
        margin-top: 20px;
    }

    .dates-row td {
        padding: 0 20px 0 0;
        font-size: 13px;
        vertical-align: top;
    }

    .dates-row .label {
        display: block;
        font-size: 11px;
        color: #888;
        text-transform: uppercase;
        margin-bottom: 2px;
    }

    .items-table {
        width: 100%;
        border-collapse: collapse;
    }

    .items-table th {
        background: #1f2d3d;
        color: #fff;
        padding: 10px;
        text-align: left;
        font-size: 12px;
    }

    .items-table td {
        border: 1px solid #ddd;
        padding: 10px;
        font-size: 12px;
    }

    .items-table td.num,
    .items-table th.num {
        text-align: right;
    }

    .items-table tr:nth-child(even) {
        background: #f9f9f9;
    }

    .line-status {
        font-size: 11px;
        font-weight: bold;
        padding: 2px 8px;
        border-radius: 4px;
        display: inline-block;
    }

    .line-status.received { background: #e6f4ea; color: #1e7e34; }
    .line-status.partial { background: #fff4e0; color: #a15c00; }
    .line-status.pending { background: #f0f0f0; color: #666; }

    .totals-table {
        width: 260px;
        margin-left: auto;
        margin-top: 12px;
        border-collapse: collapse;
    }

    .totals-table td {
        padding: 6px 10px;
        font-size: 13px;
    }

    .totals-table td:first-child {
        color: #555;
    }

    .totals-table td:last-child {
        text-align: right;
    }

    .totals-table .grand-total td {
        border-top: 2px solid #1f2d3d;
        font-weight: bold;
        font-size: 14px;
        padding-top: 10px;
    }

    .footer {
        margin-top: 40px;
        padding-top: 15px;
        border-top: 1px solid #eee;
        font-size: 13px;
        line-height: 1.7;
    }
</style>
</head>

<body>

<div class="page">
<div class="container">

    <!-- HEADER -->
    <div class="header-row">
        <div>
            <h1>PURCHASE ORDER</h1>
            <p class="po-number">Purchase Order# <strong>{{ $po->po_number }}</strong></p>
            <span class="status-badge">{{ $po->status ?? 'N/A' }}</span>
        </div>
        <div class="company-block">
            <p><strong>{{ $company?->company ?? 'N/A' }}</strong></p>
            @if($company?->email) <p>{{ $company->email }}</p> @endif
            @if($company?->phone) <p>{{ $company->phone }}</p> @endif
        </div>
    </div>

    <!-- DATES -->
    <table class="dates-row">
        <tr>
            <td>
                <span class="label">Order Date</span>
                {{ $po->created_at ? \Carbon\Carbon::parse($po->created_at)->format('d M Y') : 'N/A' }}
            </td>
            <td>
                <span class="label">Expected Delivery</span>
                {{ $po->expected_date ? \Carbon\Carbon::parse($po->expected_date)->format('d M Y') : 'N/A' }}
            </td>
            <td>
                <span class="label">Payment Terms</span>
                {{ $po->payment_terms ?? 'N/A' }}
            </td>
            <td>
                <span class="label">Type</span>
                {{ $po->type ?? 'N/A' }}
            </td>
        </tr>
    </table>

    <!-- VENDOR / DELIVERY ADDRESS -->
    <div class="section">
        <table class="two-col">
            <tr>
                <td>
                    <div class="title">Vendor</div>
                    <p><strong>{{ $po->vendor ?? 'N/A' }}</strong></p>
                    @if($po->site) <p>Site: {{ $po->site }}</p> @endif
                    @if($po->contact) <p>Contact: {{ $po->contact }}</p> @endif
                    <p>Bill To: {{ $po->bill_to ?? 'N/A' }}</p>
                </td>
                <td>
                    <div class="title">Delivery Address</div>
                    <p>{{ $po->ship_to ?? 'N/A' }}</p>
                </td>
            </tr>
        </table>
    </div>

    <!-- ITEMS -->
    <div class="section">
        <div class="title">Items &amp; Description</div>

        <table class="items-table">
            <thead>
                <tr>
                    <th style="width:20%;">Item</th>
                    <th class="num" style="width:12%;">Ordered</th>
                    <th style="width:15%;">Status</th>
                    <th class="num" style="width:15%;">Rate</th>
                    <th class="num" style="width:15%;">Total</th>
                </tr>
            </thead>
            <tbody>
                @forelse($po->lines as $line)
                @php
                    $ordered = (float) ($line->quantity ?? 0);
                    $received = (float) ($line->received_quantity ?? 0);
                    if ($ordered > 0 && $received >= $ordered) {
                        $statusClass = 'received';
                        $statusLabel = 'Received';
                    } elseif ($received > 0) {
                        $statusClass = 'partial';
                        $statusLabel = 'Partial';
                    } else {
                        $statusClass = 'pending';
                        $statusLabel = 'Pending';
                    }
                @endphp
                <tr>
                    <td>
                        <strong>{{ $line->item_code ?? '-' }}</strong><br>
                        <span style="color:#777;">{{ $line->description ?? '-' }}</span>
                    </td>
                    <td class="num">{{ number_format($ordered, 0) }} {{ $line->uom ?? 'Each' }}</td>
                    <td><span class="line-status {{ $statusClass }}">{{ $statusLabel }}</span></td>
                    <td class="num">{{ number_format($line->unit_price ?? 0, 2) }}</td>
                    <td class="num">{{ number_format($line->total ?? 0, 2) }}</td>
                </tr>
                @empty
                <tr>
                    <td colspan="5" style="text-align:center; color:#888;">No line items</td>
                </tr>
                @endforelse
            </tbody>
        </table>

        <table class="totals-table">
            <tr>
                <td>Subtotal</td>
                <td>{{ $po->currency ?? '' }} {{ number_format($po->subtotal ?? 0, 2) }}</td>
            </tr>
            <tr>
                <td>Tax</td>
                <td>{{ $po->currency ?? '' }} {{ number_format($po->tax ?? 0, 2) }}</td>
            </tr>
            <tr class="grand-total">
                <td>Grand Total</td>
                <td>{{ $po->currency ?? '' }} {{ number_format($po->total ?? 0, 2) }}</td>
            </tr>
        </table>
    </div>

    @if($po->description || $po->notes)
    <!-- NOTES -->
    <div class="section">
        <div class="title">Notes</div>
        @if($po->description)
            <p><strong>Subject:</strong> {{ $po->description }}</p>
        @endif
        @if($po->notes)
            <p>{{ $po->notes }}</p>
        @endif
    </div>
    @endif

    <!-- FOOTER -->
    <div class="footer">
        <p>This is a system-generated purchase order.</p>
    </div>

</div>
</div>

</body>
</html>
