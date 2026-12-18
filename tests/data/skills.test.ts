// Skills through the data layer (section 6): adding from the list (SK-1, SK-3,
// SK-5), what's shown (SK-2), removing (SK-4), permanent IDs (SK-8), and
// changes to the skill list (SK-9).

import { expect } from "vitest";
import { AccessDeniedError, NotFoundError, ValidationError } from "../../src/errors";
import { replacementNotices } from "../../src/rules/skills";
import type { HowGained, SkillEntry } from "../../src/rules/types";
import { rule } from "../support/rule";
import { seedCharacter, seedProfile, world } from "../support/world";

async function bramWithAldric(settings: { showSkillText?: boolean } = {}) {
  const w = world(settings);
  const bram = w.as("bram");
  await seedProfile(bram, "bram");
  const aldric = await seedCharacter(bram, "aldric");
  return { w, bram, aldric, id: aldric.character.id };
}

rule({ req: ["SK-1"], m: "M2" }, "a skill is added with how and when it was gained, and notes", async () => {
  const { bram, id } = await bramWithAldric();
  const { entry, warnings } = await bram.addSkill(id, {
    skillId: "twin-fangs",
    howGained: "quest",
    levelGained: 24,
    notes: "From the made-up duel quest",
  });
  expect(warnings, "warnings for Twin Fangs").toEqual([]);
  const shown = (await bram.skills(id)).find((s) => s.entryId === entry.id);
  expect(shown, "Aldric's Twin Fangs").toMatchObject({
    skillId: "twin-fangs",
    name: "Twin Fangs",
    howGained: "quest",
    levelGained: 24,
    notes: "From the made-up duel quest",
  });
});

rule({ req: ["SK-3"], m: "M2" }, "a skill that warns is still added", async () => {
  const { bram, id } = await bramWithAldric();
  const { warnings } = await bram.addSkill(id, { skillId: "cleave", howGained: "other", levelGained: 25 });
  expect(
    warnings.map((w) => w.reason),
    "warnings for Cleave",
  ).toEqual(["missing-prerequisite"]);
  expect(
    (await bram.skills(id)).map((s) => s.name),
    "Aldric's skills",
  ).toContain("Cleave");
});

rule(
  { req: ["SK-2"], m: "M2" },
  "with card text turned off in the app's settings, a skill shows its name, tree, usage and tier without the text",
  async () => {
    const w = world({ showSkillText: false });
    const cass = w.as("cass");
    await seedProfile(cass, "cass");
    const brin = await seedCharacter(cass, "brin");
    await cass.addSkill(brin.character.id, { skillId: "veil", howGained: "level-up", levelGained: 8 });
    const veil = (await cass.skills(brin.character.id)).find((s) => s.skillId === "veil");
    expect(veil, "Brin's Veil").toMatchObject({ name: "Veil", tree: "Shadowcraft", usage: "1/combat", tier: "epic" });
    expect(veil?.text, "Veil's card text, turned off").toBeUndefined();
  },
);

rule(
  { req: ["SK-2"], m: "M2" },
  "with card text turned on, a skill shows its card text from the skill list",
  async () => {
    const w = world({ showSkillText: true });
    const cass = w.as("cass");
    await seedProfile(cass, "cass");
    const brin = await seedCharacter(cass, "brin");
    await cass.addSkill(brin.character.id, { skillId: "veil", howGained: "level-up", levelGained: 8 });
    const veil = (await cass.skills(brin.character.id)).find((s) => s.skillId === "veil");
    expect(veil?.text, "Veil's card text").toBe(
      "Made-up card text for tests: the user fades from sight for one round.",
    );
  },
);

rule(
  { req: ["SK-2", "RD-7"], m: "M2" },
  "a maintainer note in the skill list is never shown to the player",
  async () => {
    const { bram, id } = await bramWithAldric({ showSkillText: true });
    await bram.addSkill(id, { skillId: "stoneskin", howGained: "level-up", levelGained: 25 });
    const shown = JSON.stringify(await bram.skills(id));
    expect(shown, "Aldric's skills as shown").not.toContain("Made-up note for tests");
    expect(shown, "Aldric's skills as shown").toContain("Stoneskin");
  },
);

