// ליל הארכיון — the rules. Pure and seeded: the same pack, seed and actions give the same night in the
// browser and in Node. Time runs in fixed ticks of TICK ms; state is plain JSON.
//
// A night = several waves. A wave uses 3 drawers (concepts of one family, or a confusable pair plus
// one); its notes crawl toward the desk as ink blots, each blot showing its note from the moment it
// appears. Two drawers are loaded at a time. Every shot and every drawer swap spends a drop of ink from
// the wave's pot, so filing the nearest blot first can leave you without the drop you need later.
// - Right drawer: the blot splats, and blots of the same concept near it (either lane) splat with it.
// - Wrong drawer: the blot splits in two (same note), so mistakes multiply.
// - A blot that reaches the desk stains the ledger. Three stains end the night.
import { rng } from '../../kit/rng.js';

export const TICK = 100;
export const RULES = Object.freeze({
  waves: 4, perDrawer: 3, drawers: 3, loaded: 2, lanes: 2, stains: 3,
  // Drops of ink beyond one per note, by level (קל, רגיל). On קל filing the nearest blot first still
  // wins about half the nights; on רגיל only a planned loadout does.
  spare: [3, 2],
  // By level, like spare: ms from the top to the desk, and between blots. Slow enough to read a
  // 40-character note on a phone (the owner's first play: "too fast to read"). Ink, not speed, decides
  // the night: the measured win rates barely move between 11 s and 22 s.
  crawl: [22_000, 16_000],
  spawnEvery: [3_000, 3_000], jitter: 0.25,
  reload: 1_000, cooldown: 600, splash: 0.3, // splash reach, as a share of the lane's length (both lanes)
  splitBack: 0.08, // the two halves of a split blot step back this far
  gap: 0.24, // a note enters a lane only after the last one there crawled this far (about a note's height)
  pause: 2_000, // between waves
});

const ms = (s, t) => s.t >= t;
const byLevel = (list, tier) => list[tier] ?? list.at(-1);

export function newNight({ pack, lessons = [], seed = 1, tier = 0 }) {
  const r = rng(seed);
  const ok = (set) => !lessons.length || set.lessons.some((l) => lessons.includes(l));
  const pool = r.shuffle(pack.sets.filter(ok));
  if (!pool.length) throw new Error('no drawer set for these lessons');
  // One wave per topic while there are enough topics (a big family has many sets of 3 drawers).
  const groups = new Set();
  const picked = pool.filter((set) => !groups.has(set.group ?? set.id) && groups.add(set.group ?? set.id));
  const order = [...picked, ...pool.filter((set) => !picked.includes(set))];
  const waves = Array.from({ length: Math.min(RULES.waves, pool.length * 2) }, (_, i) => order[i % order.length].id);
  const s = {
    v: 1, seed, tier, rng: r.state, phase: 'wave', t: 0, wave: 0, waves,
    stains: 0, filed: 0, misfiles: 0, chains: 0, bestChain: 0,
    blots: [], queue: [], nextId: 1, nextSpawn: 0,
    drawers: [], slots: [], ink: 0, cooldownUntil: 0, events: [], log: [],
  };
  startWave(pack, s, r);
  s.rng = r.state;
  return s;
}

function setOf(pack, id) {
  return pack.sets.find((x) => x.id === id);
}

function startWave(pack, s, r) {
  const set = setOf(pack, s.waves[s.wave]);
  s.phase = 'wave';
  s.drawers = set.drawers.slice();
  // Notes of the wave: perDrawer of each drawer, in a random order, lanes at random. Notes that would
  // give the answer away in this set are left out (set.skip, from the adapter).
  const skip = new Set(set.skip ?? []);
  const take = (d) => r.shuffle(pack.notes.filter((n) => n.concept === d && !skip.has(n.id))).slice(0, RULES.perDrawer);
  const notes = r.shuffle(set.drawers.flatMap(take));
  // The night's first wave opens with one note per drawer: the two loaded ones, then the one on the
  // shelf, so the first minute teaches filing, then swapping.
  if (s.wave === 0) {
    const first = set.drawers.map((d) => notes.find((n) => n.concept === d));
    notes.splice(0, notes.length, ...first, ...notes.filter((n) => !first.includes(n)));
  }
  s.queue = notes.map((n, i) => ({ note: n.id, concept: n.concept, lane: s.wave === 0 && i < 3 ? i % RULES.lanes : r.int(RULES.lanes) }));
  s.ink = s.queue.length + byLevel(RULES.spare, s.tier);
  s.slots = s.drawers.slice(0, RULES.loaded).map((d) => ({ drawer: d, readyAt: s.t }));
  s.blots = [];
  s.nextSpawn = s.t + 600;
  s.events.push({ type: 'wave', wave: s.wave, set: set.id });
}

