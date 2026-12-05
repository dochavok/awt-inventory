// The shapes the rules core works on and returns (TF-2). Pure data: no Firebase,
// network or UI types. Section numbers refer to inventory-requirements.md.

export type Id = string;
export type ClassName = "Warrior" | "Mage" | "Rogue";
export const CLASS_NAMES: readonly ClassName[] = ["Warrior", "Mage", "Rogue"];

/** The seven inventory categories (glossary). */
export type Category = "weapons" | "armor" | "skills" | "allies" | "consumables" | "items" | "components";

/** The categories in the glossary's order. */
export const CATEGORIES: readonly Category[] = [
  "weapons",
  "armor",
  "skills",
  "allies",
  "consumables",
  "items",
  "components",
];

/** GR-1's permissions, in the order they're listed. */
export const PERMISSIONS = ["weapon-use", "ranged-weapon-use", "armor-use", "dual-wielding"] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** GR-1's permissions, as the game names them. */
export const PERMISSION_NAMES: Record<Permission, string> = {
  "weapon-use": "Weapon Use",
  "ranged-weapon-use": "Ranged Weapon Use",
  "armor-use": "Armor Use",
  "dual-wielding": "Dual Wielding",
};

/** The history's events (HI-2); the data layer names them for the user. */
export const HISTORY_EVENTS = [
  "acquired",
  "used",
  "restored",
  "traded",
  "given-away",
  "level-changed",
  "class-corrected",
  "received",
] as const;
export type HistoryEvent = (typeof HISTORY_EVENTS)[number];

/** GR-6's effects. */
export const EFFECTS = ["resistance", "immunity", "cr-bonus"] as const;
export type Effect = (typeof EFFECTS)[number];

// ---------------------------------------------------------------- grants (8.1)

interface GrantBase {
  id: Id;
  /** Free-text condition. A grant with one is situational and never added to a total (GR-4). */
  condition?: string;
}

/** GR-1 (and GR-6 for effects). */
export type Grant = GrantBase &
  (
    | { kind: "cm"; amount: number }
    | { kind: "mitigation"; amount: number }
    | { kind: "hearts"; amount: number }
    | { kind: "die"; die: string }
    | { kind: "slots"; slotKind: Id; amount: number }
    | { kind: "arcane-slots"; amount: number }
    | { kind: "allowance"; rarity: Id; amount: number }
    | { kind: "permission"; permission: Permission }
    /** Extra damage in hearts, optionally of a type such as "fire", added to the damage (GR-13). */
    | { kind: "extra-damage"; amount: number; damageType?: string }
    | { kind: "effect"; effect: Effect; text: string }
  );

export type GrantKind = Grant["kind"];

/** A grant before it has an ID (each kind kept separate). */
export type NewGrant = Grant extends infer G ? (G extends unknown ? Omit<G, "id"> : never) : never;

/** Dice notation for one die, e.g. 1d6 (GR-1, GR-11). */
export const DIE = /^[1-9]\d?d[1-9]\d{0,2}$/;

/** The fields each kind of grant has, beyond `kind` and an optional `condition`. */
export const GRANT_FIELDS: Record<NewGrant["kind"], readonly string[]> = {
  cm: ["amount"],
  mitigation: ["amount"],
  hearts: ["amount"],
  die: ["die"],
  slots: ["slotKind", "amount"],
  "arcane-slots": ["amount"],
  allowance: ["rarity", "amount"],
  permission: ["permission"],
  "extra-damage": ["amount", "damageType"],
  effect: ["effect", "text"],
};

// ---------------------------------------------------------------- characters, titles, entries

export interface Character {
  id: Id;
  name: string;
  className: ClassName;
  level: number;
  notes?: string;
  retired?: boolean;
}

/** A title applies to all the user's characters (player-level) or one (TI-2). */
export type TitleScope = { level: "player" } | { level: "character"; characterId: Id };

export interface Title {
  id: Id;
  name: string;
  description?: string;
  /** Date earned, ISO 8601 date. */
  earned?: string;
  scope: TitleScope;
  grants?: Grant[];
}

interface EntryBase {
  id: Id;
  characterId: Id;
  name: string;
  quantity: number;
  description?: string;
  notes?: string;
  /** Free text (IN-2). Not on skills. */
  itemFamily?: string;
  /** GR-2: weapons, armor, items and allies only. */
  grants?: Grant[];
}

export interface Weapon extends EntryBase {
  category: "weapons";
  rarity?: Id;
  hands: 1 | 2;
  range: "melee" | "ranged";
  weaponGroup?: string;
}

