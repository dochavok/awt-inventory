// Import (IM-1): reads a file in the export format (EX-4), checks all of it
// against the account as read, and works out what importing it would add,
// character by character. Stores nothing: the store (records.ts) turns the
// plan into changes once the user confirms. Pure: no Firebase or UI.

import { ValidationError } from "../errors";
import { rarityBlock } from "../rules";
import { fitsSlot } from "../rules/equipping";
import { isActive, titleApplies } from "../rules/grants";
import { FILE_FORMAT_VERSION } from "../rules/import";
import { replacementOf, skillRetired, skillWarnings } from "../rules/skills";
import {
  CATEGORIES,
  CLASS_NAMES,
  HISTORY_EVENTS,
  HOW_GAINED_NAMES,
  type Category,
  type Character,
  type CharacterSheet,
  type ClassName,
  type Entry,
  type Grant,
  type HowGained,
  type ItemEntry,
  type ManualGrant,
  type NewGrant,
  type ReferenceData,
  type Skill,
  type SkillEntry,
  type Title,
} from "../rules/types";
import { DAY_MS } from "../platform/time";
import { plainEntry, type StoredCharacter, type StoredEntry } from "./backend";
import type { HistoryRecord, ImportCharacterPreview, ImportPreview } from "./types";
import * as check from "./validate";

/** IM-1: the largest file the app imports. */
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;

/**
 * The account as the import reads it: every character, with its entries in the inventory
 * if the file names it (only those are merged into), and the titles.
 */
export interface ImportAccount {
  characters: { stored: StoredCharacter; entries: StoredEntry[] }[];
  titles: Title[];
  /** When it was read, so history in the file can't be dated in the future (HI-3). */
  now: string;
}

type NewItem = Omit<ItemEntry, "id" | "characterId">;
type NewSkillEntry = Omit<SkillEntry, "id" | "characterId">;

/** An entry to add: its fields, and the ID the file gave it, if any (for its history). */
export interface PlannedEntry {
  fields: NewItem | NewSkillEntry;
  /** Its grants, given their IDs when stored. */
  grants: NewGrant[];
  fileId?: string;
  /** Saved inactive by the rarity's rules (EQ-10, EQ-11), though the file left it active. */
  madeInactive?: boolean;
}

export interface PlannedCharacter {
  /** The user's character merged into; absent for a new one. */
  existing?: StoredCharacter;
  /** A new character's fields. */
  character?: Omit<Character, "id">;
  entries: PlannedEntry[];
  /** Quantities set to the file's (IM-1): the entry, and how much to add (negative: take away). */
  quantities: { entry: StoredEntry; by: number }[];
  manualGrants: { reason: string; grants: NewGrant[] }[];
  /** A new character's history from the file, as it is; IDs mapped when stored. */
  history?: Record<string, unknown>[];
}

export interface PlannedTitle {
  fields: { name: string; description?: string; earned?: string; grants: NewGrant[] };
  /** The character a character-level title belongs to: an index into the plan's characters, or an account character's ID. */
  character?: { planned: number } | { id: string };
}

export interface ImportPlan {
  preview: ImportPreview;
  characters: PlannedCharacter[];
  titles: PlannedTitle[];
}

// ---------------------------------------------------------------- the file as a whole

/** Refuses a file over 5 MB (IM-1), before it's read if its size is known. */
export function checkImportSize(bytes: number): void {
  if (bytes > IMPORT_MAX_BYTES) {
    throw new ValidationError("file", "The file is over 5 MB, so it can't be imported. Split it into smaller files.");
  }
}

/**
 * The file's top level, or a refusal of the whole file (ValidationError on "file") that quotes
 * none of it: over 5 MB, not JSON, not an object, or from a newer format.
 */
export function readImportFile(text: string): Record<string, unknown> {
  checkImportSize(new TextEncoder().encode(text).length);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ValidationError(
      "file",
      "The file isn't JSON, so it can't be imported. Start from the app's template or a JSON export.",
    );
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ValidationError(
      "file",
      "The file isn't in the app's format: it should hold one object, like the template.",
    );
  }
  const file = value as Record<string, unknown>;
  const version = file.formatVersion;
  if (typeof version === "number" && version > FILE_FORMAT_VERSION) {
    throw new ValidationError(
      "file",
      `The file comes from a newer version of the app (format ${version}). Reload the app to update it, then try again.`,
    );
  }
  return file;
}

// ---------------------------------------------------------------- helpers

const TOP = ["formatVersion", "exportedAt", "profile", "characters", "titles", "todo"];
const CHARACTER_PARTS = ["character", "entries", "equipped", "manualGrants", "history"];
const CHARACTER_FIELDS = ["id", "name", "className", "level", "notes", "retired"];
const SKILL_FIELDS = [
  "id",
  "characterId",
  "category",
  "name",
  "skillId",
  "howGained",
  "levelGained",
  "notes",
  "quantity",
];
const TITLE_FIELDS = ["id", "name", "description", "earned", "scope", "grants"];
const MANUAL_FIELDS = ["id", "reason", "grants"];
const HISTORY_FIELDS = [
  ...["id", "characterId", "event", "date", "enteredAt", "entryId", "entryName", "category", "snapshot"],
  ...["quantity", "note", "source", "link", "restores", "change", "summary"],
];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A name as a problem shows it: long ones shortened, so a problem never repeats a whole field. */
function short(text: string): string {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > 40 ? `${one.slice(0, 40)}…` : one;
}

