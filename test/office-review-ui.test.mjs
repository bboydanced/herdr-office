// Exercise the actual Files panel and Git worktrees. Agent discovery and tab
// creation stop at the Herdr boundary: no agent CLI or provider is contacted.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const base = realpathSync(mkdtempSync(join(tmpdir(), "office-review-")));
after(() => rmSync(base, { recursive: true, force: true }));
const files = fileURLToPath(new URL("../mods/office-files/", import.meta.url));
const lib = join(base, "mod");
for (const dir of ["", "changes"]) {
  mkdirSync(join(lib, dir));
  for (const file of readdirSync(join(files, dir)).filter(f => f.endsWith(".js"))) {
    const source = readFileSync(join(files, dir, file), "utf8");
    writeFileSync(join(lib, dir, file), source.replace(/from "(gpui-kit|gpui-base|herdr)"/g,
      `from "${dir ? ".." : "."}/host.mjs"`));
  }
}
writeFileSync(join(lib, "host.mjs"), `
const H = globalThis.__herdr;
function element() {
  const node = { kids: [] };
  const el = new Proxy(node, { get(t, key) {
    if (key === "raw") return t;
    if (key === "child") return child => { t.kids.push(child); return el; };
    if (key === "children") return children => { t.kids.push(...children); return el; };
    if (key === "when") return (on, fn) => on ? fn(el) : el;
    return (...args) => { t[key] = args[0]; return el; };
  }});
  return el;
}
export const div = element, svg = element, image = element, v_flex = element, h_flex = element;
export const TextareaState = { new() {
  if (H.rendering) throw new Error("Herdr forbids allocating input states during render.");
  return {
    text: "", handlers: {}, value() { return this.text; }, set_value(text) { this.text = text; },
    on(name, fn) { this.handlers[name] = fn; }, set_selected_range() {}, set_auto_grow() {},
  };
} };
export const Textarea = { new: state => element().state(state) };
export const InputState = TextareaState, Input = Textarea;
export const settings = () => ({}), theme = () => ({}), layoutOptions = () => ({ office_style: H.style });
export const props = () => H.props, spaces = () => H.spaces, panes = () => H.panes ?? [], focused = () => H.focus ?? null;
export const terminals = () => H.terminals ?? [];
export const exec = (...args) => H.exec(...args), run = (...args) => H.run(...args);
export const knownAgents = async () => { H.probes++; return H.known; };
export const watchFolder = async () => { throw new Error("no watches"); };
export const shared = key => H.shared[key], setShared = (key, value) => { H.shared[key] = value; }, notify = () => {};
export const Editor = {}, EditorState = {}, PathBuilder = {}, Background = {}, Scrollbar = {}, v_virtual_list = null;
export const appHome = () => "/tmp/herdr", readTextFile = null, closeOverlay = () => {};
export const writeTextFile = async (...args) => { H.writes.push(args); };
export const openOverlay = spec => { H.popup = spec; };
`);
const H = globalThis.__herdr = {};
const prefs = new Map();
globalThis.localStorage = { getItem: k => prefs.get(k) ?? null, setItem: (k, v) => prefs.set(k, v), removeItem: k => prefs.delete(k) };
const { Panel } = await import(pathToFileURL(join(lib, "changes/panel.js")));
const { Menu } = await import(pathToFileURL(join(lib, "changes/menu.js")));
const { loadDiff } = await import(pathToFileURL(join(lib, "changes/diff.js")));
const env = { ...process.env, GIT_AUTHOR_NAME: "T", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "T",
  GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
function repo(name) {
  const root = join(base, name);
  mkdirSync(join(root, "src"), { recursive: true });
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root, env });
  writeFileSync(join(root, "src", "new.js"), "DO_NOT_ATTACH\n");
  return root;
}
const root = repo("local project"), other = repo("other");
const agents = [
  { key: "codex", name: "Codex", installed: true, run: ["codex"] },
  { key: "pi", name: "Pi", icon: "icons/pi.svg", installed: true, run: ["/tools/pi", "--model", "chosen model"] },
  { key: "missing", name: "Missing", installed: false, run: ["missing"] },
  { key: "empty", name: "Empty", installed: true, run: [] },
  { key: "shell", name: "Shell", installed: true, shell: true, run: ["sh"] },
];
const pending = [];
const cx = {
  spawn(fn) { pending.push(Promise.resolve().then(() => fn(cx))); },
  timer: { every() {}, after(_ms, fn) { H.after = () => fn(cx); } },
  write_to_clipboard(value) { H.clipboard = value; },
  notify() {}, stop_propagation() {}, focus_handle: () => ({ focus() {} }),
};
async function settle() { while (pending.length) await Promise.all(pending.splice(0)); }
const walk = el => el?.raw ? [el.raw, ...el.raw.kids.flatMap(walk)] : [el];
const find = (tree, id) => walk(tree).find(n => n?.id === id);
const click = (tree, id) => find(tree, id).on_click({}, cx);
const type = (editor, text) => { editor.set_value(text); editor.handlers.change({}, cx); };
async function pick(panel, role, name) {
  click(panel.render(cx), `review-${role}`);
  const props = H.props;
  H.props = H.popup.props;
  assert.equal(H.props.title, role.toUpperCase());
  const index = H.props.items.findIndex(it => it.label === name);
  assert.ok(index >= 0);
  const menu = new Menu();
  menu.init(cx);
  menu.choose(index, cx);
  H.props = props;
  panel.render(cx);
  await settle();
}
const temp = "/tmp/office-review.mock123";
async function open({ folder = join(root, "src"), on = null, known = agents, keepPrefs = false } = {}) {
  if (!keepPrefs) prefs.clear();
  Object.assign(H, {
    panes: [], focus: null, terminals: [], shared: {}, writes: [], cleanups: 0, requests: [], result: { code: 0, stdout: "Review this change." },
    props: { folder, on, tab: "changes", aurora: true }, style: "glass", known, probes: 0,
    spaces: [{ active: true, id: "space-1", folder: other, machine: on, tabs: [] }],
    calls: [], launches: [], run(...args) { this.launches.push(args); },
    async exec(cmd, args, { cwd }) {
      this.calls.push([cmd, args, cwd]);
      if (cmd === "mktemp") return { code: 0, stdout: temp + "\n" };
      if (cmd === "sh" && args[2] === "office-review-cleanup") { this.cleanups++; return { code: 0 }; }
      if (cmd === "sh" && args[2] === "office-review") {
        assert.equal(cwd, temp);
        this.requests.push(args.slice(3));
        return this.result;
      }
      assert.equal(cmd, "git");
      const { status: code, stdout, stderr } = spawnSync(cmd, args, { cwd, env, encoding: "utf8" });
      return { code, stdout, stderr };
    },
  });
  const panel = new Panel();
  const render = panel.render.bind(panel);
  panel.render = cx => {
    H.rendering = true;
    try { return render(cx); }
    finally { H.rendering = false; }
  };
  panel.init(cx, { show() {}, render: () => null });
  await settle();
  assert.equal(H.probes, 0);
  click(panel.render(cx), "tab-review");
  await settle();
  return panel;
}

