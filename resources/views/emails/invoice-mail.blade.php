<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>{{ $docLabel }} {{ $invoice->invoice_number }}</title>
</head>

<body style="margin:0; padding:0; background:#eef2f7; font-family:Arial, sans-serif;">

<div style="max-width:600px; margin:30px auto; background:#ffffff; border-radius:10px; overflow:hidden; box-shadow:0 6px 20px rgba(0,0,0,0.08);">

    <!-- Header -->
    <div style="background:#16233d; padding:20px; color:#fff;">
        <h2 style="margin:0;">{{ $docLabel }} {{ $invoice->invoice_number }}</h2>
    </div>

    <div style="padding:25px; font-size:14px; color:#333; line-height:1.6;">

        <p>Dear {{ $invoice->customer_name }},</p>

        <p>
            Please find attached your {{ strtolower($docLabel) }} from <strong>{{ $company?->company ?? 'us' }}</strong>.
        </p>

        <table style="width:100%; border-collapse:collapse; margin:20px 0;">
            <tr><td style="padding:4px 0; color:#6b7280;">Invoice No</td><td style="padding:4px 0; font-weight:bold;">{{ $invoice->invoice_number }}</td></tr>
            <tr><td style="padding:4px 0; color:#6b7280;">Invoice Date</td><td style="padding:4px 0;">{{ \Carbon\Carbon::parse($invoice->invoice_date)->format('d M Y') }}</td></tr>
            <tr><td style="padding:4px 0; color:#6b7280;">Due Date</td><td style="padding:4px 0;">{{ \Carbon\Carbon::parse($invoice->due_date)->format('d M Y') }}</td></tr>
            <tr><td style="padding:4px 0; color:#6b7280;">Amount Due</td><td style="padding:4px 0; font-weight:bold; font-size:16px;">{{ $invoice->currency ?? '' }} {{ number_format($invoice->total_amount - $invoice->amount_paid, 2) }}</td></tr>
        </table>

        <p>Thank you for your business.</p>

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
