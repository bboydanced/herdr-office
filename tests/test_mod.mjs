import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { parsePrompt, screenLines } from "../mods/office-agents/prompts.js";

const sourcePath = fileURLToPath(new URL("../mods/office-swarm/main.js", import.meta.url));
const source = readFileSync(sourcePath, "utf8");
const transformed =
  source
    .replace(/^import[\s\S]*?from\s+["'][^"']+["'];\n/gm, "")
    .replace("export default class SwarmPanel", "class SwarmPanel") + "\n({ SwarmPanel, memberAvatarPath, memberBeePath });";

let elements = [];
let paintedPaths = [];

function element(tag = "div") {
  const state = { tag, children: [], id: null };
  const proxy = new Proxy(state, {
    get(target, prop) {
      if (prop === "when") return (cond, fn) => (cond ? fn(proxy) || proxy : proxy);
      if (prop === "child") return child => { if (child != null) target.children.push(child); return proxy; };
      if (prop === "children") return list => { if (Array.isArray(list)) target.children.push(...list.filter(x => x != null)); return proxy; };
      if (prop === "id") return id => { target.id = id; return proxy; };
      if (prop === "range_style") return fn => { fn(element("range")); return proxy; };
      if (prop === "on_click") return fn => { target.click = fn; return proxy; };
      if (prop === "on_mouse_move") return fn => { target.move = fn; return proxy; };
      if (prop === "nodes") return target.children;
      if (prop === "tooltip" || prop === "accessibility_label" || prop === "role") {
        return value => { target[prop] = value; return proxy; };
      }
      return () => proxy;
    },
  });
  elements.push(state);
  return proxy;
}

function makePathBuilder(kind, strokeWidth = 0) {
  const ops = [];
  const builder = {
    move_to(x, y) { ops.push(["move_to", x, y]); return builder; },
    line_to(x, y) { ops.push(["line_to", x, y]); return builder; },
    curve_to(tx, ty, cx, cy) { ops.push(["curve_to", tx, ty, cx, cy]); return builder; },
    cubic_bezier_to(...args) { ops.push(["cubic", ...args]); return builder; },
    arc_to(...args) { ops.push(["arc", ...args]); return builder; },
    add_polygon(pts, closed = true) { ops.push(["polygon", pts.length, closed]); return builder; },
    close() { ops.push(["close"]); return builder; },
    dash_array(vals) { ops.push(["dash", vals]); return builder; },
    build() { return { kind, strokeWidth, ops }; },
  };
  return builder;
}

function makeInputState(opts = {}) {
  let val = opts.value ?? "";
  const handlers = {};
  return {
    value: () => val,
    set_value: next => { val = String(next ?? ""); },
    on: (ev, cb) => { handlers[ev] = cb; return true; },
    focus() {},
    blur() {},
    release: () => true,
  };
}

function makeSliderState(opts = {}) {
  let val = opts.value ?? opts.min ?? 0;
  const handlers = {};
  return {
    value: () => val,
    set_value: next => { val = next; },
    min_value: () => opts.min ?? 0,
    max_value: () => opts.max ?? 100,
    step_value: () => opts.step ?? 1,
    on: (ev, cb) => { handlers[ev] = cb; return true; },
    release: () => true,
  };
}

let inCheck = true;
const executions = [];
let mockTerminals = [];
let mockPanes = [];
let mockLiveAgents = [{ address: "t10", space: "sp-1", app: "claude-code", status: "idle", focused: true, program: { name: "Claude Code", icon: "icons/claude.svg" } }];
let activeSpace = { id: "sp-1", active: true, folder: "/repo", tabs: [{ id: "tb-1", active: true }] };
let mockResponse = {
  code: 0,
  stdout: JSON.stringify({ ok: true, data: { swarms: [], active: null, installed_agents: [] } }),
  stderr: "",
};

const rootLayout = {
  id: "root",
  children: [{ id: "panel", hidden: true, children: [{ id: "panel-body", active: "files", children: [{ id: "office-swarm" }] }] }],
};

const fakeWindow = {
  paint_path(path, color) {
    paintedPaths.push({ path, color });
    return element("path");
  },
};