test("Review shows the two agent pickers and editors without starting either action", async () => {
  const panel = await open();
  assert.equal(H.probes, 1);
  for (const style of ["glass", "aurora", "solid"]) for (const width of [275, 720]) {
    H.style = style;
    panel.panelWidth = width;
    const tree = panel.render(cx);
    assert.equal(find(tree, "tab-review").aria_selected, true);
    assert.ok(walk(tree).includes("Agent analysis"));
    assert.ok(walk(tree).includes("Full prompt"));
    assert.ok(walk(tree).includes("Send to new agent"));
    assert.ok(walk(tree).includes("Generate prompt"));
    assert.equal(walk(tree).filter(n => n?.state).length, 2);
    const editor = find(tree, "review-prompt").kids[0].raw.state;
    assert.equal(editor.value(), "");
    assert.equal(find(tree, "review-send").disabled, true);
    assert.equal(editor.handlers.submit, undefined);
    editor.handlers.focus({}, cx);
    assert.equal(find(panel.render(cx), "review-prompt").border_color, "#f0c06e");
    editor.handlers.blur({}, cx);
    assert.deepEqual(walk(tree).filter(n => n?.role === "button").map(n => n.id),
      ["review-analysis", "review-findings", "review-ocr", "review-preset-security", "review-preset-performance", "review-preset-edge-cases", "review-preset-tests", "review-preset-readability",
        "review-writer", "review-generate", "review-format", "review-parallel", "review-reviewer", "review-send"]);
  }
  assert.deepEqual(H.launches, []);
  assert.ok(H.calls.every(([cmd, args]) => cmd === "git" && (!args.includes("diff") || args.includes("--numstat"))));
});

test("Send opens one new tab at the Git root with the selected argv and exact prompt", async () => {
  const panel = await open();
  const task = "  Review $(echo 'x'); `git diff`\n\nKiểm tra hồi quy.  \n";
  type(panel.review.prompt, task);
  await pick(panel, "reviewer", "Pi");
  const tree = panel.render(cx);
  assert.equal(find(tree, "review-reviewer").accessibility_label, "Reviewer: Pi");
  assert.equal(find(tree, "review-writer").accessibility_label, "Writer: Codex");
  assert.deepEqual(H.launches, []);
  click(tree, "review-send");
  click(tree, "review-send");
  await settle();
  assert.deepEqual(H.launches, [["tab.new", { name: "Review · Pi", space: "space-1", folder: root,
    argv: ["/tools/pi", "--model", "chosen model"], task }]]);
  assert.equal(find(panel.render(cx), "review-send").disabled, true);
  H.after();
  assert.equal(find(panel.render(cx), "review-send").disabled, false);
  assert.equal(panel.editor.value(), "");
});

test("No agent, blank prompt, remote Space and non-repository cannot launch", async () => {
  const panel = await open({ known: [] });
  click(panel.render(cx), "review-send");
  assert.equal(find(panel.render(cx), "review-send").disabled, true);
  H.known = agents;
  click(panel.render(cx), "review-retry");
  await settle();
  type(panel.review.prompt, " \n ");
  assert.equal(find(panel.render(cx), "review-send").disabled, true);
  click(panel.render(cx), "review-send");
  assert.deepEqual(H.launches, []);
  for (const options of [{ on: "remote" }, { folder: base }]) {
    const p = await open(options);
    assert.equal(find(p.render(cx), "review-send"), undefined);
    assert.equal(H.probes, 0);
    assert.deepEqual(H.launches, []);
  }
});

test("Switching tabs retains the draft, switching repositories isolates it and invalidates stale actions", async () => {
  const panel = await open();
  const original = "Review both";
  type(panel.review.prompt, original);
  const first = panel.render(cx);
  H.props.folder = other;
  panel.refresh(cx); await settle();
  assert.equal(panel.review.prompt.value(), "");
  type(panel.review.prompt, original);
  click(first, "review-send"); // same prompt but a different repository
  await settle();
  assert.deepEqual(H.launches, []);
  type(panel.review.prompt, "Review only the index");
  click(panel.render(cx), "tab-files"); await settle();
  click(panel.render(cx), "tab-review"); await settle();
  assert.equal(panel.review.prompt.value(), "Review only the index");
  H.props.folder = root;
  panel.refresh(cx); await settle();
  assert.equal(panel.review.prompt.value(), original);
  H.props.folder = other;
  panel.refresh(cx); await settle();
  assert.equal(panel.review.prompt.value(), "Review only the index");
});

test("Changes while checking the root cancel dispatch; launch errors keep the draft", async () => {
  const panel = await open();
  type(panel.review.prompt, "First draft");
  const git = H.exec.bind(H);
  for (const change of [() => type(panel.review.prompt, "edited"), () => { H.spaces[0].id = "moved"; },
    () => { H.props.folder = other; }]) {
    H.exec = async (...args) => { change(); return git(...args); };
    click(panel.render(cx), "review-send"); await settle();
    assert.deepEqual(H.launches, []);
    assert.ok(!panel.review.busy);
    // Each race starts back in the same Space with its original draft.
    H.spaces[0].id = "space-1";
    H.props.folder = join(root, "src");
  }
  H.exec = git;
  H.run = () => { throw new Error("Tab unavailable"); };
  click(panel.render(cx), "review-send"); await settle();
  assert.ok(walk(panel.render(cx)).includes("Tab unavailable"));
  assert.equal(panel.review.prompt.value(), "edited");
});

test("Review Send revalidates the branch and tip even before the panel refreshes", async () => {
  const cases = [
    ["branch", [["commit", "--allow-empty", "-qm", "one"]], ["switch", "-qc", "other"]],
    ["tip", [["commit", "--allow-empty", "-qm", "one"]], ["commit", "--allow-empty", "-qm", "two"]],
    ["detach", [["commit", "--allow-empty", "-qm", "one"]], ["switch", "-q", "--detach"]],
    ["attach", [["commit", "--allow-empty", "-qm", "one"], ["switch", "-q", "--detach"]], ["switch", "-q", "main"]],
    ["first-commit", [], ["commit", "--allow-empty", "-qm", "first"]],
    ["unborn-branch", [], ["symbolic-ref", "HEAD", "refs/heads/other"]],
  ];
  for (const [label, setup, move] of cases) {
    const folder = repo("preflight-" + label);
    const git = args => execFileSync("git", args, { cwd: folder, env });
    setup.forEach(git);
    const panel = await open({ folder });
    type(panel.review.prompt, "Review my draft: " + label);
    const button = panel.render(cx);
    git(move);
    click(button, "review-send"); await settle();
    assert.deepEqual(H.launches, [], label);
    assert.equal(panel.review.prompt.value(), "Review my draft: " + label);
    assert.match(panel.review.error, /branch or HEAD changed/i);
    assert.equal(panel.review.busy, null);
  }
});

