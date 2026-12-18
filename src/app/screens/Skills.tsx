// Skills (section 6): a character's skills as the list describes them (SK-2),
// removing one (SK-4), accepting what replaced one in the list (SK-9), and the
// picker: available skills first (SK-1a), every tree on request, search by name
// (SK-1), warnings that don't block (SK-3), and the link to report a skill that
// isn't listed (SK-5); and the record check (SK-6).

import { useEffect, useRef, useState, type FormEvent } from "react";
import { LIMITS } from "../../data/validate";
import { levelCap } from "../../rules/levels";
import { missingSkillLevels } from "../../rules/skills";
import {
  HOW_GAINED_NAMES,
  SKILL_TIER_NAMES,
  type Character,
  type HowGained,
  type MissingSkillLevel,
  type SkillOption,
  type SkillPicker,
} from "../../rules/types";
import { href } from "../router";
import type { Services } from "../services";
import { offerUndo, UndoBar } from "../undo";
import { Feedback, useAction } from "../useAction";
import { BackTo, CharacterNotFound, LevelInput, Loading, useScreenData } from "./common";

/** How long the search waits after the last key before looking the skills up. */
const SEARCH_PAUSE_MS = 300;

/** Scrolls an element just far enough to show it (SK-1); a ref callback, so it runs as the element appears. */
function bringIntoView(element: HTMLElement | null): void {
  element?.scrollIntoView({ block: "nearest" });
}