rule({ req: ["SK-4", "IN-15"], m: "M2" }, "a skill can be deleted like any entry", async () => {
  const { bram, aldric, id } = await bramWithAldric();
  await bram.deleteEntry(aldric.entries.get("aldric-sk-focus")!.id);
  expect(
    (await bram.skills(id)).map((s) => s.name),
    "Aldric's skills after deleting Battle Focus",
  ).not.toContain("Battle Focus");
});

rule(
  { req: ["SK-4"], m: "M2" },
  "a skill can't be marked used or traded, and the refusal names the skill",
  async () => {
    const { bram, aldric } = await bramWithAldric();
    const guard = aldric.entries.get("aldric-sk-guard")!.id;
    await expect(bram.markUsed(guard), "marking Iron Guard used").rejects.toThrow(ValidationError);
    await expect(bram.markUsed(guard), "marking Iron Guard used").rejects.toThrow(/Iron Guard/);
    await expect(bram.markTraded(guard, { kind: "traded" }), "trading Iron Guard").rejects.toThrow(ValidationError);
  },
);

rule({ req: ["SK-5"], m: "M2" }, "a skill that isn't in the list can't be added", async () => {
  const { bram, id } = await bramWithAldric();
  const attempt = bram.addSkill(id, { skillId: "made-up-unknown-skill", howGained: "other", levelGained: 25 });
  await expect(attempt, "adding an unknown skill").rejects.toThrow(NotFoundError);
  await expect(attempt, "adding an unknown skill").rejects.toMatchObject({
    kind: "skill",
    id: "made-up-unknown-skill",
  });
  expect((await bram.skills(id)).length, "Aldric's number of skills").toBe(6);
});

rule({ req: ["SK-5", "RD-3"], m: "M2" }, "a retired skill can't be newly added", async () => {
  const w = world();
  const bram = w.as("bram");
  await seedProfile(bram, "bram");
  const isolde = await seedCharacter(bram, "isolde");
  const attempt = bram.addSkill(isolde.character.id, { skillId: "glimmer", howGained: "level-up", levelGained: 13 });
  await expect(attempt, "adding the retired Glimmer").rejects.toThrow(ValidationError);
  await expect(attempt, "adding the retired Glimmer").rejects.toThrow(/Glimmer/);
});

rule({ req: ["SK-5", "RD-3"], m: "M2" }, "a skill in a retired tree can't be newly added", async () => {
  const { w, bram, id } = await bramWithAldric();
  w.ref.trees.find((t) => t.id === "bladework")!.retired = true;
  const attempt = bram.addSkill(id, { skillId: "twin-fangs", howGained: "level-up", levelGained: 25 });
  await expect(attempt, "adding Twin Fangs from the retired Bladework tree").rejects.toThrow(ValidationError);
  await expect(attempt, "adding Twin Fangs from the retired Bladework tree").rejects.toThrow(/Twin Fangs/);
  expect(
    (await bram.skills(id)).map((s) => s.skillId),
    "Aldric's skills",
  ).not.toContain("twin-fangs");
});

async function bramWithIsolde() {
  const w = world();
  const bram = w.as("bram");
  await seedProfile(bram, "bram");
  const isolde = await seedCharacter(bram, "isolde");
  return { w, bram, id: isolde.character.id };
}

rule(
  { req: ["SK-2", "SK-1a"], m: "M2" },
  "a skill in several trees shows every tree, in the list's order",
  async () => {
    const { bram, id } = await bramWithIsolde();
    const { entry, warnings } = await bram.addSkill(id, {
      skillId: "moonlit-step",
      howGained: "level-up",
      levelGained: 13,
    });
    expect(warnings, "Isolde's warnings for Moonlit Step").toEqual([]);
    const shown = (await bram.skills(id)).find((s) => s.entryId === entry.id);
    expect(shown, "Isolde's Moonlit Step").toMatchObject({ name: "Moonlit Step", tree: "Arcana, Shadowcraft" });
  },
);

