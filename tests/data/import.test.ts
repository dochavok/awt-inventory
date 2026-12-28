// Import (IM-1), through the data layer: the file is checked first and every
// problem listed, then merged into the account, never removing anything, and
// shown before it's stored. Every character, entry and skill here is made up;
// skills come from the test skill list (tests/fixtures/refdata/skills.yaml).

import { expect } from "vitest";
import { isReportable } from "../../src/app/messages";
import { AccessDeniedError, ValidationError } from "../../src/errors";
import type { InventoryStore } from "../../src/data/store";
import type { ExportFile, ImportPreview } from "../../src/data/types";
import { importSchema, importSkillNames, importTemplate } from "../../src/rules/import";
import type { Category, Entry } from "../../src/rules/types";
import { rule } from "../support/rule";
import { seedCharacter, seedProfile, world } from "../support/world";

const M5 = { m: "M5" } as const;
const json = (file: unknown) => JSON.stringify(file);

async function bramWithAldric(options: { full?: boolean } = {}) {
  const w = world();
  const bram = w.as("bram");
  await seedProfile(bram, "bram");
  const aldric = await seedCharacter(bram, "aldric", options);
  return { w, bram, aldric, id: aldric.character.id };
}

async function emptyAccount(user = "bram") {
  const w = world();
  const store = w.as(user);
  await seedProfile(store, user);
  return { w, store };
}

/** A file with one new character, Wren, a level 3 Rogue, holding `entries`. */
const wrenFile = (entries: unknown[]) => ({
  characters: [{ character: { name: "Wren", className: "Rogue", level: 3 }, entries }],
});

async function characterNamed(store: InventoryStore, name: string) {
  const all = [...(await store.listCharacters("main")), ...(await store.listCharacters("retired"))];
  return all.filter((c) => c.name === name);
}

/** A character's entries in one category, as [name, quantity] pairs, sorted. */
async function held(store: InventoryStore, characterId: string, category: Category) {
  const list = await store.listEntries(characterId, category);
  return list.map((i) => [nameOf(i.entry), i.entry.quantity]).sort();
}

/** An entry's name, or a skill's ID. */
const nameOf = (entry: Entry) => (entry.category === "skills" ? entry.skillId : entry.name);

const previewOf = (preview: ImportPreview, name: string) => preview.characters.find((c) => c.name === name);

/** An export with every ID and the parts import doesn't bring (IM-1) taken out, to compare two accounts. */
function comparable(file: ExportFile) {
  const names = new Map(file.characters.map((c) => [c.character.id, c.character.name]));
  const strip = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(strip);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value)
          .filter(([k]) => !["id", "characterId", "entryId", "restores"].includes(k))
          .map(([k, v]) => [k, strip(v)]),
      );
    }
    return value;
  };
  const sorted = (list: unknown[]) => list.map((x) => JSON.stringify(strip(x))).sort();
  return {
    characters: file.characters
      .map((c) => ({
        character: strip(c.character),
        entries: sorted(c.entries),
        manualGrants: sorted(c.manualGrants),
        history: sorted(c.history),
      }))
      .sort((a, b) => JSON.stringify(a.character).localeCompare(JSON.stringify(b.character))),
    titles: file.titles
      .map((t) => ({
        ...(strip(t) as object),
        scope: t.scope.level === "character" ? names.get(t.scope.characterId) : "player",
      }))
      .map((t) => JSON.stringify(t))
      .sort(),
  };
}

// ---------------------------------------------------------------- the template and format

rule(
  { req: ["IM-1"], ...M5 },
  "a file with only names, and a new character's class and level, imports with the add forms' defaults",
  async () => {
    const { store } = await emptyAccount();
    const file = wrenFile([
      { category: "weapons", name: "Short Sword" },
      { category: "items", name: "Silk Rope" },
      { category: "allies", name: "Grey Cat" },
      { category: "consumables", name: "Ember Tonic" },
      { category: "skills", name: "Shadow Step" },
    ]);
    const preview = await store.previewImport(json(file));
    expect(preview.problems, "problems in Wren's file").toEqual([]);
    await store.importFile(json(file));
    const [wren] = await characterNamed(store, "Wren");
    expect(wren && [wren.className, wren.level], "Wren as imported").toEqual(["Rogue", 3]);
    const id = wren!.id;
    const [sword] = await store.listEntries(id, "weapons");
    expect(sword?.entry, "Wren's Short Sword").toMatchObject({ quantity: 1, hands: 1, range: "melee" });
    const [rope] = await store.listEntries(id, "items");
    expect(
      [rope?.entry.quantity, rope?.entry.category === "items" && rope.entry.arcane, rope?.equipped],
      "Wren's Silk Rope: quantity, arcane, and whether it's active",
    ).toEqual([1, false, true]);
    const [cat] = await store.listEntries(id, "allies");
    expect([cat?.entry.quantity, cat?.equipped], "Wren's Grey Cat: quantity, and whether it's active").toEqual([
      1,
      false,
    ]);
    expect(await held(store, id, "consumables"), "Wren's consumables").toEqual([["Ember Tonic", 1]]);
    const skills = await store.skills(id);
    expect(
      skills.map((s) => [s.name, s.howGained, s.levelGained]),
      "Wren's skills: name, how gained and level gained",
    ).toEqual([["Shadow Step", "level-up", 3]]);
  },
);

rule(
  { req: ["IM-1", "CH-1"], ...M5 },
  "a character new to the account without a class or level is a problem naming it, and nothing is stored",
  async () => {
    const { store } = await emptyAccount();
    const file = { characters: [{ character: { name: "Wren" }, entries: [] }] };
    const preview = await store.previewImport(json(file));
    expect(
      preview.problems.filter((p) => /^Wren: .*\bclass\b/i.test(p)),
      "Wren's problem with class",
    ).toHaveLength(1);
    expect(
      preview.problems.filter((p) => /^Wren: .*\blevel\b/i.test(p)),
      "Wren's problem with level",
    ).toHaveLength(1);
    expect(preview.characters, "the preview while there are problems").toEqual([]);
    const attempt = store.importFile(json(file));
    await expect(attempt, "importing Wren without a class").rejects.toThrow(ValidationError);
    await expect(attempt, "importing Wren without a class").rejects.toMatchObject({ field: "file" });
    expect(await characterNamed(store, "Wren"), "Wren in the account").toEqual([]);
  },
);

rule({ req: ["IM-1"], ...M5 }, "an armor without its slot kind is a problem naming it", async () => {
  const { store } = await emptyAccount();
  const preview = await store.previewImport(json(wrenFile([{ category: "armor", name: "Dusk Cloak" }])));
  expect(preview.problems, "problems in Wren's file").toEqual([
    "Wren, Dusk Cloak: slot kind is required: use one of head, chest, shoulder, neck, back, glove-arm, ring-right, ring-left, pants, belt, boot, relic, tail, main-hand, off-hand",
  ]);
});

