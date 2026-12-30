// Runs the panel and the diff tab under node with a stand-in for Herdr and
// GPUI, against a real throwaway repository: every render path is exercised,
// including virtual-list rows, which `herdr-app check` never draws.
// Run: node test/changes-ui.test.mjs
//
// Ported from Git Changes (https://github.com/aBER0724/herdr-git-changes, MIT)
// for its fork in mods/office-files/changes, with the office's additions at the end.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, readdirSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const here = dirname(fileURLToPath(import.meta.url)), filesDir = join(here, "../mods/office-files"), modDir = join(filesDir, "changes");
// realpathSync: on macOS the temp folder is a symlink, and git reports the real path.
const base = realpathSync(mkdtempSync(join(tmpdir(), "herdr-git-changes-ui-")));

// --- the stand-in -------------------------------------------------------------

// Copy the mod with its three runtime imports pointed at one stub module.
const lib = join(base, "mod", "changes");
mkdirSync(lib, { recursive: true });
for (const f of readdirSync(modDir).filter((f) => f.endsWith(".js")))
  writeFileSync(join(lib, f), readFileSync(join(modDir, f), "utf8").replace(/from "(gpui-kit|gpui-base|herdr)"/g, 'from "./_stub.js"'));
for (const f of readdirSync(filesDir).filter((f) => f.endsWith(".js")))
  writeFileSync(join(base, "mod", f), readFileSync(join(filesDir, f), "utf8").replace(/from "(gpui-kit|gpui-base|herdr)"/g, 'from "./changes/_stub.js"'));
writeFileSync(join(lib, "_stub.js"), `
const H = globalThis.__herdr;
// Every element is a node that records its children, text and handlers; any builder call chains.
function el(kind) {
  const node = { kind, kids: [], items: null, handlers: {}, props: {} };
  const proxy = new Proxy(node, { get(t, k) {
    if (Object.prototype.hasOwnProperty.call(t, k)) return t[k];
    if (k === "then") return undefined;
    if (k === "child") return (c) => { t.kids.push(c); return proxy; };
    if (k === "children") return (cs) => { t.kids.push(...cs); return proxy; };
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
// A virtual list draws every row at once here, so every row's code runs.
// Like Herdr's, a handler inside the item renderer throws: rows are clicked through on_item_click.
const handlersIn = (n) => n && typeof n === "object" && n.kids ? Object.keys(n.handlers).length > 0 || n.kids.some(handlersIn) : false;
export function v_virtual_list(id, count, _h, key, render) {
  const e = el("list"); e.id = id; e.items = render({ start: 0, end: count }, H.cx()); e.keys = Array.from({ length: count }, (_, i) => key(i));
  if (e.items.some(handlersIn)) throw new Error("a handler inside a virtual list's item renderer");
  return e;
}
export const Scrollbar = { vertical: () => el("bar") };
const state = () => ({ v: "", value() { return this.v; }, set_value(v) { this.v = v; }, handlers: {}, on(ev, fn) { this.handlers[ev] = fn; }, focus() {}, set_auto_grow() {}, set_selected_range() {} });
export const InputState = { new: state }, TextareaState = { new: state };
// The editor keeps its handlers and selection, so a test can type and see where the cursor went.
export const EditorState = { new: (o = {}) => ({ ...state(), v: o.value ?? "", readonly: o.readonly, handlers: {}, range: null,
  on(ev, fn) { this.handlers[ev] = fn; }, selected_range() { return this.range; }, set_selected_range(r) { this.range = r; }, release() { this.released = true; } }) };
export const Editor = { new: (s) => { const e = el("editor"); e.props.state = [s]; return e; } };
export const Input = { new: () => el("input") }, Textarea = { new: () => el("textarea") };
export const Popover = { new: () => el("popover") }, TextView = { markdown: () => el("markdown") };
export const agents = () => [], terminals = () => [], hc = async () => ({ code: 0 });
export const spaces = () => H.spaces, panes = () => H.panes, focused = () => H.focused, layout = () => H.layout ?? {}, window = () => H.window;
export const theme = () => new Proxy({}, { get: (_t, k) => "#" + String(k).padEnd(6, "0").slice(0, 6) });
export const settings = () => ({ zoom: 1, font_family: "Mono" });
export const layoutOptions = () => ({ office_style: "glass" });
export const props = () => H.props();
export const shared = (k) => H.shared[k];
export const setShared = (k, v) => { H.shared[k] = v; return null; };
export const run = (name, args) => { H.runs.push([name, args]); return null; };
export const notify = (n) => { H.notes.push(n); return ""; };
export const openOverlay = (spec) => { H.overlays.push(spec); return "o1"; };
export const closeOverlay = () => null;
export const exec = (cmd, args, opts) => H.exec(cmd, args, opts);
export const readTextFile = (p, opts) => H.read(p, opts);
export const watchFolder = (path) => H.watch?.(path) ?? new Promise(() => {});
export const nextCommand = () => new Promise(() => {});
export const knownAgents = async () => { H.probes = (H.probes ?? 0) + 1; return H.known; };
export const appHome = () => H.home;
export const home = () => H.userHome ?? H.home;
export const writeTextFile = async (p, text, expected) => { await H.write(p, text, expected); return null; };
`);

globalThis.localStorage = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = String(v); }, removeItem(k) { delete this.m[k]; } };
const env = { ...process.env, GIT_AUTHOR_NAME: "T", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "T", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const tasks = [];
const H = globalThis.__herdr = {
  spaces: [], panes: [], focused: null, shared: {}, runs: [], notes: [], overlays: [], currentProps: {},
  known: [], home: join(base, "app"), userHome: join(base, "home"),
  // Like Herdr's: a string `expected` must still be what the file holds.
  write: (p, text, expected) => {
    if (typeof expected === "string" && (() => { try { return readFileSync(p, "utf8"); } catch { return null; } })() !== expected) throw new Error("changed");
    writeFileSync(p, text);
  },
  props: () => H.currentProps,
  exec: async (cmd, args, { cwd } = {}) => { const r = spawnSync(cmd, args, { cwd, env, encoding: "utf8" }); return { code: r.status, stdout: r.stdout, stderr: r.stderr }; },
  read: async (p) => { try { return readFileSync(p, "utf8"); } catch { return null; } },
  cx: () => cx,
};
const timers = [];
const cx = {
  spawn: (fn) => { const p = Promise.resolve().then(() => fn(cx)); tasks.push(p); return p; },
  timer: { every: (_ms, fn) => { timers.push(fn); }, after: () => {} },
  notify() {}, stop_propagation() {}, write_to_clipboard(t) { H.clipboard = t; }, focus_handle: () => ({ focus() {} }),
};
// Pause writes without blocking the renderer, like an in-flight native save.
const delayWrite = () => {
  const write = H.write;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  H.write = async (...args) => { await gate; return write(...args); };
  return () => { H.write = write; release(); };
};

// Waits until git has answered: every task that can finish has. Folder watches never do, so each
// task gets at most a short while, and settling stops once no new tasks appear.
const settle = async () => {
  for (let i = 0; i < 30; i++) {
    const n = tasks.length;
    await Promise.race([Promise.allSettled(tasks), new Promise((r) => setTimeout(r, 150))]);
    await new Promise((r) => setTimeout(r, 20));
    if (tasks.length === n && i > 1) break;
  }
};

// Walk a rendered tree: every node, for finding ids and text.
const walk = (node, out = []) => {
  if (node && typeof node === "object" && node.kids) { out.push(node); for (const c of node.kids) walk(c, out); for (const r of node.items ?? []) walk(r, out); }
  return out;
};
const texts = (tree) => walk(tree).flatMap((n) => n.kids.filter((c) => typeof c === "string"));
const byId = (tree, id) => walk(tree).find((n) => n.id === id);
const click = (tree, id) => { const n = byId(tree, id); assert.ok(n, `no element #${id}`); n.handlers.click({ click_count: 1 }, cx); };

// --- a repository ---------------------------------------------------------------

const repo = join(base, "repo");
const git = (...a) => execFileSync("git", a, { cwd: repo, env, encoding: "utf8" });
mkdirSync(join(repo, "src/ui"), { recursive: true });
git("init", "-q", "-b", "main");
writeFileSync(join(repo, "src/app.ts"), "a\nb\nc\nd\n"); writeFileSync(join(repo, "src/ui/list.ts"), "x\n"); writeFileSync(join(repo, "README.md"), "r\n");
git("add", "."); git("commit", "-qm", "init");
writeFileSync(join(repo, "src/app.ts"), "a\nB\nd\ne\n"); writeFileSync(join(repo, "src/ui/list.ts"), "x\ny\n"); git("add", "src/ui/list.ts");
mkdirSync(join(repo, "docs")); writeFileSync(join(repo, "docs/usage.md"), "u\n");

H.spaces = [{ id: "sp1", name: "repo", active: true, machine: null, folder: repo, tabs: [{ id: "tb1", name: "1", active: true }] }];
H.panes = [{ pane: "p1", tab: "tb1", terminal: "t1", cwd: repo, focused: true }];
H.focused = { space: "sp1", tab: "tb1", pane: "p1", terminal: "t1", cwd: repo };

const { Panel } = await import(pathToFileURL(join(lib, "panel.js")).href);
const { DiffView } = await import(pathToFileURL(join(lib, "diff.js")).href);
const { Menu } = await import(pathToFileURL(join(lib, "menu.js")).href);

// Exercise the popup's real confirmation and shared-pick protocol, not its callbacks.
const chooseMenu = (overlay, label) => {
  const saved = H.currentProps;
  try {
    H.currentProps = { ...overlay.props, overlay: "test-popup" };
    const menu = new Menu();
    menu.init(cx);
    const i = overlay.props.items.findIndex((it) => it.label === label);
    assert.ok(i >= 0, `no menu item ${label}`);
    menu.choose(i, cx);
    if (overlay.props.items[i].danger) menu.choose(i, cx);
  } finally { H.currentProps = saved; }
};

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.log(`FAIL ${name}\n     ${String(e.stack ?? e).split("\n").slice(0, 4).join("\n     ")}`); process.exitCode = 1; }
};

const keepAlive = setInterval(() => {}, 1000);
const panel = new Panel();
H.currentProps = {};
try { panel.init(cx); } catch (e) { console.log("init threw", e); }
await settle();

await test("replacing diff rows resets counts, width and split pairs together", async () => {
  const view = new DiffView();
  view.setRows([{ kind: "+", text: "x".repeat(100) }, { kind: "-", text: "old" }, { kind: "+", text: "new" }]);
  assert.deepEqual([view.added, view.deleted, view.width], [2, 1, 720]);
  view.pairs = [];
  view.setRows([]);
  assert.deepEqual([view.added, view.deleted, view.width, view.pairs], [0, 0, 300, null]);
});

await test("large tracked and untracked files are capped without spreading a huge patch", async () => {
  const { loadDiff } = await import(pathToFileURL(join(lib, "diff.js")).href);
  const root = join(base, "large-diff"), gitAt = (...args) => execFileSync("git", args, { cwd: root, env });
  mkdirSync(root);
  gitAt("init", "-q", "-b", "main");
  const manyLines = "x\n".repeat(160000);
  writeFileSync(join(root, "staged"), manyLines);
  writeFileSync(join(root, "untracked"), manyLines);
  gitAt("add", "staged");
  const source = { root, on: null, hasHead: false };
  const staged = await loadDiff({ area: "staged" }, source);
  assert.equal(staged.lines.length, 5000);
  assert.equal(staged.lines.at(-1), "+x");
  assert.equal(staged.truncated, true);
  const untracked = await loadDiff({ area: "file", path: "untracked", untracked: true }, source);
  assert.equal(untracked.lines.length, 3001, "hunk header plus the per-file preview");
  assert.equal(untracked.lines[0], "@@ -0,0 +1,160000 @@");
  assert.equal(untracked.truncated, true);
  const all = await loadDiff({ area: "all" }, { ...source, untracked: ["untracked"] });
  assert.equal(all.lines.length, 5000);
  assert.equal(all.truncated, true);
});

