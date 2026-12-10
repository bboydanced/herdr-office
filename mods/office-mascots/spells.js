// The Boss's three skills and their aimed frames, so the mascots cast the same
// spells the Boss casts at bugs. Mascots shoot left or right along the strip, so
// only those two of the 24 baked directions are kept, as art/aim/*.webp copied
// from office-agents/fx/aim (a mod draws from its own folder);
// test/mascots.test.mjs checks the copies and these numbers against the Boss's.
export const SPELL_NAMES = /** @type {const} */ (["arcane-missiles", "chain-lightning", "ice-lance-throw"]);

// hit: ms until it lands; ms: the whole WebP; range: how far it reaches at scale 1.
// ox/oy: the hand in the frame; dx/dy: the impact from the hand.
export const SPELLS = {
  "arcane-missiles": { hit: 800, ms: 1799, range: 137.01459776242822,
    r: { w: 219, h: 106, ox: 21, oy: 59, dx: 137.0146, dy: 0 },
    l: { w: 219, h: 106, ox: 198, oy: 47, dx: -137.0146, dy: 0 } },
  "chain-lightning": { hit: 333, ms: 1866, range: 140.03213916812098,
    r: { w: 210, h: 94, ox: 26, oy: 55, dx: 140.0321, dy: 0 },
    l: { w: 210, h: 94, ox: 184, oy: 39, dx: -140.0321, dy: 0 } },
  "ice-lance-throw": { hit: 1166, ms: 4416, range: 152.0526224699857,
    r: { w: 303, h: 124, ox: 99, oy: 100, dx: 152.0526, dy: 0 },
    l: { w: 303, h: 124, ox: 204, oy: 24, dx: -152.0526, dy: 0 } },
};

// One cast from `from` to `to` (points): where its aimed frame starts and lands.
/** @param {keyof typeof SPELLS} skill @param {{x: number, y: number}} from @param {{x: number, y: number}} to */
export function aimSpell(skill, from, to) {
  const { hit, ms, range } = SPELLS[skill];
  const right = to.x >= from.x;
  const frame = right ? SPELLS[skill].r : SPELLS[skill].l;
  const scale = Math.max(0.3, Math.hypot(to.x - from.x, to.y - from.y) / range);
  return { skill, index: right ? 0 : 12, hit, ms, scale, w: frame.w, h: frame.h, target: to,
    start: { x: from.x - frame.ox * scale, y: from.y - frame.oy * scale },
    end: { x: to.x - (frame.ox + frame.dx) * scale, y: to.y - (frame.oy + frame.dy) * scale } };
}

// Never the same spell twice running, as the Boss does.
/** @param {keyof typeof SPELLS | null} last @param {() => number} rand */
export function pickSpell(last, rand = Math.random) {
  const pool = SPELL_NAMES.filter((name) => name !== last);
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}