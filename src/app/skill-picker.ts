// The skill picker's look-ups (SK-1, SK-1a): when they're read again, and which one's outcome
// the screen shows.

import type { SkillView } from "../data/types";
import { NotImplementedError } from "../errors";

/**
 * What the picker's lists depend on among the character's skills: which skills it holds, and how
 * often (SK-1a). It changes whenever they do, so the picker reads its lists again, such as after
 * accepting a replacement (SK-9), which keeps the number of skills.
 */
export function pickerKey(_skills: readonly Pick<SkillView, "skillId">[]): string {
  throw NotImplementedError.stub("pickerKey", "M2");
}

/**
 * Runs a look-up whose outcome counts only while it's the latest (SK-1: only the latest search is
 * shown). A look-up replaced meanwhile gives `undefined`, whether it succeeded or failed, so its
 * failure never shows over a newer one.
 */
export async function latestOnly<T>(_lookUp: () => Promise<T>, _isLatest: () => boolean): Promise<T | undefined> {
  throw NotImplementedError.stub("latestOnly", "M2");
}
