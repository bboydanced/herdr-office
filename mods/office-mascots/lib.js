// What the mascots do, without drawing them (main.js draws), so
// test/mascots.test.mjs can run it in Node. After obsidian-prism's companions
// (github.com/RMvdesi/obsidian-prism, GPL-3.0): the reactions, not the code.
//
// A mascot stands at `x` (points from the stage's left to its frame's) facing
// `face`, playing `clip` (art/<kind>-<clip>-<face>.webp) since its `serial`
// changed; a clip that doesn't loop ends at `until`. It stands on the ground
// or, `on` another (by kind), on that one's head: a tower. `lift` is how far
// its frame's foot is above the ground, in points. Times are ms.
import { ART } from "./art/assets.js";
import * as Personality from "./personality.js";
import { FIELD_H, GROUND_DEPTH, GROUND_PORTS, PANE_PORTAL_PORT, PIPE_MIN_W, SIDEBAR_PORTAL_PORT, WARP_MS, portalPort, portsAt, stagePorts } from "./pipes.js";

export const KINDS = ["crab", "cat", "dragon", "whale", "llama", "minimax", "muse", "kiro", "openclaw", "copilot", "aichan"];
// External plain mascots keep the simple set: idle/walk plus virtual reactions
// and naps, but stay out of scenes, towers, skills and personality.
export const isPlain = (kind) => ART.species[kind]?.plain === true;
export const frameW = (kind) => ART.species[kind]?.frame?.w ?? ART.w;
export const frameH = (kind) => ART.species[kind]?.frame?.h ?? ART.h;
export const SIGNATURES = /** @type {const} */ ({
  crab: { name: "High Five", color: "#ff9a73", reply: "happy", delay: 0 },
  cat: { name: "Catwalk", color: "#fface8", reply: "pet", delay: 240 },
  dragon: { name: "Code Complete", color: "#56f5ff", reply: "happy", delay: 360 },
  whale: { name: "Bubble Wash", color: "#8deeff", reply: "jiggle", delay: 360 },
  llama: { name: "Llama Radio", color: "#dfadff", reply: "jiggle", delay: 240 },
  minimax: { name: "Octo Wave", color: "#ef3e4a", reply: "wow", delay: 240 },
  muse: { name: "Jolly Hello", color: "#f1d2aa", reply: "happy", delay: 360 },
  kiro: { name: "Peek-a-Boo", color: "#bc9aff", reply: "wow", delay: 720 },
  openclaw: { name: "Shell Swap", color: "#ff4d4d", reply: "happy", delay: 360 },
  copilot: { name: "Code High-Five", color: "#c4b6ff", reply: "happy", delay: 240 },
});
export const MASCOT_TRAITS = /** @type {const} */ ({
  crab:     { speed: 78, stroll: 62, stride: [95, 175],  hopChance: 0.18, lift: 16, rest: [850, 1950] },
  cat:      { speed: 82, stroll: 64, stride: [115, 210], hopChance: 0.24, lift: 20, rest: [900, 2100] },
  dragon:   { speed: 70, stroll: 56, stride: [130, 230], hopChance: 0.12, lift: 16, rest: [1200, 2600] },
  whale:    { speed: 56, stroll: 46, stride: [140, 240], hopChance: 0.08, lift: 14, rest: [1600, 3200] },
  llama:    { speed: 68, stroll: 54, stride: [110, 200], hopChance: 0.20, lift: 18, rest: [1100, 2400] },
  minimax:  { speed: 72, stroll: 58, stride: [110, 200], hopChance: 0.22, lift: 19, rest: [1000, 2300] },
  muse:     { speed: 58, stroll: 48, stride: [130, 220], hopChance: 0.10, lift: 15, rest: [1500, 3000] },
  kiro:     { speed: 66, stroll: 52, stride: [135, 240], hopChance: 0.10, lift: 16, rest: [1300, 2700] },
  openclaw: { speed: 76, stroll: 60, stride: [95, 175],  hopChance: 0.18, lift: 16, rest: [900, 2050] },
  copilot:  { speed: 80, stroll: 62, stride: [115, 210], hopChance: 0.22, lift: 19, rest: [950, 2200] },
  aichan:   { speed: 64, stroll: 44, stride: [120, 200], hopChance: 0, lift: 0, rest: [350, 900] },
});
const PAIR_REPLIES = /** @type {Record<string, string>} */ ({
  "whale:cat": "special",
  "crab:openclaw": "special",
  "openclaw:crab": "special",
  "cat:copilot": "pet",
  "copilot:cat": "pet",
  "dragon:copilot": "special",
  "copilot:dragon": "special",
  "kiro:muse": "happy",
  "muse:kiro": "happy",
  "llama:minimax": "jiggle",
  "minimax:llama": "jiggle",
});
/** @param {{kind: string}} m */
const traitsOf = (m) => MASCOT_TRAITS[/** @type {keyof typeof MASCOT_TRAITS} */ (m.kind)] ?? MASCOT_TRAITS.crab;
/** @param {string} actor @param {string} partner */
const signatureReply = (actor, partner) => PAIR_REPLIES[`${actor}:${partner}`]
  ?? SIGNATURES[/** @type {keyof typeof SIGNATURES} */ (actor)].reply;
export const GAP = 6;                         // points between two towers
export const HOLD = 380;                      // a press held this long, still, is a pet
export const DRAG = 4;                        // a press moved this far is a drag
export const POKE_RESET = 4500;               // pokes this far apart count from one again
export const SPEED = 24;                      // a stroll, points a second
export const SLIDE = 260;                     // a bumped one slides aside over this
export const FALL = 220;                      // a dropped one falls into place over this
export const WANDER = [40_000, 90_000];       // between one mascot's strolls or show-offs
export const AWAKE = [4 * 60_000, 10 * 60_000]; // awake this long, then a nap
export const NAP = [90_000, 4 * 60_000];      // a nap's length
export const HOP_MS = 300;                    // each half of a jump
const PATROL_TURN_MARGIN = 36;               // turn around smoothly before reaching an edge
// Shelves left to right, each a stretch of the strip at its own height: a
// staircase they walk to, spring onto, and drop back from.
export const SHELVES = [
  { from: 0.02, to: 0.19, h: 20 },
  { from: 0.23, to: 0.40, h: 38 },
  { from: 0.44, to: 0.61, h: 52 },
  { from: 0.65, to: 0.82, h: 28 },
  { from: 0.86, to: 0.98, h: 44 },
];
const APPROACH = 120;                         // points a second walking to a shelf
const HOP_STAND = [900, 2_200];               // up there before hopping down again
const HOP_REST = /** @type {[number, number]} */ ([450, 1_400]); // on the floor between bounces
const PULL_STEP = 16;                         // points the off-mode row shifts per AI-chan tug
const PULL_REST = /** @type {[number, number]} */ ([4000, 7000]); // between AI-chan's tugs
/** @param {*} s */
export const floorHeight = (s) => Math.max(0, s.h - (s.warpPipes ? GROUND_DEPTH : 0));
export const STAGE_SCALE = 0.92;
/** @param {{warpPipes?: boolean, panePipe?: boolean}} s @param {{scale?: number}} m */
export const mascotScale = (s, m) => (s?.warpPipes || s?.panePipe ? STAGE_SCALE : 1) * (m.scale ?? 1);
const WARP_AGAIN = 6500;
export const CROSS_WARP_AGAIN = 14_000;
export const MIN_RESIDENTS = 2, MAX_RESIDENTS = 6;
/** @param {() => number} rand */
export const travelDelay = (rand) => 4500 + Math.round(rand() * 4500);
const LOOPS = new Set(["idle", "carry", "walk", "sleep", "dangle"]);

const between = ([a, b], r) => a + (b - a) * r;
const box = (m) => ART.species[m.kind].box;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mid = (m) => m.x + box(m).x + box(m).w / 2;
// The height of its body, feet to the top of its head: where a rider stands.
/** @param {{warpPipes?: boolean}} s @param {*} m */
const height = (s, m) => (frameH(m.kind) - 2 - box(m).y) * mascotScale(s, m);

// The desk stage fits every tower-playing mascot in one tower; plain ones never stack.
const HEIGHTS = KINDS.filter((kind) => !isPlain(kind)).map((kind) => frameH(kind) - 2 - ART.species[kind].box.y);
export const STAGE_H = ART.h + HEIGHTS.reduce((a, b) => a + b, 0) - Math.min(...HEIGHTS);
// The terminal and panel strips keep room for four in a tower (the original
// roster) so new mascots don't make them cover more of what is behind.
export const STRIP_H = ART.h + HEIGHTS.slice(0, 4).reduce((a, b) => a + b, 0) - Math.min(...HEIGHTS.slice(0, 4));

function makeMascot(kind, now, rand) {
  return {
    kind, x: 0, lift: 0, on: null, face: rand() < 0.5 ? "l" : "r", clip: "idle", serial: 0, until: 0,
    pokes: 0, lastPoke: 0, asleep: false, napAt: now + between(AWAKE, rand()), wakeAt: 0,
    strollAt: isPlain(kind) ? now + between([1200, 2800], rand()) : 0, leash: null,
    walk: null, slide: false, fall: false, held: false, hop: null, hopAt: 0, scale: 1,
  };
}

