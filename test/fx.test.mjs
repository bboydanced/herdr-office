// Tests for the pixel effects on what you do (mods/office-agents/fx.js): what
// changed between two looks at the office, and the effects played for it,
// drawn with a stand-in gpui-kit. No Herdr needed:
//
//     node test/fx.test.mjs

import { existsSync, readFileSync } from "node:fs";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };

const mock = `
const node = (kind, arg) => {
  const n = { kind, arg, s: {}, kids: [], calls: [] };
  const api = new Proxy({}, { get: (_t, k) => {
    if (k === "__node") return n;
    if (k === "child") return (c) => { n.kids.push(c.__node); return api; };
    if (k === "children") return (cs) => { for (const c of cs) n.kids.push(c.__node); return api; };
    return (...a) => { n.s[k] = a.length === 0 ? true : a[0]; n.calls.push([k, ...a]); return api; };
  } });
  return api;
};
const div = () => node("div");
const image = (path) => node("image", path);
`;
const src = readFileSync(new URL("../mods/office-agents/fx.js", import.meta.url), "utf8");
const assets = readFileSync(new URL("../mods/office-agents/fx/assets.js", import.meta.url), "utf8");
ok(/^import \{ div, image \} from "gpui-kit";$/m.test(src) && /^import \{ FX \} from "\.\/fx\/assets\.js";$/m.test(src), "fx.js's imports (the stand-ins replace them)");
const F = await import(`data:text/javascript,${encodeURIComponent(src
  .replace(/^import \{ div, image \} from "gpui-kit";$/m, mock)
  .replace(/^import \{ FX \} from "\.\/fx\/assets\.js";$/m, assets.replace("export const FX", "const FX")))}`);
const FX = (await import(`data:text/javascript,${encodeURIComponent(assets)}`)).FX;

// ---- the assets ----

for (const [kind, name] of Object.entries(F.PLAYS)) {
  const fx = FX[name];
  ok(Boolean(fx), `${kind} plays ${name}, which is built`);
  if (!fx) continue;
  ok(existsSync(new URL(`../mods/office-agents/fx/${name}.webp`, import.meta.url)), `${name}.webp is there`);
  ok(fx.ms >= 500 && fx.ms <= 5000, `${name}: ${fx.ms} ms`);
  ok(fx.w > 0 && fx.h > 0 && fx.w <= 260 && fx.h <= 200, `${name}: ${fx.w}x${fx.h}, small`);
  ok(fx.ox >= 0 && fx.ox <= fx.w && fx.oy >= 0 && fx.oy <= fx.h, `${name}: its origin (${fx.ox}, ${fx.oy}) in its box`);
}
for (const name of F.BOSS_FX) {
  const fx = FX[name];
  ok(Boolean(fx) && existsSync(new URL(`../mods/office-agents/fx/${name}.webp`, import.meta.url)), `the boss's ${name} is built`);
  if (!fx) continue;
  ok(fx.h <= 136 && fx.w <= 320, `${name}: ${fx.w}x${fx.h}, as tall as the boss's band at most`);
  ok(fx.ox >= 0 && fx.ox <= fx.w && fx.oy >= 0 && fx.oy <= fx.h, `${name}: its point (${fx.ox}, ${fx.oy}) in its box`);
  ok(name === F.BOSS_CHARGE ? fx.loop === true : !fx.loop && fx.ms >= 500 && fx.ms <= 5000, `${name}: ${fx.loop ? "a loop" : `${fx.ms} ms`}`);
}
ok(Object.values(F.PLAYS).every((name) => !FX[name].loop), "what you do plays once");
for (const name of F.LUCKY) {
  const fx = FX[name];
  ok(Boolean(fx) && existsSync(new URL(`../mods/office-agents/fx/${name}.webp`, import.meta.url)), `the surprise ${name} is built`);
  if (fx) ok(!fx.loop && fx.ms >= 500 && fx.ms <= 5000 && fx.w <= 260 && fx.h <= 200, `${name}: once, ${fx.ms} ms, ${fx.w}x${fx.h}`);
}
for (const name of [...F.BUGS, ...F.BUG_DEATH]) {
  const fx = FX[name];
  ok(Boolean(fx) && existsSync(new URL(`../mods/office-agents/fx/${name}.webp`, import.meta.url)), `the bugs' ${name} is built`);
  if (fx) ok(F.BUGS.includes(name) ? fx.loop === true && fx.w <= 140 && fx.h <= 120 : !fx.loop, `${name}: ${fx.loop ? "a loop" : "once"}, ${fx.w}x${fx.h}`);
}
// Each WebP loops for ever (ANIM's loop count 0), so Effects takes a one-shot
// down before it starts over.
for (const name of Object.keys(FX)) {
  const webp = readFileSync(new URL(`../mods/office-agents/fx/${name}.webp`, import.meta.url));
  const anim = webp.indexOf("ANIM");
  ok(anim > 0 && webp.readUInt16LE(anim + 12) === 0, `${name}.webp loops for ever`);
}
const manifest = JSON.parse(readFileSync(new URL("../tools/fx.json", import.meta.url), "utf8"));
ok(/^[0-9a-f]{40}$/.test(manifest.commit), "tools/fx.json pins pixelfx's commit");
ok(manifest.effects.map((e) => e.name ?? e.id.split("/").pop()).sort().join() === Object.keys(FX).sort().join(), "assets.js holds what tools/fx.json lists");

