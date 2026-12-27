// Phone-sized browser tests (TF-13) for the signed-in screens: they fit a phone
// (NF-1), each has a help link to its page (DOC-1) with its dates (DOC-6), the
// privacy note opens from the account page (PV-4), working offline across a
// reload and the offline bar (NF-3), how fast a character's page opens on
// slow signal and that the app opens, and email sign-in works, while Google's
// sign-in service doesn't answer (NF-4), that every select is named by its label alone for
// the screen reader, that colours meet WCAG AA contrast in light and dark mode, and each
// screen's page title, where focus goes as screens and panels change and when a field is
// refused, that what can be tapped is big enough to tap, and that nothing is cut off at
// twice the text size (NF-9), and the character count near a text field's limit (NF-6).
// Each test signs up its own made-up player.

import { existsSync, readFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";
import { browserRule } from "../support/browser-rule";
import { addCharacter, expectSignedIn, secondPhone, signIn, signUp } from "../support/browser-account";
import { cutOff } from "../support/browser-fit";

/** The connection bar (NF-3). */
const connection = (page: Page) => page.getByRole("status", { name: "Connection" });

/** A name as long as names may be (100 characters), with no spaces to break it. */
const LONG_NAME = "Aldric".padEnd(100, "thewanderer");

browserRule(
  { req: ["NF-1"], m: "M3" },
  "every signed-in screen fits a phone held upright, with nothing cut off and no sideways scrolling",
  async ({ page }) => {
    await signUp(page);
    expect(LONG_NAME.length, "the long name's length").toBe(100);
    const id = await addCharacter(page, { name: LONG_NAME, className: "Warrior", level: 26, notes: LONG_NAME });
    const screens: [string, string, RegExp][] = [
      ["the characters screen", "/#/characters", /your characters/i],
      ["the new character form", "/#/characters/new", /new character/i],
      ["a character's page", `/#/characters/${id}`, new RegExp(LONG_NAME)],
      ["the titles screen", "/#/titles", /^titles$/i],
      ["the account page", "/#/account", /your account/i],
      ["a help page", "/#/help/characters-and-titles", /characters and titles/i],
      ["the importing help, with its code blocks", "/#/help/importing", /importing/i],
    ];
    for (const [what, address, heading] of screens) {
      await page.goto(address);
      await expect(page.getByRole("heading", { level: 1, name: heading }), `the heading on ${what}`).toBeVisible();
      expect(await cutOff(page), `what's cut off on ${what}`).toEqual([]);
    }
  },
);

browserRule({ req: ["DOC-1"], m: "M3" }, "each main screen has a help link to its own help page", async ({ page }) => {
  await signUp(page);
  const id = await addCharacter(page, { name: "Wren", className: "Rogue", level: 3 });
  const screens: [string, string, string][] = [
    ["the start screen, signed in", "/#/", "Characters and titles"],
    ["the characters screen", "/#/characters", "Characters and titles"],
    ["the new character form", "/#/characters/new", "Characters and titles"],
    ["a character's page", `/#/characters/${id}`, "Characters and titles"],
    ["the titles screen", "/#/titles", "Characters and titles"],
    ["the account page", "/#/account", "Getting started"],
  ];
  for (const [what, address, title] of screens) {
    await page.goto("/#/");
    await page.goto(address);
    const help = page.getByRole("link", { name: /help/i });
    await expect(help, `the help link on ${what}`).toBeVisible();
    await help.click();
    await expect(page.getByRole("heading", { level: 1 }), `the help page ${what} links to`).toHaveText(title);
  }
});

browserRule(
  { req: ["DOC-6"], m: "M3" },
  "a help page shows when it was last updated and last reviewed",
  async ({ page }) => {
    const file = new URL("../../docs/characters-and-titles.md", import.meta.url);
    expect(existsSync(file), "docs/characters-and-titles.md exists").toBe(true);
    const source = readFileSync(file, "utf8");
    const reviewed = /^reviewed: (\d{4}-\d{2}-\d{2})$/m.exec(source)?.[1];
    expect(reviewed, "the page's reviewed date in docs/").toBeDefined();
    await page.goto("/#/help/characters-and-titles");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1 }), "the help page").toHaveText("Characters and titles");
    await expect(main, "the page's reviewed date").toContainText(`Reviewed ${reviewed}`);
    await expect(main, "the page's updated date").toContainText(/Updated \d{4}-\d{2}-\d{2}/);
  },
);

browserRule({ req: ["PV-4"], m: "M3" }, "the privacy note opens from the account page", async ({ page }) => {
  await signUp(page);
  await expect(page.getByRole("link", { name: "Account" }), "the link to the account page").toBeVisible();
  await page.getByRole("link", { name: "Account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your account" }), "the account page").toBeVisible();
  await page.getByRole("link", { name: /privacy/i }).click();
  const note = page.getByRole("main");
  await expect(note.getByRole("heading", { level: 1, name: /privacy/i }), "the privacy heading").toBeVisible();
  await expect(note, "what the app stores").toContainText(/display name/i);
  await expect(note, "who can see it").toContainText(/only you/i);
  await expect(note, "how to delete it").toContainText(/delete your account/i);
});

browserRule(
  { req: ["NF-3"], m: "M3" },
  "the app shows when it's offline and how many changes are waiting, until they're sent, and says when they have been",
  async ({ page, context }) => {
    await signUp(page);
    await addCharacter(page, { name: "Wren", className: "Rogue", level: 3 });
    await context.setOffline(true);
    await expect(connection(page), "the connection bar offline").toContainText(/offline/i, { timeout: 10_000 });
    await page.getByRole("button", { name: "Edit" }).click();
    const form = page.getByRole("form", { name: "Edit Wren" });
    await form.getByLabel("Notes").fill("Written without signal.");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Written without signal."), "Wren's notes, saved offline").toBeVisible();
    await expect(connection(page), "the changes waiting offline").toContainText(/1 change waiting/i, {
      timeout: 10_000,
    });
    await context.setOffline(false);
    await expect(connection(page), "the connection bar once the change is sent").toContainText("All changes sent", {
      timeout: 20_000,
    });
    await expect(connection(page), "the connection bar a few seconds later").toBeHidden({ timeout: 20_000 });
  },
);

browserRule(
  { req: ["NF-3", "CH-1"], m: "M3" },
  "two offline phones each add Wren: the phone that syncs second is told its Wren was refused",
  async ({ page, context }) => {
    const player = await signUp(page);
    const other = await secondPhone(context.browser()!, page);
    try {
      await signIn(other.page, player);
      await context.setOffline(true);
      await other.context.setOffline(true);
      await addCharacter(page, { name: "Wren", className: "Rogue", level: 3 });
      await addCharacter(other.page, { name: "wren", className: "Mage", level: 5 });
      await context.setOffline(false);
      await expect(connection(page), "phone A once its Wren is sent").toBeHidden({ timeout: 20_000 });
      await other.context.setOffline(false);
      const told = other.page.getByRole("alert");
      await expect(told, "what phone B is told").toContainText(/refused/i, { timeout: 20_000 });
      await expect(told, "the refused character, named").toContainText("wren");
      // Undone on the phone: the screen showing it no longer does.
      await expect(
        other.page.getByRole("heading", { level: 1 }),
        "phone B's page for its refused wren, once undone",
      ).toHaveText("Character not found");
      await other.page.goto("/#/characters");
      await expect(
        other.page.getByRole("list", { name: "Main characters" }).getByRole("link"),
        "phone B's characters once its wren is undone",
      ).toHaveText([/Wren.*Rogue · level 3/s]);
    } finally {
      await other.context.close();
    }
  },
);

