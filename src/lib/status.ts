import { ApiError } from "./errors";
import type { LeadStatus } from "./types";

export const ALLOWED_STATUS_TRANSITIONS: Record<LeadStatus, readonly LeadStatus[]> = {
  new: ["contacted", "qualified", "closed_lost"],
  contacted: ["qualified", "closed_won", "closed_lost"],
  qualified: ["closed_won", "closed_lost"],
  closed_won: [],
  closed_lost: [],
};

export function validateStatusTransition(
  currentStatus: LeadStatus,
  nextStatus: LeadStatus
): { changed: boolean } {
  if (currentStatus === nextStatus) {
    return { changed: false };
  }

  const allowed = ALLOWED_STATUS_TRANSITIONS[currentStatus];
  if (!allowed.includes(nextStatus)) {
    const allowedText =
      allowed.length > 0 ? allowed.join(", ") : "none (terminal status)";
    throw new ApiError(
      422,
      "INVALID_STATUS_TRANSITION",
      `Cannot transition lead status from '${currentStatus}' to '${nextStatus}'. Allowed transitions: ${allowedText}.`,
      {
        from: currentStatus,
        to: nextStatus,
        allowed_transitions: allowed,
      }
    );
  }

  return { changed: true };
}
