// Search and export (section 10: SE-1 to SE-3, EX-1 to EX-5), through the
// data layer. The PDF is checked as data (SheetDocument) and as a file.

import { PDFArray, PDFDocument, PDFRawStream, StandardFonts, decodePDFRawStream } from "pdf-lib";
import { expect } from "vitest";
import { rule } from "../support/rule";
import { seedCharacter, seedProfile, world } from "../support/world";

async function bramWithTwo(options: { full?: boolean; showSkillText?: boolean } = {}) {
  const w = world({ showSkillText: options.showSkillText ?? false });
  const bram = w.as("bram");
  await seedProfile(bram, "bram");
  const aldric = await seedCharacter(bram, "aldric", options);
  const isolde = await seedCharacter(bram, "isolde", options);
  return { w, bram, aldric, isolde };
}

// ---------------------------------------------------------------- search (SE)

rule(
  { req: ["SE-1"], m: "M3" },
  "searching a character finds entries by name, description and notes, skills included, with their category",
  async () => {
    const { bram, aldric } = await bramWithTwo();
    const id = aldric.character.id;
    await bram.updateEntry(aldric.entries.get("aldric-lantern")!.id, {
      description: "Made-up text about a dusk lamp.",
    });
    await bram.updateEntry(aldric.entries.get("aldric-shard")!.id, { notes: "Trade at dusk" });
    const results = await bram.search("dusk", { characterId: id });
    expect(results.map((r) => [r.name, r.category, r.matched]).sort(), "Aldric's results for dusk").toEqual([
      ["Duskfang", "weapons", ["name"]],
      ["Ember Shard", "components", ["notes"]],
      ["Hooded Lantern", "items", ["description"]],
    ]);
    const skills = await bram.search("guard", { characterId: id });
    expect(
      skills.map((r) => [r.name, r.category]),
      "Aldric's results for guard",
    ).toEqual([["Iron Guard", "skills"]]);
  },
);

rule(
  { req: ["SE-1", "SE-2"], m: "M3" },
  "searching one character finds nothing from the user's other characters; searching all of them does",
  async () => {
    const { bram, aldric } = await bramWithTwo();
    expect(await bram.search("orb", { characterId: aldric.character.id }), "Aldric's results for orb").toEqual([]);
    const everywhere = await bram.search("orb", { allCharacters: true });
    expect(
      everywhere.map((r) => `${r.characterName}: ${r.name}`),
      "results for orb across Bram's characters",
    ).toEqual(["Isolde: Glass Orb"]);
  },
);

rule({ req: ["SE-1"], m: "M3" }, "searching a character finds a skill by its notes", async () => {
  const { bram, aldric } = await bramWithTwo();
  const id = aldric.character.id;
  await bram.addSkill(id, {
    skillId: "twin-fangs",
    howGained: "other",
    levelGained: 1,
    notes: "Practised at moonrise",
  });
  const results = await bram.search("moonrise", { characterId: id });
  expect(
    results.map((r) => [r.name, r.category, r.matched]),
    "Aldric's results for moonrise",
  ).toEqual([["Twin Fangs", "skills", ["notes"]]]);
});

rule({ req: ["SE-1"], m: "M3" }, "search ignores case and matches the start of a word as it's typed", async () => {
  const { bram, aldric } = await bramWithTwo();
  for (const query of ["D", "Du", "DUSKF"]) {
    const names = (await bram.search(query, { characterId: aldric.character.id })).map((r) => r.name);
    expect(names, `Aldric's results for "${query}"`).toContain("Duskfang");
  }
});

rule(
  { req: ["SE-1"], m: "M3" },
  "search matches inside a word too, with matches at the start of a word first",
  async () => {
    const { bram, aldric } = await bramWithTwo();
    const id = aldric.character.id;
    await bram.addSkill(id, { skillId: "twin-fangs", howGained: "other", levelGained: 1 });
    const names = (await bram.search("fang", { characterId: id })).map((r) => r.name);
    expect(names, `Aldric's results for "fang", in order`).toEqual(["Grey Fang", "Twin Fangs", "Duskfang"]);
  },
);

rule(
  { req: ["SE-1"], m: "M3" },
  "with several words typed, a result comes first only if every word starts a word",
  async () => {
    const { bram, aldric } = await bramWithTwo();
    const id = aldric.character.id;
    await bram.addEntry(id, { category: "consumables", name: "Rune Fang" });
    const names = (await bram.search("fang r", { characterId: id })).map((r) => r.name);
    // In Grey Fang, "r" is only inside "grey".
    expect(names, `Aldric's results for "fang r", in order`).toEqual(["Rune Fang", "Grey Fang"]);
  },
);

rule({ req: ["SE-1"], m: "M3" }, "search ignores accents, however the phone wrote them", async () => {
  const { bram, aldric } = await bramWithTwo();
  const id = aldric.character.id;
  // é written as e plus an accent mark, as some keyboards and pasted text do.
  await bram.addEntry(id, { category: "consumables", name: "Cafe\u0301 Tonic" });
  for (const query of ["caf\u00e9", "cafe\u0301", "af\u00e9", "cafe", "CAFE", "cafe tonic"]) {
    const names = (await bram.search(query, { characterId: id })).map((r) => r.name);
    expect(names, `Aldric's results for "${query}"`).toEqual(["Cafe\u0301 Tonic"]);
  }
  // An accent in the middle of a word doesn't split it.
  await bram.addEntry(id, { category: "consumables", name: "Re\u0301sine Salve" });
  const resine = (await bram.search("resine", { characterId: id })).map((r) => r.name);
  expect(resine, `Aldric's results for "resine"`).toEqual(["Re\u0301sine Salve"]);
  // The usual way: é stored as one character.
  await bram.addEntry(id, { category: "consumables", name: "Cr\u00e8me Draught" });
  const creme = (await bram.search("creme", { characterId: id })).map((r) => r.name);
  expect(creme, `Aldric's results for "creme"`).toEqual(["Cr\u00e8me Draught"]);
  // A mark that makes a different letter (Japanese が is not か) still counts.
  await bram.addEntry(id, { category: "consumables", name: "\u304c\u304d Charm" });
  expect(await bram.search("\u304b\u304d", { characterId: id }), `Aldric's results for "\u304b\u304d"`).toEqual([]);
});