/** A name as entries, titles and manual grants are matched by it: ignoring case and accents (IM-1). */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/** The reference data's skills by name key, worked out once for each set of reference data. */
const skillsByName = new WeakMap<ReferenceData, Map<string, Skill>>();

/** The fields of `value` that aren't in `allowed`. */
const unknownFields = (value: Record<string, unknown>, allowed: readonly string[]) =>
  Object.keys(value).filter((k) => !allowed.includes(k));

/** One of `allowed`, matched ignoring case, or undefined. */
function matching<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  if (typeof value !== "string") return undefined;
  const lower = value.trim().toLowerCase();
  return allowed.find((a) => a.toLowerCase() === lower);
}

/** A reference data choice (slot kind, rarity), by its ID or name ignoring case; the value as given if none. */
function referenceChoice(value: unknown, list: { id: string; name: string }[]): unknown {
  if (typeof value !== "string") return value;
  const lower = value.trim().toLowerCase();
  return list.find((x) => x.id.toLowerCase() === lower || x.name.toLowerCase() === lower)?.id ?? value;
}

/** How a skill was gained: a key or the name the app shows, ignoring case. */
function howGainedChoice(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const lower = value.trim().toLowerCase();
  const found = (Object.entries(HOW_GAINED_NAMES) as [HowGained, string][]).find(
    ([key, name]) => key === lower || name.toLowerCase() === lower,
  );
  return found?.[0] ?? value;
}

/** A skill by its ID, or its name ignoring case. */
function findSkill(ref: ReferenceData, skillId: unknown, name: unknown): Skill | undefined {
  if (typeof skillId === "string") {
    const byId = ref.skills.find((s) => s.id === skillId.trim());
    if (byId) return byId;
  }
  const given = typeof name === "string" ? name : typeof skillId === "string" ? skillId : undefined;
  if (given === undefined) return undefined;
  let byName = skillsByName.get(ref);
  if (!byName) {
    byName = new Map();
    for (const s of ref.skills) if (!byName.has(nameKey(s.name))) byName.set(nameKey(s.name), s);
    skillsByName.set(ref, byName);
  }
  return byName.get(nameKey(given));
}

/** The message of a check that refused, or rethrows anything else. */
function refusal(attempt: () => unknown): string | undefined {
  try {
    attempt();
    return undefined;
  } catch (error) {
    if (error instanceof ValidationError) return error.message;
    throw error;
  }
}

// ---------------------------------------------------------------- the plan

