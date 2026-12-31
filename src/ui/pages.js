// The pages over the fight: title, the day's card, pause, the ends, settings.

import { def } from '../data/catalogue.js';
import { THEMES } from '../data/themes.js';
import { BEARDS, DYES, EYES, HAIR, SKINS, STYLES, anyone } from '../data/looks.js';
import { Rng } from '../core/rng.js';
import { SKIES } from '../map/ground.js';
import { DAYS } from '../campaign/journey.js';
import { ENDINGS, say } from '../modes/days.js';
import { PRESETS, SANDBOX, clock } from '../modes/quick.js';
import { h, fill } from './dom.js';
import { plan, roads } from './plan.js';
import { portrait } from './portrait.js';
import { replay } from './replay.js';
import { ACTIONS, keyName } from './input.js';
import { tip, tips } from './tips.js';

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

  title({ message = '', saved = null } = {}) {
    const a = this.app;
    return h('main.title', h('header', h('h1', 'Gunfight'), h('p', 'Ten days. One life. Walls that do not hold.')), message ? h('p.message', { role: 'alert' }, message) : null,
      h('nav', { 'aria-label': 'Menu' },
        this.item('New journey', () => a.begin('days'), { first: true, id: 'new-journey', note: 'Ten maps, a different road each time' }),
        saved ? this.item('Continue journey', () => a.loadJourney(), { id: 'continue', note: `Day ${saved.day}, saved ${new Date(saved.at).toLocaleString()}` }) : null,
        this.item('Quick fight', () => this.show('quick'), { id: 'quick', note: 'A district, and three places that hold it' }),
        a.region && !a.region.interrupted ? this.item('Continue region', () => a.loadRegion(), { id: 'continue-region', note: a.region.name + (a.region.over ? ', dead' : '') }) : null,
        this.item('Region', () => a.begin('region'), { id: 'region', note: 'Six districts joined by roads' }),
        this.item('Sandbox', () => this.show('box'), { id: 'sandbox', note: 'Choose the place, the light and the trouble' }),
        this.item('Practise one day', () => this.show('practice'), { note: 'Any day of a journey, by itself' }),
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
        h('label.field.tick', h('span', 'Someone new each time', h('small', 'Every fight and journey draws a face')), h('input', { type: 'checkbox', id: 'anyone', checked: !settings.look.skin, onchange: (e) => keep(e.target.checked ? {} : look, 'anyone') })))),
    h('div.row', this.item('Surprise me', () => keep(anyone(new Rng(a.freshSeed())), 'surprise'), { id: 'surprise' }), this.item('Back', () => a.toTitle(), { first: true })));
  }

  practice() {
    return h('main.sheet', h('h1', 'Practise one day'), h('p.message', { role: 'alert' }), h('p.quiet', 'The day-one kit, nobody following, nothing kept.'),
      h('label.field', 'Day', h('select', { id: 'day', 'data-first': true }, Array.from({ length: DAYS }, (_, i) => h('option', { value: i + 1 }, i + 1)))), h('label.field', 'Seed', this.seedField()),
      h('div.row', this.item('Begin', () => this.go((seed) => this.app.begin('days', { seed, practice: +this.root.querySelector('#day').value })), { id: 'begin-practice' }), this.item('Back', () => this.app.toTitle())));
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

  day(card) {
    const a = this.app;
    const strip = h('ol.way', { 'aria-label': 'The way' }, card.days.map((d, i) => {
      const l = card.log.find((q) => q.day === i + 1);
      return h(`li.r-${d.region}${i + 1 === card.day ? '.now' : ''}${i + 1 < card.day ? '.past' : ''}`, { title: i + 1 <= card.day ? d.title : '' }, h('b', i + 1), l && l.left > 0 ? h('i', { 'aria-label': `${l.left} left standing` }, '\u2022'.repeat(Math.min(6, l.left))) : null);
    }));
    return h('main.card', h('div.card-text',
      h('p.over', card.practice ? `Practice, day ${card.day}` : `Day ${card.day} of ${card.of}`, card.column ? ', after the column' : ''), h('h1', card.place),
      h('p.order', card.order), h('p.brief', card.brief), card.news.map((l) => h('p.line2', l)),
      h('dl', h('dt', 'The light'), h('dd', card.sky), h('dt', 'The ground'), h('dd', card.leaves), h('dt', 'You'), h('dd', card.condition), h('dt', 'In hand'), h('dd', card.hand), h('dt', 'Carried'), h('dd', `${card.rounds} rounds in all; ${card.dressings.length > 0 ? card.dressings.join(', ').toLowerCase() : 'no dressings'}`),
        !card.practice && card.coming > 0 ? [h('dt', 'Behind you'), h('dd', say(card.coming))] : null),
      card.post ? h('p.quiet', 'There is a field post near where you come in. A call from it is heard by everyone.') : null,
      h('div.row', this.item('Go', () => a.beginDay(), { first: true, id: 'go', key: 'Enter' }), card.canRest ? this.item('Rest', () => a.rest(), { id: 'rest', letter: 'H', note: '30 hit points for 40% of a medkit' }) : null,
        card.choice ? this.item(card.column ? 'Take the garrison\'s road' : 'Follow the column instead', () => a.otherRoad(), { id: 'other-road', letter: 'C', note: card.column ? 'More people, and full supply posts' : 'Half the people, and stripped supply posts' }) : null,
        this.item('Title', () => a.toTitle(), { letter: 'M' }))),
    h('div.card-map', plan(a.session, card.leaves), strip, h('p.quiet', `${cap(card.out)}, on day ten. Journey ${card.seed}`)));
  }

  pause(session) {
    const a = this.app;
    return h('main.sheet', h('h1', 'Paused'), h('nav', this.item('Resume', () => a.resume(), { first: true, id: 'resume' }),
      session.kind === 'days' && !session.practice ? this.item('Save the journey', () => a.saveJourney(), { id: 'save', key: keyName(a.input.keys.save) }) : null,
      this.item(session.kind === 'days' ? 'Start this journey again' : 'Start again', () => a.replay()), this.item('Settings', () => this.show('settings', 'pause', session)), this.item('Controls', () => this.show('controls', 'pause', session)),
      this.item(session.kind === 'days' && !session.practice ? 'Leave for the title' : 'Title', () => a.toTitle(), { note: session.kind === 'days' && !session.practice ? 'What is not saved is lost' : null })));
  }

  dead(session) {
    const a = this.app, me = session.me, k = me.killedBy ?? {}, w = session.world;
    const by = k.by && w.person(k.by), gun = k.gun ? def(k.gun).name : null;
    const how = by && by !== me ? `${by.name ? cap(by.name) : `A ${by.kind.replace('_', ' ')}`} with ${gun ? `a ${gun}` : k.cause}${k.far > 1 ? `, from ${Math.round(k.far)} metres` : ''}` : cap(k.cause ?? 'blood loss');
    const places = [...new Set(me.wounds.filter((q) => q.damage > 2).map((q) => q.part.replace(/[LR]$/, '').replace(/([A-Z])/g, ' $1').toLowerCase()))];
    const days = session.kind === 'days';
    // A journey kept already ended by an older build has no last fight to show.
    const { figure = null, play = null } = session.replay ? replay(session, a.settings.steady) : {};
    this.playReplay = play;
    return h('main.sheet.end', h('h1', days ? `Dead on day ${session.day}` : 'Dead'), h('p.order', how), figure, places.length > 0 ? h('p', `Hit in the ${places.join(', ')}.`) : null,
      days ? h('p', `${say(session.day - 1)[0].toUpperCase()}${say(session.day - 1).slice(1)} ${session.day === 2 ? 'day' : 'days'} behind you, ${clock(session.clock)} on your feet.`) : h('p', `Alive for ${clock(session.clock)}.`),
      h('p.quiet.tip', tip(a.input.keys)),
      session.chart && a.regionError ? h('p.message', a.regionError) : null,
      h('div.row', session.chart ? this.item('New person', () => a.another(), { first: true, id: 'another', letter: 'R' }) : this.item(days ? 'Again, from day one' : 'Again', () => a.replay(), { first: true, id: 'again', letter: 'R' }), this.item(days ? 'New journey' : 'New seed', () => a.reroll(), { letter: 'N' }), a.hasSave && days && !session.practice ? this.item('Load the journey', () => a.loadJourney(), { key: keyName(a.input.keys.load) }) : null, this.item('Title', () => a.toTitle(), { letter: 'M' })));
  }

  cleared(session) {
    const a = this.app, best = a.settings.best[session.options.theme ?? 'district'];
    const down = session.world.people.filter((p) => p.team === 'hostile' && p.surrendered && p.state !== 'dead').length;
    return h('main.sheet.end', h('h1', 'Cleared'), h('p.order', clock(session.clock)), best ? h('p', `Best here: ${clock(best)}`) : null, down > 0 ? h('p', `${cap(say(down))} gave up and lived.`) : null,
      h('div.row', this.item('Again', () => a.replay(), { first: true, id: 'again', letter: 'R' }), this.item('New seed', () => a.reroll(), { letter: 'N' }), this.item('Title', () => a.toTitle(), { letter: 'M' })));
  }

  out(session) {
    const a = this.app, j = session, [name, words] = ENDINGS[j.ending];
    const total = (k) => j.log.reduce((n, l) => n + l[k], 0);
    return h('main.sheet.end.wide', h('h1', name), h('p.order', words), h('table', h('thead', h('tr', ['Day', 'Where', 'Time', 'Down', 'Left'].map((t) => h('th', t)))), h('tbody', j.log.map((l) => h('tr', h('td', l.day), h('td', l.title), h('td', clock(l.seconds)), h('td', l.down), h('td', l.left))))),
      h('p', `${clock(j.clock)} in all. ${total('down')} down, ${total('left')} left standing. Posts answered: ${j.posts.saved}.`),
      h('div.row', this.item(j.practice ? 'New seed' : 'New journey', () => a.reroll(), { first: true, letter: 'N' }), this.item('The same again', () => a.replay(), { letter: 'R' }), this.item('Title', () => a.toTitle(), { letter: 'M' })));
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

  /** The ground, where the player is on it, and what is to be taken. */
  map(session) {
    const left = (session.holds ?? []).filter((q) => !q.taken).map((q) => q.title);
    return h('main.sheet.wide', h('h1', session.chart ? session.chart.names[session.chart.here] : 'Map'), plan(session, left.length > 0 ? `To be taken: ${left.join(', ')}` : 'You are marked on it'),
      session.chart ? roads(session.chart) : null,
      session.chart ? this.item(`${session.hour}   Rest four hours`, () => this.app.waitHere(), { id: 'rest-here', off: !session.canRest, note: !session.canRest ? 'Not safe here' : session.bleeding ? 'You could bleed out' : 'Until trouble comes' }) : null,
      left.length > 0 ? h('p.quiet', `${session.radio ? 'Their radio calls squads in and sends them faster: take the post, or break the set.' : 'Their radio is dead: each squad is on its own.'} The armoury has their best guns. The aid post has kits. Whichever you leave till last, you will have to keep.`) : null,
      h('div.row', this.item('Back', () => this.app.resume(), { first: true, key: keyName(this.app.input.keys.map) })));
  }

  journal(session) {
    const rows = session.log ?? [];
    return h('main.sheet', h('h1', 'Journal'), rows.length === 0 ? h('p.quiet', 'Nothing written yet.') : rows.map((l) => h('p', h('b', `Day ${l.day}. ${l.title}. `), `${cap(say(l.down))} down, ${say(l.left)} left standing, ${clock(l.seconds)}.`)), h('div.row', this.item('Back', () => this.app.resume(), { first: true })));
  }

  wait(words) {
    return h('main.sheet.wait', h('p', { role: 'status' }, words), h('p.quiet', tip(this.app.input.keys)));
  }

  broken(why) {
    return h('main.sheet', h('h1', 'It will not start'), h('p.message', { role: 'alert' }, why), h('p.quiet', 'Gunfight draws with WebGL2. Try a current browser with hardware acceleration switched on.'));
  }
}
