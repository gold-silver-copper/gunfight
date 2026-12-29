// The ways the game can be drawn, to be flipped between while it runs.
//   high    how far up the eye hangs (m): the lower, the more things lean
//   cut     walls and all are drawn no higher than this (m)
//   art     pixels of ours to a metre; 0 is every pixel the screen has
//   soft    smooth light and shaded corners, not flat steps
//   voxels  the matter itself is looked at, so a hole in a wall is a hole;
//           without, a flat plan of it cut at the gun's height
//   line    a dark line round people and things
//   levels  shades a colour may have; 0 is all of them

const PIXELS = { cut: 3, art: 32, soft: false, voxels: true, line: true, levels: 0 };

export const LOOKS = [
  { ...PIXELS, name: 'Gentle lean', high: 24 },
  { ...PIXELS, name: 'In between', high: 18 },
  { ...PIXELS, name: 'Strong lean', high: 14 },
];
