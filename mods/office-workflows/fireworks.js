// Fireworks over the boss's office, after pixelfx's "Firework burst"
// (github.com/patch-gg/pixelfx, MIT; see NOTICE): a shell climbs, slows and
// bursts in a flare into pink stars round a gold core; they trail, droop under
// gravity, crackle into white pops and leave glitter falling. Drawn in blocks
// and moved only by native transitions: the show is drawn once at rest (`go`
// false), then once more with `go` true, and from there every block glides to
// its target on its own delay, without the script. Take it down after showMs().
import { div } from "gpui-kit";

// pixelfx's palettes, dark to white: the stars' pink and the core's gold.
export const PINK = ["#3d0a33", "#701560", "#b0228f", "#f53cd1", "#ff86e6", "#ffd2f6", "#ffffff"];
export const GOLD = ["#4a2c08", "#86520c", "#c48412", "#f0b424", "#ffe066", "#fff6c4", "#ffffff"];
// Its numbers (seconds and its pixels): the climb, its height, drag and gravity on the stars.
const RISE = 420, Y0 = 72, DRAG = 2.6, G = 88;
// Its pixels to points; a star's head, in points.
const K = 0.65, HEAD = 2;
// Drag's exponential slows sooner than "ease-out": a star covers its throw in this share of its life.
const SPREAD = 0.6;
// The longest a star burns (ms), and the crackle after it.
const LIFE_MAX = 1900, CRACKLE = 320;
// The trail: copies of the head on its path, `lag` ms behind.
const TRAIL = [{ lag: 40, size: 2, shade: 4, alpha: 0.9 }, { lag: 90, size: 2, shade: 3, alpha: 0.6 }];

// The show over the boss's band, `width` points wide: a burst over the window
// at the boss's shoulder (the shell climbs beside it, not through its face),
// then smaller ones over the wall, as many as there is room for.
export const showBursts = (width) => [
  { x: 82, y: 26, at: 0, seed: 9 },
  ...(width >= 300 ? [{ x: Math.round(Math.min(width - 70, 140 + width * 0.25)), y: 30, at: 500, seed: 23, size: 0.9 }] : []),
  ...(width >= 460 ? [{ x: Math.round(width * 0.8), y: 20, at: 900, seed: 41, size: 0.8 }] : []),
  ...(width >= 600 ? [{ x: Math.round(width * 0.36), y: 16, at: 1250, seed: 57, size: 0.75 }] : []),
];

// How long a show of these bursts runs, in ms, until its last speck is out.
export const showMs = (bursts) => Math.max(0, ...bursts.map((b) => (b.at ?? 0) + RISE + LIFE_MAX + CRACKLE));

// A show anywhere, `w` x `h` points: two to four bursts (as the width has
// room) in the upper part of it, one per slot across it, fired in a shuffled
// order over LATEST ms, the first full size and the rest smaller. The same
// seed and size, the same show.
const LATEST = 1400;
export function randomBursts(seed, w, h) {
  const R = seeded(seed);
  const n = w < 260 ? 2 : w < 600 ? 3 : 4;
  const slots = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  return slots.map((slot, i) => ({
    x: Math.round(w * (0.12 + (0.76 * (slot + 0.25 + 0.5 * R())) / n)),
    y: Math.round(Math.max(24, Math.min(h - 60, 26 + h * 0.3 * R()))),
    at: i ? Math.round(((LATEST * i) / (n - 1)) * (0.75 + 0.25 * R())) : 0,
    size: i ? Math.round((0.72 + 0.23 * R()) * 100) / 100 : 1,
    seed: Math.floor(R() * 999983) + 1,
  }));
}
// The longest a random show runs.
export const RANDOM_MS = showMs([{ at: LATEST }]);

