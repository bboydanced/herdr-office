import assert from "node:assert/strict";
import { test } from "node:test";
import { ART } from "../mods/office-mascots/art/assets.js";
import * as M from "../mods/office-mascots/lib.js";
import * as P from "../mods/office-mascots/pipes.js";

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

test("pane sends a resident to an open empty panel before normal random trips", () => {
  const s = M.stage(520, T0, rand, M.STRIP_H, ["whale", "cat"]);
  Object.assign(s, { spot: "pane", patrol: true, panePipe: true, rightPipe: true, fillPanel: true,
    peerSpots: ["agents", "panel"], peerSpot: "agents", crossWarpAt: T0 });
  M.tick(s, T0, () => 0);
  const traveller = s.list.find((m) => m.warp);
  assert.equal(traveller?.warp.toSpot, "panel");
  assert.equal(s.list.filter((m) => !m.warp).length, 1);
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
