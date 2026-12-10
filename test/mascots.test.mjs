// Tests for the mascots: their art (tools/mascot-art.mjs and the
// WebPs tools/build-mascots.mjs made from it) and what they do
// (mods/office-mascots/lib.js), on a fake clock, and where their windows sit
// over the Office layout (spots.js). No Herdr needed:
//
//     node test/mascots.test.mjs

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { W, H, GROUND, SPECIES, CLIPS, clipFrames, pose } from "../tools/mascot-art.mjs";
import { ART } from "../mods/office-mascots/art/assets.js";
import * as M from "../mods/office-mascots/lib.js";
import * as P from "../mods/office-mascots/pipes.js";
import * as SP from "../mods/office-mascots/spells.js";
import * as S from "../mods/office-mascots/spots.js";
import { BOSS_AIM } from "../mods/office-agents/fx/aim/assets.js";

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
const fresh = (w = 600, h = M.STAGE_H) => { const s = M.stage(0, T0, seq(0.5)); M.resize(s, w, h, T0); return s; };
const mario = () => fresh(200, P.FIELD_H);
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

// In the sidebar's strip they walk to a shelf, spring onto it, eat the little
// agent there, drop back, and go again; nobody naps.
{
  const rand = seq(0.5); // not a block (0.5 >= 0.4), and of five shelves the middle one
  const s = fresh(200);
  s.bounce = true;
  const t0 = T0 + 1;
  ok(M.tick(s, t0, rand) && s.list.every((m) => m.hop === "to" && m.walk && m.clip === "walk"), "bounce: everyone walks to a shelf");
  const walked = Math.max(...s.list.map((m) => m.hopAt));
  M.tick(s, walked + 1, rand);
  ok(s.list.every((m) => m.hop === "rise" && m.lift === M.SHELVES[2].h), "bounce: springs onto the middle shelf");
  const landed = walked + M.HOP_MS + 1;
  M.tick(s, landed, rand);
  ok(s.list.every((m) => m.hop === "stand" && m.lift === M.SHELVES[2].h), "bounce: stands on the shelf");
  ok(s.minis.filter((mn) => mn.shelf === 2).every((mn) => mn.eaten === landed && mn.back > landed), "bounce: the little agent there is eaten");
  ok(s.items.every((it) => !it.knocked && !it.eaten), "bounce: flowers on other shelves are left alone");
  ok(s.list.every((m) => (m.scale ?? 1) === 1), "bounce: no mushroom there, nobody grows");
  ok(Number.isFinite(M.nextAt(s)), "bounce: a moment always comes next");
  s.list.forEach((m) => { m.hop = null; m.hopAt = landed; m.clip = "idle"; m.napAt = T0; });
  M.tick(s, landed + 1, rand);
  ok(s.list.every((m) => m.hop === "to"), "bounce: walks off again after a rest");
  ok(s.list.every((m) => !m.asleep), "bounce: nobody naps");
}

// A stone block: walk under it, butt it from below, and it drops the mushroom
// it held; the mascot lands on it and grows.
{
  const rand = seq(0.1); // below BLOCK_CHANCE: a block, the first one
  const s = fresh(200);
  s.bounce = true;
  ok(M.tick(s, T0 + 1, rand) && s.list.every((m) => m.hop === "to" && m.hopBlock === 0), "bounce: everyone walks under the block");
  const walked = Math.max(...s.list.map((m) => m.hopAt));
  M.tick(s, walked + 1, rand);
  ok(s.list.every((m) => m.hop === "rise" && m.lift === M.BLOCKS[0].h - ART.h), "bounce: springs up to butt it");
  const butted = walked + M.HOP_MS + 1;
  M.tick(s, butted, rand);
  ok(s.blocks[0].open === butted && s.blocks[0].back > butted, "bounce: the block opens");
  ok(s.ground.length === 1 && s.ground[0].f === M.BLOCKS[0].f && s.ground[0].knocked === butted, "bounce: it drops the mushroom it held");
  ok(s.list.every((m) => m.hop === "fall"), "bounce: and drops back down");
  M.tick(s, butted + M.HOP_MS + 2, rand);
  ok(s.list.every((m) => !m.hop), "bounce: back on the floor");
  M.tick(s, butted + M.HOP_MS + 3, rand);
  ok(s.ground.length === 0 && s.list.some((m) => m.scale === 1 + M.GROW), "bounce: the dropped mushroom is eaten and one grows");
}

