import assert from "node:assert/strict";
import test from "node:test";
import { apply, createState } from "../mods/office-files/changes/review-model.js";
import { ReviewStore } from "../mods/office-files/changes/review-store.js";

function memory() {
  const data = new Map();
  return {
    data,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
}

const meta = { head: "a".repeat(40), time: "2026-12-19T00:00:00.000Z" };
const start = (state, id) => apply(state, { ...meta, type: "start", id, kind: "review", agent: "codex", ids: [] });
const first = start(createState(), "r-1");

test("history is in memory until enabled and stays isolated by Space, root and branch", () => {
  const disk = memory(), store = new ReviewStore(disk);
  const key = "space1:/a:main";
  store.save(key, first);
  assert.equal(store.get(key).state, first);
  assert.equal(disk.data.size, 0);
  assert.equal(store.remember(key, true).remember, true);
  const next = new ReviewStore(disk);
  assert.deepEqual(next.get(key).state, first);
  assert.equal(next.get(key).remember, true);
  for (const other of ["space2:/a:main", "space1:/b:main", "space1:/a:topic"])
    assert.deepEqual(next.get(other).state, createState());
  next.remember("other", true);
  assert.equal(next.remember(key, false).state.runs.length, 1);
  assert.equal(new ReviewStore(disk).get(key).remember, false);
  assert.equal(disk.data.size, 1);
  assert.deepEqual(next.clear(key).state, createState());
  assert.equal(new ReviewStore(disk).get("other").remember, true);
  next.save("other", first);
  assert.equal(next.clear("other").remember, false);
  assert.equal(disk.data.size, 0);
});

test("unreadable records are never silently overwritten, even on opt-in", () => {
  const disk = memory();
  new ReviewStore(disk).remember("a", true);
  const [slot] = disk.data.keys();
  for (const value of ["{", '{"version":2}', '{"version":1,"runs":[{}],"findings":[]}', " ".repeat(262145)]) {
    disk.setItem(slot, value);
    const store = new ReviewStore(disk);
    assert.match(store.get("a").warning, /unreadable/);
    store.save("a", first);
    assert.equal(store.remember("a", true).remember, false);
    assert.equal(disk.getItem(slot), value);
    assert.equal(store.clear("a").warning, "");
    assert.equal(disk.data.size, 0);
  }
});

test("Clear cannot erase a record repaired by another panel after a decode failure", () => {
  const disk = memory();
  new ReviewStore(disk).remember("a", true);
  const [slot] = disk.data.keys();
  disk.setItem(slot, "{");
  const stale = new ReviewStore(disk), other = new ReviewStore(disk);
  assert.match(stale.get("a").warning, /unreadable/);
  assert.match(other.get("a").warning, /unreadable/);
  other.clear("a");
  other.save("a", first);
  assert.equal(other.remember("a", true).remember, true);
  assert.match(stale.clear("a").warning, /changed elsewhere/);
  assert.deepEqual(new ReviewStore(disk).get("a").state, first);
});

test("a failed storage read requires a fresh snapshot and another confirmation before clearing", () => {
  const disk = memory(), read = disk.getItem;
  new ReviewStore(disk).remember("a", true);
  disk.getItem = () => { throw new Error("offline"); };
  const store = new ReviewStore(disk);
  assert.match(store.get("a").warning, /unreadable/);
  store.save("a", first);
  assert.match(store.clear("a").warning, /kept/);
  disk.getItem = read;
  assert.match(store.clear("a").warning, /Confirm/);
  assert.equal(store.remember("a", true).remember, false);
  assert.equal(store.get("a").state, first);
  assert.deepEqual(new ReviewStore(disk).get("a").state, createState());
  assert.equal(store.clear("a").warning, "");
  assert.equal(disk.data.size, 0);
  assert.equal(store.remember("a", true).remember, true);
});

test("write and removal failures retain the old disk record and the latest in-memory state", () => {
  const disk = memory(), store = new ReviewStore(disk);
  store.remember("a", true);
  disk.setItem = disk.removeItem = () => { throw new Error("quota"); };
  assert.match(store.save("a", first).warning, /memory only/);
  assert.deepEqual(new ReviewStore(disk).get("a").state, createState());
  assert.match(store.clear("a").warning, /kept/);
  assert.equal(store.get("a").state, first);
  assert.equal(store.get("a").remember, true);
});

test("a stale panel cannot overwrite or clear a newer saved history", () => {
  const disk = memory(), store = new ReviewStore(disk);
  store.remember("a", true);
  const stale = new ReviewStore(disk);
  stale.get("a");
  store.save("a", first);
  assert.match(stale.save("a", start(createState(), "r-2")).warning, /changed elsewhere/);
  assert.match(stale.clear("a").warning, /changed elsewhere/);
  assert.deepEqual(new ReviewStore(disk).get("a").state, first);
});

test("preflight enforces the persisted run limit without pruning or changing memory", () => {
  const disk = memory(), store = new ReviewStore(disk);
  store.remember("a", true);
  let state = first;
  for (let i = 2; i <= 20; i++) state = start(state, "r-" + i);
  store.save("a", state);
  const next = start(state, "r-21");
  assert.throws(() => store.check("a", next), /20 runs/);
  assert.throws(() => store.save("a", next), /20 runs/);
  assert.equal(store.get("a").state, state);
  assert.deepEqual(new ReviewStore(disk).get("a").state, state);
  store.remember("a", false);
  store.save("a", next);
  assert.throws(() => store.remember("a", true), /20 runs/);
  assert.equal(disk.data.size, 0);
});

test("the history cap counts UTF-8 bytes, including non-ASCII review text", () => {
  const disk = memory(), store = new ReviewStore(disk);
  let state = createState();
  for (let i = 1; i <= 6; i++) {
    const id = "r-" + i;
    const findings = Array.from({ length: 8 }, (_, n) =>
      ({ severity: "high", title: "Issue " + n, impact: "水".repeat(1920) }));
    const text = JSON.stringify({ version: 1, run: id, findings });
    state = apply(start(state, id), { ...meta, type: "import", id, text });
  }
  assert.ok(JSON.stringify(state).length < 256 * 1024);
  store.save("a", state);
  assert.throws(() => store.remember("a", true), /256 KiB/);
  assert.equal(disk.data.size, 0);
});