await test("the cap is exact across both diff commands and retains a non-text fallback", async () => {
  const { loadDiff } = await import(pathToFileURL(join(lib, "diff.js")).href);
  const saved = H.exec;
  const source = { root: repo, on: null, hasHead: false };
  let first = "a\n".repeat(4999), second = "last\n";
  H.exec = async (_cmd, args) => ({ code: 0, stdout: args.includes("--cached") ? first : second });
  try {
    const item = { area: "all" };
    const exact = await loadDiff(item, source);
    assert.equal(exact.lines.length, 5000);
    assert.equal(exact.lines.at(-1), "last");
    assert.equal(exact.truncated, false);
    second = "last\n\n"; // One terminated empty line is real, unlike a tail after the last delimiter.
    const more = await loadDiff(item, source);
    assert.equal(more.lines.length, 5000);
    assert.equal(more.truncated, true);
    second = "";
    first = first + "a\n"; // The second command is empty, not an extra line.
    assert.equal((await loadDiff(item, source)).truncated, false);

    const file = { area: "file", path: "mode-change" };
    first = "header\n".repeat(5000);
    assert.deepEqual(await loadDiff(file, source), { lines: ["No text diff available"], truncated: false });
    second = "@@ -1 +1 @@\n-foo\n+bar\n";
    const hiddenHunk = await loadDiff(file, source);
    assert.equal(hiddenHunk.lines.length, 5000, "text hunks exist beyond the cap, so this is not a non-text change");
    assert.equal(hiddenHunk.truncated, true);
  } finally { H.exec = saved; }
});

await test("the panel reads the repository and renders the tree", async () => {
  const tree = panel.render(cx);
  const all = texts(tree);
  assert.ok(all.includes("TRACKED") && all.includes("UNTRACKED"), "groups");
  assert.ok(all.includes("src"), "the src folder");
  assert.ok(all.includes("ui"), "the ui folder under src");
  assert.ok(all.includes("app.ts") && all.includes("list.ts") && all.includes("usage.md"), "files");
  assert.ok(byId(tree, "folder-tracked:src"), "a folder row with its own id");
});

await test("compact panel keeps every tab, staging action and commit menu named", async () => {
  const view = Object.create(panel);
  view.files = { search: {} };
  for (const width of [280, 320, 370, 400, 780]) {
    view.render(cx).handlers.size_change({ width }, cx);
    const tree = view.render(cx);
    for (const id of ["tab-changes", "tab-review", "tab-files", "view-diff", "stage-all", "list-tree",
      "list-flat", "layout-unified", "layout-split", "options", "write-main", "write-menu", "commit-main", "commit-menu"]) {
      const n = byId(tree, id);
      assert.ok(n?.props.tooltip?.[0] && n.props.accessibility_label?.[0], `${id} at ${width}`);
      assert.ok(n.handlers.click, id);
      assert.ok(walk(n).some((item) => item.kind === "svg" || item.kind === "image"), id);
    }
    assert.equal(byId(tree, "tab-changes").props.aria_selected[0], true);
    assert.equal(byId(tree, "tab-review").props.aria_selected[0], false);
    assert.equal(byId(tree, "tab-review").props.tooltip[0], "Review");
    assert.ok(walk(byId(tree, "tab-review")).some((n) => n.kids.includes("REVIEW")), "Review tab label visible");
    assert.equal(byId(tree, "review-open"), undefined, "no duplicate generic Review toolbar button");
    assert.ok(!byId(tree, "tab-search") && !byId(tree, "tab-history"));
    assert.ok(texts(tree).includes("CHANGES") && texts(tree).includes("REVIEW") && texts(tree).includes("FILES"));
    assert.ok(texts(byId(tree, "stage-all")).includes("Stage All"));
    assert.ok(byId(byId(tree, "group-tracked"), "row-src/app.ts"));
    assert.ok(byId(byId(tree, "commit-card"), "commit-editor"));
    assert.match(byId(tree, "stage-src/ui/list.ts").props.tooltip[0], /^Unstage /);
    assert.match(byId(tree, "stage-src/app.ts").props.tooltip[0], /^Stage /);
  }
});

await test("the commit button shows tracked scope, keeps the menu available and blocks conflicts", async () => {
  const view = Object.create(panel);
  view.panelWidth = 280;
  view.message = "example";
  view.remotes = ["origin"];
  view.entries = [{ path: "file", status: "M", staged: "none", area: "file", add: 1, del: 1 }];
  const tree = view.render(cx);
  assert.ok(texts(byId(tree, "commit-main")).includes("Commit Tracked"));
  assert.match(byId(tree, "commit-main").props.tooltip[0], /git commit -a/);
  assert.equal(byId(tree, "remote-menu").props.tooltip[0], "Remote actions");
  view.amend = true;
  view.entries[0].conflict = true;
  const conflict = view.render(cx);
  assert.equal(byId(conflict, "commit-main").props.disabled[0], true);
  assert.match(byId(conflict, "commit-main").props.tooltip[0], /conflicts first/);
  assert.ok(byId(conflict, "commit-menu").handlers.click);
});

await test("discard names the target and still requires two clicks", async () => {
  const view = Object.create(panel), calls = [];
  view.hovered = "src/app.ts";
  view.act = (_cx, what, args) => calls.push([what, args]);
  const id = "discard-src/app.ts";
  click(view.render(cx), id);
  assert.deepEqual(calls, []);
  const armed = view.render(cx);
  assert.ok(texts(byId(armed, id)).includes("Discard?"));
  assert.match(byId(armed, id).props.accessibility_label[0], /confirm: Discard changes to src\/app.ts/);
  click(armed, id);
  assert.deepEqual(calls, [["Discard", [["restore", "--source=HEAD", "--staged", "--worktree", "--", "src/app.ts"]]]]);
  view.hovered = "docs/usage.md";
  const untracked = "discard-docs/usage.md";
  assert.match(byId(view.render(cx), untracked).props.tooltip[0], /Permanently delete docs\/usage.md/);
  click(view.render(cx), untracked);
  assert.ok(texts(byId(view.render(cx), untracked)).includes("Delete?"));
  assert.equal(calls.length, 1, "the first click still cannot delete a file");
});

await test("narrow Changes shows both view names and clear folder depth without hiding Stage All", async () => {
  const view = Object.create(panel);
  view.panelWidth = 280;
  const tree = view.render(cx);
  assert.ok(texts(byId(tree, "list-tree")).includes("Folder tree"));
  assert.ok(texts(byId(tree, "list-flat")).includes("Flat list"));
  assert.equal(byId(tree, "list-tree").props.aria_selected[0], true);
  assert.ok(texts(byId(tree, "stage-all")).includes("Stage All"));
  const folder = byId(tree, "folder-tracked:src"), nested = byId(tree, "folder-tracked:src/ui"), file = byId(tree, "row-src/ui/list.ts");
  assert.match(folder.props.tooltip[0], /^src · 2 changed files$/);
  assert.ok(texts(folder).includes("2"), "the subtotal is visible before collapse");
  assert.ok(nested.props.pl[0] > folder.props.pl[0] && file.props.pl[0] > nested.props.pl[0]);
  click(tree, "list-flat");
  assert.equal(localStorage.getItem("list"), "flat");
  const flat = view.render(cx);
  assert.equal(byId(flat, "list-flat").props.aria_selected[0], true);
  assert.equal(byId(flat, "folder-tracked:src"), undefined);
  click(flat, "list-tree");
  assert.equal(localStorage.getItem("list"), "tree");
  assert.ok(byId(view.render(cx), "stage-dir-tracked:src"), "folder staging is still present");
});

await test("folding a folder hides what's in it, only in that group", async () => {
  click(panel.render(cx), "folder-tracked:src");
  let all = texts(panel.render(cx));
  assert.ok(!all.includes("app.ts") && !all.includes("list.ts"), "src's files hidden");
  assert.ok(all.includes("usage.md"), "the other group untouched");
  click(panel.render(cx), "folder-tracked:src");
  all = texts(panel.render(cx));
  assert.ok(all.includes("app.ts"), "unfolded again");
});

await test("Flat lists every file with its folder beside it", async () => {
  click(panel.render(cx), "list-flat");
  const tree = panel.render(cx), all = texts(tree);
  assert.equal(panel.listMode, "flat");
  assert.ok(!byId(tree, "folder-tracked:src"), "no folder rows");
  assert.ok(all.includes("src/ui") && all.includes("list.ts"), "folder shown beside the name");
  click(tree, "list-tree");
  assert.equal(panel.listMode, "tree");
});

await test("a folder's checkbox stages everything inside it", async () => {
  byId(panel.render(cx), "stage-dir-tracked:src").handlers.click({}, cx);
  await settle();
  const staged = git("diff", "--cached", "--name-only").trim().split("\n").sort();
  assert.deepEqual(staged, ["src/app.ts", "src/ui/list.ts"]);
  git("reset", "-q", "src/app.ts");
  panel.refresh(cx); await settle();
});

await test("Review staged reuses the diff tab and reads only the Git index", async () => {
  const view = Object.create(panel);
  const savedView = H.shared["office-files.view"], savedProps = H.currentProps, realExec = H.exec;
  const readCommands = [];
  const tab = { id: "review-tab", name: "All changes" };
  H.spaces[0].tabs.push(tab);
  H.shared["office-files.view"] = { sp1: { tab: tab.id, item: { area: "all" }, source: { root: repo, on: null } } };
  try {
    view.panelWidth = 280;
    const tree = view.render(cx);
    const button = byId(tree, "review-staged");
    assert.ok(texts(button).includes("Staged"));
    assert.match(button.props.tooltip[0], /Review staged changes · 1 file$/);

    H.runs = [];
    click(tree, "review-staged");
    assert.deepEqual(H.runs.filter(([cmd]) => cmd !== "layout.select"), [
      ["tab.rename", { id: tab.id, name: "Staged changes" }], ["tab.select", { id: tab.id }],
    ]);
    assert.equal(H.shared["office-files.view"].sp1.item.area, "staged");

    await settle(); // Isolate the diff read from the panel's own refresh.
    H.exec = (cmd, args, opts) => {
      readCommands.push([cmd, args, opts]);
      return realExec(cmd, args, opts);
    };
    H.currentProps = { role: "diff", space: "sp1" };
    const stagedView = new DiffView();
    stagedView.init(cx);
    await settle();
    const result = stagedView.render(cx);
    assert.ok(texts(result).includes("Staged changes"));
    assert.ok(texts(result).includes("y"), "the indexed line");
    assert.ok(!texts(result).includes("B"), "no unstaged change");
    assert.ok(!texts(result).some((x) => x.includes("usage.md")), "no untracked file");
    assert.ok(!byId(result, "gc-diff-edit"), "index review does not open a working-tree editor");
    assert.equal(readCommands.length, 1);
    const [[cmd, args, target]] = readCommands;
    assert.equal(cmd, "git");
    assert.ok(args.includes("diff") && args.includes("--cached") && args.includes("--no-optional-locks"));
    assert.deepEqual(target, { cwd: repo, on: null });
  } finally {
    H.currentProps = savedProps;
    H.shared["office-files.view"] = savedView;
    H.spaces[0].tabs = H.spaces[0].tabs.filter((t) => t !== tab);
    H.exec = realExec;
  }
});

await test("capping visible changes must not switch commit scope to all tracked files", async () => {
  const { LIMIT } = await import(pathToFileURL(join(lib, "git.js")).href);
  const savedProps = H.currentProps, realExec = H.exec;
  const host = new Panel(), oid = git("rev-parse", "HEAD").trim();
  const before = `# branch.oid ${oid}\0# branch.head main\0`;
  const stat = (xy, i) => `1 ${xy} N... 100644 100644 100644 ${oid} ${oid} file-${i}\0`;
  let fixture = before + Array.from({ length: LIMIT }, (_, i) => stat(".M", i)).join("") + stat("M.", LIMIT);
  H.exec = (cmd, args, opts) => args.includes("--porcelain=v2")
    ? Promise.resolve({ code: 0, stdout: fixture, stderr: "" }) : realExec(cmd, args, opts);
  H.currentProps = { folder: repo, tab: "changes" };
  try {
    host.init(cx);
    await settle();
    assert.equal(host.entries.length, LIMIT);
    assert.equal(host.mode(), "staged");
    assert.equal(host.stagedCount(), 1);
    host.message = "only staged";
    const writes = [];
    host.act = (_cx, what, cmds) => writes.push([what, cmds]);
    host.commit(cx, false);
    assert.deepEqual(writes, [["Commit", [["commit", "-m", "only staged"]]]]);

    // If every visible path is staged but there is at least one more path, Stage All must still stage.
    fixture = before + Array.from({ length: LIMIT }, (_, i) => stat("M.", i)).join("") + stat(".M", LIMIT);
    host.refresh(cx);
    await settle();
    assert.ok(texts(byId(host.render(cx), "stage-all")).includes("Stage All"));
  } finally {
    H.currentProps = savedProps;
    H.exec = realExec;
  }
});

