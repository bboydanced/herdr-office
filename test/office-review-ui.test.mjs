// Office Review UI and controller under Node with a stand-in for Herdr/GPUI,
// against real throwaway repositories. Run: node test/office-review-ui.test.mjs
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, readdirSync, rmSync, realpathSync, utimesSync, existsSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import * as C from "../mods/office-files/changes/review-context.js";

const here = dirname(fileURLToPath(import.meta.url)), filesDir = join(here, "../mods/office-files"), modDir = join(filesDir, "changes");
const base = realpathSync(mkdtempSync(join(tmpdir(), "herdr-office-review-ui-")));
const lib = join(base, "mod", "changes");
mkdirSync(lib, { recursive: true });
for (const f of readdirSync(modDir).filter((f) => f.endsWith(".js")))
  writeFileSync(join(lib, f), readFileSync(join(modDir, f), "utf8").replace(/from "(gpui-kit|gpui-base|herdr)"/g, 'from "./_stub.js"'));
for (const f of readdirSync(filesDir).filter((f) => f.endsWith(".js")))
  writeFileSync(join(base, "mod", f), readFileSync(join(filesDir, f), "utf8").replace(/from "(gpui-kit|gpui-base|herdr)"/g, 'from "./changes/_stub.js"'));
writeFileSync(join(lib, "_stub.js"), `
const H = globalThis.__herdr;
function el(kind) {
  const node = { kind, kids: [], items: null, handlers: {}, props: {} };
  const proxy = new Proxy(node, { get(t, k) {
    if (Object.prototype.hasOwnProperty.call(t, k)) return t[k];
    if (k === "then") return undefined;
    if (k === "child") return (c) => { if (c != null) t.kids.push(c); return proxy; };
    if (k === "children") return (cs) => { t.kids.push(...(cs ?? []).filter((c) => c != null)); return proxy; };
    if (k === "when") return (b, f) => (b ? f(proxy) ?? proxy : proxy);
    return (...a) => {
      if (k === "id") t.id = a[0];
      if (k.startsWith("on_")) t.handlers[k.slice(3) + (typeof a[0] === "string" && a.length > 1 ? ":" + a[0] : "")] = a.at(-1);
      if (k === "hover") a[0](proxy);
      t.props[k] = a;
      return proxy;
    };
  } });
  return proxy;
}
export class View {}
export const div = () => el("div"), svg = (p) => { const e = el("svg"); e.props.path = [p]; return e; };
export const image = (p) => { const e = el("image"); e.props.path = [p]; return e; };
export const v_flex = () => el("v"), h_flex = () => el("h");
export const PathBuilder = { stroke: () => { const b = { move_to: () => b, line_to: () => b, cubic_bezier_to: () => b, dash_array: () => b, build: () => ({}) }; return b; } };
export const Background = { linear_gradient: () => ({}) };
globalThis.window = { paint_path: () => el("path") };
const handlersIn = (n) => n && typeof n === "object" && n.kids ? Object.keys(n.handlers).length > 0 || n.kids.some(handlersIn) : false;
export function v_virtual_list(id, count, _h, key, render) {
  const e = el("list"); e.id = id; e.items = render({ start: 0, end: count }, H.cx()); e.keys = Array.from({ length: count }, (_, i) => key(i));
  if (e.items.some(handlersIn)) throw new Error("a handler inside a virtual list's item renderer");
  return e;
}
export const Scrollbar = { vertical: () => el("bar") };
const state = () => ({ v: "", value() { return this.v; }, set_value(v) { this.v = v; }, handlers: {}, on(ev, fn) { this.handlers[ev] = fn; }, focus() {}, set_auto_grow() {}, set_selected_range() {} });
export const InputState = { new: state }, TextareaState = { new: state };
export const EditorState = { new: (o = {}) => ({ ...state(), v: o.value ?? "", readonly: o.readonly, handlers: {}, range: null,
  on(ev, fn) { this.handlers[ev] = fn; }, selected_range() { return this.range; }, set_selected_range(r) { this.range = r; }, release() { this.released = true; } }) };
export const Editor = { new: (s) => { const e = el("editor"); e.props.state = [s]; return e; } };
export const Input = { new: (s) => { const e = el("input"); e.props.state = [s]; return e; } };
export const Textarea = { new: (s) => { const e = el("textarea"); e.props.state = [s]; return e; } };
export const Popover = { new: () => el("popover") }, TextView = { markdown: () => el("markdown") };
export const agents = () => [], terminals = () => [], hc = async () => ({ code: 0 });
export const spaces = () => H.spaces, panes = () => H.panes, focused = () => H.focused, layout = () => ({});
export const theme = () => new Proxy({}, { get: (_t, k) => "#" + String(k).padEnd(6, "0").slice(0, 6) });
export const settings = () => ({ zoom: 1, font_family: "Mono" });
export const layoutOptions = () => H.layoutOptions ?? { office_style: "glass" };
export const props = () => H.props();
export const shared = (k) => H.shared[k];
export const setShared = (k, v) => { H.shared[k] = v; return null; };
export const run = (name, args) => { H.runs.push([name, args]); return null; };
export const notify = (n) => { H.notes.push(n); return ""; };
export const openOverlay = (spec) => { H.overlays.push(spec); return "o1"; };
export const closeOverlay = () => null;
export const exec = (cmd, args, opts) => H.exec(cmd, args, opts);
export const readTextFile = (p, opts) => H.read(p, opts);
export const watchFolder = () => new Promise(() => {});
export const nextCommand = () => new Promise(() => {});
export const knownAgents = async () => H.known ?? [];
export const appHome = () => H.home;
export const home = () => H.userHome ?? H.home;
export const writeTextFile = async (p, text, expected) => { await H.write(p, text, expected); return null; };
`);
globalThis.localStorage = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = String(v); }, removeItem(k) { delete this.m[k]; } };
mkdirSync(join(base, "home"), { recursive: true });

const env = { ...process.env, GIT_AUTHOR_NAME: "T", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "T", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const tasks = [];
const cx = {
  spawn: (fn) => { const p = Promise.resolve().then(() => fn(cx)); tasks.push(p); return p; },
  timer: { every: () => {}, after: () => {} },
  notify() {}, stop_propagation() {}, write_to_clipboard(t) { H.clipboard = t; }, focus_handle: () => ({ focus() {} }),
};
const H = globalThis.__herdr = {
  spaces: [], panes: [], focused: null, shared: {}, runs: [], notes: [], overlays: [], currentProps: {},
  known: [], home: join(base, "app"), userHome: join(base, "home"), clipboard: null,
  write: async (p, text) => { writeFileSync(p, text); },
  props: () => H.currentProps,
  exec: async (cmd, args, { cwd } = {}) => { const r = spawnSync(cmd, args, { cwd, env, encoding: "utf8" }); return { code: r.status, stdout: r.stdout, stderr: r.stderr }; },
  read: async (p) => { try { return readFileSync(p, "utf8"); } catch { return null; } },
  cx: () => cx,
};

const settle = async () => {
  for (let i = 0; i < 40; i++) {
    const n = tasks.length;
    await Promise.race([Promise.allSettled(tasks), new Promise((r) => setTimeout(r, 120))]);
    await new Promise((r) => setTimeout(r, 15));
    if (tasks.length === n && i > 1) break;
  }
};
const walk = (node, out = []) => {
  if (node && typeof node === "object" && node.kids) { out.push(node); for (const c of node.kids) walk(c, out); for (const r of node.items ?? []) walk(r, out); }
  return out;
};
const texts = (tree) => walk(tree).flatMap((n) => n.kids.filter((c) => typeof c === "string"));
const allText = (tree) => {
  const out = [];
  for (const n of walk(tree)) {
    if (typeof n === "string") out.push(n);
    for (const k of n.kids ?? []) if (typeof k === "string") out.push(k);
  }
  return out;
};
const byId = (tree, id) => walk(tree).find((n) => n.id === id);
const badgeText = (tree) => { const n = byId(tree, "review-badge"); return n ? texts(n).join("") : null; };
const click = (tree, id) => { const n = byId(tree, id); assert.ok(n, `no element #${id}`); n.handlers.click({ click_count: 1 }, cx); };
const interceptExec = (predicate) => {
  const orig = H.exec;
  let releaseGate;
  const gate = new Promise((r) => { releaseGate = r; });
  let markEntered;
  const entered = new Promise((r) => { markEntered = r; });
  let held = false;
  H.exec = async (cmd, args, opts) => {
    if (!held && predicate(cmd, args, opts)) { held = true; markEntered(); await gate; }
    return orig(cmd, args, opts);
  };
  return {
    entered,
    release() { releaseGate(); },
    restore() { releaseGate(); H.exec = orig; },
  };
};
const waitEntered = (delayed) => Promise.race([
  delayed.entered,
  new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error("delayed Git call was not reached")), 3000); timer.unref?.(); }),
]);

