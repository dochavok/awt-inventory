# Test-change log

Fixes to existing tests, test settings or CI that don't change how the app
should behave (TF-6 step 2): a bug in a test, or a change a new version of a
test tool needs. A change that edits this log may change existing tests, as
an edit to `inventory-requirements.md` may (TF-7), so only edit it to add an
entry. A change to how the app
should behave goes in the requirements instead, never here.

Add new entries at the end. Each one gives the date, the issue or pull
request, the tests or settings changed, what was wrong, and that Craig
confirmed it (TF-6 step 1).

## Entries

### 2026-12-27: fast-check 5 (#149)

- **Changed:** `tests/support/arbitraries.ts`, `tests/properties/damage.test.ts`, `equipping.test.ts` and `totals.test.ts`: `import fc from "fast-check"` became `import * as fc from "fast-check"`, and each of the 12 property tests' bodies became `async`, with `await fc.assert(…)`.
- **What was wrong:** fast-check 5 has no default export, so the import failed. Its `fc.assert` also no longer throws when a property fails: it returns a rejected promise. Without `await`, a failing property would have left its own test passing (TF-8).
- **Confirmed by Craig:** 2026-12-27.

### 2026-12-27: firebase-tools 16 (#150)

- **Changed:** `.github/workflows/ci.yml`: the `access-rules` and `browser` jobs set up Java 25 instead of 21.
- **What was wrong:** firebase-tools 16 refuses to start the emulators on Java before 25.
- **Confirmed by Craig:** 2026-12-27 (the next-session prompt asked for the change).

### 2026-12-27: the 50-bonus refusals (usability audit M6, GR-2)

- **Changed:** `tests/data/grants.test.ts`, "a source holds at most 50 grants and a character at most 50 manual grants, and the refusal says so": its two refusal checks compare the whole message ("One source can have at most 50 bonuses." and "A character can have at most 50 manual bonuses.") instead of matching `/50/`.
- **What was wrong:** the checks only looked for "50", so a refusal still saying "grants" passed (found in code review); GR-2 has the app call grants bonuses.
- **Confirmed by Craig:** 2026-12-27.
