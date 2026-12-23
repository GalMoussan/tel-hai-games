// רביעיות — rules. 16 short examples from the lectures hide 4 concepts, 4 examples each; the player
// picks 4 at a time. A right four is solved; a wrong one costs a mistake (and says when 3 of the 4 were
// right); the fourth mistake ends the game. Pure: the state is plain JSON, the pack is never inside it.
import { rng } from '../../kit/rng.js';

export const RULES = Object.freeze({ groups: 4, size: 4, mistakes: 4 });

/** A fresh game on one puzzle; the tiles start in a seeded shuffle. */
export function newGame(puzzle, seed) {
  return {
    puzzle: puzzle.id,
    order: rng(seed).shuffle(puzzle.groups.flatMap((g) => g.tiles.map((t) => t.id))),
    solved: [], // group indexes, in the order found
    mistakes: 0,
    guesses: [], // per guess, the level of each of its 4 tiles (the shared result grid)
    tried: [], // guessed fours, as sorted keys (the same wrong four twice costs nothing)
    phase: 'play',
    events: [],
  };
}

/** Index of the group a tile belongs to. */
export const groupOf = (puzzle, tile) => puzzle.groups.findIndex((g) => g.tiles.some((t) => t.id === tile));

/** Why a pick can't be sent, or null when it can. */
export function refuse(puzzle, s, tiles) {
  if (s.phase !== 'play') return 'over';
  if (new Set(tiles).size !== RULES.size) return 'size';
  if (tiles.some((t) => !s.order.includes(t))) return 'gone';
  return s.tried.includes([...tiles].sort().join('|')) ? 'repeat' : null;
}

/** Send a pick of 4 tiles. */
export function guess(puzzle, s, tiles) {
  const why = refuse(puzzle, s, tiles);
  if (why) return { ...s, events: [{ type: 'refused', why }] };
  const groups = tiles.map((t) => groupOf(puzzle, t));
  const counts = groups.reduce((m, g) => m.set(g, (m.get(g) ?? 0) + 1), new Map());
  const best = Math.max(...counts.values());
  const next = {
    ...s,
    tried: [...s.tried, [...tiles].sort().join('|')],
    guesses: [...s.guesses, groups.map((g) => puzzle.groups[g].level)],
    events: [],
  };
  if (best === RULES.size) {
    const g = groups[0];
    next.solved = [...s.solved, g];
    next.order = s.order.filter((t) => !tiles.includes(t));
    next.events.push({ type: 'solved', group: g, concept: puzzle.groups[g].concept });
    if (next.solved.length === RULES.groups) {
      next.phase = 'won';
      next.events.push({ type: 'won' });
    }
    return next;
  }
  next.mistakes = s.mistakes + 1;
  next.events.push({ type: best === RULES.size - 1 ? 'one-away' : 'wrong' });
  if (next.mistakes >= RULES.mistakes) {
    next.phase = 'lost';
    next.events.push({ type: 'lost', missed: puzzle.groups.map((_, i) => i).filter((i) => !next.solved.includes(i)) });
  }
  return next;
}

/** The remaining tiles in a new seeded order. */
export const shuffle = (s, seed) => ({ ...s, order: rng(seed).shuffle(s.order), events: [] });