const makeRepo = (name, { feature = true } = {}) => {
  const root = join(base, name);
  mkdirSync(join(root, "src"), { recursive: true });
  mkdirSync(join(root, "tests"), { recursive: true });
  const git = (...a) => execFileSync("git", a, { cwd: root, env, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  writeFileSync(join(root, "src/app.ts"), "one\ntwo\nthree\nfour\n");
  writeFileSync(join(root, "tests/app.test.ts"), "test one\n");
  git("add", "."); git("commit", "-qm", "init");
  const baseOid = git("rev-parse", "HEAD").trim();
  if (!feature) return { root, git, baseOid, tipOid: baseOid };
  git("switch", "-qc", "feature");
  writeFileSync(join(root, "src/app.ts"), "one\nTWO\nthree\nfour\nfive\n");
  git("commit", "-qam", "first feature change");
  writeFileSync(join(root, "src/export.ts"), "export const csv = (rows) => rows.join('\\n');\n");
  git("add", "."); git("commit", "-qm", "add exporter");
  writeFileSync(join(root, "src/export.ts"), "export const csv = (rows) => rows.join('\\n');\n// final cosmetic note\n");
  git("commit", "-qam", "final cosmetic change");
  const tipOid = git("rev-parse", "HEAD").trim();
  return { root, git, baseOid, tipOid };
};

const makeSuggestRepo = (name) => {
  const root = join(base, name);
  mkdirSync(join(root, "src"), { recursive: true });
  mkdirSync(join(root, "tests"), { recursive: true });
  mkdirSync(join(root, "mods/office-files/changes"), { recursive: true });
  const git = (...a) => execFileSync("git", a, { cwd: root, env, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  writeFileSync(join(root, "README.md"), "# Example\nRun `npm test` to check the project. Do not commit sk-readme1234567890.\n{\"password\": \"jsonhunter2\"}\nDB_PASSWORD=dbhunter2\n");
  writeFileSync(join(root, "AGENTS.md"), "Run `npm test` and `herdr-app check mods/office-files` before finishing.\n");
  writeFileSync(join(root, "package.json"), JSON.stringify({ scripts: { test: "node --test", lint: "eslint .", deploy: "echo no" } }, null, 2));
  writeFileSync(join(root, "src/app.ts"), "one\ntwo\n");
  writeFileSync(join(root, "src/export.ts"), "export const csv = (rows) => rows.join('\\n');\n");
  writeFileSync(join(root, "tests/export.test.ts"), "test one\n");
  git("add", "."); git("commit", "-qm", "init");
  const baseOid = git("rev-parse", "HEAD").trim();
  git("switch", "-qc", "feature");
  writeFileSync(join(root, "mods/office-files/changes/export.ts"), "export const csv = (rows) => rows.join('\\n');\nexport const filtered = (rows) => rows;\n");
  writeFileSync(join(root, "tests/export.test.ts"), "test one\ntest filtered\n");
  writeFileSync(join(root, ".env.example"), "TOKEN=sk-env1234567890abcd\n");
  git("add", "."); git("commit", "-qm", "add filtered orders exporter and wire toolbar filter");
  const tipOid = git("rev-parse", "HEAD").trim();
  // Staged and unstaged work that Review must never stage, stash or remove.
  writeFileSync(join(root, "src/app.ts"), "one\nstaged local work\n");
  git("add", "src/app.ts");
  writeFileSync(join(root, "src/export.ts"), "export const csv = (rows) => rows.join('\\n');\n// unstaged note\n");
  return { root, git, baseOid, tipOid };
};

const writeSessionFile = (projectDir, name, entries, seconds) => {
  mkdirSync(projectDir, { recursive: true });
  const file = join(projectDir, name);
  writeFileSync(file, entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
  if (seconds) utimesSync(file, seconds, seconds);
  return file;
};

const { Panel } = await import(pathToFileURL(join(lib, "panel.js")).href);
const { DiffView } = await import(pathToFileURL(join(lib, "diff.js")).href);

const keepAlive = setInterval(() => {}, 1000);
let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.log(`FAIL ${name}\n     ${String(e.stack ?? e).split("\n").slice(0, 12).join("\n     ")}`); process.exitCode = 1; }
};

H.props = () => H.currentProps;
const openPanelFor = async (root, opts = {}) => {
  H.userHome = opts.home ?? join(base, "home");
  H.known = opts.known ?? [];
  H.spaces = [{ id: "sp1", name: "repo", active: true, machine: null, folder: root, tabs: [{ id: "tb1", name: "1", active: true }] }];
  H.panes = [{ pane: "p1", tab: "tb1", terminal: "t1", cwd: root, focused: true }];
  H.focused = { space: "sp1", tab: "tb1", pane: "p1", terminal: "t1", cwd: root };
  H.currentProps = { folder: root, tab: "changes" };
  H.runs = []; H.clipboard = null; H.shared = {};
  const panel = new Panel();
  panel.init(cx, opts.files ?? null);
  await settle();
  click(panel.render(cx), "tab-review");
  await settle();
  return { panel, review: panel.review };
};
const setInputs = (review, { goal, criteria, checks }) => {
  if (goal != null) review.goalState.set_value(goal);
  if (criteria != null) review.criteriaState.set_value(criteria);
  if (checks != null) review.checksState.set_value(checks);
};

let r1, panel1;
await test("Review opens from Changes in Files and pins the repository", async () => {
  r1 = makeRepo("review-main");
  const { panel, review } = await openPanelFor(r1.root);
  Object.assign(r1, { panel, review });
  panel1 = panel;
  assert.ok(panel.reviewOpen);
  const tree = panel.render(cx);
  assert.ok(byId(tree, "office-review") && byId(tree, "review-setup"));
  // Review is a top-level tab sibling to Changes and Files/History.
  assert.equal(byId(tree, "tab-review").props.aria_selected[0], true);
  assert.equal(byId(tree, "tab-changes").props.aria_selected[0], false);
  assert.equal(byId(tree, "tab-review").props.tooltip[0], "Review");
  assert.ok(texts(tree).includes("REVIEW"));
  assert.equal(byId(tree, "review-open"), undefined, "duplicate generic Review toolbar button is removed");
  assert.ok(allText(tree).join(" ").includes("Review task") || allText(tree).join(" ").includes("REVIEW TASK"));
  assert.equal(review.root, r1.root);
  assert.ok(review.branches.includes("main") && review.branches.includes("feature"));
  assert.equal(review.scopeMode, "branch");
  assert.equal(review.baseState.value(), "main", "target branch prefilled from local topology");
  assert.equal(review.tipState.value(), "feature", "tip prefilled with the current branch");
  assert.ok(texts(tree).some((t) => t.includes("Pinned repository")));
  // Setup is a scannable numbered flow with a single Start action (no Check scope).
  assert.ok(byId(tree, "review-step-scope") && byId(tree, "review-step-task") && byId(tree, "review-step-start"));
  assert.equal(byId(tree, "review-resolve"), undefined, "visible Check scope action is removed");
  assert.ok(byId(tree, "review-start"));
  // Optional agent analysis is collapsed by default behind a labelled toggle.
  const agentToggle = byId(tree, "review-agent-toggle");
  assert.ok(agentToggle && agentToggle.handlers.click);
  assert.equal(agentToggle.props.role?.[0], "button");
  assert.ok(agentToggle.props.accessibility_label?.[0]);
  assert.ok(allText(agentToggle).join(" ").length > 0);
  assert.equal(byId(tree, "review-agent-preview"), undefined);
  assert.ok(byId(tree, "review-agent"));
  // Missing goal/criteria cannot start.
  click(tree, "review-start"); await settle();
  assert.ok(byId(panel.render(cx), "review-form-error"));
  assert.equal(review.current, null);
  // Pointer back returns to the previous Changes tab, then the Review tab reopens the same view.
  click(panel.render(cx), "review-back");
  assert.equal(panel.reviewOpen, false);
  const changesTree = panel.render(cx);
  assert.equal(byId(changesTree, "tab-changes").props.aria_selected[0], true);
  assert.equal(byId(changesTree, "review-form-error"), undefined);
  click(changesTree, "tab-review"); await settle();
  assert.ok(panel.reviewOpen);
  assert.equal(panel.review, review, "the same ReviewView is reused");
  assert.ok(byId(panel.render(cx), "review-form-error"), "review draft/error state survives the round-trip");
});

await test("Selected range resolves automatically on Start and keeps resolved card and errors visible", async () => {
  const { panel, review } = r1;
  setInputs(review, { goal: "Export filtered orders as CSV. Keep the filters and hide staff notes.", criteria: "Download CSV from the orders list\nKeep the selected filters", checks: "Export unit tests | printf '18/18 passed\\n'" });
  // Missing revision explains failure through the resolve error; no run starts.
  click(panel.render(cx), "review-scope-range");
  review.beforeState.set_value("does-not-exist"); review.afterState.set_value(r1.tipOid);
  click(panel.render(cx), "review-start"); await settle();
  let tree = panel.render(cx);
  assert.ok(byId(tree, "review-resolve-error"));
  assert.match(review.resolveError, /Cannot resolve before revision/);
  assert.equal(review.formError, null);
  assert.equal(review.current, null);
  assert.equal(review.resolved, null);
  // Dirty worktree: files, index and refs are untouched; explicit committed-range choice is required.
  const beforeHead = r1.git("rev-parse", "HEAD").trim();
  writeFileSync(join(r1.root, "untracked.txt"), "local draft\n");
  writeFileSync(join(r1.root, "src/app.ts"), readFileSync(join(r1.root, "src/app.ts"), "utf8") + "uncommitted\n");
  const statusBefore = r1.git("status", "--porcelain");
  review.beforeState.set_value(r1.baseOid); review.afterState.set_value(r1.tipOid);
  click(panel.render(cx), "review-start"); await settle();
  tree = panel.render(cx);
  assert.equal(review.current, null, "dirty worktree needs committed-range confirmation");
  assert.match(review.formError, /Local changes are present/);
  assert.equal(review.resolveError, null);
  assert.ok(byId(tree, "review-resolved"), "resolved card stays visible after a blocked start");
  assert.ok(byId(tree, "review-dirty"));
  assert.ok(byId(tree, "review-committed-only"));
  assert.ok(byId(tree, "review-form-error"));
  assert.match(allText(tree).join(" "), /untracked\.txt/);
  click(panel.render(cx), "review-committed-only");
  click(panel.render(cx), "review-start"); await settle();
  let current = review.current;
  assert.ok(current, "started after choosing committed range only");
  assert.equal(current.scope.committedOnly, true);
  assert.deepEqual(current.scope.exclusions.map((e) => e.path).sort(), ["src/app.ts", "untracked.txt"]);
  assert.equal(r1.git("rev-parse", "HEAD").trim(), beforeHead, "review never moves HEAD");
  assert.equal(r1.git("status", "--porcelain"), statusBefore, "review never stages, stashes or rewrites files");
  assert.equal(readFileSync(join(r1.root, "untracked.txt"), "utf8"), "local draft\n");
  // The report keeps the committed range and shows whole-task acceptance unavailable.
  tree = panel.render(cx);
  assert.equal(review.lastReport.verdict, "Incomplete");
  assert.ok(allText(tree).some((t) => /Committed range only/.test(t)));
  // Empty comparison is explained and refused; the resolved card stays visible.
  rmSync(join(r1.root, "untracked.txt"));
  writeFileSync(join(r1.root, "src/app.ts"), "one\nTWO\nthree\nfour\nfive\n");
  review.showSetup = true; review.current = null; review.runCounter = 0; review.ledger = []; review.previous = null;
  review.beforeState.set_value(r1.tipOid); review.afterState.set_value(r1.tipOid);
  click(panel.render(cx), "review-start"); await settle();
  tree = panel.render(cx);
  assert.equal(review.current, null, "empty comparison never starts a run");
  assert.match(review.formError, /Empty comparison/);
  assert.ok(byId(tree, "review-resolved"), "resolved card stays visible for empty comparison");
  assert.match(allText(tree).join(" "), /Empty comparison/);
  // Restore clean worktree for the next run; start directly against the real range.
  review.beforeState.set_value(r1.baseOid); review.afterState.set_value(r1.tipOid);
  click(panel.render(cx), "review-start"); await settle();
  current = review.current;
  assert.ok(current && !current.scope.committedOnly);
  assert.equal(review.showSetup, false);
  assert.equal(current.scope.compareBaseOid, r1.baseOid);
  assert.equal(current.scope.tipOid, r1.tipOid);
  assert.equal(current.scope.commits, 3);
  assert.ok(current.files.some((f) => f.path === "src/export.ts"));
  assert.ok(current.files.some((f) => f.path === "src/app.ts"));
  assert.equal(current.files.filter((f) => f.path === "src/app.ts").length, 1, "each path once");
});

await test("Task scope requires ownership confirmation after resolving, then starts", async () => {
  const r = makeRepo("task-scope");
  const { panel, review } = await openPanelFor(r.root);
  setInputs(review, { goal: "Ship the feature", criteria: "Feature works", checks: "" });
  click(panel.render(cx), "review-scope-task");
  review.startState.set_value(r.baseOid); review.finishState.set_value(r.tipOid);
  click(panel.render(cx), "review-start"); await settle();
  let tree = panel.render(cx);
  assert.equal(review.current, null, "task ownership must be confirmed before starting");
  assert.match(review.formError, /Confirm that these changes belong to this task/);
  assert.ok(byId(tree, "review-resolved"), "resolved card stays visible");
  assert.ok(byId(tree, "review-ownership"));
  assert.match(allText(tree).join(" "), /Confirm the changes belong to this task before starting/);
  click(tree, "review-ownership");
  click(panel.render(cx), "review-start"); await settle();
  assert.ok(review.current);
  assert.equal(review.current.scope.mode, "task");
  assert.equal(review.current.scope.ownershipConfirmed, true);
  const first = review.current;
  // Same confirmed task start revision may carry ownership into one-click rerun.
  click(panel.render(cx), "review-again"); await settle();
  assert.equal(review.current.id, "R2");
  assert.equal(review.current.previousRun, "R1");
  assert.equal(review.current.scope.mode, "task");
  assert.equal(review.current.scope.ownershipConfirmed, true);
  assert.equal(review.current.scope.baseRefOid, first.scope.baseRefOid);
  assert.equal(review.showSetup, false);
});

await test("Task rerun pins its start baseline and reconfirms only when the baseline changes", async () => {
  const r = makeRepo("task-reconfirm", { feature: false });
  r.git("switch", "-q", "-c", "feature");
  writeFileSync(join(r.root, "src/feature.ts"), "feature one\n");
  r.git("add", "."); r.git("commit", "-qm", "feature one");
  const { panel, review } = await openPanelFor(r.root);
  setInputs(review, { goal: "Task rerun reconfirm", criteria: "Criterion", checks: "" });
  click(panel.render(cx), "review-scope-task");
  review.startState.set_value("main"); review.finishState.set_value("feature");
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current, null);
  click(panel.render(cx), "review-ownership");
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current.id, "R1");
  const first = review.current;
  // Finish moves: the pinned start baseline keeps carrying ownership.
  writeFileSync(join(r.root, "src/feature.ts"), "feature one\nfeature two\n");
  r.git("commit", "-qam", "feature two");
  click(panel.render(cx), "review-again"); await settle();
  const second = review.current;
  assert.equal(second.id, "R2");
  assert.equal(second.scope.ownershipConfirmed, true);
  assert.equal(second.scope.baseRefOid, first.scope.baseRefOid);
  assert.equal(review.startState.value(), first.scope.compareBaseOid, "task rerun pins start to the reviewed commit OID");
  // Target main advances and merges into feature: the pinned baseline stays
  // the original start commit instead of re-resolving the target ref.
  r.git("switch", "-q", "main");
  writeFileSync(join(r.root, "src/main.ts"), "main one\n");
  r.git("add", "."); r.git("commit", "-qm", "main one");
  r.git("switch", "-q", "feature");
  r.git("merge", "-q", "--no-edit", "main");
  const mergedTip = r.git("rev-parse", "HEAD").trim();
  click(panel.render(cx), "review-again"); await settle();
  const third = review.current;
  assert.equal(third.id, "R3");
  assert.equal(third.scope.ownershipConfirmed, true);
  assert.equal(third.scope.baseRef, first.scope.compareBaseOid, "pinned start baseline is an OID");
  assert.equal(third.scope.compareBaseOid, first.scope.compareBaseOid);
  assert.equal(third.scope.tipOid, mergedTip);
  // If a fallback retry actually changes the carried start baseline, ownership
  // must be reconfirmed before starting.
  writeFileSync(join(r.root, "dirty.txt"), "local\n");
  click(panel.render(cx), "review-again"); await settle();
  assert.equal(review.current, third, "blocked rerun keeps the current report");
  assert.equal(review.showSetup, true, "dirty rerun falls back to setup");
  assert.match(review.formError, /Local changes are present/);
  rmSync(join(r.root, "dirty.txt"));
  review.startState.set_value(second.scope.tipOid);
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current, third, "changed start baseline keeps the current report");
  assert.equal(review.showSetup, true);
  assert.match(review.formError, /start revision changed/i);
  assert.equal(review.ownershipConfirmed, false);
  assert.ok(review.resolved, "resolved card stays visible for reconfirmation");
  let tree = panel.render(cx);
  assert.ok(byId(tree, "review-resolved"));
  assert.ok(byId(tree, "review-form-error"));
  click(tree, "review-ownership");
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current.id, "R4");
  assert.equal(review.current.scope.ownershipConfirmed, true);
  assert.equal(review.current.scope.baseRefOid, second.scope.tipOid);
  assert.equal(review.current.previousRun, "R3");
  tree = panel.render(cx);
  assert.ok(byId(tree, "review-verdict"));
});

await test("Task rerun requires reconfirmation when the finish revision is an unrelated sibling", async () => {
  const r = makeRepo("task-sibling", { feature: false });
  r.git("switch", "-q", "-c", "feature");
  writeFileSync(join(r.root, "src/feature.ts"), "feature work\n");
  r.git("add", "."); r.git("commit", "-qm", "feature work");
  r.git("switch", "-q", "-c", "sibling", "main");
  writeFileSync(join(r.root, "src/sibling.ts"), "sibling work\n");
  r.git("add", "."); r.git("commit", "-qm", "sibling work");
  r.git("switch", "-q", "feature");
  const { panel, review } = await openPanelFor(r.root);
  setInputs(review, { goal: "Task ownership across siblings", criteria: "Unrelated tip needs reconfirmation", checks: "" });
  click(panel.render(cx), "review-scope-task");
  review.startState.set_value("main"); review.finishState.set_value("feature");
  click(panel.render(cx), "review-start"); await settle();
  click(panel.render(cx), "review-ownership");
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current.id, "R1");
  const first = review.current;
  // A branch that starts from the same base but is not a descendant of the
  // reviewed tip must not inherit task ownership.
  r.git("switch", "-q", "sibling");
  click(panel.render(cx), "review-again"); await settle();
  assert.equal(review.current, first, "unrelated sibling must not rerun with carried ownership");
  assert.equal(review.showSetup, true, "reconfirmation falls back to setup");
  assert.match(review.formError, /not an ancestor|Confirm that these changes belong/i);
  assert.equal(review.ownershipConfirmed, false);
  assert.ok(review.resolved, "resolved card stays visible for reconfirmation");
  let tree = panel.render(cx);
  assert.ok(byId(tree, "review-resolved"));
  assert.ok(byId(tree, "review-form-error"));
  click(tree, "review-ownership");
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current.id, "R2");
  assert.equal(review.current.scope.ownershipConfirmed, true);
  assert.equal(review.current.scope.tipOid, r.git("rev-parse", "sibling").trim());
});

await test("Task ownership carry stays guarded through a blocked rerun retry", async () => {
  const r = makeRepo("task-retry-guard", { feature: false });
  r.git("switch", "-q", "-c", "feature");
  writeFileSync(join(r.root, "src/feature.ts"), "feature work\n");
  r.git("add", "."); r.git("commit", "-qm", "feature work");
  r.git("switch", "-q", "-c", "sibling", "main");
  writeFileSync(join(r.root, "src/sibling.ts"), "sibling work\n");
  r.git("add", "."); r.git("commit", "-qm", "sibling work");
  r.git("switch", "-q", "feature");
  const { panel, review } = await openPanelFor(r.root);
  setInputs(review, { goal: "Task guard through blocked retry", criteria: "Guard persists", checks: "" });
  click(panel.render(cx), "review-scope-task");
  review.startState.set_value("main"); review.finishState.set_value("feature");
  click(panel.render(cx), "review-start"); await settle();
  click(panel.render(cx), "review-ownership");
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current.id, "R1");
  // Dirty worktree blocks the rerun after ownership resolves; the carry guard
  // must survive the fallback retry.
  writeFileSync(join(r.root, "dirty.txt"), "local\n");
  click(panel.render(cx), "review-again"); await settle();
  assert.equal(review.current.id, "R1");
  assert.equal(review.showSetup, true, "dirty rerun falls back to setup");
  assert.match(review.formError, /Local changes are present/);
  rmSync(join(r.root, "dirty.txt"));
  r.git("switch", "-q", "sibling");
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current.id, "R1", "blocked retry must still guard ownership");
  assert.match(review.formError, /not an ancestor/i);
  assert.equal(review.ownershipConfirmed, false);
  let tree = panel.render(cx);
  assert.ok(byId(tree, "review-resolved"));
  click(tree, "review-ownership");
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current.id, "R2");
  assert.equal(review.current.scope.ownershipConfirmed, true);
  assert.equal(review.current.scope.tipOid, r.git("rev-parse", "sibling").trim());
});

