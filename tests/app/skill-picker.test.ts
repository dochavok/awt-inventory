// The skill picker's look-ups (SK-1, SK-1a, SK-9): its lists are read again whenever the
// character's skills change, including when a replacement is accepted, and only the latest
// look-up's outcome, a failure included, counts. The picker itself is the browser tests'
// (tests/browser/inventory.spec.ts).

import { expect } from "vitest";
import { latestOnly, pickerKey } from "../../src/app/skill-picker";
import { rule } from "../support/rule";

/** Taken skills, by their IDs in the made-up skill list. */
const holding = (...skillIds: string[]) => skillIds.map((skillId) => ({ skillId }));

rule(
  { req: ["SK-1a", "SK-9"], m: "M5" },
  "the picker's lists are read again when the skills held change, even if their number doesn't",
  () => {
    const before = pickerKey(holding("hex", "toughness"));
    expect(pickerKey(holding("malediction", "toughness")), "after accepting a replacement").not.toBe(before);
    expect(pickerKey(holding("hex", "toughness", "toughness")), "after taking a skill again").not.toBe(before);
    expect(pickerKey(holding("hex")), "after removing one").not.toBe(before);
    expect(pickerKey(holding()), "with none").not.toBe(pickerKey(holding("hex")));
    expect(pickerKey(holding("hex", "toughness")), "with the same skills").toBe(before);
    expect(pickerKey(holding("toughness", "hex")), "with the same skills in another order").toBe(before);
    expect(pickerKey(holding("hex", "hex", "curse")), "how often each is held").not.toBe(
      pickerKey(holding("hex", "curse", "curse")),
    );
  },
);

rule({ req: ["SK-1"], m: "M2" }, "only the latest look-up's outcome counts, a failure included", async () => {
  const failing = () => Promise.reject(new Error("The skill list couldn't be read."));
  await expect(
    latestOnly(failing, () => false),
    "a failed look-up replaced meanwhile",
  ).resolves.toBeUndefined();
  await expect(
    latestOnly(failing, () => true),
    "a failed look-up that's still the latest",
  ).rejects.toThrow("The skill list couldn't be read.");
  await expect(
    latestOnly(
      async () => "lists",
      () => false,
    ),
    "a look-up replaced meanwhile",
  ).resolves.toBeUndefined();
  await expect(
    latestOnly(
      async () => "lists",
      () => true,
    ),
    "the latest look-up",
  ).resolves.toBe("lists");

  // Whether it's the latest is asked once the look-up ends, not as it starts.
  let latest = true;
  const ending = latestOnly(
    async () => {
      latest = false;
      throw new Error("The skill list couldn't be read.");
    },
    () => latest,
  );
  await expect(ending, "a failed look-up replaced while it ran").resolves.toBeUndefined();
});
