// Runs a form's action, tracking whether it's busy and what went wrong.

import { useId, useLayoutEffect, useRef, useState } from "react";
import { ValidationError } from "../errors";
import { reportError } from "./error-service";
import { focusLost, focusOn, useTakeLostFocus } from "./focus";
import { messageFor } from "./messages";

/**
 * NF-9: a refusal about one field the form has (its `name` is the field the refusal names):
 * the field is marked not valid and described by the refusal's message until it's changed,
 * and takes focus. Returns what unmarks it, or null when the form has no such field.
 *
 * Done on the page, not in each field's props, so every form gets it from `useAction` alone. It
 * relies on the form's `Feedback` showing the message inside the form, and on React not writing a
 * field's `aria-describedby` again while it's marked (a hint's id from `useId` never changes).
 */
function markRefused(form: HTMLFormElement, field: string): (() => void) | null {
  const control = form.elements.namedItem(field);
  if (!(
    control instanceof HTMLInputElement ||
    control instanceof HTMLSelectElement ||
    control instanceof HTMLTextAreaElement
  )) {
    return null;
  }
  const hint = control.getAttribute("aria-describedby");
  const message = form.querySelector<HTMLElement>("p.error[role='alert']");
  control.setAttribute("aria-invalid", "true");
  if (message?.id) control.setAttribute("aria-describedby", [message.id, hint].filter(Boolean).join(" "));
  const unmark = () => {
    control.removeEventListener("input", unmark);
    control.removeAttribute("aria-invalid");
    if (hint === null) control.removeAttribute("aria-describedby");
    else control.setAttribute("aria-describedby", hint);
  };
  control.addEventListener("input", unmark);
  focusOn(control);
  return unmark;
}

/**
 * `onBusy`, when given, hears when an action starts and ends. The sign-in and
 * sign-up screens use it to stay on screen while Firebase signs in, so their
 * outcome (or refusal) is shown where it was asked for.
 */
export function useAction(onBusy?: (busy: boolean) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // NF-9: what had focus as the action started. A button disabled while it runs drops focus; once it
  // has worked, focus goes back to it if it's still there (before a message can take it). If it
  // was refused because of one of its form's fields, that field takes focus. If it failed
  // otherwise, or the control has gone, the message saying what happened takes focus instead.
  const startedFrom = useRef<Element | null>(null);
  const refusedField = useRef<string | null>(null);
  const unmarkRefused = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (busy) return;
    const from = startedFrom.current;
    const field = refusedField.current;
    startedFrom.current = null;
    refusedField.current = null;
    const form = from instanceof Element ? from.closest("form") : null;
    if (error && field && form) {
      unmarkRefused.current = markRefused(form, field);
    } else if (!error && from instanceof HTMLElement && from !== document.body && from.isConnected && focusLost()) {
      from.focus({ preventScroll: true });
    }
  }, [busy]);

  async function run(action: () => Promise<string | void>): Promise<void> {
    startedFrom.current = document.activeElement;
    unmarkRefused.current?.();
    unmarkRefused.current = null;
    setBusy(true);
    onBusy?.(true);
    setError(null);
    setNotice(null);
    try {
      const done = await action();
      if (done) setNotice(done);
    } catch (e) {
      // NF-12: refusals the user is shown aren't reported; anything else is.
      reportError(e);
      if (e instanceof ValidationError) refusedField.current = e.field;
      setError(messageFor(e));
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }

  return { busy, error, notice, run };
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
        <p ref={errorShown} id={errorId} className="error" role="alert">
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
