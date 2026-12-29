// The nine ways a site is laid out. Each draws in a rectangle of its frame and
// leaves zones behind: rooms with a name and a rectangle, for furniture, lamps
// and the people who hold them.

import { WALL_H } from './lay.js';
import { Lay } from './lay.js';
import { PROPS } from '../data/props.js';

const between = (rng, [a, b]) => rng.int(a, b);
const wallOf = (rng, list) => {
  const w = rng.weighted(list.map((r) => [r, r[2]]));
  return { m: w[0], t: w[1] };
};
const leafOf = (rng, t) => rng.weighted(t.doors.filter((d) => d[1] > 0));

/** Cuts a rectangle into rooms; returns the rooms and the walls they share. */
function cut(rng, x0, y0, x1, y1, [least, most]) {
  const rooms = [];
  const split = (a, b, c, d) => {
    const w = c - a, h = d - b;
    const canX = w >= least * 2, canY = h >= least * 2;
    if ((w <= most && h <= most && rng.chance(0.75)) || (!canX && !canY)) return rooms.push([a, b, c, d]);
    if (canX && (w >= h || !canY)) {
      const s = rng.range(a + least, c - least);
      split(a, b, s, d);
      split(s, b, c, d);
    } else {
      const s = rng.range(b + least, d - least);
      split(a, b, c, s);
      split(a, s, c, d);
    }
  };
  split(x0, y0, x1, y1);
  const shared = [];
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const a = rooms[i], b = rooms[j];
      const ox = [Math.max(a[0], b[0]), Math.min(a[2], b[2])], oy = [Math.max(a[1], b[1]), Math.min(a[3], b[3])];
      if (Math.abs(ox[1] - ox[0]) < 1e-6 && oy[1] - oy[0] > 0.01) shared.push({ i, j, x: ox[0], from: oy[0], to: oy[1], up: true });
      else if (Math.abs(oy[1] - oy[0]) < 1e-6 && ox[1] - ox[0] > 0.01) shared.push({ i, j, y: oy[0], from: ox[0], to: ox[1], up: false });
    }
  }
  return { rooms, shared };
}

/** Doors so every room is joined to the rest, and `extra` of the others. */
function join(rng, rooms, shared, extra) {
  const group = rooms.map((_, i) => i);
  const find = (i) => (group[i] === i ? i : (group[i] = find(group[i])));
  for (const s of rng.shuffle([...shared])) {
    if (s.to - s.from < 1.5) continue;
    const a = find(s.i), b = find(s.j);
    if (a !== b) group[a] = b;
    else if (!rng.chance(extra)) continue;
    s.door = rng.range(s.from + 0.75, s.to - 0.75);
  }
}

function innerWalls(L, rng, shared, w, t, ruined = 0) {
  for (const s of shared) {
    const openings = s.door === undefined ? [] : [{ at: s.door - s.from, wide: 1, kind: 'door', leaf: leafOf(rng, t) }];
    const h = rng.chance(ruined) ? 1 : WALL_H;
    const o = h < 2 ? openings.map((d) => ({ ...d, kind: 'gap' })) : openings;
    if (s.up) L.wall(s.x, s.from, s.x, s.to, w.t, w.m, { h, openings: o });
    else L.wall(s.from, s.y, s.to, s.y, w.t, w.m, { h, openings: o });
  }
}

/** Openings along an outer wall: doors asked for, windows where they fit. */
function openWall(rng, len, t, doors, windowed) {
  const out = doors.map((at) => ({ at, wide: 1.05, kind: 'door', leaf: leafOf(rng, t) }));
  if (!windowed || !t.windows) return out;
  const wide = t.window ?? 1.2;
  for (let at = 1.6; at < len - 1.6; at += wide + 1.6) {
    const a = at + rng.range(0, 0.8);
    if (a + wide / 2 > len - 0.5 || !rng.chance(t.windows)) continue;
    if (out.some((o) => Math.abs(o.at - a) < (o.wide + wide) / 2 + 0.3)) continue;
    const roll = rng.next();
    out.push({ at: a, wide, kind: 'window', broken: roll < 0.35, boarded: roll > 0.85 });
  }
  return out;
}

function shell(L, rng, x0, y0, x1, y1, w, t, { doors = {}, windowed = true, floor, roof = 1, ruined = 0 } = {}) {
  L.surface(x0, y0, x1, y1, floor ?? rng.pick(t.floors), ruined ? 0 : roof);
  const side = (a, b, c, d, len, list) => {
    const openings = openWall(rng, len, t, list ?? [], windowed);
    if (rng.chance(ruined)) openings.push({ at: rng.range(1.5, len - 1.5), wide: rng.range(1.2, 2.6), kind: 'gap' });
    L.wall(a, b, c, d, w.t, w.m, { openings: spaced(openings) });
  };
  side(x0, y0, x1, y0, x1 - x0, doors.s);
  side(x0, y1, x1, y1, x1 - x0, doors.n);
  side(x0, y0, x0, y1, y1 - y0, doors.w);
  side(x1, y0, x1, y1, y1 - y0, doors.e);
}