/** Checks the whole file against the account and works out what importing it would do (IM-1). */
export function planImport(file: Record<string, unknown>, account: ImportAccount, ref: ReferenceData): ImportPlan {
  // Problems in the file's order. A character's entries are planned last, once its manual
  // grants and the file's titles are known, so their problems go in a place kept for them.
  const sections: string[][] = [[]];
  const reporter =
    (section: string[]): Problem =>
    (where, message) =>
      section.push(where === "" ? message : `${where}: ${message}`);
  let problem = reporter(sections[0]!);
  const keepPlace = (): Problem => {
    const kept: string[] = [];
    const after: string[] = [];
    sections.push(kept, after);
    problem = reporter(after);
    return reporter(kept);
  };
  /** The titles that count for a character: the account's and the file's. */
  type TitlesFor = (plannedIndex: number, characterId: string) => Title[];
  const laterEntries: ((titlesFor: TitlesFor) => void)[] = [];

  for (const field of unknownFields(file, TOP)) {
    problem("", `The file has a field the format doesn't have: ${short(field)}.`);
  }
  if (file.formatVersion !== undefined && file.formatVersion !== FILE_FORMAT_VERSION) {
    problem("", `formatVersion must be ${FILE_FORMAT_VERSION}.`);
  }
  const list = (value: unknown, what: string): unknown[] => {
    if (value === undefined || value === null) return [];
    if (Array.isArray(value)) return value;
    problem("", `${what} must be a list.`);
    return [];
  };

  const byName = new Map(account.characters.map((c) => [check.characterNameKey(c.stored.name), c]));
  const seenCharacters = new Map<string, string>();
  const planned: PlannedCharacter[] = [];
  const previews: ImportCharacterPreview[] = [];
  /** The file's character IDs and names, to find a title's character. */
  const fileIds = new Map<string, number>();
  const fileNames = new Map<string, number>();

  list(file.characters, "characters").forEach((part, index) => {
    if (!isObject(part) || !isObject(part.character)) {
      problem("", `Character ${index + 1} in the file needs its character, with a name.`);
      return;
    }
    const given = part.character;
    const nameProblem = refusal(() => check.requiredText("name", given.name, check.LIMITS.name));
    if (nameProblem !== undefined) {
      problem(`Character ${index + 1}`, nameProblem);
      return;
    }
    const fileName = String(given.name).trim();
    const key = check.characterNameKey(fileName);
    const first = seenCharacters.get(key);
    if (first !== undefined) {
      problem(short(fileName), `the file has more than one character called ${short(first)}.`);
      return;
    }
    seenCharacters.set(key, fileName);
    const at = short(fileName);
    for (const field of unknownFields(part, CHARACTER_PARTS)) {
      problem(at, `the format doesn't have a field called ${short(field)}.`);
    }
    for (const field of unknownFields(given, CHARACTER_FIELDS)) {
      problem(at, `a character doesn't have a ${short(field)}.`);
    }

    const existing = byName.get(key);
    const plan: PlannedCharacter = { entries: [], quantities: [], manualGrants: [] };
    let sheetCharacter: Character;
    const className = given.className === undefined ? undefined : matching(given.className, CLASS_NAMES);
    if (given.className !== undefined && className === undefined) {
      problem(at, "the class must be Warrior, Mage or Rogue.");
    }
    if (existing) {
      plan.existing = existing.stored;
      const own = existing.stored;
      if (className !== undefined && className !== own.className) {
        problem(at, `the file says ${className}, but ${own.name} is a ${own.className}`);
      }
    } else {
      if (given.className === undefined) problem(at, "a new character needs its class (Warrior, Mage or Rogue).");
      if (given.level === undefined) problem(at, "a new character needs its level.");
    }
    // Checked for every character, though a merged one keeps its own (IM-1): so for one of
    // those, the level need only be a whole number of 1 or more, as the JSON Schema says.
    let level: number | undefined;
    if (given.level !== undefined) {
      const levelProblem = existing
        ? typeof given.level === "number" && Number.isInteger(given.level) && given.level >= 1
          ? undefined
          : "the level must be a whole number of 1 or more."
        : refusal(() => check.level(given.level, ref));
      if (levelProblem !== undefined) problem(at, levelProblem);
      else level = given.level as number;
    }
    let notes: string | undefined;
    const notesProblem = refusal(() => (notes = check.optionalText("notes", given.notes, check.LIMITS.notes)));
    if (notesProblem !== undefined) problem(at, notesProblem);
    if (given.retired !== undefined && typeof given.retired !== "boolean")
      problem(at, "retired must be true or false.");
    if (existing) {
      const own = existing.stored;
      sheetCharacter = { id: own.id, name: own.name, className: own.className, level: own.level };
    } else {
      const character: Omit<Character, "id"> = {
        name: fileName,
        className: className ?? ("Warrior" as ClassName),
        level: level ?? 1,
      };
      if (notes !== undefined) character.notes = notes;
      if (given.retired === true) character.retired = true;
      plan.character = character;
      sheetCharacter = { id: `import-character-${index}`, ...character };
    }
    if (typeof given.id === "string") fileIds.set(given.id, planned.length);
    fileNames.set(key, planned.length);

    const preview: ImportCharacterPreview = {
      name: sheetCharacter.name,
      isNew: !existing,
      added: [],
      changes: [],
      manualGrants: [],
    };
    const entriesProblem = keepPlace();
    const plannedIndex = planned.length;
    planManualGrants(part, plan, preview, existing, ref, problem, at);
    if (!existing) planHistory(part, plan, account.now, problem, at);
    const character = sheetCharacter;
    laterEntries.push((titlesFor) =>
      planEntries(
        part,
        plan,
        preview,
        character,
        existing,
        titlesFor(plannedIndex, character.id),
        ref,
        entriesProblem,
        at,
      ),
    );
    planned.push(plan);
    previews.push(preview);
  });

  // NF-6: retired characters count too.
  const total = account.characters.length + planned.filter((p) => !p.existing).length;
  if (total > check.LIMITS.charactersPerAccount) {
    problem(
      "",
      `An account can have at most ${check.LIMITS.charactersPerAccount} characters, retired ones included: importing this file would make ${total}.`,
    );
  }

  const titles = planTitles(file, account, planned, fileIds, fileNames, list, ref, problem);
  const fileTitles = titles.planned.map((t, i) => ({
    title: {
      id: `import-title-${i}`,
      name: t.fields.name,
      scope: { level: "player" },
      grants: t.fields.grants.map((g, j) => ({ ...g, id: `import-title-${i}-${j}` })),
    } as Title,
    character: t.character,
  }));
  const titlesFor: TitlesFor = (plannedIndex, characterId) => [
    ...account.titles.filter((t) => titleApplies(t.scope, characterId)),
    ...fileTitles
      .filter(
        ({ character }) =>
          character === undefined ||
          ("planned" in character ? character.planned === plannedIndex : character.id === characterId),
      )
      .map(({ title }) => title),
  ];
  for (const plan of laterEntries) plan(titlesFor);
  const problems = sections.flat();
  return problems.length > 0
    ? { preview: { problems, characters: [], titles: [] }, characters: [], titles: [] }
    : {
        preview: { problems: [], characters: previews, titles: titles.preview },
        characters: planned,
        titles: titles.planned,
      };
}

type Problem = (where: string, message: string) => void;

