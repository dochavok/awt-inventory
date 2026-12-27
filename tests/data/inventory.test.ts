// Inventory entries (section 5: IN-1 to IN-17), through the data layer. Skills
// are in tests/data/skills.test.ts; what entries grant, in grants.test.ts.
// A weapon's earlier extra damage field is no longer used (IN-3). Active items
// count toward their rarity's limit and level (EQ-10, EQ-11), when added, edited,
// made active or brought back by Undo.

import { expect } from "vitest";
import { NotFoundError, ValidationError } from "../../src/errors";
import { rule } from "../support/rule";
import { seedCharacter, seedProfile, world } from "../support/world";

async function bramWithAldric(options: { full?: boolean } = {}) {
  const w = world();
  const bram = w.as("bram");
  await seedProfile(bram, "bram");
  const aldric = await seedCharacter(bram, "aldric", options);
  const id = (fixtureId: string) => aldric.entries.get(fixtureId)!.id;
  return { w, bram, aldric, characterId: aldric.character.id, id };
}

// ---------------------------------------------------------------- fields (IN-1 to IN-7)

rule(
  { req: ["IN-1"], m: "M2" },
  "an entry has a name, a quantity (1 unless given), a description and notes",
  async () => {
    const { bram, characterId } = await bramWithAldric();
    const potion = await bram.addEntry(characterId, {
      category: "consumables",
      name: "Ember Tonic",
      description: "Made-up card text.",
      notes: "Bought at the made-up stall",
    });
    expect(await bram.entry(potion.id), "Ember Tonic as stored").toMatchObject({
      name: "Ember Tonic",
      quantity: 1,
      description: "Made-up card text.",
      notes: "Bought at the made-up stall",
    });
  },
);

rule({ req: ["IN-1"], m: "M2" }, "a name is required and a quantity must be a whole number of at least 1", async () => {
  const { bram, characterId } = await bramWithAldric();
  const blank = bram.addEntry(characterId, { category: "consumables", name: " " });
  await expect(blank, "an entry with a blank name").rejects.toMatchObject({ field: "name" });
  for (const quantity of [0, -2, 1.5]) {
    const attempt = bram.addEntry(characterId, { category: "consumables", name: "Ember Tonic", quantity });
    await expect(attempt, `quantity ${quantity}`).rejects.toThrow(ValidationError);
    await expect(attempt, `quantity ${quantity}`).rejects.toMatchObject({ field: "quantity" });
  }
});

rule(
  { req: ["IN-2", "RD-3"], m: "M2" },
  "a rarity must be one from the reference data that isn't retired",
  async () => {
    const { bram, characterId } = await bramWithAldric();
    const ok = await bram.addEntry(characterId, {
      category: "items",
      name: "Sun Charm",
      arcane: true,
      rarity: "cursed",
    });
    expect(await bram.entry(ok.id), "Sun Charm as stored").toMatchObject({ rarity: "cursed" });
    for (const rarity of ["made-up-rarity", "ancient"]) {
      const attempt = bram.addEntry(characterId, { category: "items", name: "Odd Charm", arcane: true, rarity });
      await expect(attempt, `rarity ${rarity}`).rejects.toMatchObject({ field: "rarity" });
    }
  },
);

rule({ req: ["IN-2"], m: "M2" }, "only weapons, armor and items can have a rarity", async () => {
  const { bram, characterId } = await bramWithAldric();
  const attempt = bram.addEntry(characterId, { category: "consumables", name: "Rare Tonic", rarity: "epic" } as never);
  await expect(attempt, "a consumable with a rarity").rejects.toMatchObject({ field: "rarity" });
});

rule(
  { req: ["IN-2"], m: "M2" },
  "item family suggestions are the user's earlier families and the common ones, not retired ones",
  async () => {
    const { bram, characterId } = await bramWithAldric();
    await bram.addEntry(characterId, { category: "allies", name: "Pip", active: false, itemFamily: "Hedge-born" });
    const suggestions = await bram.suggestions("itemFamily");
    expect([...suggestions].sort(), "item family suggestions").toEqual(["Emberforged", "Hedge-born", "Moonwoven"]);
  },
);

rule({ req: ["IN-2"], m: "M2" }, "any family can be typed, not only a suggested one", async () => {
  const { bram, characterId } = await bramWithAldric();
  const pip = await bram.addEntry(characterId, {
    category: "components",
    name: "Odd Twig",
    itemFamily: "Never Heard Of",
  });
  expect(pip.itemFamily, "Odd Twig's family").toBe("Never Heard Of");
});

rule({ req: ["IN-2", "PV-1"], m: "M2" }, "suggestions never include another user's typed values", async () => {
  const { w, bram } = await bramWithAldric();
  const cass = w.as("cass");
  await seedProfile(cass, "cass");
  const brin = await seedCharacter(cass, "brin");
  await cass.addEntry(brin.character.id, {
    category: "items",
    name: "Secret Thing",
    arcane: false,
    itemFamily: "Cass Only",
  });
  expect(await bram.suggestions("itemFamily"), "Bram's item family suggestions").not.toContain("Cass Only");
});

rule(
  { req: ["IN-3"], m: "M2" },
  "a weapon keeps its hands, range and weapon group; extra damage given as a field is refused",
  async () => {
    const { bram, characterId } = await bramWithAldric();
    const bow = await bram.addEntry(characterId, {
      category: "weapons",
      name: "Hunting Bow",
      hands: 2,
      range: "ranged",
      weaponGroup: "Bow",
    });
    expect(await bram.entry(bow.id), "Hunting Bow as stored").toMatchObject({
      hands: 2,
      range: "ranged",
      weaponGroup: "Bow",
    });
    expect((await bram.suggestions("weaponGroup")).sort(), "weapon group suggestions").toEqual(["Bow", "Sword"]);
    const withField = bram.addEntry(characterId, {
      category: "weapons",
      name: "Throwing Axe",
      hands: 1,
      range: "ranged",
      extraDamage: 1,
    } as never);
    await expect(withField, "a weapon added with an extra damage field").rejects.toThrow(ValidationError);
    await expect(withField, "the refusal of the extra damage field").rejects.toMatchObject({ field: "extraDamage" });
    await expect(withField, "the refusal points to Grants").rejects.toThrow(/Bonuses/);
  },
);

