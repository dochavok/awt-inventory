// AC-1: signing in with an email and password, or with Google; a reset email
// for a forgotten password. The start screen when no one is signed in.

import { useEffect, useState, type FormEvent } from "react";
import type { Accounts } from "../../data/accounts";
import { ValidationError } from "../../errors";
import { PageTitle } from "../focus";
import { href } from "../router";
import { Feedback, useAction } from "../useAction";
import { HomeScreenHelp } from "./HomeScreenHelp";
import { EmailField } from "./common";

/** What the sign-in screen says next time it opens, such as that the account was deleted (AC-5); said once. */
let saidOnOpening: string | null = null;

/** Has the sign-in screen say `message` the next time it opens; null takes it back. */
export function sayOnSignIn(message: string | null): void {
  saidOnOpening = message;
}

export function SignIn({ accounts, onBusy }: { accounts: Accounts; onBusy: (busy: boolean) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // This screen stays up while signing in (onBusy), so a refusal is shown here.
  const { busy, error, notice, run } = useAction(onBusy);
  const [opening] = useState(() => saidOnOpening);
  useEffect(() => sayOnSignIn(null), []);

  const signIn = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await accounts.signInWithEmail(email.trim(), password);
    });
  };

  const withGoogle = () =>
    run(async () => {
      await accounts.signInWithGoogle();
    });

  const reset = () =>
    run(async () => {
      if (!email.trim()) throw new ValidationError("email", "Enter your email address first.");
      await accounts.resetPassword(email.trim());
      return `If there's an account for ${email.trim()}, a reset email is on its way.`;
    });

  return (
    <>
      <PageTitle parts={["Sign in"]} />
      <h1>Sign in</h1>
      {opening && (
        <p className="notice" role="status">
          {opening}
        </p>
      )}
      <form className="card" onSubmit={signIn}>
        <EmailField value={email} onChange={setEmail} />
        <label>
          Password
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <Feedback error={error} notice={notice} />
        <button type="submit" disabled={busy}>
          Sign in
        </button>
        <button type="button" className="link-button" onClick={() => void reset()} disabled={busy}>
          Forgot your password?
        </button>
      </form>
      <div className="card">
        <button type="button" className="secondary" disabled={busy} onClick={() => void withGoogle()}>
          Sign in with Google
        </button>
      </div>
      <p className="center">
        New here? <a href={href("sign-up")}>Create an account</a>
      </p>
      <HomeScreenHelp />
    </>
  );
}
