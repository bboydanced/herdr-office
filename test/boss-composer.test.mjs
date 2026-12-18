import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { bossStage, planNotes, planAge, worktreeOf, portraitPath, spaceColor, acceptMessage } from "../mods/office-agents/lib.js";

const source = readFileSync(new URL("../mods/office-agents/main.js", import.meta.url), "utf8")
  .replace(/^import .*;\n/gm, "").replace("export default class Office", "class Office") + "\nOffice";
const hostRoom = { id: "chosen", name: "API", tabs: [], active: false, machine: "build" };
const agent = { key: "codex", name: "Codex", run: ["codex"] };

function composer({ boss = null, blocked = false, prepare, send } = {}) {
  const calls = [], status = [], jobs = [], history = [];
  let value = "";
  const Office = vm.runInNewContext(source, {
    View: class {}, STAFF_CAP: 4, appHome: () => "/app",
    spaces: () => [{ id: "active", active: true }, hostRoom],
    agents: () => boss ? [{ address: boss, status: blocked ? "blocked" : "idle" }] : [],
    panes: () => [], terminals: () => [],
    findBosses: () => ({ [hostRoom.id]: boss }), isBossTab: tab => tab.name === "Boss",
    labelOf: () => "", firstLine: x => String(x ?? "").split("\n")[0],
    oneLine: x => x.replace(/\s+/g, " "), underHc: argv => argv,
    bossBrief: ({ request }) => request, exec() {}, readTextFile() {},
    briefFiles: prepare ?? (async () => ({ playbook: "boss.md", hire: "hire.sh", templates: {} })),
    run: (op, args) => { calls.push([op, args.space, args.task]); },
    hc: async (args) => { calls.push(Array.from(args)); return send && args[0] === "send" ? send() : { code: 0 }; },
  });
  const view = new Office();
  Object.assign(view, {
    bossBusy: false, bossPick: "codex", known: { build: [agent] },
    bossInput: { value: () => value, set_value: s => { value = s; }, focus() {} },
    room: () => hostRoom, bosses: () => ({}), markPlan() {},
    flash: (message) => status.push(message),
    rememberRequest: (id, request) => history.push([id, request]),
  });
  const cx = { notify() {}, spawn: fn => jobs.push(fn(cx)) };
  return { view, calls, status, jobs, history, cx,
    setValue: s => { value = s; }, getValue: () => value };
}

test("Hire uses the explicitly selected space and does not duplicate on a second submit", async () => {
  const c = composer();
  c.setValue("  Add endpoint\nWrite tests  ");
  c.view.assign(c.cx);
  c.view.assign(c.cx);
  assert.equal(c.jobs.length, 1);
  await c.jobs[0];
  assert.deepEqual(c.calls, [["tab.new", "chosen", "Add endpoint\nWrite tests"]]);
  assert.deepEqual(c.history, [["chosen", "Add endpoint\nWrite tests"]]);
  assert.equal(c.getValue(), "");
});

test("failed Hire preparation stays editable and releases the busy state", async () => {
  const c = composer({ prepare: async () => { throw new Error("Couldn't read the playbook"); } });
  c.setValue("Keep my prompt");
  c.view.assign(c.cx);
  await c.jobs[0];
  assert.equal(c.view.bossBusy, false);
  assert.equal(c.getValue(), "Keep my prompt");
  assert.deepEqual(c.calls, []);
  assert.match(c.status.at(-1), /playbook/);
});

test("Send uses the selected lead and preserves new input typed during dispatch", async () => {
  let complete;
  const c = composer({ boss: "build/boss", send: () => new Promise(resolve => { complete = resolve; }) });
  c.setValue("First\nSecond");
  c.view.assign(c.cx);
  c.setValue("My next prompt");
  complete({ code: 0 });
  await c.jobs[0];
  assert.deepEqual(c.calls[0], ["send", "build/boss", "--", "First\nSecond"]);
  assert.equal(c.getValue(), "My next prompt");
  assert.deepEqual(c.history, [["chosen", "First\nSecond"]]);
});

