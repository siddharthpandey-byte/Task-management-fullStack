import { useEffect, useRef, useState } from "react";

/**
 * A search box whose committed value lives in the URL (`?q=`).
 *
 * - typing is debounced before it's written to the URL
 * - `clear()` (for "Clear filters") cancels any pending write, so an old search
 *   can never be written back after the filters were cleared
 * - when the URL changes from outside (back/forward, a link, clearing filters),
 *   the input follows it
 *
 * @param urlValue the search as currently read from the URL
 * @param commit   writes a new search to the URL (and resets paging etc.)
 */
export function useUrlSearch(urlValue: string, commit: (search: string) => void, delayMs = 300) {
  const [input, setInputState] = useState(urlValue);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // follow outside URL changes (adjusting state during render rather than in an
  // effect, so the box never shows a stale value for a frame). The echo of our
  // own commit equals the trimmed input, so it never disturbs typing.
  const [seenUrl, setSeenUrl] = useState(urlValue);
  if (urlValue !== seenUrl) {
    setSeenUrl(urlValue);
    if (urlValue !== input.trim()) setInputState(urlValue);
  }

  // latest values for the pending timer, so it never acts on a stale closure
  const latest = useRef({ commit, urlValue });
  useEffect(() => {
    latest.current = { commit, urlValue };
  });

  useEffect(() => () => clearTimeout(timer.current), []);

  const setInput = (value: string) => {
    setInputState(value);
    clearTimeout(timer.current);
    const next = value.trim();
    const urlAtKeystroke = urlValue;
    timer.current = setTimeout(() => {
      const current = latest.current.urlValue;
      // the URL moved on its own meanwhile (back/forward, a link): that wins,
      // and the half-typed search is dropped rather than undoing the navigation
      if (current !== urlAtKeystroke) return;
      if (next !== current) latest.current.commit(next);
    }, delayMs);
  };

  const clear = () => {
    clearTimeout(timer.current);
    setInputState("");
  };

  return { input, setInput, clear };
}
