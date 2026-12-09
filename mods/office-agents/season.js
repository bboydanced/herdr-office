// The office's seasons, an idea from obsidian-prism's holiday snow and winter
// hat (github.com/RMvdesi/obsidian-prism, GPL-3.0; none of its code or art is
// copied): over the holidays snow falls past the windows and the staff wear
// Santa hats (figure.js); at night a shooting star crosses the glass now and
// then. Snow and stars after pixelfx's Snow and Shooting stars
// (github.com/patch-gg/pixelfx, MIT; see NOTICE), in blocks moved by native
// transitions: Herdr's loops go there and back, so nothing can fall on a loop.
// Instead a wave of flakes is drawn at rest, set going a wave later (as the
// next is drawn at rest: one render a wave) and taken down once all of it is
// past the sill.
import { div } from "gpui-kit";

// The holidays, 1 December to 6 January.
export const holidays = (d) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);

// pixelfx's palettes, dark to white: the snow's, and the meteors' (white heads trailing gold and rose).
export const SNOW = ["#0c1020", "#161d36", "#24304f", "#3a4a72", "#5f74a3", "#93abd6", "#cfe0fa", "#ffffff"];
export const METEOR = ["#3a1e5a", "#7a3a8a", "#e0607a", "#ffa86a", "#ffe6a8", "#ffffff"];

// A wave every WAVE ms; its flakes set off over its first WAVE ms and the
// slowest falls for 9 s, so it is taken down WAVE_LIFE after it goes.
export const WAVE = 6000;
export const WAVE_LIFE = WAVE + 9000 + 300;
// Far to near, as pixelfx's three depths: flakes a wave per 1000 square points
// of glass (at least `least`), ms to fall past the glass, sway (points either
// side), drift with the wind over a fall (points, at a glass 40 high).
const LAYERS = [
  { per: 2.4, least: 2, fall: [6000, 9000], sway: 0, wind: 5, size: 1, color: SNOW[5], alpha: 0.8 },
  { per: 2, least: 2, fall: [3600, 5000], sway: 1, wind: 6, size: 1, color: SNOW[6], alpha: 1 },
  { per: 0.6, least: 1, fall: [2600, 3400], sway: 2.5, wind: 7, size: 3, color: SNOW[6], alpha: 1, near: true },
];
// A wave with a shooting star (one in each glass): about one a minute.
export const METEOR_P = 0.1;
// Its trail: copies of the head on its path, `lag` ms behind.
const TRAIL = [{ lag: 30, shade: 4, alpha: 0.9 }, { lag: 60, shade: 3, alpha: 0.75 }, { lag: 100, shade: 2, alpha: 0.55 }, { lag: 150, shade: 1, alpha: 0.4 }];
// The glowing train it leaves: lit as the head passes, fading over this many ms.
const TRAIN = 800;

