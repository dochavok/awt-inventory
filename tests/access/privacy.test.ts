// Server-side access rules (PV-1, NF-7, TF-11), run against the Firestore
// emulator with the repository's firestore.rules.
//
// Data layout these tests fix for M2 (TF-2):
//   users/{uid}                                   the user's profile (display name)
//   users/{uid}/characters/{characterId}
//   users/{uid}/characters/{characterId}/entries/{entryId}
//   users/{uid}/characters/{characterId}/history/{recordId}
//   users/{uid}/titles/{titleId}
//   users/{uid}/reports/{reportId}                reports to the maintainer (SP-1)
//   users/{uid}/reportDays/{YYYY-MM-DD}           how many reports count on each day (SP-1)
//   listings/{listingId}                          entries offered for trade: only
//                                                 the fields section 3.2 allows
//   invites/{email}                               the allow list (NF-13)
// Each test checks the owner is allowed AND the other user (Cass) and a
// signed-out visitor are refused (TF-8).

import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "vitest";
import { LIMITS } from "../../src/data/validate";
import { levelCap, loadReferenceData } from "../../src/refdata";
import { REPORTS_PER_DAY } from "../../src/data/types";
import { CATEGORIES, CLASS_NAMES, HOW_GAINED_NAMES } from "../../src/rules/types";
import { rule } from "../support/rule";
import {
  expectAllowed,
  expectRefused,
  seed,
  signedIn,
  signedInUnverified,
  signedOut,
  uid,
  useEmulator,
} from "../support/emulator";

useEmulator();

const bram = () => uid("bram");
const character = () => `users/${bram()}/characters/aldric`;

async function seedAldric(): Promise<void> {
  await seed({
    [`users/${bram()}`]: { displayName: "Bramblewick" },
    [character()]: { name: "Aldric", className: "Warrior", level: 25 },
    [`${character()}/entries/aldric-sword`]: {
      category: "weapons",
      name: "Duskfang",
      quantity: 1,
      notes: "Private note",
    },
    [`${character()}/history/h1`]: { event: "acquired", entryId: "aldric-sword", quantity: 1 },
    [`users/${bram()}/titles/t-forest`]: { name: "Friend of the Forest", scope: { level: "player" } },
  });
}

/** Bram, who lists things for trade, is invited and has his profile (NF-13, section 3.2). */
async function seedListingOwner(): Promise<void> {
  await seed({
    "invites/bram@example.test": { addedBy: "maintainer" },
    [`users/${bram()}`]: { displayName: "Bramblewick", email: "bram@example.test" },
  });
}

/** Owner allowed to read and change `path`; Cass and a signed-out visitor refused both. */
async function ownerOnly(path: string, change: Record<string, unknown>, what: string): Promise<void> {
  await seedAldric();
  const mine = signedIn("bram").firestore();
  await expectAllowed(mine.doc(path).get(), `Bram reading his ${what}`);
  await expectAllowed(mine.doc(path).set(change, { merge: true }), `Bram changing his ${what}`);
  for (const [who, db] of [
    ["Cass", signedIn("cass").firestore()],
    ["a signed-out visitor", signedOut().firestore()],
  ] as const) {
    await expectRefused(db.doc(path).get(), `${who} reading Bram's ${what}`);
    await expectRefused(db.doc(path).set(change, { merge: true }), `${who} changing Bram's ${what}`);
    await expectRefused(db.doc(path).delete(), `${who} deleting Bram's ${what}`);
  }
}

rule({ req: ["PV-1", "TF-11", "NF-7"], m: "M2" }, "only Bram can read and change his profile", () =>
  ownerOnly(`users/${uid("bram")}`, { displayName: "Bram the Bold" }, "profile"),
);

rule({ req: ["PV-1", "TF-11"], m: "M2" }, "only Bram can read and change his character Aldric", () =>
  ownerOnly(character(), { level: 26 }, "character Aldric"),
);

rule({ req: ["PV-1", "TF-11"], m: "M2" }, "only Bram can read and change Aldric's entries", () =>
  ownerOnly(`${character()}/entries/aldric-sword`, { quantity: 2 }, "entry Duskfang"),
);

rule({ req: ["PV-1", "TF-11"], m: "M2" }, "only Bram can read and change his titles", () =>
  ownerOnly(`users/${uid("bram")}/titles/t-forest`, { description: "Made-up title." }, "title"),
);

rule({ req: ["PV-1", "TF-11"], m: "M2" }, "Cass can't list Bram's characters, and Bram can", async () => {
  await seedAldric();
  const path = `users/${bram()}/characters`;
  await expectAllowed(signedIn("bram").firestore().collection(path).get(), "Bram listing his characters");
  await expectRefused(signedIn("cass").firestore().collection(path).get(), "Cass listing Bram's characters");
  await expectRefused(signedOut().firestore().collection(path).get(), "a signed-out visitor listing Bram's characters");
});

rule({ req: ["PV-1", "TF-11"], m: "M2" }, "Cass can't create a character in Bram's account, and Bram can", async () => {
  await seedAldric();
  const path = `users/${bram()}/characters/new-one`;
  const data = { name: "Wren", className: "Rogue", level: 1 };
  await expectRefused(signedIn("cass").firestore().doc(path).set(data), "Cass creating a character for Bram");
  await expectAllowed(signedIn("bram").firestore().doc(path).set(data), "Bram creating a character");
});

rule(
  { req: ["PV-1", "HI-4", "TF-11"], m: "M2" },
  "Bram can read and add to Aldric's history but can't edit or remove a record; Cass can't read it",
  async () => {
    await seedAldric();
    const record = `${character()}/history/h1`;
    const mine = signedIn("bram").firestore();
    await expectAllowed(mine.doc(record).get(), "Bram reading a history record");
    await expectAllowed(
      mine.doc(`${character()}/history/h2`).set({ event: "used", entryId: "aldric-sword", quantity: 1 }),
      "Bram adding a history record",
    );
    await expectRefused(mine.doc(record).update({ quantity: 5 }), "Bram editing a history record");
    await expectRefused(mine.doc(record).delete(), "Bram removing one history record on its own");
    await expectRefused(signedIn("cass").firestore().doc(record).get(), "Cass reading Aldric's history");
  },
);

rule(
  { req: ["PV-1", "TF-11"], m: "M2" },
  "any player with a profile can read a trade listing, only its owner can change it, and signed-out visitors can't read it",
  async () => {
    await seedListingOwner();
    await seed({
      [`users/${uid("cass")}`]: { displayName: "Cassia Vane", email: "cass@example.test" },
      "listings/l1": {
        ownerUid: bram(),
        ownerName: "Bramblewick",
        name: "Duskfang",
        category: "weapons",
        quantity: 1,
      },
    });
    await expectAllowed(signedIn("cass").firestore().doc("listings/l1").get(), "Cass reading Bram's listing");
    await expectRefused(
      signedIn("cass").firestore().doc("listings/l1").update({ quantity: 9 }),
      "Cass changing Bram's listing",
    );
    await expectRefused(signedIn("cass").firestore().doc("listings/l1").delete(), "Cass deleting Bram's listing");
    await expectRefused(signedOut().firestore().doc("listings/l1").get(), "a signed-out visitor reading a listing");
    await expectAllowed(
      signedIn("bram").firestore().doc("listings/l1").update({ quantity: 2 }),
      "Bram changing his listing",
    );
  },
);

rule(
  { req: ["PV-1", "TF-11"], m: "M2" },
  "a listing can't carry fields beyond those section 3.2 allows, and can't be created in another user's name",
  async () => {
    await seedListingOwner();
    const listing = { ownerUid: bram(), ownerName: "Bramblewick", name: "Duskfang", category: "weapons", quantity: 1 };
    const db = signedIn("bram").firestore();
    await expectAllowed(db.doc("listings/ok").set(listing), "Bram listing Duskfang");
    await expectRefused(db.doc("listings/notes").set({ ...listing, notes: "Private note" }), "a listing with notes");
    await expectRefused(
      db.doc("listings/char").set({ ...listing, characterName: "Aldric" }),
      "a listing naming the character",
    );
    await expectRefused(
      signedIn("cass").firestore().doc("listings/fake").set(listing),
      "Cass creating a listing in Bram's name",
    );
  },
);