// A stage `width` x `h` points (0 until its size is known): all four (or `kinds`), spread out.
export function stage(width, now, rand = Math.random, h = 0, kinds = KINDS) {
  const seen = new Set();
  const list = [];
  for (const kind of kinds) {
    if (!KINDS.includes(kind) || seen.has(kind)) continue;
    seen.add(kind);
    list.push(makeMascot(kind, now, rand));
  }
  const s = {
    list, width, h, wanderAt: now + between(WANDER, rand()),
    warpAt: now + WARP_AGAIN,
    crossWarpAt: now + CROSS_WARP_AGAIN,
    departures: [],
  };
  spread(s);
  return s;
}

// A stage saved as JSON, back as it was but with nobody in hand, a stroller put
// where it had got to, and a clip that hasn't run out still playing, so a window
// put back in place doesn't reset them. Null if it isn't a stage.
export function revive(saved, now, rand = Math.random, opts = {}) {
  const list = saved?.list;
  if (!Array.isArray(list)) return null;
  const partial = Boolean(opts?.partial || saved?.unified);
  if (partial) {
    if (list.length > KINDS.length) return null;
    const seen = new Set();
    for (const m of list) {
      if (!m?.kind || !KINDS.includes(m.kind) || seen.has(m.kind)) return null;
      seen.add(m.kind);
    }
  } else if (list.length !== KINDS.length || !KINDS.every((k) => list.some((m) => m?.kind === k))) {
    return null;
  }
  // A saved garden sleeper from the old layout has no wake deadline.
  const { night, towerKey, towerAurora, items, minis, blocks, pipe, pops, popSeq, ground, encounters, encounter, encounterSeq, charm, fieldMushroom, fieldMushroomAt, ...snapshot } = saved;
  const s = { ...snapshot, list: list.map(({ gardenBed, ...m }) => ({
    ...m, ...(gardenBed ? { asleep: false, lift: 0 } : {}), slide: false, fall: false, scale: 1,
  })) };
  if (!Number.isFinite(s.warpAt)) s.warpAt = now + WARP_AGAIN;
  if (!Number.isFinite(s.crossWarpAt)) s.crossWarpAt = now + CROSS_WARP_AGAIN;
  s.departures = [];
  delete s.signature;
  for (const m of s.list) if (m.on && !holderOf(s, m)) m.on = null;
  for (const m of s.list) {
    const wasHeld = m.held;
    m.held = false;
    // A new window has no earlier position for its native transition to start
    // from, and `x` is where the stroll was headed: land there only as far as
    // it had got, or the mascot teleports to its destination.
    if (m.walk) m.x = xAt(m, now);
    m.walk = null;
    const wasWarping = Boolean(m.warp);
    if (wasWarping) { m.warp = null; m.lift = 0; }
    // Nobody is holding it now: the dangle is over. A clip still running keeps
    // playing; the rest go back to resting.
    if (wasHeld || wasWarping || !m.until || now >= m.until) play(m, rest(s, m), now);
    if (isPlain(m.kind)) {
      m.on = null; m.asleep = false; m.hop = null; m.lift = 0; m.scale = 1; m.leash = null;
      if (!Number.isFinite(m.strollAt)) m.strollAt = now + between([1000, 2500], rand());
    }
  }
  if (!(s.wanderAt > now)) s.wanderAt = now + between(WANDER, rand());
  separate(s, null);
  return s;
}

// ---- towers ----

export const holderOf = (s, m) => (m.on ? s.list.find((o) => o.kind === m.on) ?? null : null);
export const riderOf = (s, m) => s.list.find((o) => o.on === m.kind) ?? null;
// It and everyone standing on it, bottom up.
export function towerFrom(s, m) {
  const out = [m];
  for (let r = riderOf(s, m); r && !out.includes(r); r = riderOf(s, r)) out.push(r);
  return out;
}
// The one at the foot of its tower.
export function baseOf(s, m) {
  let b = m;
  for (let i = 0; i < s.list.length && b.on; i++) b = holderOf(s, b) ?? b;
  return b;
}
const grounded = (s) => s.list.filter((m) => !m.on);
const alone = (s, m) => !m.on && !riderOf(s, m);
// What it plays when nothing else: asleep, carrying someone (no breath), or idle.
const rest = (s, m) => (m.asleep ? "sleep" : isPlain(m.kind) ? "idle" : riderOf(s, m) ? "carry" : "idle");

// Puts every rider on its holder's head, centred, from the ground up.
export function place(s) {
  for (const b of grounded(s)) {
    if (!b.held && !b.warp) b.lift = 0;
    const t = towerFrom(s, b);
    for (let i = 1; i < t.length; i++) {
      const h = t[i - 1], r = t[i];
      r.x = mid(h) - box(r).x - box(r).w / 2;
      r.lift = h.lift + height(s, h);
    }
  }
}

// ---- the stage ----

// Side by side towards the stage's right end (SLOT apart where there is room),
// clear of where the prompt's text starts.
const SLOT = 60;
function spread(s) {
  const ground = grounded(s), n = ground.length;
  if (!n) return;
  const slot = Math.min(s.width / n, SLOT), start = Math.max(0, s.width - slot * n - 12);
  ground.forEach((m, i) => { m.x = clamp(start + slot * (i + 0.5) - box(m).x - box(m).w / 2, lo(m), hi(s, m)); });
  place(s);
}

// The width all the towers need side by side.
const room = (s) => grounded(s).reduce((n, m) => n + box(m).w + GAP, 0);

// The stage's size changed: spread them out the first time (or after a
// stage too narrow for them), else move each tower in proportion.
export function resize(s, width, h, now) {
  if (Math.abs(width - s.width) < 0.5 && Math.abs(h - s.h) < 0.5) return false;
  const was = s.width;
  s.width = width;
  s.h = h;
  s.list.forEach((m) => { stop(s, m, now); m.slide = m.fall = false; });
  if (was < room(s) || width < room(s)) { spread(s); return true; }
  for (const m of grounded(s)) m.x = clamp((mid(m) * width) / was - box(m).x - box(m).w / 2, lo(m), hi(s, m));
  separate(s, null);
  return true;
}

// Pixel effects off: everyone free, awake and in one row, clear of towers and strides.
export function lineup(s, now, rand = Math.random) {
  for (const m of s.list) {
    m.on = null;
    m.held = false;
    m.lift = 0;
    m.asleep = false;
    m.scale = 1;
    m.leash = null;
    stop(s, m, now);
    m.slide = m.fall = false;
    play(m, "idle", now);
  }
  s.list.sort((a, b) => Number(b.kind === "aichan") - Number(a.kind === "aichan"));
  s.lineup = true;
  s.pullDir = 1;
  s.pullAt = now + between(PULL_REST, rand());
  spread(s);
}

// Pixel effects off: AI-chan tugs the whole row a short step left or right, chain attached.
export function offPull(s, now, rand = Math.random) {
  if (!s.lineup || now < (s.pullAt ?? 0)) return false;
  s.pullAt = now + between(PULL_REST, rand());
  const lead = s.list.find((m) => m.kind === "aichan");
  if (!lead || s.list.length < 2 || s.width <= 0
      || s.list.some((m) => m.walk || m.hop || m.held || m.warp || m.on)) return false;
  const dir = s.pullDir === -1 ? -1 : 1;
  let step = PULL_STEP * dir;
  for (const m of s.list) step = step > 0 ? Math.min(step, hi(s, m) - m.x) : Math.max(step, lo(m) - m.x);
  if (Math.abs(step) < 4) { s.pullDir = -dir; return false; }
  const ms = Math.max(220, Math.round((Math.abs(step) / traitsOf(lead).stroll) * 1000));
  for (const m of s.list) {
    m.walk = { from: m.x, t0: now, ms };
    m.face = step > 0 ? "r" : "l";
    m.x += step;
    play(m, "walk", now);
  }
  lead.leash = s.list.filter((m) => m !== lead).map((m) => m.kind);
  s.pullDir = -dir;
  return true;
}

const lo = (m) => -box(m).x;
const hi = (s, m) => Math.max(lo(m), s.width - box(m).x - box(m).w);

// Where it is now: part way along a stroll, or where it stands.
export function xAt(m, now) {
  if (!m.walk) return m.x;
  const t = clamp((now - m.walk.t0) / m.walk.ms, 0, 1);
  return m.walk.from + (m.x - m.walk.from) * t;
}

export function play(m, clip, now) {
  if (isPlain(m.kind) && !ART.species[m.kind].clips[clip]) clip = "idle";
  m.clip = clip;
  m.serial++;
  if (clip !== "land") m.dropLift = 0;
  m.until = LOOPS.has(clip) ? 0 : now + ART.species[m.kind].clips[clip].ms;
}

// Stops a stroll or a hop where it got to horizontally.
function stop(s, m, now) {
  if ((s.patrol || s.garden) && m.hop) m.lift = 0;
  m.hop = null;
  delete m.gardenTarget;
  delete m.stair;
  delete m.descending;
  delete m.chained;
  delete m.patrolHop;
  delete m.hopSpan;
  if (m.warp) { m.warp = null; m.lift = 0; }
  if (!m.walk) return;
  m.x = xAt(m, now);
  m.walk = null;
  if (isPlain(m.kind)) m.leash = null;
  if (m.clip === "walk") play(m, rest(s, m), now);
}

