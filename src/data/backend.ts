// What a store keeps its records in, for the signed-in user only: the
// in-memory database in tests, Cloud Firestore in the app. The logic that
// decides what to read and change is shared (records.ts), so the data-layer
// tests check the same code the app runs.
//
// Reads return the user's own records. Something that exists but belongs to
// someone else is "not-mine"; a backend that can't tell (Firestore, where
// another user's records are out of reach) says it doesn't exist.
//
// Writes are lists of changes. A backend applies each list as one unit where it
// can, and may send it later (Firestore without signal, NF-3).

import type { Character, Entry, Id, ManualGrant, SlotTarget, Title } from "../rules/types";
import type { HistoryRecord, Profile, Report, SyncStatus } from "./types";

export type NotMine = "not-mine";

/**
 * What's stored beyond the shapes the app works with: where an entry is equipped
 * (EQ-4: one place, so a field on the entry) and a character's manual grants
 * (GR-2). The store (records.ts) hands them out as the sheet's `equipped` and
 * `manualGrants`, never on the entry or character themselves.
 */
export type StoredEntry = Entry & { slot?: SlotTarget };
export type StoredCharacter = Character & { manualGrants?: ManualGrant[] };

/**
 * An entry as the app sees it: without what only the store keeps, nor a weapon's
 * earlier extra damage field, which is no longer used (IN-3).
 */
export function plainEntry(stored: StoredEntry): Entry {
  const { slot: _slot, extraDamage: _earlier, ...entry } = stored as StoredEntry & { extraDamage?: unknown };
  return entry as Entry;
}

/** A history record with its place in the order records were made (HI-1). */
export interface StoredRecord {
  seq: number;
  record: HistoryRecord;
}

export type RecordKind = "character" | "entry" | "history" | "title" | "report";

export type Change =
  | { op: "set-character"; value: Character }
  | { op: "set-entry"; value: StoredEntry }
  | { op: "set-history"; value: StoredRecord }
  | { op: "set-title"; value: Title }
  | { op: "set-report"; value: Report }
  /**
   * Changes fields of a record; an undefined value removes the field. `at` is
   * when the change was made: if two devices change the same field, the later
   * change wins, whichever reaches the server last (NF-3).
   */
  | { op: "update"; kind: "character" | "title"; id: Id; fields: Record<string, unknown>; at: string }
  /** As above, for an entry of `characterId`. */
  | { op: "update"; kind: "entry"; id: Id; characterId: Id; fields: Record<string, unknown>; at: string }
  /** Adds to (or with a negative `by`, takes from) an entry's quantity, so changes on two devices add up (NF-3). */
  | { op: "add-quantity"; entryId: Id; characterId: Id; by: number }
  | { op: "delete"; kind: "character" | "title" | "report"; id: Id }
  /** An entry or history record of `characterId`. */
  | { op: "delete"; kind: "entry" | "history"; id: Id; characterId: Id };

/**
 * The character a change is to, if it's to one (IN-15: another change to it ends Undo).
 * Titles are the player's, not a character's, so a title change is to none, even one
 * whose grants count for one character (TI-2).
 */
export function changedCharacter(change: Change): Id | undefined {
  switch (change.op) {
    case "set-character":
      return change.value.id;
    case "set-entry":
      return change.value.characterId;
    case "set-history":
      return change.value.record.characterId;
    case "add-quantity":
      return change.characterId;
    case "update":
    case "delete":
      if (change.kind === "entry" || change.kind === "history") return change.characterId;
      return change.kind === "character" ? change.id : undefined;
    default:
      return undefined;
  }
}

export interface Backend {
  /**
   * A new, unique ID for a record, or for a grant (kept inside its entry, title or
   * character). Entries and history records belong to `characterId`.
   */
  newId(kind: RecordKind | "grant", characterId?: Id): Id;
  /** A number above every earlier one from this backend, to keep history records in order (HI-1). */
  nextSeq(): number;

  profile(): Promise<Profile | undefined>;
  /** Waits for the server: creating a profile needs signal (NF-3) and may be refused (AC-1). */
  createProfile(profile: Profile): Promise<void>;
  setDisplayName(displayName: string): Promise<void>;
  /** AC-5: removes everything in the account. */
  deleteAccount(): Promise<void>;

  characters(): Promise<StoredCharacter[]>;
  character(id: Id): Promise<StoredCharacter | NotMine | undefined>;
  /** A character's entries, including ones at quantity 0 (kept so a restore can bring them back, IN-13). */
  entries(characterId: Id): Promise<StoredEntry[]>;
  /**
   * The characters, titles and each character's entries (as entries() gives them) from what the
   * phone holds, with no read from the server (NF-5): all of the account once it has been read
   * whole (NF-3), with this phone's own changes.
   */
  accountOnPhone(): Promise<{ characters: StoredCharacter[]; titles: Title[]; entries: Map<Id, StoredEntry[]> }>;
  entry(id: Id): Promise<StoredEntry | NotMine | undefined>;
  history(characterId: Id): Promise<StoredRecord[]>;
  historyRecord(id: Id): Promise<StoredRecord | NotMine | undefined>;
  titles(): Promise<Title[]>;
  title(id: Id): Promise<Title | NotMine | undefined>;
  reports(): Promise<Report[]>;
  /** A number for a new report, different from every other report's (SP-1). */
  reportNumber(): number;

  write(changes: Change[]): Promise<void>;
  syncStatus(): Promise<SyncStatus>;
}
