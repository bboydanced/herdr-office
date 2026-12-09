// Tests for the desk window's mascots: their art (tools/mascot-art.mjs and the
// WebPs tools/build-mascots.mjs made from it) and what they do
// (mods/office-mascots/lib.js), on a fake clock. No Herdr needed:
//
//     node test/mascots.test.mjs

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { W, H, GROUND, SPECIES, CLIPS, clipFrames, pose } from "../tools/mascot-art.mjs";
import { ART } from "../mods/office-mascots/art/assets.js";
import * as M from "../mods/office-mascots/lib.js";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };

// ---- the art ----

ok(JSON.stringify(Object.keys(SPECIES)) === JSON.stringify(M.KINDS), "the art's species are the mod's KINDS, in order");
for (const [name, sp] of Object.entries(SPECIES)) {
  const rows = [...sp.body, ...Object.values(sp.legs).flat(), ...Object.values(sp.variants).flat().filter(Boolean)];
  ok(rows.every((r) => r.length === 14), `${name}: every body, leg and variant row is 14 cells`);
  for (const clip of Object.keys(CLIPS)) {
    ok(JSON.stringify(Object.keys(ART.species[name].clips)).includes(`"${clip}"`), `${name}: assets.js has the ${clip} clip (run tools/build-mascots.mjs)`);
    for (const face of ["r", "l"]) ok(existsSync(join(root, `mods/office-mascots/art/${name}-${clip}-${face}.webp`)), `${name}-${clip}-${face}.webp is built`);
    const frames = clipFrames(name, clip, "r");
    ok(frames.length > 0 && frames.every((g) => g.length === H && g.every((r) => r.length === W)), `${name} ${clip}: frames are ${W} x ${H}`);
    ok(ART.species[name].clips[clip].ms === frames.length * 120, `${name} ${clip}: assets.js length matches its frames`);
  }
  // Feet on the ground, shadow under them.
  const g = pose(sp);
  ok(g[GROUND].some((c) => c !== "." && c !== "H") && g[GROUND + 1].every((c) => c === "." || c === "H"), `${name}: stands on GROUND`);
  // Mirrored for left, but a symbol reads the same either way.
  const r = pose(sp, { sym: { k: "ask", y: 0 } }), l = pose(sp, { sym: { k: "ask", y: 0 }, face: "l" });
  ok(JSON.stringify(pose(sp, { face: "l" }).map((row) => [...row].reverse())) === JSON.stringify(g), `${name}: left is right mirrored`);
  ok(r.slice(0, 2).map((row) => row.slice(W - 4, W - 1).join("")).join() === l.slice(0, 2).map((row) => row.slice(1, 4).join("")).join(), `${name}: "?" is not mirrored`);
}
for (const kind of M.KINDS) {
  const b = ART.species[kind].box;
  ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= ART.w && b.y + b.h <= ART.h, `${kind}: its body box is inside the frame`);
}

// The desk window's strip is as high as the tallest tower.
const deskH = Number(readFileSync(join(root, "mods/office-agents/main.js"), "utf8").match(/const DESK_MASCOTS_H = (\d+);/)?.[1]);
ok(deskH === M.STAGE_H, `office-agents' DESK_MASCOTS_H (${deskH}) is office-mascots' STAGE_H (${M.STAGE_H})`);

// ---- what they do ----

const T0 = 1_000_000;
const fresh = (w = 600) => { const s = M.stage(0, T0, seq(0.5)); M.resize(s, w, M.STAGE_H, T0); return s; };
const get = (s, kind) => s.list.find((m) => m.kind === kind);
const mid = (m) => m.x + ART.species[m.kind].box.x + ART.species[m.kind].box.w / 2;
const span = (m) => [m.x + ART.species[m.kind].box.x, m.x + ART.species[m.kind].box.x + ART.species[m.kind].box.w];

{
  const s = fresh();
  const ground = s.list.map(span).sort((a, b) => a[0] - b[0]);
  ok(ground.every((g, i) => g[0] >= 0 && g[1] <= 600 && (!i || g[0] - ground[i - 1][1] >= M.GAP - 0.01)), "spread out: on the stage, GAP apart");
  ok(ground[3][1] > 500, "spread towards the right end, clear of the prompt");
  M.resize(s, 300, M.STAGE_H, T0);
  ok(s.list.every((m) => span(m)[0] >= -0.01 && span(m)[1] <= 300.01), "a narrower stage keeps them on it");
}

// Pokes go further each time, then start over; a pause starts over too.
{
  const s = fresh(), crab = get(s, "crab");
  const clips = [0, 1, 2, 3, 4, 5].map((i) => { M.poke(s, crab, T0 + i * 1000, seq(0.9)); return crab.clip; });
  ok(clips.join() === "happy,jiggle,ask,wow,sulk,happy", `poke escalation: ${clips}`);
  M.poke(s, crab, T0 + 6000 + M.POKE_RESET + 1, seq(0.1));
  ok(crab.clip === "special" && crab.pokes === 1, "a poke after a pause starts over (its trick, by chance)");
  ok(crab.until === T0 + 6000 + M.POKE_RESET + 1 + ART.species.crab.clips.special.ms, "a clip ends after its length");
}