export interface Armor extends EntryBase {
  category: "armor";
  rarity?: Id;
  /** The paper-doll slot kind it fits (IN-4). A shield fits "off-hand". */
  slotKind: Id;
}

export interface Item extends EntryBase {
  category: "items";
  rarity?: Id;
  arcane: boolean;
  /** IN-17: whether an item that isn't arcane is active; one without the setting is. Never on an arcane item. */
  active?: boolean;
}

export interface Ally extends EntryBase {
  category: "allies";
  allyType?: string;
  hearts?: number;
  active: boolean;
}

export interface Consumable extends EntryBase {
  category: "consumables";
}

export interface Component extends EntryBase {
  category: "components";
  tier?: string;
}

export type HowGained = "starting" | "level-up" | "quest" | "trained-old-system" | "other";

/** SK-1: how a skill was gained, as the app names it. */
export const HOW_GAINED_NAMES: Record<HowGained, string> = {
  starting: "Starting",
  "level-up": "Level-up",
  quest: "Quest",
  "trained-old-system": "Trained under the old system",
  other: "Other",
};

/** A skill on a character. Name, tree, text and grants come from the skill list (SK-2, SK-8). */
export interface SkillEntry {
  id: Id;
  characterId: Id;
  category: "skills";
  skillId: Id;
  howGained: HowGained;
  levelGained: number;
  notes?: string;
  quantity: 1;
}

export type Entry = Weapon | Armor | Item | Ally | Consumable | Component | SkillEntry;
export type ItemEntry = Exclude<Entry, SkillEntry>;

/** The categories with entries of their own: all but Skills, which are added from the skill list. */
export type ItemCategory = ItemEntry["category"];
export const ITEM_CATEGORIES = CATEGORIES.filter((c): c is ItemCategory => c !== "skills");

/**
 * Where something is equipped. A slot kind ID from the reference data (including
 * "main-hand" and "off-hand"), "both-hands" for a two-handed weapon, or "arcane".
 */
export type SlotTarget = string;

export interface Equipped {
  entryId: Id;
  slot: SlotTarget;
}

/** A grant added directly to a character, with its reason (GR-2). */
export interface ManualGrant {
  id: Id;
  reason: string;
  grants: Grant[];
}

/** Everything the rules core needs about one character. */
export interface CharacterSheet {
  character: Character;
  entries: Entry[];
  equipped: Equipped[];
  /** The titles that apply to this character: the user's player-level ones and its own. */
  titles: Title[];
  manualGrants: ManualGrant[];
}

// ---------------------------------------------------------------- reference data (13)

export interface LevelRow {
  level: number;
  classBonus: number;
  /** Dice added to the class bonus, e.g. "1d4" for a Rogue's Stealth Bonus from level 10 (GR-7, RD-1). */
  classBonusDice?: string;
  /** Dice notation, e.g. "3d20", or "1d20 + 1d4" for several. */
  dice: string;
  hearts: number;
  skillGained: boolean;
  arcaneSlot: boolean;
}

export interface ClassChart {
  startingArcaneSlots: number;
  levels: LevelRow[];
}

export interface Retirable {
  retired?: boolean;
}

export interface SlotKind extends Retirable {
  id: Id;
  name: string;
}

export interface Rarity extends Retirable {
  id: Id;
  name: string;
  /** How many may be equipped or active at once; absent means no limit (EQ-10, IN-17). */
  limit?: number;
  /** Lowest character level that may equip it, or make it active (EQ-11). */
  minLevel?: number;
}

export interface Suggestion extends Retirable {
  id: Id;
  name: string;
  aliases?: string[];
  description?: string;
}

export interface SkillTree extends Retirable {
  id: Id;
  name: string;
  kind: string;
  classes: ClassName[];
  /** Lowest character level for the tree (e.g. prestige trees), SK-3. */
  entryLevel?: number;
  /** Maintainer note, never shown to players (RD-7). */
  maintainerNote?: string;
}

export type Prerequisite = { skill: Id } | { all: Prerequisite[] } | { any: Prerequisite[] };

export type SkillTier = "normal" | "epic" | "legendary";

export const SKILL_TIER_NAMES: Record<SkillTier, string> = { normal: "Normal", epic: "Epic", legendary: "Legendary" };

/** A skill's place in one of its trees (RD-1): whether it starts that tree, and what it needs there. */
export interface SkillPlacement {
  tree: Id;
  /** A starting skill of its tree counts as available (SK-1a). */
  starting?: boolean;
  prerequisites?: Prerequisite;
}

