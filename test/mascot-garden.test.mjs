import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ART } from "../mods/office-mascots/art/assets.js";
import * as M from "../mods/office-mascots/lib.js";
import * as P from "../mods/office-mascots/pipes.js";
import { AIM_DIRECTIONS, BOSS_AIM } from "../mods/office-agents/fx/aim/assets.js";
import { BOSS_AIM as MASCOT_AIM } from "../mods/office-mascots/boss-aim.js";
import { aimSpell, bossAnimation, SPELL_NAMES, SPELLS } from "../mods/office-mascots/spells.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const T0 = 100_000;
const rand = () => 0.5;
const garden = (width) => {
  const s = M.stage(width, T0, rand, P.FIELD_H, ["crab", "cat"]);
  s.bounce = s.warpPipes = true;
  M.openGarden(s, T0);
  return s;
};
const center = (m) => {
  const b = ART.species[m.kind].box;
  return m.x + b.x + b.w / 2;
};

for (const width of [120, 230, 290]) {
  test(`garden ${width}: mascots take turns and use one fixed mushroom tray`, () => {
    const s = garden(width);
    const { crate, pickup, shelves } = M.gardenLayout(s);
    assert.equal(shelves.length, width < 180 ? 1 : 5);
    assert.equal(P.stagePorts(s).length, 2);
    assert.ok(crate.x > P.stagePorts(s)[0].x + P.PIPE_W / 2);
    assert.ok(pickup + 10 < P.stagePorts(s)[1].x);
    let now = T0;
    const visited = new Set();
    let sprouts = 0, pickups = 0;
    for (let i = 0; i < 90; i++) {
      const at = M.nextAt(s);
      assert.ok(Number.isFinite(at) && at > now, "autoplay schedules a future tick");
      const before = s.garden.mushroomAt;
      M.tick(s, now = at, rand);
      const actors = s.list.filter((m) => m.hop);
      assert.ok(actors.length <= 1, "only one active route at a time");
      for (const m of actors) visited.add(m.kind);
      if (before === 0 && s.garden.mushroomAt > 0) {
        sprouts++;
        assert.ok(Math.abs(center(actors[0]) - crate.x) < 0.01);
      }
      if (before === -1 && s.garden.mushroomAt === 0) {
        pickups++;
        const m = s.list.find((m) => m.bigUntil === now + M.MUSHROOM_MS);
        assert.ok(m && m.scale > 1 && m.lift === 0);
        assert.ok(Math.abs(center(m) - pickup) < 0.01);
        assert.ok(M.charmReady(m, now), "a mushroom loads one shot");
        assert.equal(M.mushroomSpellOf(m), "polymorph", "the injected random roll selects the spell");
        assert.equal(m.charmShowUntil, now + M.CHARGE_SHOW_MS);
        assert.equal(s.pops.at(-1).x, pickup);
        assert.ok(s.garden.crateAt > now);
      }
      assert.ok(sprouts - pickups <= 1);
      assert.equal(s.ground.length, 0, "no legacy pipe or block mushrooms");
    }
    assert.deepEqual(visited, new Set(["crab", "cat"]));
    assert.ok(pickups > 1);
  });
}

for (const width of [180, 290, 470]) {
  test(`sidebar ${width}: climb each step, cross the walkway and come back down`, () => {
    const s = garden(width);
    const { shelves } = M.gardenLayout(s);
    s.spot = "agents";
    s.garden.climbAt = T0;
    let now = s.garden.next;
    M.tick(s, now, rand);
    const actor = s.list.find(m => m.gardenTarget === "stairs");
    assert.ok(actor);
    const route = [...shelves, ...shelves.slice().reverse()];
    const landed = [];
    let crossed = false;
    for (let i = 0; i < 90 && actor.gardenTarget === "stairs"; i++) {
      const at = M.nextAt(s, now);
      assert.ok(at > now, "no busy polling between transitions");
      const phase = actor.hop;
      M.tick(s, now = at, rand);
      assert.ok(s.list.filter(m => m.hop).length <= 1);
      assert.ok(actor.lift + ART.h * M.mascotScale(s, actor) <= M.floorHeight(s));
      if (phase === "fall" && actor.hop === "stand") {
        const sh = route[landed.length];
        assert.ok(center(actor) >= sh.from && center(actor) <= sh.to);
        landed.push(actor.lift);
      }
      if (actor.hop === "stroll") {
        assert.ok(actor.walk.from > actor.x && actor.lift === shelves.at(-1).h);
        crossed = true;
      }
    }
    assert.deepEqual(landed, route.map(sh => sh.h));
    assert.equal(actor.descending, undefined);
    assert.ok(crossed && actor.lift === 0 && actor.gardenTarget !== "stairs");
    assert.ok(s.garden.climbAt > now, "climbs are spaced apart");
  });
}

