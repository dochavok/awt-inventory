// Skills in the rules core (section 6): the picker's two lists (SK-1, SK-1a),
// the warnings when adding a skill (SK-3), the record check (SK-6), and skills
// the list has replaced (SK-9). Pure functions.

import { NotFoundError } from "../errors";
import { listNames, matchWords, searchWords } from "./words";
import type {
  Character,
  CharacterSheet,
  ClassName,
  Id,
  MissingSkillLevel,
  Prerequisite,
  ReferenceData,
  Replacement,
  ReplacementNotice,
  Skill,
  SkillOption,
  SkillPicker,
  SkillPlacement,
  SkillTree,
  SkillWarning,
} from "./types";

const PLURAL: Record<ClassName, string> = { Warrior: "Warriors", Mage: "Mages", Rogue: "Rogues" };

/** How many times the character has each skill, by skill ID. */
function takenCounts(sheet: CharacterSheet): Map<Id, number> {
  const counts = new Map<Id, number>();
  for (const entry of sheet.entries) {
    if (entry.category === "skills") counts.set(entry.skillId, (counts.get(entry.skillId) ?? 0) + 1);
  }
  return counts;
}

/** The part of a prerequisite the character hasn't met, or null if it's met. */
function unmet(p: Prerequisite, has: (id: Id) => boolean): Prerequisite | null {
  if ("skill" in p) return has(p.skill) ? null : p;
  if ("any" in p) return p.any.some((q) => unmet(q, has) === null) ? null : p;
  const missing = p.all.map((q) => unmet(q, has)).filter((q): q is Prerequisite => q !== null);
  if (missing.length === 0) return null;
  return missing.length === 1 ? missing[0]! : { all: missing };
}

/** Every skill a prerequisite names. */
export function prerequisiteSkillIds(p: Prerequisite): Id[] {
  if ("skill" in p) return [p.skill];
  return ("all" in p ? p.all : p.any).flatMap(prerequisiteSkillIds);
}

/** e.g. "Stoneskin, and Thick Hide or Broad Shoulders". */
function describe(p: Prerequisite, name: (id: Id) => string): string {
  if ("skill" in p) return name(p.skill);
  if ("any" in p) return p.any.map((q) => describe(q, name)).join(" or ");
  const parts = p.all.map((q) => describe(q, name));
  return parts.join(p.all.some((q) => !("skill" in q)) ? ", and " : " and ");
}

interface Context {
  ref: ReferenceData;
  sheet: CharacterSheet;
  taken: Map<Id, number>;
  trees: Map<Id, SkillTree>;
  skills: Map<Id, Skill>;
}

function context(sheet: CharacterSheet, ref: ReferenceData): Context {
  return {
    ref,
    sheet,
    taken: takenCounts(sheet),
    trees: new Map(ref.trees.map((t) => [t.id, t])),
    skills: new Map(ref.skills.map((s) => [s.id, s])),
  };
}

/** A skill's place in each of its trees (RD-1): its `trees`, or its one `tree`. */
export function placements(skill: Skill): SkillPlacement[] {
  if (skill.trees) return skill.trees;
  if (skill.tree === undefined) return [];
  const one: SkillPlacement = { tree: skill.tree };
  if (skill.starting !== undefined) one.starting = skill.starting;
  if (skill.prerequisites !== undefined) one.prerequisites = skill.prerequisites;
  return [one];
}

function treeOf(c: Context, placement: SkillPlacement): SkillTree {
  const tree = c.trees.get(placement.tree);
  if (!tree) throw new NotFoundError("skill tree", placement.tree);
  return tree;
}

/**
 * The placements that count, in the order SK-3 prefers them: those in trees
 * open to the character's class first, then the skill list's order. A retired
 * tree's placement counts only if every tree is retired (RD-3).
 */
function ranked(c: Context, skill: Skill): { placement: SkillPlacement; tree: SkillTree; own: boolean }[] {
  const all = placements(skill).map((placement) => {
    const tree = treeOf(c, placement);
    return { placement, tree, own: tree.classes.includes(c.sheet.character.className) };
  });
  const live = all.filter((p) => !p.tree.retired);
  const list = live.length > 0 ? live : all;
  return [...list.filter((p) => p.own), ...list.filter((p) => !p.own)];
}

/** RD-3: a skill that's retired, or whose trees all are, isn't newly offered or added. */
export function retiredSkill(skill: Skill, tree: (id: Id) => Pick<SkillTree, "retired"> | undefined): boolean {
  return skill.retired === true || placements(skill).every((p) => tree(p.tree)?.retired);
}

