// Parts shared by the screens: loading what a screen shows, the page for a
// character that isn't there, the link back to the character, dates, an equipped
// entry's "Needs …" marks, and form fields with a hint or a count near their limit
// (Hinted, TextField, NameField, EmailField, NotesField; NF-6, NF-9), used on the
// sign-in and sign-up screens too.

import { Fragment, useEffect, useId, useState, type ReactNode } from "react";
import { LIMITS } from "../../data/validate";
import { NotFoundError } from "../../errors";
import type { Character, PermissionMark } from "../../rules/types";
import { PageTitle } from "../focus";
import { href } from "../router";
import { Feedback, useLookUp } from "../useAction";

/**
 * Reads what a screen shows when it opens; `refresh` reads it again. A record
 * that isn't there (deleted on another phone, or a wrong address) sets `missing`.
 */
export function useScreenData<T>(read: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [missing, setMissing] = useState(false);
  const load = useLookUp();
  const refresh = async () => setData(await read());

  useEffect(() => {
    void load.run(async () => {
      try {
        await refresh();
      } catch (error) {
        if (!(error instanceof NotFoundError)) throw error;
        setMissing(true);
      }
    });
    // Read once when the screen opens; App gives each screen its own key.
  }, []);

  /** Changes what's shown in place, once it has loaded, after a change the screen made itself. */
  const set = (change: (data: T) => T) => setData((old) => (old === null ? old : change(old)));

  return { data, missing, error: load.error, refresh, set };
}

/** Shown while a screen loads, or why it couldn't. */
export function Loading({ error }: { error: string | null }) {
  return (
    <>
      {/* Not the last screen's title while this one loads (NF-9). */}
      <PageTitle parts={[]} />
      <Feedback error={error} notice={null} />
      {!error && <p className="hint">Loading…</p>}
    </>
  );
}

export function CharacterNotFound() {
  return (
    <>
      <PageTitle parts={["Character not found"]} />
      <h1>Character not found</h1>
      <p>
        This character isn&apos;t in your account. It may have been deleted on another phone.{" "}
        <a href={href("characters")}>See your characters</a>.
      </p>
    </>
  );
}

/** The link from one of a character's screens back to its page. */
export function BackTo({ character }: { character: Character }) {
  return (
    <p className="back link-alone">
      <a href={href(`characters/${character.id}`)}>
        ← <span className="name">{character.name}</span>
      </a>
    </p>
  );
}

/**
 * A day picked in a date field, as the time the store keeps (HI-3): midday in the
 * user's own time, so it shows as that day wherever they are. Empty or today means now.
 */
export function pickedDate(day: string): string | undefined {
  // Today is now, so a record dated today never sorts after one made later today.
  return day && day !== today() ? new Date(`${day}T12:00`).toISOString() : undefined;
}

/** A stored time as a day in the user's own time (HI-3). */
export function shownDate(stored: string): string {
  return new Date(stored).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/** Today in the user's own time, as a date field's highest choice (events can't be in the future). */
function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** When an event happened (HI-3): today unless an earlier day is chosen. Use pickedDate on the value. */
export function DayField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (day: string) => void;
}) {
  return (
    <Hinted label={label} hint="Leave empty for today.">
      {(field) => (
        <input
          type="date"
          name="date"
          max={today()}
          value={value}
          {...field}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Hinted>
  );
}

/** What `Hinted` gives its field, to spread onto it. */
export interface FieldProps {
  "aria-describedby": string | undefined;
  maxLength: number | undefined;
}

/**
 * A labelled field with a hint (NF-9), or a text field with a limit (NF-6), or both. The hint
 * sits below the label, not in it, and describes the field: `children` makes the field, given
 * the props to spread onto it (its `aria-describedby`, and with a limit its `maxLength`). A
 * screen reader then reads the label alone as the field's name, and the hint after it.
 *
 * With `limit`, the field also shows how many characters it holds once it's within a tenth of
 * its limit, such as "95 of 100 characters", so text cut at the limit, such as a long paste,
 * isn't cut without a word (NF-6). The count describes the field too.
 */
export function Hinted({
  label,
  hint,
  limit,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  limit?: { max: number; value: string };
  children: (field: FieldProps) => ReactNode;
}) {
  const hintId = useId();
  const countId = useId();
  const counted = limit !== undefined && limit.value.length >= limit.max * 0.9;
  const describedBy = [hint != null && hintId, counted && countId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label>
        {label}
        {children({ "aria-describedby": describedBy, maxLength: limit?.max })}
      </label>
      {hint != null && (
        <span className="hint" id={hintId}>
          {hint}
        </span>
      )}
      {counted && (
        <span className="hint" id={countId}>
          {limit.value.length.toLocaleString("en-US")} of {limit.max.toLocaleString("en-US")} characters
        </span>
      )}
    </div>
  );
}

/**
 * A one-line text field with a limit, and its count near the limit (NF-6). `name` is the stored
 * field's, so a refusal naming it marks this field (NF-9).
 */
export function TextField({
  label,
  name,
  value,
  onChange,
  max = LIMITS.shortText,
  hint,
  suggestions,
  required = false,
  placeholder,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  max?: number;
  hint?: ReactNode;
  suggestions?: string[] | undefined;
  required?: boolean;
  placeholder?: string;
}) {
  const listId = useId();
  return (
    <Hinted label={label} hint={hint} limit={{ max, value }}>
      {(field) => (
        <>
          <input
            name={name}
            required={required}
            placeholder={placeholder}
            value={value}
            list={suggestions ? listId : undefined}
            {...field}
            onChange={(e) => onChange(e.target.value)}
          />
          {suggestions && (
            <datalist id={listId}>
              {suggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          )}
        </>
      )}
    </Hinted>
  );
}

/** A character's, entry's or title's name, required (CH-1, IN-1, TI-1). */
export function NameField({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  return <TextField label="Name" name="name" value={value} onChange={onChange} max={LIMITS.name} required />;
}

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

/** A record's notes, with the count near the limit (NF-6). */
export function NotesField({ value, onChange }: { value: string; onChange: (notes: string) => void }) {
  return (
    <Hinted label="Notes" limit={{ max: LIMITS.notes, value }}>
      {(field) => <textarea name="notes" value={value} {...field} onChange={(e) => onChange(e.target.value)} />}
    </Hinted>
  );
}

/**
 * A character's level, or the level a skill was gained at: from 1 to the level chart's highest (RD-5).
 * `name` is the stored field's, so a refusal naming it marks this field (NF-9).
 */
export function LevelInput({
  label = "Level",
  name = "level",
  value,
  onChange,
  max,
}: {
  label?: string;
  name?: string;
  value: string;
  onChange: (v: string) => void;
  max: number;
}) {
  return (
    <Hinted label={label} hint={`From 1 to ${max}.`}>
      {(field) => (
        <input
          type="number"
          name={name}
          inputMode="numeric"
          required
          min={1}
          max={max}
          step={1}
          value={value}
          {...field}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Hinted>
  );
}

/**
 * EQ-9's "Needs …" marks on one equipped entry, apart from EQ-8's alerts; nothing when it has none.
 * Each starts with a space, so the text beside it never runs into it ("Main hand Needs …").
 */
export function Marks({ marks }: { marks: PermissionMark[] }) {
  return marks.map((m) => (
    <Fragment key={m.permission}>
      {" "}
      <span className="tag">{m.message}</span>
    </Fragment>
  ));
}
