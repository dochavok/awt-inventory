// Import (IM-1): the files the app offers for filling in by hand or with an AI
// assistant, built from the reference data. Pure: no Firebase, network or UI.

import { placements, skillRetired } from "./skills";
import {
  CATEGORIES,
  CLASS_NAMES,
  DIE,
  EFFECTS,
  GRANT_FIELDS,
  HISTORY_EVENTS,
  HOW_GAINED_NAMES,
  PERMISSIONS,
  type ClassName,
  type ReferenceData,
  type Skill,
} from "./types";

/** EX-4: the version of the format the app exports, and the only one it imports. */
export const FILE_FORMAT_VERSION = 1;

/** A skill as the skill list offered for importing names it (IM-1). */
export interface ImportSkillName {
  name: string;
  /** Tree names, in the skill list's order. */
  trees: string[];
  /** The classes those trees are open to. */
  classes: ClassName[];
  /** How many times a character can take it. */
  maxTimes: number;
}

const live = <T extends { retired?: boolean }>(list: T[]) => list.filter((x) => !x.retired);

/** The template's example character's class and level. */
const EXAMPLE_CLASS: ClassName = "Warrior";
const EXAMPLE_LEVEL = 1;

/** A skill the example character could take at the start: a starting skill of a tree open to its class. */
function exampleSkill(ref: ReferenceData): Skill | undefined {
  const open = new Set(
    live(ref.trees)
      .filter((t) => t.classes.includes(EXAMPLE_CLASS) && (t.entryLevel ?? 1) <= EXAMPLE_LEVEL)
      .map((t) => t.id),
  );
  const candidates = ref.skills.filter((s) => !skillRetired(s, ref));
  return (
    candidates.find((s) => placements(s).some((p) => p.starting && open.has(p.tree))) ??
    candidates.find((s) => placements(s).some((p) => open.has(p.tree)))
  );
}