/** A character's entries: checked, matched with the character's own, and what to add (IM-1). */
function planEntries(
  part: Record<string, unknown>,
  plan: PlannedCharacter,
  preview: ImportCharacterPreview,
  character: Character,
  existing: ImportAccount["characters"][number] | undefined,
  titles: Title[],
  ref: ReferenceData,
  problem: Problem,
  at: string,
): void {
  const entries = part.entries;
  if (entries !== undefined && !Array.isArray(entries)) {
    problem(at, "entries must be a list.");
    return;
  }
  const own = (existing?.entries ?? []).map(plainEntry);
  // The sheet as the import builds it, so each item's rarity and each skill's warnings see
  // what comes before it in the file (EQ-10, EQ-11, SK-3), and the allowances of the file's
  // manual grants and titles as well as the character's own.
  const fileManual = plan.manualGrants.map((m, i): ManualGrant => ({
    id: `import-manual-${i}`,
    reason: m.reason,
    grants: m.grants.map((g, j) => ({ ...g, id: `import-manual-${i}-${j}` }) as Grant),
  }));
  const sheet: CharacterSheet = {
    character,
    entries: [...own],
    // Equipped where it still fits, as the app counts it (EQ-4).
    equipped: (existing?.entries ?? []).flatMap((e) =>
      e.slot !== undefined && fitsSlot(e, e.slot) ? [{ entryId: e.id, slot: e.slot }] : [],
    ),
    titles,
    manualGrants: [...(existing?.stored.manualGrants ?? []), ...fileManual],
  };
  // The character's own items by category and name key, and how many times it holds each skill.
  const ownItems = new Map<string, ItemEntry[]>();
  const held = new Map<string, number>();
  for (const e of own) {
    if (e.category === "skills") held.set(e.skillId, (held.get(e.skillId) ?? 0) + 1);
    else {
      const k = `${e.category}\u0000${nameKey(e.name)}`;
      ownItems.set(k, [...(ownItems.get(k) ?? []), e]);
    }
  }
  const seen = new Map<string, string>();
  const reported = new Set<string>();
  const takes = new Map<string, { skill: Skill; count: number }>();
  const addedSkills = new Map<string, ImportCharacterPreview["added"][number]>();
  let count = 0;

  (entries ?? []).forEach((raw: unknown, index: number) => {
    if (!isObject(raw)) {
      problem(at, `entry ${index + 1} isn't an entry.`);
      return;
    }
    const label = typeof raw.name === "string" && raw.name.trim() !== "" ? short(raw.name) : undefined;
    const category = matching(raw.category, CATEGORIES);
    if (category === undefined) {
      const where = `${at}, ${label ?? `entry ${index + 1}`}`;
      problem(
        where,
        `${typeof raw.category === "string" ? short(raw.category) : "its category"} isn't a category: use one of ${CATEGORIES.join(", ")}.`,
      );
      return;
    }
    if (category === "skills") {
      const skill = findSkill(ref, raw.skillId, raw.name);
      const where = `${at}, ${label ?? (typeof raw.skillId === "string" ? short(raw.skillId) : `entry ${index + 1}`)}`;
      if (!skill) {
        problem(where, "not in the skill list. The guide's Importing page lists the skills' names.");
        return;
      }
      const message = skillProblem(raw, ref);
      if (message !== undefined) {
        problem(where, message);
        return;
      }
      const taken = takes.get(skill.id) ?? { skill, count: 0 };
      taken.count += 1;
      takes.set(skill.id, taken);
      // Only what the file has beyond the character's own takes is added (IM-1).
      if (taken.count <= (held.get(skill.id) ?? 0)) return;
      const fields: NewSkillEntry = {
        category: "skills",
        skillId: skill.id,
        howGained: (raw.howGained === undefined ? "level-up" : howGainedChoice(raw.howGained)) as HowGained,
        levelGained: raw.levelGained === undefined ? character.level : (raw.levelGained as number),
        quantity: 1,
      };
      const notes = check.optionalText("notes", raw.notes, check.LIMITS.notes);
      if (notes !== undefined) fields.notes = notes;
      const notesSeen = skillNotes(sheet, ref, skill);
      sheet.entries.push({ ...fields, id: `import-${index}`, characterId: character.id });
      plan.entries.push({ fields, grants: [], ...(typeof raw.id === "string" ? { fileId: raw.id } : {}) });
      count += 1;
      const shown = addedSkills.get(skill.id);
      if (shown) {
        shown.quantity += 1;
        for (const n of notesSeen) if (!shown.notes.includes(n)) shown.notes.push(n);
      } else {
        const item = { category: "skills" as Category, name: skill.name, quantity: 1, notes: notesSeen };
        addedSkills.set(skill.id, item);
        preview.added.push(item);
      }
      return;
    }

    const where = `${at}, ${label ?? `entry ${index + 1}`}`;
    const key = `${category}\u0000${typeof raw.name === "string" ? nameKey(raw.name) : ""}`;
    const first = seen.get(key);
    if (first !== undefined) {
      if (!reported.has(key)) problem(`${at}, ${first}`, "the file lists it more than once.");
      reported.add(key);
      return;
    }
    if (label !== undefined) seen.set(key, label);
    const checked = itemFields(raw, category, ref);
    if (typeof checked === "string") {
      problem(where, checked);
      return;
    }
    const { fields, grants } = checked;
    const matches = ownItems.get(`${category}\u0000${nameKey(fields.name)}`) ?? [];
    if (matches.length > 1) {
      problem(
        `${at}, ${short(matches[0]!.name)}`,
        `${matches.length} entries in ${check.categoryName(category)} have this name, so the app can't tell which one the file means.`,
      );
      return;
    }
    const match = matches[0];
    if (match) {
      // Only a quantity the file gives changes it: one left out keeps the entry's own (IM-1).
      if (raw.quantity !== undefined && match.quantity !== fields.quantity) {
        const stored = existing!.entries.find((e) => e.id === match.id)!;
        plan.quantities.push({ entry: stored, by: fields.quantity - match.quantity });
        preview.changes.push(`${match.name} ${match.quantity} → ${fields.quantity}`);
      }
      return;
    }
    const entry = { ...fields, id: `import-${index}`, characterId: character.id } as ItemEntry;
    const notes: string[] = [];
    let madeInactive = false;
    // EQ-10, EQ-11: an item that would count beyond its rarity's rules comes in inactive, saying why.
    if (entry.category === "items" && isActive(entry)) {
      // Checked as if it were on the sheet but not counted yet; the entry takes its place after.
      sheet.entries.push({ ...entry, active: false } as Entry);
      const why = rarityBlock(sheet, ref, entry.id)?.block?.message;
      sheet.entries.pop();
      if (why !== undefined) {
        entry.active = false;
        madeInactive = true;
        notes.push(why);
      }
    }
    // On the sheet with its grants, so an allowance it gives counts for the items after it.
    sheet.entries.push(
      grants.length === 0
        ? entry
        : ({ ...entry, grants: grants.map((g, j) => ({ ...g, id: `import-${index}-${j}` })) } as Entry),
    );
    const { id: _id, characterId: _c, ...kept } = entry;
    plan.entries.push({
      fields: kept as NewItem,
      grants,
      ...(typeof raw.id === "string" ? { fileId: raw.id } : {}),
      ...(madeInactive ? { madeInactive } : {}),
    });
    count += 1;
    preview.added.push({ category, name: fields.name, quantity: fields.quantity, notes });
  });

  // NF-6: what's added can't take the character past its entries.
  if (own.length + count > check.LIMITS.entriesPerCharacter) {
    problem(
      at,
      `a character can have at most ${check.LIMITS.entriesPerCharacter.toLocaleString("en-US")} entries, and this would make ${(own.length + count).toLocaleString("en-US")}.`,
    );
  }
}

