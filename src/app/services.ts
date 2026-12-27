// The app's connection to Firebase (section 20): sign-in, the data layer and
// accounts, made once when the app starts.
//
// With no Firebase project configured (the VITE_FIREBASE_* settings), the app
// uses the local emulators under the demo project, as `npm run emulators` starts
// them. The real project comes with M3's first release.

import { initializeApp } from "firebase/app";
import { connectAuthEmulator } from "firebase/auth";
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";
import { createAccounts, type Accounts, type KeptSignUps } from "../data/accounts";
import { createFirestoreStore, loadWholeAccount, type RefusedChange } from "../data/firestore-store";
// Section 13: data/'s files, read and checked when the app was built (RD-4), so nothing is parsed here (NF-4).
import ref from "virtual:reference-data";
import { firebaseConfig } from "./firebase-config";
import { SHOW_SKILL_TEXT } from "./settings";
import type { AppSettings, InventoryStore } from "../data/store";
import { systemClock } from "../platform/clock";
import { createFirebaseAuth, startFirebaseAuth } from "../platform/firebase-auth";
import { NotFoundError } from "../errors";
import { reportError, startErrorReports } from "./error-service";
import type { AuthProvider } from "../platform/auth";
import type { ReferenceData } from "../rules/types";

export const APP_VERSION = __APP_VERSION__;

export interface Services {
  auth: AuthProvider;
  /** Calls `listener` now and whenever someone signs in or out. */
  onSignInChange(listener: () => void): () => void;
  /** Resolves once a sign-in kept from last time has been restored (AC-3), so the first screen is the right one. */
  ready: Promise<void>;
  accounts: Accounts;
  store: InventoryStore;
  /** The reference data from data/ (level chart, slot kinds, rarities, skills…). */
  ref: ReferenceData;
  /** The app's settings, as the store has them (e.g. whether skill card text may show, SK-2). */
  settings: AppSettings;
  /** Calls `listener` whenever the server refuses a change made earlier on this phone (NF-3). */
  onWriteRefused(listener: (change: RefusedChange) => void): () => void;
  /** NF-3: reads the whole account, so all of it stays on the phone for use without signal. */
  loadWholeAccount(): Promise<void>;
  /**
   * Calls `listener` whenever a read of the whole account has finished, so a screen showing
   * what's on the phone (such as the characters list's alerts, EQ-8) can show it again.
   */
  onAccountRead(listener: () => void): () => void;
}

/**
 * AC-1: the display name chosen at sign-up, kept in this phone's storage until the
 * email is verified and the profile made. If the storage can't be used (a private
 * window, say), the app asks for the name again when finishing.
 */
function keptOnPhone(): KeptSignUps {
  const key = (uid: string) => `awt-inventory.sign-up.${uid}`;
  const attempt = <T>(action: () => T): T | undefined => {
    try {
      return action();
    } catch {
      return undefined;
    }
  };
  return {
    get: (uid) => attempt(() => localStorage.getItem(key(uid))) ?? undefined,
    set: (uid, name) => void attempt(() => localStorage.setItem(key(uid), name)),
    delete: (uid) => void attempt(() => localStorage.removeItem(key(uid))),
  };
}

/** How long after reading the whole account it's read again when signal returns. */
const RELOAD_MS = 15 * 60_000;

export function createServices(): Services {
  const settings: AppSettings = { showSkillText: SHOW_SKILL_TEXT, appVersion: APP_VERSION };
  const refusedListeners = new Set<(change: RefusedChange) => void>();
  const accountReadListeners = new Set<() => void>();
  let lastLoad: { uid: string; at: number } | undefined;
  let loading: { uid: string; done: Promise<void> } | undefined;
  const { config, emulators } = firebaseConfig(import.meta.env, window.location.host);
  const app = initializeApp(config);
  const firebaseAuth = startFirebaseAuth(app);
  // NF-3: what the phone has read stays in its own storage, so it's still there
  // when the app is reopened without signal. Several open tabs share it.
  const firestore = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  if (emulators) {
    const host = window.location.hostname;
    connectAuthEmulator(firebaseAuth, `http://${host}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(firestore, host, 8080);
  }
  const auth = createFirebaseAuth(firebaseAuth);
  const store = createFirestoreStore(
    firestore,
    {
      currentUid: () => firebaseAuth.currentUser?.uid ?? null,
      clock: systemClock,
      ref,
      settings,
    },
    {
      // NF-3: a change the server refused once it was sent is undone on the phone; the app says which.
      onWriteRefused: (error, change) => {
        // NF-12: the app and the server disagreed, so the maintainer hears of it too.
        reportError(error);
        for (const listener of refusedListeners) listener(change);
      },
      // SP-1: reports stay here until the server has them, so one is sent again after the app is reopened.
      outbox: window.localStorage,
    },
  );
  // NF-12: the signed-in user's name and email, so an error report can leave them
  // out. Looked up only for an error that will be reported (when it happens, if
  // the error service is still loading), so no read is spent otherwise. If the lookup fails (the database is what's failing, say), the
  // name last looked up for the same user is used, so the report still goes.
  let lastName: { uid: string; displayName: string } | undefined;
  startErrorReports(async () => {
    const user = firebaseAuth.currentUser;
    if (!user) return {};
    const email = user.email ?? undefined;
    try {
      const { displayName } = await store.profile();
      lastName = { uid: user.uid, displayName };
      return { email, displayName };
    } catch (e) {
      // No profile yet (signing up): there's no display name to leave out.
      if (e instanceof NotFoundError) return { email };
      if (lastName?.uid === user.uid) return { email, displayName: lastName.displayName };
      throw e;
    }
  });
  const accounts = createAccounts({ auth, store: () => store, kept: keptOnPhone() });
  return {
    auth,
    onSignInChange: (listener) => firebaseAuth.onAuthStateChanged(() => listener()),
    ready: firebaseAuth.authStateReady(),
    accounts,
    store,
    ref,
    settings,
    onWriteRefused(listener) {
      refusedListeners.add(listener);
      return () => refusedListeners.delete(listener);
    },
    onAccountRead(listener) {
      accountReadListeners.add(listener);
      return () => accountReadListeners.delete(listener);
    },
    loadWholeAccount() {
      const uid = firebaseAuth.currentUser?.uid;
      // With signal: reports waiting from before go again (SP-1), even when the account was read
      // a moment ago. Not awaited: it waits for Firestore's saved writes.
      const resend = () =>
        void store.resendWaitingReports().catch((error: unknown) => console.warn("Couldn't resend reports", error));
      if (!uid) return Promise.resolve();
      // Every document read is billed (NF-5): signal coming and going on a patchy connection
      // doesn't read everything again each time, and a read already under way is shared.
      if (lastLoad?.uid === uid && Date.now() - lastLoad.at < RELOAD_MS) {
        resend();
        return Promise.resolve();
      }
      if (loading?.uid === uid) return loading.done;
      const done = loadWholeAccount(firestore, uid)
        .then(() => {
          lastLoad = { uid, at: Date.now() };
          for (const listener of accountReadListeners) listener();
          resend();
        })
        .finally(() => {
          if (loading?.done === done) loading = undefined;
        });
      loading = { uid, done };
      return done;
    },
  };
}
