// Everything that is not a gun or its feed: what is worn, carried, used, fitted
// to a gun or found lying about.

const rows = (text) => text.trim().split('\n').map((line) => line.split('|'));

/** What armour of a class stops, for how many hits, and what still gets through. */
export const ARMOUR = {
  flak: { stops: 0, hits: 3, blunt: 0.3, through: 0.9 }, iia: { stops: 0, hits: 6, blunt: 0.12, through: 0.85 },
  iiia: { stops: 1, hits: 8, blunt: 0.1, through: 0.8 },
  c2: { stops: 2, hits: 3, blunt: 0.2, through: 0.75 }, steel: { stops: 3, hits: 9, blunt: 0.3, through: 0.7 },
  c3: { stops: 3, hits: 4, blunt: 0.15, through: 0.7 }, c4: { stops: 4, hits: 3, blunt: 0.1, through: 0.6 },
  bump: { stops: 0, hits: 1, blunt: 0.5, through: 0.95 }, pot: { stops: 0, hits: 2, blunt: 0.4, through: 0.9 },
  helm: { stops: 1, hits: 3, blunt: 0.25, through: 0.85 }, rhelm: { stops: 2, hits: 2, blunt: 0.4, through: 0.8 },
  lmask: { stops: 0, hits: 1, blunt: 0.5, through: 0.95 }, hmask: { stops: 1, hits: 2, blunt: 0.4, through: 0.9 },
};

// id, name, worn at, class, kg, tier, tags, colour, extra
const ARMOUR_ROWS = `
helmet.light|Light helmet|head|helm|1.2|1.2|mil|#5f6650
helmet.heavy|Heavy helmet|head|helm|2.4|2.2|mil|#4f5644
helmet.bump|Bump helmet|head|bump|0.7|0.6|mil,civ|#3b4045
helmet.highcut|High-cut helmet|head|helm|1.4|2.6|mil|#6a6852|ears
helmet.steel_old|Steel pot helmet|head|pot|1.3|0.2|mil,old|#525a44
helmet.polymer|Polymer helmet|head|helm|1|1.4|mil,police|#3c444c
helmet.riot|Riot helmet|head|helm|1.8|1.2|police|#26303c|visor
helmet.assault|Assault helmet|head|rhelm|2.6|3.4|mil|#3e4238
mask.goggles|Ballistic goggles|face|lmask|0.15|0.6|mil,civ|#2a2f33
mask.half|Half mask|face|hmask|0.5|2|mil|#30353a
mask.full|Full ballistic mask|face|hmask|1.2|3.2|mil|#2b2e31
mask.shield|Face shield|face|lmask|0.7|1|police|#8fa3ab
soft.vest|Soft armour vest|vest|iiia|2.6|1.2|mil,police|#3b4149
soft.concealed|Concealable vest|vest|iia|1.4|0.6|police,civ,office|#c9c4b6
soft.patrol|Patrol vest|vest|iiia|2.4|1.6|police|#1f2a3b
soft.tactical|Tactical vest|vest|iiia|3|2|mil,police|#31363a
soft.flak|Flak vest|vest|flak|3.6|0.3|old,mil|#5b6247
soft.heavy|Heavy IIIA vest|vest|iiia|3.8|2.4|mil|#454b3c
carrier.light|Light plate carrier|carrier||0.9|1.6|mil|#6d6a4f|plates:2,2x2
carrier.heavy|Heavy plate carrier|carrier||1.5|2.6|mil|#585c45|plates:4,2x2x2
carrier.recon|Recon carrier|carrier||0.7|2.4|mil|#766f55|plates:2,2x2
carrier.lowvis|Low-vis carrier|carrier||0.6|2|mil,police,civ|#4a4d50|plates:2,1x2
carrier.modular|Modular carrier|carrier||1.8|3.2|mil|#6a6a50|plates:4,2x2x3
carrier.police|Police carrier|carrier||1.2|1.8|police|#1d2736|plates:2,2x2
plate.polymer|Polymer plate|plate|c2|1.2|1.6|mil|#cfd2cc
plate.poly_light|Polyethylene plate|plate|c2|1|2|mil|#dfe1dc
plate.ceramic|Ceramic plate|plate|c3|2.1|2.6|mil|#a8a596
plate.ceramic_light|Light ceramic C3|plate|c3|2.2|3|mil|#b9b6a7
plate.composite|Composite plate C3|plate|c3|2.5|2.8|mil|#8f8d80
plate.side|Side plate C3|side|c3|0.9|3|mil|#a19e90
plate.ceramic_c4|Ceramic plate C4|plate|c4|3.1|3.6|mil|#8a877a
plate.steel|Steel plate|plate|steel|3.4|1.8|mil,old|#5b636a
plate.hard_steel|Hard steel plate|plate|steel|3.9|1.2|mil,civ|#4d555c
plate.aramid|Aramid plate|plate|iiia|0.9|0.8|mil,police|#c2ad6a
`;