rule(
  { req: ["IM-1"], ...M5 },
  "allowed values are matched ignoring case, and stored as the app writes them",
  async () => {
    const { store } = await emptyAccount();
    const file = {
      characters: [
        {
          character: { name: "Wren", className: "rogue", level: 3 },
          entries: [
            { category: "Armor", name: "Dusk Cloak", slotKind: "BACK", rarity: "Epic" },
            { category: "WEAPONS", name: "Short Bow", range: "Ranged", hands: 2 },
            { category: "skills", name: "shadow step", howGained: "Quest" },
          ],
        },
      ],
    };
    const preview = await store.previewImport(json(file));
    expect(preview.problems, "problems in Wren's file").toEqual([]);
    await store.importFile(json(file));
    const [wren] = await characterNamed(store, "Wren");
    expect(wren?.className, "Wren's class").toBe("Rogue");
    const [cloak] = await store.listEntries(wren!.id, "armor");
    expect(cloak?.entry, "Wren's Dusk Cloak").toMatchObject({ slotKind: "back", rarity: "epic" });
    const [bow] = await store.listEntries(wren!.id, "weapons");
    expect(bow?.entry, "Wren's Short Bow").toMatchObject({ range: "ranged", hands: 2 });
    const skills = await store.skills(wren!.id);
    expect(
      skills.map((s) => [s.skillId, s.howGained]),
      "Wren's skill",
    ).toEqual([["shadow-step", "quest"]]);
  },
);

rule(
  { req: ["IM-1"], ...M5 },
  "every problem is listed with the character and entry it belongs to, a field the format doesn't have included",
  async () => {
    const { store } = await emptyAccount();
    const file = {
      extra: true,
      characters: [
        {
          character: { name: "Wren", className: "Rogue", level: 3 },
          entries: [
            { category: "weapons", name: "Short Sword", hands: 3 },
            { category: "items", name: "Silk Rope", colour: "red" },
          ],
        },
        {
          character: { name: "Mott", className: "Mage", level: 2 },
          entries: [{ category: "gadgets", name: "Brass Key" }],
        },
      ],
    };
    const { problems } = await store.previewImport(json(file));
    expect(problems, "the Short Sword's problem").toContain("Wren, Short Sword: hands must be 1 or 2");
    expect(
      problems.filter((p) => p.startsWith("Wren, Silk Rope:") && p.includes("colour")),
      "the Silk Rope's unknown field, named",
    ).toHaveLength(1);
    expect(
      problems.filter((p) => p.startsWith("Mott, Brass Key:") && p.includes("gadgets")),
      "the Brass Key's unknown category, named",
    ).toHaveLength(1);
    expect(
      problems.filter((p) => p.includes("extra")),
      "the file's unknown top-level field, named",
    ).toHaveLength(1);
    expect(problems, "every problem in the file").toHaveLength(4);
  },
);

rule(
  { req: ["IM-1"], ...M5 },
  "a backup's exportedAt, profile, equipped and todo are accepted but not imported",
  async () => {
    const { w, bram } = await bramWithAldric({ full: true });
    const backup = await bram.exportJson();
    const cass = w.as("cass");
    await seedProfile(cass, "cass");
    const preview = await cass.previewImport(json(backup));
    expect(preview.problems, "problems in Bram's backup").toEqual([]);
    await cass.importFile(json(backup));
    expect((await cass.profile()).displayName, "Cass's display name after importing").toBe("Cassia Vane");
    const [aldric] = await characterNamed(cass, "Aldric");
    expect((await cass.sheet(aldric!.id)).equipped, "Cass's Aldric, equipped").toEqual([]);
  },
);

rule(
  { req: ["IM-1"], ...M5 },
  "formatVersion is optional; a version this app doesn't know refuses the whole file",
  async () => {
    const { store } = await emptyAccount();
    const file = wrenFile([{ category: "consumables", name: "Ember Tonic" }]);
    expect((await store.previewImport(json(file))).problems, "a file without formatVersion").toEqual([]);
    expect(
      (await store.previewImport(json({ formatVersion: 1, ...file }))).problems,
      "a file with formatVersion 1",
    ).toEqual([]);
    const attempt = store.previewImport(json({ formatVersion: 2, ...file }));
    await expect(attempt, "a file with formatVersion 2").rejects.toThrow(ValidationError);
    await expect(attempt, "a file with formatVersion 2").rejects.toMatchObject({
      field: "file",
      message: expect.stringMatching(/newer version of the app/i),
    });
  },
);

// ---------------------------------------------------------------- titles

rule(
  { req: ["IM-1", "TI-2"], ...M5 },
  "a title's character is given by name or by an ID in the file; without one it's player-level",
  async () => {
    const { store } = await emptyAccount();
    const file = {
      characters: [
        { character: { id: "c-wren", name: "Wren", className: "Rogue", level: 3 } },
        { character: { name: "Mott", className: "Mage", level: 2 } },
      ],
      titles: [
        { name: "Warden of the Fen" },
        { name: "Keeper of Keys", scope: { level: "character", character: "mott" } },
        { name: "Friend of Owls", scope: { level: "character", characterId: "c-wren" } },
      ],
    };
    const preview = await store.previewImport(json(file));
    expect(preview.problems, "problems in the file").toEqual([]);
    expect(
      preview.titles.map((t) => [t.name, t.character]).sort(),
      "the titles the preview lists, with their characters",
    ).toEqual([
      ["Friend of Owls", "Wren"],
      ["Keeper of Keys", "Mott"],
      ["Warden of the Fen", undefined],
    ]);
    await store.importFile(json(file));
    const [wren] = await characterNamed(store, "Wren");
    const [mott] = await characterNamed(store, "Mott");
    const scopes = (await store.listTitles()).map((t) => [
      t.name,
      t.scope.level === "player" ? "player" : t.scope.characterId,
    ]);
    expect(scopes.sort(), "the titles' scopes").toEqual(
      [
        ["Friend of Owls", wren!.id],
        ["Keeper of Keys", mott!.id],
        ["Warden of the Fen", "player"],
      ].sort(),
    );
  },
);

rule(
  { req: ["IM-1"], ...M5 },
  "a title can name a character already in the account; one that's nowhere is a problem naming it",
  async () => {
    const { bram, id } = await bramWithAldric();
    const ok = { titles: [{ name: "Shield of Dawn", scope: { level: "character", character: "ALDRIC" } }] };
    expect((await bram.previewImport(json(ok))).problems, "a title for Aldric").toEqual([]);
    await bram.importFile(json(ok));
    const title = (await bram.listTitles()).find((t) => t.name === "Shield of Dawn");
    expect(title?.scope, "Shield of Dawn's scope").toEqual({ level: "character", characterId: id });
    const bad = { titles: [{ name: "Moon Herald", scope: { level: "character", character: "Nobody" } }] };
    const { problems } = await bram.previewImport(json(bad));
    expect(
      problems.filter((p) => p.includes("Moon Herald") && p.includes("Nobody")),
      "the problem naming the title and its unknown character",
    ).toHaveLength(1);
    expect(problems, "problems in the file").toHaveLength(1);
  },
);

rule(
  { req: ["IM-1", "TI-2"], ...M5 },
  "a title's scope level matches ignoring case; another level or a field a scope doesn't have is a problem",
  async () => {
    const { bram } = await bramWithAldric();
    const file = {
      titles: [
        { name: "Moon Herald", scope: { level: "Character", character: "Aldric" } },
        { name: "Sun Herald", scope: { level: "guild" } },
        { name: "Star Herald", scope: { level: "player", guild: "North" } },
      ],
    };
    const preview = await bram.previewImport(json(file));
    expect(
      preview.problems.map((p) => p.split(":")[0]),
      "the titles with problems",
    ).toEqual(["Title Sun Herald", "Title Star Herald"]);
    const fixed = { titles: [file.titles[0]] };
    expect((await bram.previewImport(json(fixed))).titles, "the titles the preview adds").toEqual([
      { name: "Moon Herald", character: "Aldric" },
    ]);
  },
);

rule(
  { req: ["IM-1", "TI-1"], ...M5 },
  "a title the account already has isn't checked for its character, as it isn't imported",
  async () => {
    const { bram } = await bramWithAldric();
    const file = { titles: [{ name: "Friend of the Forest", scope: { level: "character", character: "Nobody" } }] };
    const preview = await bram.previewImport(json(file));
    expect(preview.problems, "problems in the file").toEqual([]);
    expect(preview.titles, "the titles the preview adds").toEqual([]);
  },
);

