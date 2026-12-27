// The data layer (TF-2): everything the app reads and changes, for the
// signed-in user only. The in-memory fake (MemoryStore, memory-store.ts) is
// what the functional tests use; the Firestore store (M2) implements the same
// interface. Refusals throw the errors in ../errors.ts.

import { AccessDeniedError, NotImplementedError } from "../errors";
import type { Clock } from "../platform/clock";
import type {
  Category,
  Character,
  ClassName,
  EquipCheck,
  Grant,
  NewGrant,
  Id,
  ManualGrant,
  OverLimitAlert,
  PermissionMark,
  ReferenceData,
  ReplacementNotice,
  SheetChange,
  SkillPicker,
  SkillWarning,
  SlotTarget,
  Title,
  TitleScope,
  Totals,
  CharacterSheet,
  Entry,
  SkillEntry,
} from "../rules/types";
import type {
  ClassCorrectionNotice,
  EntryListItem,
  EntryPatch,
  SavedEntry,
  EventOptions,
  ExportFile,
  GainOptions,
  GrantTarget,
  HistoryFilter,
  HistoryRecord,
  ImportPreview,
  ListFilter,
  NewCharacter,
  NewEntry,
  NewReport,
  NewSkill,
  NewTitle,
  PdfFile,
  PrintOptions,
  Profile,
  Report,
  SearchOptions,
  SearchResult,
  SheetDocument,
  SkillView,
  SyncStatus,
} from "./types";

export interface AppSettings {
  /** Whether skill card text is shown: the maintainer's switch (SK-2); the game's owner agreed to it (Q10). */
  showSkillText: boolean;
  /** The app's version, recorded on reports (SP-2). */
  appVersion: string;
}

/** Who the store acts for, and what it works with. */
export interface StoreContext {
  /** The signed-in user's uid, or null when signed out (every call is then refused). */
  currentUid: () => string | null;
  clock: Clock;
  ref: ReferenceData;
  settings: AppSettings;
}

/**
 * An Undo for a change just made (IN-15): `undo` puts it back, once, and is refused after
 * another change to the same character on this phone; `canUndo` says whether it still can.
 */
export interface Undoable {
  undo(): Promise<void>;
  canUndo(): boolean;
}

export interface InventoryStore {
  // ---------------------------------------------------------------- account (AC, PV)
  /** Creates the signed-in user's profile once their email is verified (AC-1, AC-2). */
  createProfile(input: { displayName: string; email: string }): Promise<Profile>;
  profile(): Promise<Profile>;
  setDisplayName(displayName: string): Promise<Profile>;
  /** AC-5: everything goes, after typing the display name to confirm. */
  deleteAccount(typedDisplayName: string): Promise<void>;

  // ---------------------------------------------------------------- characters (CH)
  createCharacter(input: NewCharacter): Promise<Character>;
  /** Name, level and notes (CH-2); a level change is recorded in the history (CH-3). */
  updateCharacter(
    characterId: Id,
    patch: Partial<Pick<Character, "name" | "level" | "notes">>,
    options?: EventOptions,
  ): Promise<Character>;
  /** The warning shown before a class correction (CH-2a). */
  classCorrectionNotice(characterId: Id, to: ClassName): Promise<ClassCorrectionNotice>;
  correctClass(characterId: Id, to: ClassName, options: { confirmed: boolean }): Promise<Character>;
  retireCharacter(characterId: Id): Promise<void>;
  restoreCharacter(characterId: Id): Promise<void>;
  /** CH-6: after typing the character's name to confirm. */
  deleteCharacter(characterId: Id, typedName: string): Promise<void>;
  /** The main list, or the Retired list (CH-5). */
  listCharacters(list: "main" | "retired"): Promise<Character[]>;
  /**
   * EQ-8: every character, retired ones included, with an over-limit alert, by name. What
   * alerts() finds for each, but from what's on the phone (NF-5), with no read from the
   * server: the characters list marks them all, and a title change finds who it left over.
   */
  charactersWithAlerts(): Promise<Character[]>;
  character(characterId: Id): Promise<Character>;

