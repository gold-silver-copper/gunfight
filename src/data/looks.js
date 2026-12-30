// What people may look like. A look is { skin, hair, style, beard, eyes }:
// three colours, and the names of a cut and a beard.

export const SKINS = ['#fbe3d3', '#f2d0ba', '#e8bd9d', '#dcb08a', '#d6a783', '#c59a6d', '#ae825a', '#966c48', '#785035', '#66432d', '#573a27', '#3c281d'];
/** Hair as it grows, and as only the player may have it. */
export const HAIR = { black: '#141212', 'dark brown': '#33221a', brown: '#5b3d26', 'light brown': '#84613f', 'dark blond': '#a3814f', blond: '#d2b474', red: '#8d3f20', grey: '#8c8985', white: '#d8d6cf' };
export const DYES = { platinum: '#f3ead2', pink: '#d9639a', scarlet: '#c22b2b', orange: '#e07a24', green: '#3f9a52', teal: '#2f9c9c', blue: '#3461c4', purple: '#7a45b8' };
export const EYES = { 'dark brown': '#3b2314', brown: '#6b4020', amber: '#b9772a', hazel: '#8a7a35', green: '#4c9450', grey: '#8d9aa3', blue: '#3f7fd0', violet: '#8559c9' };
export const STYLES = ['shaved', 'short', 'long', 'mohawk', 'ponytail', 'bun', 'curly', 'swept'];
export const BEARDS = ['none', 'stubble', 'moustache', 'beard', 'long beard'];

const CHOICES = { skin: SKINS, hair: [...Object.values(HAIR), ...Object.values(DYES)], style: STYLES, beard: BEARDS, eyes: Object.values(EYES) };

/** The parts of a face that nobody but the eye cares for, from dice of their own. */
export const features = (rng) => ({
  beard: rng.weighted([['none', 6], ['stubble', 2], ['moustache', 1], ['beard', 2], ['long beard', 0.6]]),
  eyes: EYES[rng.weighted([['dark brown', 4], ['brown', 4], ['amber', 1], ['hazel', 2], ['green', 1], ['grey', 1], ['blue', 2]])],
});

/** Anyone at all. */
export const anyone = (rng) => ({ skin: rng.pick(SKINS), hair: rng.pick(Object.values(HAIR)), style: rng.pick(STYLES), ...features(rng) });

/** A look that was kept, or {} if any of it is not to be had. */
export const known = (look) => (Object.entries(CHOICES).every(([k, list]) => list.includes(look?.[k])) ? look : {});