// A show that goes on and on (Ambient), `w` x `h` points: two or three small
// light bursts anywhere but the very edges, one after another.
export function ambientBursts(seed, w, h) {
  const R = seeded(seed);
  const n = w < 200 ? 1 : h > 420 ? 3 : 2;
  return Array.from({ length: n }, (_, i) => ({
    x: Math.round(w * (0.15 + 0.7 * R())),
    y: Math.round(Math.max(24, Math.min(h - 70, 30 + (h - 100) * R()))),
    at: i ? Math.round(i * (700 + 500 * R())) : 0,
    size: Math.round((0.55 + 0.25 * R()) * 100) / 100,
    seed: Math.floor(R() * 999983) + 1,
    lite: true,
  }));
}

// The same on a small stage `w` x `h` (a window's glass, a strip by a sign):
// one or two light bursts as big as its height allows, between `left` and
// `right` (shares of the width), in its upper half.
export function stageBursts(seed, w, h, left = 0.15, right = 0.85) {
  const R = seeded(seed);
  const size = Math.max(0.3, Math.min(0.6, h / 110));
  const n = (right - left) * w < 120 && R() < 0.5 ? 1 : 2;
  return Array.from({ length: n }, (_, i) => ({
    x: Math.round(w * (left + (right - left) * R())),
    y: Math.round(h * (0.3 + 0.25 * R())),
    at: i ? Math.round(600 + 600 * R()) : 0,
    size: Math.round(size * (0.9 + 0.2 * R()) * 100) / 100,
    seed: Math.floor(R() * 999983) + 1,
    lite: true,
  }));
}

// Fireworks on and on over a view: a show (`plan`: ambientBursts, or a
// stage's), and once it is out the next, two renders a show (drawn at rest,
// set going; the next one's first is the last one's end). `quiet()` (fireworks
// off, the view hidden) holds it, looking again every AMBIENT_WAIT ms. Give it
// the view's size (its root's on_size_change, or a stage's own), start it from
// init (each view a little apart, so they never draw at once), and put
// layer() over the view.
const AMBIENT_WAIT = 3000;
export class Ambient {
  constructor(quiet, plan = ambientBursts) {
    this.quiet = quiet;
    this.plan = plan;
    this.n = 0;
    this.show = null;
    this.size = null;
  }
  sized(size) {
    if (size?.width > 0 && size?.height > 0) this.size = { width: size.width, height: size.height };
  }
  start(cx) {
    cx.timer.after(Math.round(200 + Math.random() * 2000), (cx) => this.next(cx));
  }
  next(cx) {
    if (!this.size || this.quiet()) {
      if (this.show) { this.show = null; cx.notify(); }
      cx.timer.after(AMBIENT_WAIT, (cx) => this.next(cx));
      return;
    }
    const n = ++this.n;
    const bursts = this.plan(Math.floor(Math.random() * 999983) + 1, this.size.width, this.size.height);
    this.show = { n, go: false, bursts };
    cx.notify();
    cx.timer.after(60, (cx) => { if (this.show?.n === n) { this.show.go = true; cx.notify(); } });
    cx.timer.after(60 + showMs(bursts), (cx) => this.next(cx));
  }
  // The show going now, to put over the view (`id`: the view's own); null between.
  layer(id) {
    return this.show ? fireworks(`${id}-${this.show.n}`, this.show.go, this.show.bursts) : null;
  }
}

