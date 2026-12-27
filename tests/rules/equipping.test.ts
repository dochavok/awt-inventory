// Equipping (section 9: EQ-1 to EQ-11), in the rules core. The scenarios in
// tests/scenarios/equipping.yaml, plus checks of the whole paper doll (EQ-5),
// that slot kinds and rarities come from the reference data (TF-3), and the
// "Needs …" marks on equipped entries while a permission is missing (EQ-9), and
// what a title change says about the characters it left with an alert (EQ-8).

import { expect } from "vitest";
import { checkEquip, newAlertsNotice, permissionMarks, slotState } from "../../src/rules";
import type { CharacterSheet, Entry } from "../../src/rules/types";
import { fixtureSheet, testReferenceData } from "../support/fixtures";
import { rule } from "../support/rule";
import { runScenarios } from "../support/scenarios";

runScenarios("equipping.yaml");

// ---------------------------------------------------------------- the marks (EQ-9)

/** Each mark on the sheet as [entry ID, permission, message], sorted, so a mark is tied to its entry. */
const marksOf = (sheet: CharacterSheet) =>
  permissionMarks(sheet, testReferenceData())
    .map((m) => [m.entryId, m.permission, m.message])
    .sort();

/** Adds an entry to the sheet, equipped in `slot` if one is given. */
type NewEntry = { id: string; category: Entry["category"] } & Record<string, unknown>;

const BOW: NewEntry = { id: "x-bow", category: "weapons", name: "Hunting Bow", hands: 2, range: "ranged" };
const DAGGER: NewEntry = { id: "x-dagger", category: "weapons", name: "Iron Dagger", hands: 1, range: "melee" };

function withEntry(sheet: CharacterSheet, entry: NewEntry, slot?: string) {
  sheet.entries.push({ characterId: sheet.character.id, quantity: 1, ...entry } as Entry);
  if (slot !== undefined) sheet.equipped.push({ entryId: entry.id, slot });
}

rule(
  { req: ["EQ-9", "SK-7"], m: "M5" },
  "Aldric's Duskfang is marked Needs Weapon Use once the skill giving it is removed, and the mark goes when it's back",
  () => {
    const sheet = fixtureSheet("aldric");
    expect(marksOf(sheet), "Aldric's marks with Blade Basics").toEqual([]);
    const basics = sheet.entries.find((e) => e.id === "aldric-sk-basics")!;
    sheet.entries = sheet.entries.filter((e) => e !== basics);
    expect(marksOf(sheet), "Aldric's marks without Blade Basics").toEqual([
      ["aldric-sword", "weapon-use", "Needs Weapon Use"],
    ]);
    sheet.entries.push(basics);
    expect(marksOf(sheet), "Aldric's marks with Blade Basics back").toEqual([]);
  },
);

rule(
  { req: ["EQ-9", "GR-1", "GR-2"], m: "M5" },
  "a manual Weapon Use grant clears Brin's mark on Thornneedle, and removing it brings the mark back",
  () => {
    const sheet = fixtureSheet("brin");
    expect(marksOf(sheet), "Brin's marks without Weapon Use").toEqual([
      ["brin-dagger", "weapon-use", "Needs Weapon Use"],
    ]);
    sheet.manualGrants.push({
      id: "m-x-weapons",
      reason: "DM ruling, made-up faire",
      grants: [{ id: "g-x-weapons", kind: "permission", permission: "weapon-use" }],
    });
    expect(marksOf(sheet), "Brin's marks with the manual grant").toEqual([]);
    sheet.manualGrants = [];
    expect(marksOf(sheet), "Brin's marks once the grant is removed").toEqual([
      ["brin-dagger", "weapon-use", "Needs Weapon Use"],
    ]);
  },
);