rule(
  { req: ["IN-3", "GR-13"], m: "M4" },
  "a weapon whose stored record still has the earlier extra damage field counts no damage from it; null for it is refused too",
  async () => {
    const { w, bram, characterId } = await bramWithAldric();
    const axe = await bram.addEntry(characterId, { category: "weapons", name: "Hand Axe", hands: 1, range: "melee" });
    expect((await bram.equip(axe.id, "off-hand")).outcome, "equipping the Hand Axe").toBe("allowed");
    // As an earlier version of the app stored it.
    Object.assign(w.db.entries.get(axe.id)!, { extraDamage: 2 });
    const totals = await bram.totals(characterId);
    expect(totals.damage.value, "Aldric's damage with the old field on the axe").toBe(1);
    expect(totals.damage.grants, "where Aldric's damage comes from").toEqual([]);
    const cleared = bram.updateEntry(axe.id, { extraDamage: null } as never);
    await expect(cleared, "clearing the old field with null").rejects.toMatchObject({ field: "extraDamage" });
    await expect(cleared, "the refusal points to Grants").rejects.toThrow(/Bonuses/);
    // The field is no longer used, so it never stops an edit.
    await bram.updateEntry(axe.id, { notes: "Old, but sharp." });
    const read = await bram.entry(axe.id);
    expect(read, "the Hand Axe as read").not.toHaveProperty("extraDamage");
    expect(read.notes, "the Hand Axe's notes after an edit").toBe("Old, but sharp.");
  },
);

rule(
  { req: ["IN-3", "EX-4"], m: "M4" },
  "a weapon's earlier extra damage field isn't in its category's list or in the JSON export",
  async () => {
    const { w, bram, characterId } = await bramWithAldric();
    const axe = await bram.addEntry(characterId, { category: "weapons", name: "Hand Axe", hands: 1, range: "melee" });
    // As an earlier version of the app stored it.
    Object.assign(w.db.entries.get(axe.id)!, { extraDamage: 2 });
    const listed = (await bram.listEntries(characterId, "weapons")).find((i) => i.entry.id === axe.id);
    expect(listed?.entry, "the Hand Axe in the weapons list").toMatchObject({ name: "Hand Axe", hands: 1 });
    expect(listed?.entry, "the Hand Axe in the weapons list").not.toHaveProperty("extraDamage");
    const file = await bram.exportJson();
    const exported = file.characters.find((c) => c.character.id === characterId)?.entries.find((e) => e.id === axe.id);
    expect(exported, "the Hand Axe in the export").toMatchObject({ name: "Hand Axe", hands: 1 });
    expect(exported, "the Hand Axe in the export").not.toHaveProperty("extraDamage");
    expect(JSON.stringify(file), "the export, anywhere").not.toContain("extraDamage");
  },
);

rule({ req: ["IN-4"], m: "M2" }, "armor's slot kind must be one from the reference data", async () => {
  const { bram, characterId } = await bramWithAldric();
  const shield = await bram.addEntry(characterId, { category: "armor", name: "Oak Shield", slotKind: "off-hand" });
  expect(shield.category === "armor" && shield.slotKind, "the shield's slot").toBe("off-hand");
  const attempt = bram.addEntry(characterId, { category: "armor", name: "Odd Plate", slotKind: "made-up-slot" });
  await expect(attempt, "armor for an unknown slot kind").rejects.toMatchObject({ field: "slotKind" });
});

rule({ req: ["IN-5"], m: "M2" }, "an item is arcane or not, and never has a paper-doll slot", async () => {
  const { bram, characterId } = await bramWithAldric();
  const charm = await bram.addEntry(characterId, { category: "items", name: "Owl Charm", arcane: true });
  expect(charm.category === "items" && charm.arcane, "Owl Charm is arcane").toBe(true);
  const attempt = bram.addEntry(characterId, {
    category: "items",
    name: "Odd Ring",
    arcane: false,
    slotKind: "ring-left",
  } as never);
  await expect(attempt, "an item with a paper-doll slot").rejects.toMatchObject({ field: "slotKind" });
});

rule({ req: ["IN-6"], m: "M2" }, "an ally keeps its type, its own hearts, and whether it's active", async () => {
  const { bram, characterId } = await bramWithAldric();
  const pip = await bram.addEntry(characterId, {
    category: "allies",
    name: "Pip",
    allyType: "sprite",
    hearts: 2,
    active: true,
  });
  expect(await bram.entry(pip.id), "Pip as stored").toMatchObject({ allyType: "sprite", hearts: 2, active: true });
  await bram.setActive(pip.id, false);
  expect(await bram.entry(pip.id), "Pip after making it inactive").toMatchObject({ active: false });
  expect((await bram.suggestions("allyType")).sort(), "ally type suggestions").toEqual(["ally", "familiar", "sprite"]);
});

rule(
  { req: ["IN-7"], m: "M2" },
  "component tier suggestions are the user's earlier tiers and the common ones",
  async () => {
    const { bram, characterId } = await bramWithAldric();
    await bram.addEntry(characterId, { category: "components", name: "Odd Moss", tier: "Homemade" });
    expect((await bram.suggestions("componentTier")).sort(), "component tier suggestions").toEqual([
      "Bright",
      "Faint",
      "Homemade",
      "Radiant",
    ]);
  },
);

// ---------------------------------------------------------------- editing and lists (IN-8, IN-9)

rule(
  { req: ["IN-8", "HI-2"], m: "M2" },
  "any field can be edited, and edits other than quantity aren't recorded",
  async () => {
    const { bram, characterId, id } = await bramWithAldric();
    const before = (await bram.history(characterId)).length;
    await bram.updateEntry(id("aldric-sword"), { name: "Duskfang Reforged", notes: "New notes", weaponGroup: "Blade" });
    expect(await bram.entry(id("aldric-sword")), "Duskfang after editing").toMatchObject({
      name: "Duskfang Reforged",
      notes: "New notes",
      weaponGroup: "Blade",
    });
    expect((await bram.history(characterId)).length, "number of history records after the edit").toBe(before);
  },
);

rule(
  { req: ["IN-8"], m: "M2" },
  "a field left undefined in an edit is unchanged, and empty text clears an optional one",
  async () => {
    const { bram, id } = await bramWithAldric();
    await bram.updateEntry(id("aldric-draught"), { notes: "Keep me" });
    await bram.updateEntry(id("aldric-draught"), { name: "Greater Draught", quantity: undefined, notes: undefined });
    expect(await bram.entry(id("aldric-draught")), "the draught after an edit leaving fields undefined").toMatchObject({
      name: "Greater Draught",
      quantity: 3,
      notes: "Keep me",
    });
    await bram.updateEntry(id("aldric-draught"), { notes: "" });
    expect((await bram.entry(id("aldric-draught"))).notes, "the notes after clearing them").toBeUndefined();
  },
);

