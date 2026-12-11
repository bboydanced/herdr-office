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

for (const width of [120, 230, 290]) {
  test(`garden ${width}: mascots take turns and use one fixed mushroom tray`, () => {
    const s = garden(width);
    const { crate, pickup, shelves } = M.gardenLayout(s);
    assert.equal(shelves.length, width < 240 ? 1 : 2);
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
        const m = s.list.find((m) => m.bigUntil > now && Math.abs(center(m) - pickup) < 0.01);
        assert.ok(m && m.scale > 1 && m.lift === 0);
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
