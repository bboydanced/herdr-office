// Pixel effects on what you do: pixelfx's (github.com/patch-gg/pixelfx, MIT;
// see NOTICE), rendered beforehand by tools/build-fx.mjs to animated WebP
// that Herdr plays natively, looping. The script draws
// one when something happens and takes it down as its last frame ends, before
// it starts over: two renders an effect, and no work in between (every redraw
// of a mod redraws the whole window).
import { div, image } from "gpui-kit";
import { FX } from "./fx/assets.js";

const DIR = "mods/office-agents/fx";
// At most this many at once; one at a time in a place.
export const FX_MAX = 4;
// Taken down this many ms before its end: into its last frame (a fade), not
// round to its first.
export const FX_END = 50;

// The effect each change plays (see officeChanges).
export const PLAYS = {
  space: "spawn-portal", // a space opened: its rug
  pane: "respawn-beam", // a terminal opened: its desk
  agent: "blink-in", // an agent started in a terminal: its desk
  prompt: "spell-charge", // an agent set to work (a prompt sent): its desk
  focus: "collect-burst", // gone to a desk (a click, a key): the desk
  closePane: "poof", // a terminal closed: its tab's cubicle
  closeTab: "poof", // a tab closed: its space's rug
  agentGone: "soul-rise", // an agent quit, its terminal still open: its desk
};

export class Effects {
  // `quiet(asked)`: none now (effects off, nobody looking); `asked`: one you
  // asked for, which only effects off stops.
  constructor(quiet = () => false, max = FX_MAX) {
    this.quiet = quiet;
    this.max = max;
    this.on = new Map(); // key -> { name, n }
    this.n = 0;
  }

  // Play `name` at `key` (the place's own, "pane:…"); false when quiet,
  // unknown, one is already there or FX_MAX are. `asked`: you asked for it
  // (see quiet). From render it shows in that render; elsewhere, notify after.
  play(cx, name, key, asked = false) {
    const fx = FX[name];
    if (!fx || this.quiet(asked) || this.on.has(key) || this.on.size >= this.max) return false;
    const n = ++this.n;
    this.on.set(key, { name, n });
    cx.timer.after(Math.max(0, fx.ms - FX_END), (cx) => { if (this.on.get(key)?.n === n) { this.on.delete(key); cx.notify(); } });
    return true;
  }

  // The effect playing at `key`, or null.
  playing(key) {
    return this.on.get(key)?.name ?? null;
  }

  // What plays at `key`, drawn around a point of its holder: across, `x`
  // points from its left, else its middle; up and down, `top` points from its
  // top, else `bottom` from its bottom. `scale` it (pixel art keeps best at 1).
  // [] or one node, for `.children()`.
  at(key, opts = {}) {
    const p = this.on.get(key);
    return p ? [place(p.name, `fx-${p.n}`, opts)] : [];
  }

  // Every effect (or those `only`) but `except` once, unseen: an image takes
  // a moment to load the first time.
  preload(except = [], only = Object.keys(FX)) {
    return only.filter((name) => FX[name] && !except.includes(name))
      .map((name) => image(`${DIR}/${name}.webp`).id(`fx-pre-${name}`).absolute().left(0).top(0).size(1).opacity(0.01));
  }
}

// Effect `name` as image `id`, drawn around a point (see Effects.at).
export function place(name, id, { x = null, top = null, bottom = 0, scale = 1 } = {}) {
  const fx = FX[name];
  const img = image(`${DIR}/${name}.webp`).id(id).absolute()
    .left(-Math.round(fx.ox * scale)).top(-Math.round(fx.oy * scale)).w(Math.round(fx.w * scale)).h(Math.round(fx.h * scale));
  const point = div().relative().w(0).h(0).child(img);
  const box = div().absolute().h(0);
  const placed = top === null ? box.bottom(bottom) : box.top(top);
  return x === null ? placed.left(0).right(0).flex().justify_center().child(point) : placed.left(x).w(0).child(point);
}

// The boss, on its own (the band in main.js). Every BOSS_EVERY ms (at random
// in the range) while it is free (at work or not, only not waiting for you)
// and in view, energy gathers in its hands (`charging`; a click lets it go
// now); BOSS_WAIT later it lets go one of BOSS_SKILLS itself, never the same
// twice running. Three renders a cast and none in between; `cast` also comes
// on a right-click (asked).
export const BOSS_SKILLS = ["arcane-missiles", "chain-lightning", "ice-lance-throw", "level-up"];
export const BOSS_CHARGE = "boss-charge";
export const BOSS_FX = [...BOSS_SKILLS, BOSS_CHARGE];
export const BOSS_EVERY = [45000, 90000];
export const BOSS_WAIT = 2400;
const BOSS_KEY = "boss";

