import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import * as M from "../mods/office-mascots/lib.js";
import { ART } from "../mods/office-mascots/art/assets.js";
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
    M, ART,
    settings: () => ({ zoom: 2 }),
    Date: { now: () => hosts.now ?? Date.now() },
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

test("pointer chooses only the nearest free mascot, respects scale, dead zone and scenes", () => {
  const s = M.stage(300, 0, () => 0, 88, ["crab", "cat"]);
  const [a, b] = s.list;
  const centre = m => ART.species[m.kind].box.x + ART.species[m.kind].box.w / 2;
  a.x = 100 - centre(a); b.x = 140 - centre(b);
  const y = s.h - ART.h + ART.species.crab.box.y + 5;
  const right = M.pointerTarget(s, 115, y, 0);
  assert.equal(right.m, a);
  assert.equal(right.face, "r");
  assert.equal(M.pointerTarget(s, 98, y, 0, right).face, "r");
  assert.equal(M.pointerTarget(s, 93, y, 0, right).face, "l");
  assert.equal(M.pointerTarget(s, 128, y, 0).m, b);
  a.scale = 1.5;
  assert.ok(M.pointerTarget(s, 100, s.h - (ART.h - ART.species.crab.box.y) * 1.5, 0).nearHead);
  for (const state of [{ asleep: true }, { walk: {} }, { held: true }, { warp: {} }, { on: b.kind }]) {
    const saved = { ...a };
    Object.assign(a, state);
    assert.equal(M.pointerTarget(s, 92, y, 0), null);
    Object.assign(a, saved);
  }
  s.signature = {};
  assert.equal(M.pointerTarget(s, 100, y, 0), null);
});

test("head dwell is local, motion postpones it, and clicks and effects-off cancel it", () => {
  const { view, hosts, shared } = harness();
  hosts.now = 0;
  view.s = M.stage(300, 0, () => 0, 88, ["cat"]);
  const m = view.s.list[0], b = ART.species.cat.box;
  const before = JSON.stringify(view.s);
  let pending, redraws = 0;
  const cx = { notify() { redraws++; }, stop_propagation() {}, timer: { after(ms, fn) {
    assert.ok(!pending);
    pending = { at: hosts.now + ms, fn };
    return { cancel() { pending = null; } };
  } } };
  const fire = () => { const t = pending; pending = null; hosts.now = t.at; t.fn(cx); };
  const move = dx => view.watchPointer({ local_position: {
    x: 2 * (m.x + b.x + b.w / 2 + dx), y: 2 * (88 - ART.h + b.y + 4),
  } }, cx);
  move(6); move(7);
  hosts.now = 900; move(0);
  assert.equal(redraws, 1);
  fire();
  assert.equal(view.look.nuzzling, false);
  assert.equal(pending.at, 2400);
  fire();
  assert.ok(view.look.nuzzling);
  fire(); move(6);
  assert.equal(view.look.nuzzling, false);
  assert.equal(pending, null);
  assert.equal(JSON.stringify(view.s), before);
  move(100); move(0);
  shared.set("office.fxOff", true); fire();
  assert.equal(view.look, null);
  shared.set("office.fxOff", false); move(0); fire();
  view.down(m, { position: { x: 0, y: 0 } }, cx);
  assert.equal(view.look, null);
  assert.equal(pending.at, hosts.now + M.HOLD);
});

test("a due patrol waits through dwell and nuzzle without polling, then resumes", () => {
  const { view, hosts } = harness();
  view.spot = null;
  hosts.now = 100;
  view.s = M.stage(400, 0, () => 0, 88, ["cat"]);
  view.s.patrol = true;
  view.socialAt = 0;
  const m = view.s.list[0], b = ART.species.cat.box, x = m.x;
  m.hopAt = 101;
  const cx = { notify() {}, timer: { after(ms, fn) { return { ms, fn, cancel() {} }; } } };
  view.watchPointer({ local_position: {
    x: 2 * (x + b.x + b.w / 2), y: 2 * (88 - ART.h + b.y + 4),
  } }, cx);
  hosts.now = 101;
  view.tickStage(hosts.now);
  assert.equal(view.tryAmbientSignature(hosts.now), false);
  view.schedule(cx);
  assert.ok(view.task.ms >= M.NUZZLE_WAIT, "no immediate retry for overdue patrol");
  hosts.now = 100 + M.NUZZLE_WAIT;
  view.lookTask.fn(cx);
  assert.ok(view.look.nuzzling);
  view.tickStage(hosts.now + 700);
  assert.equal(m.x, x);
  assert.equal(m.walk, null);
  hosts.now += ART.species.cat.clips.nuzzle.ms;
  view.lookTask.fn(cx);
  view.tickStage(view.look.until);
  assert.ok(m.walk, "a parked cursor does not freeze the strip forever");
});

