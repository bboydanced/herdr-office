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
import { aimSpell, isBossSpell, pickSpell, SPELL_NAMES, SPELLS } from "./spells.js";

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
  crab:     { speed: 78, stroll: 62, stride: [95, 175],  hopChance: 0.18, lift: 16, rest: [850, 1950],  spells: ["grab", "arc"] },
  cat:      { speed: 82, stroll: 64, stride: [115, 210], hopChance: 0.24, lift: 20, rest: [900, 2100],  spells: ["kiss", "polymorph"] },
  dragon:   { speed: 70, stroll: 56, stride: [130, 230], hopChance: 0.12, lift: 16, rest: [1200, 2600], spells: ["spark", "arcane-missiles"] },
  whale:    { speed: 56, stroll: 46, stride: [140, 240], hopChance: 0.08, lift: 14, rest: [1600, 3200], spells: ["wave", "ice-lance-throw"] },
  llama:    { speed: 68, stroll: 54, stride: [110, 200], hopChance: 0.20, lift: 18, rest: [1100, 2400], spells: ["portal", "polymorph"] },
  minimax:  { speed: 72, stroll: 58, stride: [110, 200], hopChance: 0.22, lift: 19, rest: [1000, 2300], spells: ["unleash", "chain-lightning"] },
  muse:     { speed: 58, stroll: 48, stride: [130, 220], hopChance: 0.10, lift: 15, rest: [1500, 3000], spells: ["kiss", "lantern"] },
  kiro:     { speed: 66, stroll: 52, stride: [135, 240], hopChance: 0.10, lift: 16, rest: [1300, 2700], spells: ["lantern", "portal"] },
  openclaw: { speed: 76, stroll: 60, stride: [95, 175],  hopChance: 0.18, lift: 16, rest: [900, 2050],  spells: ["grab", "chain-lightning"] },
  copilot:  { speed: 80, stroll: 62, stride: [115, 210], hopChance: 0.22, lift: 19, rest: [950, 2200],  spells: ["arc", "arcane-missiles"] },
  aichan:   { speed: 64, stroll: 44, stride: [120, 200], hopChance: 0, lift: 0, rest: [350, 900], spells: [] },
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
const SPELL_AFFINITY = 0.45;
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
const PLAY_PAUSE = /** @type {[number, number]} */ ([4000, 8000]);
const PLAY_RETRY = 750;
const RECOIL = 16;
export const BOSS_MOVES = /** @type {const} */ (["dash", "shield", "stun", "volley"]);
const VOLLEY_SHOTS = 4;
export const CAST_READY = 140;                // paint the cast at the hand before it flies
const HIT_SETTLE = 300;                       // the target's reaction before the next shot
const GUARD_DASH = 270;
const BOSS_PAUSE = /** @type {[number, number]} */ ([5000, 8500]);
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
export const PROP = 14;                       // a flower or a mushroom
export const MINI = 22;                       // a little agent, bigger so it reads crisply
export const ITEM_FALL = 300;                 // a knocked flower or mushroom drops this long
const ITEM_BACK = [6_000, 14_000];            // until it is back on its shelf
const MINI_BACK = [8_000, 18_000];            // until a eaten little agent is back
const REACH = 22;                             // what a landing covers either side of it
export const GROW = 0.25;                     // a mushroom eaten makes a mascot this much bigger
export const BIG = 1.5;                       // and no bigger
export const MUSHROOM_MS = 20_000;            // mushroom growth and its unused charm wear off together
const SPELL_RANGE = 340;
const MIN_FLIGHT_GAP = 140;
const CHARM_READY = 140;
export const CHARM_FLIGHT = 730;
const CHARM_POP = 480;
export const FROG_MS = 920;
export const SURF_MS = 560;
const GATE_TRAVEL = 870;
export const GRAB_FLIGHT = 690;
export const GRAB_PULL = 530;
const GRAB_RANGE = 280;
export const SPARK_AIM_MS = 540;
export const SPARK_BEAM_MS = 590;
export const SPARK_FADE_MS = 300;
export const ARC_WINDUP_MS = 220;
export const ARC_FADE_MS = 320;
export const UNLEASH_GATHER_MS = 350;
export const UNLEASH_STEP_MS = 105;
export const UNLEASH_FLIGHT_MS = 590;
export const UNLEASH_FADE_MS = 320;
export const LANTERN_FLIGHT = 930;
export const LANTERN_PULL = 660;
const LANTERN_WAIT = 950;
export const MUSHROOM_SPELLS = /** @type {const} */ (["wave", "portal", "kiss", "unleash", "spark", "lantern", "polymorph", "grab", "arc", ...SPELL_NAMES]);
const SPELL_POP_COLOR = /** @type {const} */ ({
  wave: "#50dbff",
  portal: "#ffc64b",
  kiss: "#ff9bdb",
  unleash: "#c25eff",
  polymorph: "#c6a0ff",
  spark: "#fff090",
  grab: "#ffbe3b",
  arc: "#ffd447",
  lantern: "#72ffb9",
});
export const CHARGE_SHOW_MS = 1500;
const CHARGE_COOLDOWN_MS = 18_000;
const CHARM_MEET = 96;
export const POP_MS = 650;                    // sparkle pop-up duration on mushroom/bug eat
// The Mario bits: a pipe on the floor that grows mushrooms, and stone blocks
// over the strip that a head-butt opens, dropping a mushroom it held.
export const PIPE = { f: 0.07, h: 18, w: 16 };
/** @param {*} s */
export const mushroomPipe = (s) => s.warpPipes ? portsAt(s.width)[0] : { x: s.width * PIPE.f, h: PIPE.h };
/** @param {*} s */
export const floorHeight = (s) => Math.max(0, s.h - (s.warpPipes ? GROUND_DEPTH : 0));
export const STAGE_SCALE = 0.92;
/** @param {{warpPipes?: boolean, panePipe?: boolean, combat?: boolean}} s @param {{scale?: number}} m */
export const mascotScale = (s, m) => (s?.warpPipes || s?.panePipe || s?.combat ? STAGE_SCALE : 1) * (m.scale ?? 1);
export const BLOCKS = [
  { f: 0.34, h: 58 },
  { f: 0.62, h: 62 },
  { f: 0.92, h: 56 },
];
const BLOCK_CHANCE = 0.4;                     // a free one, not a shelf, is the next trip
const BLOCK_BACK = [7_000, 13_000];           // a used block before it holds another mushroom
const PIPE_BACK = [6_000, 12_000];            // a pipe before its next mushroom
const WARP_AGAIN = 6500;
export const CROSS_WARP_AGAIN = 14_000;
export const MIN_RESIDENTS = 2, MAX_RESIDENTS = 6;
/** @param {() => number} rand */
export const travelDelay = (rand) => 4500 + Math.round(rand() * 4500);
const ITEMS = [                              // flowers a landing knocks off, `f` across the width
  { kind: "flower", f: 0.25, shelf: 1 },
  { kind: "flower", f: 0.80, shelf: 3 },
];
const MINIS = [                              // little agents the big ones eat
  { kind: "bug-slime", f: 0.16, shelf: 0 },
  { kind: "bug-eyeball", f: 0.365, shelf: 1 },
  { kind: "bug-ghost", f: 0.57, shelf: 2 },
  { kind: "bug-bat", f: 0.78, shelf: 3 },
  { kind: "bug-ghost", f: 0.95, shelf: 4 },
];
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
    walk: null, slide: false, fall: false, held: false, hop: null, hopAt: 0, scale: 1, bigUntil: 0,
    charmReady: false, charmShowUntil: 0, nextMushroomCharge: 0, mushroomSpell: "kiss",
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
    items: ITEMS.map((it) => ({ ...it, knocked: 0, eaten: 0, back: 0 })),
    minis: MINIS.map((mn) => ({ ...mn, eaten: 0, back: 0 })),
    blocks: BLOCKS.map((b) => ({ ...b, open: 0, back: 0 })),
    pipe: { back: now + between(PIPE_BACK, rand()) },
    warpAt: now + WARP_AGAIN,
    crossWarpAt: now + CROSS_WARP_AGAIN,
    departures: [],
    encounters: [],
    encounterSeq: 0,
    pops: [],
    popSeq: 0,
    ground: [],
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
  const { night, towerKey, towerAurora, ...snapshot } = saved;
  const s = { ...snapshot, list: list.map(({ gardenBed, ...m }) => ({
    ...m, ...(gardenBed ? { asleep: false, lift: 0 } : {}), slide: false, fall: false,
  })) };
  // A stage saved before the shelves existed has no flowers, mushrooms or little
  // agents yet; the first version's loose items are not these either.
  const props = (list) => Array.isArray(list) && list.every((p) => p?.kind && Number.isInteger(p.shelf) && Number.isFinite(p.f));
  if (!props(s.items)) s.items = ITEMS.map((it) => ({ ...it, knocked: 0, eaten: 0, back: 0 }));
  if (!props(s.minis)) s.minis = MINIS.map((mn) => ({ ...mn, eaten: 0, back: 0 }));
  // The pipe and the blocks came later; a stage without them starts fresh.
  if (!Array.isArray(s.ground)) s.ground = [];
  if (!s.pipe || !Number.isFinite(s.pipe.back)) s.pipe = { back: now + between(PIPE_BACK, rand()) };
  if (!Number.isFinite(s.warpAt)) s.warpAt = now + WARP_AGAIN;
  if (!Number.isFinite(s.crossWarpAt)) s.crossWarpAt = now + CROSS_WARP_AGAIN;
  s.departures = [];
  s.pops = [];
  delete s.signature;
  delete s.charm;
  delete s.fieldMushroom;
  if (!Number.isFinite(s.popSeq)) s.popSeq = 0;
  const blocks = Array.isArray(s.blocks) && s.blocks.length === BLOCKS.length
    && s.blocks.every((b) => Number.isFinite(b.f) && Number.isFinite(b.h) && Number.isFinite(b.back));
  if (!blocks) s.blocks = BLOCKS.map((b) => ({ ...b, open: 0, back: 0 }));
  const rawEncounters = Array.isArray(s.encounters) ? s.encounters : (s.encounter ? [s.encounter] : []);
  s.encounters = rawEncounters.filter((e) => e && s.list.some((m) => m.kind === e.chaser) && s.list.some((m) => m.kind === e.runner)
    && (!e.air?.shot || (isBossSpell(e.air.shot.skill) && e.air.shot.from && e.air.shot.target && Number.isFinite(e.air.shot.flight))));
  s.encounter = s.encounters[0] ?? null;
  // An older saved Volley has baked-frame coordinates, not a flight path.
  if (!s.encounter && rawEncounters.length) s.encounterAt = s.nextEncounterAt = now + PLAY_RETRY;
  if (!Number.isFinite(s.encounterSeq)) s.encounterSeq = s.encounters.length;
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
      m.on = null; m.asleep = false; m.hop = null; m.lift = 0; m.scale = 1; m.bigUntil = 0; m.charmReady = false; m.bossMove = null; m.leash = null;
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
  delete s.charm; // its native flight uses the old stage coordinates
  s.list.forEach((m) => { stop(s, m, now); m.slide = m.fall = false; });
  if (was < room(s) || width < room(s)) { spread(s); return true; }
  for (const m of grounded(s)) m.x = clamp((mid(m) * width) / was - box(m).x - box(m).w / 2, lo(m), hi(s, m));
  separate(s, null);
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
  const enc = encounterOf(s, m);
  if (enc) finishEncounter(s, now, Math.random, enc);
  if ((canCombat(s) || s.garden) && m.hop) m.lift = 0;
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
const sceneFree = (s) => s.width > 0 && s.h > 0 && !s.signature && !s.charm
  && !s.encounter && !s.encounters?.length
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
export function pointerTarget(s, x, y, now, previous = null, offset = null) {
  if (!s.width || !s.h || s.signature || s.charm || s.list.some(m => m.held)) return null;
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
    if (!inside && (sleeping || moving || shift != null || s.encounter || s.encounters?.length)) continue;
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

/** Direct interaction takes the strip from a decorative scene. */
export function interruptScene(s, now, combat = true) {
  const fight = combat && Boolean(s.encounter || s.encounters?.length);
  if (fight) finishEncounter(s, now);
  const trick = s.signature;
  for (const m of s.list) if (performingSignature(m, trick)) play(m, rest(s, m), now);
  const interrupted = fight || Boolean(trick || s.charm);
  delete s.signature;
  delete s.charm;
  return interrupted;
}

/** @param {*} s @param {*} actor */
function signaturePartner(s, actor, range = 72, far = false) {
  let partner = null, best = far ? 0 : range;
  for (const m of s.list) {
    if (m === actor || !sceneReady(s, m) || encounterOf(s, m)) continue;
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
  if (!sceneFree(s) || spellPair(s, now).length) return null;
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
  if (!partner || partner.serial !== trick.partnerSerial || encounterOf(s, partner)) return false;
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

// One mushroom gives one charge. Recharging never stacks shots.
/** @param {*} m @param {number} now */
export const charmReady = (m, now) => m.charmReady === true && now < m.bigUntil;

/** @param {{mushroomSpell?: string}} m */
export function mushroomSpellOf(m) {
  const spell = m.mushroomSpell;
  return MUSHROOM_SPELLS.find((name) => name === spell) ?? "kiss";
}

/** @param {typeof MUSHROOM_SPELLS[number]} spell */
const charmRange = (spell) => spell === "grab" ? GRAB_RANGE
  : spell === "wave" || spell === "portal" ? CHARM_MEET : SPELL_RANGE;

/** @param {*} s @param {*} m @param {number} now */
export function frogForm(s, m, now) {
  const shot = s.charm;
  return shot?.spell === "polymorph" && shot.phase === "hit" && shot.transformed
    && shot.target === m.kind && shot.serial === m.serial && now < shot.at && !m.held && !m.warp;
}

/** @param {*} s @param {*} m @param {number} now */
export function surfing(s, m, now) {
  const surf = s.charm?.riders?.[m.kind];
  return Boolean(surf && surf.serial === m.serial && now < surf.until && !m.held && !m.warp);
}

/** @param {*} s @param {*} m */
export function gateTravel(s, m) {
  const shot = s.charm;
  return shot?.spell === "portal" && shot.phase === "flight" && shot.casterRef === m;
}

/** @param {*} s @param {*} m */
const charmFree = (s, m) => !isPlain(m.kind) && !m.asleep && !m.held && !m.warp && !m.walk && !m.hop && !m.lift
  && !m.slide && !m.fall && alone(s, m) && !encounterOf(s, m);

/** @param {*} s @param {*} m @param {number} now @param {boolean} [asked] */
export function castCharm(s, m, now, asked = false) {
  if (isPlain(m.kind) || s.lolOff || s.charm || !charmReady(m, now) || now < (m.charmShowUntil ?? 0) || !charmFree(s, m) || s.width < 32) return false;
  if (!asked && m.clip !== "idle" && m.clip !== "happy") return false;
  const spell = mushroomSpellOf(m);
  if (spell === "wave") return castWave(s, m, now);
  if (spell === "portal") return castGate(s, m, now);
  if (spell === "lantern") return castLantern(s, m, now);
  if (spell === "spark") return castSpark(s, m, now, asked);
  if (spell === "grab") return castGrab(s, m, now, asked);
  if (spell === "arc") return castArc(s, m, now, asked);
  if (spell === "unleash") return castUnleash(s, m, now, asked);
  const target = signaturePartner(s, m, SPELL_RANGE, true);
  if (!asked && !target) return false;
  castAimedCharm(s, m, target, spell, now);
  return true;
}

/** @param {*} s @param {*} m @param {*} target @param {typeof MUSHROOM_SPELLS[number]} spell @param {number} now @param {boolean} [reply] */
function castAimedCharm(s, m, target, spell, now, reply = false) {
  const x = mid(m), y = Math.max(14, floorHeight(s) - 22 * mascotScale(s, m));
  const toward = target ? mid(target) > x : x < s.width / 2;
  m.face = toward ? "r" : "l";
  const fromX = clamp(x + (toward ? 9 : -9), 12, s.width - 12);
  const toX = target ? mid(target) : clamp(x + (toward ? SPELL_RANGE : -SPELL_RANGE), 12, s.width - 12);
  if (target) { target.face = toward ? "l" : "r"; play(target, "ask", now); }
  const aimed = isBossSpell(spell) ? aimSpell(spell, { x: fromX, y },
    { x: toX, y: target ? Math.max(14, floorHeight(s) - 20 * mascotScale(s, target)) : y }) : null;
  startMushroomShot(s, m, now, { spell, fromX, toX, y, aimed, target: target?.kind, targetRef: target,
    serial: target?.serial, transformed: false }, reply);
}

/** @param {*} s @param {*} m @param {number} now @param {*} shot @param {boolean} [reply] */
function startMushroomShot(s, m, now, shot, reply = false) {
  if (!reply) m.charmReady = false;
  delete m.charmSeeking;
  play(m, reply ? "special" : "happy", now);
  s.charm = { id: `${m.kind}-${m.serial}`, phase: "ready", at: now + CHARM_READY,
    caster: m.kind, casterRef: m, ...shot };
}

/** @param {*} s @param {*} m @param {number} now */
function castWave(s, m, now) {
  const x = mid(m), centre = x > s.width / 3 && x < s.width * 2 / 3;
  const right = x <= s.width / 2;
  const fromX = centre ? x : (right ? 0 : s.width);
  const toX = right ? s.width : 0;
  const otherX = centre ? (right ? 0 : s.width) : null;
  const span = Math.abs(toX - fromX); // the longer branch sets a shared speed
  m.face = right ? "r" : "l";
  startMushroomShot(s, m, now, { spell: "wave", fromX, toX, otherX, span,
    ms: Math.round(clamp(span * 3, 1350, 2350)), riders: {} });
  return true;
}

/** @param {*} s @param {*} shot @param {number} now */
function advanceWave(s, shot, now) {
  if (shot.phase === "ready") {
    shot.phase = "flight";
    shot.end = now + shot.ms;
    shot.hits = s.list.filter((/** @type {*} */ m) => m.kind !== shot.caster && sceneReady(s, m))
      .map((/** @type {*} */ m) => ({ kind: m.kind, target: m, serial: m.serial, x: mid(m),
        at: now + clamp(Math.round(Math.abs(mid(m) - shot.fromX) / shot.span * shot.ms), 1, shot.ms) }))
      .sort((/** @type {*} */ a, /** @type {*} */ b) => a.at - b.at);
    shot.at = shot.hits[0]?.at ?? shot.end;
    return;
  }
  for (const kind of Object.keys(shot.riders)) {
    if (shot.riders[kind].until <= now) delete shot.riders[kind];
  }
  if (shot.phase === "wash" && now >= shot.clearAt) { delete s.charm; return; }
  while (shot.hits.length && shot.hits[0].at <= now) {
    const hit = shot.hits.shift();
    const m = hit.target;
    if (!s.list.includes(m) || m.serial !== hit.serial || !charmFree(s, m) || Math.abs(mid(m) - hit.x) > 24) continue;
    play(m, "happy", now);
    shot.riders[m.kind] = { serial: m.serial, until: now + SURF_MS };
    if (m === shot.duelTarget) shot.landed = true;
  }
  if (shot.phase === "flight" && now >= shot.end) {
    shot.phase = "wash";
    shot.clearAt = now + SURF_MS;
  }
  shot.at = Math.min(shot.phase === "wash" ? shot.clearAt : (shot.hits[0]?.at ?? shot.end),
    ...Object.keys(shot.riders).map((kind) => shot.riders[kind].until));
}

// Pick the farthest gap across the midpoint of the same strip. Occupied
// ground and moving neighbours count; nobody gets moved to make the exit fit.
/** @param {*} s @param {*} m @param {number} now @param {number} [preferred] */
function gateLanding(s, m, now, preferred) {
  const body = box(m), radius = body.w * mascotScale(s, m) / 2;
  const min = radius + 8, max = s.width - min, from = mid(m);
  /** @type {[number, number][]} */
  const blocked = grounded(s).filter((/** @type {*} */ o) => o !== m).map((/** @type {*} */ o) => {
    const end = mid(o), start = end - o.x + xAt(o, now);
    const pad = radius + box(o).w * mascotScale(s, o) / 2 + GAP;
    return [Math.min(start, end) - pad, Math.max(start, end) + pad];
  });
  const spots = preferred === undefined ? [min, max, ...blocked.flat()] : [preferred];
  const toRight = from <= s.width / 2;
  return spots.filter((x) => x >= min && x <= max && Math.abs(x - from) >= 32
    && (toRight ? x > s.width / 2 : x < s.width / 2)
    && !blocked.some(([left, right]) => x > left && x < right))
    .sort((a, b) => Math.abs(b - from) - Math.abs(a - from))[0];
}

/** @param {*} s @param {*} m @param {number} now */
function castGate(s, m, now) {
  const toX = gateLanding(s, m, now);
  if (toX === undefined) return false;
  const fromX = mid(m);
  m.face = toX > fromX ? "r" : "l";
  startMushroomShot(s, m, now, { spell: "portal", fromX, toX, ms: GATE_TRAVEL });
  return true;
}

/** @param {*} s @param {*} shot @param {number} now */
function advanceGate(s, shot, now) {
  const m = shot.casterRef;
  if (!s.list.includes(m) || shot.phase === "hit" || !charmFree(s, m)) { delete s.charm; return; }
  if (shot.phase === "ready") {
    shot.phase = "flight";
    shot.at = now + shot.ms;
    return;
  }
  const landing = gateLanding(s, m, now, shot.toX);
  if (landing !== undefined) {
    m.x += landing - mid(m);
    m.face = shot.toX > shot.fromX ? "l" : "r";
    play(m, "happy", now);
  }
  shot.phase = "hit";
  shot.at = now + CHARM_POP;
}

/** @param {*} s @param {*} caster @param {*} ally @param {number} now */
function lanternExit(s, caster, ally, now) {
  const from = mid(ally), casterX = mid(caster), dir = Math.sign(from - casterX);
  const gap = (box(caster).w * mascotScale(s, caster) + box(ally).w * mascotScale(s, ally)) / 2 + GAP + 6;
  const x = clamp(ally.x + casterX + dir * gap - from, lo(ally), hi(s, ally));
  return (ally.x - x) * dir >= 18
    && groundPathClear(s, ally, caster, from, from + x - ally.x, now) ? x : null;
}

/** @param {*} s @param {*} caster @param {number} now */
function castLantern(s, caster, now) {
  const candidates = s.list.filter((/** @type {*} */ ally) => ally !== caster && sceneReady(s, ally) && !encounterOf(s, ally)
    && Math.abs(mid(ally) - mid(caster)) <= SPELL_RANGE && lanternExit(s, caster, ally, now) !== null);
  const ally = candidates.sort((/** @type {*} */ a, /** @type {*} */ b) => Math.abs(mid(b) - mid(caster)) - Math.abs(mid(a) - mid(caster)))[0];
  if (!ally) return false;
  const dir = mid(ally) > mid(caster) ? 1 : -1;
  caster.face = dir > 0 ? "r" : "l";
  ally.face = dir > 0 ? "l" : "r";
  startMushroomShot(s, caster, now, { spell: "lantern", target: ally.kind, targetRef: ally,
    fromX: mid(caster) + dir * 10, toX: mid(ally) - dir * 19, dir,
    y: Math.max(20, floorHeight(s) - 25) });
  return true;
}

/** The companion can take the lantern, or the user can click it first. */
export function claimLantern(s, now) {
  const shot = s.charm;
  if (shot?.spell !== "lantern" || shot.phase !== "wait") return false;
  const { casterRef: caster, targetRef: ally } = shot;
  if (!s.list.includes(caster) || !s.list.includes(ally) || !charmFree(s, caster) || !charmFree(s, ally)
      || Math.abs(mid(ally) - shot.toX) > 33) return false;
  const x = lanternExit(s, caster, ally, now);
  if (x === null) return false;
  ally.walk = { from: ally.x, t0: now, ms: LANTERN_PULL };
  ally.x = x;
  play(ally, "wow", now);
  shot.pullX = mid(ally);
  shot.phase = "pull";
  shot.at = now + LANTERN_PULL;
  return true;
}

/** @param {*} s @param {*} shot @param {number} now */
function advanceLantern(s, shot, now) {
  if (shot.phase === "ready") { shot.phase = "flight"; shot.at = now + LANTERN_FLIGHT; }
  else if (shot.phase === "flight") {
    shot.phase = "wait";
    shot.at = now + LANTERN_WAIT;
    const ally = shot.targetRef;
    if (s.list.includes(ally) && charmFree(s, ally) && Math.abs(mid(ally) - shot.toX) <= 33) play(ally, "ask", now);
  }
  else if (shot.phase === "wait") { if (!claimLantern(s, now)) delete s.charm; }
  else if (shot.phase === "pull") {
    const ally = shot.targetRef;
    if (s.list.includes(ally) && !ally.held && !ally.warp) {
      ally.walk = null;
      play(ally, "happy", now);
    }
    shot.phase = "hit";
    shot.at = now + CHARM_POP;
  } else delete s.charm;
}

/** @param {*} s @param {*} m @param {number} now @param {boolean} asked */
function castSpark(s, m, now, asked) {
  const partner = signaturePartner(s, m, asked ? s.width : SPELL_RANGE);
  if (!asked && !partner) return false;
  const x = mid(m), y = Math.max(18, floorHeight(s) - 22 * mascotScale(s, m));
  const toward = partner ? mid(partner) >= x : x < s.width / 2;
  m.face = toward ? "r" : "l";
  const fromX = clamp(x + (toward ? 10 : -10), 8, s.width - 8);
  const toX = toward ? s.width : 0;
  for (const o of s.list) {
    if (o !== m && charmFree(s, o) && (toward ? mid(o) >= fromX - 14 : mid(o) <= fromX + 14)) {
      o.face = toward ? "l" : "r";
      play(o, "ask", now);
    }
  }
  startMushroomShot(s, m, now, { spell: "spark", fromX, toX, y, span: Math.abs(toX - fromX), hits: [] });
  s.charm.at = now + SPARK_AIM_MS;
  s.charm.serial = m.serial;
  return true;
}

/** @param {*} s @param {*} shot @param {number} now */
function advanceSpark(s, shot, now) {
  if (shot.phase === "ready") {
    const caster = s.list.find((/** @type {*} */ o) => o.kind === shot.caster);
    if (caster && caster.serial === shot.serial && !caster.held && !caster.warp) play(caster, "special", now);
    const toward = shot.toX >= shot.fromX;
    shot.hits = s.list.filter((/** @type {*} */ o) => o.kind !== shot.caster && charmFree(s, o)
      && (toward ? mid(o) >= shot.fromX - 14 : mid(o) <= shot.fromX + 14))
      .map((/** @type {*} */ o) => {
        play(o, "wow", now);
        if (o === shot.duelTarget) shot.landed = true;
        return { kind: o.kind, serial: o.serial, x: mid(o), y: Math.max(16, floorHeight(s) - 20 * mascotScale(s, o)) };
      });
    shot.phase = "flight";
    shot.at = now + SPARK_BEAM_MS;
    return;
  }
  if (shot.phase === "flight") {
    shot.phase = "hit";
    shot.at = now + SPARK_FADE_MS;
    return;
  }
  delete s.charm;
}

/** @param {*} s @param {*} m @param {number} now @param {boolean} asked */
function castArc(s, m, now, asked) {
  const partner = signaturePartner(s, m, asked ? s.width : SPELL_RANGE);
  if (!asked && !partner) return false;
  const x = mid(m), y = Math.max(18, floorHeight(s) - 22 * mascotScale(s, m));
  const toward = partner ? mid(partner) >= x : x < s.width / 2;
  m.face = toward ? "r" : "l";
  const fromX = clamp(x + (toward ? 10 : -10), 8, s.width - 8);
  const toX = toward ? s.width : 0;
  const span = Math.max(1, Math.abs(toX - fromX));
  const ms = Math.round(clamp(span * 2.25, 800, 1450));
  startMushroomShot(s, m, now, { spell: "arc", fromX, toX, y, span, ms, hits: [], flashes: [] });
  s.charm.at = now + ARC_WINDUP_MS;
  s.charm.serial = m.serial;
  return true;
}

/** @param {*} s @param {*} shot @param {number} now */
function advanceArc(s, shot, now) {
  if (shot.phase === "ready") {
    const caster = s.list.find((/** @type {*} */ o) => o.kind === shot.caster);
    if (caster && caster.serial === shot.serial && !caster.held && !caster.warp) play(caster, "special", now);
    const toward = shot.toX >= shot.fromX;
    shot.phase = "flight";
    shot.end = now + shot.ms;
    shot.hits = s.list.filter((/** @type {*} */ o) => o.kind !== shot.caster && charmFree(s, o)
      && (toward ? mid(o) >= shot.fromX - 12 : mid(o) <= shot.fromX + 12))
      .map((/** @type {*} */ o) => ({ kind: o.kind, target: o, serial: o.serial, x: mid(o),
        at: now + clamp(Math.round(Math.abs(mid(o) - shot.fromX) / shot.span * shot.ms), 1, shot.ms) }))
      .sort((/** @type {*} */ a, /** @type {*} */ b) => a.at - b.at);
    shot.at = shot.hits[0]?.at ?? shot.end;
    return;
  }
  if (shot.phase === "flight") {
    while (shot.hits.length && shot.hits[0].at <= now) {
      const hit = shot.hits.shift();
      const target = hit.target;
      if (!s.list.includes(target) || target.serial !== hit.serial || !charmFree(s, target) || Math.abs(mid(target) - hit.x) > 24) continue;
      play(target, "wow", now);
      if (target === shot.duelTarget) shot.landed = true;
      shot.flashes.push({ kind: target.kind, x: mid(target), y: Math.max(16, floorHeight(s) - 20 * mascotScale(s, target)) });
    }
    if (now >= shot.end) {
      shot.phase = "hit";
      shot.at = now + ARC_FADE_MS;
    } else {
      shot.at = shot.hits[0]?.at ?? shot.end;
    }
    return;
  }
  delete s.charm;
}

/** @param {*} s @param {*} m @param {number} now @param {boolean} asked */
function castUnleash(s, m, now, asked) {
  const target = signaturePartner(s, m, asked ? s.width : SPELL_RANGE, true);
  if (!asked && !target) return false;
  const x = mid(m), y = Math.max(18, floorHeight(s) - 22 * mascotScale(s, m));
  const toward = target ? mid(target) >= x : x < s.width / 2;
  m.face = toward ? "r" : "l";
  const toX = target ? mid(target) : clamp(x + (toward ? 110 : -110), 14, s.width - 14);
  const toY = target ? Math.max(14, floorHeight(s) - 18 * mascotScale(s, target)) : y;
  if (target) { target.face = toward ? "l" : "r"; play(target, "ask", now); }
  const maxY = Math.max(14, floorHeight(s) - 10);
  const offsets = [[-22, -14], [-12, -24], [0, -28], [12, -24], [22, -14], [0, -12]];
  const spheres = offsets.map(([ox, oy], id) => {
    const launchAt = now + UNLEASH_GATHER_MS + id * UNLEASH_STEP_MS;
    return {
      id,
      fromX: clamp(x + (toward ? ox : -ox), 10, s.width - 10),
      fromY: clamp(y + oy, 10, maxY),
      toX,
      toY,
      launchAt,
      hitAt: launchAt + UNLEASH_FLIGHT_MS,
      state: "ready",
    };
  });
  startMushroomShot(s, m, now, {
    spell: "unleash",
    fromX: x,
    fromY: y,
    toX,
    toY,
    target: target?.kind,
    targetRef: target,
    serial: target?.serial,
    hits: 0,
    spheres,
  });
  s.charm.at = now + UNLEASH_GATHER_MS;
  s.charm.casterSerial = m.serial;
  return true;
}

/** @param {*} s @param {*} shot @param {number} now */
function advanceUnleash(s, shot, now) {
  if (shot.phase === "ready") {
    const caster = s.list.find((/** @type {*} */ o) => o.kind === shot.caster);
    if (caster && caster.serial === shot.casterSerial && !caster.held && !caster.warp) play(caster, "special", now);
    shot.phase = "flight";
  }
  if (shot.phase === "flight") {
    const target = shot.targetRef;
    const liveTarget = s.list.includes(target) && target.serial === shot.serial && charmFree(s, target) ? target : null;
    if (liveTarget) {
      shot.toX = mid(liveTarget);
      shot.toY = Math.max(14, floorHeight(s) - 18 * mascotScale(s, liveTarget));
    }
    let next = Infinity;
    for (const sp of shot.spheres) {
      if (sp.state === "ready" && sp.launchAt <= now) {
        sp.state = "flight";
        sp.toX = shot.toX;
        sp.toY = shot.toY;
      }
      if (sp.state === "flight" && sp.hitAt <= now) {
        sp.state = "hit";
        shot.hits += 1;
        if (liveTarget && Math.abs(mid(liveTarget) - sp.toX) < 18 && (shot.hits === 1 || shot.hits === shot.spheres.length)) {
          play(liveTarget, "wow", now);
          shot.serial = liveTarget.serial;
          shot.landed = true;
        }
      }
      if (sp.state === "ready") next = Math.min(next, sp.launchAt);
      else if (sp.state === "flight") next = Math.min(next, sp.hitAt);
    }
    if (next === Infinity) {
      shot.phase = "hit";
      shot.at = now + UNLEASH_FADE_MS;
    } else {
      shot.at = next;
    }
    return;
  }
  delete s.charm;
}

/** @param {*} s @param {*} m @param {number} now @param {boolean} asked */
function castGrab(s, m, now, asked) {
  const target = signaturePartner(s, m, GRAB_RANGE, true);
  if (!asked && !target) return false;
  const x = mid(m), y = Math.max(14, floorHeight(s) - 22 * mascotScale(s, m));
  const toward = target ? mid(target) >= x : x < s.width / 2;
  m.face = toward ? "r" : "l";
  const fromX = clamp(x + (toward ? 10 : -10), 12, s.width - 12);
  const toX = target ? mid(target) : clamp(x + (toward ? 96 : -96), 12, s.width - 12);
  if (target) { target.face = toward ? "l" : "r"; play(target, "ask", now); }
  startMushroomShot(s, m, now, { spell: "grab", fromX, toX, y,
    target: target?.kind, targetRef: target, serial: target?.serial, grabbed: false, pullX: fromX });
  return true;
}

/** @param {*} s @param {*} shot @param {number} now */
function advanceGrab(s, shot, now) {
  if (shot.phase === "ready") {
    shot.phase = "flight";
    shot.at = now + GRAB_FLIGHT;
    return;
  }
  if (shot.phase === "flight") {
    const { casterRef: caster, targetRef: target } = shot;
    if (s.list.includes(caster) && s.list.includes(target) && target.serial === shot.serial && charmFree(s, target)
        && !caster.held && !caster.warp && Math.abs(mid(target) - shot.toX) < 20) {
      const dir = shot.toX >= shot.fromX ? 1 : -1;
      const casterHalf = box(caster).w * mascotScale(s, caster) / 2;
      const targetHalf = box(target).w * mascotScale(s, target) / 2;
      const curMid = mid(target);
      const idealMid = mid(caster) + dir * (casterHalf + targetHalf + GAP + 2);
      const destX = clamp(idealMid - (curMid - target.x), lo(target), hi(s, target));
      const destMid = destX + curMid - target.x;
      const wantsPull = dir > 0 ? destMid < curMid - 4 : destMid > curMid + 4;
      if (wantsPull && groundPathClear(s, target, caster, curMid, destMid, now)) {
        target.walk = { from: target.x, t0: now, ms: GRAB_PULL };
        target.x = destX;
        target.face = dir > 0 ? "l" : "r";
        shot.pullX = mid(target);
        shot.grabbed = true;
      }
      shot.landed = true;
      play(target, "wow", now);
    }
    shot.phase = "pull";
    shot.at = now + GRAB_PULL;
    return;
  }
  if (shot.phase === "pull") {
    const caster = s.list.find((/** @type {*} */ o) => o.kind === shot.caster);
    if (shot.grabbed && caster && !caster.held && !caster.warp && charmFree(s, caster)) play(caster, "happy", now);
    shot.phase = "hit";
    shot.at = now + CHARM_POP;
    return;
  }
  delete s.charm;
}

/** @param {*} s @param {*} mover @param {*} partner @param {number} fromMid @param {number} toMid @param {number} now */
function groundPathClear(s, mover, partner, fromMid, toMid, now) {
  const left = Math.min(fromMid, toMid), right = Math.max(fromMid, toMid);
  const width = box(mover).w * mascotScale(s, mover);
  return !s.list.some((/** @type {*} */ other) => {
    if (other.on || other === mover || other === partner || other.lift || other.warp) return false;
    const end = mid(other), start = end - other.x + xAt(other, now);
    const pad = (width + box(other).w * mascotScale(s, other)) / 2 + GAP;
    return right > Math.min(start, end) - pad && left < Math.max(start, end) + pad;
  });
}

/** @param {*} s @param {*} m @param {*} target @param {number} now @param {number} gap */
function castPosition(s, m, target, now, gap) {
  const from = mid(m), toward = mid(target) > from ? 1 : -1;
  const x = clamp(m.x + mid(target) - from - toward * gap, lo(m), hi(s, m));
  return Math.abs(x - m.x) >= 4 && groundPathClear(s, m, target, from, from + x - m.x, now) ? x : null;
}

/** @param {*} s @param {*} m @param {*} target @param {number} now @param {number} gap */
function spaceForCast(s, m, target, now, gap) {
  const x = castPosition(s, m, target, now, gap);
  if (x === null) return false;
  const step = x - m.x;
  m.walk = { from: m.x, t0: now, ms: Math.max(180, Math.round(Math.abs(step) / APPROACH * 1000)) };
  m.charmSeeking = target.kind;
  m.x = x;
  m.face = step > 0 ? "r" : "l";
  play(m, "walk", now);
  return true;
}

/** The two actors get first dibs on the stage, not on a ride out of it. @param {*} s @param {number} now */
function spellPair(s, now) {
  if (s.lolOff) return [];
  const shot = s.charm;
  if (shot) return [shot.casterRef, shot.duelTarget ?? shot.targetRef];
  if (s.quiet || s.muteMushroomFX || s.signature || s.encounter || s.encounters?.length || s.width < 32) return [];
  for (const caster of s.list) {
    if (isPlain(caster.kind) || !charmReady(caster, now)) continue;
    const seeking = caster.walk && s.list.find((/** @type {*} */ m) => m.kind === caster.charmSeeking && !isPlain(m.kind) && !m.held && !m.warp);
    if (seeking) return [caster, seeking];
    if (!(sceneReady(s, caster) || (caster.clip === "happy" && charmFree(s, caster)))) continue;
    const spell = mushroomSpellOf(caster), range = charmRange(spell);
    const partner = signaturePartner(s, caster, range, spell !== "arc" && spell !== "spark" && range > CHARM_MEET);
    if (partner) {
      if (spell === "portal" && gateLanding(s, caster, now) === undefined) continue;
      if (spell === "lantern" && lanternExit(s, caster, partner, now) === null
          && castPosition(s, caster, partner, now, MIN_FLIGHT_GAP) === null) continue;
      return [caster, partner];
    }
    const nearest = signaturePartner(s, caster, s.width);
    if (nearest && castPosition(s, caster, nearest, now, range - 14) !== null) return [caster, nearest];
    // A companion already hopping can finish its route, but should not take a pipe.
    const hopping = s.list.find((/** @type {*} */ m) => m !== caster && !isPlain(m.kind) && m.hop && !m.held && !m.warp && !encounterRole(s, m));
    if (hopping) return [caster, hopping];
  }
  return [];
}

/** @param {*} s @param {number} now */
export function autoCharm(s, now) {
  if (s.lolOff || !sceneFree(s)) return false;
  for (const m of s.list) {
    if (isPlain(m.kind) || !charmReady(m, now) || now < (m.charmShowUntil ?? 0) || !sceneReady(s, m) || encounterOf(s, m)) continue;
    const spell = mushroomSpellOf(m), range = charmRange(spell);
    const aimed = spell !== "arc" && spell !== "spark" && range > CHARM_MEET;
    const partner = signaturePartner(s, m, range, aimed);
    if (partner) {
      // Back up only if there is clear room; a narrow stage can still cast.
      if ((isBossSpell(spell) || spell === "lantern") && Math.abs(mid(partner) - mid(m)) < MIN_FLIGHT_GAP
          && spaceForCast(s, m, partner, now, MIN_FLIGHT_GAP)) return true;
      if (castCharm(s, m, now)) {
        if (spell !== "kiss" && spell !== "portal" && spell !== "lantern") s.charm.duelTarget = s.charm.targetRef ?? partner;
        return true;
      }
    } else {
      const nearest = signaturePartner(s, m, s.width);
      if (nearest && spaceForCast(s, m, nearest, now, range - 14)) return true;
    }
  }
  return false;
}

/** @param {*} s @param {number} now @param {boolean} visible */
function advanceCharm(s, now, visible) {
  const shot = s.charm;
  if (!shot || now < shot.at) return false;
  if (!visible) { delete s.charm; return true; }
  if (shot.spell === "wave") { advanceWave(s, shot, now); return true; }
  if (shot.spell === "portal") { advanceGate(s, shot, now); return true; }
  if (shot.spell === "lantern") { advanceLantern(s, shot, now); return true; }
  if (shot.spell === "spark") { advanceSpark(s, shot, now); return true; }
  if (shot.spell === "grab") { advanceGrab(s, shot, now); return true; }
  if (shot.spell === "arc") { advanceArc(s, shot, now); return true; }
  if (shot.spell === "unleash") { advanceUnleash(s, shot, now); return true; }
  if (shot.phase === "poof") delete s.charm;
  else if (shot.phase === "hit") {
    if (shot.transformed) { shot.phase = "poof"; shot.at = now + 220; }
    else delete s.charm;
  } else if (shot.phase === "ready") {
    shot.phase = "flight";
    shot.at = now + (shot.aimed?.flight ?? CHARM_FLIGHT);
  } else {
    const target = shot.targetRef;
    if (s.list.includes(target) && target.serial === shot.serial && charmFree(s, target) && Math.abs(mid(target) - shot.toX) < 18) {
      shot.landed = true;
      if (shot.spell === "polymorph") {
        play(target, "wow", now);
        shot.serial = target.serial;
        shot.transformed = true;
      } else {
        play(target, shot.aimed ? "wow" : "pet", now);
      }
    }
    shot.phase = "hit";
    shot.at = now + (shot.transformed ? FROG_MS : CHARM_POP);
  }
  return true;
}

// ---- what you do to them ----

// Freeze only the caught actor. Re-running place() here would also ground
// every other mascot mid-jump. The view holds the captured height locally.
export function stopForPress(s, m, now) {
  if (m.warp || m.on || (!m.walk && !m.hop)) return;
  stop(s, m, now);
  m.lift = 0;
  delete m.charmSeeking;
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
  // Echo the poke without incrementing anyone else's poke count or firing a spell.
  const echo = { ask: "ask", wow: "wow", sulk: "ask", jiggle: "jiggle" }[m.clip] ?? "happy";
  for (const other of group) if (other !== m) play(other, echo, now);
}

function reactToPoke(s, m, now, rand, signature) {
  const warping = Boolean(m.warp);
  stop(s, m, now);
  m.slide = m.fall = false;
  if (m.asleep) { awake(m, now, rand); m.pokes = 0; return play(m, "sulk", now); }
  awake(m, now, rand);
  if (signature && !warping && signaturePartner(s, m, charmRange(mushroomSpellOf(m))) && castCharm(s, m, now, true)) return;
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
    if (!near || isPlain(near.kind) || !idleFree(s, near) || encounterRole(s, near) || charmReady(near, now)) break;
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
  const pair = force ? [] : spellPair(s, now);
  /** @type {*[]} */
  const candidates = s.list.filter((/** @type {*} */ m) =>
    !m.held && !m.asleep && !m.fall && alone(s, m)
    && (force || (!pair.includes(m) && !m.lift && !encounterRole(s, m) && (!m.hop || m.hop === "to"))));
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
  const pair = force ? [] : spellPair(s, now);
  /** @type {*[]} */
  const candidates = s.list.filter((/** @type {*} */ m) =>
    !m.held && !m.asleep && !m.fall && !m.warp && m.hop !== "wall" && alone(s, m)
    && (force || (!pair.includes(m) && !m.lift && !encounterRole(s, m) && !performingSignature(m, trick)
      && m.kind !== s.fieldMushroom?.kind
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
  m.bigUntil = Number.isFinite(transfer.bigUntil) ? transfer.bigUntil : 0;
  m.charmReady = transfer.charmReady === true && now < m.bigUntil;
  m.charmShowUntil = transfer.charmShowUntil ?? 0;
  m.nextMushroomCharge = transfer.nextMushroomCharge ?? 0;
  m.mushroomSpell = mushroomSpellOf(transfer);
  m.bossMove = transfer.bossMove ?? null;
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
          bigUntil: m.bigUntil ?? 0,
          charmReady: charmReady(m, now),
          charmShowUntil: m.charmShowUntil,
          nextMushroomCharge: m.nextMushroomCharge,
          mushroomSpell: mushroomSpellOf(m),
          bossMove: m.bossMove ?? null,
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

// Turn LoL-style skills, casts and encounters off; walking and the garden stay.
/** @param {*} s @param {boolean} off */
export function applySkillsOff(s, off) {
  s.lolOff = off;
  if (!off) return;
  s.charm = null;
  s.encounters = [];
  s.encounter = null;
  delete s.fieldMushroom;
  delete s.fieldMushroomAt;
  for (const m of s.list) {
    delete m.charmSeeking;
    m.bossMove = null; m.charmReady = false; m.charmShowUntil = 0; m.bigUntil = 0; m.scale = 1;
  }
}

// One Boss move per mascot. A click cycles the slot; automatic gifts only fill empty ones.
/** @param {*} s @param {number} now */
export function enableBossMoves(s, now) {
  s.bossAt ??= now + 3500;
}

/** @param {*} s */
const canCombat = (s) => Boolean(s.patrol || s.combat);

/** @param {*} s @param {*} m */
export function cycleBossMove(s, m) {
  if (isPlain(m.kind) || s.lolOff || !canCombat(s)) return false;
  m.bossMove = BOSS_MOVES[(BOSS_MOVES.indexOf(m.bossMove) + 1) % BOSS_MOVES.length];
  return true;
}

/** @param {*} s @param {*} m */
function encounterOf(s, m) {
  const list = s.encounters ?? (s.encounter ? [s.encounter] : []);
  return list.find((/** @type {*} */ e) => e && (e.chaser === m.kind || e.runner === m.kind || e.air?.guard?.kind === m.kind)) ?? null;
}

/** @param {*} s */
function syncEncounters(s) {
  if (!Array.isArray(s.encounters)) s.encounters = s.encounter ? [s.encounter] : [];
  s.encounter = s.encounters[0] ?? null;
  if (s.encounters.length) {
    s.encounterAt = Math.min(...s.encounters.map((/** @type {*} */ e) => e.at ?? Infinity));
  }
}

/** @param {*} s @param {*} m */
export function usedBossMove(s, m) {
  return encounterOf(s, m)?.used?.[m.kind] ?? null;
}

/** @param {*} s @param {*} m */
export function shielding(s, m) {
  const e = encounterOf(s, m);
  if (e?.phase === "spar") return e.used?.[m.kind] === "shield";
  return e?.phase === "air" && e.air?.step === "hit" && e.air.shot?.blocked === true && e.air.guard?.kind === m.kind;
}

/** @param {*} s @param {number} now @param {() => number} rand @param {boolean} visible */
function giftBossMove(s, now, rand, visible) {
  if (s.lolOff || !visible || !(now >= s.bossAt)) return false;
  s.bossAt = now + between(BOSS_PAUSE, rand());
  const eligible = s.list.filter((/** @type {*} */ m) => !isPlain(m.kind) && !m.bossMove && !m.held && !m.asleep && !m.warp && !encounterRole(s, m));
  if (!eligible.length) return false;
  const lucky = eligible[Math.floor(rand() * eligible.length)];
  lucky.bossMove = BOSS_MOVES[Math.floor(rand() * BOSS_MOVES.length)];
  return true;
}

// Multiple playful scenes can run at once, pairing any nearby grounded mascots.
/** @param {*} s @param {*} m */
export function encounterRole(s, m) {
  const e = encounterOf(s, m);
  if (!e) return null;
  if (e.phase === "air") return "air";
  if (e.chaser === m.kind) return e.phase === "chase" ? "chase" : "spar";
  if (e.runner === m.kind) return e.phase === "chase" ? "flee" : "oof";
  return null;
}

/** @param {*} s @param {number} now @param {() => number} rand */
export function resetEncounter(s, now, rand = Math.random) {
  s.encounters = [];
  s.encounter = null;
  const next = now + between(PLAY_PAUSE, rand());
  s.nextEncounterAt = next;
  s.encounterAt = next;
}

/** @param {*} s @param {number} now @param {() => number} rand @param {*} [target] */
function finishEncounter(s, now, rand = Math.random, target = null) {
  if (!Array.isArray(s.encounters)) s.encounters = s.encounter ? [s.encounter] : [];
  const removing = target ? s.encounters.filter((/** @type {*} */ e) => e === target) : [...s.encounters];
  if (!removing.length) return;
  const kinds = new Set(removing.flatMap((/** @type {*} */ e) => [e.chaser, e.runner, e.air?.guard?.kind]));
  s.encounters = target ? s.encounters.filter((/** @type {*} */ e) => e !== target) : [];
  const actors = s.list.filter((/** @type {*} */ m) => kinds.has(m.kind));
  const next = now + between(PLAY_PAUSE, rand());
  if (!s.encounters.length) {
    s.encounter = null;
    s.nextEncounterAt = next;
    s.encounterAt = next;
  } else {
    s.nextEncounterAt = Math.min(s.nextEncounterAt ?? next, next);
    syncEncounters(s);
  }
  for (const m of actors) stop(s, m, now);
}

/** @param {*} s @param {number} now @param {() => number} rand */
function startEncounter(s, now, rand) {
  if (!Array.isArray(s.encounters)) s.encounters = s.encounter ? [s.encounter] : [];
  let started = false;
  const pairForSpell = spellPair(s, now);
  while (!started) {
    const candidates = s.list.filter((/** @type {*} */ m) =>
      !isPlain(m.kind) && !pairForSpell.includes(m) && !m.held && !m.asleep && !m.lift && !m.fall && !m.slide && !m.warp && !encounterRole(s, m)
      && alone(s, m) && (m.clip === "idle" || m.clip === "walk"));
    const ready = candidates.map((/** @type {*} */ m) => ({ m, c: xAt(m, now) + mid(m) - m.x }))
      .sort((/** @type {{c: number}} */ a, /** @type {{c: number}} */ b) => a.c - b.c);
    /** @type {*[]} */
    const pairs = [];
    const minRoom = Math.min(64, Math.max(24, s.width * 0.14));
    for (let i = 1; i < ready.length; i++) {
      const a = ready[i - 1], b = ready[i], gap = b.c - a.c;
      const leftRoom = a.c - box(a.m).w / 2, rightRoom = s.width - b.c - box(b.m).w / 2;
      if (gap > 180 || Math.max(leftRoom, rightRoom) < minRoom) continue;
      pairs.push({ a, b, gap, room: Math.max(leftRoom, rightRoom), right: rightRoom >= leftRoom,
        armed: Boolean(a.m.bossMove || b.m.bossMove), rival: Personality.isRival(a.m, b.m) });
    }
    // A held Boss move is worth waiting for; friendly rivals also seek each other out.
    pairs.sort((x, y) => Number(y.armed) - Number(x.armed) || Number(y.rival) - Number(x.rival) || x.gap - y.gap);
    const best = pairs[0];
    if (!best) break;
    const { a, b, right, room } = best;
    const pair = { chase: right ? a : b, run: right ? b : a, dir: right ? 1 : -1, room };
    const { chase, run, dir } = pair;
    const dash = chase.m.bossMove === "dash";
    const travel = Math.max(12, Math.min(room - RECOIL, between([85, 145], rand()) + (dash ? 45 : 0)));
    const gap = (box(chase.m).w + box(run.m).w) / 2 + (dash ? 3 : 16);
    const end = run.c + dir * travel;
    const ms = Math.round((620 + travel * 3) * (dash ? 0.68 : 1));
    for (const [m, c] of [[chase.m, end - dir * gap], [run.m, end]]) {
      stop(s, m, now);
      m.walk = { from: m.x, t0: now, ms };
      m.x = clamp(c - (mid(m) - m.x), lo(m), hi(s, m));
      m.face = dir > 0 ? "r" : "l";
      play(m, "walk", now);
    }
    const enc = { id: ++s.encounterSeq || (s.encounterSeq = 1), chaser: chase.m.kind, runner: run.m.kind, dir, phase: "chase", used: {}, at: now + ms };
    if (dash) {
      chase.m.bossMove = null;
      enc.used[chase.m.kind] = "dash";
    }
    s.encounters.push(enc);
    started = true;
  }
  if (!started) {
    s.nextEncounterAt = now + PLAY_RETRY;
    if (!s.encounters.length) s.encounterAt = s.nextEncounterAt;
    return false;
  }
  s.nextEncounterAt = now + between(PLAY_PAUSE, rand());
  syncEncounters(s);
  return true;
}

// One Volley lets both actors trade spells right where they stand (no forced jump).
/** @param {*} s @param {*} e @param {*} chaser @param {*} runner @param {number} now */
function startVolley(s, e, chaser, runner, now) {
  const turn = chaser.bossMove === "volley" ? chaser.kind : runner.kind;
  const left = mid(chaser) <= mid(runner) ? chaser : runner;
  const right = left === chaser ? runner : chaser;
  const leftMid = mid(left), rightMid = mid(right);
  const extra = Math.max(0, Math.min(126, (SPELL_RANGE - (rightMid - leftMid)) / 2));
  const steps = [[left, right, -extra], [right, left, extra]].map(([m, other, step]) => {
    const x = clamp(m.x + step, lo(m), hi(s, m));
    const from = mid(m);
    return { m, x: groundPathClear(s, m, other, from, from + x - m.x, now) ? x : m.x };
  });
  const stepMs = Math.max(180, Math.round(Math.max(...steps.map(({ m, x }) => Math.abs(x - m.x))) * 3));
  for (const { m, x } of steps) {
    if (m.bossMove === "volley") { m.bossMove = null; e.used[m.kind] = "volley"; }
    m.walk = { from: m.x, t0: now, ms: stepMs };
    m.x = x;
    m.face = m === left ? "r" : "l";
    m.lift = 0;
    m.hop = null;
    play(m, "walk", now);
  }
  e.phase = "air";
  e.air = { step: "ready", turn, index: 0, shot: null, last: null };
  e.at = now + stepMs;
  syncEncounters(s);
}

// Pick a pair with a long shot without making them cross the whole strip.
/** @param {*} s @param {number} now */
export function forceVolley(s, now) {
  if (s.lolOff || !sceneFree(s)) return false;
  if (!canCombat(s)) return false;
  if (!Array.isArray(s.encounters)) s.encounters = s.encounter ? [s.encounter] : [];
  const ready = s.list.filter((/** @type {*} */ m) => !isPlain(m.kind) && !m.held && !m.asleep && !m.lift && !m.fall && !m.slide && !m.warp && !encounterRole(s, m) && alone(s, m));
  if (ready.length < 2) return false;
  let a = ready[0], b = ready[1], best = Infinity;
  for (const x of ready) for (const y of ready) {
    const gap = mid(y) - mid(x);
    if (x === y || gap < 0) continue;
    const score = Math.abs(SPELL_RANGE - gap);
    if (score < best) { a = x; b = y; best = score; }
  }
  const enc = { id: ++s.encounterSeq || (s.encounterSeq = 1), chaser: a.kind, runner: b.kind, dir: 1, phase: "chase", used: {}, at: now };
  s.encounters.push(enc);
  startVolley(s, enc, a, b, now);
  return true;
}

/** @param {*} s @param {*} caster @param {*} target @param {number} now */
function volleyGuard(s, caster, target, now) {
  const dir = Math.sign(mid(target) - mid(caster)) || 1;
  const pose = (/** @type {*} */ m, /** @type {number} */ x) => ({ kind: m.kind, dir,
    at: { x: x - dir * (box(m).w * mascotScale(s, m) / 2 + 3), y: floorHeight(s) - 23 } });
  if (target.bossMove === "shield") return pose(target, mid(target));
  for (const m of s.list) {
    if (m.bossMove !== "shield" || !sceneReady(s, m) || encounterOf(s, m)) continue;
    const from = mid(m);
    if ((from - mid(caster)) * dir <= 0 || (mid(target) - from) * dir <= 0) continue;
    const gap = (box(m).w * mascotScale(s, m) + box(target).w * mascotScale(s, target)) / 2 + GAP + 4;
    const to = mid(target) - dir * gap, x = m.x + to - from;
    const guard = pose(m, to);
    if ((guard.at.x - mid(caster)) * dir < 24 || x < lo(m) || x > hi(s, m)
        || Math.abs(x - m.x) > 124 || !groundPathClear(s, m, target, from, to, now)) continue;
    m.walk = { from: m.x, t0: now, ms: GUARD_DASH };
    m.x = x;
    m.face = dir > 0 ? "l" : "r";
    play(m, "land", now);
    return { ...guard, assist: true };
  }
  return null;
}

/** @param {*} s @param {*} e @param {number} now @param {() => number} rand */
function advanceVolley(s, e, now, rand) {
  const a = e.air;
  const from = s.list.find((/** @type {*} */ m) => m.kind === a.turn);
  const to = s.list.find((/** @type {*} */ m) => m.kind === (a.turn === e.chaser ? e.runner : e.chaser));
  if (!from || !to) return finishEncounter(s, now, rand, e);
  if (a.step === "charge") {
    a.go = true;
    a.step = "flight";
    e.at = now + a.shot.flight;
  } else if (a.step === "flight") {
    const guard = a.guard && s.list.find((/** @type {*} */ m) => m.kind === a.guard.kind);
    const shield = Boolean(guard && guard.bossMove === "shield" && !guard.held && !guard.warp);
    if (shield) {
      guard.bossMove = null;
      e.used[guard.kind] = "shield";
      play(guard, "happy", now);
    } else if (!a.guard) play(to, "wow", now);
    a.step = "hit";
    a.shot.blocked = shield;
    e.at = now + HIT_SETTLE;
  } else if (a.step === "hit" && a.index + 1 === VOLLEY_SHOTS) {
    return finishEncounter(s, now, rand, e);
  } else {
    const returnShot = a.step === "hit";
    const caster = returnShot ? to : from, target = returnShot ? from : to;
    if (returnShot) a.index++;
    a.turn = caster.kind;
    const dir = Math.sign(mid(target) - mid(caster));
    caster.face = dir > 0 ? "r" : "l";
    const skill = pickSpell(a.last, rand);
    a.last = skill;
    const floor = floorHeight(s);
    const casterY = floor - caster.lift - Math.round(22 * mascotScale(s, caster));
    const targetY = floor - target.lift - Math.round(22 * mascotScale(s, target));
    a.guard = null;
    a.guard = volleyGuard(s, caster, target, now);
    a.shot = { ...aimSpell(skill, { x: mid(caster) + 9 * dir, y: casterY }, a.guard?.at ?? { x: mid(target), y: targetY }), blocked: false };
    a.step = "charge";
    a.go = false;
    play(caster, "special", now);
    e.at = now + (a.guard?.assist ? GUARD_DASH : CAST_READY);
  }
  syncEncounters(s);
}

/** @param {*} s @param {number} now @param {() => number} rand @param {boolean} visible */
function advanceEncounter(s, now, rand, visible) {
  if (!Array.isArray(s.encounters)) s.encounters = s.encounter ? [s.encounter] : [];
  let changed = false;
  for (const e of [...s.encounters]) {
    if (!(now >= e.at)) continue;
    if (e.phase === "air" && visible) {
      advanceVolley(s, e, now, rand);
    } else if (e.phase === "chase" && visible) {
      const chaser = s.list.find((/** @type {*} */ m) => m.kind === e.chaser);
      const runner = s.list.find((/** @type {*} */ m) => m.kind === e.runner);
      if (!chaser || !runner) { finishEncounter(s, now, rand, e); changed = true; continue; }
      runner.face = e.dir > 0 ? "l" : "r";
      if (chaser.bossMove === "volley" || runner.bossMove === "volley") {
        startVolley(s, e, chaser, runner, now);
        changed = true;
        continue;
      }
      const stun = chaser.bossMove === "stun", shield = runner.bossMove === "shield";
      if (stun) { chaser.bossMove = null; e.used[chaser.kind] = "stun"; }
      if (shield) { runner.bossMove = null; e.used[runner.kind] = "shield"; }
      if (!shield) {
        runner.x = clamp(runner.x + e.dir * RECOIL, lo(runner), hi(s, runner));
        runner.slide = true;
      }
      play(chaser, "special", now);
      play(runner, shield ? "happy" : stun ? "sulk" : "wow", now);
      e.phase = "spar";
      e.at = Math.max(chaser.until, runner.until);
      syncEncounters(s);
    } else {
      finishEncounter(s, now, rand, e);
    }
    changed = true;
  }
  const spawnAt = s.nextEncounterAt ?? s.encounterAt;
  if (now >= spawnAt) {
    if (visible && !s.quiet && sceneFree(s)) changed = startEncounter(s, now, rand) || changed;
    else {
      s.nextEncounterAt = now + 1200;
      if (!s.encounters.length) s.encounterAt = s.nextEncounterAt;
    }
  }
  return changed;
}

// The terminal strip has no scenery: cruise smoothly across the strip,
// turn gracefully near edges or crowds, and hop only occasionally.
/** @param {*} s @param {*} m @param {*[]} pair */
const patrolReady = (s, m, pair) => !pair.includes(m) && !m.held && !m.asleep && !m.walk && !m.warp && m.clip === "idle" && alone(s, m);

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
  const pair = spellPair(s, now);
  for (const m of s.list) {
    if (m.held || m.warp || encounterRole(s, m) || now < m.hopAt) continue;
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
        if (!visible || leashedBy(s, m) || !patrolReady(s, m, pair)) continue;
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
const GARDEN_SPROUT = 280;
const GARDEN_RECHARGE = 2400;
const GARDEN_JUMP = 150;
const GARDEN_REACH = 12;

// One sidebar per view. Keep just its last geometry, not rendered elements.
/** @param {number} w */
function gardenGeometry(w) {
  /** @param {number} from @param {number} to @param {number} h */
  const shelf = (from, to, h) => ({ from: w * from, to: w * to, h });
  const shelves = w < 180 ? [shelf(0.49, 0.69, 84)] : [
    shelf(0.46, 0.61, 42), shelf(0.62, 0.77, 86), shelf(0.78, 0.94, 132),
    shelf(0.54, 0.71, 178), shelf(0.10, 0.48, 224),
  ];
  return { width: w, shelves, crate: { x: w * 0.36, h: 112 }, pickup: Math.min(w - 44, w * 0.72) };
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
  const saved = s.garden;
  s.garden = {
    turn: 0, next: now + 800, climbAt: now + (s.spot === "agents" ? 800 : 4000),
    strollAt: now + 1000, lastClimber: null,
    // 0: empty; a positive deadline: sprouting; -1: ready at the tray.
    mushroomAt: Number.isFinite(saved?.mushroomAt) ? saved.mushroomAt : 0,
    crateAt: Number.isFinite(saved?.crateAt) ? saved.crateAt : 0,
  };
  for (const m of s.list) {
    if (m.hop) { stop(s, m, now); m.lift = 0; play(m, rest(s, m), now); }
  }
  place(s);
}

// Pane and panel get their own occasional mushroom without the garden's
// shelves. Give a grounded mascot a short anticipation beat before it eats.
/** @param {*} s @param {number} now */
export function openFieldMushrooms(s, now) {
  if (s.lolOff) return;
  s.fieldMushroomAt ??= now + (s.spot === "panel" ? 4200 : 2800);
}

/** @param {*} s @param {number} now @param {boolean} visible @param {() => number} rand */
function tickFieldMushroom(s, now, visible, rand) {
  if (s.lolOff || !(now >= s.fieldMushroomAt)) return false;
  visible = visible && !s.muteMushroomFX;
  const snack = s.fieldMushroom;
  if (snack) {
    delete s.fieldMushroom;
    const m = s.list.find((/** @type {*} */ o) => o.kind === snack.kind);
    if (!visible || !m || snack.serial !== m.serial || !charmFree(s, m) || !canCharge(m, now)) {
      s.fieldMushroomAt = now + 1600;
      return true;
    }
    growFromMushroom(s, m, now, rand, Boolean(s.unified));
    play(m, "happy", now);
    s.fieldMushroomAt = now + between([13_000, 21_000], rand());
    return true;
  }
  const caster = visible && !s.charm && !s.signature && s.width > 0
    && s.list.filter((/** @type {*} */ m) => sceneReady(s, m) && !encounterOf(s, m) && canCharge(m, now))
      .sort((/** @type {*} */ a, /** @type {*} */ b) => (a.nextMushroomCharge ?? 0) - (b.nextMushroomCharge ?? 0))[0];
  if (!caster) { s.fieldMushroomAt = now + 1600; return false; }
  play(caster, "ask", now);
  s.fieldMushroom = { kind: caster.kind, serial: caster.serial, x: mid(caster) };
  s.fieldMushroomAt = now + 650;
  return true;
}

/** @param {*} m @param {number} now */
const canCharge = (m, now) => !isPlain(m.kind) && !charmReady(m, now) && now >= (m.nextMushroomCharge ?? 0);

/** @param {string} kind @param {() => number} rand */
export function pickMushroomSpell(kind, rand) {
  const favs = traitsOf({ kind }).spells;
  const r = clamp(rand(), 0, 0.999999);
  if (favs.length && r < SPELL_AFFINITY) return favs[Math.floor((r / SPELL_AFFINITY) * favs.length)];
  const u = (r - SPELL_AFFINITY) / (1 - SPELL_AFFINITY);
  return MUSHROOM_SPELLS[Math.floor(u * MUSHROOM_SPELLS.length)] ?? MUSHROOM_SPELLS[0];
}

/** @param {*} s @param {*} m @param {number} now @param {() => number} rand @param {boolean} [weighted] */
function growFromMushroom(s, m, now, rand, weighted = false) {
  if (s.lolOff || !canCharge(m, now)) return;
  m.scale = Math.min(BIG, (m.scale ?? 1) + GROW);
  m.bigUntil = now + MUSHROOM_MS;
  m.charmReady = true;
  m.charmShowUntil = now + CHARGE_SHOW_MS;
  m.nextMushroomCharge = now + CHARGE_COOLDOWN_MS;
  m.mushroomSpell = weighted ? pickMushroomSpell(m.kind, rand)
    : (MUSHROOM_SPELLS[Math.floor(rand() * MUSHROOM_SPELLS.length)] ?? MUSHROOM_SPELLS[0]);
}

/** @param {*} s @param {*} m @param {number} now @param {() => number} rand */
function gardenPickup(s, m, now, rand) {
  if (s.garden.mushroomAt !== -1 || !canCharge(m, now) || m.on || m.lift || Math.abs(mid(m) - gardenLayout(s).pickup) > GARDEN_REACH) return false;
  s.garden.mushroomAt = 0;
  s.garden.crateAt = now + GARDEN_RECHARGE;
  growFromMushroom(s, m, now, rand, Boolean(s.unified));
  s.popSeq = (s.popSeq ?? 0) + 1;
  const spell = mushroomSpellOf(m);
  s.pops.push({ id: s.popSeq, x: gardenLayout(s).pickup, y: floorHeight(s) - 18,
    color: isBossSpell(spell) ? SPELLS[spell].color : SPELL_POP_COLOR[spell], kind: "grow", at: now });
  play(m, "happy", now);
  return true;
}

/** @param {*} s @param {*} m */
const gardenHead = (s, m) => (frameH(m.kind) - box(m).y) * mascotScale(s, m);

/** @param {*} s @param {*} m @param {number} now */
function gardenJump(s, m, now) {
  const { crate } = gardenLayout(s);
  m.lift = m.gardenTarget === "crate" ? clamp(crate.h - gardenHead(s, m), 0, GARDEN_JUMP) : GARDEN_JUMP;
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
      if (m.gardenTarget === "pickup") { m.hop = null; gardenPickup(s, m, now, rand); }
      else if (m.gardenTarget === "stairs") jumpStep(s, m, now);
      else gardenJump(s, m, now);
      break;
    case "rise": {
      const { crate, shelves } = gardenLayout(s);
      const head = gardenHead(s, m), center = mid(m);
      if (m.gardenTarget === "crate" && !g.crateAt && !g.mushroomAt
          && Math.abs(center - crate.x) <= GARDEN_REACH && m.lift + head >= crate.h - 0.01) {
        g.mushroomAt = now + GARDEN_SPROUT;
        play(m, "happy", now);
      }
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
  const pair = spellPair(s, now);
  const free = s.list.filter((/** @type {*} */ m) => !isPlain(m.kind) && idleFree(s, m) && !pair.includes(m) && !charmReady(m, now) && !leashedBy(s, m));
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
  if (g.mushroomAt > 0 && now >= g.mushroomAt) { g.mushroomAt = -1; changed = true; }
  if (g.crateAt && now >= g.crateAt) { g.crateAt = 0; changed = true; }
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
      const pair = spellPair(s, now);
      // A charged mascot stays on the floor for its cast, even before a partner is ready.
      const free = s.list.filter((/** @type {*} */ m) => !isPlain(m.kind) && !pair.includes(m) && !charmReady(m, now)
        && !m.hop && !m.warp && !m.held && !m.fall && !m.asleep && !m.walk && alone(s, m) && !performingSignature(m, trick) && !surfing(s, m, now) && !leashedBy(s, m));
      const eligible = g.mushroomAt === -1 ? free.filter((/** @type {*} */ m) => canCharge(m, now)) : free;
      if (eligible.length) {
        const { crate, pickup, shelves } = gardenLayout(s);
        const climbing = s.list.some((/** @type {*} */ m) => m.gardenTarget === "stairs");
        const takenCrate = s.list.some((/** @type {*} */ m) => m.gardenTarget === "crate");
        const takenPickup = s.list.some((/** @type {*} */ m) => m.gardenTarget === "pickup");
        const climb = !climbing && !s.quiet && !g.mushroomAt && now >= g.climbAt && shelves.length > 1 && floorHeight(s) >= FIELD_H - GROUND_DEPTH - 1;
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
          m.gardenTarget = g.mushroomAt === -1 && !takenPickup ? "pickup" : !g.mushroomAt && !g.crateAt && !takenCrate ? "crate" : "shelf";
          const candidates = shelves.length === 1 ? shelves : shelves.filter((sh) => sh.h <= GARDEN_JUMP);
          const open = candidates.filter((sh) => !s.list.some((o) => Math.abs(o.lift - sh.h) < 1));
          const sh = (open.length ? open : candidates)[g.turn % (open.length || candidates.length)];
          target = m.gardenTarget === "pickup" ? pickup : m.gardenTarget === "crate" ? crate.x : (sh.from + sh.to) / 2;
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
  const opener = s.charm;
  let changed = advanceCharm(s, now, visible);
  if (opener?.duelTarget && opener.landed && !s.charm && visible && !s.quiet && !s.muteMushroomFX && !s.lolOff) {
    const { casterRef: caster, duelTarget: target } = opener;
    // The reply is one decorative cast; it neither spends nor invents a charge.
    if (s.list.includes(caster) && s.list.includes(target) && charmFree(s, caster) && charmFree(s, target)) {
      const reply = pickSpell(isBossSpell(opener.spell) ? opener.spell : null, rand);
      castAimedCharm(s, target, caster, reply, now, true);
    }
  }
  changed = advanceSignature(s, now, visible) || changed;
  if (Array.isArray(s.pops) && s.pops.length) {
    const before = s.pops.length;
    s.pops = s.pops.filter((p) => now < p.at + POP_MS);
    if (s.pops.length !== before) changed = true;
  }
  for (const m of s.list) {
    if (m.charmShowUntil && now >= m.charmShowUntil) { m.charmShowUntil = 0; changed = true; }
    if (m.held) continue;
    if (m.hop && now >= m.hopAt) m.hopFrom = m.lift;
    if (m.walk && now >= m.walk.t0 + m.walk.ms) {
      if (m.charmSeeking) {
        const partner = s.list.find((/** @type {*} */ other) => other.kind === m.charmSeeking);
        if (partner && !partner.hop) partner.hopAt = Math.max(partner.hopAt, now + 350);
        if (s.garden) s.garden.next = Math.max(s.garden.next, now + 350);
        delete m.charmSeeking;
      }
      m.walk = null;
      const keepWalk = s.patrol && !m.warp && !encounterRole(s, m)
        && ((m.hop === "to" && m.patrolHop) || m.hop === "rise");
      if (!keepWalk) play(m, rest(s, m), now);
      changed = true;
    }
    if (m.until && now >= m.until) {
      // A slow projectile can outlast the target's cast reaction. Keep its lock
      // through that clip's natural end, but not if the target started a new action.
      const shot = s.charm;
      const locked = shot?.targetRef === m && shot.serial === m.serial && (m.clip === "ask" || shot.spell === "unleash");
      play(m, rest(s, m), now);
      if (locked) shot.serial = m.serial;
      m.slide = m.fall = false;
      changed = true;
    }
    if (m.bigUntil && now >= m.bigUntil) { m.scale = 1; m.bigUntil = 0; m.charmReady = false; changed = true; }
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
    changed = tickFieldMushroom(s, now, visible, rand) || changed;
    const gifted = giftBossMove(s, now, rand, visible);
    const played = advanceEncounter(s, now, rand, visible);
    return patrol(s, now, rand, visible) || gifted || played || changed;
  }
  if (s.garden) return tickGarden(s, now, rand, visible) || changed;
  if (s.bounce) {
    // The sidebar's strip is Mario: they walk to a shelf or a stone block, spring
    // up, butt a block open (it drops the mushroom it held) or stand on a shelf,
    // and drop back. Mushrooms from the pipe and the blocks are eaten on the way
    // and make them grow. No naps, no wandering.
    /** @param {number} f */
    const xOf = (f) => s.width * f;
    const pipe = mushroomPipe(s);
    const lift = (m) => (m.hopBlock != null
      ? Math.max(0, BLOCKS[m.hopBlock].h - frameH(m.kind) * mascotScale(s, m))
      : Math.min(SHELVES[m.hopShelf].h, Math.max(0, floorHeight(s) - frameH(m.kind) * mascotScale(s, m))));
    // A mushroom within reach of a walking one is eaten.
    const eat = (m, now) => {
      let ate = false;
      const c = (m.walk ? xAt(m, now) : m.x) + box(m).x + box(m).w / 2;
      s.ground = (s.ground ?? []).filter((gm) => {
        if ((gm.knocked && now < gm.knocked + ITEM_FALL) || Math.abs((gm.pipe ? pipe.x : xOf(gm.f)) - c) >= REACH) return true;
        if (!canCharge(m, now)) return true;
        if (gm.pipe) s.pipe.back = now + between(PIPE_BACK, rand());
        growFromMushroom(s, m, now, rand, Boolean(s.unified));
        s.popSeq = (s.popSeq ?? 0) + 1;
        (s.pops ??= []).push({ id: s.popSeq, x: c, y: Math.max(12, floorHeight(s) - 18), color: "#ffd477", kind: "grow", at: now });
        play(m, "happy", now);
        ate = true;
        return false;
      });
      return ate;
    };
    // The pipe grows one when it has none.
    if (now >= s.pipe.back && !(s.ground ?? []).some((gm) => gm.pipe)) {
      s.groundSeq = (s.groundSeq ?? 0) + 1;
      s.ground.push({ id: s.groundSeq, pipe: true, knocked: 0 });
      s.pipe.back = Number.MAX_SAFE_INTEGER;
      changed = true;
    }
    if (s.combat) {
      if (giftBossMove(s, now, rand, visible)) changed = true;
      if (advanceEncounter(s, now, rand, visible)) changed = true;
    }
    for (const m of [...s.list]) {
      if (m.asleep && !m.held) { awake(m, now, rand); play(m, "land", now); changed = true; }
      // A press or a drop owns `lift`: the bounce is over.
      if (m.hop && (m.held || m.fall)) m.hop = null;
      if (!m.held && (!m.hop || m.hop === "to") && (!m.warp || m.warp.phase === "approach") && eat(m, now)) changed = true;
      if (m.warp) { if (advanceWarp(s, m, now)) changed = true; continue; }
      if (encounterRole(s, m)) continue;
      if (m.hop === "to" && now >= m.hopAt) {
        m.hop = "rise";
        m.lift = lift(m);
        m.hopAt = now + HOP_MS;
        changed = true;
      } else if (m.hop === "rise" && now >= m.hopAt) {
        if (m.hopBlock != null) {
          // Head-butted: a closed block opens and drops the mushroom it held.
          const blk = s.blocks[m.hopBlock];
          if (blk.back <= now) {
            blk.open = now;
            blk.back = now + between(BLOCK_BACK, rand());
            if ((s.ground ?? []).filter((gm) => !gm.pipe).length < 2) {
              s.groundSeq = (s.groundSeq ?? 0) + 1;
              s.ground.push({ id: s.groundSeq, pipe: false, f: blk.f, h: blk.h, knocked: now });
            }
            play(m, "happy", now);
          }
          m.hop = "fall";
          m.lift = 0;
          m.hopAt = now + HOP_MS;
          changed = true;
        } else {
          m.hop = "stand";
          m.lift = lift(m);
          m.hopAt = now + between(HOP_STAND, rand());
          const c = mid(m);
          for (const it of s.items ?? []) {
            if (it.shelf !== m.hopShelf || it.back > now || Math.abs(xOf(it.f) - c) >= REACH) continue;
            it.knocked = now;
            it.back = now + between(ITEM_BACK, rand());
          }
          for (const mn of s.minis ?? []) {
            if (mn.shelf === m.hopShelf && mn.back <= now && Math.abs(xOf(mn.f) - c) < REACH) {
              mn.eaten = now;
              mn.back = now + between(MINI_BACK, rand());
              s.popSeq = (s.popSeq ?? 0) + 1;
              (s.pops ??= []).push({ id: s.popSeq, x: xOf(mn.f), y: Math.max(12, floorHeight(s) - SHELVES[mn.shelf].h - 14), color: "#5eead4", kind: "bug", at: now });
            }
          }
          play(m, "happy", now);
          changed = true;
        }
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
        if (isPlain(m.kind) || m.held || m.hop || m.warp || m.asleep || m.clip !== "idle" || !alone(s, m) || encounterRole(s, m) || now < m.hopAt) continue;
        const b = box(m), sc = mascotScale(s, m);
        const open = (s.blocks ?? []).flatMap((blk, j) => (blk.back <= now ? [j] : []));
        let to;
        if (open.length && rand() < BLOCK_CHANCE) {
          const j = open[Math.min(open.length - 1, Math.floor(rand() * open.length))];
          m.hopBlock = j;
          to = xOf(s.blocks[j].f);
        } else {
          // Only a shelf with room above it for a grown one.
          const fits = SHELVES.flatMap((sh, k) => (sh.h + frameH(m.kind) * sc <= floorHeight(s) ? [k] : []));
          const k = fits.length ? fits[Math.min(fits.length - 1, Math.floor(rand() * fits.length))] : 0;
          const sh = SHELVES[k], span = sh.to - sh.from;
          m.hopBlock = null;
          m.hopShelf = k;
          to = xOf((sh.from + sh.to) / 2 + (rand() - 0.5) * 0.4 * span);
        }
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

/** @param {*} s @param {number} at @param {boolean} visible */
function nextGardenAt(s, at, visible) {
  const g = s.garden;
  if (visible) {
    at = Math.min(at, s.warpAt);
    if (!gardenBusy(s)) at = Math.min(at, g.next);
    if (s.unified && !s.quiet && s.width >= PIPE_MIN_W && Number.isFinite(g.strollAt)) at = Math.min(at, g.strollAt);
  }
  if (g.mushroomAt > 0) at = Math.min(at, g.mushroomAt);
  if (g.crateAt > 0) at = Math.min(at, g.crateAt);
  for (const m of s.list) {
    if (m.warp) at = Math.min(at, m.warp.at);
    if (!m.held && m.hop) at = Math.min(at, m.hopAt);
    if (visible && isPlain(m.kind) && !m.held && !m.asleep && !m.walk && m.clip === "idle" && alone(s, m)) at = Math.min(at, m.strollAt ?? now);
  }
  return at;
}

// Hidden stages finish in-flight actions without scheduling ambient starts.
export function nextAt(s, now = Date.now(), visible = true) {
  if (!s.list.length) {
    let at = Infinity;
    for (const p of s.pops ?? []) at = Math.min(at, p.at + POP_MS);
    return at;
  }
  let at = Infinity;
  if (visible) {
    if (canCombat(s)) at = Math.min(s.encounterAt ?? Infinity, s.nextEncounterAt ?? Infinity, s.bossAt ?? Infinity);
    else if (!s.bounce) at = s.wanderAt;
  }
  if (s.signature) at = Math.min(at, s.signature.until, s.signature.at || Infinity);
  if (s.charm) at = Math.min(at, s.charm.at);
  if (s.patrol && (visible || s.fieldMushroom) && Number.isFinite(s.fieldMushroomAt)) at = Math.min(at, s.fieldMushroomAt);
  if (canCombat(s)) {
    for (const e of s.encounters ?? []) if (Number.isFinite(e.at)) at = Math.min(at, e.at);
  }
  if (visible && !s.garden && s.peerSpot && (s.warpPipes || s.panePipe) && Number.isFinite(s.crossWarpAt)) {
    at = Math.min(at, s.crossWarpAt);
  }
  for (const p of s.pops ?? []) at = Math.min(at, p.at + POP_MS);
  const pair = visible && s.patrol ? spellPair(s, now) : [];
  for (const m of s.list) {
    if (m.charmShowUntil > 0) at = Math.min(at, m.charmShowUntil);
    if (m.held) continue;
    if (m.walk) at = Math.min(at, m.walk.t0 + m.walk.ms);
    if ((m.scale ?? 1) > 1 && m.bigUntil) at = Math.min(at, m.bigUntil);
    if (m.until) at = Math.min(at, m.until);
    else if (m.asleep && m.clip === "sleep") at = Math.min(at, m.wakeAt);
    else if (visible && !s.bounce && !s.patrol && !m.asleep && !m.walk && m.clip === "idle" && alone(s, m) && !leashedBy(s, m)) at = Math.min(at, Math.max(m.napAt, now));
    if (visible && !s.patrol && !s.bounce && !s.garden && isPlain(m.kind) && !m.walk && !m.asleep && m.clip === "idle" && alone(s, m)) at = Math.min(at, m.strollAt ?? now);
    if (s.panePipe && m.warp) at = Math.min(at, m.warp.at);
    if (s.patrol && !m.warp && !encounterRole(s, m) && !leashedBy(s, m) && (m.hop || (visible && patrolReady(s, m, pair)))) at = Math.min(at, m.hopAt);
  }
  if (s.garden) return nextGardenAt(s, at, visible);
  // A bounce in progress or a rest between two: `hopAt` is the next one. A
  // knocked item needs a look when it hits the floor, and another when it is back.
  if (s.bounce) {
    if (visible && s.warpPipes) at = Math.min(at, s.warpAt);
    for (const m of s.list) {
      if (m.warp) { at = Math.min(at, m.warp.at); continue; }
      if (isPlain(m.kind) || m.held || m.asleep || encounterRole(s, m)
          || (!m.hop && !(visible && m.clip === "idle" && alone(s, m)))) continue;
      at = Math.min(at, m.hopAt);
    }
    for (const it of s.items ?? []) {
      if (it.back <= now) continue;
      at = Math.min(at, it.knocked && it.knocked + ITEM_FALL > now ? it.knocked + ITEM_FALL : it.back);
    }
    for (const mn of s.minis ?? []) if (mn.back > now) at = Math.min(at, mn.back);
    for (const gm of s.ground ?? []) if (gm.knocked && gm.knocked + ITEM_FALL > now) at = Math.min(at, gm.knocked + ITEM_FALL);
    for (const blk of s.blocks ?? []) if (blk.back > now) at = Math.min(at, blk.back);
    if (!(s.ground ?? []).some((gm) => gm.pipe)) at = Math.min(at, s.pipe.back);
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