/** Openings that would run into one another, thinned; doors kept first. */
function spaced(list) {
  const kept = [];
  for (const o of [...list].sort((a, b) => (a.kind === 'door' ? 0 : 1) - (b.kind === 'door' ? 0 : 1))) {
    if (!kept.some((k) => Math.abs(k.at - o.at) < (k.wide + o.wide) / 2 + 0.15)) kept.push(o);
  }
  return kept;
}

const doorAt = (rng, len, avoid = []) => {
  for (let k = 0; k < 20; k++) {
    const at = rng.range(1.2, len - 1.2);
    if (!avoid.some((a) => Math.abs(a - at) < 0.8)) return at;
  }
  return len / 2;
};
const crossings = (shared, up, line, from) => shared.filter((s) => (up ? !s.up : s.up) && (Math.abs(s.from - line) < 0.01 || Math.abs(s.to - line) < 0.01)).map((s) => (up ? s.y : s.x) - from);

function killHouse(L, s, t, rng) {
  const m = 1.5, x0 = s.x + m, y0 = s.y + m, x1 = s.x + s.w - m, y1 = s.y + s.h - m;
  const w = wallOf(rng, t.outer), inner = wallOf(rng, t.inner);
  const { rooms, shared } = cut(rng, x0, y0, x1, y1, t.room);
  join(rng, rooms, shared, t.extra);
  shell(L, rng, x0, y0, x1, y1, w, t, {
    windowed: false, ruined: t.ruined ?? 0,
    doors: {
      w: [doorAt(rng, y1 - y0, crossings(shared, true, x0, y0))], e: [doorAt(rng, y1 - y0, crossings(shared, true, x1, y0))],
      n: rng.chance(0.6) ? [doorAt(rng, x1 - x0, crossings(shared, false, y1, x0))] : [], s: rng.chance(0.6) ? [doorAt(rng, x1 - x0, crossings(shared, false, y0, x0))] : [],
    },
  });
  innerWalls(L, rng, shared, inner, t, t.ruined ?? 0);
  for (const r of rooms) L.zones.push({ name: 'room', r, inside: true, lit: !t.ruined });
}

function office(L, s, t, rng) {
  const m = 1.5, x0 = s.x + m, y0 = s.y + m, x1 = s.x + s.w - m, y1 = s.y + s.h - m;
  const w = wallOf(rng, t.outer), inner = wallOf(rng, t.inner);
  const lobby = rng.range(...t.lobby), mid = (y0 + y1) / 2 + rng.range(-1.5, 1.5), half = t.corridor / 2;
  const back = x1 - rng.range(0, 0.01);
  shell(L, rng, x0, y0, x1, y1, w, t, { doors: { w: [mid - y0], e: [mid - y0], s: rng.chance(0.5) ? [lobby / 2] : [] } });
  L.zones.push({ name: 'lobby', r: [x0, y0, x0 + lobby, y1], inside: true, lit: true });
  L.zones.push({ name: 'corridor', r: [x0 + lobby, mid - half, x1, mid + half], inside: true, lit: true });
  L.wall(x0 + lobby, y0, x0 + lobby, y1, inner.t, inner.m, { openings: [{ at: mid - y0, wide: t.corridor - 0.2, kind: 'gap', top: 2.3 }, ...(rng.chance(0.6) ? [{ at: (y1 - y0) * 0.86, wide: 1, kind: 'door', leaf: leafOf(rng, t) }] : [])] });
  const open = rng.chance(0.5) ? 1 : 0;
  for (const side of [0, 1]) {
    const a = side ? mid + half : y0, b = side ? y1 : mid - half, edge = side ? a : b;
    if (side === open && x1 - x0 - lobby > 12) {
      // The open floor: cubicles behind panels.
      const gaps = [];
      for (let x = 2; x < x1 - x0 - lobby - 1.5; x += rng.range(4, 7)) gaps.push({ at: x, wide: rng.range(1.2, 2), kind: 'gap', top: 2.3 });
      L.wall(x0 + lobby, edge, back, edge, inner.t, inner.m, { openings: gaps });
      const [cw, cd] = t.cubicle;
      for (let x = x0 + lobby + 1.6; x + cw < x1 - 1; x += cw + 1.3) {
        for (let y = a + 1.1; y + cd < b - 1; y += cd + 1.3) {
          L.box(x, y, 0, x + cw, y + 0.05, 1.45, t.panel);
          L.box(x, y, 0, x + 0.05, y + cd, 1.45, t.panel);
          if (t.furniture.office[0][0] === 'desk') L.prop('desk', x + cw / 2, y + 0.55, 0);
          else L.prop('single_bed', x + 0.7, y + 1.25, 0);
        }
      }
      L.zones.push({ name: 'floor', r: [x0 + lobby, a, x1, b], inside: true, lit: true });
      continue;
    }
    let x = x0 + lobby;
    while (x < x1 - 0.5) {
      let e = x + rng.range(...t.room);
      if (x1 - e < t.room[0]) e = x1;
      const glassy = rng.chance(t.glassy), len = e - x;
      const at = rng.range(0.8, len - 0.8);
      const openings = [{ at, wide: 1, kind: 'door', leaf: leafOf(rng, t) }];
      if (glassy && len > 3.2) {
        const g = at > len / 2 ? at / 2 - 0.25 : (at + len) / 2 + 0.25;
        openings.push({ at: g, wide: Math.min(1.8, Math.abs(g - at) * 2 - 1.6), kind: 'window', sill: 1.05 });
      }
      L.wall(x, edge, e, edge, inner.t, inner.m, { openings: openings.filter((o) => o.wide > 0.5) });
      if (e < x1 - 0.1) L.wall(e, a, e, b, inner.t, inner.m, { openings: rng.chance(0.25) ? [{ at: (b - a) * 0.5, wide: 1, kind: 'door', leaf: leafOf(rng, t) }] : [] });
      L.zones.push({ name: rng.chance(0.3) ? 'meeting' : 'office', r: [x, a, e, b], inside: true, lit: true });
      x = e;
    }
  }
}

