import assert from "node:assert/strict";
import { test } from "node:test";
import * as M from "../mods/office-mascots/lib.js";
import * as Friends from "../mods/office-mascots/friends.js";
import { OfficeLife } from "../mods/office-mascots/office-life.js";
import { officeProp } from "../mods/office-mascots/office-props.js";
import { ART } from "../mods/office-mascots/art/assets.js";

const at = hour => new Date(2026, 2, 10, hour).getTime();
const minute = 60000;
const stage = () => M.stage(320, at(8), () => 0.5, 320, ["cat", "dragon", "kiro"]);
const staff = (...states) => states.map((status, i) => ({ address: `agent-${i}`, status }));
function run(office, s, now, ...states) {
  office.observe(staff(...states), true, now);
  return office.start(s, now);
}

// The scene and its foreground must be renderable without any new assets.
test("office scripts are finite, use base clips and never move hit boxes", () => {
  const s = stage(), before = JSON.stringify(s), props = new Set();
  const div = () => new Proxy({}, { get: (_, key, self) => (...args) => {
    if (["left", "top", "w", "h"].includes(key)) assert.ok(Number.isFinite(args[0]));
    return self;
  } });
  const o = new OfficeLife();
  function check(scene, kind) {
    assert.equal(scene?.kind, kind);
    const start = scene.began;
    while (scene) {
      assert.ok(scene.office && Friends.valid(scene, s));
      assert.ok(scene.at > scene.began && scene.at - start < 5000);
      for (const m of scene.team) {
        const pose = Friends.pose(scene, m);
        assert.ok(ART.species[m.kind].clips[pose.clip]);
        assert.equal(pose.dx, 0);
        if (pose.prop && pose.prop !== "blanket") {
          props.add(pose.prop);
          assert.ok(officeProp(div, m.kind, pose, 20, 28, 1));
        }
      }
      scene = Friends.advance(scene, scene.at);
    }
  }
  check(run(o, s, at(8)), "hello");
  check(run(o, s, at(9), "working"), "work");
  check(run(o, s, at(9) + minute, "working"), "idea");
  check(run(o, s, at(10), "working", "working"), "team");
  check(run(o, s, at(10) + minute, "done", "idle"), "finish");
  check(run(o, s, at(10) + 2 * minute, "blocked"), "waiting");
  check(run(o, s, at(12)), "lunch");
  check(run(o, s, at(15)), "break");
  check(run(o, s, at(22)), "coffee");
  assert.deepEqual([...props].sort(), ["bento", "bulb", "closed", "coffee", "hand", "laptop", "typing", "wave"]);
  assert.equal(JSON.stringify(s), before);
});

test("completion requires a live working → done edge for the same address", () => {
  const o = new OfficeLife(), s = stage(), now = at(15);
  assert.equal(run(o, s, now, "done"), null);
  assert.equal(run(o, s, now + 100, "working").kind, "work");
  assert.equal(run(o, s, now + 200, "idle", "done"), null);
  assert.equal(run(o, s, now + 300, "working"), null);
  assert.equal(run(o, s, now + 400, "done").kind, "finish");
  assert.equal(run(o, s, now + 500, "done"), null);
  o.observe([], true, now + 600);
  assert.equal(o.valid("finish"), false);
});

test("a raised hand is one-shot, cancels when clear and waits for a free actor", () => {
  const o = new OfficeLife(), s = stage(), now = at(15);
  s.signature = {};
  assert.equal(run(o, s, now, "blocked"), null);
  delete s.signature;
  assert.equal(run(o, s, now + 1000, "blocked").kind, "waiting");
  assert.equal(run(o, s, now + 2 * minute, "blocked"), null);
  o.observe(staff("working"), true, now + 3 * minute);
  assert.equal(o.valid("waiting"), false);
  assert.equal(run(o, s, now + 4 * minute, "blocked").kind, "waiting");
});

test("no replay after hiding; a long absence gets a single welcome", () => {
  const o = new OfficeLife(), s = stage(), now = at(16);
  run(o, s, now, "working");
  o.observe(staff("done"), false, now + 1000);
  assert.equal(o.start(s, now + 2000), null);
  assert.equal(run(o, s, now + 2 * minute, "done").kind, "hello");
  assert.equal(run(o, s, now + 3 * minute, "idle"), null);
  assert.equal(run(o, s, now + 4 * minute, "idle").kind, "break");
  assert.equal(run(o, s, now + 5 * minute, "idle"), null);
});

test("busy neighbours and narrow spaces fall back to a single laptop", () => {
  const s = stage();
  s.list[0].walk = {};
  s.list[2].held = true;
  const o = new OfficeLife();
  assert.equal(run(o, s, at(14), "working", "working"), null);
  s.list[2].held = false;
  s.list[2].hop = "rise";
  const scene = run(o, s, at(14) + 500, "working", "working");
  assert.equal(scene.kind, "work");
  assert.deepEqual(scene.team, [s.list[1]]);
});

test("idle break rotation plays coffeeBreak, rainy and meeting with Codex presenting", () => {
  const s = stage(), o = new OfficeLife();
  const div = () => new Proxy({}, { get: (_, key, self) => (...args) => {
    if (["left", "top", "w", "h"].includes(key)) assert.ok(Number.isFinite(args[0]));
    return self;
  } });
  let now = at(14);
  o.observe([], true, now);
  const seen = [], props = new Set();
  for (let i = 0; i < 4; i++) {
    now += 5 * minute;
    let scene = run(o, s, now);
    assert.ok(scene);
    seen.push(scene.kind);
    if (scene.kind === "meeting") assert.equal(scene.team[0].kind, "dragon");
    const start = scene.began;
    while (scene) {
      assert.ok(scene.at > scene.began && scene.at - start < 5000);
      for (const m of scene.team) {
        const pose = Friends.pose(scene, m);
        assert.ok(ART.species[m.kind].clips[pose.clip]);
        assert.equal(pose.dx, 0);
        if (pose.prop && pose.prop !== "blanket") {
          props.add(pose.prop);
          assert.ok(officeProp(div, m.kind, pose, 20, 28, 1));
        }
      }
      scene = Friends.advance(scene, scene.at);
    }
  }
  assert.deepEqual(seen, ["break", "coffeeBreak", "rainy", "meeting"]);
  assert.ok(["coffee", "rain", "umbrella", "board"].every(p => props.has(p)));
});