// ---------------------------------------------------------------- skills

rule(
  { req: ["IM-1", "SK-8"], ...M5 },
  "a skill is given by its name or its ID; a name not on the skill list is a problem naming it",
  async () => {
    const { store } = await emptyAccount();
    const good = wrenFile([
      { category: "skills", name: "Shadow Step" },
      { category: "skills", skillId: "quick-fingers" },
    ]);
    expect((await store.previewImport(json(good))).problems, "problems in Wren's file").toEqual([]);
    const bad = wrenFile([{ category: "skills", name: "Made-up Nonesuch" }]);
    const { problems } = await store.previewImport(json(bad));
    expect(
      problems.filter((p) => p.startsWith("Wren, Made-up Nonesuch:") && /skill list/i.test(p)),
      "the problem naming the unknown skill",
    ).toHaveLength(1);
    expect(problems, "problems in the file").toHaveLength(1);
    await store.importFile(json(good));
    const [wren] = await characterNamed(store, "Wren");
    expect((await store.skills(wren!.id)).map((s) => s.skillId).sort(), "Wren's skills").toEqual([
      "quick-fingers",
      "shadow-step",
    ]);
  },
);

rule(
  { req: ["IM-1", "SK-9"], ...M5 },
  "a retired skill is accepted, and the preview marks it, naming its replacement if it has one",
  async () => {
    const { store } = await emptyAccount();
    const file = {
      characters: [
        {
          character: { name: "Wren", className: "Mage", level: 3 },
          entries: [
            { category: "skills", name: "Glimmer" },
            { category: "skills", name: "Old Chant" },
            { category: "skills", name: "Spark" },
          ],
        },
      ],
    };
    const preview = await store.previewImport(json(file));
    expect(preview.problems, "problems in Wren's file").toEqual([]);
    const added = previewOf(preview, "Wren")?.added ?? [];
    const notes = (name: string) => added.find((a) => a.name === name)?.notes ?? [];
    expect(
      notes("Glimmer").filter((n) => n.includes("Radiance")),
      "Glimmer's note naming Radiance",
    ).toHaveLength(1);
    expect(
      notes("Old Chant").filter((n) => /no longer in the skill list/i.test(n)),
      "Old Chant's note",
    ).toHaveLength(1);
    expect(notes("Spark"), "Spark's notes").toEqual([]);
    await store.importFile(json(file));
    const [wren] = await characterNamed(store, "Wren");
    expect((await store.skills(wren!.id)).map((s) => s.skillId).sort(), "Wren's skills").toEqual([
      "glimmer",
      "old-chant",
      "spark",
    ]);
    expect(
      (await store.skillReplacements(wren!.id)).map((n) => n.skillId),
      "Wren's skills the list has replaced",
    ).toEqual(["glimmer"]);
  },
);

rule(
  { req: ["IM-1", "SK-3"], ...M5 },
  "the preview shows beside each skill the warnings adding it would give, and they never stop the import",
  async () => {
    // The same skills added by hand to a character like Wren give the wording to expect.
    const hand = await emptyAccount("cass");
    const like = await hand.store.createCharacter({ name: "Wren", className: "Rogue", level: 3 });
    const veilByHand = await hand.store.addSkill(like.id, { skillId: "veil", howGained: "level-up", levelGained: 3 });
    const bladeByHand = await hand.store.addSkill(like.id, {
      skillId: "blade-basics",
      howGained: "level-up",
      levelGained: 3,
    });
    expect(veilByHand.warnings.length, "warnings adding Veil by hand").toBeGreaterThan(0);
    expect(bladeByHand.warnings.length, "warnings adding Blade Basics by hand").toBeGreaterThan(0);

    const { store } = await emptyAccount();
    const file = wrenFile([
      { category: "skills", name: "Veil" },
      { category: "skills", name: "Blade Basics" },
    ]);
    const preview = await store.previewImport(json(file));
    expect(preview.problems, "problems in Wren's file").toEqual([]);
    const added = previewOf(preview, "Wren")?.added ?? [];
    expect(added.find((a) => a.name === "Veil")?.notes, "Veil's notes in the preview").toEqual(
      veilByHand.warnings.map((x) => x.message),
    );
    expect(added.find((a) => a.name === "Blade Basics")?.notes, "Blade Basics' notes in the preview").toEqual(
      bladeByHand.warnings.map((x) => x.message),
    );
    await store.importFile(json(file));
    const [wren] = await characterNamed(store, "Wren");
    expect((await store.skills(wren!.id)).map((s) => s.skillId).sort(), "Wren's skills").toEqual([
      "blade-basics",
      "veil",
    ]);
  },
);

rule(
  { req: ["IM-1"], ...M5 },
  "a skill already taken isn't repeated, and a higher count of one taken more than once adds the difference",
  async () => {
    const { bram, id } = await bramWithAldric();
    await bram.addSkill(id, { skillId: "thick-hide", howGained: "level-up", levelGained: 7 });
    const file = {
      characters: [
        {
          character: { name: "Aldric" },
          entries: [
            { category: "skills", name: "Blade Basics" },
            { category: "skills", name: "Thick Hide" },
            { category: "skills", name: "Thick Hide" },
            { category: "skills", name: "Thick Hide" },
          ],
        },
      ],
    };
    const preview = await bram.previewImport(json(file));
    expect(preview.problems, "problems in Aldric's file").toEqual([]);
    expect(
      previewOf(preview, "Aldric")?.added.map((a) => [a.name, a.quantity]),
      "what the preview adds to Aldric",
    ).toEqual([["Thick Hide", 2]]);
    await bram.importFile(json(file));
    const count = async (skillId: string) => (await bram.skills(id)).filter((s) => s.skillId === skillId).length;
    expect(await count("thick-hide"), "Aldric's Thick Hide count").toBe(3);
    expect(await count("blade-basics"), "Aldric's Blade Basics count").toBe(1);
    await bram.importFile(json(file));
    expect(await count("thick-hide"), "Aldric's Thick Hide count after importing again").toBe(3);
  },
);

// ---------------------------------------------------------------- merged, never removed

rule(
  { req: ["IM-1", "IN-10"], ...M5 },
  "a character matching by name is merged into: a matching entry takes the file's quantity and keeps its other fields; a new one is added; each is recorded as Import",
  async () => {
    const { bram, aldric, id } = await bramWithAldric();
    const draught = aldric.entries.get("aldric-draught")!;
    await bram.updateEntry(draught.id, { notes: "Kept by Aldric" });
    const file = {
      characters: [
        {
          character: { name: "aldric" },
          entries: [
            { category: "consumables", name: "Healing Draught", quantity: 5, notes: "From the file" },
            { category: "items", name: "Silk Rope", quantity: 2 },
          ],
        },
      ],
    };
    const preview = await bram.previewImport(json(file));
    expect(preview.problems, "problems in Aldric's file").toEqual([]);
    const plan = previewOf(preview, "Aldric");
    expect(plan?.isNew, "Aldric new to the account").toBe(false);
    expect(plan?.changes, "Aldric's quantity changes").toEqual(["Healing Draught 3 → 5"]);
    expect(
      plan?.added.map((a) => [a.category, a.name, a.quantity]),
      "what the preview adds to Aldric",
    ).toEqual([["items", "Silk Rope", 2]]);
    await bram.importFile(json(file));
    expect(await characterNamed(bram, "Aldric"), "Aldrics in the account").toHaveLength(1);
    expect(await bram.entry(draught.id), "the Healing Draught after importing").toMatchObject({
      quantity: 5,
      notes: "Kept by Aldric",
    });
    expect(await held(bram, id, "items"), "Aldric's items").toEqual([
      ["Amber Charm", 1],
      ["Hooded Lantern", 1],
      ["Silk Rope", 2],
    ]);
    const imported = (await bram.history(id)).filter((r) => r.note === "Import");
    expect(imported.map((r) => [r.event, r.entryName, r.quantity]).sort(), "Aldric's history noted Import").toEqual([
      ["acquired", "Healing Draught", 2],
      ["acquired", "Silk Rope", 2],
    ]);
  },
);

