// Equipping (section 9): the paper doll and hands, arcane slots, the check before
// equipping, over-limit alerts (EQ-1 to EQ-8), permission warnings and marks
// (EQ-9), and rarity allowances and levels (EQ-10, EQ-11). Pure functions.

import { NotFoundError } from "../errors";
import {
  countedGrants,
  entryName,
  equippedSlots,
  grantLine,
  isActive,
  isSituational,
  sourceKey,
  type SourcedGrant,
} from "./grants";
import {
  PERMISSION_NAMES,
  type ArcaneState,
  type Armor,
  type Block,
  type BlockReason,
  type CharacterSheet,
  type Entry,
  type EquipCheck,
  type Id,
  type LossReason,
  type Occupant,
  type OverLimitAlert,
  type Permission,
  type PermissionMark,
  type RarityState,
  type ReferenceData,
  type SheetChange,
  type SlotKind,
  type SlotKindState,
  type SlotState,
  type SlotTarget,
  type SourceRef,
  type Weapon,
} from "./types";
import { joinNames, listNames } from "./words";

const HANDS = ["main-hand", "off-hand"] as const;
const HAND_NAMES: Record<(typeof HANDS)[number], string> = { "main-hand": "Main hand", "off-hand": "Off hand" };

/** The slot kinds an equip target takes: both hands for a two-handed weapon, otherwise the target itself. */
function targetKinds(target: SlotTarget): SlotTarget[] {
  return target === "both-hands" ? [...HANDS] : [target];
}

/** The slot kinds a character has: the reference data's, with both hands (EQ-1), by ID. */
function slotKinds(ref: ReferenceData): Map<Id, SlotKind> {
  const kinds = new Map(ref.slotKinds.map((k) => [k.id, k]));
  for (const hand of HANDS) if (!kinds.has(hand)) kinds.set(hand, { id: hand, name: HAND_NAMES[hand] });
  return kinds;
}

function kindName(kinds: Map<Id, SlotKind>, id: SlotTarget): string {
  if (id === "both-hands") return "both hands";
  if (id === "arcane") return "an arcane slot";
  return kinds.get(id)?.name ?? id;
}

/** What a limit is on: a slot kind's ID, "arcane" for the arcane slots, or "rarity:<ID>" for a rarity. */
type LimitKey = Id | "arcane";

const rarityKey = (rarity: Id): LimitKey => `rarity:${rarity}`;

type SlotGrants = Map<LimitKey, { g: SourcedGrant; amount: number }[]>;

/**
 * The grants that raise a limit, by what they raise (a slot kind, the arcane slots or a
 * rarity's allowance), in one pass (GR-1). GR-1's grants are +n, so bad data that isn't
 * a whole number of 1 or more adds nothing.
 */
function slotGrants(counted: SourcedGrant[]): SlotGrants {
  const by: SlotGrants = new Map();
  for (const g of counted) {
    const { grant } = g;
    if (grant.kind !== "slots" && grant.kind !== "arcane-slots" && grant.kind !== "allowance") continue;
    if (isSituational(grant) || !Number.isInteger(grant.amount) || grant.amount < 1) continue;
    const scope =
      grant.kind === "slots" ? grant.slotKind : grant.kind === "allowance" ? rarityKey(grant.rarity) : "arcane";
    const list = by.get(scope);
    if (list) list.push({ g, amount: grant.amount });
    else by.set(scope, [{ g, amount: grant.amount }]);
  }
  return by;
}

/** The arcane slots the level chart gives: the class's start plus each level's (EQ-6). */
function chartArcaneSlots(sheet: CharacterSheet, ref: ReferenceData): { starting: number; fromLevels: number } {
  const chart = ref.levelChart[sheet.character.className];
  const fromLevels = chart.levels.filter((l) => l.arcaneSlot && l.level <= sheet.character.level).length;
  return { starting: chart.startingArcaneSlots, fromLevels };
}

/** Every slot kind, the arcane slots and the rarity allowances, with what's in them (EQ-1, EQ-5 to EQ-7, EQ-10). */
export function slotState(sheet: CharacterSheet, ref: ReferenceData): SlotState {
  return stateFrom(sheet, ref, countedGrants(sheet, ref));
}

