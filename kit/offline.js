// Offline play for the published site: registers sw.js at the site root (one folder above kit/), which
// `node cli.mjs export` writes. Does nothing in a single-file export, on plain http other than
// localhost, or without service-worker support; the dev server has no sw.js and the failed
// registration stays silent. Never throws.
export function registerOffline() {
  try {
    if (globalThis.LG_SINGLE || !('serviceWorker' in navigator)) return;
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    if (location.protocol !== 'https:' && !local) return;
    navigator.serviceWorker
      .register(new URL('../sw.js', import.meta.url), { scope: new URL('../', import.meta.url).href })
      .catch(() => {});
  } catch {
    // An unsupported or blocked service worker only means no offline copy.
  }
}
