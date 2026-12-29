// Guns, what they fire and what feeds them. One row is one item; nothing else
// in the game repeats a figure from here.

/** What a cartridge does to a body: damage at the muzzle, threat, share kept. */
export const THREAT = { pistol: 0, magnum: 1, rifle: 2, heavy: 3, piercing: 4 };
export const CARTRIDGES = {
  '.22': { damage: 11, threat: 0, keeps: 0, mm: 5.7, voice: 'small' },
  '.380': { damage: 17, threat: 0, keeps: 0, mm: 9, voice: 'small' },
  '.38': { damage: 19, threat: 0, keeps: 0, mm: 9.1, voice: 'pistol' },
  '9x19': { damage: 22, threat: 0, keeps: 0, mm: 9, voice: 'pistol' },
  '.40': { damage: 25, threat: 0, keeps: 0.05, mm: 10.2, voice: 'pistol' },
  '.45': { damage: 28, threat: 0, keeps: 0.05, mm: 11.5, voice: 'pistol' },
  '10mm': { damage: 30, threat: 1, keeps: 0.1, mm: 10.2, voice: 'magnum' },
  '.357': { damage: 30, threat: 1, keeps: 0.1, mm: 9.1, voice: 'magnum' },
  '.44': { damage: 42, threat: 1, keeps: 0.25, mm: 10.9, voice: 'magnum' },
  '5.7x28': { damage: 18, threat: 2, keeps: 0.2, mm: 5.7, voice: 'small' },
  '4.6x30': { damage: 17, threat: 2, keeps: 0.2, mm: 4.6, voice: 'small' },
  '5.45x39': { damage: 31, threat: 2, keeps: 0.35, mm: 5.6, voice: 'rifle' },
  '5.56x45': { damage: 34, threat: 2, keeps: 0.4, mm: 5.7, voice: 'rifle' },
  '7.62x35': { damage: 37, threat: 2, keeps: 0.4, mm: 7.8, voice: 'rifle' },
  '7.62x39': { damage: 38, threat: 2, keeps: 0.45, mm: 7.9, voice: 'rifle' },
  '7.62x51': { damage: 48, threat: 3, keeps: 0.5, mm: 7.8, voice: 'heavy' },
  '7.62x54': { damage: 49, threat: 3, keeps: 0.5, mm: 7.9, voice: 'heavy' },
  '.338': { damage: 66, threat: 3, keeps: 0.65, mm: 8.6, voice: 'heavy' },
  '12ga': { damage: 9, threat: 0, keeps: 0, mm: 8.4, voice: 'shotgun' },
  '20ga': { damage: 7, threat: 0, keeps: 0, mm: 7.6, voice: 'shotgun' },
};

/** What a kind of load changes in its cartridge. */
export const LOADS = {
  ball: { damage: 1, threat: 0, keeps: 1, spread: 1 },
  ap: { damage: 0.9, threat: 1, keeps: 1.3, spread: 0.55 },
  hollow: { damage: 1.25, threat: -1, keeps: 0.5, spread: 1.7 },
  subsonic: { damage: 0.85, threat: 0, keeps: 0.8, spread: 1 },
  slug: { damage: 7, threat: 1, keeps: 1, spread: 1.3 },
  buck: { damage: 1, threat: 0, keeps: 1, spread: 1 },
};