export class BossSkills {
  // `fx`: the Effects it plays in; `free()`: free and in view.
  constructor(fx, free, rand = Math.random) {
    this.fx = fx;
    this.free = free;
    this.rand = rand;
    this.charging = false;
    this.last = null;
    this.gen = 0; // the one timer that counts; a newer one drops the rest
  }

  // The next charge, BOSS_EVERY from now.
  start(cx) {
    const [lo, hi] = BOSS_EVERY;
    this.after(cx, lo + this.rand() * (hi - lo), (cx) => this.charge(cx));
  }

  after(cx, ms, then) {
    const gen = ++this.gen;
    cx.timer.after(ms, (cx) => { if (gen === this.gen) then(cx); });
  }

  charge(cx) {
    if (!this.free()) return this.start(cx);
    this.charging = true;
    cx.notify();
    this.after(cx, BOSS_WAIT, (cx) => {
      if (this.free()) return this.cast(cx);
      this.charging = false;
      cx.notify();
      this.start(cx);
    });
  }

  // A skill now: `name`, else one at random. False when none plays (effects
  // off, nobody looking unless `asked`, one playing).
  cast(cx, name = null, asked = false) {
    const pool = BOSS_SKILLS.filter((s) => s !== this.last);
    const pick = name ?? pool[Math.min(pool.length - 1, Math.floor(this.rand() * pool.length))];
    const was = this.charging;
    this.charging = false;
    const ok = this.fx.play(cx, pick, BOSS_KEY, asked);
    if (ok) this.last = pick;
    if (ok || was) cx.notify();
    this.start(cx);
    return ok;
  }

  // What the boss does: the skill it casts, BOSS_CHARGE, or null.
  doing() {
    return this.fx.playing(BOSS_KEY) ?? (this.charging ? BOSS_CHARGE : null);
  }

  // The skill it casts, drawn round a point of the band: `hand`, or for
  // level-up `feet` (see Effects.at).
  at(hand, feet) {
    return this.fx.at(BOSS_KEY, this.fx.playing(BOSS_KEY) === "level-up" ? feet : hand);
  }
}

// Now and then a click in a view (a button, a row) brings a little surprise
// where it landed: one in LUCK_ODDS, never two within LUCK_GAP, never the same
// twice running. Heard as the left button comes up on the view's root (a
// button that keeps its press from the window still lets that through). Only
// one as tall as the view (at half size if none is), kept inside it; none in
// a strip too low for any. Two renders a surprise, none per click.
export const LUCKY = ["collect-burst", "confetti", "achievement", "healing-bloom", "feather-burst", "coin-collect"];
export const LUCK_ODDS = 4;
export const LUCK_GAP = 12000;
const LUCK_KEY = "luck", LUCK_LOAD = 8000;

export class Lucky {
  // `fx`: the Effects it plays in (its quiet() holds here too).
  constructor(fx, rand = Math.random, now = Date.now) {
    this.fx = fx;
    this.rand = rand;
    this.now = now;
    this.when = -Infinity;
    this.last = null;
    this.spot = null; // where the one playing is drawn (Effects.at)
    this.load = null; // preloading: not yet, now (true), done (false)
  }

  // A click, as the root's on_mouse_up has it (`local_position`, `bounds`:
  // the root's, in window px: `zoom` of a point). True when one plays.
  press(cx, e, zoom = 1) {
    const at = e?.local_position, b = e?.bounds;
    if (!at || !b || this.now() - this.when < LUCK_GAP || this.rand() * LUCK_ODDS >= 1) return false;
    const p = { x: at.x / zoom, y: at.y / zoom }, box = { width: b.width / zoom, height: b.height / zoom };
    const fits = (k) => LUCKY.filter((n) => n !== this.last && FX[n] && FX[n].h * k <= box.height);
    const k = fits(1).length ? 1 : 0.5;
    const pool = fits(k);
    if (!pool.length) return false;
    const name = pool[Math.min(pool.length - 1, Math.floor(this.rand() * pool.length))];
    if (!this.fx.play(cx, name, LUCK_KEY)) return false;
    const fx = FX[name];
    const inside = (v, size, room) => Math.max(0, Math.min(Math.max(0, room - size), v));
    const left = inside(p.x - fx.ox * k, fx.w * k, box.width), top = inside(p.y - fx.oy * k, fx.h * k, box.height);
    this.spot = { x: Math.round(left + fx.ox * k), top: Math.round(top + fx.oy * k), scale: k };
    this.when = this.now();
    this.last = name;
    cx.notify();
    return true;
  }