/** slotState, given the character's counted grants. */
function stateFrom(sheet: CharacterSheet, ref: ReferenceData, counted: SourcedGrant[]): SlotState {
  const entries = new Map(sheet.entries.map((e) => [e.id, e]));
  const occupants = new Map<SlotTarget, Occupant[]>();
  const equippedEntries: Entry[] = [];
  for (const [entryId, slot] of equippedSlots(sheet)) {
    const entry = entries.get(entryId);
    if (!entry) continue;
    equippedEntries.push(entry);
    const occupant = { entryId, name: entryName(entry, ref) };
    for (const kind of targetKinds(slot)) {
      const list = occupants.get(kind);
      if (list) list.push(occupant);
      else occupants.set(kind, [occupant]);
    }
  }

  const bySlot = slotGrants(counted);
  const known = slotKinds(ref);
  // Retired kinds show only while something is in them; unknown ones too, so nothing equipped is hidden.
  const unknown = [...occupants.keys()]
    .filter((slot) => slot !== "arcane" && !known.has(slot))
    .map((id): SlotKind => ({ id, name: id, retired: true }));
  const kinds: SlotKindState[] = [...known.values(), ...unknown]
    .filter((k) => !k.retired || occupants.has(k.id))
    .map((k) => {
      const inIt = occupants.get(k.id) ?? [];
      const extra = (bySlot.get(k.id) ?? []).flatMap(({ g, amount }) => Array<SourceRef>(amount).fill(g.source));
      const allowed = 1 + extra.length;
      return {
        kind: k.id,
        name: k.name,
        allowed,
        equipped: inIt.length,
        slots: Array.from({ length: Math.max(allowed, inIt.length) }, (_, i) => {
          const source = i === 0 ? undefined : extra[i - 1];
          return {
            label: i === 0 ? k.name : `${k.name} ${i + 1}`,
            ...(source ? { source } : {}),
            ...(inIt[i] ? { occupant: inIt[i] } : {}),
          };
        }),
      };
    });

  const { starting, fromLevels } = chartArcaneSlots(sheet, ref);
  const arcaneGrants = (bySlot.get("arcane") ?? []).map(({ g, amount }) => grantLine(g, amount));
  const arcaneIn = occupants.get("arcane") ?? [];
  const arcane: ArcaneState = {
    allowed: starting + fromLevels + arcaneGrants.reduce((s, g) => s + g.amount, 0),
    used: arcaneIn.length,
    starting,
    fromLevels,
    grants: arcaneGrants,
    occupants: arcaneIn,
  };

  // EQ-10: what's equipped counts toward its rarity, and so does an active item that isn't arcane (IN-17).
  const counting = new Set([...equippedEntries, ...sheet.entries.filter((e) => e.category === "items" && isActive(e))]);
  const rarities: RarityState[] = ref.rarities.flatMap((r) => {
    const occupants = [...counting]
      .filter((e) => "rarity" in e && e.rarity === r.id)
      .map((e) => ({ entryId: e.id, name: entryName(e, ref) }));
    if (r.retired && occupants.length === 0) return [];
    const allowance = (bySlot.get(rarityKey(r.id)) ?? []).reduce((s, { amount }) => s + amount, 0);
    const allowed = r.limit === undefined ? null : r.limit + allowance;
    return [{ rarity: r.id, name: r.name, allowed, equipped: occupants.length, occupants }];
  });

  return { kinds, arcane, rarities };
}

/** A slot kind, the arcane slots or a limited rarity: how many are allowed, how many are used, and by what. */
interface Capacity {
  scope: OverLimitAlert["scope"];
  key: LimitKey;
  name: string;
  allowed: number;
  equipped: number;
  occupants: Occupant[];
}

/** A limited rarity's capacity (EQ-10). Unlimited ones have none. */
function rarityCapacities(state: SlotState): Capacity[] {
  return state.rarities.flatMap((r) =>
    r.allowed === null
      ? []
      : [
          {
            scope: { type: "rarity" as const, id: r.rarity },
            key: rarityKey(r.rarity),
            name: r.name,
            allowed: r.allowed,
            equipped: r.equipped,
            occupants: r.occupants,
          },
        ],
  );
}

