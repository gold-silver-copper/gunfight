// What the game does not say while it is played, told where one waits. Each is
// true of the simulation as it is: change one with what it speaks of.

import { keyName } from './input.js';

/** Each is given the keys as they are bound. */
const TIPS = [
  (k) => `Toss anything with ${k('throw')}. A squad that hears it land goes to look there, and not at you.`,
  (k) => `Kick a door with ${k('kick')} and it staggers whoever is behind it.`,
  (k) => `Hold a grenade at a shut door and press ${k('use')}: it goes off for whoever opens it, and that may be you.`,
  (k) => `Creep with ${k('creep')} through a door and it hardly makes a sound.`,
  () => 'When one of them shouts that he is calling it in, he needs two and a half seconds. Hit him and that call is over.',
  () => 'Shoot their radio to pieces and no squad can call for another.',
  () => 'Drywall, board and timber stop eyes and not bullets. That goes for both sides.',
  () => 'A gun racked close by is a shotgun, and whoever holds it has seen you. Get out of his sight: from near by one blast kills.',
  () => 'If you hear "Breaching!", get away from the thin walls.',
  () => 'Put the pointer on a lamp to shoot it out. Whoever stands in the dark shows only from close by, until they fire.',
  () => 'From the dark you see into the light, and so do they.',
  () => 'Dust and smoke hide you as well as them.',
  () => 'A fuel drum or a car\'s tank goes up when it is holed. Put the pointer on it.',
  () => 'Halve a squad and the rest fall back to the next. Stay on them.',
  () => 'Someone alone, with rounds going past, may run or give up.',
  () => 'Those who bleed leave a trail. So do you, and they follow it.',
  () => 'There are two bands here, and their armbands are of two colours. One has nothing against you, for as long as none of them sees you do them harm.',
  () => 'Broken glass is loud under anyone\'s feet.',
  (k) => `Lean with ${k('leanLeft')} and ${k('leanRight')} to see past a corner with less of you to hit.`,
  (k) => `Hold ${k('crouch')} to lie flat. Behind anything knee high nobody sees you, and the gun rests on the ground.`,
  (k) => `Take hold of what is in front of you with ${k('grip')}: a desk goes against a door, a dead man out of sight. Both hands are on it until you press it again.`,
  (k) => `Hold ${k('look')} to look further the way you point.`,
  (k) => `${k('dropReload')} drops the old magazine and reloads faster. You leave its rounds behind.`,
  (k) => `Press ${k('check')} to feel what is left in your gun, and ${k('inspect')} to look over your wounds.`,
  () => 'A leg shot brings anyone to a knee. A near blast puts them flat.',
  () => 'After the last building is taken there are a few quiet seconds. Dress your wounds, open the crates, pick your corner.',
];

/** One of them, another each time. */
let last = Math.floor(Math.random() * TIPS.length);
export function tip(keys) {
  last = (last + 1 + Math.floor(Math.random() * (TIPS.length - 1))) % TIPS.length;
  return TIPS[last]((id) => keyName(keys[id]));
}

/** All of them, for whoever wants to read. */
export const tips = (keys) => TIPS.map((t) => t((id) => keyName(keys[id])));