/**
 * A skill from the skill list. A skill in one tree has `tree`, with `starting`
 * and `prerequisites` for that tree; one in several has `trees` instead, a
 * placement for each (RD-1). `placements()` in skills.ts reads either.
 */
export interface Skill extends Retirable {
  id: Id;
  name: string;
  tree?: Id;
  /** Every tree a skill printed in several is in, in the skill list's order. */
  trees?: SkillPlacement[];
  usage: string;
  tier: SkillTier;
  /** Card text, when the skill list has it (SK-2, RD-8). */
  text?: string;
  prerequisites?: Prerequisite;
  /** How many times it can be taken (default 1), SK-3. */
  maxTimes?: number;
  /** A starting skill of its tree counts as available (SK-1a). */
  starting?: boolean;
  replacedBy?: Id[];
  maintainerNote?: string;
}

/**
 * A grant in the skill list (SK-7). It may belong to a group, in which only the
 * largest grant is used; `die-always` makes a group's die always count (GR-1).
 */
export type SkillGrant = (Grant & { group?: Id }) | TextDamageGrant | { id: Id; kind: "die-always"; group: Id };

/**
 * GR-1: extra damage with its amount as text, such as "1d4 hearts of an element you know". The
 * skill list's only; always situational, so it's listed and never added in (GR-13).
 */
export type TextDamageGrant = Omit<Extract<Grant, { kind: "extra-damage" }>, "amount"> & {
  amountText: string;
  group?: never;
};

/** A grant that counts for a character: a player's or the skill list's (GR-1). */
export type CountedGrant = Grant | TextDamageGrant;

export interface SkillGrants {
  skill: Id;
  grants: SkillGrant[];
}

export interface ReferenceData {
  levelChart: Record<ClassName, ClassChart>;
  slotKinds: SlotKind[];
  rarities: Rarity[];
  itemFamilies: Suggestion[];
  componentTiers: Suggestion[];
  acquisitionSources: Suggestion[];
  trees: SkillTree[];
  skills: Skill[];
  skillGrants: SkillGrants[];
}

// ---------------------------------------------------------------- totals (8.2)

/** The breakdown lines, in the order GR-8 shows them. */
export type BreakdownGroup =
  "class-bonus" | "level-chart" | "armor" | "weapons" | "skills" | "ally" | "items" | "titles" | "other";

export const BREAKDOWN_ORDER: readonly BreakdownGroup[] = [
  "class-bonus",
  "level-chart",
  "armor",
  "weapons",
  "skills",
  "ally",
  "items",
  "titles",
  "other",
];

export type SourceRef =
  | { type: "entry"; id: Id; name: string; category: Category }
  | { type: "skill"; id: Id; name: string; skillId: Id }
  | { type: "title"; id: Id; name: string }
  | { type: "manual"; id: Id; reason: string }
  | { type: "level-chart" };

/** One grant inside a total (GR-12). */
export interface GrantLine {
  source: SourceRef;
  group: BreakdownGroup;
  grantId?: Id;
  amount: number;
  condition?: string;
}

export interface BreakdownLine {
  group: BreakdownGroup;
  value: number;
}

export interface Total {
  value: number;
  /** Non-zero lines only, in BREAKDOWN_ORDER (GR-8). */
  lines: BreakdownLine[];
  /**
   * Every line counted in the total (GR-12), including the level chart's own
   * (the class bonus in CM, the chart's hearts in max hearts), whose source is
   * `{ type: "level-chart" }`. So `value` is always the sum of `grants`.
   */
  grants: GrantLine[];
  /** Situational grants that would affect this total; never counted (GR-4). */
  situational: GrantLine[];
}

/** An extra die (GR-11). One whose source is the level chart is the class bonus's dice (GR-7). */
export interface ExtraDie {
  die: string;
  source: SourceRef;
  condition?: string;
}

/** One extra damage grant in a character's damage (GR-13). */
export interface DamageLine {
  amount: number;
  /** e.g. "fire"; absent for plain damage. */
  damageType?: string;
  source: SourceRef;
  condition?: string;
}

/** A skill's extra damage given as text (GR-1), listed with the situational damage (GR-13). */
export type TextDamageLine = Omit<DamageLine, "amount"> & { amountText: string };

export type ClassBonusName = "Combat Bonus" | "Arcane Bonus" | "Stealth Bonus";