rule({ req: ["SE-1"], m: "M3" }, "with several words typed, each must be in the same field", async () => {
  const { bram, aldric } = await bramWithTwo();
  const id = aldric.character.id;
  await bram.updateEntry(aldric.entries.get("aldric-shard")!.id, { notes: "Trade at dusk" });
  const together = await bram.search("trade dusk", { characterId: id });
  expect(
    together.map((r) => [r.name, r.matched]),
    `Aldric's results for "trade dusk"`,
  ).toEqual([["Ember Shard", ["notes"]]]);
  // "shard" is only in its name and "dusk" only in its notes.
  expect(await bram.search("shard dusk", { characterId: id }), `Aldric's results for "shard dusk"`).toEqual([]);
});

rule(
  { req: ["SE-1", "SE-2"], m: "M3" },
  "searching all characters puts matches at the start of a word first, whichever character has them",
  async () => {
    const { bram, aldric } = await bramWithTwo();
    await bram.addEntry(aldric.character.id, { category: "consumables", name: "Absorbing Salve" });
    const results = await bram.search("orb", { allCharacters: true });
    expect(
      results.map((r) => `${r.characterName}: ${r.name}`),
      `results for "orb" across Bram's characters, in order`,
    ).toEqual(["Isolde: Glass Orb", "Aldric: Absorbing Salve"]);
  },
);

rule(
  { req: ["SE-2", "CH-5"], m: "M3" },
  "searching all characters includes retired ones, and each result names its character",
  async () => {
    const { bram, aldric } = await bramWithTwo();
    await bram.retireCharacter(aldric.character.id);
    const results = await bram.search("o", { allCharacters: true });
    const pairs = results.map((r) => `${r.characterName}: ${r.name}`);
    expect(pairs, "results across Bram's characters").toEqual(
      expect.arrayContaining(["Aldric: Old Mule", "Isolde: Glass Orb"]),
    );
  },
);

rule({ req: ["SE-3"], m: "M3" }, "a category list can be filtered by rarity and by item family", async () => {
  const { bram, aldric } = await bramWithTwo();
  const id = aldric.character.id;
  const epic = await bram.listEntries(id, "armor", { rarity: "epic" });
  expect(
    epic.map((e) => e.entry.category !== "skills" && e.entry.name),
    "Aldric's Epic armor",
  ).toEqual(["Ironclad Plate"]);
  const ember = await bram.listEntries(id, "armor", { itemFamily: "Emberforged" });
  expect(
    ember.map((e) => e.entry.category !== "skills" && e.entry.name),
    "Aldric's Emberforged armor",
  ).toEqual(["Ember Gauntlets"]);
});

rule({ req: ["SE-3"], m: "M4" }, "a category list can be filtered to what's equipped", async () => {
  const { bram, aldric } = await bramWithTwo({ full: true });
  const worn = await bram.listEntries(aldric.character.id, "armor", { equipped: true });
  expect(
    worn.map((e) => e.entry.category !== "skills" && e.entry.name),
    "Aldric's equipped armor",
  ).toEqual(["Ember Gauntlets", "Hawkeye Helm", "Ironclad Plate", "Stridewalk Boots"]);
});

// ---------------------------------------------------------------- printable sheet (EX-1 to EX-3)

rule(
  { req: ["EX-1"], m: "M3" },
  "the sheet for one character has its name, class, level, categories, skills, titles and notes",
  async () => {
    const { bram, aldric } = await bramWithTwo();
    const sheet = await bram.printableSheet({
      characterIds: [aldric.character.id],
      includeSkillText: false,
      paper: "letter",
    });
    expect(
      sheet.characters.map((c) => c.name),
      "characters on the sheet",
    ).toEqual(["Aldric"]);
    const page = sheet.characters[0]!;
    expect([page.className, page.level, page.notes], "Aldric's class, level and notes").toEqual([
      "Warrior",
      25,
      "Made-up test character.",
    ]);
    const consumables = page.categories.find((c) => c.category === "consumables")?.entries;
    expect(consumables, "Aldric's consumables with quantities").toEqual([{ name: "Healing Draught", quantity: 3 }]);
    const edge = page.skills.find((s) => s.name === "Veteran's Edge");
    expect(edge, "Veteran's Edge on the sheet").toMatchObject({ usage: "passive", tier: "normal" });
    expect(page.titles, "Aldric's titles").toEqual([{ name: "Friend of the Forest", description: "Made-up title." }]);
  },
);

rule({ req: ["EX-1", "CH-5"], m: "M3" }, "the sheet for all characters leaves out retired ones", async () => {
  const { bram, isolde } = await bramWithTwo();
  await bram.createCharacter({ name: "Wren", className: "Rogue", level: 3 });
  await bram.retireCharacter(isolde.character.id);
  const sheet = await bram.printableSheet({ characterIds: "all", includeSkillText: false, paper: "a4" });
  expect(sheet.characters.map((c) => c.name).sort(), "characters on the sheet").toEqual(["Aldric", "Wren"]);
});

rule(
  { req: ["EX-1", "SK-2"], m: "M3" },
  "skill text is on the sheet only when ticked, and only while card text is turned on",
  async () => {
    const shown = await bramWithTwo({ showSkillText: true });
    const spark = async (b: typeof shown, includeSkillText: boolean) =>
      (
        await b.bram.printableSheet({ characterIds: [b.isolde.character.id], includeSkillText, paper: "letter" })
      ).characters[0]!.skills.find((s) => s.name === "Spark");
    expect((await spark(shown, false))?.text, "Spark's text, not ticked").toBeUndefined();
    expect((await spark(shown, true))?.text, "Spark's text, ticked").toBe(
      "Made-up card text for tests: a small burst of sparks.",
    );
    const hidden = await bramWithTwo({ showSkillText: false });
    expect((await spark(hidden, true))?.text, "Spark's text, ticked, with card text turned off").toBeUndefined();
  },
);

rule(
  { req: ["EX-1"], m: "M4" },
  "once totals exist, the sheet shows them with their breakdowns, and what's equipped",
  async () => {
    const { bram, aldric } = await bramWithTwo({ full: true });
    const page = (
      await bram.printableSheet({ characterIds: [aldric.character.id], includeSkillText: false, paper: "letter" })
    ).characters[0]!;
    const cm = page.totals?.find((t) => t.label === "CM");
    expect(cm?.value, "Aldric's CM on the sheet").toBe(170);
    expect(
      cm?.lines.map((l) => [l.label, l.value]),
      "Aldric's CM lines on the sheet",
    ).toEqual([
      ["Combat Bonus", 63],
      ["Armor", 71],
      ["Weapons", 15],
      ["Skills", 11],
      ["Ally", 10],
    ]);
    expect(page.equipped, "Aldric's equipped entries on the sheet").toEqual(
      expect.arrayContaining([
        { slot: "Chest", entry: "Ironclad Plate" },
        { slot: "Main hand", entry: "Duskfang" },
        { slot: "Arcane", entry: "Amber Charm" },
      ]),
    );
  },
);