const storage = new Map();
const sandbox = {
  localStorage: {
    getItem: k => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k),
  },
  View: class {},
  div: () => element("div"),
  svg: path => {
    const icon = element("svg");
    icon.path = path;
    return icon;
  },
  image: path => {
    assert(!path.startsWith("mods/office-agents/art/"), "Swarm uses bee sprites, never Office portraits");
    const el = element("image"); el.path = path; return el;
  },
  PathBuilder: {
    fill: () => makePathBuilder("fill"),
    stroke: w => makePathBuilder("stroke", w),
  },
  h_flex: () => element("h_flex"),
  v_flex: () => element("v_flex"),
  InputState: { new: makeInputState },
  Input: { new: () => element("Input") },
  TextareaState: { new: makeInputState },
  Textarea: { new: () => element("Textarea") },
  TextView: { markdown: () => element("TextView"), html: () => element("TextView") },
  ScrollHandle: { new: () => ({ scroll_to_item() {} }) },
  SliderState: { new: makeSliderState },
  Slider: { new: () => element("Slider") },
  SliderTrack: { new: () => element("SliderTrack") },
  SliderIndicator: { new: () => element("SliderIndicator") },
  SliderThumb: { new: () => element("SliderThumb") },
  // neon.js (a verbatim copy of office-agents') and the Office's shared faces
  BOARD: "#17122b",
  neonColor: color => color,
  neonFrame: () => [],
  neonSign: () => element("neon"),
  checking: () => inCheck,
  spaces: () => [activeSpace],
  liveAgents: () => mockLiveAgents,
  panes: () => mockPanes,
  terminals: () => mockTerminals,
  theme: () => new Proxy({}, { get: (_t, prop) => (prop === "background" || prop === "surface" ? "#0e1013" : "#223344") }),
  settings: () => ({ zoom: 1 }),
  exec: async (command, args, options) => {
    executions.push({ command, args, options });
    return mockResponse;
  },
  home: () => "/Users/test",
  appHome: () => "/Users/test/.config/herdr-app",
  run() {},
  layout: () => rootLayout,
  herdrWindow: () => ({ visible: true }),
  props: () => ({}),
  closeOverlay() {},
  nextCommand: () => new Promise(() => {}),
  watchFolder: () => Object.assign(new Promise(() => {}), { cancel() {} }),
  window: fakeWindow,
};
sandbox.globalThis = sandbox;
Object.assign(sandbox, { parsePrompt, screenLines });
const glassSource = readFileSync(new URL("../mods/office-agents/glass.js", import.meta.url), "utf8");
sandbox.layoutOptions = () => ({ office_style: "glass" });
Object.assign(sandbox, vm.runInNewContext(glassSource.replace(/^import .*;$/gm, "").replaceAll("export function", "function") + "\n({ panelGlass, watchFields })", sandbox));
const iconsSource = readFileSync(new URL("../mods/office-swarm/icons.js", import.meta.url), "utf8");
sandbox.officeIcon = vm.runInNewContext(iconsSource.replace(/^import .*;$/gm, "").replace("export function", "function") + "\nofficeIcon", sandbox);
const approvalSource = readFileSync(new URL("../mods/office-swarm/approval.js", import.meta.url), "utf8");
sandbox.Approval = vm.runInNewContext(approvalSource.replace(/^import .*;$/gm, "").replace("export class Approval", "class Approval") + "\nApproval", sandbox);

const { SwarmPanel, memberAvatarPath, memberBeePath } = vm.runInNewContext(transformed, sandbox, { filename: sourcePath });

for (const role of ["verifier", "monitor"]) {
  const member = { name: role, role, lifecycle: "active" };
  for (const [pick, kind] of [[memberBeePath, "bee"], [memberAvatarPath, "avatar"]]) {
    const path = pick(member);
    assert.equal(path, `mods/office-swarm/${kind}-worker-${role}.svg`, `${role} uses its pixel badge`);
    assert.match(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), /shape-rendering="crispEdges"/);
    assert.equal(pick(member, true), `mods/office-swarm/${kind}-worker-muted.svg`, "muted art falls back without a badge");
    assert.equal(pick({ name: "coordinator", role: "coordinator" }), `mods/office-swarm/${kind}-queen.svg`);
    assert.match(pick({ name: "test-worker", role: "worker" }), /worker-(amber|blue|emerald|violet)\.svg$/);
  }
}

// 1. Check mode MUST produce zero exec calls, zero timers, zero background spawns
const checkCx = {
  focus_handle: () => ({ focus() {} }),
  notify() {},
  spawn() { throw new Error("check mode must not spawn background tasks"); },
  timer: {
    every() { throw new Error("check mode must not start polling timers"); },
    after() {},
  },
};

const view = new SwarmPanel();
view.init({}, checkCx);
assert.equal(executions.length, 0, "herdr-app check must have zero side effects");
elements = [];
assert.doesNotThrow(() => view.render());
assert(elements.some(e => e.id === "empty-create-swarm"), "empty state CTA rendered");

