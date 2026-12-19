// Accounts (AC-1 to AC-5): sign-up, sign-in and deletion, over the hosting
// provider's sign-in (AuthProvider) and the data layer. The app never handles
// passwords itself (NF-7).

import { AccessDeniedError, errorCode, NotFoundError, ProfileRefusedError, ValidationError } from "../errors";
import type { AuthProvider, AuthUser } from "../platform/auth";
import type { InventoryStore } from "./store";
import type { Profile } from "./types";
import * as check from "./validate";

export interface SignUp {
  displayName: string;
  /** The terms of use must be accepted (AC-4). */
  acceptedTerms: boolean;
}

export interface Accounts {
  /** Called when the app starts: sign-ins last until signing out (AC-3). */
  start(): Promise<void>;
  /**
   * Makes the sign-in and sends the verification email. The profile waits until the
   * email is verified (AC-1); the display name is kept on this phone until then.
   */
  signUpWithEmail(input: SignUp & { email: string; password: string }): Promise<AuthUser>;
  /**
   * AC-1: makes the profile once the email is verified, with the display name kept
   * on this phone, or with `input` where nothing was kept. A profile already made
   * (on another phone, say) is kept as it is.
   */
  finishSignUp(input?: SignUp): Promise<Profile>;
  /** The display name this phone kept from signing up, for whoever is signed in. */
  keptDisplayName(): string | undefined;
  /** Removes a sign-in that has no profile, and what this phone kept for it (AC-1, PV-2). */
  removeSignIn(): Promise<void>;
  signUpWithGoogle(input: SignUp): Promise<Profile>;
  signInWithEmail(email: string, password: string): Promise<AuthUser>;
  signInWithGoogle(): Promise<AuthUser>;
  resetPassword(email: string): Promise<void>;
  signOut(): Promise<void>;
  /** AC-5: removes every record and the sign-in itself. */
  deleteAccount(typedDisplayName: string): Promise<void>;
}

export interface AccountsContext {
  auth: AuthProvider;
  /** The data layer for whoever is signed in. */
  store: () => InventoryStore;
  /**
   * AC-1: the phone's own storage for the display name chosen at sign-up, by uid,
   * until the profile is made. Kept in memory when absent.
   */
  kept?: KeptSignUps;
}

/** Display names kept on the phone between signing up and verifying the email (AC-1). */
export interface KeptSignUps {
  get(uid: string): string | undefined;
  set(uid: string, displayName: string): void;
  delete(uid: string): void;
}

function keptInMemory(): KeptSignUps {
  const names = new Map<string, string>();
  return {
    get: (uid) => names.get(uid),
    set: (uid, name) => void names.set(uid, name),
    delete: (uid) => void names.delete(uid),
  };
}

/**
 * NF-13: while the maintainer has new sign-ups turned off, the sign-in service refuses to make an
 * account. Only where an account would be made does that code mean sign-up is closed: the same
 * code from deleting a sign-in means account deletion is turned off, which stays an error to report.
 */
function closedForNow(error: unknown): unknown {
  return errorCode(error) === "auth/admin-restricted-operation"
    ? new AccessDeniedError("Sign-up is closed for now. Try again later.")
    : error;
}

/** What every sign-up needs before an account is created: the terms accepted and a display name (AC-2, AC-4). */
function checkSignUp(input: SignUp): string {
  if (input.acceptedTerms !== true) {
    throw new ValidationError("acceptedTerms", "Accept the terms of use to create an account.");
  }
  return check.displayName(input.displayName);
}

