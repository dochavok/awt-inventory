// The app shell: which screen shows, from the address and whether someone is
// signed in. Sign-ins last until the user signs out (AC-3). With signal, the
// whole account is read once signed in, so all of it stays on the phone (NF-3).

import { useCallback, useEffect, useRef, useState } from "react";
import { characterOf, type RefusedChange } from "../data/firestore-store";
import { focusLost, focusNewScreen, focusTappedButtons } from "./focus";
import { useRoute, type Route } from "./router";
import type { Services } from "./services";
import type { NewVersion } from "./new-version";
import { undoPlayerIs } from "./undo";
import { OneActionAtATime } from "./useAction";
import { ConnectionBar, Header, NewVersionBar, RefusedNotices, VerifyEmail } from "./Shell";
import { Account } from "./screens/Account";
import { CharacterPage, Characters, NewCharacter } from "./screens/Characters";
import { Category, EntryPage } from "./screens/Entries";
import { Equipment } from "./screens/Equipment";
import { Export } from "./screens/Export";
import { Help, helpFor } from "./screens/Help";
import { History } from "./screens/History";
import { ReportForm } from "./screens/Report";
import { Search } from "./screens/Search";
import { Skills } from "./screens/Skills";
import { Privacy } from "./screens/Privacy";
import { SignIn } from "./screens/SignIn";
import { SignUp } from "./screens/SignUp";
import { Titles } from "./screens/Titles";

/**
 * Whether a screen shows the record a refused change was to, so the change must leave it (NF-3).
 * Every screen is listed, so a new one must say.
 */
function shows(route: Route | null, { kind, id }: RefusedChange): boolean {
  if (route === null) return kind === "character";
  switch (route.screen) {
    case "character":
    case "category":
    case "entry":
    case "skills":
    case "history":
    case "equipment":
      // A character's screens show that character, its entries and history, and titles.
      if (kind === "profile" || kind === "report") return false;
      if (kind === "title" || id === undefined) return true;
      return (kind === "character" ? id : characterOf(id)) === route.id;
    case "titles":
      return kind === "title" || kind === "character";
    case "account":
      return kind === "profile";
    case "export":
      // Its list of characters; a character named in the address that's gone shows as not found.
      return kind === "character";
    case "help":
    case "privacy":
    case "search":
    case "new-character":
    case "report":
      // Search keeps what's typed: it reads its entries again itself when a change is refused.
      return false;
    case "characters":
    case "sign-in":
    case "sign-up":
      // The characters list: signed in, the sign-in addresses show it too.
      return kind === "character";
  }
}

/** How long after the app opens the whole account is read (NF-3, NF-4). */
const LOAD_DELAY_MS = 2_000;

