// The data layer's logic (TF-2), shared by every store: what each action
// checks, reads and changes. Where the records live is the backend's job
// (backend.ts): the in-memory database in tests, Firestore in the app.

import {
  AccessDeniedError,
  ConfirmationError,
  errorCode,
  NotFoundError,
  RateLimitError,
  ValidationError,
} from "../errors";
import { localZone, sendMoreFrom, toStoredTime, utcDay } from "../platform/time";
import {
  canNeedPermission,
  checkEquip,
  computeTotals,
  fitsSlot,
  marksOn,
  overLimitAlerts,
  permissionMarks,
  rarityBlock,
  slotState,
} from "../rules";
import {
  raisesLimit,
  grantsCount,
  hasActiveSetting,
  isActive,
  entryName as nameOf,
  titleApplies,
} from "../rules/grants";
import {
  acceptedMessage,
  placements,
  skillPicker as pickSkills,
  replacementNotices,
  replacementOf,
  replacementsToAdd,
  skillRetired,
  skillWarnings,
} from "../rules/skills";
import { listNames } from "../rules/words";
import type {
  CharacterSheet,
  Character,
  ClassName,
  Entry,
  EquipCheck,
  Grant,
  Id,
  ItemEntry,
  LossReason,
  ManualGrant,
  NewGrant,
  OverLimitAlert,
  SheetChange,
  SkillEntry,
  SkillGrant,
  SlotTarget,
  Title,
  TitleScope,
} from "../rules/types";
import { FILE_FORMAT_VERSION } from "../rules/import";
import {
  changedCharacter,
  plainEntry,
  type Backend,
  type Change,
  type NotMine,
  type StoredCharacter,
  type StoredEntry,
  type StoredRecord,
} from "./backend";
import { importedRecord, planImport, readImportFile, type ImportPlan } from "./import";
import { matchesFilter, searchEntries } from "./search";
import { buildSheet, byName, renderPdf } from "./sheet";
import { requireUid, type InventoryStore, type StoreContext } from "./store";
import type {
  EntryListItem,
  EntrySnapshot,
  ExportFile,
  GainOptions,
  HistoryRecord,
  PrintOptions,
  Profile,
  Report,
  GrantTarget,
  SkillView,
} from "./types";
import { REPORT_KINDS, REPORTS_PER_DAY } from "./types";
import * as check from "./validate";

/** A character as the app sees it: without what only the store keeps (backend.ts). */
function plainCharacter(stored: StoredCharacter): Character {
  const { manualGrants: _manual, ...character } = stored;
  return character;
}

/** The fields that decide where an entry can be equipped (EQ-2, EQ-3, EQ-7). */
const PLACEMENT = ["slotKind", "arcane", "hands"];

/** Whether an edit's grants are the entry's own, whatever the order of their fields (an absent list is empty). */
function sameGrants(given: unknown, kept: Grant[] | undefined): boolean {
  if (!Array.isArray(given) || !given.every((g) => typeof g === "object" && g !== null)) return false;
  const canonical = (list: object[]) =>
    JSON.stringify(
      list.map((g) =>
        Object.entries(g)
          .filter(([, v]) => v !== undefined)
          .sort(([a], [b]) => a.localeCompare(b)),
      ),
    );
  return canonical(given as object[]) === canonical(kept ?? []);
}

/** Newest first; records made together keep the order they were made in (HI-1). */
const newestFirst = (a: StoredRecord, b: StoredRecord) => b.record.date.localeCompare(a.record.date) || b.seq - a.seq;

/** Removes undefined fields, as a stored record has none. */
function tidy<T extends object>(value: T): T {
  for (const key of Object.keys(value) as (keyof T)[]) if (value[key] === undefined) delete value[key];
  return value;
}

/** The fields that differ between two versions of a record; undefined where a field was removed. */
function changedFields(before: object, after: object, skip: string[]): Record<string, unknown> {
  const a = before as Record<string, unknown>;
  const b = after as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (skip.includes(key)) continue;
    if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) out[key] = b[key];
  }
  return out;
}