// id, name, worn at, kg, tier, tags, colour, grids (WxH joined by +)
const CARRY_ROWS = `
rig.light|Light chest rig|rig|0.6|1|mil,civ|#6b6a4e|1x2+1x2+1x2+1x2+2x1
rig.heavy|Heavy chest rig|rig|1.1|2.2|mil|#5a5d45|1x2+1x2+1x2+1x2+2x2+2x2+1x1
rig.belt_kit|Belt kit|rig|0.5|0.6|mil,old|#5f5a42|1x2+1x2+2x1+1x1
rig.duty_belt|Duty belt|rig|0.7|0.6|police|#1f2326|1x2+1x2+1x1+1x1
rig.bandolier|Bandolier|rig|0.4|0.2|old,civ|#6f553b|1x1+1x1+1x1+1x1+1x2
rig.chest_mini|Mini chest rig|rig|0.45|2|mil|#70694e|1x2+1x2+1x2+2x1
rig.vest_rig|Assault vest|rig|1.3|2.4|mil|#4c5240|1x2+1x2+1x2+1x2+2x2+2x2+2x1
rig.dropleg|Drop-leg rig|rig|0.5|1.6|mil,police|#3c4043|1x2+1x2+2x2
rig.grenadier|Grenadier rig|rig|0.9|2.8|mil|#55583f|1x2+1x2+1x1+1x1+1x1+1x1+2x2
rig.heavy_mg|Machine-gunner rig|rig|1.5|2.6|mil|#4f523e|2x2+2x2+2x2+1x1+1x1
rig.hip|Hip pouch|rig|0.25|0|civ|#3d4a5a|2x2
rig.toolbelt|Tool belt|rig|0.6|0|civ,work|#7b5c3a|1x2+1x2+1x1+1x1
pack.small|Small backpack|pack|0.8|0.8|civ,mil|#5a5f49|4x4
pack.large|Large backpack|pack|1.6|1.6|mil|#54573f|6x6
pack.assault|Assault pack|pack|1.1|2.2|mil|#6b6950|5x5
pack.day|Day bag|pack|0.6|0.4|civ|#45586d|4x3
pack.sling|Sling bag|pack|0.5|0.8|civ,police|#3f4347|3x3
pack.duffel|Duffel bag|pack|1.2|0.8|civ,mil|#4d5340|6x4
pack.frame|Frame pack|pack|2.4|1.2|mil,old|#625c42|6x7
pack.courier|Messenger bag|pack|0.5|0.2|civ,office|#6c543c|4x3
`;