rule(
  { req: ["SK-5", "RD-3"], m: "M2" },
  "a skill in several trees can be added while one of its trees isn't retired, and not once all are",
  async () => {
    const { w, bram, id } = await bramWithIsolde();
    w.ref.trees.find((t) => t.id === "arcana")!.retired = true;
    const { entry } = await bram.addSkill(id, { skillId: "moonlit-step", howGained: "other", levelGained: 13 });
    expect(
      (await bram.skills(id)).map((s) => s.entryId),
      "Isolde's skills with Arcana retired",
    ).toContain(entry.id);
    w.ref.trees.find((t) => t.id === "shadowcraft")!.retired = true;
    const attempt = bram.addSkill(id, { skillId: "moonlit-step", howGained: "other", levelGained: 13 });
    await expect(attempt, "adding Moonlit Step with both its trees retired").rejects.toThrow(ValidationError);
    await expect(attempt, "adding Moonlit Step with both its trees retired").rejects.toThrow(/Moonlit Step/);
  },
);

rule(
  { req: ["SK-8", "RD-2"], m: "M2" },
  "characters keep skills by ID, so renaming a skill in the list renames it on the character",
  async () => {
    const { w, bram, id } = await bramWithAldric();
    w.ref.skills.find((s) => s.id === "iron-guard")!.name = "Iron Guard (renamed)";
    const guard = (await bram.skills(id)).find((s) => s.skillId === "iron-guard");
    expect(guard?.name, "Aldric's Iron Guard after the rename").toBe("Iron Guard (renamed)");
  },
);

rule({ req: ["SK-9"], m: "M5" }, "changed text in the skill list shows on every character straight away", async () => {
  const { w, bram, id } = await bramWithAldric({ showSkillText: true });
  w.ref.skills.find((s) => s.id === "iron-guard")!.text = "Made-up new text.";
  expect((await bram.skills(id)).find((s) => s.skillId === "iron-guard")?.text, "Iron Guard's text").toBe(
    "Made-up new text.",
  );
});

rule(
  { req: ["SK-9", "RD-3"], m: "M5" },
  "a skill retired from the list stays readable on a character that has it",
  async () => {
    const { w, bram, id } = await bramWithAldric();
    w.ref.skills.find((s) => s.id === "battle-focus")!.retired = true;
    const focus = (await bram.skills(id)).find((s) => s.skillId === "battle-focus");
    expect(focus, "Aldric's Battle Focus after it's retired").toMatchObject({ name: "Battle Focus", retired: true });
  },
);

rule(
  { req: ["SK-9"], m: "M5" },
  "merged skills ask the player to review them, and accepting swaps in the replacement",
  async () => {
    const w = world();
    const bram = w.as("bram");
    await seedProfile(bram, "bram");
    const isolde = await seedCharacter(bram, "isolde");
    const id = isolde.character.id;
    // Glimmer and Flicker were on Isolde before the list merged them into Radiance.
    w.ref.skills.find((s) => s.id === "glimmer")!.retired = false;
    w.ref.skills.find((s) => s.id === "flicker")!.retired = false;
    const glimmer = await bram.addSkill(id, { skillId: "glimmer", howGained: "level-up", levelGained: 2 });
    await bram.addSkill(id, { skillId: "flicker", howGained: "level-up", levelGained: 3 });
    w.ref.skills.find((s) => s.id === "glimmer")!.retired = true;
    w.ref.skills.find((s) => s.id === "flicker")!.retired = true;

    const notices = await bram.skillReplacements(id);
    expect(
      notices.map((n) => [n.skillId, n.replacedBy]),
      "Isolde's skills to review",
    ).toEqual([
      ["flicker", ["radiance"]],
      ["glimmer", ["radiance"]],
    ]);
    for (const notice of notices) {
      for (const name of ["Glimmer", "Flicker", "Radiance"]) {
        expect(notice.message, `the review notice for ${notice.skillId}`).toContain(name);
      }
    }
    await bram.acceptReplacement(glimmer.entry.id);
    const names = (await bram.skills(id)).map((s) => s.name);
    expect(names, "Isolde's skills after accepting").toContain("Radiance");
    expect(names, "Isolde's skills after accepting").not.toContain("Glimmer");
  },
);

