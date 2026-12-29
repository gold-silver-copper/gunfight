// The same districts with squads and without: node tools/squads.mjs with.jsonl without.jsonl

import { readFileSync } from 'node:fs';

const [ours, alone] = process.argv.slice(2).map((f) => readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse));
const mean = (list, k) => list.reduce((n, r) => n + k(r), 0) / list.length;
const rows = {
  'player died': (r) => (r.over === 'dead' ? 1 : 0), 'lasted s': (r) => r.seconds, 'their shots a minute': (r) => (r.theirs * 60) / r.seconds, 'near misses a minute': (r) => (r.near * 60) / r.seconds,
  'hostiles dead': (r) => r.dead, 'pressed s': (r) => r.pressed, 'sides pressed from': (r) => r.sides, 'longest quiet s': (r) => r.longestQuiet, 'step p99 ms': (r) => r.stepMs.p99, 'step worst ms': (r) => r.stepMs.worst,
};
console.log(`${ours.length} districts`.padEnd(24), 'squads'.padStart(8), 'alone'.padStart(8), '  more with squads in');
for (const [name, k] of Object.entries(rows)) console.log(name.padEnd(24), mean(ours, k).toFixed(2).padStart(8), mean(alone, k).toFixed(2).padStart(8), `  ${ours.filter((r, i) => k(r) > k(alone[i])).length} of ${ours.length}`);
