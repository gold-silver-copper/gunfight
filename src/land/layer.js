// Lays the land ahead in a thread of its own: a town takes a second, which is
// sixty steps of a fight.

import { Layer } from './ahead.js';

let layer = null;
onmessage = ({ data: { seed, rect } }) => {
  if (layer?.land.seed !== seed) layer = new Layer(seed);
  const tile = layer.tile(rect), { vox, ground, roof } = tile;
  postMessage({ rect, tile }, [vox.index.buffer, vox.store.buffer, ground.buffer, roof.buffer]);
};
