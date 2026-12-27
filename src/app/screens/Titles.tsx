// Titles (section 4.2): adding one with a name, description and date earned
// (TI-1), player-level by default or one character's (TI-2), Patreon tiers as
// titles (TI-3), editing or removing them (TI-4), and their grants (TI-5).

import { useEffect, useState, type FormEvent } from "react";
import { LIMITS } from "../../data/validate";
import type { Character, Title, TitleScope } from "../../rules/types";
import { InPlace, PageTitle, usePanels } from "../focus";
import type { Services } from "../services";
import { Feedback, useAction, useLookUp } from "../useAction";
import { Hinted, NameField } from "./common";
import { GrantsEditor, NewAlerts, newlyAlerted } from "./grants";

const PLAYER = "player";

/** What the add and edit forms hold. `appliesTo` is PLAYER (every character) or a character's ID. */
interface Fields {
  name: string;
  description: string;
  earned: string;
  appliesTo: string;
}

const EMPTY: Fields = { name: "", description: "", earned: "", appliesTo: PLAYER };

const fieldsOf = (title: Title): Fields => ({
  name: title.name,
  description: title.description ?? "",
  earned: title.earned ?? "",
  appliesTo: title.scope.level === "player" ? PLAYER : title.scope.characterId,
});

function toScope(value: string): TitleScope {
  return value === PLAYER ? { level: "player" } : { level: "character", characterId: value };
}

