// What the world is made of. A voxel holds one of these ids; every system
// (rounds, sight, sound, breaking, the picture) reads the same row.
//
// density kg/m3 and strength J/m3 decide what a round loses going through.
// fill is the share of a voxel's 3.1 cm that is really there, so sheet steel
// and plasterboard can be thinner than the grid. knock is the energy (J) that
// removes one voxel; reach is how far (m) a strike's leftover energy spreads.

export const PATTERN = {
  flat: 0, grain: 1, brick: 2, planks: 3, ribs: 4, tiles: 5, leaves: 6, bags: 7, stones: 8, weave: 9,
};

/** The coarse family a broken material sounds and scatters as. */
export const BREAK = { glass: 0, metal: 1, plaster: 2, masonry: 3, wood: 4, soft: 5 };

export const MATERIALS = [null];
export const MAT = {};

function def(name, row) {
  const id = MATERIALS.length;
  MATERIALS.push({
    density: 1000, strength: 1e6, hardness: 0, brittle: false, knock: 60, reach: 0.09,
    fill: 1, clear: false, pattern: PATTERN.grain, breaks: BREAK.soft, shine: 0, glow: 0,
    base: name, burns: false, ...row, id, name,
  });
  MAT[name] = id;
  return id;
}

/** The same matter under another colour. */
function paint(name, of, colours, more = {}) {
  const parent = MATERIALS[MAT[of]];
  def(name, { ...parent, name, base: parent.base, colours, ...more });
}

const { masonry, metal, plaster, wood, glass, soft } = BREAK;
const P = PATTERN;

def('earth', { density: 1600, strength: 60e6, knock: 60, reach: 0.11, colours: ['#6d5644', '#5a4637', '#7d6550'], pattern: P.grain });
def('concrete', { density: 2400, strength: 300e6, hardness: 0.55, brittle: true, knock: 240, reach: 0.095, breaks: masonry, colours: ['#8a9189', '#636d69', '#a9aca0'], pattern: P.stones });
def('block', { density: 1900, strength: 120e6, hardness: 0.45, brittle: true, knock: 120, reach: 0.1, breaks: masonry, colours: ['#a3a397', '#7d7f76', '#b7b6aa'], pattern: P.brick });
def('brick', { density: 1900, strength: 55e6, hardness: 0.45, brittle: true, knock: 145, reach: 0.1, breaks: masonry, colours: ['#9a604d', '#74483b', '#b67a63'], pattern: P.brick });
def('dry stone', { density: 2300, strength: 90e6, hardness: 0.5, brittle: true, knock: 190, reach: 0.1, breaks: masonry, colours: ['#8d8a7b', '#66645a', '#a8a494'], pattern: P.stones });
def('drywall', { density: 700, strength: 28e6, hardness: 0.05, brittle: true, knock: 2.7, holds: 8, reach: 0.15, fill: 0.16, breaks: plaster, colours: ['#d3cdc0', '#aaa79b', '#e2ddd2'], pattern: P.flat });
def('plywood', { density: 600, strength: 22e6, hardness: 0.12, knock: 14, reach: 0.08, fill: 0.58, breaks: wood, burns: true, colours: ['#b99567', '#9a7850', '#cdaa7c'], pattern: P.planks });
def('wood', { density: 500, strength: 19e6, hardness: 0.15, knock: 16, reach: 0.085, breaks: wood, burns: true, colours: ['#94765c', '#6b5241', '#b2967a'], pattern: P.planks });
def('dark wood', { density: 550, strength: 21e6, hardness: 0.15, knock: 18, reach: 0.085, breaks: wood, burns: true, colours: ['#5f4535', '#453126', '#775947'], pattern: P.planks });
def('trunk', { density: 700, strength: 30e6, hardness: 0.15, knock: 60, reach: 0.07, breaks: wood, colours: ['#5d4a3a', '#43352a', '#745e4a'], pattern: P.planks });
def('sheet steel', { density: 7800, strength: 1.4e9, hardness: 0.6, knock: 60, reach: 0.045, fill: 0.1, breaks: metal, shine: 0.25, colours: ['#76838b', '#566068', '#929fa7'], pattern: P.ribs });
def('steel', { density: 7800, strength: 1.4e9, hardness: 0.6, knock: 900, reach: 0.045, fill: 0.5, breaks: metal, shine: 0.3, colours: ['#59646b', '#3e474d', '#78858d'], pattern: P.flat });
def('engine', { density: 7150, strength: 1.4e9, hardness: 0.65, brittle: true, knock: 2000, reach: 0.03, breaks: metal, shine: 0.1, colours: ['#474f54', '#2e3438', '#5d676d'], pattern: P.flat });
def('sand', { density: 1600, strength: 60e6, knock: 60, reach: 0.11, breaks: soft, colours: ['#a48a69', '#7f6a50', '#bfa582'], pattern: P.bags });
def('glass', { density: 2500, strength: 0.25e9, hardness: 0.7, brittle: true, knock: 5, reach: 0.3, fill: 0.13, clear: true, breaks: glass, shine: 0.7, colours: ['#a7c0c4', '#88a4aa', '#d3e4e6'], pattern: P.flat });
def('leaves', { density: 60, strength: 1e6, knock: 10, reach: 0.08, fill: 0.25, breaks: soft, burns: true, colours: ['#4a6440', '#344a31', '#64804f'], pattern: P.leaves });
def('hay', { density: 160, strength: 3e6, knock: 24, reach: 0.1, breaks: soft, burns: true, colours: ['#c0a259', '#97803f', '#d8bd77'], pattern: P.planks });
def('rubber', { density: 1150, strength: 0.11e9, hardness: 0.05, knock: 30, reach: 0.03, breaks: soft, colours: ['#26292c', '#1a1c1f', '#363b3f'], pattern: P.flat });
def('cloth', { density: 260, strength: 6e6, knock: 14, reach: 0.08, breaks: soft, burns: true, colours: ['#74806f', '#58634f', '#8f9a86'], pattern: P.weave });
def('paper', { density: 700, strength: 12e6, knock: 12, reach: 0.09, breaks: soft, burns: true, colours: ['#c9c0a7', '#9f967e', '#e0d8c2'], pattern: P.planks });
def('plastic', { density: 1000, strength: 40e6, hardness: 0.1, knock: 18, reach: 0.06, fill: 0.4, breaks: wood, colours: ['#4c545c', '#363c43', '#666f78'], pattern: P.flat });
def('porcelain', { density: 2300, strength: 60e6, hardness: 0.5, brittle: true, knock: 30, reach: 0.09, fill: 0.6, breaks: glass, shine: 0.4, colours: ['#dfe2dc', '#b7bdb8', '#f2f4ef'], pattern: P.flat });
def('fuel', { density: 800, strength: 0.1e6, knock: 60, reach: 0.08, breaks: soft, burns: true, colours: ['#6b4a2c', '#54391f', '#84603c'], pattern: P.flat });
def('gold case', { density: 1000, strength: 40e6, hardness: 0.1, knock: 40, reach: 0.05, breaks: wood, glow: 0.15, colours: ['#d1a23c', '#a47b24', '#e9c46a'], pattern: P.flat });

