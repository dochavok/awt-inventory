// The skill picker's look-ups (SK-1, SK-1a): when they're read again, and which one's outcome
// the screen shows; a failure it doesn't show is still reported (NF-12).

import type { SkillView } from "../data/types";
import type { Character } from "../rules/types";

/**
 * What the picker's lists depend on: the character's level and class, and which skills it holds
 * and how often (SK-1a). It changes whenever they do, so the picker reads its lists again, such as
 * after accepting a replacement (SK-9), which keeps the number of skills.
 */
export function pickerKey(
  character: Pick<Character, "level" | "className">,
  skills: readonly Pick<SkillView, "skillId">[],
): string {
  const held = skills.map((s) => s.skillId).sort();
  return [character.className, character.level, ...held].join("\n");
}

/**
 * Runs a look-up whose outcome shows only while it's the latest (SK-1: only the latest search is
 * shown). A look-up replaced meanwhile gives `undefined`, whether it succeeded or failed, so its
 * failure never shows over a newer one; that failure goes to `report` instead (NF-12).
 */
export async function latestOnly<T>(
  lookUp: () => Promise<T>,
  isLatest: () => boolean,
  report: (error: unknown) => void,
): Promise<T | undefined> {
  try {
    const found = await lookUp();
    return isLatest() ? found : undefined;
  } catch (error) {
    if (isLatest()) throw error;
    report(error);
    return undefined;
  }
}
