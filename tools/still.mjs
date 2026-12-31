// Each hostile who stands still, does not fire and is near the player: for how
// long, and what they thought they were doing. The player is on the move, holds
// a place, or holds it and never fires:  node tools/still.mjs 1,2,3 moves|holds|quiet
// Fails if someone up, armed and in the fight stood so for LONG seconds.

import { QuickFight } from '../src/modes/quick.js';
import { adopt, lead } from '../src/modes/auto.js';
const LONG = 25;
const [seeds, way, weather = 'sun'] = process.argv.slice(2), sums = new Map(), shown = new Map();
const statues = new Map();
for (const seed of seeds.split(',').map(Number)) {
  const s = new QuickFight({ seed, weather }), { world: w, me } = s, at = new Map(), fired = new Map();
  adopt(s);
  const mind = me.mind;
  for (let k = 1; k <= 300 * 60; k++) {
    // Fear is left to them, so that they still duck.
    Object.assign(me, { hp: 100, wounds: [], shock: 0, stamina: 1, tired: 0, state: 'up' });
    s.over = null;
    // One who holds a place: on for twenty seconds in every sixty, then stays, firing back or not.
    const stays = way !== 'moves' && k % 3600 > 1200;
    if (!stays) { me.mind = mind; lead(s); }
    else if (way === 'quiet') { me.mind = null; Object.assign(me.intent, { walkX: 0, walkY: 0, trigger: false }); }
    const from = [me.x, me.y];
    s.step();
    if (stays && way === 'holds') [me.x, me.y] = from;
    for (const e of w.events) if (e.kind === 'shot') fired.set(e.by, k);
    if (k % 30 !== 0) continue;
    for (const p of w.people) {
      const m = p.mind;
      if (p.team !== 'hostile' || p.state !== 'up' || !m) continue;
      const far = Math.hypot(p.x - me.x, p.y - me.y), o = at.get(p.id);
      // Someone who knows of nobody may stand where they like.
      const idle = !p.surrendered && !m.foe && !m.fleeing;
      if (idle || !o || Math.hypot(p.x - o.x, p.y - o.y) > 0.4 || k - (fired.get(p.id) ?? 0) < 60) { at.set(p.id, { x: p.x, y: p.y, k }); continue; }
      if (far > 30) continue;
      const long = (k - o.k) / 60;
      let statue = null;
      if (long < 6) continue;
      if (long >= LONG && !p.surrendered) statue = `seed ${seed}, ${p.kind} ${p.id}`;
      const q = w.squads.find((v) => v.of.includes(p.id)), f = m.foe;
      const key = [p.surrendered ? 'SURRENDERED' : m.plan, `order ${m.order?.do ?? '-'}`, `squad ${q?.plan ?? '-'}`, m.posture, f ? (f.seen ? 'sees' : f.far ? 'far' : 'knows') : 'no foe', m.path ? 'path' : '-', p.task?.kind ?? '-', p.hands ? p.hands.def.split('.')[0] : 'empty', m.a.holds ? 'marksman' : ''].join(' | ');
      if (statue) statues.set(statue, `${long.toFixed(0)} s at ${(k / 60).toFixed(0)} s, ${far.toFixed(0)} m off, at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${key}, kick ${p.kick.toFixed(1)}, supp ${p.suppressed.toFixed(1)}, foe ${f ? (w.time - f.at).toFixed(1) : '-'}, stuck ${m.stuck.toFixed(1)}, stance ${p.stance}, doors ${JSON.stringify(m.blocked ?? {})} ${w.doors.filter((d) => !d.gone && Math.hypot(d.x - p.x, d.y - p.y) < 1.6).map((d) => `${d.id} swing ${d.swing.toFixed(2)} held ${d.held ?? 0} lost ${d.lost}`).join('; ')}`);
      const v = sums.get(key) ?? { s: 0, most: 0, who: new Set() };
      v.s += 0.5; v.most = Math.max(v.most, long); v.who.add(`${seed}:${p.id}`); sums.set(key, v);
      if (long >= 10 && !shown.has(key)) shown.set(key, `${p.kind} ${far.toFixed(0)} m off, ${Math.min(p.x, p.y, w.w - p.x, w.h - p.y).toFixed(0)} m from the edge, still ${long.toFixed(0)} s, foe ${f ? `${(w.time - f.at).toFixed(1)} s old` : '-'}, cover ${m.cover?.kind ?? '-'}, stance ${p.intent.stance}, walk ${Math.hypot(p.intent.walkX, p.intent.walkY).toFixed(1)}, stuck ${m.stuck.toFixed(1)}, supp ${p.suppressed.toFixed(2)}, shown ${(p.shown ?? 0).toFixed(2)}, blocked ${m.blockedFor?.toFixed?.(1)}, seed ${seed} at ${(k / 60).toFixed(0)} s`);
    }
  }
}
const all = [...sums].sort((a, b) => b[1].s - a[1].s), total = all.reduce((n, [, v]) => n + v.s, 0);
console.log(`${way} ${seeds}: ${total.toFixed(0)} person-seconds stood 6 s or more within 30 m`);
for (const [key, v] of all.slice(0, 28)) console.log(`${way} ${v.s.toFixed(0).padStart(5)} s  most ${v.most.toFixed(0).padStart(3)}  who ${String(v.who.size).padStart(3)}  ${key}${shown.has(key) ? `\n${way}        e.g. ${shown.get(key)}` : ''}`);
console.log(`${way} ${seeds}: ${statues.size} stood for ${LONG} s or more in the fight${[...statues].map(([k, v]) => `\n   ${k}: ${v}`).join('')}`);
if (statues.size > 0) process.exitCode = 1;