function capacities(state: SlotState): Capacity[] {
  return [
    ...state.kinds.map((k) => ({
      scope: { type: "slot-kind" as const, id: k.kind },
      key: k.kind,
      name: k.name,
      allowed: k.allowed,
      equipped: k.equipped,
      occupants: k.slots.flatMap((s) => (s.occupant ? [s.occupant] : [])),
    })),
    {
      scope: { type: "arcane" },
      key: "arcane",
      name: "Arcane slots",
      allowed: state.arcane.allowed,
      equipped: state.arcane.used,
      occupants: state.arcane.occupants,
    },
    ...rarityCapacities(state),
  ];
}

// ---------------------------------------------------------------- checkEquip

function block(reason: BlockReason, about: Id, message: string, occupants: Occupant[] = []): EquipCheck {
  return { outcome: "blocked", block: { reason, about, occupants, message } satisfies Block, warnings: [] };
}

const NOT_EQUIPPABLE: Record<Exclude<Entry["category"], "weapons" | "armor" | "items">, string> = {
  consumables: "is a consumable and can't be equipped",
  components: "is a component and can't be equipped",
  skills: "is a skill and can't be equipped",
  allies: "is an ally: allies are made active, not equipped",
};

/**
 * Whether an entry can be in `target` at all, whatever's already there (EQ-2, EQ-3, EQ-7).
 * The store also uses it, so an entry stored as equipped where it no longer fits (two
 * phones' changes merged, NF-3) counts as unequipped.
 */
export function fitsSlot(entry: Entry, target: SlotTarget): boolean {
  switch (entry.category) {
    case "weapons":
      return entry.hands === 2 ? target === "both-hands" : (HANDS as readonly string[]).includes(target);
    case "armor":
      return target === entry.slotKind;
    case "items":
      return entry.arcane && target === "arcane";
    default:
      return false;
  }
}

/**
 * Where an entry can be equipped, in the order the app tries them: a one-handed weapon in
 * the Main hand first, then the Off hand. None for what can't be equipped (EQ-2, EQ-3, EQ-7).
 */
export function equipTargets(entry: Entry): SlotTarget[] {
  const candidates = new Set([
    ...(entry.category === "armor" ? [entry.slotKind] : []),
    ...HANDS,
    "both-hands",
    "arcane",
  ]);
  return [...candidates].filter((target) => fitsSlot(entry, target));
}

/** Where something is equipped, as the app names it: a slot kind's name, "both hands" or "an arcane slot". */
export function slotTargetName(ref: ReferenceData, target: SlotTarget): string {
  return kindName(slotKinds(ref), target);
}

/** Why this entry can't go in `target` at all (EQ-2, EQ-3, EQ-7), or null if it fits. */
function placementBlock(entry: Entry, name: string, target: SlotTarget, kinds: Map<Id, SlotKind>): EquipCheck | null {
  if (fitsSlot(entry, target)) return null;
  const where = kindName(kinds, target);
  switch (entry.category) {
    case "weapons":
      return entry.hands === 2
        ? block("wrong-slot", target, `${name} is two-handed, so it takes both hands.`)
        : block("wrong-slot", target, `${name} is one-handed: it goes in the Main hand or the Off hand.`);
    case "armor":
      return block("wrong-slot", target, `${name} fits ${kindName(kinds, entry.slotKind)}, not ${where}.`);
    case "items":
      if (entry.arcane) {
        return block("wrong-slot", target, `${name} is arcane, so it goes in an arcane slot, not ${where}.`);
      }
      return target === "arcane"
        ? block("not-arcane", target, `${name} isn't arcane, so it can't go in an arcane slot.`)
        : block("cannot-equip", target, `${name} isn't arcane, so it can't be equipped.`);
    default:
      return block("cannot-equip", target, `${name} ${NOT_EQUIPPABLE[entry.category]}.`);
  }
}

const isShield = (e: Entry) => e.category === "armor" && e.slotKind === "off-hand";

/**
 * EQ-8's count, e.g. "Back: 2 equipped, 1 allowed.", or for a rarity "Legendary: 2 equipped
 * or active, 1 allowed." (EQ-10), shared by the alert and the over-limit block.
 */
function countText({ scope, name, equipped, allowed }: Capacity): string {
  return `${name}: ${equipped} ${scope.type === "rarity" ? "equipped or active" : "equipped"}, ${allowed} allowed.`;
}

