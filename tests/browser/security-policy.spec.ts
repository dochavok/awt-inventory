// Phone-sized browser tests (TF-13) for the app's security headers (NF-15,
// NF-16): the production build is served with the headers firebase.json gives
// the live site, with only the emulators' addresses added, and the main flows
// run under them without the browser blocking anything. Each test signs up its
// own made-up player.

import { readFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";
import { browserRule } from "../support/browser-rule";
import { addCharacter, signUp } from "../support/browser-account";

/** A policy's directives, each with its sources, sorted. */
function directives(policy: string): Record<string, string[]> {
  const found: Record<string, string[]> = {};
  for (const part of policy.split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    const key = name?.toLowerCase();
    if (key && !(key in found)) found[key] = sources.sort();
  }
  return found;
}

type Emulator = { host: string; port: number };

/** The headers firebase.json gives every page of the live site, and the emulators the test build uses instead. */
function liveSite(): { headers: Record<string, string>; auth: string; firestore: string } {
  const firebase = JSON.parse(readFileSync(new URL("../../firebase.json", import.meta.url), "utf8")) as {
    hosting: { headers: { source?: string; headers: { key: string; value: string }[] }[] };
    emulators: { auth: Emulator; firestore: Emulator };
  };
  const all = firebase.hosting.headers.find((r) => r.source === "**");
  expect(all, "firebase.json's headers for every page").toBeDefined();
  const address = ({ host, port }: Emulator) => `http://${host}:${port}`;
  return {
    headers: Object.fromEntries(all!.headers.map((h) => [h.key.toLowerCase(), h.value])),
    auth: address(firebase.emulators.auth),
    firestore: address(firebase.emulators.firestore),
  };
}

/** Taps a link or button once it's there, so a missing one fails as an assertion, never a timeout (TF-5). */
async function tap(target: Locator, what: string): Promise<void> {
  await expect(target, what).toBeVisible();
  await target.click();
}

/** Where the page sends what was blocked: to the test, or kept in the page until the test can be reached. */
type Reporting = { reportBlocked?: (what: string) => void; blockedEarly?: string[] };

/**
 * Starts recording what the browser blocks under the policy, from its reports in the
 * page and its console messages; the function returned gives everything recorded.
 * The service worker's own blocks aren't seen here: the offline tests (NF-3) fail if
 * it can't store the app.
 */
async function watchForBlocks(page: Page): Promise<() => Promise<string[]>> {
  const blocked: string[] = [];
  page.on("console", (message) => {
    if (/content security policy|refused to/i.test(message.text())) blocked.push(`console: ${message.text()}`);
  });
  // Each report goes straight to the test, so one made before a page reloads isn't lost.
  await page.exposeFunction("reportBlocked", (what: string) => blocked.push(what));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      const w = window as Reporting;
      const what = `${e.effectiveDirective}: ${e.blockedURI || "inline"}`;
      if (w.reportBlocked) w.reportBlocked(what);
      else (w.blockedEarly ??= []).push(what);
    });
  });
  return async () => {
    // A round trip to the page first, so reports already on their way arrive before the list is read.
    const early = await page.evaluate(
      () => new Promise<string[]>((done) => setTimeout(() => done((window as Reporting).blockedEarly ?? []), 0)),
    );
    return [...blocked, ...early];
  };
}

browserRule(
  { req: ["NF-15", "NF-16", "TF-13"], m: "M4" },
  "the test build is served with the live site's security headers, adding only the emulators",
  async ({ page }) => {
    const response = await page.request.get("/");
    expect(response.ok(), "the app's page").toBe(true);
    const sent = response.headers();
    const live = liveSite();
    const policy = directives(sent["content-security-policy"] ?? "");
    const livePolicy = directives(live.headers["content-security-policy"] ?? "");
    expect(Object.keys(livePolicy).length, "the live site's policy directives").toBeGreaterThan(1);
    expect(Object.keys(policy).sort(), "the test build's policy directives").toEqual(Object.keys(livePolicy).sort());
    const added: Record<string, string[]> = { "connect-src": [live.auth, live.firestore], "frame-src": [live.auth] };
    for (const [name, sources] of Object.entries(livePolicy)) {
      expect(policy[name], `the test build's ${name}`).toEqual([...sources, ...(added[name] ?? [])].sort());
    }
    for (const header of ["permissions-policy", "x-frame-options", "x-content-type-options", "referrer-policy"]) {
      expect(sent[header], `the test build's ${header}`).toBe(live.headers[header]);
    }
  },
);

browserRule(
  { req: ["NF-16", "TF-13"], m: "M4" },
  "signing up, adding a character, help and the printable sheet work without the browser blocking anything",
  async ({ page }) => {
    const blocked = await watchForBlocks(page);
    await signUp(page);
    // On phones, Firebase Auth loads Google sign-in's script from Google as the app starts, so this
    // test needs the internet to reach apis.google.com. Its hidden page needs the live sign-in
    // domain, so against the emulators it isn't opened.
    await expect
      .poll(
        () =>
          page.evaluate(
            () => typeof (window as { gapi?: { iframes?: { getContext?: unknown } } }).gapi?.iframes?.getContext,
          ),
        { message: "Google sign-in's script, loaded from Google", timeout: 15_000 },
      )
      .toBe("function");
    expect(
      await page.evaluate(() => navigator.serviceWorker.ready.then((r) => r.active !== null)),
      "the service worker, running",
    ).toBe(true);

    const id = await addCharacter(page, { name: "Wren", className: "Rogue", level: 3 });
    await page.goto("/#/help/characters-and-titles");
    await expect(page.getByRole("heading", { level: 1 }), "the help page").toHaveText(/characters and titles/i);

    await page.goto(`/#/characters/${id}`);
    await tap(page.getByRole("link", { name: "Print or export" }), "the print or export link on Wren's page");
    const form = page.getByRole("form", { name: "Printable sheet" });
    await tap(form.getByRole("button", { name: "Create PDF" }), "the button to create the PDF");
    await expect(form.getByRole("link", { name: /^Save .*\.pdf$/ }), "the link to save the PDF").toBeVisible({
      timeout: 15_000,
    });

    expect(await blocked(), "what the browser blocked").toEqual([]);
  },
);