/** A report ID in the database's own form (SP-1): `label`, padded to 20 letters and digits. */
function reportId(label: string): string {
  return label.replace(/[^A-Za-z0-9]/g, "").padEnd(20, "0");
}

/**
 * Sends a report into `owner`'s account as the app does (SP-1): dated now, in one write with
 * its day's counter, which goes up by one and names it.
 */
function sendReport(
  db: ReturnType<ReturnType<typeof signedIn>["firestore"]>,
  owner: string,
  id: string,
  report: Record<string, unknown>,
  /** To send it otherwise: the count's fields (null: no count) and its day. */
  counted: { counter?: Record<string, unknown> | null; day?: string } = {},
): Promise<void> {
  const sentAt = new Date().toISOString();
  const fields = { sentAt, day: sentAt.slice(0, 10), ...report };
  const counter = counted.counter === undefined ? upByOne(id) : counted.counter;
  const batch = db.batch().set(db.doc(`users/${owner}/reports/${id}`), fields);
  if (counter) {
    batch.set(db.doc(`users/${owner}/reportDays/${counted.day ?? String(fields.day)}`), counter, { merge: true });
  }
  return batch.commit();
}

/** A day's count, up by one and naming report `id` (SP-1). */
function upByOne(id: string) {
  return { count: firebase.firestore.FieldValue.increment(1), last: id };
}

rule({ req: ["SP-1", "TF-11"], m: "M3" }, "Bram can send and read his own reports; Cass can't read them", async () => {
  await seedAldric();
  const path = `users/${bram()}/reports/${reportId("r1")}`;
  const report = { number: 12345678, kind: "bug", subject: "Totals", message: "The CM looked wrong." };
  await expectAllowed(
    sendReport(signedIn("bram").firestore(), bram(), reportId("r1"), report),
    "Bram sending a report",
  );
  await expectAllowed(signedIn("bram").firestore().doc(path).get(), "Bram reading his report");
  await expectRefused(signedIn("cass").firestore().doc(path).get(), "Cass reading Bram's report");
  await expectRefused(signedOut().firestore().doc(path).get(), "a signed-out visitor reading Bram's report");
});

rule(
  { req: ["NF-13", "TF-11"], m: "M2" },
  "only an email on the invite list can create an account profile, and nobody can read another email's invite or list them",
  async () => {
    await seed({
      "invites/bram@example.test": { addedBy: "maintainer" },
      "invites/wren@example.test": { addedBy: "maintainer" },
    });
    await expectAllowed(
      signedIn("bram").firestore().doc(`users/${bram()}`).set({ displayName: "Bramblewick" }),
      "Bram, who is invited, creating his profile",
    );
    await expectRefused(
      signedIn("cass")
        .firestore()
        .doc(`users/${uid("cass")}`)
        .set({ displayName: "Cassia Vane" }),
      "Cass, who isn't invited, creating her profile",
    );
    await expectRefused(
      signedIn("bram").firestore().doc("invites/wren@example.test").get(),
      "Bram reading Wren's invite",
    );
    await expectRefused(signedIn("bram").firestore().collection("invites").get(), "Bram listing the invite list");
  },
);

rule(
  { req: ["IN-15", "HI-4", "TF-11"], m: "M2" },
  "deleting an entry takes its history records with it in one batch, and only for Bram",
  async () => {
    await seedAldric();
    const entry = `${character()}/entries/aldric-sword`;
    const record = `${character()}/history/h1`;
    const cass = signedIn("cass").firestore();
    await expectRefused(
      cass.batch().delete(cass.doc(entry)).delete(cass.doc(record)).commit(),
      "Cass deleting Duskfang",
    );
    const mine = signedIn("bram").firestore();
    await expectAllowed(
      mine.batch().delete(mine.doc(entry)).delete(mine.doc(record)).commit(),
      "Bram deleting Duskfang with its record",
    );
  },
);

rule(
  { req: ["CH-6", "HI-4", "TF-11"], m: "M2" },
  "deleting a character takes its history with it in one batch, but a record whose character stays can't go",
  async () => {
    await seedAldric();
    await seed({ [`${character()}/history/h2`]: { event: "level-changed" } });
    const mine = signedIn("bram").firestore();
    await expectRefused(mine.doc(`${character()}/history/h2`).delete(), "Bram removing a level-change record alone");
    await expectAllowed(
      mine
        .batch()
        .delete(mine.doc(character()))
        .delete(mine.doc(`${character()}/history/h2`))
        .commit(),
      "Bram deleting Aldric with his level-change record",
    );
  },
);

rule({ req: ["PV-2", "TF-11"], m: "M2" }, "a profile holds only the display name and email", async () => {
  await seedAldric();
  const mine = signedIn("bram").firestore();
  await expectRefused(
    mine.doc(`users/${bram()}`).set({ realName: "Made-up Name" }, { merge: true }),
    "Bram adding a real name to his profile",
  );
  await expectRefused(mine.doc(`users/${bram()}`).set({ displayName: "" }, { merge: true }), "a blank display name");
});

rule(
  { req: ["NF-13", "TF-11"], m: "M2" },
  "a signed-in user without a profile can't store characters or titles, even in their own account",
  async () => {
    const cass = signedIn("cass").firestore();
    const mine = `users/${uid("cass")}`;
    await expectRefused(
      cass.doc(`${mine}/characters/c1`).set({ name: "Brin", className: "Rogue", level: 8 }),
      "Cass, with no profile, creating a character",
    );
    await expectRefused(
      cass.doc(`${mine}/titles/t1`).set({ name: "Made-up Title" }),
      "Cass, with no profile, adding a title",
    );
    await seed({ [mine]: { displayName: "Cassia Vane" } });
    await expectAllowed(
      cass.doc(`${mine}/characters/c1`).set({ name: "Brin", className: "Rogue", level: 8 }),
      "Cass, once she has a profile, creating a character",
    );
  },
);

rule(
  { req: ["NF-6", "TF-11"], m: "M2" },
  "records can't carry unknown fields or oversized text, so nobody can run up storage",
  async () => {
    await seedAldric();
    const mine = signedIn("bram").firestore();
    const huge = "x".repeat(20_000);
    await expectRefused(
      mine.doc(character()).set({ notes: huge }, { merge: true }),
      "Aldric with 20,000-character notes",
    );
    await expectRefused(
      mine.doc(`${character()}/entries/e2`).set({ category: "consumables", name: "Tonic", quantity: 1, junk: "x" }),
      "an entry with a made-up field",
    );
    await expectRefused(
      mine.doc(`${character()}/history/h9`).set({ event: "used", entryId: "aldric-sword", note: huge }),
      "a history record with a 20,000-character note",
    );
    await expectRefused(
      mine.doc(`users/${bram()}/titles/t2`).set({ name: "t".repeat(500) }),
      "a title with a 500-character name",
    );
    await expectRefused(
      mine.doc("listings/big").set({ ownerUid: bram(), ownerName: "Bramblewick", name: "Duskfang", description: huge }),
      "a listing with a 20,000-character description",
    );
    await expectAllowed(
      mine
        .doc(`${character()}/entries/e3`)
        .set({ category: "consumables", name: "Tonic", quantity: 1, notes: "short" }),
      "an ordinary entry",
    );
  },
);

