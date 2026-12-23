// ליל הארכיון — view. All rules live in sim.js; this file draws the state, turns taps into actions and
// runs the clock. window.game.version rises once per applied action (tests wait on it).
// ?speed=N runs the clock N times faster (tests), ?seed= / ?tier= fix the night, ?style=greybox shows
// the bare layout instead of ink & paper.
import { play as sound, soundToggle, unlock } from '../../kit/audio.js';
import { h } from '../../kit/dom.js';
import { registerOffline } from '../../kit/offline.js';
import { courseParam, loadPack } from '../../kit/packs.js';
import { progressOf, recordConcept, recordGame } from '../../kit/progress.js';
import { aiNote, feedbackLink, hubLink } from '../../kit/share.js';
import { onFirstGesture, preventZoom } from '../../kit/shell.js';
import { dayMonth, short } from '../../kit/text.js';
import { legal, newNight, RULES, step, TICK } from './sim.js';
import { archivist, blotArt, inkPot, shelvesArt, splatArt } from './style/art.js';

preventZoom();
onFirstGesture(unlock);
const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const course = courseParam(params);
const speed = Number(params.get('speed')) || 1;
const STORE = `lesson-games.shooter.${course}`;
const ink = params.get('style') !== 'greybox';
document.body.classList.toggle('ink', ink);
const BLOT_H = 84;

// pending: the one action to apply on the next tick. aim: the blot picked first; arm: the slot picked
// first; lift: a shelf drawer picked to load. refused: why the last tap did nothing, shown for a moment.
// saved: ink left over at the end of each wave so far.
const game = { pack: null, state: null, version: 0, pending: null, aim: null, arm: null, lift: null, paused: false, refused: null, saved: 0, lastSaved: 0 };
window.game = game;

function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(`${STORE}.${key}`) ?? 'null');
    localStorage.setItem(`${STORE}.${key}`, JSON.stringify(value));
  } catch {
    return null;
  }
}

const drawer = (id) => game.pack.drawers.find((d) => d.id === id);
const note = (id) => game.pack.notes.find((n) => n.id === id);
const tellFor = (a, b) => game.pack.contrasts.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))?.tell;

// --- actions --------------------------------------------------------------------------------------
/** Queue an action for the next tick if it is legal now; otherwise say why it can't happen. */
function act(action) {
  const s = game.state;
  const ok = legal(game.pack, s).some((a) => JSON.stringify(a) === JSON.stringify(action));
  if (ok) {
    game.pending = action;
    return true;
  }
  const slot = s.slots[action.slot];
  const text = s.ink <= 0 ? 'נגמר הדיו'
    : action.type === 'fire' && slot && s.t < slot.readyAt ? 'המגירה עוד נטענת, עוד רגע'
      : action.type === 'fire' && s.t < s.cooldownUntil ? 'רגע, הדיו עוד מתייבש' : null;
  if (text) game.refused = { text, slot: action.slot, until: performance.now() + 1500 };
  return false;
}

function tapBlot(id) {
  if (game.arm != null && act({ type: 'fire', blot: id, slot: game.arm })) return clearPicks();
  game.aim = game.aim === id ? null : id;
  draw();
}
function tapSlot(i) {
  if (game.lift) {
    if (act({ type: 'load', drawer: game.lift, slot: i })) {
      sound('pen');
      coached('swap');
    }
    // The note picked before the swap stays picked: once the drawer is in, one tap files it.
    game.lift = game.arm = null;
    return draw();
  }
  if (game.aim != null) {
    if (act({ type: 'fire', blot: game.aim, slot: i })) return clearPicks();
    return draw(); // refused: the note stays picked and the hint says why
  }
  game.arm = game.arm === i ? null : i;
  draw();
}
function tapShelf(id) {
  game.lift = game.lift === id ? null : id;
  draw();
}
function clearPicks() {
  game.aim = game.arm = game.lift = null;
  draw();
}

