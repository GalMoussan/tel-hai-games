// What a player has learned and played in one course, across every game (localStorage, one key per
// course). Concepts: how often the player got each one right or wrong. Games: nights/runs played, won,
// and the best result. A single-file export keeps its own copy (its own page, its own storage).
const KEY = (course) => `lesson-games.progress.${course}`;
const fresh = () => ({ v: 1, concepts: {}, games: {} });

export function progressOf(course) {
  try {
    const p = JSON.parse(localStorage.getItem(KEY(course)) ?? 'null');
    return p?.v === 1 ? p : fresh();
  } catch {
    return fresh();
  }
}

function save(course, p) {
  try {
    localStorage.setItem(KEY(course), JSON.stringify(p));
  } catch {}
}

/** One answer about a concept: right (the concept used where it fits) or wrong (it was the one needed). */
export function recordConcept(course, conceptId, right) {
  if (!conceptId) return;
  const p = progressOf(course);
  const c = (p.concepts[conceptId] ??= { right: 0, wrong: 0 });
  if (right) c.right += 1;
  else c.wrong += 1;
  c.at = Date.now();
  save(course, p);
}

/** A finished game. `score` (optional, higher is better) keeps the best one. */
export function recordGame(course, game, { won, score = null, summary = '' }) {
  const p = progressOf(course);
  const g = (p.games[game] ??= { played: 0, won: 0, best: null });
  g.played += 1;
  if (won) g.won += 1;
  if (score != null && (g.best == null || score > g.best.score)) g.best = { score, summary, at: Date.now() };
  g.last = { won, summary, at: Date.now() };
  save(course, p);
}

/**
 * Where a concept stands: 'known' (right at least twice, and right clearly more often than wrong),
 * 'shaky' (wrong more often than right), 'practising' (in between), 'new' (never met).
 */
export function standing(c) {
  if (!c) return 'new';
  if (c.right >= 2 && c.right >= 2 * c.wrong) return 'known';
  return c.wrong > c.right ? 'shaky' : 'practising';
}