/**
 * Isolde with the `held` skills added while they were still in the list, then the list
 * changed: each skill in `replaced` retired with what replaces it (SK-9), and every held
 * skill that was retired before retired again.
 */
async function isoldeAfterListChange(
  replaced: Record<string, string[]>,
  held: { skillId: string; howGained?: HowGained; levelGained?: number; notes?: string }[],
  options: { full?: boolean } = {},
) {
  const w = world();
  const bram = w.as("bram");
  await seedProfile(bram, "bram");
  const isolde = await seedCharacter(bram, "isolde", options);
  const id = isolde.character.id;
  const skill = (skillId: string) => w.ref.skills.find((s) => s.id === skillId)!;
  const wasRetired = new Set(held.filter((h) => skill(h.skillId).retired).map((h) => h.skillId));
  const entries = new Map<string, SkillEntry>();
  for (const h of held) {
    skill(h.skillId).retired = false;
    const { entry } = await bram.addSkill(id, {
      skillId: h.skillId,
      howGained: h.howGained ?? "level-up",
      levelGained: h.levelGained ?? 7,
      ...(h.notes ? { notes: h.notes } : {}),
    });
    entries.set(h.skillId, entry);
  }
  for (const skillId of wasRetired) skill(skillId).retired = true;
  for (const [skillId, replacedBy] of Object.entries(replaced)) {
    skill(skillId).retired = true;
    skill(skillId).replacedBy = replacedBy;
  }
  const entry = (skillId: string) => entries.get(skillId)!.id;
  return { w, bram, id, isolde, entry };
}

rule(
  { req: ["SK-9"], m: "M5" },
  "a replaced skill's notice names the change: replaced by, merged into or split into",
  async () => {
    const { bram, id } = await isoldeAfterListChange(
      { "night-eyes": ["veil"], "quick-fingers": ["veil", "moonlit-step"] },
      // Glimmer and Flicker are merged into Radiance in the test list; Isolde has only
      // Glimmer. Old Chant is retired with nothing replacing it.
      [{ skillId: "glimmer" }, { skillId: "night-eyes" }, { skillId: "quick-fingers" }, { skillId: "old-chant" }],
    );
    expect(
      (await bram.skillReplacements(id)).map((n) => [n.skillId, n.replacedBy, n.message]),
      "Isolde's skills to review",
    ).toEqual([
      ["glimmer", ["radiance"], "Glimmer and Flicker were merged into Radiance"],
      ["night-eyes", ["veil"], "Night Eyes was replaced by Veil"],
      ["quick-fingers", ["veil", "moonlit-step"], "Quick Fingers was split into Veil and Moonlit Step"],
    ]);
  },
);

rule(
  { req: ["SK-9"], m: "M5" },
  "the notice shows with the replaced skill on the Skills screen and on the character's page, and only there",
  async () => {
    const { w, bram, id } = await isoldeAfterListChange({}, [{ skillId: "glimmer" }]);
    const skills = await bram.skills(id);
    expect(
      skills.map((s) => [s.name, s.replacement?.message]),
      "Isolde's skills, with their notices",
    ).toEqual([
      ["Glimmer", "Glimmer and Flicker were merged into Radiance"],
      ["Spark", undefined],
      ["Ward", undefined],
    ]);
    // The character's page works it out from the sheet it has read already (NF-5).
    expect(
      replacementNotices(await bram.sheet(id), w.ref).map((n) => [n.entryId, n.message]),
      "the notices on Isolde's page",
    ).toEqual([[skills[0]!.entryId, "Glimmer and Flicker were merged into Radiance"]]);
  },
);