await test("Review tab preserves the report, selection, drafts and recipient across tabs and returns via Back/Escape", async () => {
  const r = makeRepo("review-tabs");
  const filesShown = [];
  const fakeFiles = {
    render: () => ({ kind: "div", kids: ["FAKE FILES TREE"], items: null, handlers: {}, props: {} }),
    show: () => filesShown.push(1), open: () => {},
    historyLocation: () => ({ cwd: r.root, on: null }),
  };
  const { panel, review } = await openPanelFor(r.root, { files: fakeFiles });
  setInputs(review, { goal: "Keep review state across tabs", criteria: "Report survives tab switches", checks: "" });
  click(panel.render(cx), "review-scope-range");
  review.beforeState.set_value(r.baseOid); review.afterState.set_value(r.tipOid);
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current.id, "R1");
  // Add a finding and a recipient draft, and select the finding detail.
  click(panel.render(cx), "review-section-findings");
  click(panel.render(cx), "review-add-finding");
  review.nfTriggerState.set_value("Draft survives tab switches");
  review.nfObservedState.set_value("Observed behavior");
  review.nfPathState.set_value("src/export.ts");
  review.nfLinesState.set_value("1");
  click(panel.render(cx), "review-save-finding"); await settle();
  const findingId = review.current.findings[0].id;
  review.recipientState.set_value("dev@example.com");
  review.toggleDraftFinding(findingId, cx); // leave F1 out of the draft selection
  const before = {
    runId: review.current.id, finding: review.selectedFinding, selection: [...review.draftSelection],
    recipient: review.recipientState.value(), section: review.section, criterion: review.selectedCriterion,
  };
  assert.equal(review.selectedFinding, findingId);
  assert.equal(review.draftSelection.has(findingId), false);

  // Review -> Files: the ReviewView and report stay alive in memory.
  click(panel.render(cx), "tab-files");
  assert.equal(panel.reviewOpen, false);
  let tree = panel.render(cx);
  assert.equal(byId(tree, "tab-files").props.aria_selected[0], true);
  assert.ok(allText(tree).join(" ").includes("FAKE FILES TREE"));
  assert.equal(filesShown.length, 1);
  assert.equal(review.current.id, "R1");
  assert.equal(review.selectedFinding, findingId);

  // Review -> Changes: same instance and state when returning.
  click(panel.render(cx), "tab-changes");
  tree = panel.render(cx);
  assert.equal(byId(tree, "tab-changes").props.aria_selected[0], true);
  assert.equal(byId(tree, "office-review"), undefined);
  click(tree, "tab-review"); await settle();
  assert.equal(panel.review === review, true, "no second ReviewView is created");
  tree = panel.render(cx);
  assert.equal(byId(tree, "tab-review").props.aria_selected[0], true);
  assert.equal(review.current.id, before.runId);
  assert.equal(review.selectedFinding, before.finding);
  assert.deepEqual([...review.draftSelection], before.selection);
  assert.equal(review.recipientState.value(), before.recipient);
  assert.equal(review.section, before.section);
  assert.equal(review.selectedCriterion, before.criterion);
  assert.ok(byId(tree, "review-finding-detail"));

  // Escape returns to the previous Changes tab from the report.
  byId(tree, "office-review").handlers.key_down({ key: "escape" }, cx);
  assert.equal(panel.reviewOpen, false);
  tree = panel.render(cx);
  assert.equal(byId(tree, "tab-changes").props.aria_selected[0], true);

  // Review over Files: Back from setup returns to Files; Escape from the report returns to Changes.
  click(tree, "tab-files");
  click(panel.render(cx), "tab-review"); await settle();
  click(panel.render(cx), "review-edit-task");
  tree = panel.render(cx);
  click(tree, "review-back");
  assert.equal(panel.reviewOpen, false);
  tree = panel.render(cx);
  assert.equal(byId(tree, "tab-files").props.aria_selected[0], true);
  assert.ok(allText(tree).join(" ").includes("FAKE FILES TREE"));
  click(tree, "tab-changes");
  click(panel.render(cx), "tab-review"); await settle();
  tree = panel.render(cx);
  assert.equal(panel.reviewOpen, true);
  click(tree, "review-setup-cancel");
  const reviewTree = panel.render(cx);
  assert.equal(review.current.id, before.runId);
  assert.equal(review.selectedFinding, before.finding);
  byId(reviewTree, "office-review").handlers.key_down({ key: "escape" }, cx);
  assert.equal(panel.reviewOpen, false);
  tree = panel.render(cx);
  assert.equal(byId(tree, "tab-changes").props.aria_selected[0], true);
  assert.equal(review.current.id, before.runId, "report still preserved after Escape");
});

await test("Review tab badge reflects no run, starting, outdated, open findings, ready and incomplete states", async () => {
  const r = makeRepo("review-badge-states");
  const { panel, review } = await openPanelFor(r.root);
  let tree = panel.render(cx);
  assert.equal(badgeText(tree), null, "no badge without a run");
  assert.equal(byId(tree, "tab-review").props.tooltip[0], "Review");
  assert.ok(byId(tree, "tab-review").handlers.click);

  setInputs(review, { goal: "Badge states", criteria: "Badge matches report", checks: "" });
  click(tree, "review-scope-range");
  review.beforeState.set_value(r.baseOid); review.afterState.set_value(r.tipOid);
  // Starting indicator appears immediately while Start resolves and creates the run.
  click(tree, "review-start");
  tree = panel.render(cx);
  assert.equal(badgeText(tree), "…");
  assert.match(byId(tree, "tab-review").props.tooltip[0], /Starting review/);
  assert.match(byId(tree, "review-badge").props.tooltip[0], /Starting review/);
  await settle();
  tree = panel.render(cx);
  assert.equal(review.current.id, "R1");
  assert.equal(badgeText(tree), "!", "Incomplete review shows !, never ✓");
  assert.match(byId(tree, "tab-review").props.tooltip[0], /Incomplete/);

  // An open finding shows the unfiltered count, even when the impact filter hides it.
  click(tree, "review-section-findings");
  click(panel.render(cx), "review-add-finding");
  review.nfImpact = "minor";
  review.nfTriggerState.set_value("Open finding badge");
  review.nfObservedState.set_value("Observed");
  review.nfPathState.set_value("src/export.ts");
  review.nfLinesState.set_value("1");
  click(panel.render(cx), "review-save-finding"); await settle();
  tree = panel.render(cx);
  assert.equal(badgeText(tree), "1");
  assert.match(byId(tree, "tab-review").props.tooltip[0], /1 open finding/);
  assert.match(byId(tree, "review-badge").props.tooltip[0], /1 open finding/);
  review.impactFilter = "blocker";
  tree = panel.render(cx);
  assert.equal(badgeText(tree), "1", "badge counts all open findings before the impact filter");
  review.impactFilter = "all";

  // Dismissing the finding leaves the criterion unassessed: still ! (never ✓).
  review.findingDetailStates.get("F1").dismissReasonState.set_value("Not a defect");
  click(panel.render(cx), "review-dismiss-finding-F1");
  tree = panel.render(cx);
  assert.equal(badgeText(tree), "!");
  assert.match(byId(tree, "tab-review").props.tooltip[0], /Incomplete/);

  // Ready for approval with no open findings shows ✓, also from the Changes tab.
  click(tree, "review-section-overview");
  click(panel.render(cx), "review-criterion-row-C1");
  click(panel.render(cx), "review-criterion-C1-met");
  review.setCriterionEvidence("C1", "file:src/export.ts", cx);
  tree = panel.render(cx);
  assert.equal(review.lastReport.verdict, "Ready for approval");
  assert.equal(badgeText(tree), "✓");
  assert.match(byId(tree, "tab-review").props.tooltip[0], /Ready for approval/);
  click(tree, "tab-changes");
  tree = panel.render(cx);
  assert.equal(badgeText(tree), "✓", "badge stays visible beside Changes");
  click(tree, "tab-review"); await settle();

  // Outdated overrides the verdict with •.
  review.markOutdated(["Worktree changed."], cx);
  tree = panel.render(cx);
  assert.equal(badgeText(tree), "•");
  assert.match(byId(tree, "tab-review").props.tooltip[0], /outdated/i);

  // Empty/errored reports never show ✓.
  const saved = review.current;
  review.current = { ...saved, outdated: null, files: [] };
  tree = panel.render(cx);
  assert.notEqual(badgeText(tree), "✓");
  assert.equal(badgeText(tree), "!");
  const savedView = panel.review;
  panel.review = { starting: false, current: { outdated: null, get files() { return [{}]; }, get task() { throw new Error("broken report"); } }, records: [] };
  assert.equal(panel.reviewBadge().text, "!");
  assert.match(panel.reviewBadge().tip, /unavailable/i);
  panel.review = savedView;
  review.current = saved;
});

await test("Review Back returns to a standalone History tab", async () => {
  const r = makeRepo("review-history-return");
  const { panel } = await openPanelFor(r.root);
  assert.ok(byId(panel.render(cx), "tab-history"));
  click(panel.render(cx), "tab-history"); await settle();
  let tree = panel.render(cx);
  assert.equal(panel.tab, "history");
  assert.equal(byId(tree, "tab-history").props.aria_selected[0], true);
  click(tree, "tab-review"); await settle();
  assert.equal(panel.reviewOpen, true);
  tree = panel.render(cx);
  assert.equal(byId(tree, "tab-review").props.aria_selected[0], true);
  click(tree, "review-back");
  tree = panel.render(cx);
  assert.equal(panel.reviewOpen, false);
  assert.equal(byId(tree, "tab-history").props.aria_selected[0], true);
});

await test("Overview, findings, criteria, checks and copyable feedback drive the verdict", async () => {
  const { panel, review } = r1;
  let tree = panel.render(cx);
  assert.equal(review.lastReport.verdict, "Incomplete");
  assert.ok(texts(tree).includes("Incomplete"));
  assert.ok(byId(tree, "review-main-risk") && byId(tree, "review-next-action"));
  assert.ok(byId(tree, "review-edit-task") && byId(tree, "review-again"));
  const summaryText = allText(tree).join(" ");
  assert.equal((summaryText.match(/Human checklist/g) ?? []).length, 1, "the summary disclosure appears once");
  assert.match(summaryText, /no background agent starts/);
  assert.match(summaryText, /stay in memory for this session/);
  const { verdict: _v, ..._ } = review.lastReport;

  // Checklist: Met needs valid evidence; unknown/typo evidence is rejected.
  click(tree, "review-criterion-C1-met");
  review.setCriterionEvidence("C1", "file:nope.ts", cx);
  tree = panel.render(cx);
  assert.equal(review.lastReport.criteria[0].status, "unknown");
  assert.match(allText(tree).join(" "), /not in the reviewed change/);
  review.setCriterionEvidence("C1", "file:src/app.ts", cx);
  click(panel.render(cx), "review-criterion-row-C2");
  click(panel.render(cx), "review-criterion-C2-met");
  review.setCriterionEvidence("C2", "file:src/app.ts", cx);
  tree = panel.render(cx);
  assert.equal(review.lastReport.verdict, "Incomplete", "required check still not run");

  // Add a finding with a verified line range; invalid ranges are rejected.
  click(tree, "review-section-findings");
  click(panel.render(cx), "review-add-finding");
  tree = panel.render(cx);
  assert.ok(byId(tree, "review-new-finding"));
  review.nfTriggerState.set_value("Date range selected");
  review.nfExpectedState.set_value("Only selected dates exported");
  review.nfObservedState.set_value("All orders exported");
  review.nfSuggestedState.set_value("Run filtered export with two orders on opposite sides of the cutoff");
  review.nfPathState.set_value("src/export.ts");
  review.nfLinesState.set_value("1-99");
  review.nfEvidenceState.set_value("file:src/export.ts");
  click(panel.render(cx), "review-save-finding"); await settle();
  tree = panel.render(cx);
  assert.ok(byId(tree, "review-new-error"), "invented line range is rejected");
  assert.equal(review.current.findings.length, 0);
  review.nfLinesState.set_value("1");
  click(panel.render(cx), "review-save-finding"); await settle();
  tree = panel.render(cx);
  const f1 = review.current.findings[0];
  assert.ok(f1 && f1.id === "F1");
  assert.equal(f1.locations[0].path, "src/export.ts");
  assert.equal(f1.locations[0].side, "new");
  assert.ok(f1.locations[0].excerptFingerprint);
  assert.equal(f1.locations[0].revision, r1.tipOid);

  // Location opens the exact read-only reviewed diff that DiffView renders.
  H.runs = [];
  click(panel.render(cx), "review-location-F1-0");
  const opened = H.runs.find(([n]) => n === "tab.new");
  assert.ok(opened, "diff tab opened");
  assert.equal(opened[1].props.role, "diff");
  const item = H.shared["office-files.view"].sp1.item;
  assert.equal(item.area, "review");
  assert.equal(item.base, r1.baseOid);
  assert.equal(item.tip, r1.tipOid);
  assert.deepEqual(item.lineRange, { start: 1, end: 1, side: "new" });
  H.currentProps = opened[1].props;
  const diff = new DiffView();
  diff.init(cx); await settle();
  const diffTree = diff.render(cx);
  assert.ok(texts(diffTree).some((x) => /Reviewed revisions/.test(x)));
  assert.ok(texts(diffTree).some((x) => /Read-only · exact revisions/.test(x)));
  assert.ok(!byId(diffTree, "gc-diff-edit"), "reviewed diff is read-only");
  assert.ok(allText(diffTree).join(" ").includes("export const csv"));
  H.currentProps = { folder: r1.root, tab: "changes" };

  // Unmet criterion linked to F1 requests changes.
  review.showSetup = false;
  click(panel.render(cx), "review-section-overview");
  click(panel.render(cx), "review-criterion-row-C2");
  click(panel.render(cx), "review-criterion-C2-unmet");
  review.setCriterionEvidence("C2", "F1", cx);
  tree = panel.render(cx);
  assert.equal(review.lastReport.verdict, "Changes requested");

  // Feedback preview and Copy draft only touch the clipboard.
  click(tree, "review-section-feedback");
  tree = panel.render(cx);
  assert.ok(byId(tree, "review-feedback-preview"));
  assert.ok(allText(tree).join(" ").includes("Date range selected"));
  const runsBefore = JSON.stringify(H.runs);
  click(tree, "review-copy-draft"); await settle();
  assert.ok(H.clipboard && H.clipboard.includes("Date range selected"));
  assert.match(H.clipboard, /Goal: Export filtered orders as CSV/);
  assert.match(H.clipboard, /Check to rerun: Run filtered export/);
  assert.ok(allText(panel.render(cx)).join(" ").includes("Copied to clipboard"));
  assert.equal(JSON.stringify(H.runs), runsBefore, "copy draft starts nothing and sends no keystrokes");
});

