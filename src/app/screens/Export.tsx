// Print or export (section 10.2): the printable sheet as a PDF, for one
// character or every one that isn't retired (EX-1), saved to the phone's files
// (EX-2) and dated on every page (EX-3); and one JSON file with everything in
// the account (EX-4). Both are made on the phone, so they work without signal
// (NF-3). And importing a JSON file (IM-1), shown before it's stored, which
// needs signal.
//
// Making a file and saving it are two taps: the Save link is a real link the
// user taps, which phones save reliably, where a download started after the
// file is made might be blocked.

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ValidationError } from "../../errors";
import { checkImportSize } from "../../data/import";
import type { ImportPreview, PrintOptions } from "../../data/types";
import { fileName } from "../../data/sheet";
import { importSchema, importSkillNames, importTemplate } from "../../rules/import";
import type { Character, ReferenceData } from "../../rules/types";
import { focusOn, PageTitle } from "../focus";
import { href } from "../router";
import type { Services } from "../services";
import { Feedback, useAction } from "../useAction";
import { BackTo, CharacterNotFound, Hinted, Loading, useScreenData } from "./common";

/** A file made on the phone, ready to save. */
interface Made {
  name: string;
  url: string;
}

/**
 * Keeps a made file's address while it's offered, and lets it go when replaced or left. A file
 * finished after the screen was left is never given an address, so it can't be kept by mistake.
 */
function useMadeFile() {
  const [made, setMade] = useState<Made | null>(null);
  const open = useRef(true);
  const clear = useCallback(() => setMade(null), []);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  useEffect(
    () => () => {
      if (made) URL.revokeObjectURL(made.url);
    },
    [made],
  );
  return {
    made,
    offer: (name: string, blob: Blob) => {
      if (open.current) setMade({ name, url: URL.createObjectURL(blob) });
    },
    clear,
  };
}

function SaveLink({ made }: { made: Made | null }) {
  if (!made) return null;
  return (
    <p className="save">
      <a className="button" href={made.url} download={made.name}>
        Save <span className="name">{made.name}</span>
      </a>
    </p>
  );
}

/** `importing`: opened for its import form (IM-1), which then takes focus. */
export function Export({
  services,
  id,
  importing,
}: {
  services: Services;
  id?: string | undefined;
  importing: boolean;
}) {
  const { store } = services;
  // The main characters, then the retired ones.
  const screen = useScreenData(async () =>
    (await Promise.all([store.listCharacters("main"), store.listCharacters("retired")])).flat(),
  );
  if (!screen.data) return <Loading error={screen.error} />;
  // An address naming a character that isn't there (deleted on another phone, or a wrong
  // link) says so, rather than quietly offering every character instead.
  if (id !== undefined && !screen.data.some((c) => c.id === id)) return <CharacterNotFound />;
  const character = screen.data.find((c) => c.id === id);
  return (
    <>
      {/* EX-1: opened from a character's page, a way back to it, as its other screens have. */}
      {character && <BackTo character={character} />}
      <PageTitle parts={["Print or export", character?.name]} />
      <h1>Print or export</h1>
      <PrintableSheet services={services} characters={screen.data} chosen={id} />
      <JsonExport services={services} />
      <ImportFile services={services} focused={importing} />
    </>
  );
}