export function Skills({ services, id }: { services: Services; id: string }) {
  const { store } = services;
  const screen = useScreenData(async () => {
    const [character, skills] = await Promise.all([store.character(id), store.skills(id)]);
    // SK-6 needs only the character and its skills' levels, both read already (NF-5).
    const levels = skills.map((s) => s.levelGained);
    return { character, skills, missingLevels: missingSkillLevels(character, levels, services.ref) };
  });
  const [removing, setRemoving] = useState<string | null>(null);
  const action = useAction();
  // A removal has its own action, so reloading or adding meanwhile can't end its busy state early.
  const remove = useAction();

  if (screen.missing) return <CharacterNotFound />;
  if (!screen.data) return <Loading error={screen.error} />;
  const { character, skills, missingLevels } = screen.data;
  const reload = () => void action.run(screen.refresh);
  // This screen's address: where Undo is offered for a removed skill or an accepted replacement.
  const here = `characters/${character.id}/skills`;
  return (
    <>
      <BackTo character={character} />
      <h1>Skills</h1>
      <UndoBar at={here} onUndone={reload} />
      <Feedback error={action.error} notice={action.notice} />
      <Feedback error={remove.error} notice={null} />
      {skills.length === 0 ? (
        <p className="hint">No skills yet.</p>
      ) : (
        <ul className="cards" aria-label="Skills taken">
          {skills.map((s) => (
            <li key={s.entryId} className="card">
              <strong className="name">{s.name}</strong>
              {/* A replaced skill says what replaced it instead (SK-9). */}
              {s.retired && !s.replacement && <span className="tag">No longer in the list</span>}
              <p className="hint">
                {s.tree} · {s.usage} · {SKILL_TIER_NAMES[s.tier]}
              </p>
              <p>
                {HOW_GAINED_NAMES[s.howGained]}, level {s.levelGained}
              </p>
              {s.text && <p>{s.text}</p>}
              {s.notes && <p className="notes">{s.notes}</p>}
              {/* SK-9: what replaced it in the list, accepted in one step, with Undo. */}
              {s.replacement && (
                <div className="note">
                  <p>{s.replacement.message}.</p>
                  <button
                    type="button"
                    disabled={remove.busy}
                    onClick={() =>
                      void remove.run(async () => {
                        const { message, undo } = await store.acceptReplacement(s.entryId);
                        offerUndo(message, undo, here);
                        await screen.refresh();
                      })
                    }
                  >
                    Accept the replacement
                  </button>
                </div>
              )}
              {/* Removing asks first, then offers Undo, like deleting any entry (SK-4, IN-15). */}
              {removing === s.entryId ? (
                <>
                  <p>
                    Remove <span className="name">{s.name}</span> for good?
                  </p>
                  <div className="actions">
                    <button
                      type="button"
                      className="danger"
                      disabled={remove.busy}
                      onClick={() =>
                        void remove.run(async () => {
                          const { undo } = await store.deleteEntry(s.entryId);
                          offerUndo(`${s.name} removed.`, undo, here);
                          // Closes this skill's question only, not one opened since.
                          setRemoving((open) => (open === s.entryId ? null : open));
                          await screen.refresh();
                        })
                      }
                    >
                      Remove for good
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={remove.busy}
                      onClick={() => setRemoving(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  className="secondary"
                  disabled={remove.busy}
                  onClick={() => setRemoving(s.entryId)}
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <RecordCheck character={character} missing={missingLevels} />
      <Picker
        services={services}
        character={character}
        version={skills.length}
        onAdded={() => void action.run(screen.refresh)}
      />
    </>
  );
}

/** SK-6: the levels where the chart gives a skill or spell but none has that Level gained. Information only. */
function RecordCheck({ character, missing }: { character: Character; missing: MissingSkillLevel[] }) {
  const what = character.className === "Mage" ? "a spell" : "a skill";
  return (
    <section className="card" aria-labelledby="record-title">
      <h2 id="record-title">Record check</h2>
      {missing.length === 0 ? (
        <p className="hint">Every level where the level chart gives {what} has one recorded.</p>
      ) : (
        <>
          <p className="hint">
            The level chart gives {what} at these levels, but no skill has that Level gained. Just a reminder: nothing
            is stopped.
          </p>
          <ul aria-label="Levels with no skill recorded">
            {missing.map((m) => (
              <li key={m.level}>{m.message}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Picker({
  services,
  character,
  version,
  onAdded,
}: {
  services: Services;
  character: Character;
  /** Changes when the character's skills do, so what's available is read again. */
  version: number;
  onAdded: () => void;
}) {
  const { store, ref } = services;
  const [allTrees, setAllTrees] = useState(false);
  const [query, setQuery] = useState("");
  const [picker, setPicker] = useState<SkillPicker | null>(null);
  const [chosen, setChosen] = useState<SkillOption | null>(null);
  // What adding a skill gave (SK-1, SK-3), shown under that skill, wherever the list now puts it.
  const [result, setResult] = useState<{ skillId: string; message: string } | null>(null);
  // Whether the first look-up has finished, loaded or not (SK-5's link waits for it).
  const [lookedUp, setLookedUp] = useState(false);
  const load = useAction();

  useEffect(() => {
    // Each look-up reads the character's entries (NF-5), so typing waits for a pause first.
    // Only the latest search is shown, however the replies arrive.
    let current = true;
    const timer = setTimeout(
      () =>
        void load
          .run(async () => {
            const found = await store.skillPicker(character.id, { allTrees, ...(query.trim() ? { query } : {}) });
            if (current) setPicker(found);
          })
          .then(() => {
            if (current) setLookedUp(true);
          }),
      query ? SEARCH_PAUSE_MS : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [allTrees, query, version]);

  const treeName = (tree: string) => ref.trees.find((t) => t.id === tree)?.name ?? tree;
  const options = (label: string, list: SkillOption[]) =>
    list.length > 0 && (
      <>
        <h3>{label}</h3>
        <ul className="link-list" aria-label={label}>
          {list.map((o) => (
            <li key={o.skillId}>
              <button
                type="button"
                className="option"
                aria-expanded={chosen?.skillId === o.skillId}
                onClick={() => {
                  setResult(null);
                  setChosen(o);
                }}
              >
                {o.name}
              </button>
              <span className="hint">
                {" "}
                {treeName(o.tree)}
                {o.taken > 0 && ` · taken ${o.taken === 1 ? "once" : `${o.taken} times`}`}
              </span>
              {/* SK-1: the form opens beside the skill chosen, and the result shows there. */}
              {chosen?.skillId === o.skillId && (
                <AddSkill
                  key={chosen.skillId}
                  services={services}
                  character={character}
                  skill={chosen}
                  onDone={(message) => {
                    setChosen(null);
                    setResult({ skillId: o.skillId, message });
                    onAdded();
                  }}
                />
              )}
              {result?.skillId === o.skillId && (
                <p className="notice" role="status" ref={bringIntoView}>
                  {result.message}
                </p>
              )}
            </li>
          ))}
        </ul>
      </>
    );

  return (
    <section className="card" aria-labelledby="add-skill-title">
      <h2 id="add-skill-title">Add a skill</h2>
      <label>
        Search skills
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={allTrees} onChange={(e) => setAllTrees(e.target.checked)} />
        Show every tree
      </label>
      <Feedback error={load.error} notice={null} />
      {picker && (
        <>
          {options("Available now", picker.available)}
          {options("Other skills", picker.others)}
          {picker.available.length === 0 && picker.others.length === 0 && <p className="hint">No skills match.</p>}
        </>
      )}
      {/* Shown once the list has loaded, so it doesn't move from under a finger as the list appears
          above it; or once the list has failed to load, when a report is most needed. */}
      {lookedUp && (
        <p>
          <a href={href("report/missing-skill")}>Not listed? Tell the maintainer</a>
        </p>
      )}
    </section>
  );
}

function AddSkill({
  services,
  character,
  skill,
  onDone,
}: {
  services: Services;
  character: Character;
  skill: SkillOption;
  onDone: (message: string) => void;
}) {
  const [howGained, setHowGained] = useState<HowGained>("level-up");
  const [level, setLevel] = useState(String(character.level));
  const [notes, setNotes] = useState("");
  const add = useAction();
  const form = useRef<HTMLFormElement>(null);
  const first = useRef<HTMLSelectElement>(null);
  // SK-1: the form opens on screen, with the cursor in its first field.
  useEffect(() => {
    bringIntoView(form.current);
    first.current?.focus({ preventScroll: true });
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void add.run(async () => {
      const { warnings } = await services.store.addSkill(character.id, {
        skillId: skill.skillId,
        howGained,
        levelGained: Number(level),
        ...(notes.trim() ? { notes } : {}),
      });
      onDone(
        warnings.length === 0
          ? `${skill.name} added.`
          : `${skill.name} added. DMs sometimes allow this, but note: ${warnings.map((w) => w.message).join(" ")}`,
      );
    });
  };

  return (
    <form ref={form} aria-label={`Add ${skill.name}`} onSubmit={submit}>
      <h3 className="name">{skill.name}</h3>
      <label>
        How gained
        <select ref={first} value={howGained} onChange={(e) => setHowGained(e.target.value as HowGained)}>
          {Object.entries(HOW_GAINED_NAMES).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <LevelInput label="Level gained" value={level} onChange={setLevel} max={levelCap(services.ref)} />
      <label>
        Notes
        <textarea maxLength={LIMITS.notes} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <Feedback error={add.error} notice={null} />
      <button type="submit" disabled={add.busy}>
        Add skill
      </button>
    </form>
  );
}
