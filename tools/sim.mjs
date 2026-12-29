// The simulation alone, with a mind at the player's keys.
//   node tools/sim.mjs quick --seed 6 --theme office --seconds 60
//   node tools/sim.mjs days --seed 3 --day 1 --seconds 60
// Prints how it went and what each step cost, as one line of JSON.

import { parseArgs } from 'node:util';
import { autoplay } from './autoplay.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { seed: { type: 'string', default: '1' }, theme: { type: 'string' }, day: { type: 'string', default: '1' }, seconds: { type: 'string', default: '60' }, column: { type: 'boolean', default: false }, alone: { type: 'boolean', default: false } },
});
console.log(JSON.stringify(autoplay({ mode: positionals[0] ?? 'quick', seed: +values.seed, theme: values.theme ?? null, day: +values.day, seconds: +values.seconds, column: values.column, alone: values.alone })));