rule(
  { req: ["IM-1"], ...M5 },
  "a matching entry the file gives no quantity keeps its own, and nothing is recorded for it",
  async () => {
    const { bram, aldric, id } = await bramWithAldric();
    const draught = aldric.entries.get("aldric-draught")!;
    const file = {
      characters: [{ character: { name: "Aldric" }, entries: [{ category: "consumables", name: "Healing Draught" }] }],
    };
    const preview = await bram.previewImport(json(file));
    expect(previewOf(preview, "Aldric")?.changes, "Aldric's quantity changes").toEqual([]);
    await bram.importFile(json(file));
    expect((await bram.entry(draught.id)).quantity, "the Healing Draught's quantity after importing").toBe(3);
    const imported = (await bram.history(id)).filter((r) => r.note === "Import");
    expect(imported, "Aldric's history noted Import").toEqual([]);
  },
);

rule({ req: ["IM-1", "IN-12"], ...M5 }, "a lower quantity in the file is recorded as used, noted Import", async () => {
  const { bram, aldric, id } = await bramWithAldric();
  const file = {
    characters: [
      { character: { name: "Aldric" }, entries: [{ category: "consumables", name: "Healing Draught", quantity: 1 }] },
    ],
  };
  expect(previewOf(await bram.previewImport(json(file)), "Aldric")?.changes, "Aldric's quantity changes").toEqual([
    "Healing Draught 3 → 1",
  ]);
  await bram.importFile(json(file));
  expect((await bram.entry(aldric.entries.get("aldric-draught")!.id)).quantity, "Healing Draught's quantity").toBe(1);
  const imported = (await bram.history(id)).filter((r) => r.note === "Import");
  expect(
    imported.map((r) => [r.event, r.entryName, r.quantity]),
    "Aldric's history noted Import",
  ).toEqual([["used", "Healing Draught", 2]]);
});

rule(
  { req: ["IM-1"], ...M5 },
  "an entry matches by category and name ignoring case and accents, and isn't repeated",
  async () => {
    const { bram, id } = await bramWithAldric();
    const file = {
      characters: [
        { character: { name: "Aldric" }, entries: [{ category: "components", name: "ember shárd", quantity: 4 }] },
      ],
    };
    const preview = await bram.previewImport(json(file));
    expect(previewOf(preview, "Aldric")?.changes, "Aldric's quantity changes").toEqual(["Ember Shard 2 → 4"]);
    expect(previewOf(preview, "Aldric")?.added, "what the preview adds to Aldric").toEqual([]);
    await bram.importFile(json(file));
    expect(await held(bram, id, "components"), "Aldric's components").toEqual([["Ember Shard", 4]]);
  },
);

rule({ req: ["IM-1"], ...M5 }, "two or more existing entries matching one in the file is a problem", async () => {
  const { bram, id } = await bramWithAldric();
  await bram.addEntry(id, { category: "consumables", name: "Healing Draught", quantity: 1 });
  const file = {
    characters: [
      { character: { name: "Aldric" }, entries: [{ category: "consumables", name: "Healing Draught", quantity: 6 }] },
    ],
  };
  const { problems } = await bram.previewImport(json(file));
  expect(
    problems.filter((p) => p.startsWith("Aldric, Healing Draught:")),
    "the problem naming Aldric's Healing Draught",
  ).toHaveLength(1);
  expect(problems, "problems in the file").toHaveLength(1);
});

rule(
  { req: ["IM-1", "CH-2"], ...M5 },
  "a merged character keeps its own level, notes and retired setting",
  async () => {
    const { bram, id } = await bramWithAldric();
    await bram.retireCharacter(id);
    const file = {
      characters: [
        { character: { name: "Aldric", className: "Warrior", level: 40, notes: "From the file", retired: false } },
      ],
    };
    expect((await bram.previewImport(json(file))).problems, "problems in Aldric's file").toEqual([]);
    await bram.importFile(json(file));
    expect(await bram.character(id), "Aldric after importing").toMatchObject({
      level: 25,
      notes: "Made-up test character.",
      retired: true,
    });
  },
);

rule(
  { req: ["IM-1", "CH-2"], ...M5 },
  "a merged character's level, notes and retired setting are still checked, though its own are kept",
  async () => {
    const { bram } = await bramWithAldric();
    const file = { characters: [{ character: { name: "Aldric", level: "twelve", notes: 7, retired: "yes" } }] };
    const { problems } = await bram.previewImport(json(file));
    expect(
      problems.filter((p) => p.startsWith("Aldric:")),
      "the problems with Aldric's fields",
    ).toHaveLength(3);
    expect(problems, "problems in the file").toHaveLength(3);
  },
);

rule(
  { req: ["IM-1", "CH-2a"], ...M5 },
  "a class in the file that differs from the merged character's is a problem naming both",
  async () => {
    const { bram, id } = await bramWithAldric();
    const file = { characters: [{ character: { name: "Aldric", className: "Rogue" }, entries: [] }] };
    const { problems } = await bram.previewImport(json(file));
    expect(problems, "problems in Aldric's file").toEqual(["Aldric: the file says Rogue, but Aldric is a Warrior"]);
    await expect(bram.importFile(json(file)), "importing Aldric as a Rogue").rejects.toMatchObject({ field: "file" });
    expect((await bram.character(id)).className, "Aldric's class").toBe("Warrior");
  },
);

rule(
  { req: ["IM-1"], ...M5 },
  "nothing in the account is removed: entries and characters the file leaves out stay as they were",
  async () => {
    const { bram, id } = await bramWithAldric();
    const isolde = await seedCharacter(bram, "isolde");
    const before = await bram.exportJson();
    const file = {
      characters: [
        { character: { name: "Aldric" }, entries: [{ category: "consumables", name: "Healing Draught", quantity: 3 }] },
      ],
    };
    await bram.importFile(json(file));
    const after = await bram.exportJson();
    expect(comparable(after), "the account after importing a file that changes nothing").toEqual(comparable(before));
    expect((await bram.sheet(id)).entries, "Aldric's entries").toHaveLength(18);
    expect((await bram.sheet(isolde.character.id)).entries, "Isolde's entries").toHaveLength(3);
  },
);

rule(
  { req: ["IM-1", "GR-2"], ...M5 },
  "a manual grant matching one by reason isn't repeated and keeps its own grants; a new one is added",
  async () => {
    const { bram, id } = await bramWithAldric();
    await bram.addManualGrant(id, "DM ruling, Faire 2026", [{ kind: "cm", amount: 1 }]);
    const file = {
      characters: [
        {
          character: { name: "Aldric" },
          manualGrants: [
            { reason: "dm ruling, faire 2026", grants: [{ kind: "cm", amount: 9 }] },
            { reason: "Guild boon", grants: [{ kind: "mitigation", amount: 1 }] },
          ],
        },
      ],
    };
    const preview = await bram.previewImport(json(file));
    expect(preview.problems, "problems in Aldric's file").toEqual([]);
    expect(previewOf(preview, "Aldric")?.manualGrants, "manual grants the preview adds").toEqual(["Guild boon"]);
    await bram.importFile(json(file));
    const grants = (await bram.sheet(id)).manualGrants.map((m) => [
      m.reason,
      m.grants.map((g) => [g.kind, "amount" in g ? g.amount : undefined]),
    ]);
    expect(grants.sort(), "Aldric's manual grants").toEqual(
      [
        ["DM ruling, Faire 2026", [["cm", 1]]],
        ["Guild boon", [["mitigation", 1]]],
      ].sort(),
    );
  },
);