rule(
  { req: ["EX-1", "EQ-9"], m: "M5" },
  "the sheet's Equipped list marks what needs a permission the character lacks, and only that",
  async () => {
    const { bram, isolde } = await bramWithTwo({ full: true });
    const characterId = isolde.character.id;
    const bow = await bram.addEntry(characterId, {
      category: "weapons",
      name: "Hunting Bow",
      hands: 2,
      range: "ranged",
    });
    await bram.equip(bow.id, "both-hands");
    const print = { characterIds: [characterId], includeSkillText: false, paper: "letter" as const };
    const page = (await bram.printableSheet(print)).characters[0]!;
    expect(page.equipped, "Isolde's equipped entries on the sheet").toEqual(
      expect.arrayContaining([
        { slot: "Main hand", entry: "Hunting Bow", marks: ["Needs Weapon Use", "Needs Ranged Weapon Use"] },
        { slot: "Arcane", entry: "Glass Orb" },
      ]),
    );
    const text = (await pdfPageTexts((await bram.printablePdf(print)).bytes)).join("\n");
    expect(text, "Isolde's PDF page, the bow's line").toContain(
      "Main hand: Hunting Bow (Needs Weapon Use, Needs Ranged Weapon Use)",
    );
    expect(text, "Isolde's PDF page, the orb's line").toMatch(/Arcane: Glass Orb$/m);
  },
);

rule(
  { req: ["EX-1", "GR-7", "GR-11"], q: ["Q12"], m: "M4" },
  "a Rogue's Stealth Bonus with dice counts its number in CM on the sheet, saying its dice are with the combat dice",
  async () => {
    const w = world();
    const row = w.ref.levelChart.Rogue.levels.find((l) => l.level === 8)!;
    row.classBonusDice = "1d4";
    row.dice = "1d20 + 1d4";
    const cass = w.as("cass");
    await seedProfile(cass, "cass");
    const brin = await seedCharacter(cass, "brin");
    const page = (
      await cass.printableSheet({ characterIds: [brin.character.id], includeSkillText: false, paper: "letter" })
    ).characters[0]!;
    const total = (label: string) => page.totals?.find((t) => t.label === label);
    expect(total("CM")?.value, "Brin's CM on the sheet").toBe(16);
    expect(
      total("CM")?.lines.map((l) => [l.label, l.value]),
      "Brin's CM lines on the sheet",
    ).toEqual([["Stealth Bonus", "16 (its 1d4 is in the combat dice)"]]);
    expect(total("Combat dice")?.value, "Brin's combat dice on the sheet").toBe("1d20 + 1d4 + 1d4 (Stealth Bonus)");
  },
);

rule(
  { req: ["EX-1", "GR-13"], m: "M4" },
  "the sheet shows damage with where it comes from: the base, then each extra damage that counts",
  async () => {
    const w = world();
    const bram = w.as("bram");
    await seedProfile(bram, "bram");
    const aldric = await seedCharacter(bram, "aldric", { full: true });
    const title = (await bram.listTitles()).find((t) => t.name === "Friend of the Forest")!;
    await bram.addGrant({ titleId: title.id }, { kind: "extra-damage", amount: 1, damageType: "fire" });
    const page = (
      await bram.printableSheet({ characterIds: [aldric.character.id], includeSkillText: false, paper: "letter" })
    ).characters[0]!;
    const damage = page.totals?.find((t) => t.label === "Damage");
    expect(damage?.value, "Aldric's damage on the sheet").toBe("4 hearts");
    expect(
      damage?.lines.map((l) => [l.label, l.value]),
      "where Aldric's damage comes from on the sheet",
    ).toEqual([
      ["base", 1],
      ["+2 hearts", "from Duskfang"],
      ["+1 heart fire", "from Title: Friend of the Forest"],
    ]);
  },
);

rule(
  { req: ["EX-1", "GR-13", "GR-4"], m: "M4" },
  "a situational extra damage isn't added to the sheet's damage or listed in its lines",
  async () => {
    const w = world();
    const bram = w.as("bram");
    await seedProfile(bram, "bram");
    const aldric = await seedCharacter(bram, "aldric", { full: true });
    await bram.addManualGrant(aldric.character.id, "Shrine blessing", [
      { kind: "extra-damage", amount: 3, damageType: "radiant", condition: "vs Undead" },
    ]);
    const page = (
      await bram.printableSheet({ characterIds: [aldric.character.id], includeSkillText: false, paper: "letter" })
    ).characters[0]!;
    const damage = page.totals?.find((t) => t.label === "Damage");
    expect(damage?.value, "Aldric's damage on the sheet, the blessing not added").toBe("3 hearts");
    expect(
      damage?.lines.map((l) => [l.label, l.value]),
      "where Aldric's damage comes from on the sheet, the blessing not listed",
    ).toEqual([
      ["base", 1],
      ["+2 hearts", "from Duskfang"],
    ]);
  },
);

/** A manual grant with one situational grant for each total (GR-4), none of which counts. */
const SHRINE_BLESSING = [
  { kind: "cm", amount: 5, condition: "vs Evil" },
  { kind: "mitigation", amount: 2, condition: "vs fire" },
  { kind: "hearts", amount: 1, condition: "while raging" },
  { kind: "die", die: "1d6", condition: "vs Undead" },
  { kind: "extra-damage", amount: 3, damageType: "radiant", condition: "vs Undead" },
] as const;

