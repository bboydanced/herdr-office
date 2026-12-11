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
import { FIELD_H, GROUND_DEPTH, GROUND_PORTS, PANE_PORTAL_PORT, PIPE_MIN_W, SIDEBAR_PORTAL_PORT, WARP_MS, portalPort, portsAt, stagePorts } from "./pipes.js";
import { aimSpell, pickSpell } from "./spells.js";

export const KINDS = ["crab", "cat", "dragon", "whale", "llama", "grok"];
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
const PATROL_LIFT = 22;                      // a hop across the bare terminal strip
const PLAY_PAUSE = /** @type {[number, number]} */ ([4000, 8000]);
const PLAY_RETRY = 750;
const RECOIL = 16;
export const BOSS_MOVES = /** @type {const} */ (["dash", "shield", "stun", "volley"]);
const VOLLEY_SHOTS = 4;
export const CAST_READY = 48;                 // paint the cast at the hand before it flies
const HIT_SETTLE = 300;                       // the target's reaction before the next shot
const BOSS_PAUSE = /** @type {[number, number]} */ ([7000, 12000]);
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
export const MUSHROOM_MS = 20_000;            // mushroom growth wears off so sizes stay balanced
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
const height = (s, m) => (ART.h - 2 - box(m).y) * mascotScale(s, m);

// The stage needs this much height for all four in one tower.
const HEIGHTS = KINDS.map((kind) => ART.h - 2 - ART.species[kind].box.y);
export const STAGE_H = ART.h + HEIGHTS.reduce((a, b) => a + b, 0) - Math.min(...HEIGHTS);
// The terminal and panel strips keep room for four in a tower (the original
// roster) so two more mascots don't make them cover more of what is behind.
export const STRIP_H = ART.h + HEIGHTS.slice(0, 4).reduce((a, b) => a + b, 0) - Math.min(...HEIGHTS.slice(0, 4));