test("blocked Boss and empty drafts never dispatch", () => {
  const c = composer({ boss: "build/boss", blocked: true });
  c.setValue("  ");
  c.view.assign(c.cx);
  c.setValue("Tell my Boss");
  c.view.assign(c.cx);
  assert.deepEqual(c.calls, []);
  assert.deepEqual(c.jobs, []);
  assert.match(c.status.at(-1), /wait/i);
});

function composerUI(bindings = {}) {
  function element() {
    const data = { _kids: [] };
    const proxy = new Proxy(data, { get(obj, key) {
      if (key in obj) return obj[key];
      if (["child", "trigger", "content"].includes(key)) return child => { obj._kids.push(child); return proxy; };
      if (key === "on_mouse_down") return (_, fn) => { obj.press = fn; return proxy; };
      if (key === "children") return kids => { obj._kids.push(...kids); return proxy; };
      if (["id", "on_click", "w", "max_w", "max_h", "accessibility_label", "border_color", "tooltip", "text_size"].includes(key)) return v => { obj[key] = v; return proxy; };
      if (key === "when") return (yes, then) => yes ? then(proxy) : proxy;
      return () => proxy;
    }});
    return proxy;
  }
  const nodes = function* (node) {
    yield node;
    if (node && Array.isArray(node._kids)) for (const child of node._kids) yield* nodes(child);
  };
  const saved = new Map();
  const art = [];
  const Office = vm.runInNewContext(source, {
    View: class {}, STAFF_CAP: 4, appHome: () => "/app",
    props: () => ({ aurora: true }),
    v_flex: element, h_flex: element, div: element, officeIcon: name => ({ icon: name }),
    bossStage, planNotes, planAge, worktreeOf, portraitPath, spaceColor, shared: () => ({}),
    Popover: { new: element }, image: src => Object.assign(element(), { src }),
    card: (id, title, rows) => element().id(id).child(title).children(rows), menuLine: row => row,
    neonColor: x => x, NEON: "#fff",
    Textarea: { new: element }, neonFrame: () => [],
    withAlpha: x => x, oneLine: String,
    BOARD: "#17122b",
    localStorage: { setItem: (key, value) => saved.set(key, value) },
    LOOKS: { developer: true }, deskLabel: d => d.agent?.title, deskTip: () => "",
    deskState: () => ({ status: "idle", text: "Idle" }), shortPath: x => x, mixHex: x => x,
    deskFigure: (id, role, status, w, h) => { art.push({ id, role, w, h }); return element(); },
    ...bindings,
  });
  const view = new Office();
  const t = { accent: "#fab", dim: "#777", muted: "#aaa" };
  view.bk = { button: "#2a2e42" };
  let draft = "", focused = false, submits = 0;
  view.bossInput = {
    value: () => draft, set_value: s => { draft = s; }, focus: () => { focused = true; },
  };
  view.assign = () => { submits++; };
  const render = (width, boss, history = "") => [...nodes(view.bossComposer(t, width, boss, agent, "", history))];
  const cx = { notify() {}, stop_propagation() {} };
  return { view, render, nodes, cx, t, art, saved, get draft() { return draft; }, get focused() { return focused; }, get submits() { return submits; } };
}

test("composer separates prompt and action, including at the 280-point minimum", () => {
  const c = composerUI();
  const lit = [];
  c.view.glass = { field: el => el, primary(el, id) { lit.push(id); return el; } };
  const compact = c.render(280, null);
  assert.ok(compact.some(n => n.id === "boss-request"));
  assert.ok(compact.includes("Ctrl+Enter"));
  assert.ok(compact.includes("Hire Boss"));
  assert.ok(compact.some(n => n.icon === "plus"));
  compact.find(n => n.id === "boss-assign").on_click(null, c.cx);
  assert.equal(c.submits, 1);
  assert.ok(c.render(640, "build/boss").includes("Send"));
  assert.ok(lit.includes("boss-assign"));
  lit.length = 0;
  c.view.bossBusy = true;
  const busy = c.render(640, "build/boss");
  assert.ok(!lit.includes("boss-assign"), "busy Send has no click reflection");
  assert.ok(busy.includes("Sending…"));
  assert.ok(busy.some(n => n.icon === "spinner"));
  assert.ok(!("on_click" in busy.find(n => n.id === "boss-assign")));
  assert.equal(c.submits, 1);
});