rule(
  { req: ["EX-1", "GR-4"], m: "M4" },
  "the sheet lists each total's situational grants and dice under it, as the character's page words them, none added in",
  async () => {
    const w = world();
    const bram = w.as("bram");
    await seedProfile(bram, "bram");
    const aldric = await seedCharacter(bram, "aldric", { full: true });
    const sheetTotals = async () =>
      (await bram.printableSheet({ characterIds: [aldric.character.id], includeSkillText: false, paper: "letter" }))
        .characters[0]!.totals!;
    const before = await sheetTotals();
    await bram.addManualGrant(aldric.character.id, "Shrine blessing", [...SHRINE_BLESSING]);
    const after = await sheetTotals();
    expect(
      after.map((t) => [t.label, t.value]),
      "Aldric's totals on the sheet, the blessing not added in",
    ).toEqual(before.map((t) => [t.label, t.value]));
    // Each total's situational lines: what Aldric already had (his skills'), then the blessing's.
    const added = (label: string) => {
      const was = before.find((t) => t.label === label)!.situational;
      const now = after.find((t) => t.label === label)!.situational;
      expect(now.slice(0, was.length), `Aldric's situational ${label} from before, still listed`).toEqual(was);
      return now.slice(was.length);
    };
    expect(added("CM"), "the blessing's situational CM on the sheet").toEqual([
      "Shrine blessing · Other · +5 · vs Evil",
    ]);
    expect(added("Mitigation"), "the blessing's situational mitigation on the sheet").toEqual([
      "Shrine blessing · Other · +2 · vs fire",
    ]);
    expect(added("Max hearts"), "the blessing's situational max hearts on the sheet").toEqual([
      "Shrine blessing · Other · +1 · while raging",
    ]);
    expect(added("Combat dice"), "the blessing's situational dice on the sheet").toEqual([
      "1d6 (Shrine blessing, vs Undead)",
    ]);
    expect(added("Damage"), "the blessing's situational damage on the sheet").toEqual([
      "+3 hearts radiant (Manual bonus: Shrine blessing, vs Undead)",
    ]);
  },
);

rule(
  { req: ["EX-1", "GR-4"], m: "M4" },
  "the PDF prints a total's situational grants under it, marked as not added in, one to a line",
  async () => {
    const w = world();
    const bram = w.as("bram");
    await seedProfile(bram, "bram");
    const aldric = await seedCharacter(bram, "aldric", { full: true });
    await bram.addManualGrant(aldric.character.id, "Shrine blessing", [...SHRINE_BLESSING]);
    const page = (
      await bram.printableSheet({ characterIds: [aldric.character.id], includeSkillText: false, paper: "letter" })
    ).characters[0]!;
    const pdf = await bram.printablePdf({
      characterIds: [aldric.character.id],
      includeSkillText: false,
      paper: "letter",
    });
    const lines = (await pdfPageTexts(pdf.bytes))[0]!.split("\n");
    // The `count` lines printed straight after a total's own.
    const under = (label: string, count: number) => {
      const at = lines.findIndex((l) => l.startsWith(`${label}: `));
      expect(at, `Aldric's ${label} line in the PDF`).toBeGreaterThanOrEqual(0);
      return lines.slice(at + 1, at + 1 + count);
    };
    for (const label of ["CM", "Mitigation", "Max hearts", "Combat dice", "Damage"]) {
      const situational = page.totals!.find((t) => t.label === label)!.situational;
      expect(situational, `Aldric's situational ${label}, the blessing's included`).toContainEqual(
        expect.stringContaining("Shrine blessing"),
      );
      expect(under(label, situational.length + 1), `what the PDF prints under Aldric's ${label}`).toEqual([
        "Situational, not added in:",
        ...situational,
      ]);
    }
  },
);

rule({ req: ["EX-1"], m: "M3" }, "the PDF prints on Letter or A4 paper", async () => {
  const { bram, aldric } = await bramWithTwo();
  for (const [paper, size] of [
    ["letter", [612, 792]],
    ["a4", [595.28, 841.89]],
  ] as const) {
    const pdf = await bram.printablePdf({ characterIds: [aldric.character.id], includeSkillText: false, paper });
    const doc = await PDFDocument.load(pdf.bytes);
    const { width, height } = doc.getPage(0).getSize();
    expect([Math.round(width), Math.round(height)], `the ${paper} page size in points`).toEqual(size.map(Math.round));
    expect(doc.getPageCount(), `pages in the ${paper} PDF`).toBe(pdf.pageCount);
  }
});

rule(
  { req: ["EX-2"], m: "M3" },
  "the PDF is a file named for the character and the date, ready to save to the phone",
  async () => {
    const { bram, aldric } = await bramWithTwo();
    const pdf = await bram.printablePdf({
      characterIds: [aldric.character.id],
      includeSkillText: false,
      paper: "letter",
    });
    expect(pdf.mimeType, "the file type").toBe("application/pdf");
    expect(pdf.fileName, "the file name").toMatch(/^Aldric.*2026-06-13.*\.pdf$/);
    expect(new TextDecoder().decode(pdf.bytes.slice(0, 5)), "the file's first bytes").toBe("%PDF-");
  },
);

rule({ req: ["EX-3"], m: "M3" }, "every page of the sheet shows when it was created", async () => {
  const { w, bram } = await bramWithTwo();
  const sheet = await bram.printableSheet({ characterIds: "all", includeSkillText: false, paper: "letter" });
  expect(sheet.createdAt, "when the sheet was created").toBe(w.clock.iso());
  expect(sheet.pageFooter, "the footer on every page").toMatch(/2026-06-13|13 June 2026|June 13, 2026|Jun 13, 2026/);
});

/**
 * The text drawn on each page of a PDF, one string per page, read from the pages' content
 * streams (the hex strings the standard fonts draw with Tj), so blank pages read as "".
 */
async function pdfPageTexts(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => {
    const contents = page.node.Contents();
    const streams =
      contents instanceof PDFArray ? contents.asArray().map((ref) => doc.context.lookup(ref)) : [contents];
    return streams
      .map((stream) => {
        if (!(stream instanceof PDFRawStream)) return "";
        const operators = new TextDecoder("latin1").decode(decodePDFRawStream(stream).decode());
        return [...operators.matchAll(/<([0-9A-Fa-f]*)>\s*Tj/g)]
          .map((m) =>
            new TextDecoder("latin1").decode(Uint8Array.from(m[1]!.match(/../g) ?? [], (h) => parseInt(h, 16))),
          )
          .join("\n");
      })
      .join("\n");
  });
}

rule(
  { req: ["EX-1", "EX-3"], m: "M3" },
  "the PDF's pages show the sheet itself, and every page shows when it was created",
  async () => {
    const { bram } = await bramWithTwo({ showSkillText: true });
    const pdf = await bram.printablePdf({ characterIds: "all", includeSkillText: true, paper: "letter" });
    const pages = await pdfPageTexts(pdf.bytes);
    expect(pages.length, "pages in the PDF for Aldric and Isolde").toBeGreaterThanOrEqual(2);
    expect(pages.length, "pages read from the PDF").toBe(pdf.pageCount);
    pages.forEach((text, i) => {
      expect(text, `page ${i + 1}'s creation date`).toMatch(/Created (Jun 13, 2026|13 Jun 2026|2026-06-13)/);
      expect(text, `page ${i + 1}'s page number`).toContain(`Page ${i + 1} of ${pages.length}`);
    });
    const first = pages[0]!;
    for (const text of ["Aldric", "Warrior, level 25", "Healing Draught", "Friend of the Forest"]) {
      expect(first, `page 1 showing ${text}`).toContain(text);
    }
    expect(first, "page 1, Aldric's, showing Isolde").not.toContain("Isolde");
    const isolde = pages.find((text) => text.includes("Isolde"));
    expect(isolde, "Isolde's page").toBeDefined();
    expect(isolde, "Isolde's page showing Spark's card text").toContain("a small burst of sparks");
  },
);