test("live sidebar residents walk while another climbs, without a second climber", () => {
  const s = garden(290);
  s.spot = "agents";
  s.unified = true;
  M.openGarden(s, T0);
  let now = T0, parallel = false, visited = false;
  for (let i = 0; i < 60 && !visited; i++) {
    const at = M.nextAt(s, now);
    assert.ok(at > now);
    M.tick(s, now = at, rand);
    const climber = s.list.find(m => m.gardenTarget === "stairs");
    assert.ok(s.list.filter(m => m.gardenTarget === "stairs").length <= 1);
    assert.ok(s.list.filter(m => m.hop).length <= 2);
    if (climber && s.list.some(m => m !== climber && m.walk)) parallel = true;
    if (climber?.hop === "wall") visited = true;
  }
  assert.ok(parallel && visited);
});

test("automatic travel picks different candidates and skips full destinations", () => {
  const choices = new Set();
  for (const roll of [0, 0.5, 0.99]) {
    const s = M.stage(600, T0, rand, M.STRIP_H, ["cat", "crab", "llama"]);
    Object.assign(s, { spot: "pane", panePipe: true, rightPipe: true, unified: true, fullSpots: ["panel"] });
    assert.equal(M.sendToSpot(s, "panel", 0, T0, rand), false);
    assert.equal(M.sendToSpot(s, "agents", 1, T0, () => roll), true);
    choices.add(s.list.find(m => m.warp).kind);
  }
  assert.equal(choices.size, 3);
});

test("sidebar stairs release the actor on hide, quiet mode or resize", () => {
  for (const reason of ["hidden", "quiet", "resize"]) {
    const s = garden(290);
    s.garden.climbAt = T0;
    M.tick(s, s.garden.next, rand);
    const actor = s.list.find(m => m.gardenTarget === "stairs");
    M.tick(s, actor.hopAt, rand);
    assert.ok(actor.lift > 0);
    const now = actor.hopAt;
    if (reason === "resize") M.resize(s, 150, P.FIELD_H, now);
    else {
      s.quiet = reason === "quiet";
      M.tick(s, now, rand, reason !== "hidden");
    }
    assert.equal(actor.stair, undefined);
    assert.equal(actor.lift, 0);
    assert.notEqual(actor.gardenTarget, "stairs");
  }
});

test("after eating, a garden mascot keeps its charge on the ground until its partner is ready", () => {
  const s = garden(290);
  const [caster, partner] = s.list;
  const { pickup } = M.gardenLayout(s);
  caster.x += pickup - center(caster);
  partner.x = 60;
  partner.held = true;
  s.garden.mushroomAt = -1;
  s.garden.next = T0;
  M.tick(s, T0, rand);
  assert.equal(caster.gardenTarget, "pickup");
  const eatAt = caster.hopAt;
  M.tick(s, eatAt, rand);
  assert.ok(M.charmReady(caster, eatAt));
  const showUntil = caster.charmShowUntil;
  const afterCrateReset = s.garden.crateAt + 1;
  for (let now = M.nextAt(s, eatAt); now < afterCrateReset; now = M.nextAt(s, now)) {
    M.tick(s, now, rand);
    assert.equal(caster.hop, null, "a charged mascot must not leave the ground to look for more mushrooms");
    assert.equal(caster.walk, null);
  }
  assert.ok(afterCrateReset > showUntil);
  assert.equal(center(caster), pickup);
  partner.held = false;
  M.tick(s, afterCrateReset, rand);
  assert.ok(M.autoCharm(s, afterCrateReset));
  assert.equal(s.charm.casterRef, caster);
  assert.equal(s.charm.targetRef, partner);
});

test("a saved garden sleeper without a wake deadline returns to idle", () => {
  const saved = garden(230);
  saved.night = true;
  Object.assign(saved.list[0], { gardenBed: true, asleep: true, lift: 26, wakeAt: null });
  M.play(saved.list[0], "sleep", T0);
  const s = M.revive(saved, T0 + 1, rand, { partial: true });
  assert.equal(s.night, undefined);
  assert.equal(s.list[0].clip, "idle");
  assert.equal(s.list[0].asleep, false);
  assert.equal(s.list[0].lift, 0);
});

test("mushroom charm: one aimed shot, a heart reaction, and no repeat", () => {
  const s = garden(230);
  const [caster, target] = s.list;
  caster.x = 70;
  target.x = 120;
  caster.charmReady = true;
  caster.bigUntil = T0 + M.MUSHROOM_MS;
  assert.ok(M.autoCharm(s, T0));
  assert.equal(caster.face, "r");
  assert.equal(target.clip, "ask");
  assert.ok(!M.charmReady(caster, T0));
  assert.equal(s.charm.phase, "ready");
  const launch = M.nextAt(s);
  M.tick(s, launch, rand);
  assert.equal(s.charm.phase, "flight");
  const impact = launch + M.CHARM_FLIGHT;
  M.tick(s, impact, rand);
  assert.equal(s.charm.phase, "hit");
  assert.equal(target.clip, "pet");
  M.tick(s, s.charm.at, rand);
  assert.equal(s.charm, undefined);
  assert.ok(!M.autoCharm(s, impact + 600));
});

