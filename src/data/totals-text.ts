// A character's totals as text (GR-8 to GR-11, GR-13), each with its breakdown
// by source category, and its grants, effects and slots' sources (GR-2, GR-6,
// EQ-5, EQ-7), for the printable sheet (EX-1) and the screens.
// No PDF code here, so the screens can use it without pulling in the sheet's.

import { dieSourceName, sourceName } from "../rules/totals";
import {
  PERMISSION_NAMES,
  type ArcaneState,
  type BreakdownGroup,
  type DamageLine,
  type Effect,
  type ExtraDie,
  type Grant,
  type GrantLine,
  type NewGrant,
  type ReferenceData,
  type SlotView,
  type SourceRef,
  type TextDamageLine,
  type Total,
  type Totals,
} from "../rules/types";

/** GR-8's source categories, as a total's breakdown and its grants (GR-12) name them. */
const GROUP_NAMES: Record<BreakdownGroup, string> = {
  "class-bonus": "Class bonus",
  "level-chart": "Level chart",
  armor: "Armor",
  weapons: "Weapons",
  skills: "Skills",
  ally: "Ally",
  items: "Items",
  titles: "Titles",
  other: "Other",
};

const SOURCE_PREFIX: Record<SourceRef["type"], string> = {
  entry: "",
  title: "Title: ",
  skill: "Skill: ",
  manual: "Manual bonus: ",
  "level-chart": "",
};

/**
 * Where a grant comes from, as slots say it (EQ-5): an entry by its name, otherwise what it
 * is and its name, e.g. "Title: Wanderer".
 */
export function sourceLabel(source: SourceRef): string {
  return SOURCE_PREFIX[source.type] + sourceName(source);
}

/** n hearts, e.g. "1 heart" or "4 hearts". */
export const hearts = (n: number) => `${n} ${n === 1 ? "heart" : "hearts"}`;

/**
 * Extra damage's amount and type (GR-13), e.g. "+1 heart fire" or "+2 hearts"; one given as
 * text shows it as written (GR-1), e.g. "+1d4 hearts of an element you know".
 */
export const damageText = (
  d: Pick<DamageLine, "amount" | "damageType"> | Pick<TextDamageLine, "amountText" | "damageType">,
) => `+${"amount" in d ? hearts(d.amount) : d.amountText}${d.damageType ? ` ${d.damageType}` : ""}`;

/** Where extra damage comes from, and its condition if it has one, e.g. "Title: Wanderer, vs Undead". */
const damageSource = (d: Pick<DamageLine, "source" | "condition">) =>
  [sourceLabel(d.source), ...(d.condition ? [d.condition] : [])].join(", ");

/**
 * The class bonus in CM's lines (GR-7, GR-8): only its number counts there, so with dice it says
 * where they went, e.g. "3 (its 1d4 is in the combat dice)". Its own line keeps dice plus number.
 */
function classBonusInCm(classBonus: Totals["classBonus"]): number | string {
  return classBonus.dice ? `${classBonus.value} (its ${classBonus.dice} is in the combat dice)` : classBonus.value;
}

/**
 * One grant in a total (GR-12): its source, its category and its amount, and its
 * condition if it's situational, e.g. "Wanderer's Mail · Armor · +3 · vs Undead".
 */
export function grantLineText(line: GrantLine, classBonus: Totals["classBonus"]): string {
  const isClassBonus = line.group === "class-bonus";
  const source = isClassBonus ? classBonus.name : sourceName(line.source);
  const group = GROUP_NAMES[line.group];
  const amount = isClassBonus ? `+${classBonusInCm(classBonus)}` : `+${line.amount}`;
  const parts = source === group ? [source, amount] : [source, group, amount];
  if (line.condition) parts.push(line.condition);
  return parts.join(" · ");
}

/** A situational die (GR-4, GR-11), e.g. "1d6 (Shrine blessing, vs Undead)". */
const dieLineText = (d: ExtraDie, classBonus: Totals["classBonus"]) =>
  `${d.die} (${dieSourceName(d, classBonus)}${d.condition ? `, ${d.condition}` : ""})`;

/** An extra damage with where it comes from (GR-13), e.g. "+3 hearts radiant (Manual grant: Shrine blessing, vs Undead)". */
export const damageLineText = (d: DamageLine | TextDamageLine) => `${damageText(d)} (${damageSource(d)})`;

/** GR-6's effects, as the game names them. */
export const EFFECT_NAMES: Record<Effect, string> = {
  resistance: "Resistance",
  immunity: "Immunity",
  "cr-bonus": "CR bonus",
};

/** A reference data entry's name by its ID, or the ID if the list doesn't have it. */
export const named = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? id;
const plural = (n: number, word: string) => `${word}${n === 1 ? "" : "s"}`;