let diff;
await test("clicking a file opens one diff tab in the main area", async () => {
  H.runs = [];
  click(panel.render(cx), "row-src/app.ts");
  const opened = H.runs.find(([n]) => n === "tab.new");
  assert.ok(opened, "tab.new ran");
  assert.equal(opened[1].mod, "office-files");
  assert.equal(opened[1].props.role, "diff");
  assert.equal(opened[1].name, "app.ts");
  // The tab appears; its copy of the mod starts and claims it.
  H.spaces[0].tabs.push({ id: "tb2", name: "app.ts", active: true }); H.spaces[0].tabs[0].active = false;
  H.panes.push({ pane: "p2", tab: "tb2", terminal: null, mod: "office-files", focused: true });
  H.focused = { space: "sp1", tab: "tb2", pane: "p2", terminal: null, cwd: null };
  H.currentProps = opened[1].props;
  diff = new DiffView(); diff.init(cx); await settle();
  assert.equal(H.shared["office-files.view"].sp1.tab, "tb2", "the tab claimed its entry");
});

await test("the diff tab shows the file, one column, with both line numbers", async () => {
  const tree = diff.render(cx), all = texts(tree);
  assert.ok(all.includes("src/app.ts"), "title");
  assert.ok(all.includes("B") && all.includes("b"), "added and removed lines");
  assert.ok(texts(tree).includes("Before") === false, "no column headers in one column");
  assert.equal(byId(tree, "ofc-diff").props.bg[0], "#00000000", "glass root backing is transparent");
  assert.equal(byId(tree, "gc-diff-tools").props.bg[0], "#100e1b52", "glass bar on the diff tools card");
});

const checkDetailAction = (tree, id, name) => {
  const { props } = byId(tree, id);
  assert.equal(props.role[0], "button", id);
  assert.match(props.accessibility_label[0], name, id);
  assert.ok(props.tooltip[0], id);
  return props;
};

await test("diff card names its controls and never enables local edits for remote or removed files", async () => {
  const view = new DiffView();
  Object.assign(view, { seen: null, root: repo, on: "remote", asDiff: true, item: { area: "file", path: "assets/logo.svg" } });
  view.setRows([]);
  view.startEdit = view.outside = () => assert.fail("remote action");
  const card = byId(view.render(cx), "gc-diff-tools");
  assert.ok(card.props.flex_wrap);
  for (const [id, name] of [["edit", /Edit/], ["out", /Open/]]) {
    assert.equal(checkDetailAction(card, `gc-diff-${id}`, name).disabled[0], true);
    click(card, `gc-diff-${id}`);
  }
  checkDetailAction(card, "gc-diff-open", /Office/);
  checkDetailAction(card, "gc-diff-close", /Close/);
  assert.equal(checkDetailAction(card, "gc-diff-unified", /Unified/).aria_selected[0], true);
  assert.equal(checkDetailAction(card, "gc-diff-split", /Split/).aria_selected[0], false);
  view.item.status = "D"; view.on = null;
  const deleted = view.render(cx);
  for (const id of ["edit", "open", "out"]) assert.ok(!byId(deleted, `gc-diff-${id}`));
  assert.ok(byId(deleted, "gc-diff-pic"), "a removed picture still previews");
});

await test("Edit swaps the diff for the file, saves only over what it read, Done goes back", async () => {
  const file = join(repo, "src/app.ts"), before = readFileSync(file, "utf8");
  click(diff.render(cx), "gc-diff-edit"); await settle();
  const doc = diff.doc;
  assert.ok(doc, "editing");
  assert.equal(doc.editor.value(), before);
  assert.deepEqual(doc.editor.range, { start: 2, end: 2 }, "the cursor on the first changed line (2)");
  let tree = diff.render(cx);
  assert.ok(texts(tree).includes("Editing src/app.ts") && walk(tree).some((n) => n.kind === "editor"), "the editor in the tab");
  doc.editor.v = "a\nB2\nd\ne\n"; doc.editor.handlers.change({}, cx);
  assert.ok(doc.dirty, "dirty");
  const dirtyTools = byId(diff.render(cx), "gc-diff-tools");
  assert.ok(texts(dirtyTools).includes("Save") && texts(dirtyTools).includes("Discard"));
  assert.equal(checkDetailAction(dirtyTools, "gc-diff-done", /Done/).disabled[0], true);
  click(dirtyTools, "gc-diff-done");
  assert.ok(diff.doc, "Done waits for Save or Discard");
  const unblock = delayWrite();
  try {
    click(diff.render(cx), "gc-diff-save");
    await Promise.resolve();
    doc.editor.v = "newer draft\n"; doc.editor.handlers.change({}, cx);
  } finally { unblock(); }
  await settle();
  assert.equal(readFileSync(file, "utf8"), "a\nB2\nd\ne\n", "only the clicked snapshot was saved");
  assert.equal(doc.editor.value(), "newer draft\n");
  assert.ok(doc.dirty, "typing during Save must keep Done blocked");
  click(diff.render(cx), "gc-diff-done");
  assert.equal(diff.doc, doc);
  click(diff.render(cx), "gc-diff-save"); await settle();
  assert.equal(readFileSync(file, "utf8"), "newer draft\n");
  assert.ok(!doc.dirty);
  // An agent writes meanwhile: Save refuses, the banner offers theirs or mine.
  doc.editor.v = "mine\n"; doc.editor.handlers.change({}, cx);
  writeFileSync(file, "theirs\n");
  click(diff.render(cx), "gc-diff-save"); await settle();
  assert.equal(readFileSync(file, "utf8"), "theirs\n", "not saved over theirs");
  tree = diff.render(cx);
  assert.ok(byId(tree, "gc-diff-stale"), "the banner");
  click(tree, "gc-diff-theirs");
  assert.equal(doc.editor.value(), "theirs\n");
  click(diff.render(cx), "gc-diff-done"); await settle();
  assert.ok(!diff.doc && doc.editor.released, "back to the diff, the editor released");
  assert.ok(texts(diff.render(cx)).includes("theirs"), "the diff read again");
  writeFileSync(file, before); diff.reload(cx); await settle();
});

await test("a double-click on a diff line edits the file at that line", async () => {
  const list = walk(diff.render(cx)).find((n) => n.kind === "list");
  const i = list.items.findIndex((n) => texts(n).includes("e"));
  list.handlers.item_click(list.keys[i], cx);
  assert.ok(!diff.doc, "one click only shows");
  list.handlers.item_click(list.keys[i], cx); await settle();
  assert.deepEqual(diff.doc.editor.range, { start: 6, end: 6 }, "line 4, where e was added");
  click(diff.render(cx), "gc-diff-done"); await settle();
});

await test("two columns pair removed and added lines, the panel's toggle and the tab's both switch", async () => {
  click(panel.render(cx), "layout-split");
  assert.equal(H.shared["office-files.layout"], "split");
  const tree = diff.render(cx), all = texts(tree);
  assert.ok(all.includes("Before") && all.includes("After"));
  const list = walk(tree).find((n) => n.kind === "list");
  // b|B is a pair; c has nothing opposite; e is added after d.
  assert.ok(list.items.length >= 5);
  click(tree, "gc-diff-unified");
  assert.equal(H.shared["office-files.layout"], "unified");
});

await test("the panel keeps its repository while the diff tab has the focus", async () => {
  panel.refresh(cx); await settle();
  assert.equal(panel.root, repo);
  assert.ok(texts(panel.render(cx)).includes("app.ts"));
});

await test("right-click Edit opens the file in the diff tab's editor, at the first change", async () => {
  const file = panel.entries.find((e) => e.path === "src/app.ts");
  panel.fileMenu(file, cx);
  const menu = H.overlays.at(-1);
  assert.ok(!menu.props.items.find((it) => it.label === "Edit").disabled);
  chooseMenu(menu, "Edit");
  panel.render(cx); await settle();
  diff.render(cx); await settle();
  assert.ok(diff.doc, "editing");
  assert.deepEqual(diff.doc.editor.range, { start: 2, end: 2 });
  click(diff.render(cx), "gc-diff-done"); await settle();
  assert.ok(!diff.doc);
});

await test("picking another file reuses the tab and renames it", async () => {
  H.runs = [];
  click(panel.render(cx), "row-docs/usage.md");
  assert.ok(!H.runs.some(([n]) => n === "tab.new"), "no second tab");
  assert.deepEqual(H.runs.filter(([n]) => n !== "layout.select").map(([n, a]) => [n, a.id, a.name ?? null]), [["tab.rename", "tb2", "usage.md"], ["tab.select", "tb2", null]]);
  diff.render(cx); // the tab re-renders when shared state changes; that's when it sees the pick
  await settle();
  const all = texts(diff.render(cx));
  assert.ok(all.includes("docs/usage.md"), "retitled");
  assert.ok(all.includes("u"), "the untracked file's text");
});

await test("closing the tab, then picking again, makes a new one", async () => {
  H.spaces[0].tabs = H.spaces[0].tabs.filter((t) => t.id !== "tb2"); H.panes = H.panes.filter((p) => p.tab !== "tb2");
  H.focused = { space: "sp1", tab: "tb1", pane: "p1", terminal: "t1", cwd: repo };
  H.runs = [];
  click(panel.render(cx), "row-src/app.ts");
  assert.ok(H.runs.some(([n]) => n === "tab.new"));
});

await test("History renders the graph and a commit opens in the diff tab", async () => {
  click(panel.render(cx), "tab-history");
  await settle();
  const tree = panel.render(cx);
  assert.ok(texts(tree).includes("init"), "the commit row");
  assert.ok(byId(tree, "commit-card") && !byId(tree, "files-back"), "standalone History keeps its footer");
  const standalone = Object.create(panel);
  let commits = 0;
  standalone.commit = () => commits++;
  standalone.render(cx).handlers.key_down({ keystroke: "ctrl-enter" }, cx);
  assert.equal(commits, 1);
  const list = walk(tree).find((n) => n.kind === "list" && n.id.startsWith("gc-history"));
  H.runs = []; H.shared["office-files.view"] = {};
  list.handlers.item_click(list.keys[1], cx);
  const opened = H.runs.find(([n]) => n === "tab.new");
  assert.equal(H.shared["office-files.view"].sp1.item.area, "commit");
  assert.ok(opened && /^[0-9a-f]{7}$/.test(opened[1].name), "named after the short hash");
});

await test("crowded history keeps the full date and author on the selected row", async () => {
  const commit = panel.history.commits.find((c) => c.head);
  const { palette } = await import(pathToFileURL(join(lib, "office.js")).href);
  for (const panelWidth of [216, 520]) {
    const tree = panel.history.view(palette(), { panelWidth, selected: commit.hash });
    const row = byId(tree, `h-${commit.hash}`);
    assert.equal(row.props.aria_selected[0], true);
    assert.ok(row.props.accessibility_label[0].includes(commit.when));
    assert.ok(walk(row).some((el) => el.props.tooltip?.[0].includes(commit.author) && el.props.tooltip[0].includes(commit.when)));
    assert.equal(texts(row).includes(commit.when), panelWidth === 520);
  }
});