test("Review checks the UI again after its last Git read; unchanged detached HEAD can launch", async () => {
  const folder = repo("detached-review");
  for (const args of [["commit", "--allow-empty", "-qm", "base"], ["switch", "-q", "--detach"]])
    execFileSync("git", args, { cwd: folder, env });
  const panel = await open({ folder });
  type(panel.review.prompt, "Review the original");
  const git = H.exec.bind(H);
  H.exec = (...args) => {
    if (args[1].includes("status")) type(panel.review.prompt, "A newer draft");
    return git(...args);
  };
  click(panel.render(cx), "review-send"); await settle();
  assert.deepEqual(H.launches, []);
  assert.equal(panel.review.prompt.value(), "A newer draft");
  H.exec = git;
  click(panel.render(cx), "review-send"); await settle();
  assert.equal(H.launches.length, 1);
  assert.equal(H.launches[0][1].task, "A newer draft");
});

test("Pi generates from Git and focus; only Send starts the independent Codex reviewer", async () => {
  const folder = repo("with changes");
  const git = (...args) => execFileSync("git", args, { cwd: folder, env });
  writeFileSync(join(folder, ".env"), "old sensitive content\n");
  writeFileSync(join(folder, "cart.js"), "old version\n");
  git("add", ".env", "cart.js"); git("commit", "-qm", "base");
  git("mv", ".env", "public.txt");
  writeFileSync(join(folder, "cart.js"), "staged logic\nTOKEN=hide_this_value\n");
  git("add", "cart.js");
  writeFileSync(join(folder, "cart.js"), "unstaged logic\nTOKEN=hide_this_value\n");
  writeFileSync(join(folder, ".env.local"), "another secret\n");
  const panel = await open({ folder });
  await pick(panel, "writer", "Pi");
  assert.deepEqual(H.popup.props.items.map(a => a.label), ["Codex", "Pi"]);
  assert.equal(H.popup.props.items[1].agent.icon, "icons/pi.svg");
  type(panel.review.focus, "Review cart totals");
  H.result.stdout = "```markdown\nCheck cart.js totals.\nLook for double discounts.\n```";
  const tree = panel.render(cx);
  click(tree, "review-generate"); click(tree, "review-generate");
  await settle();
  assert.equal(H.requests.length, 1, panel.review.error);
  assert.equal(H.requests[0][0], "/tools/pi");
  assert.ok(H.requests[0].includes("--no-tools") && !H.requests[0].includes("--model"));
  assert.equal(H.cleanups, 1);
  const [path, input, expected] = H.writes[0];
  assert.equal(path, `${temp}/prompt.txt`);
  assert.equal(expected, null);
  for (const text of ["Review cart totals", "cart.js", "+staged logic", "+unstaged logic", "src/new.js", "[redacted]"])
    assert.ok(input.includes(text), text);
  assert.doesNotMatch(input, /DO_NOT_ATTACH|hide_this_value|old sensitive content|public\.txt|\.env/);
  assert.deepEqual(H.launches, []);
  assert.equal(panel.review.prompt.value(), "Check cart.js totals.\nLook for double discounts.");
  type(panel.review.prompt, "Check cart.js totals only.");
  click(panel.render(cx), "review-send"); await settle();
  assert.equal(H.launches[0][1].task, "Check cart.js totals only.");
  assert.deepEqual(H.launches[0][1].argv, ["codex"]);
  const restored = await open({ keepPrefs: true });
  assert.equal(restored.review.writer.key, "pi");
  assert.equal(restored.review.reviewer.key, "codex");
  assert.equal(restored.review.prompt.value(), "");
});

test("Late generation, errors and a changed worktree never overwrite text or start review", async () => {
  const folder = repo("late");
  const panel = await open({ folder });
  type(panel.review.prompt, "My draft");
  const original = H.exec.bind(H);
  for (const change of [() => type(panel.review.prompt, "New draft"),
    () => writeFileSync(join(folder, "different.js"), "new file\n"),
    () => { H.result = { code: 1, stdout: "error" }; },
    () => { H.result = { code: 0, stdout: "  " }; }]) {
    H.exec = (...args) => { if (args[1][2] === "office-review") change(); return original(...args); };
    click(panel.render(cx), "review-generate"); await settle();
    assert.equal(panel.review.prompt.value(), "New draft");
    assert.ok(panel.review.error);
    assert.equal(panel.review.busy, null);
  }
  assert.equal(H.cleanups, 4);
  assert.deepEqual(H.launches, []);
  assert.ok(H.requests.every(args => args.includes("read-only") && args.includes("shell_tool")));
});

test("Antigravity Writer receives one stdin turn and returns only the final result", async () => {
  const agy = { key: "antigravity", name: "Antigravity", installed: true, run: ["/tools/agy", "--model", "interactive"] };
  const panel = await open({ known: [...agents, agy] });
  await pick(panel, "writer", "Antigravity");
  const text = "Review prices.\nCheck the rounding rule.";
  H.result.stdout = [
    { event: "init" },
    { event: "step_update", step_update: { text_delta: "not the prompt" } },
    { event: "result", result: { status: "SUCCESS", response: text } },
  ].map(event => JSON.stringify(event)).join("\n") + "\n";
  type(panel.review.focus, 'Check "discounts"');
  click(panel.render(cx), "review-generate"); await settle();
  assert.equal(panel.review.prompt.value(), text, panel.review.error);
  assert.equal(panel.review.reviewer.key, "codex");
  assert.equal(H.requests.length, 1);
  const [argv] = H.requests;
  assert.equal(argv[0], "/tools/agy");
  assert.equal(argv[argv.indexOf("--input-format") + 1], "stream-json");
  assert.equal(argv[argv.indexOf("--output-format") + 1], "stream-json");
  assert.ok(JSON.parse(argv[argv.indexOf("--settings") + 1]).permissions.deny.includes("command(*)"));
  assert.ok(!argv.includes("-p") && !argv.includes("-i") && !argv.includes("--model"));
  assert.doesNotMatch(argv.join(" "), /discounts|dangerously-skip-permissions/);
  const stdin = H.writes[0][1];
  assert.equal(stdin.split("\n").length, 2);
  const turn = JSON.parse(stdin);
  assert.equal(turn.event, "user");
  assert.match(turn.message.content, /Check "discounts"/);
  assert.match(turn.message.content, /src\/new\.js/);
  assert.deepEqual(H.launches, []);
  H.result.stdout = JSON.stringify({ event: "result", result: { status: "ERROR", response: "partial" } });
  click(panel.render(cx), "review-generate"); await settle();
  assert.match(panel.review.error, /Antigravity/);
  assert.equal(panel.review.prompt.value(), text);
  assert.equal(H.cleanups, 2);
});

test("AGY reviewer receives the full prompt as the value of -i, never a second positional task", async () => {
  const task = 'Review "prices"; $(echo test)\n\nKiểm tra hồi quy.';
  for (const [key, argv, expected] of [
    ["antigravity", ["agy"], ["agy", "-i", task]],
    ["agy", ["/tools/agy", "--model", "chosen"], ["/tools/agy", "--model", "chosen", "-i", task]],
    ["antigravity", ["agy", "-i"], ["agy", "-i", task]],
    ["custom-agi", ["agy", "--prompt-interactive"], ["agy", "--prompt-interactive", task]],
  ]) {
    const agy = { key, name: "Antigravity", installed: true, run: [...argv] };
    const panel = await open({ known: [...agents, agy] });
    await pick(panel, "reviewer", "Antigravity");
    type(panel.review.prompt, task);
    click(panel.render(cx), "review-send"); await settle();
    assert.deepEqual(H.launches, [["tab.new", { space: "space-1", folder: root, name: "Review · Antigravity", argv: expected }]]);
    assert.deepEqual(agy.run, argv);
    assert.deepEqual(H.requests, []);
  }
});