/** A grant as the app lists it, e.g. "CM +2", "+1 Back slot", "Extra die 1d6 (vs Undead)". */
export function grantText(grant: Grant | NewGrant, ref: ReferenceData): string {
  let text: string;
  switch (grant.kind) {
    case "cm":
      text = `CM +${grant.amount}`;
      break;
    case "mitigation":
      text = `Mitigation +${grant.amount}`;
      break;
    case "hearts":
      text = `Max hearts +${grant.amount}`;
      break;
    case "die":
      text = `Extra die ${grant.die}`;
      break;
    case "slots":
      text = `+${grant.amount} ${named(ref.slotKinds, grant.slotKind)} ${plural(grant.amount, "slot")}`;
      break;
    case "arcane-slots":
      text = `+${grant.amount} arcane ${plural(grant.amount, "slot")}`;
      break;
    case "allowance":
      text = `+${grant.amount} ${named(ref.rarities, grant.rarity)} allowance`;
      break;
    case "permission":
      // A value the app doesn't know (an older record) shows as stored, like `named`.
      text = `Permission: ${PERMISSION_NAMES[grant.permission] ?? grant.permission}`;
      break;
    case "extra-damage":
      text = `Extra damage ${damageText(grant)}`;
      break;
    case "effect":
      text = `${EFFECT_NAMES[grant.effect] ?? grant.effect}: ${grant.text}`;
      break;
  }
  return grant.condition ? `${text} (${grant.condition})` : text;
}

/**
 * The effects that apply now (GR-6), each with where it comes from as slots say it (EQ-5),
 * e.g. "Immunity: fall damage · Moth Cape" or "CR bonus: +1 · Manual grant: DM ruling".
 */
export function effectLines(totals: Totals, ref: ReferenceData): string[] {
  return totals.effects.map(
    ({ source, ...effect }) => `${grantText({ kind: "effect", ...effect }, ref)} · ${sourceLabel(source)}`,
  );
}

/** EQ-7's count, e.g. "Arcane slots: 3 of 4 used". */
export const arcaneCount = (arcane: Pick<ArcaneState, "used" | "allowed">) =>
  `Arcane slots: ${arcane.used} of ${arcane.allowed} used`;

/** Where the arcane slots come from (EQ-6), e.g. "2 to start, 2 from the level chart, 1 from Title: Wanderer". */
export const arcaneSources = (arcane: Pick<ArcaneState, "starting" | "fromLevels" | "grants">) =>
  [
    `${arcane.starting} to start`,
    `${arcane.fromLevels} from the level chart`,
    ...arcane.grants.map((g) => `${g.amount} from ${sourceLabel(g.source)}`),
  ].join(", ");

/** An extra slot's `from` (EQ-5), e.g. "from Title: Wanderer"; none for a standard slot. */
export const slotFrom = (slot: Pick<SlotView, "source">): { from?: string } =>
  slot.source ? { from: `from ${sourceLabel(slot.source)}` } : {};

export interface TotalRow {
  label: string;
  value: number | string;
  lines: { label: string; value: number | string }[];
  /** GR-4: the situational grants (or dice) that would affect it, never added in; worded as the character's page lists them. */
  situational: string[];
}

/**
 * CM, mitigation, max hearts, combat dice and damage, each with its breakdown; the class
 * bonus's line under its own name. Damage's lines are the base, then each extra damage that
 * counts, e.g. "+1 heart fire" "from Title: Ember Mark" (GR-13), so the sheet's brackets
 * around a total's lines hold no brackets of their own. Each also has its situational lines
 * (GR-4), apart from its lines.
 */
export function totalRows(totals: Totals): {
  cm: TotalRow;
  mitigation: TotalRow;
  hearts: TotalRow;
  dice: TotalRow;
  damage: TotalRow;
} {
  const { classBonus, damage } = totals;
  const row = (label: string, total: Total): TotalRow => ({
    label,
    value: total.value,
    lines: total.lines.map((l) =>
      l.group === "class-bonus"
        ? { label: classBonus.name, value: classBonusInCm(classBonus) }
        : { label: GROUP_NAMES[l.group], value: l.value },
    ),
    situational: total.situational.map((g) => grantLineText(g, classBonus)),
  });
  const extra = totals.dice.extra.map((d) => ` + ${d.die} (${dieSourceName(d, classBonus)})`).join("");
  return {
    cm: row("CM", totals.cm),
    mitigation: row("Mitigation", totals.mitigation),
    hearts: row("Max hearts", totals.hearts),
    dice: {
      label: "Combat dice",
      value: `${totals.dice.base}${extra}`,
      lines: [],
      situational: totals.dice.situational.map((d) => dieLineText(d, classBonus)),
    },
    damage: {
      label: "Damage",
      value: hearts(damage.value),
      lines: [
        { label: "base", value: damage.base },
        ...damage.grants.map((d) => ({ label: damageText(d), value: `from ${damageSource(d)}` })),
      ],
      // GR-13: those given as text (GR-1) after the whole hearts.
      situational: [...damage.situational, ...damage.situationalText].map(damageLineText),
    },
  };
}