rule(
  { req: ["EQ-9", "GR-1", "TI-5"], m: "M5" },
  "a title's Weapon Use grant clears Brin's mark and the warning for a second weapon",
  () => {
    const sheet = fixtureSheet("brin");
    sheet.titles.push({
      id: "t-x-blades",
      name: "Made-up Blade Oath",
      scope: { level: "character", characterId: sheet.character.id },
      grants: [{ id: "g-x-oath", kind: "permission", permission: "weapon-use" }],
    });
    withEntry(sheet, { id: "x-club", category: "weapons", name: "Oak Club", hands: 2, range: "melee" });
    sheet.equipped = [];
    expect(marksOf(sheet), "Brin's marks with nothing equipped").toEqual([]);
    expect(
      checkEquip(sheet, testReferenceData(), "x-club", "both-hands").warnings,
      "warnings equipping Oak Club on Brin, with the title",
    ).toEqual([]);
    sheet.equipped.push({ entryId: "brin-dagger", slot: "main-hand" });
    expect(marksOf(sheet), "Brin's marks with Thornneedle equipped and the title").toEqual([]);
  },
);

rule(
  { req: ["EQ-9", "GR-4"], m: "M5" },
  "a situational Weapon Use grant doesn't count, so Brin's Thornneedle stays marked",
  () => {
    const sheet = fixtureSheet("brin");
    sheet.manualGrants.push({
      id: "m-x-weapons",
      reason: "DM ruling, made-up faire",
      grants: [{ id: "g-x-weapons", kind: "permission", permission: "weapon-use", condition: "vs undead" }],
    });
    expect(marksOf(sheet), "Brin's marks with a situational Weapon Use").toEqual([
      ["brin-dagger", "weapon-use", "Needs Weapon Use"],
    ]);
  },
);

rule(
  { req: ["EQ-9"], m: "M5" },
  "a bow on Isolde is marked with both Needs Weapon Use and Needs Ranged Weapon Use, her armor with Needs Armor Use, her orb with nothing",
  () => {
    const sheet = fixtureSheet("isolde");
    withEntry(sheet, BOW, "both-hands");
    withEntry(sheet, { id: "x-cap", category: "armor", name: "Felt Cap", slotKind: "head" }, "head");
    expect(marksOf(sheet), "Isolde's marks").toEqual([
      ["x-bow", "ranged-weapon-use", "Needs Ranged Weapon Use"],
      ["x-bow", "weapon-use", "Needs Weapon Use"],
      ["x-cap", "armor-use", "Needs Armor Use"],
    ]);
  },
);

rule({ req: ["EQ-9"], m: "M5" }, "an unequipped weapon on Isolde carries no mark", () => {
  const sheet = fixtureSheet("isolde");
  withEntry(sheet, BOW);
  expect(marksOf(sheet), "Isolde's marks, the bow unequipped").toEqual([]);
});

rule(
  { req: ["EQ-9", "GR-3"], m: "M5" },
  "a weapon whose own grant gives Weapon Use is neither warned about nor marked once equipped on Brin",
  () => {
    const sheet = fixtureSheet("brin");
    sheet.equipped = [];
    withEntry(sheet, {
      id: "x-blade",
      category: "weapons",
      name: "Teaching Blade",
      hands: 1,
      range: "melee",
      grants: [{ id: "g-x-teach", kind: "permission", permission: "weapon-use" }],
    });
    expect(
      checkEquip(sheet, testReferenceData(), "x-blade", "main-hand").warnings,
      "warnings equipping Teaching Blade on Brin",
    ).toEqual([]);
    sheet.equipped.push({ entryId: "x-blade", slot: "main-hand" });
    expect(marksOf(sheet), "Brin's marks with Teaching Blade equipped").toEqual([]);
  },
);

rule(
  { req: ["EQ-9"], m: "M5" },
  "without Dual Wielding, Aldric's dagger in the Off hand is marked Needs Dual Wielding, and Duskfang in the Main hand isn't",
  () => {
    const sheet = fixtureSheet("aldric");
    withEntry(sheet, DAGGER, "off-hand");
    expect(marksOf(sheet), "Aldric's marks with Duskfang and the dagger").toEqual([
      ["x-dagger", "dual-wielding", "Needs Dual Wielding"],
    ]);
  },
);