function warningsFor(c: Context, skill: Skill, placement: SkillPlacement, tree: SkillTree): SkillWarning[] {
  const { character } = c.sheet;
  const warnings: SkillWarning[] = [];
  const missing = placement.prerequisites && unmet(placement.prerequisites, (id) => (c.taken.get(id) ?? 0) > 0);
  if (missing) {
    warnings.push({
      reason: "missing-prerequisite",
      skillIds: prerequisiteSkillIds(missing),
      message: `${skill.name} needs ${describe(missing, (id) => c.skills.get(id)?.name ?? id)}.`,
    });
  }
  if (!tree.classes.includes(character.className)) {
    warnings.push({
      reason: "other-class",
      skillIds: [skill.id],
      message: `${skill.name} is from the ${tree.name} tree, which isn't open to ${PLURAL[character.className]}.`,
    });
  }
  if (tree.entryLevel !== undefined && character.level < tree.entryLevel) {
    warnings.push({
      reason: "below-entry-level",
      skillIds: [skill.id],
      message: `The ${tree.name} tree starts at level ${tree.entryLevel}; ${character.name} is level ${character.level}.`,
    });
  }
  const max = skill.maxTimes ?? 1;
  const taken = c.taken.get(skill.id) ?? 0;
  if (taken >= max) {
    warnings.push({
      reason: "already-taken",
      skillIds: [skill.id],
      message:
        max === 1
          ? `${character.name} already has ${skill.name}, which can be taken only once.`
          : `${character.name} already has ${skill.name} ${taken} times, its limit.`,
    });
  }
  return warnings;
}

interface Judged {
  /** The tree named: one with no warnings, else the own tree the skill starts, else the one with the fewest. */
  tree: Id;
  available: boolean;
  warnings: SkillWarning[];
}

/**
 * SK-1a, SK-3: a skill is available if any of its trees allows it (one the
 * class and level allow, prerequisites met, not taken as often as allowed, or
 * a starting skill of the character's own tree). Its warnings are the tree's
 * with the fewest, ties going to the first in `ranked` order. The tree named is
 * one with no warnings if there is one; else the own tree it starts, if any
 * (its warnings may then be another tree's, the fewest); else the fewest's.
 */
function judge(c: Context, skill: Skill, trees = ranked(c, skill)): Judged {
  const notTaken = (c.taken.get(skill.id) ?? 0) === 0;
  let starts: Id | undefined;
  let fewest: { tree: Id; warnings: SkillWarning[] } | undefined;
  for (const { placement, tree, own } of trees) {
    const warnings = warningsFor(c, skill, placement, tree);
    if (starts === undefined && placement.starting && own && notTaken) starts = tree.id;
    if (!fewest || warnings.length < fewest.warnings.length) fewest = { tree: tree.id, warnings };
    if (warnings.length === 0) break; // nothing can do better
  }
  // Only bad data has a skill in no tree (the schema refuses it).
  if (!fewest) throw new NotFoundError("skill tree", `for ${skill.id}`);
  const clean = fewest.warnings.length === 0 ? fewest.tree : undefined;
  const allows = clean ?? starts;
  return { tree: allows ?? fewest.tree, available: allows !== undefined, warnings: fewest.warnings };
}

/**
 * The skill picker's two lists (SK-1, SK-1a). `query` searches by name as
 * search does (SE-1); in each list, names where every word typed starts a word
 * come first, then the rest, each by name.
 */
export function skillPicker(
  sheet: CharacterSheet,
  ref: ReferenceData,
  options: { allTrees: boolean; query?: string },
): SkillPicker {
  const c = context(sheet, ref);
  const query = options.query?.trim() ?? "";
  const typed = searchWords(query);
  const picker: SkillPicker = { available: [], others: [] };
  // Typed text with no words in it (only punctuation) matches nothing, as in search.
  if (query !== "" && typed.length === 0) return picker;
  const offered = ref.skills
    .flatMap((skill) => {
      // With nothing typed, every name matches as a start.
      const match = matchWords(typed, skill.name);
      return match && !retiredSkill(skill, (id) => c.trees.get(id))
        ? [{ skill, start: match === "start", trees: ranked(c, skill) }]
        : [];
    })
    .filter(({ trees }) => trees.some((p) => options.allTrees || p.own))
    .sort((a, b) => Number(b.start) - Number(a.start) || a.skill.name.localeCompare(b.skill.name));
  for (const { skill, trees } of offered) {
    const judged = judge(c, skill, trees);
    const option: SkillOption = {
      skillId: skill.id,
      name: skill.name,
      tree: judged.tree,
      taken: c.taken.get(skill.id) ?? 0,
    };
    (judged.available ? picker.available : picker.others).push(option);
  }
  return picker;
}

/** RD-3: a skill that's retired, or whose trees all are, can't be newly added. */
export function skillRetired(skill: Skill, ref: ReferenceData): boolean {
  return retiredSkill(skill, (id) => ref.trees.find((t) => t.id === id));
}