rule(
  { req: ["IN-13", "HI-3"], m: "M2" },
  "a restore sits next to the use it undoes, even when the use was dated earlier",
  async () => {
    const { w, bram, characterId, id } = await bramWithAldric();
    w.clock.set("2026-06-15T02:30:00.000Z");
    const used = await bram.markUsed(id("aldric-draught"), { date: "2026-06-13T19:00:00.000Z" });
    w.clock.advanceSeconds(60);
    await bram.markUsed(id("aldric-shard"));
    const restored = await bram.restoreUsed(used.id);
    expect(restored.date, "the restore's date").toBe("2026-06-13T19:00:00.000Z");
    const order = (await bram.history(characterId)).map((r) => r.id);
    expect(order.indexOf(used.id) - order.indexOf(restored.id), "places between the restore and the use").toBe(1);
  },
);

rule({ req: ["IN-13", "NF-6"], m: "M2" }, "a restore can't take a quantity past its maximum", async () => {
  const { bram, id } = await bramWithAldric();
  const used = await bram.markUsed(id("aldric-draught"));
  await bram.updateEntry(id("aldric-draught"), { quantity: 9999 });
  await expect(bram.restoreUsed(used.id), "restoring a draught onto 9,999").rejects.toMatchObject({
    field: "quantity",
  });
  expect((await bram.entry(id("aldric-draught"))).quantity, "Healing Draughts").toBe(9999);
});

rule({ req: ["IN-14"], m: "M2" }, "an active ally is made inactive when part of it is given away", async () => {
  const { bram, characterId } = await bramWithAldric();
  const hounds = await bram.addEntry(characterId, {
    category: "allies",
    name: "Ash Hounds",
    active: true,
    quantity: 2,
  });
  await bram.markTraded(hounds.id, { kind: "given-away", quantity: 1 });
  const item = (await bram.listEntries(characterId, "allies")).find((a) => a.entry.id === hounds.id);
  expect(item?.entry.quantity, "Ash Hounds left").toBe(1);
  expect(item?.equipped, "Ash Hounds still active").toBe(false);
});

rule({ req: ["IN-9"], m: "M2" }, "a category lists its entries alphabetically, with active allies marked", async () => {
  const { bram, characterId } = await bramWithAldric();
  await bram.addEntry(characterId, { category: "allies", name: "Ash Hound", active: false });
  const allies = await bram.listEntries(characterId, "allies");
  expect(
    allies.map((a) => [a.entry.category !== "skills" && a.entry.name, a.equipped]),
    "Aldric's allies, in order, with active marked",
  ).toEqual([
    ["Ash Hound", false],
    ["Grey Fang", true],
    ["Old Mule", false],
  ]);
});

rule({ req: ["IN-9", "EQ-1"], m: "M4" }, "the armor list marks what's equipped", async () => {
  const { bram, characterId } = await bramWithAldric({ full: true });
  const armor = await bram.listEntries(characterId, "armor");
  expect(
    armor.map((a) => [a.entry.category !== "skills" && a.entry.name, a.equipped]),
    "Aldric's armor, in order, with equipped marked",
  ).toEqual([
    ["Ember Gauntlets", true],
    ["Hawkeye Helm", true],
    ["Ironclad Plate", true],
    ["Spare Cloak", false],
    ["Stridewalk Boots", true],
  ]);
});

// ---------------------------------------------------------------- gaining (IN-10, IN-11)

rule({ req: ["IN-10", "HI-1"], m: "M2" }, "adding an entry is recorded as acquired, with its quantity", async () => {
  const { w, bram, characterId } = await bramWithAldric();
  const tonic = await bram.addEntry(characterId, { category: "consumables", name: "Ember Tonic", quantity: 3 });
  const [latest] = await bram.history(characterId);
  expect(latest, "Aldric's newest history record").toMatchObject({
    event: "acquired",
    entryId: tonic.id,
    entryName: "Ember Tonic",
    category: "consumables",
    quantity: 3,
    date: w.clock.iso(),
  });
});

rule({ req: ["IN-10"], m: "M2" }, "raising a quantity from 3 to 5 is recorded as acquired 2", async () => {
  const { bram, characterId, id } = await bramWithAldric();
  await bram.updateEntry(id("aldric-draught"), { quantity: 5 });
  const [latest] = await bram.history(characterId);
  expect(latest, "the record of buying 2 more").toMatchObject({
    event: "acquired",
    entryId: id("aldric-draught"),
    quantity: 2,
  });
  expect((await bram.entry(id("aldric-draught"))).quantity, "Healing Draughts").toBe(5);
});

rule(
  { req: ["IN-11"], m: "M3" },
  "a gain can record where it came from and a link, kept with the history record",
  async () => {
    const { bram, characterId } = await bramWithAldric();
    await bram.addEntry(
      characterId,
      { category: "items", name: "Owl Charm", arcane: true },
      { source: "DM award", link: "https://discord.example.test/channels/1/2/3" },
    );
    const [latest] = await bram.history(characterId);
    expect(latest, "the acquired record").toMatchObject({
      event: "acquired",
      source: "DM award",
      link: "https://discord.example.test/channels/1/2/3",
    });
    expect((await bram.suggestions("acquisitionSource")).sort(), "acquisition source suggestions").toEqual([
      "DM award",
      "Quest",
      "Trade",
      "Vendor",
    ]);
  },
);

rule(
  { req: ["IN-11"], m: "M3" },
  "a gain's link must be a web address starting http:// or https://; anything else is refused, naming the link",
  async () => {
    const { bram, characterId } = await bramWithAldric();
    for (const link of [
      "mailto:bram@example.test",
      "ftp://files.example.test/charm",
      "javascript:void(0)",
      "data:text/plain,charm",
      "discord.example.test/channels/1/2/3",
      "https://",
      "http://[",
    ]) {
      const attempt = bram.addEntry(characterId, { category: "items", name: "Owl Charm", arcane: true }, { link });
      await expect(attempt, `a gain with the link ${link}`).rejects.toThrow(ValidationError);
      await expect(attempt, `a gain with the link ${link}`).rejects.toMatchObject({ field: "link" });
    }
    expect(
      (await bram.listEntries(characterId, "items")).filter(
        (e) => e.entry.category === "items" && e.entry.name === "Owl Charm",
      ),
      "Aldric's Owl Charms after the refused gains",
    ).toEqual([]);
    await bram.addEntry(
      characterId,
      { category: "items", name: "Owl Charm", arcane: true },
      { link: "HTTPS://discord.example.test/channels/1/2/3" },
    );
    const [latest] = await bram.history(characterId);
    expect(latest, "the acquired record with a capitalised https link").toMatchObject({
      event: "acquired",
      entryName: "Owl Charm",
      link: "HTTPS://discord.example.test/channels/1/2/3",
    });
  },
);

// ---------------------------------------------------------------- used and restored (IN-12, IN-13)

