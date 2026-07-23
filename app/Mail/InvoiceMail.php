<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Queue\SerializesModels;
use Barryvdh\DomPDF\Facade\Pdf;

class InvoiceMail extends Mailable
{
    use Queueable, SerializesModels;

    public $invoice;
    public $company;

    public function __construct($invoice, $company)
    {
        $this->invoice = $invoice;
        $this->company = $company;
    }

    public function build()
    {
        $pdf = Pdf::loadView('pdf.invoice-email', [
            'invoice' => $this->invoice,
            'company' => $this->company,
        ]);

        $fileName = str_replace('/', '_', $this->invoice->invoice_number) . '.pdf';
        $docLabel = $this->invoice->type === 'proforma' ? 'Proforma Invoice' : 'Invoice';

        return $this->subject($docLabel . ' ' . $this->invoice->invoice_number . ' from ' . ($this->company?->company ?? 'us'))
            ->view('emails.invoice-mail')
            ->with([
                'invoice' => $this->invoice,
                'company' => $this->company,
                'docLabel' => $docLabel,
            ])
            ->attachData($pdf->output(), $fileName, [
                'mime' => 'application/pdf',
            ]);
    }
}
