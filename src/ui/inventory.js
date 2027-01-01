// The kit: what is worn and held, what it carries, and what lies in reach.
// Things are dragged between grids; every move goes through the hands.

import { ITEMS, spec } from '../data/catalogue.js';
import { ARMOUR } from '../data/gear.js';
import { CARTRIDGES, LOADS } from '../data/guns.js';
import { canReach, cellsOf, count, figures, fits, has, near } from '../sim/items.js';
import { TRADES, asked, given, owed, shopOf } from '../sim/trade.js';
import { countable, magFeel } from '../sim/weapon.js';
import { h, fill } from './dom.js';
import { icon } from './icons.js';

const CELL = 40;
const SLOT_NAMES = { head: 'Head', face: 'Face', ears: 'Ears', hat: 'Hat', under: 'Undershirt', top: 'Shirt', coat: 'Coat', vest: 'Vest', carrier: 'Carrier', rig: 'Rig', pack: 'Pack', legs: 'Trousers', feet: 'Boots', hands: 'Gloves', band: 'Armband', tape: 'Tape' };
const HOLDS = ['rig', 'carrier', 'legs', 'coat', 'top', 'pack'];

/** What is known of a gun's load by looking and by its weight. */
const loadOf = (item, d) => (countable(d) ? `${count(item)} of ${d.holds}` : d.family ? (item.mag ? magFeel(count(item.mag), spec(item.mag).rounds) : 'no magazine') : magFeel(count(item), d.holds));

export class Inventory {
  /** `act` is given what the hands are to do; `ask` does a thing at once and promises why not. */
  constructor(root, act, ask) {
    this.root = root;
    this.act = act;
    this.ask = ask;
    this.open = false;
    this.drag = null;
    this.note = h('div.inv-note');
    this.body = h('div.inv-cols');
    this.info = h('div.inv-info', { 'aria-live': 'polite' });
    this.ghost = h('div.inv-ghost');
    this.key = '';
    fill(root, h('div.inv', { role: 'dialog', 'aria-label': 'Kit' }, this.body, h('footer.inv-foot', this.info, this.note)), this.ghost);
    root.addEventListener('pointermove', (e) => this.moved(e));
    root.addEventListener('pointerup', (e) => this.dropped(e));
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    root.hidden = true;
  }

  show(world) {
    this.world = world;
    this.open = true;
    this.root.hidden = false;
    this.key = '';
    this.draw();
  }

  hide() {
    this.open = false;
    this.drag = null;
    this.ghost.hidden = true;
    this.root.hidden = true;
  }

  /** Draws again if anything shown has changed. */
  refresh(world) {
    if (!this.open) return;
    this.world = world;
    if (!this.drag) this.draw();
  }

  draw() {
    const w = this.world, me = w.player, around = this.around();
    const told = (list) => list.map((i) => [i.id, i.n, count(i), i.uses, i.wear, i.place]);
    const key = JSON.stringify([told(w.items.ownedBy(me)), around.map(([name, , list]) => [name, told(list)])], (k, v) => (k === 'in' ? v.id : v));
    if (key === this.key) return;
    this.key = key;
    const wornCard = (slot) => {
      const i = me.worn[slot];
      return i ? h('div.slot', { 'data-worn': slot }, h('span.slot-name', SLOT_NAMES[slot]), this.tile(i, true)) : null;
    };
    const hand = me.hands;
    const sling = (n) => {
      const i = me.slots[n];
      return h('div.slot.slot-gun', { 'data-to': JSON.stringify({ at: 'sling', n }) }, h('span.slot-name', ['Sling 1', 'Sling 2', 'Holster'][n]), i ? this.tile(i) : h('span.slot-empty', 'empty'));
    };
    const plates = me.worn.carrier ? w.items.where((p) => p.at === 'plate' && p.in === me.worn.carrier) : [];
    fill(this.body,
      h('section.inv-col', h('h2', 'On you'),
        h('div.slot.slot-gun', { 'data-to': JSON.stringify({ at: 'hands' }) }, h('span.slot-name', 'In hand'), hand ? this.tile(hand) : h('span.slot-empty', 'nothing')),
        sling(0), sling(1), sling(2),
        h('div.worn', { 'data-to': JSON.stringify({ at: 'worn' }) }, Object.keys(SLOT_NAMES).map(wornCard)),
        plates.length > 0 ? h('div.slot', h('span.slot-name', 'Plates'), plates.map((i) => this.tile(i, true))) : null),
      h('section.inv-col.inv-carried', h('h2', `Carried, ${me.load.toFixed(1)} kg`), HOLDS.map((slot) => {
        const i = me.worn[slot];
        return i && spec(i).grids?.length ? this.holder(i, spec(i).name) : null;
      })),
      h('section.inv-col.inv-around', { 'data-to': JSON.stringify({ at: 'floor' }) }, h('h2', 'In reach'), around.length === 0 ? h('p.quiet', 'Nothing in reach. Stand by a body, a crate or a locker.') : around.map(([name, holder, list]) => (holder
        ? this.holder(holder, name)
        : h('div.pile', h('h3', name), h('div.pile-items', list.map((i) => this.tile(i))))))));
  }

