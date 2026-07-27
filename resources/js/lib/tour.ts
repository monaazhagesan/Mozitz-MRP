import { driver } from "driver.js";
import "driver.js/dist/driver.css";

// Fired once, immediately after the Setup Wizard finishes (see
// resources/js/pages/setup/SetupWizard.tsx's finishWizard, which sets the
// `run_tour` sessionStorage flag consumed by Index.tsx). Targets
// data-tour="..." attributes on existing dashboard/sidebar elements.
export const startDashboardTour = () => {
  const tourDriver = driver({
    showProgress: true,
    steps: [
      {
        popover: {
          title: "Welcome to your dashboard",
          description: "Your company is set up. Here's a quick look around before you dive in.",
        },
      },
      {
        element: '[data-tour="sidebar-nav"]',
        popover: {
          title: "Navigate your workspace",
          description: "Use the sidebar to move between Orders, Inventory, Production, and Accounting.",
        },
      },
      {
        element: '[data-tour="user-menu"]',
        popover: {
          title: "Account & Settings",
          description: "Manage your profile, company settings, and team from here at any time.",
        },
      },
    ],
  });

  tourDriver.drive();
};