rule(
  { req: ["IN-12"], m: "M2" },
  "marking a Healing Draught used leaves 2 of 3, and records it with the note",
  async () => {
    const { bram, characterId, id } = await bramWithAldric();
    const record = await bram.markUsed(id("aldric-draught"), { note: "Saturday's raid" });
    expect((await bram.entry(id("aldric-draught"))).quantity, "Healing Draughts left").toBe(2);
    expect(record, "the used record").toMatchObject({
      event: "used",
      entryId: id("aldric-draught"),
      quantity: 1,
      note: "Saturday's raid",
    });
    expect((await bram.history(characterId))[0]?.id, "the newest record").toBe(record.id);
  },
);

rule(
  { req: ["IN-12", "IN-16"], m: "M2" },
  "using the last one takes the entry off the list but keeps it in the history",
  async () => {
    const { bram, characterId } = await bramWithAldric();
    const tonic = await bram.addEntry(characterId, { category: "consumables", name: "Ember Tonic" });
    const record = await bram.markUsed(tonic.id);
    const names = (await bram.listEntries(characterId, "consumables")).map(
      (e) => e.entry.category !== "skills" && e.entry.name,
    );
    expect(names, "Aldric's consumables").toEqual(["Healing Draught"]);
    expect(record.snapshot, "the snapshot kept for the used-up Ember Tonic").toMatchObject({
      name: "Ember Tonic",
      category: "consumables",
      quantity: 1,
    });
  },
);

rule({ req: ["IN-12"], m: "M2" }, "a component can be used, but a weapon can't", async () => {
  const { bram, id } = await bramWithAldric();
  await bram.markUsed(id("aldric-shard"));
  expect((await bram.entry(id("aldric-shard"))).quantity, "Ember Shards left").toBe(1);
  const attempt = bram.markUsed(id("aldric-sword"));
  await expect(attempt, "marking Duskfang used").rejects.toThrow(ValidationError);
  await expect(attempt, "marking Duskfang used").rejects.toThrow(/Duskfang/);
});

rule(
  { req: ["IN-13"], m: "M2" },
  "restoring a used record puts the draught back, recorded next to the original",
  async () => {
    const { bram, characterId, id } = await bramWithAldric();
    const used = await bram.markUsed(id("aldric-draught"));
    const restored = await bram.restoreUsed(used.id);
    expect((await bram.entry(id("aldric-draught"))).quantity, "Healing Draughts after restoring").toBe(3);
    expect(restored, "the restored record").toMatchObject({ event: "restored", restores: used.id, quantity: 1 });
    const events = (await bram.history(characterId)).slice(0, 2).map((r) => r.event);
    expect(events, "the two newest records").toEqual(["restored", "used"]);
  },
);

rule({ req: ["IN-13"], m: "M2" }, "restoring the last one used brings the entry back", async () => {
  const { bram, characterId } = await bramWithAldric();
  const tonic = await bram.addEntry(characterId, { category: "consumables", name: "Ember Tonic" });
  const used = await bram.markUsed(tonic.id);
  await bram.restoreUsed(used.id);
  const list = (await bram.listEntries(characterId, "consumables")).map((e) => [
    e.entry.category !== "skills" && e.entry.name,
    e.entry.quantity,
  ]);
  expect(list, "Aldric's consumables").toEqual([
    ["Ember Tonic", 1],
    ["Healing Draught", 3],
  ]);
});

rule(
  { req: ["IN-13"], m: "M2" },
  "a used record can be restored once only, and only a used record can be restored",
  async () => {
    const { bram, characterId, id } = await bramWithAldric();
    const used = await bram.markUsed(id("aldric-draught"));
    await bram.restoreUsed(used.id);
    await expect(bram.restoreUsed(used.id), "restoring it a second time").rejects.toThrow(ValidationError);
    const acquired = (await bram.history(characterId)).find((r) => r.event === "acquired")!;
    await expect(bram.restoreUsed(acquired.id), "restoring an acquired record").rejects.toThrow(ValidationError);
    expect((await bram.entry(id("aldric-draught"))).quantity, "Healing Draughts").toBe(3);
  },
);

// ---------------------------------------------------------------- traded, given away, deleted (IN-14 to IN-16)

rule(
  { req: ["IN-14", "IN-16"], m: "M2" },
  "trading all of an entry removes it and keeps a snapshot, with who to",
  async () => {
    const { bram, characterId, id } = await bramWithAldric();
    const record = await bram.markTraded(id("aldric-lantern"), { kind: "traded", note: "to Pell (made up)" });
    await expect(bram.entry(id("aldric-lantern")), "reading the traded lantern").rejects.toThrow(NotFoundError);
    expect(record, "the traded record").toMatchObject({
      event: "traded",
      quantity: 1,
      note: "to Pell (made up)",
      snapshot: { name: "Hooded Lantern", category: "items", quantity: 1 },
    });
    expect((await bram.history(characterId))[0]?.snapshot?.name, "the newest record's snapshot").toBe("Hooded Lantern");
  },
);

rule({ req: ["IN-14"], m: "M2" }, "giving away part of a quantity leaves the rest", async () => {
  const { bram, id } = await bramWithAldric();
  const record = await bram.markTraded(id("aldric-draught"), { kind: "given-away", quantity: 2 });
  expect(record, "the given-away record").toMatchObject({ event: "given-away", quantity: 2 });
  expect((await bram.entry(id("aldric-draught"))).quantity, "Healing Draughts left").toBe(1);
});

rule({ req: ["IN-14"], m: "M2" }, "trading more than the quantity is refused", async () => {
  const { bram, id } = await bramWithAldric();
  const attempt = bram.markTraded(id("aldric-draught"), { kind: "traded", quantity: 4 });
  await expect(attempt, "trading 4 of 3").rejects.toMatchObject({ field: "quantity" });
  expect((await bram.entry(id("aldric-draught"))).quantity, "Healing Draughts").toBe(3);
});

rule(
  { req: ["IN-13", "IN-14"], m: "M2" },
  "a draught marked used by mistake can be restored after the rest were given away",
  async () => {
    const { bram, characterId, id } = await bramWithAldric();
    const used = await bram.markUsed(id("aldric-draught"));
    await bram.markTraded(id("aldric-draught"), { kind: "given-away" });
    await expect(bram.entry(id("aldric-draught")), "reading the draught once all are gone").rejects.toThrow(
      NotFoundError,
    );
    await bram.restoreUsed(used.id);
    expect((await bram.entry(id("aldric-draught"))).quantity, "Healing Draughts after restoring").toBe(1);
    const consumables = (await bram.listEntries(characterId, "consumables")).map((e) => [
      e.entry.category !== "skills" && e.entry.name,
      e.entry.quantity,
    ]);
    expect(consumables, "Aldric's consumables").toEqual([["Healing Draught", 1]]);
  },
);