// id, name, cartridge, load, bullet g, m/s from a full barrel, round g, tier, heap
const AMMO = `
12ga_buck|12ga buckshot|12ga|buck|3.5|400|40|0|30
12ga_slug|12ga slug|12ga|slug|28|480|40|1.2|30
357_fmj|.357 FMJ|.357|ball|10.2|430|15|0.6|40
357_jhp|.357 JHP|.357|hollow|10.2|430|15|1.2|40
556_ap|5.56x45 AP|5.56x45|ap|4|940|12|3|60
556_fmj|5.56x45 FMJ|5.56x45|ball|4|940|12|0.5|60
762x39_fmj|7.62x39 FMJ|7.62x39|ball|8|715|16|0|60
762x39_hp|7.62x39 HP|7.62x39|hollow|8|715|16|1.2|60
762x39_ap|7.62x39 AP|7.62x39|ap|7.6|720|17|2.6|60
762x51_ap|7.62x51 AP|7.62x51|ap|9.8|840|24|3.2|40
762x51_fmj|7.62x51 FMJ|7.62x51|ball|9.5|840|24|0.6|40
9x19_fmj|9x19 FMJ|9x19|ball|8|380|12|0|50
9x19_jhp|9x19 JHP|9x19|hollow|8|380|12|1|50
9x19_subsonic|9x19 subsonic|9x19|subsonic|9.5|300|14|1.8|50
9x19_ap|9x19 AP|9x19|ap|7|430|15|2.6|60
22_rn|.22 LR|.22|ball|2.6|330|3|0|60
380_fmj|.380 ACP FMJ|.380|ball|6.2|300|10|0|60
38_fmj|.38 Special FMJ|.38|ball|10.2|265|15|0|60
38_jhp|.38 Special JHP|.38|hollow|8.1|300|15|1|60
40_fmj|.40 S&W FMJ|.40|ball|11.7|315|17|1|60
40_jhp|.40 S&W JHP|.40|hollow|10|350|17|1.4|60
45_fmj|.45 ACP FMJ|.45|ball|14.9|265|21|0.4|60
45_jhp|.45 ACP JHP|.45|hollow|12|300|21|1.2|60
45_sub|.45 ACP subsonic|.45|subsonic|14.9|250|21|2.2|60
10mm_fmj|10mm Auto FMJ|10mm|ball|11.7|390|18|2|60
44_jhp|.44 Magnum JHP|.44|hollow|15.6|440|25|1.5|60
44_fmj|.44 Magnum FMJ|.44|ball|15.6|430|25|1.2|60
57_fmj|5.7x28 FMJ|5.7x28|ball|2|700|6|2.8|60
57_ap|5.7x28 AP|5.7x28|ap|2|715|6|3.4|60
46_fmj|4.6x30 FMJ|4.6x30|ball|2.6|680|7|2.8|60
46_ap|4.6x30 AP|4.6x30|ap|2|720|7|3.4|60
545_fmj|5.45x39 FMJ|5.45x39|ball|3.4|880|11|0.5|60
545_ap|5.45x39 AP|5.45x39|ap|3.7|870|11|2.6|60
300_fmj|7.62x35 supersonic|7.62x35|ball|8|670|16|2.4|60
300_sub|7.62x35 subsonic|7.62x35|subsonic|13.5|310|20|2.8|60
762x54_fmj|7.62x54R FMJ|7.62x54|ball|9.6|830|22|0.4|60
762x54_ap|7.62x54R AP|7.62x54|ap|10|830|22|2.8|60
338_fmj|.338 Magnum FMJ|.338|ball|16.2|900|45|3|60
338_ap|.338 Magnum AP|.338|ap|16.1|890|45|3.8|60
20ga_buck|20ga buckshot|20ga|buck|2.5|380|30|0.3|60
20ga_slug|20ga slug|20ga|slug|22|470|32|0.8|60
`;