/** What's wrong with a skill entry's own fields, if anything. */
function skillProblem(raw: Record<string, unknown>, ref: ReferenceData): string | undefined {
  const extra = unknownFields(raw, SKILL_FIELDS);
  if (extra.length > 0) return `a skill doesn't have a ${short(extra[0]!)}.`;
  if (raw.quantity !== undefined && raw.quantity !== 1) {
    return "a skill's quantity is always 1: list it once for each time it's taken.";
  }
  return refusal(() => {
    if (raw.howGained !== undefined) check.howGained(howGainedChoice(raw.howGained));
    if (raw.levelGained !== undefined) check.level(raw.levelGained, ref, "levelGained");
    check.optionalText("notes", raw.notes, check.LIMITS.notes);
  });
}

/** What the preview says beside a skill: the warnings adding it would give (SK-3), and whether it's retired (SK-9). */
function skillNotes(sheet: CharacterSheet, ref: ReferenceData, skill: Skill): string[] {
  const notes = skillWarnings(sheet, ref, skill.id).map((w) => w.message);
  if (skillRetired(skill, ref)) {
    const replacement = replacementOf(skill.id, ref);
    notes.push(replacement ? `No longer in the skill list: ${replacement.message}.` : "No longer in the skill list.");
  }
  return notes;
}

/**
 * An entry outside Skills, as the add forms would make it (IM-1): allowed values matched
 * ignoring case, fields left out given the forms' defaults. A problem's message if it can't be.
 */
function itemFields(
  raw: Record<string, unknown>,
  category: Exclude<Category, "skills">,
  ref: ReferenceData,
): { fields: NewItem; grants: NewGrant[] } | string {
  const { id: _id, characterId: _c, grants, ...rest } = raw;
  const input: Record<string, unknown> = { ...rest, category };
  if (category === "weapons") {
    if (input.hands === undefined) input.hands = 1;
    else if (input.hands !== 1 && input.hands !== 2) return "hands must be 1 or 2";
    input.range = input.range === undefined ? "melee" : (matching(input.range, ["melee", "ranged"]) ?? input.range);
  }
  if (category === "armor") {
    if (input.slotKind === undefined || input.slotKind === null || input.slotKind === "") {
      // IM-1: a missing choice lists the values allowed.
      const allowed = ref.slotKinds.filter((k) => !k.retired).map((k) => k.id);
      return `slot kind is required: use one of ${allowed.join(", ")}`;
    }
    input.slotKind = referenceChoice(input.slotKind, ref.slotKinds);
  }
  if (category === "items" && input.arcane === undefined) input.arcane = false;
  if (category === "allies" && input.active === undefined) input.active = false;
  if (input.rarity !== undefined) input.rarity = referenceChoice(input.rarity, ref.rarities);
  // A backup's retired slot kind or rarity is kept, as the entry had it (RD-3).
  const before = { slotKind: input.slotKind, rarity: input.rarity };
  let out: { fields: NewItem; grants: NewGrant[] } | undefined;
  const message = refusal(() => {
    const fields = check.itemEntry(input, ref, before);
    if (Array.isArray(grants) && grants.length > 0) check.grantsAllowed(category);
    out = { fields, grants: check.grantList(grants, ref) };
  });
  return message ?? out!;
}

