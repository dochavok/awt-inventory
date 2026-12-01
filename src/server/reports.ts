// Server side of reports to the maintainer (SP-2, SP-3), run by Cloud
// Functions. The issue tracker is a GitHub App installed only on the private
// reports repository; both it and the mailer are ports, faked in tests.

import { REPORT_KIND_NAMES, REPORTS_PER_DAY, type Report } from "../data/types";
import type { Clock } from "../platform/clock";
import { DAY_MS, utcDay } from "../platform/time";

export interface IssueTracker {
  /** The new issue's number, if GitHub's reply gave one. */
  createIssue(issue: { title: string; body: string; labels: string[] }): Promise<{ number?: number }>;
}

export interface Mailer {
  send(message: { to: string; subject: string; text: string }): Promise<void>;
}

export interface ReportDelivery {
  issues: IssueTracker;
  mailer: Mailer;
  maintainerEmail: string;
  /**
   * Where the maintainer is told of a failed delivery (the report number and the error) or a report
   * kept back by the day's limit (its number and ID): never the report's text.
   */
  log?: (line: string) => void;
}

/** An app version as the app writes it (SP-2): three whole numbers joined by dots. */
const APP_VERSION_FORM = /^\d+\.\d+\.\d+$/;

/**
 * The issue for a report (SP-2): only its kind, app version, report number and
 * ID, never the subject or message, so nothing the user typed reaches GitHub.
 * It points to the full report, as sent, in the database. The number can be
 * shared by another report; the ID can't (SP-1).
 */
function issueFor(report: Report): { title: string; body: string; labels: string[] } {
  const kindName = REPORT_KIND_NAMES[report.kind];
  return {
    title: `${kindName} report ${report.number}`,
    body: [
      `Kind: ${report.kind} (${kindName})`,
      `App version: ${APP_VERSION_FORM.test(report.appVersion) ? report.appVersion : "unknown"}`,
      `Report number: ${report.number}`,
      `Report ID: ${report.id}`,
      `The subject and message aren't copied here. The full report, as sent, is in the app's database under report number ${report.number}, ID ${report.id}.`,
    ].join("\n"),
    labels: [report.kind],
  };
}

/** Delivers one report: an issue, or for an account problem an email. Leaves it pending if delivery fails. */
export async function deliverReport(report: Report, delivery: ReportDelivery): Promise<Report> {
  if (report.delivery !== "pending") return report;
  try {
    if (report.kind === "account-problem") {
      // SP-3: only the report number and ID leave the database.
      await delivery.mailer.send({
        to: delivery.maintainerEmail,
        subject: `AWT Inventory: account problem report ${report.number}`,
        text: `A player sent an account problem report, number ${report.number}, ID ${report.id}. Read it in the database console.`,
      });
      return { ...report, delivery: "emailed" };
    }
    const issue = await delivery.issues.createIssue(issueFor(report));
    const created: Report = { ...report, delivery: "issue-created" };
    if (issue.number !== undefined) created.issueNumber = issue.number;
    return created;
  } catch (e) {
    // SP-2: GitHub (or the mail service) can't be reached; the report waits for the next try.
    // Our clients' errors give only the status, so the line holds nothing from the report.
    delivery.log?.(`Report ${report.number} not delivered yet: ${e instanceof Error ? e.message : String(e)}`);
    return report;
  }
}

/** Retries every pending report (SP-2: never lost). */
export async function deliverPending(reports: Report[], delivery: ReportDelivery): Promise<Report[]> {
  const out: Report[] = [];
  for (const report of reports) out.push(await deliverReport(report, delivery));
  return out;
}

// ---------------------------------------------------------------- the delivery queue

/** A report in the database: its sender and its ID. */
export interface ReportRef {
  uid: string;
  id: string;
}

/** SP-1: the reports the server has counted for a sender on one UTC day. */
export interface ReportCounter {
  day: string;
  ids: string[];
}

/** A report waiting for delivery. While leased, one run is delivering it and no other may. */
export interface QueueEntry {
  leaseUntil?: string;
  /** Counted against its sender's day (SP-1), so a later try doesn't count it again. */
  counted?: boolean;
}

/**
 * What the server keeps about reports: the reports themselves, a per-sender
 * daily counter and a queue of reports to deliver.
 * Cloud Firestore in functions/; a fake in tests. The `update*` methods apply
 * `change` atomically and store its result.
 */
export interface DeliveryStore {
  /** The report, or undefined once it's gone (its account was deleted). */
  report(ref: ReportRef): Promise<Report | undefined>;
  saveDelivery(ref: ReportRef, result: Pick<Report, "delivery" | "issueNumber">): Promise<void>;
  /** With `day`, the sender's counter for that UTC day (SP-1); without, their one counter, as before 0.10.7. */
  updateCounter(
    uid: string,
    change: (counter: ReportCounter | undefined) => ReportCounter,
    day?: string,
  ): Promise<ReportCounter>;
  /** `change` returns the new entry, or undefined to remove it; resolves to what `change` returned. */
  updateQueue(
    ref: ReportRef,
    change: (entry: QueueEntry | undefined) => QueueEntry | undefined,
  ): Promise<QueueEntry | undefined>;
  queued(): Promise<ReportRef[]>;
}