const awake = (m, now, rand) => { m.asleep = false; m.napAt = now + between(AWAKE, rand()); };

// These short scenes reuse one-shot clips. Never interrupt a move, a tower,
// or any other scene on the strip.
/** @param {*} s @param {*} m */
const idleFree = (s, m) => m.clip === "idle" && !m.asleep && !m.held && !m.walk
  && !m.hop && !m.lift && !m.fall && !m.slide && !m.warp && alone(s, m);
const sceneReady = (s, m) => !isPlain(m.kind) && idleFree(s, m);
/** @param {*} s */
const sceneFree = (s) => s.width > 0 && s.h > 0 && !s.signature
  && !s.list.some((/** @type {*} */ m) => m.held || m.clip === "special" || m.clip === "happy");

// Match the position being drawn, rather than the destination of a walk or hop.
// The real hit box still handles presses, including the middle of a jump.
export function liftAt(m, now) {
  if (m.hop !== "rise" && m.hop !== "fall") return m.lift;
  const t = clamp(1 - (m.hopAt - now) / HOP_MS, 0, 1);
  const progress = m.hop === "rise" ? 1 - (1 - t) ** 2 : t ** 2;
  const from = m.hopFrom ?? (m.hop === "rise" ? 0 : m.lift);
  return from + (m.lift - from) * progress;
}

export const groupOf = (s, m) => towerFrom(s, baseOf(s, m));

// Only a direct hit catches a moving actor. Passing nearby should not stop a parade.
export const NUZZLE_WAIT = 1500;
export const HOLD_AIR = 2400;
export const PEEK_MS = 1200;
export const PUZZLED_MS = 900;
export const DIZZY_MS = 1200;
export function pointerTarget(s, x, y, now, previous = null, offset = null) {
  if (!s.width || !s.h || s.signature || s.list.some(m => m.held)) return null;
  let closest = null, distance = Infinity;
  for (const m of s.list) {
    if (isPlain(m.kind) || m.warp || m.slide || m.hop === "wall" || m.hop === "return") continue;
    const sleeping = Boolean(m.asleep);
    const moving = Boolean(m.walk || m.hop);
    if (m.walk && !(m.walk.ms > 0)) continue;
    if (sleeping && (moving || m.on || m.clip !== "sleep")) continue;
    if (!sleeping && !moving && m.clip !== "carry" && m.clip !== "idle" && !(m.on && m.clip === "land")) continue;
    if (m.on && (!m.lift || !holderOf(s, m))) continue;
    const b = box(m), scale = mascotScale(s, m);
    const shift = offset?.(m);
    const dx = x - (xAt(m, now) + b.x + b.w / 2 + (shift ?? 0));
    const lift = previous?.m === m && previous.serial === m.serial && previous.caughtLift != null
      ? previous.caughtLift : liftAt(m, now);
    const head = Math.max(0, floorHeight(s) - lift - frameH(m.kind) * scale) + b.y * scale;
    const dy = y - head;
    const d = Math.hypot(dx, dy - b.h * scale / 3);
    // A neighbour walking past must not steal the cursor on a tiny movement.
    const inside = Math.abs(dx) <= b.w * scale / 2 && dy >= 0 && dy <= b.h * scale;
    if (!inside && (sleeping || moving || shift != null)) continue;
    const score = d - (inside ? 100 : 0) - (previous?.m === m ? 8 : 0);
    if (score >= distance || d > b.w * scale / 2 + 26) continue;
    const last = previous?.m === m ? previous.face : m.face;
    const face = dx < -4 ? "l" : dx > 4 ? "r" : last;
    const nearHead = !sleeping && Math.abs(dx) <= b.w * scale / 2 + 3 && dy >= -7 && dy <= b.h * scale * 0.55;
    closest = { m, face, nearHead, moving, lift, peeking: sleeping };
    distance = score;
  }
  return closest;
}

// Take 1–2 short curious steps toward a slowly departing pointer, staying strictly inside stage bounds.
export function curiousStep(s, m, dir, now, dist = 18) {
  if (!s.width || !m || !dir || isPlain(m.kind) || m.asleep || m.held || m.warp || m.on
    || riderOf(s, m) || m.walk || m.hop || m.slide || m.fall || m.clip !== "idle" || leashedBy(s, m)) return false;
  const b = box(m), left = m.x + b.x;
  const [min, max] = range(s, m, now);
  const to = clamp(left + (dir > 0 ? 1 : -1) * dist, min, max);
  if (Math.abs(to - left) < 6) return false;
  m.walk = { from: m.x, t0: now, ms: Math.max(180, Math.round((Math.abs(to - left) / SPEED) * 1000)) };
  m.face = to > left ? "r" : "l";
  m.x = to - b.x;
  play(m, "walk", now);
  return true;
}

/** Direct interaction takes the strip from a decorative scene. */
export function interruptScene(s, now) {
  const trick = s.signature;
  for (const m of s.list) if (performingSignature(m, trick)) play(m, rest(s, m), now);
  const interrupted = Boolean(trick);
  delete s.signature;
  return interrupted;
}

/** @param {*} s @param {*} actor */
function signaturePartner(s, actor, range = 72, far = false) {
  let partner = null, best = far ? 0 : range;
  for (const m of s.list) {
    if (m === actor || !sceneReady(s, m)) continue;
    const gap = Math.abs(mid(m) - mid(actor));
    if (gap > 0 && gap <= range && (far ? gap >= best : gap <= best)) { partner = m; best = gap; }
  }
  return partner;
}

/** @param {*} s @param {*} actor @param {number} now @param {boolean} [asked] */
function showSignature(s, actor, now, asked = false) {
  if (!asked && (!sceneFree(s) || !sceneReady(s, actor))) return false;
  if (actor.held || actor.asleep || actor.warp || !alone(s, actor) || isPlain(actor.kind)) return false;
  const partner = signaturePartner(s, actor);
  if (partner) {
    actor.face = mid(actor) < mid(partner) ? "r" : "l";
    partner.face = actor.face === "r" ? "l" : "r";
  }
  const { delay } = SIGNATURES[/** @type {keyof typeof SIGNATURES} */ (actor.kind)];
  play(actor, "special", now);
  if (partner) play(partner, delay ? "ask" : signatureReply(actor.kind, partner.kind), now);
  s.signature = { kind: actor.kind, serial: actor.serial, until: actor.until,
    partner: partner?.kind, partnerSerial: partner?.serial, at: partner && delay ? now + delay : 0 };
  return true;
}

// Start after the last featured species, skipping absent or busy mascots.
/** @param {*} s @param {number} now @param {number} [start] @returns {string | null} */
export function ambientSignature(s, now, start = 0) {
  if (!sceneFree(s)) return null;
  for (let n = 0; n < KINDS.length; n++) {
    const kind = KINDS[(start + n) % KINDS.length];
    const actor = s.list.find((/** @type {*} */ m) => m.kind === kind);
    if (actor && showSignature(s, actor, now)) return kind;
  }
  return null;
}

/** @param {*} s @param {number} now */
export function activeSignature(s, now) {
  const trick = s.signature;
  if (!trick || now >= trick.until) return null;
  const actor = s.list.find((/** @type {*} */ m) => m.kind === trick.kind);
  return actor && actor.serial === trick.serial && !actor.held && !actor.warp ? trick : null;
}

/** @param {*} m @param {*} trick */
function performingSignature(m, trick) {
  return trick && ((m.kind === trick.kind && m.serial === trick.serial)
    || (m.kind === trick.partner && m.serial === trick.partnerSerial));
}

/** @param {*} s @param {number} now @param {boolean} visible */
function advanceSignature(s, now, visible) {
  if (!s.signature) return false;
  const trick = activeSignature(s, now);
  if (!trick) { delete s.signature; return true; }
  if (!trick.at || now < trick.at) return false;
  trick.at = 0;
  if (!visible) return false;
  const partner = s.list.find((/** @type {*} */ m) => m.kind === trick.partner);
  if (!partner || partner.serial !== trick.partnerSerial) return false;
  const reply = signatureReply(trick.kind, partner.kind);
  play(partner, reply, now);
  trick.partnerSerial = partner.serial;
  return true;
}

/** @param {*} s @param {number} now */
export function cheer(s, now) {
  if (!sceneFree(s)) return false;
  const m = s.list.find((/** @type {*} */ m) => sceneReady(s, m));
  if (!m) return false;
  play(m, "happy", now);
  return true;
}

// Stop a walking or hopping mascot in place when the pointer catches it.
export function stopForPress(s, m, now) {
  if (m.warp || m.on || (!m.walk && !m.hop)) return;
  stop(s, m, now);
  m.lift = 0;
  if (m.clip !== "idle") play(m, rest(s, m), now);
}

