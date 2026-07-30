import axios from "axios";

// Any issued qty > 0 recorded against this job number counts — this is
// intentionally a soft "has anything at all been issued" check, not a
// completeness check (that's the hard gate the backend enforces before
// Ready for Dispatch/Completed, see JobController::validateJobReadyForFinalStage).
// Fails open (returns true, i.e. "don't warn") on a lookup error so a
// transient network issue can't block a normal status change.
//
// Shared by Planning.tsx (status dropdown) and ShopFloor.tsx (Start action)
// so both entry points into Released -> In Progress warn consistently
// instead of drifting apart.
export const hasAnyMaterialIssued = async (jobNumber: string): Promise<boolean> => {
  try {
    const res = await axios.get("/api/material-issues");
    const allIssues = Array.isArray(res.data) ? res.data : res.data?.data || [];
    return allIssues.some(
      (i: any) =>
        i.issue_type === "job" &&
        i.reference_no === jobNumber &&
        (i.items || []).some((it: any) => Number(it.issued_qty) > 0)
    );
  } catch {
    return true;
  }
};