test("A reviewer without a prompt writer still accepts a manual prompt", async () => {
  const panel = await open({ known: [{ key: "custom", name: "Custom", installed: true, run: ["agent-cli"] }] });
  assert.equal(find(panel.render(cx), "review-generate"), undefined);
  type(panel.review.prompt, "Review my branch");
  click(panel.render(cx), "review-send"); await settle();
  assert.deepEqual(H.launches[0][1].argv, ["agent-cli"]);
  assert.deepEqual(H.requests, []);
});

test("An already open revision diff still uses literal paths and ignores live edits", async () => {
  const folder = repo("diff");
  const git = (...args) => execFileSync("git", args, { cwd: folder, env, encoding: "utf8" }).trim();
  const paths = ["a[1].txt", "a1.txt", ":(top)magic.txt"];
  for (const path of paths) writeFileSync(join(folder, path), "before\n");
  git("add", "."); git("commit", "-qm", "init");
  const before = git("rev-parse", "HEAD");
  for (const path of paths) writeFileSync(join(folder, path), `changed ${path}\n`);
  git("commit", "-qam", "change");
  const tip = git("rev-parse", "HEAD");
  await open({ folder });
  for (const path of paths) {
    writeFileSync(join(folder, path), "uncommitted\n");
    const diff = await loadDiff({ area: "review", base: before, tip, path }, { root: folder, hasHead: true });
    assert.deepEqual(diff.lines.filter(line => /^\+[^+]/.test(line)), [`+changed ${path}`]);
  }
});

test("Review focus presets toggle focus text and persist per repo in localStorage", async () => {
  const panel = await open();
  click(panel.render(cx), "review-preset-security");
  assert.equal(panel.review.focus.value(), "security & injection risks");
  assert.equal(find(panel.render(cx), "review-preset-security").aria_selected, true);
  click(panel.render(cx), "review-preset-tests");
  assert.equal(panel.review.focus.value(), "security & injection risks, missing tests & regressions");
  click(panel.render(cx), "review-preset-security");
  assert.equal(panel.review.focus.value(), "missing tests & regressions");
  const restored = await open({ keepPrefs: true });
  assert.equal(restored.review.focus.value(), "missing tests & regressions");
  const isolated = await open({ folder: other, keepPrefs: true });
  assert.equal(isolated.review.focus.value(), "");
});

test("Panel publishes office.dirtyCount and consumes office.filesTab handoffs", async () => {
  const panel = await open();
  assert.deepEqual(H.shared["office.dirtyCount"], { spaceId: "space-1", count: 1 });
  click(panel.render(cx), "tab-changes");
  await settle();
  assert.equal(panel.tab, "changes");
  H.shared["office.filesTab"] = { tab: "review", at: 100 };
  panel.render(cx);
  await settle();
  assert.equal(panel.tab, "review");
  click(panel.render(cx), "tab-changes");
  await settle();
  // Same or older timestamp must not re-switch.
  H.shared["office.filesTab"] = { tab: "review", at: 100 };
  panel.render(cx);
  assert.equal(panel.tab, "changes");
  // Newer timestamp switches again; invalid tab is ignored.
  H.shared["office.filesTab"] = { tab: "nonexistent", at: 150 };
  panel.render(cx);
  assert.equal(panel.tab, "changes");
  H.shared["office.filesTab"] = { tab: "review", at: 200 };
  panel.render(cx);
  await settle();
  assert.equal(panel.tab, "review");
});

// Review Center integration through the real panel, Git and guarded launch path.
const stateOf = panel => panel.review.store.get(panel.review.key).state;
const editorOf = (panel, id) => find(panel.render(cx), "review-" + id).kids[0].raw.state;
const enter = (panel, id, value) => type(editorOf(panel, id), value);
async function press(panel, id) {
  const button = find(panel.render(cx), "review-" + id);
  assert.ok(button && !button.disabled, `${id} unavailable: ${panel.review.error}`);
  button.on_click({}, cx);
  await settle();
}
const example = { severity: "high", title: "Filter", impact: "Ignores the visible rows", path: "src/new.js", line: 1 };

async function track(panel) {
  await press(panel, "analysis");
  type(panel.review.prompt, "Review working changes.");
  await press(panel, "format");
  const prompt = panel.review.prompt.value();
  const id = JSON.parse(prompt.split("\n").at(-1)).run;
  const tree = panel.render(cx);
  click(tree, "review-send");
  click(tree, "review-send");
  await settle();
  assert.equal(stateOf(panel).runs.at(-1)?.id, id, panel.review.error);
  assert.equal(H.launches.at(-1)[1].task, prompt);
  assert.equal(panel.review.prompt.value(), "Review working changes.");
  H.after();
  return id;
}
async function preview(panel, run, data) {
  await press(panel, "import-" + run);
  enter(panel, "report", JSON.stringify({ version: 1, run, ...data }));
  await press(panel, "preview");
  assert.ok(find(panel.render(cx), "review-confirm-import"), panel.review.error);
}
async function manual(panel, title) {
  await press(panel, "new");
  enter(panel, "manual-title", title);
  enter(panel, "manual-impact", "A regression");
  await press(panel, "manual-save");
}

test("Tracked review → fix → independent recheck sends only visible text and confirms evidence", async () => {
  const panel = await open();
  const id = await track(panel);
  assert.equal(H.launches.length, 1);
  assert.equal(stateOf(panel).runs[0].status, "awaiting");
  await preview(panel, id, { findings: [example, { ...example, title: "Separate issue" }] });
  assert.equal(stateOf(panel).findings.length, 0);
  await press(panel, "confirm-import");
  assert.equal(stateOf(panel).findings.length, 2, panel.review.error);
  assert.equal(find(panel.render(cx), "review-diff-f-1"), undefined, "untracked file");
  await press(panel, "select-f-1");
  await press(panel, "prepare-fix");
  const prompt = editorOf(panel, "task").value() + "\nRun the export test.";
  assert.ok(prompt.includes("Filter") && !prompt.includes("Separate issue"));
  enter(panel, "task", prompt);
  assert.equal(H.launches.length, 1);
  await press(panel, "task-send");
  assert.equal(H.launches[1][1].task, prompt);
  assert.equal(stateOf(panel).findings[0].status, "requested");
  H.after();
  await press(panel, "select-f-1");
  await press(panel, "request-recheck");
  assert.equal(find(panel.render(cx), "review-assignee").accessibility_label, "Verifier: Pi");
  await press(panel, "task-send");
  H.after();
  assert.equal(H.launches.length, 3);
  const check = stateOf(panel).runs[1].id;
  assert.ok(H.launches[2][1].task.includes(check));
  await preview(panel, check, { verdicts: [{ id: "f-1", verdict: "fixed", evidence: "Export test passed" }] });
  assert.equal(stateOf(panel).findings[0].status, "pending");
  await press(panel, "confirm-import");
  assert.deepEqual(stateOf(panel).findings.map(f => f.status), ["verified", "open"]);
  await press(panel, "copy");
  assert.match(H.clipboard, /Verified \(1\)/);
  assert.ok(!H.clipboard.includes(root));
  assert.equal(H.launches.length, 3);
  assert.ok(!JSON.stringify([...prefs]).includes("Separate issue"));
  await press(panel, "analysis");
  assert.equal(panel.review.prompt.value(), "Review working changes.");
});