// The pipe grows a mushroom on top; walking past eats it.
{
  const rand = seq(0.9);
  const s = fresh(200);
  s.bounce = true;
  s.pipe.back = T0;
  const m = s.list[0], b = ART.species[m.kind].box;
  m.x = M.mushroomPipe(s).x - b.x - b.w / 2;
  M.tick(s, T0 + 1, rand);
  ok(s.ground.every((gm) => !gm.pipe), "pipe: the mushroom it grew is eaten");
  ok(m.scale === 1 + M.GROW && s.pipe.back > T0 + 1, "pipe: eating it makes it grow and the pipe waits");
}

// The same mascot keeps its mushroom growth as it enters one pipe and exits another.
{
  const rand = seq(0.9), s = mario();
  const ports = P.portsAt(s.width), floor = P.FIELD_H - P.GROUND_DEPTH;
  ok(ports.length === 5 && ports[3].h + ART.h * M.BIG <= floor, "warp: a fully grown mascot fits on the tallest upright pipe");
  ok(P.PIPE_W === 34 && Math.abs(ports[0].h - ports[0].base) === 34, "warp: ground pipes are slightly narrower and shorter");
  ok(ports.every((p) => Math.abs(p.h - p.base) >= 30), "warp: every pipe still has a tall body, not just a rim");
  ok(M.mascotScale(s, { scale: 1 }) === 1 && M.mascotScale({ warpPipes: true }, { scale: M.BIG }) === 0.82 * M.BIG,
    "warp: only sidebar sprites are shrunk, preserving mushroom growth");
  for (const width of [120, 200, 320]) {
    const [left, right, lower, middle, upper] = P.portsAt(width);
    ok(left.x < width / 4 && right.x > width * 3 / 4 && left.h === right.h, "warp: ground mouths are at opposite ends at each width");
    ok(upper.x < middle.x && middle.x < lower.x && lower.h < middle.h && middle.h < upper.h, "warp: mouth positions rise across the stage toward the ceiling pipe");
    ok(upper.hanging && upper.base === floor, "warp: the inverted pipe is attached to the ceiling");
  }
  ok(!M.sendThroughPipe(s, 3, T0, rand), "warp: not on the terminal stage");
  s.bounce = s.warpPipes = true;
  s.pipe.back = T0;
  s.list[0].x += ports[0].x - mid(s.list[0]);
  ok(M.sendThroughPipe(s, 3, T0, rand), "warp: click selects the highest upright exit");
  const m = s.list.find((m) => m.warp);
  const step = () => { const at = m.warp.at; M.tick(s, at, rand, false); return at; };
  ok(m.warp.phase === "approach" && mid(m) === ports[0].x, "warp: walks to the ground entrance");
  ok(!M.sendThroughPipe(s, 1, T0, rand), "warp: a second click does not interrupt travel");
  step();
  ok(m.warp.phase === "jump" && m.scale === 1 + M.GROW, "warp: the traveler still eats a mushroom at the ground pipe");
  step(); step();
  ok(m.warp.phase === "sink" && m.warp.port === 0, "warp: disappears into the entrance before changing floors");
  step();
  ok(m.warp.phase === "arrive" && m.warp.port === 3 && mid(m) === ports[3].x && m.lift === ports[3].h, "warp: arrives hidden at the selected exit, not an intermediate floor");
  step();
  ok(m.warp.phase === "emerge" && m.scale === 1 + M.GROW, "warp: the same grown mascot emerges");
  const now = step();
  ok(m.warp.phase === "stand" && M.sendThroughPipe(s, 2, now, rand), "warp: click a different pipe to travel between upper floors");
  step(); step(); step();
  ok(m.warp.port === 2 && m.warp.phase === "stand", "warp: arrives at the second selected exit");
  step(); step(); step(); step(); step();
  ok(!m.warp && m.lift === 0 && mid(m) === ports[0].x, "warp: returns through the ground pipe and resumes playing");
}

for (const exit of [0, 1]) {
  const rand = seq(0.5), s = mario(), ports = P.portsAt(s.width);
  s.bounce = s.warpPipes = true;
  ok(M.sendThroughPipe(s, exit, T0, rand), "warp: either end can be selected at ground level");
  const m = s.list.find((m) => m.warp);
  ok(m.warp.port === 1 - exit && mid(m) === ports[1 - exit].x, "warp: enters at the other end of the stage");
  for (let i = 0; i < 7; i++) M.tick(s, m.warp.at, rand, false);
  ok(!m.warp && !m.lift && mid(m) === ports[exit].x, "warp: emerges and lands at the chosen end");
}

