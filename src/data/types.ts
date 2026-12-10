// Shapes the data layer stores and returns (TF-2). All times are ISO 8601 UTC
// strings ending in "Z" (NF-8).

import type {
  Category,
  Character,
  ClassName,
  Entry,
  NewGrant,
  HistoryEvent,
  HowGained,
  Id,
  ItemEntry,
  ManualGrant,
  Replacement,
  SkillTier,
  Title,
  TitleScope,
} from "../rules/types";
import type { TotalRow } from "./totals-text";

export interface Profile {
  uid: string;
  displayName: string;
  email: string;
}

export interface NewCharacter {
  name: string;
  className: ClassName;
  level: number;
  notes?: string;
}

/** What the class-correction warning says it affects (CH-2a). */
export interface ClassCorrectionNotice {
  from: ClassName;
  to: ClassName;
  message: string;
  affects: ("class bonus" | "combat dice" | "hearts" | "arcane slots" | "own skill trees")[];
}

type Distribute<T> = T extends unknown
  ? Omit<T, "id" | "characterId" | "quantity" | "grants"> & { quantity?: number; grants?: NewGrant[] }
  : never;
/** An entry to add, outside Skills (skills are added with addSkill, SK-1); its grants get their IDs when it's added. */
export type NewEntry = Distribute<ItemEntry>;

export type EntryPatch = Partial<Omit<ItemEntry, "id" | "characterId" | "category">> & Record<string, unknown>;

/**
 * An entry as added or edited, with why, as the app says it, if its rarity's limit or minimum
 * level (EQ-10, EQ-11) made the save change it: `inactiveBecause` for an item that isn't arcane
 * saved inactive, `unequippedBecause` for an equipped entry unequipped by an edit to its rarity.
 * Neither is stored.
 */
export type SavedEntry = ItemEntry & { inactiveBecause?: string; unequippedBecause?: string };

export interface GainOptions {
  /** When it happened, if not now (HI-3). */
  date?: string;
  /** Acquisition source (IN-11), e.g. "Vendor". */
  source?: string;
  /** e.g. a link to the post in Discord's rewards channel (IN-11). */
  link?: string;
  note?: string;
}

export interface EventOptions {
  date?: string;
  note?: string;
}

export interface NewTitle {
  name: string;
  description?: string;
  earned?: string;
  scope?: TitleScope;
  grants?: NewGrant[];
}

export interface NewSkill {
  skillId: Id;
  howGained: HowGained;
  levelGained: number;
  notes?: string;
}

/** A character's skill as shown (SK-2): the skill list's details plus the user's own fields. */
export interface SkillView {
  entryId: Id;
  skillId: Id;
  name: string;
  tree: string;
  usage: string;
  tier: SkillTier;
  /** Only while card text is turned on (SK-2). */
  text?: string;
  howGained: HowGained;
  levelGained: number;
  notes?: string;
  retired: boolean;
  /** SK-9: what replaced the skill in the list, while the character holds it. */
  replacement?: Replacement;
}

export interface EntryListItem {
  entry: Entry;
  /** Equipped, or active for an ally or an item that isn't arcane (IN-9, IN-17). */
  equipped: boolean;
}

// ---------------------------------------------------------------- history (section 7)

export type { HistoryEvent };

/** The history's events (HI-2), as the app names them. */
export const HISTORY_EVENT_NAMES: Record<HistoryEvent, string> = {
  acquired: "Acquired",
  used: "Used",
  restored: "Restored",
  traded: "Traded",
  "given-away": "Given away",
  "level-changed": "Level changed",
  "class-corrected": "Class corrected",
  received: "Received",
};

/** An entry's details when it left the inventory (IN-16). */
export interface EntrySnapshot {
  name: string;
  category: Category;
  description?: string;
  notes?: string;
  rarity?: string;
  itemFamily?: string;
  quantity: number;
}

export interface HistoryRecord {
  id: Id;
  characterId: Id;
  event: HistoryEvent;
  /** When it happened (HI-3). */
  date: string;
  /** When it was recorded (HI-3). */
  enteredAt: string;
  entryId?: Id;
  /** Name and category at the time, for display after the entry is gone. */
  entryName?: string;
  category?: Category;
  snapshot?: EntrySnapshot;
  quantity?: number;
  note?: string;
  source?: string;
  link?: string;
  /** For "restored": the "used" record it restores (IN-13). */
  restores?: Id;
  /** For level changes and class corrections, e.g. "Level 12 → 13". */
  change?: { from: number | ClassName; to: number | ClassName };
  /** A readable summary, e.g. "Class corrected: Rogue → Warrior". */
  summary: string;
}

export interface HistoryFilter {
  events?: HistoryEvent[];
  categories?: Category[];
}

// ---------------------------------------------------------------- grants

export type GrantTarget = { entryId: Id } | { titleId: Id };

// ---------------------------------------------------------------- search, export (section 10)

export interface SearchOptions {
  /** Search one character (SE-1), or all of the user's characters, retired ones included (SE-2). */
  characterId?: Id;
  allCharacters?: boolean;
}