rule(
  { req: ["SK-9", "HI-1", "HI-3", "IN-10"], m: "M5" },
  "accepting keeps How gained, Level gained and notes; the old skill's history stays and the replacement is recorded as acquired",
  async () => {
    const { w, bram, id, entry } = await isoldeAfterListChange({}, [
      { skillId: "glimmer", howGained: "quest", levelGained: 6, notes: "Made-up note from the tower quest" },
    ]);
    w.clock.set("2026-07-01T12:00:00.000Z");
    const { added } = await bram.acceptReplacement(entry("glimmer"));
    const radiance = (await bram.skills(id)).find((s) => s.skillId === "radiance");
    expect(radiance, "Isolde's Radiance").toMatchObject({
      entryId: added[0]!.id,
      howGained: "quest",
      levelGained: 6,
      notes: "Made-up note from the tower quest",
    });
    expect(
      (await bram.skills(id)).map((s) => s.name),
      "Isolde's skills after accepting",
    ).toEqual(["Radiance", "Spark", "Ward"]);
    expect(await bram.skillReplacements(id), "Isolde's skills to review after accepting").toEqual([]);
    const history = await bram.history(id);
    expect(
      history.filter((r) => r.entryName === "Glimmer").map((r) => r.event),
      "Glimmer's history after accepting",
    ).toEqual(["acquired"]);
    expect(
      history.filter((r) => r.entryName === "Radiance").map((r) => [r.event, r.entryId, r.quantity, r.date, r.note]),
      "Radiance's history",
    ).toEqual([["acquired", added[0]!.id, 1, "2026-07-01T12:00:00.000Z", "Replaces Glimmer (skill list change)"]]);
  },
);

rule(
  { req: ["SK-9", "SK-3"], m: "M5" },
  "accepting adds no replacement the character already has as often as it can be taken",
  async () => {
    // Ward is a starting skill Isolde has (once at most); Thick Hide can be taken 3 times.
    const { bram, id, entry } = await isoldeAfterListChange(
      { "quick-fingers": ["veil", "ward"], "night-eyes": ["thick-hide"] },
      [
        { skillId: "glimmer" },
        { skillId: "flicker" },
        { skillId: "quick-fingers" },
        { skillId: "night-eyes" },
        { skillId: "thick-hide" },
      ],
    );
    const accepted = async (skillId: string) =>
      (await bram.acceptReplacement(entry(skillId))).added.map((e) => e.skillId);
    expect(await accepted("glimmer"), "added for Glimmer").toEqual(["radiance"]);
    expect(await accepted("flicker"), "added for Flicker, Radiance already held").toEqual([]);
    expect(await accepted("quick-fingers"), "added for Quick Fingers, Ward already held").toEqual(["veil"]);
    expect(await accepted("night-eyes"), "added for Night Eyes, Thick Hide held once").toEqual(["thick-hide"]);
    const held = (await bram.skills(id)).map((s) => s.name);
    expect(held, "Isolde's skills after accepting all four").toEqual([
      "Radiance",
      "Spark",
      "Thick Hide",
      "Thick Hide",
      "Veil",
      "Ward",
    ]);
    expect(
      (await bram.history(id)).filter((r) => r.note?.startsWith("Replaces")).map((r) => [r.entryName, r.note]),
      "the records of what accepting added",
    ).toEqual(
      expect.arrayContaining([
        ["Radiance", "Replaces Glimmer (skill list change)"],
        ["Veil", "Replaces Quick Fingers (skill list change)"],
        ["Thick Hide", "Replaces Night Eyes (skill list change)"],
      ]),
    );
    expect(
      (await bram.history(id)).filter((r) => r.note?.startsWith("Replaces")).length,
      "how many records accepting added",
    ).toBe(3);
  },
);

rule(
  { req: ["SK-9"], m: "M5" },
  "accepting says what replaced the skill, or that it was only removed since the character has the replacement",
  async () => {
    const { bram, entry } = await isoldeAfterListChange({ "quick-fingers": ["veil", "moonlit-step"] }, [
      { skillId: "glimmer" },
      { skillId: "flicker" },
      { skillId: "quick-fingers" },
    ]);
    const said = async (skillId: string) => (await bram.acceptReplacement(entry(skillId))).message;
    expect(await said("glimmer"), "accepting Glimmer").toBe("Glimmer replaced by Radiance.");
    expect(await said("flicker"), "accepting Flicker").toBe("Flicker removed: Isolde already has Radiance.");
    expect(await said("quick-fingers"), "accepting Quick Fingers").toBe(
      "Quick Fingers replaced by Veil and Moonlit Step.",
    );
  },
);

