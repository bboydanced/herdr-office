// Session memory travels with the existing stage/pipe records. No wall-clock
// polling: read decayed scores only when a gesture or a social scene needs them.
export const PROFILES = {
  crab:     { trait: "Playful",    likes: ["train", "flower", "boo", "peekaboo", "danceCopy"], pal: "openclaw", rival: "openclaw" },
  cat:      { trait: "Proud",      likes: ["nap", "jealous"],         pal: "copilot" },
  dragon:   { trait: "Diligent",   likes: ["blanket", "train"],       pal: "copilot" },
  whale:    { trait: "Gentle",     likes: ["nap", "yawn", "sleepPile"], pal: "cat" },
  llama:    { trait: "Patient",    likes: ["comfort", "blanket", "sleepPile"], pal: "minimax" },
  minimax:  { trait: "Energetic",  likes: ["hug", "train", "danceCopy"], pal: "llama" },
  muse:     { trait: "Affectionate", likes: ["hug", "comfort", "crush", "sleepPile"], pal: "kiro" },
  kiro:     { trait: "Shy",        likes: ["nap", "blanket", "boo", "peekaboo"], pal: "muse" },
  openclaw: { trait: "Competitive", likes: ["flower", "jealous", "danceCopy"], pal: "crab", rival: "crab" },
  copilot:  { trait: "Helpful",    likes: ["comfort", "blanket"],     pal: "dragon" },
};

export function isRival(a, b) {
  return Boolean(a && b && PROFILES[a.kind]?.rival === b.kind);
}

const MOOD_MS = 24000, STEP_MS = 5 * 60000;
const score = (entry, now) => entry ? Math.max(0, entry.points - Math.floor(Math.max(0, now - entry.at) / STEP_MS)) : 0;
const add = (entry, now, points) => ({ points: Math.min(6, score(entry, now) + points), at: now });

function feel(m, mood, now) {
  const memory = m.social ??= {};
  memory.mood = mood;
  memory.until = now + MOOD_MS;
  return memory;
}

export function mood(m, now) {
  if (m.asleep) return "sleepy";
  return now < m.social?.until ? m.social.mood : "calm";
}

export function trust(m, now) {
  return score(m?.social?.trust, now);
}

export function petted(m, now) {
  const memory = feel(m, m.kind === "kiro" ? "shy" : "affectionate", now);
  memory.trust = add(memory.trust, now, 1);
  // The pet clip is also used by tricks and friend scenes. Only a real pet gets a gesture.
  memory.petSerial = m.serial;
}

export function poked(m, now) {
  const reactions = { sulk: "grumpy", ask: "curious", wow: "startled", jiggle: "playful" };
  feel(m, reactions[m.clip] ?? "happy", now);
}

export function shaken(m, now) {
  feel(m, "startled", now);
}

export function dwell(m, now, base) {
  const moodDelay = mood(m, now) === "grumpy" ? 300 : 0;
  return base + moodDelay - 125 * Math.min(4, score(m.social?.trust, now));
}

export function favorite(m, now) {
  let best = null, high = 1;
  for (const [kind, entry] of Object.entries(m.social?.bonds ?? {})) {
    const points = score(entry, now);
    if (points > high) { high = points; best = kind; }
  }
  return best;
}

// Reward completed, positive scenes only. Jealousy never harms a friendship.
export function completed(scene, now) {
  const { kind, team } = scene;
  if (kind === "jealous") { feel(team[1], "jealous", now); return; }
  const next = { nap: "sleepy", sleepPile: "sleepy", yawn: "sleepy", train: "playful",
    hug: "affectionate", comfort: "relieved", boo: "playful", peekaboo: "excited",
    danceCopy: "excited", crush: "shy" };
  for (const m of team) {
    const memory = feel(m, next[kind] ?? "happy", now);
    const bonds = memory.bonds ??= {};
    for (const other of team) if (other !== m) {
      bonds[other.kind] = add(bonds[other.kind], now, kind === "comfort" ? 2 : 1);
    }
  }
}

// Friendly rivals enjoy sparring and build bond from a finished match.
export function sparred(a, b, now) {
  if (!isRival(a, b)) return;
  for (const [m, other] of [[a, b], [b, a]]) {
    const memory = feel(m, "playful", now);
    const bonds = memory.bonds ??= {};
    bonds[other.kind] = add(bonds[other.kind], now, 1);
  }
}

// Bias the choice between eligible neighbours, never relax distance or safety.
export function preference(a, b, kind, now) {
  const profile = PROFILES[b.kind];
  const bond = score(a.social?.bonds?.[b.kind], now) + score(b.social?.bonds?.[a.kind], now);
  const feeling = mood(b, now);
  const matching = (feeling === "sleepy" && ["nap", "sleepPile", "blanket", "yawn"].includes(kind))
    || (feeling === "affectionate" && ["hug", "comfort"].includes(kind))
    || (feeling === "excited" && ["danceCopy", "peekaboo", "train"].includes(kind));
  const kiroMuse = ((a.kind === "kiro" && b.kind === "muse") || (a.kind === "muse" && b.kind === "kiro"))
    && ["comfort", "hug", "nap", "sleepPile"].includes(kind);
  const warmCat = b.kind === "cat" && trust(b, now) >= 3 && ["hug", "nap", "sleepPile"].includes(kind);
  return 1 + (profile.likes.includes(kind) ? 2 : 0) + (profile.pal === a.kind ? 1 : 0)
    + Math.min(4, bond) + (matching ? 2 : 0) + (kiroMuse ? 2 : 0) + (warmCat ? 2 : 0);
}