rule(
  { req: ["IM-1", "GR-2"], ...M5 },
  "two or more existing manual grants with a file's reason is a problem",
  async () => {
    const { bram, id } = await bramWithAldric();
    await bram.addManualGrant(id, "Guild boon", [{ kind: "cm", amount: 1 }]);
    await bram.addManualGrant(id, "Guild boon", [{ kind: "cm", amount: 2 }]);
    const file = {
      characters: [{ character: { name: "Aldric" }, manualGrants: [{ reason: "Guild boon", grants: [] }] }],
    };
    const { problems } = await bram.previewImport(json(file));
    expect(
      problems.filter((p) => p.startsWith("Aldric") && p.includes("Guild boon")),
      "the problem naming Aldric's Guild boon",
    ).toHaveLength(1);
    expect(problems, "problems in the file").toHaveLength(1);
  },
);

rule({ req: ["IM-1", "GR-2"], ...M5 }, "a new manual grant with no grants is a problem, as in the app", async () => {
  const { bram } = await bramWithAldric();
  const file = {
    characters: [{ character: { name: "Aldric" }, manualGrants: [{ reason: "Empty favour", grants: [] }] }],
  };
  const { problems } = await bram.previewImport(json(file));
  expect(problems, "problems in the file").toEqual([
    expect.stringMatching(/^Aldric, Empty favour: .*at least one bonus/),
  ]);
});

rule(
  { req: ["IM-1", "TI-1", "GR-2"], ...M5 },
  "titles and manual grants match ignoring accents as well as capitals, as entries do",
  async () => {
    const { bram, id } = await bramWithAldric();
    await bram.addManualGrant(id, "Guild boon", [{ kind: "cm", amount: 1 }]);
    await bram.addTitle({ name: "Warden of the Fén", scope: { level: "player" } });
    // The accent in the file for the manual grant, and in the account for the title.
    const file = {
      characters: [
        {
          character: { name: "Aldric" },
          manualGrants: [{ reason: "GUILD BÓON", grants: [{ kind: "cm", amount: 2 }] }],
        },
      ],
      titles: [{ name: "warden of the fen" }],
    };
    const preview = await bram.previewImport(json(file));
    expect(preview.problems, "problems in the file").toEqual([]);
    expect(previewOf(preview, "Aldric")?.manualGrants, "manual grants the preview adds to Aldric").toEqual([]);
    expect(preview.titles, "titles the preview adds").toEqual([]);
  },
);

rule({ req: ["IM-1", "TI-1"], ...M5 }, "a title matching one by name isn't repeated", async () => {
  const { bram } = await bramWithAldric();
  const file = { titles: [{ name: "friend of the forest", description: "From the file" }] };
  expect((await bram.previewImport(json(file))).titles, "titles the preview adds").toEqual([]);
  await bram.importFile(json(file));
  const titles = await bram.listTitles();
  expect(
    titles.map((t) => [t.name, t.description]),
    "Bram's titles",
  ).toEqual([["Friend of the Forest", "Made-up title."]]);
});

rule(
  { req: ["IM-1", "EQ-4"], ...M5 },
  "imported entries are unequipped, even from a backup that had them equipped",
  async () => {
    const { w, bram } = await bramWithAldric({ full: true });
    const backup = await bram.exportJson();
    expect(backup.characters[0]?.equipped.length, "entries equipped in Bram's backup").toBeGreaterThan(0);
    const cass = w.as("cass");
    await seedProfile(cass, "cass");
    await cass.importFile(json(backup));
    const [aldric] = await characterNamed(cass, "Aldric");
    const sheet = await cass.sheet(aldric!.id);
    expect(sheet.entries, "Cass's Aldric's entries").toHaveLength(18);
    expect(sheet.equipped, "Cass's Aldric's equipped entries").toEqual([]);
  },
);

// ---------------------------------------------------------------- rarity and level (EQ-10, EQ-11)

rule(
  { req: ["IM-1", "EQ-10", "IN-17"], ...M5 },
  "an imported item beyond a rarity limit is saved inactive, and the preview says why, as adding it would",
  async () => {
    // The reason adding it by hand gives.
    const hand = await bramWithAldric({ full: true });
    const byHand = await hand.bram.addEntry(hand.id, {
      category: "items",
      name: "Sun Idol",
      rarity: "legendary",
      arcane: false,
    });
    expect(byHand.inactiveBecause, "why the Sun Idol added by hand is inactive").toBeTruthy();

    const { bram, id } = await bramWithAldric({ full: true });
    const file = {
      characters: [
        { character: { name: "Aldric" }, entries: [{ category: "items", name: "Sun Idol", rarity: "legendary" }] },
      ],
    };
    const preview = await bram.previewImport(json(file));
    expect(preview.problems, "problems in Aldric's file").toEqual([]);
    const idol = previewOf(preview, "Aldric")?.added.find((a) => a.name === "Sun Idol");
    expect(idol?.notes, "the Sun Idol's notes in the preview").toEqual([byHand.inactiveBecause]);
    await bram.importFile(json(file));
    const items = await bram.listEntries(id, "items");
    expect(items.find((i) => nameOf(i.entry) === "Sun Idol")?.equipped, "the imported Sun Idol, active").toBe(false);
  },
);

rule(
  { req: ["IM-1", "EQ-10", "EQ-4"], ...M5 },
  "an entry stored in a slot it no longer fits doesn't count toward a rarity's limit on import, as in the app",
  async () => {
    const { w, bram, id } = await bramWithAldric();
    const helm = await bram.addEntry(id, {
      category: "armor",
      name: "Gilded Circlet",
      slotKind: "neck",
      rarity: "legendary",
    });
    expect((await bram.equip(helm.id, "neck")).outcome, "equipping the Gilded Circlet in Neck").toBe("allowed");
    // Changed to fit Back on another phone while this one had it in Neck: both changes kept (NF-3).
    Object.assign(w.db.entries.get(helm.id)!, { slotKind: "back" });
    const file = {
      characters: [
        { character: { name: "Aldric" }, entries: [{ category: "items", name: "Sun Idol", rarity: "legendary" }] },
      ],
    };
    const preview = await bram.previewImport(json(file));
    const idol = previewOf(preview, "Aldric")?.added.find((a) => a.name === "Sun Idol");
    expect(idol?.notes, "the Sun Idol's notes in the preview").toEqual([]);
    await bram.importFile(json(file));
    const items = await bram.listEntries(id, "items");
    expect(items.find((i) => nameOf(i.entry) === "Sun Idol")?.equipped, "the imported Sun Idol, active").toBe(true);
  },
);

