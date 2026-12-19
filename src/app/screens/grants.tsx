// Grants and equipping, as the screens edit them: the form for a grant (GR-1,
// GR-4), the list of a source's grants with Remove, the editor that adds them
// to an entry or a title (GR-2, TI-5), and equipping where an entry fits
// (EQ-2, EQ-3, EQ-7).

import { useId, useState, type FormEvent } from "react";
import type { GrantTarget } from "../../data/types";
import { LIMITS } from "../../data/validate";
import { ValidationError } from "../../errors";
import { equipTargets } from "../../rules/equipping";
import {
  EFFECTS,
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
import { EFFECT_NAMES, grantText, KIND_NAMES } from "../grant-text";
import type { Services } from "../services";
import { Feedback, useAction } from "../useAction";
import { Hinted } from "./common";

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
  label = "Add a grant",
  button = "Add grant",
  withReason = false,
  onAdd,
}: {
  services: Services;
  label?: string;
  button?: string;
  /** A manual grant's form also asks for its reason (GR-2), passed to `onAdd`. */
  withReason?: boolean;
  onAdd: (grant: NewGrant, reason: string) => Promise<string | void>;
}) {
  const { ref } = services;
  const [f, setF] = useState(() => emptyFields(ref));
  const kindId = useId();
  const effectId = useId();
  const add = useAction();
  const set =
    <K extends keyof Fields>(key: K) =>
    (value: Fields[K]) =>
      setF((old) => ({ ...old, [key]: value }));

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
        name="amount"
        value={f.amount}
        onChange={(e) => set("amount")(e.target.value)}
      />
    </label>
  );

  return (
    <form className="grant-form" aria-label={label} onSubmit={submit}>
      {withReason && (
        <Hinted
          label="Reason"
          hint='Such as "DM ruling, Faire 2026".'
          limit={{ max: LIMITS.shortText, value: f.reason }}
        >
          {(hint) => (
            <input
              name="reason"
              required
              maxLength={LIMITS.shortText}
              value={f.reason}
              aria-describedby={hint}
              onChange={(e) => set("reason")(e.target.value)}
            />
          )}
        </Hinted>
      )}
      <div className="field">
        <label htmlFor={kindId}>Kind</label>
        <select id={kindId} name="kind" value={f.kind} onChange={(e) => set("kind")(e.target.value as Kind)}>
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
        <Hinted label="Die" limit={{ max: 10, value: f.die }}>
          {(describedBy) => (
            <input
              name="die"
              required
              maxLength={10}
              placeholder="1d6"
              value={f.die}
              aria-describedby={describedBy}
              onChange={(e) => set("die")(e.target.value)}
            />
          )}
        </Hinted>
      )}
      {f.kind === "slots" && (
        <label>
          Slot kind
          <select name="slotKind" value={f.slotKind} onChange={(e) => set("slotKind")(e.target.value)}>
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
          <select name="rarity" value={f.rarity} onChange={(e) => set("rarity")(e.target.value)}>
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
            name="permission"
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
        <Hinted label="Type" hint='Optional, such as "fire".' limit={{ max: LIMITS.shortText, value: f.damageType }}>
          {(hint) => (
            <input
              maxLength={LIMITS.shortText}
              name="damageType"
              value={f.damageType}
              aria-describedby={hint}
              onChange={(e) => set("damageType")(e.target.value)}
            />
          )}
        </Hinted>
      )}
      {f.kind === "effect" && (
        <>
          <div className="field">
            <label htmlFor={effectId}>Effect</label>
            <select
              id={effectId}
              name="effect"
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
          <Hinted
            label="Text"
            hint={'What it\'s against or adds, such as "fall damage" or "+1".'}
            limit={{ max: LIMITS.shortText, value: f.text }}
          >
            {(hint) => (
              <input
                required
                maxLength={LIMITS.shortText}
                name="text"
                value={f.text}
                aria-describedby={hint}
                onChange={(e) => set("text")(e.target.value)}
              />
            )}
          </Hinted>
        </>
      )}
      <Hinted
        label="Condition"
        hint={
          f.kind === "effect"
            ? 'Such as "1/day". Effects are listed, never added in, with or without one.'
            : 'Such as "vs Evil". A grant with a condition is listed, but not added in.'
        }
        limit={{ max: LIMITS.shortText, value: f.condition }}
      >
        {(hint) => (
          <input
            maxLength={LIMITS.shortText}
            name="condition"
            value={f.condition}
            aria-describedby={hint}
            onChange={(e) => set("condition")(e.target.value)}
          />
        )}
      </Hinted>
      <Feedback error={add.error} notice={add.notice} />
      <button type="submit" disabled={add.busy}>
        {button}
      </button>
    </form>
  );
}

/** A source's grants, each with Remove (GR-2). */
export function GrantList({
  grants,
  ref,
  busy,
  onRemove,
}: {
  grants: Grant[];
  ref: ReferenceData;
  busy: boolean;
  onRemove: (grant: Grant) => void;
}) {
  if (grants.length === 0) return <p className="hint">No grants.</p>;
  return (
    <ul className="grant-list" aria-label="Grants">
      {grants.map((g) => {
        const text = grantText(g, ref);
        return (
          <li key={g.id}>
            <span>{text}</span>
            <button
              type="button"
              className="secondary"
              aria-label={`Remove ${text}`}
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

/** An entry's or a title's grants, with the form to add more (GR-2, TI-5). `onChanged` reads them again. */
export function GrantsEditor({
  services,
  target,
  grants,
  onChanged,
}: {
  services: Services;
  target: GrantTarget;
  grants: Grant[];
  onChanged: () => Promise<void>;
}) {
  const { store, ref } = services;
  const remove = useAction();
  return (
    <>
      <GrantList
        grants={grants}
        ref={ref}
        busy={remove.busy}
        onRemove={(g) =>
          void remove.run(async () => {
            await store.removeGrantFrom(target, g.id);
            await onChanged();
            // NF-9: its row has gone, so this message takes focus.
            return `${grantText(g, ref)} removed.`;
          })
        }
      />
      <Feedback error={remove.error} notice={remove.notice} />
      <GrantForm
        services={services}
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
 * check with its warnings (EQ-9). If none is, nothing changes, and the first place's block is
 * thrown (EQ-2). Only for an entry that can be equipped somewhere (equipTargets isn't empty).
 */
export async function equipWherever(services: Services, entry: Entry): Promise<EquipCheck> {
  const checks = await services.store.equipFirst(entry.characterId, entry.id, equipTargets(entry));
  const last = checks.at(-1);
  if (last?.outcome === "allowed") return last;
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