// ---- what changed ----

const office = ({ spaces = [["s1", null, ["t1"]]], panes = [["p1", "t1"]], agents = [], focus = null, machines = [{ name: null, layout: "ready" }] } = {}) =>
  F.officeSnapshot(
    spaces.map(([id, machine, tabs]) => ({ id, machine, tabs: tabs.map((t) => ({ id: t })) })),
    panes.map(([pane, tab, terminal = `term-${pane}`]) => ({ pane, tab, terminal })),
    agents.map(([address, pane, status]) => ({ address, pane, status })),
    focus, machines);
const said = (a, b) => F.officeChanges(office(a), office(b)).map((e) => `${e.name}@${e.key}`).sort().join(" ");

ok(said({}, {}) === "", "nothing changed: nothing");
ok(said({}, { spaces: [["s1", null, ["t1"]], ["s2", null, ["t2"]]], panes: [["p1", "t1"], ["p2", "t2"]], agents: [["a2", "p2", "idle"]], focus: "p2" }) === "spawn-portal@space:s2",
  "a space opened: its portal only, not its tab's terminal, agent or your going there");
const loading = [{ name: null, layout: "ready" }, { name: "box", layout: "loading" }];
ok(said({ machines: loading }, { spaces: [["s1", null, ["t1"]], ["s2", "box", ["t2"]]], panes: [["p1", "t1"], ["p2", "t2"]], machines: [{ name: null, layout: "ready" }, { name: "box", layout: "ready" }] }) === "",
  "a machine's spaces read in: none");
ok(said({ machines: [] }, { spaces: [["s1", null, ["t1"]], ["s2", null, ["t2"]]], panes: [["p1", "t1"], ["p2", "t2"]], machines: [] }) === "spawn-portal@space:s2",
  "a machine not listed counts as read");