// A click. Woken, it sulks; else each poke within POKE_RESET of the last goes
// further: delight (or its own trick), a jiggle, a puzzled "?", a startled "!",
// and at the fifth it sulks and the count starts over.
export function poke(s, m, now, rand = Math.random, signature = false) {
  if (isPlain(m.kind)) {
    stop(s, m, now);
    m.slide = m.fall = false;
    if (m.asleep) { awake(m, now, rand); m.pokes = 0; return play(m, "sulk", now); }
    awake(m, now, rand);
    if (now - m.lastPoke > POKE_RESET) m.pokes = 0;
    m.pokes++;
    m.lastPoke = now;
    const clip = m.pokes === 1 ? (rand() < 0.5 ? "special" : "happy") : ["jiggle", "ask", "wow", "sulk"][m.pokes - 2];
    if (m.pokes >= 5) m.pokes = 0;
    return play(m, clip, now);
  }
  const group = groupOf(s, m);
  reactToPoke(s, m, now, rand, signature && group.length === 1);
  Personality.poked(m, now);
  // Echo the poke without incrementing anyone else's poke count.
  const echo = { ask: "ask", wow: "wow", sulk: "ask", jiggle: "jiggle" }[m.clip] ?? "happy";
  for (const other of group) if (other !== m) play(other, echo, now);
}

function reactToPoke(s, m, now, rand, signature) {
  const warping = Boolean(m.warp);
  stop(s, m, now);
  m.slide = m.fall = false;
  if (m.asleep) { awake(m, now, rand); m.pokes = 0; return play(m, "sulk", now); }
  awake(m, now, rand);
  if (now - m.lastPoke > POKE_RESET) m.pokes = 0;
  m.pokes++;
  m.lastPoke = now;
  if (m.pokes === 1 && signature && !warping && showSignature(s, m, now, true)) return;
  const clip = m.pokes === 1 ? (rand() < 0.5 ? "special" : "happy") : ["jiggle", "ask", "wow", "sulk"][m.pokes - 2];
  if (m.pokes >= 5) m.pokes = 0;
  play(m, clip, now);
}

// Held still: hearts, even from a nap.
export function pet(s, m, now, rand = Math.random) {
  if (isPlain(m.kind)) {
    stop(s, m, now);
    m.slide = m.fall = false;
    awake(m, now, rand);
    m.pokes = 0;
    return play(m, "pet", now);
  }
  for (const member of groupOf(s, m)) {
    stop(s, member, now);
    member.slide = member.fall = false;
    awake(member, now, rand);
    member.pokes = 0;
    play(member, "pet", now);
    Personality.petted(member, now);
  }
}

// Picked up: it steps off whoever it stood on and dangles from the pointer,
// whoever stands on it coming along; the one it left goes back to idling.
export function grab(s, m, now, rand = Math.random) {
  for (const o of s.list) stop(s, o, now);
  const h = holderOf(s, m);
  m.on = null;
  m.held = true;
  m.slide = m.fall = false;
  awake(m, now, rand);
  play(m, "dangle", now);
  if (h && (h.clip === "carry" || h.until)) play(h, rest(s, h), now);
  place(s);
}

// Following the pointer: `x` across, `lift` up from the ground, on the stage.
export function dragTo(s, m, x, lift) {
  const nx = clamp(x, lo(m), hi(s, m));
  if (nx > m.x + 0.5) m.face = "r"; else if (nx < m.x - 0.5) m.face = "l";
  m.x = nx;
  const above = towerFrom(s, m).slice(1).reduce((n, r) => n + height(s, r), 0);
  m.lift = clamp(lift, 0, Math.max(0, floorHeight(s) - frameH(m.kind) * mascotScale(s, m) - above));
  place(s);
}

// Let go. Over the top of a tower (its middle within the top one's body), it
// lands on that one's head (waking it); else it falls to the ground and any
// tower it landed on slides aside, startled if awake.
export function drop(s, m, now, rand = Math.random) {
  m.held = false;
  const dropLift = m.lift;
  const carried = towerFrom(s, m);
  const c = mid(m);
  const top = isPlain(m.kind) ? null
    : s.list.find((o) => !isPlain(o.kind) && !carried.includes(o) && !o.warp && !riderOf(s, o) && Math.abs(mid(o) - c) < box(o).w * 0.6);
  m.on = top ? top.kind : null;
  m.fall = true;
  m.dropLift = top ? 0 : dropLift;
  play(m, "land", now);
  if (top) {
    stop(s, top, now);
    if (top.asleep) awake(top, now, rand);
    if (!top.until) play(top, rest(s, top), now);
    place(s);
    return;
  }
  place(s);
  for (const o of s.list) if (o !== m) stop(s, o, now);
  for (const o of separate(s, m)) {
    o.slide = true;
    if (o !== m && !o.asleep && !o.held && !isPlain(o.kind)) play(o, "wow", now);
  }
}

// Moves towers apart, at least GAP between any two and all on the stage,
// keeping `fixed` (if any) where it is as far as the stage allows. Returns
// the towers' feet that moved; their riders go with them.
export function separate(s, fixed) {
  const items = grounded(s).map((m) => ({ m, l: m.x + box(m).x, w: box(m).w }))
    .sort((a, b) => a.l - b.l || (a.m === fixed ? -1 : b.m === fixed ? 1 : 0));
  if (!items.length) return [];
  const from = items.map((it) => it.l);
  const k = Math.max(0, items.findIndex((it) => it.m === fixed));
  for (let i = k + 1; i < items.length; i++) items[i].l = Math.max(items[i].l, items[i - 1].l + items[i - 1].w + GAP);
  for (let i = k - 1; i >= 0; i--) items[i].l = Math.min(items[i].l, items[i + 1].l - GAP - items[i].w);
  const n = items.length;
  for (let i = n - 1; i >= 0; i--) items[i].l = Math.min(items[i].l, (i === n - 1 ? s.width : items[i + 1].l - GAP) - items[i].w);
  for (let i = 0; i < n; i++) items[i].l = Math.max(items[i].l, i === 0 ? 0 : items[i - 1].l + items[i - 1].w + GAP);
  const moved = [];
  items.forEach((it, i) => {
    if (Math.abs(it.l - from[i]) < 0.5) return;
    it.m.x = it.l - box(it.m).x;
    moved.push(it.m);
  });
  place(s);
  return moved;
}

// ---- on their own ----

// The stretch it can stroll along, between its neighbours.
function range(s, m, now, skip = null) {
  const b = box(m), left = m.x + b.x;
  let min = 0, max = s.width - b.w;
  for (const o of grounded(s)) {
    if (o === m || skip?.has(o)) continue;
    const ol = o.x + box(o).x, cl = xAt(o, now) + box(o).x;
    for (const l of ol === cl ? [ol] : [ol, cl]) {
      if (l < left) min = Math.max(min, l + box(o).w + GAP);
      else max = Math.min(max, l - GAP - b.w);
    }
  }
  return [min, max];
}

const leashedBy = (s, m) => (isPlain(m.kind) ? null
  : s.list.find((o) => isPlain(o.kind) && Array.isArray(o.leash) && o.leash.includes(m.kind) && !o.held && !o.warp) ?? null);

// The next free mascots behind a strolling leader follow in lockstep, keeping
// their spacing so the leash stays taut.
function leadFollowers(s, leader, now, bounds = null, patrol = false) {
  leader.leash = null;
  if (!leader.walk) return false;
  const lb = box(leader);
  const dir = leader.x > leader.walk.from ? 1 : leader.x < leader.walk.from ? -1 : 0;
  if (!dir) return false;
  const step = dir > 0 ? leader.x - leader.walk.from : leader.walk.from - leader.x;
  const startLeft = xAt(leader, now) + lb.x;
  let tail = dir > 0 ? startLeft : startLeft + lb.w;
  const skip = new Set([leader]);
  const leftOf = (m) => xAt(m, now) + box(m).x;
  const edge = (m) => { const l = leftOf(m); return dir > 0 ? l + box(m).w : l; };
  const behind = (m) => dir > 0 ? leftOf(m) + box(m).w <= tail - GAP : leftOf(m) >= tail + GAP;
  const linked = [];
  for (let n = 0; n < 6; n++) {
    const near = s.list.filter((m) => m !== leader && !skip.has(m) && !m.held && !m.warp && !m.on && behind(m))
      .sort((a, b) => dir > 0 ? edge(b) - edge(a) : edge(a) - edge(b))[0];
    if (!near || isPlain(near.kind) || !idleFree(s, near)) break;
    const mb = box(near), left = leftOf(near), right = left + mb.w;
    const to = left + dir * step;
    if (bounds && (to < bounds[0] || to + mb.w > bounds[1] + lb.w)) break;
    const [min, max] = range(s, near, now, skip);
    if (to < min - 0.5 || to > max + 0.5) break;
    near.walk = { from: near.x, t0: now, ms: leader.walk.ms };
    near.face = dir > 0 ? "r" : "l";
    near.x = to - mb.x;
    play(near, "walk", now);
    if (patrol) { near.hop = "to"; near.patrolHop = false; near.hopAt = now + leader.walk.ms; delete near.hopSpan; }
    skip.add(near);
    linked.push(near.kind);
    tail = dir > 0 ? left : right;
  }
  leader.leash = linked.length ? linked : null;
  return linked.length > 0;
}

