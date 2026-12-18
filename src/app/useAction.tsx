// Runs a form's action, tracking whether it's busy and what went wrong.

import { useLayoutEffect, useRef, useState } from "react";
import { reportError } from "./error-service";
import { focusLost, useTakeLostFocus } from "./focus";
import { messageFor } from "./messages";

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
  // failed, or the control has gone, the message saying what happened takes focus instead.
  const startedFrom = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (busy) return;
    const from = startedFrom.current;
    startedFrom.current = null;
    if (!error && from instanceof HTMLElement && from !== document.body && from.isConnected && focusLost()) {
      from.focus({ preventScroll: true });
    }
  }, [busy]);

  async function run(action: () => Promise<string | void>): Promise<void> {
    startedFrom.current = document.activeElement;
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
      setError(messageFor(e));
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }

  return { busy, error, notice, run };
}

/** What an action gave or why it failed. It takes focus if the control that had it went away (NF-9). */
export function Feedback({ error, notice }: { error: string | null; notice: string | null }) {
  const errorShown = useRef<HTMLParagraphElement>(null);
  const noticeShown = useRef<HTMLParagraphElement>(null);
  useTakeLostFocus(errorShown, error);
  useTakeLostFocus(noticeShown, notice);
  return (
    <>
      {error && (
        <p ref={errorShown} className="error" role="alert">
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