browserRule(
  { req: ["NF-3", "DOC-1"], m: "M3" },
  "a character added on another phone still opens after reloading the app without signal",
  async ({ page, context }) => {
    const player = await signUp(page);
    const other = await secondPhone(context.browser()!, page);
    let isolde: string;
    try {
      await signIn(other.page, player);
      isolde = await addCharacter(other.page, {
        name: "Isolde",
        className: "Mage",
        level: 13,
        notes: "Added on the other phone.",
      });
      await expect(connection(other.page), "the other phone once Isolde is sent").toBeHidden({ timeout: 20_000 });
    } finally {
      await other.context.close();
    }
    // This phone opens the app with signal, as players do before the faire, but never opens Isolde.
    await page.reload();
    await expectSignedIn(page);
    await expect(
      page.getByRole("list", { name: "Main characters" }).getByRole("link"),
      "the characters this phone sees",
    ).toHaveText([/Isolde/]);
    // The app has been opened with signal and has stored itself on the phone (NF-3).
    expect(
      await page.evaluate(async () => (await navigator.serviceWorker.ready).active !== null),
      "the app stored on the phone",
    ).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expectSignedIn(page);
    // Opened at its own address, as from a bookmark or the back button.
    await page.goto(`/#/characters/${isolde}`);
    await expect(page.getByRole("heading", { level: 1 }), "Isolde's page offline").toHaveText("Isolde");
    await expect(page.getByText(/Mage · level 13/), "Isolde's class and level offline").toBeVisible();
    await expect(page.getByText("Added on the other phone."), "Isolde's notes offline").toBeVisible();
    await page.getByRole("link", { name: /help/i }).click();
    await expect(page.getByRole("heading", { level: 1 }), "the help page offline").toHaveText("Characters and titles");
  },
);

browserRule(
  { req: ["NF-3", "TI-2"], m: "M3" },
  "a title added on another phone shows on its character's page after reopening the app without signal",
  async ({ page, context }) => {
    const player = await signUp(page);
    // This phone opens the app once with its email verified, and has time to read the whole
    // account: 2 seconds after the app opens, and the reading itself.
    await page.reload();
    await expectSignedIn(page);
    await page.waitForTimeout(6_000);
    const other = await secondPhone(context.browser()!, page);
    let isolde: string;
    try {
      await signIn(other.page, player);
      isolde = await addCharacter(other.page, { name: "Isolde", className: "Mage", level: 13 });
      await other.page.goto("/#/titles");
      const add = other.page.getByRole("form", { name: "Add a title" });
      await expect(add, "the form to add a title on the other phone").toBeVisible({ timeout: 15_000 });
      await add.getByLabel("Name").fill("Hero of the Bridge");
      await add.getByLabel("Applies to").selectOption({ label: "Only Isolde" });
      await add.getByRole("button", { name: "Add title" }).click();
      await expect(other.page.getByText("Hero of the Bridge"), "the title on the other phone").toBeVisible();
      await expect(connection(other.page), "the other phone once the title is sent").toBeHidden({ timeout: 20_000 });
    } finally {
      await other.context.close();
    }
    // This phone is reopened with signal, soon after it was last opened, and never opens Isolde or the titles.
    await page.reload();
    await expectSignedIn(page);
    await page.waitForTimeout(6_000);
    // The app has stored itself on the phone, so it reopens without signal (NF-3).
    expect(
      await page.evaluate(async () => (await navigator.serviceWorker.ready).active !== null),
      "the app stored on the phone",
    ).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expectSignedIn(page);
    await page.goto(`/#/characters/${isolde}`);
    await expect(page.getByRole("heading", { level: 1 }), "Isolde's page offline").toHaveText("Isolde");
    await expect(
      page.getByRole("region", { name: "Titles" }).getByText("Hero of the Bridge"),
      "Isolde's title offline",
    ).toBeVisible();
  },
);

browserRule(
  { req: ["NF-4"], m: "M3" },
  "on slow mobile signal, a character's page opens within 2 seconds once the app has been opened before",
  async ({ page, context }) => {
    await signUp(page);
    const id = await addCharacter(page, { name: "Aldric", className: "Warrior", level: 26 });
    await expect(connection(page), "Aldric, sent").toBeHidden({ timeout: 20_000 });
    // The app has been opened before: it's stored on the phone.
    expect(
      await page.evaluate(async () => (await navigator.serviceWorker.ready).active !== null),
      "the app stored on the phone",
    ).toBe(true);
    await page.goto("about:blank");
    // Chrome's Slow 4G: 1.6 Mbps down, 750 kbps up, 150 ms delay.
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 150,
      downloadThroughput: 1_600_000 / 8,
      uploadThroughput: 750_000 / 8,
    });
    const started = Date.now();
    await page.goto(`/#/characters/${id}`);
    await expect(page.getByRole("heading", { level: 1 }), "Aldric's page on slow signal").toHaveText("Aldric", {
      timeout: 10_000,
    });
    await expect(page.getByText(/Warrior · level 26/), "Aldric's class and level on slow signal").toBeVisible({
      timeout: 10_000,
    });
    const took = Date.now() - started;
    expect(took, "milliseconds for Aldric's page to open").toBeLessThanOrEqual(2_000);
  },
  { project: "android" },
);

browserRule(
  { req: ["NF-4"], m: "M4" },
  "the app opens to sign-up, and after a reload to the player's characters, while Google's sign-in service doesn't answer",
  async ({ page }) => {
    // Every request to Google's sign-in service is held with no answer, as on a phone whose connection to it stalls.
    await page.route("https://apis.google.com/**", () => {});
    // A held request can hold back the page's load event, so the time runs from the first answer.
    const opened = Date.now();
    await page.goto("/#/sign-up", { waitUntil: "commit" });
    await expect(
      page.getByRole("heading", { name: /create an account/i }),
      "the sign-up screen, with Google not answering",
    ).toBeVisible();
    expect(Date.now() - opened, "milliseconds for the sign-up screen to open").toBeLessThanOrEqual(5_000);
    // The app still stores itself on the phone (NF-3): its service worker registers once the page has loaded.
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r !== undefined)), {
        message: "the service worker, registered with Google not answering",
      })
      .toBe(true);
    await signUp(page);
    const reloaded = Date.now();
    await page.reload({ waitUntil: "commit" });
    await expect(
      page.getByRole("heading", { level: 1, name: "Your characters" }),
      "the characters screen after a reload, with Google not answering",
    ).toBeVisible();
    expect(Date.now() - reloaded, "milliseconds for the characters screen to open").toBeLessThanOrEqual(5_000);
  },
);

browserRule(
  { req: ["NF-4", "AC-1"], m: "M4" },
  "while Google's sign-in service doesn't answer, Sign in with Google says so within 10 seconds and email sign-in still works",
  async ({ page, context }) => {
    const player = await signUp(page);
    const other = await secondPhone(context.browser()!, page);
    try {
      // Every request to Google's sign-in service is held with no answer, on a phone no one is signed in on.
      await other.page.route("https://apis.google.com/**", () => {});
      await other.page.goto("/", { waitUntil: "commit" });
      await expect(other.page.getByRole("heading", { name: /sign in/i }), "the sign-in screen").toBeVisible();
      const google = other.page.getByRole("button", { name: "Sign in with Google" });
      await expect(google, "the Google sign-in button").toBeEnabled();
      const tapped = Date.now();
      await google.click();
      await expect(other.page.getByRole("alert"), "what the app says when Google doesn't answer").toHaveText(
        /couldn't reach Google/i,
        { timeout: 12_000 },
      );
      const waited = Date.now() - tapped;
      expect(waited, "milliseconds until the app says it couldn't reach Google").toBeLessThanOrEqual(11_000);
      expect(waited, "milliseconds Google sign-in waited for Google first").toBeGreaterThanOrEqual(9_000);
      await other.page.getByLabel("Email").fill(player.email);
      await other.page.getByLabel("Password").fill(player.password);
      const signInButton = other.page.getByRole("button", { name: "Sign in", exact: true });
      await expect(signInButton, "the email Sign in button, after Google didn't answer").toBeEnabled();
      await signInButton.click();
      await expect(
        other.page.getByRole("heading", { level: 1, name: "Your characters" }),
        "the characters screen, signed in with email while Google doesn't answer",
      ).toBeVisible();
    } finally {
      await other.context.close();
    }
  },
);