rule(
  { req: ["EX-1", "SK-2"], m: "M3" },
  "card text with hearts (♥) is printed with the heart symbol, not a question mark",
  async () => {
    const { bram, isolde } = await bramWithTwo({ showSkillText: true });
    await bram.addSkill(isolde.character.id, { skillId: "ember-heart", howGained: "level-up", levelGained: 5 });
    const print = { characterIds: [isolde.character.id], includeSkillText: true, paper: "letter" as const };
    const ember = (await bram.printableSheet(print)).characters[0]!.skills.find((s) => s.name === "Ember Heart");
    expect(ember?.text, "Ember Heart's text on Isolde's sheet").toBe(
      "Made-up card text for tests: heal 2♥, up to your maximum ♥s.",
    );
    const page = (await pdfPageTexts((await bram.printablePdf(print)).bytes)).join("\n");
    // The standard Symbol font draws the heart; in its encoding the heart is byte 0xA9, which
    // reads back here as "©". Each run of one font is its own piece of text.
    expect(page, "Isolde's page showing Ember Heart's text").toMatch(/heal 2\s*©\s*, up to your maximum\s*©\s*s\./);
    expect(page, "Isolde's page, with no heart printed as ?").not.toMatch(/2\?|maximum \?/);
  },
);

/** Aldric with his grants and equipment, and what his PDF prints: its lines, and as one text where long lines wrap. */
async function aldricPrinted() {
  const { bram, aldric } = await bramWithTwo({ full: true });
  const characterId = aldric.character.id;
  const lines = async () => {
    const pdf = await bram.printablePdf({ characterIds: [characterId], includeSkillText: false, paper: "letter" });
    return (await pdfPageTexts(pdf.bytes)).join("\n").split("\n");
  };
  return { bram, aldric, characterId, lines, text: async () => (await lines()).join(" ") };
}

rule(
  { req: ["EX-1", "EQ-5"], m: "M5" },
  "the sheet lists the empty slots together, and says where an extra slot comes from, empty or not",
  async () => {
    const { bram, aldric, characterId, lines, text } = await aldricPrinted();
    await bram.addManualGrant(characterId, "Shrine pact", [{ kind: "slots", slotKind: "back", amount: 1 }]);
    await bram.equip(aldric.entries.get("aldric-cloak")!.id, "back");
    expect(await lines(), "Aldric's standard Back slot").toContain("Back: Spare Cloak");
    expect(await text(), "Aldric's empty slots").toContain(
      "Empty: Shoulder, Neck, Back 2 (from Manual bonus: Shrine pact), Right Hand (Ring), Left Hand (Ring), " +
        "Pants, Belt, Relic, Tail, Off hand Arcane",
    );
    const pack = await bram.addEntry(characterId, { category: "armor", name: "Traveller's Pack", slotKind: "back" });
    await bram.equip(pack.id, "back");
    expect(await lines(), "Aldric's extra Back slot, filled").toContain(
      "Back 2: Traveller's Pack (from Manual bonus: Shrine pact)",
    );
    expect(await text(), "Aldric's empty slots, Back 2 filled").toContain("Empty: Shoulder, Neck, Right Hand (Ring),");
  },
);

rule(
  { req: ["EX-1", "EQ-6", "EQ-7"], m: "M5" },
  "the sheet says how many arcane slots are used and allowed, and where they come from",
  async () => {
    const { bram, isolde } = await bramWithTwo({ full: true });
    await bram.addManualGrant(isolde.character.id, "Shrine pact", [{ kind: "arcane-slots", amount: 1 }]);
    const pdf = await bram.printablePdf({
      characterIds: [isolde.character.id],
      includeSkillText: false,
      paper: "letter",
    });
    expect((await pdfPageTexts(pdf.bytes)).join(" ").replaceAll("\n", " "), "Isolde's arcane slots").toContain(
      "Arcane slots: 1 of 6 used (3 to start, 2 from the level chart, 1 from Manual bonus: Shrine pact)",
    );
  },
);

rule(
  { req: ["EX-1", "IN-9", "IN-17"], m: "M5" },
  "the sheet marks active allies and active items that aren't arcane, and nothing else",
  async () => {
    const { bram, characterId, lines } = await aldricPrinted();
    await bram.addEntry(characterId, { category: "items", name: "Silk Rope", arcane: false, active: false });
    const printed = await lines();
    for (const line of ["1 x Grey Fang (active)", "1 x Hooded Lantern (active)"]) {
      expect(printed, "what's active on Aldric's sheet").toContain(line);
    }
    // An inactive ally and item, an arcane item and a weapon in their slots, and a consumable.
    for (const line of ["1 x Old Mule", "1 x Silk Rope", "1 x Amber Charm", "1 x Duskfang", "3 x Healing Draught"]) {
      expect(printed, "what isn't active on Aldric's sheet").toContain(line);
    }
  },
);

rule(
  { req: ["EX-1", "GR-2", "GR-6"], m: "M5" },
  "the sheet lists manual grants with their reasons and everything they grant, and the effects that apply with their sources",
  async () => {
    const { bram, characterId, lines } = await aldricPrinted();
    const before = await lines();
    for (const heading of ["Manual bonuses", "Effects"]) {
      expect(before, `Aldric's sheet with no ${heading}`).not.toContain(heading);
    }
    await bram.addManualGrant(characterId, "DM ruling, Faire 2026", [
      { kind: "cm", amount: 2 },
      { kind: "permission", permission: "dual-wielding" },
      { kind: "allowance", rarity: "legendary", amount: 1 },
    ]);
    await bram.addManualGrant(characterId, "Shrine pact", [
      { kind: "effect", effect: "resistance", text: "fire", condition: "at night" },
    ]);
    const printed = await lines();
    const after = (heading: string, count: number) => {
      const at = printed.indexOf(heading);
      expect(at, `the ${heading} heading on Aldric's sheet`).toBeGreaterThanOrEqual(0);
      return printed.slice(at + 1, at + 1 + count);
    };
    expect(after("Manual bonuses", 2), "Aldric's manual grants on the sheet").toEqual([
      "DM ruling, Faire 2026: CM +2 · Permission: Dual Wielding · +1 Legendary allowance",
      "Shrine pact: Resistance: fire (at night)",
    ]);
    expect(after("Effects", 1), "Aldric's effects on the sheet").toEqual([
      "Resistance: fire (at night) · Manual bonus: Shrine pact",
    ]);
  },
);

