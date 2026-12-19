// What creating an account asks for, on the sign-up screen and when finishing
// an account on another phone (AC-1): the display name (AC-2) and the terms of
// use, accepted (AC-4).

import { LIMITS } from "../../data/validate";
import { Hinted } from "./common";
import { Terms } from "./Terms";

/** The email to sign in or up with, with its count near the limit (NF-6). */
export function EmailField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Hinted label="Email" limit={{ max: LIMITS.email, value }}>
      {(field) => (
        <input
          type="email"
          name="email"
          autoComplete="email"
          required
          value={value}
          {...field}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Hinted>
  );
}

/** The display name (AC-2), with the sign-up hint unless `hint` says otherwise (null for none). */
export function DisplayNameField({
  value,
  onChange,
  hint = "Other players see only this, if you list something for trade. No real name needed.",
}: {
  value: string;
  onChange: (value: string) => void;
  hint?: string | null;
}) {
  return (
    <Hinted label="Display name" hint={hint} limit={{ max: LIMITS.displayName, value }}>
      {(field) => (
        <input
          name="displayName"
          autoComplete="nickname"
          required
          value={value}
          {...field}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Hinted>
  );
}

export function AcceptTerms({ accepted, onChange }: { accepted: boolean; onChange: (accepted: boolean) => void }) {
  return (
    <>
      <Terms />
      <label className="check">
        <input type="checkbox" name="acceptedTerms" checked={accepted} onChange={(e) => onChange(e.target.checked)} />I
        accept the terms of use
      </label>
    </>
  );
}