browserRule(
  { req: ["NF-4", "AC-1"], m: "M4" },
  "when Google's sign-in service refuses at once, Sign in with Google says it couldn't reach Google",
  async ({ page }) => {
    // Every request to Google's sign-in service fails straight away, as with no route to it or a blocker.
    await page.route("https://apis.google.com/**", (route) => route.abort());
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /sign in/i }), "the sign-in screen").toBeVisible();
    const google = page.getByRole("button", { name: "Sign in with Google" });
    await expect(google, "the Google sign-in button").toBeEnabled();
    await google.click();
    await expect(page.getByRole("alert"), "what the app says when Google refuses").toHaveText(/couldn't reach Google/i);
    await expect(
      page.getByRole("button", { name: "Sign in", exact: true }),
      "the email Sign in button, after Google refused",
    ).toBeEnabled();
  },
);

browserRule(
  { req: ["DOC-1", "NF-1"], m: "M3" },
  "an address that isn't a page, even a broken one, shows a page saying so",
  async ({ page }) => {
    await page.goto("/#/help/100%");
    await expect(page.getByRole("heading", { level: 1 }), "the page for a broken help address").toHaveText(
      "Page not found",
    );
    await expect(page.getByRole("link", { name: /help/i }), "the help link, still there").toBeVisible();
  },
);

browserRule(
  { req: ["NF-3", "CH-1"], m: "M3" },
  "a refusal of one character leaves another character's page as it was, with what was being typed",
  async ({ page, context }) => {
    const player = await signUp(page);
    const brin = await addCharacter(page, { name: "Brin", className: "Warrior", level: 8 });
    await expect(connection(page), "phone A once Brin is sent").toBeHidden({ timeout: 20_000 });
    const other = await secondPhone(context.browser()!, page);
    try {
      await signIn(other.page, player);
      // Phone B opens Brin with signal, so it's there offline.
      await other.page.goto(`/#/characters/${brin}`);
      await expect(other.page.getByRole("heading", { level: 1 }), "Brin's page on phone B").toHaveText("Brin");
      await context.setOffline(true);
      await other.context.setOffline(true);
      await addCharacter(page, { name: "Wren", className: "Rogue", level: 3 });
      await addCharacter(other.page, { name: "wren", className: "Mage", level: 5 });
      await other.page.goto(`/#/characters/${brin}`);
      await expect(other.page.getByRole("heading", { level: 1 }), "Brin's page on phone B offline").toHaveText("Brin");
      await other.page.getByRole("button", { name: "Edit" }).click();
      const notes = other.page.getByRole("form", { name: "Edit Brin" }).getByLabel("Notes");
      await notes.fill("Typed while signal returns.");
      await context.setOffline(false);
      await expect(connection(page), "phone A once its Wren is sent").toBeHidden({ timeout: 20_000 });
      await other.context.setOffline(false);
      const told = other.page.getByRole("alert");
      await expect(told, "what phone B is told").toContainText(/refused/i, { timeout: 20_000 });
      await expect(told, "the refused character, named").toContainText("wren");
      await expect(notes, "Brin's notes being typed on phone B, after wren's refusal").toHaveValue(
        "Typed while signal returns.",
      );
    } finally {
      await other.context.close();
    }
  },
);

browserRule(
  { req: ["CH-1", "NF-1"], m: "M3" },
  "an address for a character that doesn't exist, even a broken one, says it isn't there",
  async ({ page }) => {
    await signUp(page);
    for (const address of ["/#/characters/no-such-character", "/#/characters/a%2Fb", "/#/characters/%E0"]) {
      await page.goto("/#/titles");
      await page.goto(address);
      await expect(page.getByRole("heading", { level: 1 }), `the page for ${address}`).toHaveText(
        "Character not found",
      );
    }
  },
);

/**
 * NF-9: the selects in `scope` are just these, each named by its label alone,
 * as a screen reader reads it.
 */
async function expectSelectsNamed(scope: Locator, what: string, labels: string[]): Promise<void> {
  await expect(scope, what).toBeVisible();
  await expect(scope.locator("select"), `the selects on ${what}`).toHaveCount(labels.length);
  for (const label of labels) {
    await expect(
      scope.getByRole("combobox", { name: label, exact: true }),
      `the ${label} select on ${what}, named by its label alone`,
    ).toHaveCount(1);
  }
}

/**
 * NF-9: a field with a hint is named by its label alone, and the hint describes
 * it: a hint inside the label would be read out as part of the name every time.
 */
async function expectHinted(
  scope: Locator,
  role: "textbox" | "spinbutton" | "combobox" | "searchbox",
  label: string,
  hint: RegExp,
): Promise<void> {
  const field = scope.getByRole(role, { name: label, exact: true });
  await expect(field, `the ${label} field, named by its label alone`).toHaveCount(1);
  await expect(field, `the ${label} field's hint`).toHaveAccessibleDescription(hint);
}

