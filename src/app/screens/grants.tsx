// Grants and equipping, as the screens edit them: the form for a grant (GR-1,
// GR-4), the list of a source's grants with Remove, the editor that adds them
// to an entry or a title (GR-2, TI-5), the add form's part for an entry's
// grants (GR-2; on screen, grants are "bonuses"), equipping where an entry
// fits (EQ-2, EQ-3, EQ-7), and naming the characters a title change left over
// a limit (EQ-8).

import { Fragment, useId, useRef, useState, type FormEvent } from "react";
import type { GrantTarget } from "../../data/types";
import { LIMITS } from "../../data/validate";
import { ValidationError } from "../../errors";
import { equipTargets, newAlertsParts } from "../../rules/equipping";
import {
  EFFECTS,
  type Character,
  PERMISSION_NAMES,
  PERMISSIONS,
  type Effect,
  type EquipCheck,
  type Entry,
  type Grant,
  type NewGrant,
  type Permission,
  type ReferenceData,
} from "../../rules/types";
import { focusOn, useFocusFirstField } from "../focus";
import { EFFECT_NAMES, grantText, KIND_NAMES } from "../grant-text";
import { href } from "../router";
import type { Services } from "../services";
import { Feedback, useAction } from "../useAction";
import { TextField } from "./common";

type Kind = keyof typeof KIND_NAMES;

/** The kinds with an amount up to LIMITS.grantAmount (slots have their own, smaller limit). */
const AMOUNT_KINDS: readonly Kind[] = ["cm", "mitigation", "hearts", "allowance", "extra-damage"];

interface Fields {
  kind: Kind;
  amount: string;
  die: string;
  slotKind: string;
  rarity: string;
  permission: Permission;
  /** Extra damage's type, such as "fire" (GR-13). */
  damageType: string;
  /** An effect's kind and text (GR-6). */
  effect: Effect;
  text: string;
  condition: string;
  /** A manual grant's reason (GR-2); unused otherwise. */
  reason: string;
}

/** What can still be chosen from a reference data list: what isn't retired (RD-3). */
export const chooseable = <T extends { retired?: boolean }>(list: T[]) => list.filter((x) => !x.retired);

function emptyFields(ref: ReferenceData): Fields {
  return {
    kind: "cm",
    amount: "1",
    die: "",
    slotKind: chooseable(ref.slotKinds)[0]?.id ?? "",
    rarity: chooseable(ref.rarities)[0]?.id ?? "",
    permission: "weapon-use",
    damageType: "",
    effect: "resistance",
    text: "",
    condition: "",
    reason: "",
  };
}

/** The grant the form holds, as the store takes it; the store checks it (validate.ts). */
function grantFrom(f: Fields): NewGrant {
  const amount = Number(f.amount);
  const condition = f.condition.trim() ? { condition: f.condition } : {};
  switch (f.kind) {
    case "cm":
    case "mitigation":
    case "hearts":
    case "arcane-slots":
      return { kind: f.kind, amount, ...condition };
    case "die":
      return { kind: "die", die: f.die.trim(), ...condition };
    case "slots":
      return { kind: "slots", slotKind: f.slotKind, amount, ...condition };
    case "allowance":
      return { kind: "allowance", rarity: f.rarity, amount, ...condition };
    case "permission":
      return { kind: "permission", permission: f.permission, ...condition };
    case "extra-damage": {
      const damageType = f.damageType.trim();
      return { kind: "extra-damage", amount, ...(damageType ? { damageType } : {}), ...condition };
    }
    case "effect":
      return { kind: "effect", effect: f.effect, text: f.text.trim(), ...condition };
  }
}

/**
 * A form for one grant; `onAdd` saves it and returns what to tell the user.
 */