/** The over-limit block: nothing more goes in until enough is taken out (EQ-8). */
function overLimitBlock(over: Capacity): EquipCheck {
  const remedy = over.scope.type === "rarity" ? "Unequip or make inactive" : "Unequip";
  const message = `${countText(over)} ${remedy} ${over.equipped - over.allowed} to clear the alert.`;
  const about = over.scope.type === "rarity" ? over.scope.id : over.key;
  return block("over-limit", about, message, over.occupants);
}

/**
 * Why `entryId` can't count toward its rarity, equipped or made active (EQ-10, EQ-11, IN-17):
 * the character is below the rarity's minimum level, or its allowance is used up or over by
 * the others. Null if it can, or it has no rarity. The entry itself isn't counted, whether
 * the sheet has it counting already (an item being made active) or not.
 */
export function rarityBlock(sheet: CharacterSheet, ref: ReferenceData, entryId: Id): EquipCheck | null {
  return rarityCheck(sheet, ref, entryId, () => slotState(sheet, ref));
}

/** rarityBlock, given a way to the sheet's slot state, worked out only for a rarity with a limit. */
function rarityCheck(sheet: CharacterSheet, ref: ReferenceData, entryId: Id, state: () => SlotState) {
  const entry = sheet.entries.find((e) => e.id === entryId);
  if (!entry) throw new NotFoundError("entry", entryId);
  const rarity = "rarity" in entry ? ref.rarities.find((r) => r.id === entry.rarity) : undefined;
  if (!rarity) return null;
  const { name: character, level } = sheet.character;
  if (rarity.minLevel !== undefined && level < rarity.minLevel) {
    return block(
      "rarity-level",
      rarity.id,
      `${rarity.name} items need level ${rarity.minLevel}, and ${character} is level ${level}.`,
    );
  }
  if (rarity.limit === undefined) return null;
  const counted = rarityCapacities(state()).find((c) => c.key === rarityKey(rarity.id));
  if (!counted) return null;
  // By name, so the message reads the same whatever order the entries come in.
  const occupants = counted.occupants.filter((o) => o.entryId !== entryId).sort((a, b) => a.name.localeCompare(b.name));
  const limit = { ...counted, equipped: occupants.length, occupants };
  if (limit.equipped < limit.allowed) return null;
  if (limit.equipped > limit.allowed) return overLimitBlock(limit);
  const held =
    occupants.length === 0
      ? ""
      : `, and ${listNames(occupants.map((o) => o.name))} ${occupants.length === 1 ? "is" : "are"}`;
  return block(
    "rarity-limit",
    rarity.id,
    `${rarity.name} allows ${limit.allowed} equipped or active at once${held}.`,
    occupants,
  );
}

/** Whether `entryId` may be equipped in `target`: blocked, or allowed with any warnings (EQ-2 to EQ-8). */
export function checkEquip(sheet: CharacterSheet, ref: ReferenceData, entryId: Id, target: SlotTarget): EquipCheck {
  const entry = sheet.entries.find((e) => e.id === entryId);
  if (!entry) throw new NotFoundError("entry", entryId);
  const name = entryName(entry, ref);
  const kinds = slotKinds(ref);

  const slots = equippedSlots(sheet);
  const current = slots.get(entryId);
  if (current !== undefined) {
    const there =
      current === "arcane" || current === "both-hands" ? kindName(kinds, current) : `the ${kindName(kinds, current)}`;
    return block(
      "already-equipped",
      targetKinds(current)[0]!,
      `${name} is already equipped in ${there}. Unequip it first.`,
    );
  }

  const misplaced = placementBlock(entry, name, target, kinds);
  if (misplaced) return misplaced;
  // RD-3: a retired slot kind (or one the reference data doesn't have) takes nothing new.
  const gone = targetKinds(target).find((k) => {
    const kind = kinds.get(k);
    return k !== "arcane" && (!kind || kind.retired === true);
  });
  if (gone) {
    const slot = kindName(kinds, gone);
    return block("wrong-slot", gone, `The ${slot} slot is no longer used, so ${name} can't be equipped there.`);
  }

  if (isShield(entry)) {
    // EQ-3: until Q2 is answered, a character can't hold two shields.
    const held = sheet.entries
      .filter((e) => slots.has(e.id) && isShield(e))
      .map((e) => ({ entryId: e.id, name: entryName(e, ref) }));
    if (held.length > 0) {
      const names = listNames(held.map((o) => o.name));
      return block(
        "two-shields",
        "off-hand",
        `${names} is already held, and a character can't hold two shields.`,
        held,
      );
    }
  }

  // EQ-10, EQ-11: the item itself can't be held, whichever slot it goes in.
  let state: SlotState | undefined;
  const stateNow = () => (state ??= slotState(sheet, ref));
  const rarity = rarityCheck(sheet, ref, entryId, stateNow);
  if (rarity) return rarity;

  const all = capacities(stateNow());
  // Every target kind is shown here: the check above blocked the retired and unknown ones.
  const needed = targetKinds(target).flatMap((key) => all.filter((c) => c.key === key));
  const over = needed.find((c) => c.equipped > c.allowed);
  if (over) return overLimitBlock(over);

  const full = needed.filter((c) => c.equipped >= c.allowed);
  if (full.length === 0) return { outcome: "allowed", warnings: newMarks(sheet, ref, entryId, target) };
  const first = full[0]!;
  const inThem = [...new Map(full.flatMap((c) => c.occupants).map((o) => [o.entryId, o])).values()];
  const names = listNames(inThem.map((o) => o.name));
  const verb = inThem.length === 1 ? "is" : "are";
  if (first.key === "arcane") {
    return block("arcane-full", "arcane", `Arcane slots are full: ${first.equipped} of ${first.allowed} used.`, inThem);
  }
  if (target === "both-hands") {
    const hands = listNames(full.map((c) => `the ${c.name}`));
    return block("hands-not-free", first.key, `${name} needs both hands free: ${names} ${verb} in ${hands}.`, inThem);
  }
  return block("slot-full", first.key, `${first.name} is full: ${names} ${verb} in it.`, inThem);
}

