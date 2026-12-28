// Reports to the maintainer (SP-1): a kind, a subject and a message, optionally
// naming a character, at most REPORTS_PER_DAY a day. Written offline, a report is sent when
// signal returns (NF-3). The skill picker opens it as a missing skill (SK-5).

import { useEffect, useState, type FormEvent } from "react";
import { REPORT_KIND_NAMES, REPORT_KINDS, REPORTS_PER_DAY, type ReportKind } from "../../data/types";
import { LIMITS } from "../../data/validate";
import type { Character } from "../../rules/types";
import { PageTitle } from "../focus";
import type { Services } from "../services";
import { Feedback, useAction } from "../useAction";
import { Hinted, TextField } from "./common";

/** The start of \`text\`, at most \`max\` UTF-16 units, never ending in half of an emoji (NF-6 refuses one). */
function cutTo(text: string, max: number): string {
  const cut = text.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}

export function ReportForm({
  services,
  kind: chosen,
  characterId: about,
  subject: searched,
}: {
  services: Services;
  kind?: ReportKind | undefined;
  /** SK-5: the character the report came from, chosen to start with. */
  characterId?: string | undefined;
  /** SK-5: what was searched for, as the subject to start with. */
  subject?: string | undefined;
}) {
  const { store } = services;
  const [kind, setKind] = useState<ReportKind>(chosen ?? "bug");
  const [subject, setSubject] = useState(() => cutTo(searched ?? "", LIMITS.reportSubject));
  const [message, setMessage] = useState("");
  const [characterId, setCharacterId] = useState(about ?? "");
  const [characters, setCharacters] = useState<Character[]>([]);
  const send = useAction();

  useEffect(() => {
    // The characters to choose from; without them, a report can still be sent.
    void Promise.all([store.listCharacters("main"), store.listCharacters("retired")]).then(
      ([main, retired]) => {
        const all = [...main, ...retired];
        setCharacters(all);
        // A character that isn't the user's (any more) isn't named: the list shows None.
        setCharacterId((id) => (all.some((c) => c.id === id) ? id : ""));
      },
      () => setCharacterId(""),
    );
    // Read once when the form opens.
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send.run(async () => {
      const report = await store.sendReport({ kind, subject, message, ...(characterId ? { characterId } : {}) });
      setSubject("");
      setMessage("");
      return `Report ${report.number} sent. Thank you: the maintainer will look at it.`;
    });
  };

  return (
    <>
      <PageTitle parts={["Send a report"]} />
      <h1>Send a report</h1>
      <p className="hint">
        Tell the maintainer about a skill missing from the list or wrong in it, a bug, an idea, or a problem with your
        account. You can send up to {REPORTS_PER_DAY} a day. Without signal, it&apos;s sent when signal returns.
      </p>
      <form className="card" aria-label="Report" onSubmit={submit}>
        <label>
          Kind
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as ReportKind)}>
            {REPORT_KINDS.map((value) => (
              <option key={value} value={value}>
                {REPORT_KIND_NAMES[value]}
              </option>
            ))}
          </select>
        </label>
        <TextField
          label="Subject"
          name="subject"
          value={subject}
          onChange={setSubject}
          max={LIMITS.reportSubject}
          required
        />
        <Hinted label="Message" limit={{ max: LIMITS.reportMessage, value: message }}>
          {(field) => (
            <textarea name="message" required value={message} {...field} onChange={(e) => setMessage(e.target.value)} />
          )}
        </Hinted>
        <Hinted label="Character" hint="Optional: the character the report is about.">
          {(field) => (
            <select name="characterId" value={characterId} {...field} onChange={(e) => setCharacterId(e.target.value)}>
              <option value="">None</option>
              {characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </Hinted>
        {kind === "account-problem" && (
          <p className="hint">
            Account problems aren&apos;t posted anywhere: the maintainer is told only the report&apos;s number and ID,
            and reads it in the app&apos;s database.
          </p>
        )}
        <Feedback error={send.error} notice={send.notice} />
        <button type="submit" disabled={send.busy}>
          Send report
        </button>
      </form>
    </>
  );
}
