// Mascot-only versions of the Boss's three moves. The office-agents Boss
// still uses its own aimed WebPs and timings when it fights bugs.
export const SPELLS = /** @type {const} */ ({
  "arcane-missiles": { sprite: "plasma-dart", icon: "plasma-dart.svg", color: "#c375ff", glow: "#9b42ff55", core: "#fff0ff", flight: 1050 },
  "chain-lightning": { sprite: "hex-spark", icon: "hex-spark.svg", color: "#ffbe55", glow: "#ff7d4755", core: "#fff6ba", flight: 820 },
  "ice-lance-throw": { sprite: "frost-orb", icon: "frost-orb.svg", color: "#70efff", glow: "#36b9ff55", core: "#eaffff", flight: 1320 },
});
/** @typedef {keyof typeof SPELLS} BossSpell */
/** @typedef {{x: number, y: number}} Point */
export const SPELL_NAMES = /** @type {BossSpell[]} */ (Object.keys(SPELLS));

/** @param {string} skill @returns {skill is BossSpell} */
export const isBossSpell = (skill) => Object.hasOwn(SPELLS, skill);

/** @param {BossSpell} skill @param {Point} from @param {Point} target */
export function aimSpell(skill, from, target) {
  return { skill, from, target, flight: SPELLS[skill].flight };
}

// Never the same spell twice running, as the Boss does.
/** @param {BossSpell | null} last @param {() => number} rand */
export function pickSpell(last, rand = Math.random) {
  const pool = SPELL_NAMES.filter((name) => name !== last);
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}