test("mushroom charm: hold a solo charge and never interrupt a new action on impact", () => {
  const solo = M.stage(240, T0, rand, M.STAGE_H, ["whale"]);
  const [whale] = solo.list;
  whale.charmReady = true;
  whale.bigUntil = T0 + M.MUSHROOM_MS;
  assert.ok(!M.autoCharm(solo, T0));
  assert.ok(M.charmReady(whale, T0));
  assert.ok(!M.charmReady(whale, whale.bigUntil));
  M.poke(solo, whale, T0, rand, false);
  assert.ok(M.charmReady(whale, T0), "muted click doesn't spend the charge");
  M.poke(solo, whale, T0 + 1, rand, true);
  assert.equal(solo.charm, undefined);
  assert.ok(M.charmReady(whale, T0 + 1));

  const s = garden(230);
  const [caster, target] = s.list;
  caster.x = 70;
  target.x = 30;
  caster.charmReady = true;
  caster.bigUntil = T0 + M.MUSHROOM_MS;
  assert.ok(M.autoCharm(s, T0));
  assert.equal(caster.face, "l");
  M.tick(s, s.charm.at, rand);
  M.poke(s, target, T0 + 120, () => 0.9);
  M.tick(s, s.charm.at, rand);
  assert.equal(target.clip, "happy", "the new click reaction wins over the kiss");
});

test("Polymorph: the target becomes a frog only after impact, then returns in place", () => {
  const s = garden(230);
  const [caster, target] = s.list;
  caster.x = 70;
  target.x = 120;
  caster.charmReady = true;
  caster.mushroomSpell = "polymorph";
  caster.bigUntil = T0 + M.MUSHROOM_MS;
  assert.ok(M.autoCharm(s, T0));
  assert.equal(s.charm.spell, "polymorph");
  assert.ok(!M.charmReady(caster, T0));
  M.tick(s, s.charm.at, rand);
  const impact = s.charm.at;
  assert.ok(!M.frogForm(s, target, impact - 1));
  M.tick(s, impact, rand);
  assert.ok(M.frogForm(s, target, impact));
  assert.ok(!M.frogForm(s, caster, impact));
  assert.equal(s.charm.at, impact + M.FROG_MS);
  assert.equal(target.x, 120);

  const reopened = M.revive(JSON.parse(JSON.stringify(s)), impact + 10, rand, { partial: true });
  assert.ok(!M.frogForm(reopened, target, impact + 10), "the transient frog never replays after reopening");
  M.tick(s, s.charm.at, rand);
  assert.ok(!M.frogForm(s, target, impact + M.FROG_MS));
  assert.equal(s.charm.phase, "poof");
  assert.equal(target.x, 120);
  M.tick(s, s.charm.at, rand);
  assert.equal(s.charm.casterRef, target, "the recovered mascot fires back after the poof");
  assert.equal(s.charm.targetRef, caster);
});

test("Polymorph: grabbing the frog immediately restores the normal mascot", () => {
  const s = garden(230);
  const [caster, target] = s.list;
  caster.x = 70;
  target.x = 120;
  caster.charmReady = true;
  caster.mushroomSpell = "polymorph";
  caster.bigUntil = T0 + M.MUSHROOM_MS;
  assert.ok(M.autoCharm(s, T0));
  M.tick(s, s.charm.at, rand);
  const impact = s.charm.at;
  M.tick(s, impact, rand);
  assert.ok(M.frogForm(s, target, impact));
  M.grab(s, target, impact + 1, rand);
  assert.ok(!M.frogForm(s, target, impact + 1));
  assert.equal(target.clip, "dangle");
});

test("Tidal Wave crosses the entire 760pt strip and lifts mascots in order, without moving them", () => {
  const s = M.stage(760, T0, rand, M.STRIP_H, ["whale", "crab", "cat", "llama"]);
  const [caster, near, far, held] = s.list;
  caster.x = 30; near.x = 120; far.x = 710; held.x = 380;
  caster.charmReady = true;
  caster.mushroomSpell = "wave";
  caster.bigUntil = T0 + M.MUSHROOM_MS;
  assert.ok(M.autoCharm(s, T0));
  assert.deepEqual([s.charm.fromX, s.charm.toX], [0, 760]);
  M.tick(s, s.charm.at, rand);
  assert.equal(s.charm.phase, "flight");
  const first = s.charm.hits.find((hit) => hit.kind === "crab").at;
  const last = s.charm.hits.find((hit) => hit.kind === "cat").at;
  assert.ok(first < last);
  M.grab(s, held, first - 1, rand);
  M.tick(s, first, rand);
  assert.ok(M.surfing(s, near, first));
  assert.ok(!M.surfing(s, far, first));
  M.tick(s, first + M.SURF_MS, rand);
  assert.ok(!M.surfing(s, near, first + M.SURF_MS));
  M.tick(s, last, rand);
  assert.ok(M.surfing(s, far, last));
  assert.ok(!M.surfing(s, held, last));
  assert.deepEqual([near.x, far.x], [120, 710]);
  M.tick(s, s.charm.end, rand);
  assert.equal(s.charm.phase, "wash");
  M.tick(s, s.charm.clearAt, rand);
  assert.equal(s.charm.casterRef, near, "only the opening pair trades spells");
  assert.equal(s.charm.targetRef, caster);
});

