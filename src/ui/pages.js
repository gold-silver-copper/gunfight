// The pages over the fight: title, pause, the ends, the map, settings.

import { def } from '../data/catalogue.js';
import { THEMES } from '../data/themes.js';
import { BEARDS, DYES, EYES, HAIR, SKINS, STYLES, anyone } from '../data/looks.js';
import { Rng } from '../core/rng.js';
import { SKIES } from '../map/ground.js';
import { PRESETS, SANDBOX, clock } from '../modes/quick.js';
import { h, fill } from './dom.js';
import { plan } from './plan.js';
import { portrait } from './portrait.js';
import { replay } from './replay.js';
import { ACTIONS, keyName } from './input.js';
import { tip, tips } from './tips.js';

/** How somebody is, in words. */
const well = (hp) => (hp > 90 ? 'in one piece' : hp > 65 ? 'sore' : hp > 35 ? 'badly hurt' : 'barely standing');
/** About how many, as word of it gets about. */
const say = (n) => (n < 5 ? 'a few' : n < 8 ? 'about half a dozen' : n < 12 ? 'ten or so' : 'more than a dozen');
const cap = (s) => s[0].toUpperCase() + s.slice(1);

export class Pages {
  constructor(root, app) {
    this.root = root;
    this.app = app;
    this.name = null;
    this.sandbox = { preset: 'practice', seed: 1, ...PRESETS.practice };
    root.addEventListener('keydown', (e) => {
      const list = [...root.querySelectorAll('button:not(:disabled), input, select')];
      const i = list.indexOf(document.activeElement);
      if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
        if (document.activeElement?.tagName === 'SELECT') return;
        e.preventDefault();
        list[(i + (e.code === 'ArrowDown' ? 1 : list.length - 1)) % list.length]?.focus();
      }
    });
    // A letter shown on a button presses it, wherever the focus is.
    addEventListener('keydown', (e) => { if (!e.repeat) root.querySelector(`[data-key="${e.code}"]`)?.click(); });
  }

  get open() {
    return this.name !== null;
  }

  show(name, ...rest) {
    this.playReplay = null;
    this.name = name;
    this.args = rest;
    this.root.hidden = false;
    this.root.dataset.page = name;
    fill(this.root, this[name](...rest));
    (this.root.querySelector('[data-first]') ?? this.root.querySelector('button'))?.focus({ preventScroll: true });
    this.root.scrollTop = 0;
  }

  again() {
    if (this.name) this.show(this.name, ...this.args);
  }

  hide() {
    this.playReplay = null;
    this.name = null;
    this.root.hidden = true;
    delete this.root.dataset.page;
    fill(this.root);
  }

  /** A button: `letter` presses it and is shown; `key` is only shown. */
  item(label, onclick, more = {}) {
    return h('button.item', { type: 'button', onclick, 'data-key': more.letter && `Key${more.letter}`, 'data-first': more.first, disabled: more.off, id: more.id }, h('span', label), more.key ?? more.letter ? h('kbd', more.key ?? more.letter) : null, more.note ? h('small', more.note) : null);
  }

  title(message = '') {
    const a = this.app;
    return h('main.title', h('header', h('h1', 'Gunfight'), h('p', 'Ten days. One life. Walls that do not hold.')), message ? h('p.message', { role: 'alert' }, message) : null,
      h('nav', { 'aria-label': 'Menu' },
        a.journey ? this.item('Continue the journey', () => a.load(), { first: true, id: 'continue', note: `The morning of day ${a.journey.day}` }) : null,
        this.item('New journey', () => a.begin('journey'), { first: !a.journey, id: 'journey', note: 'Ten days to the last trucks out. A different road each time' }),
        this.item('Quick fight', () => this.show('quick'), { id: 'quick', note: 'A district full of people. Leave when you like' }),
        this.item('Sandbox', () => this.show('box'), { id: 'sandbox', note: 'Choose the place, the light and the trouble' }),
        this.item('Character', () => this.show('character'), { id: 'character', note: 'Your skin, hair and eyes' }),
        this.item('Settings', () => this.show('settings', 'title')), this.item('Controls', () => this.show('controls', 'title'))));
  }

  seedField(value) {
    return h('input', { type: 'text', inputMode: 'numeric', maxLength: 10, value: value ?? '', placeholder: 'random', 'aria-label': 'Seed', id: 'seed' });
  }

  readSeed() {
    const v = this.root.querySelector('#seed')?.value.trim();
    if (!v) return { seed: this.app.freshSeed() };
    const n = Number(v);
    if (!/^\d+$/.test(v) || n > 4294967295) return { why: 'A seed is a whole number up to 4294967295.' };
    return { seed: n };
  }

  go(start) {
    const { seed, why } = this.readSeed();
    if (why) return fill(this.root.querySelector('.message'), why);
    start(seed);
  }

  quick() {
    const themes = Object.keys(THEMES).sort();
    return h('main.sheet', h('h1', 'Quick fight'), h('p.message', { role: 'alert' }),
      h('label.field', 'Place', h('select', { id: 'theme', 'data-first': true }, h('option', { value: '' }, 'the whole district'), themes.map((t) => h('option', { value: t }, t)))),
      h('label.field', 'Weather', h('select', { id: 'weather' }, h('option', { value: '' }, 'drawn by the seed'), Object.keys(SKIES).map((k) => h('option', { value: k }, k)))),
      h('label.field', 'Seed', this.seedField()),
      h('div.row', this.item('Fight', () => this.go((seed) => this.app.begin('quick', { seed, theme: this.root.querySelector('#theme').value || null, weather: this.root.querySelector('#weather').value || null })), { id: 'fight' }), this.item('Back', () => this.app.toTitle())));
  }

  /** How the player looks. Choosing anything keeps the whole look. */
  character(look = this.app.chosen() ?? anyone(new Rng(this.app.freshSeed()))) {
    const a = this.app, { settings } = a;
    const keep = (next, id) => {
      settings.look = next;
      a.applySettings();
      const at = this.root.scrollTop;
      this.show('character', next.skin ? next : look);
      this.root.scrollTop = at;
      this.root.querySelector(`#${id}`)?.focus({ preventScroll: true });
    };
    const choose = (key, label, list, kind) => h('fieldset.choice', h('legend', label), list.map(([name, value], n) => {
      const id = `${key}-${n}`;
      return h(`button.${kind}`, { type: 'button', id, title: name, 'aria-label': `${label}: ${name}`, 'aria-pressed': String(look[key] === value), style: kind === 'swatch' ? { background: value } : {}, onclick: () => keep({ ...look, [key]: value }, id) }, kind === 'swatch' ? null : name);
    }));
    const words = (list) => list.map((v) => [v, v]);
    return h('main.sheet.wide', h('h1', 'Character'), h('div.character',
      h('div.portraits', h('figure', portrait(look, 'face')), h('figure.above', portrait(look, 'above'), h('figcaption.quiet', 'In the fight, from above'))),
      h('div', choose('skin', 'Skin', SKINS.map((v, n) => [`tone ${n + 1} of ${SKINS.length}`, v]), 'swatch'), choose('eyes', 'Eyes', Object.entries(EYES), 'swatch'),
        choose('hair', 'Hair colour', [...Object.entries(HAIR), ...Object.entries(DYES)], 'swatch'), choose('style', 'Hair', words(STYLES), 'pick'), choose('beard', 'Beard', words(BEARDS), 'pick'),
        h('label.field.tick', h('span', 'Someone new each time', h('small', 'Every fight draws a face')), h('input', { type: 'checkbox', id: 'anyone', checked: !settings.look.skin, onchange: (e) => keep(e.target.checked ? {} : look, 'anyone') })))),
    h('div.row', this.item('Surprise me', () => keep(anyone(new Rng(a.freshSeed())), 'surprise'), { id: 'surprise' }), this.item('Back', () => a.toTitle(), { first: true })));
  }

  box(message = '') {
    const s = this.sandbox;
    const pick = (key, label) => h('label.field', label, h('select', { id: `box-${key}`, onchange: (e) => {
      const v = key === 'enemies' ? +e.target.value : e.target.value;
      if (key === 'preset') Object.assign(s, PRESETS[v]);
      s[key] = v;
      s.seed = this.root.querySelector('#seed').value || s.seed;
      this.show('box');
      this.root.querySelector(`#box-${key}`)?.focus();
    } }, SANDBOX[key].map((v) => h('option', { value: v, selected: s[key] === v }, v))));
    return h('main.sheet.wide', h('h1', 'Sandbox'), h('p.message', { role: 'alert' }, message), h('div.columns',
      h('div', pick('preset', 'Preset'), pick('building', 'Building'), pick('weather', 'Weather'), pick('light', 'Light'), h('label.field', 'Seed', this.seedField(s.seed))),
      h('div', pick('loadout', 'Kit'), pick('ammo', 'Rounds'), pick('injury', 'Wound'), pick('enemies', 'Opposition'), pick('role', 'Their part'))),
    h('div.row', this.item('Start', () => this.go((seed) => { s.seed = seed; this.app.begin('sandbox', s); }), { id: 'start-sandbox', first: true }), this.item('Back', () => this.app.toTitle())));
  }

  pause(session) {
    const a = this.app;
    return h('main.sheet', h('h1', 'Paused'), h('nav', this.item('Resume', () => a.resume(), { first: true, id: 'resume' }),
      session.kind === 'journey' ? null : this.item('Start again', () => a.replay()), this.item('Settings', () => this.show('settings', 'pause', session)), this.item('Controls', () => this.show('controls', 'pause', session)),
      this.item('Title', () => a.toTitle())), h('p.quiet', `Seed ${session.options.seed}`));
  }

  dead(session) {
    const a = this.app, me = session.me, k = me.killedBy ?? {}, w = session.world;
    const by = k.by && w.person(k.by), gun = k.gun ? def(k.gun).name : null;
    const how = by && by !== me ? `${`A ${by.kind.replace('_', ' ')}`} with ${gun ? `a ${gun}` : k.cause}${k.far > 1 ? `, from ${Math.round(k.far)} metres` : ''}` : cap(k.cause ?? 'blood loss');
    const places = [...new Set(me.wounds.filter((q) => q.damage > 2).map((q) => q.part.replace(/[LR]$/, '').replace(/([A-Z])/g, ' $1').toLowerCase()))];
    const { figure = null, play = null } = session.replay ? replay(session, a.settings.steady) : {};
    this.playReplay = play;
    return h('main.sheet.end', h('h1', 'Dead'), h('p.order', how), figure, places.length > 0 ? h('p', `Hit in the ${places.join(', ')}.`) : null,
      h('p', session.card ? `Day ${session.card.day} of ${session.card.of}: ${session.card.title}.` : `Alive for ${clock(session.clock)}.`),
      h('p.quiet.tip', tip(a.input.keys)),
      h('div.row', session.card ? this.item('New journey', () => a.begin('journey'), { first: true, id: 'again', letter: 'R' }) : this.item('Again', () => a.replay(), { first: true, id: 'again', letter: 'R' }), session.card ? null : this.item('New seed', () => a.reroll(), { letter: 'N' }), this.item('Title', () => a.toTitle(), { letter: 'M' })));
  }

  /** The road so far and to come, a square to each day. */
  days(card, done) {
    return h('div.days', { role: 'img', 'aria-label': `Day ${card.day} of ${card.of}` }, Array.from({ length: card.of }, (_, k) => h(`i${k + 1 < done ? '.past' : k + 1 === done ? '.now' : ''}`, k + 1)));
  }

  /** What is known of a stop before one sets foot on it. */
  brief(c) {
    const row = (name, words) => h('p.fact', h('span', name), words);
    return [h('h1', c.title), h('p.order', c.order), h('p', c.brief), row('The light', SKIES[c.sky][1].name),
      c.camp ? null : row('Word is', c.living > 0 && c.dead > 0 ? 'there are men there, and the dead' : c.living > 0 ? `${say(c.living)} men, and armed` : `the dead, ${c.dead > 20 ? 'and a great many' : 'a good few'}`)];
  }

  /** The morning of a day, or the evening at a camp. */
  card(session) {
    const { card: c } = session;
    return h('main.sheet.wide', h('p.quiet', c.camp ? `The night after day ${c.day}` : `Day ${c.day} of ${c.of}`), h('div.stop', h('div', this.brief(c), h('p.fact', h('span', 'You'), well(c.hp))), c.camp ? null : plan(session)),
      this.days(c, c.camp ? c.day + 1 : c.day), h('div.row', this.item('Go', () => this.app.play(), { first: true, id: 'go', key: 'Enter' }), this.item('Title', () => this.app.toTitle(), { letter: 'M' })));
  }

  /** A day behind one, and what comes next. */
  through({ card: c }) {
    const n = c.next;
    return h('main.sheet.end', h('p.quiet', c.camp ? 'The fire is out' : `Day ${c.day} is behind you`), h('h1', n.camp ? 'Night' : `Day ${n.day}`), h('p.order', n.title), h('p', n.brief),
      h('p.quiet', `${c.tally.killed} dead by your hand, ${clock(c.tally.time)} on your feet. You are ${well(c.hp)}.`), this.days(c, n.camp ? c.day + 1 : n.day),
      h('div.row', this.item('Go on', () => this.app.onward(), { first: true, id: 'onward', key: 'Enter' }), this.item('Title', () => this.app.toTitle(), { letter: 'M' })));
  }

  won({ card: c }) {
    return h('main.sheet.end', h('h1', 'Out'), h('p.order', 'The trucks came at first light. You were there, and you were alive.'), h('p', `Ten days, ${c.tally.killed} dead by your hand, ${clock(c.tally.time)} on your feet.`), this.days(c, c.of + 1),
      h('div.row', this.item('New journey', () => this.app.begin('journey'), { first: true, letter: 'N' }), this.item('Title', () => this.app.toTitle(), { letter: 'M' })));
  }

  left(session) {
    const a = this.app;
    return h('main.sheet.end', h('h1', 'Out'), h('p.order', `Alive after ${clock(session.clock)}.`),
      h('div.row', this.item('New seed', () => a.reroll(), { first: true, letter: 'N' }), this.item('Again', () => a.replay(), { id: 'again', letter: 'R' }), this.item('Title', () => a.toTitle(), { letter: 'M' })));
  }

  settings(back, ...rest) {
    const a = this.app, s = a.settings;
    const change = (key, v) => { s[key] = v; a.applySettings(); };
    const tick = (key, label, note) => h('label.field.tick', h('span', label, note ? h('small', note) : null), h('input', { type: 'checkbox', checked: s[key], onchange: (e) => change(key, e.target.checked) }));
    return h('main.sheet', h('h1', 'Settings'), h('label.field', 'Volume', h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.volume, 'data-first': true, oninput: (e) => change('volume', +e.target.value) })),
      h('label.field', 'Interface size', h('select', { onchange: (e) => change('uiScale', +e.target.value) }, [0.75, 1, 1.25, 1.5, 1.75, 2].map((v) => h('option', { value: v, selected: s.uiScale === v }, `${v * 100}%`)))),
      tick('contrast', 'Higher contrast'), tick('steady', 'Steady picture', 'Shots and blasts light things less, and how you died is not played back'), tick('calmAudio', 'Calm sound', 'No ringing, muffling, pulse or breath'),
      h('div.row', this.item('Back', () => (back === 'title' ? a.toTitle() : this.show(back, ...rest)))));
  }

  controls(back, ...rest) {
    const input = this.app.input;
    const groups = [...new Set(ACTIONS.map((x) => x.group))];
    const button = (x) => h(`button.bind${input.clash(x.id) ? '.clash' : ''}`, { type: 'button', 'aria-label': `${x.name}: ${keyName(input.keys[x.id])}`, onclick: (e) => {
      fill(e.currentTarget, 'press a key');
      input.capture = (code) => {
        if (code !== 'Escape' || x.id === 'pause') input.bind(x.id, code);
        this.app.applySettings();
        this.show('controls', back, ...rest);
      };
    } }, keyName(input.keys[x.id]));
    return h('main.sheet.wide', h('h1', 'Controls'), h('p.quiet', 'Choose a key to change it. In the kit: drag to move, right click to take or drop, R turns, X unloads, Z splits. A gamepad works too.'),
      h('div.columns.controls', groups.map((g) => h('section', h('h2', g), ACTIONS.filter((x) => x.group === g).map((x) => h('div.binding', h('span', x.name), button(x)))))),
      h('h2', 'Worth knowing'), h('ul.tips', tips(input.keys).map((t) => h('li', t))),
      h('div.row', this.item('Back', () => (back === 'title' ? this.app.toTitle() : back === 'close' ? this.app.resume() : this.show(back, ...rest)), { first: true }), this.item('Reset keys', () => { input.reset(); this.app.applySettings(); this.show('controls', back, ...rest); })));
  }

  /** The ground, where the player is on it, and the ways out. */
  map(session) {
    return h('main.sheet.wide', h('h1', 'Map'), plan(session),
      h('div.row', this.item('Back', () => this.app.resume(), { first: true, key: keyName(this.app.input.keys.map) })));
  }

  wait(words) {
    return h('main.sheet.wait', h('p', { role: 'status' }, words), h('p.quiet', tip(this.app.input.keys)));
  }

  broken(why) {
    return h('main.sheet', h('h1', 'It will not start'), h('p.message', { role: 'alert' }, why), h('p.quiet', 'Gunfight draws with WebGL2. Try a current browser with hardware acceleration switched on.'));
  }
}