browserRule(
  { req: ["NF-9"], m: "M4" },
  "every select and hinted field in a character's forms is named by its label alone",
  async ({ page }) => {
    await signUp(page);
    await page.goto("/#/characters/new");
    const main = page.getByRole("main");
    await expectSelectsNamed(main, "the new character form", ["Class"]);
    await expectHinted(main, "spinbutton", "Level", /^From 1 to \d+\.$/);
    const id = await addCharacter(page, { name: "Wren", className: "Rogue", level: 3 });

    const manual = page.getByRole("form", { name: "Add a manual bonus" });
    await expectSelectsNamed(manual, "the manual grant form", ["Kind"]);
    await expectHinted(manual, "textbox", "Reason", /^Such as "DM ruling, Faire 2026"\.$/);
    await page.getByRole("button", { name: "Correct the class" }).click();
    await expectSelectsNamed(page.getByRole("region", { name: "Correct the class" }), "the class correction", [
      "Correct the class to",
    ]);

    await page.goto(`/#/characters/${id}/weapons`);
    await page.getByRole("button", { name: "Add an entry" }).click();
    const weapon = page.getByRole("form", { name: "New entry" });
    await expectSelectsNamed(weapon, "the new weapon form", ["Hands", "Range", "Rarity"]);
    await expectHinted(weapon, "textbox", "Description", /^The card's text\.$/);
    await expectHinted(weapon, "textbox", "Link", /^Such as the post in Discord's rewards channel\.$/);
    await expectHinted(weapon, "textbox", "Date gained", /^Leave empty for today\.$/);
    await weapon.getByLabel("Name", { exact: true }).fill("Duskfang");
    await weapon.getByRole("combobox", { name: "Rarity" }).selectOption({ index: 1 });
    await weapon.getByRole("combobox", { name: "Item family" }).fill("Passion");
    await weapon.getByRole("button", { name: "Add entry" }).click();
    await expectSelectsNamed(page.getByRole("form", { name: "Filters" }), "the weapons' filters", [
      "Rarity",
      "Item family",
    ]);

    await page.getByRole("main").getByRole("link", { name: "Duskfang" }).click();
    await expect(page.getByRole("heading", { level: 1 }), "Duskfang's page").toHaveText("Duskfang");
    await expectSelectsNamed(page.getByRole("form", { name: "Trade or give away" }), "the trade form", [
      "What happened",
    ]);
    const grant = page.getByRole("form", { name: "Add a bonus" });
    await expectSelectsNamed(grant, "the grant form", ["Kind"]);
    await expectHinted(grant, "textbox", "Condition", /^Such as "vs Evil"\./);
    const kinds: [string, string][] = [
      ["Slots", "Slot kind"],
      ["Rarity allowance", "Rarity"],
      ["Permission", "Permission"],
      ["Effect", "Effect"],
    ];
    for (const [kind, field] of kinds) {
      await grant.getByRole("combobox", { name: "Kind", exact: true }).selectOption({ label: kind });
      await expectSelectsNamed(grant, `the grant form for ${kind}`, ["Kind", field]);
    }
    await expectHinted(grant, "textbox", "Text", /^What it's against or adds/);
    await expectHinted(grant, "textbox", "Condition", /^Such as "1\/day"\./);
    await grant.getByRole("combobox", { name: "Kind", exact: true }).selectOption({ label: "Extra damage" });
    await expectHinted(grant, "textbox", "Type", /^Optional, such as "fire"\.$/);

    await page.goto(`/#/characters/${id}/armor`);
    await page.getByRole("button", { name: "Add an entry" }).click();
    await expectSelectsNamed(page.getByRole("form", { name: "New entry" }), "the new armor form", ["Slot", "Rarity"]);
  },
);

browserRule(
  { req: ["NF-9"], m: "M4" },
  "every select and hinted field on the sign-up, titles, history, search, export, report and skill screens is named by its label alone",
  async ({ page }) => {
    await page.goto("/#/sign-up");
    await expectHinted(page.getByRole("main"), "textbox", "Display name", /^Other players see only this/);
    await signUp(page);
    const id = await addCharacter(page, { name: "Wren", className: "Rogue", level: 3 });

    await page.goto("/#/titles");
    const title = page.getByRole("form", { name: "Add a title" });
    await expectSelectsNamed(title, "the new title form", ["Applies to"]);
    await expectHinted(title, "textbox", "Description", /^Optional, but worth adding/);
    await page.goto(`/#/characters/${id}/history`);
    await expectSelectsNamed(page.getByRole("main"), "the history screen", ["Event", "Category"]);
    await page.goto(`/#/characters/${id}/search`);
    await expectHinted(page.getByRole("search"), "searchbox", "Search", /^Names, descriptions and notes/);
    await page.goto("/#/export");
    await expectSelectsNamed(page.getByRole("form", { name: "Printable sheet" }), "the printable sheet form", [
      "Characters",
      "Paper",
    ]);
    await page.goto("/#/report");
    const report = page.getByRole("form", { name: "Report" });
    await expectSelectsNamed(report, "the report form", ["Kind", "Character"]);
    await expectHinted(report, "combobox", "Character", /^Optional: the character the report is about\.$/);

    await page.goto(`/#/characters/${id}/skills`);
    const available = page.getByRole("list", { name: "Available now" }).getByRole("button");
    await expect(available.first(), "a skill available to Wren").toBeVisible();
    await available.first().click();
    const add = page.getByRole("form").filter({ has: page.getByLabel("Level gained") });
    await expectSelectsNamed(add, "the form to add a skill", ["How gained"]);
    await expectHinted(add, "spinbutton", "Level gained", /^From 1 to \d+\.$/);
  },
);

interface ContrastAudit {
  texts: number;
  placeholders: number;
  edges: number;
  failures: string[];
}

/**
 * NF-9 (WCAG 2.2 AA): every piece of text on the screen against its background
 * (4.5:1), fields' own text and placeholders included, and the edge of every field
 * and button that draws a box against what's around it (3:1). Disabled controls
 * and the browser's own checkboxes and radio buttons are exempt. Counts what it checked, so a screen
 * that checked nothing can't pass.
 */
async function auditContrast(page: Page): Promise<ContrastAudit> {
  return page.evaluate(() => {
    type Rgba = [number, number, number, number];
    const parse = (css: string): Rgba => {
      const [r, g, b, a = 1] = (/^rgba?\(([^)]+)\)$/.exec(css)?.[1] ?? "").split(/[\s,/]+/).map(Number);
      if (r === undefined || g === undefined || b === undefined || [r, g, b, a].some(Number.isNaN)) {
        throw new Error(`a colour the audit can't read: ${css}`);
      }
      return [r, g, b, a];
    };
    const over = ([r, g, b, a]: Rgba, [ur, ug, ub]: Rgba): Rgba => [
      r * a + ur * (1 - a),
      g * a + ug * (1 - a),
      b * a + ub * (1 - a),
      1,
    ];
    const channel = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    const lum = ([r, g, b]: Rgba) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    const ratio = (x: Rgba, y: Rgba) => (Math.max(lum(x), lum(y)) + 0.05) / (Math.min(lum(x), lum(y)) + 0.05);
    /** The colour behind an element: its own and its ancestors' backgrounds, layered. */
    const behind = (el: Element | null): Rgba => {
      const layers: Rgba[] = [];
      for (let e = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c[3] > 0) layers.push(c);
        if (c[3] === 1) break;
      }
      return layers.reduceRight<Rgba>((under, top) => over(top, under), [255, 255, 255, 1]);
    };
    const shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
    const disabled = (el: Element) => el.closest(":disabled") !== null;
    /** Text that's the element's own, not its children's: a label's words without its select's options. */
    const ownWords = (el: Element) =>
      [...el.childNodes]
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent)
        .join("")
        .trim();
    const what = (el: Element) => {
      const label = "labels" in el ? (el as HTMLInputElement).labels?.[0] : undefined;
      const words = (label ? ownWords(label) || label.textContent : el.textContent)?.trim() ?? "";
      return `${el.tagName.toLowerCase()} "${words.slice(0, 40)}"`;
    };

    const failures: string[] = [];
    let texts = 0;
    for (const el of document.body.querySelectorAll("*")) {
      if (ownWords(el) === "" || !shown(el) || disabled(el)) continue;
      texts++;
      const bg = behind(el);
      const r = ratio(over(parse(getComputedStyle(el).color), bg), bg);
      if (r < 4.5) failures.push(`text ${what(el)}: ${r.toFixed(2)}:1`);
    }

    // A field's own text (what's typed or chosen, empty or not), and its placeholder while it's empty.
    let placeholders = 0;
    const fields = "input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea";
    for (const el of document.body.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      fields,
    )) {
      if (!shown(el) || disabled(el)) continue;
      const bg = behind(el);
      const weigh = (style: CSSStyleDeclaration, label: string) => {
        const [r, g, b, a] = parse(style.color);
        const opacity = parseFloat(style.opacity);
        if (Number.isNaN(opacity)) throw new Error(`an opacity the audit can't read: ${style.opacity}`);
        texts++;
        const contrast = ratio(over([r, g, b, a * opacity], bg), bg);
        if (contrast < 4.5) failures.push(`${label} ${what(el)}: ${contrast.toFixed(2)}:1`);
      };
      weigh(getComputedStyle(el), "text in");
      if (!(el instanceof HTMLSelectElement) && el.placeholder !== "" && el.value === "") {
        placeholders++;
        weigh(getComputedStyle(el, "::placeholder"), "placeholder of");
      }
    }

    let edges = 0;
    for (const el of document.body.querySelectorAll(`${fields}, button, a.button`)) {
      if (!shown(el) || disabled(el)) continue;
      const style = getComputedStyle(el);
      const around = behind(el.parentElement);
      const fill = parse(style.backgroundColor);
      const border = parse(style.borderTopColor);
      const bordered = style.borderTopStyle !== "none" && parseFloat(style.borderTopWidth) > 0 && border[3] > 0;
      if (!bordered && fill[3] === 0) continue; // text alone, like a link: its text was checked above
      edges++;
      const r = Math.max(
        bordered ? ratio(over(border, around), around) : 0,
        fill[3] > 0 ? ratio(over(fill, around), around) : 0,
      );
      if (r < 3) failures.push(`edge of ${what(el)}: ${r.toFixed(2)}:1`);
    }
    return { texts, placeholders, edges, failures };
  });
}

browserRule(
  { req: ["NF-9"], m: "M4" },
  "text, fields and buttons meet WCAG AA contrast on the main screens, in light and dark mode",
  async ({ page, context }) => {
    const player = await signUp(page);
    const id = await addCharacter(page, { name: "Wren", className: "Rogue", level: 3 });
    /** Checks the screen as it stands in both colour schemes: switching needs no reload. */
    const checkBoth = async (screen: string, placeholders: number) => {
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        const where = `on ${screen} in ${scheme} mode`;
        const audit = await auditContrast(page);
        expect(audit.texts, `the texts checked ${where}`).toBeGreaterThan(3);
        expect(audit.placeholders, `the placeholders checked ${where}`).toBe(placeholders);
        expect(audit.edges, `the fields and buttons checked ${where}`).toBeGreaterThan(0);
        expect(audit.failures, `what falls short ${where}`).toEqual([]);
      }
    };

    const screens: {
      screen: string;
      address: string;
      title: string;
      placeholders: number;
      prepare?: () => Promise<void>;
    }[] = [
      { screen: "the characters screen", address: "/#/characters", title: "Your characters", placeholders: 0 },
      { screen: "the new character form", address: "/#/characters/new", title: "New character", placeholders: 0 },
      {
        screen: "the account page, delete button ready",
        address: "/#/account",
        title: "Your account",
        placeholders: 0,
        prepare: async () => {
          await page.getByLabel(/to confirm/).fill(player.displayName);
          await expect(page.getByRole("button", { name: "Delete my account" }), "the delete button").toBeEnabled();
        },
      },
      {
        screen: "Wren's page, with the die field's placeholder",
        address: `/#/characters/${id}`,
        title: "Wren",
        placeholders: 1,
        prepare: async () => {
          const grant = page.getByRole("form", { name: "Add a manual bonus" });
          await grant.getByRole("combobox", { name: "Kind", exact: true }).selectOption({ label: "Extra die" });
          await expect(grant.getByLabel("Die"), "the empty die field").toHaveValue("");
        },
      },
    ];
    for (const { screen, address, title, placeholders, prepare } of screens) {
      await page.goto(address);
      await expect(page.getByRole("heading", { level: 1, name: title, exact: true }), screen).toBeVisible();
      await prepare?.();
      await checkBoth(screen, placeholders);
    }

    // Last, on Wren's page as it was left: the offline bar.
    await context.setOffline(true);
    await expect(connection(page), "the connection bar offline").toContainText(/offline/i, { timeout: 10_000 });
    await checkBoth("Wren's page offline", 1);
  },
);

