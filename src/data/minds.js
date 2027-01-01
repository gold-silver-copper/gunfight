// How each kind of hostile fights: its kit, pace, nerve after a hit, aim (less
// is better), time between shots, and its leanings.

export const ARCHETYPES = {
  rifleman: { kit: 'rifleman', pace: 'walk', shaken: 2, skill: 1, refire: 0.55, cover: 0.75, flank: 0.45, suppress: 0.45, patience: 10 },
  pistol_rusher: { kit: 'pistol_rusher', pace: 'run', shaken: 2, skill: 1, refire: 0.55, cover: 0.3, flank: 0.85, suppress: 0.15, patience: 6 },
  heavy: { kit: 'heavy', pace: 'walk', shaken: 1, skill: 0.9, refire: 0.6, cover: 0.8, flank: 0.15, suppress: 0.75, patience: 12 },
  militia: { kit: 'militia', pace: 'walk', shaken: 2.5, skill: 1.2, refire: 0.7, cover: 0.65, flank: 0.35, suppress: 0.25, patience: 11 },
  guard: { kit: 'guard', pace: 'walk', shaken: 2.5, skill: 1.1, refire: 0.6, cover: 0.7, flank: 0.3, suppress: 0.3, patience: 9 },
  worker: { kit: 'worker', pace: 'walk', shaken: 3, skill: 1.3, refire: 0.8, cover: 0.85, flank: 0.15, suppress: 0.1, patience: 12 },
  breacher: { kit: 'breacher', pace: 'run', shaken: 1.5, skill: 1, refire: 0.65, cover: 0.35, flank: 0.9, suppress: 0.35, patience: 6 },
  smg_rusher: { kit: 'smg_rusher', pace: 'run', shaken: 1.5, skill: 1, refire: 0.5, cover: 0.4, flank: 0.85, suppress: 0.4, patience: 6.5 },
  marksman: { kit: 'marksman', pace: 'creep', shaken: 2.5, skill: 0.8, refire: 0.9, cover: 0.95, flank: 0.1, suppress: 0.2, patience: 16, holds: true },
  // The dead who still know a gun: nothing frightens them, they hide from nothing, and they hit little.
  shambler: { kit: 'undead', pace: 'walk', shaken: 0, skill: 3, refire: 2, cover: 0, flank: 0, suppress: 0, patience: 0 },
  undead_police: { kit: 'guard', pace: 'walk', shaken: 0, skill: 2.6, refire: 1.3, cover: 0, flank: 0, suppress: 0, patience: 0 },
  undead_soldier: { kit: 'rifleman', pace: 'walk', shaken: 0, skill: 2.1, refire: 1, cover: 0, flank: 0, suppress: 0.3, patience: 0 },
  // Plays the player's part in tests and measurements; never placed as a foe.
  operator: { kit: 'operator', pace: 'walk', shaken: 0, skill: 0.3, refire: 0.2, cover: 0.6, flank: 0.5, suppress: 0.35, patience: 6 },
};