const seeded = (seed) => {
  let s = (Math.abs(Math.round(seed)) % 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const r2 = (v) => Math.round(v * 2) / 2;

// One wave in a glass `w` x `h` points: its flakes (`snow`) and a shooting
// star (`stars`), where each starts, where it goes and when, in
// points and in ms from the wave's start. `fill`: the first wave, with as many
// flakes again already part way down, so the glass isn't empty while the
// first ones fall. The same seed, the same wave.
export function wavePlan(seed, w, h, { snow = false, stars = false, fill = false } = {}) {
  const R = seeded(seed * 7919);
  const range = (a, b) => a + (b - a) * R();
  const flakes = [];
  if (snow) {
    const gust = range(0.6, 1.4);
    LAYERS.forEach((L, layer) => {
      const n = Math.max(L.least, Math.round((L.per * w * h) / 1000));
      const drift = r2(L.wind * gust * (h / 40));
      for (let i = 0; i < n * (fill ? 2 : 1); i++) {
        const fall = Math.round(range(L.fall[0], L.fall[1]));
        // An early one (fill) is already down to `from` of the way.
        const from = i >= n ? range(0.05, 0.9) : 0;
        flakes.push({
          layer, x: r2(range(-drift, w)), drift: r2(drift * (1 - from)),
          y: from ? Math.round(-4 + (h + 8) * from) : -4,
          at: from ? 0 : Math.round(range(0, WAVE - 1)), fall: Math.round(fall * (1 - from)),
          period: Math.round(range(1200, 2400)),
        });
      }
    });
  }
  let meteor = null;
  if (stars) {
    // pixelfx's sky was 180 high: its speeds (px/s) to this glass's points.
    const k = h / 180;
    const a = range(2.05, 2.62), v = range(200, 300) * k, big = R() < 0.3;
    const x = range(0.35 * w, w), y = range(1, 0.2 * h);
    // It burns out before it reaches the roofs.
    const life = Math.min(range(450, 1050), ((0.55 * h - y) / (v * Math.sin(a))) * 1000);
    meteor = {
      x: r2(x), y: r2(y), dx: r2(Math.cos(a) * v * life / 1000), dy: r2(Math.sin(a) * v * life / 1000),
      at: Math.round(range(0, WAVE - 1000)), life: Math.round(life), big,
    };
  }
  return { flakes, meteor };
}

// What shows in one glass, `w` x `h` points, for `waves` ({ n, go, seed, snow,
// stars, fill }): put it in a box of that size that clips. `slot` tells a
// view's glasses apart. While it snows, a drift lies on the sill.
export function sky(id, waves, w, h, slot = 0) {
  const out = waves.flatMap((v) => wave(`${id}-${v.n}`, v.go, wavePlan(v.seed * 31 + slot, w, h, v), w, h));
  if (waves.some((v) => v.snow)) out.unshift(...drift(`${id}-drift`, w, h, slot));
  return div().absolute().left(0).top(0).w(w).h(h).children(out);
}

function wave(key, go, plan, w, h) {
  // `prop` at `from`, and once the wave goes at `to`, gliding there after `delay` over `ms`.
  const glide = (el, prop, from, to, delay, ms, easing = "linear") => {
    const v = Math.round((go ? to : from) * 100) / 100;
    const set = prop === "width" ? el.w(v) : prop === "height" ? el.h(v) : prop === "left" ? el.left(v) : prop === "top" ? el.top(v) : el.opacity(v);
    return set.transition(prop, { duration: Math.max(16, Math.round(ms)), delay: Math.max(0, Math.round(delay)), easing });
  };
  // A block of `s` x `s` at (l, t), nothing until `from`, then lit (it grows from nothing in a frame).
  const lit = (k, l, t, s, from) => glide(glide(div().absolute().id(`${key}-${k}`).left(l).top(t), "width", 0, s, from, 16), "height", 0, s, from, 16);
  const fade = (el, alpha, from, ms) => glide(el, "opacity", alpha, 0, from, ms);
  const out = [];
  // The flakes: each falls past the glass and drifts with the wind, the
  // nearer ones swaying; the nearest are crystals, a white heart in a pale
  // cross, glinting as if they turned.
  plan.flakes.forEach((f, i) => {
    const L = LAYERS[f.layer];
    const speck = L.near
      ? div().absolute().id(`${key}-f${i}tw`).left(-1).top(-1).w(3).h(3).loop("opacity", { from: 1, to: 0.45, period: f.period })
        .child(div().absolute().left(1).top(0).w(1).h(3).bg(L.color))
        .child(div().absolute().left(0).top(1).w(3).h(1).bg(L.color))
        .child(div().absolute().left(1).top(1).w(1).h(1).bg("#ffffff"))
      : div().absolute().left(0).top(0).w(L.size).h(L.size).bg(L.color).opacity(L.alpha);
    const swaying = L.sway ? div().absolute().id(`${key}-f${i}s`).loop("left", { from: -L.sway, to: L.sway, period: f.period }).child(speck) : speck;
    out.push(glide(glide(div().absolute().id(`${key}-f${i}`), "left", f.x, f.x + f.drift, f.at, f.fall), "top", f.y, h + 4, f.at, f.fall).child(swaying));
  });
  const m = plan.meteor;
  if (!m) return out;
  const T = m.at, L = m.life, dist = Math.hypot(m.dx, m.dy);
  // The train first (under the head): specks along the path, lit as the head passes, rose and gold, fading.
  const specks = Math.max(3, Math.round(dist / 3));
  for (let j = 0; j < specks; j++) {
    const u = (j + 0.5) / specks;
    out.push(fade(lit(`tn${j}`, r2(m.x + m.dx * u), r2(m.y + m.dy * u), 1, T + L * u), 0.5, T + L * u + 60, TRAIN).bg(METEOR[j % 2 ? 3 : 2]));
  }
  // Something on the path from `lag` ms behind the head: lit as it sets off, gone as it ends.
  const along = (k, lag, s, color, alpha, fadeAt) => {
    const dot = fade(lit(`${k}d`, -s / 2, -s / 2, s, T + lag), alpha, T + lag + L * fadeAt, L * (1 - fadeAt)).bg(color);
    return glide(glide(div().absolute().id(`${key}-${k}`), "left", m.x, m.x + m.dx, T + lag, L), "top", m.y, m.y + m.dy, T + lag, L).child(dot);
  };
  TRAIL.forEach((tr, j) => out.push(along(`tr${j}`, tr.lag, 1, METEOR[tr.shade], tr.alpha, 0.5)));
  if (m.big) out.push(along("glow", 0, 3, METEOR[4], 0.35, 0.6));
  out.push(along("head", 0, m.big ? 2 : 1, METEOR[5], 1, 0.8));
  // A big one flares where it burns out: a cross of light with a white heart.
  if (m.big) {
    const ex = Math.round(m.x + m.dx), ey = Math.round(m.y + m.dy);
    out.push(fade(lit("flare", ex - 2, ey - 2, 5, T + L - 40), 1, T + L, 320).overflow_hidden()
      .child(div().absolute().left(0).top(2).w(5).h(1).bg(METEOR[4]))
      .child(div().absolute().left(2).top(0).w(1).h(5).bg(METEOR[4]))
      .child(div().absolute().left(2).top(2).w(1).h(1).bg("#ffffff")));
  }
  return out;
}

// Snow lying on the sill: a thin bank along the glass's foot, heaped here and
// there, a glint or two twinkling in it. Still, the same for the same slot.
function drift(key, w, h, slot) {
  const R = seeded(977 + slot);
  const out = [div().absolute().left(0).top(h - 1).w(w).h(1).bg(SNOW[6]).opacity(0.85)];
  for (let x = Math.floor(R() * 4); x < w - 2;) {
    const bw = Math.min(3 + Math.floor(R() * 5), w - x);
    if (R() < 0.6) out.push(div().absolute().left(x).top(h - 2).w(bw).h(2).rounded(1).bg(SNOW[6]).opacity(0.85));
    x += bw + 1 + Math.floor(R() * 4);
  }
  [0.3, 0.7].forEach((u, i) => out.push(div().absolute().id(`${key}-g${i}`).left(Math.round(w * u)).top(h - 2).w(1).h(1).bg("#ffffff")
    .loop("opacity", { from: 1, to: 0.2, period: 1300 + i * 900 })));
  return out;
}

// Snow and stars on and on in a view's windows. `want()`: which, now
// ({ snow, stars }); `quiet()` holds it (the view hidden, the app behind
// another), looking again every SKY_WAIT ms. Each tick sets the wave at rest
// going, draws the next at rest and drops those all past the sill. Whether a
// wave has a shooting star is rolled here: without snow, a wave without one
// isn't drawn, so a tick with nothing to set going renders nothing. Start it
// from init and put layer() in each glass.
const SKY_WAIT = 5000;
export class Sky {
  constructor(want, quiet = () => false) {
    this.want = want;
    this.quiet = quiet;
    this.n = 0;
    this.waves = [];
  }
  start(cx) {
    cx.timer.after(Math.round(300 + Math.random() * 1500), (cx) => this.next(cx));
  }
  next(cx) {
    const want = this.quiet() ? null : this.want();
    if (!want?.snow && !want?.stars) {
      if (this.waves.length) { this.waves = []; cx.notify(); }
      cx.timer.after(SKY_WAIT, (cx) => this.next(cx));
      return;
    }
    const now = Date.now(), fresh = !this.waves.length;
    this.waves = this.waves.filter((v) => !v.go || now - v.at < WAVE_LIFE);
    let drawn = false;
    for (const v of this.waves) if (!v.go) { v.go = true; v.at = now; drawn = true; }
    const snow = Boolean(want.snow), stars = Boolean(want.stars) && Math.random() < METEOR_P;
    const added = snow || stars;
    if (added) this.waves.push({ n: ++this.n, go: false, at: 0, seed: Math.floor(Math.random() * 999983) + 1, snow, stars, fill: fresh });
    if (drawn || added) cx.notify();
    cx.timer.after(added && fresh ? 60 : WAVE, (cx) => this.next(cx));
  }
  // What shows in a glass `w` x `h` now (`id`: the glass's own); null while nothing does.
  layer(id, w, h, slot = 0) {
    return this.waves.length ? sky(id, this.waves, w, h, slot) : null;
  }
}
