// יומן שדה — view. All rules live in sim.js; this file shows the state, animates what happened and
// sends actions. window.game.version increases once per applied action (tests wait on it).
import { play as sound, soundToggle, unlock } from '../../kit/audio.js';
import { h } from '../../kit/dom.js';
import { registerOffline } from '../../kit/offline.js';
import { courseParam, loadPack } from '../../kit/packs.js';
import { recordConcept, recordGame } from '../../kit/progress.js';
import { aiNote, feedbackLink, hubLink } from '../../kit/share.js';
import { onFirstGesture, preventZoom } from '../../kit/shell.js';
import { dayMonth, renderText, short } from '../../kit/text.js';
import { legal, newRun, RULES, step } from './sim.js';
import { check, committeeScene, monster, PLACE_NAMES, placeFor, scene, seal } from './style/art.js';

preventZoom();
onFirstGesture(unlock);
const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
// The ink & paper look is the default; ?style=greybox shows the bare layout.
const ink = params.get('style') !== 'greybox';
document.body.classList.toggle('ink', ink);
const course = courseParam(params);
const STORE = `lesson-games.roguelite.${course}`;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MS = reduced ? 0 : 1;

// wrong: misses per situation; hints: clues asked for; note: why the last play was wrong.
const game = { pack: null, state: null, armed: null, focus: 0, floats: [], busy: false, version: 0, coach: null, hinted: new Set(), wrong: new Map(), hints: new Set(), note: null };
window.game = game; // for tests and the agent harness

function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(`${STORE}.${key}`) ?? 'null');
    localStorage.setItem(`${STORE}.${key}`, JSON.stringify(value));
  } catch {
    return null;
  }
}

const card = (id) => game.pack.cards.find((c) => c.id === id);
const situation = (id) => game.pack.situations.find((s) => s.id === id);
const lessonTitle = (id) => game.pack.lessons.find((l) => l.id === id)?.title ?? '';
const wait = (ms) => new Promise((r) => setTimeout(r, ms * MS));
// Card names: the longest word decides the type size (Hebrew words never break mid-word).
const nameEl = (label) => {
  const longest = Math.max(...label.split(/\s+/).map((w) => [...w].length));
  return h('div', { class: `name ${longest > 11 ? 'tighter' : longest > 8 ? 'tight' : ''}` }, label);
};

// --- coach: one-time hints for the first run -----------------------------------------------------
const COACH = {
  start: 'בוחרים קלף מהיד, ואז נוגעים במצב שהוא פותר.',
  trap: 'חותמת הטיה: הקיצור היה חינם, אבל הדף הזה יחזור בוועדה.',
  related: 'מושג קרוב: חלק מהעבודה, והשעון של המצב חוזר תור אחורה.',
  fire: 'המצב התפוצץ: הדף חסר והאמון ירד. כדאי לטפל קודם בשעון הדחוף.',
  reward: 'מה מחכה באתר הבא? הרמזים שלמטה מספרים מה יקרה שם; לוקחים מושגים שיעזרו.',
  committee: 'כל דף מוחתם חזר כטעות שמדברת. המושג הנכון מגרש אותה ומציל את הדף.',
};
// Hints are learned once for the game, not once per course.
const COACHED = 'lesson-games.roguelite.coached';
function coach(key) {
  let seen = [];
  try {
    seen = JSON.parse(localStorage.getItem(COACHED) ?? '[]');
    if (seen.includes(key)) return;
    localStorage.setItem(COACHED, JSON.stringify([...seen, key]));
  } catch {}
  game.coach = COACH[key];
}

