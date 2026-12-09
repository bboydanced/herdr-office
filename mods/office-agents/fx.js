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

  // Every effect but `except` once, unseen: an image takes a moment to load the first time.
  preload(except = []) {
    return Object.keys(FX).filter((name) => !except.includes(name))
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

// The boss between jobs (the band in main.js). Every BOSS_EVERY ms (at
// random in the range) while it is free and in view, energy gathers in its
// hands (`charging`, which you click); your click, or BOSS_WAIT later its
// own, lets go one of BOSS_SKILLS, never the same twice running. Three renders
// a cast and none in between; `cast` also comes on a right-click (asked).
export const BOSS_SKILLS = ["arcane-missiles", "chain-lightning", "ice-lance-throw", "level-up"];
export const BOSS_CHARGE = "boss-charge";
export const BOSS_FX = [...BOSS_SKILLS, BOSS_CHARGE];
export const BOSS_EVERY = [120000, 240000];
export const BOSS_WAIT = 20000;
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
