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

export const KINDS = ["crab", "cat", "dragon", "whale"];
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
const LOOPS = new Set(["idle", "carry", "walk", "sleep", "dangle"]);

const between = ([a, b], r) => a + (b - a) * r;
const box = (m) => ART.species[m.kind].box;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mid = (m) => m.x + box(m).x + box(m).w / 2;
// The height of its body, feet to the top of its head: where a rider stands.
const height = (m) => ART.h - 2 - box(m).y;

// The stage needs this much height for all four in one tower.
const HEIGHTS = KINDS.map((kind) => ART.h - 2 - ART.species[kind].box.y);
export const STAGE_H = ART.h + HEIGHTS.reduce((a, b) => a + b, 0) - Math.min(...HEIGHTS);

// A stage `width` x `h` points (0 until its size is known): all four, spread out.
export function stage(width, now, rand = Math.random, h = 0) {
  const list = KINDS.map((kind) => ({
    kind, x: 0, lift: 0, on: null, face: rand() < 0.5 ? "l" : "r", clip: "idle", serial: 0, until: 0,
    pokes: 0, lastPoke: 0, asleep: false, napAt: now + between(AWAKE, rand()), wakeAt: 0,
    walk: null, slide: false, fall: false, held: false,
  }));
  const s = { list, width, h, wanderAt: now + between(WANDER, rand()) };
  spread(s);
  return s;
}

// A stage saved as JSON, back as it was but with nobody mid-stroll, in hand or
// mid-clip; null if it isn't one.
export function revive(saved, now, rand = Math.random) {
  const list = saved?.list;
  if (!Array.isArray(list) || list.length !== KINDS.length || !KINDS.every((k) => list.some((m) => m?.kind === k))) return null;
  const s = { ...saved, list: list.map((m) => ({ ...m, walk: null, slide: false, fall: false, held: false })) };
  for (const m of s.list) if (m.on && !holderOf(s, m)) m.on = null;
  for (const m of s.list) play(m, rest(s, m), now);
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
    if (!b.held) b.lift = 0;
    const t = towerFrom(s, b);
    for (let i = 1; i < t.length; i++) {
      const h = t[i - 1], r = t[i];
      r.x = mid(h) - box(r).x - box(r).w / 2;
      r.lift = h.lift + height(h);
    }
  }
}

// ---- the stage ----

// Side by side towards the stage's right end (SLOT apart where there is room),
// clear of where the prompt's text starts.
const SLOT = 60;
function spread(s) {
  const ground = grounded(s), n = ground.length, slot = Math.min(s.width / n, SLOT), start = Math.max(0, s.width - slot * n - 12);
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

// Stops a stroll where it got to.
function stop(s, m, now) {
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
  const above = towerFrom(s, m).slice(1).reduce((n, r) => n + height(r), 0);
  m.lift = clamp(lift, 0, Math.max(0, s.h - ART.h - above));
  place(s);
}

// Let go. Over the top of a tower (its middle within the top one's body), it
// lands on that one's head (waking it); else it falls to the ground and any
// tower it landed on slides aside, startled if awake.
export function drop(s, m, now, rand = Math.random) {
  m.held = false;
  const carried = towerFrom(s, m);
  const c = mid(m);
  const top = s.list.find((o) => !carried.includes(o) && !riderOf(s, o) && Math.abs(mid(o) - c) < box(o).w * 0.6);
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

// Now and then one mascot standing alone strolls somewhere between its
// neighbours, or shows off its trick.
function wander(s, now, rand) {
  const free = s.list.filter((m) => alone(s, m) && !m.held && !m.asleep && !m.walk && m.clip === "idle");
  if (!free.length || s.width <= 0) return false;
  const m = free[Math.floor(rand() * free.length)];
  if (rand() < 0.3) { play(m, "special", now); return true; }
  const b = box(m), left = m.x + b.x;
  let min = 0, max = s.width - b.w;
  for (const o of grounded(s)) {
    if (o === m) continue;
    const ol = xAt(o, now) + box(o).x;
    if (ol < left) min = Math.max(min, ol + box(o).w + GAP);
    else max = Math.min(max, ol - GAP - b.w);
  }
  const to = min + (Math.max(min, max) - min) * rand();
  if (Math.abs(to - left) < 8) { m.face = m.face === "r" ? "l" : "r"; play(m, "idle", now); return true; }
  m.walk = { from: m.x, t0: now, ms: Math.round((Math.abs(to - left) / SPEED) * 1000) };
  m.face = to > left ? "r" : "l";
  m.x = to - b.x;
  play(m, "walk", now);
  return true;
}

// What is due by `now`: clips and strolls ending, naps starting and ending
// (only for one standing alone: a tower stays awake), a stroll. `visible`:
// the window shows, else nobody sets off. True if anything changed.
export function tick(s, now, rand = Math.random, visible = true) {
  let changed = false;
  for (const m of s.list) {
    if (m.held) continue;
    if (m.walk && now >= m.walk.t0 + m.walk.ms) { m.walk = null; play(m, rest(s, m), now); changed = true; }
    if (m.until && now >= m.until) { play(m, rest(s, m), now); m.slide = m.fall = false; changed = true; }
    if (!m.asleep && !m.walk && m.clip === "idle" && alone(s, m) && now >= m.napAt) {
      m.asleep = true; m.wakeAt = now + between(NAP, rand()); play(m, "sleep", now); changed = true;
    } else if (m.asleep && m.clip === "sleep" && now >= m.wakeAt) {
      awake(m, now, rand); play(m, "land", now); changed = true;
    }
  }
  if (now >= s.wanderAt) {
    s.wanderAt = now + between(WANDER, rand());
    if (visible && wander(s, now, rand)) changed = true;
  }
  return changed;
}

// When tick has something to do next.
export function nextAt(s) {
  let at = s.wanderAt;
  for (const m of s.list) {
    if (m.held) continue;
    if (m.walk) at = Math.min(at, m.walk.t0 + m.walk.ms);
    if (m.until) at = Math.min(at, m.until);
    else if (m.asleep && m.clip === "sleep") at = Math.min(at, m.wakeAt);
    else if (!m.asleep && !m.walk && m.clip === "idle" && alone(s, m)) at = Math.min(at, m.napAt);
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
  const [base, ...up] = s.list;
  for (const m of s.list) { stop(s, m, now); m.on = null; m.held = false; awake(m, now, rand); }
  up.forEach((m, i) => { m.on = (i ? up[i - 1] : base).kind; });
  for (const m of s.list) play(m, rest(s, m), now);
  separate(s, base);
}