  /** Stores, bodies and the floor in reach: [name, holder or null, items]. */
  around() {
    const w = this.world, me = w.player, out = [];
    for (const s of w.stores) if (near(w, me, s.place.x, s.place.y)) out.push([s.trade ? `${TRADES[s.trade].title}: you are owed ${owed(s, me)}` : spec(s).name, s, w.items.inGrid(s)]);
    for (const p of w.people) {
      if (p === me || (p.state === 'up' && !p.surrendered) || !near(w, me, p.x, p.y)) continue;
      const mine = w.items.where((q) => q.in === p);
      const worn = mine.filter((i) => !spec(i).grids?.length || i.place.at !== 'worn');
      if (worn.length > 0) out.push([p.name ? `On ${p.name}` : 'On the body', null, worn]);
      for (const i of mine) if (i.place.at === 'worn' && spec(i).grids?.length) {
        const kept = w.items.where((q) => q.at === 'plate' && q.in === i);
        if (kept.length > 0) out.push(['Plates', null, kept]);
        out.push([spec(i).name, i, w.items.inGrid(i)]);
      }
    }
    const floor = w.items.where((q) => q.at === 'floor' && near(w, me, q.x, q.y));
    if (floor.length > 0) out.push(['On the ground', null, floor]);
    for (const i of floor) if (spec(i).grids?.length && w.items.inGrid(i).length > 0) out.push([spec(i).name, i, w.items.inGrid(i)]);
    return out;
  }

  holder(item, name) {
    const d = spec(item), own = item.place?.in === this.world.player;
    return h('div.holder', h('h3', name, own ? null : item.place?.at === 'fixture' ? null : h('span.take', this.tile(item, true))), h('div.grids', d.grids.map(([w, hh], g) => h('div.grid', {
      style: { width: `${w * CELL}px`, height: `${hh * CELL}px` }, 'data-grid': `${item.id}:${g}`,
    }, this.world.items.inGrid(item, g).map((i) => {
      const [iw, ih] = cellsOf(spec(i), i.place.r);
      const el = this.tile(i);
      Object.assign(el.style, { position: 'absolute', left: `${i.place.x * CELL}px`, top: `${i.place.y * CELL}px`, width: `${iw * CELL - 2}px`, height: `${ih * CELL - 2}px` });
      if (i.place.r) el.classList.add('turned');
      return el;
    })))));
  }

