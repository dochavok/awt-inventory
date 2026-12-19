// The inventory (section 5): a category's entries (IN-9), with Used on
// consumables and components (IN-12, two taps from the character's page,
// NF-1); adding an entry with where it came from (IN-1 to IN-7, IN-10, IN-11);
// and an entry's page, where it's edited (IN-8), used with a date or note,
// traded or given away (IN-14), or deleted with Undo (IN-15).

import { useEffect, useId, useState, type FormEvent } from "react";
import { InPlace, PageTitle, StayingButton, usePanels } from "../focus";
import { matchesFilter } from "../../data/search";
import type { EntryListItem, EntryPatch, GainOptions, NewEntry } from "../../data/types";
import { categoryName, LIMITS } from "../../data/validate";
import type { Character, Entry, ItemCategory, ItemEntry, PermissionMark, ReferenceData } from "../../rules/types";
import { go, href } from "../router";
import type { Services } from "../services";
import { UndoBar, undoFor } from "../undo";
import { Feedback, useAction } from "../useAction";
import { BackTo, CharacterNotFound, DayField, Hinted, Loading, Marks, pickedDate, useScreenData } from "./common";
import { equipTargets, slotTargetName } from "../../rules/equipping";
import { hasActiveSetting, isActive } from "../../rules/grants";
import { equippedNotice, named, savedNotice } from "../grant-text";
import { chooseable, equipIn, equipWherever, GrantsEditor } from "./grants";

/** Only consumables and components can be marked used (IN-12). */
const usable = (category: ItemCategory) => category === "consumables" || category === "components";

const categoryAddress = (characterId: string, category: ItemCategory) => `characters/${characterId}/${category}`;

// ---------------------------------------------------------------- a category's list

export function Category({ services, id, category }: { services: Services; id: string; category: ItemCategory }) {
  const { store } = services;
  const screen = useScreenData(async () => {
    const [character, items] = await Promise.all([store.character(id), store.listEntries(id, category)]);
    return { character, items };
  });
  const panels = usePanels<"add">();
  const [filter, setFilter] = useState<Filter>({ rarity: "", family: "", equipped: false });
  const action = useAction();

  if (screen.missing) return <CharacterNotFound />;
  if (!screen.data) return <Loading error={screen.error} />;
  const { character, items } = screen.data;
  const choices = filterChoices(items, services.ref.rarities);
  // A choice the list no longer has (its last entry used up or deleted) stops filtering, so
  // nothing stays hidden behind a filter that can't be seen or changed.
  const active: Filter = {
    rarity: choices.rarities.some((r) => r.id === filter.rarity) ? filter.rarity : "",
    family: choices.families.some((f) => f.key === filter.family) ? filter.family : "",
    equipped: choices.equipped && filter.equipped,
  };
  // It's forgotten, too, so it doesn't come back when a new entry has it.
  if ((Object.keys(active) as (keyof Filter)[]).some((key) => active[key] !== filter[key])) setFilter(active);
  const match = {
    ...(active.rarity ? { rarity: active.rarity } : {}),
    ...(active.family ? { itemFamily: active.family } : {}),
  };
  const shown = items.filter((item) => matchesFilter(item.entry, match) && (!active.equipped || item.equipped));
  const reload = () => void action.run(screen.refresh);

  // The list changes in place: reading the category again after every tap would cost a read per entry (NF-5).
  const markEquipped = (entryId: string, equipped: boolean) =>
    screen.set((data) => ({
      ...data,
      items: data.items.map((item) => (item.entry.id === entryId ? { ...item, equipped } : item)),
    }));
  // Equip in one tap where the entry fits (NF-1, EQ-2); a block changes nothing and says why.
  // The row says it's equipped, and so does a message, with any permission warning (EQ-9), since
  // the button's new label isn't always read out (NF-9).
  const equip = (entry: Entry) =>
    void action.run(async () => {
      const check = await equipWherever(services, entry);
      markEquipped(entry.id, true);
      return equippedNotice("name" in entry ? entry.name : "", check.warnings);
    });
  const unequip = (entry: Entry) =>
    void action.run(async () => {
      await store.unequip(entry.id);
      markEquipped(entry.id, false);
      // NF-9: said every time, since a button's new label isn't always read out; when a list filtered
      // to what's equipped drops the row, and its button with it, the message takes focus.
      return `${"name" in entry ? entry.name : ""} unequipped.`;
    });

  const used = (entry: Entry) =>
    void action.run(async () => {
      await store.markUsed(entry.id);
      const left = entry.quantity - 1;
      screen.set((data) => ({
        ...data,
        items: data.items.flatMap((item) =>
          item.entry.id !== entry.id
            ? [item]
            : left > 0
              ? [{ ...item, entry: { ...item.entry, quantity: left } as Entry }]
              : [],
        ),
      }));
      const name = "name" in entry ? entry.name : "";
      return left > 0 ? `Used one ${name}: ${left} left.` : `Used the last ${name}.`;
    });

  return (
    <>
      <BackTo character={character} />
      <PageTitle parts={[categoryName(category), character.name]} />
      <h1>{categoryName(category)}</h1>
      <UndoBar at={categoryAddress(character.id, category)} onUndone={reload} />
      <Feedback error={action.error} notice={action.notice} />
      <Filters category={category} choices={choices} filter={active} onChange={setFilter} />
      {items.length === 0 ? (
        <p className="hint">Nothing here yet.</p>
      ) : shown.length === 0 ? (
        <p className="hint">Nothing matches these filters.</p>
      ) : (
        <EntryList
          category={category}
          items={shown}
          busy={action.busy}
          onUsed={used}
          onEquip={equip}
          onUnequip={unequip}
        />
      )}
      {panels.open === "add" ? (
        <InPlace onCancel={panels.cancel}>
          <EntryForm
            services={services}
            character={character}
            category={category}
            onDone={(message) =>
              void action.run(async () => {
                panels.close();
                await screen.refresh();
                return message;
              })
            }
            onCancel={panels.cancel}
          />
        </InPlace>
      ) : (
        <p>
          <button type="button" {...panels.opener("add")}>
            Add an entry
          </button>
        </p>
      )}
    </>
  );
}