// One-time hints, remembered across nights and courses.
const COACHED = 'lesson-games.shooter.coached';
function coached(key, mark = true) {
  try {
    const seen = JSON.parse(localStorage.getItem(COACHED) ?? '[]');
    if (seen.includes(key)) return true;
    if (mark) localStorage.setItem(COACHED, JSON.stringify([...seen, key]));
  } catch {}
  return false;
}

// --- the clock ------------------------------------------------------------------------------------
let last = 0;
let carry = 0;
function frame(now) {
  if (!game.state || (game.state.phase !== 'wave' && game.state.phase !== 'pause')) return;
  if (!last) last = now;
  if (!game.paused) carry += (now - last) * speed;
  last = now;
  let steps = 0;
  let ticked = false;
  while (carry >= TICK && steps++ < 50) {
    carry -= TICK;
    const action = game.pending ?? { type: 'wait' };
    game.pending = null;
    const before = new Map(game.state.blots.map((b) => [b.id, b]));
    game.state = step(game.pack, game.state, action);
    if (action.type !== 'wait') game.version += 1;
    react(game.state.events, before);
    ticked = true;
    if (game.state.phase !== 'wave' && game.state.phase !== 'pause') break;
  }
  // The state changes ten times a second; in between, blots glide (moving text is easier to read
  // when it doesn't jump) and the rest of the screen stays as it is, unless a splat is animating.
  if (ticked || flashes.some((f) => f.type === 'splat')) draw();
  else glide();
  if (game.state.phase === 'won' || game.state.phase === 'lost') return finish();
  requestAnimationFrame(frame);
}

/** Where a blot is drawn: its position plus the part of the next tick that has already passed. */
const drawnY = (b) => Math.min(1, b.y + b.speed * Math.min(carry, TICK));
const topOf = (y) => `calc(${(y * 100).toFixed(3)}% - ${(y * BLOT_H).toFixed(1)}px)`;
function glide() {
  for (const el of app.querySelectorAll('[data-check=blot]')) {
    const b = game.state.blots.find((x) => x.id === Number(el.dataset.id));
    if (b) el.style.insetBlockStart = topOf(drawnY(b));
  }
}
document.addEventListener('visibilitychange', () => {
  game.paused = document.hidden;
  last = 0;
});

function react(events, before) {
  const now = performance.now();
  for (const e of events) {
    if (e.type === 'splat') sound(e.chain.length > 1 ? 'chime' : 'stamp');
    if (e.type === 'split') sound('tear');
    if (e.type === 'stain') sound('knock');
    if (e.type === 'wave-clear') {
      sound('chime');
      game.saved += e.ink;
      game.lastSaved = e.ink;
    }
    if (e.type === 'split' || e.type === 'stain') flashes.push({ ...e, at: now, until: now + (e.type === 'split' ? 4500 : 1200) });
    // A splat is drawn where each filed blot was.
    if (e.type === 'splat') for (const id of e.chain) flashes.push({ type: 'splat', id, chain: e.chain.length, at: now, until: now + 700, where: before.get(id) });
    // What the player knows, for the course's home screen: each filed note is a right answer about its
    // concept, a misfile a wrong one.
    if (e.type === 'splat') for (const id of e.chain) recordConcept(course, before.get(id)?.concept, true);
    if (e.type === 'split') recordConcept(course, e.concept, false);
  }
  if (game.aim != null && !game.state.blots.some((b) => b.id === game.aim)) game.aim = null;
}
let flashes = [];

/** How the archivist looks: a stain just landed, a chain just splatted, or a blot is close. */
function mood(s) {
  if (flashes.some((f) => f.type === 'stain')) return 'inked';
  if (flashes.some((f) => f.type === 'splat' && f.chain > 1)) return 'cheer';
  return s.blots.some((b) => b.y > 0.72) ? 'duck' : 'calm';
}