/** The template: a file in the export format with one made-up example character, as JSON text. */
export function importTemplate(ref: ReferenceData): string {
  const name = "Tamsin Reed";
  const slotKinds = live(ref.slotKinds);
  const slotKind = slotKinds.find((s) => s.id === "chest") ?? slotKinds[0];
  const skill = exampleSkill(ref);
  const entries: Record<string, unknown>[] = [
    { category: "weapons", name: "Longsword", hands: 1, range: "melee", weaponGroup: "Blades" },
    ...(slotKind ? [{ category: "armor", name: "Leather Jerkin", slotKind: slotKind.id }] : []),
    ...(skill ? [{ category: "skills", name: skill.name, howGained: "level-up", levelGained: EXAMPLE_LEVEL }] : []),
    { category: "allies", name: "Pip", allyType: "Familiar", hearts: 2, active: false },
    { category: "consumables", name: "Healing Potion", quantity: 3 },
    { category: "items", name: "Lucky Coin", arcane: false, notes: "Found on the road north." },
    { category: "components", name: "Iron Filings", quantity: 5 },
  ];
  const file = {
    formatVersion: FILE_FORMAT_VERSION,
    characters: [
      {
        character: { name, className: EXAMPLE_CLASS, level: EXAMPLE_LEVEL, notes: "An example: change or remove it." },
        entries,
        manualGrants: [{ reason: "Blessing from a quest", grants: [{ kind: "hearts", amount: 1 }] }],
      },
    ],
    titles: [
      {
        name: "Friend of the Road",
        description: "An example title.",
        scope: { level: "character", character: name },
      },
    ],
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** Who made a copy of the schema, and when: the app's version and the day (UTC), as YYYY-MM-DD. */
export interface SchemaStamp {
  appVersion: string;
  day: string;
}

/**
 * A JSON Schema describing the format (EX-4), as a file to import can use it: everything the
 * JSON export holds, so a backup fits it too. Its title names the format version (IM-1); a copy
 * saved from the app is stamped with the app's version and the day, so an old copy can be told
 * apart. The guide's copy isn't stamped, so it changes only when the schema does.
 */
export function importSchema(ref: ReferenceData, stamp?: SchemaStamp): Record<string, unknown> {
  const text = { type: "string", minLength: 1 };
  const count = (minimum: number) => ({ type: "integer", minimum });
  const id = { type: "string", description: "Set by the export; not needed in a new file." };
  const time = { type: "string", format: "date-time" };
  const slotKinds = live(ref.slotKinds).map((s) => s.id);
  const rarities = live(ref.rarities).map((r) => r.id);
  const grant = {
    type: "object",
    required: ["kind"],
    additionalProperties: false,
    properties: {
      id,
      kind: { enum: Object.keys(GRANT_FIELDS) },
      amount: count(1),
      die: { type: "string", pattern: DIE.source },
      slotKind: { enum: slotKinds },
      rarity: { enum: rarities },
      permission: { enum: [...PERMISSIONS] },
      damageType: { type: "string" },
      effect: { enum: [...EFFECTS] },
      text: { type: "string" },
      condition: { type: "string" },
    },
  };
  const grants = { type: "array", items: grant };
  const common = {
    id,
    characterId: id,
    category: { enum: [...CATEGORIES] },
    name: text,
    quantity: { type: "integer", minimum: 1, default: 1 },
    description: { type: "string" },
    notes: { type: "string" },
    itemFamily: { type: "string" },
  };
  /** Only these categories' entries have grants (GR-3). */
  const withGrants = { grants };
  const entry = (category: string, properties: Record<string, unknown>, required: string[] = []) => ({
    type: "object",
    required: ["category", "name", ...required],
    additionalProperties: false,
    properties: { ...common, category: { const: category }, ...properties },
  });
  const entries = {
    type: "array",
    items: {
      oneOf: [
        entry("weapons", {
          ...withGrants,
          rarity: { enum: rarities },
          hands: { enum: [1, 2], default: 1 },
          range: { enum: ["melee", "ranged"], default: "melee" },
          weaponGroup: { type: "string" },
        }),
        entry("armor", { ...withGrants, rarity: { enum: rarities }, slotKind: { enum: slotKinds } }, ["slotKind"]),
        {
          type: "object",
          required: ["category"],
          anyOf: [{ required: ["name"] }, { required: ["skillId"] }],
          additionalProperties: false,
          properties: {
            id,
            characterId: id,
            category: { const: "skills" },
            name: { type: "string", description: "The skill's name, as the skill list gives it." },
            skillId: { type: "string" },
            howGained: { enum: Object.keys(HOW_GAINED_NAMES), default: "level-up" },
            levelGained: count(1),
            notes: { type: "string" },
            quantity: { const: 1 },
          },
        },
        entry("allies", {
          ...withGrants,
          allyType: { type: "string" },
          hearts: count(0),
          active: { type: "boolean", default: false },
        }),
        entry("consumables", {}),
        entry("items", {
          ...withGrants,
          rarity: { enum: rarities },
          arcane: { type: "boolean", default: false },
          active: { type: "boolean", default: true },
        }),
        entry("components", { tier: { type: "string" } }),
      ],
    },
  };
  /** A level change's or class correction's two sides: a level or a class. */
  const side = { oneOf: [count(1), { enum: [...CLASS_NAMES] }] };
  const change = { from: side, to: side };
  const history = {
    type: "array",
    description: "A character's history, newest first: imported only with a character new to the account.",
    items: {
      type: "object",
      required: ["event", "date", "enteredAt", "summary"],
      additionalProperties: false,
      properties: {
        id,
        characterId: id,
        event: { enum: [...HISTORY_EVENTS] },
        date: time,
        enteredAt: time,
        entryId: id,
        entryName: { type: "string" },
        category: { enum: [...CATEGORIES] },
        snapshot: {
          type: "object",
          description: "The entry as it was when it left the inventory.",
          required: ["name", "category", "quantity"],
          additionalProperties: false,
          properties: {
            name: text,
            category: { enum: [...CATEGORIES] },
            quantity: count(0),
            description: { type: "string" },
            notes: { type: "string" },
            rarity: { type: "string" },
            itemFamily: { type: "string" },
          },
        },
        quantity: count(0),
        note: { type: "string" },
        source: { type: "string" },
        link: { type: "string", format: "uri" },
        restores: id,
        change: { type: "object", required: Object.keys(change), additionalProperties: false, properties: change },
        summary: { ...text, maxLength: 500 },
      },
    },
  };
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: `AWT Inventory import file, format ${FILE_FORMAT_VERSION}${stamp ? ` (app ${stamp.appVersion})` : ""}`,
    ...(stamp
      ? {
          $comment: `Saved from AWT Inventory ${stamp.appVersion} on ${stamp.day}. The allowed values follow the app's reference data, so save the schema again from the app for the current ones.`,
        }
      : {}),
    type: "object",
    required: ["characters"],
    additionalProperties: false,
    properties: {
      formatVersion: { const: FILE_FORMAT_VERSION },
      exportedAt: { ...time, description: "Set by the export; not imported." },
      profile: { type: "object", description: "Set by the export; not imported." },
      characters: {
        type: "array",
        items: {
          type: "object",
          required: ["character"],
          additionalProperties: false,
          properties: {
            character: {
              type: "object",
              required: ["name"],
              additionalProperties: false,
              properties: {
                id,
                name: text,
                className: { enum: [...CLASS_NAMES], description: "Needed for a character new to the account." },
                level: { ...count(1), description: "Needed for a character new to the account." },
                notes: { type: "string" },
                retired: { type: "boolean" },
              },
            },
            entries,
            equipped: {
              type: "array",
              description: "Set by the export; not imported: imported entries come in unequipped.",
              items: { type: "object", properties: { entryId: id, slot: { type: "string" } } },
            },
            manualGrants: {
              type: "array",
              items: {
                type: "object",
                required: ["reason"],
                additionalProperties: false,
                properties: { id, reason: text, grants },
              },
            },
            history,
          },
        },
      },
      titles: {
        type: "array",
        items: {
          type: "object",
          required: ["name"],
          additionalProperties: false,
          properties: {
            id,
            name: text,
            description: { type: "string" },
            earned: { type: "string", format: "date" },
            grants,
            scope: {
              type: "object",
              additionalProperties: false,
              properties: {
                level: { enum: ["player", "character"] },
                character: { type: "string", description: "The character's name, for a character's title." },
                characterId: { type: "string", description: "Set by the export: the character's id in the file." },
              },
            },
          },
        },
      },
      todo: { type: "array", description: "Set by the export; not imported." },
    },
  };
}

/** The skills a file can name, retired ones left out, by name. */
export function importSkillNames(ref: ReferenceData): ImportSkillName[] {
  const trees = new Map(ref.trees.map((t) => [t.id, t]));
  return ref.skills
    .filter((s) => !skillRetired(s, ref))
    .map((skill) => {
      const own = placements(skill)
        .map((p) => trees.get(p.tree))
        .filter((t) => t !== undefined && !t.retired);
      return {
        name: skill.name,
        trees: own.map((t) => t!.name),
        classes: CLASS_NAMES.filter((c) => own.some((t) => t!.classes.includes(c))),
        maxTimes: skill.maxTimes ?? 1,
      };
    });
}
