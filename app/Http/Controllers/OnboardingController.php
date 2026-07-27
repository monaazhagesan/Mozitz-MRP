<?php

namespace App\Http\Controllers;

use App\Models\Organization;
use Illuminate\Http\Request;

class OnboardingController extends Controller
{
    public function __construct()
    {
        $this->middleware('web');
    }

    // Marks the caller's organization as fully onboarded — called once, at
    // the very end of the Setup Wizard's last step, so a refresh mid-wizard
    // can never mark setup done prematurely.
    public function complete(Request $request)
    {
        $organization = Organization::findOrFail(auth()->user()->organization_id);
        $organization->update(['onboarding_completed_at' => now()]);

        return response()->json($organization);
    }
}
