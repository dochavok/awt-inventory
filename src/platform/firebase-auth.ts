// Sign-in through Firebase Authentication (AC-1, NF-7), behind the AuthProvider
// port. Firebase handles passwords, verification and reset emails; the app
// never sees a password beyond passing it on.

import type { FirebaseApp } from "firebase/app";
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  inMemoryPersistence,
  indexedDBLocalPersistence,
  initializeAuth,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
  type UserCredential,
} from "firebase/auth";
// Not public API: Firebase's own warm-up for Google sign-in, run in the background (NF-4).
import { _castAuth, _getInstance, type PopupRedirectResolverInternal } from "@firebase/auth/internal";
import { GOOGLE_NOT_ANSWERING, errorCode } from "../errors";
import type { AuthProvider, AuthUser, Persistence } from "./auth";

/** NF-4: how long a tap on Google sign-in waits for Google's script before saying it couldn't reach Google. */
const GOOGLE_START_MS = 10_000;

const googleResolver = () => _getInstance<PopupRedirectResolverInternal>(browserPopupRedirectResolver);

/** How Firebase reports Google's script failing to load: the script refused, or gapi timing out. */
const GOOGLE_LOAD_FAILED = new Set(["auth/internal-error", "auth/network-request-failed"]);

/**
 * NF-4: Google sign-in through its popup, giving up if Google's script hasn't loaded
 * within GOOGLE_START_MS, or failed to load. Only that wait is limited: once Google's
 * window is open, the player takes as long as they need. Any other failure is left to
 * signInWithPopup, which says why.
 */
async function signInWithGooglePopup(auth: Auth): Promise<UserCredential> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const started = googleResolver()
    ._initialize(_castAuth(auth))
    .then(
      () => true,
      (error: unknown) => !GOOGLE_LOAD_FAILED.has(errorCode(error) ?? ""),
    );
  const gaveUp = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), GOOGLE_START_MS);
  });
  const answered = await Promise.race([started, gaveUp]);
  clearTimeout(timer);
  if (!answered) throw Object.assign(new Error("Google sign-in didn't start"), { code: GOOGLE_NOT_ANSWERING });
  return signInWithPopup(auth, new GoogleAuthProvider(), browserPopupRedirectResolver);
}

/**
 * NF-4: Firebase Authentication as getAuth() makes it, except that it doesn't wait for
 * Google sign-in's script before restoring a sign-in. On phones getAuth() does, so a
 * phone whose connection to Google stalls never opens the app. Once the sign-in is
 * restored, the script is loaded in the background as getAuth() would, so Google
 * sign-in's popup still opens straight from a tap (phones block a late one). It waits
 * for the page to finish loading too: a script that never answers would otherwise hold
 * back the load event, and the service worker registers on it (NF-3).
 *
 * The Auth it returns has no popup resolver of its own, so every popup or redirect call
 * passes browserPopupRedirectResolver itself.
 */
export function startFirebaseAuth(app: FirebaseApp): Auth {
  const auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
  });
  const loaded = new Promise<void>((resolve) => {
    if (document.readyState === "complete") resolve();
    else window.addEventListener("load", () => resolve(), { once: true });
  });
  void Promise.all([auth.authStateReady(), loaded])
    .then(() => {
      const resolver = googleResolver();
      if (resolver._shouldInitProactively) return resolver._initialize(_castAuth(auth));
    })
    .catch(() => {
      // As getAuth() does: Google sign-in loads it again when tapped.
    });
  return auth;
}

/** Firebase asks for a sign-in within about 5 minutes before deleting one; a margin is left. */
const RECENT_SIGN_IN_MS = 4 * 60 * 1000;

const PERSISTENCE = {
  local: browserLocalPersistence,
  session: browserSessionPersistence,
  none: inMemoryPersistence,
} as const;

function toAuthUser(user: User): AuthUser {
  return {
    uid: user.uid,
    email: user.email ?? "",
    emailVerified: user.emailVerified,
    provider: user.providerData.some((p) => p.providerId === GoogleAuthProvider.PROVIDER_ID) ? "google" : "password",
  };
}

export interface FirebaseAuthOptions {
  /** How Google sign-in happens: a popup in the app; tests sign in with a credential. */
  googleSignIn?: (auth: Auth) => Promise<UserCredential>;
}

export function createFirebaseAuth(auth: Auth, options: FirebaseAuthOptions = {}): AuthProvider {
  const googleSignIn = options.googleSignIn ?? signInWithGooglePopup;

  function signedIn(): User {
    if (!auth.currentUser) throw new Error("No one is signed in.");
    return auth.currentUser;
  }

  return {
    currentUser: () => (auth.currentUser ? toAuthUser(auth.currentUser) : null),
    setPersistence: (persistence: Persistence) => setPersistence(auth, PERSISTENCE[persistence]),
    async createUserWithPassword(email, password) {
      return toAuthUser((await createUserWithEmailAndPassword(auth, email, password)).user);
    },
    async signInWithPassword(email, password) {
      return toAuthUser((await signInWithEmailAndPassword(auth, email, password)).user);
    },
    async signInWithGoogle() {
      return toAuthUser((await googleSignIn(auth)).user);
    },
    sendEmailVerification: () => sendEmailVerification(signedIn()),
    // AC-1: a reset for an email with no account resolves like any other, so the
    // screen gives the same answer for both.
    sendPasswordReset: (email) =>
      sendPasswordResetEmail(auth, email).catch((error: unknown) => {
        if (errorCode(error) !== "auth/user-not-found") throw error;
      }),
    signOut: () => signOut(auth),
    deleteUser: () => deleteUser(signedIn()),
    // Both times come from Firebase: a freshly issued token's time is the server's "now",
    // so a phone with a wrong clock can't get this wrong.
    async recentlySignedIn() {
      const token = await signedIn().getIdTokenResult(true);
      const elapsed = Date.parse(token.issuedAtTime) - Date.parse(token.authTime);
      return Number.isFinite(elapsed) && elapsed < RECENT_SIGN_IN_MS;
    },
    async refresh() {
      const user = auth.currentUser;
      if (!user) return null;
      await reload(user);
      // A fresh token carries the newly verified email to the server's rules.
      await user.getIdToken(true);
      return toAuthUser(user);
    },
  };
}