function makeMascot(kind, now, rand) {
  return {
    kind, x: 0, lift: 0, on: null, face: rand() < 0.5 ? "l" : "r", clip: "idle", serial: 0, until: 0,
    pokes: 0, lastPoke: 0, asleep: false, napAt: now + between(AWAKE, rand()), wakeAt: 0,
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
  const s = { ...saved, list: list.map((m) => ({ ...m, slide: false, fall: false })) };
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
  if (!Number.isFinite(s.popSeq)) s.popSeq = 0;
  const blocks = Array.isArray(s.blocks) && s.blocks.length === BLOCKS.length
    && s.blocks.every((b) => Number.isFinite(b.f) && Number.isFinite(b.h) && Number.isFinite(b.back));
  if (!blocks) s.blocks = BLOCKS.map((b) => ({ ...b, open: 0, back: 0 }));
  const rawEncounters = Array.isArray(s.encounters) ? s.encounters : (s.encounter ? [s.encounter] : []);
  s.encounters = rawEncounters.filter((e) => e && s.list.some((m) => m.kind === e.chaser) && s.list.some((m) => m.kind === e.runner));
  s.encounter = s.encounters[0] ?? null;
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
const rest = (s, m) => (m.asleep ? "sleep" : riderOf(s, m) ? "carry" : "idle");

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
  ground.forEach((m, i) => { m.x = start + slot * (i + 0.5) - box(m).x - box(m).w / 2; });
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
  if (was < room(s)) { spread(s); return true; }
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
  m.clip = clip;
  m.serial++;
  m.until = LOOPS.has(clip) ? 0 : now + ART.species[m.kind].clips[clip].ms;
}

// Stops a stroll or a hop where it got to horizontally.
function stop(s, m, now) {
  const enc = encounterOf(s, m);
  if (enc) finishEncounter(s, now, Math.random, enc);
  if ((canCombat(s) || s.garden) && m.hop) m.lift = 0;
  m.hop = null;
  delete m.gardenTarget;
  if (m.warp) { m.warp = null; m.lift = 0; }
  if (!m.walk) return;
  m.x = xAt(m, now);
  m.walk = null;
  if (m.clip === "walk") play(m, rest(s, m), now);
}

const awake = (m, now, rand) => { m.asleep = false; m.napAt = now + between(AWAKE, rand()); };

// ---- what you do to them ----

// A click. Woken, it sulks; else each poke within POKE_RESET of the last goes
// further: delight (or its own trick), a jiggle, a puzzled "?", a startled "!",
// and at the fifth it sulks and the count starts over.
export function poke(s, m, now, rand = Math.random) {
  stop(s, m, now);
  m.slide = m.fall = false;
  if (m.asleep) { awake(m, now, rand); m.pokes = 0; return play(m, "sulk", now); }
  awake(m, now, rand);
  if (now - m.lastPoke > POKE_RESET) m.pokes = 0;
  m.pokes++;
  m.lastPoke = now;
  const clip = m.pokes === 1 ? (rand() < 0.5 ? "special" : "happy") : ["jiggle", "ask", "wow", "sulk"][m.pokes - 2];
  if (m.pokes >= 5) m.pokes = 0;
  play(m, clip, now);
}

// Held still: hearts, even from a nap.
export function pet(s, m, now, rand = Math.random) {
  stop(s, m, now);
  m.slide = m.fall = false;
  awake(m, now, rand);
  m.pokes = 0;
  play(m, "pet", now);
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
  if (h && h.clip === "carry") play(h, rest(s, h), now);
  place(s);
}

// Following the pointer: `x` across, `lift` up from the ground, on the stage.
export function dragTo(s, m, x, lift) {
  const nx = clamp(x, lo(m), hi(s, m));
  if (nx > m.x + 0.5) m.face = "r"; else if (nx < m.x - 0.5) m.face = "l";
  m.x = nx;
  const above = towerFrom(s, m).slice(1).reduce((n, r) => n + height(s, r), 0);
  m.lift = clamp(lift, 0, Math.max(0, floorHeight(s) - ART.h * mascotScale(s, m) - above));
  place(s);
}

// Let go. Over the top of a tower (its middle within the top one's body), it
// lands on that one's head (waking it); else it falls to the ground and any
// tower it landed on slides aside, startled if awake.
export function drop(s, m, now, rand = Math.random) {
  m.held = false;
  const carried = towerFrom(s, m);
  const c = mid(m);
  const top = s.list.find((o) => !carried.includes(o) && !o.warp && !riderOf(s, o) && Math.abs(mid(o) - c) < box(o).w * 0.6);
  m.on = top ? top.kind : null;
  m.fall = true;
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
    if (o !== m && !o.asleep && !o.held) play(o, "wow", now);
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
function range(s, m, now) {
  const b = box(m), left = m.x + b.x;
  let min = 0, max = s.width - b.w;
  for (const o of grounded(s)) {
    if (o === m) continue;
    const ol = xAt(o, now) + box(o).x;
    if (ol < left) min = Math.max(min, ol + box(o).w + GAP);
    else max = Math.min(max, ol - GAP - b.w);
  }
  return [min, max];
}

// Now and then one mascot standing alone strolls somewhere between its
// neighbours, or shows off its trick.
function wander(s, now, rand) {
  const free = s.list.filter((m) => alone(s, m) && !m.held && !m.asleep && !m.walk && m.clip === "idle");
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
    && (force || (!m.lift && !encounterRole(s, m) && (!m.hop || m.hop === "to"))));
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
  /** @type {*[]} */
  const candidates = s.list.filter((/** @type {*} */ m) =>
    !m.held && !m.asleep && !m.fall && !m.warp && alone(s, m)
    && (force || (!m.lift && !encounterRole(s, m) && (!m.hop || m.hop === "to"))));
  const pick = candidates.map((/** @type {*} */ m) => {
    const x = portStandX(m, port);
    return { m, x, distance: Math.abs(xAt(m, now) - x) };
  }).sort((a, b) => a.distance - b.distance)[0];
  if (!pick) return false;
  const { m, x, distance } = pick;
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
  m.bossMove = transfer.bossMove ?? null;
  if (transfer.face === "l" || transfer.face === "r") m.face = transfer.face;
  m.pokes = Number.isFinite(transfer.pokes) ? transfer.pokes : 0;
  m.lastPoke = Number.isFinite(transfer.lastPoke) ? transfer.lastPoke : 0;
  m.serial = Number.isFinite(transfer.serial) ? transfer.serial : 0;
  const ports = stagePorts(s);
  if (ports.length > 0 && s.width >= PIPE_MIN_W) {
    const fallbackPort = s.warpPipes ? SIDEBAR_PORTAL_PORT : PANE_PORTAL_PORT;
    const portIndex = Number.isInteger(transfer.toPort) && ports[transfer.toPort]
      ? transfer.toPort
      : (ports[fallbackPort] ? fallbackPort : 0);
    const port = ports[portIndex];
    m.x = portStandX(m, port);
    m.lift = port.horizontal ? 0 : port.h - (port.hanging ? ART.h * mascotScale(s, m) : 0);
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
  const peers = s.peerSpots?.length ? s.peerSpots : (s.peerSpot ? [s.peerSpot] : []);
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
          bossMove: m.bossMove ?? null,
          face: m.face,
          pokes: m.pokes ?? 0,
          lastPoke: m.lastPoke ?? 0,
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
      m.lift = port.horizontal ? 0 : port.h - (port.hanging ? ART.h * mascotScale(s, m) : 0);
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

// One Boss move per mascot. A click cycles the slot; automatic gifts only fill empty ones.
/** @param {*} s @param {number} now */
export function enableBossMoves(s, now) {
  s.bossAt ??= now + 3500;
}

/** @param {*} s */
const canCombat = (s) => Boolean(s.patrol || s.combat);

/** @param {*} s @param {*} m */
export function cycleBossMove(s, m) {
  if (!canCombat(s)) return false;
  m.bossMove = BOSS_MOVES[(BOSS_MOVES.indexOf(m.bossMove) + 1) % BOSS_MOVES.length];
  return true;
}

/** @param {*} s @param {*} m */
function encounterOf(s, m) {
  const list = s.encounters ?? (s.encounter ? [s.encounter] : []);
  return list.find((/** @type {*} */ e) => e && (e.chaser === m.kind || e.runner === m.kind)) ?? null;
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

/** @param {*} s @param {number} now @param {() => number} rand @param {boolean} visible */
function giftBossMove(s, now, rand, visible) {
  if (!visible || !(now >= s.bossAt)) return false;
  s.bossAt = now + between(BOSS_PAUSE, rand());
  const eligible = s.list.filter((/** @type {*} */ m) => !m.bossMove && !m.held && !m.asleep && !m.warp && !encounterRole(s, m));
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
  const kinds = new Set(removing.flatMap((/** @type {*} */ e) => [e.chaser, e.runner]));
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
  for (;;) {
    const candidates = s.list.filter((/** @type {*} */ m) =>
      !m.held && !m.asleep && !m.lift && !m.fall && !m.slide && !m.warp && !encounterRole(s, m)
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
        armed: Boolean(a.m.bossMove || b.m.bossMove) });
    }
    // A held Boss move is worth waiting for: its pair goes before a nearer unarmed one.
    pairs.sort((x, y) => Number(y.armed) - Number(x.armed) || x.gap - y.gap);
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
  const half = Math.min(68, Math.max(20, s.width / 2 - 20));
  const center = clamp((mid(chaser) + mid(runner)) / 2, 18 + half, s.width - 18 - half);
  const stepMs = 180;
  for (const m of [chaser, runner]) {
    const front = m === chaser;
    if (m.bossMove === "volley") { m.bossMove = null; e.used[m.kind] = "volley"; }
    m.walk = { from: m.x, t0: now, ms: stepMs };
    const target = center + (front ? -1 : 1) * e.dir * half;
    m.x = clamp(target - (mid(m) - m.x), lo(m), hi(s, m));
    m.face = center > mid(m) ? "r" : "l";
    m.lift = 0;
    m.hop = null;
    play(m, "walk", now);
  }
  e.phase = "air";
  e.air = { step: "ready", turn, index: 0, shot: null, last: null };
  e.at = now + stepMs;
  syncEncounters(s);
}

// The mod's `volley` command: the two nearest free mascots start trading spells at once.
/** @param {*} s @param {number} now */
export function forceVolley(s, now) {
  if (!canCombat(s)) return false;
  if (!Array.isArray(s.encounters)) s.encounters = s.encounter ? [s.encounter] : [];
  const ready = s.list.filter((/** @type {*} */ m) => !m.held && !m.asleep && !m.lift && !m.fall && !m.slide && !m.warp && !encounterRole(s, m) && alone(s, m));
  if (ready.length < 2) return false;
  let a = ready[0], b = ready[1];
  for (const x of ready) for (const y of ready) {
    if (x !== y && Math.abs(mid(x) - mid(y)) < Math.abs(mid(a) - mid(b))) { a = x; b = y; }
  }
  if (mid(a) > mid(b)) [a, b] = [b, a];
  const enc = { id: ++s.encounterSeq || (s.encounterSeq = 1), chaser: a.kind, runner: b.kind, dir: 1, phase: "chase", used: {}, at: now };
  s.encounters.push(enc);
  startVolley(s, enc, a, b, now);
  return true;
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
    e.at = now + Math.max(0, a.shot.hit - CAST_READY);
  } else if (a.step === "flight") {
    const shield = to.bossMove === "shield";
    if (shield) { to.bossMove = null; e.used[to.kind] = "shield"; }
    play(to, shield ? "happy" : "wow", now);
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
    const casterY = floor - caster.lift - Math.round(12 * mascotScale(s, caster));
    const targetY = floor - target.lift - Math.round(12 * mascotScale(s, target));
    a.shot = { ...aimSpell(skill, { x: mid(caster), y: casterY }, { x: mid(target), y: targetY }), blocked: false };
    a.step = "charge";
    a.go = false;
    play(caster, "special", now);
    e.at = now + CAST_READY;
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
  if (visible && now >= spawnAt && startEncounter(s, now, rand)) changed = true;
  return changed;
}

// The terminal strip has no scenery: walk toward an edge, hop forward,
// and turn around when there is little room left in that direction.
/** @param {*} s @param {*} m */
const patrolReady = (s, m) => !m.held && !m.asleep && !m.walk && !m.warp && m.clip === "idle" && alone(s, m);

/** @param {*} s @param {number} now @param {() => number} rand @param {boolean} visible */
function patrol(s, now, rand, visible) {
  let changed = false;
  for (const m of s.list) {
    if (m.held || m.warp || encounterRole(s, m) || now < m.hopAt) continue;
    if (m.hop === "fall") {
      m.hop = null;
      m.hopAt = now + between(HOP_REST, rand());
    } else {
      let distance = APPROACH * HOP_MS / 1000, ms = HOP_MS;
      const available = () => m.face === "r" ? hi(s, m) - m.x : m.x - lo(m);
      if (m.hop === "to") {
        distance = Math.min(distance, available() / 2);
        m.hop = "rise";
        m.lift = clamp(s.h - ART.h * (m.scale ?? 1), 0, PATROL_LIFT);
      } else if (m.hop === "rise") {
        m.hop = "fall";
        m.lift = 0;
      } else {
        if (!visible || !patrolReady(s, m)) continue;
        if (available() < PATROL_LIFT) m.face = m.face === "r" ? "l" : "r";
        distance = Math.min(between([72, 140], rand()), available() / 2);
        ms = Math.max(220, Math.round(distance / APPROACH * 1000));
        m.hop = "to";
      }
      m.hopAt = now + ms;
      m.walk = { from: m.x, t0: now, ms };
      m.x = clamp(m.x + (m.face === "r" ? distance : -distance), lo(m), hi(s, m));
      play(m, "walk", now);
    }
    changed = true;
  }
  return changed;
}

// Sidebar garden: scenery and hit targets share the same point coordinates.
const GARDEN_SPROUT = 280;
const GARDEN_RECHARGE = 2400;
const GARDEN_JUMP = 48;
const GARDEN_REACH = 12;

/** @param {{width:number}} s */
export function gardenLayout(s) {
  const w = s.width;
  const shelves = [{ from: w * 0.49, to: w * 0.69, h: 26 }];
  if (w >= 240) shelves.push({ from: w * 0.72, to: w * 0.84, h: 42 });
  return { shelves, crate: { x: w * 0.36, h: 64 }, pickup: Math.min(w - 44, w * 0.72) };
}

/** @param {*} s @param {number} now */
export function openGarden(s, now) {
  const saved = s.garden;
  s.garden = {
    turn: 0, next: now + 800,
    // 0: empty; a positive deadline: sprouting; -1: ready at the tray.
    mushroomAt: Number.isFinite(saved?.mushroomAt) ? saved.mushroomAt : 0,
    crateAt: Number.isFinite(saved?.crateAt) ? saved.crateAt : 0,
  };
  for (const m of s.list) {
    if (m.hop) { stop(s, m, now); m.lift = 0; play(m, rest(s, m), now); }
  }
  place(s);
}

/** @param {*} s @param {*} m @param {number} now */
function gardenPickup(s, m, now) {
  if (s.garden.mushroomAt !== -1 || m.on || m.lift || Math.abs(mid(m) - gardenLayout(s).pickup) > GARDEN_REACH) return false;
  s.garden.mushroomAt = 0;
  s.garden.crateAt = now + GARDEN_RECHARGE;
  m.scale = Math.min(BIG, (m.scale ?? 1) + GROW);
  m.bigUntil = now + MUSHROOM_MS;
  s.popSeq = (s.popSeq ?? 0) + 1;
  s.pops.push({ id: s.popSeq, x: gardenLayout(s).pickup, y: floorHeight(s) - 18, color: "#ffd477", kind: "grow", at: now });
  play(m, "happy", now);
  return true;
}

/** @param {*} s @param {*} m */
const gardenHead = (s, m) => (ART.h - box(m).y) * mascotScale(s, m);

/** @param {*} s @param {*} m @param {number} now */
function gardenJump(s, m, now) {
  const { crate } = gardenLayout(s);
  m.lift = m.gardenTarget === "crate" ? clamp(crate.h - gardenHead(s, m), 0, GARDEN_JUMP) : GARDEN_JUMP;
  m.hop = "rise";
  m.hopAt = now + HOP_MS;
  play(m, "land", now);
}

/** @param {*} s @param {*} m @param {number} now */
function advanceGardenHop(s, m, now) {
  if (!m.hop || m.held || now < m.hopAt) return false;
  const g = s.garden, { crate, shelves } = gardenLayout(s);
  switch (m.hop) {
    case "to":
      if (m.gardenTarget === "pickup") { m.hop = null; gardenPickup(s, m, now); }
      else gardenJump(s, m, now);
      break;
    case "rise": {
      const head = gardenHead(s, m);
      if (m.gardenTarget === "crate" && !g.crateAt && !g.mushroomAt
          && Math.abs(mid(m) - crate.x) <= GARDEN_REACH && m.lift + head >= crate.h - 0.01) {
        g.mushroomAt = now + GARDEN_SPROUT;
        play(m, "happy", now);
      }
      m.lift = shelves.filter((sh) => m.lift >= sh.h && mid(m) >= sh.from && mid(m) <= sh.to).reduce((h, sh) => Math.max(h, sh.h), 0);
      m.hop = "fall";
      m.hopAt = now + HOP_MS;
      break;
    }
    case "stand":
      m.hop = "fall";
      m.hopAt = now + HOP_MS;
      m.lift = 0;
      break;
    case "fall":
      m.hop = m.lift ? "stand" : null;
      m.hopAt = now + 950;
      break;
  }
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
    else if (advanceGardenHop(s, m, now)) changed = true;
  }
  if (!s.list.length || gardenBusy(s)) return changed;
  if (now >= s.warpAt) {
    s.warpAt = now + CROSS_WARP_AGAIN;
    const to = visible && pickPeer(s, rand);
    if (to && s.list.length > 1 && sendToSpot(s, to, portalPort(to, "agents"), now, rand)) return true;
  }
  if (now < g.next) return changed;
  g.next = now + 1600;
  const free = s.list.filter((/** @type {*} */ m) => !m.held && !m.fall && !m.asleep && alone(s, m));
  if (!visible || !free.length || s.width < PIPE_MIN_W) return changed;
  const m = free[g.turn++ % free.length];
  const { crate, pickup, shelves } = gardenLayout(s);
  m.gardenTarget = g.mushroomAt === -1 ? "pickup" : !g.mushroomAt && !g.crateAt ? "crate" : "shelf";
  const sh = shelves[(g.turn - 1) % shelves.length];
  const target = m.gardenTarget === "pickup" ? pickup : m.gardenTarget === "crate" ? crate.x : (sh.from + sh.to) / 2;
  const x = clamp(m.x + target - mid(m), lo(m), hi(s, m));
  const ms = Math.max(180, Math.round(Math.abs(x - m.x) / APPROACH * 1000));
  m.walk = { from: m.x, t0: now, ms };
  m.face = x < m.x ? "l" : "r";
  m.x = x;
  m.hop = "to";
  m.hopAt = now + ms;
  play(m, "walk", now);
  return true;
}

// What is due by `now`: clips and strolls ending, naps starting and ending
// (only for one standing alone: a tower stays awake), a stroll. `visible`:
// the window shows, else nobody sets off. True if anything changed.
export function tick(s, now, rand = Math.random, visible = true) {
  let changed = false;
  if (Array.isArray(s.pops) && s.pops.length) {
    const before = s.pops.length;
    s.pops = s.pops.filter((p) => now < p.at + POP_MS);
    if (s.pops.length !== before) changed = true;
  }
  for (const m of s.list) {
    if (m.held) continue;
    if (m.walk && now >= m.walk.t0 + m.walk.ms) { m.walk = null; play(m, rest(s, m), now); changed = true; }
    if (m.until && now >= m.until) { play(m, rest(s, m), now); m.slide = m.fall = false; changed = true; }
    if ((m.scale ?? 1) > 1 && m.bigUntil && now >= m.bigUntil) { m.scale = 1; m.bigUntil = 0; changed = true; }
    if (!s.bounce && !s.patrol && !m.asleep && !m.walk && m.clip === "idle" && alone(s, m) && now >= m.napAt) {
      m.asleep = true; m.wakeAt = now + between(NAP, rand()); play(m, "sleep", now); changed = true;
    } else if (m.asleep && m.clip === "sleep" && now >= m.wakeAt) {
      awake(m, now, rand); play(m, "land", now); changed = true;
    }
  }
  if (s.patrol) {
    for (const m of [...s.list]) {
      if (m.warp && advanceWarp(s, m, now)) changed = true;
    }
    if (visible && s.panePipe && s.peerSpot && now >= s.crossWarpAt) {
      s.crossWarpAt = now + CROSS_WARP_AGAIN;
      const toSpot = pickPeer(s, rand);
      if (toSpot && (s.list.length >= 2 || (s.list.length === 1 && rand() < 0.35))
        && sendToSpot(s, toSpot, portalPort(toSpot, s.spot ?? "pane"), now, rand)) changed = true;
    }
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
      ? Math.max(0, BLOCKS[m.hopBlock].h - ART.h * mascotScale(s, m))
      : Math.min(SHELVES[m.hopShelf].h, Math.max(0, floorHeight(s) - ART.h * mascotScale(s, m))));
    // A mushroom within reach of a walking one is eaten.
    const eat = (m, now) => {
      let ate = false;
      const c = (m.walk ? xAt(m, now) : m.x) + box(m).x + box(m).w / 2;
      s.ground = (s.ground ?? []).filter((gm) => {
        if ((gm.knocked && now < gm.knocked + ITEM_FALL) || Math.abs((gm.pipe ? pipe.x : xOf(gm.f)) - c) >= REACH) return true;
        if (gm.pipe) s.pipe.back = now + between(PIPE_BACK, rand());
        m.scale = Math.min(BIG, (m.scale ?? 1) + GROW);
        m.bigUntil = now + MUSHROOM_MS;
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
        if (m.held || m.hop || m.warp || m.asleep || m.clip !== "idle" || !alone(s, m) || encounterRole(s, m) || now < m.hopAt) continue;
        const b = box(m), sc = mascotScale(s, m);
        const open = (s.blocks ?? []).flatMap((blk, j) => (blk.back <= now ? [j] : []));
        let to;
        if (open.length && rand() < BLOCK_CHANCE) {
          const j = open[Math.min(open.length - 1, Math.floor(rand() * open.length))];
          m.hopBlock = j;
          to = xOf(s.blocks[j].f);
        } else {
          // Only a shelf with room above it for a grown one.
          const fits = SHELVES.flatMap((sh, k) => (sh.h + ART.h * sc <= floorHeight(s) ? [k] : []));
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

/** @param {*} s @param {number} at */
function nextGardenAt(s, at) {
  const g = s.garden;
  if (!gardenBusy(s)) at = Math.min(at, g.next, s.warpAt);
  if (g.mushroomAt > 0) at = Math.min(at, g.mushroomAt);
  if (g.crateAt > 0) at = Math.min(at, g.crateAt);
  for (const m of s.list) {
    if (m.warp) at = Math.min(at, m.warp.at);
    if (!m.held && m.hop) at = Math.min(at, m.hopAt);
  }
  return at;
}

// When tick has something to do next.
export function nextAt(s) {
  if (!s.list.length) {
    let at = Infinity;
    for (const p of s.pops ?? []) at = Math.min(at, p.at + POP_MS);
    return at;
  }
  let at = canCombat(s) ? Math.min(s.encounterAt ?? Infinity, s.nextEncounterAt ?? Infinity, s.bossAt ?? Infinity) : s.bounce ? Infinity : s.wanderAt;
  if (canCombat(s)) {
    for (const e of s.encounters ?? []) if (Number.isFinite(e.at)) at = Math.min(at, e.at);
  }
  if (!s.garden && s.peerSpot && (s.warpPipes || s.panePipe) && Number.isFinite(s.crossWarpAt)) {
    at = Math.min(at, s.crossWarpAt);
  }
  for (const p of s.pops ?? []) at = Math.min(at, p.at + POP_MS);
  for (const m of s.list) {
    if (m.held) continue;
    if (m.walk) at = Math.min(at, m.walk.t0 + m.walk.ms);
    if ((m.scale ?? 1) > 1 && m.bigUntil) at = Math.min(at, m.bigUntil);
    if (m.until) at = Math.min(at, m.until);
    else if (m.asleep && m.clip === "sleep") at = Math.min(at, m.wakeAt);
    else if (!s.bounce && !s.patrol && !m.asleep && !m.walk && m.clip === "idle" && alone(s, m)) at = Math.min(at, m.napAt);
    if (s.panePipe && m.warp) at = Math.min(at, m.warp.at);
    if (s.patrol && !m.warp && !encounterRole(s, m) && (m.hop || patrolReady(s, m))) at = Math.min(at, m.hopAt);
  }
  if (s.garden) return nextGardenAt(s, at);
  // A bounce in progress or a rest between two: `hopAt` is the next one. A
  // knocked item needs a look when it hits the floor, and another when it is back.
  if (s.bounce) {
    const now = Date.now();
    if (s.warpPipes) at = Math.min(at, s.warpAt);
    for (const m of s.list) {
      if (m.warp) { at = Math.min(at, m.warp.at); continue; }
      if (m.held || m.asleep || encounterRole(s, m) || (!m.hop && !(m.clip === "idle" && alone(s, m)))) continue;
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
  for (const m of s.list) if (!m.held && !m.asleep && alone(s, m)) { stop(s, m, now); m.asleep = true; m.wakeAt = now + between(NAP, rand()); play(m, "sleep", now); }
}
export function wakeAll(s, now, rand = Math.random) {
  for (const m of s.list) if (m.asleep) { awake(m, now, rand); play(m, "land", now); }
}

// All four in one tower where the first stands (the mod's tower command).
export function towerAll(s, now, rand = Math.random) {
  if (!s.list.length) return;
  const [base, ...up] = s.list;
  for (const m of s.list) { stop(s, m, now); m.on = null; m.held = false; awake(m, now, rand); }
  up.forEach((m, i) => { m.on = (i ? up[i - 1] : base).kind; });
  for (const m of s.list) play(m, rest(s, m), now);
  separate(s, base);
}