// 2. Render active heterogeneous swarm across Overview, Board, Members, Graph (Hive + Mentions + Replay) & Drawers
mockTerminals = [
  { address: "t10", state: "live", status: "idle", program: { name: "Claude Code", icon: "icons/claude.svg", tint: false } },
  { address: "t11", state: "live", status: "working", program: { name: "Pi", icon: "icons/pi.svg", tint: true } },
  { address: "t12", state: "live", status: "blocked", program: { name: "Antigravity", icon: "icons/antigravity.svg", tint: false } },
];
const nowSec = Math.floor(Date.now() / 1000);
view.detail = {
  swarm: {
    swarm_id: "sw-demo1234",
    space_id: "sp-1",
    title: "ChemGrid Enterprise Refactor",
    goal: "Implement heterogeneous architecture.\nRun E2E scenarios, package deliverables, and pass verification gate.",
    root_cwd: "/repo",
    status: "active",
    post_count: 2,
  },
  members: [
    { name: "coordinator", role: "coordinator", agent_key: "claude", agent_label: "Claude Code", terminal_address: "t10", workspace_mode: "inherit", lifecycle: "active", state: "waiting", last_post_seq: 1, last_summary: "Assigned slices", unread_mentions: 0 },
    { name: "api-worker", role: "worker", agent_key: "pi", agent_label: "Pi", terminal_address: "t11", workspace_mode: "worktree", branch: "swarm/demo/api-worker", thread_id: "e2e-slice", lifecycle: "active", state: "working", last_post_seq: 2, last_summary: "Updating routes", unread_mentions: 0 },
    { name: "verifier", role: "verifier", agent_key: "antigravity", agent_label: "Antigravity", terminal_address: "t12", workspace_mode: "inherit", thread_id: "verify-gate", lifecycle: "active", state: "waiting", last_post_seq: 0, last_summary: "Reviewing", unread_mentions: 1 },
  ],
  posts: [
    { seq: 1, sender: "coordinator", kind: "brief", recipients: ["api-worker"], expanded_recipients: ["api-worker"], body: "@api-worker Build routes with `make test`", created_at: nowSec - 90 },
    { seq: 2, sender: "api-worker", kind: "post", recipients: ["verifier"], expanded_recipients: ["verifier"], body: "@verifier Ready for #1 test run", created_at: nowSec - 15 },
  ],
  edges: [{ from: "coordinator", to: "api-worker", count: 1, last_seq: 1 }, { from: "api-worker", to: "verifier", count: 1, last_seq: 2 }],
  threads: [
    { id: "e2e-slice", title: "E2E scenarios & API", description: "Build routes and E2E verification", members: ["api-worker"], tasks: [{ id: "t1", thread_id: "e2e-slice", title: "Routes", member: "api-worker", status: "done", completed_seq: 2 }], done_count: 1, total_count: 1, status: "done" },
    { id: "verify-gate", title: "Final release verification gate", description: "Run make test and verify", members: ["verifier"], tasks: [{ id: "t2", thread_id: "verify-gate", title: "Gate", member: "verifier", status: "in_progress", completed_seq: 0 }], done_count: 0, total_count: 1, status: "active" },
  ],
  tasks: [
    { id: "t1", thread_id: "e2e-slice", title: "Routes", member: "api-worker", status: "done", completed_seq: 2 },
    { id: "t2", thread_id: "verify-gate", title: "Gate", member: "verifier", status: "in_progress", completed_seq: 0 },
  ],
  task_summary: { done: 1, total: 2 },
  docs: {
    dir: "/repo/.office-swarm",
    context_md: "# Shared Context\nAPI contracts here.",
    decisions_md: "# Decisions\n- Use JWT",
    index_md: "# Index",
    handoffs: [{ member: "api-worker", filename: "handoffs/api-worker.md", content: "# Handoff @api-worker\nRoutes done." }],
  },
};

// Overview tab (default)
elements = [];
assert.doesNotThrow(() => view.render());
assert(elements.some(e => e.id === "overview-goal-card"), "Overview GOAL card rendered");
assert(elements.some(e => e.id === "overview-tasks-toggle"), "Overview tasks accordion rendered");
assert(elements.some(e => e.id === "overview-thread-e2e-slice"), "Overview thread card rendered");
assert(elements.some(e => e.id === "team-card-coordinator"), "Overview Coordinator Queen Bee card rendered");
assert(elements.some(e => e.id === "jump-blocked-verifier"), "live blocked status triggers approval banner");

// Exercise the shared Boss/Swarm card with a fake terminal, never a real hc.
const sent = [];
let screen = "Allow changes?\n❯ 1. Yes\n  2. No";
sandbox.hc = async args => {
  if (args[0] === "read") return { code: 0, stdout: JSON.stringify({ text: screen }) };
  sent.push([...args]);
  return { code: 0 };
};
const pending = [];
const askCx = { notify() {}, spawn(fn) { pending.push(fn); }, timer: { after() {} } };
async function flushAsk() {
  while (pending.length) await pending.shift()(askCx);
  elements = [];
  view.render();
}
view.approval.poll(askCx);
await flushAsk();
const yes = elements.find(e => e.id === "ask-key-1");
const ask = id => elements.find(e => e.id === `ask-${id}`);
assert(ask("keys") && ask("reply") && !ask("agents") && !ask("choices"));
assert.equal(yes.accessibility_label, "1. Yes");
assert.equal(ask("key-up").role, "button");
assert.equal(ask("key-up").accessibility_label, "Move selection up");
assert(elements.find(e => e.id === "ask-number-1").children.includes("1"));
assert(elements.find(e => e.id === "ask-label-1").children.includes("Yes"));
assert(elements.some(e => e.id === "ask-marker-1"));
assert(!ask("marker-2"), "only the selected option has a chevron");
assert(elements.some(e => e.path === "mods/office-agents/icons/prompt.svg"));
assert(elements.some(e => e.path === "mods/office-swarm/send.svg"));
assert(elements.some(e => e.path === "mods/office-agents/icons/members.svg"));
assert(!elements.some(e => e.path?.includes("undefined")));
yes.click(null, askCx);
yes.click(null, askCx);
await flushAsk();
assert.deepEqual(sent, [["keys", "t12", "1"]], "double click only sends one key");
screen = "Enter a title:";
view.approval.poll(askCx);
await flushAsk();
view.approval.input.set_value("--title with spaces");
elements.find(e => e.id === "ask-send").click(null, askCx);
await flushAsk();
assert.deepEqual(sent[1], ["send", "t12", "--force", "--", "--title with spaces"]);
screen = "Continue? [y/n]";
view.approval.poll(askCx);
await flushAsk();
elements.find(e => e.id === "ask-key-y").click(null, askCx);
screen = "A different question? [y/n]";
await flushAsk();
assert.equal(sent.length, 2, "a changed prompt cannot receive the old reply");
assert(ask("status") && !ask("tools") && !ask("reply"), "changed prompt shows its warning without stale actions");
mockTerminals[1].status = "blocked";
view.approval.poll(askCx);
await flushAsk();
assert.equal(view.approval.current.address, "t12", "new waiters don't change the selected agent");
view.approval.input.set_value("draft for t12");
const staleButton = elements.find(e => e.id === "ask-send");
assert(ask("agents") && ask("choices") && ask("keys"), "switcher, Y/N and navigation wrap as separate groups");
screen = "Choose an option\n→ First\n  Second";
elements.find(e => e.id === "ask-next").click(null, askCx);
await flushAsk();
assert.equal(view.approval.input.value(), "");
staleButton.click(null, askCx);
elements.find(e => e.id === "ask-key-down").click(null, askCx);
await flushAsk();
assert.deepEqual(sent[2], ["keys", "t11", "down"]);
screen = "Choose an option\n  First\n→ Second";
view.approval.poll(askCx);
await flushAsk();
elements.find(e => e.id === "ask-key-enter").click(null, askCx);
mockTerminals[1].status = "working";
await flushAsk();
assert.equal(sent.length, 3, "no reply to a terminal that resumed work");
assert(ask("status") && !ask("keys") && !ask("choices") && !ask("reply"));

