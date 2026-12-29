// Tells how the fights went, and whether each is step for step the one the
// base plays: node tools/compare.mjs ours.jsonl [theirs.jsonl]
// It reports and never fails: a change to the rules is meant to change fights.

import { existsSync, readFileSync } from 'node:fs';

const [ours, theirs] = process.argv.slice(2).map((f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse) : null));
const same = (a, b) => b && a.digest === b.digest && a.shots === b.shots && a.hp === b.hp;
ours.forEach((a, i) => {
  const b = theirs?.[i];
  console.log(`${(a.theme ?? (a.day ? `day ${a.day}` : 'district')).padEnd(10)} ${a.seed}  ${!b ? '' : same(a, b) ? 'same     ' : 'DIFFERENT'}  worst ${a.stepMs.worst} ms${b ? ` (${b.stepMs.worst})` : ''}  made in ${a.makeMs}${b ? ` (${b.makeMs})` : ''}  quiet ${a.longestQuiet}  ${a.worstWas}`);
});
if (theirs) console.log(`${ours.filter((a, i) => same(a, theirs[i])).length} of ${ours.length} fights are the same`);
const mid = (list, k) => list.map((r) => r.stepMs[k]).sort((a, b) => a - b)[list.length >> 1];
for (const [who, list] of [['ours', ours], ['base', theirs]]) if (list) console.log(`${who}: median ${mid(list, 'median')}, p99 ${mid(list, 'p99')}, worst ${Math.max(...list.map((r) => r.stepMs.worst))} ms`);
