// Accounts end to end on the Firebase emulators (AC-1, AC-2, AC-5, PV-2,
// NF-13): the real sign-in adapter (src/platform/firebase-auth.ts), the
// Firestore store's account methods and firestore.rules together. The same
// behaviour over the fake sign-in and in-memory store is in
// tests/data/accounts.test.ts; these check the code that talks to Firebase.

import { deleteApp, initializeApp, type FirebaseApp } from "firebase/app";
import {
  GoogleAuthProvider,
  connectAuthEmulator,
  getAuth,
  signInWithCredential,
  signInWithEmailAndPassword,
  type Auth,
} from "firebase/auth";
import { connectFirestoreEmulator, doc, getFirestore, setDoc, waitForPendingWrites } from "firebase/firestore";
import { afterEach, beforeEach, expect } from "vitest";
import { createAccounts, type Accounts } from "../../src/data/accounts";
import { createFirestoreStore } from "../../src/data/firestore-store";
import { AccessDeniedError, ConfirmationError } from "../../src/errors";
import { createFirebaseAuth } from "../../src/platform/firebase-auth";
import { PROJECT_ID, expectRefused, seed, signedIn, useEmulator } from "../support/emulator";
import { FakeClock } from "../support/fake-clock";
import { testReferenceData } from "../support/fixtures";
import { rule } from "../support/rule";

useEmulator();

const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099";
const FIRESTORE_HOST = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";

let apps: FirebaseApp[] = [];

beforeEach(async () => {
  await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT_ID}/accounts`, { method: "DELETE" });
});

afterEach(async () => {
  await Promise.all(apps.map((app) => deleteApp(app)));
  apps = [];
});

/** A phone running the app: its own Firebase app on the emulators, and the app's accounts over it. */
function phone() {
  const app = initializeApp({ projectId: PROJECT_ID, apiKey: "fake-api-key" }, `phone-${apps.length}-${Date.now()}`);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  const firestore = getFirestore(app);
  const [host, port] = FIRESTORE_HOST.split(":");
  connectFirestoreEmulator(firestore, host!, Number(port));
  const provider = createFirebaseAuth(auth, {
    // The emulator signs in to Google with a made-up credential instead of a popup.
    googleSignIn: (a) =>
      signInWithCredential(
        a,
        GoogleAuthProvider.credential(
          JSON.stringify({ sub: "google-wren", email: "wren.g@example.test", email_verified: true }),
        ),
      ),
  });
  const store = createFirestoreStore(firestore, {
    currentUid: () => auth.currentUser?.uid ?? null,
    clock: new FakeClock(),
    ref: testReferenceData(),
    settings: { showSkillText: false, appVersion: "0.1.0-test" },
  });
  // The server's rules hold the invite list (NF-13); the app can't read it.
  const accounts = createAccounts({ auth: provider, store: () => store, inviteList: async () => null });
  return { auth, provider, store, accounts };
}

/** A document as stored, read past the rules (the emulator's owner access). */
async function stored(path: string): Promise<Record<string, unknown> | null> {
  const response = await fetch(
    `http://${FIRESTORE_HOST}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`,
    { headers: { Authorization: "Bearer owner" } },
  );
  if (response.status === 404) return null;
  const body = (await response.json()) as { fields?: Record<string, unknown> };
  return body.fields ?? {};
}

/** The emails the Auth emulator has "sent", as [email, kind]. */
async function sentEmails(): Promise<[string, string][]> {
  const response = await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT_ID}/oobCodes`);
  const body = (await response.json()) as { oobCodes: { email: string; requestType: string }[] };
  return body.oobCodes.map((c) => [c.email, c.requestType]);
}

async function canSignIn(auth: Auth, email: string, password: string): Promise<boolean> {
  try {
    await signInWithEmailAndPassword(auth, email, password);
    return true;
  } catch {
    return false;
  }
}

const wren = { email: "wren@example.test", password: "a made-up password", displayName: "Wrenna", acceptedTerms: true };
const invite = (email: string) => seed({ [`invites/${email}`]: { addedBy: "maintainer" } });

/** The email's owner opens the verification link the Auth emulator kept, and the app makes the profile (AC-1). */
async function verified(accounts: Accounts, email = wren.email) {
  const response = await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT_ID}/oobCodes`);
  const body = (await response.json()) as { oobCodes: { email: string; requestType: string; oobLink: string }[] };
  const code = body.oobCodes.find((c) => c.email === email && c.requestType === "VERIFY_EMAIL");
  expect(code, `the verification email for ${email}`).toBeDefined();
  expect((await fetch(code!.oobLink)).ok, "following the verification link").toBe(true);
  return accounts.finishSignUp();
}