  // ---------------------------------------------------------------- titles (TI)
  addTitle(input: NewTitle): Promise<Title>;
  updateTitle(titleId: Id, patch: Partial<Pick<Title, "name" | "description" | "earned">>): Promise<Title>;
  setTitleScope(titleId: Id, scope: TitleScope): Promise<Title>;
  removeTitle(titleId: Id): Promise<void>;
  listTitles(): Promise<Title[]>;
  /** The titles that apply to a character (TI-2), and the characters a title lists (CH-5). */
  titlesFor(characterId: Id): Promise<Title[]>;
  charactersFor(titleId: Id): Promise<Character[]>;

  // ---------------------------------------------------------------- entries (IN)
  /**
   * Adds an entry outside Skills; recorded as acquired (IN-10, IN-11). An item that isn't arcane
   * and would count beyond its rarity's rules is added inactive, saying why (EQ-10, EQ-11).
   */
  addEntry(characterId: Id, entry: NewEntry, options?: GainOptions): Promise<SavedEntry>;
  /**
   * Any field (IN-8). Raising the quantity is recorded as acquired; other edits aren't recorded.
   * Making an item active beyond its rarity's rules is refused; an edit that would make it count
   * so otherwise (its rarity changed, or made not arcane) saves it inactive, saying why (EQ-10, EQ-11).
   */
  updateEntry(entryId: Id, patch: EntryPatch, options?: GainOptions): Promise<SavedEntry>;
  entry(entryId: Id): Promise<Entry>;
  /**
   * The entry page's read (EQ-5, NF-5): the character, the entry, where it's equipped, and
   * its "Needs …" marks (EQ-9), for which only an equipped weapon or armor reads the sheet.
   * `entry` is null when it isn't in that character's inventory (deleted, under another
   * character, or all of it used, traded or given away).
   */
  entryWithSlot(
    characterId: Id,
    entryId: Id,
  ): Promise<{ character: Character; entry: Entry | null; slot?: SlotTarget; marks: PermissionMark[] }>;
  /** A category's entries, alphabetical, with equipped or active marked (IN-9), optionally filtered (SE-3). */
  listEntries(characterId: Id, category: Category, filter?: ListFilter): Promise<EntryListItem[]>;
  /** IN-12: a consumable or component, one fewer; with an Undo that restores it (IN-13), as a delete's lasts (IN-15). */
  markUsed(entryId: Id, options?: EventOptions): Promise<HistoryRecord & Undoable>;
  /** IN-13: undoes a used record. */
  restoreUsed(historyId: Id, options?: EventOptions): Promise<HistoryRecord>;
  /** IN-14: all or part of the quantity, traded or given away. */
  markTraded(
    entryId: Id,
    options: { kind: "traded" | "given-away"; quantity?: number; note?: string; date?: string },
  ): Promise<HistoryRecord>;
  /** IN-15: no trace left, but Undo works until another change is made to the character on this phone. */
  deleteEntry(entryId: Id): Promise<Undoable>;
  /** Earlier values typed by this user for a free-text field, with the reference data's common ones (IN-2, IN-3, IN-6, IN-7, IN-11). */
  suggestions(
    field: "itemFamily" | "weaponGroup" | "allyType" | "componentTier" | "acquisitionSource",
  ): Promise<string[]>;

  // ---------------------------------------------------------------- skills (SK)
  skillPicker(characterId: Id, options: { allTrees: boolean; query?: string }): Promise<SkillPicker>;
  /** Adds a skill from the list, with any warnings (SK-1, SK-3). Unknown or retired skills are refused (SK-5, RD-3). */
  addSkill(characterId: Id, input: NewSkill): Promise<{ entry: SkillEntry; warnings: SkillWarning[] }>;
  skills(characterId: Id): Promise<SkillView[]>;
  /** SK-9: the character's skills that the list has replaced, by the old skill's name. */
  skillReplacements(characterId: Id): Promise<ReplacementNotice[]>;
  /**
   * SK-9: swaps a replaced skill for what replaced it, keeping its own fields; returns what
   * was added (nothing already held as often as allowed), a message saying so for the Undo
   * bar, and Undo as for a delete (IN-15).
   */
  acceptReplacement(entryId: Id): Promise<{ added: SkillEntry[]; message: string } & Undoable>;

