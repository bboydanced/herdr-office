import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { directEncounter, presentTaskBoss, taskBoard, TASK_BOSS as SOURCE } from "../mods/office-agents/encounter.js";
import { taskBossStatus, TASK_BOSS as STATUS } from "../mods/office-chrome/task-boss.js";
import { BURST_AT, FINISH_MS, followTask, marchFor, TASK_BOSS } from "../mods/office-mascots/task-boss.js";
import * as M from "../mods/office-mascots/lib.js";
import { PANE_RIGHT_PORTAL_PORT } from "../mods/office-mascots/pipes.js";
import { panelFooterPadding, spots, stageHeight } from "../mods/office-mascots/spots.js";

const base = { space: "space-a", address: "t1", request: "Add search", stage: "hire", status: "working" };
const board = (overrides) => taskBoard({ ...base, ...overrides });
const plan = (text) => ({ labels: { "office.plan": text } });

test("HP follows reviewed pieces; only an explicit completed request can win", () => {
  assert.equal(TASK_BOSS, SOURCE);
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

test("waiting shields the boss even when another hire is working", () => {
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

test("finisher plays once for an observed request, not when opening or switching spaces", () => {
  const active = board(), done = board({ stage: "done", status: "done" });
  assert.equal(followTask(null, done, 10, true).defeatedAt, null);
  const raid = followTask(null, active, 0, true);
  const win = followTask(raid, done, 10, true);
  assert.equal(win.defeatedAt, 10);
  assert.equal(followTask(win, done, 30, true).defeatedAt, 10);
  assert.equal(followTask(raid, done, 10, false).defeatedAt, null);
  assert.equal(followTask(raid, board({ space: "space-b", stage: "done", status: "done" }), 10, true).defeatedAt, null);
  assert.equal(followTask(raid, null, 10, true), null);
});

const agent = (address, status, since, space = "space-a") => ({ address, space, status, since });
const direct = (prev, at, ...agents) => directEncounter(prev, "space-a", agents, at);

test("status-bar segments and boss share HP, colors, and the finishing cue", () => {
  assert.equal(STATUS, SOURCE);
  const active = presentTaskBoss(board({ term: plan("search:ok;tests") }), null, 10);
  const badge = (snapshot, now) => taskBossStatus(JSON.stringify(snapshot), now);
  assert.equal(badge(active, 10).color, active.badge.color);
  assert.equal(badge(active, 10).finished, false);
  assert.deepEqual(badge(active, 10).widths, [7, 7, 7, 2, 0, 0]);
  const waiting = presentTaskBoss(board({ crew: ["blocked"] }), active, 11);
  assert.equal(badge(waiting, 11).color, waiting.badge.color);
  assert.equal(badge(waiting, 11).label, "Waiting");
  assert.equal(badge(waiting, 11).finished, false);

  const result = board({ stage: "done", status: "done" });
  const done = presentTaskBoss(result, waiting, 20);
  assert.equal(done.finish.burstAt - done.finish.at, BURST_AT);
  assert.equal(done.finish.until - done.finish.at, FINISH_MS);
  assert.equal(badge(done, 21).label, "Final hit");
  assert.equal(badge(done, 21).color, active.badge.color);
  assert.equal(badge(done, 21).finished, true);
  assert.equal(badge(done, done.finish.burstAt).color, done.badge.color);
  assert.equal(badge(done, done.finish.burstAt).label, "Victory");
  assert.equal(badge(done, done.finish.burstAt).finished, true);
  assert.equal(badge(done, done.finish.at + FINISH_MS - 1).finished, true);
  assert.equal(badge(done, done.finish.at + FINISH_MS), null);
  assert.equal(badge(presentTaskBoss(result, done, 25), done.finish.until), null);
  assert.equal(badge(presentTaskBoss(result, null, 20), 21), null);
  assert.equal(followTask(followTask(null, waiting, 10, true), done, 40, true).defeatedAt, done.finish.at);
});

test("direct turns in the active workspace fight together without a lead", () => {
  const one = agent("a", "working", 10), two = agent("b", "working", 15);
  const other = agent("c", "working", 10, "elsewhere");
  const idle = agent("d", "idle", 11);
  assert.equal(direct(null, 11, other, idle), null);
  const start = direct(null, 12, one, other, idle);
  const withSecond = direct(start, 15, one, two);
  assert.equal(start.board.id, withSecond.board.id);
  assert.equal(withSecond.members.size, 2);
  const shielded = direct(withSecond, 17, agent("a", "done", 16), agent("b", "blocked", 17));
  assert.equal(shielded.board.phase, "waiting");
  assert.equal(shielded.board.hp, 55);
  const done = direct(shielded, 18, agent("b", "done", 18));
  assert.equal(done.board.phase, "done");
  assert.equal(done.board.hp, 0);
  assert.equal(direct(done, 19, idle), done);
  assert.notEqual(direct(done, 20, agent("a", "working", 20)).board.id, done.board.id);
});

test("a disappeared agent or an unchanged idle timestamp does not finish a turn", () => {
  const start = direct(null, 10, agent("a", "working", 10));
  assert.equal(direct(start, 11), null);
  assert.equal(direct(start, 11, agent("a", "idle", 10)), null);
  assert.equal(direct(start, 11, agent("a", "idle", 11)).board.phase, "done");
  assert.equal(directEncounter(start, "space-b", [agent("a", "done", 11)], 11), null);
});

test("a blocked agent that finishes idle completes the fight", () => {
  const start = direct(null, 10, agent("a", "working", 10));
  const blocked = direct(start, 11, agent("a", "blocked", 11));
  assert.equal(blocked.board.phase, "waiting");
  const done = direct(blocked, 12, agent("a", "idle", 12));
  assert.equal(done.board.phase, "done");
  assert.equal(done.board.hp, 0);
});

test("a finished member starting another turn keeps its damage", () => {
  const start = direct(null, 10, agent("a", "working", 10), agent("b", "working", 10));
  const first = direct(start, 11, agent("a", "done", 11), agent("b", "working", 10));
  assert.equal(first.board.hp, 55);
  const again = direct(first, 12, agent("a", "working", 12), agent("b", "working", 10));
  assert.equal(again.members.get("a").finished, true);
  assert.equal(again.board.hp, 55);
});

test("a missing member does not block victory once the rest finish", () => {
  const start = direct(null, 10, agent("a", "working", 10), agent("b", "working", 10), agent("c", "working", 10));
  const partial = direct(start, 11, agent("a", "done", 11), agent("b", "working", 10));
  assert.equal(partial.members.get("c").missing, true);
  assert.equal(partial.board.phase, "working");
  assert.equal(partial.board.hp, 55);
  const done = direct(partial, 12, agent("a", "done", 11), agent("b", "done", 12));
  assert.equal(done.board.phase, "done");
  assert.equal(done.board.hp, 0);
  const pair = direct(null, 10, agent("a", "working", 10), agent("b", "working", 10));
  const lost = direct(direct(pair, 11, agent("a", "done", 11), agent("b", "working", 10)), 12, agent("a", "done", 11));
  assert.equal(lost.board.phase, "done");
  assert.equal(lost.board.hp, 0);
});

test("mascots rally through the pane and stop sparring or hopping during battle", () => {
  const open = ["agents", "pane", "panel"], active = board(), x = 288;
  assert.deepEqual(marchFor("agents", open, active, x), { id: active.id, to: "pane" });
  assert.deepEqual(marchFor("pane", open, active, x), { id: active.id, to: "panel" });
  assert.equal(marchFor("pane", ["pane"], active, x), null);
  assert.equal(marchFor("pane", open, { ...active, phase: "done" }, x), null);

  const now = 10_000, rand = () => 0.5;
  const stage = (spot) => Object.assign(M.stage(350, now, rand, M.STRIP_H, ["crab", "dragon"]),
    { spot, patrol: true, panePipe: true, rightPipe: spot === "pane" });
  const panel = stage("panel");
  assert.equal(M.forceVolley(panel, now), true);
  panel.list[0].hop = "rise";
  panel.list[0].lift = 12;
  M.setTaskMarch(panel, marchFor("panel", open, active, x), now, rand);
  assert.equal(panel.encounters.length, 0);
  assert.equal(M.forceVolley(panel, now + 1), false);
  M.tick(panel, now + 1, rand);
  const targets = panel.list.map((m) => m.x);
  assert.ok(targets.every((p) => p > 100 && p < x));
  M.tick(panel, now + 12_000, rand);
  assert.deepEqual(panel.list.map((m) => m.x), targets);
  assert.ok(panel.list.every((m) => !m.lift && !m.hop && !m.walk && m.face === "r"));
  M.setTaskMarch(panel, null, now + 12_001, rand);
  assert.equal(M.forceVolley(panel, now + 12_002), true);

  const pane = stage("pane");
  M.setTaskMarch(pane, marchFor("pane", open, active, x), now, rand);
  M.tick(pane, now + 1, rand);
  const walker = pane.list.find((m) => m.warp);
  assert.equal(walker.warp.toSpot, "panel");
  assert.equal(walker.warp.port, PANE_RIGHT_PORTAL_PORT);
});

test("right panel reserves the strip without moving mascot or portal geometry", () => {
  const root = JSON.parse(readFileSync(new URL("../layouts/office.json", import.meta.url), "utf8"));
  const panel = root.children.find((n) => n.id === "work").children.find((n) => n.id === "work-body")
    .children.find((n) => n.id === "panel");
  panel.hidden = false;
  const viewport = { width: 1600, height: 900 };
  const current = spots(root, viewport);
  assert.equal(panelFooterPadding(root), 0);
  assert.equal(panel.children[1].size.px, stageHeight("panel") + 4);
  panel.children.pop();
  assert.equal(panelFooterPadding(root), stageHeight("panel"));
  assert.deepEqual(spots(root, viewport), current);
});