// Exercise the embedded glass panel as well as the standalone view above.
const standaloneProps = sandbox.props;
sandbox.props = () => ({ aurora: true });
// Board tab + search filtering
view.tab = "board";
elements = [];
assert.doesNotThrow(() => view.render());
assert(elements.some(e => e.id === "post-1") && elements.some(e => e.id === "post-2"), "Board posts rendered");
assert.equal(typeof elements.find(e => e.id === "tab-btn-board").move, "function");
view.searchQuery = "make test";
elements = [];
assert.doesNotThrow(() => view.render());
assert(elements.some(e => e.id === "post-1") && !elements.some(e => e.id === "post-2"), "Board live search filters posts");
view.searchQuery = "";

// Members tab
view.tab = "members";
elements = [];
assert.doesNotThrow(() => view.render());
assert(elements.some(e => e.id === "mem-card-api-worker"), "Members card rendered");

// Graph tab: Hive honeycomb mode (renders hex polygons + arrows via window.paint_path)
view.tab = "graph";
view.graphMode = "hive";
view.width = 760;
elements = [];
paintedPaths = [];
assert.doesNotThrow(() => view.render());
assert(elements.some(e => e.id === "hive-canvas"), "Hive canvas rendered");
assert(elements.some(e => e.id === "hive-hex-coordinator"), "Coordinator Queen Bee hex rendered");
assert(elements.some(e => e.id === "hive-hex-e2e-slice"), "Thread hex rendered");
assert(paintedPaths.length >= 6, `Hive vector hexagons painted via PathBuilder (got ${paintedPaths.length})`);

// The Hive and member tiles render the unmodified role sprites.
const painted = () => elements.filter(e => e.tag === "image").map(e => e.path);
assert(painted().includes("mods/office-swarm/bee-queen.svg"), "Hive keeps the coordinator sprite");
assert(painted().includes("mods/office-swarm/bee-worker-verifier.svg"), "Hive keeps the verifier badge");
view.tab = "members";
elements = [];
assert.doesNotThrow(() => view.render());
assert(painted().includes("mods/office-swarm/avatar-queen.svg"), "member tiles keep the queen art");
assert(painted().includes("mods/office-swarm/avatar-worker-verifier.svg"), "member tiles keep the verifier badge");
view.tab = "graph";

// Graph tab: Mentions mode + Replay scrubbing (#1 hides future edge #2)
view.graphMode = "mentions";
view.replaySeq = 1;
elements = [];
paintedPaths = [];
assert.doesNotThrow(() => view.render());
assert(elements.some(e => e.id === "mentions-canvas"), "Mentions canvas rendered");
assert(elements.some(e => e.id === "edge-coordinator-api-worker"), "Replay #1 shows edge 1");
assert(!elements.some(e => e.id === "edge-api-worker-verifier"), "Replay #1 hides future edge 2");
assert(paintedPaths.length >= 2, "Mentions vector edge + arrowhead painted");

// Drawers: new-swarm, add-member, steer, switch, diff, docs
for (const dr of ["new-swarm", "add-member", "steer", "switch", "diff", "docs"]) {
  view.drawer = dr;
  view.switchTarget = "api-worker";
  view.diffSnapshot = { name: "api-worker", cwd: "/wt", branch: "swarm/demo/api-worker", status: "M src/a.ts", diff: "+ok" };
  elements = [];
  assert.doesNotThrow(() => view.render(), `drawer ${dr} must render cleanly`);
  assert(elements.some(e => e.id === `drawer-${dr}`), `drawer-${dr} rendered`);
}
sandbox.props = standaloneProps;
view.drawer = null;
view.replaySeq = null;
view.tab = "overview";