/** Legal actions now. Shots and swaps need ink; a slot reloading can't fire. */
export function legal(pack, s) {
  if (s.phase !== 'wave') return [{ type: 'wait' }];
  const out = [{ type: 'wait' }];
  if (s.ink <= 0) return out;
  if (ms(s, s.cooldownUntil)) {
    s.slots.forEach((slot, i) => {
      if (!ms(s, slot.readyAt)) return;
      for (const b of s.blots) out.push({ type: 'fire', blot: b.id, slot: i });
    });
  }
  const loaded = new Set(s.slots.map((x) => x.drawer));
  s.slots.forEach((_, i) => {
    for (const d of s.drawers) if (!loaded.has(d)) out.push({ type: 'load', drawer: d, slot: i });
  });
  return out;
}

/** One action, then time advances by one tick. Returns a new state; `events` holds what happened. */
export function step(pack, state, action = { type: 'wait' }) {
  const s = structuredClone(state);
  s.events = [];
  const r = rng(s.rng);
  if (s.phase === 'wave') {
    if (action.type === 'fire') fire(pack, s, action);
    else if (action.type === 'load') load(s, action);
    tick(pack, s, r);
  } else if (s.phase === 'pause') {
    s.t += TICK;
    if (ms(s, s.resumeAt)) {
      s.wave += 1;
      startWave(pack, s, r);
    }
  }
  s.rng = r.state;
  return s;
}

function fire(pack, s, { blot: id, slot: i }) {
  const slot = s.slots[i];
  const b = s.blots.find((x) => x.id === id);
  if (!slot || !b || s.ink <= 0 || !ms(s, slot.readyAt) || !ms(s, s.cooldownUntil)) throw new Error('cannot fire now');
  s.ink -= 1;
  s.cooldownUntil = s.t + RULES.cooldown;
  if (slot.drawer === b.concept) {
    // Splat, and the same concept within reach (either lane) splats with it.
    const chain = s.blots.filter((x) => x.concept === b.concept && Math.abs(x.y - b.y) <= RULES.splash);
    s.blots = s.blots.filter((x) => !chain.includes(x));
    s.filed += chain.length;
    if (chain.length > 1) {
      s.chains += 1;
      s.bestChain = Math.max(s.bestChain, chain.length);
    }
    s.events.push({ type: 'splat', blot: id, chain: chain.map((x) => x.id), drawer: slot.drawer });
  } else {
    // Misfiled: the blot splits into two that carry the same note.
    s.misfiles += 1;
    const twin = { ...b, id: s.nextId++, y: Math.max(0, b.y - RULES.splitBack), lane: (b.lane + 1) % RULES.lanes, misses: b.misses + 1 };
    b.misses += 1;
    b.y = Math.max(0, b.y - RULES.splitBack);
    s.blots.push(twin);
    s.log.push({ note: b.note, drawer: slot.drawer });
    s.events.push({ type: 'split', blot: id, twin: twin.id, drawer: slot.drawer, concept: b.concept });
  }
}

function load(s, { drawer, slot: i }) {
  const slot = s.slots[i];
  if (!slot || s.ink <= 0 || !s.drawers.includes(drawer) || s.slots.some((x) => x.drawer === drawer)) throw new Error('cannot load');
  s.ink -= 1;
  s.slots[i] = { drawer, readyAt: s.t + RULES.reload };
  s.events.push({ type: 'load', drawer, slot: i, out: slot.drawer });
}

function tick(pack, s, r) {
  s.t += TICK;
  // A note enters its lane once the newest note there has crawled a note's height (else the other lane;
  // with no room in either, it waits): notes never stack on each other.
  const room = (lane) => s.blots.every((b) => b.lane !== lane || b.y >= RULES.gap);
  const lane = s.queue.length && ms(s, s.nextSpawn) ? [s.queue[0].lane, (s.queue[0].lane + 1) % RULES.lanes].find(room) : undefined;
  if (lane !== undefined) {
    const q = s.queue.shift();
    const speed = (1 + (r.next() * 2 - 1) * 0.1) / byLevel(RULES.crawl, s.tier);
    s.blots.push({ id: s.nextId++, note: q.note, concept: q.concept, lane, y: 0, speed, misses: 0 });
    s.nextSpawn = s.t + byLevel(RULES.spawnEvery, s.tier) * (1 + (r.next() * 2 - 1) * RULES.jitter);
  }
  for (const b of s.blots) b.y += b.speed * TICK;
  const reached = s.blots.filter((b) => b.y >= 1);
  if (reached.length) {
    s.blots = s.blots.filter((b) => b.y < 1);
    s.stains += reached.length;
    for (const b of reached) s.events.push({ type: 'stain', blot: b.id, note: b.note, concept: b.concept });
    s.log.push(...reached.map((b) => ({ note: b.note, drawer: null })));
  }
  if (s.stains >= RULES.stains) return end(s, 'stains');
  if (!s.queue.length && !s.blots.length) {
    s.events.push({ type: 'wave-clear', wave: s.wave, ink: s.ink });
    if (s.wave + 1 >= s.waves.length) return end(s, 'dawn');
    s.phase = 'pause';
    s.resumeAt = s.t + RULES.pause;
  }
}

function end(s, reason) {
  s.phase = reason === 'dawn' ? 'won' : 'lost';
  s.result = { reason, stains: s.stains, filed: s.filed, misfiles: s.misfiles, bestChain: s.bestChain };
  s.events.push({ type: s.phase, reason });
}
