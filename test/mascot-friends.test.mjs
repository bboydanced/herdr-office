import assert from "node:assert/strict";
import { test } from "node:test";
import * as F from "../mods/office-mascots/friends.js";
import * as M from "../mods/office-mascots/lib.js";
import { ART } from "../mods/office-mascots/art/assets.js";

const stage = () => M.stage(420, 0, () => 0, 88, ["crab", "cat", "dragon"]);

for (const kind of [...F.ROTATION, "comfort", "jealous", "flower"]) {
  test(`Little Friends: ${kind} finishes without changing the stage`, () => {
    const s = stage(), [a] = s.list;
    if (kind === "comfort") M.play(a, "sulk", 0);
    if (kind === "jealous") M.pet(s, a, 0);
    const initial = JSON.stringify(s);
    let scene = F.start(s, kind, 0, a);
    assert.ok(scene);
    const yawners = [], props = [], clips = [];
    while (scene) {
      assert.ok(F.valid(scene, s));
      assert.ok(scene.at > scene.began && scene.at < 6000);
      let right = 0;
      for (const m of scene.team) {
        const p = F.pose(scene, m);
        if (p.clip) assert.ok(ART.species[m.kind].clips[p.clip]);
        if (p.action === "yawn") {
          assert.equal(p.clip, "sleep");
          yawners.push(m.kind);
        }
        if (p.prop) props.push(p.prop);
        clips.push(p.clip);
        if (kind === "train") {
          const b = ART.species[m.kind].box, left = m.x + b.x + p.dx;
          assert.ok(left >= right && left + b.w <= s.width);
          right = left + b.w;
        }
        if (scene.index === scene.steps.length - 1) assert.equal(p.dx, 0);
      }
      scene = F.advance(scene, scene.at);
    }
    if (kind === "yawn") assert.deepEqual(yawners, s.list.map(m => m.kind));
    if (kind === "blanket") assert.deepEqual(props.slice(0, 2), ["carry", "blanket"]);
    if (kind === "comfort") assert.ok(props.includes("pat"));
    if (kind === "jealous") assert.ok(clips.includes("sulk"));
    if (kind === "flower") assert.equal(props.length, 2);
    if (kind === "boo") assert.ok(clips.includes("wow"));
    if (kind === "peekaboo") assert.ok(clips.includes("wow") && clips.includes("happy"));
    if (kind === "danceCopy") assert.ok(clips.includes("special") && clips.includes("happy"));
    if (kind === "sleepPile") assert.ok(clips.includes("sleep") && clips.includes("walk"));
    if (kind === "crush") assert.ok(props.includes("flower"));
    assert.equal(JSON.stringify(s), initial);
  });
}

test("a real nap keeps its wake time and invalidates its blanket on wake", () => {
  const s = stage(), m = s.list[2];
  m.asleep = true; m.wakeAt = 500; M.play(m, "sleep", 0);
  const scene = F.start(s, "blanket", 0);
  assert.equal(scene.team[0], m);
  assert.equal(m.wakeAt, 500);
  M.tick(s, 500, () => 0, false);
  assert.equal(F.valid(scene, s), false);
});

test("skip a crowded train, a tower, a scene in progress and a departed friend", () => {
  const s = stage();
  s.width = 120;
  s.list.forEach((m, i) => { m.x = i * 40; });
  assert.equal(F.start(s, "train", 0), null);
  s.list[0].on = s.list[1].kind;
  assert.equal(F.start(s, "hug", 0), null);
  s.list[0].on = null;
  s.signature = {};
  assert.equal(F.start(s, "hug", 0), null);
  delete s.signature;
  const scene = F.start(s, "hug", 0);
  s.list.splice(s.list.indexOf(scene.team[0]), 1);
  assert.equal(F.valid(scene, s), false);
});
