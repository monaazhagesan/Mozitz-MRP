import { useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { Progress } from "@/components/ui/progress";
import { useAuth } from "@/hooks/useAuth";
import Step1CompanyInfo from "./steps/Step1CompanyInfo";
import Step2LocationSetup from "./steps/Step2LocationSetup";
import Step3FiscalSettings from "./steps/Step3FiscalSettings";
import Step4Complete from "./steps/Step4Complete";
import Step5Manufacturing from "./steps/Step5Manufacturing";

type WizardStep = 1 | 2 | 3 | 4 | 5;

const STEP_LABELS: Record<WizardStep, string> = {
  1: "Company Information",
  2: "Location Setup",
  3: "Fiscal & Business Settings",
  4: "Complete",
  5: "Manufacturing Setup",
};

const SESSION_STEP_KEY = "setup_wizard_step";

const readSavedStep = (): WizardStep => {
  const saved = Number(sessionStorage.getItem(SESSION_STEP_KEY));
  return saved >= 1 && saved <= 5 ? (saved as WizardStep) : 1;
};

const SetupWizard = () => {
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const [step, setStep] = useState<WizardStep>(readSavedStep);

  const goToStep = (next: WizardStep) => {
    sessionStorage.setItem(SESSION_STEP_KEY, String(next));
    setStep(next);
  };

  // Location Setup is mandatory. Re-verified against the server (not just
  // the wizard's own local state) so a page refresh mid-wizard, or a
  // second tab, can't be used to skip it.
  const tryAdvanceFromLocationStep = async (): Promise<boolean> => {
    try {
      const { data } = await axios.get("/api/locations");
      const locations = Array.isArray(data?.data) ? data.data : [];
      if (locations.length === 0) {
        return false;
      }
      goToStep(3);
      return true;
    } catch {
      return false;
    }
  };

  const finishWizard = async () => {
    await axios.post("/api/onboarding/complete");
    sessionStorage.removeItem(SESSION_STEP_KEY);
    sessionStorage.setItem("run_tour", "1");
    await refreshUser();
    navigate("/");
  };

  const progressPct = (step / 5) * 100;

  return (
    <div className="min-h-screen bg-portal-fieldset flex items-center justify-center p-6">
      <div className="w-full max-w-2xl space-y-6">
        <div className="text-center space-y-1">
          <h1 className="text-2xl font-semibold text-foreground">Let's set up your company</h1>
          <p className="text-sm text-muted-foreground">
            Step {step} of 5 — {STEP_LABELS[step]}
          </p>
        </div>

        <Progress value={progressPct} />

        <div className="rounded-lg border bg-card shadow-sm p-6">
          {step === 1 && <Step1CompanyInfo onNext={() => goToStep(2)} />}
          {step === 2 && <Step2LocationSetup onTryNext={tryAdvanceFromLocationStep} />}
          {step === 3 && <Step3FiscalSettings onNext={() => goToStep(4)} />}
          {step === 4 && <Step4Complete onNext={() => goToStep(5)} />}
          {step === 5 && <Step5Manufacturing onFinish={finishWizard} />}
        </div>
      </div>
    </div>
  );
};

export default SetupWizard;
