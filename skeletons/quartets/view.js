// רביעיות — view. All rules live in sim.js; this file draws the state and turns taps into guesses.
// window.game.version rises once per sent guess (tests wait on it). ?day=YYYY-MM-DD fixes "today";
// ?puzzle=N opens practice puzzle N.
import { play as sound, soundToggle, unlock } from '../../kit/audio.js';
import { h } from '../../kit/dom.js';
import { registerOffline } from '../../kit/offline.js';
import { courseParam, loadPack } from '../../kit/packs.js';
import { recordConcept, recordGame } from '../../kit/progress.js';
import { aiNote, feedbackLink, hubLink } from '../../kit/share.js';
import { onFirstGesture, preventZoom } from '../../kit/shell.js';
import { renderText, short } from '../../kit/text.js';
import { guess, newGame, RULES, shuffle } from './sim.js';

preventZoom();
onFirstGesture(unlock);
const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const course = courseParam(params);
const STORE = `lesson-games.quartets.${course}`;
const NAME = 'רביעיות';
const SQUARES = ['🟨', '🟩', '🟦', '🟪'];

// mode: 'daily' | 'practice'; number: the daily puzzle's number; picked: tiles chosen for the next guess.
const game = { pack: null, hub: false, puzzle: null, state: null, mode: null, number: 0, picked: [], toast: null, version: 0 };
window.game = game;

function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(`${STORE}.${key}`) ?? 'null');
    localStorage.setItem(`${STORE}.${key}`, JSON.stringify(value));
  } catch {
    return null;
  }
}

// --- days -----------------------------------------------------------------------------------------
// Puzzle #1 is the first day of the game; each day has its own puzzle, the same for everyone.
const FIRST_DAY = Date.UTC(2026, 11, 21);
const localISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = params.get('day') ?? localISO();
const dayNumber = (iso) => Math.round((Date.UTC(...iso.split('-').map((x, i) => Number(x) - (i === 1 ? 1 : 0))) - FIRST_DAY) / 86_400_000);
const mod = (a, n) => ((a % n) + n) % n;

const concept = (id) => game.pack.concepts.find((c) => c.id === id);
const tile = (id) => game.puzzle.groups.flatMap((g) => g.tiles).find((t) => t.id === id);

// --- play -----------------------------------------------------------------------------------------
function start(mode) {
  unlock();
  const n = game.pack.puzzles.length;
  const day = dayNumber(today);
  game.mode = mode;
  game.number = day + 1;
  game.picked = [];
  game.toast = null;
  if (mode === 'daily') {
    game.puzzle = game.pack.puzzles[mod(day, n)];
    const saved = store(`day.${today}`);
    game.state = saved?.puzzle === game.puzzle.id ? saved : newGame(game.puzzle, day + 1);
  } else {
    // Practice walks through the other puzzles in order, skipping today's.
    const next = Number(params.get('puzzle') ?? store('practice') ?? 0);
    let index = mod(next, n);
    if (index === mod(day, n)) index = mod(index + 1, n);
    store('practice', index + 1);
    game.puzzle = game.pack.puzzles[index];
    game.state = newGame(game.puzzle, Date.now() % 1e9);
  }
  draw();
}

function tap(id) {
  const at = game.picked.indexOf(id);
  if (at >= 0) game.picked.splice(at, 1);
  else if (game.picked.length < RULES.size) game.picked.push(id);
  sound('paper');
  game.toast = null;
  draw();
}