// --- actions and what they look and sound like ----------------------------------------------------
async function act(action) {
  if (game.busy || !legal(game.state).some((a) => JSON.stringify(a) === JSON.stringify(action))) return;
  game.busy = true;
  const next = step(game.pack, game.state, action);
  try {
    if (ink) await animate(action, next.events);
  } finally {
    game.state = next;
    game.armed = null;
    game.floats = feedback(next.events, next);
    game.coach = null;
    for (const e of next.events) {
      if (e.type === 'stamp') coach('trap');
      if (e.type === 'play' && e.fit === 'related') coach('related');
      if (e.type === 'fire') coach('fire');
      // A play that was not the right one earns that situation's cues (shown from רגיל up).
      if ((e.type === 'play' && e.fit !== 'best') || e.type === 'rushed') game.hinted.add(e.target);
    }
    learnFrom(next);
    track(next);
    if (next.phase === 'reward') coach('reward');
    // A win moves the next run one level up; the setup screen still lets the player choose.
    if (next.phase === 'won' && next.tier < 3) store('tier', next.tier + 1);
    if (next.phase === 'committee') coach('committee');
    if (next.phase === 'site' && game.focus >= next.active.length) game.focus = 0;
    // Keep the page that was just played wrong open, so its explanation is in view.
    const noted = (next.phase === 'committee' ? next.monsters : next.active).findIndex((t) => t.id === game.note?.target);
    if (noted >= 0) game.focus = noted;
    store('run', next);
    game.version += 1;
    game.busy = false;
    render();
  }
}

/**
 * Progress for the course's home screen. Each play answers "which concept does this page need?": right
 * when the card was that concept (also when it was played without enough time), wrong otherwise. A
 * finished run is recorded once, when the state turns won or lost.
 */
function track(next) {
  const rushed = new Set(next.events.filter((e) => e.type === 'rushed').map((e) => e.target));
  for (const e of next.events) {
    if (e.type === 'play') recordConcept(course, situation(e.target).best, e.fit === 'best' || rushed.has(e.target));
  }
  if (next.phase !== 'won' && next.phase !== 'lost') return;
  const { intact, total } = next.result;
  recordGame(course, 'roguelite', {
    won: next.phase === 'won',
    score: (next.phase === 'won' ? 100 : 0) + next.tier * 20 + intact * 3,
    summary: `${next.phase === 'won' ? 'ניצחון' : 'הפסד'} · ${intact}/${total} דפים · רמה ${['קל', 'רגיל', 'קשה', 'קשה מאוד'][next.tier]}`,
  });
}

// --- a wrong play teaches: why it was wrong, a clue, and after two misses on a page, the answer ----
const REVEAL_AFTER = 2;
function learnFrom(next) {
  game.note = null;
  const rushed = new Set(next.events.filter((e) => e.type === 'rushed').map((e) => e.target));
  for (const e of next.events) {
    // A right card played without enough time is not a wrong answer.
    if (e.type !== 'play' || e.fit === 'best' || rushed.has(e.target)) continue;
    game.wrong.set(e.target, (game.wrong.get(e.target) ?? 0) + 1);
    game.note = { target: e.target, card: e.card, fit: e.fit, phase: next.phase };
  }
}
const revealed = (id) => (game.wrong.get(id) ?? 0) >= REVEAL_AFTER;
const bestWhy = (sit) => sit.bestWhy.replace(new RegExp(`^${card(sit.best).label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[—:-]?\\s*`), '');

/** Why the card was wrong, in the course's own words. */
function whyWrong({ target, card: cardId, fit }) {
  const sit = situation(target);
  const c = card(cardId);
  if (fit === 'trap') return `«${c.label}» הוא הקיצור המפתה כאן: ${sit.trapWhy}`;
  if (fit === 'related') return `«${c.label}» קרוב, אבל רק עוזר חלקית: הוא לא מה שהמצב הזה צריך.`;
  return `«${c.label}» לא מתאים כאן. ${c.label} = ${short(c.definition, 90)}`;
}
/** A clue that narrows the choice without naming the answer: the right concept's family. */
function clue(sit) {
  const family = categoryOf(card(sit.best));
  return family ? `רמז: המושג הנכון שייך ל«${family}».` : `רמז: חפשו מושג שמסביר את זה: ${sit.cues.join(' · ')}.`;
}

