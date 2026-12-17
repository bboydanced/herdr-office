// Reusable visual ingredients. All offsets are relative to the sprite centre
// and feet. Native loops decorate the art only, never move the pointer target.
const sway = (amount, period) => ({ axis: "left", amount, period });
const bob = (amount, period) => ({ axis: "top", amount, period });
const heart = (x, y, color = "#ff87ae", size = 8) => ({ icon: "pet", x, y, color, size });
const gesture = (clip, motion, ...marks) => ({ clip, motion, marks });

// These are action names, not filenames. All species share the same recipes.
export const GESTURES = {
  look: { ...gesture("idle", null), layer: "eyes" },
  peek: { ...gesture("sleep", null), layer: "peek" },
  puzzled: gesture("ask", bob(-1, 640)),
  restless: { ...gesture("dangle", sway(2, 220)), layer: "pout" },
  bounce: gesture("land", bob(-3, 260)),
  hopLand: gesture("land", bob(-1, 320)),
  nuzzle: gesture("pet", sway(2, 720)),
  hug: { ...gesture("pet", sway(2, 600)), layer: "arms" },
  yawn: { ...gesture("sleep", bob(-2, 1200)), layer: "mouth" },
  blush: { ...gesture("idle", bob(1, 720)), layer: "blush" },
  type: gesture("idle", bob(1, 320)),
  sip: gesture("idle", bob(2, 840)),
};

// Idle mood cues reuse the base idle sprite with lightweight motion or accents.
export const MOOD_ACTIONS = {
  happy: gesture("idle", bob(-2, 520)),
  playful: gesture("idle", bob(-2, 460)),
  affectionate: gesture("idle", sway(1.5, 900), heart(8, 26, "#ff87ae", 6)),
  relieved: gesture("idle", bob(-1, 960)),
  curious: { ...gesture("idle", sway(1, 1100)), layer: "eyes" },
  grumpy: { ...gesture("idle", null), layer: "pout" },
  jealous: { ...gesture("idle", null), layer: "pout" },
  shy: { ...gesture("idle", bob(1, 1000)), layer: "blush" },
  sleepy: { ...gesture("idle", bob(1.5, 1300)), layer: "droop" },
};

// Reuse existing body clips; one recipe can serve any number of species.
export const PET_ACTIONS = {
  crab: gesture("special", bob(-2, 360), heart(0, 28)),
  cat: GESTURES.nuzzle,
  dragon: gesture("pet", null, heart(0, 11, "#ff7aaf", 7)),
  whale: gesture("special", bob(-1, 960), heart(-6, 29, "#8fe8ff", 6), heart(5, 33, "#ffb6de")),
  llama: gesture("pet", bob(2, 900)),
  minimax: gesture("special", sway(2, 420), heart(-10, 23), heart(10, 23)),
  muse: GESTURES.hug,
  kiro: gesture("special", bob(-2, 840), heart(11, 18, "#ffafc9", 6)),
  openclaw: { ...GESTURES.look, marks: [heart(-12, 22, "#ffb3bd", 7)] },
  copilot: gesture("special", bob(-2, 520), heart(12, 24, "#d6aaff")),
};

export function petAction(m) {
  return m.clip === "pet" && m.social?.petSerial === m.serial ? PET_ACTIONS[m.kind] : null;
}

export function moodAction(m, feeling) {
  if (m.clip !== "idle" || m.asleep || m.walk || m.hop || m.held || m.warp) return null;
  return MOOD_ACTIONS[feeling] ?? null;
}