rule(
  { req: ["EX-1", "EQ-8"], m: "M5" },
  "the sheet shows over-limit alerts as the character's page words them, the lost grant named, and none without one",
  async () => {
    const { bram, aldric, characterId, lines, text } = await aldricPrinted();
    expect(await lines(), "Aldric's sheet with nothing over its limit").not.toContain("Over the limit");
    const sash = await bram.addEntry(characterId, {
      category: "items",
      name: "Wayfarer's Sash",
      arcane: false,
      grants: [{ kind: "slots", slotKind: "back", amount: 1 }],
    });
    const pack = await bram.addEntry(characterId, { category: "armor", name: "Traveller's Pack", slotKind: "back" });
    await bram.equip(aldric.entries.get("aldric-cloak")!.id, "back");
    await bram.equip(pack.id, "back");
    await bram.markTraded(sash.id, { kind: "traded" });
    const printed = await text();
    const [alert, ...more] = await bram.alerts(characterId);
    expect(more, "Aldric's other alerts").toEqual([]);
    expect(alert!.message, "Aldric's alert").toContain("Wayfarer's Sash, which you traded");
    expect(printed, "Aldric's alert on the sheet").toContain(`Over the limit ${alert!.message}`);
  },
);

rule(
  { req: ["EX-1"], m: "M5" },
  "a section's heading is never the last line of a page, with what it's about on the next",
  async () => {
    const { bram } = await bramWithTwo();
    const wren = await bram.createCharacter({ name: "Wren", className: "Rogue", level: 3 });
    await bram.addManualGrant(wren.id, "Shrine pact", [{ kind: "cm", amount: 2 }]);
    const pageEnds: string[] = [];
    const pageLengths: number[] = [];
    // One more line each time, so the Manual grants heading passes the foot of the first page.
    for (let items = 1; items <= 45; items++) {
      await bram.addEntry(wren.id, { category: "items", name: `Trinket ${items}`, arcane: false, active: false });
      const pdf = await bram.printablePdf({ characterIds: [wren.id], includeSkillText: false, paper: "letter" });
      const first = (await pdfPageTexts(pdf.bytes))[0]!.split("\n");
      // The last line before the footer.
      const lines = first.findIndex((line) => line.startsWith("Created "));
      pageEnds.push(first[lines - 1]!);
      pageLengths.push(lines);
    }
    expect(pageEnds, "page 1 ending with the grant itself, while it fits").toContain("Shrine pact: CM +2");
    expect(pageEnds.at(-1), "page 1's last line, once the items fill it").toMatch(/^1 x Trinket/);
    expect(pageEnds, "the last lines of Wren's page 1").not.toContain("Manual bonuses");
    // It moves only when it must: the last time both still fit, page 1 was full but for what the
    // heading's size and the gap above it take.
    const lastFit = pageEnds.lastIndexOf("Shrine pact: CM +2");
    expect(pageLengths[lastFit], "lines on page 1, the last time the grant is on it").toBeGreaterThanOrEqual(
      pageLengths.at(-1)! - 2,
    );
  },
);

rule(
  { req: ["EX-1"], m: "M3" },
  "line breaks in notes, title descriptions and card text are kept in the PDF, not printed as question marks",
  async () => {
    const w = world({ showSkillText: true });
    w.ref.skills.find((s) => s.id === "shadow-step")!.text = "Card line one.\nCard line two.";
    const bram = w.as("bram");
    await seedProfile(bram, "bram");
    const lineSeparator = String.fromCharCode(0x2028); // As some apps paste a line break.
    const notes = `Met the ferryman.\nOwes me a boat.\r\n\r\nAsk again${lineSeparator}at dusk.`;
    const wren = await bram.createCharacter({ name: "Wren", className: "Rogue", level: 3, notes });
    await bram.addSkill(wren.id, { skillId: "shadow-step", howGained: "starting", levelGained: 1 });
    await bram.addTitle({ name: "Made-up Title", description: "Title line one.\nTitle line two." });
    const pdf = await bram.printablePdf({ characterIds: [wren.id], includeSkillText: true, paper: "letter" });
    const lines = (await pdfPageTexts(pdf.bytes)).join("\n").split("\n");
    for (const [what, first, count, expected] of [
      ["Wren's notes", "Met the ferryman.", 4, ["Met the ferryman.", "Owes me a boat.", "Ask again", "at dusk."]],
      ["the title's description", "Title line one.", 2, ["Title line one.", "Title line two."]],
      ["Shadow Step's card text", "Card line one.", 2, ["Card line one.", "Card line two."]],
    ] as const) {
      const at = lines.findIndex((line) => line.includes(first));
      expect(lines.slice(at, at + count), `the lines of ${what}`).toEqual(expected);
    }
    expect(lines.join("\n"), "Wren's sheet").not.toContain("?");
    // The blank line draws nothing, so it shows only in how far apart the lines around it are.
    const at = lines.indexOf("Met the ferryman.");
    const heights = (await pdfLineHeights(pdf.bytes)).slice(at, at + 4);
    const gaps = heights.slice(1).map((y, i) => heights[i]! - y);
    const steps = gaps.map((gap) => Number((gap / gaps[0]!).toFixed(2)));
    expect(steps, "how many lines down each line of Wren's notes is").toEqual([1, 2, 1]);
  },
);

rule({ req: ["EX-1"], m: "M3" }, "every kind of line break an app may paste starts a new line in the PDF", async () => {
  const { bram } = await bramWithTwo();
  // Line feed, vertical tab (Word's), form feed, carriage return, next line, line and paragraph separators.
  const breaks = [0x0a, 0x0b, 0x0c, 0x0d, 0x85, 0x2028, 0x2029];
  const notes = breaks.map((code, i) => `line ${i}${String.fromCharCode(code)}`).join("") + "the end";
  const wren = await bram.createCharacter({ name: "Wren", className: "Rogue", level: 3, notes });
  const pdf = await bram.printablePdf({ characterIds: [wren.id], includeSkillText: false, paper: "letter" });
  const lines = (await pdfPageTexts(pdf.bytes))[0]!.split("\n");
  expect(lines.slice(lines.indexOf("Notes") + 1, -1), "Wren's notes on the sheet").toEqual([
    ...breaks.map((_, i) => `line ${i}`),
    "the end",
  ]);
});