ok(said({}, { panes: [["p1", "t1"], ["p2", "t1"]], focus: "p2" }) === "respawn-beam@pane:p2", "a terminal opened: its desk lights up, not as gone to");
ok(said({}, { spaces: [["s1", null, ["t1", "t2"]]], panes: [["p1", "t1"], ["p2", "t2"]] }) === "respawn-beam@pane:p2", "a tab opened: its terminal's desk");
ok(said({}, { panes: [["p1", "t1"], ["p2", "t1"]], agents: [["a2", "p2", "idle"]] }) === "respawn-beam@pane:p2", "a terminal opened with an agent: its beam alone");
ok(said({ panes: [["p1", "t1"], ["p2", "t1"]], focus: "p2" }, { panes: [["p1", "t1"]], focus: "p1" }) === "poof@tab:t1", "a terminal closed: a poof in its cubicle, not your landing elsewhere");
ok(said({ spaces: [["s1", null, ["t1", "t2"]]], panes: [["p1", "t1"], ["p2", "t2"]] }, {}) === "poof@space:s1", "a tab closed: a poof on its rug, not one for its terminal");
ok(said({ spaces: [["s1", null, ["t1"]], ["s2", null, ["t2"]]], panes: [["p1", "t1"], ["p2", "t2"]] }, {}) === "", "a space closed: nothing here (its rug is gone)");
ok(said({}, { agents: [["a1", "p1", "idle"]] }) === "blink-in@pane:p1", "an agent started in a terminal");
ok(said({ agents: [["a1", "p1", "idle"]] }, {}) === "soul-rise@pane:p1", "an agent quit, its terminal still there");
for (const was of ["idle", "done", "blocked"]) ok(said({ agents: [["a1", "p1", was]] }, { agents: [["a1", "p1", "working"]] }) === "spell-charge@pane:p1", `${was} to working: a prompt`);
ok(said({ agents: [["a1", "p1", "working"]] }, { agents: [["a1", "p1", "working"]] }) === "", "still working: nothing");
ok(said({ agents: [["a1", "p1", "working"]] }, { agents: [["a1", "p1", "done"]] }) === "", "done: nothing (what you do, not what agents do)");
ok(said({ panes: [["p1", "t1"], ["p2", "t1"]], focus: "p1" }, { panes: [["p1", "t1"], ["p2", "t1"]], focus: "p2" }) === "collect-burst@pane:p2", "gone to another desk");
ok(said({ panes: [["p1", "t1"], ["m1", "t1", null]], focus: "p1" }, { panes: [["p1", "t1"], ["m1", "t1", null]], focus: "m1" }) === "", "gone to a mod's pane: no desk, nothing");

// ---- playing ----

let timers = [], renders = 0;
const cx = { notify: () => renders++, timer: { after: (ms, f) => timers.push({ ms, f }) } };
let quiet = false;
const fx = new F.Effects(() => quiet);
ok(fx.at("pane:p1").length === 0, "nothing at a place before");
ok(fx.play(cx, "poof", "pane:p1") === true && timers.length === 1 && timers[0].ms === FX.poof.ms - F.FX_END, "played: taken down once it is over");
ok(fx.play(cx, "blink-in", "pane:p1") === false, "one at a time in a place");
ok(fx.play(cx, "no-such", "pane:p2") === false, "an unknown effect: none");
const [box] = fx.at("pane:p1").map((e) => e.__node);
const img = box.kids[0].kids[0];
ok(img.kind === "image" && img.arg === "mods/office-agents/fx/poof.webp" && img.s.id === "fx-1", "one image, its own id");
ok(img.s.left === -FX.poof.ox && img.s.top === -FX.poof.oy && img.s.w === FX.poof.w && img.s.h === FX.poof.h, "drawn around its origin, its own size");
ok(box.s.bottom === 0 && box.s.left === 0 && box.s.right === 0 && box.s.justify_center, "by default at the middle of its holder's bottom");
const small = fx.at("pane:p1", { x: 17, top: 20, scale: 0.5 })[0].__node;
ok(small.s.left === 17 && small.s.top === 20 && small.s.right === undefined, "or at a point of it");
ok(small.kids[0].kids[0].s.w === Math.round(FX.poof.w / 2), "scaled");
for (const k of ["pane:p2", "pane:p3", "pane:p4"]) fx.play(cx, "poof", k);
ok(fx.play(cx, "poof", "pane:p5") === false && fx.on.size === F.FX_MAX, `at most ${F.FX_MAX} at once`);
timers.shift().f(cx);
ok(fx.at("pane:p1").length === 0 && renders === 1, "over: taken down, one render");
ok(fx.play(cx, "poof", "pane:p1") === true, "and the place free again");
quiet = true;
ok(fx.play(cx, "poof", "pane:p9") === false, "quiet: none");
{
  let off = false;
  const away = new F.Effects((asked) => off || !asked);
  ok(away.play(cx, "poof", "k") === false && away.play(cx, "poof", "k", true) === true, "nobody looking: only one you asked for");
  off = true;
  ok(away.play(cx, "poof", "k2", true) === false, "effects off: not even that");
}
ok(fx.preload().length === Object.keys(FX).length && fx.preload().every((e) => e.__node.s.opacity < 0.05), "preloads each one, unseen");
ok(fx.preload(F.BOSS_FX).length === Object.keys(FX).length - F.BOSS_FX.length, "but those it is told to leave");
ok(fx.playing("pane:p1") === "poof" && fx.playing("pane:p9") === null, "what plays where");

