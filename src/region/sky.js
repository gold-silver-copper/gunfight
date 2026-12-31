// One sky over the whole region. A front takes half an hour to pass and
// never draws on the dice that decide who marches.

import { lerp, smooth } from '../core/math.js';
import { Rng, hash } from '../core/rng.js';
import { SKIES } from '../map/ground.js';

const HOUR = 3600;
export const SKY_STEP = 5;
const weather = ['sun', 'cloud', 'rain', 'fog', 'snow'].map((k) => [SKIES[k][1], SKIES[k][0]]);

export class Sky {
  constructor(seed) {
    this.hour = new Rng(hash(seed, 'hour')).int(0, 23);
    this.rng = new Rng(hash(seed, 'weather'));
    this.from = this.to = this.rng.weighted(weather);
    this.at = 0;
  }

  change(time) {
    this.from = this.to;
    this.to = this.rng.weighted(weather.filter(([s]) => s.name !== this.from.name));
    this.at = time;
  }

  read(time) {
    const now = Math.floor(time / SKY_STEP) * SKY_STEP;
    const angle = (((this.hour + now / HOUR) % 24) - 6) * Math.PI / 12;
    const t = smooth((now - this.at) / (HOUR / 2)), s = { ...(t < 0.5 ? this.from : this.to), angle };
    for (const k of ['cloud', 'warmth', 'green', 'fog', 'rain', 'snow', 'daylight']) s[k] = lerp(this.from[k], this.to[k], t);
    s.daylight = lerp(0.05, s.daylight, Math.max(0, Math.sin(angle)));
    // Fade direct light before the renderer stops drawing the sun at dusk.
    s.cloud = lerp(1, s.cloud, smooth((s.daylight - 0.12) / 0.2));
    return s;
  }
}