test("composer has no template and the last request never replaces a newer draft", () => {
  const c = composerUI();
  for (const width of [280, 368, 640]) {
    assert.ok(!c.render(width, null).some(n => n.id === "boss-template"));
  }
  const restore = c.render(368, null, "Reviewed login tests").find(n => n.id === "boss-request-again");
  assert.ok(restore);
  c.view.bossInput.set_value("Keep this draft");
  restore.on_click(null, c.cx);
  assert.equal(c.draft, "Keep this draft");
  c.view.bossInput.set_value("");
  restore.on_click(null, c.cx);
  assert.equal(c.draft, "Reviewed login tests");
  assert.equal(c.focused, true);
  assert.equal(c.submits, 0);
});

test("Boss hires use smaller art without shrinking the label or hit target", () => {
  const c = composerUI();
  const bossTab = { id: "boss-tab", name: "Renamed lead" };
  const otherTab = { id: "work", name: "Work" };
  c.view.wide = true;
  c.view.z = { deskW: 84, deskH: 70, slot: 92, label: 15, text: 11 };
  c.view.bossAddrs = new Set(["boss"]);
  c.view.teamNow = { staff: new Map([
    ["hire", { boss: "boss", tab: bossTab }],
    ["worker", { boss: "swarm", tab: bossTab }],
  ]) };
  const picks = [];
  c.view.pick = address => picks.push(address);
  const desk = (address, tab) => c.view.desk({ space: { id: "office" } }, { tab },
    { agent: { address, title: "Agent task" } }, new Map([[address, "developer"]]), c.t);
  const compact = desk("hire", bossTab);
  const standard = desk("worker", bossTab);
  desk("hire", otherTab);
  desk("boss", bossTab);
  assert.deepEqual(c.art.map(({ w, h }) => [w, h]), [[72, 60], [84, 70], [84, 70], [84, 70]]);
  assert.equal(compact.w, standard.w);
  for (const card of [compact, standard]) {
    assert.ok([...c.nodes(card)].includes("Agent task"));
    assert.ok([...c.nodes(card)].some(n => n?.text_size === 11));
  }
  compact.on_click({ click_count: 1 }, c.cx);
  assert.deepEqual(picks, ["hire"]);
});

test("floor filters keep counts, the selected highlight and the persisted choice", () => {
  const c = composerUI();
  c.view.filter = "all";
  const filters = (width = 640) => [...c.nodes(c.view.floorFilters({ working: 2, blocked: 123, done: 4 }, 129, c.t, width))];
  const find = key => filters().find(node => node?.id === `filter-${key}`);
  assert.deepEqual(filters().filter(node => typeof node?.id === "string" && node.id.startsWith("filter-")).map(node => node.id),
    ["filter-all", "filter-working", "filter-blocked", "filter-done"]);
  assert.ok([...c.nodes(find("blocked"))].includes("99+"));
  assert.equal(find("blocked").tooltip, "Needs You: 123");
  assert.equal(find("all").border_color, c.t.accent);
  find("blocked").on_click(null, c.cx);
  assert.equal(c.saved.get("office.filter"), "blocked");
  assert.equal(find("blocked").border_color, c.t.accent);
  assert.equal(find("all").border_color, "#00000000");
  const narrow = filters(280);
  assert.ok(narrow.includes("Working"));
  assert.ok(narrow.includes("Done"));
  assert.ok(narrow.includes("99+"));
  assert.ok(!narrow.includes("2"));
  assert.equal(narrow.find(n => n?.id === "filter-working").tooltip, "Working: 2");
});

