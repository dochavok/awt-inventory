// Skills (section 6): a character's skills as the list describes them (SK-2),
// removing one (SK-4), accepting what replaced one in the list (SK-9), and the
// picker: available skills first (SK-1a), every tree on request, search by name
// (SK-1), warnings that don't block (SK-3), and the link to report a skill that
// isn't listed (SK-5); and the record check (SK-6).

import { useEffect, useRef, useState, type FormEvent } from "react";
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
import { reportError } from "../error-service";
import { bringIntoView, focusOn, InPlace, onEscape, PageTitle, usePanels } from "../focus";
import { missingSkillReport } from "../router";
import type { Services } from "../services";
import { latestOnly, pickerKey } from "../skill-picker";
import { UndoBar, undoFor } from "../undo";
import { Feedback, useAction, useLookUp } from "../useAction";
import { BackTo, CharacterNotFound, LevelInput, Loading, NotesField, useScreenData } from "./common";

/** How long the search waits after the last key before looking the skills up. */
const SEARCH_PAUSE_MS = 300;

export function Skills({ services, id }: { services: Services; id: string }) {
  const { store } = services;
  const screen = useScreenData(async () => {
    const [character, skills] = await Promise.all([store.character(id), store.skills(id)]);
    // SK-6 needs only the character and its skills' levels, both read already (NF-5).
    const levels = skills.map((s) => s.levelGained);
    return { character, skills, missingLevels: missingSkillLevels(character, levels, services.ref) };
  });
  // The skill whose removal is being asked about.
  const removing = usePanels<string>();
  const action = useAction();
  // A removal has its own action, so what it says shows apart from adding's.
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
      <PageTitle parts={["Skills", character.name]} />
      <h1>Skills</h1>
      <UndoBar at={here} onUndone={reload} />
      <Feedback error={action.error} notice={action.notice} />
      {/* Remove and Accept say what they did in the Undo bar; only when no Undo could be offered, here. */}
      <Feedback error={remove.error} notice={remove.notice} />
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
                    aria-label={`Accept the replacement for ${s.name}`}
                    disabled={remove.busy}
                    onClick={() =>
                      void remove.run(async () => {
                        const offerUndo = undoFor(here);
                        const accepted = await store.acceptReplacement(s.entryId);
                        const offered = offerUndo(accepted.message, accepted);
                        await screen.refresh();
                        // With no Undo to offer, the message shows alone.
                        if (!offered) return accepted.message;
                      })
                    }
                  >
                    Accept the replacement
                  </button>
                </div>
              )}
              {/* Removing asks first, then offers Undo, like deleting any entry (SK-4, IN-15). */}
              {removing.open === s.entryId ? (
                <InPlace onCancel={removing.cancel} busy={remove.busy}>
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
                          const offerUndo = undoFor(here);
                          const message = `${s.name} removed.`;
                          const offered = offerUndo(message, await store.deleteEntry(s.entryId));
                          // Closes this skill's question only, not one opened since.
                          removing.close(s.entryId);
                          await screen.refresh();
                          // With no Undo to offer, the message shows alone.
                          if (!offered) return message;
                        })
                      }
                    >
                      Remove for good
                    </button>
                    <button type="button" className="secondary" disabled={remove.busy} onClick={removing.cancel}>
                      Cancel
                    </button>
                  </div>
                </InPlace>
              ) : (
                <button
                  type="button"
                  className="secondary"
                  aria-label={`Remove ${s.name}`}
                  disabled={remove.busy}
                  {...removing.opener(s.entryId)}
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
        version={pickerKey(character, skills)}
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
  /** Changes with the character's level, class or skills held, so what's available is read again (pickerKey). */
  version: string;
  onAdded: () => void;
}) {
  const { store, ref } = services;
  const [allTrees, setAllTrees] = useState(false);
  const [query, setQuery] = useState("");
  const [picker, setPicker] = useState<SkillPicker | null>(null);
  // The open form (SK-1). Kept here, not in the form, so it keeps what was typed when a change to
  // the skills moves its skill to the other list.
  const [draft, setDraft] = useState<Draft | null>(null);
  // Counts the look-ups as they start; `read` is the one the lists shown came from.
  const reads = useRef(0);
  const [read, setRead] = useState(0);
  // What adding a skill gave (SK-1, SK-3), shown under that skill.
  const [result, setResult] = useState<Result | null>(null);
  // Whether the first look-up has finished, loaded or not (SK-5's link waits for it).
  const [lookedUp, setLookedUp] = useState(false);
  const load = useLookUp();
  // Adding is the picker's, not the form's, so its failure shows on a form moved meanwhile; while
  // it (or another change on the screen) runs, the picker waits, so the form stays the one it's about.
  const add = useAction();
  // The skill last added to, whose form a failure shows on.
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const firstField = useRef<HTMLSelectElement>(null);
  const shown = useRef<HTMLDivElement>(null);
  // Each skill's button, by skill, so a form closed with Escape gives focus back to it.
  const optionButtons = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    // Each look-up reads the character's entries (NF-5), so typing waits for a pause first.
    // Only the latest search is shown, however the replies arrive, and only its failure.
    let current = true;
    const timer = setTimeout(
      () =>
        void load
          .run(async () => {
            const started = ++reads.current;
            const found = await latestOnly(
              () => store.skillPicker(character.id, { allTrees, ...(query.trim() ? { query } : {}) }),
              () => current,
              reportError,
            );
            if (found) {
              setPicker(found);
              setRead(started);
              // A form stays open while its skill is listed; one the new lists leave out closes.
              setDraft((open) =>
                open && [...found.available, ...found.others].some((o) => o.skillId === open.skillId) ? open : null,
              );
            }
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

  // SK-1: a form opens on screen, with the cursor in its first field; as it opens only, not again
  // when its skill moves to the other list.
  useEffect(() => {
    bringIntoView(form.current);
    firstField.current?.focus({ preventScroll: true });
  }, [draft?.skillId]);

  // SK-1: the result shows on screen as it's given, and again once a look-up started after the add
  // shows the new skill, which can move it to the other list or push it down with the skill's card
  // added above. The next look-up after that (another change) ends it, so it never comes back stale.
  useEffect(() => {
    if (!result) return;
    if (result.settledAt === undefined) {
      bringIntoView(shown.current);
      if (read > result.after) setResult({ ...result, settledAt: read });
    } else if (read > result.settledAt) setResult(null);
  }, [result, read]);

  const choose = (o: SkillOption) => {
    setResult(null);
    if (draft?.skillId === o.skillId) return;
    // A new form starts clean, without an earlier add's failure.
    setAddingTo(null);
    setDraft({ skillId: o.skillId, howGained: "level-up", level: String(character.level), notes: "" });
  };
  // Changing the search or the trees ends the result.
  const lookFor = (change: () => void) => {
    setResult(null);
    change();
  };
  const edit = (fields: Partial<Draft>) => setDraft((open) => open && { ...open, ...fields });

  const submit = (o: SkillOption, d: Draft) => (e: FormEvent) => {
    e.preventDefault();
    setAddingTo(o.skillId);
    void add.run(async () => {
      const { warnings } = await store.addSkill(character.id, {
        skillId: o.skillId,
        howGained: d.howGained,
        levelGained: Number(d.level),
        ...(d.notes.trim() ? { notes: d.notes } : {}),
      });
      // Closes this skill's form only, not one opened since.
      setDraft((open) => (open?.skillId === o.skillId ? null : open));
      setResult({
        skillId: o.skillId,
        after: reads.current,
        message:
          warnings.length === 0
            ? `${o.name} added.`
            : `${o.name} added. DMs sometimes allow this, but note: ${warnings.map((w) => w.message).join(" ")}`,
      });
      onAdded();
    });
  };

  // SK-1: the form, beside the skill chosen.
  // NF-9: Escape closes the form, and focus goes back to the skill that opened it. The form isn't an
  // InPlace: it stays open as its skill moves to the other list, without taking focus again.
  const closeForm = (skillId: string) => {
    if (add.busy) return;
    focusOn(optionButtons.current.get(skillId) ?? null);
    setDraft(null);
  };

  const addForm = (o: SkillOption, d: Draft) => (
    <form
      ref={form}
      aria-label={`Add ${o.name}`}
      onSubmit={submit(o, d)}
      onKeyDown={onEscape(() => closeForm(o.skillId))}
    >
      <h3 className="name">{o.name}</h3>
      <label>
        How gained
        <select
          ref={firstField}
          name="howGained"
          value={d.howGained}
          onChange={(e) => {
            const howGained = e.target.value as HowGained;
            // SK-1: a starting skill is gained at level 1; the level can still be changed after.
            edit(howGained === "starting" ? { howGained, level: "1" } : { howGained });
          }}
        >
          {Object.entries(HOW_GAINED_NAMES).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <LevelInput
        label="Level gained"
        name="levelGained"
        value={d.level}
        onChange={(level) => edit({ level })}
        max={levelCap(services.ref)}
      />
      <NotesField value={d.notes} onChange={(notes) => edit({ notes })} />
      <Feedback error={addingTo === o.skillId ? add.error : null} notice={null} />
      <button type="submit" disabled={add.busy}>
        Add skill
      </button>
    </form>
  );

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
                ref={(button) => {
                  if (button) optionButtons.current.set(o.skillId, button);
                }}
                aria-expanded={draft?.skillId === o.skillId}
                disabled={add.busy}
                onClick={() => choose(o)}
              >
                {o.name}
              </button>
              <span className="hint">
                {" "}
                {treeName(o.tree)}
                {o.taken > 0 && ` · taken ${o.taken === 1 ? "once" : `${o.taken} times`}`}
              </span>
              {draft?.skillId === o.skillId && addForm(o, draft)}
              {result?.skillId === o.skillId && (
                <div ref={shown}>
                  <Feedback error={null} notice={result.message} />
                </div>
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
        <input
          type="search"
          value={query}
          disabled={add.busy}
          onChange={(e) => lookFor(() => setQuery(e.target.value))}
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={allTrees}
          disabled={add.busy}
          onChange={(e) => lookFor(() => setAllTrees(e.target.checked))}
        />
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
        <p className="link-alone">
          {/* SK-5: the report names this character, and what was searched for is its subject. */}
          <a href={missingSkillReport(character.id, query)}>Not listed? Tell the maintainer</a>
        </p>
      )}
    </section>
  );
}

/** What adding a skill gave (SK-1, SK-3). */
interface Result {
  skillId: string;
  message: string;
  /** The last look-up started before it was given. */
  after: number;
  /** The look-up that showed it with the new skill, once one has. */
  settledAt?: number;
}

/** What's been typed in the open form (SK-1). */
interface Draft {
  skillId: string;
  howGained: HowGained;
  level: string;
  notes: string;
}
