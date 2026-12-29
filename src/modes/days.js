// The journey as the screen needs it: its lines, its prompt, its card.

import { BUILDINGS } from '../campaign/scenarios.js';
import { DAYS, order, skyOf } from '../campaign/journey.js';
import { Journey, nightCost } from '../campaign/run.js';
import { openWounds } from '../sim/health.js';
import { ITEMS } from '../data/catalogue.js';
import { count } from '../sim/items.js';
import { heldGun, loaded } from '../sim/weapon.js';
import { fighting } from '../sim/world.js';
import { clock } from './quick.js';

const COMPASS = ['EAST', 'NORTH EAST', 'NORTH', 'NORTH WEST', 'WEST', 'SOUTH WEST', 'SOUTH', 'SOUTH EAST'];
const WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const say = (n) => WORDS[n] ?? String(n);

export class Days {
  constructor(journey) {
    this.kind = 'days';
    this.j = journey;
  }

  static start(seed, options) {
    return new Days(new Journey(seed, options));
  }

  get world() { return this.j.world; }
  get me() { return this.j.me; }
  get over() { return this.j.over; }
  get begun() { return this.j.begun; }
  get g() { return this.j.g; }

  step() {
    this.j.step();
  }

  bearing(q) {
    const me = this.me, dx = q.x - me.x, dy = q.y - me.y;
    return `${COMPASS[Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) & 7]} ${Math.round(Math.hypot(dx, dy))} M`;
  }

  lines() {
    const j = this.j, d = j.today, g = j.g;
    const down = d.building && BUILDINGS[d.building].down;
    let left = order(d).toUpperCase();
    if (d.goal === 'clear' && !j.met) left += `   ${this.world.people.filter(fighting).length} LEFT`;
    if (d.building) {
      const to = j.met ? (j.floor === 0 ? null : g.back) : g.on;
      if (j.met) left = `${d.goal === 'recover' ? 'YOU HAVE IT' : 'DONE'}   ${j.floor === 0 ? `WAY OUT ${this.bearing(g.exit)}` : `STAIRS ${down ? 'UP' : 'DOWN'} ${this.bearing(to)}`}`;
      else if (to) left += `   STAIRS ${down ? 'DOWN' : 'UP'} ${this.bearing(to)}`;
      if (j.met && !j.answered) left += j.waiting > 0 ? `   UP TO ${j.waiting} AT THE STREET DOOR` : '   NOBODY AT THE STREET DOOR';
    } else if (j.met) left = `${d.goal === 'reach' ? left : d.goal === 'recover' ? 'YOU HAVE IT' : 'DONE'}   WAY OUT ${this.bearing(g.exit)}`;
    const right = [j.column ? 'COLUMN' : '', j.practice ? 'PRACTICE, ONE DAY' : `DAY ${d.number}/${DAYS}`, d.title.toUpperCase(), d.building ? `STOREY ${j.floor + 1}/${d.floors}` : '', clock(j.clock)].filter(Boolean).join('   ');
    return { left, right };
  }

  prompt() {
    const j = this.j, me = this.me, at = j.at(), post = j.g.post;
    if (at === 'out') {
      if (!j.met) return `NOT YET: ${order(j.today).toUpperCase()}`;
      const left = j.standing, open = openWounds(me), cost = nightCost(me.hp, open);
      return `[F] LEAVE${left > 0 ? `   ${left} LEFT STANDING` : ''}${open > 0 ? `   ${open} OPEN ${open === 1 ? 'WOUND' : 'WOUNDS'}, ${cost} HP BY MORNING` : ''}`;
    }
    if (at) return `[F] STAIRS ${at.startsWith('up') ? 'UP' : 'DOWN'}`;
    if (post && j.post !== 'saved' && j.post !== 'lost') {
      const d = Math.hypot(post.x - me.x, post.y - me.y);
      if (j.post === 'calling') return `HOLD THE POST   ${Math.max(0, 5 - (j.dayClock - j.postAt)).toFixed(1)}`;
      if (d < 2) return '[F6] CALL FROM THE FIELD POST   IT WILL BE HEARD';
      if (d < 9 && this.world.clearLine(me.x, me.y, 1.6, post.x, post.y, 0.8)) return 'FIELD POST';
    }
    return '';
  }

  /** Everything the day's card says. */
  card() {
    const j = this.j, d = j.today, me = this.me, w = this.world;
    const gun = heldGun(w, me);
    const all = w.items.ownedBy(me);
    const rounds = all.reduce((n, i) => n + (i.rounds ? count(i) : 0) + (i.chamber ? 1 : 0) + (ITEMS.get(i.def).kind === 'ammo' ? i.n : 0), 0);
    const kits = all.filter((i) => ITEMS.get(i.def).kind === 'medical');
    const leaves = ['east', 'north', 'west', 'south'][d.leaves];
    return {
      day: d.number, of: DAYS, title: d.title, place: d.place, order: order(d), brief: d.brief, lines: j.lines, out: j.road.out, seed: j.seed,
      practice: !!j.practice, column: j.column, choice: d.number === 1 && !j.practice && !j.begun, sky: skyOf(d, 0).name,
      leaves: d.building ? `${say(d.floors)} storeys, ${BUILDINGS[d.building].down ? 'down' : 'up'}` : `the way on is to the ${leaves}`,
      condition: `${Math.ceil(me.hp)} hit points${openWounds(me) > 0 ? `, ${say(openWounds(me))} open` : ''}`,
      hand: gun ? `${ITEMS.get(gun.def).name}, ${loaded(w, gun)} loaded` : 'nothing in hand', rounds, dressings: kits.map((i) => ITEMS.get(i.def).name),
      canRest: j.canRest, log: j.log, days: j.road.days.map((k) => ({ region: k.region, title: k.title })), search: !!j.g.search, coming: j.coming, post: !!j.g.post,
    };
  }
}

export const ENDINGS = {
  convoy: ['CONVOY', 'Three posts answered, and three posts came. You leave with everyone who heard you.'],
  'cut off': ['CUT OFF', 'You are out. The voices you did not hold the line for are not.'],
  evacuated: ['EVACUATED', 'They carry you the last of the way. Someone else reads the names.'],
  alone: ['ALONE', 'You are out. There is a seat beside you, and nobody asks whose it was.'],
  practice: ['DAY DONE', 'One day, done on its own. Nobody was following.'],
};
