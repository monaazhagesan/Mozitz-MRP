<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Allow Billing Without GRN
    |--------------------------------------------------------------------------
    |
    | By default, a Bill can only be created for quantity already received
    | via an approved GRN (received_qty - billed_qty on the PO line). For
    | service POs or advance billing where no goods receipt ever happens,
    | set this to true to bill directly against the ordered quantity
    | instead (ordered_qty - billed_qty), skipping the GRN check entirely.
    |
    */

    'allow_billing_without_grn' => env('ALLOW_BILLING_WITHOUT_GRN', false),

];