rule(
  { req: ["SK-9", "IN-15"], m: "M5" },
  "Undo puts the old skill back and takes the replacement and its record away, however long afterwards; after another change to the character it's refused",
  async () => {
    const { w, bram, id, entry } = await isoldeAfterListChange({}, [{ skillId: "glimmer" }]);
    const before = { skills: await bram.skills(id), history: await bram.history(id) };
    const first = await bram.acceptReplacement(entry("glimmer"));
    w.clock.advanceSeconds(60 * 60);
    await first.undo();
    expect(await bram.skills(id), "Isolde's skills after Undo").toEqual(before.skills);
    expect(await bram.history(id), "Isolde's history after Undo").toEqual(before.history);
    await expect(first.undo(), "a second Undo").rejects.toThrow(/Glimmer was brought back already/);

    const second = await bram.acceptReplacement(entry("glimmer"));
    await bram.updateCharacter(id, { notes: "Studies at the tower." });
    await expect(second.undo(), "Undo after Isolde's notes changed").rejects.toThrow(ValidationError);
    expect(
      (await bram.skills(id)).map((s) => s.name),
      "Isolde's skills after a late Undo",
    ).toEqual(["Radiance", "Spark", "Ward"]);
  },
);

rule(
  { req: ["SK-9", "NF-6", "IN-15"], m: "M5" },
  "accepting a split, or undoing a merge that added nothing, can't take a character past 1,000 entries",
  async () => {
    const { w, bram, id, entry } = await isoldeAfterListChange({ "quick-fingers": ["veil", "moonlit-step"] }, [
      { skillId: "quick-fingers" },
      { skillId: "glimmer" },
      { skillId: "flicker" },
    ]);
    const count = async () => (await bram.sheet(id)).entries.length;
    const fill = async (to: number, phone = bram) => {
      for (let n = await count(); n < to; n++)
        await phone.addEntry(id, { category: "consumables", name: `Tonic ${n}` });
    };
    await fill(1000);
    const atLimit = bram.acceptReplacement(entry("quick-fingers"));
    await expect(atLimit, "accepting the split with 1,000 entries").rejects.toThrow(ValidationError);
    await expect(atLimit, "the refusal").rejects.toThrow(/1,?000/);
    expect(await count(), "Isolde's entries after the refused accept").toBe(1000);
    expect(
      (await bram.skills(id)).map((s) => s.name),
      "Isolde's skills after the refused accept",
    ).toEqual(["Flicker", "Glimmer", "Quick Fingers", "Spark", "Ward"]);

    const tonic = (await bram.listEntries(id, "consumables"))[0]!.entry.id;
    await bram.deleteEntry(tonic);
    const first = await bram.acceptReplacement(entry("quick-fingers"));
    expect(await count(), "Isolde's entries after accepting the split with 999").toBe(1000);
    // Undo with the split's two skills still there leaves 999.
    await first.undo();
    expect(await count(), "Isolde's entries after undoing the split").toBe(999);

    // Flicker's accept adds nothing (Glimmer's brought Radiance), so its Undo adds an entry.
    await bram.acceptReplacement(entry("glimmer"));
    const flicker = await bram.acceptReplacement(entry("flicker"));
    expect(flicker.added, "what accepting Flicker added").toEqual([]);
    // On Bram's other phone, which doesn't end this phone's Undo (IN-15).
    await fill(1000, w.as("bram"));
    const attempt = flicker.undo();
    await expect(attempt, "undoing Flicker's accept with 1,000 entries").rejects.toThrow(ValidationError);
    await expect(attempt, "the refusal").rejects.toThrow(/1,?000/);
    expect(await count(), "Isolde's entries after the refused Undo").toBe(1000);
  },
);