rule(
  { req: ["NF-3", "NF-6", "TF-11"], m: "M3" },
  "an entry holding every field at its largest can still be created, and each of its fields changed as the app sends it",
  async () => {
    // Firestore stops evaluating a rule after 1,000 expressions and refuses the write. The
    // entry rules' cost grows with how many fields an entry holds, so this entry has them all.
    await seedAldric();
    const entries = `${character()}/entries`;
    const earlier = Date.now() - 60_000;
    const timed = {
      name: "N".repeat(LIMITS.name),
      description: "D".repeat(LIMITS.description),
      notes: "W".repeat(LIMITS.notes),
      itemFamily: "F".repeat(LIMITS.shortText),
      rarity: "R".repeat(LIMITS.shortText),
      hands: 2,
      range: "ranged",
      weaponGroup: "G".repeat(LIMITS.shortText),
      slotKind: "K".repeat(LIMITS.shortText),
      arcane: true,
      allyType: "A".repeat(LIMITS.shortText),
      hearts: LIMITS.hearts,
      active: true,
      tier: "T".repeat(LIMITS.shortText),
      howGained: "trained-old-system",
      levelGained: 25,
      grants: Array.from({ length: LIMITS.grantsPerSource }, (_, i) => ({ id: `g${i}`, kind: "cm", amount: 1 })),
      slot: "S".repeat(LIMITS.shortText),
    };
    const fullest = {
      ...timed,
      category: "weapons",
      quantity: LIMITS.quantity,
      skillId: "s".repeat(LIMITS.shortText),
      edited: Object.fromEntries(Object.keys(timed).map((field) => [field, earlier])),
    };
    expect(Object.keys(fullest), "the fields on the fullest entry").toHaveLength(22);
    await seed({ [`${entries}/fullest`]: fullest });
    const mine = signedIn("bram").firestore();
    await expectAllowed(mine.doc(`${entries}/fullest-new`).set(fullest), "Bram adding the fullest entry");
    const changed: Record<keyof typeof timed, unknown> = {
      name: "M".repeat(LIMITS.name),
      description: "E".repeat(LIMITS.description),
      notes: "V".repeat(LIMITS.notes),
      itemFamily: "f",
      rarity: "r",
      hands: 1,
      range: "melee",
      weaponGroup: "g",
      slotKind: "k",
      arcane: false,
      allyType: "a",
      hearts: 1,
      active: false,
      tier: "t",
      howGained: "quest",
      levelGained: 24,
      grants: timed.grants.slice(1),
      slot: "s",
    };
    // As src/data/firestore-store.ts sends a change: one field and its edit time per write,
    // with the earlier extra damage field removed (IN-3).
    for (const [field, value] of Object.entries(changed)) {
      await expectAllowed(
        mine.doc(`${entries}/fullest`).update({
          [field]: value,
          [`edited.${field}`]: Date.now(),
          extraDamage: firebase.firestore.FieldValue.delete(),
        }),
        `Bram changing the fullest entry's ${field}`,
      );
    }
    await expectAllowed(
      mine.doc(`${entries}/fullest`).update({ quantity: firebase.firestore.FieldValue.increment(-1) }),
      "Bram using one of the fullest entry",
    );
    const stored = (await mine.doc(`${entries}/fullest`).get()).data();
    expect(stored, "the fullest entry after Bram's changes").toMatchObject({
      ...changed,
      quantity: LIMITS.quantity - 1,
    });
  },
);

rule(
  { req: ["IN-3", "NF-6", "TF-11"], m: "M4" },
  "no write may leave the earlier extra damage field on an entry; Bram may remove it from an old record, and Cass can't touch it",
  async () => {
    await seedAldric();
    const entries = `${character()}/entries`;
    await seed({
      [`${entries}/old-axe`]: { category: "weapons", name: "Hand Axe", quantity: 1, notes: "Old", extraDamage: 2 },
    });
    const mine = signedIn("bram").firestore();
    const weapon = { category: "weapons", name: "Throwing Axe", quantity: 1, hands: 1, range: "ranged" };
    for (const [i, value] of ([2, 0, null, "two", { amount: 2 }] as const).entries()) {
      const shown = JSON.stringify(value);
      await expectRefused(
        mine.doc(`${entries}/new-${i}`).set({ ...weapon, extraDamage: value }),
        `Bram adding a weapon with extraDamage ${shown}`,
      );
      await expectRefused(
        mine.doc(`${entries}/aldric-sword`).set({ extraDamage: value }, { merge: true }),
        `Bram giving Duskfang extraDamage ${shown}`,
      );
      await expectRefused(
        mine.doc(`${entries}/old-axe`).update({ extraDamage: value }),
        `Bram changing the old Hand Axe's extraDamage to ${shown}`,
      );
    }
    await expectRefused(
      mine.doc(`${entries}/old-axe`).update({ notes: "Sharp" }),
      "Bram editing the old Hand Axe and leaving the field on it",
    );
    for (const [who, db] of [
      ["Cass", signedIn("cass").firestore()],
      ["a signed-out visitor", signedOut().firestore()],
    ] as const) {
      await expectRefused(
        db.doc(`${entries}/old-axe`).update({ notes: "Mine now", extraDamage: firebase.firestore.FieldValue.delete() }),
        `${who} removing the field from Bram's old Hand Axe`,
      );
      await expectRefused(
        db.doc(`${entries}/aldric-sword`).set({ extraDamage: 2 }, { merge: true }),
        `${who} giving Bram's Duskfang extraDamage`,
      );
    }
    await expectAllowed(mine.doc(`${entries}/new-ok`).set(weapon), "Bram adding a weapon without the field");
    await expectAllowed(
      mine.doc(`${entries}/old-axe`).update({ notes: "Sharp", extraDamage: firebase.firestore.FieldValue.delete() }),
      "Bram editing the old Hand Axe and removing the field",
    );
    const axe = (await mine.doc(`${entries}/old-axe`).get()).data();
    expect(axe, "Bram's old Hand Axe after the edit").toMatchObject({ name: "Hand Axe", notes: "Sharp" });
    expect(axe, "Bram's old Hand Axe after the edit").not.toHaveProperty("extraDamage");
  },
);

rule(
  { req: ["IN-11", "TF-11"], m: "M3" },
  "a history record's link must be a web address starting http:// or https://",
  async () => {
    await seedAldric();
    const mine = signedIn("bram").firestore();
    const record = (link: string) => ({ event: "acquired", entryId: "aldric-sword", quantity: 1, link });
    for (const [i, link] of [
      "mailto:bram@example.test",
      "ftp://files.example.test/sword",
      "javascript:void(0)",
      "discord.example.test/channels/1/2/3",
      "https://",
    ].entries()) {
      await expectRefused(
        mine.doc(`${character()}/history/bad${i}`).set(record(link)),
        `a history record with the link ${link}`,
      );
    }
    for (const [i, link] of [
      "https://discord.example.test/channels/1/2/3",
      "HTTP://discord.example.test/channels/1/2/3",
    ].entries()) {
      await expectAllowed(
        mine.doc(`${character()}/history/web${i}`).set(record(link)),
        `a history record with the link ${link}`,
      );
    }
  },
);

rule({ req: ["PV-2", "TF-11"], m: "M2" }, "a profile's email is the sign-in's own email", async () => {
  await seedAldric();
  const mine = signedIn("bram").firestore();
  await expectRefused(
    mine.doc(`users/${bram()}`).set({ email: "someone.else@example.test" }, { merge: true }),
    "Bram setting someone else's email on his profile",
  );
  await expectAllowed(
    mine.doc(`users/${bram()}`).set({ email: "bram@example.test" }, { merge: true }),
    "Bram keeping his own email on his profile",
  );
});

rule(
  { req: ["PV-1", "NF-13", "TF-11"], m: "M2" },
  "a listing needs its owner's profile, and shows the owner's own display name",
  async () => {
    const listing = {
      ownerUid: uid("cass"),
      ownerName: "Cassia Vane",
      name: "Thornneedle",
      category: "weapons",
      quantity: 1,
    };
    const cass = signedIn("cass").firestore();
    await expectRefused(cass.doc("listings/c1").set(listing), "Cass, with no profile, listing Thornneedle");
    await seed({ [`users/${uid("cass")}`]: { displayName: "Cassia Vane" } });
    await expectRefused(
      cass.doc("listings/c1").set({ ...listing, ownerName: "Bramblewick" }),
      "Cass listing Thornneedle under Bram's display name",
    );
    await expectAllowed(cass.doc("listings/c1").set(listing), "Cass listing Thornneedle under her own name");
  },
);

