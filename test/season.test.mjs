// Tests for the seasons (mods/office-agents/season.js) and the Santa hat
// (mods/office-agents/figure.js), drawn with a stand-in gpui-kit that records
// every block. No Herdr needed:
//
//     node test/season.test.mjs
//
// A wave is drawn at rest, then going, and Herdr glides each block from one to
// the other: both drawings must be the same blocks under the same ids, and
// nothing may change between them without a transition (it would jump).

import { readFileSync } from "node:fs";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };

const mock = `
const div = () => {
  const n = { s: {}, kids: [], trans: [], loops: [] };
  const kid = (c) => c?.__node ?? { s: { text: String(c) }, kids: [], trans: [], loops: [] };
  const api = new Proxy({}, { get: (_t, k) => {
    if (k === "__node") return n;
    if (k === "child") return (c) => { n.kids.push(kid(c)); return api; };
    if (k === "children") return (cs) => { for (const c of cs) n.kids.push(kid(c)); return api; };
    if (k === "transition") return (prop, p) => { n.trans.push({ prop, ...p }); return api; };
    if (k === "loop") return (prop, p) => { n.loops.push({ prop, ...p }); return api; };
    return (...a) => { n.s[k] = a.length === 0 ? true : a[0]; return api; };
  } });
  return api;
};
`;
const IMPORT = /^import \{ div \} from "gpui-kit";$/m;
const load = async (path) => {
  const src = readFileSync(new URL(path, import.meta.url), "utf8");
  ok(IMPORT.test(src), `${path} imports div from gpui-kit (the stand-in replaces that line)`);
  return import(`data:text/javascript,${encodeURIComponent(src.replace(IMPORT, mock))}`);
};
const S = await load("../mods/office-agents/season.js");
const F = await load("../mods/office-agents/figure.js");

const KEY = { width: "w", height: "h" };
const walk = (n, f, up = []) => { f(n, up); for (const k of n.kids) walk(k, f, [...up, n]); };

// ---- when ----

const at = (y, mo, d, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi);
for (const [d, want] of [[at(2026, 11, 30), false], [at(2026, 12, 1, 0), true], [at(2026, 12, 25), true], [at(2026, 12, 31, 23, 59), true],
  [at(2027, 1, 1), true], [at(2027, 1, 6, 23, 59), true], [at(2027, 1, 7, 0), false], [at(2027, 7, 4), false]]) {
  ok(S.holidays(d) === want, `holidays(${d.toString().slice(4, 21)}) is ${want}`);
}

// ---- a wave's plan ----