{
  const rand = seq(0.5), s = mario();
  s.bounce = s.warpPipes = true;
  const ports = P.portsAt(s.width), exit = ports.length - 1;
  ok(M.sendThroughPipe(s, exit, T0, rand), "warp: the ceiling exit is selectable");
  const m = s.list.find((m) => m.warp);
  m.scale = M.BIG;
  const step = () => M.tick(s, m.warp.at, rand, false);
  step(); step(); step(); step(); step();
  ok(m.warp.phase === "emerge" && m.warp.port === exit && Math.abs(m.lift + ART.h * M.mascotScale(s, m) - ports[exit].h) < 0.01, "warp: ceiling exit emerges below its mouth, feet first");
  step();
  ok(m.warp.phase === "land" && m.lift === 0, "warp: drops to the floor instead of standing on the ceiling");
  step();
  ok(!m.warp && mid(m) === ports[exit].x, "warp: resumes playing after falling from the ceiling exit");
}

{
  const rand = seq(0.5), s = mario();
  s.bounce = s.warpPipes = true;
  M.tick(s, s.warpAt, rand, false);
  ok(s.list.every((m) => !m.warp), "warp: no automatic trip while hidden");
  M.tick(s, s.warpAt, rand, true);
  const m = s.list.find((m) => m.warp);
  ok(m?.warp.phase === "approach" && m.warp.port !== m.warp.to, "warp: starts a trip without a click");
  const revived = M.revive(JSON.parse(JSON.stringify(s)), s.warpAt, rand);
  ok(revived.list.every((m) => !m.warp && m.lift === 0), "warp: a recreated stage never leaves a mascot hidden in a pipe");
  M.grab(s, m, s.warpAt);
  ok(!m.warp && m.held, "warp: grabbing the traveler interrupts the trip");
}

// ---- a stage saved and put back (a window moved is a new copy) ----

{
  const T0 = 1_000_000, rand = seq(0.5);
  const s = M.stage(200, T0, rand, M.STAGE_H);
  const [crab, cat] = s.list;
  M.grab(s, cat, T0, rand);
  M.dragTo(s, cat, crab.x, 40);
  M.drop(s, cat, T0, rand);
  M.poke(s, crab, T0, rand);
  const back = M.revive(JSON.parse(JSON.stringify(s)), T0 + 10, rand);
  ok(back && back.list.find((m) => m.kind === "cat").on === "crab", "revive: a tower stays a tower");
  ok(back.list.every((m) => !m.walk && !m.held && !m.slide && !m.fall), "revive: nobody mid-stroll, in hand or falling");
  ok(back.list.find((m) => m.kind === "crab").clip === "happy" && back.list.find((m) => m.kind === "cat").clip === "land", "revive: a clip that hasn't run out keeps playing");
  ok(back.wanderAt > T0 + 10, "revive: a stroll is still to come");
  const old = JSON.parse(JSON.stringify(s));
  delete old.items;
  delete old.minis;
  const oldBack = M.revive(old, T0 + 10, rand);
  ok(oldBack?.items?.length === 2 && oldBack?.minis?.length === 5, "revive: an old stage gets the shelves' flowers, mushrooms and little agents back");
  const loose = JSON.parse(JSON.stringify(s));
  loose.items = [{ x: 1, knocked: 0, back: 0 }];
  ok(M.revive(loose, T0 + 10, rand)?.items?.every((it) => it.kind && Number.isInteger(it.shelf)), "revive: the first version's loose items become the shelf's props");
  ok(M.revive(null, T0) === null && M.revive({ list: [] }, T0) === null && M.revive({ list: s.list.slice(1) }, T0) === null, "revive: not a stage, null");
}

