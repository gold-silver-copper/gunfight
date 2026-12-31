// The same few bricks recur all along a wall. Keep each pattern once, and
// give each occurrence its own writable slot again on waking.

function runs(values) {
  const out = [];
  for (let i = 0; i < values.length;) {
    const v = values[i], first = i++;
    while (values[i] === v) i++;
    out.push(i - first, v);
  }
  return Int32Array.from(out);
}

function expand(runs, values) {
  let at = 0;
  for (let i = 0; i < runs.length; i += 2) {
    values.fill(runs[i + 1], at, at + runs[i]);
    at += runs[i];
  }
  return values;
}

/** The hash narrows the search only. Compare every word, cracks included. */
export function shut({ w, h, index, store, edits }) {
  const words = new Uint32Array(store.buffer, store.byteOffset, store.byteLength / 4);
  const table = new Map(), samples = [], codes = index.map((slot) => {
    if (slot <= 0) return slot;
    const start = slot * 128;
    let key = 0;
    for (let i = 0; i < 128; i++) key = Math.imul(key ^ words[start + i], 16777619);
    while (table.has(key)) {
      const code = table.get(key), other = samples[code - 1];
      let i = 0;
      while (i < 128 && words[start + i] === words[other + i]) i++;
      if (i === 128) return code;
      key++;
    }
    table.set(key, samples.push(start));
    return samples.length;
  });
  const patterns = new Uint32Array(samples.length * 128);
  samples.forEach((start, i) => patterns.set(words.subarray(start, start + 128), i * 128));
  return { w, h, edits, length: index.length, index: runs(codes), store: patterns };
}

export function open({ w, h, edits, length, index: codes, store: patterns }) {
  const index = expand(codes, new Int32Array(length));
  let used = 1;
  for (let b = 0; b < length; b++) if (index[b] > 0) used++;
  const store = new Uint32Array(used * 128);
  for (let b = 0, slot = 1; b < length; b++) {
    const code = index[b];
    if (code <= 0) continue;
    const start = (code - 1) * 128;
    store.set(patterns.subarray(start, start + 128), slot * 128);
    index[b] = slot++;
  }
  return { w, h, edits, index, store: new Uint8Array(store.buffer), used, free: [] };
}

export function compress(data) {
  return { ...data, vox: shut(data.vox), ground: runs(data.ground), roof: runs(data.roof) };
}

export function restore(data) {
  const layer = (r) => expand(r, new Uint8Array(data.gw * data.gh));
  return { ...data, vox: open(data.vox), ground: layer(data.ground), roof: layer(data.roof) };
}
