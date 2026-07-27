import { useEffect } from "react";
import Dashboard from "./Dashboard";
import { startDashboardTour } from "@/lib/tour";

const Index = () => {
  useEffect(() => {
    // Set once by SetupWizard right before it redirects here — fires the
    // product tour exactly once, immediately after onboarding completes.
    if (sessionStorage.getItem("run_tour")) {
      sessionStorage.removeItem("run_tour");
      // Let Layout's sidebar/user-menu finish mounting before targeting them.
      const timer = setTimeout(() => startDashboardTour(), 500);
      return () => clearTimeout(timer);
    }
  }, []);

  return <Dashboard />;
};

export default Index;