// ---------------------------------------------------------------- filters (SE-3)

/**
 * A list's filters as chosen: a rarity's ID and an item family in lower case (its spelling
 * doesn't matter, SE-3), "" for any, matched with the store's own rule (matchesFilter); and
 * whether only what's equipped (or for allies, and items that aren't arcane, active) is shown.
 */
interface Filter {
  rarity: string;
  family: string;
  equipped: boolean;
}

/** What a list can be filtered by: the rarities and item families its entries have, and whether any is equipped. */
interface FilterChoices {
  rarities: ReferenceData["rarities"];
  /** One per family however its entries spell it, in order: its lower-case key, and a spelling to show. */
  families: { key: string; label: string }[];
  equipped: boolean;
}

function filterChoices(items: EntryListItem[], allRarities: ReferenceData["rarities"]): FilterChoices {
  const rarities = allRarities.filter((r) => items.some(({ entry }) => "rarity" in entry && entry.rarity === r.id));
  const families = new Map<string, string>();
  for (const { entry } of items) {
    const family = "itemFamily" in entry ? entry.itemFamily : undefined;
    if (family && !families.has(family.toLowerCase())) families.set(family.toLowerCase(), family);
  }
  return {
    rarities,
    families: [...families].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label)),
    equipped: items.some((item) => item.equipped),
  };
}

/**
 * The filters for the rarities and families the list has, the filtered list read from what's
 * already loaded (NF-5). None show when there's nothing to filter by.
 */