// A window put back in place while one is strolling: it stops where it had got
// to, not at the destination it was headed for (a new window can't animate the
// rest of a stroll, and rendering `x` would teleport it).
{
  const T0 = 1_000_000, rand = seq(0.5);
  const s = M.stage(200, T0, rand, M.STAGE_H);
  const crab = get(s, "crab");
  crab.walk = { from: crab.x, t0: T0, ms: 1000 };
  crab.x += 40;
  M.play(crab, "walk", T0);
  const at = M.xAt(crab, T0 + 500);
  const back = M.revive(JSON.parse(JSON.stringify(s)), T0 + 500, rand);
  const r = back.list.find((m) => m.kind === "crab");
  ok(!r.walk && Math.abs(r.x - at) < 0.01 && r.clip === "idle", "revive: a stroll stops where it had got to, not at its destination");
  const ended = M.revive(JSON.parse(JSON.stringify(s)), T0 + 2000, rand);
  const e = ended.list.find((m) => m.kind === "crab");
  ok(Math.abs(e.x - (at + 20)) < 0.01 && e.clip === "idle", "revive: a stroll already over leaves it at its destination");
}

// Pane encounters pause two patrols for a chase, then a harmless spar.
{
  const rand = seq(0.5);
  const start = () => {
    const s = fresh(760);
    s.patrol = true;
    M.resetEncounter(s, T0, rand);
    const at = s.encounterAt;
    M.tick(s, at, rand, false);
    ok(!s.encounter, "pane play: a scene doesn't start while hidden");
    M.tick(s, at, rand);
    return { s, at, chaser: s.list.find((m) => M.encounterRole(s, m) === "chase"), runner: s.list.find((m) => M.encounterRole(s, m) === "flee") };
  };
  const { s, chaser, runner } = start();
  ok(chaser?.walk && runner?.walk && chaser.face === runner.face, "pane play: two mascots run in the same direction");
  if (chaser && runner) {
    const chased = s.encounterAt;
    ok(M.nextAt(s) <= chased, "pane play: the spar is scheduled");
    ok(Math.abs(mid(chaser) - mid(runner)) < Math.abs(chaser.walk.from - runner.walk.from), "pane play: the chaser closes the gap");
    const x = runner.x;
    M.tick(s, chased, rand);
    ok(M.encounterRole(s, chaser) === "spar" && M.encounterRole(s, runner) === "oof", "pane play: the badges change after the chase");
    ok(chaser.clip === "special" && runner.clip === "wow" && runner.slide && runner.x !== x, "pane play: playful attack, startled recoil");
    ok(span(runner)[0] >= 0 && span(runner)[1] <= s.width, "pane play: recoil stays within the strip");
    const done = s.encounterAt;
    M.tick(s, done, rand);
    ok(!s.encounter && s.encounterAt > done, "pane play: patrol resumes and the next scene waits");
  }

  const interrupted = start();
  if (interrupted.chaser && interrupted.runner) {
    const now = interrupted.at + 100, x = M.xAt(interrupted.runner, now);
    M.poke(interrupted.s, interrupted.chaser, now, rand);
    ok(!interrupted.s.encounter && !interrupted.runner.walk && interrupted.runner.x === x,
      "pane play: a click interrupts both sides without teleporting the runner");
  }
  const busy = fresh(760);
  busy.patrol = true;
  M.resetEncounter(busy, T0, rand);
  M.napAll(busy, T0, rand);
  const due = busy.encounterAt;
  M.tick(busy, due, rand);
  ok(!busy.encounter && M.nextAt(busy) > due, "pane play: sleepers don't enter a scene or cause an immediate retry");
}

