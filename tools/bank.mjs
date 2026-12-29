// Writes the game's sounds as WAV files, to listen to or measure:
//   node tools/bank.mjs artifacts/sounds [name-prefix]

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RATE, recipes } from '../src/audio/synth.js';

const [dir = 'artifacts/sounds', prefix = ''] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
for (const [name, make] of Object.entries(recipes())) {
  if (!name.startsWith(prefix)) continue;
  make().forEach((take, n) => {
    const out = Buffer.alloc(44 + take.length * 2);
    out.write('RIFF', 0); out.writeUInt32LE(36 + take.length * 2, 4); out.write('WAVEfmt ', 8);
    out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
    out.write('data', 36); out.writeUInt32LE(take.length * 2, 40);
    take.forEach((v, i) => out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
    writeFileSync(join(dir, `${name}.${n}.wav`), out);
  });
}