// ---- the boss ----

{
  timers = []; renders = 0; quiet = false;
  let free = true, roll = 0;
  const pfx = new F.Effects(() => quiet);
  const boss = new F.BossSkills(pfx, () => free, () => roll);
  const [lo, hi] = F.BOSS_EVERY;
  ok(lo >= 30000 && hi <= 120000 && lo < hi && F.BOSS_WAIT >= 1000 && F.BOSS_WAIT <= 5000, "on its own about every minute, after a short charge");
  boss.start(cx);
  ok(timers.length === 1 && timers[0].ms === lo && renders === 0, "started: a charge to come, no render");
  roll = 0.999;
  boss.start(cx);
  ok(timers[1].ms > lo + 0.99 * (hi - lo) && timers[1].ms <= hi, "at random in the range");
  timers.shift().f(cx);
  ok(!boss.charging && renders === 0, "an older timer does nothing");
  free = false;
  timers.shift().f(cx);
  ok(!boss.charging && renders === 0 && timers.length === 1, "busy (or out of view): no charge, the next one later");
  free = true;
  timers.shift().f(cx);
  ok(boss.charging && boss.doing() === F.BOSS_CHARGE && renders === 1 && timers[0].ms === F.BOSS_WAIT, "free: it charges, one render, a click lets it go sooner");
  roll = 0;
  timers.shift().f(cx);
  ok(!boss.charging && boss.doing() === F.BOSS_SKILLS[0] && renders === 2, "no click: it lets go on its own");
  ok(timers.length === 2 && timers.some((t) => t.ms === FX[F.BOSS_SKILLS[0]].ms - F.FX_END), "the skill taken down when over, the next charge to come");
  const [hand, feet] = [{ x: 66, top: 80 }, { x: 52, top: 118 }];
  const at = boss.at(hand, feet)[0].__node;
  ok(at.s.left === 66 && at.s.top === 80 && at.kids[0].kids[0].arg.endsWith(`${F.BOSS_SKILLS[0]}.webp`), "drawn from its hands");
  ok(boss.cast(cx) === false, "one at a time");
  timers.find((t) => t.ms === FX[F.BOSS_SKILLS[0]].ms - F.FX_END).f(cx);
  timers = [];
  ok(boss.doing() === null, "over: back to work");
  ok(boss.cast(cx) === true && boss.doing() === F.BOSS_SKILLS[1], "a click: a skill at once, never the same twice running");
  pfx.on.clear();
  ok(boss.cast(cx, "level-up") === true && boss.at(hand, feet)[0].__node.s.top === 118, "level-up: round its feet");
  pfx.on.clear();
  const n = renders;
  free = true;
  timers = [];
  boss.start(cx);
  timers.shift().f(cx);
  free = false;
  timers.shift().f(cx);
  ok(!boss.charging && renders === n + 2 && timers.length === 1, "busy while charging: the charge goes, no skill");
  quiet = true;
  const m = renders;
  ok(boss.cast(cx) === false && renders === m, "effects off: none, no render");
  {
    const lfx = new F.Effects((asked) => !asked);
    const lone = new F.BossSkills(lfx, () => true, () => 0);
    ok(lone.cast(cx) === false && lone.cast(cx, null, true) === true, "nobody looking: a skill only when asked (a click, the palette)");
  }
  const seen = new Set();
  quiet = false;
  for (let i = 0; i < 40; i++) {
    roll = (i * 0.37) % 1;
    pfx.on.clear();
    const was = boss.last;
    boss.cast(cx);
    ok(boss.last !== was, "never the same twice running");
    seen.add(boss.last);
  }
  ok(F.BOSS_SKILLS.every((s) => seen.has(s)), "each skill comes up");
}

