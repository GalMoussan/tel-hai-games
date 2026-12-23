// Ink & paper art drawn in code (SVG): field-site sketches whose people react, ink monsters that
// grow out of stamped pages, seals. No text is ever drawn here: all words stay in the DOM.
import { rng, seedOf } from '../../../kit/rng.js';

const NS = 'http://www.w3.org/2000/svg';
const INK = '#2e3532';
const PAPER = '#f5e6c5';
const WASH = ['#c9b48a', '#a9b8a0', '#d8b48c', '#b9c2c9', '#c7a9a0'];

function svg(viewBox, inner, cls) {
  const el = document.createElementNS(NS, 'svg');
  el.setAttribute('viewBox', viewBox);
  el.setAttribute('aria-hidden', 'true');
  if (cls) el.setAttribute('class', cls);
  el.innerHTML = inner;
  return el;
}

// A wobble that makes straight strokes look hand-drawn, and a soft watercolour edge.
const DEFS = (id) => `
  <defs>
    <filter id="wobble-${id}"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="3"/>
      <feDisplacementMap in="SourceGraphic" scale="3.2"/></filter>
    <filter id="wash-${id}"><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="3" seed="8"/>
      <feDisplacementMap in="SourceGraphic" scale="18"/><feGaussianBlur stdDeviation="1.2"/></filter>
  </defs>`;

// --- people ---------------------------------------------------------------------------------------

/** A person in ink. mood: 'calm' | 'waiting' | 'annoyed' (arms crossed, frown) | 'pleased'. */
function person(x, y, mood, r, small = false) {
  const k = small ? 0.75 : 1;
  const lean = mood === 'annoyed' ? -5 : r.int(5) - 2;
  const hair = r.pick([
    '', `<path d="M${x - 8} ${y - 2} q8 -12 16 0"/>`, `<path d="M${x - 8} ${y} q-2 -10 8 -10 q10 0 8 10 l0 8"/>`,
    `<path d="M${x - 7} ${y - 4} l4 -5 l3 4 l3 -5 l4 6"/>`,
  ]);
  const arms = {
    annoyed: `<path d="M${x - 10} ${y + 22} L${x + 10} ${y + 27} M${x + 10} ${y + 22} L${x - 10} ${y + 27}"/>`,
    waiting: `<path d="M${x} ${y + 18} L${x - 11} ${y + 31} M${x} ${y + 18} L${x + 12} ${y + 6}"/>`,
    pleased: `<path d="M${x} ${y + 18} L${x - 13} ${y + 6} M${x} ${y + 18} L${x + 13} ${y + 6}"/>`,
    calm: `<path d="M${x} ${y + 18} L${x - 10} ${y + 34} M${x} ${y + 18} L${x + 10} ${y + 34}"/>`,
  }[mood];
  const face = mood === 'annoyed'
    ? `<path d="M${x - 4} ${y - 2} l3 1 M${x + 4} ${y - 2} l-3 1 M${x - 3} ${y + 4} q3 -2 6 0" stroke-width="1.3"/>`
    : mood === 'pleased' ? `<path d="M${x - 3} ${y + 3} q3 3 6 0" stroke-width="1.3"/>` : '';
  const skirt = r.int(3) === 0 ? `<path d="M${x - 7} ${y + 46} L${x} ${y + 30} L${x + 7} ${y + 46} Z" fill="${r.pick(WASH)}"/>` : '';
  // Impatience shows as a jagged speech bubble with "!" (drawn strokes, not text); waiting as "…".
  const bubble = mood === 'annoyed'
    ? `<g class="bubble"><path d="M${x + 6} ${y - 14} l6 -4 l-2 -6 l7 1 l3 -6 l4 6 l7 -2 l-1 7 l6 4 l-6 4 l2 7 l-8 -2 l-3 6 l-4 -6 l-7 2 l2 -6 z" fill="${PAPER}" stroke-width="1.4"/>
      <path d="M${x + 20} ${y - 30} l0 9 M${x + 20} ${y - 17} l0 0.5" stroke-width="2.4"/></g>`
    : mood === 'waiting'
      ? `<g class="bubble"><path d="M${x + 8} ${y - 12} q-2 -14 14 -14 q16 0 14 12 q-2 10 -16 8 l-8 6 l2 -8 q-6 -1 -6 -4z" fill="${PAPER}" stroke-width="1.3"/>
        <path d="M${x + 16} ${y - 13} l0 0.5 M${x + 22} ${y - 13} l0 0.5 M${x + 28} ${y - 13} l0 0.5" stroke-width="2.6"/></g>`
      : '';
  return `<g class="person ${mood}" transform="translate(${x} ${y + 64}) scale(${k}) translate(${-x} ${-(y + 64)}) rotate(${lean} ${x} ${y + 40})">
    <circle cx="${x}" cy="${y}" r="8" fill="${PAPER}"/>${hair}
    <path d="M${x} ${y + 8} L${x} ${y + 42} M${x} ${y + 42} L${x - 8} ${y + 64} M${x} ${y + 42} L${x + 8} ${y + 64}"/>
    ${skirt}${arms}${face}${bubble}
  </g>`;
}

