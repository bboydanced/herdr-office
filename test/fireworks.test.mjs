// Tests for the boss's fireworks (mods/office-agents/fireworks.js), drawn with a
// stand-in gpui-kit that records every block. No Herdr needed:
//
//     node test/fireworks.test.mjs
//
// The show is drawn twice, at rest then going, and Herdr glides each block from
// one to the other: so both drawings must be the same blocks under the same ids,
// and nothing may change between them without a transition (it would jump).

import { readFileSync } from "node:fs";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };

const mock = `
const div = () => {
  const n = { s: {}, kids: [], trans: [], loops: [] };
  const api = new Proxy({}, { get: (_t, k) => {
    if (k === "__node") return n;
    if (k === "child") return (c) => { n.kids.push(c.__node); return api; };
    if (k === "children") return (cs) => { for (const c of cs) n.kids.push(c.__node); return api; };
    if (k === "transition") return (prop, p) => { n.trans.push({ prop, ...p }); return api; };
    if (k === "loop") return (prop, p) => { n.loops.push({ prop, ...p }); return api; };
    return (...a) => { n.s[k] = a.length === 0 ? true : a[0]; return api; };
  } });
  return api;
};
`;
const src = readFileSync(new URL("../mods/office-agents/fireworks.js", import.meta.url), "utf8");
ok(/^import \{ div \} from "gpui-kit";$/m.test(src), "fireworks.js imports div from gpui-kit (the stand-in replaces that line)");
const fx = await import(`data:text/javascript,${encodeURIComponent(src.replace(/^import \{ div \} from "gpui-kit";$/m, mock))}`);

const KEY = { width: "w", height: "h" };
const walk = (n, f, up = []) => { f(n, up); for (const k of n.kids) walk(k, f, [...up, n]); };

for (const width of [200, 560, 1200]) {
  const bursts = fx.showBursts(width);
  const rest = fx.fireworks("fx", false, bursts).__node;
  const go = fx.fireworks("fx", true, bursts).__node;
  const ms = fx.showMs(bursts);
  ok(bursts.length === (width >= 600 ? 4 : width >= 460 ? 3 : width >= 300 ? 2 : 1), `${width} wide: ${bursts.length} bursts`);
  ok(bursts.every((b) => b.x > 0 && b.x < width), `${width} wide: every burst inside the band`);

  // The same blocks, the same ids, the same transitions.
  const same = (a, b, path) => {
    ok(a.kids.length === b.kids.length, `${path}: as many children at rest as going`);
    ok(a.s.id === b.s.id, `${path}: the same id at rest and going (${a.s.id} vs ${b.s.id})`);
    ok(JSON.stringify(a.trans) === JSON.stringify(b.trans), `${path}: the same transitions`);
    // Anything that differs is a property that glides.
    for (const k of new Set([...Object.keys(a.s), ...Object.keys(b.s)])) {
      if (a.s[k] === b.s[k]) continue;
      ok(b.trans.some((t) => (KEY[t.prop] ?? t.prop) === k), `${path}: ${k} changes (${a.s[k]} -> ${b.s[k]}) without a transition`);
    }
    a.kids.forEach((k, i) => same(k, b.kids[i], `${path}/${i}`));
  };
  same(rest, go, `${width}`);

  const ids = [];
  let blocks = 0, moving = 0;
  walk(go, (n) => {
    if (n.s.id) ids.push(n.s.id);
    if (n.s.bg) blocks++;
    if (n.trans.length) {
      moving++;
      ok(n.s.id, `a block with transitions has an id`);
    }
    for (const t of n.trans) {
      ok(["width", "height", "left", "top", "opacity"].includes(t.prop), `transition on ${t.prop}, which Herdr can't move`);
      ok(t.duration >= 16 && t.delay >= 0, `${n.s.id}: a duration of ${t.duration}, a delay of ${t.delay}`);
      ok(t.delay + t.duration <= ms, `${n.s.id}: its ${t.prop} glides until ${t.delay + t.duration} ms, past the show's ${ms}`);
    }
  });
  ok(new Set(ids).size === ids.length, `${width} wide: every id once`);
  let nodes = 0;
  walk(go, () => nodes++);
  ok(moving > 0 && nodes <= 2400, `${width} wide: ${nodes} blocks in all (kept in hand)`);

  // At rest and when it ends, nothing shows: each coloured block is (or sits in)
  // one of no size or no opacity.
  const hidden = (n, up) => [...up, n].some((m) => m.s.w === 0 || m.s.h === 0 || m.s.opacity === 0);
  walk(rest, (n, up) => { if (n.s.bg) ok(hidden(n, up), `${width} wide: ${n.s.id ?? "a block"} shows before the show goes`); });
  walk(go, (n, up) => { if (n.s.bg) ok(hidden(n, up), `${width} wide: ${n.s.id ?? "a block"} still shows when the show ends`); });
}

