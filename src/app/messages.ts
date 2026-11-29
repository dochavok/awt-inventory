// What to tell the user when something is refused or fails: the app's own
// refusals say what was wrong; Firebase's sign-in errors are put in plain words.

import { PASSWORD_TOO_SHORT } from "../data/validate";
import { AppError } from "../errors";

const AUTH_MESSAGES: Record<string, string> = {
  "auth/invalid-credential": "That email and password don't match an account.",
  "auth/invalid-email": "That doesn't look like an email address.",
  "auth/user-not-found": "That email and password don't match an account.",
  "auth/wrong-password": "That email and password don't match an account.",
  "auth/email-already-in-use": "There's already an account with that email. Sign in instead.",
  // AC-1: the server's password policy; the sign-up form checks the same minimum first.
  "auth/weak-password": PASSWORD_TOO_SHORT,
  "auth/password-does-not-meet-requirements": PASSWORD_TOO_SHORT,
  "auth/missing-password": "Enter your password.",
  "auth/too-many-requests": "Too many tries. Wait a few minutes, then try again.",
  "auth/network-request-failed": "No signal. Try again when you're connected.",
  "auth/popup-closed-by-user": "Google sign-in was closed before it finished.",
  "auth/popup-blocked": "The browser blocked the Google sign-in window. Allow pop-ups and try again.",
  "auth/requires-recent-login": "For your safety, sign out and sign in again, then try once more.",
};

/** NF-12: a refusal the app explains to the user (its own, or a sign-in one); not an error to report. */
export function isExplainedRefusal(error: unknown): boolean {
  return error instanceof AppError || authMessage(error) !== undefined;
}

/** NF-12: whether the app reports an error: anything except a refusal it explains. */
export function isReportable(error: unknown): boolean {
  return !isExplainedRefusal(error);
}

function authMessage(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && Object.hasOwn(AUTH_MESSAGES, code) ? AUTH_MESSAGES[code] : undefined;
}

export function messageFor(error: unknown): string {
  if (error instanceof AppError) return error.message;
  return authMessage(error) ?? "Something went wrong. Please try again.";
}
