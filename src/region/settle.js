// Let what was already in motion finish, without giving fresh orders or
// firing another shot. No walking, perception or decisions during this tail.

import { thrown, waves } from '../sim/blasts.js';
import { letGo, pieces } from '../sim/bodies.js';
import { collapse } from '../sim/matter.js';
import { rounds } from '../sim/rounds.js';
import { DT } from '../sim/world.js';

/** Bound chain reactions. Any unfinished collapse stays in the pack. */
export const LIMIT = 20 / DT;

export function settle(w) {
  const start = w.steps;
  while (w.rounds.length || w.thrown.some((t) => t.live) || w.waves.length || w.falling.length || w.pieces.length || w.asking || w.loosened.size || [...w.fuel.values()].some((f) => f.gone)) {
    if (w.steps - start >= LIMIT) break;
    w.events = [];
    thrown(w, DT);
    rounds(w, DT);
    const struck = waves(w);
    w.ruptures();
    if (!struck) {
      collapse(w);
      letGo(w);
    }
    pieces(w, DT);
    w.time = ++w.steps * DT;
  }
}