// Boss moves are queued without interrupting patrol, then used once in the right role.
{
  const rand = seq(0.5), unarmed = fresh(760);
  const cat = get(unarmed, "cat");
  ok(!M.cycleBossMove(unarmed, cat), "Boss: no manual moves outside the pane");
  unarmed.patrol = true;
  ok(M.BOSS_MOVES.every((move) => M.cycleBossMove(unarmed, cat) && cat.bossMove === move), "Boss: clicks cycle every Boss move");
  ok(M.cycleBossMove(unarmed, cat) && cat.bossMove === "dash", "Boss: cycling wraps back to Dash");
  M.enableBossMoves(unarmed, T0);
  const giftAt = unarmed.bossAt;
  M.tick(unarmed, giftAt, rand, false);
  ok(unarmed.bossAt === giftAt && unarmed.list.filter((m) => m.bossMove).length === 1, "Boss: auto gift waits while hidden");
  M.tick(unarmed, giftAt, rand);
  ok(unarmed.bossAt > giftAt && cat.bossMove === "dash" && unarmed.list.filter((m) => m.bossMove).length === 2,
    "Boss: auto gift fills one empty slot and doesn't replace the player's choice");
  ok(get(M.revive(JSON.parse(JSON.stringify(unarmed)), giftAt, rand), "cat").bossMove === "dash", "Boss: queued move survives reopening");

  const start = (dash = false) => {
    const s = fresh(760);
    s.patrol = true;
    if (dash) for (const m of s.list) M.cycleBossMove(s, m);
    M.resetEncounter(s, T0, rand);
    const now = s.encounterAt;
    M.tick(s, now, rand);
    return { s, now, chaser: get(s, s.encounter?.chaser), runner: get(s, s.encounter?.runner) };
  };
  const normal = start(), fast = start(true);
  ok(M.usedBossMove(fast.s, fast.chaser) === "dash" && !fast.chaser.bossMove && fast.runner.bossMove === "dash",
    "Boss: Dash is spent only by the chaser");
  ok(fast.s.encounterAt - fast.now < normal.s.encounterAt - normal.now, "Boss: Dash shortens the chase");

  for (const block of [false, true]) {
    const { s, chaser, runner } = start();
    for (let i = 0; i < 3; i++) M.cycleBossMove(s, chaser);
    if (block) for (let i = 0; i < 2; i++) M.cycleBossMove(s, runner);
    const x = runner.x;
    M.tick(s, s.encounterAt, rand);
    ok(!chaser.bossMove && M.usedBossMove(s, chaser) === "stun", "Boss: Stun is consumed at the spar");
    ok(block ? !runner.bossMove && M.usedBossMove(s, runner) === "shield" && runner.x === x && runner.clip === "happy"
      : runner.clip === "sulk" && runner.x !== x, block ? "Boss: Shield blocks stun and recoil" : "Boss: an unshielded runner is briefly stunned");
    M.tick(s, s.encounterAt, rand);
    ok(!M.usedBossMove(s, chaser) && !M.usedBossMove(s, runner), "Boss: active move badges clear after the encounter");
  }
  for (const move of M.BOSS_MOVES) ok(existsSync(join(root, `mods/office-mascots/icons/${move}.svg`)), `Boss: ${move} has an icon`);
}

// The pane's spells are the Boss's three, aimed down the strip.
{
  ok(JSON.stringify(SP.SPELL_NAMES) === JSON.stringify(Object.keys(BOSS_AIM)), "spells: the Boss's three, in order");
  for (const name of SP.SPELL_NAMES) {
    const ours = SP.SPELLS[name], theirs = BOSS_AIM[name];
    ok(ours.hit === theirs.hit && ours.ms === theirs.ms && ours.range === theirs.range, `spells: ${name} timing matches the Boss's`);
    ok(JSON.stringify(ours.r) === JSON.stringify(theirs.aim[0]), `spells: ${name} right frame matches the Boss's`);
    ok(JSON.stringify(ours.l) === JSON.stringify(theirs.aim[12]), `spells: ${name} left frame matches the Boss's`);
    for (const i of [0, 12]) {
      const copy = readFileSync(join(root, `mods/office-mascots/art/aim/${name}-${i}.webp`));
      ok(copy.equals(readFileSync(join(root, `mods/office-agents/fx/aim/${name}-${i}.webp`))),
        `spells: ${name}-${i}.webp is the Boss's frame, copied locally`);
    }
  }
  const from = { x: 100, y: 70 }, to = { x: 200, y: 66 };
  const aim = SP.aimSpell("chain-lightning", from, to);
  const source = BOSS_AIM["chain-lightning"], frame = source.aim[0];
  const scale = Math.max(0.3, Math.hypot(to.x - from.x, to.y - from.y) / source.range);
  ok(aim.index === 0 && aim.scale === scale && Math.abs(aim.start.x - (from.x - frame.ox * scale)) < 1e-9
    && Math.abs(aim.end.x - (to.x - (frame.ox + frame.dx) * scale)) < 1e-9, "spells: the cast starts at the hand and ends on the target");
  ok(SP.aimSpell("chain-lightning", to, from).index === 12, "spells: casting left uses the left frame");
  ok(SP.pickSpell("chain-lightning", seq(0.99)) !== "chain-lightning", "spells: never the same twice running");
}

// A held Boss move is used in the next scene, not left waiting behind a nearer pair.
{
  const rand = seq(0.5), s = fresh(760);
  s.patrol = true;
  const byX = [...s.list].sort((a, b) => mid(a) - mid(b));
  byX[2].bossMove = "volley";
  M.resetEncounter(s, T0, rand);
  M.tick(s, s.encounterAt, rand);
  ok([s.encounter?.chaser, s.encounter?.runner].includes(byX[2].kind), "pane play: a held Boss move brings its owner into the next scene");
}