// id, name, cartridge, family, rounds, kg empty, tier, wide
const MAGAZINES = `
maple_30|Maple 30|5.56x45|stanag556|30|0.13|0.8
maple_20|Maple 20|5.56x45|stanag556|20|0.11|1
steel_20|Steel 20|5.56x45|stanag556|20|0.22|0.5
tern_30|Tern 30|5.56x45|stanag556|30|0.27|1
ibis_30|Ibis 30|5.56x45|stanag556|30|0.32|2.4
falcon_20|Falcon 20|5.56x45|stanag556|20|0.26|1.6
box_40|40-round box|5.56x45|stanag556|40|0.42|2.4
drum_60|60-round drum|5.56x45|stanag556|60|0.95|3|wide
plover_30|Plover 30|7.62x35|stanag556|30|0.3|2.4
kestrel_30|Kestrel 30|7.62x39|kestrel762|30|0.34|0.4
curlew_30|Curlew 30|7.62x39|kestrel762|30|0.4|0.6
curlew_40|Curlew 40|7.62x39|kestrel762|40|0.5|1.2
wigeon_30|Wigeon 30|5.45x39|wigeon545|30|0.27|0.6
wigeon_45|Wigeon 45 long|5.45x39|wigeon545|45|0.36|1.4
merganser_45|Merganser 45|5.45x39|wigeon545|45|0.38|1.4
heron_20|Heron 20|7.62x51|heron762|20|0.25|2
harpy_10|Harpy 10|7.62x51|heron762|10|0.18|2.4
bittern_20|Bittern 20|7.62x51|bittern762|20|0.34|1.2
bittern_30|Bittern 30|7.62x51|bittern762|30|0.48|2.2
egret_20|Egret 20|7.62x51|egret762|20|0.3|1.8
crane_20|Crane 20|7.62x51|crane762|20|0.3|2.8
spoonbill_10|Spoonbill 10|7.62x54|spoonbill54|10|0.2|0.6
saker_10|Saker 10|7.62x54|saker54|10|0.24|1
lanner_10|Lanner 10|.338|lanner338|10|0.3|3.4
skylark_30|Skylark 30|9x19|skylark9|30|0.16|1
nightjar_30|Nightjar 30|9x19|skylark9|30|0.21|2
skylark_50|Skylark 50 drum|9x19|skylark9|50|0.42|2.8|wide
grackle_32|Grackle 32|9x19|grackle9|32|0.28|0.6
vesper_25|Vesper 25|.45|vesper45|25|0.3|1.6
starling_20|Starling 20|9x19|starling9|20|0.16|1.2
starling_32|Starling 32|9x19|starling9|32|0.24|2
pip_30|Pip 30|9x19|pip9|30|0.2|1.8
lark_40|Lark 40|4.6x30|lark46|40|0.22|2.8
hobby_50|Hobby 50 top-feed|5.7x28|hobby57|50|0.3|3
vireo_15|Vireo 15|9x19|vireo9|15|0.09|0.4
wren_12|Wren 12|9x19|wren9|12|0.08|0.3
finch_7|Finch 7|.380|finch380|7|0.08|0
titmouse_10|Titmouse 10|.22|titmouse22|10|0.06|0
kite_8|Kite 8|.45|kite45|8|0.12|0.4
bunting_10|Bunting 10|.45|bunting45|10|0.14|1.5
merlin_20|Merlin 20|5.7x28|merlin57|20|0.08|2.6
shrike_17|Shrike 17|9x19|shrike9|17|0.1|1.4
shrike_33|Shrike 33 long|9x19|shrike9|33|0.18|2.6
thrush_17|Thrush 17|9x19|thrush9|17|0.1|1
robin_13|Robin 13|9x19|robin9|13|0.12|0
jay_15|Jay 15|.40|jay40|15|0.12|1
harrier_15|Harrier 15|10mm|harrier10|15|0.13|2
snipe_10|Snipe 10|12ga|snipe12|10|0.6|2.8
snipe_20|Snipe 20 drum|12ga|snipe12|20|1.4|3.2|wide
belt762_50|7.62 belt, 50|7.62x51|belt762|50|0.5|2|wide
belt762_100|7.62 belt, 100|7.62x51|belt762|100|0.9|2.4|wide
belt762_200|7.62 box, 200|7.62x51|belt762|200|3|3.2|wide
belt556_100|5.56 belt, 100|5.56x45|belt556|100|1.2|2.8|wide
belt556_200|5.56 box, 200|5.56x45|belt556|200|2.3|3.2|wide
belt54_100|7.62x54 belt, 100|7.62x54|belt54|100|2.4|2.2|wide
vulture_75|Vulture 75 drum|7.62x39|vulture762|75|2.1|1.5|wide
`;