/** Taps a control once it's there, so one a screen doesn't have yet fails as an assertion (TF-5), not a timeout. */
async function tapShown(control: Locator, what: string): Promise<void> {
  await expect(control, what).toBeVisible();
  await control.click();
}

/** An entry's row in the category list showing. */
function listRow(page: Page, name: string): Locator {
  return page.getByRole("main").getByRole("list").first().getByRole("listitem").filter({ hasText: name });
}

/** Adds an entry on the category screen showing; `more` fills the category's own fields. */
async function addToList(page: Page, name: string, more?: (form: Locator) => Promise<void>): Promise<void> {
  await tapShown(page.getByRole("button", { name: "Add an entry" }), "Add an entry");
  const form = page.getByRole("form", { name: "New entry" });
  await expect(form, "the form for a new entry").toBeVisible();
  await form.getByLabel("Name", { exact: true }).fill(name);
  await more?.(form);
  await form.getByRole("button", { name: "Add entry" }).click();
  await expect(listRow(page, name), `${name} in the list`).toBeVisible();
}

/** Opens one of a character's screens from its page's inventory links. */
async function openInventory(page: Page, characterId: string, link: RegExp): Promise<void> {
  await page.goto(`/#/characters/${characterId}`);
  const inventory = page.getByRole("navigation", { name: "Inventory" });
  await expect(inventory, "the inventory links on the character's page").toBeVisible({ timeout: 15_000 });
  await tapShown(inventory.getByRole("link", { name: link }), `the link ${link}`);
}

/** NF-9: focus is inside `region`, such as on a notice or on its Undo button. */
async function expectFocusIn(region: Locator, what: string): Promise<void> {
  await expect(region, what).toBeVisible();
  await expect.poll(() => region.evaluate((el) => el.contains(document.activeElement)), `focus in ${what}`).toBe(true);
}

browserRule(
  { req: ["NF-9"], m: "M4" },
  "each screen has its own page title, naming the screen and the character or entry it shows, most specific first",
  async ({ page }) => {
    await page.goto("/#/sign-in");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" }), "the sign-in screen").toBeVisible({
      timeout: 15_000,
    });
    await expect(page, "the sign-in screen's title").toHaveTitle("Sign in · AWT Inventory");
    await page.goto("/#/help/characters-and-titles");
    await expect(page, "a help page's title").toHaveTitle("Characters and titles · Help · AWT Inventory");

    await signUp(page);
    const brin = await addCharacter(page, { name: "Brin", className: "Warrior", level: 8 });
    await page.goto(`/#/characters/${brin}/armor`);
    await addToList(page, "Spare Cloak", (form) =>
      form
        .getByLabel("Slot")
        .selectOption({ label: "Back" })
        .then(() => undefined),
    );
    await tapShown(listRow(page, "Spare Cloak").getByRole("link", { name: "Spare Cloak" }), "the link to Spare Cloak");
    await expect(page.getByRole("heading", { level: 1 }), "Spare Cloak's page").toHaveText("Spare Cloak");
    const entryAddress = new URL(page.url()).hash;

    const screens: [string, string, string][] = [
      ["the characters screen", "/#/characters", "Your characters · AWT Inventory"],
      ["the titles screen", "/#/titles", "Titles · AWT Inventory"],
      ["Brin's page", `/#/characters/${brin}`, "Brin · AWT Inventory"],
      ["Brin's armor", `/#/characters/${brin}/armor`, "Armor · Brin · AWT Inventory"],
      ["Brin's skills", `/#/characters/${brin}/skills`, "Skills · Brin · AWT Inventory"],
      ["Spare Cloak's page", `/${entryAddress}`, "Spare Cloak · Brin · AWT Inventory"],
      ["Brin's printable sheet and export", `/#/export/${brin}`, "Print and export · Brin · AWT Inventory"],
    ];
    for (const [what, address, title] of screens) {
      await page.goto(address);
      await expect(page, `the title of ${what}`).toHaveTitle(title);
    }
  },
);

