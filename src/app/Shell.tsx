// The parts around every screen: the header with its links and the screen's
// help link (DOC-1), the connection bar (NF-3), the new-version bar (NF-14),
// what the server refused (NF-3), and the reminder to verify an email (AC-1).

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Accounts } from "../data/accounts";
import type { RefusedChange } from "../data/firestore-store";
import { ProfileRefusedError, ValidationError } from "../errors";
import { reportError } from "./error-service";
import { FinishSignUp } from "./screens/FinishSignUp";
import type { InventoryStore } from "../data/store";
import type { AuthProvider, AuthUser } from "../platform/auth";
import type { NewVersion } from "./new-version";
import { useTakeLostFocus } from "./focus";
import { href } from "./router";
import { Feedback, useAction } from "./useAction";

/**
 * `help` is the help page for the screen shown; none while the app doesn't yet know which screen that is.
 * `held` is true while a sign-in or sign-up is being finished on its own screen.
 */
export function Header({ signedIn, help, held }: { signedIn: boolean; help: string | undefined; held: boolean }) {
  return (
    <header className="app-header">
      {/* Home: the start screen, which opens the characters, or sign-in when signed out. Not while a
          sign-in or sign-up is finishing: leaving would drop the screen that shows how it went. */}
      {held ? (
        <span className="app-name">AWT Inventory</span>
      ) : (
        <a className="app-name" href={href("")}>
          AWT Inventory
        </a>
      )}
      <nav aria-label="Main" className="app-nav">
        {signedIn && (
          <>
            <a href={href("characters")}>Characters</a>
            <a href={href("titles")}>Titles</a>
            <a href={href("account")}>Account</a>
          </>
        )}
        {help !== undefined && <a href={href(help)}>Help</a>}
      </nav>
    </header>
  );
}

/** How often the connection bar checks for signal and changes waiting. */
const CHECK_MS = 2_000;

/** How long the bar says the changes waiting offline have all been sent. */
const SENT_MS = 5_000;

interface Status {
  online: boolean;
  waiting: number;
}

/**
 * Since the last check that found signal and nothing waiting: whether a check found changes waiting
 * offline ("waited"); then, once they've all gone, "sent".
 */
type SentPhase = "none" | "waited" | "sent";

function nextPhase(phase: SentPhase, status: Status): SentPhase {
  if (status.online && status.waiting === 0) return phase === "waited" ? "sent" : "none";
  // Only a check that found changes waiting offline counts, so a change only ever seen with signal doesn't say "sent".
  if (!status.online && status.waiting > 0) return "waited";
  return phase === "waited" ? "waited" : "none";
}

/**
 * NF-3: shows when the app is offline, and how many changes are waiting to be sent. Once changes that waited
 * offline have all been sent, says so for a few seconds. Hidden otherwise.
 */
export function ConnectionBar({ store }: { store: InventoryStore }) {
  const [status, setStatus] = useState<Status>({ online: true, waiting: 0 });
  const [phase, setPhase] = useState<SentPhase>("none");
  // Worked out while drawing, not in an effect, so the bar goes straight from "Sending…" to "All changes
  // sent." rather than vanishing for a moment and coming back as a new status a screen reader may not read.
  // `status` is a new object only when what it says changes.
  const [phaseFor, setPhaseFor] = useState(status);
  if (phaseFor !== status) {
    setPhaseFor(status);
    setPhase(nextPhase(phase, status));
  }

  useEffect(() => {
    if (phase !== "sent") return;
    const timer = setTimeout(() => setPhase((p) => (p === "sent" ? "none" : p)), SENT_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // One check at a time: signal coming or going during a check asks for another straight after.
    let running = false;
    let again = false;
    const check = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      clearTimeout(timer);
      const browserOnline = navigator.onLine;
      // The same status as before keeps the same object, so the bar isn't drawn again.
      const show = (next: (old: Status) => Status) =>
        setStatus((old) => {
          const value = next(old);
          return value.online === old.online && value.waiting === old.waiting ? old : value;
        });
      try {
        const s = await store.syncStatus();
        if (!stopped) show(() => ({ online: browserOnline && s.online, waiting: s.pendingChanges }));
      } catch {
        if (!stopped) show((old) => ({ ...old, online: browserOnline }));
      }
      running = false;
      if (stopped) return;
      if (again) {
        again = false;
        void check();
      } else timer = setTimeout(() => void check(), CHECK_MS);
    };
    const now = () => void check();
    window.addEventListener("online", now);
    window.addEventListener("offline", now);
    void check();
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("online", now);
      window.removeEventListener("offline", now);
    };
  }, [store]);

  const idle = status.online && status.waiting === 0;
  if (idle && phase !== "sent") return null;
  const changes = status.waiting === 1 ? "1 change" : `${status.waiting} changes`;
  return (
    <div role="status" aria-label="Connection" className={`connection ${status.online ? "syncing" : "offline"}`}>
      {idle
        ? "All changes sent."
        : status.online
          ? `Sending ${changes}…`
          : `Offline. ${status.waiting === 0 ? "Changes you make are saved on this phone." : `${changes} waiting to be sent.`}`}
    </div>
  );
}