// A show at random: inside the view it is drawn in, the same for the same seed
// and size, never longer than RANDOM_MS; faint when asked.
for (const [w, h] of [[300, 600], [560, 900], [800, 400], [200, 140]]) {
  for (let seed = 1; seed < 200; seed++) {
    const bursts = fx.randomBursts(seed, w, h);
    ok(bursts.length === (w < 260 ? 2 : w < 600 ? 3 : 4), `random ${w}x${h} #${seed}: ${bursts.length} bursts`);
    ok(bursts.every((b) => b.x >= w * 0.12 - 1 && b.x <= w * 0.88 + 1 && b.y >= 24 && b.y <= Math.max(24, h - 60)), `random ${w}x${h} #${seed}: bursts inside the view (${JSON.stringify(bursts)})`);
    ok(bursts[0].at === 0 && bursts.slice(1).every((b) => b.at > 0 && b.size < 1), `random ${w}x${h} #${seed}: the first goes up at once, full size; the rest later, smaller`);
    ok(new Set(bursts.map((b) => Math.floor(((b.x / w - 0.12) / 0.76) * bursts.length))).size === bursts.length, `random ${w}x${h} #${seed}: one burst a slot, spread across`);
    let nodes = 0;
    walk(fx.fireworks("r", true, bursts).__node, () => nodes++);
    ok(nodes <= 2400, `random ${w}x${h} #${seed}: ${nodes} blocks in all (kept in hand)`);
    ok(fx.showMs(bursts) <= fx.RANDOM_MS, `random ${w}x${h} #${seed}: over within RANDOM_MS`);
    ok(JSON.stringify(bursts) === JSON.stringify(fx.randomBursts(seed, w, h)), `random ${w}x${h} #${seed}: the same each render`);
  }
}
ok(fx.fireworks("f", false, fx.randomBursts(5, 600, 400), 0.45).__node.s.opacity === 0.45, "a faint show is drawn at its alpha");
ok(fx.fireworks("f", false, fx.randomBursts(5, 600, 400)).__node.s.opacity === undefined, "a full show sets no opacity");

// On and on (Ambient): bursts inside the view; a show drawn at rest, set going
// 60 ms later, the next once it is out; held while quiet, a look again later.
for (const [w, h] of [[300, 300], [300, 600], [560, 900], [150, 400]]) {
  for (let seed = 1; seed < 100; seed++) {
    const bursts = fx.ambientBursts(seed, w, h);
    ok(bursts.length === (w < 200 ? 1 : h > 420 ? 3 : 2), `ambient ${w}x${h}: ${bursts.length} bursts`);
    ok(bursts.every((b) => b.x >= w * 0.15 - 1 && b.x <= w * 0.85 + 1 && b.y >= 24 && b.y <= Math.max(24, h - 70) && b.size < 0.9), `ambient ${w}x${h} #${seed}: small bursts inside the view (${JSON.stringify(bursts)})`);
  }
}
{
  const timers = [];
  let renders = 0, quiet = false;
  const cx = { notify: () => renders++, timer: { after: (ms, f) => timers.push({ ms, f }) } };
  const run = () => { const t = timers.shift(); t.f(cx); return t.ms; };
  const a = new fx.Ambient(() => quiet);
  a.start(cx);
  ok(a.show === null && timers.length === 1 && timers[0].ms >= 200 && timers[0].ms <= 2200, "ambient: starts a little apart from the others");
  run();
  ok(a.show === null && timers.length === 1 && timers[0].ms === 3000, "ambient: no size yet, it looks again in 3 s");
  a.sized({ width: 300, height: 500 });
  run();
  ok(a.show?.go === false && renders === 1, "ambient: sized, a show drawn at rest");
  ok(a.layer("fx").__node.kids.length > 0, "ambient: its layer draws the show");
  ok(timers[0].ms === 60, "ambient: set going 60 ms later");
  run();
  ok(a.show.go === true && renders === 2, "ambient: going");
  const first = a.show.n;
  ok(timers[0].ms === 60 + fx.showMs(a.show.bursts), "ambient: the next once this one is out");
  run();
  ok(a.show.n === first + 1 && a.show.go === false && renders === 3, "ambient: the next show, in the same render the last one ends");
  quiet = true;
  run(); run();
  ok(a.show === null && timers.at(-1).ms === 3000, "ambient: quiet, the show is taken down and it looks again in 3 s");
  ok(a.layer("fx") === null, "ambient: no layer while quiet");
}