  // The one playing, for the root's `.children()`: [] or one node.
  at() {
    return this.spot ? this.fx.at(LUCK_KEY, this.spot) : [];
  }

  // From the first render for LUCK_LOAD ms, each one loading unseen (a view
  // that preloads every effect already doesn't need it).
  preload(cx) {
    if (this.load === null) {
      this.load = true;
      cx.timer.after(LUCK_LOAD, (cx) => { this.load = false; cx.notify(); });
    }
    return this.load ? this.fx.preload([], LUCKY) : [];
  }

  // A view's whole root, `inner`, in a box of its own that hears its clicks
  // and draws what plays over it.
  wrap(cx, inner, zoom = 1) {
    return div().id("lucky").relative().size_full().min_w(0).min_h(0).flex().flex_col()
      .on_mouse_up("left", (e, cx) => { this.press(cx, e, zoom); })
      .child(inner).children(this.preload(cx)).children(this.at());
  }
}

// Bugs on the office floor (the panel, main.js). Now and then, BUG_EVERY ms
// apart (at random in the range) while the office shows, one of BUGS crawls
// in, at most BUG_MAX at once. Each wanders a path of its own (two native
// loops: no renders) and leaves after BUG_STAY. A press on one, either
// button, squashes it: it goes up in one of BUG_DEATH where it is, the boss
// lets a skill go (`onSquash`), and the press goes no further, so the desk
// under it stays as it was. Two renders a bug, two a squash.
export const BUGS = ["bug-slime", "bug-bat", "bug-ghost", "bug-eyeball"];
export const BUG_DEATH = ["poof", "soul-rise"];
export const BUG_EVERY = [20000, 45000];
export const BUG_MAX = 3;
export const BUG_STAY = 60000;
// How far a bug's feet keep in from the floor's edges, and below its top (the header).
export const BUG_EDGE = 28, BUG_TOP = 70;

export class BugHunt {
  // `fx`: the Effects deaths play in; `free()`: the office in view.
  constructor(fx, free, onSquash = () => {}, rand = Math.random) {
    this.fx = fx;
    this.free = free;
    this.onSquash = onSquash;
    this.rand = rand;
    this.bugs = []; // { id, kind, x, y: { from, to, period }, dying }
    this.n = 0;
    this.box = null; // the floor's size, in points (its on_size_change)
    this.hit = false; // a left press just squashed one: its release is no click
  }

  // The next bug, BUG_EVERY from now.
  start(cx) {
    const [lo, hi] = BUG_EVERY;
    cx.timer.after(lo + this.rand() * (hi - lo), (cx) => this.spawn(cx));
  }

  pick(list) {
    return list[Math.min(list.length - 1, Math.floor(this.rand() * list.length))];
  }

  // One crawls in, if there's room and someone looks. True when one did.
  spawn(cx) {
    this.start(cx);
    const kinds = BUGS.filter((k) => FX[k]), box = this.box;
    if (!kinds.length || !box || this.bugs.filter((b) => !b.dying).length >= BUG_MAX || !this.free()) return false;
    const x0 = BUG_EDGE, x1 = box.width - BUG_EDGE, y0 = BUG_TOP, y1 = box.height - BUG_EDGE;
    if (x1 - x0 < 40 || y1 - y0 < 40) return false;
    // A way back and forth between two points, at 18 to 32 points a second.
    const leg = (lo, hi) => {
      const from = Math.round(lo + this.rand() * (hi - lo)), to = Math.round(lo + this.rand() * (hi - lo));
      return { from, to, period: Math.max(3000, Math.round((Math.abs(to - from) * 2000) / (18 + this.rand() * 14))) };
    };
    const bug = { id: ++this.n, kind: this.pick(kinds), x: leg(x0, x1), y: leg(y0, y1), dying: null };
    this.bugs.push(bug);
    cx.timer.after(BUG_STAY, (cx) => {
      if (bug.dying || !this.bugs.includes(bug)) return;
      this.bugs = this.bugs.filter((b) => b !== bug);
      cx.notify();
    });
    cx.notify();
    return true;
  }

  // The left button came up on the floor: true when it was the press that
  // squashed one (not a click, then).
  swallow() {
    const was = this.hit;
    this.hit = false;
    return was;
  }

  // A press on bug `id`: true when it was there to squash.
  squash(cx, id) {
    const bug = this.bugs.find((b) => b.id === id && !b.dying);
    if (!bug) return false;
    const death = this.pick(BUG_DEATH);
    if (this.fx.play(cx, death, `bug:${id}`, true)) bug.dying = death;
    else this.bugs = this.bugs.filter((b) => b !== bug);
    this.onSquash(cx);
    cx.notify();
    return true;
  }