/** A character's manual grants: matched by reason with its own, and what to add (GR-2, IM-1). */
function planManualGrants(
  part: Record<string, unknown>,
  plan: PlannedCharacter,
  preview: ImportCharacterPreview,
  existing: ImportAccount["characters"][number] | undefined,
  ref: ReferenceData,
  problem: Problem,
  at: string,
): void {
  const given = part.manualGrants;
  if (given === undefined || given === null) return;
  if (!Array.isArray(given)) {
    problem(at, "manualGrants must be a list.");
    return;
  }
  const own: ManualGrant[] = existing?.stored.manualGrants ?? [];
  const seen = new Map<string, string>();
  const reported = new Set<string>();
  given.forEach((raw: unknown, index) => {
    if (!isObject(raw)) {
      problem(at, `manual bonus ${index + 1} isn't a manual bonus.`);
      return;
    }
    const extra = unknownFields(raw, MANUAL_FIELDS);
    const reasonProblem = refusal(() => check.requiredText("reason", raw.reason, check.LIMITS.shortText));
    if (reasonProblem !== undefined) {
      problem(at, `manual bonus ${index + 1}: ${reasonProblem}`);
      return;
    }
    const reason = String(raw.reason).trim();
    const key = nameKey(reason);
    const first = seen.get(key);
    if (first !== undefined) {
      if (!reported.has(key)) problem(at, `the file has the manual bonus "${short(first)}" more than once.`);
      reported.add(key);
      return;
    }
    seen.set(key, reason);
    if (extra.length > 0) {
      problem(`${at}, ${short(reason)}`, `a manual bonus doesn't have a ${short(extra[0]!)}.`);
      return;
    }
    const matches = own.filter((m) => nameKey(m.reason) === key);
    if (matches.length > 1) {
      problem(
        `${at}, ${short(reason)}`,
        `${matches.length} of the character's manual bonuses have this reason, so the app can't tell which one the file means.`,
      );
      return;
    }
    if (matches.length === 1) return;
    let grants: NewGrant[] = [];
    const grantProblem = refusal(() => (grants = check.grantList(raw.grants, ref)));
    if (grantProblem !== undefined) {
      problem(`${at}, ${short(reason)}`, grantProblem);
      return;
    }
    if (grants.length === 0) {
      // As in the app (GR-2).
      problem(`${at}, ${short(reason)}`, "a manual bonus needs at least one bonus.");
      return;
    }
    plan.manualGrants.push({ reason, grants });
    preview.manualGrants.push(reason);
  });
  if (own.length + plan.manualGrants.length > check.LIMITS.manualGrants) {
    problem(at, `a character can have at most ${check.LIMITS.manualGrants} manual bonuses.`);
  }
}

/** The longest summary a history record can have, as firestore.rules allows. */
const SUMMARY_MAX = 500;
/**
 * A time as RFC 3339 (ISO 8601 with its zone), as the JSON Schema's date-time says:
 * e.g. 2026-11-01T10:00:00Z or 2026-11-01T10:00:00.000+02:00.
 */
const ISO_TIME = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/i;

/**
 * A history record's time from a file, in UTC (NF-8), or what's wrong with it: not a time
 * with its zone, a day that doesn't exist, or later than today (HI-3).
 */
function historyTime(value: unknown, now: string): { value: string; problem?: undefined } | { problem: string } {
  const text = typeof value === "string" ? value.trim().toUpperCase() : "";
  const parts = ISO_TIME.exec(text);
  if (!parts) return { problem: "must be a time with its time zone, such as 2026-11-01T10:00:00Z." };
  const [, year, month, day] = parts.map(Number);
  const time = new Date(text);
  // A real day: Date rolls 2026-02-31 over to March, so the day must read back the same.
  const sameDay = new Date(Date.UTC(year!, month! - 1, day!)).getUTCDate() === day;
  if (Number.isNaN(time.getTime()) || !sameDay) return { problem: "isn't a real date and time." };
  // A day ahead of now at most, as the app allows: enough for "today" in any time zone.
  if (time.getTime() > Date.parse(now) + DAY_MS) return { problem: "can't be later than today." };
  return { value: time.toISOString() };
}
const SNAPSHOT_FIELDS = ["name", "category", "description", "notes", "rarity", "itemFamily", "quantity"];