// ---- surprises and bugs (a table of its own: what they do, built or not) ----

const SYN = {
  "collect-burst": { w: 60, h: 80, ms: 1400, ox: 30, oy: 70 },
  confetti: { w: 200, h: 140, ms: 3400, ox: 100, oy: 126 },
  achievement: { w: 220, h: 72, ms: 2400, ox: 110, oy: 36 },
  "healing-bloom": { w: 120, h: 120, ms: 3300, ox: 60, oy: 108 },
  "feather-burst": { w: 160, h: 160, ms: 3000, ox: 80, oy: 60 },
  "coin-collect": { w: 170, h: 110, ms: 2450, ox: 60, oy: 100 },
  "bug-slime": { w: 60, h: 50, ms: 1800, ox: 30, oy: 40, loop: true },
  "bug-bat": { w: 90, h: 60, ms: 2400, ox: 45, oy: 30, loop: true },
  "bug-ghost": { w: 60, h: 90, ms: 2400, ox: 30, oy: 80, loop: true },
  "bug-eyeball": { w: 60, h: 90, ms: 3200, ox: 30, oy: 85, loop: true },
  poof: { w: 84, h: 74, ms: 1667, ox: 38, oy: 63 },
  "soul-rise": { w: 74, h: 126, ms: 3267, ox: 37, oy: 110 },
};
const S = await import(`data:text/javascript,${encodeURIComponent(src
  .replace(/^import \{ div, image \} from "gpui-kit";$/m, mock)
  .replace(/^import \{ FX \} from "\.\/fx\/assets\.js";$/m, `const FX = ${JSON.stringify(SYN)};`))}`);
const all = (n) => [n, ...n.kids.flatMap(all)];
const call = (n, k, arg) => n.calls.find((c) => c[0] === k && (arg === undefined || c[1] === arg));

