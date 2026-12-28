import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { presentTaskBoss, taskBoard, TASK_BOSS as SOURCE } from "../mods/office-agents/encounter.js";
import { taskBossStatus, TASK_BOSS as STATUS } from "../mods/office-chrome/task-boss.js";
import { panelFooterPadding, spots, stageHeight } from "../mods/office-mascots/spots.js";

const base = { space: "space-a", address: "t1", request: "Add search", stage: "hire", status: "working" };
const board = (overrides) => taskBoard({ ...base, ...overrides });
const plan = (text) => ({ labels: { "office.plan": text } });

test("remaining work follows reviewed pieces and only reaches zero on explicit completion", () => {
  assert.equal(board({ term: plan("search:ok;tests") }).hp, 55);
  assert.equal(board({ term: plan("search:ok;tests:skipped") }).hp, 10);
  assert.equal(board({ stage: "plan", term: plan("search:ok") }).hp, 100);
  assert.equal(board({ oldPlan: "search:ok", term: plan("search:ok") }).hp, 100);
  assert.equal(board({ stage: "report", status: "done" }).phase, "paused");
  assert.equal(board({ stage: "done", status: "working" }).phase, "working");
  assert.equal(board({ stage: "done", status: "done", crew: ["working"] }).phase, "working");
  assert.equal(board({ stage: "done", status: "done" }).hp, 0);
  assert.equal(board({ request: "" }), null);
});

test("waiting takes priority even when another hire is working", () => {
  assert.equal(board({ crew: ["working", "blocked"] }).phase, "waiting");
  assert.equal(board({ stage: "done", term: plan("tests:stuck") }).phase, "waiting");
  const waiting = board({ stage: "waiting", status: "idle", term: { labels: { "office.say": "Approve merge" } } });
  assert.equal(waiting.phase, "waiting");
  assert.equal(waiting.reason, "Approve merge");
});

test("unknown statuses keep an active stage working; waiting and done still win", () => {
  for (const stage of ["plan", "hire", "review", "report"]) {
    assert.equal(board({ stage, status: null }).phase, "working");
    assert.equal(board({ stage, status: "idle", crew: [null] }).phase, "working");
  }
  assert.equal(board({ stage: "review", status: "idle", crew: [undefined] }).phase, "working");
  assert.equal(board({ stage: "waiting", status: null, crew: [null] }).phase, "waiting");
  assert.equal(board({ stage: "review", status: null, crew: [null, "blocked"] }).phase, "waiting");
  assert.equal(board({ stage: "review", status: "blocked", crew: [null] }).phase, "waiting");
  assert.equal(board({ stage: "review", status: null, term: plan("tests:stuck") }).phase, "waiting");
  assert.equal(board({ stage: "done", status: null, crew: [null] }).phase, "done");
  assert.equal(board({ stage: "done", status: null }).hp, 0);
  assert.equal(board({ stage: "review", status: "idle" }).phase, "paused");
  assert.equal(board({ stage: undefined, status: null }), null);
});

test("task badge retains progress, reasons and one completion deadline without replay", () => {
  assert.equal(STATUS, SOURCE);
  const working = presentTaskBoss(board({ term: plan("search:ok;tests") }), null, 10);
  const waiting = presentTaskBoss(board({ crew: ["blocked"] }), working, 11);
  const paused = presentTaskBoss(board({ stage: "review", status: "idle" }), waiting, 12);
  const result = board({ stage: "done", status: "done" });
  const done = presentTaskBoss(result, paused, 20);
  const badge = (snapshot, now) => taskBossStatus(JSON.stringify(snapshot), now);
  assert.equal(badge(working, 10).label, "Working");
  assert.equal(badge(working, 10).progress, 45);
  assert.equal(badge(working, 10).color, working.badge.color);
  assert.deepEqual(badge(working, 10).widths, [7, 7, 5, 0, 0, 0]);
  assert.equal(badge(waiting, 11).label, "Waiting");
  assert.match(badge(waiting, 11).tip, /An agent needs your input/);
  assert.equal(badge(waiting, 11).finished, false);
  assert.equal(badge(paused, 12).label, "Paused");
  assert.equal(badge(done, 20).label, "Done");
  assert.equal(badge(done, 20).finished, true);
  assert.equal(badge(done, 20).progress, 100);
  assert.equal(badge(done, 20).nextAt, done.finish.until);
  assert.deepEqual(badge(done, 20), badge(done, done.finish.until - 1));
  assert.equal(badge(done, done.finish.until), null);
  assert.equal(badge(presentTaskBoss(result, done, 25), done.finish.until), null);
  assert.equal(badge(presentTaskBoss(result, null, 20), 21), null);
  assert.equal(badge(presentTaskBoss({ ...result, id: "other" }, working, 20), 21), null);
});

test("without a boss request, clear the status badge even during active turns", () => {
  const active = presentTaskBoss(board(), null, 10);
  for (const status of ["working", "blocked"]) {
    for (const missing of [{ address: undefined }, { request: undefined }]) {
      const snapshot = presentTaskBoss(board({ status, ...missing }), active, 11);
      assert.equal(snapshot, null);
      assert.equal(taskBossStatus(JSON.stringify(snapshot), 11), null);
    }
  }
});

test("right panel reserves the strip without moving mascot or portal geometry", () => {
  const root = JSON.parse(readFileSync(new URL("../layouts/office.json", import.meta.url), "utf8"));
  const find = (n, id) => (n.id === id ? n : (n.children ?? []).map((c) => find(c, id)).find(Boolean));
  const panel = find(root, "panel");
  const card = find(root, "panel-card");
  panel.hidden = false;
  const viewport = { width: 1600, height: 900 };
  const current = spots(root, viewport);
  assert.equal(panelFooterPadding(root), 0);
  assert.equal(card.children.at(-1).size.px, stageHeight("panel") + 6);
  card.children.pop();
  assert.equal(panelFooterPadding(root), stageHeight("panel"));
  assert.deepEqual(spots(root, viewport), current);
});