test("Tidal Wave can split from the middle or cross from the right edge", () => {
  for (const from of [380, 716]) {
    const s = M.stage(760, T0, rand, M.STRIP_H, ["whale", "crab", "cat"]);
    const [caster, left, right] = s.list;
    caster.x += from - center(caster);
    left.x += 80 - center(left);
    right.x += 680 - center(right);
    caster.charmReady = true; caster.mushroomSpell = "wave"; caster.bigUntil = T0 + M.MUSHROOM_MS;
    assert.ok(M.castCharm(s, caster, T0));
    M.tick(s, s.charm.at, rand);
    const { fromX, toX, otherX, hits } = s.charm;
    if (from === 380) {
      assert.deepEqual([fromX, toX, otherX], [380, 760, 0]);
      assert.equal(hits[0].at, hits[1].at, "both branches travel at the same speed");
      M.tick(s, hits[0].at, rand);
      assert.ok(M.surfing(s, left, s.charm.end - 1) && M.surfing(s, right, s.charm.end - 1));
    } else {
      assert.deepEqual([fromX, toX, otherX], [760, 0, null]);
      assert.deepEqual(hits.map((hit) => hit.kind), ["cat", "crab"], "the right-hand mascot is reached first");
    }
  }
});

test("Bard's paired gates move only their caster, without a pipe trip", () => {
  const s = M.stage(520, T0, rand, M.STRIP_H, ["llama", "cat"]);
  const [caster, neighbour] = s.list;
  caster.x = 45; neighbour.x = 465;
  caster.charmReady = true;
  caster.mushroomSpell = "portal";
  caster.bigUntil = T0 + M.MUSHROOM_MS;
  assert.ok(M.castCharm(s, caster, T0));
  const exit = s.charm.toX;
  assert.ok(exit > s.width / 2 && exit < center(neighbour));
  M.tick(s, s.charm.at, rand);
  assert.ok(M.gateTravel(s, caster));
  assert.equal(caster.x, 45);
  M.tick(s, s.charm.at, rand);
  assert.equal(center(caster), exit);
  assert.equal(neighbour.x, 465);
  assert.equal(s.departures.length, 0);
  assert.ok(!M.gateTravel(s, caster));
});

test("Bard can cross from right to left on the same strip", () => {
  const s = M.stage(520, T0, rand, M.STRIP_H, ["llama"]);
  const [caster] = s.list;
  caster.x = 450;
  caster.charmReady = true; caster.mushroomSpell = "portal"; caster.bigUntil = T0 + M.MUSHROOM_MS;
  assert.ok(M.castCharm(s, caster, T0));
  assert.ok(s.charm.fromX > s.width / 2 && s.charm.toX < s.width / 2);
  assert.equal(caster.face, "l");
  const exit = s.charm.toX;
  M.tick(s, s.charm.at, rand);
  M.tick(s, s.charm.at, rand);
  assert.equal(center(caster), exit);
});

test("Bard won't consume a charge in a cramped strip or land in a newly blocked exit", () => {
  const small = M.stage(56, T0, rand, M.STRIP_H, ["llama"]);
  const [lone] = small.list;
  lone.charmReady = true; lone.mushroomSpell = "portal"; lone.bigUntil = T0 + M.MUSHROOM_MS;
  assert.ok(!M.autoCharm(small, T0));
  assert.ok(M.charmReady(lone, T0));

  const s = M.stage(520, T0, rand, M.STRIP_H, ["llama", "cat"]);
  const [caster, neighbour] = s.list;
  caster.x = 45; neighbour.x = 200;
  caster.charmReady = true; caster.mushroomSpell = "portal"; caster.bigUntil = T0 + M.MUSHROOM_MS;
  assert.ok(M.castCharm(s, caster, T0));
  neighbour.x += s.charm.toX - center(neighbour);
  M.tick(s, s.charm.at, rand);
  M.tick(s, s.charm.at, rand);
  assert.equal(caster.x, 45);
  assert.equal(s.departures.length, 0);
});