test("Edits invalidate report previews, confirmations revalidate Git, historical reports keep their revision", async () => {
  const folder = repo("historical");
  const commit = () => execFileSync("git", ["commit", "--allow-empty", "-qm", "new"], { cwd: folder, env });
  commit();
  const panel = await open({ folder });
  const id = await track(panel);
  await preview(panel, id, { findings: [example] });
  const old = panel.render(cx);
  enter(panel, "report", "wrong");
  click(old, "review-confirm-import"); await settle();
  await press(panel, "preview");
  assert.match(panel.review.error, /JSON/);
  assert.equal(editorOf(panel, "report").value(), "wrong");
  assert.equal(stateOf(panel).findings.length, 0);
  enter(panel, "report", JSON.stringify({ version: 1, run: id, findings: [example] }));
  await press(panel, "preview");
  commit();
  await press(panel, "confirm-import");
  assert.match(panel.review.error, /HEAD changed/);
  assert.equal(stateOf(panel).runs[0].status, "awaiting");
  panel.refresh(cx); await settle();
  assert.ok(!find(panel.render(cx), "review-confirm-import"));
  await press(panel, "preview");
  assert.equal(find(panel.render(cx), "review-confirm-import").accessibility_label, "Import as historical");
  await press(panel, "confirm-import");
  assert.notEqual(stateOf(panel).findings[0].history[0].head, panel.branch.oid);
  await press(panel, "select-f-1");
  await press(panel, "request-recheck");
  await press(panel, "task-send");
  H.after();
  const check = stateOf(panel).runs[1].id;
  commit();
  H.clipboard = "unchanged";
  await press(panel, "copy");
  assert.equal(H.clipboard, "unchanged");
  panel.refresh(cx); await settle();
  assert.equal(find(panel.render(cx), "review-import-" + check).disabled, true);
  await press(panel, "cancel-" + check);
  assert.equal(stateOf(panel).findings[0].status, "open");
});

test("Same checkout across Spaces keeps separate reports, drafts and guarded actions", async () => {
  const panel = await open();
  const id = await track(panel);
  await preview(panel, id, { findings: [example] });
  const previous = panel.render(cx);
  H.spaces[0].id = "other-space";
  click(previous, "review-confirm-import"); await settle();
  panel.refresh(cx); await settle();
  assert.equal(panel.review.prompt.value(), "");
  assert.equal(stateOf(panel).runs.length, 0);
  await press(panel, "findings");
  await manual(panel, "Private to other Space");
  assert.equal(stateOf(panel).findings.length, 1);
  H.spaces[0].id = "space-1";
  panel.refresh(cx); await settle();
  assert.equal(stateOf(panel).runs[0].status, "awaiting");
  assert.ok(editorOf(panel, "report").value().includes(id));
  await press(panel, "confirm-import");
  assert.deepEqual(stateOf(panel).findings.map(f => f.title), ["Filter"]);
});

test("Manual findings, Retry, opt-in persistence, dismissal races and clear confirmation", async () => {
  const panel = await open({ known: [] });
  await press(panel, "findings");
  await manual(panel, "Manual issue");
  await press(panel, "select-f-1");
  await press(panel, "prepare-fix");
  assert.equal(find(panel.render(cx), "review-task-send").disabled, true);
  await press(panel, "analysis");
  H.known = agents;
  await press(panel, "retry");
  await press(panel, "findings");
  assert.equal(find(panel.render(cx), "review-task-send").disabled, false);
  await press(panel, "task-close");
  await press(panel, "details-f-1");
  await press(panel, "dismiss-f-1");
  const input = editorOf(panel, "reason");
  type(input, "First reason");
  const git = H.exec.bind(H);
  H.exec = (...args) => {
    if (args[1].includes("status")) type(input, "Updated reason");
    return git(...args);
  };
  await press(panel, "confirm-dismiss");
  assert.equal(stateOf(panel).findings[0].status, "open");
  H.exec = git;
  await press(panel, "confirm-dismiss");
  assert.equal(stateOf(panel).findings[0].history.at(-1).note, "Updated reason");
  assert.ok(!JSON.stringify([...prefs]).includes("Manual issue"));
  await press(panel, "storage");
  await press(panel, "remember");
  const restored = await open({ keepPrefs: true });
  assert.equal(stateOf(restored).findings[0].status, "dismissed");
  await press(restored, "findings");
  await press(restored, "details-f-1");
  await press(restored, "reopen-f-1");
  await press(restored, "storage");
  await press(restored, "clear");
  assert.equal(stateOf(restored).findings[0].status, "open");
  await press(restored, "clear-confirm");
  assert.equal(stateOf(restored).runs.length, 0);
  assert.ok(!JSON.stringify([...prefs]).includes("Manual issue"));
  assert.equal(H.launches.length, 0);
});

test("A full local history leaves the new finding editable and recoverable in memory", async () => {
  const panel = await open();
  await press(panel, "findings");
  await press(panel, "storage");
  await press(panel, "remember");
  for (let i = 1; i <= 20; i++) await manual(panel, "Issue " + i);
  await manual(panel, "Issue 21");
  assert.match(panel.review.error, /20 runs/);
  assert.equal(stateOf(panel).runs.length, 20);
  await press(panel, "stop-remembering");
  assert.equal(editorOf(panel, "manual-title").value(), "Issue 21");
  await press(panel, "manual-save");
  assert.equal(stateOf(panel).runs.length, 21);
  assert.ok(!JSON.stringify([...prefs]).includes("Issue 21"));
});

test("Two reviewers can link reports without losing sources or silently starting another CLI", async () => {
  const folder = repo("tracked paths");
  const git = (...args) => execFileSync("git", args, { cwd: folder, env });
  for (const path of ["cart[1].js", "cart1.js"]) writeFileSync(join(folder, path), "initial\n");
  git("add", "."); git("commit", "-qm", "base");
  for (const path of ["cart[1].js", "cart1.js"]) writeFileSync(join(folder, path), "edit " + path + "\n");
  const panel = await open({ folder });
  const first = await track(panel);
  await press(panel, "analysis");
  await pick(panel, "reviewer", "Pi");
  const second = await track(panel);
  for (const run of [first, second]) {
    await preview(panel, run, { findings: [{ ...example, path: "cart[1].js" }] });
    await press(panel, "confirm-import");
  }
  await press(panel, "details-f-1");
  await press(panel, "link-f-2");
  assert.deepEqual(stateOf(panel).findings.map(f => f.links), [["f-2"], ["f-1"]]);
  assert.deepEqual(stateOf(panel).runs.map(r => r.agent), ["Codex", "Pi"]);
  let chosen;
  panel.pick = item => { chosen = item; };
  await press(panel, "diff-f-1");
  assert.equal(chosen, panel.entries.find(e => e.path === "cart[1].js"));
  const patch = await loadDiff(chosen, { root: folder, hasHead: true });
  assert.deepEqual(patch.lines.filter(l => /^\+[^+]/.test(l)), ["+edit cart[1].js"]);
  for (const style of ["glass", "aurora", "solid"]) for (const width of [275, 720]) {
    H.style = style;
    panel.panelWidth = width;
    assert.ok(find(panel.render(cx), "review-finding-f-2"));
  }
  enter(panel, "filter-file", "no-match");
  assert.ok(!find(panel.render(cx), "review-finding-f-1"));
  assert.equal(H.launches.length, 2);
});