rule({ req: ["IN-14", "EQ-4"], m: "M4" }, "trading an equipped entry unequips it first", async () => {
  const { bram, characterId, id } = await bramWithAldric({ full: true });
  await bram.markTraded(id("aldric-helm"), { kind: "traded" });
  const head = (await bram.sheet(characterId)).equipped.filter((q) => q.slot === "head");
  expect(head, "what's in Aldric's Head slot").toEqual([]);
  expect((await bram.alerts(characterId)).length, "Aldric's alerts").toBe(0);
});

rule(
  { req: ["IN-16"], m: "M2" },
  "a snapshot keeps the description, notes, rarity and family as they were",
  async () => {
    const { bram, characterId } = await bramWithAldric();
    const charm = await bram.addEntry(characterId, {
      category: "items",
      name: "Owl Charm",
      arcane: true,
      rarity: "epic",
      itemFamily: "Moonwoven",
      description: "Made-up text.",
      notes: "My note",
    });
    const record = await bram.markTraded(charm.id, { kind: "given-away" });
    expect(record.snapshot, "Owl Charm's snapshot").toEqual({
      name: "Owl Charm",
      category: "items",
      description: "Made-up text.",
      notes: "My note",
      rarity: "epic",
      itemFamily: "Moonwoven",
      quantity: 1,
    });
  },
);

rule(
  { req: ["IN-15", "HI-4"], m: "M2" },
  "a hard delete leaves no trace: the entry and its history records go",
  async () => {
    const { bram, characterId } = await bramWithAldric();
    const tonic = await bram.addEntry(characterId, { category: "consumables", name: "Ember Tonic", quantity: 2 });
    await bram.markUsed(tonic.id);
    await bram.deleteEntry(tonic.id);
    await expect(bram.entry(tonic.id), "reading the deleted tonic").rejects.toThrow(NotFoundError);
    const mentions = (await bram.history(characterId)).filter(
      (r) => r.entryId === tonic.id || r.entryName === "Ember Tonic",
    );
    expect(mentions, "history records about the deleted tonic").toEqual([]);
    expect(
      (await bram.history(characterId)).some((r) => r.entryName === "Duskfang"),
      "Duskfang's record, still there",
    ).toBe(true);
  },
);

rule(
  { req: ["IN-15"], m: "M2" },
  "Undo brings a deleted entry back with its history, however long afterwards",
  async () => {
    const { w, bram, characterId, id } = await bramWithAldric();
    const before = await bram.history(characterId);
    const { undo } = await bram.deleteEntry(id("aldric-draught"));
    w.clock.advanceSeconds(60 * 60);
    await undo();
    expect((await bram.entry(id("aldric-draught"))).quantity, "Healing Draughts after Undo").toBe(3);
    expect(await bram.history(characterId), "Aldric's history after Undo").toEqual(before);
  },
);

rule({ req: ["IN-15"], m: "M2" }, "Undo no longer works once another change is made to that character", async () => {
  const { bram, id } = await bramWithAldric();
  const { undo } = await bram.deleteEntry(id("aldric-draught"));
  await bram.markUsed(id("aldric-shard"));
  await expect(undo(), "Undo after marking Aldric's shard used").rejects.toThrow(ValidationError);
  await expect(undo(), "the refusal names the draught").rejects.toThrow(/Healing Draught/);
  await expect(bram.entry(id("aldric-draught")), "reading the deleted draught").rejects.toThrow(NotFoundError);
});

rule({ req: ["IN-15"], m: "M2" }, "editing another of the character's entries ends Undo too", async () => {
  const { bram, id } = await bramWithAldric();
  const { undo, canUndo } = await bram.deleteEntry(id("aldric-draught"));
  expect(canUndo(), "Undo just after deleting").toBe(true);
  await bram.updateEntry(id("aldric-sword"), { notes: "Freshly sharpened." });
  expect(canUndo(), "Undo after editing Duskfang").toBe(false);
  await expect(undo(), "Undo after editing Duskfang").rejects.toThrow(/Aldric has changed since/);
});

rule({ req: ["IN-15"], m: "M2" }, "lowering another entry's quantity by editing it ends Undo too", async () => {
  const { bram, id } = await bramWithAldric();
  const { undo, canUndo } = await bram.deleteEntry(id("aldric-draught"));
  await bram.updateEntry(id("aldric-shard"), { quantity: 1 });
  expect(canUndo(), "Undo after lowering the Ember Shards to 1").toBe(false);
  await expect(undo(), "Undo after lowering the Ember Shards").rejects.toThrow(/Aldric has changed since/);
});

rule({ req: ["IN-15"], m: "M2" }, "a change to another of the user's characters doesn't end Undo", async () => {
  const { bram, id } = await bramWithAldric();
  const isolde = await seedCharacter(bram, "isolde");
  const { undo } = await bram.deleteEntry(id("aldric-draught"));
  await bram.updateCharacter(isolde.character.id, { notes: "Studies at the tower." });
  await bram.updateEntry(isolde.entries.get("isolde-orb")!.id, { notes: "Kept wrapped." });
  await undo();
  expect((await bram.entry(id("aldric-draught"))).quantity, "Aldric's Healing Draughts after Undo").toBe(3);
});

rule({ req: ["IN-8", "IN-6"], m: "M3" }, "an ally's hearts can be cleared when editing, with null", async () => {
  const { bram, characterId } = await bramWithAldric();
  const pip = await bram.addEntry(characterId, { category: "allies", name: "Pip", hearts: 3, active: false });
  await bram.updateEntry(pip.id, { hearts: null });
  expect(await bram.entry(pip.id), "Pip after clearing his hearts").not.toHaveProperty("hearts");
  expect(await bram.entry(pip.id), "Pip's other fields, unchanged").toMatchObject({
    name: "Pip",
    active: false,
  });
});

rule(
  { req: ["IN-8", "RD-3"], m: "M3" },
  "an entry whose rarity or slot has since been retired can still be edited, and keeps it",
  async () => {
    const { w, bram, characterId } = await bramWithAldric();
    const charm = await bram.addEntry(characterId, {
      category: "items",
      name: "Sun Charm",
      arcane: true,
      rarity: "cursed",
    });
    const cloak = await bram.addEntry(characterId, { category: "armor", name: "Tail Guard", slotKind: "tail" });
    // The maintainer retires both after the entries were added (RD-3).
    w.ref.rarities.find((r) => r.id === "cursed")!.retired = true;
    w.ref.slotKinds.find((s) => s.id === "tail")!.retired = true;
    await bram.updateEntry(charm.id, { notes: "Edited after Cursed was retired" });
    await bram.updateEntry(cloak.id, { notes: "Edited after Tail was retired" });
    expect(await bram.entry(charm.id), "Sun Charm after editing its notes").toMatchObject({
      rarity: "cursed",
      notes: "Edited after Cursed was retired",
    });
    expect(await bram.entry(cloak.id), "Tail Guard after editing its notes").toMatchObject({
      slotKind: "tail",
      notes: "Edited after Tail was retired",
    });
    const toRetired = bram.updateEntry(cloak.id, { slotKind: "cape" });
    await expect(toRetired, "moving Tail Guard to the retired Cape slot").rejects.toMatchObject({ field: "slotKind" });
  },
);