rule({ req: ["PV-1", "TF-11"], m: "M2" }, "a listing can't be handed to another user", async () => {
  await seed({
    "listings/l1": { ownerUid: bram(), ownerName: "Bramblewick", name: "Duskfang", category: "weapons", quantity: 1 },
  });
  await expectRefused(
    signedIn("bram")
      .firestore()
      .doc("listings/l1")
      .update({ ownerUid: uid("cass") }),
    "Bram giving his listing to Cass",
  );
});

// ---------------------------------------------------------------- writes nobody else may make (TF-11)

rule(
  { req: ["PV-1", "HI-4", "TF-11"], m: "M2" },
  "only Bram can add a record to Aldric's history; Cass and a signed-out visitor can't",
  async () => {
    await seedAldric();
    const record = { event: "used", entryId: "aldric-sword", quantity: 1 };
    await expectRefused(
      signedIn("cass").firestore().doc(`${character()}/history/planted`).set(record),
      "Cass adding a record to Aldric's history",
    );
    await expectRefused(
      signedOut().firestore().doc(`${character()}/history/planted`).set(record),
      "a signed-out visitor adding a record to Aldric's history",
    );
    await expectAllowed(
      signedIn("bram").firestore().doc(`${character()}/history/mine`).set(record),
      "Bram adding a record to Aldric's history",
    );
  },
);

rule(
  { req: ["SP-1", "SP-2", "TF-11"], m: "M3" },
  "nobody else can send, change or delete Bram's reports, and once sent Bram can't change one either",
  async () => {
    await seedAldric();
    const reports = `users/${bram()}/reports`;
    const report = {
      number: 12345678,
      kind: "bug",
      subject: "Totals",
      message: "The CM looked wrong.",
      delivery: "pending",
    };
    const [r1, r2, r3] = ["r1", "r2", "r3"].map(reportId);
    await seed({ [`${reports}/${r1}`]: report });
    for (const [who, db] of [
      ["Cass", signedIn("cass").firestore()],
      ["a signed-out visitor", signedOut().firestore()],
    ] as const) {
      await expectRefused(sendReport(db, bram(), r2!, report), `${who} sending a report in Bram's name`);
      await expectRefused(db.doc(`${reports}/${r1}`).update({ message: "Changed." }), `${who} changing Bram's report`);
      await expectRefused(db.doc(`${reports}/${r1}`).delete(), `${who} deleting Bram's report`);
    }
    const mine = signedIn("bram").firestore();
    await expectRefused(
      mine.doc(`${reports}/${r1}`).update({ delivery: "issue-created" }),
      "Bram marking his own report delivered",
    );
    await expectRefused(
      mine.doc(`${reports}/${r1}`).update({ message: "A new message after sending." }),
      "Bram changing his report's message after sending it",
    );
    await expectAllowed(sendReport(mine, bram(), r3!, report), "Bram sending another report");
  },
);

rule(
  { req: ["SP-1", "TF-11"], m: "M3" },
  "a report's ID must be 20 letters and digits, as the database makes them",
  async () => {
    await seedAldric();
    const mine = signedIn("bram").firestore();
    const report = { number: 12345678, kind: "bug", subject: "Totals", message: "The CM looked wrong." };
    for (const [what, id] of [
      ["a short ID", "r1"],
      ["19 characters", "a".repeat(19)],
      ["21 characters", "a".repeat(21)],
      ["hyphens", "made-up-report-id-12"],
      ["an email address", "bram@example.test000"],
      ["a space", "Report number 123456"],
    ] as const) {
      await expectRefused(sendReport(mine, bram(), id, report), `Bram sending a report with ${what}`);
    }
    await expectAllowed(
      sendReport(mine, bram(), "aB3dE5gH7jK9mN1pQ3sT", report),
      "Bram sending a report with 20 letters and digits",
    );
  },
);

rule(
  { req: ["SP-1", "TF-11"], m: "M3" },
  "a report's number must be a whole number from 10,000,000 to 99,999,999",
  async () => {
    await seedAldric();
    const mine = signedIn("bram").firestore();
    const report = { kind: "bug", subject: "Totals", message: "The CM looked wrong." };
    const refused: [string, Record<string, unknown>][] = [
      ["no number", report],
      ["the number as text", { ...report, number: "12345678" }],
      ["a number with a fraction", { ...report, number: 12345678.5 }],
      ["a negative number", { ...report, number: -1 }],
      ["one below the range", { ...report, number: 9_999_999 }],
      ["one above the range", { ...report, number: 100_000_000 }],
    ];
    for (const [n, [what, data]] of refused.entries()) {
      await expectRefused(sendReport(mine, bram(), reportId(`bad${n}`), data), `Bram sending a report with ${what}`);
    }
    for (const number of [10_000_000, 99_999_999]) {
      await expectAllowed(
        sendReport(mine, bram(), reportId(`ok${number}`), { ...report, number }),
        `Bram sending report number ${number}`,
      );
    }
  },
);

// ---------------------------------------------------------------- reports a day (SP-1)
//   users/{uid}/reportDays/{YYYY-MM-DD}   { count, last }: how many reports count on that UTC day, and the
//                                         last one; written with each report, in the same write

const DAY_MS = 24 * 60 * 60 * 1000;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** A plain report's fields. */
const aReport = { number: 12345678, kind: "bug", subject: "Totals", message: "The CM looked wrong." };

/**
 * Bram's report `id`, dated `sentAt` and counting on `day`, written with `counter` (the counter's
 * fields; undefined: no counter) on the counter document for `counterDay`.
 */
function reportWith(
  id: string,
  options: { sentAt: string; day: string; counterDay?: string; counter?: Record<string, unknown> | undefined },
): Promise<void> {
  const { sentAt, day, counterDay, counter } = options;
  return sendReport(
    signedIn("bram").firestore(),
    bram(),
    id,
    { ...aReport, sentAt, day },
    {
      counter: counter ?? null,
      day: counterDay,
    },
  );
}

rule(
  { req: ["SP-1", "TF-11"], m: "M3" },
  "the database takes 15 of Bram's reports a day and refuses the 16th; Cass's own reports aren't affected",
  async () => {
    await seedAldric();
    await seed({ [`users/${uid("cass")}`]: { displayName: "Cassia" } });
    const mine = signedIn("bram").firestore();
    for (let i = 1; i <= 15; i++) {
      await expectAllowed(sendReport(mine, bram(), reportId(`day${i}x`), aReport), `Bram's report ${i} of the day`);
    }
    await expectRefused(sendReport(mine, bram(), reportId("day16x"), aReport), "Bram's 16th report of the day");
    const today = dayOf(Date.now());
    const counter = await mine.doc(`users/${bram()}/reportDays/${today}`).get();
    expect(counter.get("count"), "Bram's count for today").toBe(15);
    expect(
      (await mine.doc(`users/${bram()}/reports/${reportId("day16x")}`).get()).exists,
      "Bram's 16th report stored",
    ).toBe(false);

    const cass = signedIn("cass").firestore();
    await expectAllowed(sendReport(cass, uid("cass"), reportId("cass1"), aReport), "Cass's first report of the day");
    await expectRefused(cass.doc(`users/${bram()}/reportDays/${today}`).get(), "Cass reading Bram's count for today");
    await expectRefused(
      cass.doc(`users/${bram()}/reportDays/${today}`).set({ count: 1, last: reportId("cass1") }),
      "Cass resetting Bram's count for today",
    );
  },
);

rule(
  { req: ["SP-1", "TF-11"], m: "M3" },
  "a report goes in only with its day's count going up by exactly one and naming it, in the same write",
  async () => {
    await seedAldric();
    const sentAt = new Date().toISOString();
    const day = sentAt.slice(0, 10);
    await expectAllowed(
      reportWith(reportId("first"), { sentAt, day, counter: upByOne(reportId("first")) }),
      "Bram's first report",
    );
    const cases: [string, Record<string, unknown> | undefined][] = [
      ["no count", undefined],
      ["the count up by two", { count: firebase.firestore.FieldValue.increment(2), last: reportId("bad1") }],
      ["the count as it was", { count: 1, last: reportId("bad2") }],
      ["the count naming another report", upByOne(reportId("first"))],
      ["the count as text", { count: "2", last: reportId("bad4") }],
      ["the count with another field", { ...upByOne(reportId("bad5")), note: "extra" }],
    ];
    for (const [n, [what, counter]] of cases.entries()) {
      await expectRefused(reportWith(reportId(`bad${n}`), { sentAt, day, counter }), `Bram's report with ${what}`);
    }
    const mine = signedIn("bram").firestore();
    await expectRefused(
      mine.doc(`users/${bram()}/reportDays/${day}`).set(upByOne(reportId("first")), { merge: true }),
      "Bram's count going up with no report",
    );
    expect((await mine.doc(`users/${bram()}/reportDays/${day}`).get()).get("count"), "Bram's count for today").toBe(1);
    await expectAllowed(
      reportWith(reportId("second"), { sentAt, day, counter: upByOne(reportId("second")) }),
      "Bram's second report",
    );
  },
);