/** What a page shows under its text: the last mistake's explanation, then the clue or the answer. */
function teach(t, inHand) {
  const sit = situation(t.id);
  const lines = [];
  if (game.note?.target === t.id) lines.push(h('div', { class: 'why-wrong' }, whyWrong(game.note)));
  if (revealed(t.id)) {
    lines.push(h('div', { class: 'truth' }, `התשובה: «${card(sit.best).label}» — ${bestWhy(sit)}`));
    const where = !inHand ? 'הקלף הזה לא ביד עכשיו: אפשר להחזיק את השעון במושג קרוב ולחכות לו.'
      : game.state.points >= 2 ? 'הקלף מסומן ביד.'
        : 'הקלף מסומן ביד, אבל מושג נכון עולה 2 זמן: עם פחות הוא יעבוד רק חלקית.';
    lines.push(h('div', { class: 'truth-where' }, where));
  } else if (game.wrong.has(t.id) || game.hints.has(t.id)) {
    lines.push(h('div', { class: 'clue' }, clue(sit)));
  }
  const ask = !revealed(t.id) && !game.wrong.has(t.id) && !game.hints.has(t.id)
    ? h('button', { class: 'btn quiet hint-btn', 'data-check': 'hint', onclick: (e) => { e.stopPropagation(); game.hints.add(t.id); sound('pen'); render(); } }, 'רמז')
    : null;
  if (!lines.length) return ask;
  return h('div', { class: 'teach' }, ...lines);
}

/** A wrong play on a page that already left (a stamped shortcut): explained above the pages. */
function goneNote() {
  const n = game.note;
  if (!n || game.state.phase !== 'site' || game.state.active.some((t) => t.id === n.target)) return null;
  return h('div', { class: 'teach gone', role: 'status' },
    h('div', { class: 'why-wrong' }, whyWrong(n)),
    h('div', { class: 'clue' }, 'הדף נכנס ליומן עם חותמת. בוועדה הוא יחזור, ושם אפשר לתקן אותו.'));
}

