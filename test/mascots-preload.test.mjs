import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import * as M from "../mods/office-mascots/lib.js";
import { TASK_BOSS } from "../mods/office-agents/encounter.js";

const source = readFileSync(new URL("../mods/office-mascots/main.js", import.meta.url), "utf8");
const script = source.replace(/^import .*;\n/gm, "").replace("export default class Mascots", "class Mascots") + "\n({ Mascots, rosterFor });";

function harness(spot = "agents") {
  const images = [], shared = new Map();
  const hosts = { visible: true };
  const S = { SPOTS: ["agents", "pane", "panel"] };
  const SPELLS = {
    "arcane-missiles": { sprite: "missile" },
    "chain-lightning": { sprite: "lightning" },
    "ice-lance-throw": { sprite: "ice-lance" },
  };
  const element = () => {
    const proxy = new Proxy({}, {
      get: (_obj, key) => key === "when"
        ? (cond, fn) => (cond ? fn(proxy) : proxy)
        : () => proxy,
    });
    return proxy;
  };
  const { Mascots, rosterFor } = vm.runInNewContext(script, {
    View: class {},
    div: element,
    image(path) { images.push(path); return element(); },
    shared: (key) => shared.get(key),
    appWindow: () => hosts,
    setShared: (key, value) => shared.set(key, value),
    props: () => ({ spot }),
    agents: () => [],
    M,
    SPELLS, S,
  });
  const view = new Mascots();
  view.spot = "agents";
  view.warm = true;
  view.s = {
    list: [{ kind: "crab", face: "r", clip: "idle" }, { kind: "cat", face: "l", clip: "walk" }],
    garden: true,
    patrol: true,
  };
  // Keep the real render and preload plumbing, but isolate the unrelated visible art.
  for (const method of ["sync", "garden", "areaSpell", "signatureBadge", "mascot",
    "charmEffect", "popEffects", "volleyEffect"]) view[method] = () => [];
  const render = () => {
    images.length = 0;
    view.render({});
    return images.map(p => p.split("/").at(-1));
  };
  return { view, render, shared, hosts, rosterFor, Mascots };
}

test("warmup renders only local mascots' likely first clips in their current facing", () => {
  const { view, render, shared } = harness();
  assert.deepEqual(render(), [
    "crab-walk-r.webp", "crab-special-r.webp", "crab-happy-r.webp",
    "cat-special-l.webp", "cat-happy-l.webp",
  ], "preload by default");
  shared.set("office.fxOff", true);
  assert.deepEqual(render(), [], "no preload when effects are off");
  shared.set("office.fxOff", false);
  assert.deepEqual(render(), [
    "crab-walk-r.webp", "crab-special-r.webp", "crab-happy-r.webp",
    "cat-special-l.webp", "cat-happy-l.webp",
  ]);
  view.s.list[0].face = "l";
  assert.equal(render()[0], "crab-walk-l.webp");
});

test("no image warmup on a hidden, effects-off, empty or non-warming stage", () => {
  const { view, render, shared, hosts } = harness();
  hosts.visible = false;
  assert.deepEqual(render(), []);
  hosts.visible = true;
  shared.set("office-mascots.windowShown", false);
  assert.deepEqual(render(), []);
  shared.delete("office-mascots.windowShown");
  shared.set("office.fxOff", true);
  assert.deepEqual(render(), []);
  shared.set("office.fxOff", false);
  view.warm = false;
  assert.deepEqual(render(), []);
  view.warm = true;
  view.s.list = [];
  assert.deepEqual(render(), []);
});


test("an old saved roster keeps its assignments and adds Copilot to the sidebar", () => {
  const { shared, rosterFor } = harness();
  shared.set("office-mascots.activeSpots", JSON.stringify(["agents", "pane", "panel"]));
  shared.set("office-mascots.roster", JSON.stringify({ crab: "panel", kiro: "pane" }));
  assert.ok(rosterFor("panel").includes("crab"));
  assert.ok(rosterFor("pane").includes("kiro"));
  assert.ok(rosterFor("agents").includes("copilot"));
  assert.ok(!rosterFor("pane").includes("copilot"));
  shared.set("office-mascots.activeSpots", JSON.stringify(["pane"]));
  assert.ok(rosterFor("pane").includes("copilot"));
});

test("quiet stages finish explicit actions; task updates never wake mascot stages", () => {
  for (const spot of ["agents", "pane", "panel", null]) {
    const { Mascots, shared } = harness(spot);
    shared.set("office.fxOff", true);
    shared.set("office-mascots.activeSpots", JSON.stringify(["agents", "pane", "panel"]));
    shared.set("office-mascots.roster", JSON.stringify({ crab: spot, cat: spot }));
    shared.set(TASK_BOSS, JSON.stringify({ id: "current", phase: "working", hp: 100 }));
    const view = new Mascots(), now = Date.now();
    const timers = [];
    const cx = { notify() {}, spawn() {}, timer: { after(ms, fn) {
      const handle = { ms, fn, cancel() { this.canceled = true; } };
      timers.push(handle);
      return handle;
    } } };
    view.init({}, cx);
    M.resize(view.s, 400, M.STRIP_H, now);
    view.tickStage(now + 300_000);
    view.schedule(cx);
    assert.equal(timers.length, 0, "no idle wakeup or warm timer: " + spot);
    assert.equal(view.s.encounters.length, 0);
    assert.ok(view.s.list.every(m => m.clip === "idle" && !m.bossMove));
    const m = view.s.list[0];
    view.poke(m, now);
    view.schedule(cx);
    assert.ok(m.until && view.task, "a click plays one reaction");
    view.tickStage(m.until);
    view.schedule(cx);
    assert.equal(m.clip, "idle");
    assert.equal(view.task, null);

    // Exercise the actual cross-window preference listener, including the
    // standalone desk, which has no spot or task subscription of its own.
    const sync = () => {
      view.sync(cx);
      const pending = timers.at(-1);
      assert.equal(pending.ms, 0);
      pending.fn(cx);
    };
    shared.set("office.fxOff", false);
    sync();
    assert.ok(view.task, "effects on wakes the stage: " + spot);
    const active = view.task;
    const count = timers.length;
    for (const phase of ["waiting", "done"]) {
      shared.set(TASK_BOSS, JSON.stringify({ id: "current", phase, hp: phase === "done" ? 0 : 100 }));
      view.sync(cx);
      assert.equal(timers.length, count);
      assert.equal(view.task, active);
    }
    shared.set("office.fxOff", true);
    sync();
    assert.equal(view.s.encounters.length, 0);
  }
});
