// The Undo offers shown on a list (IN-15): they belong to the player signed in,
// so signing out, or another player signing in, ends them, and a change that
// finishes after a sign-out offers nothing. That the bar shows them, and that
// Undo works, is the browser tests' (tests/browser/inventory.spec.ts).

import { expect } from "vitest";
import { openUndo, undoFor, undoPlayerIs } from "../../src/app/undo";
import { rule } from "../support/rule";

const WREN_ITEMS = "#/characters/wren/items";
const BRIN_ITEMS = "#/characters/brin/items";

/** A change that can still be undone. */
const change = () => ({ undo: async () => undefined, canUndo: () => true });

/** Starts each test with nobody signed in, then `uid`. */
function signedIn(uid: string): void {
  undoPlayerIs(null);
  undoPlayerIs(uid);
}

rule({ req: ["IN-15"], m: "M2" }, "another player signing in ends every offer", () => {
  signedIn("bram");
  undoFor(WREN_ITEMS)("Silk Rope deleted.", change());
  undoFor(BRIN_ITEMS)("Iron Pot deleted.", change());
  expect(openUndo(WREN_ITEMS)?.message, "Wren's offer while Bram is signed in").toBe("Silk Rope deleted.");
  undoPlayerIs("cass");
  expect(openUndo(WREN_ITEMS), "Wren's offer once Cass is signed in").toBeUndefined();
  expect(openUndo(BRIN_ITEMS), "Brin's offer once Cass is signed in").toBeUndefined();
});

rule({ req: ["IN-15"], m: "M2" }, "signing out ends every offer", () => {
  signedIn("bram");
  undoFor(WREN_ITEMS)("Silk Rope deleted.", change());
  undoPlayerIs(null);
  undoPlayerIs("bram");
  expect(openUndo(WREN_ITEMS), "Wren's offer after Bram signed out and in again").toBeUndefined();
});

rule(
  { req: ["IN-15"], m: "M2" },
  "a change that finishes after its player signed out offers nothing, even once they're back",
  () => {
    signedIn("bram");
    const offer = undoFor(WREN_ITEMS);
    undoPlayerIs(null);
    offer("Silk Rope deleted.", change());
    expect(openUndo(WREN_ITEMS), "the offer made while signed out").toBeUndefined();

    const later = undoFor(WREN_ITEMS);
    undoPlayerIs("bram");
    later("Silk Rope deleted.", change());
    expect(openUndo(WREN_ITEMS), "the offer of a change started while signed out").toBeUndefined();

    const another = undoFor(WREN_ITEMS);
    undoPlayerIs(null);
    undoPlayerIs("bram");
    another("Silk Rope deleted.", change());
    expect(openUndo(WREN_ITEMS), "the offer of a change started before Bram signed out and in").toBeUndefined();
  },
);

rule({ req: ["IN-15"], m: "M2" }, "an offer is kept per list, and goes once it can't be undone", () => {
  signedIn("bram");
  const wrens = change();
  undoFor(WREN_ITEMS)("Silk Rope deleted.", wrens);
  undoFor(BRIN_ITEMS)("Iron Pot deleted.", change());
  expect(openUndo(WREN_ITEMS)?.message, "Wren's offer after Brin's").toBe("Silk Rope deleted.");
  wrens.canUndo = () => false;
  expect(openUndo(WREN_ITEMS), "Wren's offer once it can't be undone").toBeUndefined();
  expect(openUndo(BRIN_ITEMS)?.message, "Brin's offer").toBe("Iron Pot deleted.");
});