export interface SearchResult {
  entryId: Id;
  name: string;
  category: Category;
  characterId: Id;
  characterName: string;
  /** Which fields matched: name, description, notes. */
  matched: ("name" | "description" | "notes")[];
}

export interface ListFilter {
  equipped?: boolean;
  rarity?: string;
  itemFamily?: string;
}

export interface PrintOptions {
  /** One character, or every character that isn't retired (EX-1). */
  characterIds: Id[] | "all";
  includeSkillText: boolean;
  paper: "letter" | "a4";
}

/** What the printable sheet contains, before it's laid out as a PDF (EX-1). */
export interface SheetDocument {
  createdAt: string;
  /** Printed on every page (EX-3). */
  pageFooter: string;
  characters: {
    name: string;
    className: ClassName;
    level: number;
    /** EQ-8's over-limit alerts, as the character's page words them. */
    alerts: string[];
    /** A line's value is a number, or for a class bonus with dice "1d4 + 3" (GR-7). */
    totals?: TotalRow[];
    /** GR-6: the effects that apply now, with their sources. */
    effects: string[];
    /**
     * `from`: where an extra slot comes from (EQ-5). `marks`: its "Needs …" marks (EQ-9). Each
     * only when it has some.
     */
    equipped: { slot: string; entry: string; from?: string; marks?: string[] }[];
    /** The paper-doll slots with nothing in them (EQ-5). */
    emptySlots: { slot: string; from?: string }[];
    /** How many arcane slots are used and allowed (EQ-7), and where they come from (EQ-6). */
    arcane: { count: string; from: string };
    /** `active`: an active ally, or an active item that isn't arcane (IN-9, IN-17). */
    categories: { category: Category; entries: { name: string; quantity: number; active?: true }[] }[];
    skills: { name: string; usage: string; tier: SkillTier; text?: string }[];
    titles: { name: string; description?: string }[];
    /** GR-2: each manual grant's reason, and everything it grants. */
    manualGrants: { reason: string; grants: string[] }[];
    notes?: string;
  }[];
}

export interface PdfFile {
  fileName: string;
  mimeType: "application/pdf";
  bytes: Uint8Array;
  pageCount: number;
}

export interface ExportFile {
  /** The format version (EX-4). */
  formatVersion: number;
  exportedAt: string;
  profile: { displayName: string };
  characters: {
    character: Character;
    entries: Entry[];
    equipped: { entryId: Id; slot: string }[];
    manualGrants: ManualGrant[];
    history: HistoryRecord[];
  }[];
  titles: Title[];
  todo: unknown[];
}

/**
 * What importing a file would do (IM-1). While there are `problems`, nothing can be imported
 * and the rest is empty.
 */
export interface ImportPreview {
  /** Every problem in the file, each naming its character and entry, e.g. "Wren, Short Sword: hands must be 1 or 2". */
  problems: string[];
  /** Character by character, in the file's order. */
  characters: ImportCharacterPreview[];
  /** Titles new to the account, each with the character it belongs to, if not player-level. */
  titles: { name: string; character?: string }[];
}

export interface ImportCharacterPreview {
  name: string;
  /** New to the account, or merged into the user's character of that name. */
  isNew: boolean;
  /**
   * Entries added, by name (a skill by its name in the skill list), each with what the app says
   * about it: a skill's warnings (SK-3), a retired skill, an item saved inactive (EQ-10, EQ-11).
   */
  added: { category: Category; name: string; quantity: number; notes: string[] }[];
  /** Quantity changes, e.g. "Healing Potion 3 → 4". */
  changes: string[];
  /** Manual grants added, by reason. */
  manualGrants: string[];
}

// ---------------------------------------------------------------- reports (SP-1 to SP-3)

export type ReportKind = "missing-skill" | "bug" | "idea" | "account-problem";

/** SP-1's kinds of report, as the app and the issues (SP-2) name them. */
export const REPORT_KIND_NAMES: Record<ReportKind, string> = {
  "missing-skill": "Missing or wrong skill",
  bug: "Bug",
  idea: "Idea",
  "account-problem": "Account problem",
};

export const REPORT_KINDS = Object.keys(REPORT_KIND_NAMES) as ReportKind[];

/** SP-1: reports a user can send in a day. The app and the server both check it. */
export const REPORTS_PER_DAY = 15;

export interface NewReport {
  kind: ReportKind;
  subject: string;
  message: string;
  characterId?: Id;
}

export interface Report extends NewReport {
  id: Id;
  /** A number the maintainer and the user can refer to. */
  number: number;
  uid: string;
  sentAt: string;
  /**
   * The UTC day (YYYY-MM-DD) the report counts on (SP-1): the day it was written, or the day it
   * reached the server if it was written more than a day before. Absent on reports from before 0.10.7.
   */
  day?: string;
  appVersion: string;
  /** "pending" until the issue (SP-2) or email (SP-3) is created. */
  /** "not-sent": over the sender's daily limit when it reached the server (SP-1). */
  delivery: "pending" | "issue-created" | "emailed" | "not-sent";
  issueNumber?: number;
}

// ---------------------------------------------------------------- offline (NF-3)

export interface SyncStatus {
  online: boolean;
  /** Changes made offline and not yet sent. */
  pendingChanges: number;
}