const seeded = (seed) => {
  let s = (Math.abs(Math.round(seed)) % 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const easeOut = (u) => 1 - (1 - u) ** 2;
const easeIn = (u) => u * u;

// One burst's stars, sparks, pops and glitter: where each goes and when, in
// points from the burst and ms from it. The same seed, the same burst. A
// smaller one (`size` below 1, as if farther off) throws fewer stars, less far.
export function burstPlan(seed, size = 1) {
  const R = seeded(seed * 7919);
  const k = K * size, many = (n, least) => Math.max(least, Math.round(n * size * size));
  const range = (a, b) => a + (b - a) * R();
  const stars = [];
  // A shell of stars thrown over a sphere: seen side-on, the ones flying at us or away look slower.
  const shell = (n, speed, life, ramp, outer) => {
    for (let i = 0; i < n; i++) {
      const z = range(-1, 1), a = range(0, 2 * Math.PI), v = speed * Math.sqrt(1 - z * z) * range(0.93, 1.05);
      const L = range(life[0], life[1]);
      const reach = ((1 - Math.exp(-DRAG * L)) / DRAG) * k * v;
      const drop = (G / DRAG * L - (G / DRAG ** 2) * (1 - Math.exp(-DRAG * L))) * k;
      stars.push({ dx: Math.round(Math.cos(a) * reach), dy: Math.round(Math.sin(a) * reach), drop: Math.round(drop), life: Math.round(L * 1000), ramp, outer, big: R() < 0.2 });
    }
  };
  shell(many(40, 12), 236, [1.35, 1.9], PINK, true);
  shell(many(16, 6), 120, [1.0, 1.4], GOLD, false);
  // Where a star is `t` ms after the burst (what the transitions below do).
  const at = (s, t) => {
    const u = easeOut(Math.min(1, t / (SPREAD * s.life)));
    return [s.dx * u, s.dy * u + s.drop * easeIn(Math.min(1, t / s.life))];
  };
  // Gold sparks at the burst, short and quick.
  const sparks = Array.from({ length: many(8, 4) }, () => {
    const a = range(0, 2 * Math.PI), d = range(40, 140) * range(0.15, 0.35) * k * 1.6;
    return { dx: Math.round(Math.cos(a) * d), dy: Math.round(Math.sin(a) * d), life: Math.round(range(150, 350)), color: GOLD[R() < 0.5 ? 5 : 4] };
  });
  // The crackle: white pops where some stars burn out.
  const pops = stars.filter((s) => s.outer && R() < 0.5).map((s) => {
    const [x, y] = at(s, s.life);
    return { x: Math.round(x + range(-1.5, 1.5)), y: Math.round(y + range(-1.5, 1.5)), t: s.life + Math.round(range(0, 180)), life: Math.round(range(60, 120)), color: R() < 0.6 ? "#ffffff" : s.ramp[5] };
  });
  // Glitter shed along the way: specks that hang, twinkle and fall.
  const glitter = Array.from({ length: many(16, 6) }, () => {
    const s = stars[Math.floor(R() * stars.length)];
    const life = Math.round(range(350, 800));
    const t = Math.round(Math.min(range(0.15, 0.85) * s.life, LIFE_MAX + CRACKLE - life));
    const [x, y] = at(s, t);
    return { x: Math.round(x), y: Math.round(y), t, life, fall: Math.round(range(4, 10)), color: R() < 0.5 ? GOLD[5] : "#ffffff", twinkle: Math.round(range(160, 260)) };
  });
  return { stars, sparks, pops, glitter };
}

// The show: `bursts` are { x, y, at (ms into the show), seed, size }, in the
// parent's points; at rest every block waits where it starts, hidden. `alpha`
// below 1 draws it faint.
export function fireworks(id, go, bursts, alpha = 1) {
  const show = div().absolute().left(0).top(0).children(bursts.flatMap((b, i) => burst(`${id}-${i}`, go, b)));
  return alpha < 1 ? show.opacity(alpha) : show;
}

// A light burst (`lite`, the shows that go on and on) is about half the
// blocks: one ring of light, no halo on the shell, no gold sparks, heads of
// one colour, a trail on every other star, no glow, a third of the pops,
// half the glitter, none of it twinkling.
function burst(key, go, { x, y, at = 0, seed = 1, size = 1, lite = false }) {
  const T = at + RISE; // the burst, ms into the show
  const plan = burstPlan(seed, size);
  const k = K * size, trail = size >= 0.9 && !lite ? TRAIL : TRAIL.slice(0, 1);
  // `prop` at `from`, and once the show goes at `to`, gliding there after `delay` over `ms`.
  const glide = (el, prop, from, to, delay, ms, easing = "linear") => {
    const v = Math.round((go ? to : from) * 100) / 100;
    const set = prop === "width" ? el.w(v) : prop === "height" ? el.h(v) : prop === "left" ? el.left(v) : prop === "top" ? el.top(v) : el.opacity(v);
    return set.transition(prop, { duration: Math.max(16, Math.round(ms)), delay: Math.max(0, Math.round(delay)), easing });
  };
  // A block of `w` x `h` at (l, t), nothing until `from`, then lit (it grows from nothing in a frame).
  const lit = (k, l, t, w, h, from) => glide(glide(div().absolute().id(`${key}-${k}`).left(l).top(t), "width", 0, w, from, 16), "height", 0, h, from, 16);
  const fill = (c) => div().absolute().top(0).left(0).right(0).bottom(0).bg(c);
  // Fading out from `alpha`, from `from` over `ms`.
  const fade = (el, alpha, from, ms) => glide(el, "opacity", alpha, 0, from, ms);
  // A dot thrown from the burst at `t0`: out by (dx, dy) easing out, down by
  // `drop` easing in, over `life`; `dots` are what is thrown, centred on its path.
  const thrown = (k, t0, dx, dy, drop, life, ...dots) => {
    const fall = glide(div().absolute().id(`${key}-${k}g`).left(0), "top", 0, drop, t0, life, "ease-in").children(dots);
    const out = glide(div().absolute().id(`${key}-${k}p`), "left", x, x + dx, t0, SPREAD * life, "ease-out");
    return glide(out, "top", y, y + dy, t0, SPREAD * life, "ease-out").child(fall);
  };
  const out = [];
  // The light it throws on the room: pink rings (its 110-pixel light), lit at the burst, fading over 1.5 s.
  (lite ? [[0.7, 0.12]] : [[1, 0.07], [0.7, 0.08], [0.4, 0.1]]).map(([f, a]) => [Math.round(110 * k * f), a]).forEach(([r, a], i) =>
    out.push(fade(lit(`light${i}`, x - r, y - r, 2 * r, 2 * r, T), a, T + 16, 1500).rounded(r).bg(PINK[4])));
  // The shell: a hot white dot with a gold tail, climbing and slowing.
  const shell = fade(lit("shell", -1, 0, HEAD, HEAD + 6, at), 1, T, 30).overflow_hidden()
    .child(div().absolute().left(0).top(0).w(HEAD).h(HEAD).bg("#ffffff"))
    .child(div().absolute().left(0).top(HEAD).w(HEAD).h(3).bg(GOLD[5]))
    .child(div().absolute().left(0).top(HEAD + 3).w(HEAD).h(3).bg(GOLD[3]));
  const halo = fade(lit("halo", -4, -3, 8, 8, at), 0.45, T, 30).rounded(4).bg(GOLD[4]);
  out.push(glide(div().absolute().id(`${key}-rise`).left(x), "top", y + Math.round(Y0 * k), y, at, RISE, "ease-out").children(lite ? [shell] : [halo, shell]));
  // The flare: long rays on the axes (white near the heart, pink out), short
  // gold ones on the diagonals, all drawn in to the heart over 280 ms.
  const L = Math.round(32 * k), FLARE = 280;
  // A ray grows its thickness in a frame and shrinks its length; one that
  // points left or up moves its far edge in as it shrinks, so its heart end
  // stays put. `edge`: the heart's side, where it is white.
  const ray = (k, l, t, across, edge) => {
    const base = div().absolute().id(`${key}-${k}`).left(l).top(t);
    const el = across
      ? glide(glide(base, "height", 0, HEAD, T, 16), "width", L, 0, T, FLARE, "ease-out")
      : glide(glide(base, "width", 0, HEAD, T, 16), "height", L, 0, T, FLARE, "ease-out");
    const hot = Math.round(L * 0.35);
    return el.overflow_hidden().bg(PINK[5])
      .child(div().absolute()[edge](0)[across ? "top" : "left"](0).w(across ? hot : HEAD).h(across ? HEAD : hot).bg("#ffffff"));
  };
  out.push(
    ray("rayE", x, y - 1, true, "left"),
    glide(ray("rayW", x - L, y - 1, true, "right"), "left", x - L, x, T, FLARE, "ease-out"),
    ray("rayS", x - 1, y, false, "top"),
    glide(ray("rayN", x - 1, y - L, false, "bottom"), "top", y - L, y, T, FLARE, "ease-out"));
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sy], i) => {
    const d = Math.round(L * 0.3);
    out.push(fade(lit(`diag${i}`, x + sx * d - 1, y + sy * d - 1, HEAD, HEAD, T), 1, T + 60, 160).bg(GOLD[5]));
  });
  out.push(fade(lit("heart", x - 3, y - 3, 6, 6, T), 1, T + 30, 60).rounded(3).bg("#ffffff"));
  // Gold sparks.
  if (!lite) plan.sparks.forEach((s, i) => {
    const dot = fade(lit(`spk${i}`, -1, -1, HEAD, HEAD, T), 1, T + s.life * 0.5, s.life * 0.5).bg(s.color);
    out.push(thrown(`spk${i}`, T, s.dx, s.dy, 0, s.life, dot));
  });
  // The stars: the trail first (under the heads), then the heads. An outer
  // star burns gold for a beat, then white, cooling to pale pink late on; a
  // core star white to pale gold. A big one wears a pink glow.
  plan.stars.forEach((s, i) => {
    if (s.outer && !(lite && i % 2)) trail.forEach((tr, j) => {
      const half = Math.round(tr.size / 2);
      const dot = fade(lit(`tr${i}-${j}d`, -half, -half, tr.size, tr.size, T + tr.lag), tr.alpha, T + tr.lag + s.life * 0.45, s.life * 0.4).bg(s.ramp[tr.shade]);
      out.push(thrown(`tr${i}-${j}`, T + tr.lag, s.dx, s.dy, s.drop, s.life, dot));
    });
  });
  plan.stars.forEach((s, i) => {
    let head = fade(lit(`st${i}d`, -1, -1, HEAD, HEAD, T), 1, T + s.life * 0.85, s.life * 0.15).bg(lite ? s.ramp[5] : "#ffffff");
    if (!lite) head = head.child(glide(fill(s.ramp[5]).id(`${key}-st${i}late`), "opacity", 0, 1, T + s.life * 0.55, 120));
    if (s.outer && !lite) head = head.child(glide(fill(GOLD[5]).id(`${key}-st${i}gold`), "opacity", 1, 0, T + 220, 60));
    const glow = s.big && !lite ? [fade(lit(`st${i}glow`, -3, -3, 6, 6, T + 60), 0.45, T + s.life * 0.3, s.life * 0.5).rounded(3).bg(s.ramp[4])] : [];
    out.push(thrown(`st${i}`, T, s.dx, s.dy, s.drop, s.life, ...glow, head));
  });
  // The crackle: a white cross pops where a star burnt out.
  plan.pops.forEach((p, i) => {
    if (lite && i % 3) return;
    out.push(fade(lit(`pop${i}`, x + p.x - 3, y + p.y - 3, 6, 6, T + p.t), 1, T + p.t + 40, p.life).overflow_hidden()
      .child(div().absolute().left(0).top(2).w(6).h(2).bg(p.color))
      .child(div().absolute().left(2).top(0).w(2).h(6).bg(p.color)));
  });
  // Glitter: hanging where it was shed, twinkling, falling a little.
  plan.glitter.forEach((g, i) => {
    if (lite && i % 2) return;
    const lone = fade(lit(`gl${i}d`, 0, 0, 1, 1, T + g.t), 1, T + g.t + g.life * 0.4, g.life * 0.6);
    const speck = lite ? lone.bg(g.color)
      : lone.child(fill(g.color).id(`${key}-gl${i}tw`).loop("opacity", { from: 1, to: 0.3, period: g.twinkle, easing: "linear" }));
    out.push(glide(div().absolute().id(`${key}-gl${i}`).left(x + g.x), "top", y + g.y, y + g.y + g.fall, T + g.t, g.life, "ease-in").child(speck));
  });
  return out;
}