{
  timers = []; renders = 0;
  let now = 100000, rolls = [];
  const lfx = new S.Effects(() => false);
  const luck = new S.Lucky(lfx, () => (rolls.length ? rolls.shift() : 0), () => now);
  const ev = (x, y, width = 368, height = 800) => ({ local_position: { x, y }, bounds: { x: 500, y: 40, width, height } });
  const spot = () => luck.at()[0]?.__node;
  rolls = [0.3];
  ok(luck.press(cx, ev(100, 300)) === false && renders === 0 && timers.length === 0, "three clicks in four: nothing, no render");
  rolls = [0.1, 0];
  ok(luck.press(cx, ev(100, 300)) === true && renders === 1 && lfx.playing("luck") === S.LUCKY[0], "one in four: a surprise, one render");
  ok(spot().s.left === 100 && spot().s.top === 300, "where the click landed");
  ok(timers.length === 1 && timers[0].ms === SYN[S.LUCKY[0]].ms - S.FX_END, "taken down as it ends");
  lfx.on.clear();
  now += S.LUCK_GAP - 1; rolls = [0, 0];
  ok(luck.press(cx, ev(100, 300)) === false, "never two within LUCK_GAP");
  now += 1; rolls = [0, 0];
  ok(luck.press(cx, ev(100, 300)) === true && lfx.playing("luck") !== S.LUCKY[0], "then again, never the same twice running");
  lfx.on.clear(); now += S.LUCK_GAP; luck.last = null; rolls = [0, 0];
  luck.press(cx, ev(2, 10));
  ok(spot().s.left === SYN["collect-burst"].ox && spot().s.top === SYN["collect-burst"].oy, "kept inside the view by an edge");
  lfx.on.clear(); now += S.LUCK_GAP; luck.last = null; rolls = [0, 0];
  luck.press(cx, ev(366, 799));
  ok(spot().s.left === 368 - SYN["collect-burst"].w + SYN["collect-burst"].ox && spot().s.top === 800 - SYN["collect-burst"].h + SYN["collect-burst"].oy, "and by the far ones");
  lfx.on.clear(); now += S.LUCK_GAP; luck.last = null; rolls = [0, 0.999];
  ok(luck.press(cx, ev(200, 30, 600, 58)) === true && spot().s.top <= 58, "a strip: one that fits it");
  const img = all(spot()).find((n) => n.kind === "image");
  ok(["collect-burst", "achievement", "coin-collect"].includes(lfx.playing("luck")) && img.s.h === Math.round(SYN[lfx.playing("luck")].h / 2), "at half size when none fits whole");
  lfx.on.clear(); now += S.LUCK_GAP; rolls = [0, 0];
  const n = renders;
  ok(luck.press(cx, ev(200, 14, 600, 28)) === false && renders === n, "a strip too low for any: none");
  ok(luck.press(cx, { local_position: null }) === false, "a press with no position: none");
  lfx.on.clear(); now += S.LUCK_GAP; luck.last = null; rolls = [0, 0];
  luck.press(cx, { local_position: { x: 200, y: 600 }, bounds: { x: 0, y: 0, width: 736, height: 1600 } }, 2);
  ok(spot().s.left === 100 && spot().s.top === 300, "window px over the zoom: points");
  {
    const quietLuck = new S.Lucky(new S.Effects(() => true), () => 0, () => now);
    const m = renders;
    ok(quietLuck.press(cx, ev(100, 300)) === false && renders === m && quietLuck.when === -Infinity, "effects off: none, and the next click may still bring one");
  }
  timers = []; renders = 0;
  const fresh = new S.Lucky(new S.Effects(() => false));
  ok(fresh.preload(cx).length === S.LUCKY.length && timers.length === 1, "preloads its own the first time");
  ok(fresh.preload(cx).length === S.LUCKY.length && timers.length === 1, "one timer only");
  timers.shift().f(cx);
  ok(fresh.preload(cx).length === 0 && renders === 1, "and drops them after, one render");
  const wrapped = fresh.wrap(cx, { __node: { kind: "inner", kids: [], s: {}, calls: [] } }, 1).__node;
  ok(call(wrapped, "on_mouse_up", "left") && wrapped.s.relative && wrapped.kids[0].kind === "inner", "wrap: the view inside, its clicks heard as the button comes up");
}