rule(
  { req: ["IM-1", "EQ-10", "GR-1"], ...M5 },
  "an allowance from the file's own manual grant, title or earlier item counts toward a rarity's limit on import",
  async () => {
    const { store } = await emptyAccount();
    const allowance = [{ kind: "allowance", rarity: "legendary", amount: 1 }];
    const idols = [
      { category: "items", name: "Sun Idol", rarity: "legendary" },
      { category: "items", name: "Moon Idol", rarity: "legendary" },
    ];
    const file = {
      characters: [
        {
          character: { name: "Wren", className: "Rogue", level: 3 },
          entries: idols,
          manualGrants: [{ reason: "DM ruling", grants: allowance }],
        },
        { character: { name: "Mott", className: "Mage", level: 3 }, entries: idols },
        {
          character: { name: "Isla", className: "Warrior", level: 3 },
          entries: [{ category: "items", name: "Lucky Charm", grants: allowance }, ...idols],
        },
      ],
      titles: [{ name: "Idol Keeper", grants: allowance, scope: { level: "character", character: "Mott" } }],
    };
    const preview = await store.previewImport(json(file));
    expect(preview.problems, "problems in the file").toEqual([]);
    for (const name of ["Wren", "Mott", "Isla"]) {
      const notes = previewOf(preview, name)
        ?.added.filter((a) => a.name.endsWith("Idol"))
        .map((a) => a.notes);
      expect(notes, `the notes beside ${name}'s idols`).toEqual([[], []]);
    }
  },
);

rule(
  { req: ["IM-1", "EQ-10", "EQ-11"], ...M5 },
  "items are taken in the file's order: the first within the limit is active, the next inactive; one below its level is inactive; one the file makes inactive stays so",
  async () => {
    const { store } = await emptyAccount();
    const file = wrenFile([
      { category: "items", name: "Sun Idol", rarity: "legendary" },
      { category: "items", name: "Moon Idol", rarity: "legendary" },
      { category: "items", name: "Black Bead", rarity: "cursed" },
      { category: "items", name: "Plain Stone", rarity: "epic", active: false },
    ]);
    const preview = await store.previewImport(json(file));
    expect(preview.problems, "problems in Wren's file").toEqual([]);
    const notes = (name: string) => previewOf(preview, "Wren")?.added.find((a) => a.name === name)?.notes;
    expect(notes("Sun Idol"), "the Sun Idol's notes").toEqual([]);
    expect(
      notes("Moon Idol")?.filter((n) => n.includes("Legendary") && n.includes("Sun Idol")),
      "why the Moon Idol is inactive",
    ).toHaveLength(1);
    expect(
      notes("Black Bead")?.filter((n) => n.includes("Cursed") && /level/i.test(n)),
      "why the Black Bead is inactive",
    ).toHaveLength(1);
    expect(notes("Plain Stone"), "the Plain Stone's notes").toEqual([]);
    await store.importFile(json(file));
    const [wren] = await characterNamed(store, "Wren");
    const items = await store.listEntries(wren!.id, "items");
    expect(items.map((i) => [nameOf(i.entry), i.equipped]).sort(), "Wren's items, and whether each is active").toEqual([
      ["Black Bead", false],
      ["Moon Idol", false],
      ["Plain Stone", false],
      ["Sun Idol", true],
    ]);
  },
);

// ---------------------------------------------------------------- history

rule(
  { req: ["IM-1", "IN-10"], ...M5 },
  "a new character without history in the file gets each entry recorded as acquired, noted Import",
  async () => {
    const { store } = await emptyAccount();
    const file = wrenFile([
      { category: "consumables", name: "Ember Tonic", quantity: 3 },
      { category: "skills", name: "Shadow Step" },
    ]);
    await store.importFile(json(file));
    const [wren] = await characterNamed(store, "Wren");
    const records = await store.history(wren!.id);
    expect(records.map((r) => [r.event, r.entryName, r.quantity, r.note]).sort(), "Wren's history").toEqual([
      ["acquired", "Ember Tonic", 3, "Import"],
      ["acquired", "Shadow Step", 1, "Import"],
    ]);
  },
);

rule(
  { req: ["IM-1", "HI-1"], ...M5 },
  "a new character whose history comes from the file gets that history as it is, with nothing added",
  async () => {
    const { w, bram, aldric, id } = await bramWithAldric();
    await bram.markUsed(aldric.entries.get("aldric-draught")!.id, { note: "raid" });
    const bramsHistory = await bram.history(id);
    const backup = await bram.exportJson();
    const cass = w.as("cass");
    await seedProfile(cass, "cass");
    await cass.importFile(json(backup));
    const [copy] = await characterNamed(cass, "Aldric");
    const view = (records: { event: string; date: string; summary: string; note?: string; quantity?: number }[]) =>
      records.map((r) => [r.event, r.date, r.summary, r.note, r.quantity]);
    expect(view(await cass.history(copy!.id)), "Cass's Aldric's history").toEqual(view(bramsHistory));
  },
);

/** A history record for a file, as made by hand. */
const record = (fields: Record<string, unknown>) => ({
  event: "acquired",
  date: "2026-06-01T10:00:00.000Z",
  enteredAt: "2026-06-01T10:00:00.000Z",
  summary: "Acquired 1 × Ember Tonic",
  ...fields,
});

rule(
  { req: ["IM-1", "HI-1"], ...M5 },
  "a history record the app couldn't store is a problem: a summary over 500 characters, a snapshot field it doesn't have, a change without a from",
  async () => {
    const { store } = await emptyAccount();
    const file = {
      characters: [
        {
          character: { name: "Wren", className: "Rogue", level: 3 },
          history: [
            record({ summary: "x".repeat(501) }),
            record({ snapshot: { name: "Ember Tonic", category: "consumables", quantity: 1, hands: 2 } }),
            record({ event: "level-changed", change: { to: 4 } }),
            record({}),
          ],
        },
      ],
    };
    const { problems } = await store.previewImport(json(file));
    expect(
      problems.map((p) => p.split(":")[0]),
      "the history records with problems",
    ).toEqual(["Wren, history record 1", "Wren, history record 2", "Wren, history record 3"]);
  },
);