// id, name, worn at, kg, tags, colour, grids, look. Shirts are the "top".
const CLOTHES_ROWS = `
tee_olive|T-shirt, olive drab|under|0.15|mil|#5e6345
tee_black|T-shirt, black|under|0.15|mil,civ,police|#26282a
tee_white|T-shirt, white|under|0.15|civ,office,work|#d8d6cd
tee_coyote|T-shirt, coyote|under|0.15|mil|#8b7654
thermal_top|Thermal top|under|0.25|civ,mil|#8d9196
long_johns|Long johns|under|0.25|civ|#a7a399
combat_shirt|Combat shirt|top|0.4|mil|#646a4b|1x1+1x1
flannel|Flannel shirt|top|0.35|civ,old|#7a4b42|1x1
shirt_woodland|Combat shirt, woodland|top|0.45|mil,camo|#55603f|1x1+1x1|camo
shirt_desert|Combat shirt, desert|top|0.45|mil,camo|#a48e69|1x1+1x1|camo
shirt_urban|Combat shirt, urban|top|0.45|mil,camo|#7b8285|1x1+1x1|camo
shirt_tiger|Combat shirt, tiger stripe|top|0.45|mil,camo|#4d5a3a|1x1+1x1|camo
shirt_snow|Combat shirt, snow|top|0.45|mil,camo|#c9cdcf|1x1+1x1|camo
shirt_multi|Combat shirt, multi-terrain|top|0.45|mil,camo|#7a7755|1x1+1x1|camo
flannel_red|Flannel shirt, red check|top|0.4|civ,work,old|#94433b|1x1|check
flannel_green|Flannel shirt, green check|top|0.4|civ,work,old|#4c6a4a|1x1|check
polo_white|Polo shirt, white|top|0.2|civ,office|#dedcd4
polo_navy|Security polo, navy|top|0.2|police,office|#24324a
dress_shirt|Dress shirt, blue|top|0.3|office|#8aa5bf|1x1
police_shirt|Police shirt, navy|top|0.3|police|#22304a|1x1+1x1
tac_shirt_black|Tactical shirt, black|top|0.4|police,mil|#24272a|1x1+1x1
shirt_stripes|Striped shirt|top|0.3|civ,office|#9aa6b1|1x1|check
coverall_orange|Coveralls, orange|top|0.8|work|#c26a2c|1x1+1x2
coverall_blue|Coveralls, blue|top|0.8|work|#3e5a7a|1x1+1x2
jeans|Jeans|legs|0.8|civ,old|#3f5470|1x1+1x1
cargo|Cargo trousers|legs|0.7|civ,mil,work|#73694f|1x2+1x2
trousers_coyote|Combat trousers, coyote|legs|0.6|mil|#86714f|1x2+1x2
trousers_woodland|Combat trousers, woodland|legs|0.6|mil,camo|#4f5a3c|1x2+1x2|camo
trousers_urban|Combat trousers, urban|legs|0.6|mil,camo|#737a7d|1x2+1x2|camo
trousers_desert|Combat trousers, desert|legs|0.6|mil,camo|#a08b67|1x2+1x2|camo
fatigues_woodland|Fatigue trousers, woodland|legs|0.6|mil,old,camo|#566043|1x1+1x1|camo
fatigues_desert|Fatigue trousers, desert|legs|0.6|mil,camo|#a9946f|1x1+1x1|camo
fatigues_urban|Fatigue trousers, urban|legs|0.6|mil,camo|#7d8487|1x1+1x1|camo
fatigues_tiger|Fatigue trousers, tiger stripe|legs|0.6|mil,camo|#4b5738|1x1+1x1|camo
fatigues_snow|Fatigue trousers, snow|legs|0.6|mil,camo|#c4c8ca|1x1+1x1|camo
fatigues_multi|Fatigue trousers, multi-terrain|legs|0.6|mil,camo|#75724f|1x1+1x1|camo
suit_trousers|Suit trousers, charcoal|legs|0.4|office|#34383d|1x1
slacks_khaki|Slacks, khaki|legs|0.4|office,civ|#a3926c|1x1
police_trousers|Police trousers, navy|legs|0.4|police|#1f2b40|1x1+1x1
track_pants|Track pants, black|legs|0.4|civ|#25282b|1x1
work_trousers|Work trousers|legs|0.6|work|#5b5242|1x2+1x1
jeans_black|Black jeans|legs|0.6|civ|#2a2d31|1x1+1x1
tac_trousers_black|Tactical trousers, black|legs|0.5|police,mil|#212427|1x2+1x2
jacket_coyote|Field jacket, coyote|coat|1.1|mil|#8a7350|2x2+2x2
jacket_woodland|Field jacket, woodland|coat|1.1|mil,camo|#4d5939|2x2+2x2|camo
jacket_urban|Field jacket, urban|coat|1.1|mil,camo|#6e7578|2x2+2x2|camo
jacket_ranger|Field jacket, ranger green|coat|1.1|mil|#525a44|2x2+2x2
hoodie|Hoodie|coat|0.6|civ|#55616b|2x1
softshell|Softshell jacket|coat|0.7|civ,mil,police|#3f464c|1x2+1x2
rain_jacket|Rain jacket|coat|0.4|civ,work|#59708a|2x1
suit_jacket|Suit jacket, charcoal|coat|0.8|office|#2f3338|1x1+1x1
hivis|Hi-vis vest|coat|0.2|work|#c9cf3e||hivis
denim_jacket|Denim jacket|coat|0.9|civ|#4a637f|1x1+1x1
leather_jacket|Leather jacket|coat|1.1|civ|#3b2c24|1x1+1x1
hoodie_black|Black hoodie|coat|0.6|civ|#232528|2x1
hoodie_grey|Grey hoodie|coat|0.6|civ|#7c8084|2x1
track_top|Track top, red|coat|0.4|civ|#93373a|1x1
vest_tan|Civilian vest, tan|coat|0.4|civ,old|#a08a62|1x1+1x1+1x1
boots_combat|Combat boots|feet|1.6|mil,police|#2e2923
boots_hiking|Hiking boots|feet|1.3|civ|#5c4632
trainers|Trainers|feet|0.8|civ|#b9bcbd
dress_shoes|Dress shoes|feet|0.5|office|#1e1a18
boots_work|Work boots|feet|0.9|work,old|#7a5733
gloves_combat|Combat gloves|hands|0.15|mil,police|#33372e
gloves_work|Work gloves|hands|0.3|work|#8c7a58
gloves_liner|Liner gloves|hands|0.05|mil,civ|#44484b
gloves_yellow|Work gloves, yellow|hands|0.15|work|#c5a63c
cap|Baseball cap|hat|0.1|civ|#4d5f7b||cap
cap_black|Ball cap, black|hat|0.1|civ,police|#232528||cap
boonie|Boonie hat|hat|0.12|mil,camo,old|#6d6b4c||brim
beanie|Beanie|hat|0.08|civ,mil,work|#4b4f53||beanie
hardhat|Hard hat|hat|0.4|work|#d9b53b||hard
shemagh|Headscarf, sand|hat|0.2|mil,civ|#b9a680||beanie
tape_blue|Side tape, blue|tape|0.02|mil|#3d6fa8
tape_red|Side tape, red|tape|0.02|mil|#ad3b34
tape_yellow|Side tape, yellow|tape|0.02|mil|#cfae3a
tape_white|Side tape, white|tape|0.02|mil|#dddcd6
`;