await test("Run check records a revision-bound Files execution and opens its log", async () => {
  const { panel, review } = r1;
  click(panel.render(cx), "review-section-checks");
  let tree = panel.render(cx);
  assert.ok(byId(tree, "review-check-K1"));
  assert.equal(review.records.length, 0);
  click(tree, "review-check-run-K1"); await settle();
  assert.equal(review.records.length, 1);
  const rec = review.records[0];
  assert.equal(rec.source, "files-execution");
  assert.equal(rec.revision, r1.tipOid);
  assert.equal(rec.cleanBefore, true);
  assert.equal(rec.machine, null);
  assert.equal(rec.worktree, r1.root);
  assert.equal(rec.result, "passed");
  assert.match(rec.log, /18\/18 passed/);
  tree = panel.render(cx);
  assert.ok(byId(tree, "review-check-log-" + rec.id), "log opens after the run");
  assert.ok(allText(tree).join(" ").includes("Files execution record"));
  // Mark C2 met with the trusted check record; report is Ready for approval.
  review.setCriterionStatus("C2", "met", cx);
  review.setCriterionEvidence("C2", "check:K1", cx);
  tree = panel.render(cx);
  assert.equal(review.lastReport.verdict, "Ready for approval");
  assert.equal(review.lastReport.canAccept, true);
});

await test("Accept changes only the decision; Git state and refs stay untouched", async () => {
  const { panel, review } = r1;
  const refsBefore = r1.git("show-ref");
  const statusBefore = r1.git("status", "--porcelain");
  const runsBefore = H.runs.length;
  // Freshness check sees the restored clean worktree; verify and accept.
  review.refreshFresh = null;
  click(panel.render(cx), "review-section-overview");
  review.verifyFreshness(cx); await settle();
  assert.equal(review.current.outdated, null);
  click(panel.render(cx), "review-accept"); await settle();
  const decision = review.current.decision;
  assert.ok(decision, "decision recorded");
  assert.equal(decision.runId, "R1");
  assert.equal(decision.action, "accept");
  assert.ok(decision.reason.length > 0);
  assert.equal(r1.git("show-ref"), refsBefore, "refs untouched");
  assert.equal(r1.git("status", "--porcelain"), statusBefore, "worktree untouched");
  assert.equal(H.runs.length, runsBefore, "accept runs no command");
  assert.ok(texts(panel.render(cx)).some((x) => /Accepted/.test(x)));
  assert.equal(review.lastReport.canAccept, false, "a decision cannot be accepted twice");
  assert.equal(H.shared["office.stage"], undefined, "Boss stage untouched");
  assert.equal(H.shared["office.swarm"], undefined, "Swarm state untouched");
});

await test("Outdated overrides the decision when refs/worktree move; focus changes alone do not", async () => {
  const { panel, review } = r1;
  const other = makeRepo("other", { feature: false });
  // Focus change to another repository does not move the pinned report.
  const pinnedRoot = review.root, pinnedTip = review.current.scope.tipOid;
  H.spaces[0].folder = other.root;
  H.focused = { space: "sp1", tab: "tb1", pane: "p1", terminal: "t1", cwd: other.root };
  panel.render(cx); await settle();
  review.verifyFreshness(cx); await settle();
  assert.equal(review.current.outdated, null, "focus alone does not outdated");
  assert.equal(review.root, pinnedRoot);
  assert.equal(review.current.scope.tipOid, pinnedTip);
  // Worktree content changes mid-run: mark outdated, preserve historical result.
  writeFileSync(join(r1.root, "later.txt"), "added after review\n");
  review.verifyFreshness(cx); await settle();
  assert.ok(review.current.outdated);
  assert.equal(review.current.outdated.previousVerdict, "Ready for approval");
  const tree = panel.render(cx);
  const report = review.lastReport;
  assert.equal(report.verdict, "Outdated");
  assert.equal(report.canAccept, false);
  assert.ok(byId(tree, "review-outdated"));
  click(tree, "review-section-checks");
  const checksTree = panel.render(cx);
  assert.match(allText(checksTree).join(" "), /Outdated ·|Worktree content/);
  rmSync(join(r1.root, "later.txt"));
  H.spaces[0].folder = r1.root; H.focused.cwd = r1.root;
});

await test("Review again keeps the previous run and carries open findings and dismissal reasons", async () => {
  const r = makeRepo("review-again");
  const { panel, review } = await openPanelFor(r.root);
  setInputs(review, {
    goal: "Export filtered orders as CSV. Keep filters and hide staff notes.",
    criteria: "Download CSV from orders list\nKeep the selected filters",
    checks: "Export unit tests | printf 'passed\\n'",
  });
  click(panel.render(cx), "review-scope-range");
  review.beforeState.set_value(r.baseOid); review.afterState.set_value(r.tipOid);
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current.id, "R1");
  click(panel.render(cx), "review-section-checks");
  click(panel.render(cx), "review-check-run-K1"); await settle();
  assert.equal(review.records.length, 1);
  // Dismiss F1 with a reason; add a second open blocking finding F2.
  click(panel.render(cx), "review-section-findings");
  click(panel.render(cx), "review-add-finding");
  review.nfImpact = "major";
  review.nfTriggerState.set_value("Date range selected");
  review.nfExpectedState.set_value("Only selected dates");
  review.nfObservedState.set_value("All dates exported");
  review.nfPathState.set_value("src/export.ts");
  review.nfLinesState.set_value("1");
  click(panel.render(cx), "review-save-finding"); await settle();
  assert.ok(review.current.findings.find((f) => f.id === "F1"));
  click(panel.render(cx), "review-finding-F1");
  review.findingDetailStates.get("F1").dismissReasonState.set_value("Duplicate of C2 discussion");
  click(panel.render(cx), "review-dismiss-finding-F1");
  panel.render(cx);
  assert.equal(review.lastReport.findings.find((f) => f.id === "F1").effectiveStatus, "dismissed");
  review.openNewFinding(cx);
  review.nfImpact = "blocker";
  review.nfTriggerState.set_value("Staff notes leak into export");
  review.nfObservedState.set_value("Notes column included");
  review.nfPathState.set_value("src/export.ts");
  review.nfLinesState.set_value("1");
  click(panel.render(cx), "review-save-finding"); await settle();
  assert.equal(review.current.findings.find((f) => f.id === "F2").impact, "blocker");
  panel.render(cx);
  assert.equal(review.lastReport.verdict, "Changes requested");
  // New tip: fix the blocker in a new commit, then one-click Review again against the original baseline.
  writeFileSync(join(r.root, "src/export.ts"), "export const csv = (rows) => rows.join('\\n');\n// staff notes filtered\n// final cosmetic note\n");
  r.git("commit", "-qam", "filter staff notes");
  click(panel.render(cx), "review-again"); await settle();
  const run2 = review.current;
  assert.equal(review.showSetup, false, "one-click rerun stays in the report view");
  assert.equal(run2.id, "R2");
  assert.equal(run2.previousRun, "R1");
  assert.equal(review.previous.id, "R1");
  assert.equal(run2.scope.compareBaseOid, r.baseOid, "rerun against original baseline");
  assert.equal(run2.scope.tipOid, r.git("rev-parse", "HEAD").trim());
  // Carried findings and dismissal reason survive, even without re-adding them.
  const carried1 = run2.findings.find((f) => f.id === "F1");
  const carried2 = run2.findings.find((f) => f.id === "F2");
  assert.ok(carried1 && carried1.status === "dismissed" && carried1.dismissalReason === "Duplicate of C2 discussion");
  assert.ok(carried2 && carried2.status === "open" && carried2.carriedFrom === "R1");
  let tree = panel.render(cx);
  assert.equal(review.lastReport.verdict, "Changes requested", "omitted open finding never closes");
  assert.ok(allText(tree).join(" ").includes("staff notes"));
  // Previous run is still in memory with its verdict; delta since previous is shown.
  assert.equal(review.previous.id, "R1");
  click(panel.render(cx), "review-section-overview");
  tree = panel.render(cx);
  assert.ok(byId(tree, "review-previous"));
  assert.match(allText(tree).join(" "), /changed since the previous run/);
  // The old check record is now outdated for R2; a new run/check is needed.
  click(panel.render(cx), "review-section-checks");
  const checksText = allText(panel.render(cx)).join(" ");
  assert.match(checksText, /Outdated/);
  // Reopen F2 and resolve it with valid evidence; dismissed F1 stays in the ledger.
  click(panel.render(cx), "review-section-findings");
  click(panel.render(cx), "review-finding-F2");
  review.findingDetailStates.get("F2").resolutionEvidenceState.set_value("file:src/export.ts");
  click(panel.render(cx), "review-resolve-finding-F2");
  assert.equal(review.current.findings.find((f) => f.id === "F2").status, "resolved");
  assert.ok(review.ledger.every((f) => f.id !== "F2"), "resolved finding leaves the open ledger");
  assert.ok(review.ledger.some((f) => f.id === "F1" && f.status === "dismissed"));
  // Dirty worktree makes one-click Review again fall back to the prefilled setup
  // with the resolved card and error visible; choosing committed range starts.
  writeFileSync(join(r.root, "dirty-rerun.txt"), "local draft\n");
  click(panel.render(cx), "review-again"); await settle();
  assert.equal(review.current, run2, "blocked rerun keeps the current report open");
  assert.equal(review.showSetup, true, "blocked rerun falls back to setup");
  assert.match(review.formError, /Local changes are present/);
  assert.ok(review.resolved, "rerun resolution stays available in setup");
  tree = panel.render(cx);
  assert.ok(byId(tree, "review-setup"));
  assert.ok(byId(tree, "review-resolved"));
  assert.ok(byId(tree, "review-dirty"));
  assert.ok(byId(tree, "review-committed-only"));
  assert.ok(byId(tree, "review-form-error"));
  assert.equal(byId(tree, "review-start").props.accessibility_label[0], "Start rerun");
  assert.equal(review.goalState.value(), "Export filtered orders as CSV. Keep filters and hide staff notes.");
  click(tree, "review-committed-only");
  click(panel.render(cx), "review-start"); await settle();
  const run3 = review.current;
  assert.equal(run3.id, "R3");
  assert.equal(run3.previousRun, "R2");
  assert.equal(run3.scope.committedOnly, true);
  assert.deepEqual(run3.scope.exclusions.map((e) => e.path), ["dirty-rerun.txt"]);
});

await test("Edit task & scope opens the setup prefilled without starting", async () => {
  const r = makeRepo("edit-task");
  const { panel, review } = await openPanelFor(r.root);
  setInputs(review, { goal: "Original goal", criteria: "One criterion", checks: "Unit tests | true" });
  click(panel.render(cx), "review-scope-range");
  review.beforeState.set_value(r.baseOid); review.afterState.set_value(r.tipOid);
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current.id, "R1");
  click(panel.render(cx), "review-edit-task");
  const tree = panel.render(cx);
  assert.equal(review.showSetup, true);
  assert.ok(byId(tree, "review-setup"));
  assert.equal(review.scopeMode, "range");
  assert.equal(review.beforeState.value(), r.baseOid);
  assert.equal(review.afterState.value(), "HEAD", "moving tip uses fresh HEAD");
  assert.equal(review.goalState.value(), "Original goal");
  assert.equal(review.criteriaState.value(), "One criterion");
  assert.equal(review.checksState.value(), "Unit tests | true");
  // Editing in setup does not mark the existing report outdated before submit.
  setInputs(review, { goal: "Canceled goal", criteria: "Canceled criterion", checks: "Canceled | false" });
  review.syncTask(cx);
  review.verifyFreshness(cx); await settle();
  assert.equal(review.current.outdated, null, "setup edits defer invalidation until submit");
  // Cancel restores the snapshot fields and the report stays current and rerunnable.
  click(panel.render(cx), "review-setup-cancel");
  assert.equal(review.showSetup, false);
  assert.equal(review.current.id, "R1", "edit setup did not start a run");
  assert.equal(review.current.outdated, null);
  assert.equal(review.goalState.value(), "Original goal");
  assert.equal(review.criteriaState.value(), "One criterion");
  assert.equal(review.checksState.value(), "Unit tests | true");
  assert.equal(review.afterState.value(), r.tipOid);
  assert.equal(review.task.goal, "Original goal");
  assert.equal(review.scopeMode, "range");
  // Keyboard Escape also cancels the prefilled setup and restores the snapshot.
  click(panel.render(cx), "review-edit-task");
  setInputs(review, { goal: "Escaped goal" });
  review.syncTask(cx);
  const editTree = panel.render(cx);
  byId(editTree, "office-review").handlers.key_down({ key: "escape" }, cx);
  assert.equal(review.showSetup, false);
  assert.equal(review.goalState.value(), "Original goal");
  assert.equal(review.current.outdated, null);
});

await test("Review again pins the Selected range baseline OID when Before is symbolic", async () => {
  const r = makeRepo("range-pin-baseline", { feature: false });
  writeFileSync(join(r.root, "src/b.ts"), "B\n");
  r.git("add", "."); r.git("commit", "-qm", "B");
  const oidB = r.git("rev-parse", "HEAD").trim();
  const { panel, review } = await openPanelFor(r.root);
  setInputs(review, { goal: "Pin selected range baseline", criteria: "Keep earlier commits on rerun", checks: "" });
  click(panel.render(cx), "review-scope-range");
  review.beforeState.set_value("HEAD~1"); review.afterState.set_value("HEAD");
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current.id, "R1");
  assert.equal(review.current.scope.baseRef, "HEAD~1", "reviewed baseline was symbolic");
  assert.equal(review.current.scope.compareBaseOid, r.baseOid);
  assert.equal(review.current.scope.tipOid, oidB);
  assert.ok(review.current.files.some((f) => f.path === "src/b.ts"));
  // New commit C must be reviewed against pinned A, keeping B's file too.
  writeFileSync(join(r.root, "src/c.ts"), "C\n");
  r.git("add", "."); r.git("commit", "-qm", "C");
  const oidC = r.git("rev-parse", "HEAD").trim();
  click(panel.render(cx), "review-again"); await settle();
  const second = review.current;
  assert.equal(second.id, "R2");
  assert.equal(second.scope.baseRef, r.baseOid, "rerun uses pinned baseline commit OID");
  assert.equal(second.scope.compareBaseOid, r.baseOid, "HEAD~1 did not re-resolve to B");
  assert.equal(second.scope.tipOid, oidC);
  assert.equal(second.scope.tipRef, "HEAD");
  assert.ok(second.files.some((f) => f.path === "src/b.ts"), "B file is kept on rerun");
  assert.ok(second.files.some((f) => f.path === "src/c.ts"), "C file is included on rerun");
  assert.equal(review.beforeState.value(), r.baseOid);
  assert.equal(review.afterState.value(), "HEAD");
});

