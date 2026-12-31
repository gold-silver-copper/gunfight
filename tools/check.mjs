// The source's own rules, checked without a dependency: every file parses,
// every import names something that is there and exported, nothing is left
// unused, and the simulation touches no page and rolls no outside dice.

import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const files = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? files(p) : /\.m?js$/.test(n) ? [p] : [];
});
const all = ['src', 'tools', 'tests'].flatMap((d) => files(join(root, d))).concat(join(root, 'sw.js'));
const wrong = [];
const exportsOf = new Map();

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
for (const f of all) {
  const text = strip(readFileSync(f, 'utf8'));
  const names = new Set();
  for (const m of text.matchAll(/export\s+(?:async\s+)?(?:function\*?|class|const|let)\s+([\w$]+)/g)) names.add(m[1]);
  for (const m of text.matchAll(/export\s+const\s+([^=;]+=[^;]*);/g)) for (const n of m[1].matchAll(/(?:^|,)\s*([\w$]+)\s*=/g)) names.add(n[1]);
  for (const m of text.matchAll(/export\s*\{([^}]*)\}/g)) for (const n of m[1].split(',')) if (n.trim()) names.add(n.trim().split(/\s+as\s+/).pop());
  exportsOf.set(f, names);
}
for (const f of all) {
  const at = relative(root, f), text = readFileSync(f, 'utf8'), code = strip(text);
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (e) {
    wrong.push(`${at}: ${String(e.stderr).split('\n').slice(0, 5).join(' ')}`);
    continue;
  }
  for (const m of code.matchAll(/import\s*\{([^}]*)\}\s*from\s*'([^']+)'/g)) {
    const names = m[1].split(',').map((n) => n.trim()).filter(Boolean);
    const rest = code.replace(m[0], '');
    for (const n of names) {
      const [theirs, ours = theirs] = n.split(/\s+as\s+/);
      if (!new RegExp(`(?<![\\w$]|(?<!\\.\\.)\\.)${ours.replace('$', '\\$')}(?![\\w$])`).test(rest)) wrong.push(`${at}: ${ours} is imported and not used`);
      if (!m[2].startsWith('.')) continue;
      const from = exportsOf.get(join(dirname(f), m[2]));
      if (!from) wrong.push(`${at}: no file ${m[2]}`);
      else if (!from.has(theirs)) wrong.push(`${at}: ${m[2]} exports no ${theirs}`);
    }
  }
  if (/^src\/(core|sim|data|map|campaign|region|modes|land)\//.test(at)) {
    for (const [re, why] of [[/Math\.random/, 'rolls outside dice'], [/\b(document|window|localStorage|performance)\./, 'touches the page'], [/\b(setTimeout|requestAnimationFrame)\(/, 'waits on a clock']]) if (re.test(code)) wrong.push(`${at}: ${why}`);
  }
  if (/\u2014/.test(text)) wrong.push(`${at}: has an em dash`);
  if (/\b(debugger|FIXME|TODO)\b/.test(code) && at !== 'tools/check.mjs') wrong.push(`${at}: unfinished mark`);
}
if (wrong.length > 0) {
  console.error(wrong.join('\n'));
  process.exit(1);
}
console.log(`${all.length} files are in order`);