const ARMBANDS = [['blue', '#3b78c2'], ['white', '#e3e2dc'], ['red', '#c23b34'], ['yellow', '#dcb93c']];

// id, name, treats, seconds a use, uses, kg, cells, tier
const MEDICAL_ROWS = `
bandage|Pressure dressing|dress|1|3|0.06|1x1|1
gauze|Gauze roll|dress|1.2|4|0.05|1x1|0
field_dressing|Field dressing|dress|1|3|0.15|1x1|1.2
hemostatic|Hemostatic dressing|dress|1|3|0.04|1x1|1
hemostat_gauze|Haemostatic gauze|dress|1.5|2|0.1|1x1|2.8
tourniquet|Tourniquet|tourniquet|4|1|0.09|1x1|1
medkit|Medkit|kit|1|100|0.4|2x2|1
trauma_kit|Trauma kit|kit|1.2|125|0.9|2x2|2.4
antiseptic|Antiseptic|clean|5|5|0.2|1x1|0.5
antibiotics|Antibiotics|rot|3|1|0.03|1x1|1.6
`;

/** What one fights with by hand: its edge, what a blow does, how heavy and long, how long a swing takes (s), how many it goes through. */
const MELEE_ROWS = `
kitchen_knife|Kitchen knife|stab|16|0.2|0.3|0.36|1|1x1|0
hunting_knife|Hunting knife|stab|21|0.25|0.32|0.34|1|1x1|0.8
cleaver|Meat cleaver|cut|27|0.5|0.35|0.44|1|1x2|0
pan|Frying pan|blunt|22|1.3|0.4|0.52|1|2x2|0
hammer|Claw hammer|blunt|28|0.6|0.35|0.46|1|1x2|0
wrench|Pipe wrench|blunt|31|1.4|0.42|0.55|1|1x2|0
pipe|Steel pipe|blunt|32|1.2|0.7|0.58|1|1x3|0
bat|Baseball bat|blunt|36|1|0.85|0.58|1|1x4|0
crowbar|Crowbar|blunt|38|1.8|0.75|0.64|1|1x3|0
hatchet|Hatchet|cut|37|0.7|0.42|0.5|1|1x2|0.3
machete|Machete|cut|41|0.6|0.62|0.5|2|1x3|0.6
shovel|Shovel|blunt|39|2|1.1|0.78|2|1x4|0
fire_axe|Fire axe|cut|62|2.7|0.9|0.9|2|1x4|0.7
sledge|Sledgehammer|blunt|78|5|0.9|1.2|1|1x4|0.6
sword|Old sabre|cut|50|1.1|0.95|0.54|3|1x4|2.2
`;