await test("Blocked Review again fallback setup preserves the pinned Selected range baseline", async () => {
  const r = makeRepo("range-pin-blocked", { feature: false });
  writeFileSync(join(r.root, "src/b.ts"), "B\n");
  r.git("add", "."); r.git("commit", "-qm", "B");
  const { panel, review } = await openPanelFor(r.root);
  setInputs(review, { goal: "Pin selected range baseline on fallback", criteria: "Blocked retry keeps OID", checks: "" });
  click(panel.render(cx), "review-scope-range");
  review.beforeState.set_value("HEAD~1"); review.afterState.set_value("HEAD");
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current.scope.baseRef, "HEAD~1");
  writeFileSync(join(r.root, "src/c.ts"), "C\n");
  r.git("add", "."); r.git("commit", "-qm", "C");
  const oidC = r.git("rev-parse", "HEAD").trim();
  writeFileSync(join(r.root, "dirty-range.txt"), "local\n");
  click(panel.render(cx), "review-again"); await settle();
  assert.equal(review.current.id, "R1", "blocked rerun keeps current report");
  assert.equal(review.showSetup, true);
  assert.match(review.formError, /Local changes are present/);
  assert.equal(review.beforeState.value(), r.baseOid, "fallback setup keeps pinned baseline OID");
  assert.equal(review.afterState.value(), "HEAD");
  assert.ok(review.resolved, "resolved card stays available");
  assert.ok(review.resolved.files.some((f) => f.path === "src/b.ts"));
  assert.ok(review.resolved.files.some((f) => f.path === "src/c.ts"));
  const tree = panel.render(cx);
  click(tree, "review-committed-only");
  click(panel.render(cx), "review-start"); await settle();
  const second = review.current;
  assert.equal(second.id, "R2");
  assert.equal(second.scope.compareBaseOid, r.baseOid);
  assert.equal(second.scope.tipOid, oidC);
  assert.equal(second.scope.baseRef, r.baseOid);
  assert.equal(second.scope.committedOnly, true);
  assert.deepEqual(second.scope.exclusions.map((e) => e.path), ["dirty-range.txt"]);
  assert.ok(second.files.some((f) => f.path === "src/b.ts"));
  assert.ok(second.files.some((f) => f.path === "src/c.ts"));
});

await test("In-flight freshness check ignores setup draft and Cancel does not leave the report outdated", async () => {
  const r = makeRepo("fresh-edit-race");
  const { panel, review } = await openPanelFor(r.root);
  setInputs(review, { goal: "Original goal", criteria: "Original criterion", checks: "" });
  click(panel.render(cx), "review-scope-range");
  review.beforeState.set_value(r.baseOid); review.afterState.set_value(r.tipOid);
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current.id, "R1");
  const delayed = interceptExec((cmd, args) => cmd === "git" && args.includes("status"));
  try {
    // Hold the final status read of a freshness check started before Edit.
    review.verifyFreshness(cx);
    await waitEntered(delayed);
    click(panel.render(cx), "review-edit-task");
    setInputs(review, { goal: "Edited draft goal" });
    review.syncTask(cx);
    assert.equal(review.showSetup, true);
    // Let the check finish while setup is open; its late result must use the
    // persisted task snapshot and not mark the report outdated.
    delayed.release();
    await settle();
    assert.equal(review.current.outdated, null, "in-flight freshness ignores setup draft");
    click(panel.render(cx), "review-setup-cancel");
    assert.equal(review.showSetup, false);
    assert.equal(review.goalState.value(), "Original goal");
    assert.equal(review.current.id, "R1");
    assert.equal(review.current.outdated, null, "Cancel does not leave a stale Outdated mark");
  } finally { delayed.restore(); await settle(); }
});

await test("Cancel during scope resolution discards the late start result", async () => {
  const r = makeRepo("start-cancel-race");
  const { panel, review } = await openPanelFor(r.root);
  setInputs(review, { goal: "Cancel in-flight start", criteria: "Keep current report", checks: "" });
  click(panel.render(cx), "review-scope-range");
  review.beforeState.set_value(r.baseOid); review.afterState.set_value(r.tipOid);
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current.id, "R1");
  const delayed = interceptExec((cmd, args) => cmd === "git" && args.includes("--is-ancestor"));
  try {
    click(panel.render(cx), "review-edit-task");
    click(panel.render(cx), "review-start");
    await waitEntered(delayed);
    assert.equal(review.starting, true);
    const tree = panel.render(cx);
    click(tree, "review-setup-cancel");
    assert.equal(review.showSetup, false);
    assert.equal(review.starting, false);
    delayed.release();
    await settle();
    assert.equal(review.current.id, "R1", "late start result does not replace the report");
    assert.equal(review.runCounter, 1);
    assert.equal(review.previous, null);
    assert.equal(review.showSetup, false);
    assert.equal(review.formError, null);
  } finally { delayed.restore(); await settle(); }
});

await test("Escape cancels an in-flight Start or one-click rerun without replacing the report", async () => {
  const r = makeRepo("start-escape-race");
  const { panel, review } = await openPanelFor(r.root);
  setInputs(review, { goal: "Escape in-flight start", criteria: "Keep current report", checks: "" });
  click(panel.render(cx), "review-scope-range");
  review.beforeState.set_value(r.baseOid); review.afterState.set_value(r.tipOid);
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current.id, "R1");
  const delayed1 = interceptExec((cmd, args) => cmd === "git" && args.includes("status"));
  try {
    click(panel.render(cx), "review-edit-task");
    let tree = panel.render(cx);
    assert.equal(byId(tree, "review-start").props.accessibility_label[0], "Start new run");
    click(tree, "review-start");
    await waitEntered(delayed1);
    assert.equal(review.starting, true);
    tree = panel.render(cx);
    byId(tree, "office-review").handlers.key_down({ key: "escape" }, cx);
    assert.equal(review.showSetup, false);
    assert.equal(review.starting, false);
    delayed1.release();
    await settle();
    assert.equal(review.current.id, "R1");
    assert.equal(review.runCounter, 1);
    assert.equal(review.previous, null);
    assert.equal(review.showSetup, false);
  } finally { delayed1.restore(); await settle(); }
  const delayed2 = interceptExec((cmd, args) => cmd === "git" && args.includes("--is-ancestor"));
  try {
    click(panel.render(cx), "review-again");
    await waitEntered(delayed2);
    assert.equal(review.starting, true);
    const tree = panel.render(cx);
    byId(tree, "office-review").handlers.key_down({ key: "escape" }, cx);
    assert.equal(review.starting, false);
    assert.equal(review.showSetup, false);
    assert.equal(panel.reviewOpen, true, "Escape during a rerun keeps the report open");
    delayed2.release();
    await settle();
    assert.equal(review.current.id, "R1");
    assert.equal(review.runCounter, 1);
    assert.equal(review.previous, null);
  } finally { delayed2.restore(); await settle(); }
});

await test("Setup stays scannable and operable at narrow and wide widths with many branches", async () => {
  const r = makeRepo("setup-widths", { feature: false });
  r.git("switch", "-q", "-c", "feature");
  writeFileSync(join(r.root, "src/feature.ts"), "feature\n");
  r.git("add", "."); r.git("commit", "-qm", "feature work");
  for (let i = 1; i <= 20; i++) r.git("branch", `topic/${String(i).padStart(2, "0")}`);
  const { panel, review } = await openPanelFor(r.root, { known: [{ key: "claude", name: "Claude Code", installed: true }] });
  const savedProps = H.currentProps;
  try {
    for (const aurora of [true, false]) {
      H.currentProps = { folder: r.root, tab: "changes", aurora };
      for (const width of [320, 620]) {
        panel.panelWidth = width;
        const tree = panel.render(cx);
        assert.ok(byId(tree, "review-setup"));
        for (const id of ["review-step-scope", "review-step-task", "review-step-start", "review-start", "review-suggest", "review-agent-toggle"]) {
          assert.ok(byId(tree, id), `${id} at ${width}/${aurora}`);
        }
        const startBtn = byId(tree, "review-start");
        assert.ok(startBtn.handlers.click && startBtn.props.accessibility_label?.[0]);
        const setupText = allText(tree).join(" ");
        assert.match(setupText, /Local branches:/);
        assert.match(setupText, /\+\d+ more/, "long branch list is capped");
        assert.equal(setupText.includes("topic/20"), false, "capped branch list omits later branches");
        // Optional agent analysis expands/collapses behind its labelled toggle.
        click(panel.render(cx), "review-agent-toggle");
        let expanded = panel.render(cx);
        assert.ok(byId(expanded, "review-agent-preview"));
        assert.match(allText(expanded).join(" "), /Hide agent analysis/);
        click(panel.render(cx), "review-agent-toggle");
        const collapsed = panel.render(cx);
        assert.equal(byId(collapsed, "review-agent-preview"), undefined);
        assert.match(allText(collapsed).join(" "), /Optional: agent analysis/);
        // Start validates the form at this width without leaving setup.
        click(panel.render(cx), "review-start"); await settle();
        assert.ok(byId(panel.render(cx), "review-form-error"));
      }
    }
  } finally { H.currentProps = savedProps; }
});

await test("Start re-resolves refs and worktree state on retry instead of trusting a cached card", async () => {
  // Empty comparison followed by a new commit on the moving tip resolves fresh.
  const r = makeRepo("retry-refs", { feature: false });
  r.git("switch", "-q", "-c", "feature");
  const { panel, review } = await openPanelFor(r.root);
  setInputs(review, { goal: "Retry refs", criteria: "Criterion", checks: "" });
  click(panel.render(cx), "review-scope-range");
  review.beforeState.set_value(r.baseOid); review.afterState.set_value("feature");
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.current, null);
  assert.match(review.formError, /Empty comparison/);
  assert.ok(review.resolved && review.resolved.files.length === 0, "empty resolved card is shown");
  writeFileSync(join(r.root, "src/new.ts"), "new file\n");
  r.git("add", "."); r.git("commit", "-qm", "new commit on feature");
  click(panel.render(cx), "review-start"); await settle();
  assert.ok(review.current, "retry starts once the moving tip resolves to new files");
  assert.equal(review.current.scope.tipOid, r.git("rev-parse", "feature").trim());
  assert.ok(review.current.files.some((f) => f.path === "src/new.ts"));

  // A worktree change after resolution invalidates the cached card and the
  // Committed-range choice made for the earlier state.
  const r2 = makeRepo("retry-worktree");
  const { panel: p2, review: review2 } = await openPanelFor(r2.root);
  setInputs(review2, { goal: "Retry worktree", criteria: "Criterion", checks: "" });
  click(p2.render(cx), "review-scope-task");
  review2.startState.set_value(r2.baseOid); review2.finishState.set_value(r2.tipOid);
  click(p2.render(cx), "review-start"); await settle();
  assert.equal(review2.current, null);
  assert.match(review2.formError, /Confirm that these changes belong to this task/);
  assert.ok(review2.resolved && review2.resolved.exclusions.length === 0);
  writeFileSync(join(r2.root, "late-untracked.txt"), "local\n");
  click(p2.render(cx), "review-ownership");
  click(p2.render(cx), "review-start"); await settle();
  assert.equal(review2.current, null, "fresh status blocks the stale clean resolution");
  assert.match(review2.formError, /Local changes are present/);
  assert.ok(review2.resolved.exclusions.some((e) => e.path === "late-untracked.txt"));
  let tree2 = p2.render(cx);
  assert.ok(byId(tree2, "review-dirty"));
  click(tree2, "review-committed-only");
  click(p2.render(cx), "review-start"); await settle();
  assert.ok(review2.current, "committed range only starts after fresh resolution");
  assert.deepEqual(review2.current.scope.exclusions.map((e) => e.path), ["late-untracked.txt"]);
});

await test("Branch scope records target tip and integration untested; rewrite shortcut explained", async () => {
  const r = makeRepo("branchy", { feature: false });
  const initBase = r.git("rev-parse", "HEAD").trim();
  r.git("switch", "-q", "-c", "feature");
  writeFileSync(join(r.root, "src/feature.ts"), "feature\n");
  r.git("add", "."); r.git("commit", "-qm", "feature work");
  const featureTip = r.git("rev-parse", "HEAD").trim();
  r.git("switch", "-q", "main");
  writeFileSync(join(r.root, "src/main.ts"), "main later\n");
  r.git("add", "."); r.git("commit", "-qm", "main advances");
  const mainTip = r.git("rev-parse", "HEAD").trim();
  const { panel, review } = await openPanelFor(r.root);
  assert.equal(review.root, r.root);
  setInputs(review, { goal: "Add feature", criteria: "Feature works", checks: "Optional check | true" });
  review.scopeMode = "branch";
  review.baseState.set_value("main"); review.tipState.set_value("feature");
  // A dirty worktree blocks Start and keeps the resolved target card visible inline.
  writeFileSync(join(r.root, "dirty.txt"), "local draft\n");
  click(panel.render(cx), "review-start"); await settle();
  let tree = panel.render(cx);
  assert.equal(review.current, null);
  assert.match(review.formError, /Local changes are present/);
  assert.ok(byId(tree, "review-resolved"));
  assert.ok(byId(tree, "review-resolved-target"));
  assert.match(allText(tree).join(" "), /Integration with/);
  click(tree, "review-committed-only");
  click(panel.render(cx), "review-start"); await settle();
  const current = review.current;
  assert.equal(current.scope.targetTipOid, mainTip);
  assert.equal(current.scope.compareBaseOid, initBase);
  assert.equal(current.scope.integrationUntested, true);
  assert.equal(current.scope.committedOnly, true);
  rmSync(join(r.root, "dirty.txt"));
  panel.render(cx);
  const report = review.lastReport;
  assert.equal(report.verdict, "Incomplete");
  assert.ok(report.gaps.some((g) => g.kind === "integration"));
  // Rewrite history on feature, then rerun: comparison rebuilt and explained.
  r.git("switch", "-q", "feature");
  r.git("reset", "-q", "--hard", "HEAD~1");
  writeFileSync(join(r.root, "src/feature.ts"), "feature rewritten\n");
  r.git("add", "."); r.git("commit", "-qm", "rewritten feature");
  click(panel.render(cx), "review-again"); await settle();
  assert.equal(review.current.id, "R2");
  assert.equal(review.current.historyRewrite, true);
  assert.equal(review.current.previousDelta, null);
  click(panel.render(cx), "review-section-overview");
  tree = panel.render(cx);
  assert.ok(byId(tree, "review-history-rewrite"));
  assert.match(allText(tree).join(" "), /History was rewritten/);
  assert.match(allText(tree).join(" "), /shortcut is unavailable/);
});