const GLASSES = [[84, 40], [96, 40], [50, 22]];
for (const [w, h] of GLASSES) {
  for (let seed = 1; seed <= 300; seed++) {
    const all = S.wavePlan(seed, w, h, { snow: true, stars: true });
    ok(JSON.stringify(all) === JSON.stringify(S.wavePlan(seed, w, h, { snow: true, stars: true })), `${w}x${h} #${seed}: the same wave each render`);
    const none = S.wavePlan(seed, w, h, {});
    ok(none.flakes.length === 0 && !none.meteor, `${w}x${h} #${seed}: no snow, no stars: nothing`);
    ok(all.flakes.length >= 5, `${w}x${h} #${seed}: ${all.flakes.length} flakes`);
    for (const f of all.flakes) {
      ok(f.y === -4 && f.at >= 0 && f.at < S.WAVE, `${w}x${h} #${seed}: a flake sets off above the glass within the wave (${JSON.stringify(f)})`);
      ok(f.x >= -f.drift - 0.5 && f.x <= w && f.drift >= 0, `${w}x${h} #${seed}: a flake across the glass (${JSON.stringify(f)})`);
      ok(f.at + f.fall <= S.WAVE_LIFE, `${w}x${h} #${seed}: a flake past the sill before the wave is taken down`);
    }
    const fill = S.wavePlan(seed, w, h, { snow: true, fill: true });
    const early = fill.flakes.filter((f) => f.y > -4);
    ok(early.length * 2 === fill.flakes.length && early.every((f) => f.at === 0 && f.y < h + 4), `${w}x${h} #${seed}: the first wave, as many again already falling`);
    const m = all.meteor;
    ok(Boolean(m), `${w}x${h} #${seed}: a wave with stars has a meteor`);
    if (m) {
      ok(m.x >= 0.35 * w - 0.5 && m.x <= w + 0.5 && m.y >= 0.5 && m.y <= 0.2 * h + 0.5, `${w}x${h} #${seed}: a meteor sets off high in the glass (${JSON.stringify(m)})`);
      ok(m.dx < 0 && m.dy > 0 && m.y + m.dy <= 0.55 * h + 0.5, `${w}x${h} #${seed}: down and to the left, out before the roofs (${JSON.stringify(m)})`);
      ok(m.life >= 150 && m.life <= 1050 && m.at >= 0 && m.at + m.life < S.WAVE, `${w}x${h} #${seed}: a meteor within the wave (${JSON.stringify(m)})`);
    }
    ok(!S.wavePlan(seed, w, h, { snow: true }).meteor, `${w}x${h} #${seed}: no stars, no meteor`);
  }
  ok(S.wavePlan(7, w, h, { stars: true }).flakes.length === 0, `${w}x${h}: stars alone, no snow`);
}

// ---- a wave drawn ----

const meteorSeed = (w, h) => { let s = 1; while (!S.wavePlan(s * 31, w, h, { snow: true, stars: true }).meteor || !S.wavePlan(s * 31, w, h, { snow: true, stars: true }).meteor.big) s++; return s; };
for (const [w, h] of GLASSES) {
  const seeds = [meteorSeed(w, h), 2, 3];
  for (const seed of seeds) {
    const wave = (go) => S.sky("sky", [{ n: 1, go, seed, snow: true, stars: true }], w, h).__node;
    const rest = wave(false), go = wave(true);
    const same = (a, b, path) => {
      ok(a.kids.length === b.kids.length, `${path}: as many children at rest as going`);
      ok(a.s.id === b.s.id, `${path}: the same id at rest and going (${a.s.id} vs ${b.s.id})`);
      ok(JSON.stringify(a.trans) === JSON.stringify(b.trans) && JSON.stringify(a.loops) === JSON.stringify(b.loops), `${path}: the same transitions and loops`);
      for (const k of new Set([...Object.keys(a.s), ...Object.keys(b.s)])) {
        if (a.s[k] === b.s[k]) continue;
        ok(b.trans.some((t) => (KEY[t.prop] ?? t.prop) === k), `${path}: ${k} changes (${a.s[k]} -> ${b.s[k]}) without a transition`);
      }
      a.kids.forEach((k, i) => same(k, b.kids[i], `${path}/${i}`));
    };
    same(rest, go, `${w}x${h} #${seed}`);
    ok(S.wavePlan(seed * 31, w, h, { snow: true, stars: true }).meteor?.big || seed !== seeds[0], `${w}x${h}: a big meteor drawn (#${seed})`);

    const ids = [];
    walk(go, (n) => {
      if (n.s.id) ids.push(n.s.id);
      if (n.trans.length || n.loops.length) ok(n.s.id, "a block that moves has an id");
      for (const t of n.trans) {
        ok(["width", "height", "left", "top", "opacity"].includes(t.prop), `transition on ${t.prop}, which Herdr can't move`);
        ok(t.duration >= 16 && t.delay >= 0, `${n.s.id}: a duration of ${t.duration}, a delay of ${t.delay}`);
        ok(t.delay + t.duration <= S.WAVE_LIFE, `${n.s.id}: its ${t.prop} glides until ${t.delay + t.duration} ms, past WAVE_LIFE`);
      }
    });
    ok(new Set(ids).size === ids.length, `${w}x${h} #${seed}: every id once`);

    // Before it goes and when it is done, nothing of the wave shows in the
    // glass: each coloured block is (or sits in) one of no size or opacity, or
    // is above or below the glass. The drift on the sill (no transitions) stays.
    const shows = (n, up) => {
      const line = [...up, n];
      if (line.some((m) => m.s.w === 0 || m.s.h === 0 || m.s.opacity === 0)) return false;
      const top = line.reduce((y, m) => y + (typeof m.s.top === "number" ? m.s.top : 0), 0);
      return top + (n.s.h ?? 1) > 0 && top < h;
    };
    const moving = (n, up) => [...up, n].some((m) => m.trans.length);
    walk(rest, (n, up) => { if (n.s.bg && moving(n, up)) ok(!shows(n, up), `${w}x${h} #${seed}: ${n.s.id ?? up.map((m) => m.s.id).filter(Boolean).pop()} shows before the wave goes`); });
    walk(go, (n, up) => { if (n.s.bg && moving(n, up)) ok(!shows(n, up), `${w}x${h} #${seed}: ${n.s.id ?? up.map((m) => m.s.id).filter(Boolean).pop()} still shows when the wave is done`); });
  }
  // Four waves at once (one at rest, three going) and the first's early flakes: kept in hand.
  const waves = [{ n: 1, go: true, seed: 5, snow: true, stars: true, fill: true }, ...[2, 3, 4].map((n) => ({ n, go: n < 4, seed: n * 11, snow: true, stars: true }))];
  let nodes = 0;
  const ids = [];
  walk(S.sky("sky", waves, w, h).__node, (n) => { nodes++; if (n.s.id) ids.push(n.s.id); });
  ok(nodes <= 1200, `${w}x${h}: ${nodes} blocks for four waves (kept in hand)`);
  ok(new Set(ids).size === ids.length, `${w}x${h}: every id once across waves`);
  const two = (slot) => JSON.stringify(S.sky("sky", waves, w, h, slot).__node);
  ok(two(0) !== two(1), `${w}x${h}: two glasses, two different snowfalls`);
  ok(two(0).includes("-drift-") && !JSON.stringify(S.sky("sky", [{ n: 1, go: true, seed: 5, stars: true }], w, h).__node).includes("-drift-"), `${w}x${h}: snow lies on the sill, stars alone leave none`);
}

