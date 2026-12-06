// Which Firebase project the app talks to (section 20), from the build's settings.

type Settings = Pick<ImportMetaEnv, "VITE_FIREBASE_API_KEY" | "VITE_FIREBASE_PROJECT_ID" | "VITE_FIREBASE_APP_ID">;

/**
 * With a project configured, Google sign-in's page is on the address the app was
 * opened at (`host`), so the policy needs no other site for it (NF-16). With none,
 * the app uses the local emulators under the demo project, with no sign-in domain.
 */
export function firebaseConfig(settings: Settings, host: string) {
  if (settings.VITE_FIREBASE_PROJECT_ID) {
    return {
      config: {
        apiKey: settings.VITE_FIREBASE_API_KEY,
        authDomain: host,
        projectId: settings.VITE_FIREBASE_PROJECT_ID,
        appId: settings.VITE_FIREBASE_APP_ID,
      },
      emulators: false,
    };
  }
  return { config: { apiKey: "demo-api-key", projectId: "demo-awt-inventory" }, emulators: true };
}