function send() {
  const next = guess(game.puzzle, game.state, game.picked);
  const say = { 'one-away': 'כמעט! שלושה מתוך הארבעה שייכים יחד', wrong: 'אלה לא ארבעה של אותו מושג', repeat: 'כבר ניסית את הארבעה האלה' };
  for (const e of next.events) {
    if (e.type === 'refused') game.toast = say[e.why] ?? null;
    if (e.type === 'solved') {
      sound('stamp');
      game.picked = [];
      game.toast = null;
      recordConcept(course, e.concept, true);
    }
    if (e.type === 'one-away' || e.type === 'wrong') {
      sound('tear');
      game.toast = say[e.type];
    }
    if (e.type === 'lost') for (const g of e.missed) recordConcept(course, game.puzzle.groups[g].concept, false);
  }
  if (next.events.some((e) => e.type === 'refused')) return draw();
  game.state = next;
  game.version += 1;
  if (game.mode === 'daily') store(`day.${today}`, next);
  if (next.phase !== 'play') {
    const won = next.phase === 'won';
    recordGame(course, 'quartets', { won, score: (won ? 100 : 0) + next.solved.length * 10 - next.mistakes * 5, summary: won ? `כל הרביעיות · ${next.mistakes} טעויות` : `${next.solved.length} מתוך 4 רביעיות` });
    sound(won ? 'chime' : 'tear');
  }
  draw();
}

// --- screens --------------------------------------------------------------------------------------
function draw() {
  if (!game.state) return intro();
  if (game.state.phase !== 'play') return end();
  const s = game.state;
  app.replaceChildren(h('div', { class: 'screen' },
    h('div', { class: 'bar hud' },
      h('button', { class: 'btn', 'data-check': 'back', 'aria-label': 'למסך הפתיחה', onclick: () => { game.state = null; draw(); } }, '→'),
      h('h1', { class: 'title' }, NAME),
      h('span', { class: 'which' }, game.mode === 'daily' ? `פאזל היום מס׳ ${game.number}` : 'תרגול'),
      soundToggle()),
    h('div', { class: 'scroll' },
      s.solved.map((g) => band(game.puzzle.groups[g])),
      h('div', { class: 'grid', 'data-check': 'grid' }, s.order.map((id) => h('button', {
        class: `tile ${game.picked.includes(id) ? 'picked' : ''}`, 'data-check': 'tile', 'data-id': id, 'aria-pressed': String(game.picked.includes(id)),
        onclick: () => tap(id),
      }, tile(id).text))),
      h('div', { class: 'mistakes', 'aria-label': `נשארו ${RULES.mistakes - s.mistakes} טעויות` }, 'טעויות שנשארו:',
        Array.from({ length: RULES.mistakes }, (_, i) => h('i', { class: i < RULES.mistakes - s.mistakes ? 'left' : '' }))),
      h('p', { class: `toast ${game.toast ? 'on' : ''}`, role: 'status' }, game.toast ?? '')),
    h('div', { class: 'tray' }, h('div', { class: 'actions' },
      h('button', { class: 'btn', 'data-check': 'shuffle', onclick: () => { game.state = shuffle(game.state, Date.now() % 1e9); draw(); } }, 'ערבוב'),
      h('button', { class: 'btn', 'data-check': 'clear', disabled: !game.picked.length, onclick: () => { game.picked = []; draw(); } }, 'ביטול'),
      h('button', { class: 'btn primary', 'data-check': 'send', disabled: game.picked.length !== RULES.size, onclick: send }, 'שליחה')))));
}

/** A found (or revealed) four: the concept, its four examples, what it means. */
function band(group, missed = false) {
  const c = concept(group.concept);
  return h('div', { class: `band lvl${group.level} ${missed ? 'missed' : ''}`, 'data-check': 'band' },
    h('strong', {}, c.label),
    h('span', { class: 'tiles' }, group.tiles.map((t) => t.text).join(' · ')),
    h('span', { class: 'def' }, short(c.definition, 120)));
}

