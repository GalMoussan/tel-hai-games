// ליל הארכיון in ink & paper: art drawn in code (SVG), handed to CSS as data URIs so the browser
// decodes each picture once (the screen redraws ten times a second). No text is ever drawn here.
import { rng, seedOf } from '../../../kit/rng.js';

const INK = '#2e3532';
const PAPER = '#f5e6c5';
const uri = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
const memo = new Map();
const once = (key, make) => memo.get(key) ?? memo.set(key, make()).get(key);
const WOBBLE = `<filter id="w"><feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="5"/><feDisplacementMap in="SourceGraphic" scale="3"/></filter>`;

/** A closed, lumpy ink outline around (cx, cy). */
function lump(r, cx, cy, rad, n, spike = 0) {
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const k = rad * (0.78 + r.next() * 0.4) + (i % 2 ? spike : 0);
    return [cx + Math.cos(a) * k, cy + Math.sin(a) * k * 0.82];
  });
  return pts.map(([x, y], i) => {
    const [nx, ny] = pts[(i + 1) % n];
    return `${i ? '' : `M${x.toFixed(1)} ${y.toFixed(1)}`} Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + nx) / 2).toFixed(1)} ${((y + ny) / 2).toFixed(1)}`;
  }).join(' ') + 'Z';
}

/**
 * The ink creature clinging to a misfiled note: a blot with eyes, different per note. A blot that was
 * split by a misfile is spikier and angrier.
 */
export function blotArt(key, angry = false) {
  return once(`blot:${key}:${angry}`, () => {
    const r = rng(seedOf(key));
    const drips = Array.from({ length: 2 + r.int(2) }, () => {
      const x = 20 + r.int(24);
      return `<path d="M${x} 44 q2 ${6 + r.int(8)} 0 ${10 + r.int(8)}" stroke="${INK}" stroke-width="${2.5 + r.int(2)}" stroke-linecap="round" fill="none"/>`;
    }).join('');
    const eye = (x, y) => `<circle cx="${x}" cy="${y}" r="5.5" fill="${PAPER}"/><circle cx="${x - 1}" cy="${y + 1}" r="2.4" fill="${INK}"/>`;
    const brows = angry ? `<path d="M19 18 l9 4 M45 18 l-9 4" stroke="${PAPER}" stroke-width="2.6" stroke-linecap="round"/>` : '';
    const mouth = angry ? `<path d="M24 37 l4 -3 l4 3 l4 -3 l4 3" stroke="${PAPER}" stroke-width="2" fill="none"/>` : `<path d="M26 36 q6 3 12 0" stroke="${PAPER}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
    return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs>${WOBBLE}</defs><g filter="url(#w)">
      <path d="${lump(r, 32, 28, 20, angry ? 14 : 11, angry ? 6 : 0)}" fill="${INK}"/>${drips}${eye(25, 25)}${eye(40, 24)}${brows}${mouth}</g></svg>`);
  });
}

/** The splash a filed note leaves for a moment. */
export function splatArt(key) {
  return once(`splat:${key}`, () => {
    const r = rng(seedOf(`splat:${key}`));
    const dots = Array.from({ length: 7 }, () => `<circle cx="${10 + r.int(44)}" cy="${10 + r.int(44)}" r="${1.5 + r.int(4)}" fill="${INK}"/>`).join('');
    return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="${lump(r, 32, 32, 16, 16, 7)}" fill="${INK}" opacity="0.85"/>${dots}</svg>`);
  });
}

/** Shelves of the night archive behind the lanes: one tile, repeated. */
export function shelvesArt() {
  return once('shelves', () => uri(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="120" viewBox="0 0 180 120"><defs>${WOBBLE}</defs>
    <g fill="none" stroke="#e9d7ae" stroke-opacity="0.09" stroke-width="2" filter="url(#w)">
      <path d="M0 118 H180 M0 58 H180"/>
      ${[8, 22, 34, 52, 64, 80, 98, 110, 128, 146, 160].map((x, i) => `<path d="M${x} ${i % 3 ? 116 : 112} V${78 + (i * 7) % 18} H${x + 10 + (i % 2) * 3} V${i % 3 ? 116 : 112}"/>`).join('')}
      ${[14, 40, 70, 104, 132, 158].map((x, i) => `<path d="M${x} 56 V${24 + (i * 5) % 12} H${x + 14} V56"/>`).join('')}
    </g></svg>`));
}

/** The ink pot on the desk: how full it is, as a picture (the number stays in the DOM). */
export function inkPot(share) {
  const level = Math.round(Math.max(0, Math.min(1, share)) * 10);
  return once(`pot:${level}`, () => {
    const top = 34 - level * 2.2;
    return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 44"><defs><clipPath id="c"><path d="M8 16 Q6 40 10 41 H30 Q34 40 32 16 Z"/></clipPath></defs>
      <rect x="0" y="${top}" width="40" height="44" fill="#26304a" clip-path="url(#c)"/>
      <path d="M8 16 Q6 40 10 41 H30 Q34 40 32 16 Z M13 16 V9 H27 V16" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M11 9 H29" stroke="${INK}" stroke-width="3" stroke-linecap="round"/></svg>`);
  });
}

/**
 * The archivist at the desk. mood: 'calm' | 'duck' (a blot is close) | 'cheer' (a chain) | 'inked'
 * (a stain reached the desk).
 */
export function archivist(mood) {
  return once(`arch:${mood}`, () => {
    const x = 40;
    const y = mood === 'duck' ? 40 : 26;
    const arms = {
      calm: `M${x} ${y + 18} L${x - 12} ${y + 30} M${x} ${y + 18} L${x + 12} ${y + 30}`,
      duck: `M${x} ${y + 14} L${x - 14} ${y + 2} M${x} ${y + 14} L${x + 14} ${y + 2}`,
      cheer: `M${x} ${y + 16} L${x - 14} ${y - 2} M${x} ${y + 16} L${x + 14} ${y - 2}`,
      inked: `M${x} ${y + 18} L${x - 12} ${y + 8} M${x} ${y + 18} L${x + 12} ${y + 30}`,
    }[mood];
    const face = mood === 'cheer' ? `<path d="M${x - 3} ${y + 3} q3 3 6 0" stroke-width="1.4"/>`
      : mood === 'duck' ? `<path d="M${x - 4} ${y - 1} l2 1 M${x + 4} ${y - 1} l-2 1 M${x - 2} ${y + 4} h4" stroke-width="1.4"/>` : '';
    const splash = mood === 'inked' ? `<path d="M${x + 2} ${y - 6} q6 2 3 8 q-6 1 -7 -4z" fill="${INK}" stroke="none"/>` : '';
    return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 90"><defs>${WOBBLE}</defs>
      <g fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" filter="url(#w)">
        <circle cx="${x}" cy="${y}" r="8" fill="${PAPER}"/><path d="M${x - 9} ${y - 3} q9 -11 18 0"/>
        <path d="M${x - 6} ${y + 1} h4 M${x + 2} ${y + 1} h4" stroke-width="1.2"/>
        <path d="M${x} ${y + 8} V${Math.min(y + 40, 74)}"/><path d="${arms}"/>${face}${splash}
        <path d="M6 76 H74 M14 76 V88 M66 76 V88"/></g></svg>`);
  });
}
