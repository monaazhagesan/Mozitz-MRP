<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>Purchase Order - {{ $po->po_number }}</title>

<style>
    @php
        $statusColors = [
            'Approved' => ['bg' => '#e8f0fe', 'fg' => '#1a56c4'],
            'Partial' => ['bg' => '#fff4e0', 'fg' => '#a15c00'],
            'Completed' => ['bg' => '#e6f4ea', 'fg' => '#1e7e34'],
            'Cancel' => ['bg' => '#fce8e6', 'fg' => '#c5221f'],
            'Awaiting Approval' => ['bg' => '#f1f3f4', 'fg' => '#5f6368'],
        ];
        $statusColor = $statusColors[$po->status] ?? ['bg' => '#f1f3f4', 'fg' => '#5f6368'];
    @endphp

    * {
        box-sizing: border-box;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
    }

    body {
        font-family: 'Segoe UI', Arial, sans-serif;
        margin: 0;
        padding: 0;
        color: #2c333a;
        background: #f3f4f6;
        -webkit-font-smoothing: antialiased;
    }

    @media print {
        .page { padding: 0; }
        .container { box-shadow: none; border-radius: 0; width: 100%; }
    }

    .page {
        width: 100%;
        display: flex;
        justify-content: center;
        padding: 32px 0;
    }

    .container {
        width: 760px;
        background: #ffffff;
        border-radius: 10px;
        box-shadow: 0 1px 3px rgba(0,0,0,0.08), 0 8px 24px rgba(0,0,0,0.06);
        overflow: hidden;
    }

    .accent-bar {
        height: 6px;
        background: linear-gradient(90deg, #16233d, #2c4a7c);
    }

    .content {
        padding: 36px 40px 32px;
    }

    p { margin: 4px 0; font-size: 13px; line-height: 1.6; }

    /* HEADER */
    .header-row {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        padding-bottom: 22px;
        margin-bottom: 26px;
        border-bottom: 1px solid #e8eaed;
    }

    .brand-mark {
        width: 42px;
        height: 42px;
        border-radius: 9px;
        background: linear-gradient(135deg, #16233d, #2c4a7c);
        color: #fff;
        font-weight: 700;
        font-size: 16px;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-bottom: 12px;
    }

    .header-row h1 {
        margin: 0 0 4px;
        font-size: 22px;
        font-weight: 700;
        letter-spacing: 0.5px;
        color: #16233d;
    }

    .header-row .po-number {
        margin: 0 0 10px;
        font-size: 12.5px;
        color: #6b7280;
    }

    .status-badge {
        display: inline-block;
        padding: 4px 12px;
        border-radius: 20px;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.3px;
        background: {{ $statusColor['bg'] }};
        color: {{ $statusColor['fg'] }};
    }

    .company-block {
        text-align: right;
        font-size: 12px;
        color: #6b7280;
    }

    .company-block .company-name {
        font-size: 14px;
        font-weight: 700;
        color: #16233d;
        margin-bottom: 4px;
    }

    /* META STRIP */
    .meta-strip {
        width: 100%;
        border-collapse: collapse;
        background: #f8f9fb;
        border-radius: 8px;
        margin-bottom: 24px;
    }

    .meta-strip td {
        padding: 14px 18px;
        font-size: 13px;
        vertical-align: top;
        border-right: 1px solid #e8eaed;
    }

    .meta-strip td:last-child { border-right: none; }

    .meta-strip .label {
        display: block;
        font-size: 10px;
        color: #9aa0a6;
        text-transform: uppercase;
        letter-spacing: 0.6px;
        margin-bottom: 4px;
        font-weight: 600;
    }

    .meta-strip .value {
        font-weight: 600;
        color: #16233d;
    }

    /* CARDS */
    .card-row {
        width: 100%;
        border-collapse: separate;
        border-spacing: 12px 0;
        margin: 0 -12px 24px;
    }

    .card-row td {
        width: 50%;
        vertical-align: top;
        border: 1px solid #e8eaed;
        border-left: 3px solid #2c4a7c;
        border-radius: 6px;
        padding: 16px;
        font-size: 13px;
    }

    .card-title {
        font-size: 10.5px;
        font-weight: 700;
        margin-bottom: 8px;
        color: #9aa0a6;
        text-transform: uppercase;
        letter-spacing: 0.6px;
    }

    .card-row .primary-name {
        font-size: 14px;
        font-weight: 700;
        color: #16233d;
        margin-bottom: 4px;
    }

    /* ITEMS TABLE */
    .section-title {
        font-size: 10.5px;
        font-weight: 700;
        margin-bottom: 10px;
        color: #9aa0a6;
        text-transform: uppercase;
        letter-spacing: 0.6px;
    }

    .items-table {
        width: 100%;
        border-collapse: collapse;
        border-radius: 8px;
        overflow: hidden;
    }

    .items-table th {
        background: #16233d;
        color: #fff;
        padding: 11px 12px;
        text-align: left;
        font-size: 11.5px;
        font-weight: 600;
        letter-spacing: 0.2px;
    }

    .items-table td {
        border-bottom: 1px solid #eef0f2;
        padding: 12px;
        font-size: 12.5px;
    }

    .items-table tbody tr:last-child td { border-bottom: none; }

    .items-table td.num, .items-table th.num { text-align: right; }

    .items-table tbody tr:nth-child(even) { background: #fafbfc; }

    .line-status {
        font-size: 10.5px;
        font-weight: 700;
        padding: 3px 10px;
        border-radius: 20px;
        display: inline-block;
    }

    .line-status.received { background: #e6f4ea; color: #1e7e34; }
    .line-status.partial { background: #fff4e0; color: #a15c00; }
    .line-status.pending { background: #f1f3f4; color: #5f6368; }

    /* TOTALS */
    .totals-wrap {
        display: flex;
        justify-content: flex-end;
        margin-top: 18px;
    }

    .totals-table {
        width: 280px;
        border-collapse: collapse;
        background: #f8f9fb;
        border-radius: 8px;
        overflow: hidden;
    }

    .totals-table td {
        padding: 9px 18px;
        font-size: 13px;
    }

    .totals-table td:first-child { color: #6b7280; }
    .totals-table td:last-child { text-align: right; font-weight: 600; color: #16233d; }

    .totals-table .grand-total {
        background: #16233d;
    }

    .totals-table .grand-total td {
        color: #fff;
        font-weight: 700;
        font-size: 15px;
        padding: 13px 18px;
    }

    .totals-table .grand-total td:first-child { color: #cbd5e1; font-weight: 600; }
    .totals-table .grand-total td:last-child { color: #fff; }

    /* NOTES */
    .notes-box {
        margin-top: 24px;
        padding: 14px 16px;
        background: #f8f9fb;
        border-radius: 6px;
        font-size: 12.5px;
    }

    /* SIGNATURE */
    .signature-row {
        width: 100%;
        border-collapse: collapse;
        margin-top: 48px;
    }

    .signature-row td {
        width: 50%;
        padding-top: 32px;
        border-top: 1px solid #d1d5db;
        font-size: 11.5px;
        color: #6b7280;
    }

    .signature-row td:first-child { padding-right: 30px; }
    .signature-row td:last-child { padding-left: 30px; }

    /* FOOTER */
    .footer {
        margin-top: 32px;
        padding-top: 14px;
        border-top: 1px solid #eef0f2;
        font-size: 11px;
        color: #9aa0a6;
        text-align: center;
    }
</style>
</head>

<body>

<div class="page">
<div class="container">
    <div class="accent-bar"></div>
    <div class="content">

        <!-- HEADER -->
        <div class="header-row">
            <div>
                <div class="brand-mark">PO</div>
                <h1>PURCHASE ORDER</h1>
                <p class="po-number">Order # <strong>{{ $po->po_number }}</strong></p>
                <span class="status-badge">{{ $po->status ?? 'N/A' }}</span>
            </div>
            <div class="company-block">
                <p class="company-name">{{ $company?->company ?? 'N/A' }}</p>
                @if($company?->email) <p>{{ $company->email }}</p> @endif
                @if($company?->phone) <p>{{ $company->phone }}</p> @endif
            </div>
        </div>

        <!-- META -->
        <table class="meta-strip">
            <tr>
                <td>
                    <span class="label">Order Date</span>
                    <span class="value">{{ $po->created_at ? \Carbon\Carbon::parse($po->created_at)->format('d M Y') : 'N/A' }}</span>
                </td>
                <td>
                    <span class="label">Expected Delivery</span>
                    <span class="value">{{ $po->expected_date ? \Carbon\Carbon::parse($po->expected_date)->format('d M Y') : 'N/A' }}</span>
                </td>
                <td>
                    <span class="label">Payment Terms</span>
                    <span class="value">{{ $po->payment_terms ?? 'N/A' }}</span>
                </td>
                <td>
                    <span class="label">Type</span>
                    <span class="value">{{ $po->type ?? 'N/A' }}</span>
                </td>
            </tr>
        </table>

        <!-- VENDOR / DELIVERY ADDRESS -->
        <table class="card-row">
            <tr>
                <td>
                    <div class="card-title">Vendor</div>
                    <div class="primary-name">{{ $po->vendor ?? 'N/A' }}</div>
                    @if($po->site) <p>Site: {{ $po->site }}</p> @endif
                    @if($po->contact) <p>Contact: {{ $po->contact }}</p> @endif
                    <p>Bill To: {{ $po->bill_to ?? 'N/A' }}</p>
                </td>
                <td>
                    <div class="card-title">Delivery Address</div>
                    <p>{{ $po->ship_to ?? 'N/A' }}</p>
                </td>
            </tr>
        </table>

        <!-- ITEMS -->
        <div class="section-title">Items &amp; Description</div>

        <table class="items-table">
            <thead>
                <tr>
                    <th style="width:24%;">Item</th>
                    <th class="num" style="width:14%;">Ordered</th>
                    <th style="width:16%;">Status</th>
                    <th class="num" style="width:16%;">Rate</th>
                    <th class="num" style="width:16%;">Total</th>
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
                        <span style="color:#8a9099;">{{ $line->description ?? '-' }}</span>
                    </td>
                    <td class="num">{{ number_format($ordered, 0) }} {{ $line->uom ?? 'Each' }}</td>
                    <td><span class="line-status {{ $statusClass }}">{{ $statusLabel }}</span></td>
                    <td class="num">{{ number_format($line->unit_price ?? 0, 2) }}</td>
                    <td class="num">{{ number_format($line->total ?? 0, 2) }}</td>
                </tr>
                @empty
                <tr>
                    <td colspan="5" style="text-align:center; color:#9aa0a6; padding:24px;">No line items</td>
                </tr>
                @endforelse
            </tbody>
        </table>

        <div class="totals-wrap">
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
        <div class="notes-box">
            @if($po->description)
                <p><strong>Subject:</strong> {{ $po->description }}</p>
            @endif
            @if($po->notes)
                <p>{{ $po->notes }}</p>
            @endif
        </div>
        @endif

        <!-- SIGNATURE -->
        <table class="signature-row">
            <tr>
                <td>Prepared By</td>
                <td>Authorized Signatory</td>
            </tr>
        </table>

        <!-- FOOTER -->
        <div class="footer">
            <p>This is a system-generated purchase order — {{ $company?->company ?? 'Mozitzsuite' }}</p>
        </div>

    </div>
</div>
</div>

</body>
</html>
