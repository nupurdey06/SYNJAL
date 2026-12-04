import { ApiError } from "./api-error";

const ERROR_MESSAGES: Record<string, string> = {
  ALREADY_DECIDED: "A decision has already been recorded for this request. The latest state has been loaded.",
  NOT_ASSIGNED: "This request must be assigned to a District Magistrate before a decision can be made.",
  NOT_ASSIGNED_TO_YOU: "This request is assigned to another District Magistrate.",
  NOTHING_TO_SCHEDULE: "There are no approved water requests with allocated hours to schedule on available pumps.",
  ALREADY_SCHEDULED: "A schedule has already been saved for some or all of these requests on this date.",
  EMAIL_IN_USE: "This email address already belongs to a farmer account, a deactivated account, or an official with a different role or district.",
  ROLE_NOT_ALLOWED: "You are not permitted to assign or manage that role.",
  SELF_CHANGE: "You cannot change the activation status of your own account.",
  DISTRICT_REQUIRED: "Select a district for this role.",
  ACCOUNT_DEACTIVATED: "Your authority account has been deactivated. Contact your administrator.",
  ACCOUNT_NOT_AUTHORISED: "This account is not authorised to access the SYNJAL Authority Portal.",
  NO_JURISDICTION: "No district jurisdiction is assigned to your account. Contact your administrator.",
  INVALID_STAGE: "This action is no longer available at the request's current stage. Refreshing the latest state.",
  INVALID_TARGET: "The selected official is not active or does not belong to this district.",
  FORBIDDEN_ACTION: "You are not allowed to perform this workflow step on this request.",
  NOTE_REQUIRED: "Please enter a note of at least 3 characters.",
  INVALID_ALLOCATION: "Allocated hours and volume must both be positive numbers.",
  DEV_BYPASS_READ_ONLY: "Write actions are disabled for the development bypass user.",
  NETWORK_ERROR: "Cannot reach the SYNJAL API. Check your network connection or confirm the API server is running.",
};

export interface ErrorDisplay {
  message: string;
  correlationId?: string;
  statusCode?: number;
  errorCode?: string;
  showReference: boolean;
}

export function mapApiError(error: unknown, fallback = "Something went wrong. Please try again."): ErrorDisplay {
  if (error instanceof ApiError) {
    const mapped = ERROR_MESSAGES[error.errorCode] ?? (error.message || fallback);
    const showReference = Boolean(error.correlationId) && (error.statusCode >= 500 || error.statusCode === 403);
    return {
      message: mapped,
      correlationId: error.correlationId,
      statusCode: error.statusCode,
      errorCode: error.errorCode,
      showReference,
    };
  }
  if (error instanceof Error) {
    return { message: error.message || fallback, showReference: false };
  }
  return { message: fallback, showReference: false };
}

export const isConflictError = (error: unknown): boolean =>
  error instanceof ApiError && error.statusCode === 409;

export const isNotFoundError = (error: unknown): boolean =>
  error instanceof ApiError && error.statusCode === 404;

export const safeNextPath = (next: string | null): string => {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/login")) return "/dashboard";
  return next;
};