for (const spot of ["pane", "panel"]) {
  test(`${spot}: roll one spell, show it first, then walk to a companion before using it`, () => {
    for (const [index, spell] of M.MUSHROOM_SPELLS.entries()) {
      const roll = () => (index + 0.1) / M.MUSHROOM_SPELLS.length;
      const s = M.stage(620, T0, rand, M.STRIP_H, ["whale", "cat"]);
      const [m, friend] = s.list;
      m.x = 65; friend.x = 470;
      m.hopAt = friend.hopAt = T0 + 60_000;
      s.spot = spot;
      s.patrol = s.panePipe = true;
      M.openFieldMushrooms(s, T0);
      assert.equal(M.nextAt(s), s.fieldMushroomAt);
      M.tick(s, s.fieldMushroomAt, roll);
      assert.equal(s.fieldMushroom.kind, m.kind);
      const eatAt = s.fieldMushroomAt;
      M.tick(s, eatAt, roll);
      assert.ok(M.charmReady(m, eatAt));
      assert.equal(M.mushroomSpellOf(m), spell);
      assert.equal(m.nextMushroomCharge, eatAt + 18_000);
      assert.ok(s.fieldMushroomAt >= eatAt + 13_000 && s.fieldMushroomAt <= eatAt + 21_000);
      assert.ok(!M.charmReady(friend, eatAt));
      const showUntil = eatAt + M.CHARGE_SHOW_MS;
      assert.ok(!M.autoCharm(s, showUntil - 1));
      assert.ok(!M.castCharm(s, m, showUntil - 1, true));
      M.tick(s, showUntil, roll);
      s.list.pop();
      assert.ok(!M.autoCharm(s, showUntil), "a solo mascot holds the charge");
      s.list.push(friend);
      assert.ok(M.autoCharm(s, showUntil));
      assert.equal(m.clip, "walk");
      assert.equal(s.charm, undefined);
      assert.ok(M.charmReady(m, showUntil));
      const arrival = showUntil + m.walk.ms;
      M.tick(s, arrival, roll);
      assert.ok(M.autoCharm(s, arrival));
      assert.equal(s.charm.spell, spell);
      assert.ok(!M.charmReady(m, arrival));
      assert.equal(s.departures.length, 0);
    }
  });
}

for (const interrupted of [false, true]) {
  test(`pending spell keeps both mascots off the pipe; ${interrupted ? "a grab cancels" : "the target answers with"} the counter`, () => {
    const s = M.stage(620, T0, rand, M.STRIP_H, ["whale", "cat"]);
    const [caster, target] = s.list;
    caster.x = 70; target.x = 290;
    caster.hopAt = target.hopAt = T0;
    Object.assign(s, { spot: "pane", patrol: true, panePipe: true, rightPipe: true, fillPanel: true,
      peerSpots: ["panel"], peerSpot: "panel", crossWarpAt: T0 });
    Object.assign(caster, { charmReady: true, mushroomSpell: "arcane-missiles", bigUntil: T0 + M.MUSHROOM_MS,
      charmShowUntil: T0 + M.CHARGE_SHOW_MS });
    M.resetEncounter(s, T0, rand);
    M.tick(s, T0, rand);
    assert.ok(s.list.every((m) => !m.warp && !m.hop));
    assert.equal(M.nextAt(s, T0), caster.charmShowUntil, "no overdue patrol timer during windup");
    const castAt = caster.charmShowUntil;
    s.crossWarpAt = castAt;
    M.tick(s, castAt, rand);
    assert.ok(M.autoCharm(s, castAt));
    assert.equal(s.charm.targetRef, target);
    const launchAt = s.charm.at;
    s.crossWarpAt = launchAt;
    M.tick(s, launchAt, rand);
    assert.ok(s.list.every((m) => !m.warp && !m.hop));
    const impactAt = s.charm.at;
    if (interrupted) M.grab(s, target, impactAt - 1, rand);
    M.tick(s, impactAt, rand);
    M.tick(s, s.charm.at, rand);
    if (interrupted) {
      assert.equal(s.charm, undefined);
      return;
    }
    assert.equal(s.charm.casterRef, target);
    assert.equal(s.charm.targetRef, caster);
    assert.notEqual(s.charm.spell, "arcane-missiles");
    assert.ok(!M.charmReady(target, impactAt), "a free reply grants no mushroom charge");
    for (let i = 0; i < 3; i++) M.tick(s, s.charm.at, rand);
    assert.equal(s.charm, undefined, "exactly one return shot");
  });
}

test("an idle charge does not stop patrol without an available partner", () => {
  const s = M.stage(620, T0, rand, M.STRIP_H, ["whale", "cat"]);
  const [caster, target] = s.list;
  s.patrol = true;
  Object.assign(caster, { charmReady: true, bigUntil: T0 + M.MUSHROOM_MS, hopAt: T0 });
  target.held = true;
  M.resetEncounter(s, T0, rand);
  M.tick(s, T0, rand);
  assert.equal(caster.hop, "to");
  assert.ok(M.charmReady(caster, T0));
});