// Use the full render path under zoom, rather than just invoking the card helpers.
{
  const ui = new SwarmPanel();
  ui.init({}, checkCx);
  ui.detail = structuredClone(view.detail);
  ui.detail.swarm.post_count = 143;
  ui.hoveredMember = "api-worker";
  const refreshUI = () => {
    elements = [];
    ui.render();
    assert(!elements.some(e => e.path?.includes("undefined")), "every shared icon is mapped");
  };
  const node = id => elements.find(e => e.id === id);
  const contains = (n, value) => n === value || (n?.nodes ?? n?.children ?? []).some(ch => contains(ch, value));
  const click = id => node(id).click(null, { ...checkCx, stop_propagation() {} });
  const settings = sandbox.settings;
  for (const [width, zoom] of [[280, 1], [560, 2], [420, 1], [760, 1]]) {
    sandbox.settings = () => ({ zoom });
    ui.width = width;
    ui.tab = "overview";
    refreshUI();
    for (const id of ["overview-goal-card", "overview-tasks-card", "overview-threads-card", "overview-team-card"]) assert(node(id));
    assert(contains(node("tab-btn-overview"), "Overview"));
    assert.equal(contains(node("tab-btn-members"), "Members"), width / zoom >= 480);
    assert.equal(node("tab-btn-board").tooltip, "Board · 143");
    assert.equal(node("hdr-live-pill").role, "button");
    assert.equal(node("hdr-live-pill").accessibility_label, "Refresh live swarm");
    assert.equal(contains(node("jump-blocked-verifier"), "Inspect"), width / zoom >= 420);
    assert.equal(contains(node("switch-blocked-verifier"), "Switch Engine"), width / zoom >= 520);
    click("tab-btn-members");
    refreshUI();
    for (const id of ["hdr-new-swarm", "hdr-docs", "act-peek-api-worker", "act-switch-api-worker", "act-diff-api-worker"]) {
      assert(node(id).tooltip && node(id).accessibility_label, `${id} has a pointer and screen-reader label`);
      assert.equal(node(id).role, "button");
    }
    assert(contains(node("act-kill-api-worker"), "Retire"));
    assert(contains(node("quick-complete-swarm"), "Mark Complete"));
    assert(!node("act-kill-coordinator"));
    click("act-handoff-api-worker");
    refreshUI();
    assert(node("drawer-docs"));
    assert.equal(ui.activeDocTab, "handoffs/api-worker.md");
    click("close-docs-drawer");
    click("tab-btn-board");
    refreshUI();
    assert(node("board-composer-card"));
    assert(contains(node("btn-post-board"), "Post"));
    assert(node("toggle-board-filters").accessibility_label);
  }
  sandbox.settings = settings;
  click("tab-btn-overview");
  refreshUI();
  click("overview-tasks-toggle");
  click("thread-toggle-e2e-slice");
  refreshUI();
  assert(node("overview-task-t1"));
  click("th-board-api-worker");
  assert.equal(ui.tab, "board");
  assert.equal(ui.memberFilter, "api-worker");
  assert.equal(executions.length, 0, "card navigation never issues a command");
}

// 3. Managed engine presets guard both visible choices and command submission.
const preset = new SwarmPanel();
preset.init({}, checkCx);
const fixture = structuredClone(view.detail);
const installed = Object.fromEntries(["codex", "pi", "claude", "antigravity", "grok"].map(key => [key, { key, installed: true }]));
const presetJobs = [];
const presetCx = { notify() {}, stop_propagation() {}, timer: { after() {} }, spawn(fn) { presetJobs.push(fn); } };
const inspect = () => { elements = []; preset.render(); };
const find = id => elements.find(e => e.id === id);
const choices = prefix => elements.filter(e => e.id?.startsWith(prefix) && !e.id.endsWith("-availability")).map(e => e.id);
const click = id => {
  assert.equal(typeof find(id)?.click, "function", `${id} is clickable`);
  find(id).click(null, presetCx);
};
const assertNoCommand = message => assert.equal(presetJobs.length, 0, message);
const submit = async () => {
  assert.equal(presetJobs.length, 1);
  await presetJobs.shift()(presetCx);
  return Array.from(executions.at(-1).args.slice(1));
};
const option = (args, key) => args[args.indexOf(key) + 1];
preset.refresh = () => {};
preset.detail = fixture;
mockResponse = {
  code: 0, stderr: "",
  stdout: JSON.stringify({ ok: true, data: { ...fixture, added: [{ name: "new-worker" }] } }),
};

Object.assign(mockLiveAgents[0].program, { key: "claude", name: "Claude (Work)" });
mockLiveAgents.push(
  { address: "t-pi", space: "sp-1", app: "pi", program: { key: "pi", name: "Pi" }, focused: true },
  { address: "t-pi-label", space: "sp-1", app: null, program: { key: "pi", name: "Codex" } },
  { address: "t-unknown", space: "sp-1", program: { name: "Unknown agent" } },
  { address: "t-antigravity", space: "sp-1", app: "antigravity", program: { key: "antigravity", name: "Codex" } },
  { address: "t-conflict", space: "sp-1", app: "claude-code", program: { key: "codex", name: "Claude Code" } },
  { address: "t-away", space: "different-space", app: "claude" },
  { address: "t-codex", space: "sp-1", app: "openai-codex", program: { key: "agent", name: "openai-codex" } },
  { address: "t-codex-key", space: "sp-1", app: null, program: { key: "codex", name: "Codex (Review)" } },
  { address: "t-legacy", space: "sp-1", program: { name: "Claude Code" } },
);
preset.knownAgents = Object.values(installed);
preset.openNewSwarmDrawer(presetCx);
assert.equal(preset.coordMode, "spawn", "the default is a managed coordinator, not a focused terminal");
inspect();
assert.deepEqual(choices("coord-ag-"), ["coord-ag-claude", "coord-ag-codex"]);
preset.swarmTitleInput.set_value("Policy Test");
click("btn-create-swarm");
let args = await submit();
assert.equal(option(args, "--coordinator-agent"), "claude", "Claude Code wins even when detected after Codex");
assert(!args.includes("--coordinator-address"));

preset.knownAgents = [installed.pi, installed.codex, installed.antigravity];
preset.openNewSwarmDrawer(presetCx);
preset.swarmTitleInput.set_value("Codex fallback");
inspect();
assert(!find("coord-ag-claude").click, "an absent allowed engine cannot be picked");
click("btn-create-swarm");
assert.equal(option(await submit(), "--coordinator-agent"), "codex");