// id, name, class, action, modes, cartridge, feed, s between shots, MOA,
// length m, kg, tier, tags, shape. A feed is a magazine family or a count.
const GUNS = `
condor_lmg|Condor 7.62|lmg|belt|auto|7.62x51|belt762|0.09|3|0.96|7.8|2.8|mil|belt
eagle556|Eagle 5.56 Belt|lmg|belt|auto|5.56x45|belt556|0.075|3.5|1|7.1|3.2|mil|belt
seahawk|Seahawk 7.62 GPMG|lmg|belt|auto|7.62x51|belt762|0.0923|3|1.2|11|3.6|mil|belt
pelican|Pelican 7.62x54 Belt|lmg|belt|auto|7.62x54|belt54|0.0882|3.2|1.17|7.5|2.6|old,mil|belt
vulture|Vulture 7.62 Drum|lmg|closed|semi,auto|7.62x39|vulture762|0.1|4|1.04|4.9|1.4|old
merganser|Merganser 5.45|lmg|closed|semi,auto|5.45x39|wigeon545|0.1|3.5|1.06|4.8|1.6|old,mil
grouse_pump|Grouse 12|shotgun|pump|semi|12ga|6|0.75|4|0.97|3.6|1|police,civ
ptarmigan|Ptarmigan 12|shotgun|pump|semi|12ga|8|0.8571|40|0.99|3.4|1.2|police,civ
grebe|Grebe 12 Auto|shotgun|tube|semi|12ga|7|0.2143|40|1|3.4|2.6|mil
quail|Quail 12 Sawn-off|shotgun|break|semi|12ga|2|0.2|80|0.5|2.2|0.1|old|sawn
coot|Coot 12 Double|shotgun|break|semi|12ga|2|0.2|36|1.1|3.3|0.2|old,civ
partridge20|Partridge 20|shotgun|pump|semi|20ga|5|0.8571|36|1|2.8|0.6|civ
snipe12|Snipe 12 Mag|shotgun|closed|semi,auto|12ga|snipe12|0.2|35|0.96|4.3|3|mil
heron_dmr|Heron 7.62|dmr|closed|semi|7.62x51|heron762|0.45|1|1.02|4.3|2.6|mil
harpy|Harpy 7.62|dmr|closed|semi|7.62x51|heron762|0.1714|1.2|1.12|5.1|3.2|mil
saker|Saker 7.62x54|dmr|closed|semi|7.62x54|saker54|0.1818|1.6|1.22|4.3|1.8|old,mil
falcon|Falcon 5.56|dmr|closed|semi|5.56x45|stanag556|0.15|1.3|1.02|4|2.6|mil,police
lanner|Lanner .338|dmr|closed|semi|.338|lanner338|0.2|1|1.24|6.6|3.8|mil
osprey_bolt|Osprey 7.62|bolt|bolt|semi|7.62x51|5|0.2|1|1.07|4.1|1.4|mil,civ
lugger|Lugger .308|bolt|bolt|semi|7.62x51|5|1|1.2|1.1|3.6|0.8|civ|scoped
shikra|Shikra .338|bolt|bolt|semi|.338|5|1.2|0.8|1.24|6.2|3.6|mil|scoped
kingfisher|Kingfisher .30|bolt|bolt|semi|7.62x51|4|1|1.6|1.08|3.3|0.3|old,civ
hoopoe|Hoopoe 7.62x54|bolt|bolt|semi|7.62x54|5|1.2|2.4|1.23|4|0.1|old
bittern|Bittern 7.62|battle|closed|semi,auto|7.62x51|bittern762|0.0923|3|1.09|4.3|1.6|old,mil
egret|Egret 7.62|battle|closed|semi,auto|7.62x51|egret762|0.1|3.2|1.02|4.4|2.2|mil,old
stork|Stork 7.62 Bullpup|battle|closed|semi,auto|7.62x51|crane762|0.1091|3|0.81|5.1|3.4|mil|bullpup
spoonbill|Spoonbill 7.62x54|battle|closed|semi|7.62x54|spoonbill54|0.12|3.5|1.14|3.9|0.8|old
crane762|Crane 7.62|battle|closed|semi,auto|7.62x51|crane762|0.096|2.5|0.97|3.9|3.2|mil
kestrel_ak|Kestrel AK|rifle|closed|semi,auto|7.62x39|kestrel762|0.1|3.5|0.88|3.8|1|mil,old
maple_c7|Maple C7|rifle|closed|semi,burst|5.56x45|stanag556|0.075|2|0.98|3.1|2|mil
goshawk556|Goshawk 5.56|rifle|closed|semi,auto|5.56x45|stanag556|0.08|2.5|0.92|3.6|3.2|mil
sandpiper|Sandpiper 5.45|rifle|closed|semi,auto|5.45x39|wigeon545|0.0923|4|0.94|3.4|1|old,mil
kittiwake|Kittiwake 7.62|rifle|closed|semi,auto|7.62x39|kestrel762|0.0968|5|0.88|3.8|0.6|old,mil
cormorant|Cormorant 5.56 Bullpup|rifle|closed|semi,auto|5.56x45|stanag556|0.0857|2.8|0.78|4|3.5|mil|bullpup
petrel|Petrel 5.56|rifle|closed|semi,burst|5.56x45|stanag556|0.0857|2.6|1|3.4|1.5|old,mil
shoveler|Shoveler 5.56|rifle|closed|semi,auto|5.56x45|stanag556|0.0923|3.4|0.94|3.9|2.2|mil,old
maple_m4|Maple M4|carbine|closed|semi,auto|5.56x45|stanag556|0.085|2|0.84|3.3|1.8|mil,police
tern556|Tern 5.56|carbine|closed|semi,auto|5.56x45|stanag556|0.075|4|0.82|3.1|1.8|mil,police
wigeon545|Wigeon 5.45|carbine|closed|semi,auto|5.45x39|wigeon545|0.0857|5|0.83|3.2|1.2|mil,old
ibis556|Ibis 5.56 Bullpup|carbine|closed|semi,auto|5.56x45|stanag556|0.08|3.5|0.68|3.6|3.2|mil|bullpup
plover300|Plover .300|carbine|closed|semi,auto|7.62x35|stanag556|0.08|4|0.76|3|2.8|mil
curlew|Curlew 7.62 Short|carbine|closed|semi,auto|7.62x39|kestrel762|0.0857|6.5|0.71|3.1|0.8|old,mil
mallard556|Mallard 5.56|carbine|closed|semi|5.56x45|stanag556|0.12|3|0.86|3.1|1|civ,police
dunlin545|Dunlin 5.45|carbine|closed|semi,auto|5.45x39|wigeon545|0.0857|7|0.68|2.9|0.9|mil,old
teal|Teal SBR|carbine|closed|semi,burst,auto|5.56x45|stanag556|0.0706|5|0.66|2.8|2.6|mil,police
skylark9|Skylark 9|smg|closed|semi,auto|9x19|skylark9|0.06|5|0.66|2.9|1.8|mil,police
swift9|Swift 9|smg|closed|semi,burst,auto|9x19|skylark9|0.055|6|0.5|2.1|1.4|police,mil
grackle9|Grackle 9|smg|open|auto|9x19|grackle9|0.1091|8|0.64|3.6|0.5|old,mil
vesper45|Vesper .45|smg|closed|semi,auto|.45|vesper45|0.1|6|0.68|3.4|1.8|mil,police
starling9|Starling 9|smg|closed|semi,auto|9x19|starling9|0.0545|9|0.31|1.6|1.4|police,mil
pip9|Pip 9|smg|closed|semi,burst,auto|9x19|pip9|0.075|5|0.52|2.5|2.4|mil,police
lark46|Lark 4.6|smg|closed|semi,auto|4.6x30|lark46|0.0632|4.5|0.48|1.9|3|mil
hobby57|Hobby 5.7|smg|closed|semi,auto|5.7x28|hobby57|0.0667|4|0.5|2.8|3.2|mil|bullpup
nightjar9|Nightjar 9 SD|smg|closed|semi,auto|9x19|skylark9|0.0857|5|0.75|3.1|2.8|mil|quiet
vireo9|Vireo 9|pistol|closed|semi|9x19|vireo9|0.22|3.5|0.2|0.9|1|police,civ,mil
wren9|Wren 9 Compact|pistol|closed|semi|9x19|wren9|0.22|4|0.18|0.7|0.5|civ,police
finch380|Finch .380|pistol|closed|semi|.380|finch380|0.1333|8|0.16|0.45|0.2|civ,old
titmouse22|Titmouse .22|pistol|closed|semi|.22|titmouse22|0.15|6|0.22|0.8|0|civ
kite45|Kite .45|pistol|closed|semi|.45|kite45|0.15|5|0.216|1.1|0.6|old,mil
bunting45|Bunting .45C|pistol|closed|semi|.45|bunting45|0.15|5.5|0.19|0.88|1.8|police,civ
merlin57|Merlin 5.7|pistol|closed|semi|5.7x28|merlin57|0.15|4.5|0.21|0.74|2.8|mil,police
shrike9|Shrike 9|pistol|closed|semi|9x19|shrike9|0.15|3.8|0.2|0.85|2.6|mil,police
thrush9|Thrush 9|pistol|closed|semi|9x19|thrush9|0.15|4.5|0.19|0.71|1.2|police,civ
robin9|Robin 9|pistol|closed|semi|9x19|robin9|0.1579|6|0.2|0.95|0.1|old,civ
jay40|Jay .40|pistol|closed|semi|.40|jay40|0.15|5|0.19|0.76|1.4|police
harrier10|Harrier 10|pistol|closed|semi|10mm|harrier10|0.1622|4.8|0.205|0.95|2.2|civ,police
magpie357|Magpie .357|revolver|revolver|semi|.357|6|0.32|3|0.24|1.1|1.2|civ,police
rook38|Rook .38|revolver|revolver|semi|.38|5|0.3|7|0.17|0.65|0.1|old,civ
crow357|Crow .357 Snub|revolver|revolver|semi|.357|6|0.3|6.5|0.19|0.85|0.8|civ,police
raven44|Raven .44|revolver|revolver|semi|.44|6|0.3333|4.5|0.31|1.25|2|civ
buzzard44|Buzzard .44 Long|revolver|revolver|semi|.44|6|0.3333|4|0.39|1.5|2.5|civ
`;