browserRule(
  { req: ["NF-9"], m: "M4" },
  "moving to another screen, by a link in the page, the header, the back button or signing out, puts focus on its heading",
  async ({ page }) => {
    await signUp(page);
    const wren = await addCharacter(page, { name: "Wren", className: "Rogue", level: 3 });
    await openInventory(page, wren, /^Weapons/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Weapons" }),
      "focus on the Weapons heading after the link on Wren's page",
    ).toBeFocused();

    await tapShown(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Titles" }), "Titles");
    await expect(
      page.getByRole("heading", { level: 1, name: "Titles" }),
      "focus on the Titles heading after the header's link",
    ).toBeFocused();

    await page.goBack();
    await expect(
      page.getByRole("heading", { level: 1, name: "Weapons" }),
      "focus on the Weapons heading after going back",
    ).toBeFocused();

    // Signing out shows another screen at the same address.
    await tapShown(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Account" }), "Account");
    await expect(page.getByRole("heading", { level: 1, name: "Your account" }), "the account page").toBeVisible();
    await tapShown(page.getByRole("button", { name: "Sign out" }), "Sign out");
    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
      "focus on the Sign in heading after signing out",
    ).toBeFocused();
  },
);

browserRule(
  { req: ["NF-9"], m: "M4" },
  "Equip, Unequip and Used keep focus on the entry's button, refused or not; the last one used moves it to the message",
  async ({ page }) => {
    await signUp(page);
    const brin = await addCharacter(page, { name: "Brin", className: "Warrior", level: 8 });
    // A DM lets Brin wear armor, so equipping a cloak says only that it's equipped.
    await page.goto(`/#/characters/${brin}`);
    const manual = page.getByRole("form", { name: "Add a manual bonus" });
    await expect(manual, "the form for a manual grant on Brin's page").toBeVisible({ timeout: 15_000 });
    await manual.getByLabel("Reason").fill("DM ruling, made-up faire");
    await manual.getByLabel("Kind").selectOption({ label: "Permission" });
    // Its label holds the select, so its name ends with the chosen permission.
    await manual.getByRole("combobox", { name: /^Permission/ }).selectOption({ label: "Armor Use" });
    await tapShown(manual.getByRole("button", { name: "Add manual bonus" }), "Add manual bonus");
    await expect(page.getByRole("list", { name: "Manual bonuses" }), "Brin's manual grant").toContainText("Armor Use");
    await openInventory(page, brin, /^Armor/);
    const back = (form: Locator) =>
      form
        .getByLabel("Slot")
        .selectOption({ label: "Back" })
        .then(() => undefined);
    await addToList(page, "Spare Cloak", back);
    await addToList(page, "Moth Cloak", back);

    await tapShown(listRow(page, "Spare Cloak").getByRole("button", { name: "Equip Spare Cloak" }), "Equip");
    await expect(
      listRow(page, "Spare Cloak").getByRole("button", { name: "Unequip Spare Cloak" }),
      "focus on Unequip Spare Cloak after equipping it",
    ).toBeFocused();
    await expect(
      page.getByRole("status").filter({ hasText: /^Spare Cloak equipped\.$/ }),
      "the message saying Spare Cloak was equipped, as its button keeps focus",
    ).toBeVisible();
    await tapShown(listRow(page, "Moth Cloak").getByRole("button", { name: "Equip Moth Cloak" }), "Equip");
    await expect(page.getByRole("alert"), "the block for a second cloak").toContainText("Back is full");
    await expect(
      listRow(page, "Moth Cloak").getByRole("button", { name: "Equip Moth Cloak" }),
      "focus on Equip Moth Cloak after it's refused",
    ).toBeFocused();
    await tapShown(listRow(page, "Spare Cloak").getByRole("button", { name: "Unequip Spare Cloak" }), "Unequip");
    await expect(
      listRow(page, "Spare Cloak").getByRole("button", { name: "Equip Spare Cloak" }),
      "focus on Equip Spare Cloak after unequipping it",
    ).toBeFocused();
    await expect(
      page.getByRole("status").filter({ hasText: "Spare Cloak unequipped." }),
      "the message saying Spare Cloak was unequipped, as its button keeps focus",
    ).toBeVisible();

    // In a list showing only what's equipped, Unequip takes the row away: its message takes focus. The
    // helmet stays equipped, so the filter stays (a filter with nothing left to show stops filtering).
    await addToList(page, "Iron Helm", (form) =>
      form
        .getByLabel("Slot")
        .selectOption({ label: "Head" })
        .then(() => undefined),
    );
    await tapShown(listRow(page, "Iron Helm").getByRole("button", { name: "Equip Iron Helm" }), "Equip");
    await tapShown(listRow(page, "Spare Cloak").getByRole("button", { name: "Equip Spare Cloak" }), "Equip");
    await expect(listRow(page, "Spare Cloak"), "Spare Cloak equipped again").toContainText("Equipped");
    await page.getByLabel("Equipped only").check();
    await tapShown(listRow(page, "Spare Cloak").getByRole("button", { name: "Unequip Spare Cloak" }), "Unequip");
    await expect(
      page.getByRole("status").filter({ hasText: "Spare Cloak unequipped." }),
      "focus on the message once Spare Cloak leaves the list",
    ).toBeFocused();

    await openInventory(page, brin, /^Consumables/);
    await addToList(page, "Healing Draught", (form) => form.getByLabel("Quantity").fill("2"));
    const used = listRow(page, "Healing Draught").getByRole("button", { name: "Mark one Healing Draught used" });
    await tapShown(used, "Used");
    await expect(listRow(page, "Healing Draught"), "Healing Draughts after one is used").toContainText("× 1");
    await expect(used, "focus on Used after one Healing Draught is used").toBeFocused();
    await tapShown(used, "Used, the last one");
    await expect(
      page.getByRole("status").filter({ hasText: "Used the last Healing Draught." }),
      "focus on the message once the last Healing Draught is used",
    ).toBeFocused();
  },
);

browserRule(
  { req: ["NF-9", "IN-15"], m: "M4" },
  "a form or confirmation that opens in place takes focus and gives it back on Cancel or Escape; a button that stays keeps it; a removed row's message takes it",
  async ({ page }) => {
    await signUp(page);
    const wren = await addCharacter(page, { name: "Wren", className: "Rogue", level: 3 });
    const main = page.getByRole("main");

    // The character's page: Retire stays on screen as Bring back, so it keeps focus.
    await tapShown(page.getByRole("button", { name: "Retire" }), "Retire");
    await expect(page.getByRole("button", { name: "Bring back" }), "focus on Bring back once retired").toBeFocused();
    await tapShown(page.getByRole("button", { name: "Bring back" }), "Bring back");
    await expect(page.getByRole("button", { name: "Retire" }), "focus on Retire once brought back").toBeFocused();

    // The character's page: Edit and Correct the class.
    const edit = page.getByRole("button", { name: "Edit", exact: true });
    await tapShown(edit, "Edit");
    const editForm = page.getByRole("form", { name: "Edit Wren" });
    await expect(editForm.getByLabel("Name", { exact: true }), "focus in Edit Wren's first field").toBeFocused();
    await editForm.getByLabel("Name", { exact: true }).fill("Wren the Bold");
    await page.keyboard.press("Escape");
    await expect(editForm, "Edit Wren after Escape").toBeHidden();
    await expect(edit, "focus on Edit after Escape").toBeFocused();
    await expect(page.getByRole("heading", { level: 1 }), "Wren's name after Escape").toHaveText("Wren");
    await tapShown(edit, "Edit");
    await tapShown(editForm.getByRole("button", { name: "Cancel" }), "Cancel");
    await expect(editForm, "Edit Wren after Cancel").toBeHidden();
    await expect(edit, "focus on Edit after Cancel").toBeFocused();
    await tapShown(page.getByRole("button", { name: "Correct the class" }), "Correct the class");
    await expect(page.getByLabel("Correct the class to"), "focus in the class correction's first field").toBeFocused();

    // A manual grant removed says so.
    const manual = page.getByRole("form", { name: "Add a manual bonus" });
    await expect(manual, "the form for a manual grant").toBeVisible();
    await manual.getByLabel("Reason").fill("DM ruling, made-up faire");
    await manual.getByLabel("Kind").selectOption({ label: "CM" });
    await manual.getByLabel("Amount").fill("1");
    await tapShown(manual.getByRole("button", { name: "Add manual bonus" }), "Add manual bonus");
    await tapShown(
      page.getByRole("list", { name: "Manual bonuses" }).getByRole("button", { name: "Remove" }),
      "Remove the manual grant",
    );
    await expect(
      page.getByRole("status").filter({ hasText: "DM ruling, made-up faire removed." }),
      "focus on the message saying the manual grant was removed",
    ).toBeFocused();

    // A form that stays on screen: Add title keeps focus once the title is added.
    await page.goto("/#/titles");
    const addTitle = page.getByRole("form", { name: "Add a title" });
    await expect(addTitle, "the form to add a title").toBeVisible();
    await addTitle.getByLabel("Name").fill("Patron of the Tower");
    await tapShown(addTitle.getByRole("button", { name: "Add title" }), "Add title");
    await expect(page.getByRole("list", { name: "Your titles" }), "the titles once added").toContainText(
      "Patron of the Tower",
    );
    await expect(addTitle.getByRole("button", { name: "Add title" }), "focus on Add title once added").toBeFocused();
    // Enter in the Name field adds the title and leaves focus in the field, ready for the next.
    await addTitle.getByLabel("Name").fill("Keeper of the Lamps");
    await addTitle.getByLabel("Name").press("Enter");
    await expect(page.getByRole("list", { name: "Your titles" }), "the title added with Enter").toContainText(
      "Keeper of the Lamps",
    );
    await expect(addTitle.getByLabel("Name"), "focus still in Name after adding with Enter").toBeFocused();

    // A category list: Add an entry.
    await openInventory(page, wren, /^Items/);
    const addButton = page.getByRole("button", { name: "Add an entry" });
    const newEntry = page.getByRole("form", { name: "New entry" });
    await tapShown(addButton, "Add an entry");
    await expect(newEntry.getByLabel("Name", { exact: true }), "focus in the new entry's Name").toBeFocused();
    await tapShown(newEntry.getByRole("button", { name: "Cancel" }), "Cancel");
    await expect(addButton, "focus on Add an entry after Cancel").toBeFocused();
    await tapShown(addButton, "Add an entry");
    await newEntry.getByLabel("Name", { exact: true }).fill("Silk Rope");
    await page.keyboard.press("Escape");
    await expect(newEntry, "the new entry form after Escape").toBeHidden();
    await expect(addButton, "focus on Add an entry after Escape").toBeFocused();
    await expect(main, "the Items screen after Escape, nothing added").not.toContainText("Silk Rope");
    await tapShown(addButton, "Add an entry");
    await newEntry.getByLabel("Name", { exact: true }).fill("Silk Rope");
    await tapShown(newEntry.getByRole("button", { name: "Add entry" }), "Add entry");
    await expect(
      page.getByRole("status").filter({ hasText: "Silk Rope" }),
      "focus on the message saying Silk Rope was added",
    ).toBeFocused();

    // An entry's page: a grant removed says so, then Delete entry, then Undo.
    await tapShown(listRow(page, "Silk Rope").getByRole("link", { name: "Silk Rope" }), "the link to Silk Rope");
    await expect(page.getByRole("heading", { level: 1 }), "Silk Rope's page").toHaveText("Silk Rope");
    const grantForm = page.getByRole("form", { name: "Add a bonus" });
    await expect(grantForm, "the form to add a grant").toBeVisible();
    await grantForm.getByLabel("Kind").selectOption({ label: "CM" });
    await grantForm.getByLabel("Amount").fill("1");
    await tapShown(grantForm.getByRole("button", { name: "Add bonus" }), "Add bonus");
    const grants = page.getByRole("region", { name: "Bonuses" });
    await tapShown(grants.getByRole("button", { name: /^Remove / }), "Remove the grant");
    await expect(
      grants.getByRole("status").filter({ hasText: "removed." }),
      "focus on the message saying the grant was removed",
    ).toBeFocused();
    const deleteEntry = page.getByRole("button", { name: "Delete entry" });
    const forGood = page.getByRole("button", { name: "Delete for good" });
    await tapShown(deleteEntry, "Delete entry");
    await expect(forGood, "focus on Delete for good once asked").toBeFocused();
    await page.keyboard.press("Escape");
    await expect(forGood, "Delete for good after Escape").toBeHidden();
    await expect(deleteEntry, "focus on Delete entry after Escape").toBeFocused();
    await tapShown(deleteEntry, "Delete entry");
    await tapShown(page.getByRole("region", { name: "Delete" }).getByRole("button", { name: "Cancel" }), "Cancel");
    await expect(deleteEntry, "focus on Delete entry after Cancel").toBeFocused();
    await tapShown(deleteEntry, "Delete entry");
    await tapShown(forGood, "Delete for good");
    await expect(page.getByRole("heading", { level: 1 }), "the screen after deleting").toHaveText("Items");
    await expectFocusIn(page.getByRole("status", { name: "Undo" }), "the notice offering Undo");
  },
);

browserRule(
  { req: ["NF-9", "SK-1", "AC-1"], m: "M4" },
  "a refused sign-in and adding a skill move focus to the message saying what happened",
  async ({ page }) => {
    await page.goto("/#/sign-in");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" }), "the sign-in screen").toBeVisible({
      timeout: 15_000,
    });
    await page.getByLabel("Email").fill(`nobody-${Date.now()}@example.test`);
    await page.getByLabel("Password").fill("not-the-password-123");
    await tapShown(page.getByRole("button", { name: "Sign in", exact: true }), "Sign in");
    await expect(page.getByRole("alert"), "the refused sign-in's message, focused").toBeFocused();

    await signUp(page);
    const wren = await addCharacter(page, { name: "Wren", className: "Rogue", level: 3 });
    await openInventory(page, wren, /^Skills/);
    const first = page.getByRole("list", { name: "Available now" }).getByRole("button").first();
    await expect(first, "a skill available to Wren").toBeVisible();
    const name = (await first.textContent())?.trim() ?? "";
    expect(name, "the first available skill's name").not.toBe("");
    const option = page.getByRole("button", { name, exact: true });
    await first.click();
    const add = page.getByRole("form", { name: `Add ${name}` });
    await expect(add, `the form for ${name}`).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(add, `the form for ${name} after Escape`).toBeHidden();
    await expect(option, `focus on ${name} after Escape`).toBeFocused();
    await option.click();
    await expect(add, `the form for ${name}, opened again`).toBeVisible();
    await add.getByLabel("How gained").selectOption({ label: "Quest" });
    await add.getByLabel("Level gained").fill("1");
    await tapShown(add.getByRole("button", { name: "Add skill" }), "Add skill");
    await expect(
      page.getByRole("status").filter({ hasText: `${name} added.` }),
      `focus on the message saying ${name} was added`,
    ).toBeFocused();

    // Removing it asks first, in place, then the Undo offer takes focus.
    const taken = page.getByRole("list", { name: "Skills taken" }).getByRole("listitem");
    await tapShown(taken.getByRole("button", { name: `Remove ${name}`, exact: true }), "Remove");
    await expect(page.getByRole("button", { name: "Remove for good" }), "focus on Remove for good").toBeFocused();
    await tapShown(page.getByRole("button", { name: "Remove for good" }), "Remove for good");
    await expectFocusIn(page.getByRole("status", { name: "Undo" }), `the notice offering Undo for ${name}`);
  },
);