test("pane sends a resident to an open empty panel before normal random trips", () => {
  const s = M.stage(520, T0, rand, M.STRIP_H, ["whale", "cat"]);
  Object.assign(s, { spot: "pane", patrol: true, panePipe: true, rightPipe: true, fillPanel: true,
    peerSpots: ["agents", "panel"], peerSpot: "agents", crossWarpAt: T0 });
  M.tick(s, T0, () => 0);
  const traveller = s.list.find((m) => m.warp);
  assert.equal(traveller?.warp.toSpot, "panel");
  assert.equal(s.list.filter((m) => !m.warp).length, 1);
});

test("Final Spark: telegraphs along the beam, hits all free companions ahead, skips dodgers", () => {
  const s = M.stage(620, T0, rand, M.STRIP_H, ["whale", "crab", "cat", "llama"]);
  const [caster, behind, frontA, frontB] = s.list;
  caster.x = 180; behind.x = 40; frontA.x = 280; frontB.x = 450;
  caster.charmReady = true;
  caster.mushroomSpell = "spark";
  caster.bigUntil = T0 + M.MUSHROOM_MS;
  assert.ok(M.castCharm(s, caster, T0));
  assert.equal(s.charm.spell, "spark");
  assert.equal(s.charm.phase, "ready");
  assert.equal(s.charm.toX, s.width);
  assert.equal(frontA.clip, "ask");
  assert.equal(frontB.clip, "ask");
  assert.equal(behind.clip, "idle");

  M.grab(s, frontB, T0 + 20, rand);
  M.tick(s, s.charm.at, rand);
  assert.equal(s.charm.phase, "flight");
  assert.equal(caster.clip, "special");
  assert.equal(frontA.clip, "wow");
  assert.equal(frontB.clip, "dangle");
  assert.deepEqual(s.charm.hits.map((h) => h.kind), ["cat"]);

  M.tick(s, s.charm.at, rand);
  assert.equal(s.charm.phase, "hit");
  M.tick(s, s.charm.at, rand);
  assert.equal(s.charm, undefined);
});

test("Rocket Grab: pulls a companion to the caster, or retracts without overlapping a blocker", () => {
  const s = M.stage(620, T0, rand, M.STRIP_H, ["crab", "cat"]);
  const [caster, target] = s.list;
  caster.x = 80; target.x = 260;
  caster.charmReady = true;
  caster.mushroomSpell = "grab";
  caster.bigUntil = T0 + M.MUSHROOM_MS;
  assert.ok(M.castCharm(s, caster, T0, true));
  assert.equal(s.charm.spell, "grab");
  assert.equal(target.clip, "ask");
  M.tick(s, s.charm.at, rand);
  assert.equal(s.charm.phase, "flight");
  M.tick(s, s.charm.at, rand);
  assert.equal(s.charm.phase, "pull");
  assert.ok(s.charm.grabbed);
  assert.ok(target.walk && target.x < 260 && target.x > caster.x);
  assert.equal(target.clip, "wow");
  M.tick(s, s.charm.at, rand);
  assert.equal(s.charm.phase, "hit");
  assert.equal(caster.clip, "happy");
  M.tick(s, s.charm.at, rand);
  assert.equal(s.charm, undefined);

  // Blocked path: a sleeping mascot sits on the floor between caster and target.
  const blocked = M.stage(620, T0, rand, M.STRIP_H, ["crab", "whale", "cat"]);
  const [c2, mid2, t2] = blocked.list;
  c2.x = 80; mid2.x = 135; mid2.asleep = true; t2.x = 240;
  c2.charmReady = true;
  c2.mushroomSpell = "grab";
  c2.bigUntil = T0 + M.MUSHROOM_MS;
  assert.ok(M.castCharm(blocked, c2, T0, true));
  assert.equal(blocked.charm.target, "cat");
  M.tick(blocked, blocked.charm.at, rand);
  M.tick(blocked, blocked.charm.at, rand);
  assert.equal(blocked.charm.phase, "pull");
  assert.ok(!blocked.charm.grabbed);
  assert.equal(t2.x, 240);
});

test("Cung Ánh Sáng: sweeps a crescent across the strip, hitting companions in order", () => {
  const s = M.stage(620, T0, rand, M.STRIP_H, ["whale", "crab", "cat", "llama"]);
  const [caster, behind, near, far] = s.list;
  caster.x = 160; behind.x = 20; near.x = 240; far.x = 460;
  caster.charmReady = true;
  caster.mushroomSpell = "arc";
  caster.bigUntil = T0 + M.MUSHROOM_MS;
  assert.ok(M.castCharm(s, caster, T0));
  assert.equal(s.charm.spell, "arc");
  assert.equal(s.charm.phase, "ready");
  M.tick(s, s.charm.at, rand);
  assert.equal(s.charm.phase, "flight");
  assert.equal(caster.clip, "special");
  assert.deepEqual(s.charm.hits.map((h) => h.kind), ["cat", "llama"]);
  M.tick(s, s.charm.hits[0].at, rand);
  assert.equal(near.clip, "wow");
  assert.equal(far.clip, "idle");
  assert.equal(behind.clip, "idle");
  M.tick(s, s.charm.at, rand);
  assert.equal(far.clip, "wow");
  M.tick(s, s.charm.end, rand);
  assert.equal(s.charm.phase, "hit");
  M.tick(s, s.charm.at, rand);
  assert.equal(s.charm, undefined);
});

