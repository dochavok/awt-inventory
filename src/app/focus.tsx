// NF-9: page titles, and where focus goes as screens and panels change, so a
// screen reader reads out what happened. Moving to another screen puts focus
// on its heading; a button that stays on screen keeps focus; a form or
// confirmation that opens in place takes focus and gives it back to the button
// that opened it when cancelled (Escape too); and when an action takes away
// the control that had focus, the message saying what happened takes it.

import { useEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";

/** What can take focus without being given a tabindex. */
const FOCUSABLE = "a[href], button, input, select, textarea, [tabindex]";

/**
 * Sets the page title: the parts given, most specific first, then the app's name; parts not
 * known yet are left out. Rendered beside the screen's heading, so only what's shown sets it
 * (a character's screen, or the "Character not found" in its place).
 */
export function PageTitle({ parts }: { parts: (string | undefined)[] }) {
  const title = [...parts.filter(Boolean), "AWT Inventory"].join(" · ");
  useEffect(() => {
    document.title = title;
  }, [title]);
  return null;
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

/**
 * Gives a tapped button focus, as Chrome and computers do but Safari on iPhone doesn't, so what
 * happens next (the button keeping focus, or a message taking it when the button goes) is the
 * same on every phone. Runs before the button's own click handler. Returns what stops it.
 */
export function focusTappedButtons(): () => void {
  const tapped = (e: MouseEvent) => {
    const button = e.target instanceof Element ? e.target.closest("button") : null;
    if (!button || document.activeElement === button) return;
    // Enter in a field sends its form's submit button a click (not a tap): focus stays in the field.
    if (e.detail === 0 && button.form?.contains(document.activeElement)) return;
    button.focus({ preventScroll: true });
  };
  document.addEventListener("click", tapped, true);
  return () => document.removeEventListener("click", tapped, true);
}

/** Whether focus is on the page itself, as after the control that had it went away. */
export function focusLost(): boolean {
  return document.activeElement === null || document.activeElement === document.body;
}

/**
 * After a move to another screen: focus its heading once it shows. Left alone if something has
 * taken focus meanwhile (such as an Undo offer). Returns what stops waiting.
 */
export function focusNewScreen(): () => void {
  const before = document.activeElement;
  const attempt = (): boolean => {
    const main = document.querySelector("main");
    const active = document.activeElement;
    if (main?.contains(active) || (active !== before && !focusLost())) return true;
    const heading = main?.querySelector<HTMLElement>("h1");
    if (!heading) return false;
    focusOn(heading);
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

/** A key handler that calls `cancel` on Escape, unless something inside has handled it already. */
export function onEscape(cancel: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    cancel();
  };
}

/** The first field or button a panel opens at: one that can be used, and is reached by Tab. */
const FIRST_FIELD = "a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, [tabindex='0']";

/** Focuses the first field or button in `ref`'s element as it shows. */
export function useFocusFirstField(ref: { current: HTMLElement | null }): void {
  useEffect(() => focusOn(ref.current?.querySelector<HTMLElement>(FIRST_FIELD) ?? null), []);
}

/**
 * A form or confirmation that opens in place: it takes focus at its first field or button as
 * it opens, and Escape cancels it, except while `busy` (when its Cancel can't be used either).
 */
export function InPlace({
  onCancel,
  busy = false,
  children,
}: {
  onCancel: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useFocusFirstField(panel);
  return (
    <div ref={panel} onKeyDown={onEscape(() => !busy && onCancel())}>
      {children}
    </div>
  );
}

/**
 * A button that stays on screen while its action changes things in place (its label may
 * change): it keeps focus. It stays enabled while `busy` (a disabled button drops focus) and
 * does nothing meanwhile. On an iPhone it takes focus when tapped only through
 * `focusTappedButtons`, which App installs.
 */
export function StayingButton({
  busy,
  onClick,
  ...props
}: { busy: boolean; onClick: () => void } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "disabled">) {
  return (
    <button
      type="button"
      {...props}
      aria-disabled={busy}
      onClick={() => {
        if (!busy) onClick();
      }}
    />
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
    /** The props for the button that opens `panel`, or cancels it if it's open. */
    opener: (panel: T) => ({
      ref: (button: HTMLElement | null) => {
        if (button) openers.current.set(panel, button);
      },
      onClick: () => (open === panel ? cancel() : setOpen(panel)),
    }),
    cancel,
    /**
     * Closes the panel once its action is done: the message saying what happened takes focus.
     * Given a panel, closes only that one, not one opened since.
     */
    close: (panel?: T) => setOpen((now) => (panel === undefined || now === panel ? null : now)),
  };
}