/** How bots fight with a class of gun, and the share of a full barrel it has. */
export const CLASSES = {
  pistol: { engage: 12, ideal: 6, burst: 0, refire: 1, barrel: 0.92, cells: [2, 1] },
  revolver: { engage: 12, ideal: 6, burst: 0, refire: 1.2, barrel: 0.95, cells: [2, 1] },
  smg: { engage: 16, ideal: 8, burst: 0.25, refire: 1.1, barrel: 1.06, cells: [3, 2] },
  carbine: { engage: 26, ideal: 13, burst: 0, refire: 1, barrel: 0.95, cells: [4, 2] },
  rifle: { engage: 30, ideal: 16, burst: 0, refire: 1, barrel: 1, cells: [5, 2] },
  battle: { engage: 32, ideal: 18, burst: 0, refire: 1.2, barrel: 1, cells: [6, 2] },
  dmr: { engage: 38, ideal: 24, burst: 0, refire: 1.4, barrel: 1.02, cells: [6, 2] },
  bolt: { engage: 40, ideal: 28, burst: 0, refire: 1, barrel: 1.02, cells: [6, 2] },
  shotgun: { engage: 11, ideal: 5, burst: 0, refire: 1.3, barrel: 1, cells: [6, 2] },
  lmg: { engage: 28, ideal: 15, burst: 0.5, refire: 1.6, barrel: 1, cells: [6, 2] },
};

