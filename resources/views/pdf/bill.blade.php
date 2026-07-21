<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>Bill - {{ $bill->bill_number }}</title>

<style>
    @php
        $approvalColors = [
            'Approved' => ['bg' => '#e8f0fe', 'fg' => '#1a56c4'],
            'Void' => ['bg' => '#fce8e6', 'fg' => '#c5221f'],
            'Draft' => ['bg' => '#f1f3f4', 'fg' => '#5f6368'],
        ];
        $approvalColor = $approvalColors[$bill->status] ?? ['bg' => '#f1f3f4', 'fg' => '#5f6368'];

        $paymentColors = [
            'Paid' => ['bg' => '#e6f4ea', 'fg' => '#1e7e34'],
            'Partial' => ['bg' => '#fff4e0', 'fg' => '#a15c00'],
            'Unpaid' => ['bg' => '#fce8e6', 'fg' => '#c5221f'],
        ];
        $paymentColor = $paymentColors[$bill->payment_status] ?? ['bg' => '#f1f3f4', 'fg' => '#5f6368'];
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
        font-size: 15px;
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

    .header-row .bill-number {
        margin: 0 0 10px;
        font-size: 12.5px;
        color: #6b7280;
    }

    .badge {
        display: inline-block;
        padding: 4px 12px;
        border-radius: 20px;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.3px;
        margin-right: 6px;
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

    /* VENDOR CARD */
    .card {
        border: 1px solid #e8eaed;
        border-left: 3px solid #2c4a7c;
        border-radius: 6px;
        padding: 16px;
        font-size: 13px;
        margin-bottom: 24px;
    }

    .card-title {
        font-size: 10.5px;
        font-weight: 700;
        margin-bottom: 8px;
        color: #9aa0a6;
        text-transform: uppercase;
        letter-spacing: 0.6px;
    }

    .primary-name {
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

    /* TOTALS */
    .totals-wrap {
        display: flex;
        justify-content: flex-end;
        margin-top: 18px;
    }

    .totals-table {
        width: 300px;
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

    .totals-table .paid td { color: #1e7e34; }
    .totals-table .paid td:last-child { color: #1e7e34; }

    .totals-table .balance-due {
        background: #16233d;
    }

    .totals-table .balance-due td {
        color: #fff;
        font-weight: 700;
        font-size: 15px;
        padding: 13px 18px;
    }

    .totals-table .balance-due td:first-child { color: #cbd5e1; font-weight: 600; }
    .totals-table .balance-due td:last-child { color: #fff; }

    /* PAYMENT HISTORY */
    .payment-table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 8px;
    }

    .payment-table td {
        padding: 8px 12px;
        font-size: 12.5px;
        border-bottom: 1px solid #eef0f2;
    }

    .payment-table td.num { text-align: right; font-weight: 600; color: #1e7e34; }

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
                <div class="brand-mark">BILL</div>
                <h1>VENDOR BILL</h1>
                <p class="bill-number">Bill # <strong>{{ $bill->bill_number }}</strong></p>
                <span class="badge" style="background:{{ $approvalColor['bg'] }}; color:{{ $approvalColor['fg'] }};">{{ $bill->status ?? 'N/A' }}</span>
                <span class="badge" style="background:{{ $paymentColor['bg'] }}; color:{{ $paymentColor['fg'] }};">{{ $bill->payment_status ?? 'N/A' }}</span>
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
                    <span class="label">Bill Date</span>
                    <span class="value">{{ $bill->bill_date ? \Carbon\Carbon::parse($bill->bill_date)->format('d M Y') : 'N/A' }}</span>
                </td>
                <td>
                    <span class="label">Due Date</span>
                    <span class="value">{{ $bill->due_date ? \Carbon\Carbon::parse($bill->due_date)->format('d M Y') : 'N/A' }}</span>
                </td>
                <td>
                    <span class="label">Purchase Order</span>
                    <span class="value">{{ $bill->po_number ?? 'N/A' }}</span>
                </td>
                <td>
                    <span class="label">Attachment</span>
                    <span class="value">{{ $bill->attachment_name ?? 'None' }}</span>
                </td>
            </tr>
        </table>

        <!-- VENDOR -->
        <div class="card">
            <div class="card-title">Vendor</div>
            <div class="primary-name">{{ $bill->vendor ?? 'N/A' }}</div>
        </div>

        <!-- ITEMS -->
        <div class="section-title">Items &amp; Description</div>

        <table class="items-table">
            <thead>
                <tr>
                    <th style="width:34%;">Item</th>
                    <th class="num" style="width:18%;">Quantity</th>
                    <th class="num" style="width:24%;">Rate</th>
                    <th class="num" style="width:24%;">Total</th>
                </tr>
            </thead>
            <tbody>
                @forelse($bill->lines as $line)
                <tr>
                    <td>
                        <strong>{{ $line->item_code ?? '-' }}</strong><br>
                        <span style="color:#8a9099;">{{ $line->description ?? '-' }}</span>
                    </td>
                    <td class="num">{{ number_format($line->quantity ?? 0, 0) }} {{ $line->uom ?? 'Each' }}</td>
                    <td class="num">{{ number_format($line->unit_price ?? 0, 2) }}</td>
                    <td class="num">{{ number_format($line->total ?? 0, 2) }}</td>
                </tr>
                @empty
                <tr>
                    <td colspan="4" style="text-align:center; color:#9aa0a6; padding:24px;">No line items</td>
                </tr>
                @endforelse
            </tbody>
        </table>

        <div class="totals-wrap">
            <table class="totals-table">
                <tr>
                    <td>Subtotal</td>
                    <td>{{ number_format($bill->subtotal ?? 0, 2) }}</td>
                </tr>
                <tr>
                    <td>Tax</td>
                    <td>{{ number_format($bill->tax ?? 0, 2) }}</td>
                </tr>
                <tr>
                    <td>Total</td>
                    <td>{{ number_format($bill->total ?? 0, 2) }}</td>
                </tr>
                <tr class="paid">
                    <td>Amount Paid</td>
                    <td>{{ number_format($bill->amount_paid ?? 0, 2) }}</td>
                </tr>
                <tr class="balance-due">
                    <td>Balance Due</td>
                    <td>{{ number_format($bill->balance_due ?? 0, 2) }}</td>
                </tr>
            </table>
        </div>

        @if(($bill->payments ?? collect())->count() > 0)
        <div class="section-title" style="margin-top:28px;">Payment History</div>
        <table class="payment-table">
            @foreach($bill->payments as $payment)
            <tr>
                <td>{{ $payment->payment_date ? \Carbon\Carbon::parse($payment->payment_date)->format('d M Y') : 'N/A' }}</td>
                <td>{{ $payment->method ?? '-' }}</td>
                <td>{{ $payment->notes ?? '' }}</td>
                <td class="num">{{ number_format($payment->amount ?? 0, 2) }}</td>
            </tr>
            @endforeach
        </table>
        @endif

        @if($bill->notes)
        <div class="notes-box">
            <p>{{ $bill->notes }}</p>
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
            <p>This is a system-generated vendor bill — {{ $company?->company ?? 'Mozitzsuite' }}</p>
        </div>

    </div>
</div>
</div>

</body>
</html>