// ---------------------------------------------------------------- permissions (EQ-9)

/**
 * The permissions an entry equipped in `slot` needs (EQ-9): Weapon Use for a weapon, Ranged
 * Weapon Use too for a ranged one, Armor Use for armor or a shield, and Dual Wielding for a
 * weapon in an Off hand, the permission to hold one there. Weapons in more than one Main
 * hand need nothing more, and a two-handed weapon needs no Dual Wielding until Q1 is answered.
 */
function permissionsNeeded(entry: Entry, slot: SlotTarget): Permission[] {
  if (!canNeedPermission(entry)) return [];
  if (entry.category === "armor") return ["armor-use"];
  const needs: Permission[] = ["weapon-use"];
  if (entry.range === "ranged") needs.push("ranged-weapon-use");
  // Only a one-handed weapon goes in one hand; a two-handed one is in both hands (EQ-3).
  if (slot === "off-hand") needs.push("dual-wielding");
  return needs;
}

/** Only weapons and armor (shields included) can need a permission (EQ-9). */
export function canNeedPermission(entry: Entry): entry is Weapon | Armor {
  return entry.category === "weapons" || entry.category === "armor";
}

/** The marks on one equipped entry (EQ-9). */
export function marksOn(marks: PermissionMark[], entryId: Id | undefined): PermissionMark[] {
  return marks.filter((m) => m.entryId === entryId);
}

/**
 * EQ-9: each permission an equipped entry needs and the character lacks, as "Needs Weapon Use".
 * Worked out from the sheet each time, so a permission lost later (a skill, grant or title
 * gone) shows, and one that comes back clears it. Permissions come from the skills (SK-7)
 * and the permission grants that count and aren't situational (GR-1, GR-4).
 */
export function permissionMarks(sheet: CharacterSheet, ref: ReferenceData): PermissionMark[] {
  const held = new Set<Permission>();
  for (const { grant } of countedGrants(sheet, ref)) {
    if (grant.kind === "permission" && !isSituational(grant)) held.add(grant.permission);
  }
  const entries = new Map(sheet.entries.map((e) => [e.id, e]));
  return [...equippedSlots(sheet)].flatMap(([entryId, slot]) => {
    const entry = entries.get(entryId);
    if (!entry) return [];
    return permissionsNeeded(entry, slot)
      .filter((p) => !held.has(p))
      .map((permission) => ({ entryId, permission, message: `Needs ${PERMISSION_NAMES[permission]}` }));
  });
}

/**
 * The warnings for equipping `entryId` in `target` (EQ-9): the marks it would have once
 * equipped, with its own grants counted. Equipping only adds grants, and an entry's needs
 * depend only on it and its own slot, so it never marks another entry. If they ever depend
 * on what else is equipped (Q1), compare every entry's marks before and after instead.
 */