rule(
  { req: ["EQ-9"], m: "M5" },
  "a weapon and a shield aren't dual wielding: Aldric's shield gets no Dual Wielding mark",
  () => {
    const sheet = fixtureSheet("aldric");
    withEntry(sheet, { id: "x-shield", category: "armor", name: "Oak Shield", slotKind: "off-hand" }, "off-hand");
    expect(marksOf(sheet), "Aldric's marks with Duskfang and a shield").toEqual([]);
  },
);

rule(
  { req: ["EQ-9"], m: "M5" },
  "a lone weapon in the Off hand needs Dual Wielding: Aldric's dagger is warned and marked, and Duskfang in the Main hand adds no warning",
  () => {
    const sheet = fixtureSheet("aldric");
    sheet.equipped = sheet.equipped.filter((q) => q.entryId !== "aldric-sword");
    withEntry(sheet, DAGGER);
    const dagger = checkEquip(sheet, testReferenceData(), "x-dagger", "off-hand");
    expect(
      [dagger.outcome, dagger.warnings.map((w) => [w.permission, w.message])],
      "equipping the dagger in Aldric's Off hand, the Main hand empty",
    ).toEqual(["allowed", [["dual-wielding", "Needs Dual Wielding"]]]);
    sheet.equipped.push({ entryId: "x-dagger", slot: "off-hand" });
    expect(marksOf(sheet), "Aldric's marks with only the dagger").toEqual([
      ["x-dagger", "dual-wielding", "Needs Dual Wielding"],
    ]);
    const sword = checkEquip(sheet, testReferenceData(), "aldric-sword", "main-hand");
    expect([sword.outcome, sword.warnings], "equipping Duskfang in Aldric's Main hand").toEqual(["allowed", []]);
  },
);

rule(
  { req: ["EQ-9", "EQ-1"], m: "M5" },
  "weapons in two Main hands need no Dual Wielding: Aldric's dagger in his second Main hand is neither warned about nor marked",
  () => {
    const sheet = fixtureSheet("aldric");
    sheet.manualGrants.push({
      id: "m-x-hand",
      reason: "DM ruling, made-up third arm",
      grants: [{ id: "g-x-hand", kind: "slots", slotKind: "main-hand", amount: 1 }],
    });
    withEntry(sheet, DAGGER);
    const check = checkEquip(sheet, testReferenceData(), "x-dagger", "main-hand");
    expect(
      [check.outcome, check.warnings],
      "equipping the dagger in Aldric's second Main hand, Duskfang in the first",
    ).toEqual(["allowed", []]);
    sheet.equipped.push({ entryId: "x-dagger", slot: "main-hand" });
    expect(marksOf(sheet), "Aldric's marks with Duskfang and the dagger in two Main hands").toEqual([]);
  },
);

rule(
  { req: ["EQ-9"], m: "M5" },
  "a weapon in the Off hand without either permission warns both, in order: Brin's new dagger warns Needs Weapon Use, then Needs Dual Wielding",
  () => {
    const sheet = fixtureSheet("brin");
    sheet.equipped = [];
    withEntry(sheet, DAGGER);
    const check = checkEquip(sheet, testReferenceData(), "x-dagger", "off-hand");
    expect(
      [check.outcome, check.warnings.map((w) => w.message)],
      "equipping the dagger in Brin's Off hand, nothing else equipped",
    ).toEqual(["allowed", ["Needs Weapon Use", "Needs Dual Wielding"]]);
  },
);