await test("Uncommit confirms the displayed commit, not a newer HEAD or another branch", async () => {
  const folder = join(base, "undo"), saved = H.currentProps;
  const run = (...args) => execFileSync("git", args, { cwd: folder, env, encoding: "utf8" }).trim();
  execFileSync("git", ["clone", "-q", repo, folder], { env });
  H.currentProps = { folder, tab: "history" };
  const view = new Panel();
  const undo = () => walk(view.render(cx)).find((el) => typeof el.id === "string" && el.id.startsWith("uncommit-"));
  const confirm = (label) => {
    const popup = H.overlays.at(-1);
    assert.equal(popup.props.items.find((it) => it.label === label)?.danger, true, "requires a second click");
    chooseMenu(popup, label); view.render(cx);
  };
  try {
    view.init(cx); await settle();
    const a = view.last.hash;
    undo().handlers.click({}, cx);
    assert.ok(texts(undo()).includes("Uncommit?"));
    click(view.render(cx), "commit-menu"); // This menu still refers to A.
    writeFileSync(join(folder, "b"), "work"); run("add", "b"); run("commit", "-qm", "B");
    const b = run("rev-parse", "HEAD");
    view.refresh(cx); await settle();
    assert.ok(!texts(undo()).includes("Uncommit?"));
    undo().handlers.click({}, cx);
    await settle();
    assert.equal(run("rev-parse", "HEAD"), b, "B needs its own confirmation");
    confirm("Uncommit last commit"); await settle();
    assert.equal(run("rev-parse", "HEAD"), b, "a menu for A cannot undo B");

    const list = walk(view.render(cx)).find((n) => n.kind === "list" && n.id.startsWith("gc-history"));
    list.handlers.item_secondary_click(b, {}, cx);
    run("commit", "--allow-empty", "-qm", "C"); // No intervening panel refresh.
    const c = run("rev-parse", "HEAD");
    confirm("Uncommit"); await settle();
    assert.equal(run("rev-parse", "HEAD"), c, "history also checks live HEAD");
    assert.match(view.note, /HEAD changed/);

    click(view.render(cx), "commit-menu");
    run("switch", "-qc", "other");
    confirm("Uncommit last commit"); await settle();
    assert.equal(run("rev-parse", "HEAD"), c, "the same hash on another branch is not consent");
    click(view.render(cx), "commit-menu");
    confirm("Uncommit last commit"); await settle();
    assert.equal(run("rev-parse", "HEAD"), b);
    assert.equal(view.editor.value(), "C");
    undo().handlers.click({}, cx); undo().handlers.click({}, cx); await settle();
    assert.equal(run("rev-parse", "HEAD"), a);
    assert.equal(run("diff", "--cached", "--name-only"), "b");
    assert.equal(view.editor.value(), "C", "a later undo does not replace an existing draft");
  } finally { H.currentProps = saved; }
});

await test("a confirmed file menu cannot discard in a different repository", async () => {
  const other = join(base, "other");
  execFileSync("git", ["clone", "-q", repo, other], { env });
  const path = "src/app.ts", dirty = "B's uncommitted work\n";
  writeFileSync(join(other, path), dirty);
  H.currentProps = { folder: repo };
  panel.refresh(cx); await settle();
  panel.fileMenu(panel.entries.find((e) => e.path === path), cx);
  const oldMenu = H.overlays.at(-1);
  H.currentProps = { folder: other };
  panel.refresh(cx); await settle();
  chooseMenu(oldMenu, "Discard changes");
  panel.render(cx); await settle();
  assert.equal(readFileSync(join(other, path), "utf8"), dirty, "B's file must survive A's menu");
});

await test("a delayed result cannot select a replacement menu item", async () => {
  H.currentProps = { folder: repo };
  panel.refresh(cx); await settle();
  const file = panel.entries.find((e) => e.path === "src/app.ts");
  panel.fileMenu(file, cx);
  const oldMenu = H.overlays.at(-1);
  panel.fileMenu(file, cx);
  const newMenu = H.overlays.at(-1);
  try {
    chooseMenu(oldMenu, "Stage");
    panel.render(cx); await settle();
    assert.equal(git("diff", "--cached", "--name-only", "--", file.path), "", "old pick must not run the new Stage callback");
    chooseMenu(newMenu, "Stage");
    panel.render(cx); await settle();
    assert.equal(git("diff", "--cached", "--name-only", "--", file.path).trim(), file.path, "the current menu still works");
  } finally { git("reset", "-q", "--", file.path); }
});

await test("a queued menu callback is invalidated by a context switch, even during a read", async () => {
  panel.refresh(cx); await settle();
  const file = panel.entries.find((e) => e.path === "src/app.ts");
  panel.fileMenu(file, cx);
  chooseMenu(H.overlays.at(-1), "Stage");
  panel.render(cx); // Receives the pick, but its spawned callback has not run.
  panel.refresh(cx); // A read is now pending too.
  H.currentProps = { folder: join(base, "other") };
  panel.render(cx);
  H.currentProps = { folder: repo };
  panel.render(cx); // Returning to A must not resurrect its pending callback.
  await settle();
  try { assert.equal(git("diff", "--cached", "--name-only", "--", file.path), ""); }
  finally { git("reset", "-q", "--", file.path); }
});

await test("a menu cannot cross machines with the same repository path", async () => {
  H.currentProps = { folder: repo, on: "machine-a" };
  panel.refresh(cx); await settle(); // The exec stand-in uses the sandbox for both machines.
  const file = panel.entries.find((e) => e.path === "src/app.ts");
  panel.fileMenu(file, cx);
  const oldMenu = H.overlays.at(-1);
  H.currentProps = { folder: repo, on: "machine-b" };
  panel.refresh(cx); await settle();
  chooseMenu(oldMenu, "Stage");
  panel.render(cx); await settle();
  try { assert.equal(git("diff", "--cached", "--name-only", "--", file.path), ""); }
  finally { git("reset", "-q", "--", file.path); }
});

await test("an old amend message read cannot populate the new repository", async () => {
  H.currentProps = { folder: repo };
  panel.refresh(cx); await settle();
  const realExec = H.exec;
  let release, started;
  const reading = new Promise((resolve) => { started = resolve; });
  H.exec = (cmd, args, opts) => {
    if (args.includes("--format=%B") && opts.cwd === repo) {
      started();
      return new Promise((resolve) => { release = resolve; });
    }
    return realExec(cmd, args, opts);
  };
  try {
    panel.toggleAmend(cx);
    await reading;
    H.currentProps = { folder: join(base, "other") };
    panel.refresh(cx); await settle();
    panel.toggleAmend(cx); await settle();
    const currentMessage = panel.message;
    panel.message = ""; panel.editor.set_value(""); // The user clears B's prefill while still amending.
    release({ code: 0, stdout: "A's old commit message\n", stderr: "" });
    await settle();
    assert.equal(currentMessage, "init", "B's own amend read completed");
    assert.equal(panel.editor.value(), "", "A's late reply must not overwrite B's editor");
  } finally { H.exec = realExec; }
});

await test("a running commit keeps its target but cannot clear a later context's message", async () => {
  H.currentProps = { folder: repo };
  panel.refresh(cx); await settle();
  const realExec = H.exec;
  let release, started, target;
  const committing = new Promise((resolve) => { started = resolve; });
  H.exec = (cmd, args, opts) => {
    if (args[0] === "commit") {
      target = opts;
      started();
      return new Promise((resolve) => { release = resolve; });
    }
    return realExec(cmd, args, opts);
  };
  try {
    panel.message = "original commit"; panel.editor.set_value(panel.message);
    panel.commit(cx, false);
    await committing;
    H.currentProps = { folder: join(base, "other") }; panel.render(cx);
    H.currentProps = { folder: repo }; panel.render(cx);
    panel.message = "new draft"; panel.editor.set_value(panel.message);
    release({ code: 0, stdout: "", stderr: "" });
    await settle();
    assert.equal(target.cwd, repo, "already-started work stays in A");
    assert.equal(panel.editor.value(), "new draft", "the old completion cannot clear the new draft");
  } finally { H.exec = realExec; }
});


await test("commit drafts follow the Git worktree, machine, and branch without reaching disk", async () => {
  const keep = H.currentProps;
  const host = new Panel();
  const on = (folder, machine = null) => { H.currentProps = { folder, on: machine }; host.refresh(cx); return settle(); };
  const clone = join(base, "draft-worktree");
  execFileSync("git", ["clone", "-q", repo, clone], { env });
  const there = (...args) => execFileSync("git", args, { cwd: clone, env, encoding: "utf8" }).trim();
  const original = there("branch", "--show-current");
  try {
    H.currentProps = { folder: repo, on: "first" }; host.init(cx, null); await settle();
    host.setMessage("first machine draft");
    await on(join(repo, "src"), "first");
    assert.equal(host.editor.value(), "first machine draft", "another folder in the same repo keeps the draft");
    await on(repo, "second");
    assert.equal(host.editor.value(), "", "same path on a different machine starts empty");
    host.setMessage("second machine draft");
    await on(repo, "first");
    assert.equal(host.editor.value(), "first machine draft");
    await on(repo, "second");
    assert.equal(host.editor.value(), "second machine draft");
    await on(clone);
    assert.equal(host.editor.value(), "");
    host.setMessage("first branch draft");
    there("switch", "-qc", "draft-other");
    await on(clone);
    assert.equal(host.editor.value(), "", "branch changed without a cwd event");
    host.setMessage("second branch draft");
    there("switch", "-q", original);
    await on(clone);
    assert.equal(host.editor.value(), "first branch draft");
  } finally { H.currentProps = keep; }
});

await test("committing clears exactly the submitted draft but never text typed while busy", async () => {
  const keep = H.currentProps, realExec = H.exec;
  const host = new Panel();
  H.currentProps = { folder: repo }; host.init(cx, null); await settle();
  const waitForCommit = () => {
    let release;
    H.exec = (cmd, args, opts) => args[0] === "commit"
      ? new Promise(resolve => { release = resolve; }) : realExec(cmd, args, opts);
    return () => { assert.ok(release); release({ code: 0, stdout: "", stderr: "" }); };
  };
  try {
    host.setMessage("submitted");
    let finish = waitForCommit(); host.commit(cx, false);
    await new Promise(resolve => setImmediate(resolve));
    host.setMessage("typed during commit"); finish(); await settle();
    assert.equal(host.editor.value(), "typed during commit");

    finish = waitForCommit(); host.commit(cx, false);
    await new Promise(resolve => setImmediate(resolve));
    H.currentProps = { folder: join(base, "other") }; host.refresh(cx);
    finish(); await settle();
    H.currentProps = { folder: repo }; host.refresh(cx); await settle();
    assert.equal(host.editor.value(), "", "a successful commit consumed its saved draft while the user was away");
  } finally { H.currentProps = keep; H.exec = realExec; }
});


await test("a stale commit button cannot commit on another branch or quietly change staging scope", async () => {
  const folder = join(base, "commit-target"), keep = H.currentProps;
  execFileSync("git", ["clone", "-q", repo, folder], { env });
  const there = (...args) => execFileSync("git", args, { cwd: folder, env, encoding: "utf8" }).trim();
  const branch = there("branch", "--show-current"), head = there("rev-parse", "HEAD");
  const host = new Panel();
  try {
    H.currentProps = { folder };
    writeFileSync(join(folder, "README.md"), "tracked draft\n");
    host.init(cx, null); await settle();
    host.setMessage("commit only in original branch");
    assert.equal(host.mode(), "tracked");
    there("switch", "-qc", "unexpected");
    click(host.render(cx), "commit-main"); await settle();
    assert.equal(there("rev-parse", "HEAD"), head);
    assert.match(host.note, /draft was kept/);
    assert.equal(host.editor.value(), "", "a draft never appears on the new branch");
    there("switch", "-q", branch);
    host.refresh(cx); await settle();
    assert.equal(host.editor.value(), "commit only in original branch");

    there("add", "--", "README.md");
    click(host.render(cx), "commit-main"); await settle();
    assert.equal(there("rev-parse", "HEAD"), head);
    assert.equal(host.editor.value(), "commit only in original branch");
    assert.equal(host.mode(), "staged");
    assert.match(host.note, /staged changes changed/);
  } finally { H.currentProps = keep; }
});


await test("a refreshed HEAD disarms Amend but keeps the user's draft", async () => {
  const folder = join(base, "amend-target"), keep = H.currentProps;
  execFileSync("git", ["clone", "-q", repo, folder], { env });
  const host = new Panel();
  try {
    H.currentProps = { folder }; host.init(cx, null); await settle();
    host.setMessage("draft for original HEAD");
    host.toggleAmend(cx);
    assert.equal(host.amend, true);
    execFileSync("git", ["commit", "--allow-empty", "-qm", "new HEAD"], { cwd: folder, env });
    host.refresh(cx); await settle();
    assert.equal(host.amend, false);
    assert.equal(host.editor.value(), "draft for original HEAD");
    assert.match(host.note, /Amend was turned off/);
  } finally { H.currentProps = keep; }
});