rule(
  { req: ["SP-1", "NF-3", "TF-11"], m: "M3" },
  "a report counts on the day it was written, or on the day it arrives if it was written over a day before or dated ahead",
  async () => {
    await seedAldric();
    const now = Date.now();
    const today = dayOf(now);
    const yesterday = dayOf(now - DAY_MS);
    const tomorrow = dayOf(now + DAY_MS);
    // One second before today began (UTC): written before midnight, arriving after it, within a day.
    const lastNight = new Date(Date.parse(`${today}T00:00:00.000Z`) - 1000).toISOString();
    const cases: [string, string, string, "allowed" | "refused"][] = [
      ["written now, counted yesterday", new Date(now).toISOString(), yesterday, "refused"],
      ["written now, counted tomorrow", new Date(now).toISOString(), tomorrow, "refused"],
      ["written now, counted today", new Date(now).toISOString(), today, "allowed"],
      ["written before midnight, counted the day it arrives", lastNight, today, "refused"],
      ["written before midnight, counted the day it was written", lastNight, yesterday, "allowed"],
      [
        "written two days ago, counted that day",
        new Date(now - 2 * DAY_MS).toISOString(),
        dayOf(now - 2 * DAY_MS),
        "refused",
      ],
      ["written two days ago, counted the day it arrives", new Date(now - 2 * DAY_MS).toISOString(), today, "allowed"],
      ["dated a day ahead, counted that day", new Date(now + DAY_MS).toISOString(), tomorrow, "refused"],
      ["dated a day ahead, counted the day it arrives", new Date(now + DAY_MS).toISOString(), today, "allowed"],
      [
        "dated two minutes ahead, counted that day",
        new Date(now + 120_000).toISOString(),
        dayOf(now + 120_000),
        "allowed",
      ],
    ];
    for (const [n, [what, sentAt, day, expected]] of cases.entries()) {
      const id = reportId(`when${n}`);
      const attempt = reportWith(id, { sentAt, day, counter: upByOne(id) });
      if (expected === "allowed") await expectAllowed(attempt, `Bram's report ${what}`);
      else await expectRefused(attempt, `Bram's report ${what}`);
    }
    const bad: [string, { sentAt: string; day: string; counterDay?: string }][] = [
      ["its day not its count's", { sentAt: new Date(now).toISOString(), day: today, counterDay: yesterday }],
      ["no time it was written", { sentAt: "", day: today }],
      ["a time that isn't one", { sentAt: "yesterday evening", day: today }],
      ["a day that isn't one", { sentAt: new Date(now).toISOString(), day: "someday" }],
    ];
    for (const [n, [what, options]] of bad.entries()) {
      const id = reportId(`odd${n}`);
      await expectRefused(reportWith(id, { ...options, counter: upByOne(id) }), `Bram's report with ${what}`);
    }
  },
);

rule(
  { req: ["SP-1", "AC-5", "TF-11"], m: "M3" },
  "Bram's day counts can be removed only with his account, and never by anyone else",
  async () => {
    await seedAldric();
    const counter = `users/${bram()}/reportDays/${dayOf(Date.now())}`;
    await seed({ [counter]: { count: 15, last: reportId("r15") } });
    await expectRefused(signedIn("cass").firestore().doc(counter).delete(), "Cass removing Bram's count");
    await expectRefused(signedOut().firestore().doc(counter).delete(), "a signed-out visitor removing Bram's count");
    const mine = signedIn("bram").firestore();
    await expectAllowed(mine.doc(counter).get(), "Bram reading his count");
    await expectRefused(mine.doc(counter).delete(), "Bram removing his count, keeping his account");
    await expectAllowed(
      mine
        .batch()
        .delete(mine.doc(`users/${bram()}`))
        .delete(mine.doc(counter))
        .commit(),
      "Bram removing his count with his account",
    );
  },
);

rule(
  { req: ["NF-13", "TF-11"], m: "M2" },
  "no signed-in user can add to, change or remove the invite list, not even their own email",
  async () => {
    await seed({ "invites/bram@example.test": { addedBy: "maintainer" } });
    const cass = signedIn("cass").firestore();
    await expectRefused(cass.doc("invites/cass@example.test").set({ addedBy: "cass" }), "Cass inviting herself");
    await expectRefused(
      cass.doc(`users/${uid("cass")}`).set({ displayName: "Cassia Vane" }),
      "Cass, still not invited, creating her profile",
    );
    const mine = signedIn("bram").firestore();
    await expectRefused(mine.doc("invites/bram@example.test").set({ addedBy: "bram" }), "Bram changing his own invite");
    await expectRefused(mine.doc("invites/bram@example.test").delete(), "Bram removing his own invite");
    await expectRefused(mine.doc("invites/wren@example.test").set({ addedBy: "bram" }), "Bram inviting someone else");
    await expectAllowed(
      mine.doc(`users/${bram()}`).set({ displayName: "Bramblewick" }),
      "Bram, who is invited, creating his profile",
    );
  },
);

rule(
  { req: ["PV-1", "PV-3", "TF-11"], m: "M2" },
  "nobody can query a kind of record across every user's account",
  async () => {
    await seedAldric();
    await seed({ [`users/${bram()}/reports/r1`]: { kind: "bug", subject: "Totals", message: "The CM looked wrong." } });
    for (const [who, db] of [
      ["Cass", signedIn("cass").firestore()],
      ["Bram", signedIn("bram").firestore()],
    ] as const) {
      for (const group of ["characters", "entries", "history", "titles", "reports"]) {
        await expectRefused(db.collectionGroup(group).get(), `${who} querying every account's ${group}`);
      }
    }
    await expectAllowed(
      signedIn("bram").firestore().collection(`${character()}/entries`).get(),
      "Bram listing Aldric's entries",
    );
  },
);

rule(
  { req: ["PV-1", "TF-11"], m: "M2" },
  "Bram can't change his listing to carry notes or the character's name",
  async () => {
    await seedListingOwner();
    await seed({
      "listings/l1": { ownerUid: bram(), ownerName: "Bramblewick", name: "Duskfang", category: "weapons", quantity: 1 },
    });
    const mine = signedIn("bram").firestore();
    await expectRefused(mine.doc("listings/l1").update({ notes: "Private note" }), "Bram adding notes to his listing");
    await expectRefused(
      mine.doc("listings/l1").update({ characterName: "Aldric" }),
      "Bram adding Aldric's name to his listing",
    );
    await expectAllowed(mine.doc("listings/l1").update({ quantity: 2 }), "Bram changing his listing's quantity");
  },
);

// ---------------------------------------------------------------- the app's limits are the server's (NF-6)

/** A value of exactly `max` characters is allowed and one more is refused. */
async function atTheLimit(what: string, max: number, write: (value: string, attempt: string) => Promise<unknown>) {
  await expectAllowed(write("x".repeat(max), "ok"), `${what} of ${max} characters`);
  await expectRefused(write("x".repeat(max + 1), "over"), `${what} of ${max + 1} characters`);
}