  // The bugs, for the floor's `.children()`: a squashed one in its death,
  // drawn on the same path, until that ends.
  draw() {
    this.bugs = this.bugs.filter((b) => !b.dying || this.fx.playing(`bug:${b.id}`) === b.dying);
    return this.bugs.map((b) => {
      const name = b.dying ?? b.kind, fx = FX[name];
      const img = image(`${DIR}/${name}.webp`).id(`bug-img-${b.id}-${name}`).absolute();
      const body = b.dying
        ? img.left(-fx.ox).top(-fx.oy).w(fx.w).h(fx.h)
        : div().id(`bug-hit-${b.id}`).absolute().left(-fx.ox).top(-fx.oy).w(fx.w).h(fx.h).cursor_pointer()
          .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); this.hit = true; this.squash(cx, b.id); })
          .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.squash(cx, b.id); })
          .child(img.left(0).top(0).w(fx.w).h(fx.h));
      return div().id(`bug-${b.id}`).absolute().left(b.x.from).top(b.y.from).w(0).h(0)
        .loop("left", { from: b.x.from, to: b.x.to, period: b.x.period })
        .child(div().id(`bug-y-${b.id}`).absolute().left(0).top(0).w(0).h(0)
          .loop("top", { from: 0, to: b.y.to - b.y.from, period: b.y.period })
          .child(body));
    });
  }
}

// What the office is now, to tell what changed (officeChanges): the spaces
// with their tabs, the panes, the agents, the pane you are in, and the
// machines whose spaces are all read.
export function officeSnapshot(spaces, panes, agents, focus, machines) {
  return {
    spaces: new Map((spaces ?? []).map((s) => [s.id, s.machine ?? null])),
    tabs: new Map((spaces ?? []).flatMap((s) => (s.tabs ?? []).map((c) => [c.id, s.id]))),
    panes: new Map((panes ?? []).filter((p) => p.terminal).map((p) => [p.pane, p.tab])),
    agents: new Map((agents ?? []).map((a) => [a.address, { pane: a.pane, status: a.status }])),
    focus: focus ?? null,
    known: new Set((machines ?? []).map((m) => m.name ?? null)),
    ready: new Set((machines ?? []).filter((m) => m.layout === "ready").map((m) => m.name ?? null)),
  };
}

// What you did between two snapshots, as effects: [{ name, key }]. A space's
// own tabs and panes come and go with it (its effect says it all), and none
// of a machine's that wasn't read before and after (one loading or going away;
// a machine not listed counts as read).
export function officeChanges(a, b) {
  const out = [];
  const play = (kind, key) => out.push({ name: PLAYS[kind], key });
  const read = (s, m) => !s.known.has(m) || s.ready.has(m);
  const steady = (space) => {
    const m = b.spaces.get(space) ?? a.spaces.get(space);
    return read(a, m) && read(b, m);
  };
  const spaceOfPane = (s, pane) => s.tabs.get(s.panes.get(pane));
  for (const [id] of b.spaces) if (!a.spaces.has(id) && steady(id)) play("space", `space:${id}`);
  const fresh = new Set();
  for (const [pane, tab] of b.panes) {
    if (a.panes.has(pane)) continue;
    fresh.add(pane);
    const space = b.tabs.get(tab);
    if (a.spaces.has(space) && steady(space)) play("pane", `pane:${pane}`);
  }
  let closed = false;
  for (const [pane, tab] of a.panes) {
    if (b.panes.has(pane)) continue;
    closed = true;
    if (b.tabs.has(tab) && steady(a.tabs.get(tab))) play("closePane", `tab:${tab}`);
  }
  for (const [tab, space] of a.tabs) if (!b.tabs.has(tab) && b.spaces.has(space) && steady(space)) play("closeTab", `space:${space}`);
  for (const [address, now] of b.agents) {
    const was = a.agents.get(address);
    if (!now.pane || !b.panes.has(now.pane) || !steady(spaceOfPane(b, now.pane))) continue;
    if (!was) { if (!fresh.has(now.pane)) play("agent", `pane:${now.pane}`); }
    else if (now.status === "working" && was.status !== "working") play("prompt", `pane:${now.pane}`);
  }
  for (const [address, was] of a.agents) {
    if (!b.agents.has(address) && was.pane && b.panes.has(was.pane) && steady(spaceOfPane(b, was.pane))) play("agentGone", `pane:${was.pane}`);
  }
  if (b.focus && b.focus !== a.focus && !fresh.has(b.focus) && !closed && b.panes.has(b.focus)) play("focus", `pane:${b.focus}`);
  return out;
}