test("a press catches a patrolling mascot where it was drawn, before hold resolves", () => {
  const { view, hosts } = harness();
  hosts.now = 500;
  view.s = M.stage(400, 0, () => 0, 88, ["cat"]);
  view.s.patrol = true;
  const m = view.s.list[0];
  Object.assign(m, { x: 200, walk: { from: 100, t0: 0, ms: 1000 }, hop: "to", hopAt: 1000, clip: "walk" });
  const cx = { notify() {}, stop_propagation() {}, timer: { after() { return { cancel() {} }; } } };
  view.down(m, { position: { x: 300, y: 80 } }, cx);
  assert.equal(m.x, 150);
  assert.equal(view.press.start, 150);
  assert.equal(m.walk, null);
  assert.equal(m.hop, null);
  view.tickStage(1100);
  assert.equal(m.walk, null);
});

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


test("opening the panel redistributes a crowded terminal within 2–5 without old copies", () => {
  const { Mascots, shared, rosterFor } = harness("pane");
  const launcher = new Mascots();
  shared.set("office-mascots.roster", JSON.stringify(Object.fromEntries(M.KINDS.map(k => [k, "pane"]))));
  launcher.publish(["agents", "pane"]);
  assert.equal(rosterFor("pane").length, 5);
  const pane = new Mascots();
  pane.spot = "pane";
  pane.s = M.stage(600, Date.now(), Math.random, M.STRIP_H, rosterFor("pane"));
  pane.s.panePipe = pane.s.unified = true;
  const spots = ["agents", "pane", "panel"];
  launcher.publish(spots);
  pane.react();
  assert.ok(spots.every(s => rosterFor(s).length >= 2 && rosterFor(s).length <= 5));
  assert.equal(new Set(spots.flatMap(s => rosterFor(s))).size, M.KINDS.length);
  assert.deepEqual(pane.s.list.map(m => m.kind), [...rosterFor("pane")]);
  pane.s.list.length = 2;
  assert.equal(M.sendToSpot(pane.s, "agents", 1, Date.now()), false, "two residents stay");
  assert.equal(M.sendToSpot(pane.s, "agents", 1, Date.now(), Math.random, { force: true }), false, "manual travel also respects the minimum");
});

test("a simultaneous arrival that would crowd the hub returns to its original window", () => {
  const { Mascots, shared, rosterFor } = harness();
  const view = new Mascots(), now = Date.now();
  shared.set("office-mascots.activeSpots", JSON.stringify(["agents", "pane", "panel"]));
  shared.set("office-mascots.roster", JSON.stringify(Object.fromEntries(M.KINDS.map((k, i) => [k, i < 3 ? "agents" : i < 8 ? "pane" : "panel"]))));
  view.spot = "agents";
  view.s = M.stage(290, now, () => 0.5, 320, rosterFor("agents").slice(1));
  view.s.warpPipes = true;
  view.s.departures.push({ kind: M.KINDS[0], toSpot: "pane" });
  view.schedule({ timer: { after() { return { cancel() {} }; } } });
  assert.equal(view.s.list.length, 3);
  assert.equal(rosterFor("pane").length, 5);
  assert.ok(!shared.get("office-mascots.transit.pane"));
});

test("sidebar climber visits the Office Agent skyline and returns to the same roster", () => {
  const { Mascots, shared } = harness();
  const view = new Mascots();
  view.spot = "agents";
  let now = Date.now();
  const s = view.s = M.stage(290, now, () => 0.5, 320, ["cat", "crab"]);
  s.spot = view.spot;
  s.bounce = s.warpPipes = true;
  M.openGarden(s, now);
  const cx = { timer: { after() { return { cancel() {} }; } } };
  for (let i = 0; i < 50 && !s.list.some(m => m.hop === "wall"); i++) {
    now = M.nextAt(s, now);
    M.tick(s, now, () => 0.5);
  }
  const guest = s.list.find(m => m.hop === "wall");
  assert.ok(guest);
  view.schedule(cx);
  const visit = shared.get("office-mascots.wallVisit");
  assert.equal(visit.kind, guest.kind);
  assert.equal(visit.until, guest.hopAt);
  M.tick(s, visit.until, () => 0.5);
  view.schedule(cx);
  assert.equal(shared.get("office-mascots.wallVisit"), null);
  assert.equal(guest.hop, "return");
  const top = M.gardenLayout(s).shelves.at(-1);
  assert.ok(guest.lift > top.h);
  M.tick(s, guest.hopAt, () => 0.5);
  assert.equal(guest.hop, "fall");
  assert.equal(guest.lift, top.h, "first landing is the walkway, not the ground");
  assert.equal(s.list.length, 2);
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