rule(
  { req: ["NF-6", "TF-11"], m: "M2" },
  "the server's size limits on profiles, characters, entries and titles are the app's",
  async () => {
    await seedAldric();
    const mine = signedIn("bram").firestore();
    await atTheLimit("Bram's display name", LIMITS.displayName, (displayName) =>
      mine.doc(`users/${bram()}`).set({ displayName }, { merge: true }),
    );
    for (const field of ["name", "notes"] as const) {
      await atTheLimit(`a character's ${field}`, LIMITS[field], (value, n) =>
        mine
          .doc(`users/${bram()}/characters/${field}-${n}`)
          .set({ name: "Wren", className: "Rogue", level: 1, [field]: value }),
      );
    }
    for (const [field, max] of [
      ["name", LIMITS.name],
      ["description", LIMITS.description],
      ["notes", LIMITS.notes],
      ["itemFamily", LIMITS.shortText],
      ["weaponGroup", LIMITS.shortText],
      ["allyType", LIMITS.shortText],
      ["tier", LIMITS.shortText],
    ] as const) {
      await atTheLimit(`an entry's ${field}`, max, (value, n) =>
        mine
          .doc(`${character()}/entries/${field}-${n}`)
          .set({ category: "consumables", name: "Tonic", quantity: 1, [field]: value }),
      );
    }
    for (const field of ["name", "description"] as const) {
      await atTheLimit(`a title's ${field}`, LIMITS[field], (value, n) =>
        mine.doc(`users/${bram()}/titles/${field}-${n}`).set({ name: "Made-up Title", [field]: value }),
      );
    }
  },
);

rule(
  { req: ["NF-6", "IN-11", "SP-1", "TF-11"], m: "M3" },
  "the server's size limits on history notes, sources, links and reports are the app's",
  async () => {
    await seedAldric();
    const mine = signedIn("bram").firestore();
    const record = { event: "acquired", entryId: "aldric-sword", quantity: 1 };
    await atTheLimit("a history note", LIMITS.notes, (note, n) =>
      mine.doc(`${character()}/history/note-${n}`).set({ ...record, note }),
    );
    await atTheLimit("a history source", LIMITS.shortText, (source, n) =>
      mine.doc(`${character()}/history/source-${n}`).set({ ...record, source }),
    );
    const site = "https://example.test/";
    await atTheLimit("a history link", LIMITS.link, (padding, n) =>
      mine.doc(`${character()}/history/link-${n}`).set({ ...record, link: site + padding.slice(site.length) }),
    );
    const report = { number: 12345678, kind: "bug", subject: "Totals", message: "The CM looked wrong." };
    await atTheLimit("a report subject", LIMITS.reportSubject, (subject, n) =>
      sendReport(mine, bram(), reportId(`subject${n}`), { ...report, subject }),
    );
    await atTheLimit("a report message", LIMITS.reportMessage, (message, n) =>
      sendReport(mine, bram(), reportId(`message${n}`), { ...report, message }),
    );
  },
);

/** The level chart's top level, read from data/ (TF-13): firestore.rules has the same (NF-6). */
function topLevel(): number {
  const dir = fileURLToPath(new URL("../../data/", import.meta.url));
  const files = Object.fromEntries(
    readdirSync(dir)
      .filter((f) => f.endsWith(".yaml"))
      .map((f) => [f, readFileSync(join(dir, f), "utf8")]),
  );
  return levelCap(loadReferenceData(files));
}

/** Each value refused, then each allowed, as a field of a document `write` makes. */
async function onlyAllows(
  what: string,
  field: string,
  refused: unknown[],
  allowed: unknown[],
  write: (data: Record<string, unknown>, attempt: string) => Promise<unknown>,
) {
  for (const [n, value] of refused.entries()) {
    await expectRefused(
      write({ [field]: value }, `${field}-bad${n}`),
      `${what} with ${field} ${JSON.stringify(value)}`,
    );
  }
  for (const [n, value] of allowed.entries()) {
    await expectAllowed(write({ [field]: value }, `${field}-ok${n}`), `${what} with ${field} ${JSON.stringify(value)}`);
  }
}

rule(
  { req: ["NF-6", "NF-3", "TF-11"], m: "M3" },
  "the database refuses an entry's field of the wrong type or out of the app's range",
  async () => {
    await seedAldric();
    const mine = signedIn("bram").firestore();
    const entries = `${character()}/entries`;
    const entry = { category: "allies", name: "Made-up Hound", quantity: 1 };
    const add = (data: Record<string, unknown>, id: string) => mine.doc(`${entries}/${id}`).set({ ...entry, ...data });
    const top = topLevel();
    await onlyAllows("an entry", "hearts", ["lots", -1, 1000, 1.5, [1]], [0, 999], add);
    await onlyAllows("an entry", "arcane", ["yes", 1, { a: 1 }], [true, false], add);
    await onlyAllows("an entry", "active", ["yes", 0], [true, false], add);
    await onlyAllows("an entry", "hands", [0, 3, "1", [1, 2], 1.5], [1, 2], add);
    await onlyAllows("an entry", "levelGained", [0, top + 1, "x", 2.5], [1, top], add);
    // NF-3: two phones each using the last one take a quantity below 0.
    await onlyAllows(
      "an entry",
      "quantity",
      [-10_000, 10_000, 1.5, "1", -9_007_199_254_740_991],
      [-9_999, 0, 9_999],
      add,
    );
    await onlyAllows("an entry", "category", ["potions", "", 3], ["weapons", "skills", "components"], add);
    await onlyAllows("an entry", "range", ["far", 1], ["melee", "ranged"], add);
    await onlyAllows("an entry", "howGained", ["stolen", 1], ["starting", "quest", "trained-old-system"], add);

    const sword = `${entries}/aldric-sword`;
    await expectRefused(mine.doc(sword).update({ hearts: "lots" }), "Bram changing Duskfang's hearts to text");
    await expectRefused(
      mine.doc(sword).update({ quantity: firebase.firestore.FieldValue.increment(-10_001) }),
      "Bram taking Duskfang's quantity from 1 to -10,000",
    );
    await expectAllowed(mine.doc(sword).update({ hands: 2 }), "Bram making Duskfang two-handed");
    await expectRefused(
      signedIn("cass").firestore().doc(`${entries}/cass-hound`).set(entry),
      "Cass adding a valid entry to Aldric",
    );
  },
);

rule(
  { req: ["NF-6", "TF-11"], m: "M2" },
  "the database refuses a character's level or class of the wrong type or out of the app's range",
  async () => {
    await seedAldric();
    const mine = signedIn("bram").firestore();
    const hero = { name: "Made-up Hero", className: "Rogue", level: 3 };
    const characters = `users/${bram()}/characters`;
    const add = (data: Record<string, unknown>, id: string) =>
      mine.doc(`${characters}/${id}`).set({ ...hero, ...data });
    const top = topLevel();
    await onlyAllows("a character", "level", [0, top + 1, -9_007_199_254_740_991, "x", 2.5], [1, top], add);
    await onlyAllows("a character", "className", ["Bard", "warrior", 1], ["Warrior", "Mage", "Rogue"], add);
    await expectRefused(mine.doc(character()).update({ level: top + 1 }), "Bram raising Aldric past the top level");
    await expectAllowed(mine.doc(character()).update({ level: top }), "Bram raising Aldric to the top level");
    await expectRefused(
      signedIn("cass").firestore().doc(`${characters}/cass-hero`).set(hero),
      "Cass adding a valid character to Bram's account",
    );
  },
);

