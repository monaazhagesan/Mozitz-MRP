<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Queue\SerializesModels;
use Barryvdh\DomPDF\Facade\Pdf;

class PurchaseOrderMail extends Mailable
{
    use Queueable, SerializesModels;

    public $po;
    public $company;

    public function __construct($po, $company)
    {
        $this->po = $po;
        $this->company = $company;
    }

    public function build()
    {
        // Reuses the exact same Blade view as the existing "Print PDF"
        // feature (PurchaseOrderController::generatePDF()) so the emailed
        // copy is pixel-identical to the one already used elsewhere.
        $pdf = Pdf::loadView('pdf.purchase-order', [
            'po' => $this->po,
            'company' => $this->company,
        ]);

        $fileName = 'PO_' . $this->po->po_number . '.pdf';

        return $this->subject('Purchase Order ' . $this->po->po_number . ' from ' . ($this->company?->company ?? 'us'))
            ->view('emails.po-mail')
            ->with([
                'po' => $this->po,
                'company' => $this->company,
            ])
            ->attachData($pdf->output(), $fileName, [
                'mime' => 'application/pdf',
            ]);
    }
}