test("Boss card keeps Space, Lead, Stop, fold and four stages reachable at narrow and wide widths", () => {
  const c = composerUI();
  const room = { ...hostRoom, name: "A long space name with a branch and another label" };
  const team = { bosses: new Map([["boss", { staff: ["dev"] }]]), say: new Map(), names: new Map(),
    tasks: new Map(), plans: new Map([["boss", "login;tests;docs;release"]]) };
  const list = [{ address: "boss", status: "working" }, { address: "dev", status: "working" }];
  const stopped = [];
  let hired = false;
  Object.assign(c.view, { known: { build: [agent] }, requests: {}, boards: {}, trackKudos: () => false,
    teamNow: team, listNow: list, bosses: () => hired ? { chosen: "boss" } : {},
    stop: addresses => stopped.push(...addresses), stopping: true });
  const render = width => [...c.nodes(c.view.bossBand(c.t, [room], list, team, width, c.cx))];
  const find = (nodes, id) => nodes.find(n => n?.id === id);
  for (const width of [280, 359, 360, 379, 380, 519, 520, 559, 560, 900]) {
    hired = false;
    const hire = render(width);
    const insideHeader = (nodes, id) => Boolean(find([...c.nodes(find(nodes, "boss-header"))], id));
    assert.equal(insideHeader(hire, "pick-agent"), width >= 520);
    assert.ok(hire.includes("Hire Boss"));
    assert.ok(find(hire, "pick-room").max_w >= 96);
    assert.equal(find(hire, "boss-fold").accessibility_label, "Fold the boss away");
    assert.ok(hire.some(n => n?.src?.endsWith?.("/manager.png")));
    hired = true;
    const active = render(width);
    assert.ok(!find(active, "pick-agent"));
    assert.ok(active.includes("Send"));
    assert.ok(find(active, "pick-room").max_w >= 96);
    assert.equal(insideHeader(active, "boss-stop"), width >= 380);
    assert.equal(active.filter(n => n?.id === "boss-stop").length, 1);
    assert.ok(active.includes("Stopping…"));
    assert.equal(find(active, "plan-notes-boss").max_h, 94);
    for (let i = 0; i < 4; i++) {
      const step = find(active, `flow-band-${i}`);
      assert.ok(step.tooltip && [...c.nodes(step)].some(n => typeof n?.icon === "string"));
      assert.ok(find(active, `wb-${i}`).w >= 144);
    }
  }
  c.view.bandFolded = true;
  const folded = render(280);
  assert.equal(find(folded, "boss-fold").accessibility_label, "Show the boss");
  assert.match(find(folded, "boss").accessibility_label, /boss.*details/i);
  assert.equal(find(folded, "boss-stop").accessibility_label, "Stop the boss and 1 hire");
  find(folded, "boss-stop").on_click(null, c.cx);
  assert.deepEqual(stopped, ["boss", "dev"]);
});

test("plan card: a desk selects its agent, worktree Accept still needs explicit Merge", () => {
  const c = composerUI();
  const cwd = "/src/.worktrees/ui";
  const team = { bosses: new Map([["boss", { staff: ["dev"] }]]), names: new Map([["dev", "developer-ui"]]),
    tasks: new Map(), plans: new Map([["boss", "ui"]]), cwds: new Map([["dev", cwd]]) };
  const actions = [];
  Object.assign(c.view, { boards: {}, pick: address => actions.push(address), accept: () => actions.push("merge"),
    diffs: new Map([["dev", { cwd, branch: "office/ui", add: 5, del: 2, dirty: 0, files: 1 }]]) });
  const get = id => [...c.nodes(c.view.board(c.t, "boss", hostRoom, [{ address: "dev", status: "done" }], team))]
    .find(n => n?.id === id);
  get("wb-0").on_click(null, c.cx);
  get("wb-0-accept").press(null, c.cx);
  assert.ok([...c.nodes(get("wb-0-yes"))].includes("Merge"));
  get("wb-0-no").press(null, c.cx);
  assert.deepEqual(actions, ["dev"]);
  get("wb-0-accept").press(null, c.cx);
  get("wb-0-yes").press(null, c.cx);
  assert.deepEqual(actions, ["dev", "merge"]);
});

