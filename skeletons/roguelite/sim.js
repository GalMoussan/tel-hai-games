// יומן שדה — the rules of the roguelite. Pure and seeded: same pack, seed and actions give the same
// run in the browser and in Node. State is plain JSON (save/resume, replays, agent environment).
//
// A run: 3 field sites (lessons) → the committee. At a site, 2–3 situations count down at once, and
// the pressure rises from site to site, so even the easy level ends with turns worth planning.
// Each turn: 3 time points and a hand of 5 concept cards. Rigour is slow:
//   the right concept costs 2 and fills the data bar → a clean page;
//   a related concept costs 1, fills one step and holds the countdown;
//   the tempting concept costs 0 and fills the bar at once → a page stamped with bias.
// At the committee every biased page comes back as an ink monster saying the misconception; the
// right concept banishes it (page saved), a related one holds it, the tempting one feeds it.
import { rng } from '../../kit/rng.js';

export const RULES = Object.freeze({
  points: 3, hand: 5, bar: 3, fireDamage: 3, gapDamage: 2, tearDamage: 2, rest: 4,
  sites: 3, perSite: 3, deck: 10, offers: 4, picks: 2, publishShare: 0.6,
  biasCountdown: 2, gapCountdown: 3, // a biased page comes back faster than a missing one
  // By tier (קל, רגיל, קשה, קשה מאוד): starting trust (the easy level forgives more), and per site
  // [situations open at once, turns before one fires].
  trust: [16, 12, 12, 12],
  pressure: [
    [[2, 5], [3, 4], [3, 3]],
    [[3, 4], [3, 3], [3, 3]],
    [[3, 3], [3, 3], [3, 3]],
    [[3, 3], [3, 2], [3, 2]],
  ],
});
const pressure = (s) => RULES.pressure[s.tier]?.[s.siteIndex] ?? [3, 3];
export const maxTrust = (tier) => RULES.trust[tier] ?? 12;
export const COST = Object.freeze({ best: 2, related: 1, trap: 0, none: 1 });

const cache = new WeakMap();
function index(pack) {
  let ix = cache.get(pack);
  if (!ix) {
    ix = {
      card: new Map(pack.cards.map((c) => [c.id, c])),
      situation: new Map(pack.situations.map((s) => [s.id, s])),
      chain: new Set(pack.chains),
      related: new Map(pack.situations.map((s) => [s.id, new Set(s.related)])),
      holders: new Map(pack.situations.map((s) => [s.id, new Set(s.holders)])),
    };
    cache.set(pack, ix);
  }
  return ix;
}

/** How a card fits a situation: 'best' | 'trap' | 'related' | 'none'. */
export function fit(pack, cardId, situationId) {
  const ix = index(pack);
  const s = ix.situation.get(situationId);
  if (cardId === s.best) return 'best';
  if (cardId === s.trap) return 'trap';
  return ix.related.get(situationId).has(cardId) ? 'related' : 'none';
}

function linked(pack, a, b) {
  const ix = index(pack);
  if (ix.chain.has(`${a}|${b}`) || ix.chain.has(`${b}|${a}`)) return true;
  const ca = ix.card.get(a).categories;
  return ix.card.get(b).categories.some((g) => ca.includes(g));
}

// --- run setup ---------------------------------------------------------------------------------------

/** A new run over the chosen lessons (all lessons when none are given). */
export function newRun({ pack, lessons = [], seed = 1, tier = 0 }) {
  const r = rng(seed);
  const chosen = (lessons.length ? pack.lessons.filter((l) => lessons.includes(l.id)) : pack.lessons).filter((l) => l.situations > 0);
  if (!chosen.length) throw new Error('no lesson with situations');
  // Sites follow lesson order; with fewer than 3 lessons a lesson hosts more than one site.
  const siteLessons = chosen.length >= RULES.sites
    ? r.shuffle(chosen).slice(0, RULES.sites).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
    : Array.from({ length: RULES.sites }, (_, i) => chosen[i % chosen.length]);
  const taken = new Set();
  const sites = siteLessons.map((l) => {
    const pool = r.shuffle(pack.situations.filter((s) => s.lesson === l.id && !taken.has(s.id)));
    const picked = pool.slice(0, RULES.perSite).map((s) => s.id);
    picked.forEach((id) => taken.add(id));
    return { lesson: l.id, situations: picked };
  }).filter((s) => s.situations.length);

  // Starting deck: the right and the tempting concepts of the first site, then cards from the chosen lessons.
  const ix = index(pack);
  const deck = [];
  const add = (id) => id && !deck.includes(id) && deck.length < RULES.deck && deck.push(id);
  for (const id of sites[0].situations) add(ix.situation.get(id).best);
  for (const id of sites[0].situations) add(ix.situation.get(id).trap);
  const lessonIds = new Set(chosen.map((l) => l.id));
  for (const s of r.shuffle(pack.situations.filter((s) => lessonIds.has(s.lesson)))) {
    add(s.trap);
    add(s.related[0]);
  }

  const state = {
    v: 2, seed, rng: r.state, tier, phase: 'site', turn: 0,
    trust: maxTrust(tier), sites, siteIndex: 0,
    deck, draw: [], hand: [], discard: [],
    points: 0, lastPlayed: null, momentumUsed: false,
    active: [], queue: [], monsters: [], pages: [], reward: null, result: null, events: [],
  };
  enterSite(state, 0, r);
  state.rng = r.state;
  return state;
}

