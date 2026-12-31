// Lays the land ahead in a thread of its own: a town takes a second, which is
// sixty steps of a fight.

import { Layer } from './ahead.js';

let layer = null;
onmessage = ({ data: { seed, size, rect } }) => {
  layer ??= new Layer(seed, size);
  const tile = layer.tile(rect), { vox, ground, roof } = tile;
  postMessage({ rect, tile }, [vox.index.buffer, vox.store.buffer, ground.buffer, roof.buffer]);
};