rule(
  { req: ["IM-1", "HI-3"], ...M5 },
  "a history time without its time zone, or dated in the future, is a problem",
  async () => {
    const { store } = await emptyAccount();
    const file = {
      characters: [
        {
          character: { name: "Wren", className: "Rogue", level: 3 },
          history: [record({ date: "2026-06-01T10:00:00" }), record({ date: "2099-01-01T00:00:00Z" }), record({})],
        },
      ],
    };
    const { problems } = await store.previewImport(json(file));
    expect(problems, "the problems with Wren's history").toEqual([
      expect.stringMatching(/^Wren, history record 1: its date must be a time with its time zone/),
      expect.stringMatching(/^Wren, history record 2: its date can't be later than today/),
    ]);
  },
);

rule(
  { req: ["IM-1", "HI-3"], ...M5 },
  "imported history times are stored in UTC, and its event and category match ignoring case",
  async () => {
    const { store } = await emptyAccount();
    const file = {
      characters: [
        {
          character: { name: "Wren", className: "Rogue", level: 3 },
          history: [record({ event: "Acquired", category: "Consumables", date: "2026-06-01T10:00:00+02:00" })],
        },
      ],
    };
    await store.importFile(json(file));
    const [wren] = await characterNamed(store, "Wren");
    const [stored] = await store.history(wren!.id);
    expect([stored?.event, stored?.category, stored?.date], "Wren's imported record").toEqual([
      "acquired",
      "consumables",
      "2026-06-01T08:00:00.000Z",
    ]);
  },
);

// ---------------------------------------------------------------- shown before it's stored

rule({ req: ["IM-1"], ...M5 }, "the preview stores nothing", async () => {
  const { bram } = await bramWithAldric();
  const before = await bram.exportJson();
  const file = {
    characters: [
      { character: { name: "Aldric" }, entries: [{ category: "consumables", name: "Healing Draught", quantity: 9 }] },
      {
        character: { name: "Wren", className: "Rogue", level: 3 },
        entries: [{ category: "items", name: "Silk Rope" }],
      },
    ],
    titles: [{ name: "Warden of the Fen" }],
  };
  const preview = await bram.previewImport(json(file));
  expect(
    preview.characters.map((c) => [c.name, c.isNew]),
    "the characters the preview lists",
  ).toEqual([
    ["Aldric", false],
    ["Wren", true],
  ]);
  expect(comparable(await bram.exportJson()), "Bram's account after the preview").toEqual(comparable(before));
});

rule(
  { req: ["IM-1", "EX-4"], ...M5 },
  "a backup imported into an empty account gives the same characters, entries, grants, titles and history",
  async () => {
    const { w, bram, aldric } = await bramWithAldric({ full: true });
    await seedCharacter(bram, "isolde", { full: true });
    await bram.markUsed(aldric.entries.get("aldric-draught")!.id, { note: "raid" });
    await bram.addManualGrant(aldric.character.id, "DM ruling, Faire 2026", [{ kind: "cm", amount: 5 }]);
    await bram.addTitle({ name: "Keeper of Keys", scope: { level: "character", characterId: aldric.character.id } });
    const backup = await bram.exportJson();
    const cass = w.as("cass");
    await seedProfile(cass, "cass");
    await cass.importFile(json(backup));
    expect(comparable(await cass.exportJson()), "Cass's account after importing Bram's backup").toEqual(
      comparable(backup),
    );
  },
);

rule({ req: ["IM-1"], ...M5 }, "importing the same file again changes nothing", async () => {
  const { w, bram } = await bramWithAldric({ full: true });
  await seedCharacter(bram, "isolde", { full: true });
  const backup = json(await bram.exportJson());
  const cass = w.as("cass");
  await seedProfile(cass, "cass");
  await cass.importFile(backup);
  const once = await cass.exportJson();
  const again = await cass.previewImport(backup);
  expect(
    again.characters.map((c) => [c.name, c.isNew, c.added, c.changes, c.manualGrants]),
    "the preview of importing it again",
  ).toEqual([
    ["Aldric", false, [], [], []],
    ["Isolde", false, [], [], []],
  ]);
  expect(again.titles, "titles the preview adds again").toEqual([]);
  await cass.importFile(backup);
  expect(comparable(await cass.exportJson()), "Cass's account after importing again").toEqual(comparable(once));
  const [aldric] = await characterNamed(cass, "Aldric");
  expect(
    (await cass.history(aldric!.id)).filter((r) => r.note === "Import"),
    "Import records after importing again",
  ).toEqual([]);
});

// ---------------------------------------------------------------- checked first

rule(
  { req: ["IM-1"], ...M5 },
  "repeats inside the file are problems, naming them, except skills, which are counted",
  async () => {
    const { store } = await emptyAccount();
    const file = {
      characters: [
        {
          character: { name: "Wren", className: "Rogue", level: 3 },
          entries: [
            { category: "consumables", name: "Ember Tonic", quantity: 2 },
            { category: "consumables", name: "ember tónic", quantity: 3 },
            { category: "items", name: "Ember Tonic" },
            { category: "skills", name: "Shadow Step" },
            { category: "skills", name: "Shadow Step" },
          ],
          manualGrants: [
            { reason: "Guild boon", grants: [{ kind: "cm", amount: 1 }] },
            { reason: "guild boon", grants: [{ kind: "cm", amount: 1 }] },
          ],
        },
        { character: { name: "Mott", className: "Mage", level: 2 } },
        { character: { name: "MOTT", className: "Mage", level: 2 } },
      ],
      titles: [{ name: "Warden of the Fen" }, { name: "warden of the fen" }],
    };
    const { problems } = await store.previewImport(json(file));
    const about = (test: (p: string) => boolean, what: string) => expect(problems.filter(test), what).toHaveLength(1);
    about((p) => p.startsWith("Wren, Ember Tonic:"), "the problem with Wren's two Ember Tonics");
    about((p) => p.startsWith("Wren") && p.includes("Guild boon"), "the problem with Wren's two Guild boons");
    about((p) => /\bMott\b/i.test(p) && !p.startsWith("Wren"), "the problem with the two Motts");
    about((p) => /warden of the fen/i.test(p), "the problem with the two Warden of the Fen titles");
    expect(problems, "problems in the file").toHaveLength(4);
  },
);

rule(
  { req: ["IM-1", "NF-6"], ...M5 },
  "going past a limit is a problem: more than 10 characters in the account, or an absurdly long name",
  async () => {
    const { bram } = await bramWithAldric();
    for (let i = 1; i <= 8; i++) await bram.createCharacter({ name: `Spare ${i}`, className: "Mage", level: 1 });
    const two = {
      characters: [
        { character: { name: "Wren", className: "Rogue", level: 3 } },
        { character: { name: "Mott", className: "Mage", level: 2 } },
      ],
    };
    const { problems } = await bram.previewImport(json(two));
    expect(
      problems.filter((p) => p.includes("10 characters")),
      "the problem with 11 characters",
    ).toHaveLength(1);
    expect(problems, "problems in the file").toHaveLength(1);
    const one = { characters: [{ character: { name: "Wren", className: "Rogue", level: 3 } }] };
    expect((await bram.previewImport(json(one))).problems, "a tenth character").toEqual([]);

    const long = wrenFile([{ category: "consumables", name: "n".repeat(10_000) }]);
    const { store } = await emptyAccount("cass");
    const tooLong = (await store.previewImport(json(long))).problems;
    expect(
      tooLong.filter((p) => p.startsWith("Wren") && p.includes("name")),
      "the problem with the long name",
    ).toHaveLength(1);
    expect(tooLong.join("\n"), "the problems quoting the long name").not.toContain("n".repeat(200));
  },
);

rule(
  { req: ["IM-1", "NF-12"], ...M5 },
  "a file over 5 MB, or that isn't JSON, is refused as a whole, quoting none of it, and isn't reported",
  async () => {
    const { store } = await emptyAccount();
    const secret = "Made-up secret text";
    const big = json(
      wrenFile([
        { category: "consumables", name: "Ember Tonic", description: `${secret} ${"x".repeat(5 * 1024 * 1024)}` },
      ]),
    );
    const notJson = `{ "characters": [ ${secret}`;
    for (const [what, text] of [
      ["a file over 5 MB", big],
      ["a file that isn't JSON", notJson],
    ] as const) {
      const error = await store.previewImport(text).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error, what).toBeInstanceOf(ValidationError);
      expect(error, what).toMatchObject({ field: "file" });
      expect((error as Error).message, `the refusal of ${what}`).not.toContain(secret);
      expect(isReportable(error), `${what} reported to the maintainer`).toBe(false);
    }
    const justUnder = json(
      wrenFile([{ category: "consumables", name: "Ember Tonic", description: "x".repeat(4 * 1024 * 1024) }]),
    );
    const preview = await store.previewImport(justUnder);
    expect(
      preview.problems.every((p) => !/5 MB/.test(p)),
      "a 4 MB file's problems mentioning its size",
    ).toBe(true);
  },
);

rule(
  { req: ["IM-1", "NF-12"], ...M5 },
  "a file with problems is refused, not an error: importing it isn't reported, and the problems quote no typed text",
  async () => {
    const { store } = await emptyAccount();
    const file = wrenFile([{ category: "weapons", name: "Short Sword", hands: 3, notes: "Made-up private note" }]);
    const error = await store.importFile(json(file)).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error, "importing a file with a problem").toBeInstanceOf(ValidationError);
    expect(isReportable(error), "the refusal reported to the maintainer").toBe(false);
    expect((error as Error).message, "the refusal").not.toContain("Made-up private note");
  },
);