/** How far up page 1 each piece of text is drawn, in points, in pdfPageTexts's order. */
async function pdfLineHeights(bytes: Uint8Array): Promise<number[]> {
  const doc = await PDFDocument.load(bytes);
  const contents = doc.getPage(0).node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => doc.context.lookup(ref)) : [contents];
  return streams.flatMap((stream) => {
    if (!(stream instanceof PDFRawStream)) return [];
    const operators = new TextDecoder("latin1").decode(decodePDFRawStream(stream).decode());
    return [...operators.matchAll(/ ([\d.]+) Tm\s+<[0-9A-Fa-f]*>\s*Tj/g)].map((m) => Number(m[1]));
  });
}

rule(
  { req: ["EX-1"], m: "M3" },
  "blank lines before and after a character's notes aren't printed, so they add no pages",
  async () => {
    const { bram } = await bramWithTwo();
    const notes = `${"\n".repeat(60)}Met the ferryman.${"\n".repeat(60)}`;
    const wren = await bram.createCharacter({ name: "Wren", className: "Rogue", level: 3, notes });
    const pdf = await bram.printablePdf({ characterIds: [wren.id], includeSkillText: false, paper: "letter" });
    expect(pdf.pageCount, "pages in Wren's sheet").toBe(1);
    const lines = (await pdfPageTexts(pdf.bytes))[0]!.split("\n");
    expect(lines.slice(lines.indexOf("Notes"), lines.indexOf("Notes") + 2), "Wren's notes on the sheet").toEqual([
      "Notes",
      "Met the ferryman.",
    ]);
  },
);

rule(
  { req: ["EX-1"], m: "M3" },
  "a word too long for a line, such as a link, is carried on over the next lines, all of it on the page",
  async () => {
    const { bram } = await bramWithTwo();
    const link = `https://example.test/${"made-up-page/".repeat(20)}end`;
    const wren = await bram.createCharacter({
      name: "Wren",
      className: "Rogue",
      level: 3,
      notes: `See ${link} for more`,
    });
    const pdf = await bram.printablePdf({ characterIds: [wren.id], includeSkillText: false, paper: "letter" });
    const lines = (await pdfPageTexts(pdf.bytes))[0]!.split("\n");
    const notes = lines.slice(lines.indexOf("Notes") + 1).filter((line) => !line.startsWith("Created "));
    expect(notes.join(""), "Wren's notes on the sheet, joined up").toBe(`See${link} for more`);
    // Letter's 612 points, less the margins and the notes' indent.
    const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
    for (const line of notes) {
      expect(font.widthOfTextAtSize(line, 11), `the width of "${line}"`).toBeLessThanOrEqual(612 - 48 * 2 - 12);
    }
    expect(notes.length, "lines of Wren's notes, none broken early").toBe(5);
  },
);

// ---------------------------------------------------------------- JSON export (EX-4)

rule(
  { req: ["EX-4"], m: "M3" },
  "the JSON export holds everything in the account, with its format version",
  async () => {
    const { bram, aldric } = await bramWithTwo();
    await bram.markUsed(aldric.entries.get("aldric-draught")!.id, { note: "raid" });
    const file = await bram.exportJson();
    expect(Object.keys(file).sort(), "the export's top-level fields").toEqual([
      "characters",
      "exportedAt",
      "formatVersion",
      "profile",
      "titles",
      "todo",
    ]);
    expect(file.formatVersion, "the format version").toBe(1);
    expect(file.profile, "the profile in the export").toEqual({ displayName: "Bramblewick" });
    expect(file.characters.map((c) => c.character.name).sort(), "characters in the export").toEqual([
      "Aldric",
      "Isolde",
    ]);
    const aldricOut = file.characters.find((c) => c.character.name === "Aldric")!;
    expect(aldricOut.entries.length, "Aldric's entries in the export").toBe(18);
    expect(
      aldricOut.history.some((r) => r.event === "used" && r.note === "raid"),
      "Aldric's used record",
    ).toBe(true);
    expect(
      file.titles.map((t) => t.name),
      "titles in the export",
    ).toEqual(["Friend of the Forest"]);
  },
);

rule(
  { req: ["EX-4", "GR-2"], m: "M4" },
  "the JSON export includes each entry's grants and the manual grants",
  async () => {
    const { bram, aldric } = await bramWithTwo({ full: true });
    await bram.addManualGrant(aldric.character.id, "DM ruling, Faire 2026", [{ kind: "cm", amount: 5 }]);
    const out = (await bram.exportJson()).characters.find((c) => c.character.name === "Aldric")!;
    const sword = out.entries.find((e) => e.category === "weapons" && e.name === "Duskfang");
    expect(
      sword && "grants" in sword && sword.grants?.map((g) => [g.kind, "amount" in g && g.amount]),
      "Duskfang's grants",
    ).toEqual([
      ["cm", 15],
      ["extra-damage", 2],
    ]);
    expect(
      out.manualGrants.map((m) => m.reason),
      "Aldric's manual grants",
    ).toEqual(["DM ruling, Faire 2026"]);
  },
);

rule({ req: ["EX-4", "EQ-4"], m: "M4" }, "the JSON export lists where each equipped entry is", async () => {
  const { bram } = await bramWithTwo({ full: true });
  const out = (await bram.exportJson()).characters.find((c) => c.character.name === "Aldric")!;
  const names = new Map(out.entries.map((e) => [e.id, e.category === "skills" ? e.skillId : e.name]));
  expect(
    out.equipped.map((q) => [names.get(q.entryId), q.slot]).sort(),
    "Aldric's equipped entries in the export",
  ).toEqual(
    [
      ["Amber Charm", "arcane"],
      ["Duskfang", "main-hand"],
      ["Ember Gauntlets", "glove-arm"],
      ["Hawkeye Helm", "head"],
      ["Ironclad Plate", "chest"],
      ["Stridewalk Boots", "boot"],
    ].sort(),
  );
  expect(
    out.entries.some((e) => "slot" in e),
    "an entry in the export carrying its slot itself",
  ).toBe(false);
});