const rows = (text) => text.trim().split('\n').map((line) => line.split('|'));

export const AMMO_ITEMS = rows(AMMO).map(([id, name, cartridge, load, g, mps, round, tier, heap]) => ({
  id: `ammo.${id}`, name, kind: 'ammo', cartridge, load, bullet: g / 1000, mps: +mps, kg: round / 1000,
  tier: +tier, cells: [1, 1], heap: +heap, pellets: load === 'buck' ? 9 : 1, tags: [],
}));

export const MAGAZINE_ITEMS = rows(MAGAZINES).map(([id, name, cartridge, family, rounds, kg, tier, wide]) => ({
  id: `mag.${id}`, name, kind: 'magazine', cartridge, family, rounds: +rounds, kg: +kg, tier: +tier,
  cells: wide ? [2, 2] : [1, 2], tags: [],
}));

export const GUN_ITEMS = rows(GUNS).map(([id, name, cls, action, modes, cartridge, feed, every, moa, length, kg, tier, tags, shape]) => {
  const own = Number.isFinite(+feed) ? +feed : 0;
  const long = cls !== 'pistol' && cls !== 'revolver';
  return {
    id: `gun.${id}`, name, kind: 'gun', cls, action, modes: modes.split(','), cartridge, family: own ? null : feed,
    holds: own, every: +every, moa: +moa, length: +length, kg: +kg, tier: +tier, tags: tags.split(','),
    shape: shape === 'quiet' ? cls : shape || cls, quiet: shape === 'quiet', long,
    cells: length < 0.55 && long ? [3, 2] : CLASSES[cls].cells,
    sockets: sockets(cls, cartridge, shape, action),
  };
});