const GRENADES = [
  { id: 'grenade.frag', name: 'Fragmentation grenade', fuse: 3.5, blast: 0.25, fragments: 100, reach: 15, kg: 0.4, tier: 1.2, tags: ['mil'], colour: '#4c5447' },
  { id: 'grenade.smoke', name: 'Smoke grenade', fuse: 2, smoke: 22, kg: 0.45, tier: 1.5, tags: ['mil'], colour: '#8c8c80' },
  { id: 'grenade.mini', name: 'Mini grenade', fuse: 3, blast: 0.12, fragments: 75, reach: 11, kg: 0.25, tier: 2, tags: ['mil'], colour: '#3e4740' },
  { id: 'grenade.egg', name: 'Egg grenade', fuse: 4, blast: 0.2, fragments: 88, reach: 13, kg: 0.4, tier: 0.3, tags: ['old', 'mil'], colour: '#5b5f45' },
  { id: 'grenade.stick', name: 'Stick grenade', fuse: 5, blast: 0.3, fragments: 48, reach: 12, kg: 0.6, tier: 0.1, tags: ['old'], colour: '#6c5b41' },
];

// id, name, fits, kg, tier, cells, what it changes
const PARTS_ROWS = `
suppressor_556|5.56 suppressor|muzzle556|0.48|2.6|2x1|quiet:26,length:0.16,recoil:0.88
suppressor_762|7.62 suppressor|muzzle762|0.62|2.6|2x1|quiet:26,length:0.19,recoil:0.86
suppressor_9|9mm suppressor|muzzle9|0.35|2.6|2x1|quiet:28,length:0.15,recoil:0.9
suppressor_45|.45 suppressor|muzzle45|0.3|2|1x1|quiet:27,length:0.17,recoil:0.9
compensator_556|5.56 compensator|muzzle556|0.11|1.4|1x1|recoil:0.8,loud:3
compensator_762|7.62 compensator|muzzle762|0.15|2|1x1|recoil:0.78,loud:3
flash_hider|Flash hider|muzzle762|0.12|1.4|1x1|flash:0.35
red_dot|Red dot sight|rail|0.12|1.8|1x1|sway:0.8,aim:0.85
holo|Holographic sight|rail|0.26|1.8|2x1|sway:0.75,aim:0.82
micro_dot|Micro red dot|micro|0.06|1.4|1x1|sway:0.85,aim:0.88
scope_4x|4x scope|rail|0.52|3.2|2x1|sway:0.55,zoom:1.5
magnifier_3x|3x magnifier|rail|0.3|3.2|1x1|sway:0.65,zoom:1.3
offset_mount|Offset dot|small|0.05|1.4|1x1|aim:0.94
side_rail|Side-rail adapter|small|0.18|1.4|2x1|sway:0.95
pistol_plate|Optic plate with dot|micro|0.04|1.4|1x1|aim:0.92
vertical_grip|Vertical grip|under|0.11|1.4|1x1|recoil:0.84
angled_grip|Angled grip|under|0.09|1.4|1x1|recoil:0.9,ready:1.12
bipod|Bipod|under|0.38|1.4|2x1|rest:0.4
flashlight|Weapon light|small|0.13|1.4|1x1|light:1
laser|Laser unit|small|0.09|1.4|1x1|laser:1,sway:0.9
stock_fixed|Fixed stock|stock|0.3|1|2x1|recoil:0.9,ready:0.95
stock_folding|Folding stock|stock|0.34|1|2x1|recoil:1.04,ready:1.1,length:-0.12
stock_folding_ak|Old folding stock|stock|0.36|1|2x1|recoil:1.05,ready:1.08,length:-0.12
stock_smg|Light stock|stock|0.2|1|2x1|recoil:0.95
barrel_short|5.56 short barrel|barrel556|0.52|1|2x1|mps:0.88,length:-0.11,ready:1.12,moa:1.3
barrel_standard|5.56 standard barrel|barrel556|0.7|1|3x1|mps:1
barrel_long|5.56 long barrel|barrel556|0.95|1|4x1|mps:1.06,length:0.13,moa:0.8,ready:0.92
handguard_rail|Railed handguard|under|0.26|1|3x1|recoil:0.95
handguard_plain|Plain handguard|under|0.15|1|3x1|ready:1.05
handguard_ak|Old railed handguard|under|0.28|1|3x1|recoil:0.95
bolt_light|5.56 bolt group|bolt556|0.32|1|2x1|rate:1.05
bolt_old|Old bolt group|boltold|0.38|1|2x1|rate:1.04,recoil:0.97
barrel_lmg|Heavy barrel|barrellmg|1.9|1|4x1|moa:0.75,recoil:0.85,ready:0.85
`;