await test("a late branch list cannot open a menu in a different repository", async () => {
  const keep = H.currentProps, realExec = H.exec, host = new Panel();
  H.currentProps = { folder: repo }; host.init(cx, null); await settle();
  let release;
  H.exec = (cmd, args, opts) => cmd === "git" && args.includes("for-each-ref")
    ? new Promise(resolve => { release = resolve; }) : realExec(cmd, args, opts);
  try {
    const overlays = H.overlays.length;
    host.branchMenu(cx);
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(release);
    H.currentProps = { folder: join(base, "other") }; host.refresh(cx);
    release({ code: 0, stdout: "main\nstale-branch\n", stderr: "" });
    await settle();
    assert.equal(H.overlays.length, overlays);
  } finally { H.currentProps = keep; H.exec = realExec; }
});

await test("stashing doesn't clear a draft typed while Git is busy", async () => {
  const keep = H.currentProps, realExec = H.exec;
  const host = new Panel();
  H.currentProps = { folder: repo }; host.init(cx, null); await settle();
  let release;
  H.exec = (cmd, args, opts) => cmd === "git" && args[0] === "stash" && args[1] === "push"
    ? new Promise(resolve => { release = resolve; }) : realExec(cmd, args, opts);
  try {
    host.setMessage("stash name");
    host.stash(cx, false);
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(release);
    host.setMessage("keep these new edits");
    release({ code: 0, stdout: "", stderr: "" });
    await settle();
    assert.equal(host.editor.value(), "keep these new edits");
  } finally { H.currentProps = keep; H.exec = realExec; }
});

// --- the office's additions ---------------------------------------------------

await test("the Files tab shows what the host draws, and asks it to read", async () => {
  let shown = 0;
  const host = new Panel();
  H.currentProps = { folder: repo };
  host.init(cx, { render: () => ({ kind: "div", kids: ["THE FILES TREE"], items: null, handlers: {}, props: {} }), show: () => { shown++; }, open: () => {} });
  await settle();
  click(host.render(cx), "tab-files");
  const all = texts(host.render(cx));
  assert.equal(shown, 1, "show() ran once on switching");
  assert.ok(all.includes("THE FILES TREE"), "the host's tree");
  assert.ok(all.includes("FILES") && all.includes("CHANGES") && all.includes("REVIEW") && !all.includes("HISTORY"), "three top-level tabs");
  assert.ok(byId(host.render(cx), "tab-review") && !byId(host.render(cx), "review-open"), "Review is a tab, not a duplicate toolbar button");
  assert.ok(!byId(host.render(cx), "commit-editor"), "no commit box on the Files tab");
  click(host.render(cx), "tab-changes");
});

await test("without a host there is no Files tab", async () => {
  H.currentProps = { folder: repo };
  panel.refresh(cx); await settle();
  assert.ok(!byId(panel.render(cx), "tab-files"));
});

await test("✦ Write fills the message from the agent's answer, fences dropped", async () => {
  H.known = [{ key: "claude", name: "Claude Code", installed: true, run: ["claude"] }, { key: "codex", name: "Codex", installed: true, run: ["codex"], icon: "icons/codex.svg" }];
  const host = new Panel();
  H.currentProps = { folder: repo };
  host.init(cx, null);
  await settle();
  git("add", "src/app.ts");
  host.refresh(cx); await settle();
  const realExec = H.exec;
  let asked, modelReads = 0;
  H.exec = (cmd, args, opts) => {
    if (cmd === "python3" && args.at(-1)?.includes("models_cache.json")) {
      modelReads++;
      return Promise.resolve({ code: 0, stdout: "gpt-example\ngpt-example-mini\n" });
    }
    if (cmd === "sh" && (args.includes("claude") || args.includes("codex"))) { asked = { args, opts }; return Promise.resolve({ code: 0, stdout: "```\nfeat(app): change the letters\n```\n", stderr: "" }); }
    return realExec(cmd, args, opts);
  };
  try {
    assert.equal(host.writers.size, 0, "refresh did not preload agents");
    const probes = H.probes ?? 0;
    click(host.render(cx), "write-main");
    await settle();
    assert.equal(host.editor.value(), "feat(app): change the letters");
    assert.equal(H.probes, probes + 1);
    assert.equal(asked.opts.cwd, repo, "runs in the repository");
    assert.ok(asked.args.includes("--cached"), "the staged diff when something is staged");
    host.writerMenu(cx);
    const menu = H.overlays.at(-1);
    assert.deepEqual(menu.props.items.map(it => it.label), ["Claude Code", "Codex"]);
    assert.ok(menu.props.items.every(it => !it.hint && !it.modelId));
    assert.ok(asked.args.includes("haiku"));
    assert.equal(menu.frame, "none", "an office card draws its own frame");
    const saved = H.currentProps;
    H.currentProps = { ...menu.props, overlay: "test-popup" };
    try {
      const m = new Menu(); m.init(cx);
      const tree = m.render(), all = texts(tree);
      click(tree, "gcm-1");
      assert.equal(H.shared["office-files.pick"].id, menu.props.items[1].id);
      assert.ok(all.includes("WRITE THE MESSAGE WITH") && all.includes("Claude Code"), "the card's tab and its line");
    } finally { H.currentProps = saved; }
    host.render(cx); await settle();
    assert.equal(localStorage.getItem("writer"), "codex");
    assert.equal(modelReads, 0, "choosing an agent does not query models");
    host.panelWidth = 400;
    const button = byId(host.render(cx), "write-main");
    assert.ok(texts(button).includes("Codex") && walk(button).some(n => n.kind === "image"));
    host.writeMessage(cx); await settle();
    assert.equal(modelReads, 1);
    assert.deepEqual(asked.args.slice(-2), ["--model", "gpt-example-mini"]);
  } finally { localStorage.removeItem("writer"); H.exec = realExec; git("reset", "-q", "src/app.ts"); }
});


await test("Write follows its draft across switches without blocking another checkout", async () => {
  const keep = H.currentProps, known = H.known, realExec = H.exec;
  H.known = [{ key: "claude", name: "Claude Code", installed: true }];
  H.currentProps = { folder: repo, on: "first" };
  const host = new Panel(); host.init(cx, null); await settle();
  const pending = new Map();
  H.exec = (cmd, args, opts) => cmd === "sh" && args.includes("claude")
    ? new Promise(resolve => pending.set(opts.on, resolve)) : realExec(cmd, args, opts);
  try {
    host.writeMessage(cx); await settle();
    H.currentProps = { folder: repo, on: "second" }; host.refresh(cx); await settle();
    host.setMessage("second draft");
    host.writeMessage(cx); await settle();
    pending.get("first")({ code: 0, stdout: "first result" }); await settle();
    assert.equal(host.editor.value(), "second draft");
    H.currentProps = { folder: repo, on: "first" }; host.refresh(cx); await settle();
    assert.equal(host.editor.value(), "first result");
    H.currentProps = { folder: repo, on: "second" }; host.refresh(cx); await settle();
    assert.equal(host.editor.value(), "second draft");
    assert.ok(host.writing);
    pending.get("second")({ code: 0, stdout: "second result" }); await settle();
    assert.equal(host.editor.value(), "second result");
  } finally { H.currentProps = keep; H.known = known; H.exec = realExec; }
});

await test("the one-shot commit writer does not replace newer input", async () => {
  const keep = H.currentProps, known = H.known, realExec = H.exec;
  H.currentProps = { folder: repo };
  H.known = [{ key: "claude", name: "Claude Code", installed: true, run: ["claude"] }];
  const host = new Panel(); host.init(cx, null); await settle();
  let release;
  H.exec = (cmd, args, opts) => cmd === "sh" && args.includes("claude")
    ? new Promise(resolve => { release = resolve; }) : realExec(cmd, args, opts);
  try {
    host.setMessage("existing draft");
    host.writeMessage(cx);
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(release);
    host.setMessage("manual edit during generation");
    release({ code: 0, stdout: "generated message", stderr: "" });
    await settle();
    assert.equal(host.editor.value(), "manual edit during generation");
    assert.match(host.note, /Your edits were kept/);
  } finally { H.currentProps = keep; H.known = known; H.exec = realExec; }
});

await test("✦ Write says so when no agent can write", async () => {
  H.known = [];
  const host = new Panel();
  H.currentProps = { folder: repo };
  host.init(cx, null);
  await settle();
  host.writeMessage(cx); await settle();
  assert.ok(/No agent here can write it/.test(host.note ?? ""), host.note);
});

await test("a picture opens as itself in the diff tab, copied under the app's folder", async () => {
  const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");
  writeFileSync(join(repo, "logo.png"), png);
  H.currentProps = { folder: repo };
  panel.setTab("changes", cx); await settle();
  H.spaces[0].tabs.push({ id: "tb3", name: "logo.png", active: true });
  H.runs = []; H.shared["office-files.view"] = {};
  click(panel.render(cx), "row-logo.png");
  const opened = H.runs.find(([n]) => n === "tab.new");
  H.panes.push({ pane: "p3", tab: "tb3", terminal: null, mod: "office-files" });
  H.currentProps = opened[1].props;
  const view = new DiffView(); view.init(cx); await settle();
  let tree = view.render(cx);
  const pic = walk(tree).find((n) => n.kind === "image");
  assert.ok(pic, "an image element");
  assert.match(pic.props.path[0], /^data\/office-files\/previews\/\d+-\d+\.png$/);
  assert.deepEqual(readFileSync(join(H.home, pic.props.path[0])), png, "the copy is the picture");
  click(tree, "gc-diff-pic");
  tree = view.render(cx);
  assert.ok(!walk(tree).some((n) => n.kind === "image"), "Diff shows the diff");
  H.shared["office-files.ask"] = null;
  click(tree, "gc-diff-open");
  assert.equal(H.shared["office-files.ask"].path, "logo.png", "Open asks the panel for the file window");
});

await test("a deleted picture previews its version in HEAD", async () => {
  const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");
  const dir = join(base, "deleted-pic");
  mkdirSync(dir);
  const g = (...a) => execFileSync("git", a, { cwd: dir, env, encoding: "utf8" });
  g("init", "-q", "-b", "main");
  writeFileSync(join(dir, "gone.png"), png);
  g("add", "."); g("commit", "-qm", "add picture");
  rmSync(join(dir, "gone.png"));
  const savedSpaces = H.spaces, savedPanes = H.panes, savedView = H.shared["office-files.view"], savedProps = H.currentProps;
  try {
    H.spaces = [{ id: "gone-space", active: true, folder: dir, tabs: [{ id: "gone-tab", name: "gone.png", active: true }] }];
    H.panes = [{ pane: "gp", tab: "gone-tab", terminal: null, mod: "office-files", cwd: dir }];
    H.shared["office-files.view"] = { "gone-space": { tab: "gone-tab", item: { area: "file", path: "gone.png", status: "D", binary: true, add: 0, del: 0 }, source: { root: dir, on: null } } };
    H.currentProps = { role: "diff", space: "gone-space" };
    const view = new DiffView(); view.init(cx); await settle();
    let tree = view.render(cx);
    const pic = walk(tree).find((n) => n.kind === "image");
    assert.ok(pic, "the removed picture is drawn");
    assert.match(pic.props.path[0], /^data\/office-files\/previews\/\d+-\d+\.png$/);
    assert.deepEqual(readFileSync(join(H.home, pic.props.path[0])), png, "the copy is HEAD's picture");
    assert.ok(!byId(tree, "gc-diff-edit") && !byId(tree, "gc-diff-open") && !byId(tree, "gc-diff-out"));
    click(tree, "gc-diff-pic");
    tree = view.render(cx);
    assert.ok(!walk(tree).some((n) => n.kind === "image"), "Diff mode shows the binary notice");
  } finally {
    H.spaces = savedSpaces; H.panes = savedPanes; H.shared["office-files.view"] = savedView; H.currentProps = savedProps;
  }
});

const { default: OfficeFiles } = await import(pathToFileURL(join(base, "mod/main.js")).href);