rule(
  { req: ["NF-6", "SP-1"], m: "M3" },
  "the rules' lists of classes, categories and ways a skill is gained, and their reports a day, are the app's",
  () => {
    const rules = readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8");
    /** What one of the rules' functions returns, read as JSON. */
    const returned = (name: string): unknown => {
      const found = new RegExp(`function ${name}\\(\\)\\s*\\{\\s*return ([^;]+);\\s*\\}`).exec(rules);
      expect(found, `firestore.rules' ${name}() function`).not.toBeNull();
      return JSON.parse(found![1]!.replace(/'/g, '"'));
    };
    expect(returned("classNames"), "the rules' classes").toEqual([...CLASS_NAMES]);
    expect(returned("categories"), "the rules' categories").toEqual([...CATEGORIES]);
    expect(returned("howGainedNames"), "the rules' ways a skill is gained").toEqual(Object.keys(HOW_GAINED_NAMES));
    expect(returned("reportsPerDay"), "the rules' reports a day").toBe(REPORTS_PER_DAY);
  },
);

// ---------------------------------------------------------------- one character per name, offline too (NF-3, CH-1)
//   users/{uid}/characterNames/name-{name in lower case}   { characterId, name }: the character with the name,
//                                                           and the name as that character has it

rule(
  { req: ["NF-3", "CH-1", "PV-1", "TF-11"], m: "M3" },
  "a name is claimed once, with its character: a taken name is refused, and only Bram can see or change his claims",
  async () => {
    await seedAldric();
    const names = `users/${bram()}/characterNames`;
    await seed({ [`${names}/name-aldric`]: { characterId: "aldric", name: "Aldric" } });
    const mine = signedIn("bram").firestore();
    const characters = `users/${bram()}/characters`;
    const wren = { name: "Wren", className: "Rogue", level: 1 };

    const first = mine.batch();
    first.set(mine.doc(`${characters}/wren`), wren);
    first.set(mine.doc(`${names}/name-wren`), { characterId: "wren", name: "Wren" });
    await expectAllowed(first.commit(), "Bram creating Wren with the name's claim");

    const second = mine.batch();
    second.set(mine.doc(`${characters}/wren-2`), { ...wren, name: "WREN", className: "Mage" });
    second.set(mine.doc(`${names}/name-wren`), { characterId: "wren-2", name: "WREN" });
    await expectRefused(second.commit(), "Bram creating a second Wren with the name's claim");
    expect((await mine.doc(`${characters}/wren-2`).get()).exists, "the second Wren stored").toBe(false);
    expect((await mine.doc(`${names}/name-wren`).get()).data(), "the claim on Wren").toEqual({
      characterId: "wren",
      name: "Wren",
    });

    await expectRefused(
      mine.doc(`${names}/name-brin`).set({ characterId: "brin", name: "Brin" }),
      "Bram claiming a name for a character that doesn't exist",
    );
    await expectRefused(
      mine.doc(`${names}/name-isolde`).set({ characterId: "aldric", name: "Isolde" }),
      "Bram claiming a name his character doesn't have",
    );
    await expectRefused(
      mine.doc(`${names}/name-aldric`).set({ characterId: "aldric", name: "aldric" }),
      "Bram claiming Aldric's name in another case than Aldric has it",
    );
    await expectRefused(
      mine.doc(`${names}/name-aldric`).set({ characterId: "aldric", name: "Aldric", note: "extra" }),
      "Bram claiming a name with a field a claim doesn't have",
    );
    await expectAllowed(mine.doc(`${names}/name-aldric`).get(), "Bram reading his claim on Aldric");
    for (const [who, db] of [
      ["Cass", signedIn("cass").firestore()],
      ["a signed-out visitor", signedOut().firestore()],
    ] as const) {
      await expectRefused(db.doc(`${names}/name-aldric`).get(), `${who} reading Bram's claim on Aldric`);
      await expectRefused(db.collection(names).get(), `${who} listing Bram's claimed names`);
      await expectRefused(
        db.doc(`${names}/name-wren`).set({ characterId: "aldric", name: "Aldric" }),
        `${who} claiming a name for Bram`,
      );
      await expectRefused(db.doc(`${names}/name-aldric`).delete(), `${who} releasing Bram's claim on Aldric`);
    }
    await expectAllowed(mine.doc(`${names}/name-aldric`).delete(), "Bram releasing his claim on Aldric");
  },
);

rule(
  { req: ["NF-3", "CH-1", "CH-2", "CH-6"], m: "M3" },
  "a claim left by a rename or a deleted character can be taken by another character, never one still in use",
  async () => {
    await seedAldric();
    const names = `users/${bram()}/characterNames`;
    const characters = `users/${bram()}/characters`;
    await seed({
      [`${characters}/wren`]: { name: "Brin", className: "Rogue", level: 1 },
      [`${names}/name-wren`]: { characterId: "wren", name: "Wren" },
      [`${names}/name-brin`]: { characterId: "wren", name: "Brin" },
      [`${names}/name-ghost`]: { characterId: "ghost", name: "Ghost" },
    });
    const mine = signedIn("bram").firestore();
    const claimWith = (id: string, name: string) => {
      const batch = mine.batch();
      batch.set(mine.doc(`${characters}/${id}`), { name, className: "Mage", level: 2 });
      batch.set(mine.doc(`${names}/name-${name.toLowerCase()}`), { characterId: id, name });
      return batch.commit();
    };
    await expectAllowed(claimWith("new-wren", "WREN"), "a new WREN taking the claim of the character now named Brin");
    await expectAllowed(claimWith("new-ghost", "Ghost"), "a new Ghost taking the claim of a deleted character");
    await expectRefused(claimWith("new-brin", "brin"), "a new brin taking the claim of the character named Brin");
    await expectAllowed(
      mine.doc(`${names}/name-brin`).set({ characterId: "wren", name: "Brin" }),
      "the character named Brin claiming its own name again",
    );
  },
);

rule(
  { req: ["NF-3", "CH-1", "CH-2"], m: "M3" },
  "the claim İsolde left when renamed Isolde, under its own ID, can be taken by a new İsolde",
  async () => {
    await seedAldric();
    const names = `users/${bram()}/characterNames`;
    const characters = `users/${bram()}/characters`;
    // The phone's lower case of "İsolde" is "i̇solde", so its claim has its own ID; the
    // character was then renamed "Isolde", which the phone claims under "isolde".
    const key = `name-${encodeURIComponent("\u0130solde".toLowerCase())}`;
    await seed({
      [`${characters}/x`]: { name: "Isolde", className: "Mage", level: 4 },
      [`${names}/${key}`]: { characterId: "x", name: "\u0130solde" },
    });
    const mine = signedIn("bram").firestore();
    const batch = mine.batch();
    batch.set(mine.doc(`${characters}/y`), { name: "\u0130solde", className: "Rogue", level: 1 });
    batch.set(mine.doc(`${names}/${key}`), { characterId: "y", name: "\u0130solde" });
    await expectAllowed(batch.commit(), "a new İsolde taking the claim the character now named Isolde left");
  },
);

rule(
  { req: ["NF-3", "PV-1", "TF-11"], m: "M3" },
  "entries, history records and character-level titles can be added only to a character that exists",
  async () => {
    await seedAldric();
    const mine = signedIn("bram").firestore();
    const titles = `users/${bram()}/titles`;
    const forGhost = { name: "Ghost's Honour", scope: { level: "character", characterId: "ghost" } };
    await expectRefused(mine.doc(`${titles}/t-ghost`).set(forGhost), "Bram adding a title to a missing character");
    await expectRefused(
      mine.doc(`${titles}/t-forest`).set({ scope: { level: "character", characterId: "ghost" } }, { merge: true }),
      "Bram moving a title to a missing character",
    );
    await expectAllowed(
      mine.doc(`${titles}/t-aldric`).set({ ...forGhost, scope: { level: "character", characterId: "aldric" } }),
      "Bram adding a title to Aldric",
    );
    await seed({ [`${titles}/t-left`]: forGhost });
    await expectAllowed(
      mine.doc(`${titles}/t-left`).update({ description: "Kept after Ghost was deleted." }),
      "Bram editing a title whose character is gone, without moving it",
    );
    const ghost = `users/${bram()}/characters/ghost`;
    const tonic = { category: "consumables", name: "Tonic", quantity: 1 };
    const record = { event: "acquired", entryId: "tonic", quantity: 1 };
    await expectRefused(mine.doc(`${ghost}/entries/tonic`).set(tonic), "Bram adding an entry to a missing character");
    await expectRefused(mine.doc(`${ghost}/history/h1`).set(record), "Bram adding a record to a missing character");
    await expectAllowed(mine.doc(`${character()}/entries/tonic`).set(tonic), "Bram adding an entry to Aldric");
    await expectAllowed(mine.doc(`${character()}/history/h9`).set(record), "Bram adding a record to Aldric");

    const together = mine.batch();
    together.set(mine.doc(`users/${bram()}/characters/wren`), { name: "Wren", className: "Rogue", level: 1 });
    together.set(mine.doc(`users/${bram()}/characters/wren/entries/rope`), { ...tonic, name: "Silk Rope" });
    await expectAllowed(together.commit(), "Bram adding Wren and her first entry in one write");
  },
);

// ---------------------------------------------------------------- grants and equipping (M4)
//   entries carry `slot` (where one is equipped, EQ-4) and `grants` (GR-2);
//   characters carry `manualGrants` (GR-2); titles carry `grants` (TI-5)

const aGrant = (i: number) => ({ id: `g${i}`, kind: "cm", amount: 1 });

rule(
  { req: ["PV-1", "TF-11", "EQ-4", "GR-2"], m: "M4" },
  "only Bram can equip Aldric's entries and give them grants",
  () => ownerOnly(`${character()}/entries/aldric-sword`, { slot: "main-hand", grants: [aGrant(1)] }, "entry Duskfang"),
);

rule({ req: ["PV-1", "TF-11", "GR-2"], m: "M4" }, "only Bram can keep manual grants on Aldric", () =>
  ownerOnly(
    character(),
    { manualGrants: [{ id: "m1", reason: "DM ruling, Faire 2026", grants: [aGrant(1)] }] },
    "character Aldric's manual grants",
  ),
);

rule({ req: ["PV-1", "TF-11", "TI-5"], m: "M4" }, "only Bram can give his titles grants", () =>
  ownerOnly(`users/${uid("bram")}/titles/t-forest`, { grants: [aGrant(1)] }, "title's grants"),
);

rule(
  { req: ["NF-6", "TF-11", "GR-2", "EQ-4"], m: "M4" },
  "the server's limits on slots, grant lists and manual grants are the app's",
  async () => {
    await seedAldric();
    const mine = signedIn("bram").firestore();
    await atTheLimit("an entry's slot", LIMITS.shortText, (slot) =>
      mine.doc(`${character()}/entries/aldric-sword`).set({ slot }, { merge: true }),
    );
    const grants = (n: number) => Array.from({ length: n }, (_, i) => aGrant(i));
    const lists: [string, string, (n: number) => Record<string, unknown>][] = [
      ["an entry's grants", `${character()}/entries/aldric-sword`, (n) => ({ grants: grants(n) })],
      ["a title's grants", `users/${bram()}/titles/t-forest`, (n) => ({ grants: grants(n) })],
      [
        "Aldric's manual grants",
        character(),
        (n) => ({ manualGrants: Array.from({ length: n }, (_, i) => ({ id: `m${i}`, reason: "R", grants: [] })) }),
      ],
    ];
    for (const [what, path, data] of lists) {
      const max = what === "Aldric's manual grants" ? LIMITS.manualGrants : LIMITS.grantsPerSource;
      await expectAllowed(mine.doc(path).set(data(max), { merge: true }), `${what}, ${max} of them`);
      await expectRefused(mine.doc(path).set(data(max + 1), { merge: true }), `${what}, ${max + 1} of them`);
    }
    await expectRefused(
      mine.doc(character()).set({ manualGrants: "not a list" }, { merge: true }),
      "Aldric's manual grants as text",
    );
  },
);

// ---------------------------------------------------------------- verified players only (AC-1, NF-13, PV-1)

rule(
  { req: ["AC-1", "NF-13", "TF-11"], m: "M2" },
  "an invited email can't create its profile until it's verified",
  async () => {
    await seed({ "invites/bram@example.test": { addedBy: "maintainer" } });
    const profile = { displayName: "Bramblewick", email: "bram@example.test" };
    await expectRefused(
      signedInUnverified("bram").firestore().doc(`users/${bram()}`).set(profile),
      "Bram, invited but not yet verified, creating his profile",
    );
    await expectAllowed(
      signedIn("bram").firestore().doc(`users/${bram()}`).set(profile),
      "Bram, invited and verified, creating his profile",
    );
  },
);

rule(
  { req: ["NF-13", "TF-11"], m: "M2" },
  "a signed-in user can read their own email's invite, verified or not, and no one else's",
  async () => {
    await seed({ "invites/bram@example.test": { addedBy: "maintainer" } });
    for (const [what, context] of [
      ["verified", signedIn("bram")],
      ["not yet verified", signedInUnverified("bram")],
    ] as const) {
      const snap = await context.firestore().doc("invites/bram@example.test").get();
      expect(snap.exists, `Bram (${what}) finding his own invite`).toBe(true);
    }
    const cass = signedInUnverified("cass").firestore();
    const own = await cass.doc("invites/cass@example.test").get();
    expect(own.exists, "Cass, who isn't invited, finding her own invite").toBe(false);
    await expectRefused(cass.doc("invites/bram@example.test").get(), "Cass reading Bram's invite");
    await expectRefused(cass.collection("invites").get(), "Cass listing the invites");
    await expectRefused(signedOut().firestore().doc("invites/bram@example.test").get(), "a signed-out visitor");
  },
);

rule(
  { req: ["AC-1", "TF-11"], m: "M2" },
  "a profile whose email isn't verified can store no records, even in its own account",
  async () => {
    await seed({ [`users/${bram()}`]: { displayName: "Bramblewick", email: "bram@example.test" } });
    const character = { name: "Aldric", className: "Warrior", level: 25 };
    const unverified = signedInUnverified("bram").firestore();
    await expectRefused(
      unverified.doc(`users/${bram()}/characters/aldric`).set(character),
      "Bram, not yet verified, creating a character",
    );
    await expectRefused(
      unverified.doc(`users/${bram()}/titles/t1`).set({ name: "Made-up Title" }),
      "Bram, not yet verified, adding a title",
    );
    await expectAllowed(
      signedIn("bram").firestore().doc(`users/${bram()}/characters/aldric`).set(character),
      "Bram, verified, creating a character",
    );
  },
);

rule(
  { req: ["PV-1", "TF-11"], m: "M2" },
  "a signed-in user with no profile, or with an unverified email, can't read trade listings",
  async () => {
    await seedListingOwner();
    await seed({
      "listings/l1": { ownerUid: bram(), ownerName: "Bramblewick", name: "Duskfang", category: "weapons", quantity: 1 },
    });
    const all = (db: ReturnType<typeof signedOut>) => db.firestore().collection("listings").get();
    const one = (db: ReturnType<typeof signedOut>) => db.firestore().doc("listings/l1").get();
    for (const [who, context] of [
      ["Cass, signed in with no profile", signedIn("cass")],
      ["Cass, not yet verified and with no profile", signedInUnverified("cass")],
    ] as const) {
      await expectRefused(one(context), `${who}, reading Bram's listing`);
      await expectRefused(all(context), `${who}, listing every listing`);
    }
    await seed({ [`users/${uid("cass")}`]: { displayName: "Cassia Vane", email: "cass@example.test" } });
    await expectRefused(one(signedInUnverified("cass")), "Cass, with a profile but not yet verified, reading it");
    await expectRefused(all(signedInUnverified("cass")), "Cass, with a profile but not yet verified, listing them");
    await expectAllowed(one(signedIn("cass")), "Cass, a verified player with a profile, reading it");
    await expectAllowed(all(signedIn("cass")), "Cass, a verified player with a profile, listing them");
  },
);

rule(
  { req: ["PV-1", "AC-5", "TF-11"], m: "M2" },
  "an owner can find their own listings to delete them, even before verifying; no one else can find them that way",
  async () => {
    await seedListingOwner();
    await seed({
      "listings/l1": { ownerUid: bram(), ownerName: "Bramblewick", name: "Duskfang", category: "weapons", quantity: 1 },
    });
    const ownedByBram = (db: ReturnType<typeof signedOut>) =>
      db.firestore().collection("listings").where("ownerUid", "==", bram()).get();
    const found = await ownedByBram(signedInUnverified("bram"));
    expect(
      found.docs.map((d) => d.id),
      "Bram's listings, found by Bram before verifying",
    ).toEqual(["l1"]);
    await expectRefused(ownedByBram(signedIn("cass")), "Cass, with no profile, finding Bram's listings");
  },
);