rule(
  { req: ["IN-11", "IN-8"], m: "M3" },
  "an edit that doesn't raise the quantity isn't refused for a source or link it wouldn't record",
  async () => {
    const { bram, characterId, id } = await bramWithAldric();
    const before = await bram.history(characterId);
    await bram.updateEntry(id("aldric-draught"), { notes: "Renamed at the faire" }, { link: "not a web address" });
    expect(await bram.entry(id("aldric-draught")), "Healing Draught after the edit").toMatchObject({
      notes: "Renamed at the faire",
      quantity: 3,
    });
    expect(await bram.history(characterId), "Aldric's history after an edit with no gain").toEqual(before);
    const raised = bram.updateEntry(id("aldric-draught"), { quantity: 4 }, { link: "not a web address" });
    await expect(raised, "raising the quantity with that link").rejects.toMatchObject({ field: "link" });
  },
);

// ---------------------------------------------------------------- active items (IN-17)

/** Aldric's items in list order, each with whether the list marks it equipped or active (IN-9). */
async function itemsMarked(bram: Awaited<ReturnType<typeof bramWithAldric>>["bram"], characterId: string) {
  return (await bram.listEntries(characterId, "items")).map((i) => [
    i.entry.category !== "skills" && i.entry.name,
    i.equipped,
  ]);
}

rule(
  { req: ["IN-17", "IN-9"], m: "M5" },
  "an item that isn't arcane is active unless made inactive, one added without the setting too, and the list marks it",
  async () => {
    const { bram, characterId, id } = await bramWithAldric();
    // The Hooded Lantern is added with no active setting, as items stored before it existed are.
    const rope = await bram.addEntry(characterId, { category: "items", name: "Silk Rope", arcane: false });
    const torch = await bram.addEntry(characterId, {
      category: "items",
      name: "Pine Torch",
      arcane: false,
      active: false,
    });
    expect(await itemsMarked(bram, characterId), "Aldric's items, the Amber Charm unequipped").toEqual([
      ["Amber Charm", false],
      ["Hooded Lantern", true],
      ["Pine Torch", false],
      ["Silk Rope", true],
    ]);
    await bram.setActive(id("aldric-lantern"), false);
    await bram.setActive(torch.id, true);
    await bram.updateEntry(rope.id, { active: false });
    expect(await bram.entry(rope.id), "Silk Rope after an edit making it inactive").toMatchObject({ active: false });
    expect(await itemsMarked(bram, characterId), "Aldric's items after the changes").toEqual([
      ["Amber Charm", false],
      ["Hooded Lantern", false],
      ["Pine Torch", true],
      ["Silk Rope", false],
    ]);
  },
);

rule(
  { req: ["IN-17"], m: "M5" },
  "an arcane item has no active setting: giving it one, or making it active, is refused, naming it",
  async () => {
    const { bram, characterId, id } = await bramWithAldric();
    const added = bram.addEntry(characterId, { category: "items", name: "Owl Charm", arcane: true, active: true });
    await expect(added, "adding an arcane Owl Charm marked active").rejects.toMatchObject({ field: "active" });
    const edited = bram.updateEntry(id("aldric-charm"), { active: false });
    await expect(edited, "editing the arcane Amber Charm to be inactive").rejects.toMatchObject({ field: "active" });
    const made = bram.setActive(id("aldric-charm"), true);
    await expect(made, "making the arcane Amber Charm active").rejects.toThrow(ValidationError);
    await expect(made, "the refusal for the Amber Charm").rejects.toThrow(/Amber Charm/);
    expect(await bram.entry(id("aldric-charm")), "the Amber Charm as stored").not.toHaveProperty("active");
  },
);

rule(
  { req: ["IN-17", "EQ-4"], m: "M5" },
  "making an item arcane or not arcane sets it active: an equipped charm made plain is unequipped and active",
  async () => {
    const { bram, aldric, characterId, id } = await bramWithAldric({ full: true });
    await bram.setActive(id("aldric-lantern"), false);
    await bram.updateEntry(id("aldric-lantern"), { arcane: true });
    expect(await bram.entry(id("aldric-lantern")), "the Hooded Lantern made arcane").not.toHaveProperty("active");
    await bram.updateEntry(id("aldric-lantern"), { arcane: false });
    await bram.updateEntry(id("aldric-charm"), { arcane: false });
    const sheet = await bram.sheet(aldric.character.id);
    expect(
      sheet.equipped.some((q) => q.entryId === id("aldric-charm")),
      "the Amber Charm still in an arcane slot",
    ).toBe(false);
    expect(await itemsMarked(bram, characterId), "Aldric's items, both made plain again").toEqual([
      ["Amber Charm", true],
      ["Hooded Lantern", true],
    ]);
  },
);

rule(
  { req: ["IN-17", "NF-3"], m: "M5" },
  "an arcane item left holding an active setting by two phones' changes can still be edited, and loses the setting",
  async () => {
    const { w, bram, id } = await bramWithAldric();
    // Phone A made the Amber Charm arcane while phone B made it inactive: both changes kept (NF-3).
    Object.assign(w.db.entries.get(id("aldric-charm"))!, { active: false });
    const edited = await bram.updateEntry(id("aldric-charm"), { notes: "Polished" });
    expect(edited.notes, "the Amber Charm's notes after the edit").toBe("Polished");
    expect(await bram.entry(id("aldric-charm")), "the Amber Charm as stored").not.toHaveProperty("active");
  },
);

rule(
  { req: ["IN-17", "NF-3"], m: "M5" },
  "an arcane item left holding an inactive setting by two phones' changes is active once made not arcane",
  async () => {
    const { w, bram, characterId, id } = await bramWithAldric();
    // Phone A made the Amber Charm arcane while phone B made it inactive: both changes kept (NF-3).
    Object.assign(w.db.entries.get(id("aldric-charm"))!, { active: false });
    await bram.updateEntry(id("aldric-charm"), { arcane: false });
    expect(await itemsMarked(bram, characterId), "Aldric's items, the Amber Charm made not arcane").toEqual([
      ["Amber Charm", true],
      ["Hooded Lantern", true],
    ]);
  },
);