test("Failed tracked sends are retryable and a changing draft cannot assign a fix", async () => {
  const panel = await open();
  type(panel.review.prompt, "Review this");
  await press(panel, "format");
  const original = panel.review.prompt.value();
  const dispatch = H.run;
  H.run = () => { throw new Error("Unavailable"); };
  await press(panel, "send");
  assert.equal(panel.review.prompt.value(), original);
  assert.equal(stateOf(panel).runs.length, 0);
  H.run = dispatch;
  await press(panel, "send");
  H.after();
  const run = stateOf(panel).runs[0];
  await preview(panel, run.id, { findings: [example] });
  await press(panel, "confirm-import");
  await press(panel, "select-f-1");
  await press(panel, "prepare-fix");
  const task = editorOf(panel, "task");
  const git = H.exec.bind(H);
  H.exec = (...args) => {
    if (args[1].includes("status")) type(task, "Do something else");
    return git(...args);
  };
  await press(panel, "task-send");
  assert.equal(H.launches.length, 1);
  assert.equal(stateOf(panel).findings[0].status, "open");
  assert.equal(editorOf(panel, "task").value(), "Do something else");
});

test("Parallel review captures one result per reviewer, tolerates partial failure and requires confirmation", async () => {
  const panel = await open();
  const original = H.exec.bind(H), calls = [];
  let done, dirs = 0;
  const gate = new Promise(resolve => { done = resolve; });
  H.exec = async (cmd, args, options) => {
    if (cmd === "mktemp") return { code: 0, stdout: temp + (++dirs) };
    if (args[2] !== "office-review-batch") return original(cmd, args, options);
    const task = H.writes.find(([path]) => path === args[3])[1];
    calls.push(task);
    if (calls.length === 2) done();
    await gate;
    if (args[4].endsWith("pi")) return { code: 1 };
    const run = JSON.parse(task.split("\n").at(-1)).run;
    return { code: 0, stdout: JSON.stringify({version: 1, run, findings: [example]}) };
  };
  type(panel.review.prompt, "Review src/new.js");
  await press(panel, "parallel");
  for (const key of ["codex", "pi"]) await press(panel, "choose-" + key);
  const tree = panel.render(cx);
  await press(panel, "run-batch");
  assert.equal(calls.length, 2);
  assert.ok(calls.every(task => walk(tree).includes(task)));
  assert.equal(stateOf(panel).runs.length, 0);
  const {ready, failures} = panel.review.center.collection;
  assert.equal(failures.length, 1);
  await press(panel, "result-" + ready[0].run.id);
  assert.ok(!find(panel.render(cx), "review-report"));
  await press(panel, "confirm-import");
  assert.equal(stateOf(panel).findings[0].title, example.title);
  assert.equal(panel.review.center.collection.ready.length, 0);
  assert.equal(H.launches.length, 0);
});

test("PR sync confirms only once, never marks a GitHub-only review clean or launches agents", async () => {
  const folder = repo("PR sync");
  execFileSync("git", ["commit", "--allow-empty", "-qm", "pr"], {cwd:folder,env});
  const panel = await open({folder});
  const original = H.exec.bind(H);
  const pr = { id:"PR1", number:42, state:"OPEN", headRefName:"main", headRefOid:panel.branch.oid };
  const comments = { pageInfo:{hasNextPage:false}, nodes:[
    {id:"test1",body:"Fix filter",state:"SUBMITTED",outdated:false,isMinimized:false}] };
  H.exec = async (cmd,args,opts) => {
    if (cmd !== "gh") return original(cmd,args,opts);
    const reviewThreads = { pageInfo:comments.pageInfo, nodes:[{path:"src/test.js", isResolved:false, isOutdated:false, comments}] };
    return {code:0,stdout:JSON.stringify(args[0] === "pr" ? pr : {data:{node:{...pr,reviewThreads}}})};
  };
  await press(panel,"findings");
  await press(panel,"sync-pr");
  const capture = panel.review.center.collection.ready[0];
  await press(panel, "result-" + capture.run.id);
  await press(panel,"confirm-import");
  await press(panel,"sync-pr");
  assert.equal(panel.review.center.collection.ready.length,0);
  assert.equal(stateOf(panel).findings.length,1);
  assert.equal(stateOf(panel).runs[0].agent,"GitHub PR #42");
  assert.ok(find(panel.render(cx), "review-copy").disabled);
  await press(panel, "clear-errors");
  await press(panel, "details-f-1");
  await press(panel, "dismiss-f-1");
  enter(panel, "reason", "Covered by tests");
  await press(panel, "confirm-dismiss");
  await press(panel, "copy");
  assert.match(H.clipboard, /Review Center · Pending/);
  await press(panel, "reopen-f-1");
  await press(panel,"select-f-1");
  await press(panel,"boss");
  const task = editorOf(panel,"boss-task").value();
  assert.ok(task.includes("Fix filter") && task.includes(pr.headRefOid));
  await press(panel,"boss-send");
  assert.ok(panel.review.error);
  assert.equal(editorOf(panel,"boss-task").value(),task);
  assert.equal(stateOf(panel).findings[0].status,"open");
  assert.equal(H.launches.length,0);
});

async function bossRun(panel) {
  H.spaces[0].tabs = [{id:"a"}];
  H.focus = {pane:"p"};
  H.panes = [{pane:"p",terminal:"t1",tab:"a"}];
  H.terminals = [1,2].map(n => ({
    address:"t"+n, state:"live", pid:n, created_ms:100+n, program:{agent:true}, report:{app:"codex"}, status:"idle",
    labels:n===1 ? {"herdr.space":"space-1"} : {"office.role":"boss","office.space":"space-1"},
  }));
  const git = H.exec.bind(H), reads = [], drops = [];
  let reply = "";
  H.exec = async (cmd,args,opts) => {
    if (cmd === "mktemp") return {code:0,stdout:"/tmp/office-boss.mock"};
    if (args[2] === "office-review-boss") return {code:0,stdout:"Forwarded to Office for Space space-1."};
    if (args[2] === "office-boss-cleanup") return {code:0};
    if (cmd === "python3") {
      (args[2] === "read-review" ? reads : drops).push(args.slice(3));
      return {code:0,stdout:reply};
    }
    return git(cmd,args,opts);
  };
  await press(panel,"findings");
  await manual(panel,"CSV");
  await press(panel,"select-f-1");
  await press(panel,"boss");
  await press(panel,"boss-send");
  assert.equal(panel.review.error,null);
  const run = stateOf(panel).runs.at(-1);
  const payload = JSON.parse(H.writes.at(-1)[1]);
  assert.equal(payload.run,run.id);
  assert.deepEqual(payload.ids,["f-1"]);
  assert.ok(payload.task.includes("report-review " + run.id));
  return { run, reads, drops, respond(id = "f-1") {
    reply = JSON.stringify({version:1,run:run.id,verdicts:[{id,verdict:"fixed",evidence:"CSV regression test passed"}]});
  } };
}

