// Tests for the mascots: their art (tools/mascot-art.mjs and the
// WebPs tools/build-mascots.mjs made from it) and what they do
// (mods/office-mascots/lib.js), on a fake clock, and where their windows sit
// over the Office layout (spots.js). No Herdr needed:
//
//     node test/mascots.test.mjs

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { W, H, GROUND, SPECIES, EXTERNAL, CLIPS, clipFrames, pose } from "../tools/mascot-art.mjs";
import { ART } from "../mods/office-mascots/art/assets.js";
import * as M from "../mods/office-mascots/lib.js";
import * as P from "../mods/office-mascots/pipes.js";
import * as SP from "../mods/office-mascots/spells.js";
import * as S from "../mods/office-mascots/spots.js";
import { BOSS_AIM } from "../mods/office-mascots/spell-aim.js";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };

// ---- the art ----

const PLAYABLE = M.KINDS.filter((kind) => !M.isPlain(kind));
ok(JSON.stringify([...Object.keys(SPECIES), ...Object.keys(EXTERNAL)]) === JSON.stringify(M.KINDS), "the art's species are the mod's KINDS, in order");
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
  // Feet on the ground.
  const g = pose(sp);
  ok(g[GROUND].some((c) => c !== "."), `${name}: stands on GROUND`);
  // Mirrored for left, but a symbol reads the same either way.
  const r = pose(sp, { sym: { k: "ask", y: 0 } }), l = pose(sp, { sym: { k: "ask", y: 0 }, face: "l" });
  ok(JSON.stringify(pose(sp, { face: "l" }).map((row) => [...row].reverse())) === JSON.stringify(g), `${name}: left is right mirrored`);
  ok(r.slice(0, 2).map((row) => row.slice(W - 4, W - 1).join("")).join() === l.slice(0, 2).map((row) => row.slice(1, 4).join("")).join(), `${name}: "?" is not mirrored`);
}
for (const kind of M.KINDS) {
  const b = ART.species[kind].box, frame = ART.species[kind].frame ?? { w: ART.w, h: ART.h };
  ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= frame.w && b.y + b.h <= frame.h, `${kind}: its body box is inside the frame`);
}
for (const [name, ext] of Object.entries(EXTERNAL)) {
  ok(M.isPlain(name) && ART.species[name]?.plain === true, `${name}: external plain mascot`);
  ok(ART.species[name].frame.w === ext.frame.w * (ext.scale ?? 1) && ART.species[name].frame.h === ext.frame.h * (ext.scale ?? 1), `${name}: scaled frame size`);
  ok(JSON.stringify(Object.keys(ART.species[name].clips)) === JSON.stringify(Object.keys(ext.clips)), `${name}: assets.js has its own clips`);
  for (const clip of Object.keys(ext.clips)) {
    const def = ext.clips[clip];
    if (def.base) {
      ok(ART.species[name].clips[clip].base === def.base && ART.species[name].clips[clip].ms === def.ms,
        `${name} ${clip}: virtual clip points at its base sheet`);
      ok(!existsSync(join(root, `mods/office-mascots/art/${name}-${clip}-r.webp`)), `${name} ${clip}: virtual clip has no webp yet`);
      continue;
    }
    ok(existsSync(join(root, `mods/office-mascots/art/${name}-${clip}-r.webp`)) && existsSync(join(root, `mods/office-mascots/art/${name}-${clip}-l.webp`)), `${name} ${clip}: webps are built`);
    ok(ART.species[name].clips[clip].ms === def.frames * def.ms, `${name} ${clip}: assets.js length matches its frame timing`);
  }
  for (const face of ["l", "r"]) ok(existsSync(join(root, `mods/office-mascots/art/${name}-idle-${face}.png`)), `${name} idle ${face} uses a static sprite`);
}

// The desk window's strip is as high as the tallest tower.
const deskH = Number(readFileSync(join(root, "mods/office-agents/desk-window.js"), "utf8").match(/const DESK_MASCOTS_H = (\d+);/)?.[1]);
ok(deskH === M.STAGE_H, `office-agents' DESK_MASCOTS_H (${deskH}) is office-mascots' STAGE_H (${M.STAGE_H})`);
const sideH = Number(readFileSync(join(root, "mods/office-agents/main.js"), "utf8").match(/const SIDEBAR_MASCOTS_H = (\d+);/)?.[1]);
ok(sideH === P.FIELD_H, `office-agents' SIDEBAR_MASCOTS_H (${sideH}) is office-mascots' FIELD_H (${P.FIELD_H})`);

// ---- what they do ----

const T0 = 1_000_000;
const fresh = (w = 600, h = M.STAGE_H) => { const s = M.stage(0, T0, seq(0.5)); M.resize(s, w, h, T0); return s; };
const mario = () => fresh(200, P.FIELD_H);
const get = (s, kind) => s.list.find((m) => m.kind === kind);
const mid = (m) => m.x + ART.species[m.kind].box.x + ART.species[m.kind].box.w / 2;
const span = (m) => [m.x + ART.species[m.kind].box.x, m.x + ART.species[m.kind].box.x + ART.species[m.kind].box.w];

{
  const s = fresh();
  const crab = get(s, "crab"), cat = get(s, "cat"), dragon = get(s, "dragon");
  s.list = [crab, cat, dragon];
  crab.x = 100; cat.x = 136; dragon.x = 152;
  ok(M.ambientSignature(s, T0) === "crab" && crab.clip === "special" && cat.clip === "happy" && dragon.clip === "idle"
    && crab.face === "r" && cat.face === "l", "High Five: only the crab and nearest partner face each other and play");
  ok(!M.cheer(s, T0) && !M.ambientSignature(s, T0), "social scenes don't overlap");
  M.tick(s, Math.max(crab.until, cat.until), seq(0.5));
  ok(crab.clip === "idle" && cat.clip === "idle" && !s.signature, "High Five: both return to idle and the cue is cleared");
  dragon.held = true;
  ok(!M.ambientSignature(s, T0 + 2000) && !M.cheer(s, T0 + 2000), "social scenes don't start during a drag");
  dragon.held = false;
  ok(M.cheer(s, T0 + 2000) && s.list.filter((m) => m.clip === "happy").length === 1, "Kudos: only one free mascot cheers");
}

for (const kind of PLAYABLE) {
  ok(Boolean(M.SIGNATURES[kind]?.name) && existsSync(join(root, `mods/office-mascots/icons/trick-${kind}.svg`)), `${kind}: signature has a name and icon`);
  const s = M.stage(300, T0, seq(0.5), M.STAGE_H, [kind]);
  const [actor] = s.list;
  M.poke(s, actor, T0, seq(0.9), true);
  ok(actor.clip === "special" && M.activeSignature(s, T0)?.kind === kind, `${kind}: first click starts a recognizable signature even alone`);
  M.poke(s, actor, T0 + 100, seq(0.9), true);
  ok(actor.clip === "jiggle" && !M.activeSignature(s, T0 + 100), `${kind}: the next click keeps its usual reaction and clears the cue`);
}

{
  const rand = seq(0.5);
  const s = M.stage(240, T0, rand, M.STAGE_H, ["cat", "whale"]);
  const cat = get(s, "cat"), whale = get(s, "whale");
  cat.x = 70; whale.x = 105;
  const start = M.KINDS.indexOf("whale");
  ok(M.ambientSignature(s, T0, start) === "whale" && cat.clip === "ask", "ambient rotation starts with the requested species");
  const replyAt = T0 + M.SIGNATURES.whale.delay;
  ok(M.nextAt(s) === replyAt, "Bubble Wash: the reply is scheduled without a frame loop");
  M.tick(s, replyAt, rand);
  ok(cat.clip === "special", "Bubble Wash: the cat grooms after getting splashed");
  const settled = Math.max(cat.until, whale.until);
  M.tick(s, settled, rand);
  ok(M.ambientSignature(s, settled, (start + 1) % M.KINDS.length) === "cat", "ambient cast wraps and skips absent species");

  const other = M.stage(240, T0, rand, M.STAGE_H, ["cat", "whale"]);
  const anotherCat = get(other, "cat"), anotherWhale = get(other, "whale");
  anotherCat.x = 70; anotherWhale.x = 105;
  M.poke(other, anotherWhale, T0, rand, true);
  M.pet(other, anotherCat, T0 + 100, rand);
  M.tick(other, replyAt, rand);
  ok(anotherCat.clip === "pet", "a delayed signature reply never interrupts petting");
  const reopened = M.revive(JSON.parse(JSON.stringify(other)), replyAt, rand, { partial: true });
  ok(reopened && !reopened.signature, "a reopened stage never replays an interrupted signature");
}