await test("Narrow and wide layouts across styles keep actions labelled, keyboard reachable and focus-return state", async () => {
  const { panel, review } = r1;
  const savedProps = H.currentProps;
  try {
    for (const aurora of [true, false]) {
      H.currentProps = { folder: r1.root, tab: "changes", aurora };
      for (const width of [280, 720]) {
        review.selectedFinding = review.current.findings[0]?.id ?? null;
        panel.panelWidth = width;
        panel.render(cx).handlers.size_change?.({ width }, cx);
        const tree = panel.render(cx);
        assert.ok(byId(tree, "review-verdict"), `verdict at ${width}/${aurora}`);
        assert.ok(byId(tree, "review-main-risk") && byId(tree, "review-next-action"));
        for (const id of ["review-section-overview", "review-section-findings", "review-section-changes", "review-section-checks", "review-section-feedback"]) {
          const n = byId(tree, id);
          assert.ok(n && n.props.accessibility_label?.[0] && n.handlers.click, `${id} at ${width}`);
          assert.ok(allText(n).join(" ").length > 0, "visible section text label");
        }
        // Keyboard sections and finding navigation; Escape returns to Changes only from overview focus path.
        byId(tree, "office-review").handlers.key_down({ key: "2" }, cx);
        assert.equal(review.section, "findings");
        const findTree = panel.render(cx);
        if (width >= 620) {
          const row = byId(findTree, "review-finding-detail");
          assert.ok(row, "wide layout shows list beside detail");
        }
        review.selectedFinding = review.current.findings[0]?.id;
        const keys = review.onKey;
        assert.equal(typeof keys, "function");
        // Focus/selection persists across a diff return.
        const selected = review.selectedFinding;
        click(panel.render(cx), "review-section-changes");
        const changes = panel.render(cx);
        const file = byId(changes, "review-file-src/export.ts");
        assert.ok(file && file.props.accessibility_label?.[0]);
        file.handlers.click({ click_count: 1 }, cx);
        assert.equal(review.selectedFile, "src/export.ts");
        review.selectFinding(selected, cx);
        assert.equal(review.selectedFinding, selected);
        // Return focus handle remains tracked.
        assert.ok(review.handle);
      }
    }
  } finally { H.currentProps = savedProps; }
});

await test("A dirty worktree refuses a trusted check record and flags the report outdated", async () => {
  const r = makeRepo("dirty-check");
  const { panel, review } = await openPanelFor(r.root);
  setInputs(review, { goal: "Check dirty worktree", criteria: "One criterion", checks: "Check | true" });
  click(panel.render(cx), "review-scope-range");
  review.beforeState.set_value(r.baseOid); review.afterState.set_value(r.tipOid);
  click(panel.render(cx), "review-start"); await settle();
  assert.equal(review.records.length, 0);
  writeFileSync(join(r.root, "src/app.ts"), readFileSync(join(r.root, "src/app.ts"), "utf8") + "unrecorded edit\n");
  click(panel.render(cx), "review-section-checks");
  click(panel.render(cx), "review-check-run-K1"); await settle();
  assert.equal(review.records.length, 0, "no trusted record from a dirty worktree");
  assert.ok(review.current.outdated, "worktree content changing mid-run flags the report outdated");
  const tree = panel.render(cx);
  assert.ok(byId(tree, "review-outdated"));
  assert.match(allText(tree).join(" "), /Check not run: review inputs changed/);
  assert.ok(readFileSync(join(r.root, "src/app.ts"), "utf8").endsWith("unrecorded edit\n"), "review never discards local edits");
});

await test("Coverage probes every listed path up to the 500-file limit", async () => {
  const r = makeRepo("probe-limit", { feature: false });
  r.git("switch", "-q", "-c", "feature");
  mkdirSync(join(r.root, "many"), { recursive: true });
  for (let i = 1; i <= 201; i++) writeFileSync(join(r.root, `many/f${String(i).padStart(3, "0")}.txt`), `file ${i}\n`);
  r.git("add", "."); r.git("commit", "-qm", "many files");
  const tip = r.git("rev-parse", "HEAD").trim();
  const { panel, review } = await openPanelFor(r.root);
  setInputs(review, { goal: "Many files", criteria: "Coverage", checks: "Check | true" });
  click(panel.render(cx), "review-scope-range");
  review.beforeState.set_value(r.baseOid); review.afterState.set_value(tip);
  const realExec = H.exec;
  H.exec = async (cmd, args, opts) => {
    if (cmd === "git" && args.includes("--literal-pathspecs") && args.includes("many/f201.txt"))
      return { code: 128, stdout: "", stderr: "fatal: unreadable patch" };
    return realExec(cmd, args, opts);
  };
  try {
    click(panel.render(cx), "review-start"); await settle();
  } finally { H.exec = realExec; }
  assert.ok(review.resolved, "start resolved the scope before collecting coverage");
  assert.equal(review.resolved.files.length, 201);
  const gap = review.resolved.gaps.find((g) => g.path === "many/f201.txt");
  assert.ok(gap, "the 201st path must be probed and reported, not skipped");
  assert.equal(gap.kind, "unreadable");
});

await test("Review pins the focused machine/folder pair and rejects remote opening and execution", async () => {
  const r = makeRepo("remote-review");
  // Build a panel on a local repo first so its cached root/on are local.
  const local = await openPanelFor(r.root);
  const panel = new Panel();
  H.currentProps = { folder: r.root, tab: "changes" };
  panel.init(cx); await settle();
  assert.equal(panel.root, r.root);
  // Focus moves to another machine without refreshing the cached root.
  H.spaces = [{ id: "sp1", active: true, machine: "remote-box", folder: "/remote/work", tabs: [{ id: "tb1", name: "1", active: true }] }];
  H.panes = [{ pane: "p1", tab: "tb1", terminal: "t1", cwd: "/remote/work", focused: true }];
  H.focused = { space: "sp1", tab: "tb1", pane: "p1", terminal: "t1", cwd: "/remote/work" };
  H.currentProps = { tab: "changes" };
  let calls = 0;
  const realExec = H.exec;
  H.exec = async (...args) => { calls++; return realExec(...args); };
  try {
    panel.openReview(cx); await settle();
  } finally { H.exec = realExec; }
  assert.equal(panel.review.cwd, "/remote/work", "uses the focused folder, not the stale local root");
  assert.equal(panel.review.on, "remote-box");
  assert.equal(panel.review.root, null, "remote repository was not opened");
  assert.match(panel.review.repoError, /only on this machine/i);
  assert.equal(calls, 0, "no git command reaches the remote machine");
  H.currentProps = { folder: r.root, tab: "changes" };
  const tree = panel.render(cx);
  assert.ok(byId(tree, "review-repo-error"));

  // Even a pinned review whose machine binding is remote refuses to execute checks.
  const r2 = makeRepo("remote-exec");
  const { panel: p2, review } = await openPanelFor(r2.root);
  setInputs(review, { goal: "Check", criteria: "Criterion", checks: "Check | true" });
  click(p2.render(cx), "review-scope-range");
  review.beforeState.set_value(r2.baseOid); review.afterState.set_value(r2.tipOid);
  click(p2.render(cx), "review-start"); await settle();
  assert.ok(review.current);
  review.on = "remote-box";
  let shellCalls = 0;
  H.exec = async (cmd, args, opts) => { if (cmd === "sh") shellCalls++; return realExec(cmd, args, opts); };
  try {
    click(p2.render(cx), "review-section-checks");
    click(p2.render(cx), "review-check-run-K1"); await settle();
  } finally { H.exec = realExec; }
  assert.equal(shellCalls, 0, "no remote shell execution");
  assert.equal(review.records.length, 0);
  assert.match(review.checkNote?.text ?? "", /only on this machine/i);
});

await test("Review diff failure explains before offering the live file", async () => {
  const savedProps = H.currentProps, savedView = H.shared["office-files.view"], realExec = H.exec;
  H.currentProps = { role: "diff", space: "sp1" };
  H.shared["office-files.view"] = { sp1: { tab: "tbR", item: { area: "review", base: r1.baseOid, tip: r1.tipOid, path: "src/export.ts", lineRange: null }, source: { root: r1.root, on: null }, at: 777 } };
  H.exec = async (cmd, args, opts) => {
    if (cmd === "git" && args.includes("diff") && args.includes(r1.baseOid)) return { code: 128, stdout: "", stderr: "fatal: bad revision" };
    return realExec(cmd, args, opts);
  };
  try {
    const view = new DiffView();
    view.init(cx); await settle();
    assert.ok(view.error, "revision error recorded");
    const tree = view.render(cx);
    assert.ok(allText(tree).join(" ").includes("fatal: bad revision"), "says revision could not be loaded");
    assert.ok(byId(tree, "gc-diff-live"), "only now offers the live file");
    H.shared["office-files.ask"] = null;
    click(tree, "gc-diff-live");
    assert.equal(H.shared["office-files.ask"].path, "src/export.ts");
  } finally { H.exec = realExec; H.currentProps = savedProps; H.shared["office-files.view"] = savedView; }
});

await test("One-click Suggest review prefills scope, goal, criteria and checks with provenance from exact-repo context", async () => {
  const r = makeSuggestRepo("suggest-repo");
  const home = join(base, "home-suggest");
  mkdirSync(home, { recursive: true });
  const projectDir = C.claudeProjectDir(home, r.root);
  const nowSec = Math.floor(Date.now() / 1000);
  writeSessionFile(projectDir, "relevant.jsonl", [
    { type: "user", cwd: r.root, sessionId: "relevant111", message: { role: "user", content: "Export filtered orders as CSV.\nKeep the filters and hide staff notes." } },
    { type: "assistant", cwd: r.root, sessionId: "relevant111", message: { role: "assistant", content: [
      { type: "thinking", thinking: "HIDDEN_THOUGHT" },
      { type: "text", text: "The exporter in mods/office-files/changes/export.ts and the toolbar need the same filter." },
      { type: "tool_use", name: "Shell", input: { command: "echo SECRET_TOOL" } },
    ] } },
  ], nowSec - 300);
  writeSessionFile(projectDir, "irrelevant.jsonl", [
    { type: "user", cwd: r.root, sessionId: "irrelevant222", message: { role: "user", content: "Update the billing invoice PDF colors." } },
  ], nowSec - 100);
  writeSessionFile(projectDir, "other.jsonl", [
    { type: "user", cwd: "/work/other-repo", sessionId: "other999", message: { role: "user", content: "Export filtered orders as CSV mods/office-files/changes/export.ts LEAK_OTHER_REPO" } },
  ], nowSec - 50);
  writeSessionFile(projectDir, "self.jsonl", [
    { type: "user", cwd: r.root, sessionId: "self999", message: { role: "user", content: `${C.SESSION_MARKER} Export filtered orders as CSV mods/office-files/changes/export.ts LEAK_SELF` } },
  ], nowSec - 10);
  const memDir = C.claudeMemoryDir(home, r.root);
  mkdirSync(memDir, { recursive: true });
  writeFileSync(join(memDir, "MEMORY.md"), "Project memory: keep filters and hide staff notes.\nAPI token = sk-abcdef1234567890\n");

  const stagedBefore = r.git("diff", "--cached");
  const statusBefore = r.git("status", "--porcelain");
  const { panel, review } = await openPanelFor(r.root, { home });
  assert.equal(review.currentBranch, "feature");
  assert.equal(review.scopeMode, "branch");
  assert.equal(review.baseState.value(), "main", "target branch prefilled from local topology");
  assert.equal(review.tipState.value(), "feature", "tip prefilled with the current branch");
  let providerCalls = 0;
  const commands = [];
  const realExec = H.exec;
  const suggest = async () => {
    H.exec = async (cmd, args, opts) => {
      commands.push([cmd, args]);
      if (cmd === "claude" || cmd === "pi" || (cmd === "sh" && args.some((a) => a === "claude" || a === "pi"))) {
        providerCalls++;
        throw new Error("provider call during local suggest");
      }
      return realExec(cmd, args, opts);
    };
    try {
      click(panel.render(cx), "review-suggest");
      await settle();
    } finally { H.exec = realExec; }
  };
  await suggest();

  assert.equal(providerCalls, 0, "local suggest never calls a provider");
  const tree = panel.render(cx);
  assert.ok(byId(tree, "review-suggestions"));
  assert.equal(review.scopeMode, "branch");
  assert.equal(review.baseState.value(), "main");
  assert.match(review.goalState.value(), /Export filtered orders as CSV/);
  assert.match(review.criteriaState.value(), /Keep the filters and hide staff notes/);
  assert.match(review.checksState.value(), /Tests \| npm test/);
  assert.match(review.checksState.value(), /optional: Lint \| npm run lint/);
  assert.match(review.checksState.value(), /herdr-app check mods\/office-files/);
  assert.equal(review.checksState.value().includes("deploy"), false, "only observed scripts are suggested");
  const visible = allText(tree).join(" ");
  assert.match(visible, /recent relevant Claude Code session/);
  assert.match(visible, /package\.json/);
  assert.match(visible, /LOCAL SUGGESTIONS/);
  assert.ok(review.suggestion.sources.some((s) => s.kind === "diff" && s.label === "mods/office-files/changes/export.ts"));
  // A conflicting-cwd session in the same project folder makes memory ownership ambiguous.
  assert.equal(review.suggestion.sources.some((s) => s.kind === "project-memory"), false, "conflicting cwd session skips project memory");
  assert.ok(review.suggestion.omissions.some((o) => o.kind === "memory" && /ambiguous|conflicting/i.test(o.reason)));
  assert.ok(review.suggestion.sources.some((s) => s.kind === "session" && /relevant/.test(s.label)));
  assert.ok(review.suggestion.sources.some((s) => s.kind === "doc" && s.label === "AGENTS.md"));
  assert.ok(review.suggestion.omissions.some((o) => o.kind === "sensitive"));
  assert.ok(review.suggestion.skippedSessions.some((s) => /not relevant/.test(s.reason)));
  assert.ok(review.suggestion.skippedSessions.some((s) => /self-generated/.test(s.reason)));
  assert.ok(review.suggestion.skippedSessions.some((s) => /not this exact repository|different repository/.test(s.reason)));
  const surface = JSON.stringify({
    goal: review.goalState.value(), criteria: review.criteriaState.value(), checks: review.checksState.value(),
    suggestion: review.suggestion,
  });
  for (const leak of ["LEAK_OTHER_REPO", "LEAK_SELF", "HIDDEN_THOUGHT", "SECRET_TOOL", "sk-abcdef1234567890", "sk-readme1234567890", "jsonhunter2", "dbhunter2", "sk-env1234567890abcd", ".env.example"])
    assert.equal(surface.includes(leak), false, `must not surface ${leak}`);
  // Removing the conflicting-cwd session restores exact-repo memory ownership; the
  // memory secret-like line stays redacted.
  rmSync(join(projectDir, "other.jsonl"));
  await suggest();
  assert.ok(review.suggestion.sources.some((s) => s.kind === "project-memory" && /MEMORY\.md/.test(s.label)), "clean exact-repo project memory is included");
  const memorySurface = JSON.stringify({
    goal: review.goalState.value(), criteria: review.criteriaState.value(), checks: review.checksState.value(),
    suggestion: review.suggestion,
  });
  assert.equal(memorySurface.includes("sk-abcdef1234567890"), false, "memory secret-like line is redacted");
  // Local suggest is read-only: staged/unstaged work is untouched and no Git mutation ran.
  assert.equal(providerCalls, 0, "local suggest never calls a provider");
  assert.equal(r.git("diff", "--cached"), stagedBefore);
  assert.equal(r.git("status", "--porcelain"), statusBefore);
  const mutations = commands.filter(([cmd, args]) => cmd === "git" && args.some((a) => ["add", "stage", "commit", "stash", "reset", "restore", "switch", "checkout", "merge"].includes(a)));
  assert.equal(mutations.length, 0, "suggest never stages, commits or mutates Git");
  assert.equal(review.current, null, "suggestion does not start a run or invent findings/evidence");
  assert.equal(review.records.length, 0);
  // Later local suggest keeps user-edited fields while updating untouched suggestion fields.
  review.goalState.set_value("User edited goal");
  await suggest();
  assert.equal(review.goalState.value(), "User edited goal");
  assert.ok(review.suggestion.kept.includes("goal"));
});