// A sleeper poked wakes up sulking; petted, it wakes happy.
{
  const s = fresh(), cat = get(s, "cat"), whale = get(s, "whale");
  M.napAll(s, T0);
  ok(s.list.every((m) => m.asleep && m.clip === "sleep"), "nap: all asleep");
  M.poke(s, cat, T0 + 10);
  ok(!cat.asleep && cat.clip === "sulk", "poked awake: sulks");
  M.pet(s, whale, T0 + 10);
  ok(!whale.asleep && whale.clip === "pet", "petted awake: hearts");
}

// Dropped on a head: a tower. Picked from it: those above come along.
{
  const s = fresh(), crab = get(s, "crab"), cat = get(s, "cat"), dragon = get(s, "dragon");
  M.grab(s, cat, T0);
  ok(cat.held && cat.clip === "dangle", "grabbed: dangles");
  M.dragTo(s, cat, crab.x + 3, 30);
  ok(cat.lift === 30, "dragged up");
  M.drop(s, cat, T0 + 100);
  ok(cat.on === "crab" && Math.abs(mid(cat) - mid(crab)) < 0.01, "dropped over the crab: on its head, centred");
  ok(cat.lift === ART.h - 2 - ART.species.crab.box.y && crab.clip === "carry", "stands on its head; the crab carries (no breath)");
  M.grab(s, dragon, T0 + 200);
  M.dragTo(s, dragon, cat.x, 60);
  M.drop(s, dragon, T0 + 300);
  ok(dragon.on === "cat" && M.towerFrom(s, crab).map((m) => m.kind).join() === "crab,cat,dragon", "three high");
  M.grab(s, cat, T0 + 400);
  ok(cat.on === null && dragon.on === "cat" && crab.clip === "idle", "the cat picked out: the dragon comes along, the crab is free");
  M.dragTo(s, cat, 0, 0);
  M.drop(s, cat, T0 + 500);
  ok(cat.on === null && dragon.on === "cat" && dragon.lift === ART.h - 2 - ART.species.cat.box.y, "set down on the ground with the dragon still on it");
  // A tower stays awake; one alone naps.
  const t = M.nextAt(s);
  ok(Number.isFinite(t), "something is always due");
}

// Dropped beside one (not over it): that one slides aside, startled.
{
  const s = fresh(), crab = get(s, "crab"), cat = get(s, "cat");
  M.grab(s, cat, T0);
  M.dragTo(s, cat, crab.x + ART.species.crab.box.w * 0.7, 0);
  M.drop(s, cat, T0 + 50);
  const [a, b] = [span(crab), span(cat)].sort((x, y) => x[0] - y[0]);
  ok(cat.on === null && b[0] - a[1] >= M.GAP - 0.01 && crab.slide && crab.clip === "wow", "a near miss pushes the crab aside, startled");
}

// All four in one tower fits the strip.
{
  const s = fresh();
  M.towerAll(s, T0);
  const top = s.list.reduce((a, m) => (m.lift > a.lift ? m : a));
  ok(top.lift + ART.h <= M.STAGE_H + 0.01 && M.towerFrom(s, s.list[0]).length === 4, "a tower of four fits STAGE_H");
}

// Left alone for a day on a fake clock: always something next and later,
// clips end, naps come and go, strolls stay on the stage and between neighbours.
{
  let a = 7; // mulberry32
  const rand = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const s = M.stage(0, T0, rand);
  M.resize(s, 500, M.STAGE_H, T0);
  let now = T0, steps = 0, stuck = false, naps = 0, strolls = 0;
  while (now < T0 + 24 * 3600_000 && steps < 20000) {
    const at = M.nextAt(s);
    if (!(at > now - 1)) { stuck = true; break; }
    now = Math.max(now + 1, at);
    M.tick(s, now, rand);
    steps++;
    if (s.list.some((m) => m.walk)) strolls++;
    if (s.list.some((m) => m.asleep)) naps++;
    const g = s.list.map(span).sort((a, b) => a[0] - b[0]);
    if (g.some((x, i) => x[0] < -0.01 || x[1] > 500.01 || (i && x[0] - g[i - 1][1] < M.GAP - 0.01))) { stuck = true; console.log("overlap at", now - T0, JSON.stringify(g)); break; }
  }
  ok(!stuck, "a day alone: time always moves on and nobody overlaps or leaves the stage");
  ok(steps > 100 && steps < 20000, `a day alone takes a sane number of steps (${steps})`);
  ok(strolls > 0 && naps > 0, "a day alone has strolls and naps");
}

console.log(`mascots: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
