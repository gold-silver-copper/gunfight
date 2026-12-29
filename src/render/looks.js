// The ways the game can be drawn, to be flipped between while it runs.
//   high    how far up the eye hangs (m): the lower, the more things lean
//   cut     walls and all are drawn no higher than this (m)
//   art     pixels of ours to a metre; 0 is every pixel the screen has
//   soft    smooth light and shaded corners, not flat steps
//   voxels  the matter itself is looked at, so a hole in a wall is a hole;
//           without, a flat plan of it cut at the gun's height
//   line    a dark line round people and things
//   levels  shades a colour may have; 0 is all of them

export const LOOKS = [
  { name: 'The old one', high: 24, cut: 3, art: 0, soft: true, voxels: true, line: false, levels: 0 },
  { name: 'The old one, in pixels', high: 24, cut: 3, art: 32, soft: false, voxels: true, line: true, levels: 0 },
  { name: 'Doll\'s house', high: 14, cut: 3, art: 32, soft: false, voxels: true, line: true, levels: 0 },
  { name: 'Cutaway', high: 14, cut: 1.9, art: 32, soft: false, voxels: true, line: true, levels: 0 },
  { name: 'Chunky', high: 17, cut: 2.2, art: 16, soft: false, voxels: true, line: true, levels: 7 },
  { name: 'What you had last', high: 13, cut: 1.4, art: 32, soft: false, voxels: false, line: true, levels: 0 },
];