function enterSite(s, i, r) {
  s.phase = 'site';
  s.siteIndex = i;
  s.queue = s.sites[i].situations.slice();
  s.active = [];
  while (s.active.length < pressure(s)[0] && s.queue.length) s.active.push(fresh(s, s.queue.shift()));
  s.draw = r.shuffle(s.deck);
  s.discard = [];
  s.hand = [];
  startTurn(s, r);
}

const fresh = (s, id) => ({ id, bar: 0, countdown: pressure(s)[1], start: pressure(s)[1] });

function startTurn(s, r) {
  s.turn += 1;
  s.points = RULES.points;
  s.lastPlayed = null;
  s.momentumUsed = false;
  while (s.hand.length < RULES.hand) {
    if (!s.draw.length) {
      if (!s.discard.length) break;
      s.draw = r.shuffle(s.discard);
      s.discard = [];
    }
    s.hand.push(s.draw.shift());
  }
}

// --- actions ---------------------------------------------------------------------------------------

/** Legal actions. Plays are open whenever time is left; the cost is only known once played. */
export function legal(state) {
  if (state.phase === 'reward') return state.reward.options.map((_, i) => ({ type: 'pick', option: i }));
  if (state.phase !== 'site' && state.phase !== 'committee') return [];
  const targets = state.phase === 'site' ? state.active.length : state.monsters.length;
  const out = [];
  if (state.points > 0) {
    for (let card = 0; card < state.hand.length; card++) for (let target = 0; target < targets; target++) out.push({ type: 'play', card, target });
  }
  out.push({ type: 'end' });
  return out;
}

/** Apply one action. The pack is passed in, never stored in the state (it is large and shared). */
export function step(pack, state, action) {
  const s = structuredClone(state);
  s.events = [];
  const r = rng(s.rng);
  if (action.type === 'pick' && s.phase === 'reward') pick(s, action.option, r);
  else if (action.type === 'play' && (s.phase === 'site' || s.phase === 'committee')) play(pack, s, action, r);
  else if (action.type === 'end' && (s.phase === 'site' || s.phase === 'committee')) endTurn(pack, s, r);
  else throw new Error(`illegal action ${JSON.stringify(action)} in phase ${s.phase}`);
  s.rng = r.state;
  return s;
}

function play(pack, s, { card: handIndex, target }, r) {
  const cardId = s.hand[handIndex];
  const onSite = s.phase === 'site';
  const slot = onSite ? s.active[target] : s.monsters[target];
  if (cardId === undefined || !slot) throw new Error('no such card or target');
  if (s.points <= 0) throw new Error('no time left');
  let kind = fit(pack, cardId, slot.id);
  if (kind === 'best' && s.points < COST.best) {
    kind = 'related';
    s.events.push({ type: 'rushed', card: cardId, target: slot.id });
  }
  s.points -= COST[kind];
  s.hand.splice(handIndex, 1);
  s.discard.push(cardId);
  s.events.push({ type: 'play', card: cardId, target: slot.id, fit: kind, cost: COST[kind] });

  if (s.lastPlayed && !s.momentumUsed && linked(pack, s.lastPlayed, cardId)) {
    s.momentumUsed = true;
    s.points += 1;
    s.events.push({ type: 'momentum', card: cardId });
  }
  s.lastPlayed = cardId;
  const holds = index(pack).holders.get(slot.id).has(cardId);

  if (onSite) {
    if (kind === 'best' || kind === 'trap') slot.bar = RULES.bar;
    else if (kind === 'related') slot.bar += 1;
    if ((kind === 'related' || (kind === 'none' && holds)) && slot.countdown < slot.start) {
      slot.countdown += 1;
      s.events.push({ type: 'hold', target: slot.id });
    }
    if (kind === 'none' && !holds) s.events.push({ type: 'miss', target: slot.id });
    if (slot.bar >= RULES.bar) resolve(s, target, kind === 'trap' ? 'biased' : 'clean', cardId);
    if (!s.active.length && !s.queue.length) finishSite(pack, s, r);
  } else {
    if (kind === 'best') {
      s.pages[slot.page].kind = 'saved';
      s.monsters.splice(target, 1);
      s.events.push({ type: 'banish', target: slot.id });
    } else if (kind === 'related' || (kind === 'none' && holds)) {
      slot.countdown = Math.min(slot.countdown + 1, slot.start);
      s.events.push({ type: 'hold', target: slot.id });
    } else if (kind === 'trap') {
      slot.countdown = Math.max(1, slot.countdown - 1);
      slot.fed += 1;
      s.events.push({ type: 'feed', target: slot.id });
    } else {
      s.events.push({ type: 'miss', target: slot.id });
    }
    if (!s.monsters.length) verdict(s);
  }
}