// ---- on and on (Sky) ----
{
  const realNow = Date.now;
  let clock = 1e6;
  Date.now = () => clock;
  const timers = [];
  let renders = 0;
  const cx = { notify: () => renders++, timer: { after: (ms, f) => timers.push({ ms, f }) } };
  const run = () => { const t = timers.shift(); clock += t.ms; t.f(cx); return t.ms; };
  let want = { snow: true, stars: false }, quiet = false;
  const sky = new S.Sky(() => want, () => quiet);
  ok(sky.layer("s", 84, 40) === null, "nothing in the glass before it starts");
  sky.start(cx);
  const first = run();
  ok(first >= 300 && first <= 1800, `it starts a little apart (${first} ms)`);
  ok(renders === 1 && sky.waves.length === 1 && !sky.waves[0].go && sky.waves[0].fill, "the first wave, drawn at rest, with flakes already falling");
  ok(timers[0].ms === 60, "set going 60 ms later");
  run();
  ok(renders === 2 && sky.waves.length === 2 && sky.waves[0].go && !sky.waves[1].go && !sky.waves[1].fill, "going, and the next drawn at rest in the same render");
  ok(timers[0].ms === S.WAVE, "then one render a wave");
  let most = 0;
  for (let i = 0; i < 12; i++) { run(); most = Math.max(most, sky.waves.length); }
  ok(renders === 14, `one render a tick (${renders})`);
  ok(most === Math.ceil(S.WAVE_LIFE / S.WAVE) + 1, `waves taken down once past the sill: ${most} up at most`);
  ok(sky.waves.every((v) => !v.go || clock - v.at < S.WAVE_LIFE), "none kept past WAVE_LIFE");
  ok(sky.layer("s", 84, 40) !== null, "the glass shows them");
  quiet = true;
  run();
  ok(sky.waves.length === 0 && renders === 15 && timers[0].ms === 5000, "held while quiet: taken down, a look again later");
  quiet = false;
  want = { snow: false, stars: false };
  run();
  ok(renders === 15 && timers[0].ms === 5000, "nothing wanted: no render, a look again later");
  // Stars alone: a wave only when the roll gives it a shooting star; a tick
  // with nothing to draw or set going renders nothing.
  const realRandom = Math.random;
  want = { snow: false, stars: true };
  Math.random = () => 0.5;
  run();
  ok(renders === 15 && sky.waves.length === 0 && timers[0].ms === S.WAVE, "stars alone, none this time: no render, a look again a wave later");
  Math.random = () => 0;
  run();
  ok(renders === 16 && sky.waves.length === 1 && sky.waves[0].stars && !sky.waves[0].snow && !sky.waves[0].go && timers[0].ms === 60, "stars alone, one this time: drawn at rest, set going 60 ms later");
  Math.random = () => 0.5;
  run();
  ok(renders === 17 && sky.waves.length === 1 && sky.waves[0].go, "set going, no other this time");
  for (let i = 0; i < 4; i++) run();
  ok(renders === 17 && sky.waves.length === 0, "past the sill: taken down without a render of its own");
  Math.random = realRandom;
  const before = sky.n;
  for (let i = 0; i < 2000; i++) run();
  const waves = sky.n - before;
  ok(waves > 2000 * S.METEOR_P * 0.5 && waves < 2000 * S.METEOR_P * 1.6, `stars alone: a wave in about one tick in ten (${waves} in 2000)`);
  ok(renders - 17 <= waves * 2, `stars alone: at most two renders a shooting star (${renders - 17} for ${waves})`);
  Date.now = realNow;
}