// A Volley takes both actors airborne: four shots back and forth, then both land.
{
  const rand = seq(0.5);
  const start = () => {
    const s = fresh(760);
    s.patrol = true;
    M.resetEncounter(s, T0, rand);
    M.tick(s, s.encounterAt, rand);
    const runner = get(s, s.encounter.runner);
    runner.bossMove = "volley";
    M.tick(s, s.encounterAt, rand);
    return { s, chaser: get(s, s.encounter.chaser), runner };
  };
  const { s, chaser, runner } = start();
  ok(s.encounter.phase === "air" && s.encounter.air.step === "rise", "Volley: the chase ends with both airborne");
  ok(!runner.bossMove && M.usedBossMove(s, runner) === "volley", "Volley: the move is spent on take-off");
  ok(chaser.lift > 0 && runner.lift > 0 && chaser.face !== runner.face, "Volley: both lift off, facing each other");

  // The chaser shields, so the runner's first shot is blocked.
  chaser.bossMove = "shield";
  const steps = [], shots = [];
  let blocked = false, now = s.encounterAt;
  for (let i = 0; i < 60 && s.encounter; i++) {
    now = Math.max(now + 1, s.encounterAt);
    M.tick(s, now, rand);
    const air = s.encounter?.air;
    if (!air) break;
    if (!steps.includes(air.step)) steps.push(air.step);
    if (air.step === "charge") {
      const shooter = get(s, air.turn);
      const target = get(s, air.turn === s.encounter.chaser ? s.encounter.runner : s.encounter.chaser);
      shots.push({ kind: air.turn, skill: air.shot.skill,
        facesTarget: (mid(target) > mid(shooter) ? "r" : "l") === shooter.face });
    }
    if (air.step === "hit" && air.shot.blocked && !blocked) {
      blocked = true;
      ok(!chaser.bossMove && M.usedBossMove(s, chaser) === "shield", "Volley: Shield blocks the first return shot");
    }
  }
  ok(shots.length === 4 && shots.every((shot, i) => i === 0 || shot.kind !== shots[i - 1].kind), "Volley: four shots, alternating");
  ok(shots.every((shot) => shot.facesTarget), "Volley: the shooter turns to its target");
  ok(shots.every((shot) => SP.SPELL_NAMES.includes(shot.skill)) && new Set(shots.map((shot) => shot.skill)).size >= 2,
    "Volley: the Boss's spells, never the same twice running");
  ok(steps.includes("flight") && steps.includes("hit") && steps.includes("land"), "Volley: it flies, hits and lands");
  ok(blocked, "Volley: the shield blocks a shot");
  ok(!s.encounter && chaser.lift === 0 && runner.lift === 0, "Volley: both land and the scene ends");

  // The mod's `volley` command shows it at once.
  const cmd = fresh(760);
  ok(!M.forceVolley(cmd, T0), "Volley command: nothing outside the pane");
  cmd.patrol = true;
  ok(M.forceVolley(cmd, T0) && cmd.encounter.phase === "air" && cmd.encounter.air.step === "rise",
    "Volley command: two mascots take off at once");
  ok(cmd.list.filter((m) => m.lift > 0).length === 2, "Volley command: only the pair is airborne");
  ok(!M.forceVolley(cmd, T0), "Volley command: a scene is already running");
}

// ---- where their windows sit over the Office layout ----