// --- screens --------------------------------------------------------------------------------------
function draw() {
  const s = game.state;
  if (!s) return setup();
  if (s.phase === 'won' || s.phase === 'lost') return;
  const set = game.pack.sets.find((x) => x.id === s.waves[s.wave]);
  const shelf = s.drawers.filter((d) => !s.slots.some((x) => x.drawer === d));
  const aimed = s.blots.find((b) => b.id === game.aim);
  // After two misfiles of one note, its drawer is marked (being stuck teaches nothing).
  const truth = aimed && aimed.misses >= 2 ? aimed.concept : null;
  const now = performance.now();
  flashes = flashes.filter((f) => f.until > now);
  const lanes = Array.from({ length: RULES.lanes }, (_, lane) => h('div', { class: 'lane' },
    ...s.blots.filter((b) => b.lane === lane).map((b) => {
      const n = note(b.note);
      return h('div', {
        class: `blot ${b.id === game.aim ? 'aimed' : ''} ${b.misses ? 'split' : ''}`, 'data-check': 'blot', 'data-id': String(b.id), role: 'button',
        style: `inset-block-start: ${topOf(drawnY(b))}`,
        onpointerdown: (e) => (e.preventDefault(), tapBlot(b.id)),
      }, ink ? h('div', { class: 'creature', style: `background-image: ${blotArt(b.note, b.misses > 0)}` }) : null, h('div', { class: 'note' }, n.text));
    }),
    // Splats: a splash where a filed blot was, growing and fading over 0.7 s.
    ...flashes.filter((f) => f.type === 'splat' && f.where?.lane === lane).map((f) => {
      const k = Math.min(1, (now - f.at) / 700);
      return h('div', { class: 'splat', style: `inset-block-start: ${topOf(f.where.y)}; opacity: ${(1 - k).toFixed(2)}; transform: scale(${(0.7 + k * 0.6).toFixed(2)})${ink ? `; background-image: ${splatArt(f.id)}` : ''}` });
    })));
  // A misfile explains itself at the bottom of the board while its two halves crawl on: what tells the
  // two drawers apart, or what the wrong drawer means (never the right drawer's name).
  const split = flashes.filter((f) => f.type === 'split').at(-1);
  const why = split && (() => {
    const wrong = drawer(split.drawer);
    const tell = tellFor(split.drawer, split.concept);
    return h('div', { class: 'tell-banner', role: 'status' }, h('strong', {}, `לא «${wrong.label}».`), ' ', tell ?? short(`${wrong.label} = ${wrong.definition}`, 110));
  })();
  const flash = flashes.filter((f) => f.type === 'stain').length ? h('div', { class: 'stain-flash' }, 'כתם ביומן') : null;
  // The budget in words: every note still to come needs a drop; the rest is spare for swaps.
  const left = s.queue.length + s.blots.length;
  const spare = s.ink - left;
  const dry = s.phase === 'wave' && s.ink <= 0 && left > 0;
  if (game.refused && game.refused.until < now) game.refused = null;
  // The first time a note needs the drawer on the shelf, the shelf says so (once per player).
  const swapTime = s.phase === 'wave' && !coached('swap', false) && s.blots.some((b) => shelf.includes(b.concept));
  const hint = game.refused?.text
    ?? (game.lift ? 'ועכשיו נוגעים במגירה שתצא מהשולחן (טעינה: טיפת דיו)'
      : swapTime ? 'יש פתק ששייך למגירה שעל המדף: נוגעים בה, ואז במגירה שתפנה לה מקום'
        : aimed ? 'ועכשיו במגירה' : 'נוגעים בכתם, ואז במגירה שלו');
  app.replaceChildren(h('div', { class: 'screen night' },
    h('div', { class: 'bar hud' },
      h('button', { class: 'btn', 'data-check': 'back', 'aria-label': 'יציאה', onclick: () => { if (confirm('לעזוב את הלילה?')) { game.state = null; draw(); } } }, '→'),
      h('h1', { class: 'title' }, `גל ${s.wave + 1} מתוך ${s.waves.length}`),
      h('span', { class: `meter ${spare < 0 ? 'short' : ''}`, 'data-check': 'ink' }, ink ? h('i', { class: 'pot', style: `background-image: ${inkPot(s.ink / (RULES.drawers * RULES.perDrawer + RULES.spare[0]))}` }) : null, `דיו ${s.ink}`),
      h('span', { class: 'meter' }, `כתמים ${s.stains}/${RULES.stains}`)),
    h('div', { class: 'status' }, h('span', { class: 'set-name' }, set.name),
      h('span', { class: `budget ${spare < 0 ? 'short' : ''}`, 'data-check': 'budget' }, s.phase === 'pause' ? '' : `נשארו ${left} פתקים · ${spare >= 0 ? `${spare} טיפות רזרבה` : `חסרות ${-spare} טיפות`}`)),
    h('div', { class: `archive ${s.phase === 'pause' ? 'lit' : ''}`, style: ink ? `background-image: ${shelvesArt()}, radial-gradient(ellipse at 50% 100%, #5a4630 0%, #2b2219 70%)` : null },
      lanes, flash, why,
      s.phase === 'pause' ? h('div', { class: 'between' }, 'הגל נוקה', h('span', { class: 'sub' }, `נשארו ${game.lastSaved} טיפות`)) : null,
      dry ? h('div', { class: 'dry-banner', role: 'alert' }, 'נגמר הדיו: הפתקים שנשארו יגיעו לשולחן') : null),
    h('div', { class: `desk ${dry ? 'dry' : ''}` },
      ink ? h('div', { class: 'archivist', 'aria-hidden': 'true', style: `background-image: ${archivist(mood(s))}` }) : null,
      h('div', { class: 'slots' }, s.slots.map((slot, i) => {
        const reloading = s.t < slot.readyAt;
        return h('button', { class: `slot ${game.arm === i ? 'armed' : ''} ${reloading ? 'reloading' : ''} ${slot.drawer === truth ? 'truth' : ''} ${game.refused?.slot === i ? 'refused' : ''}`, 'data-check': 'slot', onpointerdown: (e) => (e.preventDefault(), tapSlot(i)) },
          h('span', { class: 'name' }, drawer(slot.drawer).label), reloading ? h('span', { class: 'sub' }, 'נטען…') : null);
      })),
      h('div', { class: `shelf ${swapTime ? 'glow' : ''}` }, h('span', { class: 'shelf-label' }, 'על המדף:'),
        shelf.map((d) => h('button', { class: `drawer ${game.lift === d ? 'lifted' : ''} ${d === truth ? 'truth' : ''}`, 'data-check': 'shelf', onpointerdown: (e) => (e.preventDefault(), tapShelf(d)) }, drawer(d).label))),
      h('p', { class: `hint ${game.refused ? 'refused' : ''}` }, hint))));
}