rule(
  { req: ["EQ-9", "EQ-1"], m: "M5" },
  "a weapon in each of two Off hands marks both, and the second is warned on its own",
  () => {
    const sheet = fixtureSheet("aldric");
    sheet.manualGrants.push({
      id: "m-x-hand",
      reason: "DM ruling, made-up third arm",
      grants: [{ id: "g-x-hand", kind: "slots", slotKind: "off-hand", amount: 1 }],
    });
    withEntry(sheet, DAGGER, "off-hand");
    withEntry(sheet, { ...DAGGER, id: "x-dagger-2", name: "Bone Dagger" });
    const check = checkEquip(sheet, testReferenceData(), "x-dagger-2", "off-hand");
    expect(
      [check.outcome, check.warnings.map((w) => [w.permission, w.message])],
      "equipping Bone Dagger in Aldric's second Off hand",
    ).toEqual(["allowed", [["dual-wielding", "Needs Dual Wielding"]]]);
    sheet.equipped.push({ entryId: "x-dagger-2", slot: "off-hand" });
    expect(marksOf(sheet), "Aldric's marks with Duskfang and both daggers").toEqual([
      ["x-dagger", "dual-wielding", "Needs Dual Wielding"],
      ["x-dagger-2", "dual-wielding", "Needs Dual Wielding"],
    ]);
  },
);

rule(
  { req: ["EQ-9"], m: "M5" },
  "each warning's message names the permission: a bow on Isolde needs Weapon Use and Ranged Weapon Use",
  () => {
    const sheet = fixtureSheet("isolde");
    withEntry(sheet, BOW);
    const check = checkEquip(sheet, testReferenceData(), "x-bow", "both-hands");
    expect(
      check.warnings.map((w) => [w.permission, w.message]).sort(),
      "warnings equipping Hunting Bow on Isolde",
    ).toEqual([
      ["ranged-weapon-use", "Needs Ranged Weapon Use"],
      ["weapon-use", "Needs Weapon Use"],
    ]);
  },
);

rule(
  { req: ["EQ-9"], m: "M5" },
  "equipping warns only about the entry's own needs: Brin's cap warns Armor Use, not Thornneedle's Weapon Use",
  () => {
    const sheet = fixtureSheet("brin");
    withEntry(sheet, { id: "x-cap", category: "armor", name: "Felt Cap", slotKind: "head" });
    const check = checkEquip(sheet, testReferenceData(), "x-cap", "head");
    expect(
      check.warnings.map((w) => [w.permission, w.message]),
      "warnings equipping Felt Cap on Brin",
    ).toEqual([["armor-use", "Needs Armor Use"]]);
  },
);

rule(
  { req: ["EQ-9"], m: "M5" },
  "a blocked equip carries no permission warnings: Isolde's second helm is blocked by the first",
  () => {
    const sheet = fixtureSheet("isolde");
    withEntry(sheet, { id: "x-cap", category: "armor", name: "Felt Cap", slotKind: "head" }, "head");
    withEntry(sheet, { id: "x-hood", category: "armor", name: "Wool Hood", slotKind: "head" });
    const check = checkEquip(sheet, testReferenceData(), "x-hood", "head");
    expect([check.outcome, check.warnings], "equipping Wool Hood on Isolde").toEqual(["blocked", []]);
  },
);

rule(
  { req: ["EQ-9", "SK-7"], m: "M5" },
  "a character with every permission has no marks: Aldric with Twin Fangs, a dagger in each hand",
  () => {
    const sheet = fixtureSheet("aldric");
    withEntry(sheet, DAGGER, "off-hand");
    sheet.entries.push({
      id: "x-fangs",
      characterId: sheet.character.id,
      category: "skills",
      skillId: "twin-fangs",
      howGained: "level-up",
      levelGained: 3,
    } as Entry);
    expect(marksOf(sheet), "Aldric's marks with every permission he needs").toEqual([]);
  },
);

