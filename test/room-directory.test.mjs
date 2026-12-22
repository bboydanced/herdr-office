import assert from "node:assert/strict";
import test from "node:test";
import { roomDirectory, roomLeftovers } from "../mods/office-spaces/directory.js";

const row = (id, machine = null, tree = false) => ({ w: { id, machine }, tree });

test("interleaved groups reserve the same room numbers when folded and expanded", () => {
  const rows = ["api", "other", "console", "tools", "oauth", "loose"].map(id => row(id));
  const group = { id: "project", spaces: ["oauth", "api", "console", "tools"] };
  for (const folded of [true, false]) {
    const groups = [{ ...group, folded }, { id: "single", spaces: ["other"] }];
    const { numbers, directory, order } = roomDirectory(rows, groups, [null]);
    assert.deepEqual(numbers, { api: "01", console: "02", tools: "03", oauth: "04", other: "05", loose: "06" });
    assert.deepEqual(directory.get(null).map(part => part.range), ["01–04", "05", undefined]);
    assert.deepEqual(order.map(w => w.id), ["api", "console", "tools", "oauth", "other", "loose"]);
    assert.deepEqual(roomDirectory(order.map(w => ({ w })), groups, [null]).order, order);
  }
});

test("machine sections share one sequence and worktrees do not consume room numbers", () => {
  const rows = [row("remote", "server"), row("main"), row("branch", null, true), row("next"), row("child", "server", true)];
  const groups = [{ id: "both", spaces: ["main", "branch", "remote"] }, { id: "trees", spaces: ["child"] }];
  const { numbers, directory, order } = roomDirectory(rows, groups, [null, "empty", "server"]);
  assert.deepEqual(numbers, { main: "01", next: "02", remote: "03" });
  assert.deepEqual(order.map(w => w.id), ["main", "next", "remote", "branch", "child"]);
  assert.deepEqual(directory.get("empty"), []);
  assert.equal(directory.get(null)[0].range, "01");
  assert.equal(directory.get("server")[0].range, "03");
  assert.equal(directory.get("server")[1].range, undefined);
});

test("closed room leftovers cover its labels, outliving children and bound Swarm on its machine", () => {
  const t = (address, extra = {}) => ({ address, state: "live", ...extra });
  const terms = [
    t("t1", { labels: { "herdr.space": "sp1" } }),
    t("t2", { labels: { "office.space": "sp1" } }),
    t("t3", { labels: { "herdr.space": "sp2" } }),
    t("t4", { state: "finished", labels: { "herdr.space": "sp1" } }),
    t("t5", { parent: "t1" }),
    t("t6", { parent: "t1", labels: { "herdr.space": "sp2" } }),
    t("vps/t7", { labels: { "herdr.space": "sp1" } }),
    t("t8", { labels: { "herdr.swarm": "sw1" } }),
    t("t9", { labels: { "herdr.swarm": "sw2" } }),
    t("t10", { parent: "t4" }),
    t("vps/t11", { parent: "vps/t7" }),
  ];
  assert.deepEqual(roomLeftovers({ id: "sp1", machine: null }, terms, ["sw1"]), ["t1", "t2", "t5", "t8", "t10"]);
  assert.deepEqual(roomLeftovers({ id: "vps/sp1", machine: "vps" }, terms, ["sw1"]), ["vps/t7", "vps/t11"]);
});
