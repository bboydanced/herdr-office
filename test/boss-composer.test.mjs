import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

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

function composerUI() {
  function element() {
    const data = { _kids: [] };
    const proxy = new Proxy(data, { get(obj, key) {
      if (key in obj) return obj[key];
      if (key === "child") return child => { obj._kids.push(child); return proxy; };
      if (key === "children") return kids => { obj._kids.push(...kids); return proxy; };
      if (key === "id" || key === "on_click") return v => { obj[key] = v; return proxy; };
      if (key === "when") return (yes, then) => yes ? then(proxy) : proxy;
      return () => proxy;
    }});
    return proxy;
  }
  const nodes = function* (node) {
    yield node;
    if (node && Array.isArray(node._kids)) for (const child of node._kids) yield* nodes(child);
  };
  const Office = vm.runInNewContext(source, {
    View: class {}, STAFF_CAP: 4, appHome: () => "/app",
    v_flex: element, h_flex: element, div: element,
    Textarea: { new: element }, neonFrame: () => [],
    withAlpha: x => x, oneLine: String,
    BOARD: "#17122b",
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
  return { view, render, cx, get draft() { return draft; }, get focused() { return focused; }, get submits() { return submits; } };
}

test("composer separates prompt and action, including at the 280-point minimum", () => {
  const c = composerUI();
  const compact = c.render(280, null);
  assert.ok(compact.some(n => n.id === "boss-request"));
  assert.ok(compact.includes("Ctrl+Enter"));
  assert.ok(compact.includes("Hire Boss"));
  compact.find(n => n.id === "boss-assign").on_click(null, c.cx);
  assert.equal(c.submits, 1);
  assert.ok(c.render(640, "build/boss").includes("Send"));
  c.view.bossBusy = true;
  const busy = c.render(640, "build/boss");
  assert.ok(busy.includes("Sending…"));
  assert.ok(!("on_click" in busy.find(n => n.id === "boss-assign")));
  assert.equal(c.submits, 1);
});

test("Template is optional, focuses without submitting and cannot replace a draft", () => {
  const c = composerUI();
  assert.ok(!c.render(280, null).some(n => n.id === "boss-template"));
  const template = c.render(368, null).find(n => n.id === "boss-template");
  assert.ok(template);
  c.view.bossInput.set_value("Keep this draft");
  template.on_click(null, c.cx); // stale event after the input changed
  assert.equal(c.draft, "Keep this draft");
  c.view.bossInput.set_value("");
  template.on_click(null, c.cx);
  assert.equal(c.draft.trim(), "Goal:\nScope:\nDone when:");
  assert.equal(c.focused, true);
  assert.equal(c.submits, 0);
  assert.ok(!c.render(640, null).some(n => n.id === "boss-template"));
});

test("the untouched template cannot start a Boss", () => {
  const c = composer();
  c.setValue("Goal:\nScope:\nDone when:");
  c.view.assign(c.cx);
  assert.deepEqual(c.calls, []);
  assert.deepEqual(c.jobs, []);
});
