// Runs a form's action, tracking whether it's busy and what went wrong.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { ValidationError } from "../errors";
import { reportError } from "./error-service";
import { focusLost, focusOn, useTakeLostFocus } from "./focus";
import { messageFor } from "./messages";

/**
 * NF-9: a refusal about one field the form has (its `name` is the field the refusal names):
 * the field is marked not valid and described by the refusal's message (`error`) until it's
 * changed, and takes focus unless the player has moved on to something outside the form.
 * Returns what unmarks it, or null when the form has no such field.
 *
 * Done on the page, not in each field's props, so every form gets it from `useAction` alone. It
 * relies on the form's `Feedback` showing the message inside the form, and on React not writing a
 * field's `aria-describedby` again while it's marked. A hint's id from `useId` never changes, and
 * a count near the limit (NF-6) comes and goes only as the field's text changes: the field's own
 * input listener below unmarks it first, so React then writes its new description over the
 * restored one.
 */
function markRefused(form: HTMLFormElement, field: string, error: string): (() => void) | null {
  const control = form.elements.namedItem(field);
  if (!(
    control instanceof HTMLInputElement ||
    control instanceof HTMLSelectElement ||
    control instanceof HTMLTextAreaElement
  )) {
    return null;
  }
  const hint = control.getAttribute("aria-describedby");
  // This action's own message, not another one shown in the same form.
  const message = [...form.querySelectorAll<HTMLElement>("[data-feedback='error']")].find(
    (shown) => shown.textContent === error,
  );
  control.setAttribute("aria-invalid", "true");
  if (message?.id) control.setAttribute("aria-describedby", [message.id, hint].filter(Boolean).join(" "));
  const unmark = () => {
    control.removeEventListener("input", unmark);
    control.removeAttribute("aria-invalid");
    if (hint === null) control.removeAttribute("aria-describedby");
    else control.setAttribute("aria-describedby", hint);
  };
  control.addEventListener("input", unmark);
  if (focusLost() || form.contains(document.activeElement)) focusOn(control);
  return unmark;
}

/**
 * The actions of one screen, which run one at a time: while one saves, every control on the screen
 * waits, as a control already does for its own action, so two changes never land at once. One
 * started meanwhile (the reload after an Undo) runs once those before it end, and the screen stays
 * busy until then. The screen says one thing at a time: what an action says replaces what the
 * others said.
 */
class ActionQueue {
  private waiting = 0;
  private last: Promise<void> = Promise.resolve();
  private readonly listeners = new Set<() => void>();
  /** Each action's `clear`, to hear when another one says something. */
  private readonly speakers = new Set<() => void>();

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  readonly join = (clear: () => void) => {
    this.speakers.add(clear);
    return () => void this.speakers.delete(clear);
  };

  /** The action whose `clear` this is says something now: every other one's message goes. */
  said(by: () => void) {
    for (const clear of this.speakers) if (clear !== by) clear();
  }

  readonly busy = () => this.waiting > 0;

  /** Waits for the actions before this one; what it gives ends this one's turn. */
  enter(): Promise<() => void> {
    const before = this.last;
    let leave!: () => void;
    this.last = new Promise((resolve) => (leave = resolve));
    this.count(1);
    return before.then(() => () => {
      this.count(-1);
      leave();
    });
  }

  private count(by: number) {
    this.waiting += by;
    for (const listener of this.listeners) listener();
  }
}

const ScreenActions = createContext<ActionQueue | null>(null);

/** Gives the screen inside it one queue for its actions; App gives each screen its own. */
export function OneActionAtATime({ children }: { children: ReactNode }) {
  const [queue] = useState(() => new ActionQueue());
  return <ScreenActions.Provider value={queue}>{children}</ScreenActions.Provider>;
}

/**
 * `onBusy`, when given, hears when an action starts and ends. The sign-in and
 * sign-up screens use it to stay on screen while Firebase signs in, so their
 * outcome (or refusal) is shown where it was asked for.
 *
 * `busy` is the screen's: whether any of its actions is running or waiting (`OneActionAtATime`).
 * An action outside a screen has a queue of its own.
 */
