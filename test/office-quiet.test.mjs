import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

test("quiet Office skips effect preloading, comparisons and Boss games until opt-in", () => {
  const source = readFileSync(new URL("../mods/office-agents/main.js", import.meta.url), "utf8")
    .replace(/^import .*;\n/gm, "").replace("export default class Office", "class Office") + "\nOffice";
  let now = 10000, snapshot = 0, comparisons = 0, ready = true, enabled = false;
  const timers = [], starts = [], stops = [];
  const Office = vm.runInNewContext(source, {
    View: class {}, STAFF_CAP: 6, appHome: () => "/app", focused: () => null, machines: () => [],
    Date: { now: () => now },
    officeSnapshot: () => ({ id: ++snapshot }),
    officeChanges: () => { comparisons++; return []; },
  });
  const view = new Office();
  Object.assign(view, {
    fxLoad: null, fxSeen: null, fxReadyAt: 0, wide: true, shown: () => ready,
    fx: { quiet: () => !enabled, on: new Map() },
    skills: { start: () => starts.push("skills"), stop: () => stops.push("skills") },
    hunt: { start: () => starts.push("hunt"), stop: () => stops.push("hunt") },
  });
  const cx = { notify() {}, timer: { after(ms, fn) {
    const timer = { ms, fn, cancelled: false, cancel() { this.cancelled = true; } };
    timers.push(timer);
    return timer;
  } }};
  const frame = () => { now += 100; view.syncEffects(cx, [], [], []); };
  frame();
  frame();
  assert.deepEqual([timers.length, snapshot, comparisons, starts.length], [0, 0, 0, 0]);
  enabled = true;
  ready = false;
  frame();
  assert.equal(snapshot, 0);
  ready = true;
  frame();
  assert.deepEqual(starts, ["skills", "hunt"]);
  assert.deepEqual([timers.length, snapshot, comparisons], [1, 1, 0]);
  assert.equal(view.fxLoad, true);
  frame();
  assert.equal(comparisons, 1);
  view.fx.on.set("example", true);
  enabled = false;
  frame();
  assert.equal(timers[0].cancelled, true);
  assert.deepEqual(stops, ["skills", "hunt"]);
  assert.equal(view.fx.on.size, 0);
  assert.equal(view.fxLoad, null);
  frame();
  enabled = true;
  frame();
  assert.deepEqual([timers.length, snapshot, comparisons], [2, 3, 1]);
  assert.deepEqual(starts, ["skills", "hunt", "skills", "hunt"]);
  timers[0].fn(cx); // a stale callback must not end the new warmup
  assert.equal(view.fxLoad, true);
  timers[1].fn(cx);
  assert.equal(view.fxLoad, false);
});
