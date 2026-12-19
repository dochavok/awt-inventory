// The skill picker's look-ups (SK-1, SK-1a, SK-9): its lists are read again whenever what they
// depend on changes (the character's level and class, and the skills it holds, including when a
// replacement is accepted), and only the latest look-up's outcome, a failure included, shows; a
// failure replaced meanwhile is still reported (NF-12). The picker itself is the browser tests'
// (tests/browser/inventory.spec.ts).

import { expect } from "vitest";
import { latestOnly, pickerKey } from "../../src/app/skill-picker";
import { rule } from "../support/rule";

/** A made-up level 12 Mage. */
const mage = { level: 12, className: "Mage" as const };

/** Taken skills, by their IDs in the made-up skill list. */
const holding = (...skillIds: string[]) => skillIds.map((skillId) => ({ skillId }));

rule(
  { req: ["SK-1a", "SK-9"], m: "M5" },
  "the picker's lists are read again when the skills held change, even if their number doesn't, or the level or class does",
  () => {
    const before = pickerKey(mage, holding("hex", "toughness"));
    expect(pickerKey(mage, holding("malediction", "toughness")), "after accepting a replacement").not.toBe(before);
    expect(pickerKey(mage, holding("hex", "toughness", "toughness")), "after taking a skill again").not.toBe(before);
    expect(pickerKey(mage, holding("hex")), "after removing one").not.toBe(before);
    expect(pickerKey(mage, holding()), "with none").not.toBe(pickerKey(mage, holding("hex")));
    expect(pickerKey(mage, holding("hex", "toughness")), "with the same skills").toBe(before);
    expect(pickerKey(mage, holding("toughness", "hex")), "with the same skills in another order").toBe(before);
    expect(pickerKey(mage, holding("hex", "hex", "curse")), "how often each is held").not.toBe(
      pickerKey(mage, holding("hex", "curse", "curse")),
    );
    expect(pickerKey({ ...mage, level: 13 }, holding("hex", "toughness")), "at another level").not.toBe(before);
    expect(pickerKey({ ...mage, className: "Rogue" }, holding("hex", "toughness")), "as another class").not.toBe(
      before,
    );
  },
);

rule(
  { req: ["SK-1", "NF-12"], m: "M3" },
  "only the latest look-up's outcome shows, a failure included; a failure replaced meanwhile is still reported",
  async () => {
    const reported: unknown[] = [];
    const report = (error: unknown) => void reported.push(error);
    const failure = new Error("The skill list couldn't be read.");
    const failing = () => Promise.reject(failure);

    await expect(
      latestOnly(failing, () => false, report),
      "a failed look-up replaced meanwhile",
    ).resolves.toBeUndefined();
    expect(reported, "reported once replaced").toEqual([failure]);

    reported.length = 0;
    await expect(
      latestOnly(failing, () => true, report),
      "a failed look-up that's still the latest",
    ).rejects.toBe(failure);
    expect(reported, "reported by latestOnly while still the latest (the action reports it)").toEqual([]);

    await expect(
      latestOnly(
        async () => "lists",
        () => false,
        report,
      ),
      "a look-up replaced meanwhile",
    ).resolves.toBeUndefined();
    await expect(
      latestOnly(
        async () => "lists",
        () => true,
        report,
      ),
      "the latest look-up",
    ).resolves.toBe("lists");
    expect(reported, "reported for look-ups that succeeded").toEqual([]);

    // Whether it's the latest is asked once the look-up ends, not as it starts.
    let latest = true;
    const ending = latestOnly(
      async () => {
        latest = false;
        throw failure;
      },
      () => latest,
      report,
    );
    await expect(ending, "a failed look-up replaced while it ran").resolves.toBeUndefined();
    expect(reported, "reported once replaced while it ran").toEqual([failure]);
  },
);