await test("Suggest handles missing docs, manifests, sessions and restricted CLIs gracefully", async () => {
  const r = makeRepo("sparse-repo");
  const home = join(base, "home-sparse");
  mkdirSync(home, { recursive: true });
  const { panel, review } = await openPanelFor(r.root, { home, known: [] });
  click(panel.render(cx), "review-suggest"); await settle();
  assert.ok(review.suggestion, "local fallback still works");
  assert.match(review.goalState.value(), /Assess the changes|Review changes/);
  assert.ok(review.criteriaState.value().trim().length > 0);
  assert.equal(review.checksState.value(), "", "no invented check command");
  assert.ok(review.suggestion.warnings.some((w) => /No check command/i.test(w)));
  assert.ok(review.suggestion.omissions.some((o) => o.kind === "session"));
  assert.equal(review.suggestionError, null);
  let tree = panel.render(cx);
  assert.ok(byId(tree, "review-agent-toggle"), "optional agent analysis toggle is present");
  assert.equal(byId(tree, "review-agent-none"), undefined, "agent analysis details are collapsed by default");
  assert.equal(byId(tree, "review-agent-preview"), undefined);
  click(tree, "review-agent-toggle");
  tree = panel.render(cx);
  assert.ok(byId(tree, "review-agent-none"));
  assert.equal(review.agentProviders.length, 0);
  // Asking for agent preview with no restricted CLI explains why and sends nothing.
  review.prepareAgentPreview(cx); await settle();
  assert.match(review.agentError, /No restricted tool-free CLI|No restricted tool-free/i);
});

await test("Agent analysis requires preview and explicit consent, runs isolated and tool-free, and never creates evidence", async () => {
  const r = makeSuggestRepo("agent-repo");
  const home = join(base, "home-agent");
  mkdirSync(home, { recursive: true });
  const { panel, review } = await openPanelFor(r.root, {
    home,
    known: [
      { key: "claude", name: "Claude Code", installed: true },
      { key: "pi", name: "Pi", installed: true },
      { key: "codex", name: "Codex", installed: true },
      { key: "gemini", name: "Gemini", installed: true },
    ],
  });
  assert.deepEqual(review.agentProviders.map((a) => a.key), ["claude", "pi"]);
  let providerCalls = 0, providerInvocation = null, commandExecCount = 0;
  let providerResponse = JSON.stringify({
    goal: "Agent: export filtered orders as CSV",
    criteria: ["Agent criterion: keep filters", "Agent criterion: hide staff notes"],
    checks: [{ name: "Agent tests", command: "printf 'AGENT_SENTINEL'\n", required: true }],
    scope: { mode: "branch", base: "main", tip: "feature" },
    findings: [{ id: "F1", impact: "blocker", trigger: "invented" }],
    evidence: ["file:mods/office-files/changes/export.ts"],
    records: ["E1"],
    verdict: "Ready for approval",
    testsPassed: true,
  });
  const realExec = H.exec;
  H.exec = async (cmd, args, opts) => {
    if (cmd === "claude" || cmd === "pi" || (cmd === "sh" && args.some((a) => a === "claude" || a === "pi"))) {
      providerCalls++;
      const promptFile = args[3];
      let promptContent = null;
      try { promptContent = readFileSync(promptFile, "utf8"); } catch { /* temp cleanup may race only on failure */ }
      providerInvocation = { cmd, args: [...args], opts, promptFile, promptContent };
      return { code: 0, stdout: providerResponse, stderr: "" };
    }
    if (cmd === "sh" && args.some((a) => String(a).includes("AGENT_SENTINEL"))) commandExecCount++;
    return realExec(cmd, args, opts);
  };
  try {
    let tree = panel.render(cx);
    assert.ok(byId(tree, "review-agent-toggle"));
    assert.equal(byId(tree, "review-agent-preview"), undefined, "agent analysis is collapsed by default");
    click(tree, "review-agent-toggle");
    tree = panel.render(cx);
    assert.ok(byId(tree, "review-agent-preview"), "toggle expands the agent analysis controls");
    click(tree, "review-agent-preview"); await settle();
    assert.equal(providerCalls, 0, "preparing a preview never calls the provider");
    tree = panel.render(cx);
    assert.ok(byId(tree, "review-agent-preview-box"));
    assert.ok(byId(tree, "review-agent-preview-summary"));
    assert.ok(allText(tree).join(" ").includes("Nothing has been sent yet"));
    assert.ok(byId(tree, "review-agent-source-0"));
    assert.ok(byId(tree, "review-agent-consent"));
    assert.ok(byId(tree, "review-agent-prompt"));
    assert.ok(allText(tree).join(" ").includes("package.json"));
    // Without consent the run is refused and nothing is sent.
    review.runAgentAnalysis(cx); await settle();
    assert.equal(providerCalls, 0);
    assert.match(review.agentError, /consent/i);
    assert.equal(review.agentConsent, false);

    click(panel.render(cx), "review-agent-consent");
    assert.equal(review.agentConsent, true);
    click(panel.render(cx), "review-agent-run"); await settle();
    assert.equal(providerCalls, 1);
    assert.ok(providerInvocation.opts.cwd && providerInvocation.opts.cwd !== r.root, "runs in an isolated empty folder");
    assert.equal(existsSync(providerInvocation.opts.cwd), false, "isolated folder cleaned up");
    assert.equal(providerInvocation.args.includes("claude"), true);
    const toolsAt = providerInvocation.args.indexOf("--tools");
    assert.ok(toolsAt >= 0 && providerInvocation.args[toolsAt + 1] === "", "tools disabled");
    assert.ok(providerInvocation.args.includes("--strict-mcp-config"));
    assert.ok(providerInvocation.args.includes("--no-session-persistence"));
    assert.ok(providerInvocation.args.includes("--setting-sources"));
    assert.equal(providerInvocation.args[1], C.AGENT_EXEC);
    assert.match(providerInvocation.args[1], /< "\$f"/, "prompt is piped on stdin");
    assert.ok(providerInvocation.promptFile.startsWith(`${providerInvocation.opts.cwd}/`), "prompt file lives in the isolated folder");
    assert.equal(providerInvocation.args.some((a) => typeof a === "string" && a.includes("You are helping a human")), false, "prompt is not on process argv");
    assert.equal(providerInvocation.args.some((a) => typeof a === "string" && a.includes("sk-env1234567890abcd")), false);
    assert.ok(providerInvocation.promptContent && providerInvocation.promptContent.includes("Return ONLY one JSON object"));
    assert.equal(providerInvocation.promptContent.includes("sk-env1234567890abcd"), false);
    assert.equal(providerInvocation.promptContent.includes("jsonhunter2"), false);
    assert.equal(providerInvocation.promptContent.includes("dbhunter2"), false);

    tree = panel.render(cx);
    assert.match(review.goalState.value(), /Agent: export filtered orders as CSV/);
    assert.match(review.criteriaState.value(), /Agent criterion: keep filters/);
    assert.match(review.checksState.value(), /Agent tests \| printf 'AGENT_SENTINEL'/);
    assert.ok(allText(tree).join(" ").includes("unverified"));
    assert.equal(review.suggestion.kind, "agent");
    assert.equal(review.suggestion.provider.key, "claude");
    assert.ok(review.suggestion.warnings.some((w) => /Ignored non-suggestion fields/.test(w)));
    assert.equal(review.current, null, "agent output did not start a review or add findings");
    assert.equal(review.records.length, 0, "agent output did not create check records");
    assert.equal(review.lastReport, undefined, "no verdict was produced from agent output");
    assert.equal(commandExecCount, 0, "suggested check command was never auto-executed");
    assert.equal(review.task.findings, undefined);
    assert.ok(review.suggestion.criteria.every((c) => !("evidence" in c)));
    assert.ok(review.suggestion.checks.every((c) => !("evidence" in c) && !("result" in c)));

    // Malformed model output leaves previous editable fields unchanged and explains why.
    const goalBefore = review.goalState.value();
    providerResponse = "this is not json";
    click(panel.render(cx), "review-agent-preview"); await settle();
    // Select Pi for the second preview to confirm provider choice is respected.
    click(panel.render(cx), "review-agent-provider-pi");
    click(panel.render(cx), "review-agent-preview"); await settle();
    click(panel.render(cx), "review-agent-consent");
    click(panel.render(cx), "review-agent-run"); await settle();
    assert.equal(providerCalls, 2);
    assert.ok(providerInvocation.args.includes("pi") && providerInvocation.args.includes("--no-tools"));
    assert.ok(providerInvocation.args.includes("--no-context-files") && providerInvocation.args.includes("--no-skills") && providerInvocation.args.includes("--no-mcp"));
    assert.equal(providerInvocation.args.some((a) => typeof a === "string" && a.includes("You are helping a human")), false);
    assert.match(review.agentError, /not valid JSON|did not contain a JSON object|suggestion/i);
    assert.equal(review.goalState.value(), goalBefore);
  } finally { H.exec = realExec; }
});

await test("Late suggestion and agent results are discarded after edits, scope or worktree changes", async () => {
  const r = makeSuggestRepo("late-suggest");
  const home = join(base, "home-late");
  mkdirSync(home, { recursive: true });
  const { panel, review } = await openPanelFor(r.root, { home });
  const prefilledBase = review.baseState.value();
  assert.equal(prefilledBase, "main");
  const realExec = H.exec;
  let release = null, reachedResolve = null;
  const reached = new Promise((resolve) => { reachedResolve = resolve; });
  let gated = false;
  H.exec = async (cmd, args, opts) => {
    if (!gated && cmd === "git" && args.includes("ls-tree")) {
      gated = true;
      await new Promise((resolve) => { release = resolve; reachedResolve(); });
    }
    return realExec(cmd, args, opts);
  };
  try {
    click(panel.render(cx), "review-suggest");
    await reached;
    review.goalState.set_value("User typed goal while reading");
    review.scopeMode = "range";
    release();
    await settle();
  } finally { H.exec = realExec; }
  assert.equal(review.suggestion, null);
  assert.match(review.suggestNote, /changed.*nothing was applied/i);
  assert.equal(review.goalState.value(), "User typed goal while reading");
  assert.equal(review.baseState.value(), prefilledBase, "stale scope suggestion did not overwrite prefilled scope");
  assert.equal(review.scopeMode, "range");

  const r2 = makeSuggestRepo("late-worktree");
  const { panel: panel2, review: review2 } = await openPanelFor(r2.root, { home: join(base, "home-late2") });
  let release2 = null, reachedResolve2 = null, gated2 = false;
  const reached2 = new Promise((resolve) => { reachedResolve2 = resolve; });
  H.exec = async (cmd, args, opts) => {
    if (cmd === "sh" && args.some((a) => a === "claude" || a === "pi")) return { code: 0, stdout: "{}", stderr: "" };
    if (!gated2 && cmd === "git" && args.includes("ls-tree")) {
      gated2 = true;
      await new Promise((resolve) => { release2 = resolve; reachedResolve2(); });
    }
    return realExec(cmd, args, opts);
  };
  try {
    click(panel2.render(cx), "review-suggest");
    await reached2;
    writeFileSync(join(r2.root, "untracked-during-suggest.txt"), "changed\n");
    release2();
    await settle();
  } finally { H.exec = realExec; }
  assert.equal(review2.suggestion, null);
  assert.match(review2.suggestNote, /worktree changed/i);

  const r3 = makeSuggestRepo("late-agent");
  const { panel: panel3, review: review3 } = await openPanelFor(r3.root, {
    home: join(base, "home-late3"),
    known: [{ key: "claude", name: "Claude Code", installed: true }],
  });
  click(panel3.render(cx), "review-agent-toggle");
  click(panel3.render(cx), "review-agent-preview"); await settle();
  assert.ok(review3.agentPreview);
  // Changing the range after preview makes it stale: no consent or provider call.
  let calls = 0;
  let releaseAgent = null, reachedAgent = null;
  const reachedAgentP = new Promise((resolve) => { reachedAgent = resolve; });
  H.exec = async (cmd, args, opts) => {
    if (cmd === "claude" || cmd === "pi" || (cmd === "sh" && args.some((a) => a === "claude" || a === "pi"))) {
      calls++;
      if (calls === 1) {
        await new Promise((resolve) => { releaseAgent = resolve; reachedAgent(); });
      }
      return { code: 0, stdout: JSON.stringify({ goal: "Late agent goal", criteria: ["Late criterion"], checks: [] }), stderr: "" };
    }
    return realExec(cmd, args, opts);
  };
  try {
    review3.baseState.set_value("main");
    review3.scopeMode = "range";
    click(panel3.render(cx), "review-agent-consent");
    assert.equal(review3.agentConsent, false, "stale preview cannot be consented to");
    review3.runAgentAnalysis(cx); await settle();
    assert.equal(calls, 0, "stale preview sends nothing");
    assert.match(review3.agentError, /changed since the preview/i);
    // Restore branch scope and prepare a fresh preview for the late-result guard.
    review3.setScopeMode("branch", cx);
    click(panel3.render(cx), "review-agent-preview"); await settle();
    assert.ok(review3.agentPreview);
    click(panel3.render(cx), "review-agent-consent");
    click(panel3.render(cx), "review-agent-run");
    await reachedAgentP;
    writeFileSync(join(r3.root, "untracked-during-agent.txt"), "changed\n");
    releaseAgent();
    await settle();
  } finally { H.exec = realExec; }
  assert.equal(calls, 1, "provider ran once after fresh preview and consent");
  assert.match(review3.agentNote, /changed while analysis ran|late result was discarded/i);
  assert.equal(review3.goalState.value(), "", "late agent suggestion was not applied after worktree changed");
  assert.equal(review3.suggestion, null);
  assert.equal(review3.current, null);
});