preset.knownAgents = [installed.pi, installed.antigravity];
preset.openNewSwarmDrawer(presetCx);
preset.swarmTitleInput.set_value("No managed coordinator");
inspect();
assert(find("coord-ag-availability").children.some(t => /Install Claude Code or Codex/.test(t)));
assert(!find("btn-create-swarm").click);
preset.submitCreateSwarm(presetCx);
assertNoCommand("must not launch Pi or Antigravity as coordinator, nor silently fall back to manual");
click("coord-mode-existing");
inspect();
assert(!find("remember-role-engines"), "binding an existing coordinator is not a preference change");
assert.deepEqual(choices("pick-existing-"), ["pick-existing-t10", "pick-existing-t-codex", "pick-existing-t-codex-key", "pick-existing-t-legacy"]);
for (const invalid of ["t-pi", "t-pi-label", "t-unknown", "t-away", "t-antigravity", "t-conflict", "retired-terminal"]) {
  preset.coordAddress = invalid;
  preset.submitCreateSwarm(presetCx);
  assertNoCommand(`binding ${invalid} must fail at submission`);
}
click("pick-existing-t-codex");
inspect();
click("btn-create-swarm");
args = await submit();
assert.equal(option(args, "--coordinator-address"), "t-codex");
assert.equal(option(args, "--coordinator-agent"), "codex");
assert(args.includes("--wake-coordinator"), "explicit binding still wakes its coordinator");

preset.openNewSwarmDrawer(presetCx);
preset.swarmTitleInput.set_value("Claude with a custom program label");
inspect();
click("coord-mode-existing");
inspect();
click("pick-existing-t10");
inspect();
click("btn-create-swarm");
args = await submit();
assert.equal(option(args, "--coordinator-address"), "t10");
assert.equal(option(args, "--coordinator-agent"), "claude");
assert(args.includes("--wake-coordinator"));

preset.openNewSwarmDrawer(presetCx);
preset.swarmTitleInput.set_value("Explicit manual mode");
inspect();
click("coord-mode-human");
inspect();
click("btn-create-swarm");
const humanArgs = await submit();
assert.equal(option(humanArgs, "--coordinator-agent"), "human");
assert(!humanArgs.includes("--require-installed"));

preset.knownAgents = [installed.codex, installed.pi, installed.antigravity];
for (const role of ["worker", "verifier", "monitor"]) {
  preset.openAddMemberDrawer(role, presetCx);
  preset.memberNameInput.set_value(`new-${role}`);
  preset.memberBriefInput.set_value("Work on this slice.");
  inspect();
  assert.deepEqual(choices("mem-ag-"), ["mem-ag-claude", "mem-ag-pi"]);
  assert(!find("mem-ag-claude").click);
  preset.newMemberAgent = "codex";
  preset.submitAddMember(presetCx);
  assertNoCommand(`${role} cannot start with Codex`);
  click("mem-ag-pi");
  click("btn-spawn-member");
  args = await submit();
  assert.equal(option(args, "--agent"), "pi");
  assert.equal(option(args, "--role"), role);
}

preset.knownAgents = Object.values(installed);
const legacy = fixture.members.find(m => m.name === "verifier");
Object.assign(legacy, { state: "stopped", terminal_address: null });
const activeWorker = fixture.members.find(m => m.name === "api-worker");
Object.assign(activeWorker, { state: "stopped", terminal_address: null });
preset.detail = fixture;
preset.tab = "members";
preset.foldedRetired = false;
inspect();
assert(find("mem-card-verifier"), "legacy Antigravity member remains visible");
assert(find("act-revive-unavailable-verifier"));
assert(!find("act-revive-verifier"), "legacy engine is not revived");
preset.memberAction("revive", legacy, presetCx);
assertNoCommand("cannot revive an unsupported stored engine");
click("act-revive-api-worker");
assert.deepEqual(await submit(), ["revive", "--swarm", fixture.swarm.swarm_id, "--member", "api-worker"]);

preset.detail = fixture;
inspect();
click("act-switch-verifier");
inspect();
assert.deepEqual(choices("sw-ag-"), ["sw-ag-claude", "sw-ag-pi"]);
preset.switchAgent = "antigravity";
preset.submitSwitchEngine(presetCx);
assertNoCommand("cannot switch to Antigravity");
click("sw-ag-claude");
click("btn-confirm-switch");
assert.equal(option(await submit(), "--agent"), "claude");
assert.equal(legacy.agent_key, "antigravity", "opening and submitting does not mutate the legacy snapshot");

preset.detail = fixture;
const coordinator = fixture.members.find(m => m.role === "coordinator");
preset.memberAction("switch", coordinator, presetCx);
inspect();
assert.deepEqual(choices("sw-ag-"), ["sw-ag-claude", "sw-ag-codex"]);
preset.switchAgent = "pi";
preset.submitSwitchEngine(presetCx);
assertNoCommand("cannot switch a coordinator to Pi");
click("sw-ag-codex");
click("btn-confirm-switch");
assert.equal(option(await submit(), "--agent"), "codex");

