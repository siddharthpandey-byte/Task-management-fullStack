import { lazy, type ComponentType } from "react";

// After a deploy, a tab still running the previous build asks for chunk files
// (Dashboard-<oldhash>.js) that no longer exist. Reloading picks up the new
// index.html and its new chunk names. The timestamp guard stops a reload loop
// when the chunk is missing for some other reason (offline, broken deploy).
const RELOAD_KEY = "chunk-reload-at";
const RELOAD_COOLDOWN_MS = 10_000;

// Chrome: "Failed to fetch dynamically imported module"
// Firefox: "error loading dynamically imported module"
// Safari: "Importing a module script failed."
// Vite CSS preload: "Unable to preload CSS for /assets/x.css"
const CHUNK_ERROR_PATTERN =
  /dynamically imported module|importing a module script failed|unable to preload css/i;

export function isChunkLoadError(error: unknown): boolean {
  return error instanceof Error && CHUNK_ERROR_PATTERN.test(error.message);
}

function reloadedRecently(): boolean {
  try {
    const at = Number(sessionStorage.getItem(RELOAD_KEY));
    return Date.now() - at < RELOAD_COOLDOWN_MS;
  } catch {
    // storage blocked: we can't tell, so don't risk a loop
    return true;
  }
}

function markReload(): void {
  try {
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // ignored: reloadedRecently() already treats blocked storage as "just reloaded"
  }
}

// React.lazy that reloads the page once when the chunk itself can't be fetched.
// Any other error (a bug while evaluating the module) is rethrown untouched so
// the route error boundary shows it.
export function lazyWithReload<T extends ComponentType<object>>(
  load: () => Promise<{ default: T }>
) {
  return lazy(() =>
    load().catch((error: unknown) => {
      if (!isChunkLoadError(error) || reloadedRecently()) throw error;
      markReload();
      window.location.reload();
      // keep the Suspense fallback on screen until the page unloads
      return new Promise<never>(() => {});
    })
  );
}