export function createAccounts(context: AccountsContext): Accounts {
  const { auth } = context;
  const kept = context.kept ?? keptInMemory();

  /** The signed-in user's profile, or null if it isn't made yet. */
  const existingProfile = () =>
    context
      .store()
      .profile()
      .catch((error: unknown) => {
        if (error instanceof NotFoundError) return null;
        throw error;
      });

  /** The provider deletes a sign-in only after a recent sign-in (AC-5); `what` is what needs it. */
  async function requireRecentSignIn(what: string): Promise<void> {
    if (auth.recentlySignedIn && !(await auth.recentlySignedIn())) {
      throw new ValidationError(
        "signIn",
        `For your safety, sign out and sign in again, then ${what} within a few minutes.`,
      );
    }
  }

  /**
   * Makes the profile for a verified sign-in (AC-1). The rules read "verified" from the sign-in's
   * token, which can lag behind the email (an earlier refresh cut short): refused, it's refreshed
   * once, if `mayRefresh`, and tried again. Still refused, it's an error to report (NF-12).
   */
  async function createProfile(user: AuthUser, displayName: string, mayRefresh: boolean): Promise<Profile> {
    try {
      return await context.store().createProfile({ displayName, email: user.email });
    } catch (error) {
      // Signed out meanwhile, the store refuses for want of a sign-in: that's no fault of the server's.
      if (!(error instanceof AccessDeniedError) || auth.currentUser()?.uid !== user.uid) throw error;
      if (!mayRefresh || !auth.refresh) throw new ProfileRefusedError({ cause: error });
      await auth.refresh();
      return createProfile(user, displayName, false);
    }
  }

  return {
    async start() {
      await auth.setPersistence("local");
    },

    async signUpWithEmail(input) {
      const displayName = checkSignUp(input);
      check.newPassword(input.password);
      const user = await auth.createUserWithPassword(input.email, input.password).catch((error: unknown) => {
        throw closedForNow(error);
      });
      kept.set(user.uid, displayName);
      // The sign-in is made either way: if the email can't go now, the app offers to send it again.
      await auth.sendEmailVerification().catch(() => undefined);
      return user;
    },

    async finishSignUp(input) {
      let user = auth.currentUser();
      // Only an email not yet known to be verified is checked again, which takes the network.
      let refreshed = false;
      if (user && !user.emailVerified && auth.refresh) {
        user = await auth.refresh();
        refreshed = true;
      }
      if (!user) throw new ValidationError("signIn", "Sign in first.");
      if (!user.emailVerified) {
        throw new ValidationError("email", "Verify your email first: open the link in the email the app sent you.");
      }
      const existing = await existingProfile();
      if (existing) {
        kept.delete(user.uid);
        return existing;
      }
      const displayName = input ? checkSignUp(input) : kept.get(user.uid);
      if (displayName === undefined) {
        throw new ValidationError("displayName", "Choose a display name to finish creating your account.");
      }
      const profile = await createProfile(user, displayName, !refreshed);
      kept.delete(user.uid);
      return profile;
    },

    keptDisplayName() {
      const user = auth.currentUser();
      return user ? kept.get(user.uid) : undefined;
    },

    async removeSignIn() {
      const user = auth.currentUser();
      await requireRecentSignIn("remove the sign-in");
      await auth.deleteUser();
      if (user) kept.delete(user.uid);
    },

    async signUpWithGoogle(input) {
      const displayName = checkSignUp(input);
      const user = await auth.signInWithGoogle().catch((error: unknown) => {
        throw closedForNow(error);
      });
      // A Google account that already has an account is simply signed in; its profile is kept.
      const existing = await existingProfile();
      if (existing) return existing;
      try {
        return await createProfile(user, displayName, false);
      } catch (error) {
        // Signed out again, so nothing is left half made; the reason shown is the server's.
        await auth.signOut().catch(() => undefined);
        throw error;
      }
    },

    // AC-1: the server refuses a password set before the minimum; the user is told how to set a new one.
    // The message doesn't say whether the password typed is the short one.
    signInWithEmail: (email, password) =>
      auth.signInWithPassword(email, password).catch((error: unknown) => {
        if (errorCode(error) !== "auth/password-does-not-meet-requirements") throw error;
        throw new ValidationError(
          "password",
          `Passwords now need at least ${check.PASSWORD_MIN} characters. If yours is shorter, choose Forgot your password? to set a new one.`,
        );
      }),
    // A Google account that never signed up has no profile: it's signed out again, with the reason.
    async signInWithGoogle() {
      // A Google account the service doesn't know is refused while sign-up is closed (NF-13).
      const user = await auth.signInWithGoogle().catch((error: unknown) => {
        throw closedForNow(error);
      });
      try {
        await context.store().profile();
      } catch (error) {
        if (!(error instanceof NotFoundError)) throw error;
        await auth.signOut();
        throw new AccessDeniedError("There's no account for that Google account yet. Create an account first.");
      }
      return user;
    },
    // AC-1: the reset button sends no form, so the browser doesn't check the address first; an
    // address the service refuses is refused on the email field too.
    resetPassword: async (email) =>
      auth.sendPasswordReset(check.emailAddress(email)).catch((error: unknown) => {
        if (errorCode(error) !== "auth/invalid-email") throw error;
        throw new ValidationError("email", check.NOT_AN_EMAIL);
      }),
    signOut: () => auth.signOut(),

    async deleteAccount(typedDisplayName) {
      // The sign-in can only be deleted after a recent sign-in; check before any record goes,
      // so a refusal never leaves the records gone and the sign-in still there.
      await requireRecentSignIn("delete your account");
      await context.store().deleteAccount(typedDisplayName);
      await auth.deleteUser();
    },
  };
}
