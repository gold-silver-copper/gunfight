// What each kind of person sets out with. Guns are drawn by class and tag, the
// rest by chance, all from the one catalogue.

export const KITS = {
  operator: { tier: [2, 3.2], guns: [{ of: [['carbine', 4], ['rifle', 2], ['battle', 0.7], ['smg', 1], ['shotgun', 0.6], ['dmr', 0.4]], tags: ['mil'] }, { of: [['pistol', 3], ['revolver', 0.5]], tags: ['mil', 'police'], chance: 0.9 }], clothes: ['mil'], wears: { rig: 1, pack: 0.8, vest: 0.5, carrier: 0.8, head: 0.9, face: 0.1, hat: 0.3, band: 1 }, medical: [2, 3], grenades: [1, 2], feeds: [3, 4] },
  defender: { tier: [1, 2], guns: [{ of: [['pistol', 1]] }], clothes: ['civ'], wears: { rig: 1, pack: 1 }, medical: [2, 3], grenades: [0, 0], feeds: [2, 2] },
  survivor: { tier: [1, 2], guns: [{ of: [['pistol', 3], ['shotgun', 1.2], ['revolver', 0.8], ['smg', 0.6]], tags: ['mil', 'police', 'civ', 'old'] }], clothes: ['civ', 'mil'], wears: { rig: 1, pack: 1, hat: 0.3, band: 1 }, medical: [2, 3], grenades: [0, 0], feeds: [3, 4] },
  // Who sets out on the road: something long that has been in the family, and a few dressings.
  traveller: { tier: [0.4, 1], guns: [{ of: [['shotgun', 3], ['carbine', 2], ['rifle', 2]], tags: ['civ', 'old'] }], clothes: ['civ'], wears: { rig: 0.6, pack: 1, hat: 0.4, band: 1 }, medical: [2, 3], grenades: [0, 0], feeds: [3, 4] },
  undead: { tier: [0, 1], guns: [], clothes: ['civ', 'work', 'old'], wears: { pack: 0.06, hat: 0.12 }, medical: [0, 0], grenades: [0, 0] },
  rifleman: { tier: [1, 2.8], guns: [{ of: [['rifle', 3], ['carbine', 3], ['battle', 1], ['dmr', 0.3]], tags: ['mil'] }, { of: [['pistol', 1]], chance: 0.25 }], clothes: ['mil'], wears: { rig: 0.9, pack: 0.2, carrier: 0.3, vest: 0.2, head: 0.4, hat: 0.4, band: 0.9 }, medical: [0, 1], grenades: [0, 1] },
  militia: { tier: [0, 1.5], guns: [{ of: [['rifle', 3], ['bolt', 2], ['shotgun', 2], ['carbine', 1], ['revolver', 1]], tags: ['old', 'civ'] }, { of: [['pistol', 2], ['revolver', 1]], tags: ['old', 'civ'], chance: 0.2 }], clothes: ['civ', 'old'], wears: { rig: 0.85, pack: 0.2, vest: 0.1, hat: 0.3, band: 0.7 }, medical: [0, 1], grenades: [0, 1] },
  pistol_rusher: { tier: [0.5, 2], guns: [{ of: [['pistol', 3], ['smg', 1.5], ['revolver', 1]], tags: ['civ', 'police', 'old'] }], clothes: ['civ', 'old'], wears: { rig: 0.85, vest: 0.2, hat: 0.3, band: 0.5 }, medical: [0, 1], grenades: [0, 0] },
  guard: { tier: [0.8, 1.8], guns: [{ of: [['pistol', 4], ['shotgun', 0.7], ['revolver', 0.5]], tags: ['police'] }], clothes: ['police', 'office'], wears: { rig: 0.7, vest: 0.8, hat: 0.2 }, medical: [0, 1], grenades: [0, 0] },
  worker: { tier: [0, 1.2], guns: [{ of: [['shotgun', 3], ['pistol', 1], ['revolver', 1]], tags: ['civ', 'old'] }], clothes: ['work'], wears: { rig: 0.85, hat: 0.5, band: 0.3 }, medical: [0, 1], grenades: [0, 0] },
  breacher: { tier: [1.5, 3], guns: [{ of: [['shotgun', 4], ['smg', 1]], tags: ['mil', 'police'] }], clothes: ['mil', 'police'], wears: { rig: 0.9, carrier: 0.5, vest: 0.3, head: 0.6, face: 0.25, band: 0.9 }, medical: [0, 1], grenades: [0, 2] },
  smg_rusher: { tier: [1, 2.8], guns: [{ of: [['smg', 5], ['carbine', 1]], tags: ['mil', 'police'] }], clothes: ['mil', 'police'], wears: { rig: 0.9, vest: 0.3, head: 0.3, hat: 0.4, band: 0.6 }, medical: [0, 1], grenades: [0, 1] },
  heavy: { tier: [2.2, 3.6], guns: [{ of: [['lmg', 3], ['battle', 1.5], ['rifle', 1]], tags: ['mil'] }, { of: [['pistol', 1]], chance: 0.3 }], clothes: ['mil'], wears: { rig: 1, pack: 0.7, carrier: 1, head: 0.9, face: 0.2, band: 0.9 }, medical: [1, 2], grenades: [0, 1] },
  marksman: { tier: [1.8, 3.6], guns: [{ of: [['dmr', 3], ['bolt', 3]], tags: ['mil', 'civ', 'old'] }, { of: [['pistol', 2], ['smg', 1]], chance: 0.4 }], clothes: ['mil', 'camo'], wears: { rig: 0.8, vest: 0.2, carrier: 0.2, head: 0.2, hat: 0.6, band: 0.5 }, medical: [0, 1], grenades: [0, 0] },
};