const colourOf = (id) => ({ colour: id });
const grids = (text) => (text ? text.split('+').map((g) => g.split('x').map(Number)) : []);
const cellsOf = (text) => text.split('x').map(Number);
const worn = { head: [2, 2], face: [2, 1], vest: [3, 3], carrier: [3, 3], plate: [2, 2], side: [1, 2], rig: [3, 2], pack: [3, 3] };

const armour = ARMOUR_ROWS.trim().split('\n').map((line) => {
  const [id, name, slot, cls, kg, tier, tags, colour, extra = ''] = line.split('|');
  const item = { id, name, kind: 'armour', slot, armour: cls || null, kg: +kg, tier: +tier, tags: tags.split(','), cells: worn[slot], colour };
  if (extra === 'ears') item.ears = 0.6;
  if (extra === 'visor') item.visor = true;
  if (extra.startsWith('plates:')) {
    const [n, size] = extra.slice(7).split(',');
    item.plates = +n;
    const [w, h, c = 1] = size.split('x').map(Number);
    item.grids = Array.from({ length: c }, () => [w, h]);
  }
  return item;
});

const carry = rows(CARRY_ROWS).map(([id, name, slot, kg, tier, tags, colour, g]) => ({
  id, name, kind: 'carry', slot, kg: +kg, tier: +tier, tags: tags.split(','), cells: worn[slot], grids: grids(g), ...colourOf(colour),
}));