rule(
  { req: ["EQ-9"], q: ["Q1"], m: "M5" },
  "a two-handed weapon is never marked Needs Dual Wielding (until Q1 is answered)",
  () => {
    const sheet = fixtureSheet("aldric");
    sheet.equipped = sheet.equipped.filter((q) => q.entryId !== "aldric-sword");
    withEntry(sheet, { ...BOW, id: "x-great", name: "Greatsword", range: "melee" }, "both-hands");
    expect(marksOf(sheet), "Aldric's marks with a Greatsword in both hands").toEqual([]);
    // Without Weapon Use the Greatsword is marked, but still not for Dual Wielding.
    sheet.entries = sheet.entries.filter((e) => e.id !== "aldric-sk-basics");
    expect(marksOf(sheet), "Aldric's marks with a Greatsword, no Blade Basics").toEqual([
      ["x-great", "weapon-use", "Needs Weapon Use"],
    ]);
  },
);

rule(
  { req: ["EQ-5", "EQ-1"], m: "M4" },
  "Aldric's paper doll shows every slot kind once, with what's in it or empty",
  () => {
    const state = slotState(fixtureSheet("aldric"), testReferenceData());
    expect(
      state.kinds.map((k) => [k.kind, k.slots.map((s) => [s.label, s.occupant?.name ?? "Empty"])]),
      "Aldric's slots, in reference data order",
    ).toEqual([
      ["head", [["Head", "Hawkeye Helm"]]],
      ["chest", [["Chest", "Ironclad Plate"]]],
      ["shoulder", [["Shoulder", "Empty"]]],
      ["neck", [["Neck", "Empty"]]],
      ["back", [["Back", "Empty"]]],
      ["glove-arm", [["Glove/Arm", "Ember Gauntlets"]]],
      ["ring-right", [["Right Hand (Ring)", "Empty"]]],
      ["ring-left", [["Left Hand (Ring)", "Empty"]]],
      ["pants", [["Pants", "Empty"]]],
      ["belt", [["Belt", "Empty"]]],
      ["boot", [["Boot", "Stridewalk Boots"]]],
      ["relic", [["Relic", "Empty"]]],
      ["tail", [["Tail", "Empty"]]],
      ["main-hand", [["Main hand", "Duskfang"]]],
      ["off-hand", [["Off hand", "Empty"]]],
    ]);
  },
);

rule({ req: ["EQ-1", "TF-3"], m: "M4" }, "a slot kind added to the reference data appears on every character", () => {
  const ref = testReferenceData();
  ref.slotKinds.push({ id: "wings", name: "Wings" });
  const wings = slotState(fixtureSheet("brin"), ref).kinds.find((k) => k.kind === "wings");
  expect(wings, "Brin's Wings slot").toMatchObject({ name: "Wings", allowed: 1, equipped: 0 });
});

rule({ req: ["EQ-1", "RD-3"], m: "M4" }, "a retired slot kind still shows when something is already in it", () => {
  const sheet = fixtureSheet("aldric");
  sheet.entries.push({
    id: "x-cape",
    characterId: "aldric",
    category: "armor",
    name: "Old Cape",
    quantity: 1,
    slotKind: "cape",
  });
  sheet.equipped.push({ entryId: "x-cape", slot: "cape" });
  const cape = slotState(sheet, testReferenceData()).kinds.find((k) => k.kind === "cape");
  expect(
    cape?.slots.map((s) => s.occupant?.name),
    "what's in Aldric's retired Cape slot",
  ).toEqual(["Old Cape"]);
});

rule(
  { req: ["EQ-10", "TF-3"], m: "M5" },
  "a rarity's limit comes from the reference data: raising Legendary to 2 allows a second",
  () => {
    const ref = testReferenceData();
    ref.rarities.find((r) => r.id === "legendary")!.limit = 2;
    const sheet = fixtureSheet("aldric");
    sheet.entries.push({
      id: "x-crown",
      characterId: "aldric",
      category: "armor",
      name: "Sun Crown",
      quantity: 1,
      slotKind: "neck",
      rarity: "legendary",
    });
    expect(checkEquip(sheet, ref, "x-crown", "neck").outcome, "equipping a second Legendary with a limit of 2").toBe(
      "allowed",
    );
  },
);