// --- places ---------------------------------------------------------------------------------------
// Each place: a sketch, and Hebrew words that make it the right setting for a site's situations.

const tree = (x, s = 1) => `<path d="M${x} 150 L${x} ${150 - 40 * s} M${x} ${150 - 28 * s} l${-8 * s} ${-8 * s}"/><path d="M${x - 22 * s} ${150 - 46 * s} c-6 -20 14 -34 26 -24 c10 -14 32 -2 26 14 c14 6 6 28 -10 24 c-8 10 -30 8 -34 -4 c-12 0 -14 -8 -8 -10z"/>`;
const PLACES = {
  classroom: {
    words: ['כיתה', 'מורה', 'תלמיד', 'שיעור', 'בית ספר', 'בית הספר', 'סטודנט', 'קורס', 'מרצה', 'הוראה', 'לימוד'],
    draw: (r) => `<path d="M10 150 L390 150 M100 24 L300 24 L300 84 L100 84 Z"/>
      <path d="M116 44 q20 -10 40 0 t40 0 M118 62 l50 0 M190 58 l40 -12 l10 20" stroke-width="1.4"/>
      <circle cx="350" cy="36" r="12"/><path d="M350 36 l0 -7 M350 36 l5 3"/>
      ${[40, 130, 220, 310].map((x) => `<path d="M${x} 118 L${x + 56} 118 M${x + 6} 118 L${x + 6} 150 M${x + 50} 118 L${x + 50} 150"/>`).join('')}
      <path d="M30 40 L70 40 L70 96 L30 96 Z M50 40 L50 96"/>`,
  },
  schoolyard: {
    words: ['הפסקה', 'חצר', 'ילדים', 'משחק', 'גדר', 'גן'],
    draw: (r) => `<path d="M10 150 L390 150"/>${Array.from({ length: 12 }, (_, i) => `<path d="M${20 + i * 22} 150 L${20 + i * 22} ${106 + r.int(5)}"/>`).join('')}
      <path d="M14 114 L266 110 M14 132 L266 129"/>${tree(330)}
      <circle cx="292" cy="142" r="7"/><path d="M286 138 q6 4 12 0"/>`,
  },
  clinic: {
    words: ['רופא', 'בית חולים', 'מטופל', 'טיפול', 'חולה', 'אחות', 'מרפאה', 'תרופה', 'פרקינסון', 'דיכאון', 'פסיכיאטר', 'אבחון'],
    draw: (r) => `<path d="M10 150 L390 150 M40 150 L120 40 L280 40 L360 150 M120 40 L120 18 M280 40 L280 18"/>
      <path d="M70 150 L70 92 L104 74 L104 150 M296 150 L296 74 L330 92 L330 150"/>
      <path d="M186 50 l0 18 M177 59 l18 0" stroke-width="3"/>
      <path d="M150 130 L250 130 L250 150 M150 130 L150 150 M150 124 q10 -10 30 0 L250 124"/>
      <path d="M262 150 L262 96 M262 100 q10 0 10 10 l0 6" /><rect x="256" y="90" width="12" height="10" rx="2"/>`,
  },
  nursery: {
    words: ['תינוק', 'תינוקות', 'פעוט', 'יילוד', 'הורה', 'אמא', 'לידה', 'בכי', 'ינקות', 'התקשרות', 'משפחה', 'הנקה'],
    draw: (r) => `<path d="M10 150 L390 150 M60 30 L150 30 L150 90 L60 90 Z M105 30 L105 90 M56 26 q16 20 0 40 M154 26 q-16 20 0 40"/>
      <path d="M200 150 L200 104 L320 104 L320 150 M200 116 L320 116 ${Array.from({ length: 7 }, (_, i) => `M${212 + i * 16} 104 L${212 + i * 16} 150`).join(' ')}"/>
      <path d="M260 30 L260 54 M236 54 L284 54 M236 54 l0 10 M260 54 l0 14 M284 54 l0 8"/><circle cx="236" cy="68" r="4"/><circle cx="260" cy="72" r="4"/><circle cx="284" cy="66" r="4"/>
      <rect x="40" y="132" width="16" height="16"/><rect x="58" y="132" width="16" height="16"/><rect x="49" y="116" width="16" height="16"/>`,
  },
  lab: {
    words: ['מעבדה', 'ניסוי', 'מוח', 'סריקה', 'fMRI', 'MRI', 'נוירון', 'טכנולוגיה', 'מחשב', 'בינה מלאכותית', 'גנטי', 'הורמון', 'קורטיזול'],
    draw: (r) => `<path d="M10 150 L390 150 M30 110 L370 110 M40 110 L40 150 M360 110 L360 150"/>
      <path d="M70 110 L70 84 L62 74 L84 74 L76 84 L76 110 Z M100 110 L106 80 L120 80 L126 110 Z"/>
      <path d="M160 110 L160 60 L240 60 L240 110 M168 68 L232 68 L232 100 L168 100 Z"/>
      <path d="M186 92 c-6 -18 26 -24 28 -6 c6 0 6 10 -2 10 c-6 6 -22 4 -26 -4z" stroke-width="1.4"/>
      <path d="M290 110 L290 70 L304 62 L318 70 M300 110 L326 110 M310 70 L300 92 L316 92"/>`,
  },
  village: {
    words: ['קהילה', 'שבט', 'כפר', 'קיבוץ', 'מסורת', 'דת', 'דרוזי', 'ציידים', 'לקטים', 'תרבות', 'חברה מסורתית', 'עדה'],
    draw: (r) => `<path d="M10 150 L390 150 M30 150 L30 100 L60 76 L90 100 L90 150 M50 150 L50 124 L68 124 L68 150"/>
      <path d="M120 150 L160 90 L200 150 M160 90 L160 150"/>
      <path d="M230 150 L230 108 L290 108 L290 150 M226 108 L260 84 L294 108"/>
      <path d="M330 150 q12 -20 24 0 M336 146 l12 -10 M348 146 l-12 -10" stroke-width="1.6"/>${tree(370, 0.7)}`,
  },
  nature: {
    words: ['טבע', 'יער', 'סביבה', 'אדמה', 'נהר', 'בעלי חיים', 'צמח', 'אקולוגיה', 'משאבים', 'אקלים', 'חקלאות', 'שדה'],
    draw: (r) => `<path d="M10 150 C80 100 140 110 200 128 C260 100 320 96 390 130"/>
      <path d="M40 150 q40 -10 90 0 q50 10 100 0" stroke-width="1.4"/>${tree(90)}${tree(300, 0.8)}
      <circle cx="340" cy="34" r="14"/><path d="M180 40 q6 -6 12 0 q6 -6 12 0 M214 30 q5 -5 10 0 q5 -5 10 0" stroke-width="1.4"/>`,
  },
  coast: {
    words: ['חוף', 'הים', 'בים', 'פסולת', 'זבל', 'פלסטיק', 'זיהום', 'אוקיינוס', 'מזבלה', 'נערמים', 'דגים', 'ביוב'],
    draw: (r) => `<path d="M10 150 L390 150 M10 128 q20 -8 40 0 q20 8 40 0 q20 -8 40 0 M10 140 q20 -6 40 0 q20 6 40 0" stroke-width="1.6"/>
      <path d="M250 150 q20 -46 60 -40 q30 4 50 40 M268 128 l14 -6 l4 10 M300 118 l10 4 l-4 10 l-12 -4 z M330 132 l8 -8 l8 8" stroke-width="1.6"/>
      <circle cx="60" cy="40" r="14"/><path d="M150 60 q6 -6 12 0 q6 -6 12 0" stroke-width="1.4"/>
      <path d="M200 150 L210 112 M206 120 l14 -4" stroke-width="1.6"/>`,
  },
  office: {
    words: ['ארגון', 'עבודה', 'מעסיק', 'מועמד', 'ועדה', 'החלטה', 'מדיניות', 'חוק', 'משפט', 'ממשלה', 'אתיקה', 'פרטיות', 'מנהל'],
    draw: (r) => `<path d="M10 150 L390 150 M60 112 L340 112 M70 112 L70 150 M330 112 L330 150"/>
      <path d="M110 112 L118 104 L150 104 L142 112 M220 112 L226 100 L262 100 L256 112"/>
      <path d="M290 112 L290 84 L306 76 M306 76 l10 4" /><path d="M300 74 l-6 12 l16 0z" />
      <path d="M40 30 L120 30 L120 76 L40 76 Z M280 30 L360 30 L360 60 L280 60 Z M290 40 l60 0 M290 50 l40 0" stroke-width="1.4"/>`,
  },
  street: {
    words: ['רחוב', 'עיר', 'שכונה', 'תחבורה', 'אוטובוס', 'מטיילים', 'חו"ל', 'מרחב ציבורי', 'תחנה'],
    draw: (r) => `<path d="M10 150 L390 150 M30 150 L30 90 L70 60 L110 90 L110 150 M120 150 L120 80 L190 80 L190 150"/>
      <path d="M50 150 L50 120 L68 120 L68 150 M140 100 L160 100 L160 118 L140 118 Z M300 150 L300 60 C300 50 316 50 316 58"/>
      <path d="M220 110 L280 110 L280 140 L220 140 Z M226 116 L274 116 M228 146 a4 4 0 1 0 8 0 M264 146 a4 4 0 1 0 8 0"/>`,
  },
};
export const PLACE_IDS = Object.keys(PLACES);
/** The place's name for the site title (DOM text). */
export const PLACE_NAMES = {
  classroom: 'כיתה', schoolyard: 'חצר', clinic: 'מרפאה', nursery: 'בית משפחה', lab: 'מעבדה',
  village: 'כפר', nature: 'שטח פתוח', coast: 'חוף', office: 'משרד', street: 'רחוב',
};