function house(L, rng, x0, y0, x1, y1, t) {
  const w = wallOf(rng, t.outer), inner = wallOf(rng, t.inner);
  const { rooms, shared } = cut(rng, x0, y0, x1, y1, [3, 6]);
  join(rng, rooms, shared, 0.3);
  shell(L, rng, x0, y0, x1, y1, w, t, {
    doors: { s: [doorAt(rng, x1 - x0, crossings(shared, false, y0, x0))], n: [doorAt(rng, x1 - x0, crossings(shared, false, y1, x0))], w: rng.chance(0.5) ? [doorAt(rng, y1 - y0, crossings(shared, true, x0, y0))] : [], e: rng.chance(0.5) ? [doorAt(rng, y1 - y0, crossings(shared, true, x1, y0))] : [] },
  });
  innerWalls(L, rng, shared, inner, t);
  const area = (r) => (r[2] - r[0]) * (r[3] - r[1]);
  const sorted = [...rooms].sort((a, b) => area(b) - area(a));
  const names = ['living', 'kitchen', 'bedroom', 'bedroom', 'garage', 'hall'];
  sorted.forEach((r, i) => L.zones.push({ name: i === sorted.length - 1 && i > 1 ? 'bath' : names[i % names.length], r, inside: true, lit: rng.chance(0.8) }));
}

function homes(L, s, t, rng) {
  const n = between(rng, t.houses);
  const lot = s.w / n;
  const [fm, fh] = t.fence;
  L.wall(s.x + 0.5, s.y + 0.5, s.x + s.w - 0.5, s.y + 0.5, 0.06, fm, { h: fh, openings: gapsAlong(rng, s.w - 1, 2, 1.6) });
  L.wall(s.x + 0.5, s.y + s.h - 0.5, s.x + s.w - 0.5, s.y + s.h - 0.5, 0.06, fm, { h: fh, openings: gapsAlong(rng, s.w - 1, 2, 1.6) });
  for (let i = 0; i < n; i++) {
    const hw = Math.min(lot - 2.4, rng.range(t.house[0][0], t.house[1][0])), hh = Math.min(s.h - 5, rng.range(t.house[0][1], t.house[1][1]));
    const x = s.x + lot * i + (lot - hw) / 2 + rng.range(-0.4, 0.4), y = s.y + (s.h - hh) / 2 + rng.range(-1, 1);
    house(L, rng, x, y, x + hw, y + hh, t);
    if (i > 0) L.wall(s.x + lot * i, s.y + 1, s.x + lot * i, s.y + s.h - 1, 0.06, fm, { h: fh, openings: gapsAlong(rng, s.h - 2, 2, 1.5) });
    L.zones.push({ name: 'garden', r: [s.x + lot * i + 1, s.y + 1, s.x + lot * (i + 1) - 1, y - 0.5] });
    L.zones.push({ name: 'garden', r: [s.x + lot * i + 1, y + hh + 0.5, s.x + lot * (i + 1) - 1, s.y + s.h - 1] });
  }
}

const gapsAlong = (rng, len, n, wide) => spaced(Array.from({ length: n }, (_, i) => ({ at: (len * (i + rng.range(0.25, 0.75))) / n, wide, kind: 'gap' })));