export interface Totals {
  /** `dice` where the chart gives them: rolled with the combat dice, while `value` counts in CM (GR-7, GR-8). */
  classBonus: { name: ClassBonusName; value: number; dice?: string };
  cm: Total;
  mitigation: Total;
  hearts: Total;
  dice: { base: string; extra: ExtraDie[]; situational: ExtraDie[] };
  permissions: { permission: Permission; sources: SourceRef[] }[];
  /**
   * GR-13: the base of 1 heart plus every extra damage grant that counts; situational ones apart,
   * and those given as text (GR-1) apart again, as they have no number.
   */
  damage: {
    base: number;
    value: number;
    grants: DamageLine[];
    situational: DamageLine[];
    situationalText: TextDamageLine[];
  };
  /** GR-6: resistances, immunities and CR bonuses that apply now. */
  effects: { effect: Effect; text: string; source: SourceRef; condition?: string }[];
}

// ---------------------------------------------------------------- slots and equipping (9)

export interface Occupant {
  entryId: Id;
  name: string;
}

export interface SlotView {
  /** e.g. "Back 2". */
  label: string;
  /** Where an extra slot comes from (EQ-5); absent for the standard one. */
  source?: SourceRef;
  occupant?: Occupant;
}

export interface SlotKindState {
  kind: Id;
  name: string;
  allowed: number;
  equipped: number;
  slots: SlotView[];
}

export interface ArcaneState {
  allowed: number;
  used: number;
  starting: number;
  fromLevels: number;
  grants: GrantLine[];
  occupants: Occupant[];
}

export interface RarityState {
  rarity: Id;
  name: string;
  /** null means no limit. */
  allowed: number | null;
  /** How many count toward it: equipped, or active items that aren't arcane (EQ-10, IN-17). */
  equipped: number;
  /** What counts toward it. */
  occupants: Occupant[];
}

export interface SlotState {
  kinds: SlotKindState[];
  arcane: ArcaneState;
  rarities: RarityState[];
}

export type BlockReason =
  | "wrong-slot"
  | "slot-full"
  | "hands-not-free"
  | "two-shields"
  | "not-arcane"
  | "arcane-full"
  | "rarity-limit"
  | "rarity-level"
  | "over-limit"
  | "cannot-equip"
  | "already-equipped";

export interface Block {
  reason: BlockReason;
  /** The slot kind, "arcane", or the rarity ID it's about. */
  about: Id;
  /** What's already there, where that's the problem. */
  occupants: Occupant[];
  message: string;
}

/** EQ-9: a permission the character lacks for what it equips; the message names it, e.g. "Needs Weapon Use". */
export interface EquipWarning {
  permission: Permission;
  message: string;
}

/** EQ-9: an equipped entry's mark, worked out each time, while the character lacks a permission it needs. */
export interface PermissionMark extends EquipWarning {
  entryId: Id;
}

export interface EquipCheck {
  outcome: "allowed" | "blocked";
  block?: Block;
  warnings: EquipWarning[];
}

export const LOSS_REASONS = [
  "traded",
  "given-away",
  "unequipped",
  "deleted",
  "title-moved",
  "title-removed",
  "grant-removed",
  "level-lowered",
  "class-corrected",
  "replaced",
] as const;
export type LossReason = (typeof LOSS_REASONS)[number];

/** What changed, so an alert can name the grant that was lost (EQ-8). */
export interface SheetChange {
  before: CharacterSheet;
  reason: LossReason;
}

export interface OverLimitAlert {
  scope: { type: "slot-kind"; id: Id } | { type: "arcane" } | { type: "rarity"; id: Id };
  equipped: number;
  allowed: number;
  lost?: { source: SourceRef; reason: LossReason };
  message: string;
}

// ---------------------------------------------------------------- skills (6)

export interface SkillOption {
  skillId: Id;
  name: string;
  tree: Id;
  /** How many times the character already has it. */
  taken: number;
}

export interface SkillPicker {
  available: SkillOption[];
  others: SkillOption[];
}

export type SkillWarningReason = "missing-prerequisite" | "other-class" | "below-entry-level" | "already-taken";

export interface SkillWarning {
  reason: SkillWarningReason;
  /** Skills named by the warning: the missing prerequisites, or the skill itself. */
  skillIds: Id[];
  message: string;
}

/** SK-6: a level where the chart gives a skill but none was recorded. */
export interface MissingSkillLevel {
  level: number;
  message: string;
}

/** SK-9: a skill the character holds that the list has replaced, e.g. "Hex and Curse were merged into Malediction". */
export interface ReplacementNotice {
  entryId: Id;
  skillId: Id;
  replacedBy: Id[];
  message: string;
}

/** SK-9: what replaced a skill in the list, and the notice naming the change. */
export type Replacement = Pick<ReplacementNotice, "replacedBy" | "message">;