// Walls of thin stuff stand three voxels thick so they read as walls: hollow,
// with the same matter in all to a round and to a blow (`holds` is the price
// of a voxel to a blast, which strikes every one at once).
paint('board', 'plywood', ['#c09a68', '#9a7850', '#d0ae80'], { knock: 4.7, holds: 14, fill: 0.19, reach: 0.15 });
paint('timber', 'wood', ['#a07f61', '#6b5241', '#b99c7f'], { knock: 8, holds: 16, fill: 0.5, reach: 0.13 });
paint('tin', 'sheet steel', ['#82909a', '#566068', '#9caab3'], { knock: 20, holds: 60, fill: 0.034, reach: 0.06 });

paint('red steel', 'sheet steel', ['#8e3d33', '#672a24', '#ab5548']);
paint('blue steel', 'sheet steel', ['#3f5f7b', '#2d465d', '#587c9b']);
paint('green steel', 'sheet steel', ['#4f6247', '#394933', '#68805d']);
paint('white steel', 'sheet steel', ['#c5c9c6', '#989e9b', '#dee1de'], { pattern: P.flat });
paint('yellow steel', 'sheet steel', ['#c29a35', '#957323', '#dbb75a'], { pattern: P.flat });
paint('olive steel', 'sheet steel', ['#5d6142', '#44482f', '#757a57'], { pattern: P.flat });
paint('rust', 'sheet steel', ['#7d4b35', '#583325', '#9a644a'], { shine: 0 });
paint('black steel', 'steel', ['#2b3034', '#1b1f22', '#3f464b']);
paint('red cloth', 'cloth', ['#8b4840', '#6a342f', '#a6625a']);
paint('blue cloth', 'cloth', ['#4b6079', '#38495e', '#657d99']);
paint('cream cloth', 'cloth', ['#c3b79c', '#9c927b', '#dbd1b9']);
paint('canvas', 'cloth', ['#8a8460', '#6a6547', '#a49e7a']);
paint('painted wood', 'wood', ['#c9c8bd', '#a19f95', '#e1e0d6']);
paint('green wood', 'wood', ['#56705a', '#405543', '#6f8b73']);
paint('screen', 'plastic', ['#1c2a31', '#121b20', '#3b5966'], { glow: 0.2, shine: 0.5 });
paint('stripe', 'concrete', ['#c9b54a', '#3a3b38', '#d8c768'], { pattern: P.ribs });

export const COUNT = MATERIALS.length;

const table = (Type, read) => {
  const t = new Type(128);
  for (let i = 1; i < COUNT; i++) t[i] = read(MATERIALS[i]);
  return t;
};

/** Fast lookups by id for the inner loops. */
export const OPAQUE = table(Uint8Array, (m) => (m.clear ? 0 : 1));
export const KNOCK = table(Float32Array, (m) => m.knock);
export const HOLDS = table(Float32Array, (m) => m.holds ?? m.knock);

/** What the ground may be surfaced with: a 2D look, over uniform earth. */
export const GROUND = {
  turf: 0, gravel: 1, asphalt: 2, mud: 3, concrete: 4, tile: 5, parquet: 6, carpet: 7, linoleum: 8, plank: 9, water: 10,
};
/** How much louder a footfall is on each ground (dB), by GROUND id. */
export const STEP_DB = [-3, 3, 0, -1, 1, 2, 3, -7, 0, 4, 5];

export const GROUND_COLOURS = [
  ['#566240', '#434e35', '#6a7750'], ['#7b7b70', '#5f6058', '#98978a'], ['#41464a', '#33383b', '#525960'],
  ['#5d4e3e', '#483c30', '#716150'], ['#858a84', '#6c726d', '#9da19a'], ['#a3aaa4', '#979f99', '#b4bbb5'],
  ['#8a6a48', '#6c5236', '#a5825c'], ['#56606e', '#4f5966', '#6d7783'], ['#97997f', '#7c7e67', '#adae95'],
  ['#77604a', '#5d4a38', '#90765c'], ['#2f4148', '#24343b', '#48606a'],
];