/**
 * A new character's history from the file (IM-1): each record checked as the store would
 * keep it, and its checked values imported, times in UTC (NF-8).
 */
function planHistory(
  part: Record<string, unknown>,
  plan: PlannedCharacter,
  now: string,
  problem: Problem,
  at: string,
): void {
  const given = part.history;
  if (given === undefined || given === null) return;
  if (!Array.isArray(given)) {
    problem(at, "history must be a list.");
    return;
  }
  const records: Record<string, unknown>[] = [];
  given.forEach((raw: unknown, index) => {
    const where = `${at}, history record ${index + 1}`;
    if (!isObject(raw)) {
      problem(where, "isn't a history record.");
      return;
    }
    const extra = unknownFields(raw, HISTORY_FIELDS);
    if (extra.length > 0) return problem(where, `a history record doesn't have a ${short(extra[0]!)}.`);
    const event = matching(raw.event, HISTORY_EVENTS);
    if (event === undefined) return problem(where, `its event must be one of ${HISTORY_EVENTS.join(", ")}.`);
    const times: Record<string, string> = {};
    for (const field of ["date", "enteredAt"] as const) {
      const time = historyTime(raw[field], now);
      if (time.problem !== undefined) return problem(where, `its ${field} ${time.problem}`);
      times[field] = time.value;
    }
    const record: Record<string, unknown> = {
      // The file's ID, only to link a restore to the use it restores; the store gives its own.
      ...(typeof raw.id === "string" ? { id: raw.id } : {}),
      event,
      ...times,
    };
    const fieldProblem = refusal(() => {
      record.summary = check.requiredText("summary", raw.summary, SUMMARY_MAX);
      const optional = {
        note: check.optionalText("note", raw.note, check.LIMITS.notes),
        entryName: check.optionalText("entryName", raw.entryName, check.LIMITS.name),
        source: check.optionalText("source", raw.source, check.LIMITS.shortText),
        link: check.webLink("link", raw.link),
        entryId: check.optionalText("entryId", raw.entryId, check.LIMITS.shortText),
        restores: check.optionalText("restores", raw.restores, check.LIMITS.shortText),
        quantity:
          raw.quantity === undefined
            ? undefined
            : check.wholeNumber("quantity", raw.quantity, 0, check.LIMITS.quantity),
      };
      for (const [k, v] of Object.entries(optional)) if (v !== undefined) record[k] = v;
    });
    if (fieldProblem !== undefined) return problem(where, fieldProblem);
    if (raw.category !== undefined) {
      const category = matching(raw.category, CATEGORIES);
      if (category === undefined) return problem(where, `its category must be one of ${CATEGORIES.join(", ")}.`);
      record.category = category;
    }
    if (raw.change !== undefined) {
      const change = raw.change;
      const side = (v: unknown) =>
        (typeof v === "number" && Number.isInteger(v) && v >= 1) || matching(v, CLASS_NAMES) !== undefined;
      if (
        !isObject(change) ||
        unknownFields(change, ["from", "to"]).length > 0 ||
        !side(change.from) ||
        !side(change.to)
      ) {
        return problem(where, "its change must have a from and a to, each a level or a class.");
      }
      const value = (v: unknown) => (typeof v === "number" ? v : matching(v, CLASS_NAMES));
      record.change = { from: value(change.from), to: value(change.to) };
    }
    if (raw.snapshot !== undefined) {
      const snapshot = snapshotOf(raw.snapshot);
      if (typeof snapshot === "string") return problem(where, snapshot);
      record.snapshot = snapshot;
    }
    // In the file's order of fields, so a backup's records come back as they were.
    const order = Object.keys(raw);
    records.push(Object.fromEntries(Object.entries(record).sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))));
  });
  if (records.length > 0) plan.history = records;
}

/** A history record's snapshot (IN-16), checked as the store keeps it, or a problem's message. */
function snapshotOf(given: unknown): Record<string, unknown> | string {
  if (!isObject(given)) return "its snapshot must describe the entry.";
  const extra = unknownFields(given, SNAPSHOT_FIELDS);
  if (extra.length > 0) return `a snapshot doesn't have a ${short(extra[0]!)}.`;
  const snapshot: Record<string, unknown> = {};
  const message = refusal(() => {
    snapshot.name = check.requiredText("name", given.name, check.LIMITS.name);
    const category = matching(given.category, CATEGORIES);
    if (category === undefined)
      throw new ValidationError("category", `its snapshot's category must be one of ${CATEGORIES.join(", ")}.`);
    snapshot.category = category;
    snapshot.quantity = check.wholeNumber("quantity", given.quantity, 0, check.LIMITS.quantity);
    const optional = {
      description: check.optionalText("description", given.description, check.LIMITS.description),
      notes: check.optionalText("notes", given.notes, check.LIMITS.notes),
      rarity: check.optionalText("rarity", given.rarity, check.LIMITS.shortText),
      itemFamily: check.optionalText("itemFamily", given.itemFamily, check.LIMITS.shortText),
    };
    for (const [k, v] of Object.entries(optional)) if (v !== undefined) snapshot[k] = v;
  });
  return message ?? snapshot;
}