rule(
  { req: ["IN-17", "IN-14"], m: "M5" },
  "an active item is made inactive when part of it is given away",
  async () => {
    const { bram, characterId } = await bramWithAldric();
    const ropes = await bram.addEntry(characterId, {
      category: "items",
      name: "Silk Rope",
      arcane: false,
      quantity: 2,
    });
    await bram.markTraded(ropes.id, { kind: "given-away", quantity: 1 });
    const item = (await bram.listEntries(characterId, "items")).find((i) => i.entry.id === ropes.id);
    expect([item?.entry.quantity, item?.equipped], "Silk Rope left, and whether it's active").toEqual([1, false]);
  },
);

// ---------------------------------------------------------------- active items and rarity (EQ-10, EQ-11)

rule(
  { req: ["EQ-10", "IN-17"], m: "M5" },
  "a Legendary item that isn't arcane, added while Duskfang is equipped, is added inactive, saying why; an Epic one is active",
  async () => {
    const { bram, characterId } = await bramWithAldric({ full: true });
    const idol = await bram.addEntry(characterId, {
      category: "items",
      name: "Sun Idol",
      rarity: "legendary",
      arcane: false,
    });
    expect(idol.inactiveBecause, "why the Sun Idol was added inactive").toBe(
      "Legendary allows 1 equipped or active at once, and Duskfang is.",
    );
    expect(await bram.entry(idol.id), "the Sun Idol as stored").toMatchObject({ active: false });
    expect(await bram.entry(idol.id), "the Sun Idol as stored").not.toHaveProperty("inactiveBecause");
    const rope = await bram.addEntry(characterId, {
      category: "items",
      name: "Silk Rope",
      rarity: "epic",
      arcane: false,
    });
    expect(rope.inactiveBecause, "the Epic Silk Rope's reason to be inactive").toBeUndefined();
    expect(await itemsMarked(bram, characterId), "Aldric's items").toEqual([
      ["Amber Charm", true],
      ["Hooded Lantern", true],
      ["Silk Rope", true],
      ["Sun Idol", false],
    ]);
  },
);

rule(
  { req: ["EQ-10", "IN-17"], m: "M5" },
  "making a Legendary item active while Duskfang is equipped is refused, naming both, by an edit or the switch; once Duskfang is unequipped it's allowed",
  async () => {
    const { bram, characterId, id } = await bramWithAldric({ full: true });
    const idol = await bram.addEntry(characterId, {
      category: "items",
      name: "Sun Idol",
      rarity: "legendary",
      arcane: false,
      active: false,
    });
    expect(idol.inactiveBecause, "the Sun Idol added inactive by choice").toBeUndefined();
    const refusal = "Sun Idol can't be made active: Legendary allows 1 equipped or active at once, and Duskfang is.";
    const edited = bram.updateEntry(idol.id, { active: true });
    await expect(edited, "ticking Active on the Sun Idol").rejects.toThrow(ValidationError);
    await expect(edited, "ticking Active on the Sun Idol").rejects.toMatchObject({ field: "active", message: refusal });
    const switched = bram.setActive(idol.id, true);
    await expect(switched, "making the Sun Idol active").rejects.toMatchObject({ field: "active", message: refusal });
    expect(await bram.entry(idol.id), "the Sun Idol after both refusals").toMatchObject({ active: false });
    await bram.unequip(id("aldric-sword"));
    await bram.setActive(idol.id, true);
    expect(await bram.entry(idol.id), "the Sun Idol once Duskfang is unequipped").toMatchObject({ active: true });
    const blocked = await bram.equip(id("aldric-sword"), "main-hand");
    expect([blocked.outcome, blocked.block?.reason], "equipping Duskfang with the Sun Idol active").toEqual([
      "blocked",
      "rarity-limit",
    ]);
    expect(blocked.block?.message, "the block names the Sun Idol").toContain("Sun Idol");
  },
);

rule(
  { req: ["EQ-10", "IN-17", "GR-3"], m: "M5" },
  "an item's own Legendary allowance doesn't let it in: made active by an edit or the switch, it's refused the same way",
  async () => {
    const { bram, characterId } = await bramWithAldric({ full: true });
    const idol = await bram.addEntry(characterId, {
      category: "items",
      name: "Sun Idol",
      rarity: "legendary",
      arcane: false,
      active: false,
      grants: [{ kind: "allowance", rarity: "legendary", amount: 1 }],
    });
    const refusal = "Sun Idol can't be made active: Legendary allows 1 equipped or active at once, and Duskfang is.";
    await expect(bram.updateEntry(idol.id, { active: true }), "ticking Active on the Sun Idol").rejects.toMatchObject({
      field: "active",
      message: refusal,
    });
    await expect(bram.setActive(idol.id, true), "making the Sun Idol active").rejects.toMatchObject({
      field: "active",
      message: refusal,
    });
    expect(await bram.entry(idol.id), "the Sun Idol after both refusals").toMatchObject({ active: false });
  },
);

rule(
  { req: ["EQ-10", "IN-17"], m: "M5" },
  "an edit that would make an item count beyond the limit saves it inactive, saying why: a rarity changed to Legendary, or an arcane one made plain",
  async () => {
    const { bram, characterId } = await bramWithAldric({ full: true });
    const rope = await bram.addEntry(characterId, {
      category: "items",
      name: "Silk Rope",
      rarity: "epic",
      arcane: false,
    });
    const why = "Legendary allows 1 equipped or active at once, and Duskfang is.";
    const relabelled = await bram.updateEntry(rope.id, { rarity: "legendary" });
    expect(relabelled.inactiveBecause, "why the Silk Rope made Legendary was saved inactive").toBe(why);
    expect(await bram.entry(rope.id), "the Silk Rope as stored").toMatchObject({ rarity: "legendary", active: false });
    const orb = await bram.addEntry(characterId, {
      category: "items",
      name: "Star Orb",
      rarity: "legendary",
      arcane: true,
    });
    expect(orb.inactiveBecause, "the arcane Star Orb, unequipped, added").toBeUndefined();
    // The form sends Active ticked when an item is made not arcane (IN-17).
    const plain = await bram.updateEntry(orb.id, { arcane: false, active: true });
    expect(plain.inactiveBecause, "why the Star Orb made not arcane was saved inactive").toBe(why);
    expect(await bram.entry(orb.id), "the Star Orb as stored").toMatchObject({ arcane: false, active: false });
  },
);