function resolve(s, target, kind, cardId) {
  const slot = s.active.splice(target, 1)[0];
  s.pages.push({ situation: slot.id, kind, card: cardId });
  s.events.push({ type: kind === 'clean' ? 'clean' : 'stamp', target: slot.id });
  if (s.queue.length) s.active.push(fresh(s, s.queue.shift()));
}

function endTurn(pack, s, r) {
  s.discard.push(...s.hand);
  s.hand = [];
  if (s.phase === 'site') {
    for (const slot of s.active.slice()) {
      slot.countdown -= 1;
      if (slot.countdown > 0) continue;
      s.trust -= RULES.fireDamage;
      s.pages.push({ situation: slot.id, kind: 'missing', card: null });
      s.active.splice(s.active.indexOf(slot), 1);
      s.events.push({ type: 'fire', target: slot.id, damage: RULES.fireDamage });
      if (s.queue.length) s.active.push(fresh(s, s.queue.shift()));
    }
    if (s.trust <= 0) return lose(s, 'trust');
    if (!s.active.length && !s.queue.length) return finishSite(pack, s, r);
  } else {
    for (const m of s.monsters.slice()) {
      m.countdown -= 1;
      if (m.countdown > 0) continue;
      s.monsters.splice(s.monsters.indexOf(m), 1);
      if (m.kind === 'bias') {
        s.pages[m.page].kind = 'torn';
        s.trust -= RULES.tearDamage;
        s.events.push({ type: 'tear', target: m.id, damage: RULES.tearDamage });
      } else {
        s.trust -= RULES.gapDamage;
        s.events.push({ type: 'gap', target: m.id, damage: RULES.gapDamage });
      }
    }
    if (s.trust <= 0) return lose(s, 'trust');
    if (!s.monsters.length) return verdict(s);
  }
  startTurn(s, r);
}

function finishSite(pack, s, r) {
  s.discard.push(...s.hand);
  s.hand = [];
  s.events.push({ type: 'site-done', site: s.siteIndex });
  if (s.siteIndex + 1 < s.sites.length) {
    const ix = index(pack);
    const next = s.sites[s.siteIndex + 1].situations.map((id) => ix.situation.get(id));
    // Packing for the next site: its right concepts and its tempting ones look alike on the shelf.
    // The route shows the next site's cues; picking the right two is the knowledge.
    const offers = [];
    const offer = (id) => id && !s.deck.includes(id) && !offers.includes(id) && offers.length < RULES.offers && offers.push(id);
    const shuffledNext = r.shuffle(next);
    for (const sit of shuffledNext.slice(0, 2)) offer(sit.best);
    for (const sit of shuffledNext) offer(sit.trap);
    for (const sit of shuffledNext) offer(sit.best);
    for (const sit of shuffledNext) offer(sit.related[0]);
    s.phase = 'reward';
    s.reward = { picks: RULES.picks, options: [...r.shuffle(offers).map((card) => ({ type: 'draft', card })), { type: 'rest', trust: RULES.rest }] };
  } else {
    startCommittee(s, r);
  }
}

function pick(s, i, r) {
  const option = s.reward.options[i];
  if (!option) throw new Error('no such option');
  if (option.type === 'draft') s.deck.push(option.card);
  else s.trust = Math.min(maxTrust(s.tier), s.trust + option.trust);
  s.events.push({ type: 'picked', option });
  s.reward.options.splice(i, 1);
  s.reward.picks -= 1;
  if (s.reward.picks > 0 && s.reward.options.length) return;
  s.reward = null;
  enterSite(s, s.siteIndex + 1, r);
}

function startCommittee(s, r) {
  s.phase = 'committee';
  s.monsters = s.pages.flatMap((p, page) => (p.kind === 'biased' || p.kind === 'missing'
    ? [p.kind === 'biased'
      ? { id: p.situation, page, kind: 'bias', countdown: RULES.biasCountdown, start: RULES.biasCountdown, fed: 0 }
      : { id: p.situation, page, kind: 'gap', countdown: RULES.gapCountdown, start: RULES.gapCountdown, fed: 0 }] : []));
  s.events.push({ type: 'committee', monsters: s.monsters.length });
  if (!s.monsters.length) return verdict(s);
  s.draw = r.shuffle(s.deck);
  s.discard = [];
  s.hand = [];
  startTurn(s, r);
}

function verdict(s) {
  const total = s.pages.length;
  const intact = s.pages.filter((p) => p.kind === 'clean' || p.kind === 'saved').length;
  const needed = Math.ceil(total * RULES.publishShare);
  s.phase = intact >= needed ? 'won' : 'lost';
  s.result = { intact, total, needed, reason: intact >= needed ? 'published' : 'rejected' };
  s.events.push({ type: s.phase, ...s.result });
}

function lose(s, reason) {
  const intact = s.pages.filter((p) => p.kind === 'clean' || p.kind === 'saved').length;
  // `at` tells the end screen whether the field or the committee took the last of the trust.
  s.result = { intact, total: s.pages.length, needed: null, reason, at: s.phase };
  s.phase = 'lost';
  s.events.push({ type: 'lost', reason });
}