  // ---------------------------------------------------------------- grants and equipping (GR, EQ)
  addGrant(target: GrantTarget, grant: NewGrant): Promise<Grant>;
  addManualGrant(characterId: Id, reason: string, grants: NewGrant[]): Promise<ManualGrant>;
  removeGrant(grantId: Id): Promise<void>;
  /** GR-5, reading only the entry or title the grant is on (NF-5). A grant that isn't on it isn't found. */
  removeGrantFrom(target: GrantTarget, grantId: Id): Promise<void>;
  /** A manual grant and every grant in it (GR-2, GR-5). */
  removeManualGrant(characterId: Id, manualGrantId: Id): Promise<void>;
  /** Equips if allowed; otherwise changes nothing. Returns the check either way (EQ-2 to EQ-11). */
  equip(entryId: Id, target: SlotTarget): Promise<EquipCheck>;
  /**
   * Equips one of the character's entries in the first of `targets` that allows it, from one
   * read of its sheet (EQ-2, NF-5). Returns the checks made, in order, ending at the one
   * allowed; if none is, nothing changes.
   */
  equipFirst(characterId: Id, entryId: Id, targets: SlotTarget[]): Promise<EquipCheck[]>;
  unequip(entryId: Id): Promise<void>;
  /** IN-6, IN-17. Making an item active beyond its rarity's rules is refused (EQ-10, EQ-11). */
  setActive(entryId: Id, active: boolean): Promise<void>;
  totals(characterId: Id): Promise<Totals>;
  /** Current over-limit alerts, naming the grant lost where known (EQ-8). */
  alerts(characterId: Id): Promise<OverLimitAlert[]>;
  /** The character as the rules core sees it, and the last change that may have lost a grant. */
  sheet(characterId: Id): Promise<CharacterSheet>;
  lastChange(characterId: Id): Promise<SheetChange | undefined>;
  /**
   * The sheet and its alerts from one read (NF-5), as sheet() and alerts() give them. Like
   * alerts(), it forgets the last change once nothing is over its limit (EQ-8).
   */
  sheetWithAlerts(characterId: Id): Promise<{ sheet: CharacterSheet; alerts: OverLimitAlert[] }>;

  // ---------------------------------------------------------------- history (HI)
  history(characterId: Id, filter?: HistoryFilter): Promise<HistoryRecord[]>;

  // ---------------------------------------------------------------- search and export (SE, EX)
  search(query: string, options: SearchOptions): Promise<SearchResult[]>;
  /**
   * Reads what a search covers once, and returns a search over it that reads nothing more
   * (NF-5), for searching as the user types. What it covers is as it was when read.
   */
  searcher(options: SearchOptions): Promise<(query: string) => SearchResult[]>;
  printableSheet(options: PrintOptions): Promise<SheetDocument>;
  printablePdf(options: PrintOptions): Promise<PdfFile>;
  exportJson(): Promise<ExportFile>;
  /**
   * IM-1: checks a file's text against the account and says what importing it would do, storing
   * nothing. A file over 5 MB, that isn't JSON, or from a newer format is refused as a whole
   * (ValidationError on "file"), quoting none of it.
   */
  previewImport(text: string): Promise<ImportPreview>;
  /**
   * IM-1: imports the file, checking it again first; refused as a whole (ValidationError on "file")
   * while it has problems. Returns what was done, as the preview said it.
   */
  importFile(text: string): Promise<ImportPreview>;

  // ---------------------------------------------------------------- reports (SP)
  sendReport(input: NewReport): Promise<Report>;
  reports(): Promise<Report[]>;

  // ---------------------------------------------------------------- offline (NF-3)
  syncStatus(): Promise<SyncStatus>;
}

// ---------------------------------------------------------------- shared by the stores

/** The signed-in user's uid; refuses when no one is signed in (PV-1). */
export function requireUid(context: Pick<StoreContext, "currentUid">): string {
  const uid = context.currentUid();
  if (uid === null) throw new AccessDeniedError("Sign in first.");
  return uid;
}

/** A store method a later milestone implements: it always rejects, naming the milestone. */
export const later = (what: string, milestone: string) => async (): Promise<never> => {
  throw NotImplementedError.stub(what, milestone);
};
