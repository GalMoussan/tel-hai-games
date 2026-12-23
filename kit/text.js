// Mixed Hebrew/English/number text for RTL screens. Pure functions work in Node and the browser;
// renderText touches the DOM only when called.
//
// Left-to-right runs (English terms, numbers with signs, times, ratios) are isolated in
// <bdi dir="ltr"> so neutral characters around them (minus signs, colons, parentheses, slashes)
// can't be reordered by the bidi algorithm: "-5" stays "-5", "12:40" stays "12:40".
// Runs join Latin words across single spaces ("grounded theory") but never items of a list
// ("3/4, 85%"): a Hebrew reader reads list items right to left, so each stays its own run.

const W = '[A-Za-z0-9\\u00C0-\\u024F]+(?:[.:/,\'\\u2019&+\\-][A-Za-z0-9\\u00C0-\\u024F]+)*';
const L = 'A-Za-z\\u00C0-\\u024F';
const LTR_RUN = new RegExp(`(?:(?<![\\p{L}\\p{N}])[-+\\u2212](?=\\d))?${W}(?:(?<=[${L}]) (?=[${L}])${W})*%?`, 'gu');

/** Split text into [{text, ltr}] runs. */
export function bidiRuns(text) {
  const runs = [];
  let last = 0;
  for (const match of String(text ?? '').matchAll(LTR_RUN)) {
    if (match.index > last) runs.push({ text: text.slice(last, match.index), ltr: false });
    runs.push({ text: match[0], ltr: true });
    last = match.index + match[0].length;
  }
  if (last < String(text ?? '').length) runs.push({ text: String(text).slice(last), ltr: false });
  return runs;
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHTML = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

// Short LTR runs never break across lines: a wrapped "qualitative / research" inside a Hebrew line
// reads badly. Longer runs may wrap (they would overflow a phone card otherwise).
const NOWRAP_MAX = 24;
const nowrap = (r) => [...r.text].length <= NOWRAP_MAX;

// A Hebrew prefix written with a hyphen before an English term or a number («מה-VTA», «כ-25%») stays on
// the term's line: a word joiner after the hyphen removes the line break the hyphen would allow.
const glue = (runs) => runs.map((r, i) => (!r.ltr && runs[i + 1]?.ltr && /[\u0590-\u05ff]-$/.test(r.text) ? { ...r, text: `${r.text}\u2060` } : r));

/** Escaped HTML with LTR runs isolated (for generated pages). Needs `bdi.nw { white-space: nowrap }`. */
export function bidiHTML(text) {
  return glue(bidiRuns(text)).map((r) => (r.ltr ? `<bdi dir="ltr"${nowrap(r) ? ' class="nw"' : ''}>${escapeHTML(r.text)}</bdi>` : escapeHTML(r.text))).join('');
}

/** Plain string with LTR runs wrapped in FSI…PDI (for places that only take text: title, aria). */
export function isolate(text) {
  return bidiRuns(text).map((r) => (r.ltr ? `\u2068${r.text}\u2069` : r.text)).join('');
}

/** Replace an element's content with text, LTR runs in <bdi dir="ltr">. */
export function renderText(el, text) {
  const doc = el.ownerDocument;
  el.replaceChildren(...glue(bidiRuns(text)).map((r) => {
    if (!r.ltr) return doc.createTextNode(r.text);
    const bdi = doc.createElement('bdi');
    bdi.dir = 'ltr';
    bdi.textContent = r.text;
    if (nowrap(r)) bdi.className = 'nw';
    return bdi;
  }));
  return el;
}

/** Text cut at a word to at most n characters, trailing punctuation dropped, then an ellipsis. */
export const short = (text, n = 46) => ([...text].length > n ? [...text].slice(0, n - 1).join('').replace(/\s+\S*$/, '').replace(/[\s,;:.–-]+$/, '') + '…' : text);

/** An ISO date as the day and month people write ("2026-10-21" → "21.10"). */
export const dayMonth = (date) => (date ? date.replace(/^\d{4}-(\d{2})-(\d{2})$/, (_, m, d) => `${Number(d)}.${Number(m)}`) : '');