export function GrantForm({
  services,
  label = "Add a bonus",
  button = "Add bonus",
  buttonName,
  withReason = false,
  onAdd,
}: {
  services: Services;
  label?: string;
  button?: string;
  /** The button's name for the screen reader, where it differs from its text (NF-9). */
  buttonName?: string;
  /** A manual grant's form also asks for its reason (GR-2), passed to `onAdd`. */
  withReason?: boolean;
  onAdd: (grant: NewGrant, reason: string) => Promise<string | void>;
}) {
  const { ref } = services;
  const [f, setF] = useState(() => emptyFields(ref));
  const add = useAction();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // The form starts afresh as soon as a grant is sent, so the next can be typed while it saves.
    // If it's refused, what was sent comes back, unless something new has been typed meanwhile.
    const sent = f;
    // It keeps what was chosen, so several immunities (or Back slots) in a row need no choosing again.
    const { kind, slotKind, rarity, permission, effect } = f;
    const fresh = { ...emptyFields(ref), kind, slotKind, rarity, permission, effect };
    setF(fresh);
    void add.run(async () => {
      try {
        return await onAdd(grantFrom(sent), sent.reason);
      } catch (error) {
        setF((now) => (now === fresh ? sent : now));
        throw error;
      }
    });
  };

  return (
    <form className="grant-form" aria-label={label} onSubmit={submit}>
      {withReason && (
        <TextField
          label="Reason"
          name="reason"
          hint='Such as "DM ruling, Faire 2026".'
          value={f.reason}
          onChange={(reason) => setF((old) => ({ ...old, reason }))}
          required
        />
      )}
      <GrantFields ref={ref} fields={f} onChange={setF} />
      <Feedback error={add.error} notice={add.notice} />
      <button type="submit" aria-label={buttonName} disabled={add.busy}>
        {button}
      </button>
    </form>
  );
}

/**
 * One grant's fields (GR-1, GR-4, GR-6): its kind, then what that kind needs, and a condition.
 * Each field's `name` is the grant's own field, after `prefix`, so a refusal naming it marks it
 * (NF-9); a form holding other fields of those names gives a prefix of its own.
 */