/** NF-14: offers a new version once it's stored on the phone. It never reloads by itself. */
export function NewVersionBar({ newVersion }: { newVersion: NewVersion }) {
  const ready = useSyncExternalStore(newVersion.subscribe, newVersion.ready);
  const [reloading, setReloading] = useState(false);
  if (!ready) return null;
  return (
    <div role="status" aria-label="New version" className="connection new-version">
      A new version is ready.{" "}
      <button
        type="button"
        className="secondary"
        disabled={reloading}
        onClick={() => {
          setReloading(true);
          newVersion.reload().catch((error: unknown) => {
            console.warn("Couldn't switch to the new version", error);
            setReloading(false);
          });
        }}
      >
        Reload
      </button>
    </div>
  );
}

const KIND_NAMES: Record<RefusedChange["kind"], string> = {
  character: "character",
  entry: "entry",
  history: "history record",
  title: "title",
  report: "report",
  profile: "display name",
};

/** What to tell the user about a change the server refused (NF-3). */
export function refusalMessage(change: RefusedChange): string {
  const what = change.name
    ? `the ${KIND_NAMES[change.kind]} "${change.name}"`
    : `a change to a ${KIND_NAMES[change.kind]}`;
  const why =
    change.kind === "character" && change.name
      ? " Another of your characters may already have that name, from another phone."
      : "";
  return `The server refused ${what}, so it's been undone on this phone.${why}`;
}

/** NF-3: tells the user about each change the server refused once it was sent. */
export function RefusedNotices({ subscribe }: { subscribe: (listener: (c: RefusedChange) => void) => () => void }) {
  const [messages, setMessages] = useState<string[]>([]);
  useEffect(() => subscribe((change) => setMessages((old) => [...old, refusalMessage(change)])), [subscribe]);
  if (messages.length === 0) return null;
  return (
    <div className="card error-card" role="alert">
      {messages.map((m, i) => (
        <p key={i}>{m}</p>
      ))}
      <button type="button" className="secondary" onClick={() => setMessages([])}>
        OK
      </button>
    </div>
  );
}

/**
 * AC-1: an email account must be verified before anything can be stored, and its
 * profile is made only then. Shown above every screen until it is, once per
 * sign-in (App gives each sign-in its own); picks up a verification done in
 * another tab or app when the app is back in view. Once verified, the profile is
 * made with the display name this phone kept, or the user is asked for one. If
 * the server still refuses it, that's reported (NF-12) and shown with a way to
 * sign out, and tried again whenever the app is back in view.
 * `onChange` lets the screen start afresh once the profile is made, or first refused (`refused`).
 */
/** What I've verified it says once it finds the email verified (AC-1). */
const CONFIRMED = "Email confirmed. You can save to your account now.";

