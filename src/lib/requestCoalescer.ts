/**
 * Lightweight, zero-staleness transport optimization for read-only catalogue
 * and dashboard requests. The fetch response is never cached. Only GETs that
 * overlap in time are joined; every caller receives its own Response clone.
 *
 * Strictly excludes JWT/CSRF, personal data, mutations, abortable requests,
 * availability and payments. Does not modify API payloads or HTTP semantics.
 */
const COALESCED_PATHS = new Set([
  "/react/api/catalog/categories",
  "/react/api/public/general-stock-totals",
]);
let installed = false;

export function installReadOnlyRequestCoalescing(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const nativeFetch = window.fetch.bind(window);
  const pending = new Map<string, Promise<Response>>();
  window.addEventListener("mana-rover:jwt-auth-changed", () => pending.clear());
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (typeof input !== "string" && !(input instanceof URL)) {
      return nativeFetch(input, init);
    }
    const method = String(init?.method || "GET").toUpperCase();
    if (method !== "GET" || init?.signal || init?.body) return nativeFetch(input, init);
    let url: URL;
    try { url = new URL(String(input), window.location.href); }
    catch { return nativeFetch(input, init); }
    if (url.origin !== window.location.origin || !COALESCED_PATHS.has(url.pathname) || url.search) {
      return nativeFetch(input, init);
    }
    // Only the common, credentialed JSON reads, with no custom authorization
    // or nonstandard headers. Never coalesce requests with mismatched options.
    const headers = new Headers(init?.headers);
    if ([...headers.keys()].some(k => k !== "accept") ||
        (headers.has("accept") && headers.get("accept") !== "application/json") ||
        (init?.credentials && init.credentials !== "include" && init.credentials !== "same-origin") ||
        (init?.mode && init.mode !== "cors" && init.mode !== "same-origin") ||
        init?.cache === "reload" || init?.cache === "no-cache") {
      return nativeFetch(input, init);
    }
    const key = `${url.href}|${init?.credentials || "same-origin"}|${init?.cache || "default"}`;
    let task = pending.get(key);
    if (!task) {
      task = nativeFetch(input, init);
      pending.set(key, task);
      // Do not leave resolved requests in the map; no stale response reuse.
      void task.then(() => { if (pending.get(key) === task) pending.delete(key); },
                     () => { if (pending.get(key) === task) pending.delete(key); });
    }
    return task.then(response => response.clone());
  }) as typeof window.fetch;
}