function warehouse(L, s, t, rng) {
  const yard = s.w * 0.2;
  const x0 = s.x + yard, y0 = s.y + 1.5, x1 = s.x + s.w - 1.5, y1 = s.y + s.h - 1.5;
  const w = wallOf(rng, t.outer), inner = wallOf(rng, t.inner);
  L.surface(x0, y0, x1, y1, rng.pick(t.floors), 1);
  const bays = (len, n) => gapsAlong(rng, len, n, t.bay).map((o) => ({ ...o, top: 2.4 }));
  const door = (len) => [{ at: rng.range(1.5, len - 1.5), wide: 1.05, kind: 'door', leaf: leafOf(rng, t) }];
  L.wall(x0, y0, x0, y1, w.t, w.m, { openings: spaced([...bays(y1 - y0, between(rng, t.bays))]) });
  L.wall(x1, y0, x1, y1, w.t, w.m, { openings: spaced([...bays(y1 - y0, 1), ...door(y1 - y0)]) });
  L.wall(x0, y0, x1, y0, w.t, w.m, { openings: door(x1 - x0) });
  L.wall(x0, y1, x1, y1, w.t, w.m, { openings: door(x1 - x0) });
  const [cw, cd] = t.cabin;
  const cx = x1 - cw, cy = rng.chance(0.5) ? y0 : y1 - cd;
  L.wall(cx, cy, cx, cy + cd, inner.t, inner.m, { openings: [{ at: 1, wide: 1, kind: 'door', leaf: leafOf(rng, t) }, { at: cd / 2 + 0.9, wide: 1.6, kind: 'window', sill: 1.05 }] });
  L.wall(cx, cy === y0 ? cy + cd : cy, x1, cy === y0 ? cy + cd : cy, inner.t, inner.m, { openings: [{ at: cw / 2, wide: 2, kind: 'window', sill: 1.05 }] });
  L.zones.push({ name: 'office', r: [cx, cy, x1, cy + cd], inside: true, lit: true });
  L.zones.push({ name: 'hall', r: [x0, y0, x1, y1], inside: true, lit: true });
  L.zones.push({ name: 'yard', r: [s.x + 1, y0, x0 - 0.5, y1] });
  // Rows of racks with aisles between them, clear of the bays and the office.
  let left = between(rng, t.racks);
  for (let y = y0 + 2.4; y < y1 - 1.8 && left > 0; y += t.aisle + 1) {
    for (let x = x0 + 4.5; x + 2.2 < x1 - 2 && left > 0; x += 4.6) {
      if (x + 2.5 > cx && y > cy - 1.6 && y < cy + cd + 1.6) continue;
      if (rng.chance(0.18)) continue;
      L.prop('rack', x, y, 0);
      left--;
    }
  }
  scatter(L, rng, [s.x + 1, y0, x0 - 1, y1], 'container', between(rng, t.containers) > 1 ? 1 : 0, 0.8, [1, 3]);
  scatter(L, rng, [x0 + 1.5, y0 + 1.5, x1 - 1.5, y1 - 1.5], 'container', Math.max(0, between(rng, t.containers) - 2), 1.2);
  scatter(L, rng, [x0 + 1.5, y0 + 1.5, x1 - 1.5, y1 - 1.5], 'forklift', between(rng, t.forklifts), 1);
  if (rng.chance(0.6)) scatter(L, rng, [s.x + 1, y0, x0 - 1, y1], 'lorry', 1, 0.8, [1, 3]);
}