/**
 * The place whose words best match the site's situations; ties broken by the site's key. A word
 * counts only as a whole word, with Hebrew prefix letters (ו, ה, ב, ל, מ, ש, כ) and plural or
 * construct endings. Words that are also common short words ("ים", "אם") are not used: "לשים" is not the sea.
 */
export function placeFor(texts, key, fallback) {
  const all = ` ${texts.join(' ').replace(/[^\p{L}\p{N}"'\s-]/gu, ' ')} `;
  const score = (id) => PLACES[id].words.reduce((n, w) => n + (all.match(wordPattern(w)) ?? []).length, 0);
  const ranked = PLACE_IDS.map((id) => [id, score(id)]).sort((a, b) => b[1] - a[1]);
  if (ranked[0][1] > 0) return ranked[0][0];
  return fallback ?? PLACE_IDS[seedOf(key) % PLACE_IDS.length];
}
const patterns = new Map();
function wordPattern(w) {
  if (!patterns.has(w)) patterns.set(w, new RegExp(`(?<=\\s)[והבלמשכ]{0,2}${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:ים|ות|ה|ת|י)?(?=\\s)`, 'gu'));
  return patterns.get(w);
}

/**
 * The field-site banner. `people` = one mood per open situation, so the scene shows who is still
 * waiting and who has lost patience.
 */