/** SK-6: levels up to the character's where the class's chart gives a skill but none has that Level gained. */
export function recordCheck(sheet: CharacterSheet, ref: ReferenceData): MissingSkillLevel[] {
  const levels = sheet.entries.flatMap((e) => (e.category === "skills" ? [e.levelGained] : []));
  return missingSkillLevels(sheet.character, levels, ref);
}

/** SK-6's record check, given only the character and the levels its skills were gained at (the Skills page). */
export function missingSkillLevels(
  { className, level }: Pick<Character, "className" | "level">,
  levelsGained: number[],
  ref: ReferenceData,
): MissingSkillLevel[] {
  const recorded = new Set(levelsGained);
  // The chart has each level once (checked when the reference data loads).
  return ref.levelChart[className].levels
    .filter((row) => row.skillGained && row.level <= level && !recorded.has(row.level))
    .map((row) => row.level)
    .sort((a, b) => a - b)
    .map((n) => ({ level: n, message: `Level ${n}: no skill recorded` }));
}

/**
 * SK-9: what replaced `skillId` in the list, and the notice naming the change: replaced by,
 * merged into (with every skill replaced by the same one card) or split into. Undefined if
 * nothing replaced it.
 */
export function replacementOf(skillId: Id, ref: ReferenceData): Replacement | undefined {
  const skill = ref.skills.find((s) => s.id === skillId);
  const replacedBy = skill?.replacedBy ?? [];
  const [only] = replacedBy;
  if (!skill || only === undefined) return undefined;
  const name = (id: Id) => skillName(id, ref);
  if (replacedBy.length > 1) {
    return { replacedBy, message: `${skill.name} was split into ${listNames(replacedBy.map(name))}` };
  }
  const merged = ref.skills.filter((s) => s.id !== skill.id && s.replacedBy?.length === 1 && s.replacedBy[0] === only);
  const message =
    merged.length > 0
      ? `${listNames([skill.name, ...merged.map((s) => s.name)])} were merged into ${name(only)}`
      : `${skill.name} was replaced by ${name(only)}`;
  return { replacedBy, message };
}

/** A skill's name in the list, or its ID if the list doesn't have it. */
export function skillName(skillId: Id, ref: ReferenceData): string {
  return ref.skills.find((s) => s.id === skillId)?.name ?? skillId;
}

/** SK-9: the character's skills that the list has replaced, by the old skill's name. */
export function replacementNotices(sheet: CharacterSheet, ref: ReferenceData): ReplacementNotice[] {
  return sheet.entries
    .flatMap((entry) => {
      if (entry.category !== "skills") return [];
      const replacement = replacementOf(entry.skillId, ref);
      return replacement ? [{ entryId: entry.id, skillId: entry.skillId, ...replacement }] : [];
    })
    .sort((a, b) => skillName(a.skillId, ref).localeCompare(skillName(b.skillId, ref)));
}

/**
 * SK-9: what accepting the replacement of `oldId` did, for the Undo bar: what it added, or
 * that it only removed the old skill, which `characterName` already has the replacement of.
 */
export function acceptedMessage(
  oldId: Id,
  replacement: Replacement,
  added: Id[],
  characterName: string,
  ref: ReferenceData,
): string {
  const name = (id: Id) => skillName(id, ref);
  return added.length > 0
    ? `${name(oldId)} replaced by ${listNames(added.map(name))}.`
    : `${name(oldId)} removed: ${characterName} already has ${listNames(replacement.replacedBy.map(name))}.`;
}

/**
 * SK-9: the skills accepting the replacement of `entryId` adds: each replacement, unless the
 * character already has it as often as it can be taken (the old skill's own entry aside).
 */
export function replacementsToAdd(sheet: CharacterSheet, ref: ReferenceData, entryId: Id): Id[] {
  const entry = sheet.entries.find((e) => e.id === entryId);
  const replacement = entry?.category === "skills" ? replacementOf(entry.skillId, ref) : undefined;
  if (!replacement) return [];
  const taken = takenCounts({ ...sheet, entries: sheet.entries.filter((e) => e.id !== entryId) });
  return replacement.replacedBy.filter((id) => {
    const max = ref.skills.find((s) => s.id === id)?.maxTimes ?? 1;
    return (taken.get(id) ?? 0) < max;
  });
}

/** The warnings for adding `skillId` to the character (SK-3). Empty when nothing is wrong. */
export function skillWarnings(sheet: CharacterSheet, ref: ReferenceData, skillId: Id): SkillWarning[] {
  const skill = ref.skills.find((s) => s.id === skillId);
  if (!skill) throw new NotFoundError("skill", skillId);
  return judge(context(sheet, ref), skill).warnings;
}