// Plain mascots roam on their own short cadence instead of the shared wander tick.
function plainStroll(s, m, now, rand, bounds = null) {
  const b = box(m), left = m.x + b.x;
  let [min, max] = range(s, m, now);
  if (bounds) { min = Math.max(min, bounds[0]); max = Math.min(max, bounds[1]); }
  if (!(max - min >= 8)) return false;
  const dir = m.face === "r" ? 1 : -1;
  let to = clamp(left + dir * between([56, 120], rand()), min, max);
  if (Math.abs(to - left) < 12) to = clamp(left - dir * between([56, 120], rand()), min, max);
  if (Math.abs(to - left) < 8) { m.face = m.face === "r" ? "l" : "r"; return false; }
  m.walk = { from: m.x, t0: now, ms: Math.max(180, Math.round(Math.abs(to - left) / traitsOf(m).stroll * 1000)) };
  m.face = to > left ? "r" : "l";
  m.x = to - b.x;
  play(m, "walk", now);
  leadFollowers(s, m, now, bounds);
  return true;
}

// Now and then one mascot standing alone strolls somewhere between its
// neighbours, or shows off its trick.
function wander(s, now, rand) {
  const free = s.list.filter((m) => !isPlain(m.kind) && alone(s, m) && !m.held && !m.asleep && !m.walk && m.clip === "idle" && !leashedBy(s, m));
  if (!free.length || s.width <= 0) return false;
  const m = free[Math.floor(rand() * free.length)];
  if (rand() < 0.3) { play(m, "special", now); return true; }
  const b = box(m), left = m.x + b.x;
  const [min, max] = range(s, m, now);
  const to = min + (Math.max(min, max) - min) * rand();
  if (Math.abs(to - left) < 8) { m.face = m.face === "r" ? "l" : "r"; play(m, "idle", now); return true; }
  m.walk = { from: m.x, t0: now, ms: Math.round((Math.abs(to - left) / SPEED) * 1000) };
  m.face = to > left ? "r" : "l";
  m.x = to - b.x;
  play(m, "walk", now);
  return true;
}


// ---- warp pipes (sidebar only) ----

// A click chooses the exit; otherwise a mascot takes a random route. A
// ground-level destination must be approached through the opposite entrance.
/** @param {*} m @param {*} port */
function portStandX(m, port) {
  if (port.horizontal === "r") return port.x - box(m).x - box(m).w;
  if (port.horizontal === "l") return port.x - box(m).x;
  return port.x - box(m).x - box(m).w / 2;
}

/** @param {*} s @param {number|null} target @param {number} now @param {() => number} [rand] @param {{ force?: boolean }} [opts] */
export function sendThroughPipe(s, target, now, rand = Math.random, opts = {}) {
  if (!s.warpPipes || s.width < PIPE_MIN_W || s.h < FIELD_H - 1) return false;
  const ports = stagePorts(s);
  if (target != null && !ports[target]) return false;
  const active = s.list.find((/** @type {*} */ m) => m.warp);
  if (active) {
    const warp = active.warp;
    if (target == null || warp.phase !== "stand" || warp.port === target) return false;
    warp.to = target;
    return warpPhase(active, "sink", now);
  }
  const force = Boolean(opts?.force);
  /** @type {*[]} */
  const candidates = s.list.filter((/** @type {*} */ m) =>
    !m.held && !m.asleep && !m.fall && alone(s, m)
    && (force || (!m.lift && (!m.hop || m.hop === "to"))));
  const entrants = candidates.flatMap((/** @type {*} */ m) => GROUND_PORTS.filter((p) => p !== target).map((port) => {
    const x = portStandX(m, ports[port]);
    return { m, port, x, distance: Math.abs(xAt(m, now) - x) };
  }));
  const entrance = entrants.sort((a, b) => a.distance - b.distance)[0];
  if (!entrance) return false;
  const { m, port, x, distance } = entrance;
  stop(s, m, now);
  m.lift = 0;
  const ms = Math.max(180, Math.round(distance / APPROACH * 1000));
  const exits = ports.map((_, i) => i).filter((i) => i !== port);
  m.warp = { phase: "approach", port, home: port, to: target ?? exits[Math.floor(rand() * exits.length)], at: now + ms };
  m.walk = { from: m.x, t0: now, ms };
  m.face = x < m.x ? "l" : "r";
  m.x = x;
  play(m, "walk", now);
  return true;
}

/** @param {*} s @param {string} toSpot @param {number} toPort @param {number} now @param {() => number} [rand] @param {{ force?: boolean, fromPort?: number }} [opts] */
export function sendToSpot(s, toSpot, toPort, now, rand = Math.random, opts = {}) {
  const sidebarOk = Boolean(s.warpPipes && s.width >= PIPE_MIN_W && s.h >= FIELD_H - 1);
  const paneOk = Boolean(s.panePipe && s.width >= PIPE_MIN_W);
  if (!sidebarOk && !paneOk) return false;
  if (!toSpot) return false;
  // Manual and automatic trips obey the same bounds on live windows.
  if (s.unified && (s.list.length <= MIN_RESIDENTS || s.fullSpots?.includes(toSpot))) return false;
  const active = s.list.find((/** @type {*} */ m) => m.warp);
  if (active) {
    if (opts?.force && active.warp.phase === "stand") {
      active.warp.toSpot = toSpot;
      active.warp.toPort = toPort;
      return warpPhase(active, "sink", now);
    }
    return false;
  }
  const ports = stagePorts(s);
  const entrancePort = opts.fromPort ?? (s.spot ? portalPort(s.spot, toSpot) : s.warpPipes ? SIDEBAR_PORTAL_PORT : PANE_PORTAL_PORT);
  const port = ports[entrancePort];
  if (!port) return false;
  const force = Boolean(opts?.force);
  const trick = activeSignature(s, now);
  /** @type {*[]} */
  const candidates = s.list.filter((/** @type {*} */ m) =>
    !m.held && !m.asleep && !m.fall && !m.warp && m.hop !== "wall" && alone(s, m)
    && (force || (!m.lift && !performingSignature(m, trick)
      && (!m.hop || (!s.garden && m.hop === "to")))));
  // Automatic trips should not keep picking the same resident by the pipe.
  if (!candidates.length) return false;
  const distanceToPipe = (/** @type {*} */ m) => Math.abs(xAt(m, now) - portStandX(m, port));
  const m = s.unified && !force ? candidates[Math.floor(rand() * candidates.length)]
    : candidates.reduce((best, next) => distanceToPipe(next) < distanceToPipe(best) ? next : best);
  const x = portStandX(m, port), distance = Math.abs(xAt(m, now) - x);
  stop(s, m, now);
  m.lift = 0;
  const ms = Math.max(180, Math.round(distance / APPROACH * 1000));
  m.warp = { phase: "approach", port: entrancePort, home: entrancePort, to: entrancePort, toSpot, toPort, at: now + ms };
  m.walk = { from: m.x, t0: now, ms };
  m.face = x < m.x ? "l" : "r";
  m.x = x;
  play(m, "walk", now);
  return true;
}

/** @param {*} s @param {*} transfer @param {number} now */
export function receiveFromPipe(s, transfer, now, rand = Math.random) {
  if (!transfer || !KINDS.includes(transfer.kind)) return false;
  if (s.list.some((/** @type {*} */ m) => m.kind === transfer.kind)) return false;
  const m = makeMascot(transfer.kind, now, rand);
  m.scale = Number.isFinite(transfer.scale) ? transfer.scale : 1;
  if (transfer.face === "l" || transfer.face === "r") m.face = transfer.face;
  m.pokes = Number.isFinite(transfer.pokes) ? transfer.pokes : 0;
  m.lastPoke = Number.isFinite(transfer.lastPoke) ? transfer.lastPoke : 0;
  if (transfer.social && typeof transfer.social === "object") m.social = transfer.social;
  m.serial = Number.isFinite(transfer.serial) ? transfer.serial : 0;
  const ports = stagePorts(s);
  if (ports.length > 0 && s.width >= PIPE_MIN_W) {
    const fallbackPort = s.warpPipes ? SIDEBAR_PORTAL_PORT : PANE_PORTAL_PORT;
    const portIndex = Number.isInteger(transfer.toPort) && ports[transfer.toPort]
      ? transfer.toPort
      : (ports[fallbackPort] ? fallbackPort : 0);
    const port = ports[portIndex];
    m.x = portStandX(m, port);
    m.lift = port.horizontal ? 0 : port.h - (port.hanging ? frameH(m.kind) * mascotScale(s, m) : 0);
    if (port.horizontal) m.face = port.horizontal === "r" ? "l" : "r";
    m.warp = { phase: "arrive", port: portIndex, home: portIndex, to: portIndex, at: now + WARP_MS.arrive };
    s.list.push(m);
  } else {
    m.x = Math.max(0, s.width / 2 - box(m).x - box(m).w / 2);
    m.lift = 0;
    m.warp = null;
    s.list.push(m);
    separate(s, m);
  }
  return true;
}

// One of the spots this stage can pipe to (the pane reaches both neighbours).
/** @param {*} s @param {() => number} rand */
function pickPeer(s, rand) {
  const links = s.peerSpots?.length ? s.peerSpots : (s.peerSpot ? [s.peerSpot] : []);
  const peers = s.fullSpots?.length ? links.filter((/** @type {string} */ p) => !s.fullSpots.includes(p)) : links;
  if (!peers.length) return null;
  return peers.length === 1 ? peers[0] : peers[Math.floor(rand() * peers.length)];
}

/** @param {*} s */
export function drainDepartures(s) {
  return (s.departures ?? []).splice(0);
}

