// A small hash router: each screen has an address like #/sign-up or
// #/characters/{id}, so links, the back button and home-screen launches all
// work without a server, offline too.

import { useEffect, useState } from "react";
import { REPORT_KINDS, type ReportKind } from "../data/types";
import { ITEM_CATEGORIES, type ItemCategory } from "../rules/types";

/** Screens whose address is just their name, e.g. #/titles. */
const SIMPLE = ["sign-in", "sign-up", "privacy", "account", "characters", "titles"] as const;

export type Route =
  | { screen: (typeof SIMPLE)[number] | "new-character" }
  /** The sign-in screen once the account was deleted, which it says (AC-5). */
  | { screen: "sign-in"; accountDeleted: true }
  | { screen: "character" | "skills" | "history" | "equipment"; id: string }
  | { screen: "category"; id: string; category: ItemCategory }
  | { screen: "entry"; id: string; entryId: string }
  | { screen: "help"; page?: string }
  /** Search one character (SE-1), or all of them when there's no `id` (SE-2). */
  | { screen: "search"; id?: string }
  /**
   * The printable sheet and the JSON export (EX), with `id` as the character chosen; `importing`
   * (#/import) when it's opened for its import form (IM-1).
   */
  | { screen: "export"; id?: string; importing?: true }
  /** A report (SP-1); from the skill picker, naming the character and with the search as its subject (SK-5). */
  | { screen: "report"; kind?: ReportKind; characterId?: string; subject?: string };

/** The address of a screen: href("characters/abc") is "#/characters/abc". */
export const href = (path: string): string => `#/${path}`;

/** SK-5: the report form for a missing skill, naming the character and with what was searched for as its subject. */
export function missingSkillReport(characterId: string, search: string): string {
  const query = new URLSearchParams({ character: characterId });
  const subject = search.trim();
  if (subject) query.set("subject", subject);
  return href(`report/missing-skill?${query.toString()}`);
}

/**
 * A part of an address, decoded. One with a broken "%" escape, or that would
 * decode to a "/" (which would split an ID), is kept as written.
 */
function decodePart(part: string): string {
  try {
    const decoded = decodeURIComponent(part);
    return decoded.includes("/") ? part : decoded;
  } catch {
    return part;
  }
}

/** The screen an address names, or null for the start screen. */
export function parseRoute(hash: string): Route | null {
  const address = hash.replace(/^#\/?/, "");
  // Only a report's address takes a query (SK-5).
  const mark = address.indexOf("?");
  const path = mark < 0 ? address : address.slice(0, mark);
  const query = mark < 0 ? null : new URLSearchParams(address.slice(mark + 1));
  const parts = path.split("/").map(decodePart);
  const [first, second, third, fourth, ...rest] = parts;
  if (rest.length > 0) return null;
  if (query && first !== "report") return null;
  if (first === "characters" && second) return characterRoute(second, third, fourth);
  if (third !== undefined) return null;
  if (first === "help") return second ? { screen: "help", page: second } : { screen: "help" };
  if (first === "sign-in" && second === "account-deleted") return { screen: "sign-in", accountDeleted: true };
  if (first === "export") return second ? { screen: "export", id: second } : { screen: "export" };
  if (first === "import" && second === undefined) return { screen: "export", importing: true };
  if (first === "search" && second === undefined) return { screen: "search" };
  if (first === "report") {
    const characterId = query?.get("character");
    const subject = query?.get("subject");
    // Spread only when present: an optional route field is never set to undefined.
    const details = { ...(characterId && { characterId }), ...(subject && { subject }) };
    if (second === undefined) return { screen: "report", ...details };
    return (REPORT_KINDS as readonly string[]).includes(second)
      ? { screen: "report", kind: second as ReportKind, ...details }
      : null;
  }
  if (second === undefined && (SIMPLE as readonly string[]).includes(first ?? "")) {
    return { screen: first as (typeof SIMPLE)[number] };
  }
  return null;
}

/** #/characters/{id}, and a character's own screens under it. */
function characterRoute(id: string, part?: string, entryId?: string): Route | null {
  if (part === undefined) return id === "new" ? { screen: "new-character" } : { screen: "character", id };
  if (id === "new") return null;
  if (part === "entries") return entryId ? { screen: "entry", id, entryId } : null;
  if (entryId !== undefined) return null;
  if (part === "skills" || part === "history" || part === "search" || part === "equipment") {
    return { screen: part, id };
  }
  if ((ITEM_CATEGORIES as readonly string[]).includes(part)) {
    return { screen: "category", id, category: part as ItemCategory };
  }
  return null;
}

export function useRoute(): Route | null {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const update = () => {
      setRoute(parseRoute(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return route;
}

// TODO: `href` and `go` take any string; typed routes would catch a link to an address the
// router doesn't know.
export function go(path: string): void {
  window.location.hash = href(path);
}
