<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>Purchase Order {{ $po->po_number }}</title>
</head>

<body style="margin:0; padding:0; background:#eef2f7; font-family:Arial, sans-serif;">

<div style="max-width:600px; margin:30px auto; background:#ffffff; border-radius:10px; overflow:hidden; box-shadow:0 6px 20px rgba(0,0,0,0.08);">

    <!-- Header -->
    <div style="background:#16233d; padding:20px; color:#fff;">
        <h2 style="margin:0;">Purchase Order {{ $po->po_number }}</h2>
    </div>

    <div style="padding:25px; font-size:14px; color:#333; line-height:1.6;">

        <p>Dear {{ $po->vendor }},</p>

        <p>
            Please find attached Purchase Order <strong>{{ $po->po_number }}</strong> from
            <strong>{{ $company?->company ?? 'us' }}</strong>.
        </p>

        <table style="width:100%; border-collapse:collapse; margin:20px 0;">
            <tr><td style="padding:4px 0; color:#6b7280;">PO Number</td><td style="padding:4px 0; font-weight:bold;">{{ $po->po_number }}</td></tr>
            <tr><td style="padding:4px 0; color:#6b7280;">Order Date</td><td style="padding:4px 0;">{{ $po->created_at ? \Carbon\Carbon::parse($po->created_at)->format('d M Y') : 'N/A' }}</td></tr>
            <tr><td style="padding:4px 0; color:#6b7280;">Expected Delivery</td><td style="padding:4px 0;">{{ $po->expected_date ? \Carbon\Carbon::parse($po->expected_date)->format('d M Y') : 'N/A' }}</td></tr>
            <tr><td style="padding:4px 0; color:#6b7280;">Total</td><td style="padding:4px 0; font-weight:bold; font-size:16px;">{{ $po->currency ?? '' }} {{ number_format($po->total ?? 0, 2) }}</td></tr>
        </table>

        <p>Please confirm receipt and expected delivery timeline at your earliest convenience.</p>

        <p>
            Best Regards,<br>
            {{ $company?->company ?? 'N/A' }}<br>
            Email: {{ $company?->email ?? 'N/A' }}<br>
            Phone: {{ $company?->phone ?? 'N/A' }}
        </p>

    </div>
</div>

</body>
</html>