function setup() {
  const sets = game.pack.sets;
  const chosen = new Set(store('lessons') ?? game.pack.lessons.map((l) => l.id));
  let tier = Number(params.get('tier') ?? store('tier') ?? 0);
  app.replaceChildren(h('div', { class: 'screen' },
    h('div', { class: 'bar hud' }, h('h1', { class: 'title' }, 'ליל הארכיון'), soundToggle()),
    h('div', { class: 'scroll' },
      h('p', { class: 'big' }, game.pack.course.name),
      aiNote(),
      h('div', { class: 'rules' },
        h('p', {}, 'כל פתק הוא דוגמה מהשיעורים, וכל מגירה היא מושג. פתקים שתויקו לא נכון זוחלים אל השולחן: נוגעים בפתק, ואז במגירה של המושג שהוא מדגים.'),
        h('p', {}, 'על השולחן יש רק שתי מגירות; השלישית על המדף. כל תיוק עולה טיפת דיו, וגם החלפת מגירה. הדיו מספיק לכל הפתקים ועוד קצת, אז מחליפים רק כשצריך.'),
        h('p', {}, 'מתייקים 4 גלים, והארכיון שורד את הלילה. 3 פתקים שמגיעים לשולחן, והלילה נגמר.')),
      h('p', {}, 'שיעורים:'),
      game.pack.lessons.map((l) => h('label', { class: 'lesson-pick' },
        h('input', { type: 'checkbox', checked: chosen.has(l.id), onchange: (e) => (e.target.checked ? chosen.add(l.id) : chosen.delete(l.id)) }),
        h('span', {}, l.title), h('span', { class: 'n' }, dayMonth(l.date)))),
      h('p', {}, 'רמה'),
      ['קל', 'רגיל'].map((name, i) => h('label', { class: 'lesson-pick' },
        h('input', { type: 'radio', name: 'tier', checked: i === tier, onchange: () => (tier = i) }), h('span', {}, name))),
      h('div', { class: 'share-row' }, hubLink(course), feedbackLink(game.pack.course.name, 'ליל הארכיון'))),
    h('div', { class: 'tray' }, h('button', { class: 'btn primary', 'data-check': 'start', onclick: () => {
      unlock();
      store('lessons', [...chosen]);
      store('tier', tier);
      const seed = Number(params.get('seed')) || Math.floor(Math.random() * 1e9);
      game.state = newNight({ pack: game.pack, lessons: [...chosen], seed, tier });
      game.saved = 0;
      game.version += 1;
      last = carry = 0;
      draw();
      requestAnimationFrame(frame);
    } }, 'מתחילים את הלילה'))));
}