/** Where parts can go on a gun, by its class and calibre. */
function sockets(cls, cartridge, shape, action) {
  const out = {};
  const bore = { '5.56x45': '556', '5.45x39': '556', '7.62x35': '762', '7.62x39': '762', '7.62x51': '762', '7.62x54': '762', '9x19': '9', '.45': '45', '.380': '9', '.40': '45', '10mm': '45', '4.6x30': '556', '5.7x28': '556' }[cartridge];
  if (bore && shape !== 'quiet' && action !== 'revolver') out.muzzle = `muzzle${bore}`;
  if (cls !== 'revolver' && shape !== 'sawn') out.top = cls === 'pistol' ? 'micro' : 'rail';
  if (['carbine', 'rifle', 'battle', 'dmr', 'smg', 'lmg'].includes(cls)) out.under = 'under';
  if (cls === 'bolt' || cls === 'shotgun' || cls === 'pistol') out.under = cls === 'pistol' ? 'small' : 'under';
  if (['carbine', 'rifle', 'battle', 'dmr', 'smg', 'shotgun', 'bolt', 'lmg'].includes(cls)) out.side = 'small';
  if (['carbine', 'rifle', 'smg'].includes(cls)) out.stock = 'stock';
  if (['carbine', 'rifle'].includes(cls) && cartridge === '5.56x45') out.barrel = 'barrel556';
  if (['carbine', 'rifle', 'dmr'].includes(cls)) {
    if (cartridge === '5.56x45') out.bolt = 'bolt556';
    if (cartridge === '5.45x39' || cartridge === '7.62x39') out.bolt = 'boltold';
  }
  if (action === 'belt') out.barrel = 'barrellmg';
  return out;
}