{
  const rand = seq(0.5), s = M.stage(240, T0, rand, P.FIELD_H, ["llama"]);
  s.bounce = true;
  M.openGarden(s, T0);
  const [llama] = s.list;
  M.poke(s, llama, T0, rand, true);
  M.tick(s, s.garden.next, rand);
  ok(llama.clip === "special" && !llama.hop, "garden autoplay doesn't interrupt a signature in progress");
}

{
  const s = fresh();
  const ground = s.list.map(span).sort((a, b) => a[0] - b[0]);
  ok(ground.every((g, i) => g[0] >= 0 && g[1] <= 600 && (!i || g[0] - ground[i - 1][1] >= M.GAP - 0.01)), "spread out: on the stage, GAP apart");
  ok(ground.at(-1)[1] > 500, "spread towards the right end, clear of the prompt");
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
  ok(s.list.every((m) => m.asleep && m.clip === "sleep"), "nap: all mascots asleep");
  M.poke(s, cat, T0 + 10);
  ok(!cat.asleep && cat.clip === "sulk", "poked awake: sulks");
  M.pet(s, whale, T0 + 10);
  ok(!whale.asleep && whale.clip === "pet", "petted awake: hearts");
}

// Dropped on a head: a tower. Picked from it: those above come along.
{
  const s = M.stage(600, T0, seq(0.5), M.STAGE_H, ["crab", "cat", "dragon"]);
  const crab = get(s, "crab"), cat = get(s, "cat"), dragon = get(s, "dragon");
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

// The whole roster in one tower fits the desk strip.
{
  const s = fresh();
  M.towerAll(s, T0);
  const top = s.list.reduce((a, m) => (m.lift > a.lift ? m : a));
  ok(top.lift + ART.h <= M.STAGE_H + 0.01 && M.towerFrom(s, s.list[0]).length === PLAYABLE.length
    && get(s, "aichan").on === null && get(s, "aichan").lift === 0, "a tower of every playing mascot fits STAGE_H; AI-chan stays grounded");
}

// Left alone for a day on a fake clock: always something next and later,
// clips end, naps come and go, strolls stay on the stage and between neighbours.
{
  let a = 7; // mulberry32
  const rand = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const s = M.stage(0, T0, rand);
  M.resize(s, 500, M.STAGE_H, T0);
  let now = T0, steps = 0, stuck = false, naps = 0, strolls = 0;
  while (now < T0 + 24 * 3600_000 && steps < 100000) {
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
  ok(steps > 100 && steps < 100000, `a day alone takes a sane number of steps (${steps})`);
  ok(strolls > 0 && naps > 0, "a day alone has strolls and naps");
}

// In the sidebar's strip they walk to a shelf, spring onto it, eat the little
// agent there, drop back, and go again; nobody naps.
{
  const rand = seq(0.5); // not a block (0.5 >= 0.4), and of five shelves the middle one
  const s = fresh(200);
  s.bounce = true;
  const players = () => s.list.filter((m) => !M.isPlain(m.kind));
  const t0 = T0 + 1;
  ok(M.tick(s, t0, rand) && players().every((m) => m.hop === "to" && m.walk && m.clip === "walk"), "bounce: everyone walks to a shelf");
  const walked = Math.max(...players().map((m) => m.hopAt));
  M.tick(s, walked + 1, rand);
  ok(players().every((m) => m.hop === "rise" && m.lift === M.SHELVES[2].h), "bounce: springs onto the middle shelf");
  const landed = walked + M.HOP_MS + 1;
  M.tick(s, landed, rand);
  ok(players().every((m) => m.hop === "stand" && m.lift === M.SHELVES[2].h), "bounce: stands on the shelf");
  ok(s.minis.filter((mn) => mn.shelf === 2).every((mn) => mn.eaten === landed && mn.back > landed), "bounce: the little agent there is eaten");
  ok(s.items.every((it) => !it.knocked && !it.eaten), "bounce: flowers on other shelves are left alone");
  ok(players().every((m) => (m.scale ?? 1) === 1), "bounce: no mushroom there, nobody grows");
  ok(Number.isFinite(M.nextAt(s)), "bounce: a moment always comes next");
  s.list.forEach((m) => { m.hop = null; m.hopAt = landed; m.clip = "idle"; m.napAt = T0; });
  M.tick(s, landed + 1, rand);
  ok(players().every((m) => m.hop === "to"), "bounce: walks off again after a rest");
  ok(s.list.every((m) => !m.asleep), "bounce: nobody naps");
}

// A stone block: walk under it, butt it from below, and it drops the mushroom
// it held; the mascot lands on it and grows.
{
  const rand = seq(0.1); // below BLOCK_CHANCE: a block, the first one
  const s = fresh(200);
  s.bounce = true;
  const players = () => s.list.filter((m) => !M.isPlain(m.kind));
  ok(M.tick(s, T0 + 1, rand) && players().every((m) => m.hop === "to" && m.hopBlock === 0), "bounce: everyone walks under the block");
  const walked = Math.max(...players().map((m) => m.hopAt));
  M.tick(s, walked + 1, rand);
  ok(players().every((m) => m.hop === "rise" && m.lift === M.BLOCKS[0].h - ART.h), "bounce: springs up to butt it");
  const butted = walked + M.HOP_MS + 1;
  M.tick(s, butted, rand);
  ok(s.blocks[0].open === butted && s.blocks[0].back > butted, "bounce: the block opens");
  ok(s.ground.length === 1 && s.ground[0].f === M.BLOCKS[0].f && s.ground[0].knocked === butted, "bounce: it drops the mushroom it held");
  ok(players().every((m) => m.hop === "fall"), "bounce: and drops back down");
  M.tick(s, butted + M.HOP_MS + 2, rand);
  ok(players().every((m) => !m.hop), "bounce: back on the floor");
  M.tick(s, butted + M.HOP_MS + 3, rand);
  ok(s.ground.length === 0 && players().some((m) => m.scale === 1 + M.GROW), "bounce: the dropped mushroom is eaten and one grows");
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
  ok(P.PIPE_W === 26 && Math.abs(ports[0].h - ports[0].base) === 28 && ports[1].horizontal === "r", "warp: pipes are compact and the right portal pipe is horizontal");
  ok(ports.every((p) => Math.abs(p.h - p.base) >= 26), "warp: every pipe still has a clear body, not just a rim");
  ok(M.mascotScale(s, { scale: 1 }) === 1 && M.mascotScale({ warpPipes: true }, { scale: M.BIG }) === M.STAGE_SCALE * M.BIG
    && M.mascotScale({ panePipe: true }, { scale: M.BIG }) === M.STAGE_SCALE * M.BIG,
    "warp: sidebar and terminal mascots share the same smaller base size while preserving mushroom growth");
  for (const width of [120, 200, 320]) {
    const [left, right, lower, middle, upper] = P.portsAt(width);
    ok(left.x < width / 4 && right.x > width * 3 / 4 && right.horizontal === "r", "warp: ground mouths are at opposite ends at each width");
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
  const mouth = (p) => (p.horizontal === "r" ? span(m)[1] : p.horizontal === "l" ? span(m)[0] : mid(m));
  ok(m.warp.port === 1 - exit && mouth(ports[1 - exit]) === ports[1 - exit].x, "warp: enters at the other end of the stage");
  for (let i = 0; i < 8 && m.warp; i++) M.tick(s, m.warp.at, rand, false);
  ok(!m.warp && !m.lift && mouth(ports[exit]) === ports[exit].x, "warp: emerges and lands at the chosen end");
}

{
  const rand = seq(0.5), s = mario();
  s.bounce = s.warpPipes = true;
  const ports = P.portsAt(s.width), exit = ports.length - 1;
  ok(M.sendThroughPipe(s, exit, T0, rand), "warp: the ceiling exit is selectable");
  const m = s.list.find((m) => m.warp);
  m.scale = M.BIG;
  const step = () => M.tick(s, m.warp.at, rand, false);
  while (m.warp && m.warp.phase !== "emerge") step();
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
  ok(back.list.find((m) => m.kind === "crab").clip === "happy" && back.list.find((m) => m.kind === "cat").clip === "happy", "revive: a tower's group clip keeps playing");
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
  const s = M.stage(400, T0, rand, M.STAGE_H, ["crab", "cat"]);
  const crab = get(s, "crab");
  crab.walk = { from: crab.x, t0: T0, ms: 1000 };
  crab.x += 40;
  M.play(crab, "walk", T0);
  const at = M.xAt(crab, T0 + 500);
  const back = M.revive(JSON.parse(JSON.stringify(s)), T0 + 500, rand, { partial: true });
  const r = back.list.find((m) => m.kind === "crab");
  ok(!r.walk && Math.abs(r.x - at) < 0.01 && r.clip === "idle", "revive: a stroll stops where it had got to, not at its destination");
  const ended = M.revive(JSON.parse(JSON.stringify(s)), T0 + 2000, rand, { partial: true });
  const e = ended.list.find((m) => m.kind === "crab");
  ok(Math.abs(e.x - (at + 20)) < 0.01 && e.clip === "idle", "revive: a stroll already over leaves it at its destination");
}

// Use one pair for tests that advance a single scene through its full lifecycle.
const onePair = (rand) => M.stage(760, T0, rand, M.STAGE_H, ["crab", "cat"]);

// Pane encounters pause two patrols for a chase, then a harmless spar.
{
  const rand = seq(0.5);
  const start = (s = onePair(rand)) => {
    s.patrol = true;
    M.resetEncounter(s, T0, rand);
    const due = s.encounterAt;
    M.tick(s, due, rand, false);
    ok(!s.encounter, "pane play: a scene doesn't start while hidden");
    const at = s.nextEncounterAt;
    ok(at > due, "pane play: a skipped scene is rescheduled, not replayed on return");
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

  const quiet = onePair(rand);
  quiet.patrol = quiet.quiet = true;
  M.resetEncounter(quiet, T0, rand);
  const quietDue = quiet.encounterAt;
  M.tick(quiet, quietDue, rand);
  ok(!quiet.encounter && quiet.nextEncounterAt > quietDue, "pane play: terminal focus skips an automatic chase");

  const interrupted = start(fresh(760));
  ok(interrupted.s.encounters.length === 1 && interrupted.chaser && interrupted.runner,
    "pane play: the full roster starts only one chase");
  if (interrupted.chaser && interrupted.runner) {
    const now = interrupted.at + 100, x = M.xAt(interrupted.runner, now);
    M.poke(interrupted.s, interrupted.chaser, now, rand);
    ok(!M.encounterRole(interrupted.s, interrupted.chaser) && !M.encounterRole(interrupted.s, interrupted.runner)
      && !interrupted.runner.walk && interrupted.runner.x === x,
      "pane play: a click interrupts both sides without teleporting the runner");
    ok(interrupted.s.encounters.length === 0, "pane play: the strip is clear after the click");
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
    const s = onePair(rand);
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
    ok(Boolean(M.shielding(s, runner)) === block && !M.shielding(s, chaser), "spar: the shield is drawn only on the blocking runner");
    M.tick(s, s.encounterAt, rand);
    ok(!M.usedBossMove(s, chaser) && !M.usedBossMove(s, runner) && !M.shielding(s, runner), "Boss: move badges and shield clear after the encounter");
  }
  for (const move of M.BOSS_MOVES) ok(existsSync(join(root, `mods/office-mascots/icons/${move}.svg`)), `Boss: ${move} has an icon`);
}

// Mascots share the Boss spell ids; the original art uses the Boss's hit cues.
{
  ok(JSON.stringify(SP.SPELL_NAMES) === JSON.stringify(["arcane-missiles", "chain-lightning", "ice-lance-throw"]), "spells: the three original styles, in order");
  for (const name of SP.SPELL_NAMES) {
    const { sprite, icon, flight } = SP.SPELLS[name];
    if (name === "chain-lightning") {
      ok(flight === 820, "spells: vector Tia Hextech keeps its 820 ms flight");
      ok(existsSync(join(root, `mods/office-mascots/art/${sprite}.svg`)), "spells: Tia Hextech has a dedicated sprite");
    } else {
      ok(flight === BOSS_AIM[name].hit, `spells: ${name} lands on the original animation's hit cue`);
    }
    ok(existsSync(join(root, `mods/office-mascots/icons/${icon}`)), `spells: ${name} has a charge icon`);
    const a = { x: 100, y: 70 }, b = { x: 200, y: 66 };
    for (const [from, target] of [[a, b], [b, a]]) {
      const shot = SP.aimSpell(name, from, target);
      ok(shot.from === from && shot.target === target && shot.flight === flight, `spells: ${name} aims from hand to target in either direction`);
    }
  }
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

// A Volley trades four grounded spells back and forth (no forced jump), and multiple pairs can fight at once.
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
  ok(s.encounter.phase === "air" && s.encounter.air.step === "ready", "Volley: the chase ends ready to cast");
  ok(!runner.bossMove && M.usedBossMove(s, runner) === "volley", "Volley: the move is spent on volley start");
  ok(chaser.lift === 0 && runner.lift === 0 && chaser.face !== runner.face, "Volley: both stay grounded, facing each other");

  // The chaser shields, so the runner's first shot is blocked.
  chaser.bossMove = "shield";
  const steps = [], shots = [];
  let blocked = false, now = s.encounter.at;
  for (let i = 0; i < 60 && s.encounters.some((e) => e.chaser === chaser.kind); i++) {
    const enc = s.encounters.find((e) => e.chaser === chaser.kind);
    now = Math.max(now + 1, enc.at);
    M.tick(s, now, rand);
    const cur = s.encounters.find((e) => e.chaser === chaser.kind);
    const air = cur?.air;
    if (!air) break;
    if (!steps.includes(air.step)) steps.push(air.step);
    if (air.step === "charge") {
      const shooter = get(s, air.turn);
      const target = get(s, air.turn === cur.chaser ? cur.runner : cur.chaser);
      shots.push({ kind: air.turn, skill: air.shot.skill,
        facesTarget: (mid(target) > mid(shooter) ? "r" : "l") === shooter.face });
    }
    ok(Boolean(M.shielding(s, chaser)) === (air.step === "hit" && air.shot?.blocked === true)
      && !M.shielding(s, runner), "Volley: the shield appears only on the blocker at the blocked impact");
    if (air.step === "flight") ok(cur.at === now + air.shot.flight, "Volley: impact waits for the full flight");
    if (air.step === "hit" && air.shot.blocked && !blocked) {
      blocked = true;
      ok(!chaser.bossMove && M.usedBossMove(s, chaser) === "shield", "Volley: Shield blocks the first return shot");
    }
  }
  ok(shots.length === 4 && shots.every((shot, i) => i === 0 || shot.kind !== shots[i - 1].kind), "Volley: four shots, alternating");
  ok(shots.every((shot) => shot.facesTarget), "Volley: the shooter turns to its target");
  ok(shots.every((shot) => SP.SPELL_NAMES.includes(shot.skill)) && new Set(shots.map((shot) => shot.skill)).size >= 2,
    "Volley: the Boss's spells, never the same twice running");
  ok(steps.includes("flight") && steps.includes("hit"), "Volley: it flies and hits without jumping");
  ok(blocked, "Volley: the shield blocks a shot");
  ok(!s.encounters.some((e) => e.chaser === chaser.kind) && chaser.lift === 0 && runner.lift === 0, "Volley: scene ends grounded");

  // The mod's `volley` command uses the same one-scene budget.
  const cmd = fresh(760);
  ok(!M.forceVolley(cmd, T0), "Volley command: nothing outside the pane");
  cmd.patrol = true;
  ok(M.forceVolley(cmd, T0) && cmd.encounters.length === 1 && cmd.encounter.phase === "air",
    "Volley command: first pair starts trading spells");
  ok(cmd.list.every((m) => m.lift === 0), "Volley command: no forced jump");
  ok(!M.forceVolley(cmd, T0) && cmd.encounters.length === 1, "Volley command: does not start a second scene");
  M.tick(cmd, cmd.encounter.at, rand);
  const wideShot = cmd.encounter.air.shot;
  ok(Math.abs(wideShot.target.x - wideShot.from.x) >= 240, "Volley: on a wide strip the shot crosses a visible stretch");
  const legacy = JSON.parse(JSON.stringify(cmd));
  const oldShot = legacy.encounters[0].air.shot;
  delete oldShot.from;
  delete oldShot.flight;
  ok(!M.revive(legacy, T0, rand).encounter, "Volley: a saved cast with old baked-frame coordinates is safely dropped");

  // Sidebar combat: Boss moves and spell volleys work on the narrower sidebar playfield too.
  const side = fresh(267, P.FIELD_H);
  side.bounce = side.warpPipes = side.combat = true;
  const sideCrab = get(side, "crab");
  ok(M.cycleBossMove(side, sideCrab) && sideCrab.bossMove === "dash", "sidebar combat: Boss moves cycle on the sidebar");
  ok(M.forceVolley(side, T0) && side.encounter?.phase === "air", "sidebar combat: Volley launches on the sidebar");
  let snow = side.encounter.at;
  const sideShots = new Set();
  for (let i = 0; i < 120 && side.encounter; i++) {
    snow = Math.max(snow + 1, M.nextAt(side));
    M.tick(side, snow, rand);
    if (side.encounter?.air?.step === "charge") sideShots.add(side.encounter.air.index);
  }
  ok(sideShots.size === 4 && !side.encounter, "sidebar combat: four spells traded grounded");
}

// A third mascot can take the hit in front of its partner, not at its partner's feet.
{
  const rand = seq(0.5);
  const s = M.stage(460, T0, rand, M.STRIP_H, ["crab", "whale", "cat"]);
  s.patrol = true;
  const [caster, helper, target] = s.list;
  caster.x = 44; helper.x = 219; target.x = 354;
  caster.bossMove = "volley";
  helper.bossMove = "shield";
  ok(M.forceVolley(s, T0), "Braum: a Volley starts");
  const enc = s.encounter;
  M.tick(s, enc.at, rand);
  const shot = enc.air.shot;
  ok(enc.air.guard?.kind === helper.kind && shot.target === enc.air.guard.at && shot.target.x < mid(target),
    "Braum: the helper moves into the firing line and the shot aims at the shield");
  ok(helper.walk && helper.x > 219 && M.encounterRole(s, helper) === "air", "Braum: the helper joins the encounter");
  M.tick(s, enc.at, rand);
  M.tick(s, enc.at, rand);
  ok(shot.blocked && M.shielding(s, helper) && !M.shielding(s, target) && target.clip !== "wow",
    "Braum: the helper alone takes the block and the protected mascot is untouched");
  ok(helper.bossMove === null, "Braum: assistance spends the helper's charge");
  M.interruptScene(s, enc.at);
  ok(!M.encounterRole(s, helper), "Braum: cancelling the duel releases the helper as well");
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
  ok(a.pane?.x === 297 && a.pane?.y === 867 && a.pane?.w === 1003, `spots: the pane stage spans flush from the sidebar to clear of the panel (${JSON.stringify(a.pane)})`);
  ok(S.stageHeight("agents") === P.FIELD_H && S.stageHeight("pane") === M.STRIP_H && S.stageHeight("panel") === M.STRIP_H, "spots: only the sidebar is taller");
  ok(a.agents?.x === 14 && a.agents?.y === 651 && a.agents?.w === 273, `spots: the Office Agent list reaches flush to the divider (${JSON.stringify(a.agents)})`);
  ok(a.agents?.y + P.FIELD_H - P.GROUND_DEPTH === a.pane?.y + M.STRIP_H, "spots: the sidebar garden floor is level with the pane's");
  ok(a.panel?.x === 1332 && a.panel?.y === 867 && a.panel?.w === 572, `spots: the panel's strip spans it inside its padding (${JSON.stringify(a.panel)})`);
  ok(a.panel?.y === a.pane?.y && a.panel?.y === a.agents.y + P.FIELD_H - P.GROUND_DEPTH - M.STRIP_H, "spots: all three mascot floors are level");
  const full = S.spots(layout(283, null), { width: 1920, height: 1001 });
  ok(full.pane.x === 297 && full.pane.w === 1601 && !full.panel, "spots: the panel hidden, the pane spans from the sidebar to the window's right");
  const narrow = S.spots(layout(283, 592), { width: 1100, height: 1001 });
  ok(narrow.pane?.x === 297 && narrow.pane?.w === 183, "spots: the pane stage shrinks between the sidebar and the right panel");
  const tooNarrow = S.spots(layout(283, 592), { width: 1000, height: 1001 });
  ok(!tooNarrow.pane && tooNarrow.agents, "spots: only the sidebar stage remains when the pane is too narrow");
  const rail = S.spots(layout(44, null), { width: 1920, height: 1001 });
  ok(rail.pane && !rail.agents, "spots: no list window on the sidebar's rail");
  const z = S.spots(layout(283, 592), { width: 3840, height: 2002 }, 2);
  ok(z.pane.x === 2 * a.pane.x && z.pane.y === 2 * a.pane.y && z.pane.w === 2 * a.pane.w, "spots: at zoom 2, both placement and width scale");

  const stage = fresh(a.pane.w), rand = seq(0.05);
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
  for (let i = 0; i < 200; i++) {
    now = Math.max(now + 1, M.nextAt(stage));
    M.tick(stage, now, rand);
    leftmost = Math.min(leftmost, mid(whale));
    turned ||= whale.face === "r" && mid(whale) > leftmost + 100;
    inBounds &&= stage.list.every((m) => span(m)[0] >= -0.01 && span(m)[1] <= a.pane.w + 0.01);
  }
  ok(turned && inBounds, "pane patrol: turns and crosses back, staying within the strip");
  ok(stage.ground.length === 0 && stage.list.every((m) => m.scale === 1 && !m.warp), "pane patrol: no mushrooms or pipes");

  const smooth = fresh(a.pane.w), crab = get(smooth, "crab");
  smooth.patrol = true;
  M.tick(smooth, T0 + 1, seq(0.5));
  ok(crab.walk && crab.hop === "to", "pane patrol: cruises smoothly on the floor");
  M.tick(smooth, crab.hopAt, seq(0.5));
  ok(!crab.hop && crab.lift === 0, "pane patrol: settles without jumping on most strides");

  ok(M.KINDS.every((k) => M.MASCOT_TRAITS[k]?.speed > 0 && M.MASCOT_TRAITS[k].spells.length === (M.isPlain(k) ? 0 : 2)), "traits: every species defines gait and spell affinity");
  ok(M.MASCOT_TRAITS.whale.hopChance < M.MASCOT_TRAITS.cat.hopChance && M.MASCOT_TRAITS.whale.speed < M.MASCOT_TRAITS.cat.speed, "traits: whale cruises calmer and jumps less than cat");
  ok(M.pickMushroomSpell("whale", () => 0.1) === "wave" && M.pickMushroomSpell("kiro", () => 0.1) === "lantern", "traits: weighted mushroom roll favors species affinity");
  const pairStage = M.stage(260, T0, seq(0.5), M.STRIP_H, ["crab", "openclaw"]);
  pairStage.list[0].x = 80; pairStage.list[1].x = 120;
  M.ambientSignature(pairStage, T0);
  ok(pairStage.list[0].clip === "special" && pairStage.list[1].clip === "special", "pair reaction: crab and openclaw share a special high-five");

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

// ---- unified roster & cross-stage warp pipes ----

// 1. Pipe geometry helpers & subset stages (0..4 mascots, revive partial/unified)
{
  const rand = seq(0.5);
  ok(P.SIDEBAR_PORTAL_PORT === 1 && P.PANE_PORTAL_PORT === 0, "pipes: portal port constants match sidebar right / pane left");
  ok(P.portalPort("pane", "agents") === P.PANE_PORTAL_PORT && P.portalPort("pane", "panel") === P.PANE_RIGHT_PORTAL_PORT
    && P.portalPort("agents", "pane") === P.SIDEBAR_PORTAL_PORT && P.portalPort("panel", "pane") === P.PANEL_PORTAL_PORT,
    "pipes: each crossing picks its own portal");
  const panePorts = P.panePortsAt(760);
  ok(panePorts.length === 1 && panePorts[0].h === P.PIPE_W && panePorts[0].base === 0 && panePorts[0].horizontal === "l", "pipes: panePortsAt places left horizontal ground pipe");
  ok(panePorts[0].h + ART.h * M.BIG <= M.STAGE_H, "pipes: fully grown mascot fits above pane pipe within STAGE_H");
  const bothPorts = P.panePortsAt(760, true);
  ok(bothPorts.length === 2 && bothPorts[1].horizontal === "r" && bothPorts[1].x === 760 - P.H_PIPE_LEN, "pipes: panePortsAt adds the right portal");
  ok(P.stagePorts({ warpPipes: true, width: 200 }).length === 5, "pipes: stagePorts returns 5 sidebar ports");
  ok(P.stagePorts({ panePipe: true, width: 760 }).length === 1, "pipes: stagePorts returns 1 pane port");
  ok(P.stagePorts({ panePipe: true, rightPipe: true, width: 760 }).length === 2, "pipes: stagePorts returns both pane portals");
  ok(P.stagePorts({ width: 400 }).length === 0, "pipes: stagePorts returns empty for desk stage");

  // 0-mascot stage guards
  const empty = M.stage(0, T0, rand, M.STAGE_H, []);
  ok(empty.list.length === 0 && Array.isArray(empty.departures) && Number.isFinite(empty.crossWarpAt), "subset(0): initializes empty stage");
  ok(M.resize(empty, 400, M.STAGE_H, T0), "subset(0): resize succeeds");
  M.towerAll(empty, T0, rand);
  M.napAll(empty, T0, rand);
  M.wakeAll(empty, T0, rand);
  ok(M.separate(empty, null).length === 0, "subset(0): separate is a no-op");
  empty.patrol = true;
  empty.panePipe = true;
  empty.peerSpot = "agents";
  M.resetEncounter(empty, T0, rand);
  M.enableBossMoves(empty, T0);
  ok(!M.forceVolley(empty, T0), "subset(0): forceVolley returns false");
  ok(!M.sendToSpot(empty, "agents", P.SIDEBAR_PORTAL_PORT, T0, rand), "subset(0): sendToSpot returns false");
  M.tick(empty, T0 + 20_000, rand, true);
  ok(empty.list.length === 0, "subset(0): tick runs safely on empty patrol stage");
  const emptySidebar = M.stage(200, T0, rand, P.FIELD_H, []);
  emptySidebar.bounce = emptySidebar.warpPipes = true;
  ok(!M.sendThroughPipe(emptySidebar, null, T0, rand), "subset(0): sendThroughPipe returns false");

  // 1-mascot stage guards
  const solo = M.stage(300, T0, rand, M.STAGE_H, ["dragon"]);
  solo.patrol = true;
  solo.panePipe = true;
  M.resetEncounter(solo, T0, rand);
  M.enableBossMoves(solo, T0);
  ok(solo.list.length === 1 && solo.list[0].kind === "dragon", "subset(1): creates single-mascot stage");
  M.towerAll(solo, T0, rand);
  ok(solo.list[0].on === null, "subset(1): towerAll keeps solo mascot grounded");
  ok(!M.forceVolley(solo, T0), "subset(1): forceVolley requires 2 mascots");
  M.tick(solo, solo.encounterAt, rand, true);
  ok(!solo.encounter, "subset(1): encounter does not start with 1 mascot");

  // revive with partial / unified vs strict
  const sub2 = M.stage(260, T0, rand, P.FIELD_H, ["crab", "cat"]);
  const raw2 = JSON.parse(JSON.stringify(sub2));
  ok(M.revive(raw2, T0 + 10, rand) === null, "revive: strict mode still rejects partial list");
  const revivedOpt = M.revive(raw2, T0 + 10, rand, { partial: true });
  ok(revivedOpt && revivedOpt.list.length === 2 && Array.isArray(revivedOpt.departures) && Number.isFinite(revivedOpt.crossWarpAt),
    "revive: opts.partial accepts subset and initializes departures/crossWarpAt");
  raw2.unified = true;
  const revivedUnified = M.revive(raw2, T0 + 10, rand);
  ok(revivedUnified && revivedUnified.list.length === 2, "revive: saved.unified accepts subset");
  const raw0 = JSON.parse(JSON.stringify(empty));
  raw0.unified = true;
  ok(M.revive(raw0, T0 + 10, rand)?.list.length === 0, "revive: accepts 0-mascot unified stage");
  ok(M.revive({ unified: true, list: [{ kind: "crab" }, { kind: "crab" }] }, T0, rand) === null, "revive: rejects duplicate kinds in unified mode");
  ok(M.revive({ unified: true, list: [{ kind: "unknown" }] }, T0, rand) === null, "revive: rejects invalid kinds in unified mode");
}

// 2. Cross-stage pipe travel: sidebar -> pane and pane -> sidebar preserving scale & bossMove
{
  const rand = seq(0.5);
  const sidebar = M.stage(260, T0, rand, P.FIELD_H, ["crab", "cat"]);
  sidebar.spot = "agents";
  sidebar.bounce = sidebar.warpPipes = true;
  sidebar.peerSpot = "pane";

  const pane = M.stage(760, T0, rand, M.STAGE_H, ["dragon", "whale"]);
  pane.spot = "pane";
  pane.patrol = pane.panePipe = true;
  pane.peerSpot = "agents";
  M.resetEncounter(pane, T0, rand);
  M.enableBossMoves(pane, T0);

  // Give crab mushroom growth and a queued bossMove
  const crab = get(sidebar, "crab");
  crab.scale = 1.25;
  crab.bossMove = "volley";
  crab.pokes = 2;
  crab.lastPoke = T0 - 500;
  // Place crab at the right portal pipe (port 1)
  const rightPort = P.portsAt(sidebar.width)[P.SIDEBAR_PORTAL_PORT];
  crab.x = rightPort.x - ART.species.crab.box.x - ART.species.crab.box.w;

  ok(M.sendToSpot(sidebar, "pane", P.PANE_PORTAL_PORT, T0, rand), "cross-warp: sidebar sends nearest mascot to pane");
  ok(!M.sendToSpot(sidebar, "pane", P.PANE_PORTAL_PORT, T0, rand), "cross-warp: rejects second concurrent warp on sidebar");
  ok(crab.warp?.phase === "approach" && crab.warp.port === P.SIDEBAR_PORTAL_PORT && crab.warp.toSpot === "pane",
    "cross-warp: mascot approaches sidebar portal port 1");

  // Advance approach -> mouth -> sink -> depart (a wall portal skips the jump)
  let now = T0;
  for (let i = 0; i < 6 && crab.warp; i++) {
    now = crab.warp.at;
    M.tick(sidebar, now, rand, true);
  }
  ok(!get(sidebar, "crab") && sidebar.list.length === 1, "cross-warp: crab removed from sidebar after sink");
  const departures = M.drainDepartures(sidebar);
  ok(departures.length === 1 && M.drainDepartures(sidebar).length === 0, "cross-warp: drainDepartures returns and clears departures");
  const tx = departures[0];
  ok(tx.kind === "crab" && tx.fromSpot === "agents" && tx.toSpot === "pane" && tx.toPort === P.PANE_PORTAL_PORT
    && tx.scale === 1.25 && tx.bossMove === "volley" && tx.pokes === 2,
    "cross-warp: transfer preserves scale, bossMove, pokes, and routing");

  // Receive on pane
  ok(M.receiveFromPipe(pane, tx, now, rand), "cross-warp: pane receives crab via pipe");
  ok(!M.receiveFromPipe(pane, tx, now, rand), "cross-warp: receiveFromPipe is idempotent (no duplicate)");
  ok(!M.receiveFromPipe(pane, { kind: "not-a-kind" }, now, rand), "cross-warp: receiveFromPipe rejects invalid kind");
  const arrived = get(pane, "crab");
  ok(arrived && arrived.scale === 1.25 && arrived.bossMove === "volley" && arrived.warp?.phase === "arrive" && arrived.warp.port === P.PANE_PORTAL_PORT,
    "cross-warp: arrived mascot keeps scale & bossMove and starts in arrive phase");
  ok(M.nextAt(pane) <= arrived.warp.at, "cross-warp: nextAt includes m.warp.at on panePipe");

  // While warping on pane, patrol / encounter / forceVolley / giftBossMove skip warping mascot
  arrived.bossMove = null;
  pane.bossAt = now;
  const beforeWarpAt = arrived.warp.at;
  M.tick(pane, now + 1, rand, true);
  ok(arrived.warp?.phase === "arrive" && arrived.warp.at === beforeWarpAt && !arrived.bossMove,
    "cross-warp: warping mascot on pane is skipped by patrol and giftBossMove");
  arrived.bossMove = "volley";

  // Advance arrive -> emerge -> land -> done on pane
  now = arrived.warp.at;
  M.tick(pane, now, rand, true);
  ok(arrived.warp?.phase === "emerge", "cross-warp: pane transitions arrive -> emerge");
  now = arrived.warp.at;
  M.tick(pane, now, rand, true);
  ok(arrived.warp?.phase === "land" && arrived.lift === 0, "cross-warp: pane transitions emerge -> land");
  now = arrived.warp.at;
  M.tick(pane, now, rand, true);
  ok(!arrived.warp && arrived.scale === 1.25 && arrived.bossMove === "volley",
    "cross-warp: crab lands on pane with scale and bossMove intact");

  // Travel back pane -> sidebar
  arrived.x = P.panePortsAt(pane.width)[0].x - ART.species.crab.box.x - ART.species.crab.box.w / 2 + 4;
  ok(M.sendToSpot(pane, "agents", P.SIDEBAR_PORTAL_PORT, now, rand), "cross-warp: pane sends mascot back to sidebar");
  ok(arrived.warp?.phase === "approach" && arrived.warp.port === P.PANE_PORTAL_PORT && arrived.warp.toSpot === "agents",
    "cross-warp: mascot approaches pane portal port 0");
  for (let i = 0; i < 6 && arrived.warp; i++) {
    now = arrived.warp.at;
    M.tick(pane, now, rand, true);
  }
  ok(!get(pane, "crab") && pane.list.length === 2, "cross-warp: crab removed from pane after sink");
  const backTx = M.drainDepartures(pane)[0];
  ok(backTx?.kind === "crab" && backTx.fromSpot === "pane" && backTx.toSpot === "agents" && backTx.scale === 1.25 && backTx.bossMove === "volley",
    "cross-warp: return transfer preserves scale and bossMove");
  ok(M.receiveFromPipe(sidebar, backTx, now, rand), "cross-warp: sidebar receives returning mascot");
  const returned = get(sidebar, "crab");
  ok(returned && returned.scale === 1.25 && returned.bossMove === "volley" && returned.warp?.phase === "arrive" && returned.warp.port === P.SIDEBAR_PORTAL_PORT,
    "cross-warp: returned mascot arrives at sidebar port 1 with scale & bossMove intact");

  // The pane's other side: the right panel's own strip.
  const rightPane = M.stage(760, T0, seq(0.5), M.STAGE_H, ["dragon"]);
  rightPane.spot = "pane";
  rightPane.patrol = rightPane.panePipe = rightPane.rightPipe = true;
  rightPane.peerSpots = ["agents", "panel"];
  rightPane.peerSpot = "agents";
  const panel = M.stage(380, T0, seq(0.5), M.STAGE_H, []);
  panel.spot = "panel";
  panel.patrol = panel.panePipe = true;
  panel.peerSpots = ["pane"];
  panel.peerSpot = "pane";
  const dragon = get(rightPane, "dragon");
  ok(M.sendToSpot(rightPane, "panel", P.PANEL_PORTAL_PORT, T0, rand), "panel warp: pane sends a mascot to the right portal");
  ok(dragon.warp?.port === P.PANE_RIGHT_PORTAL_PORT && dragon.warp.toSpot === "panel", "panel warp: mascot approaches pane port 1");
  let pnow = T0;
  for (let i = 0; i < 6 && dragon.warp; i++) { pnow = dragon.warp.at; M.tick(rightPane, pnow, rand, true); }
  const panelTx = M.drainDepartures(rightPane)[0];
  ok(panelTx?.fromSpot === "pane" && panelTx.toSpot === "panel" && panelTx.toPort === P.PANEL_PORTAL_PORT,
    "panel warp: transfer enters the panel's left portal");
  ok(M.receiveFromPipe(panel, panelTx, pnow, rand), "panel warp: panel receives the mascot");
  const panelDragon = get(panel, "dragon");
  ok(panelDragon?.warp?.phase === "arrive" && panelDragon.warp.port === P.PANEL_PORTAL_PORT, "panel warp: mascot emerges from the panel's left pipe");
  let pn = panelDragon.warp.at;
  M.tick(panel, pn, rand, true);
  pn = panelDragon.warp.at;
  M.tick(panel, pn, rand, true);
  pn = panelDragon.warp.at;
  M.tick(panel, pn, rand, true);
  ok(!panelDragon.warp, "panel warp: mascot lands on the panel strip");
  ok(M.sendToSpot(panel, "pane", P.PANE_RIGHT_PORTAL_PORT, pn, rand), "panel warp: panel sends it back to the terminal");
  ok(panelDragon.warp?.port === P.PANEL_PORTAL_PORT && panelDragon.warp.toSpot === "pane", "panel warp: it leaves by the panel's left pipe");
  for (let i = 0; i < 6 && panelDragon.warp; i++) { pn = panelDragon.warp.at; M.tick(panel, pn, rand, true); }
  const returnTx = M.drainDepartures(panel)[0];
  ok(returnTx?.fromSpot === "panel" && returnTx.toSpot === "pane" && returnTx.toPort === P.PANE_RIGHT_PORTAL_PORT,
    "panel warp: return transfer enters the pane's right portal");
  ok(M.receiveFromPipe(rightPane, returnTx, pn, rand), "panel warp: pane receives the returning mascot");
  ok(get(rightPane, "dragon")?.warp?.port === P.PANE_RIGHT_PORTAL_PORT, "panel warp: it emerges at the pane's right pipe");

  // Floor fallback when stage has no pipes or is too narrow
  const narrow = M.stage(80, T0, rand, M.STAGE_H, ["crab"]);
  narrow.panePipe = true;
  ok(M.receiveFromPipe(narrow, { kind: "whale", scale: 1.5, bossMove: "shield" }, T0, rand), "receiveFromPipe: falls back to floor when narrow");
  const landedWhale = get(narrow, "whale");
  ok(landedWhale && !landedWhale.warp && landedWhale.lift === 0 && landedWhale.scale === 1.5 && landedWhale.bossMove === "shield",
    "receiveFromPipe: floor fallback preserves scale & bossMove with lift 0");
}

// 3. reclaimMascots when peer closes
{
  const rand = seq(0.5);
  const pane = M.stage(760, T0, rand, M.STAGE_H, ["dragon", "whale"]);
  pane.patrol = pane.panePipe = true;
  ok(M.reclaimMascots(pane, ["crab", "cat", "dragon", "invalid"], T0, rand), "reclaim: adds missing valid kinds");
  ok(pane.list.length === 4, "reclaim: restores full 4-mascot roster without duplicates");
  const crab = get(pane, "crab"), cat = get(pane, "cat");
  ok(crab.warp?.phase === "arrive" && crab.warp.port === P.PANE_PORTAL_PORT, "reclaim: first reclaimed arrives via free pipe");
  ok(!cat.warp && cat.lift === 0, "reclaim: second reclaimed lands cleanly on floor while pipe is busy");
  ok(!M.reclaimMascots(pane, ["crab", "cat"], T0, rand), "reclaim: idempotent when all kinds already present");
}

// 4. Auto cross-warp in tick and nextAt
{
  // Sidebar -> pane auto cross-warp (2 mascots)
  const rand = seq(0.5);
  const sidebar = M.stage(260, T0, rand, P.FIELD_H, ["crab", "cat"]);
  sidebar.bounce = sidebar.warpPipes = true;
  sidebar.peerSpot = "pane";
  sidebar.crossWarpAt = T0 + 1000;
  sidebar.warpAt = T0 + 99_000;
  ok(M.nextAt(sidebar) <= sidebar.crossWarpAt, "auto cross-warp: nextAt includes crossWarpAt on sidebar");
  M.tick(sidebar, sidebar.crossWarpAt, rand, false);
  ok(sidebar.list.every((m) => !m.warp), "auto cross-warp: does not fire while hidden");
  M.tick(sidebar, sidebar.crossWarpAt, rand, true);
  ok(sidebar.list.some((m) => m.warp?.toSpot === "pane" && m.warp.toPort === P.PANE_PORTAL_PORT),
    "auto cross-warp: sidebar dispatches mascot to pane when due");
  ok(sidebar.crossWarpAt === T0 + 1000 + M.CROSS_WARP_AGAIN, "auto cross-warp: reschedules crossWarpAt");

  // Pane -> sidebar auto cross-warp (1 mascot probability gate)
  const soloPane = M.stage(760, T0, seq(0.5), M.STAGE_H, ["dragon"]);
  soloPane.patrol = soloPane.panePipe = true;
  soloPane.peerSpot = "agents";
  soloPane.crossWarpAt = T0 + 1000;
  ok(M.nextAt(soloPane) <= soloPane.crossWarpAt, "auto cross-warp: nextAt includes crossWarpAt on pane");
  M.tick(soloPane, soloPane.crossWarpAt, seq(0.9), true);
  ok(!soloPane.list[0].warp, "auto cross-warp: solo mascot skips when rand >= 0.35");
  soloPane.crossWarpAt = T0 + 2000;
  soloPane.list[0].hop = null;
  soloPane.list[0].walk = null;
  soloPane.list[0].lift = 0;
  soloPane.list[0].clip = "idle";
  M.tick(soloPane, soloPane.crossWarpAt, seq(0.1), true);
  ok(soloPane.list[0].warp?.toSpot === "agents" && soloPane.list[0].warp.toPort === P.SIDEBAR_PORTAL_PORT,
    "auto cross-warp: solo mascot warps to sidebar when rand < 0.35");

  // Empty stage omits crossWarpAt from nextAt
  const emptyPane = M.stage(760, T0, seq(0.5), M.STAGE_H, []);
  emptyPane.patrol = emptyPane.panePipe = true;
  emptyPane.peerSpot = "agents";
  emptyPane.crossWarpAt = T0 + 500;
  ok(M.nextAt(emptyPane) === Infinity, "auto cross-warp: empty stage omits crossWarpAt from nextAt");
}

// Display labels change, but kind keys in saved rosters and paths remain stable.
for (const [kind, label] of Object.entries({ crab: "Claude", cat: "Gemini", dragon: "Codex", whale: "DeepSeek", aichan: "AI-chan" })) {
  ok(M.KINDS.includes(kind) && (SPECIES[kind] ?? EXTERNAL[kind])?.label === label, `${kind}: stable kind and new display name`);
}

// Hidden stages finish in-flight work without waking for ambient starts.
{
  const rand = seq(0.05);
  const pane = M.stage(760, T0, rand, M.STAGE_H, ["dragon"]);
  pane.spot = "pane";
  pane.patrol = pane.panePipe = pane.combat = true;
  pane.peerSpot = "agents";
  pane.crossWarpAt = pane.bossAt = pane.nextEncounterAt = pane.fieldMushroomAt = T0 - 1;
  ok(M.nextAt(pane, T0, false) === Infinity, "hidden pane: overdue ambient work leaves no scheduled deadline");
  ok(!M.tick(pane, T0, rand, false) && !pane.list[0].hop, "hidden pane: ambient actions do not start");
  ok(M.nextAt(pane, T0) <= T0, "visible pane: ambient actions are due again");

  pane.crossWarpAt = pane.bossAt = pane.nextEncounterAt = pane.encounterAt = pane.fieldMushroomAt = Infinity;
  M.tick(pane, T0, rand, true);
  const dragon = pane.list[0];
  ok(dragon.hop === "to", "revealed pane: the patrol starts again");
  let now = T0;
  for (const phase of ["rise", "fall", null]) {
    const at = M.nextAt(pane, now, false);
    ok(at === dragon.hopAt, "hidden pane: preserve the in-flight hop deadline");
    M.tick(pane, now = at, rand, false);
    ok(dragon.hop === phase, "hidden pane: hop progresses through landing");
  }
  ok(M.nextAt(pane, now, false) === Infinity, "hidden pane: no follow-up timer after landing");

  ok(M.sendToSpot(pane, "agents", P.SIDEBAR_PORTAL_PORT, now, rand), "pane: portal transfer starts");
  for (let i = 0; dragon.warp && i < 8; i++) {
    const at = M.nextAt(pane, now, false);
    ok(at === dragon.warp.at, "hidden pane: preserve in-flight transfer deadline");
    M.tick(pane, now = at, rand, false);
  }
  const departures = M.drainDepartures(pane);
  ok(departures.length === 1 && departures[0].toSpot === "agents", "hidden pane: transfer reaches original destination");

  const garden = M.stage(260, T0, rand, P.FIELD_H, ["crab"]);
  garden.bounce = garden.warpPipes = true;
  M.openGarden(garden, T0);
  garden.warpAt = garden.garden.next = T0 - 1;
  garden.garden.crateAt = T0 + 100;
  garden.garden.mushroomAt = T0 + 200;
  ok(M.nextAt(garden, T0, false) === T0 + 100, "hidden garden: crate cooldown finishes");
  M.tick(garden, T0 + 100, rand, false);
  ok(M.nextAt(garden, T0, false) === T0 + 200, "hidden garden: planted mushroom sprouts");
  M.tick(garden, T0 + 200, rand, false);
  ok(garden.garden.mushroomAt === -1 && M.nextAt(garden, T0, false) === Infinity,
    "hidden garden: ready mushroom does not keep polling");
}

{
  const s = M.stage(360, T0, seq(0.5), M.STAGE_H, ["copilot"]);
  const [copilot] = s.list;
  M.poke(s, copilot, T0, seq(0.5), true);
  ok(SPECIES.copilot.label === "GitHub Copilot" && M.SIGNATURES.copilot.name === "Code High-Five", "Copilot uses its app label and original high-five");
  ok(copilot.clip === "special" && M.activeSignature(s, T0)?.kind === "copilot", "Copilot first poke uses its own native signature clip");
  for (const face of ["l", "r"])
    ok(existsSync(join(root, `mods/office-mascots/art/copilot-idle-${face}.png`)), `copilot idle ${face} uses a static sprite`);
}

ok(SPECIES.openclaw.pal["#"] === "#ff4d4d" && SPECIES.openclaw.pal.k === "#991b1b"
  && SPECIES.openclaw.pal.c === "#00e5cc" && M.SIGNATURES.openclaw.color === SPECIES.openclaw.pal["#"],
  "OpenClaw keeps the official red, maroon, and teal accents");

{
  const rand = seq(0.5), s = fresh(760);
  s.lolOff = true;
  s.patrol = true;
  const cat = get(s, "cat");
  cat.charmReady = true;
  cat.bigUntil = T0 + M.MUSHROOM_MS;
  M.enableBossMoves(s, T0);
  M.resetEncounter(s, T0, rand);
  ok(M.tick(s, T0 + 10_000, rand, true), "skills off: patrol still moves mascots");
  ok(!s.list.some((m) => m.bossMove) && !s.charm, "skills off: no Boss moves or spell casts");
  ok(!M.cycleBossMove(s, cat) && !M.castCharm(s, cat, T0) && !M.autoCharm(s, T0) && !M.forceVolley(s, T0),
    "skills off: manual skill triggers are ignored");
}

{
  const s = fresh(760);
  s.patrol = true;
  const cat = get(s, "cat");
  cat.bossMove = "dash";
  cat.charmSeeking = "whale";
  cat.charmReady = true;
  s.charm = { casterRef: cat };
  s.fieldMushroom = { kind: "cat", serial: cat.serial };
  s.encounters = [{ chaser: "cat", runner: "whale" }];
  M.applySkillsOff(s, true);
  ok(s.lolOff && !s.charm && !s.fieldMushroom && !s.fieldMushroomAt && !s.encounters.length
    && !cat.bossMove && !cat.charmSeeking && !cat.charmReady, "skills off clears active casts, moves and charges");
  M.applySkillsOff(s, false);
  ok(!s.lolOff && M.cycleBossMove(s, cat), "skills on restores manual skill triggers");
}

// AI-chan uses action sheets and virtual reactions, naps and petting, but
// stays out of towers, signatures, scenes and personality.
{
  const s = fresh(600), rand = seq(0.5);
  const ai = get(s, "aichan"), cat = get(s, "cat");
  ai.x = 100; cat.x = 180;
  M.poke(s, ai, T0, rand, true);
  ok(ai.clip === "happy" && !M.activeSignature(s, T0) && ai.social === undefined,
    "plain: clicks react without a signature or personality memory");
  const pokes = [1, 2, 3, 4].map((i) => { M.poke(s, ai, T0 + 1000 + i * 1000, rand); return ai.clip; });
  ok(pokes.join() === "jiggle,ask,wow,sulk", `plain: poke escalation uses virtual clips: ${pokes}`);
  M.pet(s, ai, T0 + 6000, rand);
  ok(ai.clip === "pet" && ai.social === undefined, "plain: holding pets AI-chan");
  M.play(ai, "special", T0 + 7000);
  ok(ai.clip === "special" && ai.until === T0 + 7000 + ART.species.aichan.clips.special.ms,
    "plain: action clips play for their duration");
  M.play(ai, "carry", T0 + 8000);
  ok(ai.clip === "idle" && ai.until === 0, "plain: undefined clips still fall back to idle");
  M.grab(s, ai, T0 + 9000, rand);
  ok(ai.clip === "dangle" && ai.held, "plain: grabbed AI-chan dangles");
  M.dragTo(s, ai, cat.x, 30);
  M.drop(s, ai, T0 + 9060, rand);
  ok(ai.on === null && ai.clip === "land" && ai.dropLift > 0, "plain: dropping AI-chan on another never stacks");
  M.grab(s, cat, T0 + 9100, rand);
  M.dragTo(s, cat, ai.x, 30);
  M.drop(s, cat, T0 + 9160, rand);
  ok(cat.on === null, "plain: nothing stacks on AI-chan");
  M.napAll(s, T0 + 10_000);
  ok(ai.asleep && ai.clip === "sleep", "plain: nap command puts AI-chan to sleep");
  M.poke(s, ai, T0 + 10_100, rand);
  ok(!ai.asleep && ai.clip === "sulk", "plain: poking AI-chan awake makes it sulk");
  const solo = M.stage(200, T0, seq(0.5), M.STAGE_H, ["aichan"]);
  const soloAi = solo.list[0];
  soloAi.strollAt = T0;
  M.tick(solo, T0 + 1, seq(0.5), true);
  ok(soloAi.clip === "walk" && soloAi.walk, "plain: strolls on the strip");
  const walkEnd = soloAi.walk.t0 + soloAi.walk.ms;
  M.tick(solo, walkEnd, seq(0.5), true);
  const again = M.nextAt(solo, walkEnd);
  ok(soloAi.clip === "idle" && again > walkEnd && again <= walkEnd + 2500, "plain: strolls again after a short rest");
  const side = M.stage(290, T0, seq(0.5), P.FIELD_H, ["aichan"]);
  side.spot = "agents";
  side.bounce = side.warpPipes = true;
  M.openGarden(side, T0);
  side.list[0].strollAt = T0;
  M.tick(side, T0 + 1, seq(0.5), true);
  ok(side.list[0].clip === "walk" && side.list[0].walk, "plain: strolls in the sidebar garden too");
  const pane = M.stage(300, T0, seq(0.5), M.STAGE_H, ["aichan"]);
  pane.spot = "pane";
  pane.patrol = true;
  pane.lolOff = true;
  M.tick(pane, T0 + 1, seq(0.5), true);
  ok(pane.list[0].clip === "walk" && pane.list[0].hop === "to" && !pane.list[0].patrolHop, "plain: patrols the pane strip without hopping");

  const convoy = M.stage(500, T0, seq(0.5), M.STAGE_H, ["crab", "cat", "aichan"]);
  const lead = get(convoy, "aichan"), c1 = get(convoy, "cat"), c2 = get(convoy, "crab");
  const bA = ART.species.aichan.box, bC = ART.species.cat.box, bR = ART.species.crab.box;
  lead.x = 200 - bA.x; lead.face = "r"; lead.strollAt = T0;
  c1.x = 168 - bC.x; c2.x = 134 - bR.x;
  const starts = [lead.x, c1.x, c2.x];
  M.tick(convoy, T0, seq(0.5), true);
  const half = lead.walk ? lead.walk.t0 + lead.walk.ms / 2 : 0;
  const leftAt = (m, t) => M.xAt(m, t) + ART.species[m.kind].box.x;
  const rightAt = (m, t) => leftAt(m, t) + ART.species[m.kind].box.w;
  ok(lead.walk && c1.walk && c2.walk && c1.walk.ms === lead.walk.ms && c2.walk.ms === lead.walk.ms,
    "plain: AI-chan leads followers in step");
  ok(rightAt(c1, half) <= leftAt(lead, half) - M.GAP && rightAt(c2, half) <= leftAt(c1, half) - M.GAP,
    "plain: followers trail behind AI-chan without overlapping");
  ok(JSON.stringify(lead.leash) === JSON.stringify(["cat", "crab"]), "plain: AI-chan's leash links the followers");
  ok(Math.abs((lead.x - starts[0]) - (c1.x - starts[1])) < 0.01
    && Math.abs((lead.x - starts[0]) - (c2.x - starts[2])) < 0.01,
    "plain: followers move in lockstep so the leash stays taut");
  const convoyEnd = lead.walk.t0 + lead.walk.ms;
  M.tick(convoy, convoyEnd, seq(0.5), true);
  ok(!lead.walk && !c1.walk && !c2.walk && JSON.stringify(lead.leash) === JSON.stringify(["cat", "crab"])
    && c1.clip === "idle" && c2.clip === "idle",
    "plain: the convoy rests with the leash still attached");
  lead.strollAt = convoyEnd + 1;
  M.tick(convoy, convoyEnd + 1, seq(0.5), true);
  ok(lead.walk && c1.walk && c2.walk && JSON.stringify(lead.leash) === JSON.stringify(["cat", "crab"]),
    "plain: AI-chan sets off again with the same chained followers");

  const trainKinds = ["kiro", "openclaw", "copilot", "llama", "dragon", "whale", "crab", "cat"];
  const train = M.stage(900, T0, seq(0.5), M.STAGE_H, [...trainKinds, "aichan"]);
  const tLead = get(train, "aichan");
  tLead.x = 700 - bA.x; tLead.face = "r"; tLead.strollAt = T0;
  let edge = 700 - M.GAP;
  for (const kind of ["cat", "crab", "whale", "dragon", "llama", "copilot", "openclaw"]) {
    const m = get(train, kind), b = ART.species[kind].box;
    const left = edge - b.w;
    m.x = left - b.x;
    edge = left - M.GAP;
  }
  M.tick(train, T0, seq(0.5), true);
  ok(tLead.walk && tLead.leash?.length === 6 && train.list.filter((m) => m.walk && m !== tLead).length === 6,
    "plain: the chain holds up to six followers");
  ok(!get(train, "openclaw").walk && get(train, "openclaw").clip === "idle", "plain: a seventh follower stays behind");

  const blocked = M.stage(500, T0, seq(0.5), M.STAGE_H, ["crab", "cat", "aichan"]);
  const bl = get(blocked, "aichan"), bc = get(blocked, "cat"), br = get(blocked, "crab");
  bl.x = 200 - bA.x; bl.face = "r"; bl.strollAt = T0;
  bc.x = 168 - bC.x; bc.asleep = true;
  br.x = 134 - bR.x;
  M.tick(blocked, T0, seq(0.5), true);
  ok(bl.walk && !bc.walk && !br.walk && !bl.leash, "plain: no follower skipped past a blocked neighbour");

  const back = M.stage(500, T0, seq(0.5), M.STAGE_H, ["crab", "cat", "aichan"]);
  const backLead = get(back, "aichan"), backCat = get(back, "cat"), backCrab = get(back, "crab");
  backLead.x = 300 - bA.x; backLead.face = "l"; backLead.strollAt = T0;
  backCat.x = 346 - bC.x; backCrab.x = 378 - bR.x;
  M.tick(back, T0, seq(0.5), true);
  const backHalf = backLead.walk ? backLead.walk.t0 + backLead.walk.ms / 2 : 0;
  ok(backLead.walk && backCat.walk && backCrab.walk
    && leftAt(backCat, backHalf) >= leftAt(backLead, backHalf) + bA.w + M.GAP
    && leftAt(backCrab, backHalf) >= leftAt(backCat, backHalf) + bC.w + M.GAP,
    "plain: followers trail on the right when AI-chan walks left");

  const parade = M.stage(300, T0, seq(0.5), M.STAGE_H, ["crab", "cat", "aichan"]);
  const pLead = get(parade, "aichan"), pCat = get(parade, "cat"), pCrab = get(parade, "crab");
  parade.spot = "pane"; parade.patrol = true; parade.lolOff = true;
  pLead.x = 100 - bA.x; pLead.face = "r"; pLead.hopAt = 0;
  pCat.x = 68 - bC.x; pCat.face = "r"; pCat.hopAt = T0 + 1e6;
  pCrab.x = 34 - bR.x; pCrab.face = "r"; pCrab.hopAt = T0 + 1e6;
  M.tick(parade, T0 + 1, seq(0.5), true);
  ok(pLead.walk && pCat.walk && pCrab.walk && pCat.walk.ms === pLead.walk.ms && pCrab.walk.ms === pLead.walk.ms
    && pCat.hop === "to" && !pCat.patrolHop && pCrab.hop === "to" && !pCrab.patrolHop,
    "plain: AI-chan leads followers on the pane patrol");
  const paradeEnd = pLead.walk.t0 + pLead.walk.ms;
  M.tick(parade, paradeEnd, seq(0.5), true);
  ok(!pLead.walk && !pCat.walk && !pCrab.walk && pLead.leash?.length === 2 && pCat.clip === "idle" && pCrab.clip === "idle",
    "plain: patrol followers rest chained with AI-chan");
  pLead.hopAt = paradeEnd + 1e6;
  const later = paradeEnd + 5000;
  M.tick(parade, later, seq(0.5), true);
  ok(!pCat.walk && !pCrab.walk && pLead.leash?.length === 2,
    "plain: leashed patrol followers wait for AI-chan instead of walking off");
}

console.log(`mascots: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