// A small stage (the window behind the boss, the strip by RUNS): light bursts
// between its sides, in its upper half, small enough for it.
for (const [w, h, l, r] of [[84, 40, 0.15, 0.85], [540, 48, 0.42, 0.92], [300, 48, 0.42, 0.92]]) {
  for (let seed = 1; seed < 100; seed++) {
    const bursts = fx.stageBursts(seed, w, h, l, r);
    ok(bursts.length >= 1 && bursts.length <= 2 && bursts.every((b) => b.lite), `stage ${w}x${h} #${seed}: one or two light bursts`);
    ok(bursts.every((b) => b.x >= w * l - 1 && b.x <= w * r + 1 && b.y >= h * 0.3 - 1 && b.y <= h * 0.55 + 1 && b.size <= 0.66), `stage ${w}x${h} #${seed}: inside, small (${JSON.stringify(bursts)})`);
    ok(fx.showMs(bursts) <= 60 + fx.RANDOM_MS, `stage ${w}x${h} #${seed}: over in time`);
  }
}
// A light burst: about half the blocks of a full one, nothing looping.
{
  const count = (b) => { let n = 0, loops = 0; walk(fx.fireworks("c", true, [b]).__node, (x) => { n++; loops += x.loops.length; }); return { n, loops }; };
  const full = count({ x: 100, y: 60, seed: 3, size: 0.7 }), lite = count({ x: 100, y: 60, seed: 3, size: 0.7, lite: true });
  ok(lite.n < full.n * 0.6, `a light burst has ${lite.n} blocks, a full one ${full.n}`);
  ok(lite.loops === 0 && full.loops > 0, "a light burst loops nothing (no twinkle)");
  const rest = fx.fireworks("c", false, [{ x: 100, y: 60, seed: 3, size: 0.7, lite: true }]).__node;
  const go = fx.fireworks("c", true, [{ x: 100, y: 60, seed: 3, size: 0.7, lite: true }]).__node;
  const hidden = (n, up) => [...up, n].some((m) => m.s.w === 0 || m.s.h === 0 || m.s.opacity === 0);
  walk(rest, (n, up) => { if (n.s.bg) ok(hidden(n, up), `light burst: ${n.s.id ?? "a block"} shows at rest`); });
  walk(go, (n, up) => { if (n.s.bg) ok(hidden(n, up), `light burst: ${n.s.id ?? "a block"} still shows at the end`); });
}

// A burst is the same for the same seed, different for another; its stars stay near.
const a = JSON.stringify(fx.burstPlan(9)), b = JSON.stringify(fx.burstPlan(9));
ok(a === b, "the same seed, the same burst");
ok(a !== JSON.stringify(fx.burstPlan(23)), "another seed, another burst");
const plan = fx.burstPlan(9);
ok(plan.stars.length > 20 && plan.stars.some((s) => !s.outer), "an outer shell and a core");
ok(plan.stars.every((s) => Math.hypot(s.dx, s.dy) <= 70 && s.drop > 0 && s.drop < 40), "every star within 70 points, drooping");
ok(plan.pops.length > 0 && plan.glitter.length > 0, "pops and glitter");
const small = fx.burstPlan(9, 0.75);
ok(small.stars.length < plan.stars.length && Math.max(...small.stars.map((s) => Math.hypot(s.dx, s.dy))) < Math.max(...plan.stars.map((s) => Math.hypot(s.dx, s.dy))), "a smaller burst: fewer stars, less far");

console.log(`pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