function PrintableSheet({
  services,
  characters,
  chosen,
}: {
  services: Services;
  characters: Character[];
  chosen: string | undefined;
}) {
  const { store, ref, settings } = services;
  // The character named in the address is chosen; otherwise all of them.
  const [which, setWhich] = useState(chosen ?? "all");
  const [paper, setPaper] = useState<PrintOptions["paper"]>("letter");
  const [skillText, setSkillText] = useState(false);
  const file = useMadeFile();
  const make = useAction();
  // Changing what's asked for takes away a file made for something else. While one is being
  // made, the choices are locked, so the file offered is always for what the form shows.
  const { clear } = file;
  useEffect(() => clear(), [clear, which, paper, skillText]);
  // The sheet has card text only while it's turned on (SK-2) and the skill list has it.
  const textAvailable = settings.showSkillText && ref.skills.some((s) => s.text !== undefined);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void make.run(async () => {
      const pdf = await store.printablePdf({
        characterIds: which === "all" ? "all" : [which],
        includeSkillText: skillText,
        paper,
      });
      file.offer(pdf.fileName, new Blob([pdf.bytes as BlobPart], { type: pdf.mimeType }));
    });
  };

  return (
    <form className="card" aria-labelledby="sheet-title" onSubmit={submit}>
      <h2 id="sheet-title">Printable sheet</h2>
      <label>
        Characters
        <select value={which} disabled={make.busy} onChange={(e) => setWhich(e.target.value)}>
          <option value="all">All characters (not retired)</option>
          {characters.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.retired && " (retired)"}
            </option>
          ))}
        </select>
      </label>
      <label>
        Paper
        <select value={paper} disabled={make.busy} onChange={(e) => setPaper(e.target.value as PrintOptions["paper"])}>
          <option value="letter">Letter</option>
          <option value="a4">A4</option>
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={skillText}
          disabled={make.busy || !textAvailable}
          onChange={(e) => setSkillText(e.target.checked)}
        />
        Include skill text
      </label>
      {!textAvailable && <p className="hint">There's no card text to include, so the sheet shows skill names only.</p>}
      <Feedback error={make.error} notice={null} />
      <button type="submit" disabled={make.busy}>
        Create PDF
      </button>
      <SaveLink made={file.made} />
    </form>
  );
}

function JsonExport({ services }: { services: Services }) {
  const file = useMadeFile();
  const make = useAction();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void make.run(async () => {
      const data = await services.store.exportJson();
      file.offer(
        `${fileName("AWT inventory", data.exportedAt)}.json`,
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
    });
  };

  return (
    <form className="card" aria-labelledby="json-title" onSubmit={submit}>
      <h2 id="json-title">JSON export</h2>
      <p>
        One file with everything in your account, a backup: characters, entries, titles and history. Keep a copy, or
        load it into a spreadsheet. The guide&apos;s <a href={href("help/search-and-export")}>Search and export</a> page
        describes the format.
      </p>
      <Feedback error={make.error} notice={null} />
      <button type="submit" disabled={make.busy}>
        Create JSON file
      </button>
      <SaveLink made={file.made} />
    </form>
  );
}

type Helper = Made & { label: string };

/** The files offered for filling in, made from the reference data once for each set of it. */
const helperTexts = new WeakMap<ReferenceData, { label: string; name: string; text: string }[]>();

function helperFiles(ref: ReferenceData) {
  let files = helperTexts.get(ref);
  if (!files) {
    const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
    files = [
      { label: "Save the template", name: "AWT inventory template.json", text: importTemplate(ref) },
      {
        label: "Save the JSON Schema",
        name: "AWT inventory schema.json",
        // Stamped, so a saved copy says which app made it, and when (IM-1).
        text: json(importSchema(ref, { appVersion: __APP_VERSION__, day: new Date().toISOString().slice(0, 10) })),
      },
      { label: "Save the skill list", name: "AWT inventory skills.json", text: json(importSkillNames(ref)) },
    ];
    helperTexts.set(ref, files);
  }
  return files;
}

/** The files offered for filling in, each given an address while the screen is open. */
function useImportHelpers(ref: ReferenceData): Helper[] {
  const [made, setMade] = useState<Helper[]>([]);
  useEffect(() => {
    const helpers = helperFiles(ref).map(({ label, name, text }) => ({
      label,
      name,
      url: URL.createObjectURL(new Blob([text], { type: "application/json" })),
    }));
    setMade(helpers);
    return () => helpers.forEach((m) => URL.revokeObjectURL(m.url));
  }, [ref]);
  return made;
}

