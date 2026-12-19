// The user guide inside the app (DOC-1): every page from docs/, with when it
// was last updated and reviewed (DOC-6). Stored on the phone with the app, so
// it opens without signal.

import pages from "virtual:help-pages";
import { PageTitle } from "../focus";
import type { Route } from "../router";
import { href } from "../router";

/** The guide's pages in reading order; any page not listed comes after, by title. */
const ORDER = [
  "getting-started",
  "characters-and-titles",
  "inventory",
  "skills",
  "equipping-and-totals",
  "permissions-and-rarity",
  "history",
  "search-and-export",
  "troubleshooting",
  "glossary",
  "terms-of-use",
  "privacy",
];

const rank = (slug: string) => (ORDER.includes(slug) ? ORDER.indexOf(slug) : ORDER.length);
const ordered = [...pages].sort((a, b) => rank(a.slug) - rank(b.slug) || a.title.localeCompare(b.title));

export const helpPage = (slug: string) => pages.find((p) => p.slug === slug);

/**
 * The help page for the screen showing (DOC-1). Signed out, every screen but
 * Help and Privacy is the sign-in or sign-up screen, whose page is Getting
 * started; signed in, any address without a screen of its own shows the
 * characters, as App does.
 */
export function helpFor(route: Route | null, signedIn: boolean): string {
  const screen = route?.screen ?? "characters";
  if (!signedIn && screen !== "privacy" && screen !== "help") return "help/getting-started";
  // Every screen is listed, so a new one must say. Signed in, the sign-in addresses show the characters.
  switch (screen) {
    case "privacy":
      return "help/privacy";
    case "help":
      return "help";
    case "account":
      return "help/getting-started";
    case "category":
    case "entry":
      return "help/inventory";
    case "skills":
      return "help/skills";
    case "history":
      return "help/history";
    case "equipment":
      return "help/equipping-and-totals";
    case "report":
      return "help/troubleshooting";
    case "search":
    case "export":
      return "help/search-and-export";
    case "characters":
    case "new-character":
    case "character":
    case "titles":
    case "sign-in":
    case "sign-up":
      return "help/characters-and-titles";
  }
}

/** A page's body, from docs/ (our own Markdown, built into the app). */
export function DocBody({ html }: { html: string }) {
  return <div className="doc" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function Help({ page }: { page?: string | undefined }) {
  if (page === undefined) {
    return (
      <>
        <PageTitle parts={["Help"]} />
        <h1>Help</h1>
        <ul className="link-list">
          {ordered.map((p) => (
            <li key={p.slug}>
              <a href={href(`help/${p.slug}`)}>{p.title}</a>
            </li>
          ))}
        </ul>
      </>
    );
  }
  const found = helpPage(page);
  if (!found) {
    return (
      <>
        <PageTitle parts={["Page not found", "Help"]} />
        <h1>Page not found</h1>
        <p>
          There&apos;s no help page here. <a href={href("help")}>See every page</a>.
        </p>
      </>
    );
  }
  return (
    <article>
      <PageTitle parts={[found.title, "Help"]} />
      <h1>{found.title}</h1>
      <p className="hint">
        {found.updated && <>Updated {found.updated}</>}
        {found.updated && found.reviewed && " · "}
        {found.reviewed && <>Reviewed {found.reviewed}</>}
      </p>
      <DocBody html={found.html} />
      <p className="link-alone">
        <a href={href("help")}>Every page of the guide</a>
      </p>
    </article>
  );
}
