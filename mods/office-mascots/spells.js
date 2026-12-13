import { AIM_DIRECTIONS, BOSS_AIM } from "./boss-aim.js";

// Kai'Sa Q and the ice lance use the same aimed animations as the Boss.
export const SPELLS = /** @type {const} */ ({
  "arcane-missiles": { sprite: "plasma-dart", icon: "plasma-dart.svg", color: "#c375ff", glow: "#9b42ff55", core: "#fff0ff", flight: BOSS_AIM["arcane-missiles"].hit },
  "chain-lightning": { sprite: "hex-spark", icon: "hex-spark.svg", color: "#ffbe55", glow: "#ff7d4755", core: "#fff6ba", flight: 820 },
  "ice-lance-throw": { sprite: "frost-orb", icon: "frost-orb.svg", color: "#70efff", glow: "#36b9ff55", core: "#eaffff", flight: BOSS_AIM["ice-lance-throw"].hit },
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

/** @param {ReturnType<typeof aimSpell>} shot */
export function bossAnimation({ skill, from, target }) {
  if (skill === "chain-lightning") return null;
  const { aim, range } = BOSS_AIM[skill];
  const dx = target.x - from.x, dy = target.y - from.y;
  const angle = Math.round(Math.atan2(dy, dx) * AIM_DIRECTIONS / (2 * Math.PI));
  const index = (angle + AIM_DIRECTIONS) % AIM_DIRECTIONS;
  const frame = aim[index];
  // Keep the original frames legible without letting long shots fill the strip.
  const scale = Math.min(1.25, Math.max(0.3, Math.hypot(dx, dy) / range));
  return {
    art: `mods/office-agents/fx/aim/${skill}-${index}.webp`,
    w: frame.w * scale, h: frame.h * scale,
    start: { x: from.x - frame.ox * scale, y: from.y - frame.oy * scale },
    end: { x: target.x - (frame.ox + frame.dx) * scale, y: target.y - (frame.oy + frame.dy) * scale },
  };
}

// Never the same spell twice running, as the Boss does.
/** @param {BossSpell | null} last @param {() => number} rand */
export function pickSpell(last, rand = Math.random) {
  const pool = SPELL_NAMES.filter((name) => name !== last);
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}