function TitleFields({
  characters,
  value,
  onChange,
}: {
  characters: Character[];
  value: Fields;
  onChange: (value: Fields) => void;
}) {
  const set = (field: keyof Fields) => (e: { target: { value: string } }) =>
    onChange({ ...value, [field]: e.target.value });
  return (
    <>
      <NameField value={value.name} onChange={(name) => onChange({ ...value, name })} />
      <Hinted
        label="Description"
        hint="Optional, but worth adding: it's shown with the title."
        limit={{ max: LIMITS.description, value: value.description }}
      >
        {(field) => <textarea name="description" value={value.description} {...field} onChange={set("description")} />}
      </Hinted>
      <label>
        Date earned
        <input type="date" name="earned" value={value.earned} onChange={set("earned")} />
      </label>
      <label>
        Applies to
        <select value={value.appliesTo} onChange={set("appliesTo")}>
          <option value={PLAYER}>All characters</option>
          {value.appliesTo !== PLAYER && !characters.some((c) => c.id === value.appliesTo) && (
            <option value={value.appliesTo}>Only a character that&apos;s gone</option>
          )}
          {characters.map((c) => (
            <option key={c.id} value={c.id}>
              Only {c.name}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

export function Titles({ services }: { services: Services }) {
  const { store } = services;
  const [titles, setTitles] = useState<Title[] | null>(null);
  const [characters, setCharacters] = useState<Character[]>([]);
  // The title being edited.
  const editing = usePanels<string>();
  const load = useLookUp();
  const action = useAction();
  // EQ-8: the characters the last move or removal left over a limit, named in its message.
  const [alerted, setAlerted] = useState<Character[]>([]);

  const refresh = async () => {
    const [t, main, retired] = await Promise.all([
      store.listTitles(),
      store.listCharacters("main"),
      store.listCharacters("retired"),
    ]);
    setTitles(t);
    setCharacters([...main, ...retired]);
  };

  useEffect(() => {
    void load.run(refresh);
    // Load once when the screen opens.
  }, []);

  const scopeText = (scope: TitleScope) => {
    if (scope.level === "player") return "All characters";
    const c = characters.find((ch) => ch.id === scope.characterId);
    return c ? `Only ${c.name}` : "Only a character that's gone";
  };

  return (
    <>
      <PageTitle parts={["Titles"]} />
      <h1>Titles</h1>
      <p className="hint">
        Honours from the game, including Patreon tiers. A new title applies to all your characters; you can make it one
        character&apos;s instead.
      </p>
      <Feedback error={load.error} notice={null} />
      <AddTitle services={services} characters={characters} onAdded={() => void action.run(refresh)} />
      <Feedback error={action.error} notice={action.notice} more={<NewAlerts characters={alerted} />} />
      {titles && titles.length === 0 && <p className="hint">No titles yet.</p>}
      {titles && titles.length > 0 && (
        <ul className="cards" aria-label="Your titles">
          {titles.map((t) => (
            <li key={t.id} className="card">
              <strong className="name">{t.name}</strong>
              {t.description && <p>{t.description}</p>}
              {t.earned && <p className="hint">Earned {t.earned}</p>}
              <p className="hint">{scopeText(t.scope)}</p>
              {/* TI-5: what the title adds, to every character it applies to. */}
              <GrantsEditor
                services={services}
                target={{ titleId: t.id }}
                of={t.name}
                grants={t.grants ?? []}
                onChanged={refresh}
              />
              {editing.open === t.id ? (
                <InPlace onCancel={editing.cancel}>
                  <EditTitle
                    services={services}
                    title={t}
                    characters={characters}
                    onDone={(left) =>
                      void action.run(async () => {
                        setAlerted(left);
                        editing.close(t.id);
                        await refresh();
                        // NF-9: the Save button has gone, so this takes focus.
                        return "Saved.";
                      })
                    }
                    onCancel={editing.cancel}
                  />
                </InPlace>
              ) : (
                <div className="actions">
                  {/* NF-9: each title's buttons name it. */}
                  <button type="button" className="secondary" aria-label={`Edit ${t.name}`} {...editing.opener(t.id)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    aria-label={`Remove ${t.name}`}
                    disabled={action.busy}
                    onClick={() =>
                      void action.run(async () => {
                        setAlerted(await newlyAlerted(services, () => store.removeTitle(t.id)));
                        await refresh();
                        return `${t.name} removed.`;
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function AddTitle({
  services,
  characters,
  onAdded,
}: {
  services: Services;
  characters: Character[];
  onAdded: () => void;
}) {
  const [fields, setFields] = useState(EMPTY);
  const add = useAction();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void add.run(async () => {
      await services.store.addTitle({
        name: fields.name,
        ...(fields.description.trim() ? { description: fields.description } : {}),
        ...(fields.earned ? { earned: fields.earned } : {}),
        scope: toScope(fields.appliesTo),
      });
      setFields(EMPTY);
      onAdded();
    });
  };

  return (
    <form className="card" aria-label="Add a title" onSubmit={submit}>
      <h2>Add a title</h2>
      <TitleFields characters={characters} value={fields} onChange={setFields} />
      <Feedback error={add.error} notice={null} />
      <button type="submit" disabled={add.busy}>
        Add title
      </button>
    </form>
  );
}

function EditTitle({
  services,
  title,
  characters,
  onDone,
  onCancel,
}: {
  services: Services;
  title: Title;
  characters: Character[];
  /** Given the characters a move left over a limit (EQ-8). */
  onDone: (alerted: Character[]) => void;
  onCancel: () => void;
}) {
  const { store } = services;
  const [fields, setFields] = useState(() => fieldsOf(title));
  const save = useAction();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save.run(async () => {
      // The store changes only the fields that differ, so an unchanged one keeps its edit time (NF-3).
      const { name, description, earned, appliesTo } = fields;
      await store.updateTitle(title.id, { name, description, earned });
      // Only a move checks the character it moves to, so a title of a character that's gone can still be edited.
      const moved = appliesTo !== fieldsOf(title).appliesTo;
      onDone(moved ? await newlyAlerted(services, () => store.setTitleScope(title.id, toScope(appliesTo))) : []);
    });
  };

  return (
    <form aria-label={`Edit ${title.name}`} onSubmit={submit}>
      <TitleFields characters={characters} value={fields} onChange={setFields} />
      <Feedback error={save.error} notice={null} />
      <div className="actions">
        <button type="submit" disabled={save.busy}>
          Save
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
