import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { helpPages } from "./build/help-pages";
import { referenceData } from "./build/reference-data";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

/**
 * TF-13: the preview (what the browser tests run against) sends the headers
 * firebase.json gives every page of the live site (NF-15, NF-16), with only the
 * local emulators added to where the page may connect and frame. The dev server
 * doesn't: Vite's development page needs a script written into it.
 */
function liveSiteHeaders(): Record<string, string> {
  type Emulator = { host: string; port: number };
  const firebase = JSON.parse(readFileSync(new URL("./firebase.json", import.meta.url), "utf8")) as {
    hosting: { headers: { source?: string; headers: { key: string; value: string }[] }[] };
    emulators: { auth: Emulator; firestore: Emulator };
  };
  const all = firebase.hosting.headers.find((r) => r.source === "**")?.headers ?? [];
  const address = ({ host, port }: Emulator) => `http://${host}:${port}`;
  const { auth, firestore } = firebase.emulators;
  const added: Record<string, string> = {
    "connect-src": `${address(auth)} ${address(firestore)}`,
    "frame-src": address(auth),
  };
  return Object.fromEntries(
    all.map(({ key, value }) => {
      if (key.toLowerCase() !== "content-security-policy") return [key, value];
      const policy = value.split(";").map((part) => {
        const directive = part.trim();
        const more = added[directive.split(/\s+/)[0] ?? ""];
        return more ? `${directive} ${more}` : directive;
      });
      return [key, policy.join("; ")];
    }),
  );
}

export default defineConfig({
  plugins: [
    react(),
    // DOC-1: the user guide in docs/, built into the app.
    helpPages(fileURLToPath(new URL(".", import.meta.url))),
    // Section 13: the reference data in data/, checked (RD-4) and built in as JSON (NF-4).
    referenceData(fileURLToPath(new URL("./data/", import.meta.url))),
    // NF-3, DOC-1: the app and its help pages are stored on the phone, so they open without signal.
    // The manifest is our own (public/manifest.webmanifest, NF-2). NF-14: a new version waits
    // until the player taps Reload (src/app/new-version.ts registers the service worker).
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      manifest: false,
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,webmanifest}"],
        navigateFallback: "index.html",
        // Firebase's own pages (Google sign-in's /__/auth/handler) must reach Hosting, never the app.
        navigateFallbackDenylist: [/^\/__\//],
        clientsClaim: true,
      },
    }),
  ],
  define: { __APP_VERSION__: JSON.stringify(version) },
  server: { port: 4173, strictPort: true },
  preview: { port: 4173, strictPort: true, headers: liveSiteHeaders() },
});