/** @param {*} s @param {string[]} kinds @param {number} now */
export function reclaimMascots(s, kinds, now, rand = Math.random) {
  if (!Array.isArray(kinds) || !kinds.length) return false;
  const ports = stagePorts(s);
  const canPipe = ports.length > 0 && s.width >= PIPE_MIN_W;
  const toPort = s.warpPipes ? SIDEBAR_PORTAL_PORT : PANE_PORTAL_PORT;
  let added = false;
  for (const kind of kinds) {
    if (!KINDS.includes(kind) || s.list.some((/** @type {*} */ m) => m.kind === kind)) continue;
    if (canPipe && !s.list.some((/** @type {*} */ m) => m.warp)) {
      if (receiveFromPipe(s, { kind, toPort }, now, rand)) added = true;
    } else {
      const m = makeMascot(kind, now, rand);
      m.x = Math.max(0, s.width / 2 - box(m).x - box(m).w / 2);
      m.lift = 0;
      m.warp = null;
      s.list.push(m);
      separate(s, m);
      added = true;
    }
  }
  return added;
}

/** @param {*} m @param {keyof typeof WARP_MS} phase @param {number} now */
function warpPhase(m, phase, now) {
  m.warp.phase = phase;
  m.warp.at = now + WARP_MS[phase];
  return true;
}

/** @param {*} s @param {*} m @param {number} now */
function advanceWarp(s, m, now) {
  const w = m.warp;
  if (now < w.at) return false;
  const ports = stagePorts(s);
  switch (w.phase) {
    case "approach": {
      const port = ports[w.port];
      if (!port) { m.warp = null; m.lift = 0; return true; }
      if (port.horizontal) {
        m.lift = 0;
        m.face = port.horizontal;
        return warpPhase(m, "mouth", now);
      }
      m.lift = port.h;
      return warpPhase(m, "jump", now);
    }
    case "jump": return warpPhase(m, "mouth", now);
    case "mouth": return warpPhase(m, "sink", now);
    case "sink": {
      if (w.toSpot) {
        const idx = s.list.indexOf(m);
        if (idx >= 0) s.list.splice(idx, 1);
        if (!Array.isArray(s.departures)) s.departures = [];
        s.departures.push({
          id: `${m.kind}-${now}-${m.serial}`,
          kind: m.kind,
          fromSpot: s.spot ?? (s.warpPipes ? "agents" : "pane"),
          toSpot: w.toSpot,
          toPort: w.toPort ?? portalPort(w.toSpot, s.spot ?? (s.warpPipes ? "agents" : "pane")),
          at: now,
          scale: m.scale ?? 1,
          face: m.face,
          pokes: m.pokes ?? 0,
          lastPoke: m.lastPoke ?? 0,
          social: m.social,
          serial: (m.serial ?? 0) + 1,
        });
        m.warp = null;
        return true;
      }
      w.port = w.to;
      const port = ports[w.port];
      if (!port) { m.warp = null; m.lift = 0; return true; }
      m.x = portStandX(m, port);
      // A hanging pipe releases a mascot feet-first below its lip; horizontal slides out on the floor.
      m.lift = port.horizontal ? 0 : port.h - (port.hanging ? frameH(m.kind) * mascotScale(s, m) : 0);
      if (port.horizontal) m.face = port.horizontal === "r" ? "l" : "r";
      return warpPhase(m, "arrive", now);
    }
    case "arrive": return warpPhase(m, "emerge", now);
    case "emerge":
      if (!s.panePipe && !GROUND_PORTS.includes(w.port) && !ports[w.port]?.hanging) return warpPhase(m, "stand", now);
      m.lift = 0;
      return warpPhase(m, "land", now);
    case "stand":
      w.to = w.home;
      return warpPhase(m, "sink", now);
    case "land":
      m.warp = null;
      m.hopAt = now + 220;
      return true;
    default: return false;
  }
}

const patrolReady = (s, m) => !m.held && !m.asleep && !m.walk && !m.warp && m.clip === "idle" && alone(s, m);

/** Free horizontal runway ahead of `m` before the edge or another floor mascot. @param {*} s @param {*} m @param {number} dir @param {number} now */
function clearAhead(s, m, dir, now) {
  const from = mid(m), edge = dir > 0 ? hi(s, m) - m.x : m.x - lo(m);
  let clear = edge;
  for (const o of s.list) {
    if (o === m || o.on || o.held || o.warp) continue;
    const ox = xAt(o, now) + box(o).x + box(o).w / 2;
    const gap = (ox - from) * dir - (box(m).w + box(o).w) / 2 - GAP;
    if (gap > -8 && gap < clear) clear = Math.max(0, gap);
  }
  return clear;
}

/** @param {*} s @param {number} now @param {() => number} rand @param {boolean} visible */
function patrol(s, now, rand, visible) {
  let changed = false;
  for (const m of s.list) {
    if (m.held || m.warp || now < m.hopAt) continue;
    const tr = traitsOf(m);
    const hopHalf = tr.speed * HOP_MS / 1000;
    if (m.hop === "fall" || (m.hop === "to" && !m.patrolHop)) {
      m.hop = null;
      delete m.patrolHop;
      delete m.hopSpan;
      m.hopAt = now + between(tr.rest, rand());
    } else {
      const available = () => m.face === "r" ? hi(s, m) - m.x : m.x - lo(m);
      let distance = hopHalf, ms = HOP_MS;
      if (m.hop === "to") {
        distance = Math.min(hopHalf, available() / 2);
        m.hop = "rise";
        m.hopSpan = distance;
        m.lift = clamp(s.h - frameH(m.kind) * (m.scale ?? 1), 0, tr.lift);
      } else if (m.hop === "rise") {
        distance = Math.min(m.hopSpan ?? hopHalf, available());
        m.hop = "fall";
        m.lift = 0;
      } else {
        if (!visible || leashedBy(s, m) || !patrolReady(s, m)) continue;
        let dir = m.face === "r" ? 1 : -1;
        const avail = available();
        const oppAvail = dir > 0 ? m.x - lo(m) : hi(s, m) - m.x;
        if (avail < PATROL_TURN_MARGIN || (clearAhead(s, m, dir, now) < 28 && clearAhead(s, m, -dir, now) > 72 && oppAvail >= PATROL_TURN_MARGIN)) {
          dir = -dir;
          m.face = dir > 0 ? "r" : "l";
        }
        const room = available();
        const willHop = !isPlain(m.kind) && room >= hopHalf * 2 + 56 && rand() < tr.hopChance;
        const maxWalk = willHop ? Math.max(24, room - hopHalf * 2) : room;
        distance = Math.min(between(tr.stride, rand()), maxWalk);
        ms = Math.max(220, Math.round(distance / tr.speed * 1000));
        m.hop = "to";
        m.patrolHop = willHop;
      }
      m.hopAt = now + ms;
      m.walk = { from: m.x, t0: now, ms };
      m.x = clamp(m.x + (m.face === "r" ? distance : -distance), lo(m), hi(s, m));
      if (m.clip !== "walk") play(m, "walk", now);
      if (isPlain(m.kind)) leadFollowers(s, m, now, null, true);
    }
    changed = true;
  }
  return changed;
}

// Sidebar garden: scenery and hit targets share the same point coordinates.
const GARDEN_JUMP = 150;

// One sidebar per view. Keep just its last geometry, not rendered elements.
/** @param {number} w */
function gardenGeometry(w) {
  /** @param {number} from @param {number} to @param {number} h */
  const shelf = (from, to, h) => ({ from: w * from, to: w * to, h });
  const shelves = w < 180 ? [shelf(0.49, 0.69, 84)] : [
    shelf(0.46, 0.61, 42), shelf(0.62, 0.77, 86), shelf(0.78, 0.94, 132),
    shelf(0.54, 0.71, 178), shelf(0.10, 0.48, 224),
  ];
  return { width: w, shelves };
}
/** @type {ReturnType<typeof gardenGeometry> | undefined} */
let lastGarden;
/** @param {{width:number}} s */
export function gardenLayout(s) {
  if (lastGarden?.width !== s.width) lastGarden = gardenGeometry(s.width);
  return lastGarden;
}

/** @param {*} s @param {number} now */
export function openGarden(s, now) {
  s.garden = {
    turn: 0, next: now + 800, climbAt: now + (s.spot === "agents" ? 800 : 4000),
    strollAt: now + 1000, lastClimber: null,
  };
  for (const m of s.list) {
    if (m.hop) { stop(s, m, now); m.lift = 0; play(m, rest(s, m), now); }
  }
  place(s);
}

/** @param {*} s @param {*} m @param {number} now */
function gardenJump(s, m, now) {
  m.lift = GARDEN_JUMP;
  m.hop = "rise";
  m.hopAt = now + HOP_MS;
  play(m, "land", now);
}

// GPUI interpolates horizontal travel while the existing hop deadlines drive
// the two vertical halves. No per-frame position updates or separate timer.
/** @param {*} s @param {*} m @param {number} center @param {number} now @param {number} [duration] @param {number} [speed] */
function gardenWalk(s, m, center, now, duration = 0, speed = APPROACH) {
  const x = clamp(m.x + center - mid(m), lo(m), hi(s, m));
  const ms = duration || Math.max(180, Math.round(Math.abs(x - m.x) / speed * 1000));
  m.walk = { from: m.x, t0: now, ms };
  m.face = x < m.x ? "l" : "r";
  m.x = x;
  return ms;
}