await test("Files refresh budget, independent focused badge, and linked worktree catch-up", async () => {
  const saved = { spaces: H.spaces, panes: H.panes, focused: H.focused, currentProps: H.currentProps, layout: H.layout, window: H.window, exec: H.exec, watch: H.watch };
  const prefs = { ...localStorage.m }, dirty = H.shared["office.dirtyCount"];
  const clock = Date.now, gitIn = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8" });
  const pin = join(base, "budget-pin"), focus = join(base, "budget-focus");
  let now = Date.now();
  try {
    for (const dir of [pin, focus]) {
      mkdirSync(dir); gitIn(dir, "init", "-q", "-b", "main"); gitIn(dir, "commit", "-q", "--allow-empty", "-m", "initial");
    }
    writeFileSync(join(pin, ".git/info/exclude"), ".worktrees/\n");
    const calls = [], watchers = new Map();
    let failedStatus = null;
    H.watch = path => new Promise(resolve => watchers.set(path, resolve));
    H.exec = (cmd, args, opts = {}) => {
      calls.push({ cmd, args, cwd: opts.cwd });
      if (failedStatus && cmd === "git" && args.includes("status"))
        return Promise.resolve({ code: 128, stderr: failedStatus, stdout: "" });
      return saved.exec(cmd, args, opts);
    };
    H.spaces = [{ id: "budget", active: true, folder: pin }];
    H.panes = [{ pane: "focused", cwd: focus }];
    H.focused = { pane: "focused", cwd: focus };
    H.currentProps = { tab: "files", officeSidebar: true };
    H.window = { active: true, visible: true };
    H.layout = { id: "panel", children: [{ id: "panel-body", active: "files" }] };
    Date.now = () => now;
    const start = timers.length;
    const host = new OfficeFiles(); host.init({}, cx);
    host.tops.set(JSON.stringify([null, pin]), { root: pin, on: null, git: true });
    const draw = async () => { host.render(cx); await settle(); };
    const tick = async () => {
      calls.length = 0; now += 10000;
      for (const cb of timers.slice(start)) cb(cx);
      await settle();
      return calls.filter(c => c.cmd === "git");
    };
    const has = (c, arg) => c.args.includes(arg);
    await draw();
    for (const n of [0, 8]) {
      for (let i = 0; i < n; i++) gitIn(pin, "worktree", "add", "-q", "-b", "worker" + i, join(pin, ".worktrees", "w" + i));
      host.refresh(cx); await settle();
      const budget = [];
      for (let i = 0; i < 3; i++) {
        const g = await tick();
        budget.push(g.length);
        assert.equal(g.filter(c => c.cwd === focus && has(c, "--porcelain=v2")).length, 1);
        assert.equal(g.filter(c => c.cwd === pin && has(c, "--porcelain=v1")).length, 1);
        assert.ok(!g.some(c => ["--numstat", "stash", "remote", "log"].some(a => has(c, a))));
        assert.equal(g.filter(c => has(c, "worktree")).length, i === 2 ? 1 : 0);
      }
      assert.deepEqual(budget, [3, 3, 4 + 2 * n]);
    }
    writeFileSync(join(pin, "pin.txt"), "one");
    writeFileSync(join(focus, "focus.txt"), "one");
    writeFileSync(join(focus, "two.txt"), "two");
    writeFileSync(join(pin, ".worktrees/w0/pending.txt"), "worker");
    host.panel.setTab("review", cx); await draw();
    const review = await tick();
    assert.equal(review.length, 2);
    assert.ok(review.every(c => c.cwd === focus && (has(c, "rev-parse") || has(c, "--porcelain=v2"))));
    assert.deepEqual(H.shared["office.dirtyCount"], { spaceId: "budget", count: 2 });
    host.panel.setTab("history", cx); await draw();
    const history = await tick();
    assert.ok(history.some(c => c.cwd === pin && has(c, "log")));
    assert.ok(!history.some(c => c.cwd === focus && !has(c, "--porcelain=v2")));
    assert.deepEqual(H.shared["office.dirtyCount"], { spaceId: "budget", count: 2 });
    host.panel.setTab("files", cx); await draw();
    assert.ok(host.groups.some(g => g.dir === join(pin, ".worktrees/w0") && g.files.some(f => f.path === "pending.txt")));
    H.layout.hidden = true;
    const hidden = await tick();
    assert.equal(hidden.length, 1); assert.equal(hidden[0].cwd, focus);
    assert.equal((await tick()).length, 0, "the hidden badge reads once a minute");
    now += 50000;
    failedStatus = "fatal: connection to host lost";
    await tick();
    assert.equal(H.shared["office.dirtyCount"].count, 2, "a failed status is not an empty checkout");
    H.panes[0].cwd = base;
    await draw(); assert.equal(H.shared["office.dirtyCount"], null, "a different, unavailable checkout must not inherit the old count");
    H.panes[0].cwd = focus;
    failedStatus = "fatal: not a git repository (or any of the parent directories)";
    now += 50000;
    await tick(); assert.equal(H.shared["office.dirtyCount"].count, 0);
    failedStatus = null;
    calls.length = 0;
    host.render(cx); host.render(cx); await settle();
    assert.equal(calls.length, 0, "caught-up renders do not poll");
    calls.length = 0;
    watchers.get(focus)(); watchers.get(pin)(); await settle();
    assert.equal(calls.length, 0, "hidden folder events must not start another poll");
    H.window.active = false;
    assert.equal((await tick()).length, 0); assert.equal(calls.length, 0);
    writeFileSync(join(pin, ".worktrees/w1/during-sleep"), "external");
    H.layout.hidden = false; H.window.active = true; calls.length = 0;
    await draw();
    assert.ok(calls.some(c => c.cmd === "git" && has(c, "worktree")), "refocus scans immediately, before the next tick");
    assert.ok(host.groups.some(g => g.files.some(f => f.path === "during-sleep")));
    host.panel.setTab("changes", cx); await draw();
    assert.equal(host.panel.root, focus);
    assert.ok(host.panel.entries.some(e => e.path === "two.txt"));
    assert.ok(host.panel.last, "Changes restores its complete commit metadata");
  } finally {
    Date.now = clock; Object.assign(H, saved); localStorage.m = prefs;
    H.shared["office.dirtyCount"] = dirty;
  }
});

await test("Agent worktrees skips the current checkout, but retains committed and live agent files", async () => {
  const root = join(base, "agent-worktree-test"), worker = join(root, ".worktrees/worker");
  const run = (cwd, ...args) => execFileSync("git", args, { cwd, env });
  run(base, "clone", "-q", repo, root);
  writeFileSync(join(root, ".git/info/exclude"), ".worktrees/\n");
  writeFileSync(join(root, "README.md"), "local draft\n");
  const saved = H.currentProps, spaces = H.spaces, realExec = H.exec;
  const storage = { ...localStorage.m }, open = H.shared["office-files.open"];
  const stampDirs = [];
  H.exec = (cmd, args, opts) => {
    if (cmd === "sh" && args[1]?.includes("stat -c %Y")) stampDirs.push(args[3]);
    return realExec(cmd, args, opts);
  };
  try {
    H.spaces = [{ id: "worktree-test", active: true, folder: root }];
    H.currentProps = { folder: root, tab: "files", aurora: true };
    const host = new OfficeFiles(); host.init({}, cx);
    host.tops.set(JSON.stringify([null, root]), { root, on: null, git: true });
    host.render(cx); await settle();
    let tree = host.render(cx);
    assert.ok(!texts(tree).includes("Your checkout"));
    assert.ok(!byId(tree, "of-agent-worktrees"));
    const readme = byId(tree, "of-README.md");
    assert.ok(texts(readme).includes("M"), "the local tree still marks dirty files");
    readme.handlers.mouse_move({ bounds: { width: 300 }, local_position: { x: 95 } }, cx);
    assert.equal(host.panel.glint.id, "of-README.md");
    readme.handlers.hover(false, cx);
    assert.equal(host.panel.glint, null);
    assert.deepEqual(stampDirs, [], "no timestamp reads for the local checkout");

    run(root, "worktree", "add", "-q", "-b", "agent-worker", worker);
    host.refresh(cx); await settle();
    assert.ok(!byId(host.render(cx), "of-agent-worktrees"), "a clean worktree doesn't show an empty card");

    writeFileSync(join(worker, "committed.txt"), "accepted changes\n");
    run(worker, "add", "committed.txt");
    run(worker, "commit", "-qm", "Agent commit");
    writeFileSync(join(worker, "live.txt"), "working draft\n");
    host.refresh(cx); await settle();
    tree = host.render(cx);
    const card = byId(tree, "of-agent-worktrees");
    assert.ok(card);
    for (const text of ["AGENT WORKTREES", "agent-worker", "committed.txt", "live.txt"]) assert.ok(texts(card).includes(text), text);
    assert.ok(!texts(card).includes("README.md"));
    assert.deepEqual(stampDirs, [worker], "only the agent's new files need timestamps");
    click(tree, `ch-${worker}-committed.txt`);
    assert.equal(H.shared["office-files.open"].root, worker, "opening a committed agent file targets its worktree");

    click(host.render(cx), "tab-changes"); await settle();
    assert.ok(byId(host.render(cx), "row-README.md"), "Changes still lists the current checkout");
  } finally {
    H.currentProps = saved;
    H.spaces = spaces;
    H.exec = realExec;
    H.shared["office-files.open"] = open;
    localStorage.m = storage;
  }
});
await test("Files nests project Search and pinned History; Changes and AI stay on the focused checkout", async () => {
  const saved = { spaces: H.spaces, panes: H.panes, focused: H.focused, currentProps: H.currentProps };
  const storage = { ...localStorage.m }, pin = join(base, "pinned");
  mkdirSync(pin);
  const gitPin = (...args) => execFileSync("git", args, { cwd: pin, env });
  gitPin("init", "-q", "-b", "main");
  gitPin("commit", "-q", "--allow-empty", "-m", "Only in pinned checkout");
  writeFileSync(join(pin, "untracked.md"), "pinned change");
  try {
    H.spaces = [{ id: "pinned", active: true, folder: pin }];
    H.panes = [{ pane: "p1", cwd: repo }];
    H.focused = { pane: "p1", cwd: repo };
    H.currentProps = {};
    localStorage.setItem("tab", "history"); // saved by the old four-tab layout
    const host = new OfficeFiles(); host.init({}, cx);
    const gitPanel = host.panel;
    const widths = [280, 320, 370, 400];
    const draw = (width) => {
      host.render(cx).handlers.size_change({ width }, cx);
      const tree = host.render(cx);
      assert.ok(!byId(tree, "tab-history") && !byId(tree, "tab-search"));
      assert.equal(byId(tree, "tab-files").props.aria_selected[0], true);
      assert.ok(!byId(tree, "commit-card") && !byId(tree, "write-main"));
      return tree;
    };
    await settle();
    let commits = 0;
    gitPanel.commit = () => commits++;
    assert.equal(gitPanel.root, pin);
    const graph = walk(draw(280)).find((n) => n.kind === "list" && n.id.startsWith("gc-history"));
    for (const width of widths) {
      const tree = draw(width);
      assert.ok(texts(tree).includes("Only in pinned checkout"));
      assert.equal(byId(tree, "history-repo").props.tooltip[0], pin);
      assert.equal(byId(tree, "tab-changes").props.tooltip[0], "Changes");
      assert.equal(byId(tree, "files-back").props.accessibility_label[0], "Back to Files");
      tree.handlers.key_down({ keystroke: "cmd-enter" }, cx);
      tree.handlers.key_down({ keystroke: "ctrl-enter" }, cx);
      gitPanel.editor.handlers.submit({ secondary: true }, cx);
    }
    assert.equal(commits, 0);
    click(draw(280), "tab-changes"); await settle();
    assert.equal(gitPanel.root, repo);
    const changes = host.render(cx);
    assert.ok(byId(changes, "commit-card") && byId(changes, "write-main"));
    changes.handlers.key_down({ keystroke: "ctrl-enter" }, cx);
    assert.equal(commits, 1);
    gitPanel.setMessage("focused draft");
    const target = gitPanel.draftTarget, head = gitPanel.branch.oid, beforeMenus = H.overlays.length;
    gitPanel.draftTarget = "another branch";
    click(changes, "commit-menu");
    gitPanel.draftTarget = target;
    gitPanel.branch.oid = "new head";
    click(changes, "write-menu");
    gitPanel.branch.oid = head;
    assert.equal(H.overlays.length, beforeMenus);
    click(changes, "commit-menu");
    assert.equal(H.overlays.length, beforeMenus + 1);
    gitPanel.armed = "discard-old";
    const counts = [H.overlays.length, H.runs.length];
    graph.handlers.item_click(graph.keys[0], cx);
    graph.handlers.item_secondary_click(graph.keys[0], {}, cx);
    assert.deepEqual([H.overlays.length, H.runs.length], counts, "stale graph can't target the other checkout");
    host.tops.set(JSON.stringify([null, pin]), { root: pin, on: null, git: true });
    click(changes, "tab-files");
    assert.deepEqual(gitPanel.menuActions, {});
    assert.equal(gitPanel.armed, null);
    host.render(cx); await settle();
    for (const width of widths) {
      const tree = draw(width);
      assert.equal(byId(tree, "history-repo").props.tooltip[0], pin);
      for (const id of ["of-search", "of-history"]) {
        const button = byId(byId(tree, "of-tools"), id);
        assert.ok(button.handlers.click && button.props.tooltip[0] && button.props.accessibility_label[0]);
        assert.ok(texts(button).includes(id === "of-search" ? "Search" : "History"));
      }
    }
    host.filter.set_value("finder"); host.query = "finder"; host.all = ["finder.md"];
    click(draw(280), "of-search");
    for (const width of widths) {
      const tree = draw(width);
      assert.ok(byId(tree, "search-go") && byId(tree, "search-replace") && byId(tree, "files-back"));
    }
    assert.equal(host.shown(), false);
    assert.equal(host.ctx.root, pin);
    click(draw(320), "files-back");
    assert.equal(host.shown(), true);
    assert.equal(host.filter.value(), "finder");
    assert.ok(byId(draw(320), "fd-finder.md"));
    click(draw(320), "of-history"); await settle();
    assert.equal(gitPanel.root, pin);
    assert.equal(host.shown(), false);
    assert.ok(texts(draw(320)).includes("Only in pinned checkout"));
    assert.deepEqual([H.overlays.length, H.runs.length], counts);
    click(draw(280), "files-back"); await settle();
    assert.equal(gitPanel.root, repo);
    assert.equal(gitPanel.message, "focused draft");
    click(draw(320), "of-pin"); // now follow the focused pane
    click(draw(320), "of-history"); await settle();
    assert.equal(gitPanel.root, repo);
    assert.equal(byId(draw(320), "history-repo").props.tooltip[0], repo);
    assert.ok(!texts(draw(320)).includes("Only in pinned checkout"));
    H.panes[0].cwd = base; // no repository
    host.render(cx); await settle();
    assert.ok(texts(draw(280)).includes("Not a git repository"));
    click(draw(280), "files-back");
    assert.equal(host.shown(), true);
    await settle();
  } finally { Object.assign(H, saved); localStorage.m = storage; }
});