/** Play the events on the screen that is still showing the previous state, then render the next. */
async function animate(action, events) {
  const targets = [...app.querySelectorAll('[data-check=target]')];
  const targetEl = (id) => targets.find((el) => el.dataset.id === id);
  if (action.type === 'play') {
    const from = app.querySelectorAll('[data-check=card]')[action.card];
    const to = targets[action.target];
    if (from && to && !reduced) {
      sound('paper');
      const a = from.getBoundingClientRect();
      const b = to.getBoundingClientRect();
      const ghost = from.cloneNode(true);
      Object.assign(ghost.style, { position: 'fixed', left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px`, margin: 0, zIndex: 50 });
      document.body.append(ghost);
      from.style.visibility = 'hidden';
      await ghost.animate([
        { transform: 'translate(0,0) rotate(0) scale(1)', opacity: 1 },
        { transform: `translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - a.height / 2}px) rotate(-8deg) scale(0.45)`, opacity: 0.2 },
      ], { duration: 280, easing: 'cubic-bezier(.22,.75,.27,1)' }).finished;
      ghost.remove();
    }
  }
  const steps = [];
  for (const e of events) {
    const el = targetEl(e.target);
    if (!el) continue;
    if (e.type === 'stamp' || e.type === 'clean' || e.type === 'banish') {
      const bad = e.type === 'stamp';
      const overlay = h('div', { class: 'stamp-overlay' },
        bad ? h('div', { class: 'seal' }, seal('bias'), h('span', { class: 'stamp-word bias' }, 'הטיה')) : check());
      el.append(overlay);
      sound(bad ? 'stamp' : 'chime');
      steps.push(overlay.animate(bad
        ? [{ transform: 'scale(2.4) rotate(-30deg)', opacity: 0 }, { transform: 'scale(1) rotate(-12deg)', opacity: 1 }]
        : [{ opacity: 0 }, { opacity: 1 }], { duration: bad ? 180 : 250, easing: 'ease-in', fill: 'forwards' }).finished);
      if (e.type === 'banish') steps.push(el.querySelector('.ink-monster')?.animate([{ transform: 'scale(1)', filter: 'blur(0)', opacity: 1 }, { transform: 'scale(0.2) translateY(30px)', filter: 'blur(6px)', opacity: 0 }], { duration: 420, fill: 'forwards' }).finished);
    } else if (e.type === 'feed') {
      sound('growl');
      steps.push(el.querySelector('.ink-monster')?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1.15)' }], { duration: 420 }).finished);
    } else if (e.type === 'hold' || (e.type === 'play' && e.fit === 'related')) {
      sound('pen');
      steps.push(el.querySelector('.clock')?.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-4deg)' }, { transform: 'rotate(3deg)' }, { transform: 'rotate(0)' }], { duration: 300 }).finished);
    } else if (e.type === 'miss' || e.type === 'rushed') {
      steps.push(el.animate(SHAKE, { duration: 300 }).finished);
    } else if (e.type === 'fire' || e.type === 'gap') {
      sound('knock');
      steps.push(el.animate([...SHAKE, { backgroundColor: '#e9b9a9' }], { duration: 420 }).finished);
    } else if (e.type === 'tear') {
      sound('tear');
      steps.push(el.animate([{ clipPath: 'inset(0 0 0 0)', transform: 'rotate(0)' }, { clipPath: 'inset(0 0 0 50%)', transform: 'rotate(4deg) translateY(12px)', opacity: 0.2 }], { duration: 480, fill: 'forwards' }).finished);
    }
  }
  await Promise.all(steps.filter(Boolean));
  if (steps.length) await wait(260);
}
const SHAKE = [{ transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }];

const FLOAT = {
  clean: ['דף נקי', 'good'], stamp: ['חותמת הטיה', 'bad'], hold: ['השעון חוזר תור אחורה', 'warn'], miss: ['לא קשור למצב', 'bad'],
  rushed: ['לא נשאר זמן: רק חלק מהעבודה', 'warn'], fire: ['המצב התפוצץ', 'bad'], banish: ['הדף ניצל', 'good'], feed: ['הטעות גדלה', 'bad'],
  tear: ['דף נקרע', 'bad'], gap: ['שאלה בלי תשובה', 'bad'],
};
/** What happened, as short notes: on the page it happened to, or in the tray when that page is gone. */
function feedback(events, next) {
  const present = new Set((next.phase === 'committee' ? next.monsters : next.active).map((t) => t.id));
  const out = [];
  const note = (target, text, tone) => out.push({ target: present.has(target) ? target : null, text, tone });
  for (const e of events) {
    // Every play says what it cost, so the time ladder is learned from play, not from a rule text.
    if (e.type === 'play') note(e.target, e.cost ? `−${e.cost} זמן` : 'בלי זמן', e.fit === 'trap' ? 'bad' : 'warn');
    if (e.type === 'play' && e.fit === 'related') note(e.target, 'מושג קרוב: חלק מהעבודה', 'warn');
    else if (FLOAT[e.type] && e.target) note(e.target, FLOAT[e.type][0], FLOAT[e.type][1]);
    else if (e.type === 'momentum') out.push({ target: null, text: 'מומנטום: +1 זמן', tone: 'good' });
  }
  return out;
}

function tap(kind, index) {
  if (game.busy) return;
  if (kind === 'card') {
    game.armed = game.armed === index ? null : index;
    if (game.armed != null) sound('paper');
    return render();
  }
  if (game.armed == null) {
    // Without a card in hand, tapping a page brings it into focus to read it.
    if (game.focus !== index) {
      game.focus = index;
      return render();
    }
    return pulse('קודם בוחרים קלף מהיד');
  }
  act({ type: 'play', card: game.armed, target: index });
}

function pulse(message) {
  const hint = app.querySelector('.hint');
  if (hint) renderText(hint, message);
}

// --- screens --------------------------------------------------------------------------------------
function render() {
  const s = game.state;
  if (!s) return renderSetup();
  if (s.phase === 'site' || s.phase === 'committee') return renderTable();
  if (s.phase === 'reward') return renderReward();
  return renderEnd();
}

function hud(title) {
  const s = game.state;
  return h('div', { class: 'bar hud' },
    h('button', { class: 'btn', 'data-check': 'back', 'aria-label': 'יציאה', onclick: () => { if (confirm('לעזוב את הריצה?')) { game.state = null; store('run', null); render(); } } }, '→'),
    h('h1', { class: 'title' }, title),
    h('span', { class: 'meter', title: 'אמון' }, `אמון ${Math.max(0, s.trust)}`),
    s.phase === 'site' || s.phase === 'committee'
      ? h('span', { class: 'meter time', 'aria-label': `זמן ${s.points}` }, 'זמן', h('span', { class: 'points' }, Array.from({ length: RULES.points }, (_, i) => h('i', { class: i < s.points ? '' : 'used' }))))
      : null,
    h('span', { class: 'meter' }, `דפים ${s.pages.filter((p) => p.kind === 'clean' || p.kind === 'saved').length}`));
}

function coachBanner() {
  if (!game.coach) return null;
  const text = game.coach;
  return h('div', { class: 'coach', role: 'status', onclick: (e) => { game.coach = null; e.currentTarget.remove(); } }, text);
}

function renderSetup() {
  const chosen = new Set(store('lessons') ?? game.pack.lessons.slice(0, 3).map((l) => l.id));
  let tier = Number(params.get('tier') ?? store('tier') ?? 0);
  const levels = ['קל', 'רגיל', 'קשה', 'קשה מאוד'].map((name, i) => h('label', { class: 'lesson-pick' },
    h('input', { type: 'radio', name: 'tier', checked: i === tier, onchange: () => (tier = i) }), h('span', {}, name)));
  const list = game.pack.lessons.map((l) => h('label', { class: 'lesson-pick' },
    h('input', { type: 'checkbox', checked: chosen.has(l.id), onchange: (e) => (e.target.checked ? chosen.add(l.id) : chosen.delete(l.id)) }),
    h('span', {}, l.title), h('span', { class: 'n' }, dayMonth(l.date))));
  app.replaceChildren(h('div', { class: 'screen' },
    h('div', { class: 'bar hud' }, h('h1', { class: 'title' }, 'יומן שדה'), soundToggle()),
    h('div', { class: 'scroll' },
      h('p', { class: 'big' }, game.pack.course.name),
      aiNote(),
      h('p', { class: 'muted' }, 'שלושה אתרי שדה ואז ועדה. מושג נכון: 2 זמן. מושג קרוב: 1. קיצור מפתה: חינם, אבל הוועדה תקרא כל דף.'),
      h('p', {}, 'אילו שיעורים בריצה?'),
      list,
      h('p', {}, 'רמת קושי'),
      levels,
      h('div', { class: 'share-row' }, hubLink(course), feedbackLink(game.pack.course.name, 'יומן שדה'))),
    h('div', { class: 'tray' }, h('button', { class: 'btn primary', 'data-check': 'start', onclick: () => {
      unlock();
      const lessons = [...chosen];
      store('lessons', lessons);
      store('tier', tier);
      const seed = Number(params.get('seed')) || Math.floor(Math.random() * 1e9);
      game.state = newRun({ pack: game.pack, lessons, seed, tier });
      game.focus = 0;
      game.hinted = new Set();
      game.wrong = new Map();
      game.hints = new Set();
      game.note = null;
      coach('start');
      game.version += 1;
      render();
    } }, 'יוצאים לשדה'))));
}

function clock(t, committee) {
  const n = t.countdown;
  const sit = situation(t.id);
  // A site clock says who loses patience and what they lose, when the case has stage lines.
  const what = committee
    ? (t.kind === 'bias' ? `הדף נקרע, −${RULES.tearDamage} אמון` : `−${RULES.gapDamage} אמון`)
    : `${sit.who && sit.stakes ? `${sit.who} ${sit.stakes}` : 'הסבלנות נגמרת'}, −${RULES.fireDamage} אמון`;
  return h('span', { class: `clock ${n <= 1 ? 'urgent' : ''}` }, n <= 1 ? `בסוף התור: ${what}` : `עוד ${n} תורות: ${what}`);
}

// Cut at a word, drop trailing punctuation, then the ellipsis.
const hasHebrew = (text) => /[\u0590-\u05ff]/.test(text ?? '');
// The small line under a card name: a short English gloss, or the Hebrew term for a Latin-only name.
const gloss = (c) => {
  if (!hasHebrew(c.label) && hasHebrew(c.term) && c.term !== c.label && [...c.term].length <= 22) return h('div', { class: 'he' }, c.term);
  if (!c.english || [...c.english].length > 22 || !hasHebrew(c.label)) return null;
  // One style for glosses: lower case, except acronyms and names.
  return h('div', { class: 'en' }, c.english.replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase()));
};
const categoryOf = (c) => game.pack.categories.find((g) => c.categories?.includes(g.id))?.name;
// Each site's place comes from its situations' words; a site with no telling words gets the course's.
let coursePlace = null;
const placeOf = (site) => {
  coursePlace ??= placeFor(game.pack.situations.map((s) => s.text), game.pack.course.slug);
  return placeFor(site.situations.map((id) => situation(id).text), site.lesson, coursePlace);
};

function renderTable() {
  const s = game.state;
  const committee = s.phase === 'committee';
  const targets = committee ? s.monsters : s.active;
  const site = s.sites[s.siteIndex];
  const place = committee ? null : placeOf(site);
  const title = committee ? 'הוועדה' : `אתר ${s.siteIndex + 1}: ${PLACE_NAMES[place]}`;
  // The journal so far, under the scene: stamped pages are debt the committee will collect.
  const stamped = s.pages.filter((p) => p.kind === 'biased').length;
  const ledger = committee
    ? `${targets.length === 1 ? 'דף אחד בסכנה' : `${targets.length} דפים בסכנה`}`
    : [lessonTitle(site.lesson), `ביומן: ${s.pages.filter((p) => p.kind === 'clean').length} נקיים`, stamped ? `${stamped} מוחתמים` : null].filter(Boolean).join(' · ');
  const focus = Math.min(game.focus, targets.length - 1);
  // After two misses on the page in focus, its right card is marked in the hand (the owner's choice:
  // being stuck teaches nothing). Before that, nothing on a card hints at what it does.
  const truthCard = targets[focus] && revealed(targets[focus].id) ? situation(targets[focus].id).best : null;
  const items = targets.map((t, i) => {
    const sit = situation(t.id);
    const floats = game.floats.filter((f) => f.target === t.id).map((f) => h('span', { class: `float ${f.tone}` }, f.text));
    const focused = i === focus;
    // A missing page comes back as an open question about it; a stamped one as the misconception.
    const says = t.kind === 'bias' ? `«${sit.belief}»` : `«ומה עם זה? ${short(sit.text, 70)}»`;
    const body = committee
      ? focused
        ? [ink ? monster(`${t.id}:${t.page}`, t.fed) : null, h('div', { class: 'says' }, says), h('div', { class: 'from' }, t.kind === 'bias' ? `מדף מוחתם: ${short(sit.text, 60)}` : 'מדף חסר')]
        : [h('div', { class: 'text compact' }, `${t.kind === 'bias' ? 'הטיה' : 'שאלה'}: ${short(t.kind === 'bias' ? sit.belief : sit.text, 40)}`)]
      : focused
        ? [h('div', { class: 'text' }, sit.text), s.tier === 0 || game.hinted.has(t.id) ? h('div', { class: 'cues' }, sit.cues.map((c) => h('span', { class: 'cue' }, c))) : null]
        : [h('div', { class: 'text compact' }, short(sit.text))];
    return h('div', { class: `target ${committee ? 'monster' : ''} ${focused ? 'focused' : 'folded'} ${game.armed != null ? 'armed' : ''}`, 'data-check': 'target', 'data-id': t.id, role: 'button', onclick: () => tap('target', i) },
      ...body,
      h('div', { class: 'row' }, clock(t, committee), committee ? null : h('span', { class: 'databar' }, Array.from({ length: RULES.bar }, (_, k) => h('i', { class: k < t.bar ? 'on' : '' })))),
      focused ? teach(t, s.hand.includes(sit.best)) : null,
      floats.length ? h('div', { class: 'floats' }, floats) : null);
  });
  const hand = s.hand.map((id, i) => {
    const c = card(id);
    return h('div', { class: `card ${game.armed === i ? 'lifted' : ''} ${id === truthCard ? 'truth' : ''}`, 'data-check': 'card', role: 'button', onclick: () => tap('card', i) }, nameEl(c.label), gloss(c));
  });
  const general = game.floats.filter((f) => !f.target).map((f) => f.text).join(' · ');
  const mood = (t) => (t.countdown <= 1 ? 'annoyed' : t.countdown <= 2 ? 'waiting' : 'calm');
  app.replaceChildren(h('div', { class: 'screen' },
    hud(title),
    h('div', { class: 'scroll' },
      coachBanner(),
      goneNote(),
      ink ? h('div', { class: 'scene-wrap' }, committee ? committeeScene(targets.map(mood), `committee:${s.seed}`) : scene(place, s.active.map(mood), site.lesson)) : null,
      h('p', { class: `site-lesson ${stamped && !committee ? 'debt' : 'muted'}` }, ledger),
      items),
    h('div', { class: 'tray' },
      h('div', { class: 'hand', 'data-check': 'hand' }, hand),
      h('div', { class: 'actions' },
        h('span', { class: 'hint' }, general || (game.armed == null ? 'בוחרים קלף · נכון 2 זמן · קרוב 1 · קיצור 0' : 'ועכשיו נוגעים במצב')),
        h('button', { class: 'btn', 'data-check': 'end-turn', onclick: () => act({ type: 'end' }) }, 'סיום תור')))));
}

function renderReward() {
  const s = game.state;
  const next = s.sites[s.siteIndex + 1];
  const cues = next.situations.flatMap((id) => situation(id).cues);
  app.replaceChildren(h('div', { class: 'screen' },
    hud('הכנה לאתר הבא'),
    h('div', { class: 'scroll' },
      coachBanner(),
      h('p', { class: 'big' }, `האתר הבא: ${PLACE_NAMES[placeOf(next)]} · ${lessonTitle(next.lesson)}`),
      h('div', { class: 'route' }, cues.map((c) => h('span', { class: 'cue' }, c))),
      h('p', {}, `לוקחים ${s.reward.picks} מהמדף:`),
      // Shelf cards show name and topic only: a definition would repeat the cue words above.
      h('div', { class: 'offers' }, s.reward.options.map((o, i) => (o.type === 'draft'
        ? h('div', { class: 'card', role: 'button', 'data-check': 'offer', onclick: () => act({ type: 'pick', option: i }) }, nameEl(card(o.card).label), gloss(card(o.card)), categoryOf(card(o.card)) ? h('div', { class: 'rule' }, categoryOf(card(o.card))) : null)
        : h('div', { class: 'card', role: 'button', 'data-check': 'offer', onclick: () => act({ type: 'pick', option: i }) }, h('div', { class: 'name' }, 'מנוחה'), h('div', { class: 'rule' }, `+${o.trust} אמון`))))))));
}

function renderEnd() {
  const s = game.state;
  const won = s.phase === 'won';
  const reason = s.result.reason === 'trust' && s.result.at === 'committee' ? 'הוועדה איבדה בך אמון'
    : { published: 'המאמר התקבל', rejected: 'הוועדה דחתה את העבודה', trust: 'איבדת את האמון בשדה' }[s.result.reason];
  const count = (kind) => s.pages.filter((p) => p.kind === kind).length;
  const n = (k, one, many) => (k === 1 ? one : `${k} ${many}`);
  const losses = [
    count('torn') && n(count('torn'), 'דף אחד נקרע בוועדה', 'דפים נקרעו בוועדה'),
    count('missing') && n(count('missing'), 'מצב אחד התפוצץ בשדה', 'מצבים התפוצצו בשדה'),
  ].filter(Boolean);
  const cause = won
    ? `${n(count('clean'), 'דף נקי אחד', 'דפים נקיים')}, ${n(count('saved'), 'דף אחד ניצל', 'ניצלו')} בוועדה.`
    : `${losses.join(', ') || 'לא נאספו מספיק דפים'}${s.result.reason === 'trust' && losses.length ? ' — וכל אחד עלה באמון.' : '.'}`;
  // What went wrong is read first: torn, missing and stamped pages before the good ones.
  const order = { torn: 0, missing: 1, biased: 2, saved: 3, clean: 4 };
  const pages = s.pages.slice().sort((a, b) => order[a.kind] - order[b.kind]).map((p) => {
    const sit = situation(p.situation);
    const fine = p.kind === 'clean' || p.kind === 'saved';
    const word = { clean: 'נקי', saved: 'ניצל', torn: 'נקרע', missing: 'חסר', biased: 'הטיה' }[p.kind];
    return h('div', { class: `page ${p.kind}` },
      ink ? h('div', { class: 'seal' }, seal(p.kind === 'biased' ? 'bias' : p.kind), h('span', { class: `stamp-word ${p.kind === 'biased' ? 'bias' : p.kind}` }, word)) : null,
      h('strong', {}, { clean: 'דף נקי', saved: 'דף שניצל בוועדה', torn: 'דף שנקרע', missing: 'דף חסר', biased: 'דף מוחתם' }[p.kind]),
      h('div', {}, sit.text),
      fine ? null : h('div', { class: 'why' }, `מה היה מציל אותו: ${card(sit.best).label} — ${bestWhy(sit)}`),
      sit.cite?.quote ? h('div', { class: 'quote' }, `«${sit.cite.quote}»`, h('span', { class: 'source' }, lessonTitle(sit.cite.lesson))) : null);
  });
  app.replaceChildren(h('div', { class: 'screen' },
    h('div', { class: 'bar hud' }, h('h1', { class: 'title verdict' }, reason)),
    h('div', { class: 'scroll' },
      h('p', { class: 'big' }, `${s.result.intact} דפים שלמים מתוך ${s.result.total}${s.result.needed ? ` (צריך ${s.result.needed})` : ''}`),
      h('p', { class: 'cause' }, cause),
      won && s.tier < 3 ? h('p', { class: 'muted' }, `הריצה הבאה תתחיל ברמה ${['קל', 'רגיל', 'קשה', 'קשה מאוד'][s.tier + 1]}.`) : null,
      pages,
      h('div', { class: 'share-row' }, hubLink(course), feedbackLink(game.pack.course.name, 'יומן שדה'))),
    h('div', { class: 'tray' }, h('div', { class: 'actions' },
      h('button', { class: 'btn primary', 'data-check': 'again', onclick: () => { game.state = null; store('run', null); render(); } }, won ? 'מחקר חדש' : 'לנסות שוב')))));
  sound(won ? 'chime' : 'tear');
}

// --- start ----------------------------------------------------------------------------------------
try {
  game.pack = await loadPack(`${course}.roguelite`);
  if (!game.pack) throw new Error(`אין חבילה לקורס "${course}". הריצו: node cli.mjs pack --skeleton roguelite --course ${course}`);
  const saved = store('run');
  // A saved run is resumed only if every situation and card it uses is still in this pack.
  const fits = (run) => run?.v === 2 && run.sites.every((site) => site.situations.every((id) => situation(id))) && run.deck.every((id) => card(id));
  game.state = saved && fits(saved) && saved.phase !== 'won' && saved.phase !== 'lost' && !params.has('seed') ? saved : null;
  render();
} catch (err) {
  app.replaceChildren(h('p', { class: 'loading' }, err.message));
}

registerOffline();