function Filters({
  category,
  choices: { rarities, families, equipped },
  filter,
  onChange,
}: {
  category: ItemCategory;
  choices: FilterChoices;
  filter: Filter;
  onChange: (filter: Filter) => void;
}) {
  if (rarities.length === 0 && families.length === 0 && !equipped) return null;
  return (
    <form className="filters" aria-label="Filters" onSubmit={(e) => e.preventDefault()}>
      {equipped && (
        <label className="check">
          <input
            type="checkbox"
            checked={filter.equipped}
            onChange={(e) => onChange({ ...filter, equipped: e.target.checked })}
          />
          {category === "allies" ? "Active only" : category === "items" ? "Equipped or active only" : "Equipped only"}
        </label>
      )}
      {rarities.length > 0 && (
        <label>
          Rarity
          <select value={filter.rarity} onChange={(e) => onChange({ ...filter, rarity: e.target.value })}>
            <option value="">Any rarity</option>
            {rarities.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {families.length > 0 && (
        <label>
          Item family
          <select value={filter.family} onChange={(e) => onChange({ ...filter, family: e.target.value })}>
            <option value="">Any family</option>
            {families.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
      )}
    </form>
  );
}

function EntryList({
  category,
  items,
  busy,
  onUsed,
  onEquip,
  onUnequip,
}: {
  category: ItemCategory;
  items: EntryListItem[];
  busy: boolean;
  onUsed: (entry: Entry) => void;
  onEquip: (entry: Entry) => void;
  onUnequip: (entry: Entry) => void;
}) {
  return (
    <ul className="entry-list" aria-label={categoryName(category)}>
      {items.map(({ entry, equipped }) => {
        // A category other than Skills lists no skills; the name is there for every entry it lists.
        const name = "name" in entry ? entry.name : "";
        return (
          <li key={entry.id}>
            <a href={href(`characters/${entry.characterId}/entries/${entry.id}`)}>
              <strong className="name">{name}</strong>
            </a>
            <span className="quantity">× {entry.quantity}</span>
            {equipped && <span className="tag">{isActive(entry) ? "Active" : "Equipped"}</span>}
            {/* An ally, or an item that isn't arcane, is made active in its own form, not equipped, so it has no targets. */}
            {equipTargets(entry).length > 0 && (
              <StayingButton
                className="secondary"
                aria-label={`${equipped ? "Unequip" : "Equip"} ${name}`}
                busy={busy}
                onClick={() => (equipped ? onUnequip(entry) : onEquip(entry))}
              >
                {equipped ? "Unequip" : "Equip"}
              </StayingButton>
            )}
            {usable(category) && (
              <StayingButton
                className="secondary"
                aria-label={`Mark one ${name} used`}
                busy={busy}
                onClick={() => onUsed(entry)}
              >
                Used
              </StayingButton>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------- the entry form

/** What the entry form holds, as typed. */
interface Fields {
  name: string;
  quantity: string;
  description: string;
  notes: string;
  itemFamily: string;
  rarity: string;
  hands: string;
  range: string;
  weaponGroup: string;
  slotKind: string;
  arcane: boolean;
  allyType: string;
  hearts: string;
  active: boolean;
  tier: string;
  /** Where it came from, its link and when (IN-11, HI-3): for adding, or raising the quantity. */
  source: string;
  link: string;
  gained: string;
}

function fieldsOf(category: ItemCategory, entry: ItemEntry | undefined, ref: ReferenceData): Fields {
  const e = (entry ?? {}) as Record<string, unknown>;
  const text = (key: string) => (typeof e[key] === "string" ? (e[key] as string) : "");
  const count = (key: string) => (typeof e[key] === "number" ? String(e[key]) : "");
  return {
    name: text("name"),
    quantity: entry ? String(entry.quantity) : "1",
    description: text("description"),
    notes: text("notes"),
    itemFamily: text("itemFamily"),
    rarity: text("rarity"),
    hands: e.hands === 2 ? "2" : "1",
    range: e.range === "ranged" ? "ranged" : "melee",
    weaponGroup: text("weaponGroup"),
    slotKind: text("slotKind") || (chooseable(ref.slotKinds)[0]?.id ?? ""),
    arcane: e.arcane === true,
    allyType: text("allyType"),
    hearts: count("hearts"),
    // An ally is inactive unless set. An item that isn't arcane is active unless set, and an
    // arcane one made not arcane starts active, whatever it may hold (IN-17).
    active: category === "items" ? e.arcane === true || e.active !== false : e.active === true,
    tier: text("tier"),
    source: "",
    link: "",
    gained: "",
  };
}

/**
 * The entry as the store takes it, adding or editing (`before` is the entry edited). Text goes
 * as typed: the store trims it, and empty text means none (or clears it when editing).
 */
function entryFrom(category: ItemCategory, f: Fields, before?: ItemEntry): Record<string, unknown> {
  // An empty number field means none: null clears it when editing (IN-8).
  const count = (value: string) => (value.trim() === "" ? null : Number(value));
  const base = {
    category,
    name: f.name,
    quantity: Number(f.quantity),
    description: f.description,
    notes: f.notes,
    itemFamily: f.itemFamily,
  };
  switch (category) {
    case "weapons":
      return {
        ...base,
        rarity: f.rarity,
        hands: Number(f.hands),
        range: f.range,
        weaponGroup: f.weaponGroup,
      };
    case "armor":
      return { ...base, rarity: f.rarity, slotKind: f.slotKind };
    case "items": {
      // IN-17: only an item that isn't arcane has an active setting. It's sent when the item is
      // added, made not arcane (as the form opened), or the setting is changed, so an edit to
      // other fields alone doesn't write it over another phone's change (NF-3).
      const wasArcane = before?.category === "items" && before.arcane;
      const changed = !before || wasArcane || f.active !== isActive(before);
      return { ...base, rarity: f.rarity, arcane: f.arcane, ...(!f.arcane && changed ? { active: f.active } : {}) };
    }
    case "allies":
      return { ...base, allyType: f.allyType, hearts: count(f.hearts), active: f.active };
    case "components":
      return { ...base, tier: f.tier };
    case "consumables":
      return base;
  }
}

type SuggestionField = Parameters<Services["store"]["suggestions"]>[0];

/**
 * Suggestions read so far, for the user signed in: each field's are read once a session, since
 * reading them goes through the whole account (NF-5). What's typed on this phone is added as saved.
 */
const suggestionCache = new Map<string, Promise<string[]>>();
const cacheKey = (services: Services, field: SuggestionField) => `${services.auth.currentUser()?.uid}:${field}`;

function suggestionsFor(services: Services, field: SuggestionField): Promise<string[]> {
  const key = cacheKey(services, field);
  let found = suggestionCache.get(key);
  if (!found) {
    found = services.store.suggestions(field);
    // A failed read is tried again next time.
    found.catch(() => suggestionCache.delete(key));
    suggestionCache.set(key, found);
  }
  return found;
}

function remember(services: Services, field: SuggestionField, value: string): void {
  const typed = value.trim();
  const key = cacheKey(services, field);
  const found = suggestionCache.get(key);
  if (!typed || !found) return;
  suggestionCache.set(
    key,
    found.then((list) => (list.some((s) => s.toLowerCase() === typed.toLowerCase()) ? list : [...list, typed])),
  );
}

/** Earlier values and common ones for the form's free-text fields (IN-2, IN-3, IN-6, IN-7, IN-11). */
function useSuggestions(services: Services, fields: SuggestionField[]) {
  const [found, setFound] = useState<Partial<Record<SuggestionField, string[]>>>({});
  useEffect(() => {
    let current = true;
    void Promise.all(fields.map(async (f) => [f, await suggestionsFor(services, f)] as const)).then(
      (pairs) => current && setFound(Object.fromEntries(pairs)),
      // Suggestions only help: without them, the fields still take any text.
      () => undefined,
    );
    return () => {
      current = false;
    };
    // Read when the form opens.
  }, []);
  return found;
}

/** Which suggestion list each form field adds to. */
const SUGGESTION_FIELDS: [SuggestionField, keyof Fields][] = [
  ["itemFamily", "itemFamily"],
  ["weaponGroup", "weaponGroup"],
  ["allyType", "allyType"],
  ["componentTier", "tier"],
  ["acquisitionSource", "source"],
];

const SUGGESTED: Record<ItemCategory, SuggestionField[]> = {
  weapons: ["itemFamily", "weaponGroup", "acquisitionSource"],
  armor: ["itemFamily", "acquisitionSource"],
  items: ["itemFamily", "acquisitionSource"],
  allies: ["itemFamily", "allyType", "acquisitionSource"],
  consumables: ["itemFamily", "acquisitionSource"],
  components: ["itemFamily", "componentTier", "acquisitionSource"],
};

/** `name` is the stored field's, so a refusal naming it marks this field (NF-9). */
function TextField({
  label,
  name,
  value,
  onChange,
  max = LIMITS.shortText,
  suggestions,
  required = false,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  max?: number;
  suggestions?: string[] | undefined;
  required?: boolean;
}) {
  const listId = useId();
  return (
    <label>
      {label}
      <input
        name={name}
        required={required}
        maxLength={max}
        value={value}
        list={suggestions ? listId : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {suggestions && (
        <datalist id={listId}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
    </label>
  );
}

/** `name` is the stored field's, so a refusal naming it marks this field (NF-9). */
function CountField({
  label,
  name,
  value,
  onChange,
  min,
  max,
  required = false,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  min: number;
  max: number;
  required?: boolean;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        name={name}
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function RarityField({ value, onChange, ref }: { value: string; onChange: (v: string) => void; ref: ReferenceData }) {
  return (
    <label>
      Rarity
      <select name="rarity" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">None</option>
        {chooseable(ref.rarities)
          .concat(ref.rarities.filter((r) => r.retired && r.id === value))
          .map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
      </select>
    </label>
  );
}

/** Adding an entry to a category (no `entry`), or editing one. */
function EntryForm({
  services,
  character,
  category,
  entry,
  onDone,
  onCancel,
}: {
  services: Services;
  character: Character;
  category: ItemCategory;
  entry?: ItemEntry;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const { store, ref } = services;
  const [f, setF] = useState(() => fieldsOf(category, entry, ref));
  const suggestions = useSuggestions(services, SUGGESTED[category]);
  const save = useAction();
  const set =
    <K extends keyof Fields>(key: K) =>
    (value: Fields[K]) =>
      setF((old) => ({ ...old, [key]: value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save.run(async () => {
      const gain: GainOptions = {};
      if (f.source.trim()) gain.source = f.source;
      if (f.link.trim()) gain.link = f.link.trim();
      const date = pickedDate(f.gained);
      if (date) gain.date = date;
      const fields = entryFrom(category, f, entry);
      const saved = entry
        ? await store.updateEntry(entry.id, fields as EntryPatch, gain)
        : await store.addEntry(character.id, fields as unknown as NewEntry, gain);
      const message = savedNotice(entry ? undefined : saved.name, saved);
      // A source is recorded only with a gain: an entry added, or its quantity raised (IN-11). This
      // compares with the quantity the page read; the store compares with its own latest copy, so
      // if another phone changed it meanwhile, this session's suggestions can differ from what's kept.
      const gained = !entry || Number(f.quantity) > entry.quantity;
      for (const [list, field] of SUGGESTION_FIELDS) {
        if (list !== "acquisitionSource" || gained) remember(services, list, String(f[field]));
      }
      onDone(message);
    });
  };

  return (
    <form className="card" aria-label={entry ? `Edit ${entry.name}` : "New entry"} onSubmit={submit}>
      {!entry && <h2>New entry</h2>}
      <TextField label="Name" name="name" value={f.name} onChange={set("name")} max={LIMITS.name} required />
      <CountField
        label="Quantity"
        name="quantity"
        value={f.quantity}
        onChange={set("quantity")}
        min={1}
        max={LIMITS.quantity}
        required
      />
      {category === "weapons" && (
        <>
          <label>
            Hands
            <select name="hands" value={f.hands} onChange={(e) => set("hands")(e.target.value)}>
              <option value="1">One-handed</option>
              <option value="2">Two-handed</option>
            </select>
          </label>
          <label>
            Range
            <select name="range" value={f.range} onChange={(e) => set("range")(e.target.value)}>
              <option value="melee">Melee</option>
              <option value="ranged">Ranged</option>
            </select>
          </label>
          <TextField
            label="Weapon group"
            name="weaponGroup"
            value={f.weaponGroup}
            onChange={set("weaponGroup")}
            suggestions={suggestions.weaponGroup ?? []}
          />
        </>
      )}
      {category === "armor" && (
        <label>
          Slot
          <select name="slotKind" value={f.slotKind} onChange={(e) => set("slotKind")(e.target.value)}>
            {ref.slotKinds
              .filter((s) => !s.retired || s.id === f.slotKind)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </label>
      )}
      {category === "items" && (
        <>
          <label className="check">
            <input type="checkbox" name="arcane" checked={f.arcane} onChange={(e) => set("arcane")(e.target.checked)} />
            Arcane
          </label>
          {/* IN-17: an arcane item counts while it's equipped, so only a plain one is active or not. */}
          {!f.arcane && (
            <label className="check">
              <input
                type="checkbox"
                name="active"
                checked={f.active}
                onChange={(e) => set("active")(e.target.checked)}
              />
              Active
            </label>
          )}
        </>
      )}
      {category === "allies" && (
        <>
          <TextField
            label="Type"
            name="allyType"
            value={f.allyType}
            onChange={set("allyType")}
            suggestions={suggestions.allyType ?? []}
          />
          <CountField
            label="Hearts"
            name="hearts"
            value={f.hearts}
            onChange={set("hearts")}
            min={0}
            max={LIMITS.hearts}
          />
          <label className="check">
            <input type="checkbox" name="active" checked={f.active} onChange={(e) => set("active")(e.target.checked)} />
            Active
          </label>
        </>
      )}
      {category === "components" && (
        <TextField
          label="Tier"
          name="tier"
          value={f.tier}
          onChange={set("tier")}
          suggestions={suggestions.componentTier ?? []}
        />
      )}
      {(category === "weapons" || category === "armor" || category === "items") && (
        <RarityField value={f.rarity} onChange={set("rarity")} ref={ref} />
      )}
      <TextField
        label="Item family"
        name="itemFamily"
        value={f.itemFamily}
        onChange={set("itemFamily")}
        suggestions={suggestions.itemFamily ?? []}
      />
      <Hinted label="Description" hint="The card's text.">
        {(hint) => (
          <textarea
            name="description"
            maxLength={LIMITS.description}
            value={f.description}
            aria-describedby={hint}
            onChange={(e) => set("description")(e.target.value)}
          />
        )}
      </Hinted>
      <label>
        Notes
        <textarea
          name="notes"
          maxLength={LIMITS.notes}
          value={f.notes}
          onChange={(e) => set("notes")(e.target.value)}
        />
      </label>
      <fieldset>
        <legend>{entry ? "If you're raising the quantity" : "How it was gained (optional)"}</legend>
        <TextField
          label="Where it came from"
          name="source"
          value={f.source}
          onChange={set("source")}
          suggestions={suggestions.acquisitionSource ?? []}
        />
        <Hinted label="Link" hint="Such as the post in Discord's rewards channel.">
          {(hint) => (
            <input
              type="url"
              name="link"
              inputMode="url"
              maxLength={LIMITS.link}
              value={f.link}
              aria-describedby={hint}
              onChange={(e) => set("link")(e.target.value)}
            />
          )}
        </Hinted>
        <DayField label="Date gained" value={f.gained} onChange={set("gained")} />
      </fieldset>
      <Feedback error={save.error} notice={null} />
      <div className="actions">
        <button type="submit" disabled={save.busy}>
          {entry ? "Save" : "Add entry"}
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- an entry's page

function details(entry: ItemEntry, ref: ReferenceData): [string, string][] {
  const rows: [string, string | undefined][] = [
    ["Quantity", `× ${entry.quantity}`],
    ["Description", entry.description],
    ["Notes", entry.notes],
    ["Item family", entry.itemFamily],
  ];
  switch (entry.category) {
    case "weapons":
      rows.push(
        ["Hands", entry.hands === 2 ? "Two-handed" : "One-handed"],
        ["Range", entry.range === "ranged" ? "Ranged" : "Melee"],
        ["Weapon group", entry.weaponGroup],
      );
      break;
    case "armor":
      rows.push(["Slot", named(ref.slotKinds, entry.slotKind)]);
      break;
    case "items":
      rows.push(["Arcane", entry.arcane ? "Yes" : "No"]);
      if (hasActiveSetting(entry)) rows.push(["Active", isActive(entry) ? "Yes" : "No"]);
      break;
    case "allies":
      rows.push(
        ["Type", entry.allyType],
        ["Hearts", entry.hearts === undefined ? undefined : String(entry.hearts)],
        ["Active", entry.active ? "Yes" : "No"],
      );
      break;
    case "components":
      rows.push(["Tier", entry.tier]);
      break;
    case "consumables":
      break;
  }
  if ("rarity" in entry && entry.rarity) rows.push(["Rarity", named(ref.rarities, entry.rarity)]);
  return rows.filter((r): r is [string, string] => r[1] !== undefined && r[1] !== "");
}

export function EntryPage({ services, id, entryId }: { services: Services; id: string; entryId: string }) {
  const { store, ref } = services;
  // One read for the character, the entry and where it's equipped (EQ-5). A character that
  // isn't there is "missing"; an entry that isn't (deleted, or all of it used, traded or given
  // away) is shown as gone from the character's inventory.
  const screen = useScreenData(() => store.entryWithSlot(id, entryId));
  const panels = usePanels<"edit" | "delete">();
  const action = useAction();

  if (screen.missing) return <CharacterNotFound />;
  if (!screen.data) return <Loading error={screen.error} />;
  const { character, entry, slot, marks } = screen.data;
  if (!entry || entry.category === "skills") {
    return (
      <>
        <PageTitle parts={["Entry not found", character.name]} />
        <BackTo character={character} />
        <h1>Entry not found</h1>
        <p>
          This entry isn&apos;t in {character.name}&apos;s inventory: it may have been used up, traded, given away or
          deleted. What happened to it is in the <a href={href(`characters/${character.id}/history`)}>history</a>.
        </p>
      </>
    );
  }
  const list = categoryAddress(character.id, entry.category);

  /** After a change: the entry's page again, or its list if none is left. */
  const done = (left: number, message: string) =>
    void action.run(async () => {
      if (left <= 0) {
        go(list);
        return;
      }
      await screen.refresh();
      panels.close();
      return message;
    });

  return (
    <>
      <BackTo character={character} />
      <PageTitle parts={[entry.name, character.name]} />
      <h1 className="name">{entry.name}</h1>
      <p className="hint link-alone">
        <a href={href(list)}>{categoryName(entry.category)}</a>
      </p>
      <Feedback error={action.error} notice={action.notice} />
      <dl className="details">
        {details(entry, ref).map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="actions">
        <button type="button" className="secondary" {...panels.opener("edit")}>
          Edit
        </button>
      </div>
      {panels.open === "edit" && (
        <InPlace onCancel={panels.cancel}>
          <EntryForm
            services={services}
            character={character}
            category={entry.category}
            entry={entry}
            onDone={(message) => done(entry.quantity, message)}
            onCancel={panels.cancel}
          />
        </InPlace>
      )}
      <Equipping
        services={services}
        entry={entry}
        slot={slot}
        marks={marks}
        busy={action.busy}
        onChange={(change) =>
          void action.run(async () => {
            const message = await change();
            await screen.refresh();
            return message;
          })
        }
      />
      {!usable(entry.category) && (
        <section className="card" aria-labelledby="grants-title">
          <h2 id="grants-title">Grants</h2>
          <p className="hint">
            What it adds to the character, such as CM or an extra slot.{" "}
            {hasActiveSetting(entry) ? "They count while it's active." : "They count only while it's equipped."}
          </p>
          <GrantsEditor
            services={services}
            target={{ entryId: entry.id }}
            grants={entry.grants ?? []}
            onChanged={screen.refresh}
          />
        </section>
      )}
      {/* Keyed by the quantity, so each form starts afresh, and offers all that's left, after a change. */}
      {usable(entry.category) && (
        <UseForm key={`use-${entry.quantity}`} services={services} entry={entry} onDone={done} />
      )}
      <TradeForm key={`trade-${entry.quantity}`} services={services} entry={entry} onDone={done} />
      <section className="card danger" aria-labelledby="delete-entry-title">
        <h2 id="delete-entry-title">Delete</h2>
        <p>For an entry added by mistake. It leaves no trace: its history goes with it.</p>
        {panels.open === "delete" ? (
          <InPlace onCancel={panels.cancel} busy={action.busy}>
            <p>
              Delete <span className="name">{entry.name}</span> for good?
            </p>
            <div className="actions">
              <button
                type="button"
                className="danger"
                disabled={action.busy}
                onClick={() =>
                  void action.run(async () => {
                    const offerUndo = undoFor(list);
                    offerUndo(`${entry.name} deleted.`, await store.deleteEntry(entry.id));
                    go(list);
                  })
                }
              >
                Delete for good
              </button>
              <button type="button" className="secondary" disabled={action.busy} onClick={panels.cancel}>
                Cancel
              </button>
            </div>
          </InPlace>
        ) : (
          <button type="button" className="danger" {...panels.opener("delete")}>
            Delete entry
          </button>
        )}
      </section>
    </>
  );
}

/**
 * Where an entry is equipped, with its "Needs …" marks (EQ-9) and Unequip; or Equip, a
 * one-handed weapon choosing its hand (EQ-2 to EQ-5, EQ-7). Nothing for what can't be
 * equipped. `onChange` runs a change, which returns what to say, and reloads.
 */
function Equipping({
  services,
  entry,
  slot,
  marks,
  busy,
  onChange,
}: {
  services: Services;
  entry: ItemEntry;
  slot: string | undefined;
  marks: PermissionMark[];
  busy: boolean;
  onChange: (change: () => Promise<string>) => void;
}) {
  const { store, ref } = services;
  const targets = equipTargets(entry);
  if (targets.length === 0) return null;
  const unequip = async () => {
    await store.unequip(entry.id);
    return `${entry.name} unequipped.`;
  };
  const equip = async (target: string) => equippedNotice(entry.name, (await equipIn(services, entry, target)).warnings);
  return (
    <section className="card" aria-labelledby="equip-title">
      <h2 id="equip-title">Equipping</h2>
      {slot !== undefined ? (
        <>
          <p>
            {`Equipped in ${slotTargetName(ref, slot)}`}
            <Marks marks={marks} />
          </p>
          <button type="button" disabled={busy} onClick={() => onChange(unequip)}>
            Unequip
          </button>
        </>
      ) : (
        <>
          <p className="hint">Not equipped. Its grants count only while it&apos;s equipped.</p>
          <div className="actions">
            {targets.map((target) => (
              <button key={target} type="button" disabled={busy} onClick={() => onChange(() => equip(target))}>
                {targets.length === 1 ? "Equip" : `Equip in ${slotTargetName(ref, target)}`}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** IN-12 with a date or note (HI-3). */
function UseForm({
  services,
  entry,
  onDone,
}: {
  services: Services;
  entry: ItemEntry;
  onDone: (left: number, message: string) => void;
}) {
  const [day, setDay] = useState("");
  const [note, setNote] = useState("");
  const use = useAction();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void use.run(async () => {
      const date = pickedDate(day);
      await services.store.markUsed(entry.id, { ...(date ? { date } : {}), ...(note.trim() ? { note } : {}) });
      onDone(entry.quantity - 1, `Used one ${entry.name}.`);
    });
  };

  return (
    <form className="card" aria-label="Mark used" onSubmit={submit}>
      <h2>Used, with a date or note</h2>
      <DayField label="Date" value={day} onChange={setDay} />
      <label>
        Note
        <input name="note" maxLength={LIMITS.notes} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <Feedback error={use.error} notice={null} />
      <button type="submit" disabled={use.busy}>
        Mark used
      </button>
    </form>
  );
}

/** IN-14: all or part of the quantity. */
function TradeForm({
  services,
  entry,
  onDone,
}: {
  services: Services;
  entry: ItemEntry;
  onDone: (left: number, message: string) => void;
}) {
  const [kind, setKind] = useState<"traded" | "given-away">("traded");
  const [quantity, setQuantity] = useState(String(entry.quantity));
  const [who, setWho] = useState("");
  const [day, setDay] = useState("");
  const trade = useAction();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void trade.run(async () => {
      const count = Number(quantity);
      const date = pickedDate(day);
      await services.store.markTraded(entry.id, {
        kind,
        quantity: count,
        ...(who.trim() ? { note: who } : {}),
        ...(date ? { date } : {}),
      });
      onDone(entry.quantity - count, `${kind === "traded" ? "Traded" : "Gave away"} ${count} × ${entry.name}.`);
    });
  };

  return (
    <form className="card" aria-label="Trade or give away" onSubmit={submit}>
      <h2>Traded or given away</h2>
      <label>
        What happened
        <select value={kind} onChange={(e) => setKind(e.target.value as "traded" | "given-away")}>
          <option value="traded">Traded</option>
          <option value="given-away">Given away</option>
        </select>
      </label>
      <CountField
        label="Quantity"
        name="quantity"
        value={quantity}
        onChange={setQuantity}
        min={1}
        max={entry.quantity}
        required
      />
      <label>
        Who to
        <input maxLength={LIMITS.notes} value={who} onChange={(e) => setWho(e.target.value)} />
      </label>
      <DayField label="Date" value={day} onChange={setDay} />
      <Feedback error={trade.error} notice={null} />
      <button type="submit" disabled={trade.busy}>
        Record
      </button>
    </form>
  );
}