  tile(item, small = false) {
    const d = spec(item);
    const feel = d.kind === 'magazine' ? magFeel(count(item), d.rounds) : null;
    const gunNote = d.kind === 'gun' ? loadOf(item, d) : null;
    const n = feel ?? (d.kind === 'gun' ? (countable(d) ? count(item) : null) : d.heap ? item.n : d.uses > 9 ? `${Math.round((item.uses / d.uses) * 100)}%` : d.uses > 1 ? item.uses : null);
    const label = gunNote ?? n;
    const worn = d.armour && item.wear >= ARMOUR[d.armour].hits;
    const [w, hh] = d.cells;
    return h(`button.tile.k-${d.kind}${worn ? '.spent' : ''}`, {
      type: 'button', 'data-item': item.id, 'aria-label': `${d.name}${label !== null ? `, ${label}` : ''}`, title: d.name,
      style: small ? { width: '64px', height: '40px' } : { width: `${w * CELL - 2}px`, height: `${hh * CELL - 2}px` },
      onpointerdown: (e) => this.grab(e, item), onpointerenter: () => this.tell(item), onfocus: () => this.tell(item),
      onkeydown: (e) => { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); this.swap(item); } },
    }, h('img', { src: icon(item), alt: '', draggable: false }), n !== null ? h(feel ? 'span.n.feel' : 'span.n', n) : null, shopOf(item) && h('span.price', asked(this.world.items, item)));
  }

  /** What an item is, in a line or two of plain figures. */
  tell(item) {
    this.over = item;
    const d = spec(item), w = this.world, bits = [];
    if (d.kind === 'gun') {
      const f = figures(item);
      bits.push(d.cls, d.cartridge, d.modes.join('/'), loadOf(item, d), `${Math.round(60 / d.every)} rpm`, `${(f.moa).toFixed(1)} MOA`, `${(f.length * 100).toFixed(0)} cm`);
      if (item.clean < 0.7) bits.push('fouled: service it with X');
      for (const part of Object.values(item.parts)) bits.push(spec(part).name);
    } else if (d.kind === 'ammo') {
      const c = CARTRIDGES[d.cartridge], l = LOADS[d.load];
      bits.push(d.cartridge, d.load, `${Math.round(c.damage * l.damage)}${d.pellets > 1 ? ` x ${d.pellets}` : ''} damage`, `${d.mps} m/s`, `defeats ${['nothing', 'soft armour', 'light plates', 'heavy plates', 'anything'][Math.min(4, Math.max(0, c.threat + l.threat))]}`);
    } else if (d.kind === 'magazine') bits.push(d.cartridge, magFeel(count(item), d.rounds), [...new Set(item.rounds.map(([a]) => ITEMS.get(a).load))].join(', '));
    else if (d.armour) {
      const a = ARMOUR[d.armour];
      bits.push(`stops ${['pistol', 'magnum', 'rifle', 'heavy rifle', 'armour-piercing'][a.stops]} rounds`, `${Math.max(0, a.hits - item.wear)} of ${a.hits} hits left`);
    } else if (d.kind === 'medical') bits.push({ dress: 'stops one wound bleeding a use', tourniquet: 'stops all bleeding on a limb', kit: 'stops bleeding, then mends limbs and lungs' }[d.treats], `${d.seconds} s`, 'hold its key');
    else if (d.kind === 'grenade') bits.push(d.smoke ? 'smoke' : 'fragments', `${d.fuse} s fuse`);
    else if (d.kind === 'part') bits.push(Object.entries(d.does).map(([k, v]) => `${k} ${v}`).join(', '));
    bits.push(`${w.items.weight(item).toFixed(2)} kg`);
    const shop = this.shop();
    if (shopOf(item)) bits.push(`they ask ${asked(w.items, item)}`);
    else if (shop && has(w.player, item)) bits.push(`they give ${given(w.items, shop, item)}`);
    fill(this.info, h('strong', d.name), ` ${bits.filter(Boolean).join('  /  ')}`);
  }

  grab(e, item) {
    e.preventDefault();
    this.tell(item);
    if (e.button === 2) return this.swap(item);
    if (e.button !== 0) return;
    const d = spec(item), box = e.currentTarget.getBoundingClientRect();
    const [w, hh] = cellsOf(d, item.place?.r);
    this.drag = { item, turned: !!item.place?.r, dx: Math.min(w * CELL - 4, Math.max(4, ((e.clientX - box.left) / box.width) * w * CELL)), dy: Math.min(hh * CELL - 4, Math.max(4, ((e.clientY - box.top) / box.height) * hh * CELL)), sx: e.clientX, sy: e.clientY, live: false };
  }

  turn() {
    if (!this.drag) return;
    this.drag.turned = !this.drag.turned;
    [this.drag.dx, this.drag.dy] = [this.drag.dy, this.drag.dx];
    this.moved({ clientX: this.drag.x ?? this.drag.sx, clientY: this.drag.y ?? this.drag.sy });
  }

  moved(e) {
    const g = this.drag;
    if (!g) return;
    g.x = e.clientX;
    g.y = e.clientY;
    if (!g.live && Math.hypot(g.x - g.sx, g.y - g.sy) < 5) return;
    g.live = true;
    const d = spec(g.item), [w, hh] = cellsOf(d, g.turned);
    const to = this.target(g);
    g.to = to;
    this.ghost.hidden = false;
    this.ghost.className = `inv-ghost ${to ? (to.ok ? 'good' : 'bad') : ''}`;
    Object.assign(this.ghost.style, { left: `${g.x - g.dx}px`, top: `${g.y - g.dy}px`, width: `${w * CELL}px`, height: `${hh * CELL}px` });
    fill(this.ghost, h('img', { src: icon(g.item), alt: '', style: g.turned ? { width: `${hh * CELL}px`, height: `${w * CELL}px`, transform: 'rotate(90deg)' } : { width: `${w * CELL}px`, height: `${hh * CELL}px` } }));
    fill(this.note, to && !to.ok ? to.why : '');
  }

  /** Where a dragged thing would go, and whether it may. */
  target(g) {
    this.ghost.hidden = true;
    const el = document.elementFromPoint(g.x, g.y);
    this.ghost.hidden = false;
    if (!el) return null;
    const w = this.world;
    const tile = el.closest('[data-item]');
    const grid = el.closest('[data-grid]');
    if (tile && +tile.dataset.item !== g.item.id) {
      const on = w.items.get(+tile.dataset.item);
      const od = on && spec(on), d = spec(g.item);
      const joins = od && ((d.heap && on.def === g.item.def) || (d.kind === 'ammo' && od.cartridge === d.cartridge && (od.kind === 'magazine' || od.holds)) || (d.kind === 'magazine' && od.kind === 'gun') || (d.kind === 'part' && od.kind === 'gun') || (od.plates && (d.slot === 'plate' || d.slot === 'side')));
      if (joins) return { ok: true, place: { at: 'on', item: on } };
      if (!grid) return on?.place?.at === 'worn' && od.grids ? { ok: true, place: { at: 'on', item: on } } : { ok: false, why: 'Something is there' };
    }
    if (grid) {
      const [id, n] = grid.dataset.grid.split(':').map(Number), box = grid.getBoundingClientRect();
      const x = Math.round((g.x - g.dx - box.left) / CELL), y = Math.round((g.y - g.dy - box.top) / CELL);
      const holder = w.items.get(id);
      const ok = holder && fits(w.items, g.item, holder, n, x, y, g.turned);
      return { ok, why: 'No room there', place: { at: 'grid', in: holder, g: n, x, y, r: g.turned } };
    }
    const to = el.closest('[data-to]');
    if (!to) return null;
    const place = JSON.parse(to.dataset.to);
    if (place.at === 'worn' && (!spec(g.item).slot || w.player.worn[spec(g.item).slot])) return { ok: false, why: 'It cannot be worn there now' };
    return { ok: true, place };
  }

  dropped() {
    const g = this.drag;
    if (!g) return;
    this.drag = null;
    this.ghost.hidden = true;
    if (!g.live) return;
    if (g.to?.ok) this.act({ do: 'move', item: g.item, to: g.to.place });
    this.key = '';
    this.draw();
  }

  /** A trader's counter in reach. */
  shop() {
    const w = this.world;
    return w.stores.find((s) => s.trade && near(w, w.player, s.place.x, s.place.y));
  }

  /** One press: theirs becomes yours, yours goes on the counter, or falls to the floor where there is none. */
  swap(item) {
    const w = this.world, mine = has(w.player, item);
    this.act({ do: 'move', item, to: !mine ? { at: 'any' } : this.shop() ? { at: 'on', item: this.shop() } : { at: 'floor' }, quick: true });
  }

  /** Keys that act on the thing under the pointer. */
  key1(code) {
    const w = this.world;
    if (code === 'turn') return this.turn();
    if (!this.over || !canReach(w, w.player, this.over)) return;
    this.ask(code, this.over).then((why) => fill(this.note, why && `${why[0].toUpperCase()}${why.slice(1)}`));
  }
}