{
  const office = JSON.parse(readFileSync(join(root, "layouts/office.json"), "utf8"));
  const find = (n, id) => (n.id === id ? n : (n.children ?? []).map((c) => find(c, id)).find(Boolean));
  const layout = (sidebar, panel) => {
    const l = JSON.parse(JSON.stringify(office));
    find(l, "sidebar").size = { px: sidebar };
    Object.assign(find(l, "panel"), panel == null ? { hidden: true } : { hidden: false, size: { px: panel } });
    return l;
  };
  ok(find(office, "main") && find(office, "agents") && find(office, "status") && find(office, "sidebar-footer"), "spots: the Office layout still has the blocks spots.js measures");
  ok(office.floating?.some((f) => f.content?.mod === "office-mascots" && f.content?.props?.launcher), "spots: the Office layout floats the mascots' launcher");
  // Measured in Herdr: a 1920 x 1001 window, sidebar 283, panel 592.
  const a = S.spots(layout(283, 592), { width: 1920, height: 1001 });
  ok(a.pane?.x === 536 && a.pane?.y === 863 && a.pane?.w === 760, `spots: the wider pane stage stays clear of the panel (${JSON.stringify(a.pane)})`);
  ok(S.stageHeight("agents") === P.FIELD_H && S.stageHeight("pane") === M.STAGE_H, "spots: only the sidebar is taller");
  ok(a.agents?.x === 16 && a.agents?.y === 921 - P.FIELD_H && a.agents?.w === 267, `spots: the Office Agent list's full width, above the sidebar footer (${JSON.stringify(a.agents)})`);
  ok(S.spots(layout(283, null), { width: 1920, height: 1001 }).pane.x === 1136, "spots: the panel hidden, the pane reaches the window's right");
  const narrow = S.spots(layout(283, 592), { width: 1100, height: 1001 });
  ok(narrow.pane?.x === 315 && narrow.pane?.w === 161, "spots: the pane stage shrinks between the sidebar and the right panel");
  const tooNarrow = S.spots(layout(283, 592), { width: 1000, height: 1001 });
  ok(!tooNarrow.pane && tooNarrow.agents, "spots: only the sidebar stage remains when the pane is too narrow");
  const rail = S.spots(layout(44, null), { width: 1920, height: 1001 });
  ok(rail.pane && !rail.agents, "spots: no list window on the sidebar's rail");
  const z = S.spots(layout(283, 592), { width: 3840, height: 2002 }, 2);
  ok(z.pane.x === 2 * a.pane.x && z.pane.y === 2 * a.pane.y && z.pane.w === 2 * a.pane.w, "spots: at zoom 2, both placement and width scale");

  const stage = fresh(a.pane.w), rand = seq(0.5);
  stage.patrol = true;
  const whale = get(stage, "whale");
  whale.face = "l";
  let now = T0 + 1;
  ok(!M.tick(stage, now, rand, false) && !whale.walk, "pane patrol: nobody starts walking while hidden");
  M.tick(stage, now, rand);
  ok(whale.walk && whale.hop === "to" && whale.walk.from - whale.x > 100, "pane patrol: walks across the strip without waiting for a wander");
  M.tick(stage, now = whale.hopAt, rand);
  ok(whale.hop === "rise" && whale.lift > 0 && whale.x < whale.walk?.from, "pane patrol: jumps forward off the floor");
  M.tick(stage, now = whale.hopAt, rand);
  ok(whale.hop === "fall" && whale.lift === 0 && whale.x < whale.walk?.from, "pane patrol: continues forward while landing, without stopping on a shelf");
  let leftmost = mid(whale), turned = false, inBounds = true;
  for (let i = 0; i < 150; i++) {
    now = Math.max(now + 1, M.nextAt(stage));
    M.tick(stage, now, rand);
    leftmost = Math.min(leftmost, mid(whale));
    turned ||= whale.face === "r" && mid(whale) > leftmost + 100;
    inBounds &&= stage.list.every((m) => span(m)[0] >= -0.01 && span(m)[1] <= a.pane.w + 0.01);
  }
  ok(turned && inBounds, "pane patrol: turns and crosses back, staying within the strip");
  ok(stage.ground.length === 0 && stage.list.every((m) => m.scale === 1 && !m.warp), "pane patrol: no mushrooms or pipes");

  const interrupted = fresh(a.pane.w), cat = get(interrupted, "cat");
  interrupted.patrol = true;
  M.tick(interrupted, T0 + 1, rand);
  M.tick(interrupted, cat.hopAt, rand);
  ok(cat.lift > 0, "pane patrol: a hop is in progress");
  M.poke(interrupted, cat, cat.hopAt - 50, rand);
  ok(!cat.hop && !cat.walk && cat.lift === 0, "pane patrol: poking a jumping mascot brings it back to the ground");
  ok(Object.keys(S.spots(layout(283, 592), { width: 500, height: 100 })).length === 0, "spots: no room, no windows");
  ok(Object.keys(S.spots(null, { width: 1920, height: 1001 })).length === 0 && Object.keys(S.spots(office, null)).length === 0, "spots: nothing to measure, no windows");
}

console.log(`mascots: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
