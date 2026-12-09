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
import * as S from "../mods/office-mascots/spots.js";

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
  m.x = M.PIPE.f * s.width - b.x - b.w / 2;
  M.tick(s, T0 + 1, rand);
  ok(s.ground.every((gm) => !gm.pipe), "pipe: the mushroom it grew is eaten");
  ok(m.scale === 1 + M.GROW && s.pipe.back > T0 + 1, "pipe: eating it makes it grow and the pipe waits");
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
  ok(a.pane?.x === 1096 && a.pane?.y === 863 && a.pane?.w === 200, `spots: the pane's bottom right, clear of the panel (${JSON.stringify(a.pane)})`);
  ok(a.agents?.x === 16 && a.agents?.y === 833 && a.agents?.w === 267, `spots: the Office Agent list's full width, above the sidebar footer (${JSON.stringify(a.agents)})`);
  ok(S.spots(layout(283, null), { width: 1920, height: 1001 }).pane.x === 1696, "spots: the panel hidden, the pane reaches the window's right");
  const rail = S.spots(layout(44, null), { width: 1920, height: 1001 });
  ok(rail.pane && !rail.agents, "spots: no list window on the sidebar's rail");
  const z = S.spots(layout(283, 592), { width: 3840, height: 2002 }, 2);
  ok(z.pane.x === 2192 && z.pane.y === 1726, "spots: at zoom 2, the same place in window px");
  ok(Object.keys(S.spots(layout(283, 592), { width: 500, height: 100 })).length === 0, "spots: no room, no windows");
  ok(Object.keys(S.spots(null, { width: 1920, height: 1001 })).length === 0 && Object.keys(S.spots(office, null)).length === 0, "spots: nothing to measure, no windows");
}

console.log(`mascots: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