{
  timers = []; renders = 0;
  let free = true, seq = [0.5, 0.2, 0.9, 0.1, 0.7, 0.3, 0.6, 0.4], i = 0, squashes = 0;
  const rand = () => seq[i++ % seq.length];
  const bfx = new S.Effects(() => false);
  const hunt = new S.BugHunt(bfx, () => free, () => squashes++, rand);
  hunt.start(cx);
  const [lo, hi] = S.BUG_EVERY;
  ok(timers.length === 1 && timers[0].ms >= lo && timers[0].ms <= hi && renders === 0, "the first bug to come, no render");
  timers = [];
  ok(hunt.spawn(cx) === false && timers.length === 1 && renders === 0, "no floor measured yet: none, the next one later");
  hunt.box = { width: 368, height: 800 };
  timers = [];
  ok(hunt.spawn(cx) === true && renders === 1 && hunt.bugs.length === 1, "one crawls in, one render");
  ok(timers.some((t) => t.ms === S.BUG_STAY) && timers.some((t) => t.ms >= lo && t.ms <= hi), "it leaves later; the next one comes");
  const b = hunt.bugs[0];
  ok(S.BUGS.includes(b.kind), "one of BUGS");
  ok([b.x.from, b.x.to].every((x) => x >= S.BUG_EDGE && x <= 368 - S.BUG_EDGE) && [b.y.from, b.y.to].every((y) => y >= S.BUG_TOP && y <= 800 - S.BUG_EDGE), "it keeps to the floor");
  ok(b.x.period >= 3000 && b.y.period >= 3000, "slowly");
  while (hunt.bugs.length < S.BUG_MAX) hunt.spawn(cx);
  ok(hunt.spawn(cx) === false && hunt.bugs.length === S.BUG_MAX, `at most ${S.BUG_MAX}`);
  free = false;
  hunt.bugs.pop();
  ok(hunt.spawn(cx) === false, "nobody looking: none");
  free = true;
  // Drawn: a point on two native loops, its body round it.
  const drawn = hunt.draw().map((e) => e.__node);
  ok(drawn.length === hunt.bugs.length, "each bug drawn");
  const outer = drawn[0];
  const lx = call(outer, "loop", "left")?.[2], ly = call(outer.kids[0], "loop", "top")?.[2];
  ok(lx && lx.from === b.x.from && lx.to === b.x.to && lx.period === b.x.period, "across: a native loop between its two points");
  ok(ly && ly.from === 0 && ly.to === b.y.to - b.y.from && ly.period === b.y.period, "up and down: another, no renders");
  const hit = all(outer).find((nd) => call(nd, "on_mouse_down", "left"));
  ok(hit && call(hit, "on_mouse_down", "right") && hit.s.cursor_pointer, "either button squashes it");
  let stopped = 0;
  const ecx = { ...cx, stop_propagation: () => stopped++ };
  timers = []; const n = renders;
  call(hit, "on_mouse_down", "left")[2]({}, ecx);
  ok(stopped === 1 && squashes === 1 && renders === n + 1, "squashed: the press goes no further (the desk under it keeps still), the boss told, one render");
  ok(S.BUG_DEATH.includes(b.dying) && bfx.playing(`bug:${b.id}`) === b.dying, "it goes up in a death");
  ok(hunt.swallow() === true && hunt.swallow() === false, "its release is no click");
  const dying = hunt.draw().map((e) => e.__node).find((nd) => nd.s.id === `bug-${b.id}`);
  ok(dying && !all(dying).some((nd) => call(nd, "on_mouse_down")) && all(dying).some((nd) => nd.kind === "image" && nd.arg.endsWith(`${b.dying}.webp`)), "on its own path, no longer to press");
  ok(hunt.squash(ecx, b.id) === false && squashes === 1, "squashed once");
  timers.find((t) => t.ms === SYN[b.dying].ms - S.FX_END).f(cx);
  ok(!hunt.draw().some((e) => e.__node.s.id === `bug-${b.id}`), "gone when its death ends");
  // Left alone, it leaves.
  timers = [];
  hunt.bugs = []; hunt.spawn(cx);
  const stay = timers.find((t) => t.ms === S.BUG_STAY);
  const m = renders;
  stay.f(cx);
  ok(hunt.bugs.length === 0 && renders === m + 1, "left alone: it leaves, one render");
  // No room for its death: it just goes.
  timers = [];
  hunt.spawn(cx);
  for (const k of ["a", "b", "c", "d"]) bfx.play(cx, "poof", k);
  ok(hunt.squash(ecx, hunt.bugs[0].id) === true && hunt.bugs.length === 0 && squashes === 2, "no room for a death: squashed all the same");
}

// ---- the other mods' copies ----

const COPIES = ["office-spaces", "office-tabs", "office-chrome", "office-files", "office-workflows"];
ok(JSON.stringify([...manifest.copies].sort()) === JSON.stringify(COPIES.map((m) => `mods/${m}/fx`).sort()), "tools/fx.json writes the table for each copy");
for (const m of COPIES) {
  const at = (f) => new URL(`../mods/${m}/${f}`, import.meta.url);
  ok(existsSync(at("fx.js")) && readFileSync(at("fx.js"), "utf8") === src, `${m}/fx.js is a verbatim copy`);
  ok(existsSync(at("fx/assets.js")) && readFileSync(at("fx/assets.js"), "utf8") === assets, `${m}/fx/assets.js is a verbatim copy`);
  const main = readFileSync(at("main.js"), "utf8");
  ok(/import \{ Effects, Lucky \} from "\.\/fx\.js";/.test(main) && /this\.lucky\.wrap\(cx, /.test(main), `${m} wraps its view for surprises`);
}

console.log(`fx: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