/**
 * NF-9: the buttons, links and fields on the screen smaller than 44 by 44 pixels
 * to tap, each as `button "Where CM comes from" 120×32`. A link inside a
 * sentence (text beside it in the same element) is exempt; a checkbox or radio
 * button counts by its label, which taps it too.
 */
async function tooSmallToTap(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const small: string[] = [];
    const controls = document.body.querySelectorAll(
      "a[href], button, input:not([type='hidden']), select, textarea, summary",
    );
    for (const control of controls) {
      if (getComputedStyle(control).visibility !== "visible") continue;
      const parent = control.parentElement;
      const inSentence =
        control.localName === "a" &&
        parent !== null &&
        [...parent.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "");
      if (inSentence) continue;
      const ticked = control instanceof HTMLInputElement && ["checkbox", "radio"].includes(control.type);
      const target = (ticked && control.closest("label")) || control;
      const box = target.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      // Half a pixel for sub-pixel layout.
      if (box.width >= 43.5 && box.height >= 43.5) continue;
      const name = (control.getAttribute("aria-label") ?? control.textContent ?? "").replace(/\s+/g, " ").trim();
      small.push(`${control.localName} "${name.slice(0, 40)}" ${Math.round(box.width)}×${Math.round(box.height)}`);
    }
    return small;
  });
}

/**
 * NF-9: opens each screen (what it's called, its address, its heading, and what it loads after
 * its heading, measured too) and lists what's smaller than 44 by 44 pixels on it.
 */
async function tooSmallOnScreens(page: Page, screens: [string, string, RegExp, Locator?][]): Promise<string[]> {
  const found: string[] = [];
  for (const [what, address, heading, ready] of screens) {
    await page.goto(address);
    await expect(page.getByRole("heading", { level: 1, name: heading }), `the heading on ${what}`).toBeVisible({
      timeout: 15_000,
    });
    if (ready) await expect(ready, `what ${what} loads`).toBeVisible();
    found.push(...(await tooSmallToTap(page)).map((small) => `${what}: ${small}`));
  }
  return found;
}

browserRule(
  { req: ["NF-9"], m: "M4" },
  "every button, link and field that isn't part of a sentence is at least 44 by 44 pixels to tap, signed out",
  async ({ page }) => {
    const found = await tooSmallOnScreens(page, [
      ["the sign-in screen", "/#/sign-in", /^Sign in$/],
      ["the sign-up screen", "/#/sign-up", /create an account/i],
      ["a help page, signed out", "/#/help/getting-started", /getting started/i],
    ]);
    expect(found, "what's smaller than 44 by 44 pixels to tap").toEqual([]);
  },
);

browserRule(
  { req: ["NF-9"], m: "M4" },
  "every button, link and field that isn't part of a sentence is at least 44 by 44 pixels to tap, signed in",
  async ({ page }) => {
    await signUp(page);
    const brin = await addCharacter(page, { name: "Brin", className: "Warrior", level: 8 });
    await page.goto(`/#/characters/${brin}/armor`);
    await expect(page.getByRole("heading", { level: 1, name: "Armor" }), "Brin's armor").toBeVisible();
    await addToList(page, "Spare Cloak", (form) =>
      form
        .getByLabel("Slot")
        .selectOption({ label: "Back" })
        .then(() => undefined),
    );
    await tapShown(listRow(page, "Spare Cloak").getByRole("link", { name: "Spare Cloak" }), "the link to Spare Cloak");
    await expect(page.getByRole("heading", { level: 1 }), "Spare Cloak's page").toHaveText("Spare Cloak");
    const entryAddress = new URL(page.url()).hash;

    const main = page.getByRole("main");
    const found = await tooSmallOnScreens(page, [
      ["the characters screen", "/#/characters", /your characters/i, main.getByRole("link", { name: /^Brin/ })],
      ["the new character form", "/#/characters/new", /new character/i],
      ["Brin's page", `/#/characters/${brin}`, /^Brin$/, page.getByRole("navigation", { name: "Inventory" })],
      ["Brin's armor", `/#/characters/${brin}/armor`, /^Armor$/, listRow(page, "Spare Cloak")],
      ["Spare Cloak's page", `/${entryAddress}`, /^Spare Cloak$/, page.getByRole("form", { name: "Add a bonus" })],
      [
        "Brin's skills",
        `/#/characters/${brin}/skills`,
        /^Skills$/,
        main.getByRole("link", { name: /not listed\? tell the maintainer/i }),
      ],
      ["Brin's equipment", `/#/characters/${brin}/equipment`, /^Equipment$/],
      ["Brin's history", `/#/characters/${brin}/history`, /^History$/],
      ["Brin's search", `/#/characters/${brin}/search`, /^Search$/],
      ["the titles screen", "/#/titles", /^Titles$/],
      ["the account page", "/#/account", /your account/i],
      ["the privacy note", "/#/privacy", /privacy/i],
      ["the report form", "/#/report", /send a report/i],
      ["the print and export screen", `/#/export/${brin}`, /print and export/i],
      ["a help page, signed in", "/#/help/characters-and-titles", /characters and titles/i],
    ]);
    expect(found, "what's smaller than 44 by 44 pixels to tap").toEqual([]);
  },
);