function intro() {
  const day = dayNumber(today);
  const done = store(`day.${today}`);
  const finished = done && done.phase !== 'play' && done.puzzle === game.pack.puzzles[mod(day, game.pack.puzzles.length)].id;
  app.replaceChildren(h('div', { class: 'screen' },
    h('div', { class: 'bar hud' }, h('h1', { class: 'title' }, NAME), soundToggle()),
    h('div', { class: 'scroll' },
      h('p', { class: 'big' }, game.pack.course.name),
      aiNote(),
      h('div', { class: 'rules' },
        h('p', {}, '16 דוגמאות מהשיעורים. מאחוריהן מסתתרים 4 מושגים, ולכל מושג 4 דוגמאות.'),
        h('p', {}, 'בוחרים ארבע שהולכות יחד ושולחים. מותר לטעות 4 פעמים.'),
        h('p', {}, 'זהירות: המושגים קרובים זה לזה, ויש דוגמאות שנראות שייכות לשתי רביעיות.')),
      h('div', { class: 'share-row' }, game.hub ? hubLink(course) : null, feedbackLink(game.pack.course.name, NAME))),
    h('div', { class: 'tray' }, h('div', { class: 'actions' },
      h('button', { class: 'btn', 'data-check': 'practice', onclick: () => start('practice') }, 'פאזל תרגול'),
      h('button', { class: 'btn primary', 'data-check': 'start', onclick: () => start('daily') }, finished ? `פאזל היום מס׳ ${day + 1}: התוצאה` : `פאזל היום מס׳ ${day + 1}`)))));
}

function shareText() {
  const head = `${NAME} · ${game.pack.course.name}${game.mode === 'daily' ? ` · #${game.number}` : ''}`;
  return [head, ...game.state.guesses.map((row) => row.map((l) => SQUARES[l]).join(''))].join('\n');
}

async function shareResult(btn) {
  const text = shareText();
  try {
    if (navigator.share) await navigator.share({ text });
    else {
      await navigator.clipboard.writeText(text);
      renderText(btn, 'הועתק');
    }
  } catch {}
}

function end() {
  const s = game.state;
  const won = s.phase === 'won';
  const missed = game.puzzle.groups.map((_, i) => i).filter((i) => !s.solved.includes(i));
  const shareBtn = h('button', { class: 'btn', 'data-check': 'share', onclick: () => shareResult(shareBtn) }, 'שיתוף התוצאה');
  app.replaceChildren(h('div', { class: 'screen' },
    h('div', { class: 'bar hud' },
      h('button', { class: 'btn', 'data-check': 'back', 'aria-label': 'למסך הפתיחה', onclick: () => { game.state = null; draw(); } }, '→'),
      h('h1', { class: 'title' }, won ? (s.mistakes ? 'כל הרביעיות!' : 'בלי אף טעות!') : 'נגמרו הטעויות'),
      soundToggle()),
    h('div', { class: 'scroll' },
      h('div', { class: 'result', 'aria-label': 'הניחושים שלך' }, s.guesses.map((row) => h('div', { class: 'row' }, row.map((l) => h('i', { class: `lvl${l}` }))))),
      s.solved.map((g) => band(game.puzzle.groups[g])),
      missed.length ? h('p', {}, 'אלה הרביעיות שנשארו:') : null,
      missed.map((g) => band(game.puzzle.groups[g], true)),
      aiNote(),
      h('div', { class: 'share-row' }, shareBtn, game.hub ? hubLink(course) : null, feedbackLink(game.pack.course.name, NAME))),
    h('div', { class: 'tray' }, h('div', { class: 'actions' },
      h('button', { class: 'btn primary', 'data-check': 'again', onclick: () => start('practice') }, 'עוד פאזל (תרגול)')))));
}

// --- start ----------------------------------------------------------------------------------------
try {
  game.pack = await loadPack(`${course}.quartets`);
  if (!game.pack) throw new Error(`אין חבילה לקורס "${course}". הריצו: node cli.mjs pack --skeleton quartets --course ${course}`);
  // The way back to the course's home screen, when the course has one (a course whose games are all
  // unlisted doesn't).
  game.hub = Boolean(await loadPack(`${course}.hub`).catch(() => null));
  if (params.has('puzzle')) start('practice');
  else draw();
} catch (err) {
  app.replaceChildren(h('p', { class: 'loading' }, err.message));
}

registerOffline();
