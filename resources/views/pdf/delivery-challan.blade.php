<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>Delivery Challan - {{ $dc->dc_number }}</title>

<style>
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

    .header-row .doc-number {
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
        background: #e6f4ea;
        color: #1e7e34;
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
                <div class="brand-mark">DC</div>
                <h1>DELIVERY CHALLAN</h1>
                <p class="doc-number">DC # <strong>{{ $dc->dc_number }}</strong></p>
                <span class="status-badge">Delivered</span>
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
                    <span class="label">DC Date</span>
                    <span class="value">{{ $dc->dc_date ? \Carbon\Carbon::parse($dc->dc_date)->format('d M Y') : 'N/A' }}</span>
                </td>
                <td>
                    <span class="label">Order Reference</span>
                    <span class="value">{{ $dc->order_number ?? 'N/A' }}</span>
                </td>
                <td>
                    <span class="label">Carrier</span>
                    <span class="value">{{ $dc->carrier ?? 'N/A' }}</span>
                </td>
                <td>
                    <span class="label">Vehicle No</span>
                    <span class="value">{{ $dc->vehicle_no ?? 'N/A' }}</span>
                </td>
            </tr>
        </table>

        <!-- CUSTOMER / TRANSPORTER -->
        <table class="card-row">
            <tr>
                <td>
                    <div class="card-title">Delivered To</div>
                    <div class="primary-name">{{ $dc->customer_name ?? 'N/A' }}</div>
                </td>
                <td>
                    <div class="card-title">Transporter</div>
                    <p>{{ $dc->transporter_name ?? 'N/A' }}</p>
                </td>
            </tr>
        </table>

        <!-- ITEMS -->
        <div class="section-title">Items Delivered</div>

        <table class="items-table">
            <thead>
                <tr>
                    <th style="width:32%;">Description</th>
                    <th style="width:16%;">Item Code</th>
                    <th style="width:16%;">Batch</th>
                    <th class="num" style="width:18%;">Ordered Qty</th>
                    <th class="num" style="width:18%;">Delivered Qty</th>
                </tr>
            </thead>
            <tbody>
                @forelse(($dc->items ?? []) as $item)
                <tr>
                    <td>{{ $item['item_name'] ?? '-' }}</td>
                    <td>{{ $item['item_code'] ?? '-' }}</td>
                    <td>{{ $item['batch_number'] ?? '-' }}</td>
                    <td class="num">{{ number_format($item['ordered_quantity'] ?? 0, 0) }} {{ $item['uom'] ?? '' }}</td>
                    <td class="num">{{ number_format($item['packed_quantity'] ?? 0, 0) }} {{ $item['uom'] ?? '' }}</td>
                </tr>
                @empty
                <tr>
                    <td colspan="5" style="text-align:center; color:#9aa0a6; padding:24px;">No items</td>
                </tr>
                @endforelse
            </tbody>
        </table>

        @if($dc->notes)
        <div class="notes-box">
            <p>{{ $dc->notes }}</p>
        </div>
        @endif

        <!-- SIGNATURE -->
        <table class="signature-row">
            <tr>
                <td>Dispatched By</td>
                <td>Received By</td>
            </tr>
        </table>

        <!-- FOOTER -->
        <div class="footer">
            <p>This is a system-generated delivery challan — {{ $company?->company ?? 'Mozitzsuite' }}</p>
        </div>

    </div>
</div>
</div>

</body>
</html>