let fileTabProps;
await test("Files opens the window on click, or a reusable Herdr tab from the menu", async () => {
  const terminal = { id: "tb1", name: "Terminal", active: true };
  H.spaces = [{ id: "sp1", active: true, machine: null, folder: repo, tabs: [terminal] }];
  H.panes = [{ pane: "p1", tab: "tb1", terminal: "t1", cwd: repo }];
  H.focused = { space: "sp1", tab: "tb1", pane: "p1", terminal: "t1", cwd: repo };
  H.currentProps = { tab: "files" };
  H.shared["office-files.ask"] = null;
  const host = new OfficeFiles(); host.init({}, cx);
  host.render(cx); await settle(); // resolve the Space's checkout, then list it
  host.render(cx);
  await settle();
  H.runs = [];
  const files = host.render(cx);
  assert.ok(byId(files, "of-pin").props.accessibility_label);
  click(files, "of-add");
  assert.deepEqual(H.overlays.at(-1).props.items.slice(0, 2).map(i => i.label), ["New file…", "New folder…"]);
  host.all = ["README.md", "src/app.ts"]; host.query = "app"; host.filter.set_value("app");
  const found = host.render(cx);
  assert.ok(byId(found, "fd-src/app.ts"));
  click(found, "of-clear");
  assert.equal(host.filter.value(), "");
  assert.ok(byId(host.render(cx), "of-all").handlers["mouse_down:right"]);
  click(host.render(cx), "of-README.md");
  assert.equal(H.overlays.at(-1).props.viewer, true);
  assert.equal(H.shared["office-files.open"].path, "README.md");
  assert.deepEqual(H.runs, []);

  const chooseTab = async () => {
    const row = byId(host.render(cx), "of-README.md");
    row.handlers["mouse_down:right"]({}, cx);
    chooseMenu(H.overlays.at(-1), "Open in tab");
    host.render(cx); await settle();
  };
  await chooseTab();
  fileTabProps = { role: "file", space: "sp1", root: repo, path: "README.md", on: null };
  assert.deepEqual(H.runs, [["tab.new", { space: "sp1", name: "README.md", mod: "office-files", props: fileTabProps }]]);
  assert.equal(H.overlays.at(-1).kind, "popup", "a menu, not another file window");
  terminal.active = false;
  H.spaces[0].tabs.push({ id: "tbFile", name: "README.md", active: true });
  H.panes.push({ pane: "pFile", tab: "tbFile", mod: "office-files", terminal: null });
  H.focused = { space: "sp1", tab: "tbFile", pane: "pFile" };
  H.currentProps = fileTabProps;
  const file = new OfficeFiles(); file.init({}, cx); await settle();
  const view = file.render(cx);
  assert.ok(byId(view, "ofv-body"));
  assert.ok(!byId(view, "ofv-tabs"), "the native tab needs no floating-window bar");
  assert.equal(file.viewer.tabs[0].text, "r\n");
  H.shared["office-files.open"] = { root: repo, path: "src/app.ts", seq: 123 };
  file.render(cx);
  assert.equal(file.viewer.tabs.length, 1, "window requests don't leak into the tab");
  assert.equal(file.viewer.tabs[0].path, "README.md");
  H.runs = [];
  H.currentProps = { tab: "files" };
  await chooseTab();
  assert.deepEqual(H.runs, [["tab.select", { id: "tbFile" }]]);

  // Changes keeps its diff on the normal click, and offers the file in its own tab too.
  host.panel.setTab("changes", cx); await settle();
  byId(host.render(cx), "row-src/app.ts").handlers["mouse_down:right"]({}, cx);
  chooseMenu(H.overlays.at(-1), "Open in tab");
  host.render(cx); await settle();
  assert.equal(H.runs.at(-1)[0], "tab.new");
  assert.equal(H.runs.at(-1)[1].props.path, "src/app.ts");
});

await test("Search keeps the planned replacement visible and does not open old hits in another checkout", async () => {
  const prev = H.spaces, saved = H.currentProps;
  try {
    H.spaces = [{ id: "first", active: true, folder: repo }];
    H.currentProps = { tab: "search" };
    const host = new OfficeFiles(); host.init({}, cx);
    for (const root of [repo, base]) host.tops.set(JSON.stringify([null, root]), { root, on: null, git: true });
    host.render(cx);
    await settle();
    const hit = { path: "README.md", hits: [{ line: 1, text: "r" }] };
    host.sResults = { groups: [hit], total: 1, query: "r", opts: host.sOpts, key: host.ctx.key };
    host.sRepl = "first draft";
    const tree = host.render(cx);
    assert.ok(byId(tree, "hit-README.md-1"));
    click(tree, "search-replace");
    await settle();
    host.sRepl = "later draft";
    const plan = host.render(cx);
    assert.equal(byId(plan, "search-confirm").props.role[0], "button");
    assert.ok(texts(plan).includes("Replace in 1 file"));
    assert.match(texts(plan).join(" "), /all matches in the listed clean files.*Preview counts may be capped/);
    assert.ok(byId(plan, "search-cancel").props.accessibility_label);
    click(plan, "files-back");
    click(plan, "search-confirm"); // the old confirmation is hidden
    assert.ok(host.sConfirm && !host.sBusy);
    click(host.render(cx), "of-search");
    assert.ok(byId(host.render(cx), "search-confirm"));
    H.spaces = [{ id: "second", active: true, folder: base }];
    const changed = host.render(cx);
    assert.ok(!byId(changed, "search-confirm"), "old plan hidden");
    assert.ok(texts(plan).includes("first draft"), "shows what Confirm will use, not the live input");
    assert.ok(!host.sResults && !byId(changed, "hit-README.md-1"), "no old matches in a new checkout");
    click(plan, "search-confirm"); // late callback from the previous frame
    await settle();
    assert.equal(readFileSync(join(repo, "README.md"), "utf8"), "r\n");
    assert.ok(!host.sBusy);
  } finally { H.spaces = prev; H.currentProps = saved; }
});

await test("Search opens the latest hit at its UTF-16 source line without replacing a dirty tab", async () => {
  const prev = H.spaces, saved = H.currentProps, oldOpen = H.shared["office-files.open"], read = H.read;
  const path = "reading-lines.md", text = "🐝 heading\r\nneedle two\r\nneedle three\r\n";
  writeFileSync(join(repo, path), text);
  let deliver, seq = 0;
  const waiting = new Promise((resolve) => { deliver = resolve; });
  const deferred = [];
  const viewerCx = { ...cx, timer: { ...cx.timer, after: (ms, fn) => { if (ms === 0) deferred.push(fn); } } };
  try {
    H.spaces = [{ id: "read-space", active: true, folder: repo }];
    H.currentProps = { tab: "search" };
    const host = new OfficeFiles(); host.init({}, cx);
    host.tops.set(JSON.stringify([null, repo]), { root: repo, on: null, git: true });
    host.render(cx); await settle();
    const hits = [{ line: 2, text: "needle two" }, { line: 3, text: "needle three" }];
    host.sResults = { groups: [{ path, hits }], total: 2, query: "needle", opts: host.sOpts, key: host.ctx.key };
    const pick = (line) => {
      const tree = host.render(cx), id = `hit-${path}-${line}`;
      checkDetailAction(tree, id, new RegExp(`line ${line}`));
      click(tree, id);
      const req = H.shared["office-files.open"];
      assert.equal(req.line, line);
      assert.equal(req.edit, false);
      // Mock interactions can run within one Date.now() tick.
      H.shared["office-files.open"] = { ...req, seq: ++seq };
    };
    H.read = (p, opts) => p === join(repo, path) ? waiting : read(p, opts);
    pick(2);
    H.currentProps = { viewer: true, overlay: "reading-window" };
    const file = new OfficeFiles(); file.init({}, viewerCx);
    const viewer = file.viewer, tab = viewer.tabs[0];
    pick(3); file.render(viewerCx);
    assert.ok(tab.loading);
    deliver(text); await settle();
    const line3 = text.indexOf("needle three");
    assert.deepEqual(tab.editor.selected_range(), { start: line3, end: line3 }, "uses the newer hit that arrived during load");
    assert.ok(tab.source && !tab.editing, "read-only Markdown source at the result");
    assert.ok(!byId(file.render(viewerCx), "ofv-md-view"));

    viewer.edit(tab, true, cx);
    const editor = tab.editor;
    editor.set_value(text + "unsaved");
    editor.handlers.change({}, cx);
    pick(2); file.render(viewerCx);
    pick(3); file.render(viewerCx);
    assert.equal(deferred.length, 2);
    deferred.shift()(viewerCx);
    assert.equal(editor.selected_range(), null, "an old scheduled jump cannot run after the next pick");
    deferred.shift()(viewerCx);
    assert.deepEqual(editor.selected_range(), { start: line3, end: line3 });
    pick(2); file.render(viewerCx);
    deferred.shift()(viewerCx);
    const line2 = text.indexOf("needle two");
    assert.deepEqual(editor.selected_range(), { start: line2, end: line2 }, "jumps in an already open editor");
    assert.equal(viewer.tabs.length, 1);
    assert.equal(tab.editor, editor);
    assert.ok(tab.dirty);
    assert.equal(editor.value(), text + "unsaved");
    assert.equal(readFileSync(join(repo, path), "utf8"), text, "never writes the file");
  } finally {
    deliver(text);
    H.spaces = prev; H.currentProps = saved; H.shared["office-files.open"] = oldOpen; H.read = read;
    rmSync(join(repo, path), { force: true });
  }
});