const CLOTH_CELLS = { under: [2, 2], top: [2, 2], legs: [2, 3], coat: [3, 3], feet: [2, 2], hands: [1, 1], hat: [2, 1], tape: [1, 1] };
const clothes = rows(CLOTHES_ROWS).map(([id, name, slot, kg, tags, colour, g, look]) => ({
  id: `clothing.${id}`, name, kind: 'clothing', slot, kg: +kg, tier: 1, tags: tags.split(','), cells: CLOTH_CELLS[slot], grids: grids(g), look: look || 'plain', colour,
}));

const bands = ARMBANDS.map(([id, colour]) => ({
  id: `armband.${id}`, name: `Armband, ${id}`, kind: 'clothing', slot: 'band', kg: 0.02, tier: 0, tags: [], cells: [1, 1], look: 'plain', colour,
}));

const medical = rows(MEDICAL_ROWS).map(([id, name, treats, seconds, uses, kg, cells, tier]) => ({
  id: `med.${id}`, name, kind: 'medical', treats, seconds: +seconds, uses: +uses, kg: +kg, cells: cellsOf(cells), tier: +tier, tags: ['mil', 'civ'],
}));

const parts = rows(PARTS_ROWS).map(([id, name, fits, kg, tier, cells, does]) => ({
  id: `part.${id}`, name, kind: 'part', fits, kg: +kg, tier: +tier, cells: cellsOf(cells), tags: [],
  does: Object.fromEntries(does.split(',').map((d) => d.split(':')).map(([k, v]) => [k, +v])),
}));

const melee = rows(MELEE_ROWS).map(([id, name, edge, blow, kg, length, seconds, sweeps, cells, tier]) => ({
  id: `melee.${id}`, name, kind: 'melee', edge, blow: +blow, kg: +kg, length: +length, seconds: +seconds, sweeps: +sweeps, long: +length > 0.55, cells: cellsOf(cells), tier: +tier, tags: ['civ', 'work'],
}));

const box = (id, name, w, h, kg) => ({ id, name, kind: 'container', grids: [[w, h]], kg, cells: [4, 4], tier: 0, tags: [] });

