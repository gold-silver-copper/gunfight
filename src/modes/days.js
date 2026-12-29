// The journey as the screen needs it: its lines, its prompt, its card.

import { apart } from '../core/math.js';
import { BUILDINGS } from '../campaign/scenarios.js';
import { DAYS, order, skyOf } from '../campaign/journey.js';
import { Journey, nightCost } from '../campaign/run.js';
import { openWounds } from '../sim/health.js';
import { spec } from '../data/catalogue.js';
import { count } from '../sim/items.js';
import { heldGun, loaded } from '../sim/weapon.js';
import { fighting } from '../sim/world.js';
import { clock } from './quick.js';

const COMPASS = ['EAST', 'NORTH EAST', 'NORTH', 'NORTH WEST', 'WEST', 'SOUTH WEST', 'SOUTH', 'SOUTH EAST'];
const WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const say = (n) => WORDS[n] ?? String(n);

export class Days extends Journey {
  get kind() {
    return 'days';
  }

  bearing(q) {
    const me = this.me, dx = q.x - me.x, dy = q.y - me.y;
    return `${COMPASS[Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) & 7]} ${Math.round(Math.hypot(dx, dy))} M`;
  }

  lines() {
    const { g, today: d } = this;
    const down = d.building && BUILDINGS[d.building].down;
    let left = order(d).toUpperCase();
    if (d.goal === 'clear' && !this.met) left += `   ${this.world.people.filter(fighting).length} LEFT`;
    if (d.building) {
      const to = this.met ? (this.floor === 0 ? null : g.back) : g.on;
      if (this.met) left = `${d.goal === 'recover' ? 'YOU HAVE IT' : 'DONE'}   ${this.floor === 0 ? `WAY OUT ${this.bearing(g.exit)}` : `STAIRS ${down ? 'UP' : 'DOWN'} ${this.bearing(to)}`}`;
      else if (to) left += `   STAIRS ${down ? 'DOWN' : 'UP'} ${this.bearing(to)}`;
      if (this.met && !this.answered) left += this.waiting > 0 ? `   UP TO ${this.waiting} AT THE STREET DOOR` : '   NOBODY AT THE STREET DOOR';
    } else if (this.met) left = `${d.goal === 'reach' ? left : d.goal === 'recover' ? 'YOU HAVE IT' : 'DONE'}   WAY OUT ${this.bearing(g.exit)}`;
    const right = [this.column ? 'COLUMN' : '', this.practice ? 'PRACTICE, ONE DAY' : `DAY ${d.number}/${DAYS}`, d.title.toUpperCase(), d.building ? `STOREY ${this.floor + 1}/${d.floors}` : '', clock(this.clock)].filter(Boolean).join('   ');
    return { left, right };
  }

  prompt() {
    const { me } = this, at = this.at(), post = this.g.post;
    if (at === 'out') {
      if (!this.met) return `NOT YET: ${order(this.today).toUpperCase()}`;
      const left = this.standing, open = openWounds(me), cost = nightCost(me.hp, open);
      return `[F] LEAVE${left > 0 ? `   ${left} LEFT STANDING` : ''}${open > 0 ? `   ${open} OPEN ${open === 1 ? 'WOUND' : 'WOUNDS'}, ${cost} HP BY MORNING` : ''}`;
    }
    if (at) return `[F] STAIRS ${at.startsWith('up') ? 'UP' : 'DOWN'}`;
    if (post && this.post !== 'saved' && this.post !== 'lost') {
      const d = apart(post, me);
      if (this.post === 'calling') return `HOLD THE POST   ${Math.max(0, 5 - (this.dayClock - this.postAt)).toFixed(1)}`;
      if (d < 2) return '[F6] CALL FROM THE FIELD POST   IT WILL BE HEARD';
      if (d < 9 && this.world.clearLine(me.x, me.y, 1.6, post.x, post.y, 0.8)) return 'FIELD POST';
    }
    return '';
  }

  /** Everything the day's card says. */
  card() {
    const { me, world: w, today: d } = this;
    const gun = heldGun(me);
    const all = w.items.ownedBy(me);
    const rounds = all.reduce((n, i) => n + (i.rounds ? count(i) : 0) + (i.chamber ? 1 : 0) + (spec(i).kind === 'ammo' ? i.n : 0), 0);
    const kits = all.filter((i) => spec(i).kind === 'medical');
    const leaves = ['east', 'north', 'west', 'south'][d.leaves];
    return {
      day: d.number, of: DAYS, title: d.title, place: d.place, order: order(d), brief: d.brief, news: this.news, out: this.road.out, seed: this.seed,
      practice: !!this.practice, column: this.column, choice: d.number === 1 && !this.practice && !this.begun, sky: skyOf(d, 0).name,
      leaves: d.building ? `${say(d.floors)} storeys, ${BUILDINGS[d.building].down ? 'down' : 'up'}` : `the way on is to the ${leaves}`,
      condition: `${Math.ceil(me.hp)} hit points${openWounds(me) > 0 ? `, ${say(openWounds(me))} open` : ''}`,
      hand: gun ? `${spec(gun).name}, ${loaded(gun)} loaded` : 'nothing in hand', rounds, dressings: kits.map((i) => spec(i).name),
      canRest: this.canRest, log: this.log, days: this.road.days.map((k) => ({ region: k.region, title: k.title })), search: !!this.g.search, coming: this.coming, post: !!this.g.post,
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