/** IM-1: a file to import, checked and shown before anything is stored; storing it needs signal. */
function ImportFile({ services, focused }: { services: Services; focused: boolean }) {
  const { store, ref } = services;
  // IM-1: opened from an "Import from a file" link, the form comes into view with focus.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focused) focusOn(heading.current);
  }, [focused]);
  const helpers = useImportHelpers(ref);
  const [chosen, setChosen] = useState<{ name: string; text: string; preview: ImportPreview } | null>(null);
  const [offline, setOffline] = useState(false);
  // One action for choosing and importing, so a new choice clears what the last one said.
  const action = useAction();

  const choose = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    // Cleared, so choosing the same file again, once it's fixed, is noticed.
    e.target.value = "";
    setChosen(null);
    setOffline(false);
    if (!picked) return;
    void action.run(async () => {
      // Importing writes to the account at once, so it waits for signal (NF-3).
      if (!navigator.onLine) {
        setOffline(true);
        return;
      }
      checkImportSize(picked.size);
      const text = await picked.text();
      setChosen({ name: picked.name, text, preview: await store.previewImport(text) });
    });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!chosen) return;
    if (!navigator.onLine) {
      setOffline(true);
      return;
    }
    void action.run(async () => {
      try {
        const done = await store.importFile(chosen.text);
        setChosen(null);
        return importedNotice(done);
      } catch (error) {
        // The account changed since the preview: show the file's problems now.
        if (error instanceof ValidationError && error.field === "file") {
          // The preview as it is now; if it can't be read again, it's taken away, as it no longer holds.
          const again = await store.previewImport(chosen.text).catch(() => undefined);
          setChosen(again ? { ...chosen, preview: again } : null);
        }
        throw error;
      }
    });
  };

  const preview = chosen?.preview;
  const problems = preview?.problems ?? [];
  const ready = preview !== undefined && problems.length === 0;
  const nothing =
    ready &&
    preview.titles.length === 0 &&
    preview.characters.every((c) => !c.isNew && c.added.length + c.changes.length + c.manualGrants.length === 0);
  return (
    <form className="card" aria-labelledby="import-title" onSubmit={submit}>
      <h2 id="import-title" ref={heading}>
        Import
      </h2>
      <p>
        Add characters, entries, manual bonuses and titles from a JSON file: a JSON export, or a file filled in from the
        template, by hand or with an AI assistant. Nothing in your account is removed. The guide&apos;s{" "}
        <a href={href("help/importing")}>Importing</a> page describes the format.
      </p>
      <p className="save">
        {helpers.map((m) => (
          <a key={m.name} className="button" href={m.url} download={m.name}>
            {m.label}
          </a>
        ))}
      </p>
      {/* NF-9: the app's own button and text, which wrap at any text size, over the browser's field. */}
      <Hinted label="File to import" hint={chosen?.name ?? "No file chosen"}>
        {(field) => (
          <span className="file-pick">
            <input
              type="file"
              name="file"
              accept="application/json,.json"
              disabled={action.busy}
              {...field}
              onChange={choose}
            />
            <span aria-hidden="true">Choose a file</span>
          </span>
        )}
      </Hinted>
      {offline && (
        <p className="error" role="alert">
          Importing needs signal: try again once you&apos;re connected.
        </p>
      )}
      <Feedback error={action.error} notice={action.notice} />
      {problems.length > 0 && (
        <>
          <p>Nothing was imported. Fix these in the file, then choose it again:</p>
          <ul aria-label="Problems in the file">
            {problems.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </>
      )}
      {nothing && (
        <p className="notice">Everything in the file is already in your account, so there&apos;s nothing to import.</p>
      )}
      {ready && !nothing && (
        <>
          <ul aria-label="What the import will do">
            {preview.characters.map((c) => (
              <li key={c.name}>
                <strong>{c.name}</strong> {c.isNew ? "(new character)" : "(already in your account)"}
                <ul>
                  {c.added.map((a, i) => (
                    <li key={`a${i}`}>
                      Adds {a.name}
                      {a.quantity > 1 && ` × ${a.quantity}`}
                      {a.notes.map((n, j) => (
                        <span key={j} className="hint">
                          {" "}
                          · {n}
                        </span>
                      ))}
                    </li>
                  ))}
                  {c.changes.map((change, i) => (
                    <li key={`c${i}`}>{change}</li>
                  ))}
                  {c.manualGrants.map((reason, i) => (
                    <li key={`g${i}`}>Adds the manual bonus {reason}</li>
                  ))}
                </ul>
              </li>
            ))}
            {preview.titles.map((t, i) => (
              <li key={`t${i}`}>
                Adds the title {t.name}
                {t.character ? `, for ${t.character}` : ", for every character"}
              </li>
            ))}
          </ul>
          <button type="submit" disabled={action.busy}>
            Import
          </button>
        </>
      )}
    </form>
  );
}

/** What the result says once a file is imported. */
function importedNotice(done: ImportPreview): string {
  const made = done.characters.filter((c) => c.isNew).length;
  const titles = done.titles.length;
  const parts = [
    `${done.characters.length} ${done.characters.length === 1 ? "character" : "characters"} (${made} new)`,
    ...(titles > 0 ? [`${titles} ${titles === 1 ? "title" : "titles"}`] : []),
  ];
  return `Imported ${parts.join(" and ")}.`;
}