/** @param {*} s @param {*} m @param {number} now */
function jumpStep(s, m, now) {
  const { shelves } = gardenLayout(s);
  m.stair += m.descending ? -1 : 1;
  const sh = shelves[m.stair]; // -1 is the ground below the first stair.
  const center = !sh ? s.width * 0.37 : m.stair === shelves.length - 1 ? sh.to - 14 : (sh.from + sh.to) / 2;
  gardenWalk(s, m, center, now, HOP_MS * 2);
  m.lift = Math.max(m.lift, sh?.h ?? 0) + 16;
  m.hop = "rise";
  m.hopAt = now + HOP_MS;
  play(m, "land", now);
}

/** @param {*} s @param {*} m @param {number} now @param {() => number} rand */
function advanceGardenHop(s, m, now, rand) {
  if (!m.hop || m.held || now < m.hopAt) return false;
  const g = s.garden;
  switch (m.hop) {
    case "to":
      if (m.gardenTarget === "stairs") jumpStep(s, m, now);
      else gardenJump(s, m, now);
      break;
    case "rise": {
      const { shelves } = gardenLayout(s);
      const center = mid(m);
      const landing = m.gardenTarget === "stairs" ? shelves[m.stair]
        : shelves.find((sh) => center >= sh.from && center <= sh.to && m.lift >= sh.h);
      m.lift = landing?.h ?? 0;
      m.hop = "fall";
      m.hopAt = now + HOP_MS;
      break;
    }
    case "stand":
      if (m.gardenTarget === "stairs") {
        const { shelves } = gardenLayout(s);
        if (m.descending || m.stair + 1 < shelves.length) jumpStep(s, m, now);
        else {
          m.hop = "stroll";
          m.hopAt = now + gardenWalk(s, m, shelves[m.stair].from + 14, now);
          play(m, "walk", now);
        }
        break;
      }
      m.hop = "fall";
      m.hopAt = now + HOP_MS;
      m.lift = 0;
      break;
    case "stroll":
      m.descending = true;
      if (s.spot === "agents" && s.list.length > 1) {
        // The 44pt strip above the list is drawn by office-agents. Keep the
        // visitor booked here, but let that view draw it until it returns.
        m.hop = "wall";
        m.hopAt = now + 4600;
        m.face = "r";
        break;
      }
      // No skyline visit: walk back to the stair end of the walkway.
      m.hop = "stand";
      m.hopAt = now + gardenWalk(s, m, gardenLayout(s).shelves[m.stair].to - 14, now);
      play(m, "walk", now);
      break;
    case "wall":
      // Mount above the top landing before setting the transition target.
      m.x = clamp(m.x + s.width * 0.82 - mid(m), lo(m), hi(s, m));
      m.lift = floorHeight(s) - frameH(m.kind) * mascotScale(s, m);
      m.hop = "return";
      m.hopAt = now + 50;
      break;
    case "return": {
      const top = gardenLayout(s).shelves[m.stair];
      gardenWalk(s, m, top.to - 14, now, HOP_MS);
      m.lift = top.h;
      m.hop = "fall";
      m.hopAt = now + HOP_MS;
      play(m, "land", now);
      break;
    }
    case "fall":
      m.hop = m.lift ? "stand" : null;
      m.hopAt = now + (m.gardenTarget === "stairs" ? 200 : s.unified ? between([1400, 2400], rand()) : 850);
      if (!m.hop) {
        if (m.descending) g.climbAt = now + between([4000, 7500], rand());
        delete m.gardenTarget;
        delete m.stair;
        delete m.descending;
        delete m.chained;
      }
      break;
  }
  return true;
}

// Use existing hop/clip deadlines. A floor walker does not own the stairs
// and never needs a per-frame timer or a second animation window.
/** @param {*} s @param {number} now @param {() => number} rand */
function strollGarden(s, now, rand) {
  const g = s.garden;
  if (!s.unified || s.quiet || now < g.strollAt || s.width < PIPE_MIN_W) return false;
  g.strollAt = now + between([1300, 2500], rand());
  const free = s.list.filter((/** @type {*} */ m) => !isPlain(m.kind) && idleFree(s, m) && !leashedBy(s, m));
  if (!free.length) return false;
  const m = free[Math.floor(rand() * free.length)];
  const minX = s.width * 0.14, maxX = s.width * 0.86, here = mid(m);
  let dir = m.face === "r" ? 1 : -1;
  const avail = dir > 0 ? maxX - here : here - minX;
  if (avail < 44 || (clearAhead(s, m, dir, now) < 24 && clearAhead(s, m, -dir, now) > 56)) dir = -dir;
  const target = clamp(here + dir * between([48, 108], rand()), minX, maxX);
  if (Math.abs(target - here) < 12) return false;
  gardenWalk(s, m, target, now, 0, traitsOf(m).stroll);
  play(m, "walk", now);
  return true;
}

/** @param {*} s @param {number} now @param {() => number} rand @param {boolean} visible */
function tickGarden(s, now, rand, visible) {
  const g = s.garden;
  let changed = false;
  for (const m of [...s.list]) {
    if (m.warp) { if (advanceWarp(s, m, now)) changed = true; }
    else if (m.gardenTarget === "stairs" && (!visible || s.quiet)) {
      stop(s, m, now);
      changed = true;
    } else if (advanceGardenHop(s, m, now, rand)) changed = true;
  }
  if (visible) {
    for (const m of s.list) {
      if (!isPlain(m.kind) || !idleFree(s, m) || now < (m.strollAt ?? 0)) continue;
      if (plainStroll(s, m, now, rand, [s.width * 0.12, s.width * 0.86 - box(m).w])) changed = true;
      m.strollAt = (m.walk ? m.walk.t0 + m.walk.ms : now) + between([800, 1900], rand());
    }
  }
  if (!s.list.length) return changed;
  if (visible && now >= s.warpAt) {
    s.warpAt = now + (s.unified ? travelDelay(rand) : CROSS_WARP_AGAIN);
    const to = pickPeer(s, rand);
    if (to && s.list.length > 1 && sendToSpot(s, to, portalPort(to, "agents"), now, rand)) changed = true;
  }
  if (!gardenBusy(s) && now >= g.next) {
    g.next = now + (s.unified ? between([2400, 4200], rand()) : 1600);
    if (visible && s.width >= PIPE_MIN_W) {
      const trick = activeSignature(s, now);
      const eligible = s.list.filter((/** @type {*} */ m) => !isPlain(m.kind)
        && !m.hop && !m.warp && !m.held && !m.fall && !m.asleep && !m.walk && alone(s, m) && !performingSignature(m, trick) && !leashedBy(s, m));
      if (eligible.length) {
        const { shelves } = gardenLayout(s);
        const climbing = s.list.some((/** @type {*} */ m) => m.gardenTarget === "stairs");
        const climb = !climbing && !s.quiet && now >= g.climbAt && shelves.length > 1 && floorHeight(s) >= FIELD_H - GROUND_DEPTH - 1;
        const pool = climb && eligible.length > 1 ? eligible.filter((/** @type {*} */ m) => m.kind !== g.lastClimber) : eligible;
        const m = pool[s.unified ? Math.floor(rand() * pool.length) : g.turn % pool.length];
        g.turn++;
        let target;
        if (climb) {
          g.lastClimber = m.kind;
          g.climbAt = now + between([10_000, 16_000], rand());
          m.gardenTarget = "stairs";
          m.stair = -1;
          target = s.width * 0.37;
        } else {
          m.gardenTarget = "shelf";
          const candidates = shelves.length === 1 ? shelves : shelves.filter((sh) => sh.h <= GARDEN_JUMP);
          const open = candidates.filter((sh) => !s.list.some((o) => Math.abs(o.lift - sh.h) < 1));
          const sh = (open.length ? open : candidates)[g.turn % (open.length || candidates.length)];
          target = (sh.from + sh.to) / 2;
        }
        m.hop = "to";
        m.hopAt = now + gardenWalk(s, m, target, now, 0, s.unified ? traitsOf(m).speed : APPROACH);
        play(m, "walk", now);
        changed = true;
      }
    }
  }
  if (visible && strollGarden(s, now, rand)) changed = true;
  return changed;
}

