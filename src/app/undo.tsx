// IN-15: after a delete, Undo is offered with no time limit, until another change
// is made to that character on this phone; so it is after accepting a skill's
// replacement (SK-9) and after marking one used from a list (IN-12). An entry is deleted on its own page and the offer shows on
// the list it was in, so the offer is kept here, with that list's address, for
// the bar on that list. The bar checks whether Undo is still possible each time
// it renders: a change on its list re-renders the list (a reload, or the action's
// own notice), and one made elsewhere is seen when the list opens again. Signing
// out, or another player signing in, ends every offer, as leaving the app does.

import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import type { Undoable } from "../data/store";
import { focusOn } from "./focus";
import { Feedback, useAction } from "./useAction";

interface Offer {
  message: string;
  change: Undoable;
  /** Whether a bar has shown it yet: the first time, it takes focus (NF-9), unless `keepFocus`. */
  shown?: boolean;
  /** NF-9: the control the change came from is still there, so it keeps focus (marking one used). */
  keepFocus?: boolean;
}

/**
 * The open offers, by the address of the list the change was made from (for a delete,
 * the list the record was in), where each shows. One per list: a change to one
 * character leaves another character's offer open (IN-15).
 */
const offers = new Map<string, Offer>();
const listeners = new Set<() => void>();
/** Who is signed in, as the app last said. */
let player: string | null = null;
/** Counts sign-ins and sign-outs, so a change started before one offers nothing. */
let session = 0;

/**
 * Called as a change that can be undone (a delete, accepting a replacement, or marking one used)
 * starts, on the list at the address `at`: returns what offers Undo for it once it's made. It
 * offers nothing if the player has signed out, or changed, since it started (IN-15).
 */
export function undoFor(at: string): (message: string, change: Undoable, keepFocus?: boolean) => void {
  const started = session;
  return (message, change, keepFocus = false) => {
    if (session !== started) return;
    // Offers that have ended are let go, with what they hold.
    for (const [address, offer] of offers) if (!offer.change.canUndo()) offers.delete(address);
    offers.set(at, { message, change, keepFocus });
    for (const listener of listeners) listener();
  };
}

/** Tells the offers who is signed in (`null` for no one); any change of player ends every offer (IN-15). */
export function undoPlayerIs(uid: string | null): void {
  if (uid === player) return;
  player = uid;
  session++;
  offers.clear();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The offer still open for the list at `at`, if any; one that has ended is let go, with what it holds. */
export function openUndo(at: string): Offer | undefined {
  const offer = offers.get(at);
  if (offer && !offer.change.canUndo()) offers.delete(at);
  return offers.get(at);
}

/** Shows the Undo offer for the list at `at` while it's open; `onUndone` reloads the list once it's undone. */
export function UndoBar({ at, onUndone }: { at: string; onUndone: () => void }) {
  // Read again on every render, so another change ends the offer at the list's next render.
  const offer = useSyncExternalStore(subscribe, () => openUndo(at));
  const act = useAction();
  // NF-9: a new offer takes focus the first time it shows, here after Remove for good or on the list
  // a delete went back to; before paint, so the new screen's heading doesn't take it first.
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!offer || offer.shown) return;
    offer.shown = true;
    if (!offer.keepFocus) focusOn(bar.current);
  }, [offer]);
  return (
    <>
      {offer && (
        <div ref={bar} className="card undo" role="status" aria-label="Undo">
          <span>{offer.message}</span>
          <button
            type="button"
            className="secondary"
            disabled={act.busy}
            onClick={() =>
              void act.run(async () => {
                await offer.change.undo();
                onUndone();
                return "Undone.";
              })
            }
          >
            Undo
          </button>
        </div>
      )}
      <Feedback error={act.error} notice={act.notice} />
    </>
  );
}
