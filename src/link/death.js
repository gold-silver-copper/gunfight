// The last few seconds belong to the host, not to a world that can be saved.
// Only at death do we pick out the people in the fight and tell the page.

import { apart } from '../core/math.js';
import { DT, fighting } from '../sim/world.js';

const STEPS = Math.round(6 / DT);

export class LastFight {
  constructor() {
    this.steps = new Array(STEPS);
    this.next = 0;
  }

  /** Keep every round, but only fifteen positions a second between shots. */
  record(world) {
    const me = world.player, dead = me.state === 'dead';
    const events = world.events.filter((e) => e.kind === 'flew' || e.kind === 'shot' || (e.person === me.id && (e.kind === 'wounded' || e.kind === 'nearMiss')));
    const frame = { events, people: [] };
    if (dead || world.steps % 4 === 0 || events.some((e) => e.kind !== 'flew')) {
      for (const p of world.people) {
        if (p !== me && p.team !== 'hostile') continue;
        const { id, x, y, face, mind } = p, order = mind?.order?.do;
        const squad = order === 'pin' || order === 'flank' ? world.squads.find((q) => q.of.includes(id))?.id : null;
        frame.people.push({ id, x, y, face, order, squad, near: fighting(p) && apart(me, p) < 2.5, aims: mind?.foe?.id === me.id });
      }
    }
    this.steps[this.next] = frame;
    this.next = (this.next + 1) % STEPS;
    if (dead) return replay(me, this.steps.slice(this.next).concat(this.steps.slice(0, this.next)).filter(Boolean));
  }
}

/** Rounds leave from the shot's muzzle, then from the last place they reached. */
function shots(frames, involved) {
  const lines = [];
  let flying = [];
  frames.forEach(({ events }, step) => {
    const next = [];
    for (const e of events) {
      if (e.kind === 'shot' && involved.has(e.by)) flying.push(e);
      if (e.kind !== 'flew') continue;
      const from = flying.find((p) => p.x === e.x && p.y === e.y && p.z === e.z);
      if (!from) continue;
      const { by } = from;
      next.push({ x: e.tx, y: e.ty, z: e.tz, by });
      lines.push({ step, by, x: e.x, y: e.y, tx: e.tx, ty: e.ty });
    }
    flying = next;
  });
  return lines;
}

/** Include a shot at the player even if it stopped short of a near miss. */
function aimedAt(player, shooter, shot) {
  const dx = player.x - shot.x, dy = player.y - shot.y;
  return shooter.aims || (dx * shot.dx + dy * shot.dy > 0 && Math.abs(dx * shot.dy - dy * shot.dx) < 1);
}

/** Keep only the paths of those who took part, with no orders attached. */
function replay(me, frames) {
  const last = me.killedBy, bled = !last || last.cause === 'blood loss' || last.at < me.diedAt;
  const killer = !bled && last.by !== me.id ? last.by : null;
  const involved = new Set([me.id, killer]), pins = [], flanks = new Set();
  for (const { people, events } of frames) {
    const player = people.find((p) => p.id === me.id);
    for (const p of people) {
      if (p.near) involved.add(p.id);
      if (p.id === killer && p.order === 'flank' && p.squad != null) flanks.add(p.squad);
    }
    for (const e of events) {
      if (e.kind === 'flew' || e.by == null || e.by === me.id) continue;
      if (e.kind === 'shot') {
        const shooter = people.find((p) => p.id === e.by);
        if (!shooter || !aimedAt(player, shooter, e)) continue;
        if (e.by !== killer && shooter.order === 'pin' && direction(player, shooter) === 'in front of you') pins.push(shooter.squad);
      }
      involved.add(e.by);
    }
  }
  const tracks = [];
  for (const id of involved) {
    const path = [];
    frames.forEach(({ people }, step) => {
      const p = people.find((person) => person.id === id);
      if (p) path.push({ step, x: p.x, y: p.y, face: p.face });
    });
    if (path.length) tracks.push({ id, path });
  }
  const enemy = tracks.find((t) => t.id === killer)?.path.at(-1);
  const sentence = explain(me, bled, enemy, pins.some((squad) => flanks.has(squad)));
  return { tracks, lines: shots(frames, involved), killer, sentence, end: frames.length - 1 };
}

/** Directions are relative to where the player was looking, not to the screen. */
function direction(me, other) {
  const angle = Math.atan2(other.y - me.y, other.x - me.x) - me.face;
  if (Math.cos(angle) > 0.707) return 'in front of you';
  if (Math.cos(angle) < -0.707) return 'behind you';
  return Math.sin(angle) > 0 ? 'to your left' : 'to your right';
}

function explain(me, bled, enemy, flanked) {
  if (bled) return 'You bled to death.';
  const { cause, by } = me.killedBy;
  if (cause === 'burning fuel') return 'You were caught in burning fuel.';
  if (by === me.id) return /grenade/i.test(cause) ? 'Your own grenade killed you.' : 'You dealt the last blow yourself.';
  if (!enemy) return `You died from ${cause}.`;
  const where = direction(me, enemy), distance = Math.round(apart(me, enemy));
  if (flanked && where === 'behind you') return 'One fired from the front; the squad’s flanker killed you from behind.';
  return `Your killer was ${distance < 1 ? 'within reach' : `${distance} metre${distance === 1 ? '' : 's'} away`}, ${where}.`;
}