rule(
  { req: ["AC-1", "AC-2", "PV-2", "NF-13"], m: "M2" },
  "an invited email signs up through Firebase: a verification email, and once verified a profile of only the display name and email",
  async () => {
    await invite(wren.email);
    const { auth, accounts } = phone();
    await accounts.signUpWithEmail(wren);
    expect(auth.currentUser?.email, "signed in as").toBe(wren.email);
    expect(await sentEmails(), "emails sent").toEqual([[wren.email, "VERIFY_EMAIL"]]);
    expect(await stored(`users/${auth.currentUser!.uid}`), "Wrenna's profile before verifying").toBeNull();
    const profile = await verified(accounts);
    expect(profile, "Wrenna's profile").toMatchObject({ displayName: "Wrenna", email: wren.email });
    const doc = await stored(`users/${auth.currentUser!.uid}`);
    expect(Object.keys(doc ?? {}).sort(), "the stored profile's fields").toEqual(["displayName", "email"]);
    expect(doc?.displayName, "the stored display name").toEqual({ stringValue: "Wrenna" });
  },
);

rule(
  { req: ["NF-13"], m: "M2" },
  "an email that isn't invited is told sign-up isn't open yet, and no sign-in or profile is left behind",
  async () => {
    const { auth, accounts } = phone();
    const attempt = accounts.signUpWithEmail({ ...wren, email: "stranger@example.test" });
    await expect(attempt, "an uninvited sign-up").rejects.toThrow(AccessDeniedError);
    await expect(attempt, "an uninvited sign-up").rejects.toThrow(/not open yet/i);
    expect(auth.currentUser, "signed in after the refusal").toBeNull();
    expect(await canSignIn(auth, "stranger@example.test", wren.password), "the stranger's sign-in").toBe(false);
  },
);

rule(
  { req: ["AC-1", "AC-3"], m: "M2" },
  "signing out, signing in again with the password, and a reset email for a forgotten one",
  async () => {
    await invite(wren.email);
    const { auth, provider, accounts } = phone();
    await accounts.signUpWithEmail(wren);
    await accounts.signOut();
    expect(provider.currentUser(), "after signing out").toBeNull();
    const user = await accounts.signInWithEmail(wren.email, wren.password);
    expect(user, "signed in again").toMatchObject({ email: wren.email, provider: "password" });
    expect(auth.currentUser?.uid, "the signed-in uid").toBe(user.uid);
    await accounts.resetPassword(wren.email);
    expect((await sentEmails()).at(-1), "the last email sent").toEqual([wren.email, "PASSWORD_RESET"]);
  },
);

rule({ req: ["AC-1", "NF-13"], m: "M2" }, "an invited Google account can sign up, and is known as Google", async () => {
  await invite("wren.g@example.test");
  const { store, accounts } = phone();
  const profile = await accounts.signUpWithGoogle({ displayName: "Wren G", acceptedTerms: true });
  expect(profile, "the Google profile").toMatchObject({ displayName: "Wren G", email: "wren.g@example.test" });
  await accounts.signOut();
  const user = await accounts.signInWithGoogle();
  expect(user, "signed in with Google").toMatchObject({ email: "wren.g@example.test", provider: "google" });
  expect((await store.profile()).displayName, "the profile after signing in again").toBe("Wren G");
});

rule(
  { req: ["AC-5", "PV-1"], m: "M2" },
  "deleting the account removes its trade listings too, and leaves other users' alone",
  async () => {
    await invite(wren.email);
    const { auth, accounts } = phone();
    await accounts.signUpWithEmail(wren);
    await verified(accounts);
    const uid = auth.currentUser!.uid;
    await seed({
      "listings/wrens": {
        ownerUid: uid,
        ownerName: "Wrenna",
        name: "Ember Tonic",
        category: "consumables",
        quantity: 1,
      },
      "listings/other": {
        ownerUid: "someone-else",
        ownerName: "Cassia Vane",
        name: "Rope",
        category: "items",
        quantity: 1,
      },
    });
    await accounts.deleteAccount("Wrenna");
    expect(await stored("listings/wrens"), "Wrenna's listing after deleting her account").toBeNull();
    expect(await stored("listings/other"), "another user's listing").not.toBeNull();
  },
);

rule(
  { req: ["AC-5", "HI-4"], m: "M2" },
  "an account whose character has over 500 level-change records can still be deleted",
  async () => {
    await invite(wren.email);
    const { auth, accounts } = phone();
    await accounts.signUpWithEmail(wren);
    await verified(accounts);
    const rook = `users/${auth.currentUser!.uid}/characters/rook`;
    const docs: Record<string, Record<string, unknown>> = { [rook]: { name: "Rook", className: "Warrior", level: 1 } };
    for (let i = 0; i < 510; i++) docs[`${rook}/history/l${i}`] = { event: "level-changed" };
    await seed(docs);
    await accounts.deleteAccount("Wrenna");
    expect(await stored(rook), "Rook after deleting the account").toBeNull();
    expect(await stored(`${rook}/history/l509`), "Rook's last level-change record").toBeNull();
  },
  { timeout: 120_000 },
);