// Opt-in is local and stores only explicit picks in fresh launch drawers.
const memKey = "office.swarm.rememberEngines";
assert.equal(storage.size, 0, "default-off legacy launch, switch and revive never write preferences");
preset.openNewSwarmDrawer(presetCx); inspect();
const staleLocalToggle = find("remember-role-engines").click;
const firstSpace = activeSpace;
activeSpace = { ...activeSpace, machine: "remote-test" };
staleLocalToggle(null, presetCx);
assert.equal(storage.size, 0, "a stale toggle cannot write after the machine changes");
inspect(); click("remember-role-engines");
assert.equal(storage.size, 0, "remote form cannot enable local preference memory");
activeSpace = firstSpace;
inspect(); click("remember-role-engines"); inspect();
assert(!find("btn-create-swarm").click, "opt-in without a prior pick requires a choice");
click("coord-ag-codex"); inspect();
assert.equal(storage.get(memKey + ".coordinator"), "codex");
preset.openAddMemberDrawer("worker", presetCx); inspect();
assert(!find("btn-spawn-member").click);
click("mem-ag-pi");
const oldWorkerClick = find("mem-ag-pi").click;
click("role-verifier"); inspect();
oldWorkerClick(null, presetCx);
assert(!find("btn-spawn-member").click, "changing roles never adopts a previous role's choice or callback");
click("mem-ag-claude");
click("role-worker"); inspect();
assert.equal(preset.newMemberAgent, "pi");
click("role-monitor"); inspect();
assert(!find("remember-role-engines"), "monitor uses ordinary unmanaged memory behavior");
click("mem-ag-pi");
assert(!storage.has(memKey + ".monitor"));
click("role-verifier"); inspect();
assert.equal(preset.newMemberAgent, "claude");
assert.deepEqual(Object.fromEntries(storage), {
  [memKey]: "1", [memKey + ".coordinator"]: "codex", [memKey + ".worker"]: "pi", [memKey + ".verifier"]: "claude",
});
assertNoCommand("toggling, changing role or choosing an engine never launches");
const fresh = new SwarmPanel();
fresh.init({}, checkCx); fresh.knownAgents = [installed.claude];
fresh.openNewSwarmDrawer(presetCx);
assert.equal(fresh.coordAgent, "codex", "a new panel remembers a coordinator without falling back to installed Claude");
fresh.swarmTitleInput.set_value("Blocked");
fresh.submitCreateSwarm(presetCx);
assert.match(fresh.error, /not installed/);
assertNoCommand("an uninstalled saved coordinator cannot launch");
preset.drawer = null;
storage.set(memKey + ".worker", "codex"); // invalid for this role even though it exists
preset.openAddMemberDrawer("worker", presetCx); inspect();
preset.memberNameInput.set_value("guard");
preset.memberBriefInput.set_value("never persist private form text");
assert(!find("btn-spawn-member").click);
preset.submitAddMember(presetCx);
assert.match(preset.error, /supports/);
assertNoCommand("a disallowed saved worker cannot launch");
click("mem-ag-pi"); inspect();
assert.equal(storage.get(memKey + ".worker"), "pi", "explicit valid pick repairs a stale preference");
const staleSpawn = find("btn-spawn-member").click;
assert(staleSpawn);
const originalSpace = activeSpace;
activeSpace = { ...activeSpace, machine: "other-machine" };
staleSpawn(null, presetCx);
assertNoCommand("a remote target cannot inherit local engine installation data");
activeSpace = originalSpace;
click("role-verifier"); inspect();
staleSpawn(null, presetCx);
assertNoCommand("a stale worker click cannot launch a verifier");
click("role-worker"); inspect();
click("btn-spawn-member");
const newWorkerArgs = await submit();
assert.equal(option(newWorkerArgs, "--agent"), "pi");
assert(newWorkerArgs.includes("--require-installed"), "backend rechecks the exact CLI before launch");
preset.detail = fixture;
const beforeSwitch = [...storage];
preset.memberAction("switch", activeWorker, presetCx); inspect();
assert(!find("remember-role-engines"), "saved defaults do not apply to existing members");
click("sw-ag-claude");
assert.deepEqual([...storage], beforeSwitch, "switching an existing member never alters the saved defaults");
preset.openNewSwarmDrawer(presetCx); inspect();
click("remember-role-engines"); inspect();
assert.equal(storage.size, 0, "turning memory off forgets role picks rather than retaining them");
assertNoCommand("turning memory off issues no agent or Git command");
fresh.openAddMemberDrawer("worker", presetCx);
assert.equal(fresh.formEngine("worker", fresh.newMemberAgent), "claude", "reopening re-reads opt-in state in another panel");