rule(
  { req: ["IM-1", "PV-1"], ...M5 },
  "importing needs someone signed in, and adds only to their own account",
  async () => {
    const { w, bram } = await bramWithAldric();
    const file = json(wrenFile([{ category: "consumables", name: "Ember Tonic" }]));
    const nobody = w.as(null);
    await expect(nobody.previewImport(file), "a preview with no one signed in").rejects.toThrow(AccessDeniedError);
    await expect(nobody.importFile(file), "an import with no one signed in").rejects.toThrow(AccessDeniedError);
    const cass = w.as("cass");
    await seedProfile(cass, "cass");
    await cass.importFile(file);
    expect(await characterNamed(cass, "Wren"), "Wren in Cass's account").toHaveLength(1);
    expect(await characterNamed(bram, "Wren"), "Wren in Bram's account").toEqual([]);
  },
);

// ---------------------------------------------------------------- what the guide offers

rule(
  { req: ["IM-1"], ...M5 },
  "the template holds one made-up character, and imports into an empty account with no problems",
  async () => {
    const { w, store } = await emptyAccount();
    const text = importTemplate(w.ref);
    const template = JSON.parse(text) as { characters: { character: { name: string } }[] };
    expect(template.characters, "characters in the template").toHaveLength(1);
    const name = template.characters[0]!.character.name;
    expect(["Aldric", "Isolde", "Brin"], "the template's character, a test fixture").not.toContain(name);
    expect((await store.previewImport(text)).problems, "problems in the template").toEqual([]);
    await store.importFile(text);
    expect(await characterNamed(store, name), `${name} in the account`).toHaveLength(1);
  },
);

rule(
  { req: ["IM-1"], ...M5 },
  "the JSON Schema describes the file's parts and lists the allowed values from the reference data",
  () => {
    const { ref } = world();
    const schema = importSchema(ref) as { type?: string; properties?: Record<string, unknown> };
    expect(schema.type, "the schema's type").toBe("object");
    expect(Object.keys(schema.properties ?? {}), "the schema's top-level fields").toEqual(
      expect.arrayContaining(["formatVersion", "characters", "titles"]),
    );
    const text = JSON.stringify(schema);
    const allowed = [
      ...["weapons", "armor", "skills", "allies", "consumables", "items", "components"],
      ...["Warrior", "Mage", "Rogue"],
      ...ref.slotKinds.filter((s) => !s.retired).map((s) => s.id),
      ...ref.rarities.filter((r) => !r.retired).map((r) => r.id),
    ];
    for (const value of allowed) expect(text, `the schema listing "${value}"`).toContain(`"${value}"`);
  },
);

rule(
  { req: ["IM-1"], ...M5 },
  "the JSON Schema's title names the format version; a copy saved from the app also names the app's version and the day",
  () => {
    const { ref } = world();
    const plain = importSchema(ref) as { title?: string; $comment?: string };
    expect(plain.title, "the guide's schema title").toBe("AWT Inventory import file, format 1");
    expect(plain.$comment, "the guide's schema comment").toBeUndefined();
    const saved = importSchema(ref, { appVersion: "9.8.7", day: "2026-06-13" }) as {
      title?: string;
      $comment?: string;
    };
    expect(saved.title, "the saved schema's title").toBe("AWT Inventory import file, format 1 (app 9.8.7)");
    expect(saved.$comment, "the saved schema's comment").toMatch(/9\.8\.7 on 2026-06-13/);
  },
);

/**
 * Where a value doesn't fit a JSON Schema as importSchema builds it: a field the schema
 * doesn't list, or a value outside its enum or const. An entry's schema is the one for its category.
 */
function outsideSchema(value: unknown, schema: Record<string, unknown>, path: string): string[] {
  if (Array.isArray(value)) {
    const items = schema.items as Record<string, unknown> | undefined;
    return items ? value.flatMap((v, i) => outsideSchema(v, items, `${path}[${i}]`)) : [];
  }
  if (Array.isArray(schema.oneOf)) {
    const branches = schema.oneOf as { properties?: Record<string, { const?: unknown }> }[];
    // Entries: the branch for the entry's category. Anything else: whichever branch it fits.
    if (branches.every((b) => b.properties?.category?.const !== undefined)) {
      const category = (value as { category?: unknown }).category;
      const branch = branches.find((b) => b.properties?.category?.const === category);
      return branch ? outsideSchema(value, branch, path) : [`${path}: no schema for category ${String(category)}`];
    }
    const fits = branches.some((b) => outsideSchema(value, b as Record<string, unknown>, path).length === 0);
    return fits ? [] : [`${path}: ${String(value)} fits none of its choices`];
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return [`${path}: ${String(value)} not allowed`];
  if ("const" in schema && schema.const !== value) return [`${path}: ${String(value)} not allowed`];
  if (
    schema.type === "integer" &&
    !(Number.isInteger(value) && (value as number) >= Number(schema.minimum ?? -Infinity))
  ) {
    return [`${path}: ${String(value)} not allowed`];
  }
  const properties = schema.properties as Record<string, Record<string, unknown>> | undefined;
  if (typeof value !== "object" || value === null || properties === undefined) return [];
  return Object.entries(value).flatMap(([key, v]) =>
    properties[key] === undefined
      ? [`${path}.${key}: not in the schema`]
      : outsideSchema(v, properties[key], `${path}.${key}`),
  );
}

rule(
  { req: ["IM-1", "EX-4"], ...M5 },
  "the JSON Schema covers everything a JSON export holds, so a backup fits it",
  async () => {
    const { w, bram, aldric } = await bramWithAldric({ full: true });
    await seedCharacter(bram, "isolde", { full: true });
    await bram.markUsed(aldric.entries.get("aldric-draught")!.id, { note: "raid" });
    await bram.addManualGrant(aldric.character.id, "DM ruling, Faire 2026", [{ kind: "cm", amount: 5 }]);
    await bram.addTitle({ name: "Keeper of Keys", scope: { level: "character", characterId: aldric.character.id } });
    const backup = JSON.parse(json(await bram.exportJson())) as unknown;
    expect(outsideSchema(backup, importSchema(w.ref), "file"), "what in Bram's backup the schema leaves out").toEqual(
      [],
    );
  },
);

rule(
  { req: ["IM-1", "RD-6"], ...M5 },
  "the skill list for importing names each skill that isn't retired, with its trees, classes and how many times it can be taken",
  () => {
    const { ref } = world();
    const names = importSkillNames(ref);
    expect(names.length, "skills in the list").toBe(ref.skills.filter((s) => !s.retired).length);
    const find = (name: string) => names.find((n) => n.name === name);
    expect(find("Veteran's Edge"), "Veteran's Edge").toEqual({
      name: "Veteran's Edge",
      trees: ["Bladework"],
      classes: ["Warrior"],
      maxTimes: 3,
    });
    expect(find("Moonlit Step"), "Moonlit Step").toEqual({
      name: "Moonlit Step",
      trees: ["Arcana", "Shadowcraft"],
      classes: ["Mage", "Rogue"],
      maxTimes: 1,
    });
    expect(find("Warden's Oath"), "Warden's Oath").toEqual({
      name: "Warden's Oath",
      trees: ["Warden"],
      classes: ["Warrior", "Rogue"],
      maxTimes: 1,
    });
    expect(find("Glimmer"), "the retired Glimmer").toBeUndefined();
  },
);