export function scene(place, people, key = 'scene') {
  const r = rng(seedOf(`${key}:${place}`));
  const id = `s${seedOf(key) % 100000}`;
  const wash = Array.from({ length: 3 }, () => `<ellipse cx="${60 + r.int(280)}" cy="${60 + r.int(70)}" rx="${70 + r.int(60)}" ry="${30 + r.int(25)}" fill="${r.pick(WASH)}" opacity="0.45"/>`).join('');
  const figures = people.map((mood, i) => person(160 + i * 64 - (people.length - 1) * 22, 82, mood, r)).join('');
  return svg('0 0 400 160', `${DEFS(id)}
    <g filter="url(#wash-${id})">${wash}</g>
    <g fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" filter="url(#wobble-${id})">
      ${(PLACES[place] ?? PLACES.classroom).draw(r)}${figures}
    </g>`, 'scene');
}

/** The committee: three judges seated behind a long draped table, the journal open in front of them. */
export function committeeScene(moods, key = 'committee') {
  const r = rng(seedOf(key));
  const id = `c${seedOf(key) % 100000}`;
  const judges = [0, 1, 2].map((i) => person(130 + i * 70, 34, moods[i] ?? 'calm', r)).join('');
  return svg('0 0 400 160', `${DEFS(id)}
    <g fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" filter="url(#wobble-${id})">
      ${judges}
      <path d="M40 80 L360 80 L360 150 L40 150 Z" fill="#d9b8a6"/><path d="M10 150 L390 150 M70 80 q10 30 0 70 M330 80 q-10 30 0 70" stroke-width="1.4"/>
      <path d="M166 80 L200 68 L234 80 M200 68 L200 82" fill="${PAPER}"/><path d="M174 76 l18 -5 M208 71 l18 5" stroke-width="1"/>
      <path d="M96 78 l18 0 M300 78 l14 -6" stroke-width="1.6"/>
    </g>`, 'scene');
}