export function useAction(onBusy?: (busy: boolean) => void) {
  return useActionIn(useContext(ScreenActions), onBusy);
}

/**
 * Reading what a screen shows, as it opens or as a search is typed: not a change, so it neither
 * waits for the screen's changes nor makes the screen wait (a search box stays usable while its
 * look-up runs).
 */
export function useLookUp() {
  return useActionIn(null);
}

function useActionIn(screenQueue: ActionQueue | null, onBusy?: (busy: boolean) => void) {
  const [ownQueue] = useState(() => new ActionQueue());
  const queue = screenQueue ?? ownQueue;
  const screenBusy = useSyncExternalStore(queue.subscribe, queue.busy);
  // This action's own, counting its runs: what had focus as the first started is given back once
  // the last ends (NF-9).
  const [busy, setBusy] = useState(false);
  const runs = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // NF-9: what had focus as the action started. A button disabled while it runs drops focus; once it
  // has worked, focus goes back to it if it's still there (before a message can take it). If it
  // was refused because of one of its form's fields, that field takes focus. If it failed
  // otherwise, or the control has gone, the message saying what happened takes focus instead.
  // Not until the screen's actions have all ended, as one this one started (a reload) keeps the
  // button disabled.
  const startedFrom = useRef<Element | null>(null);
  const refusedField = useRef<string | null>(null);
  const unmarkRefused = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (busy || screenBusy) return;
    const from = startedFrom.current;
    const field = refusedField.current;
    startedFrom.current = null;
    refusedField.current = null;
    const form = from instanceof Element ? from.closest("form") : null;
    if (error && field && form) {
      unmarkRefused.current = markRefused(form, field, error);
    } else if (!error && from instanceof HTMLElement && from !== document.body && from.isConnected && focusLost()) {
      from.focus({ preventScroll: true });
    }
  }, [busy, screenBusy]);
  // A form that goes while a field is marked leaves nothing behind.
  useEffect(() => () => unmarkRefused.current?.(), []);

  /** Clears what the last action said, as when it no longer applies, and unmarks a refused field. */
  const clear = useCallback(() => {
    unmarkRefused.current?.();
    unmarkRefused.current = null;
    setError(null);
    setNotice(null);
  }, []);
  useEffect(() => queue.join(clear), [queue, clear]);
  /** This action says something now (an Undo offer), so what the screen's other actions said goes. */
  const sayingNow = useCallback(() => queue.said(clear), [queue, clear]);

  async function run(action: () => Promise<string | void>): Promise<void> {
    if (runs.current++ === 0) {
      startedFrom.current = document.activeElement;
      setBusy(true);
      onBusy?.(true);
    }
    unmarkRefused.current?.();
    unmarkRefused.current = null;
    setError(null);
    setNotice(null);
    const leave = await queue.enter();
    try {
      const done = await action();
      if (done) {
        setNotice(done);
        queue.said(clear);
      }
    } catch (e) {
      // NF-12: refusals the user is shown aren't reported; anything else is.
      reportError(e);
      if (e instanceof ValidationError) refusedField.current = e.part ?? e.field;
      setError(messageFor(e));
      queue.said(clear);
    } finally {
      leave();
      if (--runs.current === 0) {
        setBusy(false);
        onBusy?.(false);
      }
    }
  }

  return { busy: screenBusy, error, notice, run, clear, sayingNow };
}

/**
 * What an action gave or why it failed. It takes focus if the control that had it went away
 * (NF-9). A refused field points at the failure by its id (`markRefused`).
 */
export function Feedback({ error, notice }: { error: string | null; notice: string | null }) {
  const errorShown = useRef<HTMLParagraphElement>(null);
  const noticeShown = useRef<HTMLParagraphElement>(null);
  const errorId = useId();
  useTakeLostFocus(errorShown, error);
  useTakeLostFocus(noticeShown, notice);
  return (
    <>
      {error && (
        <p ref={errorShown} id={errorId} className="error" role="alert" data-feedback="error">
          {error}
        </p>
      )}
      {notice && (
        <p ref={noticeShown} className="notice" role="status">
          {notice}
        </p>
      )}
    </>
  );
}