await test("Unreadable worktree state never passes suggestion or agent refresh guards", async () => {
  const r = makeSuggestRepo("null-fingerprint");
  const home = join(base, "home-null-fp");
  mkdirSync(home, { recursive: true });
  const { panel, review } = await openPanelFor(r.root, { home, known: [{ key: "claude", name: "Claude Code", installed: true }] });
  const realFp = review.worktreeFingerprint.bind(review);
  review.worktreeFingerprint = async () => null;
  try {
    click(panel.render(cx), "review-suggest"); await settle();
    assert.equal(review.suggestion, null, "null fingerprint blocks local suggestion");
    assert.match(review.suggestNote, /worktree/i);
    click(panel.render(cx), "review-agent-toggle");
    click(panel.render(cx), "review-agent-preview"); await settle();
    assert.equal(review.agentPreview, null, "null fingerprint blocks preview preparation");
    assert.match(review.agentNote, /worktree/i);
  } finally { review.worktreeFingerprint = realFp; }
  // A valid preview followed by an unreadable worktree refuses to send anything.
  click(panel.render(cx), "review-agent-preview"); await settle();
  assert.ok(review.agentPreview, "preview prepared with a readable worktree");
  click(panel.render(cx), "review-agent-consent");
  assert.equal(review.agentConsent, true);
  review.worktreeFingerprint = async () => null;
  let isolatedCalls = 0;
  const realExec = H.exec;
  H.exec = async (cmd, args, opts) => {
    if (cmd === "sh" && args[1] === C.MAKE_ISOLATED_DIR) isolatedCalls++;
    return realExec(cmd, args, opts);
  };
  try {
    click(panel.render(cx), "review-agent-run"); await settle();
  } finally { H.exec = realExec; review.worktreeFingerprint = realFp; }
  assert.equal(isolatedCalls, 0, "null worktree fingerprint blocks the provider run");
  assert.match(review.agentNote, /changed after preview|worktree/i);
});

await test("Sensitive oldPath on a rename is excluded from patch reads, context and prompt", async () => {
  const root = join(base, "rename-sensitive");
  mkdirSync(join(root, "src"), { recursive: true });
  const git = (...a) => execFileSync("git", a, { cwd: root, env, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  // Mostly unchanged content so Git detects a rename (R) rather than delete+add.
  const envLines = ["SECRET_RENAME_CONTENT=keepout", ...Array.from({ length: 10 }, (_, i) => `ENV_OPTION_${i}=value_${i}`)];
  writeFileSync(join(root, ".env"), envLines.join("\n") + "\n");
  writeFileSync(join(root, "src/app.ts"), "one\ntwo\n");
  git("add", "."); git("commit", "-qm", "init");
  git("switch", "-qc", "feature");
  git("mv", ".env", "config.txt");
  const renamedLines = envLines.slice();
  renamedLines[1] = "RENAMED_CONTENT=keepout";
  writeFileSync(join(root, "config.txt"), renamedLines.join("\n") + "\n");
  writeFileSync(join(root, "src/app.ts"), "one\nchanged\n");
  git("add", "."); git("commit", "-qm", "rename env config");
  const home = join(base, "home-rename");
  mkdirSync(home, { recursive: true });
  const { panel, review } = await openPanelFor(root, { home });
  const gitCommands = [];
  const realExec = H.exec;
  H.exec = async (cmd, args, opts) => {
    if (cmd === "git") gitCommands.push(args);
    if (cmd === "claude" || cmd === "pi" || (cmd === "sh" && args.some((a) => a === "claude" || a === "pi")))
      throw new Error("provider call during local suggest");
    return realExec(cmd, args, opts);
  };
  try {
    click(panel.render(cx), "review-suggest"); await settle();
  } finally { H.exec = realExec; }
  assert.ok(review.suggestion, "normal changes still produce suggestions");
  const surface = JSON.stringify(review.suggestion);
  assert.equal(surface.includes("SECRET_RENAME_CONTENT"), false);
  assert.equal(surface.includes("RENAMED_CONTENT"), false);
  assert.equal(surface.includes(".env"), false, "sensitive oldPath is not surfaced");
  assert.equal(surface.includes("config.txt"), false, "renamed sensitive path is not in sources");
  assert.equal(review.suggestion.sources.some((s) => s.label === "config.txt" || s.label === ".env"), false);
  assert.ok(review.suggestion.omissions.some((o) => o.kind === "sensitive" && /rename source/.test(o.reason)));
  const sensitivePatchReads = gitCommands.filter((args) => args.includes("--literal-pathspecs") && (args.includes("config.txt") || args.includes(".env")));
  assert.equal(sensitivePatchReads.length, 0, "sensitive rename patch is never read");
  assert.ok(gitCommands.some((args) => args.includes("--literal-pathspecs") && args.includes("src/app.ts")), "normal patch still read");
});

await test("Sensitive renames into docs or manifests never leak through doc, manifest or bundle reads", async () => {
  const root = join(base, "rename-doc-manifest");
  mkdirSync(join(root, "src"), { recursive: true });
  mkdirSync(join(root, "private"), { recursive: true });
  const git = (...a) => execFileSync("git", a, { cwd: root, env, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  writeFileSync(join(root, "private/notes.md"), "# Notes\nSYNTHETIC_PRIVATE_README_MARKER\n");
  writeFileSync(join(root, "private/pkg.json"), "{\n  \"name\": \"private-pkg\",\n  \"note\": \"SYNTHETIC_PRIVATE_MANIFEST_MARKER\"\n}\n");
  writeFileSync(join(root, "src/app.ts"), "one\ntwo\n");
  git("add", "."); git("commit", "-qm", "init");
  git("switch", "-qc", "feature");
  git("mv", "private/notes.md", "README.md");
  git("mv", "private/pkg.json", "package.json");
  writeFileSync(join(root, "src/app.ts"), "one\nchanged\n");
  git("add", "."); git("commit", "-qm", "move private docs and manifest");
  const home = join(base, "home-rename-doc");
  mkdirSync(home, { recursive: true });
  const { panel, review } = await openPanelFor(root, { home });
  const gitCommands = [];
  const realExec = H.exec;
  H.exec = async (cmd, args, opts) => {
    if (cmd === "git") gitCommands.push(args);
    if (cmd === "claude" || cmd === "pi" || (cmd === "sh" && args.some((a) => a === "claude" || a === "pi")))
      throw new Error("provider call during local suggest");
    return realExec(cmd, args, opts);
  };
  try {
    click(panel.render(cx), "review-suggest"); await settle();
  } finally { H.exec = realExec; }
  assert.ok(review.suggestion, "normal changes still produce suggestions");
  const surface = JSON.stringify(review.suggestion);
  assert.equal(surface.includes("SYNTHETIC_PRIVATE_README_MARKER"), false);
  assert.equal(surface.includes("SYNTHETIC_PRIVATE_MANIFEST_MARKER"), false);
  assert.equal(review.suggestion.sources.some((s) => s.label === "README.md" || s.label === "package.json"), false, "renamed sensitive targets are not sources");
  assert.ok(review.suggestion.omissions.some((o) => o.kind === "sensitive" && /rename source/.test(o.reason)));
  const namedReads = gitCommands.filter((args) => args.some((a) => typeof a === "string" && (a.includes("README.md") || a.includes("package.json"))));
  assert.equal(namedReads.length, 0, "neither renamed name is read for docs, manifests or patches");
  const bundle = C.buildAgentBundle({
    scope: { files: [
      { path: "README.md", oldPath: "private/notes.md", status: "R" },
      { path: "package.json", oldPath: "private/pkg.json", status: "R" },
    ] },
    docs: [{ path: "README.md", text: "SYNTHETIC_PRIVATE_README_MARKER" }],
    manifests: { packageJson: "{\"note\":\"SYNTHETIC_PRIVATE_MANIFEST_MARKER\"}" },
    omitted: [],
  }, { provider: "claude" });
  assert.equal(bundle.prompt.includes("SYNTHETIC_PRIVATE_README_MARKER"), false, "bundle filters sensitive doc rename");
  assert.equal(bundle.prompt.includes("SYNTHETIC_PRIVATE_MANIFEST_MARKER"), false, "bundle filters sensitive manifest rename");
  assert.equal(bundle.sources.some((s) => s.label === "README.md" || s.label === "package.json"), false);
});

await test("Slug collisions and conflicting cwd sessions skip memory and reject conflicting sessions", async () => {
  const r = makeRepo("slug-collision");
  const home = join(base, "home-slug");
  mkdirSync(home, { recursive: true });
  const projectDir = C.claudeProjectDir(home, r.root);
  const nowSec = Math.floor(Date.now() / 1000);
  writeSessionFile(projectDir, "exact.jsonl", [
    { type: "user", cwd: r.root, sessionId: "exact1234", message: { role: "user", content: "Export filtered orders as CSV and keep the filters." } },
    { type: "assistant", cwd: r.root, sessionId: "exact1234", message: { role: "assistant", content: [{ type: "text", text: "Exporter work is in src/export.ts." }] } },
  ], nowSec - 200);
  writeSessionFile(projectDir, "other.jsonl", [
    { type: "user", cwd: "/work/other-repo", sessionId: "other999", message: { role: "user", content: "Export filtered orders as CSV src/export.ts LEAK_OTHER_SLUG" } },
  ], nowSec - 100);
  // Metadata head sees the exact cwd first line; the full session later has a conflicting cwd.
  const conflicting = [
    JSON.stringify({ type: "user", cwd: r.root, sessionId: "conflict1", message: { role: "user", content: "Export filtered orders as CSV src/export.ts" } }),
    JSON.stringify({ type: "user", cwd: "/work/conflicting-repo", sessionId: "conflict1", message: { role: "user", content: "x".repeat(5000) } }),
  ].join("\n") + "\n";
  writeFileSync(join(projectDir, "conflict.jsonl"), conflicting);
  utimesSync(join(projectDir, "conflict.jsonl"), nowSec - 50, nowSec - 50);
  const memDir = C.claudeMemoryDir(home, r.root);
  mkdirSync(memDir, { recursive: true });
  writeFileSync(join(memDir, "MEMORY.md"), "MEMORY_SHOULD_NOT_READ\n");

  const { panel, review } = await openPanelFor(r.root, { home });
  click(panel.render(cx), "review-suggest"); await settle();
  assert.ok(review.suggestion);
  assert.equal(review.suggestion.sources.some((s) => s.kind === "project-memory"), false, "colliding slug memory skipped");
  assert.ok(review.suggestion.omissions.some((o) => o.kind === "memory" && /ambiguous|conflicting/i.test(o.reason)));
  assert.ok(review.suggestion.skippedSessions.some((s) => /different repository/.test(s.reason)));
  assert.ok(review.suggestion.skippedSessions.some((s) => /conflicting repository metadata/.test(s.reason)));
  assert.ok(review.suggestion.sources.some((s) => s.kind === "session" && s.label.includes("exact123")), "verified exact session still usable");
  const surface = JSON.stringify(review.suggestion);
  assert.equal(surface.includes("MEMORY_SHOULD_NOT_READ"), false);
  assert.equal(surface.includes("LEAK_OTHER_SLUG"), false);
});

await test("Symlinked session and memory paths cannot escape into context or prompts", async () => {
  const r = makeRepo("symlink-repo");
  const home = join(base, "home-symlink");
  mkdirSync(home, { recursive: true });
  const projectDir = C.claudeProjectDir(home, r.root);
  writeSessionFile(projectDir, "safe.jsonl", [
    { type: "user", cwd: r.root, sessionId: "safesess", message: { role: "user", content: "Export filtered orders as CSV src/export.ts." } },
  ], Math.floor(Date.now() / 1000) - 10);
  const outside = join(base, "outside-secret.txt");
  writeFileSync(outside, "SYMLINK_OUTSIDE_SECRET=keepout\n");
  symlinkSync(outside, join(projectDir, "leak.jsonl"));
  const memDir = C.claudeMemoryDir(home, r.root);
  mkdirSync(memDir, { recursive: true });
  writeFileSync(join(memDir, "MEMORY.md"), "Safe project memory note.\n");
  symlinkSync(outside, join(memDir, "LEAK.md"));

  const { panel, review } = await openPanelFor(r.root, { home });
  click(panel.render(cx), "review-suggest"); await settle();
  assert.ok(review.suggestion);
  assert.ok(review.suggestion.sources.some((s) => s.kind === "project-memory" && s.label.includes("MEMORY.md")));
  const labels = review.suggestion.sources.map((s) => s.label).join(" ");
  assert.equal(labels.includes("LEAK"), false);
  assert.equal(labels.includes("leak.jsonl"), false);
  const surface = JSON.stringify({ suggestion: review.suggestion, goal: review.goalState.value(), criteria: review.criteriaState.value(), checks: review.checksState.value() });
  assert.equal(surface.includes("SYMLINK_OUTSIDE_SECRET"), false);

  // A symlinked memory directory is rejected too.
  const home2 = join(base, "home-symlink-dir");
  const projectDir2 = C.claudeProjectDir(home2, r.root);
  writeSessionFile(projectDir2, "safe.jsonl", [
    { type: "user", cwd: r.root, sessionId: "safesess2", message: { role: "user", content: "Export filtered orders as CSV src/export.ts." } },
  ], Math.floor(Date.now() / 1000) - 10);
  const outsideDir = join(base, "outside-memory-dir");
  mkdirSync(outsideDir, { recursive: true });
  writeFileSync(join(outsideDir, "MEMORY.md"), "SYMLINK_DIR_SECRET=keepout\n");
  symlinkSync(outsideDir, C.claudeMemoryDir(home2, r.root));
  const { panel: panel2, review: review2 } = await openPanelFor(r.root, { home: home2 });
  click(panel2.render(cx), "review-suggest"); await settle();
  assert.ok(review2.suggestion);
  assert.equal(review2.suggestion.sources.some((s) => s.kind === "project-memory"), false);
  assert.equal(JSON.stringify(review2.suggestion).includes("SYMLINK_DIR_SECRET"), false);
});

rmSync(base, { recursive: true, force: true });
console.log(`\n${passed} passed${process.exitCode ? ", some failed" : ""}`);
clearInterval(keepAlive);
process.exit(process.exitCode ?? 0);