export function VerifyEmail({
  auth,
  accounts,
  onChange,
}: {
  auth: AuthProvider;
  accounts: Accounts;
  onChange: (refused: boolean) => void;
}) {
  const [user, setUser] = useState<AuthUser | null>(() => auth.currentUser());
  const [askName, setAskName] = useState(false);
  /** Why the server refused the profile. */
  const [refused, setRefused] = useState<string | null>(null);
  const verify = useAction();
  // Once this sign-in has its profile, it isn't looked up again; a finish under way is shared.
  const finished = useRef(false);
  const running = useRef<Promise<void> | null>(null);
  // Whether the screen was shown before the account was finished: it then starts afresh once it is.
  const waited = useRef(user?.provider === "password" && !user.emailVerified);
  const refusedBefore = useRef(false);

  const done = useCallback(() => {
    finished.current = true;
    setAskName(false);
    setRefused(null);
    if (waited.current) onChange(false);
  }, [onChange]);

  /** Makes the profile of a verified email sign-in that has none yet. */
  const finish = useCallback(
    (latest: AuthUser | null): Promise<void> => {
      if (!latest || latest.provider !== "password" || !latest.emailVerified || finished.current) {
        return Promise.resolve();
      }
      running.current ??= (async () => {
        // With a display name kept on this phone, the profile is about to be made.
        if (accounts.keptDisplayName() !== undefined) waited.current = true;
        try {
          await accounts.finishSignUp();
          done();
        } catch (error) {
          waited.current = true;
          if (error instanceof ValidationError && error.field === "displayName") {
            setRefused(null);
            setAskName(true);
          } else if (error instanceof ProfileRefusedError) {
            // NF-12: the app and the rules disagree; reported once per refusal shown. Any other
            // refusal means the player signed out meanwhile, so there's nothing to show.
            if (!refusedBefore.current) reportError(error);
            // The screen behind no longer waits for a verified email: it starts afresh the first time only.
            if (!refusedBefore.current) onChange(true);
            refusedBefore.current = true;
            setRefused(error.message);
          } else throw error;
        }
      })().finally(() => {
        running.current = null;
      });
      return running.current;
    },
    [accounts, done, onChange],
  );

  /** The latest sign-in, with its profile made if it's now verified. The notice stays until then. */
  const recheck = useCallback(async () => {
    let latest = auth.currentUser();
    // Only a sign-in still waiting for its email takes the network to check again.
    if (latest?.provider === "password" && !latest.emailVerified && auth.refresh) latest = await auth.refresh();
    await finish(latest);
    setUser(latest);
    return latest;
  }, [auth, finish]);

  useEffect(() => {
    // Without signal the profile may not be readable; it's tried again when the app is next in view.
    void finish(auth.currentUser()).catch(() => undefined);
    const inView = () => {
      if (document.visibilityState === "visible" && !finished.current) void recheck().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", inView);
    return () => document.removeEventListener("visibilitychange", inView);
  }, [auth, finish, recheck]);

  // NF-9: the refusal replaces the button that had focus, so its message takes it.
  const refusedCard = useRef<HTMLDivElement>(null);
  useTakeLostFocus(refusedCard, refused);

  // AC-1: once I've verified it finds the email verified, the notice gives way to a message saying
  // so, until the player moves to another screen.
  const confirmed =
    user?.provider === "password" && user.emailVerified && verify.notice === CONFIRMED ? CONFIRMED : null;
  const { clear } = verify;
  useEffect(() => {
    if (!confirmed) return;
    window.addEventListener("hashchange", clear);
    return () => window.removeEventListener("hashchange", clear);
  }, [confirmed, clear]);

  if (refused) {
    return (
      <div ref={refusedCard} className="card error-card" role="alert">
        <p>{refused}</p>
        <button type="button" className="secondary" onClick={() => void accounts.signOut()}>
          Sign out
        </button>
      </div>
    );
  }
  if (askName) {
    return (
      <FinishSignUp
        accounts={accounts}
        onFinished={() => {
          waited.current = true;
          done();
        }}
      />
    );
  }
  if (confirmed) return <Feedback error={null} notice={confirmed} />;
  if (!user || user.provider !== "password" || user.emailVerified) return null;
  return (
    <section className="card note" aria-labelledby="verify-title">
      <h2 id="verify-title">Check your email</h2>
      <p>
        We sent a link to {user.email} to confirm it&apos;s yours. Until then, nothing can be saved to your account.
      </p>
      <Feedback error={verify.error} notice={verify.notice} />
      <button
        type="button"
        className="secondary"
        disabled={verify.busy}
        onClick={() =>
          void verify.run(async () => {
            await auth.sendEmailVerification();
            return "Sent. Check your inbox.";
          })
        }
      >
        Send the email again
      </button>
      {auth.refresh && (
        <button
          type="button"
          className="secondary"
          disabled={verify.busy}
          onClick={() =>
            void verify.run(async () => {
              const latest = await recheck();
              if (!latest?.emailVerified) return "Not verified yet. Check for the email, then try again.";
              return CONFIRMED;
            })
          }
        >
          I&apos;ve verified it
        </button>
      )}
    </section>
  );
}