/** `newVersion` is the service worker's (NF-14); left out where there isn't one. */
export function App({ services, newVersion }: { services: Services; newVersion?: NewVersion }) {
  const route = useRoute();
  const [signedIn, setSignedIn] = useState(() => services.auth.currentUser() !== null);
  // Firebase signs in before sign-up has made the profile, or before sign-in has
  // checked there is one. While either runs, its screen stays, so what happens
  // (or why it was refused) is shown there.
  const [holding, setHolding] = useState<"sign-in" | "sign-up" | null>(null);
  const hold = (screen: "sign-in" | "sign-up") => (busy: boolean) => setHolding(busy ? screen : null);

  // Until a kept sign-in is restored, show nothing rather than a sign-in screen that's about to vanish.
  const [ready, setReady] = useState(false);

  // NF-9: a tapped button takes focus on every phone.
  useEffect(focusTappedButtons, []);

  useEffect(() => {
    void services.accounts.start();
    void services.ready.then(() => setReady(true));
    const signInChanged = () => {
      const user = services.auth.currentUser();
      undoPlayerIs(user?.uid ?? null);
      setSignedIn(user !== null);
    };
    signInChanged();
    return services.onSignInChange(signInChanged);
  }, [services]);

  // NF-3: a change the server refused is undone on the phone; a screen showing that record
  // reloads. Other screens are left alone, so nothing typed into them is lost.
  const [refusals, setRefusals] = useState(0);
  const shown = useRef(route);
  shown.current = route;
  useEffect(
    () =>
      services.onWriteRefused((change) => {
        if (shows(shown.current, change)) setRefusals((n) => n + 1);
      }),
    [services],
  );

  // NF-3: once signed in with signal, read everything in the account, and again whenever signal returns.
  // It waits a moment first, so on slow signal the screen the player opened comes first (NF-4).
  useEffect(() => {
    if (!ready || !signedIn || holding) return;
    const load = () => {
      if (navigator.onLine) {
        services.loadWholeAccount().catch((error: unknown) => console.warn("Couldn't read the whole account", error));
      }
    };
    const timer = setTimeout(load, LOAD_DELAY_MS);
    window.addEventListener("online", load);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", load);
    };
  }, [services, ready, signedIn, holding]);

  // AC-1: once the profile is made (or refused), the screen starts afresh with it. A refusal's
  // message above the screen takes focus (NF-9), so for focus it isn't counted as a new screen.
  const [accountChanges, setAccountChanges] = useState(0);
  const [profilesMade, setProfilesMade] = useState(0);
  const onAccountChange = useCallback((refused: boolean) => {
    setAccountChanges((n) => n + 1);
    if (!refused) setProfilesMade((n) => n + 1);
  }, []);

  const inApp = ready && signedIn && holding === null;

  // AC-5: once the account is deleted, the sign-in screen says so, until someone signs in.
  const [accountDeleted, setAccountDeleted] = useState(false);
  useEffect(() => {
    if (inApp) setAccountDeleted(false);
  }, [inApp]);

  // NF-9: moving to another screen (a new address, a refusal or a finished profile starting it
  // afresh, or signing in or out) puts focus on its heading, so the screen reader reads it out; not
  // as the app opens, when the phone reads the page title. Help and privacy show the same page
  // signed in or out, so there signing in or out moves focus only if the control that had it went.
  const address = JSON.stringify(route);
  const page = `${refusals}:${profilesMade}:${address}`;
  const samePageSignedInOrOut = route?.screen === "help" || route?.screen === "privacy";
  // What showed last; compared, not a first-run flag, since StrictMode runs this twice as the app
  // opens in development.
  const last = useRef<{ inApp: boolean; page: string } | null>(null);
  useEffect(() => {
    if (!ready) return;
    const before = last.current;
    last.current = { inApp, page };
    if (before === null) return;
    const signInChanged = before.inApp !== inApp && (!samePageSignedInOrOut || focusLost());
    if (before.page !== page || signInChanged) return focusNewScreen();
  }, [ready, inApp, page, samePageSignedInOrOut]);
  let screen;
  if (!ready) screen = <p className="center hint">Loading…</p>;
  else if (route?.screen === "privacy") screen = <Privacy signedIn={signedIn} />;
  else if (route?.screen === "help") screen = <Help page={route.page} />;
  else if (holding === "sign-up" || (!signedIn && route?.screen === "sign-up")) {
    screen = <SignUp accounts={services.accounts} onBusy={hold("sign-up")} />;
  } else if (holding === "sign-in" || !signedIn) {
    screen = <SignIn accounts={services.accounts} onBusy={hold("sign-in")} accountDeleted={accountDeleted} />;
  } else if (route?.screen === "account")
    screen = <Account services={services} onDeleted={() => setAccountDeleted(true)} />;
  else if (route?.screen === "titles") screen = <Titles services={services} />;
  else if (route?.screen === "new-character") screen = <NewCharacter services={services} />;
  else if (route?.screen === "character") screen = <CharacterPage services={services} id={route.id} />;
  else if (route?.screen === "category") {
    screen = <Category services={services} id={route.id} category={route.category} />;
  } else if (route?.screen === "entry") {
    screen = <EntryPage services={services} id={route.id} entryId={route.entryId} />;
  } else if (route?.screen === "skills") screen = <Skills services={services} id={route.id} />;
  else if (route?.screen === "history") screen = <History services={services} id={route.id} />;
  else if (route?.screen === "equipment") screen = <Equipment services={services} id={route.id} />;
  else if (route?.screen === "report")
    screen = (
      <ReportForm services={services} kind={route.kind} characterId={route.characterId} subject={route.subject} />
    );
  else if (route?.screen === "search") screen = <Search services={services} id={route.id} />;
  else if (route?.screen === "export")
    screen = <Export services={services} id={route.id} importing={route.importing === true} />;
  else screen = <Characters services={services} />;

  return (
    <>
      {/* DOC-1: no help link while a kept sign-in is being restored, since it would point to the signed-out help. */}
      <Header signedIn={inApp} help={ready ? helpFor(route, inApp) : undefined} held={holding !== null} />
      {newVersion && <NewVersionBar newVersion={newVersion} />}
      {inApp && <ConnectionBar store={services.store} />}
      {inApp && <RefusedNotices subscribe={services.onWriteRefused} />}
      {inApp && (
        <VerifyEmail
          key={services.auth.currentUser()?.uid}
          auth={services.auth}
          accounts={services.accounts}
          onChange={onAccountChange}
        />
      )}
      {/* Each address, each refusal that touches what's shown, and a sign-up finished or refused start the screen afresh. */}
      <main className="page" key={`${refusals}:${accountChanges}:${address}`}>
        <OneActionAtATime>{screen}</OneActionAtATime>
      </main>
    </>
  );
}