test("Bùng Nổ Sức Mạnh: gathers 6 dark spheres and fires them into the target", () => {
  const s = M.stage(620, T0, rand, M.STRIP_H, ["whale", "cat"]);
  const [caster, target] = s.list;
  caster.x = 120; target.x = 260;
  caster.charmReady = true;
  caster.mushroomSpell = "unleash";
  caster.bigUntil = T0 + M.MUSHROOM_MS;
  assert.ok(M.castCharm(s, caster, T0));
  assert.equal(s.charm.spell, "unleash");
  assert.equal(s.charm.phase, "ready");
  assert.equal(s.charm.spheres.length, 6);
  assert.equal(target.clip, "ask");
  assert.equal(s.charm.hits, 0);

  let steps = 0;
  while (s.charm && s.charm.phase !== "hit" && steps < 30) {
    M.tick(s, s.charm.at, rand);
    steps += 1;
  }
  assert.equal(s.charm.phase, "hit");
  assert.equal(s.charm.hits, 6);
  assert.ok(s.charm.spheres.every((sp) => sp.state === "hit"));
  assert.equal(target.clip, "wow");
  assert.equal(caster.clip, "special");
  M.tick(s, s.charm.at, rand);
  assert.equal(s.charm, undefined);
});

test("the mushroom pool includes Thresh's lantern and the eleven prior spells", () => {
  assert.deepEqual(new Set(M.MUSHROOM_SPELLS), new Set([
    "wave", "portal", "kiss", "polymorph", "spark", "grab", "arc", "unleash", "lantern", ...SPELL_NAMES,
  ]));
  assert.equal(M.MUSHROOM_SPELLS.length, 12);
});

for (const mode of ["click", "auto", "blocked"]) {
  test(`Thresh lantern: ${mode} pickup after flight, without crossing another mascot`, () => {
    const s = M.stage(600, T0, rand, M.STRIP_H, ["crab", "cat"]);
    const [caster, ally] = s.list;
    caster.x = 45;
    ally.x = 304;
    Object.assign(caster, { charmReady: true, mushroomSpell: "lantern", bigUntil: T0 + M.MUSHROOM_MS });
    assert.ok(M.castCharm(s, caster, T0));
    assert.ok(s.charm.toX - s.charm.fromX > 200);
    assert.ok(!M.claimLantern(s, T0));
    const launch = s.charm.at;
    M.tick(s, launch, rand);
    const arrival = s.charm.at;
    assert.equal(arrival - launch, M.LANTERN_FLIGHT);
    M.tick(s, arrival, rand);
    assert.equal(s.charm.phase, "wait");
    assert.equal(ally.x, 304);
    if (mode === "blocked") {
      const blocker = M.stage(600, T0, rand, M.STRIP_H, ["llama"]).list[0];
      blocker.x = 170;
      s.list.push(blocker);
      assert.ok(!M.claimLantern(s, arrival + 1));
      M.tick(s, s.charm.at, rand);
      assert.equal(s.charm, undefined);
      assert.equal(ally.x, 304);
      return;
    }
    if (mode === "click") assert.ok(M.claimLantern(s, arrival + 1));
    else M.tick(s, s.charm.at, rand);
    assert.equal(s.charm.phase, "pull");
    assert.equal(ally.walk.ms, M.LANTERN_PULL);
    assert.ok(ally.x > caster.x && ally.x < 130);
    M.tick(s, s.charm.at, rand);
    assert.equal(s.charm.phase, "hit");
    assert.equal(ally.clip, "happy");
  });
}

test("Kai'Sa and Cầu Băng reuse the original Boss art and hit cues", () => {
  for (const skill of ["arcane-missiles", "ice-lance-throw"]) {
    assert.deepEqual(MASCOT_AIM[skill], BOSS_AIM[skill]);
    for (const [index, x] of [[0, 305], [AIM_DIRECTIONS / 2, 15]]) {
      const shot = aimSpell(skill, { x: 160, y: 64 }, { x, y: 64 });
      const animation = bossAnimation(shot);
      const frame = BOSS_AIM[skill].aim[index];
      const scale = animation.w / frame.w;
      assert.equal(shot.flight, BOSS_AIM[skill].hit);
      assert.equal(animation.art, `mods/office-agents/fx/aim/${skill}-${index}.webp`);
      assert.ok(existsSync(join(root, animation.art)));
      assert.ok(Math.abs(animation.start.x + frame.ox * scale - shot.from.x) < 0.01);
      assert.ok(Math.abs(animation.end.x + (frame.ox + frame.dx) * scale - x) < 0.01);
    }
  }
  assert.equal(bossAnimation(aimSpell("chain-lightning", { x: 0, y: 0 }, { x: 10, y: 0 })), null);
});