const other = [
  { id: 'utility.ear_pro', name: 'Ear protection', kind: 'armour', slot: 'ears', armour: null, ears: 0.8, kg: 0.25, tier: 1, tags: ['mil', 'police', 'work'], cells: [1, 1], colour: '#3a3f42' },
  box('container.ammo_can', 'Ammo can', 4, 2, 0.9), box('container.cabinet', 'Medical cabinet', 4, 3, 12),
  box('container.fridge', 'Fridge', 4, 5, 40), box('container.cupboard', 'Cupboard', 5, 3, 30), box('container.nightstand', 'Nightstand', 3, 2, 8), box('container.desk', 'Desk drawer', 3, 3, 20),
  box('container.shelf', 'Shelf', 6, 3, 30), box('container.washstand', 'Mirror cabinet', 3, 2, 8), box('container.bookshelf', 'Bookshelf', 4, 2, 30), box('container.boot', 'Car boot', 8, 4, 900), box('container.filing', 'Filing cabinet', 3, 3, 20),
  box('container.crate', 'Supply crate', 6, 4, 9), box('container.locker', 'Equipment locker', 4, 6, 20),
  box('container.weapons_crate', 'Weapons crate', 8, 4, 14), box('container.wardrobe', 'Wardrobe', 6, 6, 40),
  { id: 'provision.water', name: 'Water bottle', kind: 'food', eat: 0, drink: 0.5, uses: 2, kg: 1.06, cells: [1, 2], tier: 0, tags: ['civ'] },
  { id: 'provision.canned', name: 'Canned beans', kind: 'food', eat: 0.42, drink: 0.04, uses: 1, kg: 0.46, cells: [1, 1], tier: 0, tags: ['civ'] },
  { id: 'provision.trail_mix', name: 'Trail mix', kind: 'food', eat: 0.3, drink: -0.03, uses: 1, kg: 0.3, cells: [1, 1], tier: 0, tags: ['civ'] },
  { id: 'provision.soup', name: 'Tinned soup', kind: 'food', eat: 0.28, drink: 0.15, uses: 1, kg: 0.42, cells: [1, 1], tier: 0, tags: ['civ'] },
  { id: 'provision.meat', name: 'Tinned meat', kind: 'food', eat: 0.4, drink: -0.02, uses: 1, kg: 0.34, cells: [1, 1], tier: 0, tags: ['civ'] },
  { id: 'provision.peaches', name: 'Tinned peaches', kind: 'food', eat: 0.22, drink: 0.15, uses: 1, kg: 0.48, cells: [1, 1], tier: 0, tags: ['civ'] },
  { id: 'provision.crackers', name: 'Crackers', kind: 'food', eat: 0.2, drink: -0.05, uses: 2, kg: 0.25, cells: [1, 1], tier: 0, tags: ['civ'] },
  { id: 'provision.chocolate', name: 'Chocolate bar', kind: 'food', eat: 0.18, drink: -0.02, uses: 1, kg: 0.1, cells: [1, 1], tier: 0, tags: ['civ'] },
  { id: 'provision.jerky', name: 'Jerky', kind: 'food', eat: 0.25, drink: -0.06, uses: 2, kg: 0.18, cells: [1, 1], tier: 0, tags: ['civ'] },
  { id: 'provision.ration', name: 'Field ration', kind: 'food', eat: 0.75, drink: -0.05, uses: 1, kg: 0.7, cells: [1, 2], tier: 1.2, tags: ['civ'] },
  { id: 'provision.cola', name: 'Can of cola', kind: 'food', eat: 0.06, drink: 0.2, uses: 1, kg: 0.35, cells: [1, 1], tier: 0, tags: ['civ'] },
  { id: 'provision.juice', name: 'Carton of juice', kind: 'food', eat: 0.1, drink: 0.3, uses: 2, kg: 1.0, cells: [1, 2], tier: 0, tags: ['civ'] },
  { id: 'salvage.battery', name: 'D-cell battery', kind: 'salvage', kg: 0.14, cells: [1, 1], tier: 0, tags: ['civ'] },
  { id: 'salvage.phone.low', name: 'Phone, 10% charge', kind: 'phone', charge: 0.1, kg: 0.18, cells: [1, 1], tier: 0, tags: ['civ'] },
  { id: 'salvage.phone.half', name: 'Phone, 50% charge', kind: 'phone', charge: 0.5, kg: 0.18, cells: [1, 1], tier: 0, tags: ['civ'] },
  { id: 'salvage.phone.full', name: 'Phone, full charge', kind: 'phone', charge: 1, kg: 0.18, cells: [1, 1], tier: 0, tags: ['civ'] },
  { id: 'furniture.stool', name: 'Wooden stool', kind: 'furniture', kg: 4, cells: [12, 12], tier: 0, tags: [] },
  { id: 'furniture.bed', name: 'Single bed', kind: 'furniture', kg: 32, cells: [12, 12], tier: 0, tags: [] },
];

export const GEAR_ITEMS = [
  ...armour, ...carry, ...clothes, ...bands, ...medical, ...melee, ...parts,
  ...GRENADES.map((g) => ({ ...g, kind: 'grenade', cells: [1, 1] })), ...other,
];