rule(
  { req: ["EX-4"], m: "M3" },
  "the JSON export's field names are fixed for every kind of record, so a rename can't slip through",
  async () => {
    const w = world();
    const bram = w.as("bram");
    await seedProfile(bram, "bram");
    const wren = await bram.createCharacter({ name: "Wren", className: "Rogue", level: 3, notes: "Made-up notes." });
    const id = wren.id;
    const common = { description: "Made-up text.", notes: "Made-up notes.", itemFamily: "Made-up Family" };
    const gain = { note: "From a made-up quest", source: "Quest", link: "https://discord.example.test/channels/1/2/3" };
    await bram.addEntry(
      id,
      {
        category: "weapons",
        name: "Wren's Blade",
        ...common,
        rarity: "epic",
        hands: 1,
        range: "melee",
        weaponGroup: "Sword",
        grants: [{ kind: "extra-damage", amount: 1 }],
      },
      gain,
    );
    await bram.addEntry(id, { category: "armor", name: "Wren's Coat", ...common, rarity: "epic", slotKind: "chest" });
    await bram.addEntry(id, { category: "items", name: "Wren's Charm", ...common, rarity: "epic", arcane: true });
    await bram.addEntry(id, {
      category: "allies",
      name: "Wren's Cat",
      ...common,
      allyType: "familiar",
      hearts: 2,
      active: true,
    });
    const tonic = await bram.addEntry(id, { category: "consumables", name: "Wren's Tonic", ...common, quantity: 3 });
    const pebble = await bram.addEntry(id, {
      category: "components",
      name: "Wren's Pebble",
      ...common,
      quantity: 2,
      tier: "Dull",
    });
    await bram.addSkill(id, { skillId: "shadow-step", howGained: "starting", levelGained: 1, notes: "Made-up notes." });
    await bram.addTitle({ name: "Made-up Title", description: "Made-up text.", earned: "2026-06-01" });
    await bram.updateCharacter(id, { level: 4 });
    const used = await bram.markUsed(pebble.id, { note: "Made-up use" });
    await bram.restoreUsed(used.id);
    await bram.markTraded(tonic.id, { kind: "traded", quantity: 3, note: "To a made-up friend" });
    await bram.retireCharacter(id);

    const file = await bram.exportJson();
    const keys = (value: object | undefined) => Object.keys(value ?? {}).sort();
    const out = file.characters.find((c) => c.character.name === "Wren")!;
    expect(keys(out), "the fields of a character in the export").toEqual([
      "character",
      "entries",
      "equipped",
      "history",
      "manualGrants",
    ]);
    expect(keys(out.character), "Wren's fields").toEqual(["className", "id", "level", "name", "notes", "retired"]);
    expect(keys(file.profile), "the profile's fields").toEqual(["displayName"]);
    const base = ["category", "characterId", "description", "id", "itemFamily", "name", "notes", "quantity"];
    const entryFields: Record<string, string[]> = {
      weapons: [...base, "grants", "hands", "range", "rarity", "weaponGroup"],
      armor: [...base, "rarity", "slotKind"],
      items: [...base, "arcane", "rarity"],
      allies: [...base, "active", "allyType", "hearts"],
      components: [...base, "tier"],
      skills: ["category", "characterId", "howGained", "id", "levelGained", "notes", "quantity", "skillId"],
    };
    for (const [category, fields] of Object.entries(entryFields)) {
      const entry = out.entries.find((e) => e.category === category);
      expect(keys(entry), `the fields of Wren's ${category} entry`).toEqual(fields.sort());
    }
    expect(keys(file.titles.find((t) => t.name === "Made-up Title")), "a title's fields").toEqual([
      "description",
      "earned",
      "id",
      "name",
      "scope",
    ]);
    const record = (event: string, entryName?: string) =>
      out.history.find((r) => r.event === event && (entryName === undefined || r.entryName === entryName));
    const about = ["category", "entryId", "entryName"];
    const recordBase = ["characterId", "date", "enteredAt", "event", "id", "summary"];
    expect(keys(record("acquired", "Wren's Blade")), "an acquired record's fields").toEqual(
      [...recordBase, ...about, "link", "note", "quantity", "source"].sort(),
    );
    expect(keys(record("used")), "a used record's fields").toEqual(
      [...recordBase, ...about, "note", "quantity"].sort(),
    );
    expect(keys(record("restored")), "a restored record's fields").toEqual(
      [...recordBase, ...about, "quantity", "restores"].sort(),
    );
    expect(keys(record("traded")), "a traded record's fields").toEqual(
      [...recordBase, ...about, "note", "quantity", "snapshot"].sort(),
    );
    expect(keys(record("traded")?.snapshot), "a traded record's snapshot fields").toEqual([
      "category",
      "description",
      "itemFamily",
      "name",
      "notes",
      "quantity",
    ]);
    expect(keys(record("level-changed")), "a level change's fields").toEqual([...recordBase, "change"].sort());
    expect(keys(record("level-changed")?.change), "a level change's change fields").toEqual(["from", "to"]);
  },
);

rule({ req: ["EX-4", "PV-1"], m: "M3" }, "the export never includes another user's records", async () => {
  const { w, bram } = await bramWithTwo();
  const cass = w.as("cass");
  await seedProfile(cass, "cass");
  await seedCharacter(cass, "brin");
  const text = JSON.stringify(await bram.exportJson());
  for (const other of ["Brin", "Thornneedle", "Cassia Vane", "cass@example.test"]) {
    expect(text, `Bram's export mentioning ${other}`).not.toContain(other);
  }
});

rule(
  { req: ["EX-2"], m: "M3" },
  "a PDF's file name has hyphens in place of spaces, in the character's name too",
  async () => {
    const { bram } = await bramWithTwo();
    const bold = await bram.createCharacter({ name: "Bram the Bold", className: "Warrior", level: 2 });
    const one = await bram.printablePdf({ characterIds: [bold.id], includeSkillText: false, paper: "a4" });
    expect(one.fileName, "the file name for Bram the Bold").toBe("Bram-the-Bold-2026-06-13.pdf");
    const all = await bram.printablePdf({ characterIds: "all", includeSkillText: false, paper: "a4" });
    expect(all.fileName, "the file name for all characters").toBe("AWT-characters-2026-06-13.pdf");
  },
);

rule({ req: ["SE-1"], m: "M3" }, "typed text of only punctuation finds nothing", async () => {
  const { bram, aldric } = await bramWithTwo();
  const search = async (query: string) =>
    (await bram.search(query, { characterId: aldric.character.id })).map((r) => r.name);
  expect(await search("Duskfang"), "Aldric's results for a word").toContain("Duskfang");
  for (const query of ["'", " - ", "!?"]) {
    expect(await search(query), `Aldric's results for "${query}"`).toEqual([]);
  }
});