for (const [i, spell] of SPELL_NAMES.entries()) {
  test(`${spell}: a mushroom cast reacts only when the shot arrives`, () => {
    const s = M.stage(270, T0, rand, M.STRIP_H, ["whale", "cat"]);
    const [caster, target] = s.list;
    caster.x = i % 2 ? 135 : 35;
    target.x = i % 2 ? 35 : 135;
    Object.assign(caster, { charmReady: true, mushroomSpell: spell, bigUntil: T0 + M.MUSHROOM_MS });
    assert.ok(M.castCharm(s, caster, T0, true));
    assert.equal(s.charm.aimed.skill, spell);
    assert.equal(s.charm.aimed.target.x, center(target));
    const launch = s.charm.at;
    M.tick(s, launch, rand);
    const impact = launch + SPELLS[spell].flight;
    assert.equal(s.charm.at, impact);
    M.tick(s, impact - 1, rand);
    assert.equal(s.charm.phase, "flight");
    assert.notEqual(target.clip, "wow");
    if (i === 1) M.grab(s, target, impact - 1, rand);
    M.tick(s, impact, rand);
    assert.equal(s.charm.phase, "hit");
    assert.equal(s.charm.landed === true, i !== 1);
    assert.equal(target.clip, i === 1 ? "dangle" : "wow");
    M.tick(s, s.charm.at, rand);
    assert.equal(s.charm, undefined);
  });
}

test("ranged spells launch from 280 points rather than walking into melee range", () => {
  for (const spell of [...SPELL_NAMES, "kiss", "polymorph", "unleash", "grab"]) {
    const s = M.stage(670, T0, rand, M.STRIP_H, ["whale", "cat"]);
    const [caster, target] = s.list;
    caster.x = 46;
    target.x += center(caster) + 279 - center(target);
    Object.assign(caster, { charmReady: true, mushroomSpell: spell, bigUntil: T0 + M.MUSHROOM_MS });
    assert.ok(M.autoCharm(s, T0), spell);
    assert.equal(caster.walk, null, spell);
    assert.equal(s.charm.target, target.kind, spell);
    assert.ok(s.charm.toX - s.charm.fromX >= 265, spell);
  }
});

test("Boss projectile creates launch space when there is room and still casts on narrow stages", () => {
  for (const width of [120, 600]) {
    const s = M.stage(width, T0, rand, M.STRIP_H, ["whale", "cat"]);
    const [caster, target] = s.list;
    caster.x = width === 120 ? -ART.species[caster.kind].box.x : 200;
    target.x += center(caster) + 76 - center(target);
    Object.assign(caster, { charmReady: true, mushroomSpell: "arcane-missiles", bigUntil: T0 + M.MUSHROOM_MS });
    assert.ok(M.autoCharm(s, T0));
    if (width === 600) {
      assert.ok(caster.walk && caster.x < 200);
      assert.equal(s.charm, undefined);
      const at = T0 + caster.walk.ms;
      M.tick(s, at, rand);
      assert.ok(M.autoCharm(s, at));
      assert.ok(s.charm.toX - s.charm.fromX >= 125);
    } else {
      assert.equal(s.charm.spell, "arcane-missiles");
    }
  }
});

test("LoL spell art and icons exist on disk", () => {
  for (const icon of ["wind-kiss.svg", "polymorph.svg", "polymorph-frog.svg", "tidal-wave.svg", "bard-gate.svg", "final-spark.svg", "rocket-grab.svg", "light-bow.svg", "dark-spheres.svg"]) {
    assert.ok(existsSync(join(root, "mods/office-mascots/icons", icon)), `${icon} exists`);
  }
  for (const art of ["tidal-crest.svg", "tidal-crest-l.svg", "rocket-fist-r.svg", "rocket-fist-l.svg", "light-arc-r.svg", "light-arc-l.svg", "dark-sphere.svg"]) {
    assert.ok(existsSync(join(root, "mods/office-mascots/art", art)), `${art} exists`);
  }
});

test("garden: reopening clears an interrupted jump and resumes autoplay", () => {
  let s = garden(290);
  const first = M.nextAt(s);
  M.tick(s, first, rand);
  const m = s.list[0];
  const rise = M.nextAt(s);
  M.tick(s, rise, rand);
  assert.equal(m.hop, "rise");
  const saved = JSON.parse(JSON.stringify(s));
  saved.garden.player = m.kind; // saved by the earlier interactive version
  s = M.revive(saved, rise + 1, rand, { partial: true });
  M.openGarden(s, rise + 1);
  assert.equal(s.garden.player, undefined);
  assert.equal(s.list[0].hop, null);
  assert.equal(s.list[0].lift, 0);
  assert.ok(M.tick(s, M.nextAt(s), rand));
  assert.equal(s.list[0].hop, "to");
});