// ---- the Santa hat ----

const theme = { working: "#8aadf4", blocked: "#ed8796", done: "#a6da95" };
const colours = (node) => { const c = new Set(); walk(node, (n) => { if (n.s.bg) c.add(n.s.bg); }); return c; };
const RED = "#e0474c", CAP = "#8fc1ea";
for (const job of Object.keys(F.LOOKS)) {
  for (const st of ["working", "blocked", "done", "idle"]) {
    const plain = colours(F.deskFigure("d", job, st, 108, 90, theme).__node);
    const hat = colours(F.deskFigure("d", job, st, 108, 90, theme, { hat: true }).__node);
    ok(!plain.has(RED) && hat.has(RED), `${job} ${st}: a hat only when asked`);
    if (F.LOOKS[job].cut === "cap") ok(plain.has(CAP) && !hat.has(CAP), `${job} ${st}: the cap comes off for the hat`);
  }
}
ok(!colours(F.deskFigure("d", null, "idle", 108, 90, theme, { hat: true }).__node).has(RED), "an empty desk: no hat on the chair");
for (const st of ["working", "blocked", "done", "idle", "cast"]) {
  ok(!colours(F.bossFigure("b", st, 64, 88).__node).has(RED) && colours(F.bossFigure("b", st, 64, 88, { hat: true }).__node).has(RED), `the boss ${st}: a hat only when asked`);
}
ok(!colours(F.bustFigure("p", "developer", 88).__node).has(RED), "portraits keep no hat");
const figSrc = readFileSync(new URL("../mods/office-agents/figure.js", import.meta.url), "utf8");
ok(readFileSync(new URL("../mods/office-workflows/figure.js", import.meta.url), "utf8") === figSrc, "office-workflows/figure.js is a verbatim copy");

console.log(`pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