rule(
  { req: ["SK-9", "IN-15"], m: "M5" },
  "Undo of accepting is refused once a skill it added has been removed, naming it, so both are never held",
  async () => {
    const { w, bram, id, entry } = await isoldeAfterListChange({ "quick-fingers": ["veil", "moonlit-step"] }, [
      { skillId: "quick-fingers" },
    ]);
    const accepted = await bram.acceptReplacement(entry("quick-fingers"));
    const added = (skillId: string) => accepted.added.find((a) => a.skillId === skillId)!.id;
    // Each removed on another of Bram's phones, which doesn't end this phone's Undo, and keeps
    // each removal's own Undo on its phone (IN-15).
    const veilDeleted = await w.as("bram").deleteEntry(added("veil"));
    const one = accepted.undo();
    await expect(one, "undoing the accept after Veil was removed").rejects.toThrow(ValidationError);
    await expect(one, "the refusal").rejects.toThrow(/^Veil was removed since: bring it back first/);
    const stepDeleted = await w.as("bram").deleteEntry(added("moonlit-step"));
    await expect(accepted.undo(), "the refusal with both removed").rejects.toThrow(
      /^Veil and Moonlit Step were removed since: bring them back first/,
    );
    await stepDeleted.undo();
    await veilDeleted.undo();
    expect(
      (await bram.skills(id)).map((s) => s.name),
      "Isolde's skills after the deletes' Undos",
    ).toEqual(["Moonlit Step", "Spark", "Veil", "Ward"]);
  },
);

rule(
  { req: ["SK-9", "IN-15", "CH-6"], m: "M5" },
  "Undo of accepting is refused once the character has been deleted, and writes nothing back",
  async () => {
    const { w, bram, id, entry } = await isoldeAfterListChange({}, [{ skillId: "glimmer" }]);
    const glimmer = entry("glimmer");
    const { undo } = await bram.acceptReplacement(glimmer);
    await bram.deleteCharacter(id, "Isolde");
    w.clock.advanceSeconds(5);
    await expect(undo(), "Undo after Isolde was deleted").rejects.toThrow(NotFoundError);
    expect(w.db.entries.has(glimmer), "Glimmer's entry, written back after the delete").toBe(false);
  },
);

rule(
  { req: ["SK-9", "PV-1"], m: "M5" },
  "only a replaced skill can be accepted, naming what was refused, and only by its owner",
  async () => {
    const { w, bram, id, isolde, entry } = await isoldeAfterListChange({}, [{ skillId: "glimmer" }]);
    const spark = (await bram.skills(id)).find((s) => s.skillId === "spark")!;
    const notReplaced = bram.acceptReplacement(spark.entryId);
    await expect(notReplaced, "accepting Spark").rejects.toThrow(ValidationError);
    await expect(notReplaced, "accepting Spark").rejects.toThrow(/Spark/);
    const orb = (await bram.sheet(id)).entries.find((e) => e.category === "items")!;
    const notASkill = bram.acceptReplacement(orb.id);
    await expect(notASkill, "accepting the Glass Orb").rejects.toThrow(ValidationError);
    await expect(notASkill, "accepting the Glass Orb").rejects.toThrow(/Glass Orb/);
    const cass = w.as("cass");
    await seedProfile(cass, "cass");
    await expect(cass.acceptReplacement(entry("glimmer")), "Cass accepting Isolde's Glimmer").rejects.toThrow(
      AccessDeniedError,
    );
    expect(
      (await bram.skills(isolde.character.id)).map((s) => s.name),
      "Isolde's skills after the refusals",
    ).toEqual(["Glimmer", "Spark", "Ward"]);
  },
);

rule(
  { req: ["SK-9", "EQ-8", "SK-7"], m: "M5" },
  "an arcane slot lost by accepting a replacement raises an alert naming the skill replaced",
  async () => {
    // Deep Study gives an arcane slot, so Isolde has 6; Radiance gives none.
    const { bram, id, entry } = await isoldeAfterListChange(
      { "deep-study": ["radiance"] },
      [{ skillId: "deep-study" }],
      { full: true },
    );
    for (let n = 1; n <= 5; n++) {
      const charm = await bram.addEntry(id, { category: "items", name: `Made-up Charm ${n}`, arcane: true });
      await bram.equip(charm.id, "arcane");
    }
    expect(await bram.alerts(id), "Isolde's alerts before accepting").toEqual([]);
    await bram.acceptReplacement(entry("deep-study"));
    const [alert] = await bram.alerts(id);
    expect([alert?.scope, alert?.lost?.reason], "Isolde's alert after accepting").toEqual([
      { type: "arcane" },
      "replaced",
    ]);
    expect(alert?.message, "the alert's message").toContain("came from Deep Study, which you replaced");
  },
);
