// Where a page's data comes from. In a single-file export everything is inlined before the modules
// run: window.LG_PACKS ({ "qual.shooter": {...}, ... }), window.LG_COURSE and window.LG_SINGLE.
// Otherwise packs are fetched from dist/packs/ next to the page's skeleton or hub folder.

/** The course a page shows: ?course=, else the one a single file was built for. */
export const courseParam = (params) => params.get('course') ?? globalThis.LG_COURSE ?? 'qual';

/** True inside a single-file export: no hub, no other pages, no network. */
export const isSingle = () => Boolean(globalThis.LG_SINGLE);

/** A pack by name ("qual.shooter", "qual.hub", "courses"); null when it doesn't exist. */
export async function loadPack(name, base = '../../dist/packs/') {
  const inline = globalThis.LG_PACKS?.[name];
  if (inline) return inline;
  if (isSingle()) return null;
  const res = await fetch(`${base}${encodeURIComponent(name)}.json`);
  return res.ok ? res.json() : null;
}
