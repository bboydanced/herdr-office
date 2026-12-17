// Reusable visual ingredients. All offsets are relative to the sprite centre
// and feet. Native loops decorate the art only, never move the pointer target.
const sway = (amount, period) => ({ axis: "left", amount, period });
const bob = (amount, period) => ({ axis: "top", amount, period });
const heart = (x, y, color = "#ff87ae", size = 8) => ({ icon: "pet", x, y, color, size });
const gesture = (clip, motion, ...marks) => ({ clip, motion, marks });

// These are action names, not filenames. All species share the same recipes.
export const GESTURES = {
  look: { ...gesture("idle", null), layer: "eyes" },
  nuzzle: gesture("pet", sway(2, 720)),
  hug: { ...gesture("pet", sway(2, 600)), layer: "arms" },
  yawn: { ...gesture("sleep", bob(-2, 1200)), layer: "mouth" },
  type: gesture("idle", bob(1, 320)),
  sip: gesture("idle", bob(2, 840)),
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
