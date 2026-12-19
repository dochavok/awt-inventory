// Errors the app's interfaces throw. Tests check the type and the fields, so a
// refusal always says what was refused (TF-8).

/** Thrown by every stub until its milestone implements it (TF-2). */
export class NotImplementedError extends Error {
  override readonly name = "NotImplementedError";

  /** How many times a stub has been reached, and the last one, so the test harness can tell (TF-5). */
  static reached = 0;
  static lastReached: string | undefined;

  constructor(
    readonly what: string,
    readonly milestone: string,
  ) {
    super(`${what} is not implemented yet (${milestone})`);
  }

  /** The error a stub throws: every stub makes its error here, so reaching one is counted. */
  static stub(what: string, milestone: string): NotImplementedError {
    NotImplementedError.reached += 1;
    NotImplementedError.lastReached = `${what} (${milestone})`;
    return new NotImplementedError(what, milestone);
  }
}

/** The code a provider's error carries (e.g. Firebase's "auth/…" or "unavailable"), if it has one. */
export function errorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : undefined;
}

/** NF-4: the code a Google sign-in carries when Google's script didn't load in time. */
export const GOOGLE_NOT_ANSWERING = "google-not-answering";

/**
 * AC-1, NF-12: the server refused a verified sign-in's profile even after refreshing the sign-in.
 * Nothing in the requirements refuses it, so the app and the rules disagree: it's reported, not
 * explained away as a refusal.
 */
export class ProfileRefusedError extends Error {
  override readonly name = "ProfileRefusedError";
  constructor(options?: { cause?: unknown }) {
    super("Your account couldn't be finished: the server refused it. Try again later.", options);
  }
}

/** Base class for refusals the user sees. */
export abstract class AppError extends Error {
  abstract readonly code: string;
}

/** Another user's record, or no signed-in user (PV-1). */
export class AccessDeniedError extends AppError {
  override readonly name = "AccessDeniedError";
  readonly code = "access-denied";
}

/** A record that doesn't exist (or no longer exists). */
export class NotFoundError extends AppError {
  override readonly name = "NotFoundError";
  readonly code = "not-found";
  constructor(
    readonly kind: string,
    readonly id: string,
  ) {
    super(`${kind} ${id} not found`);
  }
}

/**
 * A field's value isn't allowed: `field` names it. `part`, when given, names the field within it
 * that's at fault, such as a grant's `die` within `grants`, so its form can mark that one (NF-9).
 * A check that knows only the field leaves `part` for its caller to add on the way out.
 */
export class ValidationError extends AppError {
  override readonly name = "ValidationError";
  readonly code = "invalid";
  constructor(
    readonly field: string,
    message: string,
    public part?: string,
  ) {
    super(message);
  }
}

/** Typed confirmation (a name to type, a box to tick) didn't match (CH-2a, CH-6, AC-5). */
export class ConfirmationError extends AppError {
  override readonly name = "ConfirmationError";
  readonly code = "confirmation";
  constructor(
    readonly expected: string,
    message: string,
  ) {
    super(message);
  }
}

/** A limit on how often something can be done was reached (SP-1). */
export class RateLimitError extends AppError {
  override readonly name = "RateLimitError";
  readonly code = "rate-limit";
  constructor(
    readonly limit: number,
    message: string,
  ) {
    super(message);
  }
}