rule({ req: ["EQ-1", "RD-3"], m: "M4" }, "a retired hand slot kind blocks a weapon there instead of failing", () => {
  const ref = testReferenceData();
  ref.slotKinds.find((k) => k.id === "off-hand")!.retired = true;
  const sheet = fixtureSheet("aldric");
  sheet.entries.push({
    id: "x-dagger",
    characterId: "aldric",
    category: "weapons",
    name: "Iron Dagger",
    quantity: 1,
    hands: 1,
    range: "melee",
  });
  const result = checkEquip(sheet, ref, "x-dagger", "off-hand");
  expect(
    [result.outcome, result.block?.reason, result.block?.about],
    "equipping a dagger in a retired Off hand",
  ).toEqual(["blocked", "wrong-slot", "off-hand"]);
  expect(result.block?.message, "the block names the dagger").toContain("Iron Dagger");
  expect(result.block?.message, "the block names the Off hand").toContain("Off hand");
});

rule(
  { req: ["EQ-1", "GR-1"], m: "M4" },
  "a slot grant below 1 in bad data adds no slot and doesn't break Aldric's paper doll",
  () => {
    const sheet = fixtureSheet("aldric");
    sheet.manualGrants.push({
      id: "m-bad",
      reason: "Bad data",
      grants: [{ id: "g-bad", kind: "slots", slotKind: "back", amount: -1 }],
    });
    const back = slotState(sheet, testReferenceData()).kinds.find((k) => k.kind === "back");
    expect([back?.allowed, back?.slots.length], "Aldric's Back slots allowed and shown").toEqual([1, 1]);
  },
);

rule(
  { req: ["EQ-6", "GR-1"], m: "M4" },
  "arcane slot grants that aren't a whole number of 1 or more add nothing and aren't listed",
  () => {
    const sheet = fixtureSheet("isolde");
    sheet.manualGrants.push({
      id: "m-bad",
      reason: "Bad data",
      grants: [
        { id: "g-nan", kind: "arcane-slots", amount: Number.NaN },
        { id: "g-inf", kind: "arcane-slots", amount: Number.POSITIVE_INFINITY },
        { id: "g-neg", kind: "arcane-slots", amount: -2 },
        { id: "g-half", kind: "arcane-slots", amount: 1.5 },
      ],
    });
    const { arcane } = slotState(sheet, testReferenceData());
    expect([arcane.allowed, arcane.grants.length], "Isolde's arcane slots and their grant lines").toEqual([5, 0]);
  },
);

rule({ req: ["EQ-7"], m: "M4" }, "the arcane slot count reads as used of allowed, e.g. 1 of 5 for Isolde", () => {
  const { arcane } = slotState(fixtureSheet("isolde"), testReferenceData());
  expect([arcane.used, arcane.allowed], "Isolde's arcane slots used and allowed").toEqual([1, 5]);
  expect([arcane.starting, arcane.fromLevels], "Isolde's arcane slots from her class start and her levels").toEqual([
    3, 2,
  ]);
});

rule(
  { req: ["EQ-8"], m: "M4" },
  "a title change names every character it left with an alert, and says nothing when it left none",
  () => {
    expect(newAlertsNotice([]), "no character left with an alert").toBe("");
    expect(newAlertsNotice(["Isolde"]), "one character").toBe("Isolde now has an over-limit alert.");
    expect(newAlertsNotice(["Isolde", "Wren"]), "two characters").toBe("Isolde and Wren now have over-limit alerts.");
    expect(newAlertsNotice(["Isolde", "Wren", "Brannoc"]), "three characters").toBe(
      "Isolde, Wren and Brannoc now have over-limit alerts.",
    );
  },
);