/** The file's titles: matched by name with the user's, and the character each belongs to (TI-2, IM-1). */
function planTitles(
  file: Record<string, unknown>,
  account: ImportAccount,
  planned: PlannedCharacter[],
  fileIds: Map<string, number>,
  fileNames: Map<string, number>,
  list: (value: unknown, what: string) => unknown[],
  ref: ReferenceData,
  problem: Problem,
): { planned: PlannedTitle[]; preview: ImportPreview["titles"] } {
  const own = new Set(account.titles.map((t) => nameKey(t.name)));
  const seen = new Map<string, string>();
  const reported = new Set<string>();
  const out: PlannedTitle[] = [];
  const preview: ImportPreview["titles"] = [];
  const nameOf = (i: number) => planned[i]!.existing?.name ?? planned[i]!.character!.name;
  list(file.titles, "titles").forEach((raw, index) => {
    if (!isObject(raw)) {
      problem("", `Title ${index + 1} in the file isn't a title.`);
      return;
    }
    const nameProblem = refusal(() => check.requiredText("name", raw.name, check.LIMITS.name));
    if (nameProblem !== undefined) {
      problem(`Title ${index + 1}`, nameProblem);
      return;
    }
    const name = String(raw.name).trim();
    const at = `Title ${short(name)}`;
    const key = nameKey(name);
    const first = seen.get(key);
    if (first !== undefined) {
      if (!reported.has(key)) problem("", `The file has the title ${short(first)} more than once.`);
      reported.add(key);
      return;
    }
    seen.set(key, name);
    const extra = unknownFields(raw, TITLE_FIELDS);
    if (extra.length > 0) {
      problem(at, `a title doesn't have a ${short(extra[0]!)}.`);
      return;
    }
    // The title's character, if it has one: by an ID given to a character in the file, or by name.
    let character: PlannedTitle["character"];
    let characterName: string | undefined;
    const scope = raw.scope;
    if (scope !== undefined && !isObject(scope)) {
      problem(at, "its scope must say whose title it is.");
      return;
    }
    const scopeExtra = isObject(scope) ? unknownFields(scope, ["level", "character", "characterId"]) : [];
    if (scopeExtra.length > 0) {
      problem(at, `a title's scope doesn't have a ${short(scopeExtra[0]!)}.`);
      return;
    }
    const level =
      isObject(scope) && scope.level !== undefined ? matching(scope.level, ["player", "character"]) : "player";
    if (level === undefined) {
      problem(at, "its scope's level must be player or character.");
      return;
    }
    // A title the account already has isn't imported, so its character isn't looked for.
    if (own.has(key)) return;
    if (isObject(scope) && level === "character") {
      const byId = typeof scope.characterId === "string" ? fileIds.get(scope.characterId) : undefined;
      const wanted = typeof scope.character === "string" ? check.characterNameKey(scope.character.trim()) : undefined;
      const inFile = byId ?? (wanted !== undefined ? fileNames.get(wanted) : undefined);
      const inAccount =
        wanted !== undefined
          ? account.characters.find((c) => check.characterNameKey(c.stored.name) === wanted)
          : undefined;
      if (inFile !== undefined) {
        character = { planned: inFile };
        characterName = nameOf(inFile);
      } else if (inAccount) {
        character = { id: inAccount.stored.id };
        characterName = inAccount.stored.name;
      } else if (scope.characterId !== undefined || scope.character !== undefined) {
        const named = typeof scope.character === "string" ? scope.character : String(scope.characterId);
        problem(at, `there's no character called ${short(named)} in the file or the account.`);
        return;
      }
    }
    let fields: PlannedTitle["fields"] | undefined;
    const fieldProblem = refusal(() => {
      fields = { name, grants: check.grantList(raw.grants, ref) };
      const description = check.optionalText("description", raw.description, check.LIMITS.description);
      if (description !== undefined) fields.description = description;
      const earned = check.calendarDate("earned", raw.earned);
      if (earned !== undefined) fields.earned = earned;
    });
    if (fieldProblem !== undefined || fields === undefined) {
      problem(at, fieldProblem ?? "it can't be read.");
      return;
    }
    out.push({ fields, ...(character ? { character } : {}) });
    preview.push({ name, ...(characterName ? { character: characterName } : {}) });
  });
  return { planned: out, preview };
}

/** A new history record's fields from a file's record, with its IDs mapped; for the store to give its own IDs. */
export function importedRecord(
  raw: Record<string, unknown>,
  ids: { entries: Map<string, string>; records: Map<string, string> },
): Omit<HistoryRecord, "id" | "characterId"> {
  const { id: _id, characterId: _c, ...rest } = raw;
  const out: Record<string, unknown> = { ...rest };
  for (const [field, map] of [
    ["entryId", ids.entries],
    ["restores", ids.records],
  ] as const) {
    const given = raw[field];
    if (typeof given !== "string") continue;
    const mapped = map.get(given);
    if (mapped === undefined) delete out[field];
    else out[field] = mapped;
  }
  return out as unknown as Omit<HistoryRecord, "id" | "characterId">;
}