test("Active Review collects a Boss reply once and only confirmation can verify and clear it", async () => {
  const panel = await open();
  const {run, reads, drops, respond} = await bossRun(panel);
  respond();
  panel.refresh(cx); await settle();
  panel.refresh(cx); await settle();
  assert.deepEqual(reads, [[run.id,"space-1",root,run.head]]);
  await press(panel,"verdict-" + run.id);
  assert.ok(walk(panel.render(cx)).includes("CSV regression test passed"));
  assert.equal(stateOf(panel).findings[0].status,"pending");
  assert.deepEqual(drops,[]);
  await press(panel,"confirm-import");
  assert.equal(stateOf(panel).findings[0].status,"verified");
  assert.deepEqual(drops, reads);
  assert.equal(H.launches.length,0);
});

test("Wrong IDs cannot overwrite a manual draft and cancelling removes the pending channel", async () => {
  const panel = await open();
  const {run, reads, drops, respond} = await bossRun(panel);
  respond("f-2");
  await press(panel,"check-" + run.id);
  assert.ok(!find(panel.render(cx),"review-verdict-"+run.id));
  await press(panel,"import-"+run.id);
  enter(panel,"report","manual draft");
  respond();
  panel.review.center.replies.next = 0;
  panel.refresh(cx); await settle();
  assert.equal(editorOf(panel,"report").value(),"manual draft");
  await press(panel,"import-close");
  await press(panel,"cancel-"+run.id);
  assert.equal(stateOf(panel).findings[0].status,"open");
  assert.equal(reads.length,2);
  assert.deepEqual(drops,[reads[0]]);
});

test("No Boss result read from a hidden Review panel or a new HEAD", async () => {
  const folder = repo("boss checkout");
  const panel = await open({folder});
  const {run, reads, respond} = await bossRun(panel);
  respond();
  click(panel.render(cx),"tab-changes"); await settle();
  panel.refresh(cx); await settle();
  execFileSync("git",["commit","--allow-empty","-qm","new"],{cwd:folder,env});
  click(panel.render(cx),"tab-review"); await settle();
  assert.deepEqual(reads,[]);
  assert.ok(!find(panel.render(cx),"review-verdict-"+run.id));
  assert.equal(stateOf(panel).findings[0].status,"pending");
});

const ocrReport = (overrides = {}) => ({
  session_id: "ocr-session-1", status: "success", llm: { model: "fixture-model" },
  summary: { files_reviewed: 1 },
  comments: [{ path: "src/export.js", start_line: 42, end_line: 43,
    content: "Export ignores the active filter.", severity: "high",
    existing_code: "table.allRows()", suggestion_code: "table.filteredRows()", thinking: "UNSAVED_PRIVATE_TRACE" }],
  ...overrides,
});

async function previewOcr(panel, report) {
  await press(panel, "ocr-import");
  type(editorOf(panel, "ocr-json"), JSON.stringify(report));
  await press(panel, "ocr-preview");
}

test("Alibaba OCR previews, imports idempotently and never runs code or creates ordinary agent findings", async () => {
  const panel = await open();
  await press(panel, "ocr");
  const before = H.calls.length;
  await previewOcr(panel, ocrReport());
  const preview = walk(panel.render(cx));
  assert.ok(preview.includes("Coverage unknown"));
  assert.ok(preview.includes("Suggested code · not applied"));
  assert.ok(preview.includes("table.filteredRows()"));
  assert.ok(!preview.includes("UNSAVED_PRIVATE_TRACE"));
  assert.equal(stateOf(panel).ocr, undefined);
  await press(panel, "ocr-confirm");
  assert.equal(stateOf(panel).ocr.length, 1);
  assert.equal(stateOf(panel).findings.length, 0);
  assert.equal(stateOf(panel).runs.length, 0);
  assert.equal(H.calls.length, before);
  assert.equal(H.launches.length, 0);
  await press(panel, "ocr-fix");
  for (const width of [275, 720, 1024]) for (const style of ["glass", "aurora", "solid"]) {
    panel.panelWidth = width;
    H.style = style;
    assert.ok(find(panel.render(cx), "review-ocr-session-0"));
    assert.ok(walk(panel.render(cx)).some(x => typeof x === "string" && x.includes("nothing is sent")));
  }
  await previewOcr(panel, ocrReport());
  await press(panel, "ocr-confirm");
  assert.equal(stateOf(panel).ocr.length, 1);
  await previewOcr(panel, ocrReport({ comments: [] }));
  assert.equal(find(panel.render(cx), "review-ocr-confirm").disabled, true);
  assert.equal(stateOf(panel).ocr[0].findings.length, 1);
  assert.equal(H.launches.length, 0);
});

test("OCR confirm is invalid after editing the JSON or changing Space; remembering is opt-in", async () => {
  const panel = await open();
  await press(panel, "ocr");
  await previewOcr(panel, ocrReport());
  const first = panel.render(cx);
  type(editorOf(panel, "ocr-json"), JSON.stringify(ocrReport({ session_id: "edited" })));
  click(first, "review-ocr-confirm");
  assert.equal(stateOf(panel).ocr, undefined);
  await press(panel, "ocr-preview");
  const second = panel.render(cx);
  H.spaces = [{ ...H.spaces[0], id: "space-2" }];
  click(second, "review-ocr-confirm");
  assert.equal(stateOf(panel).ocr, undefined);
  H.spaces = [{ ...H.spaces[0], id: "space-1" }];
  await press(panel, "ocr-confirm");
  assert.equal(stateOf(panel).ocr[0].id, "edited");
  assert.ok(!JSON.stringify([...prefs]).includes("table.filteredRows"));
  await press(panel, "findings");
  await press(panel, "storage");
  await press(panel, "remember");
  const restored = await open({ keepPrefs: true });
  assert.equal(stateOf(restored).ocr[0].id, "edited");
  await press(restored, "findings");
  await press(restored, "storage");
  await press(restored, "clear");
  await press(restored, "clear-confirm");
  assert.equal(stateOf(restored).ocr, undefined);
  assert.ok(!JSON.stringify([...prefs]).includes("table.filteredRows"));
});