function finish() {
  const s = game.state;
  const won = s.phase === 'won';
  const missed = [...new Map(s.log.map((x) => [x.note, x])).values()];
  // A night's score: winning first, then ink saved and chains, minus mistakes and stains.
  const score = (won ? 100 : 0) + game.saved * 3 + s.bestChain * 2 - s.misfiles * 2 - s.stains * 5;
  const before = progressOf(course).games.shooter?.best?.score ?? null;
  const summary = `${won ? 'ניצחון' : 'הפסד'} · ${game.saved} טיפות נחסכו${s.bestChain > 1 ? ` · שרשרת של ${s.bestChain}` : ''}`;
  recordGame(course, 'shooter', { won, score, summary });
  app.replaceChildren(h('div', { class: 'screen' },
    h('div', { class: 'bar hud' }, h('h1', { class: 'title' }, won ? 'הארכיון שרד את הלילה' : 'הדיו הציף את הארכיון'), soundToggle()),
    h('div', { class: 'scroll' },
      h('div', { class: 'ledger' },
        h('p', { class: 'big' }, `${s.filed} פתקים תויקו · ${s.misfiles} טעויות · ${s.stains} כתמים`),
        h('p', {}, `דיו שנחסך: ${game.saved} טיפות${s.chains ? ` · ${s.chains} שרשראות, הכי ארוכה: ${s.bestChain}` : ''}`),
        h('p', { class: 'record' }, before == null ? 'הלילה הראשון שלך בקורס הזה' : score > before ? 'שיא חדש!' : `השיא שלך: ${progressOf(course).games.shooter.best.summary}`)),
      missed.length ? h('p', {}, 'מה כדאי לזכור:') : null,
      missed.map((x) => {
        const n = note(x.note);
        const right = drawer(n.concept);
        const tell = x.drawer ? tellFor(x.drawer, n.concept) : null;
        return h('div', { class: 'ledger-line' }, h('strong', {}, n.text),
          h('div', {}, `→ ${right.label}${x.drawer ? ` (לא ${drawer(x.drawer).label})` : ' (הגיע לשולחן)'}`),
          h('div', { class: 'muted' }, tell ?? short(right.definition, 140)));
      }),
      h('div', { class: 'share-row' }, hubLink(course), feedbackLink(game.pack.course.name, 'ליל הארכיון'))),
    h('div', { class: 'tray' }, h('button', { class: 'btn primary', 'data-check': 'again', onclick: () => { game.state = null; draw(); } }, won ? 'לילה נוסף' : 'לנסות שוב'))));
  sound(won ? 'chime' : 'tear');
}

// --- start ----------------------------------------------------------------------------------------
try {
  game.pack = await loadPack(`${course}.shooter`);
  if (!game.pack) throw new Error(`אין חבילה לקורס "${course}". הריצו: node cli.mjs pack --skeleton shooter --course ${course}`);
  draw();
} catch (err) {
  app.replaceChildren(h('p', { class: 'loading' }, err.message));
}

registerOffline();
