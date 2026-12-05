// Import (IM-1): the files the app offers for filling in by hand or with an AI
// assistant, built from the reference data. Pure: no Firebase, network or UI.

import { placements, skillRetired } from "./skills";
import { CATEGORIES, CLASS_NAMES, HOW_GAINED_NAMES, type ClassName, type ReferenceData, type Skill } from "./types";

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
    formatVersion: 1,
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

/** A JSON Schema describing the format a file to import can use. */
export function importSchema(ref: ReferenceData): Record<string, unknown> {
  const text = { type: "string", minLength: 1 };
  const count = (minimum: number) => ({ type: "integer", minimum });
  const slotKinds = live(ref.slotKinds).map((s) => s.id);
  const rarities = live(ref.rarities).map((r) => r.id);
  const grant = {
    type: "object",
    required: ["kind"],
    additionalProperties: false,
    properties: {
      kind: {
        enum: [
          "cm",
          "mitigation",
          "hearts",
          "die",
          "slots",
          "arcane-slots",
          "allowance",
          "permission",
          "extra-damage",
          "effect",
        ],
      },
      amount: count(1),
      die: { type: "string", pattern: "^[1-9][0-9]?d[1-9][0-9]{0,2}$" },
      slotKind: { enum: slotKinds },
      rarity: { enum: rarities },
      permission: { type: "string" },
      damageType: { type: "string" },
      effect: { type: "string" },
      text: { type: "string" },
      condition: { type: "string" },
    },
  };
  const grants = { type: "array", items: grant };
  const common = {
    category: { enum: [...CATEGORIES] },
    name: text,
    quantity: { type: "integer", minimum: 1, default: 1 },
    description: { type: "string" },
    notes: { type: "string" },
    itemFamily: { type: "string" },
    grants,
  };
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
          rarity: { enum: rarities },
          hands: { enum: [1, 2], default: 1 },
          range: { enum: ["melee", "ranged"], default: "melee" },
          weaponGroup: { type: "string" },
        }),
        entry("armor", { rarity: { enum: rarities }, slotKind: { enum: slotKinds } }, ["slotKind"]),
        {
          type: "object",
          required: ["category"],
          anyOf: [{ required: ["name"] }, { required: ["skillId"] }],
          additionalProperties: false,
          properties: {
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
          allyType: { type: "string" },
          hearts: count(0),
          active: { type: "boolean", default: false },
        }),
        entry("consumables", {}),
        entry("items", {
          rarity: { enum: rarities },
          arcane: { type: "boolean", default: false },
          active: { type: "boolean", default: true },
        }),
        entry("components", { tier: { type: "string" } }),
      ],
    },
  };
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "AWT Inventory import file",
    type: "object",
    required: ["characters"],
    additionalProperties: false,
    properties: {
      formatVersion: { const: 1 },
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
                name: text,
                className: { enum: [...CLASS_NAMES], description: "Needed for a character new to the account." },
                level: { ...count(1), description: "Needed for a character new to the account." },
                notes: { type: "string" },
                retired: { type: "boolean" },
              },
            },
            entries,
            manualGrants: {
              type: "array",
              items: {
                type: "object",
                required: ["reason"],
                additionalProperties: false,
                properties: { reason: text, grants },
              },
            },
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
            name: text,
            description: { type: "string" },
            earned: { type: "string", format: "date" },
            grants,
            scope: {
              type: "object",
              properties: {
                level: { enum: ["player", "character"] },
                character: { type: "string", description: "The character's name, for a character's title." },
              },
            },
          },
        },
      },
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