test("OCR historical partial reports show failed coverage and remain read-only", async () => {
  const folder = repo("ocr historical");
  execFileSync("git", ["commit", "--allow-empty", "-qm", "local"], { cwd: folder, env });
  const panel = await open({ folder });
  await press(panel, "ocr");
  const before = H.calls.length;
  const reviewed = { item_id: "a".repeat(64), path: "src/export.js" };
  const pending = { item_id: "b".repeat(64), path: "src/columns.js" };
  await previewOcr(panel, ocrReport({ status: "partial", manifest: {
    schema_version: "ocr.run-manifest/v1", operation: "review", terminal_state: "partial",
    input: { mode: "range", resolved_base: "d".repeat(40), resolved_head: "e".repeat(40) },
    execution: { ocr_version: "fixture-build" },
    coverage: { selected: [reviewed, pending], completed: [reviewed], failed: [pending], reused: [], waived: [], excluded: [] },
  } }));
  await press(panel, "ocr-confirm");
  let tree = panel.render(cx);
  assert.ok(walk(tree).includes("Historical revision"));
  assert.ok(walk(tree).includes("1 / 2 reviewed · 0 excluded"));
  await press(panel, "ocr-coverage");
  tree = panel.render(cx);
  assert.ok(walk(tree).includes("src/columns.js"));
  assert.equal(H.calls.length, before);
  assert.deepEqual(H.launches, []);
});

function useSavedOcr(panel, beforeReply, reply) {
  const git = H.exec.bind(H);
  const cwd = panel.root;
  const row = { session_id: "saved-ocr-session", repo_dir: cwd, review_mode: "range", git_branch: "main",
    start_time: "2026-12-19T23:40:00Z", end_time: "2026-12-19T23:41:00Z", model: "fixture-model",
    running: false, aborted: false, legacy: false,
    run_manifest: { schema_version: "ocr.run-manifest/v1", run_id: "saved-ocr-session",
      operation: "review", terminal_state: "complete",
      input: { mode: "range", resolved_base: "c".repeat(40), resolved_head: "d".repeat(40) },
      execution: { model: "fixture-model", provider: "fixture-provider", ocr_version: "fixture-build" },
      coverage: { selected: [], completed: [], reused: [], failed: [], waived: [], excluded: [] } } };
  const comments = ocrReport().comments;
  const commands = [];
  H.exec = async (cmd, args, opts) => {
    if (cmd !== "ocr") return git(cmd, args, opts);
    commands.push(args);
    assert.equal(opts.cwd, cwd);
    assert.equal(opts.on, null);
    assert.equal(opts.timeout, 8000);
    assert.deepEqual(args.slice(2, 5), ["--repo", cwd, "--json"]);
    await beforeReply?.(args[1]);
    const data = reply?.(args[1], row) ??
      (args[1] === "list" ? [row] : args[1] === "show" ? { summary: row, items: [] } : comments);
    return { code: 0, stdout: JSON.stringify(data) };
  };
  return commands;
}

test("OCR browser reads explicitly selected saved sessions and only persists after confirmation", async () => {
  const panel = await open();
  const commands = useSavedOcr(panel);
  await press(panel, "ocr");
  assert.equal(commands.length, 0);
  await press(panel, "ocr-browse");
  assert.deepEqual(commands.map(args => args[1]), ["list"]);
  assert.deepEqual(commands[0].slice(5), ["--limit", "12"]);
  await press(panel, "ocr-saved-0");
  assert.deepEqual(commands.map(args => args[1]), ["list", "show", "comments"]);
  assert.ok(commands.slice(1).every(args => args.slice(5).join(" ") === "-- saved-ocr-session"));
  assert.ok(walk(panel.render(cx)).includes("Source · local OCR session"));
  assert.equal(stateOf(panel).ocr, undefined);
  await press(panel, "ocr-confirm");
  assert.equal(stateOf(panel).ocr[0].model, "fixture-model");
  assert.equal(stateOf(panel).ocr[0].findings[0].content, "Export ignores the active filter.");
  assert.equal(H.launches.length, 0);
});

test("Leaving an OCR session picker while a request is pending skips comments and does not preview or import", async () => {
  const panel = await open();
  let release, reached;
  const waiting = new Promise(resolve => { reached = resolve; });
  const commands = useSavedOcr(panel, cmd => {
    if (cmd === "show") return new Promise(resolve => { release = resolve; reached(); });
  });
  await press(panel, "ocr");
  await press(panel, "ocr-browse");
  click(panel.render(cx), "review-ocr-saved-0");
  await waiting;
  click(panel.render(cx), "review-analysis");
  release();
  await settle();
  await press(panel, "ocr");
  assert.deepEqual(commands.map(args => args[1]), ["list", "show"]);
  assert.equal(find(panel.render(cx), "review-ocr-confirm"), undefined);
  assert.equal(stateOf(panel).ocr, undefined);
});

test("Refreshing OCR reports progress without importing an active session; compare uses only explicit CLI calls", async () => {
  const panel = await open();
  let running = true;
  const commands = useSavedOcr(panel, null, (op, row) => {
    const older = { ...row, session_id: "older", run_manifest: { ...row.run_manifest, run_id: "older" } };
    if (op === "list") return [running ? {
      ...row, run_manifest: undefined, running: true, selected_files: 5, completed_files: 3,
    } : row, older];
    if (op === "compare") return { before: { session_id: "older", review_mode: "range" },
      after: { session_id: row.session_id, review_mode: "range" },
      new: [], persisting: [], resolved: [{ content: "Earlier issue" }], not_reviewed: [] };
  });
  await press(panel, "ocr");
  await press(panel, "ocr-browse");
  let tree = panel.render(cx);
  assert.equal(find(tree, "review-ocr-saved-0").disabled, true);
  assert.ok(walk(tree).some(s => typeof s === "string" && s.includes("Running · 3/5 reviewed")));
  running = false;
  await press(panel, "ocr-saved-refresh");
  assert.equal(find(panel.render(cx), "review-ocr-saved-0").disabled, false);
  await press(panel, "ocr-saved-0");
  await press(panel, "ocr-compare");
  assert.deepEqual(commands.map(args => args[1]), ["list", "list", "show", "comments", "compare"]);
  assert.deepEqual(commands.at(-1).slice(5), ["--", "older", "saved-ocr-session"]);
  tree = panel.render(cx);
  assert.ok(walk(tree).includes("Not repeated · 1"));
  assert.ok(walk(tree).includes("A finding not repeated in the newer run is not a verified fix."));
  assert.equal(stateOf(panel).ocr, undefined);
  assert.equal(H.launches.length, 0);
});

test("OCR finding triage is reversible, local, and never marks a finding verified", async () => {
  const panel = await open();
  await press(panel, "ocr");
  await previewOcr(panel, ocrReport());
  await press(panel, "ocr-confirm");
  const before = H.calls.length;
  await press(panel, "ocr-mark-handled");
  assert.equal(stateOf(panel).ocrMarks["ocr-session-1"]["0"], "handled");
  assert.equal(stateOf(panel).findings.length, 0);
  assert.ok(walk(panel.render(cx)).includes("Handled · local mark"));
  await press(panel, "ocr-hide-marked");
  assert.equal(find(panel.render(cx), "review-ocr-finding-0"), undefined);
  await press(panel, "ocr-hide-marked");
  await press(panel, "ocr-mark-ignored");
  assert.equal(stateOf(panel).ocrMarks["ocr-session-1"]["0"], "ignored");
  await press(panel, "ocr-clear-marks");
  assert.ok(stateOf(panel).ocrMarks["ocr-session-1"]);
  await press(panel, "ocr-clear-marks-confirm");
  assert.equal(stateOf(panel).ocrMarks["ocr-session-1"], undefined);
  assert.equal(H.calls.length, before);
});