function compound(L, s, t, rng) {
  const x0 = s.x + 1, y0 = s.y + 1, x1 = s.x + s.w - 1, y1 = s.y + s.h - 1;
  const w = wallOf(rng, t.outer);
  const gate = (len) => ({ at: rng.range(len * 0.3, len * 0.7), wide: t.gate, kind: 'gap' });
  const west = gate(y1 - y0);
  L.wall(x0, y0, x0, y1, w.t, w.m, { h: 2.5, openings: [west] });
  L.wall(x1, y0, x1, y1, w.t, w.m, { h: 2.5, openings: [{ ...gate(y1 - y0), wide: 1.8 }] });
  L.wall(x0, y0, x1, y0, w.t, w.m, { h: 2.5, openings: rng.chance(0.5) ? [{ ...gate(x1 - x0), wide: 1.4 }] : [] });
  L.wall(x0, y1, x1, y1, w.t, w.m, { h: 2.5, openings: rng.chance(0.5) ? [{ ...gate(x1 - x0), wide: 1.4 }] : [] });
  const gy = y0 + west.at;
  L.box(x0 + 2.4, gy - 1.6, 0, x0 + 3, gy + 0.4, 1, 'sand');
  for (const [cx, cy] of [[x0 + 1.4, y0 + 1.4], [x1 - 1.4, y0 + 1.4], [x0 + 1.4, y1 - 1.4], [x1 - 1.4, y1 - 1.4]]) {
    if (!rng.chance(0.6)) continue;
    const dx = cx < (x0 + x1) / 2 ? 1 : -1, dy = cy < (y0 + y1) / 2 ? 1 : -1;
    L.box(cx + dx * 0.9 - 0.25, cy - 0.7, 0, cx + dx * 0.9 + 0.25, cy + 0.9, 0.95, 'sand');
    L.box(cx - 0.7, cy + dy * 0.9 - 0.25, 0, cx + 0.7, cy + dy * 0.9 + 0.25, 0.95, 'sand');
  }
  const huts = [];
  for (let k = 0, n = between(rng, t.huts); k < 160 && huts.length < n; k++) {
    const hw = rng.range(t.hut[0][0], t.hut[1][0]), hh = rng.range(t.hut[0][1], t.hut[1][1]);
    const x = rng.range(x0 + 1.6, x1 - hw - 1.6), y = rng.range(y0 + 1.6, y1 - hh - 1.6);
    if (Math.abs(y + hh / 2 - gy) < hh / 2 + 2.2 && x < x0 + 6) continue;
    if (huts.some((h) => x < h[2] + 1.9 && x + hw > h[0] - 1.9 && y < h[3] + 1.9 && y + hh > h[1] - 1.9)) continue;
    huts.push([x, y, x + hw, y + hh]);
  }
  for (const [a, b, c, d] of huts) {
    const wall = wallOf(rng, t.inner);
    const sides = rng.shuffle(['n', 's', 'e', 'w']).slice(0, rng.chance(0.55) ? 2 : 1);
    const doors = {};
    for (const k of sides) doors[k] = [rng.range(1.1, (k === 'n' || k === 's' ? c - a : d - b) - 1.1)];
    shell(L, rng, a, b, c, d, wall, t, { doors });
    L.zones.push({ name: 'hut', r: [a, b, c, d], inside: true, lit: rng.chance(0.8) });
  }
  L.zones.push({ name: 'yard', r: [x0 + 0.5, y0 + 0.5, x1 - 0.5, y1 - 0.5] });
}

function market(L, s, t, rng) {
  const mid = s.y + s.h / 2, half = t.street / 2;
  L.surface(s.x, mid - half, s.x + s.w, mid + half, 'asphalt');
  for (const side of [0, 1]) {
    let x = s.x + 1;
    const front = side ? mid + half : mid - half;
    while (x < s.x + s.w - t.shop[0][0] - 1) {
      const sw = rng.range(t.shop[0][0], t.shop[0][1]), sd = Math.min(s.h / 2 - half - t.alley, rng.range(t.shop[1][0] + 1, t.shop[1][1] + 1.5));
      if (x + sw > s.x + s.w - 1) break;
      const a = side ? front : front - sd, b = side ? front + sd : front;
      const wall = wallOf(rng, t.outer);
      const d1 = rng.range(0.9, sw - 0.9);
      const glass = d1 > sw / 2 ? { at: (d1 - 0.5) / 2, wide: d1 - 1.1 } : { at: (d1 + 0.5 + sw) / 2, wide: sw - d1 - 1.1 };
      const fronts = [{ at: d1, wide: 1.05, kind: 'door', leaf: leafOf(rng, t) }];
      if (glass.wide > 0.6) fronts.push({ ...glass, kind: 'window', sill: 0.5, broken: rng.chance(0.3) });
      const backs = [{ at: rng.range(0.9, sw - 0.9), wide: 1, kind: 'door', leaf: leafOf(rng, t) }];
      L.surface(x, a, x + sw, b, rng.pick(t.floors), 1);
      L.wall(x, a, x + sw, a, wall.t, wall.m, { openings: side ? fronts : backs });
      L.wall(x, b, x + sw, b, wall.t, wall.m, { openings: side ? backs : fronts });
      L.wall(x, a, x, b, wall.t, wall.m);
      L.wall(x + sw, a, x + sw, b, wall.t, wall.m);
      L.zones.push({ name: 'shop', r: [x, a, x + sw, b], inside: true, lit: rng.chance(0.75) });
      x += sw + (rng.chance(0.3) ? rng.range(1.4, 2.6) : 0.2);
    }
    const edge = side ? s.y + s.h - 0.5 : s.y + 0.5;
    L.wall(s.x + 1, edge, s.x + s.w - 1, edge, 0.06, 'wood', { h: 1.8, openings: gapsAlong(rng, s.w - 2, 3, 1.6) });
  }
  L.zones.push({ name: 'street', r: [s.x + 1, mid - half + 0.4, s.x + s.w - 1, mid + half - 0.4] });
  scatter(L, rng, [s.x + 2, mid - half + 0.8, s.x + s.w - 2, mid + half - 0.8], 'stall', between(rng, t.stalls), 0.9, [0, 2]);
  scatter(L, rng, [s.x + 2, mid - half + 0.8, s.x + s.w - 2, mid + half - 0.8], 'car', rng.int(1, 2), 0.9, [0, 2]);
}