test("Merge confirmation expires on another room, Boss, branch, or dirty diff and can only send once", async () => {
  const sent = [], jobs = [];
  const c = composerUI({ acceptMessage, hc: async args => { sent.push(Array.from(args)); return { code: 0 }; } });
  c.cx.spawn = fn => jobs.push(fn(c.cx));
  c.view.flash = () => {};
  const cwd = "/src/.worktrees/ui";
  const diff = (branch, dirty = 0) => ({ cwd, branch, add: 5, del: 2, dirty, files: 1 });
  const team = { bosses: new Map([["boss-a", { staff: ["dev"] }], ["boss-b", { staff: ["dev"] }]]),
    names: new Map([["dev", "developer-ui"]]), tasks: new Map(), plans: new Map([["boss-a", "ui"], ["boss-b", "ui"]]),
    cwds: new Map([["dev", cwd]]) };
  Object.assign(c.view, { boards: {}, diffs: new Map([["dev", diff("office/ui")]]) });
  const list = [{ address: "dev", status: "done" }];
  const button = (id, boss = "boss-a", room = hostRoom) =>
    [...c.nodes(c.view.board(c.t, boss, room, list, team))].find(n => n?.id === `wb-0-${id}`);
  const press = node => node.press(null, c.cx);
  press(button("accept"));
  const oldBranch = button("yes");
  c.view.diffs.set("dev", diff("office/other"));
  assert.equal(button("yes"), undefined);
  press(oldBranch);

  press(button("accept"));
  const oldRoom = button("yes");
  const nextRoom = { ...hostRoom, id: "other-room" };
  assert.equal(button("yes", "boss-a", nextRoom), undefined);
  press(oldRoom);

  press(button("accept"));
  const oldBoss = button("yes");
  assert.equal(button("yes", "boss-b"), undefined);
  press(button("accept", "boss-b"));
  const newBoss = button("yes", "boss-b");
  press(oldBoss); // must not consume the new Boss's pending approval
  c.view.diffs.set("dev", diff("office/other", 1));
  press(newBoss); // reject even when the board has not rerendered yet
  assert.equal(sent.length, 0);

  c.view.diffs.set("dev", diff("office/other"));
  press(button("accept", "boss-b"));
  const valid = button("yes", "boss-b");
  press(valid);
  press(valid);
  await Promise.all(jobs);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].slice(0, 3), ["send", "boss-b", "--"]);
  assert.match(sent[0][3], /office\/other/);
});

test("composer template chips and 5-item history picker prefill and focus bossInput", () => {
  const c = composerUI();
  c.view.requests = {};
  for (const req of ["req 1", "req 2", "req 3", "req 4", "req 5", "req 2", "req 6"]) {
    c.view.rememberRequest("chosen", req);
  }
  assert.deepEqual(structuredClone(c.view.requests.chosen), ["req 6", "req 2", "req 5", "req 4", "req 3"]);
  assert.deepEqual(JSON.parse(c.saved.get("office.requests")).chosen, ["req 6", "req 2", "req 5", "req 4", "req 3"]);

  const tree = [...c.nodes(c.view.bossComposer(c.t, 480, null, agent, "", c.view.requests.chosen))];
  for (const id of ["boss-tpl-bugfix", "boss-tpl-feature", "boss-tpl-refactor", "boss-tpl-tests"]) {
    assert.ok(tree.some(n => n?.id === id), `missing ${id}`);
  }
  tree.find(n => n?.id === "boss-tpl-bugfix").on_click(null, c.cx);
  assert.match(c.draft, /bug/i);
  assert.equal(c.focused, true);

  assert.ok(tree.some(n => n?.id === "pick-history"));
  const historyPick = tree.find(n => n?.id === "pick-history-2");
  assert.ok(historyPick);
  historyPick.on_click(null, c.cx);
  assert.equal(c.draft, "req 5");
});