rule(
  { req: ["EQ-10", "EQ-4"], m: "M5" },
  "an equipped helm edited to Legendary while Duskfang is equipped is unequipped, saying why; an edit keeping Duskfang's rarity leaves it equipped",
  async () => {
    const { bram, aldric, characterId, id } = await bramWithAldric({ full: true });
    const equippedIds = async () => (await bram.sheet(characterId)).equipped.map((q) => q.entryId);
    const helm = await bram.updateEntry(id("aldric-helm"), { rarity: "legendary" });
    expect([helm.unequippedBecause, helm.inactiveBecause], "why the Hawkeye Helm was unequipped").toEqual([
      "Legendary allows 1 equipped or active at once, and Duskfang is.",
      undefined,
    ]);
    expect(await bram.entry(id("aldric-helm")), "the Hawkeye Helm as stored").toMatchObject({ rarity: "legendary" });
    expect(await equippedIds(), "Aldric's equipped entries").not.toContain(id("aldric-helm"));
    expect(await bram.alerts(aldric.character.id), "Aldric's alerts").toEqual([]);
    const sword = await bram.updateEntry(id("aldric-sword"), { notes: "Oiled" });
    expect(sword.unequippedBecause, "Duskfang after an edit to its notes").toBeUndefined();
    expect(await equippedIds(), "Aldric's equipped entries after editing Duskfang").toContain(id("aldric-sword"));
  },
);

rule(
  { req: ["EQ-11", "EQ-4"], q: ["Q5"], m: "M5" },
  "an equipped dagger edited to a rarity above Brin's level is unequipped, saying why",
  async () => {
    const w = world();
    const bram = w.as("bram");
    await seedProfile(bram, "bram");
    const brin = await seedCharacter(bram, "brin", { full: true });
    const dagger = brin.entries.get("brin-dagger")!.id;
    const edited = await bram.updateEntry(dagger, { rarity: "cursed" });
    expect(edited.unequippedBecause, "why Thornneedle was unequipped").toBe(
      "Cursed items need level 10, and Brin is level 8.",
    );
    expect(
      (await bram.sheet(brin.character.id)).equipped.map((q) => q.entryId),
      "Brin's equipped entries",
    ).not.toContain(dagger);
  },
);

rule(
  { req: ["EQ-10", "EQ-8", "SK-7"], m: "M5" },
  "losing Warden's Oath with a Legendary item active raises a Legendary alert naming it, and the item can still be edited",
  async () => {
    const { bram, characterId } = await bramWithAldric({ full: true });
    const oath = await bram.addSkill(characterId, { skillId: "wardens-oath", howGained: "quest", levelGained: 22 });
    const idol = await bram.addEntry(characterId, {
      category: "items",
      name: "Sun Idol",
      rarity: "legendary",
      arcane: false,
    });
    expect(idol.inactiveBecause, "the Sun Idol added with Warden's Oath's allowance").toBeUndefined();
    await bram.deleteEntry(oath.entry.id);
    expect(
      (await bram.alerts(characterId)).map((a) => a.message),
      "Aldric's alerts",
    ).toEqual([
      "Legendary: 2 equipped or active, 1 allowed. The extra allowance came from Warden's Oath, which you deleted.",
    ]);
    const edited = await bram.updateEntry(idol.id, { notes: "Kept on the mantel" });
    expect([edited.notes, edited.inactiveBecause], "the Sun Idol after an edit to its notes").toEqual([
      "Kept on the mantel",
      undefined,
    ]);
    expect(await bram.entry(idol.id), "the Sun Idol as stored").not.toHaveProperty("active", false);
  },
);

rule(
  { req: ["EQ-10", "EQ-8"], m: "M5" },
  "while a rarity is over its limit, equipping another of it is refused as over the limit, saying how many to clear",
  async () => {
    const { bram, characterId } = await bramWithAldric({ full: true });
    const oath = await bram.addSkill(characterId, { skillId: "wardens-oath", howGained: "quest", levelGained: 22 });
    await bram.addEntry(characterId, { category: "items", name: "Sun Idol", rarity: "legendary", arcane: false });
    await bram.deleteEntry(oath.entry.id);
    const crown = await bram.addEntry(characterId, {
      category: "armor",
      name: "Sun Crown",
      slotKind: "neck",
      rarity: "legendary",
    });
    const check = await bram.equip(crown.id, "neck");
    expect([check.outcome, check.block?.reason, check.block?.about], "equipping the Sun Crown").toEqual([
      "blocked",
      "over-limit",
      "legendary",
    ]);
    expect(check.block?.message, "the over-limit block").toBe(
      "Legendary: 2 equipped or active, 1 allowed. Unequip or make inactive 1 to clear the alert.",
    );
  },
);

rule(
  { req: ["EQ-11", "IN-17"], q: ["Q5"], m: "M5" },
  "below a rarity's minimum level, an item that isn't arcane is added inactive, saying why, and can't be made active, even with no limit",
  async () => {
    const w = world();
    // Cursed with a minimum level and no limit, as a rarity may be once Q5 is answered.
    delete w.ref.rarities.find((r) => r.id === "cursed")!.limit;
    const bram = w.as("bram");
    await seedProfile(bram, "bram");
    const brin = await seedCharacter(bram, "brin");
    const ring = await bram.addEntry(brin.character.id, {
      category: "items",
      name: "Bitter Charm",
      rarity: "cursed",
      arcane: false,
    });
    expect(ring.inactiveBecause, "why Brin's Bitter Charm was added inactive").toBe(
      "Cursed items need level 10, and Brin is level 8.",
    );
    expect(await bram.entry(ring.id), "the Bitter Charm as stored").toMatchObject({ active: false });
    await expect(bram.setActive(ring.id, true), "making the Bitter Charm active").rejects.toMatchObject({
      field: "active",
      message: "Bitter Charm can't be made active: Cursed items need level 10, and Brin is level 8.",
    });
    await bram.updateCharacter(brin.character.id, { level: 10 });
    await bram.setActive(ring.id, true);
    expect(await bram.entry(ring.id), "the Bitter Charm at level 10").toMatchObject({ active: true });
  },
);

rule(
  { req: ["EQ-10", "IN-15"], m: "M5" },
  "undoing the delete of an active Legendary item brings it back inactive if Duskfang has taken the limit meanwhile",
  async () => {
    const { w, bram, characterId, id } = await bramWithAldric({ full: true });
    await bram.unequip(id("aldric-sword"));
    const idol = await bram.addEntry(characterId, {
      category: "items",
      name: "Sun Idol",
      rarity: "legendary",
      arcane: false,
    });
    const deleted = await bram.deleteEntry(idol.id);
    // On Bram's other phone, which doesn't end this phone's Undo (IN-15).
    const otherPhone = w.as("bram");
    expect((await otherPhone.equip(id("aldric-sword"), "main-hand")).outcome, "equipping Duskfang again").toBe(
      "allowed",
    );
    await deleted.undo();
    expect(await bram.entry(idol.id), "the Sun Idol brought back").toMatchObject({ active: false });
    expect(await bram.alerts(characterId), "Aldric's alerts").toEqual([]);
  },
);