function yard(L, s, t, rng) {
  const [cw, cd] = t.cabin;
  const wall = wallOf(rng, t.outer);
  const x0 = s.x + s.w - cw - 1.5, y0 = s.y + (rng.chance(0.5) ? 1.5 : s.h - cd - 1.5);
  shell(L, rng, x0, y0, x0 + cw, y0 + cd, wall, t, { doors: { w: [cd / 2], e: rng.chance(0.5) ? [cd / 2] : [] } });
  L.zones.push({ name: 'office', r: [x0, y0, x0 + cw, y0 + cd], inside: true, lit: true });
  for (let y = s.y + 2.8; y < s.y + s.h - 2; y += t.road) {
    // Sleepers and a pair of rails under each row of stock.
    for (let x = s.x + 1; x < s.x + s.w - 1; x += 0.8) L.surface(x, y - 1.1, x + 0.25, y + 1.1, 'plank');
    let x = s.x + 2 + rng.range(0, 3);
    while (x < s.x + s.w - 7) {
      const kind = rng.weighted(t.stock), w = Lay.span(kind, 0)[0];
      if (x + w < x0 - 1.2 || y + 1.4 < y0 - 1 || y - 1.4 > y0 + cd + 1) if (rng.chance(0.82)) L.prop(kind, x + w / 2, y, rng.chance(0.5) ? 0 : 2);
      x += w + rng.range(...t.gaps);
    }
  }
  L.zones.push({ name: 'yard', r: [s.x + 1, s.y + 1, s.x + s.w - 1, s.y + s.h - 1] });
}

function causeway(L, s, t, rng) {
  const wide = rng.range(...t.deck), mid = s.y + s.h / 2 + rng.range(-1.5, 1.5);
  const a = mid - wide / 2, b = mid + wide / 2;
  L.surface(s.x, s.y, s.x + s.w, s.y + s.h, 'mud');
  L.surface(s.x, a, s.x + s.w, b, 'asphalt');
  for (const y of [a, b]) L.wall(s.x + 1, y, s.x + s.w - 1, y, 0.3, 'concrete', { h: 0.95, openings: gapsAlong(rng, s.w - 2, 3, 1.8) });
  for (const [y0, y1] of [[s.y + 1, a - 1.6], [b + 1.6, s.y + s.h - 1]]) if (y1 - y0 > 2) ditch(L, rng, s.x + 3, (y0 + y1) / 2, s.x + s.w - 3, (y0 + y1) / 2, Math.min(3, y1 - y0), true);
  for (let k = 0, n = between(rng, t.posts); k < n; k++) {
    const x = s.x + (s.w * (k + 0.7)) / (n + 0.4), y = k % 2 ? a + 1.4 : b - 3.2;
    L.box(x, y, 0, x + 0.6, y + 1.9, 1, 'sand');
  }
  for (let k = 0; k < rng.int(2, 4); k++) scatter(L, rng, [s.x + 3, a + 0.6, s.x + s.w - 3, b - 0.6], rng.weighted(t.hulks), 1, 1, [0, 2]);
  L.zones.push({ name: 'deck', r: [s.x + 1, a + 0.4, s.x + s.w - 1, b - 0.4] });
  L.zones.push({ name: 'flats', r: [s.x + 1, s.y + 1, s.x + s.w - 1, a - 0.6] });
  L.zones.push({ name: 'flats', r: [s.x + 1, b + 0.6, s.x + s.w - 1, s.y + s.h - 1] });
}

/** A drain cut in the ground, its spoil heaped along one side. */
function ditch(L, rng, x0, y0, x1, y1, wide, wet) {
  const along = x1 > x0;
  const depth = 0.44;
  for (const [k, z] of [[1, 0.12], [0.8, 0.28], [0.55, depth]]) {
    const h = (wide / 2) * k;
    if (along) L.box(x0 + (1 - k), y0 - h, -z, x1 - (1 - k), y0 + h, 0, 0);
    else L.box(x0 - h, y0 + (1 - k), -z, x0 + h, y1 - (1 - k), 0, 0);
  }
  if (wet) {
    if (along) L.surface(x0 + 0.5, y0 - wide * 0.28, x1 - 0.5, y0 + wide * 0.28, 'water');
    else L.surface(x0 - wide * 0.28, y0 + 0.5, x0 + wide * 0.28, y1 - 0.5, 'water');
  }
}

