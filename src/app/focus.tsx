// NF-9: page titles, and where focus goes as screens and panels change, so a
// screen reader reads out what happened. Moving to another screen puts focus
// on its heading; a form or confirmation that opens in place takes focus and
// gives it back to the button that opened it when cancelled (Escape too);
// and when an action takes away the control that had focus, the message
// saying what happened takes it.

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

/** What can take focus without being given a tabindex. */
const FOCUSABLE = "a[href], button, input, select, textarea, [tabindex]";

/**
 * Sets the page title: the parts given, most specific first, then the app's name. Parts not
 * known yet (still loading) are left out. Nothing for `null`, where a part shown inside the
 * screen (such as CharacterNotFound) sets its own.
 */
export function usePageTitle(parts: (string | undefined)[] | null): void {
  const title = parts && [...parts.filter(Boolean), "AWT Inventory"].join(" · ");
  useEffect(() => {
    if (title !== null) document.title = title;
  }, [title]);
}

/** Scrolls an element just far enough to show it. */
export function bringIntoView(element: HTMLElement | null): void {
  element?.scrollIntoView({ block: "nearest" });
}

/** Focuses an element, a heading or message too, and shows it. */
export function focusOn(element: HTMLElement | null): void {
  if (!element) return;
  if (!element.matches(FOCUSABLE)) element.setAttribute("tabindex", "-1");
  element.focus({ preventScroll: true });
  bringIntoView(element);
}

/** Whether focus is on the page itself, as after the control that had it went away. */
export function focusLost(): boolean {
  return document.activeElement === null || document.activeElement === document.body;
}

/** What the next screen focuses instead of its heading, once it shows (a selector). */
let instead: string | null = null;

/** Asks the next screen to focus what `selector` finds, such as the Undo offer, instead of its heading. */
export function focusOnNextScreen(selector: string): void {
  instead = selector;
}

/**
 * After a move to another screen: focus its heading once it shows (or what focusOnNextScreen
 * asked for, if it's there). Left alone if something has taken focus meanwhile. Returns what
 * stops waiting.
 */
export function focusNewScreen(): () => void {
  const wanted = instead;
  instead = null;
  const before = document.activeElement;
  const attempt = (): boolean => {
    const main = document.querySelector("main");
    const active = document.activeElement;
    if (main?.contains(active) || (active !== before && !focusLost())) return true;
    const heading = main?.querySelector<HTMLElement>("h1");
    if (!heading) return false;
    focusOn((wanted && main!.querySelector<HTMLElement>(wanted)) || heading);
    return true;
  };
  if (attempt()) return () => {};
  // The heading shows once the screen has loaded what it shows.
  const observer = new MutationObserver(() => {
    if (attempt()) observer.disconnect();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return () => observer.disconnect();
}

/** Takes focus for `ref`'s element when `key` changes (and as it shows), if the control that had focus went away. */
export function useTakeLostFocus(ref: { current: HTMLElement | null }, key: unknown): void {
  useEffect(() => {
    if (key && focusLost()) focusOn(ref.current);
  }, [key]);
}

/**
 * A form or confirmation that opens in place: it takes focus at its first field or button as
 * it opens, and Escape cancels it.
 */
export function InPlace({ onCancel, children }: { onCancel: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => focusOn(panel.current?.querySelector<HTMLElement>(FOCUSABLE) ?? null), []);
  const escape = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    onCancel();
  };
  return (
    <div ref={panel} onKeyDown={escape}>
      {children}
    </div>
  );
}

/**
 * Which in-place panel is open, and the buttons that open them: cancelling one gives focus back
 * to the button that opened it, as it shows again.
 */
export function usePanels<T extends string>() {
  const [open, setOpen] = useState<T | null>(null);
  const openers = useRef(new Map<T, HTMLElement>());
  const giveBack = useRef<T | null>(null);
  useEffect(() => {
    if (giveBack.current === null) return;
    focusOn(openers.current.get(giveBack.current) ?? null);
    giveBack.current = null;
  });
  const cancel = () => {
    giveBack.current = open;
    setOpen(null);
  };
  return {
    open,
    /** The ref for the button that opens `panel`. */
    opener: (panel: T) => (button: HTMLElement | null) => {
      if (button) openers.current.set(panel, button);
    },
    /** Opens `panel`, or cancels it if it's open. */
    toggle: (panel: T) => (open === panel ? cancel() : setOpen(panel)),
    cancel,
    /**
     * Closes the panel once its action is done: the message saying what happened takes focus.
     * Given a panel, closes only that one, not one opened since.
     */
    close: (panel?: T) => setOpen((now) => (panel === undefined || now === panel ? null : now)),
  };
}
