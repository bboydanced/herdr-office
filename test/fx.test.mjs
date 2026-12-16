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
const fxModule = `data:text/javascript,${encodeURIComponent(src
  .replace(/^import \{ div, image \} from "gpui-kit";$/m, mock)
  .replace(/^import \{ FX \} from "\.\/fx\/assets\.js";$/m, assets.replace("export const FX", "const FX")))}`;
const F = await import(fxModule);
const FX = (await import(`data:text/javascript,${encodeURIComponent(assets)}`)).FX;
const { AIM_DIRECTIONS, BOSS_AIM } = await import("../mods/office-agents/fx/aim/assets.js");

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
function webpDuration(webp) {
  let duration = 0;
  for (let i = 12; i + 8 <= webp.length;) {
    const size = webp.readUInt32LE(i + 4);
    if (webp.toString("ascii", i, i + 4) === "ANMF") duration += webp.readUIntLE(i + 20, 3);
    i += 8 + size + size % 2;
  }
  return duration;
}
for (const name of Object.keys(BOSS_AIM)) {
  const spell = BOSS_AIM[name];
  const original = readFileSync(new URL(`../mods/office-agents/fx/${name}.webp`, import.meta.url));
  ok(spell.aim.length === AIM_DIRECTIONS && spell.ms === webpDuration(original) && spell.hit > 0 && spell.hit < spell.ms,
    `${name} has a full set of bearings and preserves the original timeline`);
  for (const [index, frame] of spell.aim.entries()) {
    const file = readFileSync(new URL(`../mods/office-agents/fx/aim/${name}-${index}.webp`, import.meta.url));
    ok(webpDuration(file) === spell.ms && Math.abs(Math.hypot(frame.dx, frame.dy) - spell.range) < 0.001,
      `${name}/${index} stays animated and retains the original hand-to-target distance`);
  }
}
ok(Object.values(F.PLAYS).every((name) => !FX[name].loop), "what you do plays once");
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
const warm = fx.preload().map((e) => e.__node);
const played = [...new Set(Object.values(F.PLAYS))];
ok(warm.every((e) => e.s.opacity < 0.05), "preloads unseen");
ok(warm.map((e) => e.arg.split("/").pop()).join() === played.map((name) => `${name}.webp`).join(),
  "preloads exactly the live Office effects, not mascot builder inputs");
ok(fx.playing("pane:p1") === "poof" && fx.playing("pane:p9") === null, "what plays where");

console.log(`fx: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