// --- ink monsters ---------------------------------------------------------------------------------

/** An ink creature, different for every page it grew out of; `fed` makes it bigger and spikier. */
export function monster(key, fed = 0) {
  const r = rng(seedOf(key));
  const id = `m${seedOf(key) % 100000}`;
  const body = r.pick(['blob', 'tall', 'spiky', 'wide']);
  const n = body === 'spiky' ? 14 : 11;
  const grow = 1 + fed * 0.16;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const spike = body === 'spiky' || fed ? (i % 2 ? 10 + fed * 6 : 0) : 0;
    const rad = (34 + r.int(10) + spike) * grow;
    const sx = body === 'wide' ? 1.25 : body === 'tall' ? 0.78 : 1;
    const sy = body === 'tall' ? 1.15 : body === 'wide' ? 0.75 : 0.85;
    return [60 + Math.cos(a) * rad * sx, 66 + Math.sin(a) * rad * sy];
  });
  const d = pts.map(([x, y], i) => {
    const [nx, ny] = pts[(i + 1) % n];
    return `${i ? '' : `M${x.toFixed(1)} ${y.toFixed(1)}`} Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + nx) / 2).toFixed(1)} ${((y + ny) / 2).toFixed(1)}`;
  }).join(' ') + 'Z';
  const drips = Array.from({ length: 2 + r.int(3) }, () => {
    const x = 34 + r.int(52);
    return `<path d="M${x} ${96 + fed * 4} q2 ${10 + r.int(12)} 0 ${16 + r.int(12)}" stroke="${INK}" stroke-width="${3 + r.int(3)}" stroke-linecap="round" fill="none"/>`;
  }).join('');
  const eyes = 1 + r.int(3) + (fed ? 1 : 0);
  const eye = (x, y, s) => `<circle cx="${x}" cy="${y}" r="${7 * s}" fill="${PAPER}"/><circle cx="${x + 1.5}" cy="${y + 1}" r="${3 * s}" fill="${INK}"/>`;
  const eyeRow = Array.from({ length: eyes }, (_, i) => eye(60 + (i - (eyes - 1) / 2) * 18, 58 - (i % 2) * 6, i % 2 ? 0.75 : 1)).join('');
  // Angry brows over the eye row: these are misconceptions, they do not smile.
  const half = ((eyes - 1) / 2) * 18 + 10;
  const brows = `<path d="M${60 - half} ${42 - fed * 2} L${54} ${48} M${60 + half} ${42 - fed * 2} L${66} ${48}" stroke="${PAPER}" stroke-width="3" stroke-linecap="round"/>`;
  const mouth = fed
    ? `<path d="M44 82 l6 6 l6 -6 l6 6 l6 -6 l6 6 l6 -6" stroke="${PAPER}" stroke-width="2.4" fill="none" stroke-linejoin="round"/>`
    : r.pick([
      `<path d="M46 86 q14 -9 28 0" stroke="${PAPER}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`,
      `<path d="M48 80 q12 -2 24 4 l-6 4 l-4 -4" stroke="${PAPER}" stroke-width="2.2" fill="none" stroke-linejoin="round"/>`,
      `<path d="M47 78 h26 q-2 12 -13 12 q-11 0 -13 -12z" fill="${PAPER}"/><path d="M52 78 l3 5 l3 -5 M62 78 l3 5 l3 -5" fill="${INK}"/>`,
    ]);
  const horns = r.int(2) === 0 || fed > 1 ? `<path d="M40 ${36 - fed * 4} l-6 -16 l14 10 M80 ${36 - fed * 4} l6 -16 l-14 10" fill="${INK}" stroke="${INK}" stroke-width="2"/>` : '';
  const arms = r.int(2) ? `<path d="M${22 - fed * 3} 70 q-12 6 -14 18 M${98 + fed * 3} 70 q12 6 14 18" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round"/>` : '';
  return svg('-10 -10 140 150', `${DEFS(id)}<g class="ink-body" filter="url(#wobble-${id})">
    ${horns}${arms}<path d="${d}" fill="${INK}"/>${drips}${eyeRow}${brows}${mouth}</g>`, `ink-monster ${fed ? 'fed' : ''}`);
}

/** A rubber-stamp seal ring: red for bias, torn and missing pages, green for clean and saved. Words are DOM text. */
export function seal(kind) {
  const color = kind === 'bias' || kind === 'torn' || kind === 'missing' ? '#9e3b2b' : '#50654c';
  return svg('0 0 100 100', `<g fill="none" stroke="${color}" opacity="0.85">
    <circle cx="50" cy="50" r="44" stroke-width="5"/><circle cx="50" cy="50" r="36" stroke-width="1.5" stroke-dasharray="3 3"/></g>`, 'seal-ring');
}

/** An ink check mark drawn stroke by stroke (animated by CSS). */
export function check() {
  return svg('0 0 60 60', `<path d="M10 32 L25 46 L52 12" fill="none" stroke="#50654c" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/>`, 'ink-check');
}