function fields(L, s, t, rng) {
  L.zones.push({ name: 'field', r: [s.x + 1, s.y + 1, s.x + s.w - 1, s.y + s.h - 1] });
  for (let k = 0, n = between(rng, t.barns); k < n; k++) {
    const w = rng.range(6.5, 9), h = rng.range(5, 7);
    const x = rng.range(s.x + 5, s.x + s.w - w - 4), y = rng.range(s.y + 3, s.y + s.h - h - 3);
    const wall = wallOf(rng, t.outer);
    if (L.zones.some((z) => z.name === 'barn' && x < z.r[2] + 2 && x + w > z.r[0] - 2 && y < z.r[3] + 2 && y + h > z.r[1] - 2)) continue;
    L.surface(x, y, x + w, y + h, rng.pick(t.floors), 1);
    const big = (len) => [{ at: len / 2, wide: 2.2, kind: 'door', leaf: leafOf(rng, t) === 'broken' ? 'broken' : 'double' }];
    L.wall(x, y, x + w, y, wall.t, wall.m, { openings: openWall(rng, w, { ...t, windows: 0.4 }, [], true) });
    L.wall(x, y + h, x + w, y + h, wall.t, wall.m, { openings: big(w) });
    L.wall(x, y, x, y + h, wall.t, wall.m, { openings: big(h) });
    L.wall(x + w, y, x + w, y + h, wall.t, wall.m, { openings: rng.chance(0.6) ? [{ at: h / 2, wide: 1, kind: 'door', leaf: 'hinged' }] : [] });
    L.zones.push({ name: 'barn', r: [x, y, x + w, y + h], inside: true, lit: rng.chance(0.5) });
  }
  const clear = (x, y, r) => !L.zones.some((z) => z.name === 'barn' && x > z.r[0] - r && x < z.r[2] + r && y > z.r[1] - r && y < z.r[3] + r);
  for (let k = 0, n = between(rng, t.ditches); k < n; k++) {
    const up = rng.chance(0.6), wide = rng.range(1.6, 2.4);
    const len = rng.range(8, 16);
    const x = rng.range(s.x + 3, s.x + s.w - (up ? 3 : len + 3)), y = rng.range(s.y + 2, s.y + s.h - (up ? Math.min(len, s.h - 6) + 2 : 3));
    if (up ? clear(x, y + len / 2, 5) : clear(x + len / 2, y, 5)) ditch(L, rng, x, y, up ? x : x + len, up ? y + Math.min(len, s.h - 6) : y, wide, t.ground === 'mud');
  }
  for (let k = 0, n = between(rng, t.hedges); k < n; k++) {
    const x = s.x + (s.w * (k + 0.6)) / (n + 0.3) + rng.range(-1.5, 1.5);
    for (let y = s.y + 1; y < s.y + s.h - 2;) {
      const e = Math.min(s.y + s.h - 1, y + rng.range(3, 7));
      if (clear(x, (y + e) / 2, 3)) {
        L.box(x - 0.4, y, 0, x + 0.4, e, 1.5, 'leaves');
        L.box(x - 0.28, y + 0.2, 1.5, x + 0.28, e - 0.2, 1.8, 'leaves');
        for (let q = y + 0.4; q < e; q += 0.9) L.box(x - 0.05, q, 0, x + 0.05, q + 0.1, 1.4, 'trunk');
      }
      y = e + rng.range(1.3, 2.6);
    }
  }
  for (let k = 0, n = between(rng, t.walls); k < n; k++) {
    const up = rng.chance(0.55), len = rng.range(3, 7), x = rng.range(s.x + 2, s.x + s.w - 8), y = rng.range(s.y + 2, s.y + s.h - 8);
    if (!clear(x, y, len)) continue;
    if (up) L.box(x, y, 0, x + 0.42, y + len, 0.95, t.wall);
    else L.box(x, y, 0, x + len, y + 0.42, 0.95, t.wall);
  }
  const all = [s.x + 2, s.y + 2, s.x + s.w - 2, s.y + s.h - 2];
  scatter(L, rng, all, 'tree', between(rng, t.trees), 0.6);
  scatter(L, rng, all, 'hay_bale', between(rng, t.hay), 0.7);
  scatter(L, rng, all, 'wreck', between(rng, t.wrecks), 0.9);
}

const LAYOUTS = { killHouse, office, homes, warehouse, compound, market, yard, causeway, fields };