rule(
  { req: ["AC-1", "NF-13"], m: "M2" },
  "until the email is verified, the account can store no records and list nothing for trade",
  async () => {
    await invite(wren.email);
    const { auth, accounts } = phone();
    await accounts.signUpWithEmail(wren);
    expect(auth.currentUser?.emailVerified, "Wrenna's email verified").toBe(false);
    const db = getFirestore(apps.at(-1)!);
    const uid = auth.currentUser!.uid;
    const refused = async (attempt: Promise<unknown>, what: string) => {
      const code = await attempt.then(
        () => "allowed",
        (e: { code?: string }) => e.code,
      );
      expect(code, what).toBe("permission-denied");
    };
    await refused(
      setDoc(doc(db, `users/${uid}/characters/rook`), { name: "Rook", className: "Warrior", level: 1 }),
      "an unverified account creating a character",
    );
    await refused(
      setDoc(doc(db, `users/${uid}/titles/t1`), { name: "Made-up Title" }),
      "an unverified account adding a title",
    );
    await refused(
      setDoc(doc(db, "listings/l1"), {
        ownerUid: uid,
        ownerName: "Wrenna",
        name: "Tonic",
        category: "consumables",
        quantity: 1,
      }),
      "an unverified account listing something for trade",
    );
  },
);

rule({ req: ["AC-2"], m: "M2" }, "a display name changed in the app is changed on the server", async () => {
  await invite(wren.email);
  const { auth, store, accounts } = phone();
  await accounts.signUpWithEmail(wren);
  await verified(accounts);
  await store.setDisplayName("Wren the Wanderer");
  expect((await stored(`users/${auth.currentUser!.uid}`))?.displayName, "the stored display name").toEqual({
    stringValue: "Wren the Wanderer",
  });
});

rule(
  { req: ["AC-5", "HI-4"], m: "M2" },
  "deleting the account removes the profile, characters, entries, history, titles and the sign-in",
  async () => {
    await invite(wren.email);
    const { auth, accounts } = phone();
    await accounts.signUpWithEmail(wren);
    await verified(accounts);
    const uid = auth.currentUser!.uid;
    const rook = `users/${uid}/characters/rook`;
    await seed({
      [rook]: { name: "Rook", className: "Warrior", level: 1 },
      [`${rook}/entries/e1`]: { category: "consumables", name: "Ember Tonic", quantity: 1 },
      [`${rook}/history/h1`]: { event: "acquired", entryId: "e1", quantity: 1 },
      [`${rook}/history/h2`]: { event: "level-changed" },
      [`users/${uid}/titles/t1`]: { name: "Hero of the Bridge", scope: { level: "player" } },
    });
    await expect(accounts.deleteAccount("Wrena"), "deleting with the wrong name").rejects.toThrow(ConfirmationError);
    expect(await stored(rook), "Rook after the wrong name").not.toBeNull();

    await accounts.deleteAccount("Wrenna");
    for (const path of [
      `users/${uid}`,
      rook,
      `${rook}/entries/e1`,
      `${rook}/history/h1`,
      `${rook}/history/h2`,
      `users/${uid}/titles/t1`,
    ]) {
      expect(await stored(path), `${path} after deleting the account`).toBeNull();
    }
    expect(auth.currentUser, "signed in after deleting").toBeNull();
    expect(await canSignIn(auth, wren.email, wren.password), "Wrenna's sign-in").toBe(false);
  },
);

rule(
  { req: ["NF-13"], m: "M2" },
  "an email taken off the invite list after its profile exists still signs in and keeps its records; others still can't read them",
  async () => {
    await invite(wren.email);
    const { auth, store, accounts } = phone();
    await accounts.signUpWithEmail(wren);
    await verified(accounts);
    const wrenUid = auth.currentUser!.uid;
    const rook = await store.createCharacter({ name: "Rook", className: "Warrior", level: 1 });
    // The store doesn't wait for the server, so wait here: each check below is of what the server kept.
    const firestore = getFirestore(auth.app);
    await waitForPendingWrites(firestore);
    const rookPath = `users/${wrenUid}/characters/${rook.id}`;
    expect((await stored(rookPath))?.level, "Rook's level, as stored before").toEqual({ integerValue: "1" });

    // The maintainer takes the email off the list in the console.
    const removed = await fetch(
      `http://${FIRESTORE_HOST}/v1/projects/${PROJECT_ID}/databases/(default)/documents/invites/${wren.email}`,
      { method: "DELETE", headers: { Authorization: "Bearer owner" } },
    );
    expect(removed.ok, "taking Wrenna's email off the invite list").toBe(true);
    expect(await stored(`invites/${wren.email}`), "Wrenna's invite").toBeNull();

    await accounts.signOut();
    expect(await accounts.signInWithEmail(wren.email, wren.password), "Wrenna, signing in again").toMatchObject({
      uid: wrenUid,
    });
    expect(
      (await store.listCharacters("main")).map((c) => c.name),
      "Wrenna's characters once the invite is gone",
    ).toEqual(["Rook"]);
    await store.updateCharacter(rook.id, { level: 2 });
    await waitForPendingWrites(firestore);
    expect((await stored(rookPath))?.level, "Rook's level, as stored after the change").toEqual({ integerValue: "2" });

    const other = signedIn("cass").firestore();
    await expectRefused(other.doc(rookPath).get(), "Cass reading Rook");
    await expectRefused(other.doc(`users/${wrenUid}`).get(), "Cass reading Wrenna's profile");
  },
);