test("Boss band shows 1-click Review changes when done and hands off to Files Review", () => {
  const sharedWrites = [], runs = [];
  const c = composerUI({
    setShared: (k, v) => sharedWrites.push([k, v]),
    run: (op, args) => runs.push([op, args]),
  });
  const team = { bosses: new Map([["boss", { staff: [] }]]), say: new Map(), names: new Map(),
    tasks: new Map(), plans: new Map(), stages: new Map([["boss", "done"]]) };
  const list = [{ address: "boss", status: "done" }];
  Object.assign(c.view, { known: { build: [agent] }, requests: {}, boards: {}, trackKudos: () => false,
    teamNow: team, listNow: list, bosses: () => ({ chosen: "boss" }) });

  const doneNodes = [...c.nodes(c.view.bossBand(c.t, [hostRoom], list, team, 480, c.cx))];
  const btn = doneNodes.find(n => n?.id === "boss-review-changes");
  assert.ok(btn);
  btn.on_click(null, c.cx);
  assert.equal(sharedWrites.length, 1);
  assert.equal(sharedWrites[0][0], "office.filesTab");
  assert.equal(sharedWrites[0][1].tab, "review");
  assert.equal(typeof sharedWrites[0][1].at, "number");
  assert.deepEqual(structuredClone(runs), [
    ["layout.select", { stack: "panel-body", child: "files" }],
    ["layout.show", { id: "panel" }],
  ]);

  team.stages.set("boss", "hire");
  list[0].status = "working";
  const workingNodes = [...c.nodes(c.view.bossBand(c.t, [hostRoom], list, team, 480, c.cx))];
  assert.equal(workingNodes.find(n => n?.id === "boss-review-changes"), undefined);
});

test("sidebar Needs you cycles blocked agents and filter bar filters rows with persistence", () => {
  const runs = [];
  const c = composerUI({
    run: (op, args) => runs.push([op, args]),
    tally: list => ({
      working: list.filter(a => a.status === "working").length,
      blocked: list.filter(a => a.status === "blocked").length,
      done: list.filter(a => a.status === "done").length,
    }),
    deskState: a => ({ status: a.status, text: a.status }),
  });
  c.view.wall = () => ({ _kids: [] });
  c.view.fx = { at: () => [], preload: () => [] };
  c.view.reflect = () => el => el;
  c.view.sidebarFilter = "all";
  c.view.time = "12:00";

  const s1 = { id: "s1", name: "App", active: true };
  const s2 = { id: "s2", name: "Docs", active: false };
  const a1 = { address: "t1", status: "blocked", title: "Alpha" };
  const a2 = { address: "t2", status: "working", title: "Beta" };
  const a3 = { address: "t3", status: "blocked", title: "Gamma" };
  const deck = [
    { rows: [{ space: s1, staff: [{ agent: a1, tab: { id: "tb1", name: "Main" }, pane: { pane: "p1" } }] }] },
    { rows: [{ space: s2, staff: [
      { agent: a2, tab: { id: "tb2", name: "Work" }, pane: { pane: "p2" } },
      { agent: a3, tab: { id: "tb3", name: "Fix" }, pane: { pane: "p3" } },
    ] }] },
  ];
  const all = [a1, a2, a3];
  const renderList = () => [...c.nodes(c.view.list(deck, new Map(), all, c.t, c.cx))];

  const initial = renderList();
  const needs = initial.find(n => n?.id === "sidebar-needs-you");
  assert.ok(needs);
  needs.on_click(null, c.cx);
  needs.on_click(null, c.cx);
  assert.deepEqual(structuredClone(runs), [
    ["agent.focus", { terminal: "t1" }],
    ["agent.focus", { terminal: "t3" }],
  ]);

  initial.find(n => n?.id === "sidebar-filter-working").on_click(null, c.cx);
  assert.equal(c.saved.get("office.sidebarFilter"), "working");
  const workingRows = renderList().filter(n => typeof n?.id === "string" && n.id.startsWith("agent-")).map(n => n.id);
  assert.deepEqual(workingRows, ["agent-t2"]);

  renderList().find(n => n?.id === "sidebar-filter-space").on_click(null, c.cx);
  assert.equal(c.saved.get("office.sidebarFilter"), "space");
  const spaceRows = renderList().filter(n => typeof n?.id === "string" && n.id.startsWith("agent-")).map(n => n.id);
  assert.deepEqual(spaceRows, ["agent-t1"]);
});