/** Whether a frame rectangle holds no matter and no leaf. */
export function bare(L, x0, y0, x1, y1, z1 = 1.9) {
  const [a, b, c, d] = L.rect(x0, y0, x1, y1);
  if (a < 0.6 || b < 0.6 || c > L.world.w - 0.6 || d > L.world.h - 0.6) return false;
  for (let y = b; y <= d + 1e-6; y += 0.12) {
    for (let x = a; x <= c + 1e-6; x += 0.12) {
      for (let z = 0.1; z < z1; z += 0.35) if (L.world.vox.at(x, y, z) !== 0) return false;
      if (L.world.vox.at(x, y, -0.02) === 0) return false;
    }
  }
  return !L.world.doors.some((o) => {
    const mx = o.x + Math.cos(o.a) * o.length * 0.5, my = o.y + Math.sin(o.a) * o.length * 0.5;
    return mx > a - 0.95 && mx < c + 0.95 && my > b - 0.95 && my < d + 0.95;
  });
}

/** Puts up to `n` of a prop where there is room for it and a way round. */
export function scatter(L, rng, [x0, y0, x1, y1], name, n, room = 0.6, turns = [0, 1, 2, 3]) {
  let put = 0;
  for (let k = 0; k < n * 14 && put < n; k++) {
    const turn = rng.pick(turns), [w, d] = Lay.span(name, turn);
    if (x1 - x0 < w || y1 - y0 < d) continue;
    const x = rng.range(x0 + w / 2, x1 - w / 2), y = rng.range(y0 + d / 2, y1 - d / 2);
    if (!bare(L, x - w / 2 - room, y - d / 2 - room, x + w / 2 + room, y + d / 2 + room)) continue;
    L.prop(name, x, y, turn, rng);
    put++;
  }
  return put;
}

/** Furniture for one room, against its walls or out on the floor. */
export function furnish(L, rng, zone, list) {
  const [x0, y0, x1, y1] = zone.r;
  for (const [name, least, most, wall] of list ?? []) {
    if (!PROPS[name]) continue;
    for (let n = rng.int(least, most); n > 0; n--) {
      if (!wall) {
        scatter(L, rng, [x0 + 0.5, y0 + 0.5, x1 - 0.5, y1 - 0.5], name, 1, 0.35);
        continue;
      }
      for (let k = 0; k < 14; k++) {
        // Its back is its north side at turn 0; turned to stand on each wall.
        const side = rng.int(0, 3), [w, d] = Lay.span(name, side);
        const gap = 0.17;
        const x = side === 1 ? x0 + gap + w / 2 : side === 3 ? x1 - gap - w / 2 : rng.range(x0 + w / 2 + gap, Math.max(x0 + w / 2 + gap, x1 - w / 2 - gap));
        const y = side === 0 ? y1 - gap - d / 2 : side === 2 ? y0 + gap + d / 2 : rng.range(y0 + d / 2 + gap, Math.max(y0 + d / 2 + gap, y1 - d / 2 - gap));
        if (x - w / 2 < x0 || x + w / 2 > x1 || y - d / 2 < y0 || y + d / 2 > y1) continue;
        if (!bare(L, x - w / 2, y - d / 2, x + w / 2, y + d / 2)) continue;
        L.prop(name, x, y, side, rng);
        break;
      }
    }
  }
}

/** Lays one whole site in its rectangle. */
export function site(L, s, t, rng) {
  const first = L.zones.length;
  L.surface(s.x, s.y, s.x + s.w, s.y + s.h, t.ground);
  LAYOUTS[t.layout](L, s, t, rng);
  const mine = L.zones.slice(first);
  for (const z of mine) {
    furnish(L, rng, z, t.furniture[z.name]);
    if (!z.inside) continue;
    const [x0, y0, x1, y1] = z.r;
    const nx = Math.min(4, Math.max(1, Math.round((x1 - x0) / 6.5))), ny = Math.min(3, Math.max(1, Math.round((y1 - y0) / 6.5)));
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) L.lamp(x0 + ((x1 - x0) * (i + 0.5)) / nx, y0 + ((y1 - y0) * (j + 0.5)) / ny, { kind: t.layout === 'office' ? 'cool' : 'warm', on: z.lit !== false && rng.chance(0.86) });
  }
  const open = mine.filter((z) => !z.inside || z.name === 'hall' || t.ruined).map((z) => z.r);
  for (let k = 0, n = open.length > 0 ? rng.int(...t.covers) : 0; k < n; k++) {
    const c = rng.weighted(t.cover), r = rng.pick(open);
    if (typeof c === 'string') scatter(L, rng, r, c, 1, 0.7);
    else {
      for (let j = 0; j < 12; j++) {
        const up = rng.chance(0.5), w = up ? c.d : c.w, d = up ? c.w : c.d;
        if (r[2] - r[0] < w + 1 || r[3] - r[1] < d + 1) break;
        const x = rng.range(r[0] + 0.4, r[2] - w - 0.4), y = rng.range(r[1] + 0.4, r[3] - d - 0.4);
        if (!bare(L, x - 0.6, y - 0.6, x + w + 0.6, y + d + 0.6)) continue;
        L.box(x, y, 0, x + w, y + d, c.h, c.m);
        break;
      }
    }
  }
}