function newMarks(sheet: CharacterSheet, ref: ReferenceData, entryId: Id, target: SlotTarget): EquipCheck["warnings"] {
  const after = permissionMarks({ ...sheet, equipped: [...sheet.equipped, { entryId, slot: target }] }, ref);
  return marksOn(after, entryId).map(({ permission, message }) => ({ permission, message }));
}

// ---------------------------------------------------------------- over-limit alerts (EQ-8)

/** What each source adds to a limit: a slot kind's, the arcane slots' (the level chart included) or a rarity's. */
function allowanceBySource(sheet: CharacterSheet, ref: ReferenceData, bySlot: SlotGrants, scope: LimitKey) {
  const by = new Map<string, { source: SourceRef; amount: number }>();
  const add = (source: SourceRef, amount: number) => {
    const key = sourceKey(source);
    by.set(key, { source, amount: (by.get(key)?.amount ?? 0) + amount });
  };
  if (scope === "arcane") {
    const { starting, fromLevels } = chartArcaneSlots(sheet, ref);
    add({ type: "level-chart" }, starting + fromLevels);
  }
  for (const { g, amount } of bySlot.get(scope) ?? []) add(g.source, amount);
  return by;
}

/**
 * EQ-8: what a title change adds to its message about the characters it left with an alert, as
 * parts, so a screen can make each name a link: "A and B now have over-limit alerts."
 * Nothing when it left none.
 */
export function newAlertsParts<T>(characters: T[]): (T | string)[] {
  if (characters.length === 0) return [];
  const end = characters.length === 1 ? " now has an over-limit alert." : " now have over-limit alerts.";
  return [...joinNames(characters), end];
}

/** EQ-8: the same, as text. */
export function newAlertsNotice(names: string[]): string {
  return newAlertsParts(names).join("");
}

const LOSS_VERBS: Record<LossReason, string> = {
  traded: "traded",
  "given-away": "gave away",
  unequipped: "unequipped",
  deleted: "deleted",
  "title-moved": "moved to another character",
  "title-removed": "removed",
  "grant-removed": "removed",
  "level-lowered": "changed",
  "class-corrected": "changed",
  replaced: "replaced",
};

function cause(source: SourceRef, amount: number, reason: LossReason, scope: OverLimitAlert["scope"]): string {
  if (source.type === "level-chart") {
    const what = reason === "class-corrected" ? "class was corrected" : "level was lowered";
    return ` The ${what}, so the level chart gives fewer arcane slots.`;
  }
  const plural = amount === 1 ? "" : "s";
  const slots = scope.type === "rarity" ? "allowance" : `${scope.type === "arcane" ? "arcane " : ""}slot${plural}`;
  const from =
    source.type === "manual"
      ? `the manual bonus "${source.reason}"`
      : source.type === "title"
        ? `the title ${source.name}`
        : source.name;
  return ` The extra ${slots} came from ${from}, which you ${LOSS_VERBS[reason]}.`;
}

/**
 * Slot kinds, arcane slots and rarities with more equipped (or for a rarity, active) than
 * allowed (EQ-8, EQ-10). Given the `change` that led here, each alert names the grant that
 * was lost.
 */
export function overLimitAlerts(sheet: CharacterSheet, ref: ReferenceData, change?: SheetChange): OverLimitAlert[] {
  const after = countedGrants(sheet, ref);
  const over = capacities(stateFrom(sheet, ref, after)).filter((c) => c.equipped > c.allowed);
  const before = change && over.length > 0 ? slotGrants(countedGrants(change.before, ref)) : undefined;
  const afterBySlot = before ? slotGrants(after) : undefined;

  return over.map((capacity) => {
    const { scope, key, equipped, allowed } = capacity;
    const base = { scope, equipped, allowed, message: countText(capacity) };
    if (!change || !before || !afterBySlot) return base;
    const now = allowanceBySource(sheet, ref, afterBySlot, key);
    for (const [k, was] of allowanceBySource(change.before, ref, before, key)) {
      const amount = was.amount - (now.get(k)?.amount ?? 0);
      if (amount > 0) {
        return {
          ...base,
          lost: { source: was.source, reason: change.reason },
          message: base.message + cause(was.source, amount, change.reason, scope),
        };
      }
    }
    return base;
  });
}