await test("file tools keep Send to, copy a selected line, and respect the remote boundary", async () => {
  H.currentProps = fileTabProps;
  const file = new OfficeFiles(); file.init({}, cx); await settle();
  const viewer = file.viewer, tab = viewer.tabs[0];
  const card = byId(file.render(cx), "ofv-tools");
  assert.ok(card.props.flex_wrap);
  const trigger = walk(card).find((el) => el.kind === "popover").props.trigger[0];
  checkDetailAction(trigger, "ofv-send", /Send to/);
  checkDetailAction(card, "ofv-copy", /Copy full path/);
  click(card, "ofv-md");
  tab.editor.set_selected_range({ start: 0, end: 1 });
  click(file.render(cx), "ofv-copy");
  assert.equal(H.clipboard, join(repo, "README.md:1"));
  tab.on = "remote";
  viewer.edit = viewer.outside = () => assert.fail("remote action");
  const remote = file.render(cx);
  for (const [id, name] of [["ofv-edit", /Edit/], ["ofv-out", /Open/]]) {
    assert.equal(checkDetailAction(remote, id, name).disabled[0], true);
    click(remote, id);
  }
});

await test("a tab's draft can be restored without silently overwriting a newer file", async () => {
  const path = join(repo, "README.md");
  H.currentProps = fileTabProps;
  const file = new OfficeFiles(); file.init({}, cx); await settle();
  const tab = file.viewer.tabs[0];
  click(file.render(cx), "ofv-edit");
  tab.editor.set_value("my draft\n");
  tab.editor.handlers.change({}, cx);
  await file.close();
  assert.equal(readFileSync(path, "utf8"), "r\n");
  writeFileSync(path, "agent edit\n");
  const reopened = new OfficeFiles(); reopened.init({}, cx); await settle();
  const view = reopened.render(cx);
  click(view, "ofv-restore");
  assert.equal(reopened.viewer.tabs[0].editor.value(), "my draft\n");
  assert.ok(byId(reopened.render(cx), "ofv-stale"));
  click(reopened.render(cx), "ofv-save"); await settle();
  assert.equal(readFileSync(path, "utf8"), "agent edit\n");
  await reopened.close();
  const again = new OfficeFiles(); again.init({}, cx); await settle();
  click(again.render(cx), "ofv-restore");
  assert.ok(byId(again.render(cx), "ofv-stale"), "closing again does not accept the agent's version as the draft base");
  click(again.render(cx), "ofv-mine"); await settle();
  assert.equal(readFileSync(path, "utf8"), "my draft\n");
  assert.equal(localStorage.getItem("file-tab.draft"), null);
});

await test("the file viewer only marks the completed write saved, not newer typing", async () => {
  const path = join(repo, "save-reading.txt");
  writeFileSync(path, "before\n");
  H.currentProps = { ...fileTabProps, path: "save-reading.txt" };
  const file = new OfficeFiles(); file.init({}, cx); await settle();
  const tab = file.viewer.tabs[0];
  click(file.render(cx), "ofv-edit");
  tab.editor.set_value("submitted\n"); tab.editor.handlers.change({}, cx);
  const unblock = delayWrite();
  try {
    click(file.render(cx), "ofv-save");
    await Promise.resolve();
    tab.editor.set_value("next draft\n"); tab.editor.handlers.change({}, cx);
  } finally { unblock(); }
  await settle();
  assert.equal(readFileSync(path, "utf8"), "submitted\n");
  assert.equal(tab.editor.value(), "next draft\n");
  assert.ok(tab.dirty && tab.editing);
  assert.equal(checkDetailAction(file.render(cx), "ofv-done", /Done/).disabled[0], true);
  assert.ok(texts(file.render(cx)).includes("Saved; newer edits are unsaved"));
  click(file.render(cx), "ofv-save"); await settle();
  assert.equal(readFileSync(path, "utf8"), "next draft\n");
  assert.ok(!tab.dirty);
});

await test("a save finishing after file-tab close cannot erase newer or reverted recovery text", async () => {
  for (const next of ["next draft\n", "before\n"]) {
    const path = join(repo, "closed-save.txt");
    writeFileSync(path, "before\n");
    H.currentProps = { ...fileTabProps, path: "closed-save.txt" };
    const file = new OfficeFiles(); file.init({}, cx); await settle();
    const tab = file.viewer.tabs[0];
    click(file.render(cx), "ofv-edit");
    tab.editor.set_value("submitted\n"); tab.editor.handlers.change({}, cx);
    const unblock = delayWrite();
    try {
      click(file.render(cx), "ofv-save");
      await Promise.resolve();
      tab.editor.set_value(next); tab.editor.handlers.change({}, cx);
      assert.equal(tab.dirty, next !== "before\n");
      await file.close();
      assert.deepEqual(JSON.parse(localStorage.getItem("file-tab.draft")), { base: "before\n", value: next });
    } finally { unblock(); }
    await settle();
    assert.equal(readFileSync(path, "utf8"), "submitted\n", "only the old snapshot was saved");
    assert.deepEqual(JSON.parse(localStorage.getItem("file-tab.draft")), { base: "before\n", value: next });

    const reopened = new OfficeFiles(); reopened.init({}, cx); await settle();
    click(reopened.render(cx), "ofv-restore");
    const restored = reopened.viewer.tabs[0];
    assert.equal(restored.editor.value(), next);
    assert.equal(restored.stale, "submitted\n", "keep the observed base; a changed file still needs an explicit choice");
    assert.equal(readFileSync(path, "utf8"), "submitted\n", "restoring does not write");
    click(reopened.render(cx), "ofv-theirs");
    await reopened.close();
    assert.equal(localStorage.getItem("file-tab.draft"), null);
  }
});

const stashFixture = async (name) => {
  const root = join(base, name);
  mkdirSync(root);
  const git = (...args) => execFileSync("git", args, { cwd: root, env, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  const body = (file) => readFileSync(join(root, file), "utf8");
  const write = (file, value) => writeFileSync(join(root, file), value);
  write("a", "first\n"); write("b", "second\n");
  git("add", "."); git("commit", "-qm", "init");
  const make = (file, value) => {
    write(file, value);
    git("stash", "push", "-qm", value.trim(), "--", file);
    return git("rev-parse", "refs/stash").trim();
  };
  const list = () => git("stash", "list", "--format=%H").trim().split("\n").filter(Boolean);
  const host = new Panel();
  H.currentProps = { folder: root, tab: "changes" };
  host.init(cx); await settle();
  const refresh = async () => { host.refresh(cx); await settle(); };
  const choose = async (menu, label) => { chooseMenu(menu, label); host.render(cx); await settle(); };
  return { root, git, body, make, list, host, refresh, choose };
};

await test("a stash popup and diff stay tied to the reviewed stash when reflog positions change", async () => {
  const s = await stashFixture("stash-menu");
  const first = s.make("a", "task A\n"); await s.refresh();
  const picked = s.host.stashes[0];
  assert.equal(picked.hash, first);
  s.host.stashMenu(picked, cx);
  const overlay = H.overlays.at(-1), saved = H.currentProps;
  H.currentProps = { ...overlay.props, overlay: "test-popup" };
  const menu = new Menu(); menu.init(cx);
  const drop = overlay.props.items.findIndex(it => it.label === "Drop");
  menu.choose(drop, cx);
  H.currentProps = saved;
  const newer = s.make("b", "task B\n"); await s.refresh();
  H.currentProps = { ...overlay.props, overlay: "test-popup" };
  menu.choose(drop, cx);
  H.currentProps = saved;
  s.host.render(cx); await settle();
  assert.deepEqual(s.list(), [newer, first], "a confirmed Drop cannot remove the replacement at stash@{0}");
  assert.match(s.host.note, /stash list moved/);
  const { loadDiff } = await import(pathToFileURL(join(lib, "diff.js")).href);
  const { lines: diff } = await loadDiff(picked, { root: s.root, on: null, hasHead: true });
  assert.ok(diff.includes("+task A"));
  assert.ok(!diff.includes("+task B"));
  await assert.rejects(loadDiff({ area: "stash", ref: picked.ref }, { root: s.root, on: null, hasHead: true }), /Reopen this stash/);
});


await test("a stale Stash menu cannot apply or pop onto another branch", async () => {
  const s = await stashFixture("stash-branch");
  const hash = s.make("a", "belongs to main\n"); await s.refresh();
  s.host.stashMenu(s.host.stashes[0], cx);
  const before = H.overlays.at(-1);
  s.git("switch", "-qc", "other");
  await s.choose(before, "Pop"); // the panel still shows main
  assert.deepEqual(s.list(), [hash]);
  assert.equal(s.body("a"), "first\n");
  assert.match(s.host.note, /HEAD changed/);
  s.host.stashMenu(s.host.stashes[0], cx);
  const after = H.overlays.at(-1);
  s.git("switch", "-q", "main"); await s.refresh();
  await s.choose(after, "Apply"); // the panel has already seen the switch
  assert.deepEqual(s.list(), [hash]);
  assert.equal(s.body("a"), "first\n");
  assert.match(s.host.note, /Reopen the Git menu/);
});

await test("an armed inline Drop cannot confirm at a different stash with the same row position", async () => {
  const s = await stashFixture("stash-inline");
  const first = s.make("a", "inline A\n"); await s.refresh();
  const hover = () => {
    const row = walk(s.host.render(cx)).find(x => typeof x.id === "string" && x.id.startsWith("row-stash-stash@{0}"));
    row.handlers.hover(true, cx);
    const tree = s.host.render(cx);
    const button = walk(tree).find(x => typeof x.id === "string" && x.id.startsWith("drop-stash-stash@{0}"));
    return { tree, id: button.id };
  };
  const pending = hover();
  click(pending.tree, pending.id);
  const newer = s.make("b", "inline B\n"); await s.refresh();
  const current = hover();
  click(current.tree, current.id);
  await settle();
  assert.deepEqual(s.list(), [newer, first], "a new stash needs its own confirmation");
  click(s.host.render(cx), current.id); await settle();
  assert.deepEqual(s.list(), [first]);
});

await test("Pop latest checks the menu target and Pop keeps stashes if the list moves after apply", async () => {
  const s = await stashFixture("stash-pop");
  const ahead = s.make("b", "task B\n");
  s.git("stash", "drop", "--quiet", "refs/stash@{0}");
  const first = s.make("a", "task A\n"); await s.refresh();
  s.host.optionsMenu(cx);
  const latest = H.overlays.at(-1);
  s.git("stash", "store", "-m", "task B", ahead);
  await s.choose(latest, "Pop latest stash");
  assert.deepEqual(s.list(), [ahead, first]);
  assert.equal(s.body("a"), "first\n"); assert.equal(s.body("b"), "second\n");

  s.git("stash", "drop", "--quiet", "refs/stash@{0}");
  await s.refresh();
  const actualExec = H.exec;
  try {
    H.exec = async (bin, argv, opts) => {
      const result = await actualExec(bin, argv, opts);
      if (bin === "git" && opts?.cwd === s.root && argv[0] === "stash" && argv[1] === "apply" && result.code === 0) {
        assert.equal(argv[2], first);
        s.git("stash", "store", "-m", "task B", ahead);
      }
      return result;
    };
    s.host.stashMenu(s.host.stashes[0], cx);
    await s.choose(H.overlays.at(-1), "Pop");
  } finally { H.exec = actualExec; }
  assert.equal(s.body("a"), "task A\n");
  assert.deepEqual(s.list(), [ahead, first], "the guarded drop did not run");
  assert.match(s.host.note, /Changes applied.*No stash was dropped/);

  await s.refresh();
  s.host.stashMenu(s.host.stashes[0], cx);
  await s.choose(H.overlays.at(-1), "Pop");
  assert.equal(s.body("b"), "task B\n");
  assert.deepEqual(s.list(), [first], "a stable target still pops");
});

rmSync(base, { recursive: true, force: true });
console.log(`\n${passed} passed${process.exitCode ? ", some failed" : ""}`);
clearInterval(keepAlive);
process.exit(process.exitCode ?? 0);