// What is due by `now`: clips and strolls ending, naps starting and ending
// (only for one standing alone: a tower stays awake), a stroll. `visible`:
// the window shows, else nobody sets off. True if anything changed.
export function tick(s, now, rand = Math.random, visible = true) {
  let changed = advanceSignature(s, now, visible);
  for (const m of s.list) {
    if (m.held) continue;
    if (m.hop && now >= m.hopAt) m.hopFrom = m.lift;
    if (m.walk && now >= m.walk.t0 + m.walk.ms) {
      m.walk = null;
      const keepWalk = s.patrol && !m.warp
        && ((m.hop === "to" && m.patrolHop) || m.hop === "rise");
      if (!keepWalk) play(m, rest(s, m), now);
      changed = true;
    }
    if (m.until && now >= m.until) {
      play(m, rest(s, m), now);
      m.slide = m.fall = false;
      changed = true;
    }
    if (visible && !s.bounce && !s.patrol && !m.asleep && !m.walk && m.clip === "idle" && alone(s, m) && now >= m.napAt && !leashedBy(s, m)) {
      if (isPlain(m.kind)) m.leash = null;
      m.asleep = true; m.wakeAt = now + between(NAP, rand()); play(m, "sleep", now); changed = true;
    } else if (m.asleep && m.clip === "sleep" && now >= m.wakeAt) {
      awake(m, now, rand); play(m, "land", now); changed = true;
    }
  }
  if (visible && !s.patrol && !s.garden && !s.bounce) {
    for (const m of s.list) {
      if (!isPlain(m.kind) || !idleFree(s, m) || now < (m.strollAt ?? 0)) continue;
      if (plainStroll(s, m, now, rand)) changed = true;
      m.strollAt = (m.walk ? m.walk.t0 + m.walk.ms : now) + between([1000, 2400], rand());
    }
  }
  if (s.patrol) {
    for (const m of [...s.list]) {
      if (m.warp && advanceWarp(s, m, now)) changed = true;
    }
    if (visible && s.panePipe && s.peerSpot && now >= s.crossWarpAt) {
      const fillPanel = s.fillPanel && s.peerSpots?.includes("panel") && s.list.length >= 2;
      const toSpot = fillPanel ? "panel" : pickPeer(s, rand);
      const sent = toSpot && (s.list.length >= 2 || (s.list.length === 1 && rand() < 0.35))
        && sendToSpot(s, toSpot, portalPort(toSpot, s.spot ?? "pane"), now, rand);
      s.crossWarpAt = now + (fillPanel ? 3600 : s.unified ? travelDelay(rand) : CROSS_WARP_AGAIN);
      if (sent) changed = true;
    }
    return patrol(s, now, rand, visible) || changed;
  }
  if (s.garden) return tickGarden(s, now, rand, visible) || changed;
  if (s.bounce) {
    /** @param {number} f */
    const xOf = (f) => s.width * f;
    const lift = (m) => Math.min(SHELVES[m.hopShelf].h, Math.max(0, floorHeight(s) - frameH(m.kind) * mascotScale(s, m)));
    for (const m of [...s.list]) {
      if (m.asleep && !m.held) { awake(m, now, rand); play(m, "land", now); changed = true; }
      // A press or a drop owns `lift`: the bounce is over.
      if (m.hop && (m.held || m.fall)) m.hop = null;
      if (m.warp) { if (advanceWarp(s, m, now)) changed = true; continue; }
      if (m.hop === "to" && now >= m.hopAt) {
        m.hop = "rise";
        m.lift = lift(m);
        m.hopAt = now + HOP_MS;
        changed = true;
      } else if (m.hop === "rise" && now >= m.hopAt) {
        m.hop = "stand";
        m.lift = lift(m);
        m.hopAt = now + between(HOP_STAND, rand());
        play(m, "happy", now);
        changed = true;
      } else if (m.hop === "stand" && now >= m.hopAt) {
        m.hop = "fall";
        m.lift = 0;
        m.hopAt = now + HOP_MS;
        changed = true;
      } else if (m.hop === "fall" && now >= m.hopAt) {
        m.hop = null;
        m.hopAt = now + between(HOP_REST, rand());
        changed = true;
      }
    }
    if (visible) {
      if (s.warpPipes && s.peerSpot && now >= s.crossWarpAt) {
        s.crossWarpAt = now + CROSS_WARP_AGAIN;
        const toSpot = pickPeer(s, rand);
        if (toSpot && (s.list.length >= 2 || (s.list.length === 1 && rand() < 0.35))
          && sendToSpot(s, toSpot, portalPort(toSpot, s.spot ?? "agents"), now, rand)) changed = true;
      }
      if (s.warpPipes && now >= s.warpAt) {
        s.warpAt = now + WARP_AGAIN;
        if (sendThroughPipe(s, null, now, rand)) changed = true;
      }
      for (const m of s.list) {
        if (isPlain(m.kind) || m.held || m.hop || m.warp || m.asleep || m.clip !== "idle" || !alone(s, m) || now < m.hopAt) continue;
        const b = box(m), sc = mascotScale(s, m);
        const fits = SHELVES.flatMap((sh, k) => (sh.h + frameH(m.kind) * sc <= floorHeight(s) ? [k] : []));
        const k = fits.length ? fits[Math.min(fits.length - 1, Math.floor(rand() * fits.length))] : 0;
        const sh = SHELVES[k], span = sh.to - sh.from;
        m.hopShelf = k;
        const to = xOf((sh.from + sh.to) / 2 + (rand() - 0.5) * 0.4 * span);
        const x = clamp(to - b.x - b.w / 2, lo(m), hi(s, m));
        m.hop = "to";
        m.hopAt = now + Math.max(220, Math.round((Math.abs(x - m.x) / APPROACH) * 1000));
        m.walk = { from: m.x, t0: now, ms: m.hopAt - now };
        m.face = x > m.x ? "r" : "l";
        m.x = x;
        play(m, "walk", now);
        changed = true;
      }
    }
  } else if (now >= s.wanderAt) {
    s.wanderAt = now + between(WANDER, rand());
    if (visible && wander(s, now, rand)) changed = true;
  }
  return changed;
}

/** @param {*} s */
const gardenBusy = (s) => s.list.some((/** @type {*} */ m) => m.hop || m.warp);

/** @param {*} s @param {number} at @param {boolean} visible @param {number} now */
function nextGardenAt(s, at, visible, now) {
  const g = s.garden;
  if (visible) {
    at = Math.min(at, s.warpAt);
    if (!gardenBusy(s)) at = Math.min(at, g.next);
    if (s.unified && !s.quiet && s.width >= PIPE_MIN_W && Number.isFinite(g.strollAt)) at = Math.min(at, g.strollAt);
  }
  for (const m of s.list) {
    if (m.warp) at = Math.min(at, m.warp.at);
    if (!m.held && m.hop) at = Math.min(at, m.hopAt);
    if (visible && isPlain(m.kind) && !m.held && !m.asleep && !m.walk && m.clip === "idle" && alone(s, m)) at = Math.min(at, m.strollAt ?? now);
  }
  return at;
}

// Hidden stages finish in-flight actions without scheduling ambient starts.
export function nextAt(s, now = Date.now(), visible = true) {
  if (!s.list.length) return Infinity;
  let at = Infinity;
  if (s.lineup && Number.isFinite(s.pullAt)) at = Math.min(at, s.pullAt);
  if (visible && !s.bounce) at = s.wanderAt;
  if (s.signature) at = Math.min(at, s.signature.until, s.signature.at || Infinity);
  if (visible && !s.garden && s.peerSpot && (s.warpPipes || s.panePipe) && Number.isFinite(s.crossWarpAt)) {
    at = Math.min(at, s.crossWarpAt);
  }
  for (const m of s.list) {
    if (m.held) continue;
    if (m.walk) at = Math.min(at, m.walk.t0 + m.walk.ms);
    if (m.until) at = Math.min(at, m.until);
    else if (m.asleep && m.clip === "sleep") at = Math.min(at, m.wakeAt);
    else if (visible && !s.bounce && !s.patrol && !m.asleep && !m.walk && m.clip === "idle" && alone(s, m) && !leashedBy(s, m)) at = Math.min(at, Math.max(m.napAt, now));
    if (visible && !s.patrol && !s.bounce && !s.garden && isPlain(m.kind) && !m.walk && !m.asleep && m.clip === "idle" && alone(s, m)) at = Math.min(at, m.strollAt ?? now);
    if (s.panePipe && m.warp) at = Math.min(at, m.warp.at);
    if (s.patrol && !m.warp && !leashedBy(s, m) && (m.hop || (visible && patrolReady(s, m)))) at = Math.min(at, m.hopAt);
  }
  if (s.garden) return nextGardenAt(s, at, visible, now);
  if (s.bounce) {
    if (visible && s.warpPipes) at = Math.min(at, s.warpAt);
    for (const m of s.list) {
      if (m.warp) { at = Math.min(at, m.warp.at); continue; }
      if (isPlain(m.kind) || m.held || m.asleep
          || (!m.hop && !(visible && m.clip === "idle" && alone(s, m)))) continue;
      at = Math.min(at, m.hopAt);
    }
  }
  return at;
}

// Every one standing alone to sleep now, or everyone awake (the mod's nap / wake commands).
export function napAll(s, now, rand = Math.random) {
  for (const m of s.list) if (!m.held && !m.asleep && alone(s, m)) {
    stop(s, m, now);
    if (isPlain(m.kind)) m.leash = null;
    m.asleep = true; m.wakeAt = now + between(NAP, rand()); play(m, "sleep", now);
  }
}
export function wakeAll(s, now, rand = Math.random) {
  for (const m of s.list) if (m.asleep) { awake(m, now, rand); play(m, "land", now); }
}

// All four in one tower where the first stands (the mod's tower command).
export function towerAll(s, now, rand = Math.random) {
  const stack = s.list.filter((m) => !isPlain(m.kind));
  if (!stack.length) return;
  const [base, ...up] = stack;
  for (const m of s.list) { stop(s, m, now); m.on = null; m.held = false; if (!isPlain(m.kind)) awake(m, now, rand); }
  up.forEach((m, i) => { m.on = (i ? up[i - 1] : base).kind; });
  for (const m of s.list) play(m, rest(s, m), now);
  separate(s, base);
}
