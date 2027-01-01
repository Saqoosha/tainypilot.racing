/**
 * Is the clock white (or black) at this moment, t in seconds? It changes every second. Every ten seconds it blinks: black, white, black within one second.
 * No colour on purpose: a drone may look for coloured joints or gates, and red or pink in its picture could be taken for one.
 */
export const white = (t: number): boolean => { const s = Math.floor(t) % 10; return s === 0 ? Math.floor((t % 1) * 3) === 1 : s % 2 === 1; };
