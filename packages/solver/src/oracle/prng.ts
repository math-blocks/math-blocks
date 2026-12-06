/** Returns a number in [0, 1). */
export type Rng = () => number;

/**
 * The mulberry32 PRNG.  A plain linear congruential generator isn't good
 * enough here: its low bits cycle quickly, which skews choices such as
 * "leaf or operator" when they're taken modulo a small number.
 */
export const mulberry32 = (seed: number): Rng => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