export function createRecordsStore(backend: Backend, context: StoreContext): InventoryStore {
  const { clock, ref, settings } = context;
  const now = () => toStoredTime(clock.now());

  // ---------------------------------------------------------------- access (PV-1)

  const uid = () => requireUid(context);

  function mine<T>(found: T | NotMine | undefined, kind: string, id: Id, refusal: string): T {
    if (found === undefined) throw new NotFoundError(kind, id);
    if (found === "not-mine") throw new AccessDeniedError(refusal);
    return found;
  }

  async function ownProfile(): Promise<Profile> {
    const me = uid();
    const profile = await backend.profile();
    if (!profile) throw new NotFoundError("profile", me);
    return profile;
  }

  /** The character as stored, with its manual grants. */
  async function storedCharacter(characterId: Id): Promise<StoredCharacter> {
    uid();
    return mine(await backend.character(characterId), "character", characterId, "That character isn't yours.");
  }

  async function ownCharacter(characterId: Id): Promise<Character> {
    return plainCharacter(await storedCharacter(characterId));
  }

  /** The entry as stored, with where it's equipped; one used up or traded away isn't found. */
  async function storedEntry(entryId: Id): Promise<StoredEntry> {
    uid();
    const entry = mine(await backend.entry(entryId), "entry", entryId, "That character isn't yours.");
    if (entry.quantity <= 0) throw new NotFoundError("entry", entryId);
    return entry;
  }

  async function ownEntry(entryId: Id): Promise<Entry> {
    return plainEntry(await storedEntry(entryId));
  }

  async function ownTitle(titleId: Id): Promise<Title> {
    uid();
    return mine(await backend.title(titleId), "title", titleId, "That title isn't yours.");
  }

  async function storedCharacters(): Promise<StoredCharacter[]> {
    uid();
    return backend.characters();
  }

  async function myCharacters(): Promise<Character[]> {
    return (await storedCharacters()).map(plainCharacter);
  }

  async function myTitles(): Promise<Title[]> {
    uid();
    return backend.titles();
  }

  /** A character's entries still in the inventory (quantity above 0), as stored. */
  const storedEntriesOf = async (characterId: Id): Promise<StoredEntry[]> =>
    (await backend.entries(characterId)).filter((e) => e.quantity > 0);

  /** A character's entries still in the inventory (quantity above 0). */
  const entriesOf = async (characterId: Id) => (await storedEntriesOf(characterId)).map(plainEntry);

  /** IN-15: how many changes this store has made to each character, so an Undo can tell if another came since. */
  const changeCounts = new Map<Id, number>();
  const changesTo = (characterId: Id) => changeCounts.get(characterId) ?? 0;

  async function write(changes: Change[]): Promise<void> {
    await backend.write(changes);
    const characters = new Set(changes.map(changedCharacter));
    for (const id of characters) if (id !== undefined) changeCounts.set(id, changesTo(id) + 1);
  }

  // ---------------------------------------------------------------- names and history

  const entryName = (entry: Entry) => nameOf(entry, ref);

  function snapshot(entry: ItemEntry, quantity: number): EntrySnapshot {
    const s: EntrySnapshot = { name: entry.name, category: entry.category, quantity };
    if (entry.description !== undefined) s.description = entry.description;
    if (entry.notes !== undefined) s.notes = entry.notes;
    if ("rarity" in entry && entry.rarity !== undefined) s.rarity = entry.rarity;
    if (entry.itemFamily !== undefined) s.itemFamily = entry.itemFamily;
    return s;
  }

  /** A new history record, and the change that stores it. */
  function record(
    characterId: Id,
    fields: Omit<HistoryRecord, "id" | "characterId" | "enteredAt">,
  ): { record: HistoryRecord; change: Change } {
    const r = tidy<HistoryRecord>({
      id: backend.newId("history", characterId),
      characterId,
      enteredAt: now(),
      ...fields,
    });
    return { record: r, change: { op: "set-history", value: { seq: backend.nextSeq(), record: r } } };
  }

  function aboutEntry(entry: Entry) {
    return { entryId: entry.id, entryName: entryName(entry), category: entry.category };
  }

  /** A gain's date, note, source and link, checked before anything is stored (HI-3, IN-11). */
  function gainOptions(options: GainOptions) {
    return {
      ...check.eventOptions(options, now()),
      source: check.optionalText("source", options.source, check.LIMITS.shortText, "source")?.trim(),
      link: check.webLink("link", options.link),
    };
  }

  function acquired(entry: Entry, quantity: number, gain: ReturnType<typeof gainOptions>) {
    return record(entry.characterId, {
      event: "acquired",
      ...gain,
      ...aboutEntry(entry),
      quantity,
      summary: `Acquired ${quantity} × ${entryName(entry)}`,
    });
  }

  // ---------------------------------------------------------------- characters (CH)

  /** `characters`: the user's characters, if already read. */
  async function uniqueName(name: string, except?: Id, characters?: Character[]): Promise<void> {
    const key = check.characterNameKey(name);
    const clash = (characters ?? (await myCharacters())).find(
      (c) => c.id !== except && check.characterNameKey(c.name) === key,
    );
    if (clash) throw new ValidationError("name", `You already have a character called ${clash.name}.`);
  }

  /** NF-6: refuses `adding` more entries when a character would have more than it can (`entries` are its own). */
  function checkCount(entries: Entry[], adding = 1): void {
    if (entries.length + adding > check.LIMITS.entriesPerCharacter) {
      throw new ValidationError(
        "entries",
        `A character can have at most ${check.LIMITS.entriesPerCharacter.toLocaleString("en-US")} entries.`,
      );
    }
  }

  // ---------------------------------------------------------------- grants (GR-1, GR-2)

  /** Grants for a new source, checked and given their IDs. */
  function newGrants(input: unknown): Grant[] {
    return withIds(check.grantList(input, ref));
  }

  /** Checked grants given their IDs. */
  function withIds(grants: NewGrant[]): Grant[] {
    return grants.map((g) => ({ ...g, id: backend.newId("grant") }) as Grant);
  }

  // ---------------------------------------------------------------- import (IM-1)

  /** What importing `text` would do, against the account as it is now; stores nothing. */
  async function importPlan(text: string): Promise<ImportPlan> {
    uid();
    const file = readImportFile(text);
    const [characters, titles] = await Promise.all([storedCharacters(), myTitles()]);
    // Only the characters the file names are merged into, so only theirs are read.
    const named = new Set(
      (Array.isArray(file.characters) ? file.characters : []).flatMap((part: unknown) => {
        const name = (part as { character?: { name?: unknown } } | null)?.character?.name;
        return typeof name === "string" ? [check.characterNameKey(name.trim())] : [];
      }),
    );
    const withEntries = await Promise.all(
      characters.map(async (stored) => ({
        stored,
        entries: named.has(check.characterNameKey(stored.name)) ? await storedEntriesOf(stored.id) : [],
      })),
    );
    return planImport(file, { characters: withEntries, titles, now: now() }, ref);
  }

  /**
   * A new character's history from a file, as it is, given new IDs: links to the file's
   * entries and records follow them, and the order it was made in is kept (HI-1). The
   * file lists it newest first, so its last record is given the first place.
   */
  function importedHistory(characterId: Id, given: Record<string, unknown>[], entries: Map<string, Id>): Change[] {
    const records = new Map<string, Id>();
    const ids = given.map((raw) => {
      const id = backend.newId("history", characterId);
      if (typeof raw.id === "string") records.set(raw.id, id);
      return id;
    });
    const seqs = given.map(() => backend.nextSeq()).reverse();
    return given.map((raw, i) => ({
      op: "set-history",
      value: {
        seq: seqs[i]!,
        record: tidy<HistoryRecord>({ ...importedRecord(raw, { entries, records }), id: ids[i]!, characterId }),
      },
    }));
  }

  /** One more grant on a source that has `existing`, checked (GR-1) and within the limit (NF-6). */
  function oneMore(existing: Grant[] | undefined, input: NewGrant): Grant[] {
    const list = existing ?? [];
    check.atMost(list.length + 1, check.LIMITS.grantsPerSource, "grants", "One source", "grants");
    return [...list, { ...check.grant(input, ref), id: backend.newId("grant") } as Grant];
  }

  // ---------------------------------------------------------------- the last change (EQ-8)

  /**
   * The last change that may have lost a slot, per character, so an alert can name
   * it. Kept on this phone for this session only: after the app is reopened, an alert
   * shows without its cause (EQ-8 "where known").
   */
  const lastChanges = new Map<Id, SheetChange>();

  /** What a change has read already, as stored, so its sheets don't read it again (NF-5). */
  interface Known {
    titles?: Title[];
    characters?: StoredCharacter[];
    /** Each character's entries still in the inventory. */
    entries?: ReadonlyMap<Id, StoredEntry[]>;
  }

  /** The grants the user gave an entry (GR-2); a skill has none of its own. */
  const ownGrants = (entry: Entry): Grant[] | undefined => (entry.category === "skills" ? undefined : entry.grants);

  /** An entry's grants: its own, or a skill's from the skill list (SK-7). */
  function grantsOf(entry: Entry): SkillGrant[] | undefined {
    if (entry.category === "skills") return ref.skillGrants.find((s) => s.skill === entry.skillId)?.grants;
    return ownGrants(entry);
  }

  /**
   * Whether losing these grants can lower a limit (slots, arcane slots or a rarity allowance),
   * the only way a change raises an alert (EQ-8, EQ-10).
   */
  const losesLimit = (grants: SkillGrant[] | undefined) => grants?.some(raisesLimit) === true;

  /**
   * Why an entry can't count toward its rarity on its character (EQ-10, EQ-11, IN-17): the
   * block's message, or undefined if it can. The entry is checked as given (added, edited or
   * stored), but neither active nor equipped, so its own grants don't count yet, as when it's
   * equipped (EQ-10). In `from.sheet` if the caller has read it, otherwise read only when the
   * rarity has a limit or a minimum level, and only what the caller hasn't (`from.known`, NF-5).
   */
  async function rarityRefusal(
    entry: ItemEntry,
    from: { sheet?: CharacterSheet; known?: Known } = {},
  ): Promise<string | undefined> {
    const rarity = "rarity" in entry ? ref.rarities.find((r) => r.id === entry.rarity) : undefined;
    if (rarity?.limit === undefined && rarity?.minLevel === undefined) return undefined;
    const read = from.sheet ?? (await sheetFor(entry.characterId, from.known));
    const uncounted = (entry.category === "items" ? { ...entry, active: false } : entry) as Entry;
    const withIt = {
      ...read,
      entries: [...read.entries.filter((e) => e.id !== entry.id), uncounted],
      equipped: read.equipped.filter((q) => q.entryId !== entry.id),
    };
    return rarityBlock(withIt, ref, entry.id)?.block?.message;
  }

  /** Whether an entry's grants count now (GR-3), where it's stored as equipped, if it still fits there. */
  const countsNow = (entry: StoredEntry): boolean => grantsCount(entry, equippedAt(entry));

  /**
   * Where an entry is equipped: its stored slot, if the entry fits there. Two phones'
   * changes merged (NF-3) can leave one stored in a slot it no longer fits (EQ-4), and it
   * then counts as unequipped until it's equipped again.
   */
  function equippedAt(entry: StoredEntry): SlotTarget | undefined {
    return entry.slot !== undefined && fitsSlot(entry, entry.slot) ? entry.slot : undefined;
  }

  /** The character an entry's change can take slots from: its own, if the entry's slot grants count now. */
  const losingFrom = (entry: StoredEntry): Id[] =>
    countsNow(entry) && losesLimit(grantsOf(entry)) ? [entry.characterId] : [];

  /**
   * Writes `changes`. For each of `characterIds` (the characters the change can take
   * slots from), keeps the sheet as it was and why it changed, so an alert can name the
   * slot lost (EQ-8). Kept before the write, so a screen that reads the alerts as the
   * change lands sees its cause, and put back as it was if the write fails. Returns the
   * causes it kept, so whoever undoes the change can forget just those. `known` is what
   * the caller has read already for this change, so those sheets aren't read again (NF-5).
   */
  async function writeLosing(
    changes: Change[],
    reason: LossReason,
    characterIds: Id[],
    known: Known = {},
  ): Promise<SheetChange[]> {
    const titles = characterIds.length > 0 ? (known.titles ?? (await myTitles())) : [];
    const sheets = await Promise.all(characterIds.map((id) => sheetFor(id, { ...known, titles })));
    const kept = sheets.map((before) => ({
      id: before.character.id,
      earlier: lastChanges.get(before.character.id),
      mine: { before, reason },
    }));
    for (const k of kept) lastChanges.set(k.id, k.mine);
    try {
      await write(changes);
    } catch (error) {
      // Only where it's still this change's cause: another change since keeps its own.
      for (const k of kept) {
        if (lastChanges.get(k.id) !== k.mine) continue;
        if (k.earlier) lastChanges.set(k.id, k.earlier);
        else lastChanges.delete(k.id);
      }
      throw error;
    }
    return kept.map((k) => k.mine);
  }

  /**
   * An Undo for a change to `characterId` just written (IN-15), once only, with no time limit
   * until another change is made to that character: `restore` puts things back, and then the
   * `causes` the change kept no longer explain an alert (EQ-8). `name` is what's brought back.
   */
  function undoable(
    characterId: Id,
    name: string,
    action: string,
    causes: SheetChange[],
    restore: () => Promise<void>,
  ) {
    const changesThen = changesTo(characterId);
    let undone = false;
    const canUndo = () => !undone && changesTo(characterId) === changesThen;
    const undo = async (): Promise<void> => {
      if (undone) throw new ValidationError("undo", `${name} was brought back already.`);
      if (changesTo(characterId) !== changesThen) {
        // A deleted character is the change to name (CH-6).
        const { name: characterName } = await storedCharacter(characterId);
        throw new ValidationError("undo", `It's too late to undo ${action}: ${characterName} has changed since.`);
      }
      await restore();
      causes.forEach(forget);
      undone = true;
    };
    return { undo, canUndo };
  }

  /** Forgets `change` as its character's cause, if it still is (a later change keeps its own). */
  function forget(change: SheetChange): void {
    const id = change.before.character.id;
    if (lastChanges.get(id) === change) lastChanges.delete(id);
  }

  /** The characters a title's grants count for (TI-5), as stored. */
  async function storedUnder(scope: TitleScope): Promise<StoredCharacter[]> {
    // A character-level title can outlive its character (CH-6 keeps it if the delete fails part-way).
    return (await storedCharacters()).filter((c) => titleApplies(scope, c.id));
  }

  const ids = (characters: StoredCharacter[]): Id[] => characters.map((c) => c.id);

  /** The class a correction changes to (CH-2a): a class, and not the one the character has. */
  function classCorrection(character: Character, to: unknown): ClassName {
    const className = check.className(to);
    if (className === character.className) {
      throw new ValidationError("className", `${character.name} is already a ${className}.`);
    }
    return className;
  }

  function correctionMessage(from: ClassName, to: ClassName): string {
    return (
      `A class can't change in the game, so only correct it if ${from} was a mistake when the character was created. ` +
      `Changing it to ${to} changes the class bonus, combat dice, hearts and arcane slots, ` +
      `and which skills are in the character's own trees.`
    );
  }

  function update(kind: "character" | "title", id: Id, fields: Record<string, unknown>): Change[] {
    return Object.keys(fields).length === 0 ? [] : [{ op: "update", kind, id, fields, at: now() }];
  }

  /** Deletes an entry or history record of `characterId`. */
  const deletion = (kind: "entry" | "history", id: Id, characterId: Id): Change => ({
    op: "delete",
    kind,
    id,
    characterId,
  });

  /** As `update`, for an entry, which belongs to a character. */
  function entryUpdate(entry: { id: Id; characterId: Id }, fields: Record<string, unknown>): Change[] {
    const { id, characterId } = entry;
    return Object.keys(fields).length === 0
      ? []
      : [{ op: "update", kind: "entry", id, characterId, fields, at: now() }];
  }

  // ---------------------------------------------------------------- skills (SK)

  function skillView(entry: SkillEntry): SkillView {
    const skill = ref.skills.find((s) => s.id === entry.skillId);
    // SK-2: every tree, for a skill in several, in the skill list's order.
    const trees = (skill ? placements(skill) : []).map((p) => ref.trees.find((t) => t.id === p.tree)?.name ?? p.tree);
    const view: SkillView = {
      entryId: entry.id,
      skillId: entry.skillId,
      name: skill?.name ?? entry.skillId,
      tree: trees.join(", "),
      usage: skill?.usage ?? "",
      tier: skill?.tier ?? "normal",
      howGained: entry.howGained,
      levelGained: entry.levelGained,
      retired: skill?.retired ?? false,
    };
    if (settings.showSkillText && skill?.text !== undefined) view.text = skill.text;
    if (entry.notes !== undefined) view.notes = entry.notes;
    const replacement = replacementOf(entry.skillId, ref);
    if (replacement) view.replacement = replacement;
    return view;
  }

  /** The character as the rules core sees it: entries, where they're equipped, titles and manual grants. */
  function sheetOf(stored: StoredCharacter, entries: StoredEntry[], titles: Title[]): CharacterSheet {
    return {
      character: plainCharacter(stored),
      entries: entries.map(plainEntry),
      equipped: entries.flatMap((e) => {
        const slot = equippedAt(e);
        return slot === undefined ? [] : [{ entryId: e.id, slot }];
      }),
      titles: applying(titles, stored.id),
      manualGrants: stored.manualGrants ?? [],
    };
  }

  /**
   * sheetOf, read: only what the caller doesn't already have in `known` (NF-5). What it reads is
   * kept in `known` where that had none, so the caller's next step can reuse it.
   */
  async function sheetFor(characterId: Id, known: Known = {}): Promise<CharacterSheet> {
    const [stored, entries, titles] = await Promise.all([
      known.characters?.find((c) => c.id === characterId) ?? storedCharacter(characterId),
      known.entries?.get(characterId) ?? storedEntriesOf(characterId),
      known.titles ?? myTitles(),
    ]);
    known.characters ??= [stored];
    known.entries ??= new Map([[characterId, entries]]);
    known.titles ??= titles;
    return sheetOf(stored, entries, titles);
  }

  /** The sheet and its alerts, from one read (NF-5). */
  async function sheetWithAlerts(characterId: Id): Promise<{ sheet: CharacterSheet; alerts: OverLimitAlert[] }> {
    const cause = lastChanges.get(characterId);
    const sheet = await sheetFor(characterId);
    const alerts = overLimitAlerts(sheet, ref, cause);
    // With nothing over its limit, the cause is done with: a later alert has a cause of its own.
    // Unless a change made during the read has kept a new one.
    if (alerts.length === 0 && cause) forget(cause);
    return { sheet, alerts };
  }

  /** Equips an entry of `sheet` in the first of `targets` that allows it, checking each against that one read (NF-5). */
  async function equipOnSheet(sheet: CharacterSheet, entryId: Id, targets: SlotTarget[]): Promise<EquipCheck[]> {
    const checks: EquipCheck[] = [];
    for (const target of targets) {
      const result = checkEquip(sheet, ref, entryId, target);
      checks.push(result);
      if (result.outcome === "allowed") {
        await write(entryUpdate({ id: entryId, characterId: sheet.character.id }, { slot: target }));
        break;
      }
    }
    return checks;
  }

  // ---------------------------------------------------------------- grant sources (GR-2)

  /** Where a grant goes, or is: an entry as stored, or a title. */
  type GrantSource = { kind: "entry"; entry: StoredEntry } | { kind: "title"; title: Title };

  /** The change setting `fields` on a grant source. */
  const sourceUpdate = (source: GrantSource, fields: Record<string, unknown>): Change[] =>
    source.kind === "entry" ? entryUpdate(source.entry, fields) : update("title", source.title.id, fields);
  const sourceGrants = (source: GrantSource): Grant[] =>
    (source.kind === "entry" ? ownGrants(source.entry) : source.title.grants) ?? [];

  async function grantSource(target: GrantTarget): Promise<GrantSource> {
    if ("entryId" in target) return { kind: "entry", entry: await storedEntry(target.entryId) };
    if ("titleId" in target) return { kind: "title", title: await ownTitle(target.titleId) };
    throw new ValidationError("target", "A grant goes on an entry or a title.");
  }

  /**
   * GR-5: a removed grant stops counting at once, which may raise an alert (EQ-8). One not on
   * `source` isn't found. `known` is what the caller read to find it (NF-5).
   */
  async function removeFrom(source: GrantSource, grantId: Id, known: Known = {}): Promise<void> {
    const all = sourceGrants(source);
    const grant = all.find((g) => g.id === grantId);
    if (!grant) throw new NotFoundError("grant", grantId);
    let losing: Id[] = [];
    let characters: StoredCharacter[] | undefined;
    if (losesLimit([grant])) {
      if (source.kind === "title") {
        characters = await storedUnder(source.title.scope);
        losing = ids(characters);
      } else if (countsNow(source.entry)) losing = [source.entry.characterId];
    }
    const grants = all.filter((g) => g.id !== grantId);
    const read = characters ? { ...known, characters } : known;
    await writeLosing(sourceUpdate(source, { grants }), "grant-removed", losing, read);
  }

  // ---------------------------------------------------------------- titles (TI)

  /** The titles that apply to a character: player-level ones and its own, by name. */
  function applying(titles: Title[], characterId: Id): Title[] {
    return titles.filter((t) => titleApplies(t.scope, characterId)).sort(byName);
  }

  async function checkScope(scope: TitleScope | undefined): Promise<TitleScope> {
    if (scope === undefined || scope.level === "player") return { level: "player" };
    if (scope.level !== "character") throw new ValidationError("scope", "A title is player-level or character-level.");
    await ownCharacter(scope.characterId);
    return { level: "character", characterId: scope.characterId };
  }

  /**
   * Everything in a character, in an order a backend can apply in parts: its
   * entries, their records, the character, its other records, then its
   * character-level titles.
   *
   * TODO: the same delete order (HI-4) is written again in both stores' deleteAccount; build
   * account deletion from this instead.
   */
  async function removeCharacterData(characterId: Id): Promise<Change[]> {
    const [entries, history, titles] = await Promise.all([
      backend.entries(characterId),
      backend.history(characterId),
      myTitles(),
    ]);
    const del = (kind: "entry" | "history", id: Id) => deletion(kind, id, characterId);
    return [
      ...entries.map((e) => del("entry", e.id)),
      ...history.filter((h) => h.record.entryId !== undefined).map((h) => del("history", h.record.id)),
      { op: "delete", kind: "character", id: characterId },
      ...history.filter((h) => h.record.entryId === undefined).map((h) => del("history", h.record.id)),
      ...titles
        .filter((t) => t.scope.level === "character" && t.scope.characterId === characterId)
        .map((t): Change => ({ op: "delete", kind: "title", id: t.id })),
    ];
  }

  /** The characters a search or sheet covers, with their entries in the inventory. */
  async function withEntries(characters: Character[]) {
    return Promise.all(characters.map(async (character) => ({ character, entries: await entriesOf(character.id) })));
  }

  const store: InventoryStore = {
    // ---------------------------------------------------------------- account (AC, PV)
    async createProfile(input) {
      const profile: Profile = {
        uid: uid(),
        displayName: check.displayName(input.displayName),
        email: check.email(input.email),
      };
      await backend.createProfile(profile);
      return profile;
    },

    profile: ownProfile,

    async setDisplayName(name) {
      const displayName = check.displayName(name);
      const profile = await ownProfile();
      await backend.setDisplayName(displayName);
      return { ...profile, displayName };
    },

    async deleteAccount(typed) {
      const profile = await ownProfile();
      if (typed.trim() !== profile.displayName) {
        throw new ConfirmationError(profile.displayName, `Type your display name, ${profile.displayName}, to confirm.`);
      }
      await backend.deleteAccount();
    },

    // ---------------------------------------------------------------- characters (CH)
    async createCharacter(input) {
      uid();
      const name = check.requiredText("name", input.name, check.LIMITS.name);
      const character: Character = {
        id: backend.newId("character"),
        name,
        className: check.className(input.className),
        level: check.level(input.level, ref),
      };
      const notes = check.optionalText("notes", input.notes, check.LIMITS.notes);
      if (notes !== undefined) character.notes = notes;
      // NF-6: retired characters count too.
      const characters = await myCharacters();
      if (characters.length >= check.LIMITS.charactersPerAccount) {
        throw new ValidationError(
          "characters",
          `An account can have at most ${check.LIMITS.charactersPerAccount} characters, retired ones included.`,
        );
      }
      await uniqueName(name, undefined, characters);
      await write([{ op: "set-character", value: character }]);
      return character;
    },

    // TODO: here and in correctClass, ownCharacter reads the character and writeLosing reads it
    // again through sheetFor. Passing the stored one would save a read (NF-5), as long as the
    // result keeps no stored-only fields (TF-2).
    async updateCharacter(characterId, patch, options = {}) {
      const character = await ownCharacter(characterId);
      const next = { ...character };
      if (patch.name !== undefined) {
        next.name = check.requiredText("name", patch.name, check.LIMITS.name);
        if (next.name !== character.name) await uniqueName(next.name, characterId);
      }
      if (patch.level !== undefined) next.level = check.level(patch.level, ref);
      if (patch.notes !== undefined) {
        const notes = check.optionalText("notes", patch.notes, check.LIMITS.notes);
        if (notes === undefined) delete next.notes;
        else next.notes = notes;
      }
      const { date, note } = check.eventOptions(options, now());
      const changes = update("character", characterId, changedFields(character, next, ["id"]));
      if (next.level !== character.level) {
        changes.push(
          record(characterId, {
            event: "level-changed",
            date,
            change: { from: character.level, to: next.level },
            note,
            summary: `Level ${character.level} → ${next.level}`,
          }).change,
        );
      }
      // EQ-8: a lower level can mean fewer arcane slots.
      await writeLosing(changes, "level-lowered", next.level < character.level ? [characterId] : []);
      return next;
    },

    async classCorrectionNotice(characterId, to) {
      const character = await ownCharacter(characterId);
      const className = classCorrection(character, to);
      return {
        from: character.className,
        to: className,
        message: correctionMessage(character.className, className),
        affects: ["class bonus", "combat dice", "hearts", "arcane slots", "own skill trees"],
      };
    },

    async correctClass(characterId, to, options) {
      const character = await ownCharacter(characterId);
      const className = classCorrection(character, to);
      if (options.confirmed !== true) {
        throw new ConfirmationError("confirmed", correctionMessage(character.className, className));
      }
      const corrected = record(characterId, {
        event: "class-corrected",
        date: now(),
        change: { from: character.className, to: className },
        summary: `Class corrected: ${character.className} → ${className}`,
      });
      await writeLosing([corrected.change, ...update("character", characterId, { className })], "class-corrected", [
        characterId,
      ]);
      return { ...character, className };
    },

    async retireCharacter(characterId) {
      await ownCharacter(characterId);
      await write(update("character", characterId, { retired: true }));
    },

    async restoreCharacter(characterId) {
      const character = await ownCharacter(characterId);
      if (character.retired !== undefined) await write(update("character", characterId, { retired: undefined }));
    },

    async deleteCharacter(characterId, typedName) {
      const character = await ownCharacter(characterId);
      if (typedName.trim() !== character.name) {
        throw new ConfirmationError(character.name, `Type the character's name, ${character.name}, to confirm.`);
      }
      await write(await removeCharacterData(characterId));
    },

    async listCharacters(list) {
      const retired = list === "retired";
      return (await myCharacters()).filter((c) => (c.retired === true) === retired).sort(byName);
    },

    async charactersWithAlerts() {
      const [characters, titles] = await Promise.all([storedCharacters(), myTitles()]);
      const sheets = await Promise.all(
        characters.map(async (c) => {
          const entries = (await backend.entriesOnPhone(c.id)).filter((e) => e.quantity > 0);
          return sheetOf(c, entries, titles);
        }),
      );
      return sheets
        .filter((sheet) => overLimitAlerts(sheet, ref).length > 0)
        .map((sheet) => sheet.character)
        .sort(byName);
    },

    character: ownCharacter,

    // ---------------------------------------------------------------- titles (TI)
    async addTitle(input) {
      uid();
      const title: Title = {
        id: backend.newId("title"),
        name: check.requiredText("name", input.name, check.LIMITS.name),
        scope: await checkScope(input.scope),
      };
      const grants = newGrants(input.grants);
      if (grants.length > 0) title.grants = grants;
      const description = check.optionalText("description", input.description, check.LIMITS.description);
      if (description !== undefined) title.description = description;
      const earned = check.calendarDate("earned", input.earned);
      if (earned !== undefined) title.earned = earned;
      await write([{ op: "set-title", value: title }]);
      return title;
    },

    async updateTitle(titleId, patch) {
      const before = await ownTitle(titleId);
      const title = { ...before };
      if (patch.name !== undefined) title.name = check.requiredText("name", patch.name, check.LIMITS.name);
      if (patch.description !== undefined) {
        const description = check.optionalText("description", patch.description, check.LIMITS.description);
        if (description === undefined) delete title.description;
        else title.description = description;
      }
      if (patch.earned !== undefined) {
        const earned = check.calendarDate("earned", patch.earned);
        if (earned === undefined) delete title.earned;
        else title.earned = earned;
      }
      await write(update("title", titleId, changedFields(before, title, ["id"])));
      return title;
    },

    async setTitleScope(titleId, scope) {
      const title = await ownTitle(titleId);
      const checked = await checkScope(scope);
      // EQ-8: the characters it no longer applies to lose its slots.
      const losing = losesLimit(title.grants)
        ? (await storedUnder(title.scope)).filter((c) => !titleApplies(checked, c.id))
        : [];
      await writeLosing(update("title", titleId, { scope: checked }), "title-moved", ids(losing), {
        characters: losing,
      });
      return { ...title, scope: checked };
    },

    async removeTitle(titleId) {
      const title = await ownTitle(titleId);
      const losing = losesLimit(title.grants) ? await storedUnder(title.scope) : [];
      await writeLosing([{ op: "delete", kind: "title", id: titleId }], "title-removed", ids(losing), {
        characters: losing,
      });
    },

    async listTitles() {
      return (await myTitles()).sort(byName);
    },

    async titlesFor(characterId) {
      await ownCharacter(characterId);
      return applying(await myTitles(), characterId);
    },

    async charactersFor(titleId) {
      const title = await ownTitle(titleId);
      const scope = title.scope;
      const characters = await myCharacters();
      return (scope.level === "player" ? characters : characters.filter((c) => c.id === scope.characterId)).sort(
        byName,
      );
    },

    // ---------------------------------------------------------------- entries (IN)
    async addEntry(characterId, input, options = {}) {
      const character = await storedCharacter(characterId);
      const fields = check.itemEntry(input as unknown as Record<string, unknown>, ref);
      const given = (input as { grants?: unknown }).grants;
      if (Array.isArray(given) && given.length > 0) check.grantsAllowed(fields.category);
      const grants = newGrants(given);
      const stored = await storedEntriesOf(characterId);
      checkCount(stored.map(plainEntry));
      const gain = gainOptions(options);
      const entry = { ...fields, id: backend.newId("entry", characterId), characterId } as ItemEntry;
      if (grants.length > 0) entry.grants = grants;
      // EQ-10, EQ-11: an item that would count beyond its rarity's rules is added inactive, saying why.
      let inactiveBecause: string | undefined;
      if (entry.category === "items" && isActive(entry)) {
        const known = { characters: [character], entries: new Map([[characterId, stored]]) };
        inactiveBecause = await rarityRefusal(entry, { known });
        if (inactiveBecause !== undefined) entry.active = false;
      }
      await write([{ op: "set-entry", value: entry }, acquired(entry, entry.quantity, gain).change]);
      return inactiveBecause === undefined ? entry : { ...entry, inactiveBecause };
    },

    async updateEntry(entryId, patch, options = {}) {
      const stored = await storedEntry(entryId);
      const entry = plainEntry(stored);
      if (entry.category === "skills") {
        throw new ValidationError("category", `${entryName(entry)} is a skill; only its notes can change.`);
      }
      if (patch.category !== undefined && patch.category !== entry.category) {
        throw new ValidationError("category", "An entry's category can't change.");
      }
      // Grants are added and removed one at a time (addGrant, removeGrant); an edit keeps them.
      if (patch.grants !== undefined && !sameGrants(patch.grants, entry.grants)) {
        throw new ValidationError("grants", "Add or remove grants one at a time, not by editing the entry.");
      }
      const { id: _id, characterId: _c, ...current } = entry;
      // A field left undefined is unchanged; empty text, or null for a number, clears an optional one.
      const merged: Record<string, unknown> = { ...current };
      for (const [key, value] of Object.entries(patch)) if (value !== undefined) merged[key] = value;
      // IN-17: making an item arcane or not arcane sets it active, and an arcane item has no
      // setting, even one two phones' changes left on it (NF-3); only the edit itself may set one.
      if (entry.category === "items" && patch.active === undefined) {
        const arcaneChanged = patch.arcane !== undefined && patch.arcane !== entry.arcane;
        if (merged.arcane === true || arcaneChanged) delete merged.active;
      }
      merged.category = entry.category;
      const fields = check.itemEntry(merged, ref, entry as unknown as Record<string, unknown>);
      const next = { ...fields, id: entry.id, characterId: entry.characterId } as ItemEntry;
      if (entry.grants !== undefined) next.grants = entry.grants;
      // EQ-10, EQ-11: an item that starts counting toward a rarity here (made active, given a
      // rarity while active, or made not arcane) must be allowed to. Ticking Active is refused;
      // otherwise the item is saved inactive, saying why. One already counting toward the same
      // rarity isn't checked again, so an unrelated edit goes through even while over a limit.
      // The sheet as it was, read once if a rarity check needs it, and reused by the write (NF-5).
      const known: Known = {};
      let inactiveBecause: string | undefined;
      const countedAs = entry.category === "items" && isActive(entry) ? entry.rarity : undefined;
      if (next.category === "items" && isActive(next) && countedAs !== next.rarity) {
        inactiveBecause = await rarityRefusal(next, { known });
        if (inactiveBecause !== undefined) {
          const ticked = patch.active === true && hasActiveSetting(entry) && !isActive(entry);
          if (ticked)
            throw new ValidationError("active", `${entryName(next)} can't be made active: ${inactiveBecause}`);
          next.active = false;
        }
      }
      const gained = next.quantity - entry.quantity;
      const edited = changedFields(entry, next, ["id", "characterId", "quantity"]);
      const changes: Change[] = [];
      // Quantities are added to, not set, so changes made on two phones add up (NF-3).
      if (gained !== 0) changes.push({ op: "add-quantity", entryId, characterId: entry.characterId, by: gained });
      // Where it came from is checked, and kept, only with a gain (IN-11).
      if (gained > 0) changes.push(acquired(next, gained, gainOptions(options)).change);
      // An ally or item made inactive by an edit, or an active item made arcane, stops
      // granting, as with setActive (GR-3, IN-17, EQ-8).
      const deactivated = isActive(entry) && !isActive(next);
      // EQ-4: an edit to what an equipped entry fits unequips it.
      // The stored slot, not equippedAt: a slot left that no longer fits is cleared too (its
      // grants already didn't count, so losingFrom keeps no cause for it).
      const refitted = stored.slot !== undefined && PLACEMENT.some((f) => f in edited);
      // EQ-10, EQ-11: an equipped entry given a rarity it can't be held with is unequipped, saying why.
      const unequippedBecause =
        !refitted && equippedAt(stored) !== undefined && "rarity" in edited
          ? await rarityRefusal(next, { known })
          : undefined;
      const unequip = refitted || unequippedBecause !== undefined;
      await writeLosing(
        [...entryUpdate(entry, unequip ? { ...edited, slot: undefined } : edited), ...changes],
        "unequipped",
        deactivated || unequip ? losingFrom(stored) : [],
        known,
      );
      return {
        ...next,
        ...(inactiveBecause ? { inactiveBecause } : {}),
        ...(unequippedBecause ? { unequippedBecause } : {}),
      };
    },

    entry: ownEntry,

    async entryWithSlot(characterId, entryId) {
      // An entry that isn't the user's, or isn't in the inventory, is no entry of this character's.
      // So is one the phone can't read without signal because it has never kept it (NF-3): the
      // backend's offline error, which only this read treats as "not here", as the sheet would.
      const missing = (error: unknown) => {
        if (error instanceof NotFoundError || error instanceof AccessDeniedError) return undefined;
        if (errorCode(error) === "unavailable") return undefined;
        throw error;
      };
      const [stored, entry] = await Promise.all([storedCharacter(characterId), storedEntry(entryId).catch(missing)]);
      const character = plainCharacter(stored);
      if (entry?.characterId !== characterId) return { character, entry: null, marks: [] };
      const slot = equippedAt(entry);
      // EQ-9: only an equipped weapon or armor can need a permission, so only it reads the sheet (NF-5).
      const marked = slot !== undefined && canNeedPermission(entry);
      const marks = marked
        ? marksOn(permissionMarks(await sheetFor(characterId, { characters: [stored] }), ref), entryId)
        : [];
      return { character, entry: plainEntry(entry), slot, marks };
    },

    async listEntries(characterId, category, filter = {}) {
      await ownCharacter(characterId);
      // IN-9: equipped, or active for an ally or an item that isn't arcane (IN-17); SE-3 can filter on it.
      const items: EntryListItem[] = (await storedEntriesOf(characterId))
        .filter((e) => e.category === category && matchesFilter(e, filter))
        .map((e) => ({ entry: plainEntry(e), equipped: isActive(e) || equippedAt(e) !== undefined }))
        .filter((item) => filter.equipped === undefined || item.equipped === filter.equipped);
      return items.sort((a, b) => entryName(a.entry).localeCompare(entryName(b.entry)));
    },

    async markUsed(entryId, options = {}) {
      const entry = await ownEntry(entryId);
      if (entry.category !== "consumables" && entry.category !== "components") {
        throw new ValidationError(
          "category",
          `${entryName(entry)} can't be marked used: only consumables and components can.`,
        );
      }
      const { date, note } = check.eventOptions(options, now());
      const left = entry.quantity - 1;
      const used = record(entry.characterId, {
        event: "used",
        date,
        ...aboutEntry(entry),
        quantity: 1,
        note,
        snapshot: left === 0 ? snapshot(entry, entry.quantity) : undefined,
        summary: `Used 1 × ${entry.name}`,
      });
      await write([used.change, { op: "add-quantity", entryId, characterId: entry.characterId, by: -1 }]);
      // IN-12: Undo restores the use as IN-13 does, so the history keeps both. Only the record's ID is
      // kept for it, not the record and its snapshot.
      const usedId = used.record.id;
      const undo = undoable(entry.characterId, entry.name, `marking ${entry.name} used`, [], async () => {
        await store.restoreUsed(usedId);
      });
      return { ...used.record, ...undo };
    },

    async restoreUsed(historyId, options = {}) {
      uid();
      const stored = mine(await backend.historyRecord(historyId), "history record", historyId, "That isn't yours.");
      const used = stored.record;
      if (used.event !== "used")
        throw new ValidationError("event", `Only a used record can be restored, not ${used.event}.`);
      // TODO: reads the character's whole history, which grows with use; a backend query by
      // `restores` (or the offline cache) would read only what's needed.
      if ((await backend.history(used.characterId)).some((h) => h.record.restores === historyId)) {
        throw new ValidationError("event", `That use of ${used.entryName} was restored already.`);
      }
      const entry = used.entryId === undefined ? undefined : await backend.entry(used.entryId);
      if (entry === undefined || entry === "not-mine") {
        throw new ValidationError("entryId", `${used.entryName} is no longer in the inventory.`);
      }
      // NF-6: a restore can't take the quantity, or the character's entries, past their maximums.
      if (entry.quantity <= 0) checkCount(await entriesOf(entry.characterId));
      if (Math.max(entry.quantity, 0) + 1 > check.LIMITS.quantity) {
        throw new ValidationError("quantity", `${used.entryName} is already at the most a quantity can be.`);
      }
      // Dated with the use it undoes, so the two sit together in the history (IN-13).
      const { date, note } = check.eventOptions({ ...options, date: options.date ?? used.date }, now());
      const restored = record(entry.characterId, {
        event: "restored",
        date,
        ...aboutEntry(entry),
        quantity: 1,
        restores: historyId,
        note,
        summary: `Restored 1 × ${entryName(entry)}`,
      });
      // NF-3: below 0 (two offline phones each used the last one), it comes back with 1.
      const by = entry.quantity < 0 ? 1 - entry.quantity : 1;
      await write([{ op: "add-quantity", entryId: entry.id, characterId: entry.characterId, by }, restored.change]);
      return restored.record;
    },

    async markTraded(entryId, options) {
      const stored = await storedEntry(entryId);
      const entry = plainEntry(stored);
      if (entry.category === "skills") {
        throw new ValidationError("category", `${entryName(entry)} is a skill and can't be traded or given away.`);
      }
      const kind = options.kind;
      if (kind !== "traded" && kind !== "given-away") {
        throw new ValidationError("kind", "An entry is either traded or given away.");
      }
      const quantity =
        options.quantity === undefined
          ? entry.quantity
          : check.wholeNumber("quantity", options.quantity, 1, entry.quantity);
      const { date, note } = check.eventOptions(options, now());
      const traded = record(entry.characterId, {
        event: kind,
        date,
        ...aboutEntry(entry),
        quantity,
        note,
        snapshot: snapshot(entry, quantity),
        summary: `${kind === "traded" ? "Traded" : "Gave away"} ${quantity} × ${entry.name}`,
      });
      // At zero it leaves the inventory, but stays so a mistaken "used" can still be restored (IN-13).
      // An equipped entry is unequipped, and an active ally or item made inactive, before it's traded
      // or given away (IN-14, IN-17); its grants stop counting at once (GR-5), which may raise an alert (EQ-8).
      await writeLosing(
        [
          traded.change,
          { op: "add-quantity", entryId, characterId: entry.characterId, by: -quantity },
          ...(isActive(entry) ? entryUpdate(entry, { active: false }) : []),
          ...(stored.slot !== undefined ? entryUpdate(entry, { slot: undefined }) : []),
        ],
        kind,
        losingFrom(stored),
      );
      return traded.record;
    },

    async deleteEntry(entryId) {
      // As stored, so Undo brings it back where it was equipped (IN-15).
      const entry = await storedEntry(entryId);
      // TODO: reads the character's whole history to find this entry's records; a backend query
      // by `entryId` would read only those.
      const records = (await backend.history(entry.characterId)).filter((h) => h.record.entryId === entryId);
      const causes = await writeLosing(
        [
          deletion("entry", entryId, entry.characterId),
          ...records.map((h) => deletion("history", h.record.id, entry.characterId)),
        ],
        "deleted",
        losingFrom(entry),
      );
      // The deletion no longer explains an alert once the entry is back.
      return undoable(entry.characterId, entryName(entry), `deleting ${entryName(entry)}`, causes, async () => {
        // NF-6: Undo can't take the character past its entries, and the entry comes back where it
        // was equipped only if that's still allowed (EQ-2, EQ-7, EQ-10); otherwise unequipped. An
        // active item comes back active only if its rarity still allows it (EQ-10, EQ-11, IN-17).
        const sheet = await sheetFor(entry.characterId);
        checkCount(sheet.entries);
        const { slot, ...unequipped } = entry;
        const back: StoredEntry = { ...unequipped } as StoredEntry;
        if (slot !== undefined) {
          const withIt = { ...sheet, entries: [...sheet.entries, plainEntry(back)] };
          if (checkEquip(withIt, ref, entry.id, slot).outcome === "allowed") back.slot = slot;
        }
        if (back.category === "items" && isActive(back)) {
          const item = { ...plainEntry(back), characterId: entry.characterId } as ItemEntry;
          if ((await rarityRefusal(item, { sheet })) !== undefined) back.active = false;
        }
        await write([
          { op: "set-entry", value: back },
          ...records.map((h): Change => ({ op: "set-history", value: h })),
        ]);
      });
    },

    async suggestions(field) {
      const characters = await myCharacters();
      let typed: unknown[];
      let common: { name: string; retired?: boolean }[];
      if (field === "acquisitionSource") {
        // TODO: reads every character's whole history, which grows with use; read only the
        // records that have a source, or from the offline cache.
        const history = (await Promise.all(characters.map((c) => backend.history(c.id)))).flat();
        typed = history.map((h) => h.record.source);
        common = ref.acquisitionSources;
      } else {
        const entries = (await Promise.all(characters.map((c) => entriesOf(c.id)))).flat();
        const key = field === "componentTier" ? "tier" : field;
        typed = entries.map((e) => (e as unknown as Record<string, unknown>)[key]);
        common = field === "itemFamily" ? ref.itemFamilies : field === "componentTier" ? ref.componentTiers : [];
      }
      const values = [...typed, ...common.filter((s) => !s.retired).map((s) => s.name)];
      const seen = new Map<string, string>();
      for (const value of values) {
        if (typeof value === "string" && !seen.has(value.toLowerCase())) seen.set(value.toLowerCase(), value);
      }
      return [...seen.values()].sort((a, b) => a.localeCompare(b));
    },

    // ---------------------------------------------------------------- skills (SK)
    async skillPicker(characterId, options) {
      return pickSkills(await sheetFor(characterId), ref, options);
    },

    async addSkill(characterId, input) {
      const sheet = await sheetFor(characterId);
      const skill = ref.skills.find((s) => s.id === input.skillId);
      if (!skill) throw new NotFoundError("skill", input.skillId);
      if (skillRetired(skill, ref)) {
        throw new ValidationError("skillId", `${skill.name} has been retired and can't be added.`);
      }
      const entry: SkillEntry = {
        id: backend.newId("entry", characterId),
        characterId,
        category: "skills",
        skillId: skill.id,
        howGained: check.howGained(input.howGained),
        levelGained: check.level(input.levelGained, ref, "levelGained"),
        quantity: 1,
      };
      const notes = check.optionalText("notes", input.notes, check.LIMITS.notes);
      if (notes !== undefined) entry.notes = notes;
      checkCount(sheet.entries);
      const warnings = skillWarnings(sheet, ref, skill.id);
      const gain = { date: now(), note: undefined, source: undefined, link: undefined };
      await write([{ op: "set-entry", value: entry }, acquired(entry, 1, gain).change]);
      return { entry, warnings };
    },

    async skills(characterId) {
      await ownCharacter(characterId);
      return (await entriesOf(characterId))
        .filter((e): e is SkillEntry => e.category === "skills")
        .map(skillView)
        .sort(byName);
    },

    async skillReplacements(characterId) {
      return replacementNotices(await sheetFor(characterId), ref);
    },

    async acceptReplacement(entryId) {
      const old = await storedEntry(entryId);
      if (old.category !== "skills") {
        throw new ValidationError("entryId", `${entryName(old)} isn't a skill, so nothing replaces it.`);
      }
      const oldName = entryName(old);
      const replacement = replacementOf(old.skillId, ref);
      if (!replacement) throw new ValidationError("entryId", `${oldName} hasn't been replaced in the skill list.`);
      const { characterId } = old;
      const known: Known = {};
      const sheet = await sheetFor(characterId, known);
      // SK-9: each replacement with the old skill's own fields, unless already held as often as allowed.
      const added = replacementsToAdd(sheet, ref, entryId).map((skillId): SkillEntry => {
        const entry: SkillEntry = {
          id: backend.newId("entry", characterId),
          characterId,
          category: "skills",
          skillId,
          howGained: old.howGained,
          levelGained: old.levelGained,
          quantity: 1,
        };
        if (old.notes !== undefined) entry.notes = old.notes;
        return entry;
      });
      // NF-6: a split can add more than it takes away.
      checkCount(sheet.entries, added.length - 1);
      // The old skill's history stays (SK-9, HI-4); each replacement is recorded as acquired.
      const gain = { date: now(), note: `Replaces ${oldName} (skill list change)`, source: undefined, link: undefined };
      const records = added.map((entry) => acquired(entry, 1, gain));
      // Its grants go, which may raise an alert naming it (EQ-8).
      const causes = await writeLosing(
        [
          deletion("entry", entryId, characterId),
          ...added.map((entry): Change => ({ op: "set-entry", value: entry })),
          ...records.map((r) => r.change),
        ],
        "replaced",
        losingFrom(old),
        known,
      );
      const message = acceptedMessage(
        old.skillId,
        replacement,
        added.map((e) => e.skillId),
        sheet.character.name,
        ref,
      );
      // The swap no longer explains an alert once the old skill is back.
      const undo = undoable(characterId, oldName, `accepting the replacement of ${oldName}`, causes, async () => {
        // As deleting's Undo: refused if the character has gone meanwhile (CH-6).
        const { entries } = await sheetFor(characterId);
        // A replacement removed since took its records with it (IN-15), and its own Undo could
        // bring it back beside the old skill: undoing the swap waits until it's back. Best-effort:
        // a delete from another phone at the same moment isn't seen.
        const gone = added.filter((a) => !entries.some((e) => e.id === a.id));
        if (gone.length > 0) {
          const names = gone.map(entryName);
          throw new ValidationError(
            "undo",
            `${listNames(names)} ${names.length === 1 ? "was" : "were"} removed since: bring ${names.length === 1 ? "it" : "them"} back first to undo accepting.`,
          );
        }
        // NF-6 counts only what stays, so this refuses only when accepting added nothing.
        checkCount(entries.filter((e) => !added.some((a) => a.id === e.id)));
        await write([
          { op: "set-entry", value: old },
          ...added.map((entry) => deletion("entry", entry.id, characterId)),
          ...records.map((r) => deletion("history", r.record.id, characterId)),
        ]);
      });
      return { added, message, ...undo };
    },

    // ---------------------------------------------------------------- grants and equipping (GR, EQ)
    async addGrant(target, input) {
      const source = await grantSource(target);
      if (source.kind === "entry") check.grantsAllowed(source.entry.category);
      const grants = oneMore(sourceGrants(source), input);
      await write(sourceUpdate(source, { grants }));
      return grants.at(-1)!;
    },

    async addManualGrant(characterId, reason, input) {
      const character = await storedCharacter(characterId);
      const manual = character.manualGrants ?? [];
      check.atMost(manual.length + 1, check.LIMITS.manualGrants, "manualGrants", "A character", "manual grants");
      const grants = newGrants(input);
      if (grants.length === 0) throw new ValidationError("grants", "A manual grant needs at least one grant.");
      const added: ManualGrant = {
        id: backend.newId("grant"),
        reason: check.requiredText("reason", reason, check.LIMITS.shortText),
        grants,
      };
      await write(update("character", characterId, { manualGrants: [...manual, added] }));
      return added;
    },

    async removeGrant(grantId) {
      const without = (grants: Grant[] = []) => grants.filter((g) => g.id !== grantId);
      const find = (grants: Grant[] = []) => grants.find((g) => g.id === grantId);
      // What's read to find the grant is what its removal's sheets are read from (NF-5).
      const titles = await myTitles();
      const title = titles.find((t) => find(t.grants));
      if (title) return removeFrom({ kind: "title", title }, grantId, { titles });
      const characters = await storedCharacters();
      for (const character of characters) {
        const manual = character.manualGrants ?? [];
        const grant = manual.map((m) => find(m.grants)).find((g) => g !== undefined);
        if (!grant) continue;
        // A manual grant left with nothing in it goes too.
        const kept = manual.map((m) => ({ ...m, grants: without(m.grants) })).filter((m) => m.grants.length > 0);
        const losing = losesLimit([grant]) ? [character.id] : [];
        return void (await writeLosing(
          update("character", character.id, { manualGrants: kept }),
          "grant-removed",
          losing,
          { titles, characters },
        ));
      }
      // Only then the entries, which take the most reading. A skill's grants are the skill
      // list's (SK-7), so they can't be removed here.
      const entries = new Map(
        await Promise.all(characters.map(async (c) => [c.id, await storedEntriesOf(c.id)] as const)),
      );
      const entry = [...entries.values()].flat().find((e) => find(ownGrants(e)));
      if (!entry) throw new NotFoundError("grant", grantId);
      return removeFrom({ kind: "entry", entry }, grantId, { titles, characters, entries });
    },

    // NF-5: the grant is looked for only on its entry or title. Removing one that gives a slot
    // also reads the sheets it can take that slot from, as every removal does (EQ-8).
    removeGrantFrom: async (target, grantId) => removeFrom(await grantSource(target), grantId),

    async removeManualGrant(characterId, manualGrantId) {
      const character = await storedCharacter(characterId);
      const manual = character.manualGrants ?? [];
      const removed = manual.find((m) => m.id === manualGrantId);
      if (!removed) throw new NotFoundError("manual grant", manualGrantId);
      await writeLosing(
        update("character", characterId, { manualGrants: manual.filter((m) => m !== removed) }),
        "grant-removed",
        losesLimit(removed.grants) ? [characterId] : [],
        { characters: [character] },
      );
    },

    async equip(entryId, target) {
      const entry = await ownEntry(entryId);
      return (await equipOnSheet(await sheetFor(entry.characterId), entryId, [target]))[0]!;
    },

    // checkEquip refuses an entry that isn't on this character's sheet.
    equipFirst: async (characterId, entryId, targets) => equipOnSheet(await sheetFor(characterId), entryId, targets),

    async unequip(entryId) {
      const entry = await storedEntry(entryId);
      if (entry.slot === undefined) return;
      await writeLosing(entryUpdate(entry, { slot: undefined }), "unequipped", losingFrom(entry));
    },

    async setActive(entryId, active) {
      const entry = await ownEntry(entryId);
      if (!hasActiveSetting(entry)) {
        const name = entryName(entry);
        throw entry.category === "items"
          ? new ValidationError(
              "active",
              `${name} is arcane: it counts while it's equipped, so it can't be made active.`,
            )
          : new ValidationError(
              "category",
              `${name} can't be active: only familiars, allies and items that aren't arcane can.`,
            );
      }
      if (typeof active !== "boolean") throw new ValidationError("active", "Active is either on or off.");
      if (isActive(entry) === active) return;
      // EQ-10, EQ-11: an item made active must be allowed to count toward its rarity.
      const refused = active && entry.category === "items" ? await rarityRefusal(entry) : undefined;
      if (refused !== undefined)
        throw new ValidationError("active", `${entryName(entry)} can't be made active: ${refused}`);
      // An ally or item made inactive stops granting (GR-3, IN-17), like an unequipped entry.
      await writeLosing(entryUpdate(entry, { active }), "unequipped", active ? [] : losingFrom(entry));
    },

    async totals(characterId) {
      return computeTotals(await sheetFor(characterId), ref);
    },

    alerts: async (characterId) => (await sheetWithAlerts(characterId)).alerts,
    sheetWithAlerts,
    sheet: (characterId) => sheetFor(characterId),

    async lastChange(characterId) {
      await ownCharacter(characterId);
      return lastChanges.get(characterId);
    },

    // ---------------------------------------------------------------- history (HI)
    async history(characterId, filter = {}) {
      await ownCharacter(characterId);
      const events = filter.events?.length ? new Set(filter.events) : undefined;
      const categories = filter.categories?.length ? new Set(filter.categories) : undefined;
      return (await backend.history(characterId))
        .filter((h) => !events || events.has(h.record.event))
        .filter((h) => !categories || (h.record.category !== undefined && categories.has(h.record.category)))
        .sort(newestFirst)
        .map((h) => h.record);
    },

    // ---------------------------------------------------------------- search and export (SE, EX)
    async search(query, options) {
      return (await store.searcher(options))(query);
    },

    async searcher(options) {
      let characters: Character[];
      if (options.allCharacters === true) {
        // SE-2: every character, retired ones included.
        characters = await myCharacters();
      } else if (options.characterId !== undefined) {
        characters = [await ownCharacter(options.characterId)];
      } else {
        throw new ValidationError("characterId", "Search one character, or all of them.");
      }
      const searchable = await withEntries(characters);
      return (query) => searchEntries(query, searchable, ref, settings.showSkillText);
    },

    async printableSheet(options) {
      return printable(options);
    },

    async printablePdf(options) {
      return renderPdf(await printable(options), options);
    },

    async exportJson() {
      const profile = await ownProfile();
      const [characters, titles] = await Promise.all([storedCharacters(), myTitles()]);
      const file: ExportFile = {
        formatVersion: FILE_FORMAT_VERSION,
        exportedAt: now(),
        profile: { displayName: profile.displayName },
        characters: await Promise.all(
          characters.sort(byName).map(async (stored) => {
            const [entries, history] = await Promise.all([storedEntriesOf(stored.id), backend.history(stored.id)]);
            const sheet = sheetOf(stored, entries, titles);
            return {
              character: sheet.character,
              entries: sheet.entries.sort((a, b) => entryName(a).localeCompare(entryName(b))),
              equipped: sheet.equipped,
              manualGrants: sheet.manualGrants,
              history: history.sort(newestFirst).map((h) => h.record),
            };
          }),
        ),
        titles: titles.sort(byName),
        todo: [],
      };
      return file;
    },

    // ---------------------------------------------------------------- import (IM-1)
    async previewImport(text) {
      return (await importPlan(text)).preview;
    },

    async importFile(text) {
      const plan = await importPlan(text);
      const count = plan.preview.problems.length;
      if (count > 0) {
        throw new ValidationError(
          "file",
          `The file has ${count === 1 ? "a problem" : `${count} problems`}: fix ${count === 1 ? "it" : "them"} and import it again.`,
        );
      }
      const changes: Change[] = [];
      const gain = { date: now(), note: "Import", source: undefined, link: undefined };
      const characterIds = plan.characters.map((c) => c.existing?.id ?? backend.newId("character"));
      plan.characters.forEach((c, index) => {
        const characterId = characterIds[index]!;
        const manual: ManualGrant[] = c.manualGrants.map((m) => ({
          id: backend.newId("grant"),
          reason: m.reason,
          grants: withIds(m.grants),
        }));
        if (c.character) {
          const value: StoredCharacter = { id: characterId, ...c.character };
          if (manual.length > 0) value.manualGrants = manual;
          changes.push({ op: "set-character", value });
        } else if (manual.length > 0) {
          changes.push(
            ...update("character", characterId, { manualGrants: [...(c.existing!.manualGrants ?? []), ...manual] }),
          );
        }
        const entryIds = new Map<string, Id>();
        for (const planned of c.entries) {
          const entry = { ...planned.fields, id: backend.newId("entry", characterId), characterId } as Entry;
          const grants = withIds(planned.grants);
          if (grants.length > 0) (entry as ItemEntry).grants = grants;
          changes.push({ op: "set-entry", value: entry });
          if (planned.fileId !== undefined) entryIds.set(planned.fileId, entry.id);
          // A new character's history comes from the file, as it is (IM-1).
          if (!c.history) changes.push(acquired(entry, entry.quantity, gain).change);
        }
        if (c.history) changes.push(...importedHistory(characterId, c.history, entryIds));
        for (const { entry, by } of c.quantities) {
          const plain = plainEntry(entry);
          const made =
            by > 0
              ? acquired(plain, by, gain)
              : record(characterId, {
                  event: "used",
                  date: gain.date,
                  ...aboutEntry(plain),
                  quantity: -by,
                  note: gain.note,
                  summary: `Used ${-by} × ${entryName(plain)}`,
                });
          changes.push(made.change, { op: "add-quantity", entryId: entry.id, characterId, by });
        }
      });
      for (const t of plan.titles) {
        const scope: TitleScope =
          t.character === undefined
            ? { level: "player" }
            : {
                level: "character",
                characterId: "planned" in t.character ? characterIds[t.character.planned]! : t.character.id,
              };
        const title: Title = { id: backend.newId("title"), name: t.fields.name, scope };
        const grants = withIds(t.fields.grants);
        if (grants.length > 0) title.grants = grants;
        if (t.fields.description !== undefined) title.description = t.fields.description;
        if (t.fields.earned !== undefined) title.earned = t.fields.earned;
        changes.push({ op: "set-title", value: title });
      }
      await write(changes);
      return plan.preview;
    },

    // ---------------------------------------------------------------- reports (SP)
    async sendReport(input) {
      const me = uid();
      if (!REPORT_KINDS.includes(input.kind)) {
        throw new ValidationError("kind", `A report is one of: ${REPORT_KINDS.join(", ")}.`);
      }
      const subject = check.requiredText("subject", input.subject, check.LIMITS.reportSubject);
      const message = check.requiredText("message", input.message, check.LIMITS.reportMessage);
      if (input.characterId !== undefined) await ownCharacter(input.characterId);
      const sentAt = now();
      // Each by the day it counts on, as the database does: one written days ago counts on the day it arrived.
      const day = utcDay(Date.parse(sentAt));
      const countedOn = (r: Report) => {
        // A report stored without a time it can read counts as today's, the stricter choice.
        const written = Date.parse(r.sentAt);
        return r.day ?? (Number.isNaN(written) ? day : utcDay(written));
      };
      const today = (await backend.reports()).filter((r) => countedOn(r) === day);
      if (today.length >= REPORTS_PER_DAY) {
        throw new RateLimitError(
          REPORTS_PER_DAY,
          `You can send ${REPORTS_PER_DAY} reports a day. You can send more from ${sendMoreFrom(sentAt, localZone())}.`,
        );
      }
      const report: Report = tidy<Report>({
        id: backend.newId("report"),
        number: backend.reportNumber(),
        uid: me,
        kind: input.kind,
        subject,
        message,
        characterId: input.characterId,
        sentAt,
        // SP-1: counted on the day it's written; Firestore's store sends it again on another day if
        // the server says so (written over a day before, or a clock that's ahead).
        day,
        appVersion: settings.appVersion,
        delivery: "pending",
      });
      await write([{ op: "set-report", value: report }]);
      return report;
    },

    async reports() {
      uid();
      return (await backend.reports()).sort((a, b) => a.sentAt.localeCompare(b.sentAt) || a.number - b.number);
    },

    // ---------------------------------------------------------------- offline (NF-3)
    async syncStatus() {
      uid();
      return backend.syncStatus();
    },
  };

  /** EX-1: one character, or every one that isn't retired. */
  async function printable(options: PrintOptions) {
    // What led to each alert (EQ-8), as it was before the reads, as sheetWithAlerts takes it.
    const causes = new Map(lastChanges);
    let characters: StoredCharacter[];
    if (options.characterIds === "all") {
      characters = (await storedCharacters()).filter((c) => c.retired !== true).sort(byName);
    } else {
      characters = await Promise.all(options.characterIds.map(storedCharacter));
    }
    const [titles, entries] = await Promise.all([
      myTitles(),
      Promise.all(characters.map((c) => storedEntriesOf(c.id))),
    ]);
    const pages = characters
      .map((stored, i) => sheetOf(stored, entries[i]!, titles))
      .map((sheet) => ({
        character: sheet.character,
        entries: sheet.entries,
        titles: sheet.titles,
        manualGrants: sheet.manualGrants,
        alerts: overLimitAlerts(sheet, ref, causes.get(sheet.character.id)),
        totals: computeTotals(sheet, ref),
        slots: slotState(sheet, ref),
        marks: permissionMarks(sheet, ref),
      }));
    return buildSheet(pages, ref, {
      createdAt: now(),
      includeSkillText: options.includeSkillText === true,
      showSkillText: settings.showSkillText,
    });
  }

  return store;
}
