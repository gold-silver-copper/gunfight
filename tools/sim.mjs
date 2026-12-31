// The simulation alone, with a mind at the player's keys.
//   node tools/sim.mjs quick --seed 6 --theme office --seconds 60
// Prints how it went and what each step cost, as one line of JSON.

import { parseArgs } from 'node:util';
import { autoplay } from './autoplay.mjs';

const { values } = parseArgs({ allowPositionals: true, options: { seed: { type: 'string', default: '1' }, theme: { type: 'string' }, seconds: { type: 'string', default: '60' }, alone: { type: 'boolean', default: false } } });
console.log(JSON.stringify(autoplay({ seed: +values.seed, theme: values.theme ?? null, seconds: +values.seconds, alone: values.alone })));