/** NF-9: a field the app refused is marked not valid, described by the refusal, and has focus. */
async function expectFieldRefused(field: Locator, message: RegExp, what: string): Promise<void> {
  await expect(field, `focus on ${what} once refused`).toBeFocused();
  await expect(field, `${what}, marked not valid`).toHaveAttribute("aria-invalid", "true");
  await expect(field, `${what}, described by the refusal`).toHaveAccessibleDescription(message);
}

browserRule(
  { req: ["NF-9", "AC-1", "CH-1", "IN-11"], m: "M4" },
  "a form refused because of one field marks that field not valid, ties the message to it and moves focus to it",
  async ({ page }) => {
    // Forgot your password? with no email.
    await page.goto("/#/sign-in");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" }), "the sign-in screen").toBeVisible({
      timeout: 15_000,
    });
    await tapShown(page.getByRole("button", { name: "Forgot your password?" }), "Forgot your password?");
    const email = page.getByLabel("Email");
    await expectFieldRefused(email, /^Enter your email address first\.$/, "Email");
    await email.fill(`nobody-${Date.now()}@example.test`);
    await expect(email, "Email once changed, no longer marked not valid").not.toHaveAttribute("aria-invalid", "true");

    // A password that's too short at sign-up.
    await page.goto("/#/sign-up");
    await expect(page.getByRole("heading", { name: /create an account/i }), "the sign-up screen").toBeVisible();
    await page.getByLabel("Display name").fill("Short Password");
    await page.getByLabel("Email").fill(`short-${Date.now()}@example.test`);
    await page.getByLabel("Password").fill("short");
    const accept = page.getByRole("checkbox", { name: /accept the terms/i });
    await expect(accept, "the box to accept the terms").toBeVisible();
    await accept.check();
    await tapShown(page.getByRole("button", { name: "Create account" }), "Create account");
    await expectFieldRefused(page.getByLabel("Password"), /Choose a longer password/, "Password");

    // A character name already in use.
    await signUp(page);
    const wren = await addCharacter(page, { name: "Wren", className: "Rogue", level: 3 });
    await page.goto("/#/characters/new");
    await expect(
      page.getByRole("heading", { level: 1, name: "New character" }),
      "the new character form",
    ).toBeVisible();
    await page.getByLabel("Name").fill("Wren");
    await page.getByLabel("Class").selectOption("Rogue");
    await page.getByLabel("Level").fill("3");
    await tapShown(page.getByRole("button", { name: "Add character" }), "Add character");
    await expectFieldRefused(page.getByLabel("Name"), /You already have a character called Wren\./, "Name");

    // A link that isn't a web address (the browser accepts it; the app doesn't).
    await openInventory(page, wren, /^Items/);
    await tapShown(page.getByRole("button", { name: "Add an entry" }), "Add an entry");
    const form = page.getByRole("form", { name: "New entry" });
    await form.getByLabel("Name", { exact: true }).fill("Silk Rope");
    await form.getByLabel("Link").fill("ftp://example.test/silk-rope");
    await tapShown(form.getByRole("button", { name: "Add entry" }), "Add entry");
    await expectFieldRefused(form.getByLabel("Link"), /A link must be a web address/, "Link");
  },
);

/**
 * File fields whose own text runs past their box, each as its label and widths. A field laid
 * unseen over a button the app draws counts too: its own text mustn't run past it either.
 */
function fileFieldsCutShort(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLInputElement>("input[type=file]")]
      // A field with a box at all (one hidden as a pixel, or not at all, has no text to cut).
      .filter((field) => field.clientWidth > 2 && field.clientHeight > 2)
      .filter((field) => field.scrollWidth > field.clientWidth + 1)
      .map((field) => `${field.labels?.[0]?.textContent?.trim()}: text ${field.scrollWidth} in ${field.clientWidth}`),
  );
}

browserRule(
  { req: ["NF-9", "NF-1"], m: "M4" },
  "at twice the usual text size, nothing on the print and export screen is cut off, the file field's own text included",
  async ({ page }) => {
    await signUp(page);
    const wren = await addCharacter(page, { name: "Wren", className: "Rogue", level: 3 });
    await page.goto(`/#/export/${wren}`);
    await expect(page.getByRole("heading", { level: 1, name: /print and export/i }), "the export screen").toBeVisible();
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await expect(page.getByLabel("File to import"), "the file field").toBeAttached();
    await expect(page.getByText("No file chosen", { exact: true }), "the file field's own text").toBeVisible();
    expect(await cutOff(page), "what's cut off at twice the text size").toEqual([]);
    expect(await fileFieldsCutShort(page), "file fields whose own text is cut short").toEqual([]);
  },
);

browserRule(
  { req: ["NF-6", "NF-9"], m: "M4" },
  "a text field shows how many characters it holds from a tenth below its limit, so a long paste isn't cut without a word",
  async ({ page }) => {
    await signUp(page);
    const wren = await addCharacter(page, { name: "Wren", className: "Rogue", level: 3 });
    await page.goto("/#/characters/new");
    await expect(
      page.getByRole("heading", { level: 1, name: "New character" }),
      "the new character form",
    ).toBeVisible();

    const name = page.getByLabel("Name");
    await name.fill("N".repeat(89));
    await expect(page.getByText(/of 100 characters/), "no count at 89 of Name's 100").toHaveCount(0);
    await expect(name, "Name at 89, with no count").not.toHaveAccessibleDescription(/of 100 characters/);
    await name.fill("N".repeat(90));
    await expect(page.getByText("90 of 100 characters", { exact: true }), "Name's count at 90").toBeVisible();
    await expect(name, "Name's count, read with it").toHaveAccessibleDescription(/90 of 100 characters/);

    // A paste longer than the limit is cut at it, and the count says so.
    await name.fill("P".repeat(300));
    await expect(name, "Name, cut at its 100 characters").toHaveValue("P".repeat(100));
    await expect(page.getByText("100 of 100 characters", { exact: true }), "Name's count when full").toBeVisible();
    await expect(name, "Name's full count, read with it").toHaveAccessibleDescription(/100 of 100 characters/);

    const notes = page.getByLabel("Notes");
    await notes.fill("n".repeat(10_050));
    await expect(notes, "Notes, cut at its 10,000 characters").toHaveValue("n".repeat(10_000));
    await expect(notes, "Notes' count, read with it").toHaveAccessibleDescription(/10,000 of 10,000 characters/);
    await expect(name, "Name's count, still its own").toHaveAccessibleDescription(/100 of 100 characters/);

    // An entry's name, in the add-an-entry form.
    await openInventory(page, wren, /^Items/);
    await tapShown(page.getByRole("button", { name: "Add an entry" }), "Add an entry");
    const entryName = page.getByRole("form", { name: "New entry" }).getByLabel("Name", { exact: true });
    await entryName.fill("E".repeat(95));
    await expect(entryName, "the entry name's count, read with it").toHaveAccessibleDescription(/95 of 100 characters/);
  },
);