/** Everything the server needs to deliver reports. */
export interface ServerDelivery extends ReportDelivery {
  store: DeliveryStore;
  clock: Clock;
}

/** How long one run holds a report while delivering it. Another run may take it over after that. */
const LEASE_MS = 5 * 60_000;

/**
 * When a sender's counter for `day` can be removed (a TTL policy does it): once
 * the next day has started everywhere, so it's never needed again and keeps
 * nothing about the sender longer than that.
 */
export function counterExpiry(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 2 * 24 * 60 * 60_000);
}

/** How far ahead of the server a report may be dated and still count on its own day (SP-1). */
const AHEAD_MS = 5 * 60_000;

/**
 * SP-1: the UTC day a report counts on: the day it was written, or the day it arrived if it was
 * written more than a day before or is dated more than 5 minutes ahead. firestore.rules
 * (countedDay) checks a report's `day` the same way; this is for reports from before it had one,
 * and can go once none of those is left in the queue.
 */
export function reportDay(sentAt: string, arrived: Date): string {
  const written = Date.parse(sentAt);
  const age = arrived.getTime() - written;
  return utcDay(age <= DAY_MS && age >= -AHEAD_MS ? written : arrived);
}

/** The sender's counter for `day` with `id` counted, unless the day's limit is reached (SP-1). Counting twice changes nothing. */
function counted(counter: ReportCounter | undefined, id: string, day: string): ReportCounter {
  const ids = counter?.day === day ? counter.ids : [];
  if (ids.includes(id) || ids.length >= REPORTS_PER_DAY) return { day, ids };
  return { day, ids: [...ids, id] };
}

/**
 * A new report has reached the database (the server may be told more than
 * once). It's queued first, so that if anything after fails, the retry still
 * finds it (SP-2), then handled as any queued report.
 */
export async function receiveReport(ref: ReportRef, server: ServerDelivery): Promise<void> {
  await server.store.updateQueue(ref, (entry) => entry ?? {});
  await deliverQueued(ref, server);
}

/**
 * Handles one queued report, unless another run is: counts it against the UTC
 * day it counts on (SP-1: its `day`, which the rules checked; counting again
 * changes nothing), then delivers it. A report over the limit is kept, marked as
 * not sent. Its day is the report's own, so a retry after midnight reaches the
 * same decision. One that can't be delivered stays queued for the retry (SP-2).
 */
export async function deliverQueued(ref: ReportRef, server: ServerDelivery): Promise<void> {
  const { store, clock } = server;
  const now = clock.now();
  let mine = false;
  let alreadyCounted = false;
  await store.updateQueue(ref, (entry) => {
    // A transaction may run this more than once: only its last run counts.
    mine = entry !== undefined && !(entry.leaseUntil && entry.leaseUntil > now.toISOString());
    alreadyCounted = entry?.counted === true;
    return mine ? { ...entry, leaseUntil: new Date(now.getTime() + LEASE_MS).toISOString() } : entry;
  });
  if (!mine) return;
  const report = await store.report(ref);
  if (report?.delivery === "pending") {
    if (!alreadyCounted) {
      // Before 0.10.7 a report had no day: counted by when it was written, or arrived (this run).
      const day = report.day ?? reportDay(report.sentAt, now);
      const counter = await store.updateCounter(ref.uid, (c) => counted(c, ref.id, day), day);
      if (!counter.ids.includes(ref.id)) {
        // SP-1: only the number and ID, so a run of these can be seen without anything the user typed.
        // Logged before the report is marked, so it's never lost: if marking fails, the retry logs it
        // again, which the alert (at most once a day) makes harmless.
        server.log?.(
          `Report ${report.number} (ID ${report.id}) not sent: its sender reached the day's limit of ${REPORTS_PER_DAY}.`,
        );
        await store.saveDelivery(ref, { delivery: "not-sent" });
        await store.updateQueue(ref, () => undefined);
        return;
      }
      await store.updateQueue(ref, (entry) => entry && { ...entry, counted: true });
    }
    const done = await deliverReport(report, server);
    if (done.delivery === "pending") return;
    await store.saveDelivery(
      ref,
      done.issueNumber === undefined
        ? { delivery: done.delivery }
        : { delivery: done.delivery, issueNumber: done.issueNumber },
    );
  }
  await store.updateQueue(ref, () => undefined);
}

/** The regular retry (SP-2): tries every report still waiting. One that fails doesn't stop the rest. */
export async function retryQueued(server: ServerDelivery): Promise<void> {
  const failures: unknown[] = [];
  for (const ref of await server.store.queued()) {
    try {
      await deliverQueued(ref, server);
    } catch (e) {
      failures.push(e);
    }
  }
  if (failures.length > 0) throw new AggregateError(failures, `${failures.length} queued reports failed`);
}