function GrantFields({
  ref,
  fields: f,
  onChange,
  prefix = "",
}: {
  ref: ReferenceData;
  fields: Fields;
  onChange: (change: (old: Fields) => Fields) => void;
  prefix?: string;
}) {
  const kindId = useId();
  const effectId = useId();
  const set =
    <K extends keyof Fields>(key: K) =>
    (value: Fields[K]) =>
      onChange((old) => ({ ...old, [key]: value }));

  const amount = (max: number) => (
    <label>
      Amount
      <input
        type="number"
        inputMode="numeric"
        required
        min={1}
        max={max}
        step={1}
        name={`${prefix}amount`}
        value={f.amount}
        onChange={(e) => set("amount")(e.target.value)}
      />
    </label>
  );

  return (
    <>
      <div className="field">
        <label htmlFor={kindId}>Kind</label>
        <select id={kindId} name={`${prefix}kind`} value={f.kind} onChange={(e) => set("kind")(e.target.value as Kind)}>
          {Object.entries(KIND_NAMES).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </div>
      {AMOUNT_KINDS.includes(f.kind) && amount(LIMITS.grantAmount)}
      {(f.kind === "slots" || f.kind === "arcane-slots") && amount(LIMITS.slotGrant)}
      {f.kind === "die" && (
        <TextField
          label="Die"
          name={`${prefix}die`}
          placeholder="1d6"
          value={f.die}
          onChange={set("die")}
          max={10}
          required
        />
      )}
      {f.kind === "slots" && (
        <label>
          Slot kind
          <select name={`${prefix}slotKind`} value={f.slotKind} onChange={(e) => set("slotKind")(e.target.value)}>
            {chooseable(ref.slotKinds).map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {f.kind === "allowance" && (
        <label>
          Rarity
          <select name={`${prefix}rarity`} value={f.rarity} onChange={(e) => set("rarity")(e.target.value)}>
            {chooseable(ref.rarities).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {f.kind === "permission" && (
        <label>
          Permission
          <select
            name={`${prefix}permission`}
            value={f.permission}
            onChange={(e) => set("permission")(e.target.value as Permission)}
          >
            {PERMISSIONS.map((p) => (
              <option key={p} value={p}>
                {PERMISSION_NAMES[p]}
              </option>
            ))}
          </select>
        </label>
      )}
      {f.kind === "extra-damage" && (
        <TextField
          label="Type"
          name={`${prefix}damageType`}
          hint='Optional, such as "fire".'
          value={f.damageType}
          onChange={set("damageType")}
        />
      )}
      {f.kind === "effect" && (
        <>
          <div className="field">
            <label htmlFor={effectId}>Effect</label>
            <select
              id={effectId}
              name={`${prefix}effect`}
              value={f.effect}
              onChange={(e) => set("effect")(e.target.value as Effect)}
            >
              {EFFECTS.map((x) => (
                <option key={x} value={x}>
                  {EFFECT_NAMES[x]}
                </option>
              ))}
            </select>
          </div>
          <TextField
            label="Text"
            name={`${prefix}text`}
            hint={'What it\'s against or adds, such as "fall damage" or "+1".'}
            value={f.text}
            onChange={set("text")}
            required
          />
        </>
      )}
      <TextField
        label="Condition"
        name={`${prefix}condition`}
        hint={
          f.kind === "effect"
            ? 'Such as "1/day". Effects are listed, never added in, with or without one.'
            : 'Such as "vs Evil". A bonus with a condition is listed, but not added in.'
        }
        value={f.condition}
        onChange={set("condition")}
      />
    </>
  );
}

/** A bonus being filled in on the add form, before its entry is saved. */
export interface BonusDraft {
  /** Stays with the bonus as others are removed, so React keeps each one's fields. */
  key: number;
  fields: Fields;
}

/**
 * GR-2: the add form's optional part for an entry's grants, saved with the entry. Each bonus
 * shown is sent with it (`grantsOf`), so one filled in is never left behind.
 */
export function BonusesPart({
  ref,
  bonuses,
  onChange,
}: {
  ref: ReferenceData;
  bonuses: BonusDraft[];
  onChange: (change: (old: BonusDraft[]) => BonusDraft[]) => void;
}) {
  const addButton = useRef<HTMLButtonElement>(null);
  return (
    <fieldset>
      <legend>Bonuses (optional)</legend>
      <p className="hint">Such as CM +1 from the card, an extra slot or a permission.</p>
      {bonuses.map((bonus, i) => (
        <Bonus
          key={bonus.key}
          ref={ref}
          bonus={bonus}
          number={i + 1}
          onChange={(change) => onChange((old) => old.map((b) => (b.key === bonus.key ? change(b) : b)))}
          onRemove={() => {
            // The Remove button goes with the bonus.
            focusOn(addButton.current);
            onChange((old) => old.filter((b) => b.key !== bonus.key));
          }}
        />
      ))}
      <button
        type="button"
        className="secondary"
        ref={addButton}
        onClick={() => onChange((old) => [...old, { key: (old.at(-1)?.key ?? 0) + 1, fields: emptyFields(ref) }])}
      >
        Add a bonus
      </button>
    </fieldset>
  );
}

/** One bonus in the add form: it takes focus at its Kind as it shows. */
function Bonus({
  ref,
  bonus,
  number,
  onChange,
  onRemove,
}: {
  ref: ReferenceData;
  bonus: BonusDraft;
  number: number;
  onChange: (change: (old: BonusDraft) => BonusDraft) => void;
  onRemove: () => void;
}) {
  const part = useRef<HTMLFieldSetElement>(null);
  useFocusFirstField(part);
  return (
    <fieldset ref={part}>
      <legend>{`Bonus ${number}`}</legend>
      <GrantFields
        ref={ref}
        fields={bonus.fields}
        prefix={`bonus-${bonus.key}-`}
        onChange={(change) => onChange((b) => ({ ...b, fields: change(b.fields) }))}
      />
      <button type="button" className="secondary" onClick={onRemove}>
        {`Remove bonus ${number}`}
      </button>
    </fieldset>
  );
}

/** The grants the add form's bonuses hold, as the store takes them; the store checks them. */
export const grantsOf = (bonuses: BonusDraft[]): NewGrant[] => bonuses.map((b) => grantFrom(b.fields));

/** A source's grants, each with Remove (GR-2). */
export function GrantList({
  grants,
  ref,
  busy,
  of,
  onRemove,
}: {
  grants: Grant[];
  /** What the bonuses belong to, named to the screen reader where several lists are on one screen (NF-9). */
  of?: string | undefined;
  ref: ReferenceData;
  busy: boolean;
  onRemove: (grant: Grant) => void;
}) {
  if (grants.length === 0) return <p className="hint">No bonuses.</p>;
  return (
    <ul className="grant-list" aria-label={of ? `Bonuses of ${of}` : "Bonuses"}>
      {grants.map((g) => {
        const text = grantText(g, ref);
        return (
          <li key={g.id}>
            <span>{text}</span>
            <button
              type="button"
              className="secondary"
              aria-label={of ? `Remove ${text} from ${of}` : `Remove ${text}`}
              disabled={busy}
              onClick={() => onRemove(g)}
            >
              Remove
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * EQ-8: makes a change to a title, then gives the characters it left with an over-limit alert:
 * those with one now that had none before. Read from the phone, with no read from the server
 * (NF-5); a title is the only change that can alert characters other than the one changed.
 */
export async function newlyAlerted(services: Services, change: () => Promise<unknown>): Promise<Character[]> {
  const before = new Set((await services.store.charactersWithAlerts()).map((c) => c.id));
  await change();
  return (await services.store.charactersWithAlerts()).filter((c) => !before.has(c.id));
}

/**
 * EQ-8: " A and B now have over-limit alerts.", to follow a message, each name a link to the
 * character's page. Nothing when there are none.
 */
export function NewAlerts({ characters }: { characters: Character[] }) {
  if (characters.length === 0) return null;
  return (
    <>
      {" "}
      {newAlertsParts(characters).map((part, i) => (
        <Fragment key={i}>
          {typeof part === "string" ? part : <a href={href(`characters/${part.id}`)}>{part.name}</a>}
        </Fragment>
      ))}
    </>
  );
}

/**
 * An entry's or a title's grants, with the form to add more (GR-2, TI-5). `onChanged` reads them
 * again. For a title, removing a grant names the characters it left over a limit (EQ-8).
 */
export function GrantsEditor({
  services,
  target,
  grants,
  of,
  onChanged,
}: {
  services: Services;
  target: GrantTarget;
  grants: Grant[];
  /** What the bonuses belong to, named to the screen reader where several editors are on one screen (NF-9). */
  of?: string;
  onChanged: () => Promise<void>;
}) {
  const { store, ref } = services;
  const remove = useAction();
  const [alerted, setAlerted] = useState<Character[]>([]);
  return (
    <>
      <GrantList
        grants={grants}
        ref={ref}
        busy={remove.busy}
        of={of}
        onRemove={(g) =>
          void remove.run(async () => {
            const removeIt = () => store.removeGrantFrom(target, g.id);
            if ("titleId" in target) setAlerted(await newlyAlerted(services, removeIt));
            else await removeIt();
            await onChanged();
            // NF-9: its row has gone, so this message takes focus.
            return `${grantText(g, ref)} removed.`;
          })
        }
      />
      <Feedback error={remove.error} notice={remove.notice} more={<NewAlerts characters={alerted} />} />
      <GrantForm
        services={services}
        {...(of ? { label: `Add a bonus to ${of}`, buttonName: `Add bonus to ${of}` } : {})}
        onAdd={async (grant) => {
          await store.addGrant(target, grant);
          await onChanged();
        }}
      />
    </>
  );
}

/** A blocked equip as a refusal the screen shows, naming the slot and what's in it (EQ-2); NF-12 doesn't report it. */
function refused(check: EquipCheck | undefined): never {
  throw new ValidationError("slot", check?.block?.message ?? "That can't be equipped.");
}

/**
 * Equips an entry in `target`, returning the check with its warnings (EQ-9); a block changes
 * nothing and is thrown as a refusal.
 */
export async function equipIn(services: Services, entry: Entry, target: string): Promise<EquipCheck> {
  const [check] = await services.store.equipFirst(entry.characterId, entry.id, [target]);
  if (check?.outcome !== "allowed") refused(check);
  return check;
}

/**
 * Equips an entry in the first place it fits that's free, in one tap (NF-1), returning the
 * check with its warnings (EQ-9), and `offHand` when a one-handed weapon went in the Off hand
 * because the Main hand was taken (EQ-3). If no place is free, nothing changes, and the first
 * place's block is thrown (EQ-2). Only for an entry that can be equipped somewhere (equipTargets
 * isn't empty).
 */
export async function equipWherever(
  services: Services,
  entry: Entry,
): Promise<{ check: EquipCheck; offHand: boolean }> {
  const targets = equipTargets(entry);
  const checks = await services.store.equipFirst(entry.characterId, entry.id, targets);
  const last = checks.at(-1);
  // equipFirst returns its checks in the order of `targets`, ending at the one allowed: the place taken.
  if (last?.outcome === "allowed") {
    return { check: last, offHand: checks.length > 1 && targets[checks.length - 1] === "off-hand" };
  }
  // Every check was a block. A one-handed weapon tried in both hands: say both are full, and what's in each (EQ-3).
  const [main, off] = checks.map((c) => (c.block?.reason === "slot-full" ? c.block.occupants[0] : undefined));
  if (checks.length === 2 && main && off) {
    throw new ValidationError(
      "slot",
      // One entry in both hands is a two-handed weapon; two entries can share a name.
      main.entryId === off.entryId
        ? `Both hands are full: ${main.name} is in them.`
        : `Both hands are full: ${main.name} is in the Main hand and ${off.name} in the Off hand.`,
    );
  }
  refused(checks[0]);
}