// Explicit navigation while an old response is pending only opens the requested run.
// A board draft and a destructive confirmation must remain scoped to one run.
const switching = new SwarmPanel();
switching.init({}, checkCx);
const swarmA = fixture.swarm;
const swarmB = { ...swarmA, swarm_id: "sw-fast-next", title: "Other Swarm" };
switching.detail = fixture;
switching.spaceId = "sp-1";
switching.selectedSwarmId = swarmA.swarm_id;
switching.swarms = [swarmA, swarmB];
switching.postInput.set_value("private draft for A");
const jobs = [];
const pendingTimers = [];
const switchCx = { notify() {}, spawn(fn) { jobs.push(fn); }, timer: { after(_ms, fn) { pendingTimers.push(fn); } } };
const calls = [];
let finishOld;
switching.command = args => {
  calls.push(args);
  if (calls.length === 1) return new Promise(resolve => { finishOld = resolve; });
  const selected = args.includes(swarmB.swarm_id) ? swarmB : swarmA;
  return Promise.resolve({ swarms: [swarmA, swarmB], active: { ...fixture, swarm: selected } });
};
switching.clearSwarm(switchCx);
assert.equal(switching.confirmClear.swarmId, swarmA.swarm_id);
switching.refresh(switchCx);
const oldResult = jobs.shift()(switchCx);
elements = [];
switching.render();
elements.find(e => e.id === `sw-pill-${swarmB.swarm_id}`).click(null, switchCx);
assert.equal(switching.detail, null, "previous run cannot accept actions while B loads");
finishOld({ swarms: [swarmA, swarmB], active: fixture });
await oldResult;
assert.equal(switching.detail, null, "late A snapshot is discarded");
assert.equal(jobs.length, 1, "only one follow-up snapshot is scheduled");
await jobs.shift()(switchCx);
assert.deepEqual(Array.from(calls[1]).slice(-2), ["--swarm", swarmB.swarm_id]);
assert.equal(switching.detail.swarm.swarm_id, swarmB.swarm_id);
assert.equal(switching.postInput.value(), "", "A's draft is not carried to B");
switching.clearSwarm(switchCx, swarmA.swarm_id);
assert.equal(switching.confirmClear, null, "a stale A button cannot arm B");
switching.clearSwarm(switchCx);
assert.equal(switching.confirmClear.swarmId, swarmB.swarm_id);
assert.equal(jobs.length, 0, "B's first Clear click must not archive it");
pendingTimers[0](switchCx);
assert.equal(switching.confirmClear.swarmId, swarmB.swarm_id, "A's expiry must not reset B's prompt");
switching.postInput.set_value("draft for B");
switching.selectSwarm(swarmA.swarm_id, switchCx);
await jobs.shift()(switchCx);
assert.equal(switching.detail.swarm.swarm_id, swarmA.swarm_id);
assert.equal(switching.postInput.value(), "private draft for A", "switching back restores A's draft");
assert(calls.every(args => args[0] === "snapshot"), "review performed no destructive commands");

// A refresh requested during Direct Steer is retained without starting a timer.
let endSteer;
switching.steerTarget = "api-worker";
switching.steerInput.set_value("mock steer request");
switching.command = args => {
  calls.push(args);
  if (args[0] === "steer") return new Promise(resolve => { endSteer = resolve; });
  return Promise.resolve({ swarms: [swarmA, swarmB], active: fixture });
};
switching.submitSteer(switchCx);
const steerPending = jobs.shift()(switchCx);
switching.refresh(switchCx, true);
switching.refresh(switchCx, false);
assert.equal(jobs.length, 0, "a mutation serializes explicit refreshes");
endSteer({});
await steerPending;
assert.equal(jobs.length, 1);
await jobs.shift()(switchCx);
assert(calls.at(-1).includes("--dispatch"), "queued manual refresh preserves dispatch");


// A Space switch during an in-flight snapshot is noticed even without a second refresh click.
let endSpace;
const priorSpace = activeSpace;
switching.command = args => {
  calls.push(args);
  if (args.includes("sp-1")) return new Promise(resolve => { endSpace = resolve; });
  return Promise.resolve({ swarms: [swarmB], active: { ...fixture, swarm: { ...swarmB, space_id: "sp-2" } } });
};
switching.refresh(switchCx);
const priorSnapshot = jobs.shift()(switchCx);
activeSpace = { ...priorSpace, id: "sp-2", folder: "/other" };
endSpace({ swarms: [swarmA], active: fixture });
await priorSnapshot;
assert.equal(switching.detail, null, "old Space detail is cleared before the next response");
assert.equal(switching.swarms.length, 0, "old Space pills are not clickable during navigation");
assert.equal(jobs.length, 1);
await jobs.shift()(switchCx);
assert.equal(switching.detail.swarm.swarm_id, swarmB.swarm_id);
assert(calls.at(-1).includes("sp-2"));
// Posting while leaving a Space must not resurrect a sent message as draft.
switching.postInput.set_value("sent from B");
let endPost;
switching.command = args => {
  if (args[0] === "post") return new Promise(resolve => { endPost = resolve; });
  return Promise.resolve({ swarms: [swarmA], active: fixture });
};
switching.submitBoardPost(switchCx);
const pendingPost = jobs.shift()(switchCx);
activeSpace = priorSpace;
switching.refresh(switchCx);
assert.equal(switching.boardDrafts.get(swarmB.swarm_id), "sent from B");
endPost({});
await pendingPost;
assert(!switching.boardDrafts.has(swarmB.swarm_id), "success removes only the sent draft");
await jobs.shift()(switchCx);
assert.equal(switching.detail.swarm.swarm_id, swarmA.swarm_id);

// 4. Hidden embedded side-panel skips timer polling while visible overlay polls
inCheck = false;
const spawned = [];
const timers = [];
const liveCx = {
  focus_handle: () => ({ focus() {} }),
  notify() {},
  spawn(fn) { spawned.push(fn); },
  timer: { every(ms, fn) { if (ms === 5000) timers.push(fn); }, after() {} },
};
const hiddenEmbedded = new SwarmPanel();
hiddenEmbedded.init({}, liveCx);
hiddenEmbedded.busy = false;
const beforeHidden = spawned.length;
timers[0](liveCx);
assert.equal(spawned.length, beforeHidden, "hidden side panel must not poll on timer");

const visibleOverlay = new SwarmPanel();
visibleOverlay.init({ overlay: "ov-1" }, liveCx);
visibleOverlay.busy = false;
const beforeOverlay = spawned.length;
timers[1](liveCx);
assert.equal(spawned.length, beforeOverlay + 1, "visible overlay refreshes on timer");

console.log("GPUI Swarm mod tests passed: zero-side-effect check, Overview/Board/Members/Hive+Mentions+Replay, PathBuilder vector painting, drawers, managed engine presets, and poll gating.");
