// Office files: Changes and Files, with Search and History inside Files.
// Changes and History are a fork of Git Changes (changes/, MIT, see
// changes/NOTICE): stage, commit (an agent can write the message), stash, push
// and pull; a pick opens its diff in a tab of the main area. Files is below.
//
// The Files tab's root stays put: the repo of the
// space you are in (where the space was made, else its first terminal's
// folder), not whichever pane has the focus; the pin follows the focused pane
// instead. On top, what changed in each agent worktree (.worktrees/<name>:
// its branch's commits and what is not committed yet), last written first.
// The current checkout's changes are in Changes. Below, the folder as a tree with
// git marks. Typing finds a file anywhere in the repo. A file opens in the
// office's file window (viewer.js: read, edit, save, send to an agent).
// Right-click a file or folder (or ALL FILES, for the root) for the card menu:
// open (in the window or a Herdr tab), edit, copy its path, make, rename or trash it.
//
// With props { viewer: true } this mod is that window; with { role: "file" }
// a single-file tab; with { role: "menu" } a menu, or { role: "diff" } a diff tab.
//
// The folder listing is Herdr's `files` mod's (Apache-2.0).
import { View, div, svg } from "gpui-kit";
import { Input, InputState, h_flex, v_flex } from "gpui-base";
import * as host from "herdr";
import { exec, focused, openOverlay, panes, props, setShared, shared, spaces, terminals, watchFolder } from "herdr";
import { LAMP, ink } from "./card.js";
import { ALL_FILES, ASK, CLOSED, LISTING, MOVE, NEW_FILE, NEW_FOLDER, OPEN, REPLACE, TRASH, joinPath, nameProblem, opensOutside, parentOf, STAMPS, ago, changedDirs, changedList, mergeChanges, parseAll, parseListing, parseNameStatus, parseStamps, parseStatus, parseWorktrees, perlProg, rankFiles, replacePlan, rgArgs, parseRgJson, splitPath, fileUrl, isHtmlFile } from "./lib.js";
import { Viewer } from "./viewer.js";
import { fileTabSource, openFileTab } from "./file-tab.js";
import { openBrowserPane } from "./browser.js";
import { Panel } from "./changes/panel.js";
import { Menu } from "./changes/menu.js";
import { DiffView } from "./changes/diff.js";
import { openOutside } from "./preview.js";

const ICON = (name) => `mods/office-files/${name}.svg`;
const glyph = (name, color, size = 13) => svg(ICON(name)).size(size).flex_none().text_color(color);
// One edge around each section, not one per file. Keep room for a name even in deep trees.
const fileInk = glass => glass ? {
  ...ink(), glass, sheet: glass.card, tab: glass.bar, tag: glass.input,
  edge: glass.edge, rule: glass.rule, hover: glass.hover, pick: glass.selected,
} : ink();
const section = (id, c) => v_flex().id(id).min_w(0).flex_none().rounded(c.glass ? 13 : 8).overflow_hidden().bg(c.sheet).border(1).border_color(c.edge);
const indent = (depth) => 6 + Math.min(depth, 7) * 14;
const field = (state, icon, c) => h_flex().h(28).flex_none().px(6).gap(6).items_center().rounded(6).bg(c.tag).border(1).border_color(c.edge)
  .child(glyph(icon, c.muted))
  .child(div().flex_1().min_w(0).child(Input.new(state).w_full().text_size(12).text_color(c.text)));
const tool = (id, tip, c) => h_flex().id(id).size(24).flex_none().items_center().justify_center().rounded(6)
  .when(!!c.glass, el => c.glass.shine(el, id))
  .role("button").accessibility_label(tip).tooltip(tip).cursor_pointer().hover((s) => s.bg(c.hover));
const countTag = (n, c) => div().flex_none().px(5).rounded(4).bg(c.tag).text_size(10.5).text_color(c.muted).child(String(n));
const FOLLOW = "office-files.follow";
const STATUS = ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"];
const MOST_STAMPED = 150;
const MOST_SHOWN = 8;
const MOST_WORKTREES = 8;
const ALL_EVERY = 30000;
const WORKTREES_EVERY = 30000;
const firstLine = (s) => String(s ?? "").split("\n").find((l) => l.trim()) ?? "";

// The space shown and the folder the panel starts from.
function place(follow) {
  const space = spaces().find((s) => s.active) ?? null;
  const on = space?.machine ?? null;
  if (follow === "pane") {
    const f = focused();
    const p = f?.pane ? panes().find((x) => x.pane === f.pane) : null;
    const file = p?.mod === "office-files" ? fileTabSource(f.tab) : null;
    return file ? { on: file.on, folder: file.root } : { on, folder: p?.cwd || f?.cwd || space?.folder || "" };
  }
  if (space?.folder || !space?.tabs?.length) return { on, folder: space?.folder || "" };
  const tabs = new Set(space.tabs.map((c) => c.id));
  return { on, folder: panes().find((p) => tabs.has(p.tab) && p.cwd)?.cwd || "" };
}

export default class OfficeFiles extends View {
  init(_props, cx) {
    const p = props();
    const role = p?.role;
    if (p?.viewer || role === "file") { this.viewer = new Viewer(cx, role === "file" ? p : null); return; }
    if (role === "menu" || role === "diff") { this.part = role === "menu" ? new Menu() : new DiffView(); this.part.init(cx); return; }
    this.follow = localStorage.getItem(FOLLOW) === "pane" ? "pane" : "space";
    this.tops = new Map(); // [machine, folder] -> { root, on, git }
    this.saved = new Map(); // a root -> the folders open in it
    this.ctx = null; // { key, root, on, git, loading, again }
    this.reset();
    this.more = new Set(); // change groups shown whole
    this.query = "";
    this.filter = InputState.new({ placeholder: "Find by name…" });
    this.filter.on("change", (_e, cx) => {
      this.query = this.filter.value();
      if (this.query.trim() && (!this.all || Date.now() - this.allAt > ALL_EVERY)) this.loadAll(cx);
      cx.notify();
    });
    // Search in Files: a ripgrep query over the whole repo, and a replace that only
    // touches files git calls clean (see replacePlan in lib.js).
    this.sQuery = "";
    this.sInput = InputState.new({ placeholder: "Search the whole project…" });
    this.sInput.on("submit", (_e, cx) => this.runSearch(cx));
    this.sInput.on("change", (_e, cx) => { this.sQuery = this.sInput.value(); cx.notify(); });
    this.sRepl = "";
    this.rInput = InputState.new({ placeholder: "Replace with…" });
    this.rInput.on("change", (_e, cx) => { this.sRepl = this.rInput.value(); cx.notify(); });
    this.sOpts = { regex: false, word: false, ci: false, ignored: false };
    this.sResults = null; // parseRgJson's { groups, total, capped }
    this.sBusy = false;
    this.sNote = null; // a line under the results: what happened, or what went wrong
    this.sConfirm = null; // a replacePlan awaiting its Confirm click
    this.win = null; // the file window this panel opened
    this.asked = shared(ASK)?.seq ?? null;
    // The name being typed in the tree: { kind: "rename" | "file" | "folder", dir, path }.
    this.naming = null;
    this.nameNote = null;
    this.nameInput = InputState.new({ placeholder: "Name" });
    this.nameInput.on("submit", (_e, cx) => this.finishNaming(cx));
    this.nameInput.on("blur", (_e, cx) => { if (this.naming && !this.nameBusy) { this.naming = null; this.nameNote = null; cx.notify(); } });
    this.now = Date.now();
    if (!(typeof host === "object" && host?.checking?.())) {
      cx.timer.every(30000, (cx) => {
        if (host.window?.()?.visible === false) return;
        this.now = Date.now(); this.syncFiles(cx, true);
      });
    }
    this.panel = new Panel();
    this.panel.init(cx, {
      render: (cx) => this.renderFiles(cx),
      show: (cx) => { this.filesVisible = false; this.syncFiles(cx); },
      open: (dir, path, on) => this.open(dir, path, on),
      openInTab: openFileTab,
      historyLocation: () => { const { folder, on } = place(this.follow); return { cwd: folder, on }; },
      search: { render: (cx) => this.renderSearch(cx), show: (cx) => this.resolve(cx) },
    });
  }

  shown() { return this.panel?.screen() === "files"; }

  syncFiles(cx, tick = false) {
    const was = this.filesVisible;
    this.filesVisible = this.shown();
    if (!this.filesVisible || (was && !tick)) return;
    const before = this.ctx;
    this.resolve(cx); // resolve the new pin before scheduling work on return
    if (!this.resolving && before === this.ctx) this.refresh(cx, !was);
  }

  // The file window going (its ✕, a layout switch): the panel opens a new one next time.
  async close() {
    this.watchHandle?.cancel?.();
    this.watchHandle = null;
    this.viewer?.dispose();
  }

  reset() {
    this.watchHandle?.cancel?.();
    this.watchHandle = null;
    this.entries = new Map(); // folder ("" the root) -> [{ name, dir }]
    this.folders = new Set(); // folders open
    this.marks = {}; // path -> A | D | U | M
    this.dirs = new Set(); // folders holding a change
    this.groups = []; // [{ id, label, who, dir, files, total }]
    this.all = null; // every file, for the filter
    this.allAt = 0;
    this.loadingAll = false;
    this.error = null;
    this.watched = null;
  }

  // The folder in view, then its repo's top (worked out once per folder): the root.
  resolve(cx) {
    const p = place(this.follow);
    if (!p.folder) { this.resolving = null; return this.setRoot(null, cx); }
    const key = JSON.stringify([p.on, p.folder]);
    const top = this.tops.get(key);
    if (top) { this.resolving = null; return this.setRoot(top, cx); }
    if (this.resolving === key) return;
    this.resolving = key;
    cx.spawn(async (cx) => {
      const r = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: p.folder, on: p.on }).catch(() => null);
      const root = r?.code === 0 && r.stdout.trim() ? r.stdout.trim() : p.folder;
      this.tops.set(key, { root, on: p.on, git: r?.code === 0 });
      if (this.resolving === key) this.resolving = null;
      cx.notify();
    });
  }

  setRoot(top, cx) {
    const key = top ? JSON.stringify([top.on, top.root]) : null;
    if (key === (this.ctx?.key ?? null)) return;
    if (this.ctx) this.saved.set(this.ctx.key, this.folders);
    this.ctx = top ? { key, root: top.root, on: top.on, git: top.git, loading: false, again: false } : null;
    this.reset();
    // Inputs can follow the user; matches and a pending confirmation belong to one checkout.
    this.sResults = this.sConfirm = this.sNote = null;
    this.naming = this.nameNote = this.opNote = null;
    this.folders = new Set(this.saved.get(key) ?? []);
    if (this.ctx && this.shown()) this.refresh(cx);
  }

  refresh(cx, forceWorktrees = true) {
    const ctx = this.ctx;
    if (!ctx || !this.shown()) return;
    if (forceWorktrees) ctx.worktreesAt = null;
    if (ctx.loading) { ctx.again = true; return; }
    ctx.loading = true;
    ctx.again = false;
    cx.spawn(async (cx) => {
      try {
        for (const path of ["", ...this.folders]) {
          if (this.ctx !== ctx || !this.shown()) return;
          await this.loadFolder(path, ctx);
        }
        if (ctx.git && this.ctx === ctx && this.shown()) await this.loadChanges(ctx);
        if (this.ctx === ctx) { this.error = null; this.watch(ctx, cx); }
      } catch (e) {
        if (this.ctx === ctx) this.error = firstLine(e?.message ?? e) || "Cannot list this folder";
      } finally {
        ctx.loading = false;
        // Changes made while it read: once more, a moment later.
        if (ctx.again && this.ctx === ctx) cx.timer.after(1000, (cx) => { if (this.ctx === ctx) this.refresh(cx, false); });
        cx.notify();
      }
    });
  }

  async loadFolder(path, ctx) {
    const r = await exec("sh", ["-c", LISTING, "office-files", path ? `${ctx.root}/${path}` : ctx.root], { on: ctx.on });
    if (this.ctx !== ctx || (path && !this.folders.has(path))) return;
    if (r.code !== 0) {
      if (!path) throw new Error(firstLine(r.stderr) || "Cannot list this folder");
      this.folders.delete(path); // gone meanwhile
      this.entries.delete(path);
      return;
    }
    this.entries.set(path, parseListing(r.stdout));
  }

  // The current checkout supplies tree marks; only agent worktrees get grouped.
  async loadChanges(ctx) {
    const on = ctx.on;
    const status = async (dir) => {
      const r = await exec("git", STATUS, { cwd: dir, on }).catch(() => null);
      return r?.code === 0 ? parseStatus(r.stdout) : [];
    };
    const stamped = async (dir, list) => {
      const some = list.slice(0, MOST_STAMPED);
      if (!some.length) return [];
      const r = await exec("sh", ["-c", STAMPS, "office-files", dir, ...some.map((s) => s.path)], { on }).catch(() => null);
      return changedList(some, parseStamps(r?.stdout));
    };
    const current = () => this.ctx === ctx && this.shown();
    const mine = await status(ctx.root);
    if (!current()) return;
    this.marks = Object.fromEntries(mine.map((s) => [s.path, s.mark]));
    this.dirs = changedDirs(mine.map((s) => s.path));
    // Poll the local tree every tick; other worktrees (up to 16 git reads)
    // have their own bounded sweep, forced on explicit refresh/refocus.
    const now = Date.now();
    if (ctx.worktreesAt != null && now - ctx.worktreesAt < WORKTREES_EVERY) return;
    ctx.worktreesAt = now;
    const wl = await exec("git", ["worktree", "list", "--porcelain"], { cwd: ctx.root, on }).catch(() => null);
    const worktrees = parseWorktrees(wl?.stdout, ctx.root).slice(0, MOST_WORKTREES);
    const groups = [];
    const who = new Map((worktrees.length ? terminals() ?? [] : []).filter((x) => typeof x?.cwd === "string").map((x) => [x.cwd.replace(/\/+$/, ""), x.name]));
    for (const w of worktrees) {
      if (!current()) return;
      const committed = w.branch
        ? await exec("git", ["diff", "--name-status", "-z", "--no-renames", `HEAD...${w.branch}`], { cwd: ctx.root, on }).catch(() => null)
        : null;
      const list = mergeChanges(committed?.code === 0 ? parseNameStatus(committed.stdout) : [], await status(w.path));
      if (list.length) groups.push({ id: w.path, label: w.branch || splitPath(w.path).name, who: who.get(w.path) ?? "", dir: w.path, files: await stamped(w.path, list), total: list.length });
    }
    if (current()) this.groups = groups;
  }

  // A folder on this machine: read again when something in it changes.
  watch(ctx, cx) {
    if (ctx.on || this.watched === ctx.key) return;
    this.watchHandle?.cancel?.();
    this.watchHandle = null;
    this.watched = ctx.key;
    cx.spawn(async (cx) => {
      try {
        while (this.ctx === ctx) {
          const w = watchFolder(ctx.root);
          this.watchHandle = w;
          const changed = await w;
          if (this.watchHandle === w) this.watchHandle = null;
          if (Array.isArray(changed) && changed.length === 0) break;
          if (this.ctx === ctx && this.shown()) this.refresh(cx, false);
        }
      } catch { if (this.ctx === ctx) this.watched = null; }
    });
  }

  loadAll(cx) {
    const ctx = this.ctx;
    if (!ctx || this.loadingAll) return;
    this.loadingAll = true;
    cx.spawn(async (cx) => {
      const r = await exec("sh", ["-c", ALL_FILES, "office-files", ctx.root], { on: ctx.on }).catch(() => null);
      if (this.ctx === ctx) { this.all = parseAll(r?.stdout); this.allAt = Date.now(); }
      this.loadingAll = false;
      cx.notify();
    });
  }

  toggle(path, cx) {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.folders.has(path)) {
      for (const f of [...this.folders]) if (f === path || f.startsWith(`${path}/`)) { this.folders.delete(f); this.entries.delete(f); }
    } else {
      this.folders.add(path);
      cx.spawn(async (cx) => {
        try { await this.loadFolder(path, ctx); } catch (e) { if (this.ctx === ctx) this.error = firstLine(e?.message ?? e); }
        cx.notify();
      });
    }
    cx.notify();
  }

  // The file window: one, over everything. While it is open it takes the next
  // file as a new tab (through OPEN), so what you are editing there stays.
  open(dir, path, on = this.ctx?.on ?? null, edit = false, line = null) {
    setShared(OPEN, { root: dir, path, on, seq: Date.now(), edit, ...(line === null ? {} : { line }) });
    if (this.win && shared(CLOSED) !== this.win) return;
    this.win = openOverlay({ kind: "window", key: "office-file", frame: "none", mod: "office-files", props: { viewer: true }, width: 0.62, height: 0.8 });
  }

  // An HTML file in a browser pane beside the focused terminal (browser.js);
  // without terminal-browser on this machine it opens in the system browser instead.
  browserPane(abs, cx) {
    const ctx = this.ctx;
    if (!ctx) return;
    const ps = panes();
    const target = ps.find((p) => p.focused) ?? ps.find((p) => p.terminal);
    if (!target) { this.outside(abs, cx); return; }
    cx.spawn(async (cx) => {
      const opened = await openBrowserPane({ pane: target.pane, tab: target.tab, on: ctx.on, url: fileUrl(abs) }).catch(() => false);
      if (!opened) this.outside(abs, cx);
    });
  }

  // --- the right-click menu ---------------------------------------------------

  // A menu belongs to the root it opened on.
  still(ctx) { return () => !this.resolving && this.ctx === ctx; }

  fileMenu(dir, path, cx) {
    const ctx = this.ctx;
    if (!ctx) return;
    const abs = joinPath(dir, path), here = !ctx.on, inRoot = dir === ctx.root;
    const space = spaces().find((s) => s.active)?.id;
    this.panel.popup([
      { label: "Open", icon: "file", run: () => this.open(dir, path) },
      { label: "Open in tab", icon: "file", disabled: !space, run: () => openFileTab({ space, root: dir, path, on: ctx.on }) },
      { label: "Edit", icon: "diff", disabled: !here, run: () => this.open(dir, path, ctx.on, true) },
      { label: opensOutside(path) ? "Open in browser" : "Open in its app", icon: "cloud", disabled: !here, run: (cx) => this.outside(abs, cx) },
      ...(isHtmlFile(path) ? [{ label: "Open in browser pane", icon: "cloud", disabled: !here, run: (cx) => this.browserPane(abs, cx) }] : []),
      { label: "Show in folder", icon: "folder", disabled: !here, run: (cx) => this.outside(joinPath(dir, parentOf(path)), cx) },
      { separator: true },
      { label: "Copy path", icon: "copy", copy: path },
      { label: "Copy full path", icon: "copy", copy: abs },
      { separator: true },
      { label: "Rename…", icon: "list", disabled: !inRoot, run: (cx) => this.startNaming("rename", parentOf(path), path, cx) },
      { label: "Delete", icon: "trash", hint: "to the trash", danger: true, disabled: !inRoot, run: (cx) => this.trash(path, cx) },
    ], cx, 250, splitPath(path).name.toUpperCase(), this.still(ctx));
  }

  // `path` "" is the root (ALL FILES).
  folderMenu(path, cx) {
    const ctx = this.ctx;
    if (!ctx) return;
    const abs = joinPath(ctx.root, path), here = !ctx.on;
    this.panel.popup([
      { label: "New file…", icon: "plus", run: (cx) => this.startNaming("file", path, null, cx) },
      { label: "New folder…", icon: "folder", run: (cx) => this.startNaming("folder", path, null, cx) },
      { label: "Open in file manager", icon: "cloud", disabled: !here, run: (cx) => this.outside(abs, cx) },
      { separator: true },
      { label: "Copy path", icon: "copy", copy: path || "." },
      { label: "Copy full path", icon: "copy", copy: abs },
      path && { separator: true },
      path && { label: "Rename…", icon: "list", run: (cx) => this.startNaming("rename", parentOf(path), path, cx) },
      path && { label: "Delete", icon: "trash", hint: "to the trash", danger: true, run: (cx) => this.trash(path, cx) },
    ], cx, 250, path ? `${splitPath(path).name.toUpperCase()}/` : "ALL FILES", this.still(ctx));
  }

  outside(abs, cx) {
    cx.spawn(async (cx) => {
      try { await openOutside(abs); } catch (e) { this.flashNote(firstLine(e?.message ?? e) || "Cannot open it outside", cx); }
      cx.notify();
    });
  }

  // A name typed in the tree: in the row itself (rename), or a new row atop the folder.
  startNaming(kind, dir, path, cx) {
    if (!this.ctx) return;
    if (dir && !this.folders.has(dir)) this.toggle(dir, cx);
    this.naming = { kind, dir, path };
    this.nameNote = null;
    this.nameInput.set_value(kind === "rename" ? splitPath(path).name : "");
    this.query = "";
    this.filter.set_value("");
    cx.timer.after(30, () => this.nameInput.focus());
    cx.notify();
  }

  finishNaming(cx) {
    const n = this.naming, ctx = this.ctx;
    if (!n || !ctx || this.resolving || this.nameBusy) return;
    const name = this.nameInput.value().trim();
    const problem = nameProblem(name);
    if (problem) { this.nameNote = problem; cx.notify(); return; }
    const target = joinPath(n.dir, name);
    if (n.kind === "rename" && target === n.path) { this.naming = null; cx.notify(); return; }
    const [script, args] = n.kind === "rename" ? [MOVE, [joinPath(ctx.root, n.path), joinPath(ctx.root, target)]]
      : [n.kind === "file" ? NEW_FILE : NEW_FOLDER, [joinPath(ctx.root, target)]];
    this.nameBusy = true;
    cx.spawn(async (cx) => {
      const r = await exec("sh", ["-c", script, "office-files", ...args], { on: ctx.on }).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
      this.nameBusy = false;
      if (this.ctx !== ctx) return;
      if (r.code !== 0) { this.nameNote = firstLine(r.stderr) || "Couldn't do it"; this.nameInput.focus(); cx.notify(); return; }
      this.naming = null;
      this.nameNote = null;
      if (n.kind === "rename" && this.folders.has(n.path)) this.toggle(n.path, cx);
      if (n.kind === "file") this.open(ctx.root, target, ctx.on, true);
      this.refresh(cx);
      cx.notify();
    });
  }

  // Into the system's trash (TRASH), never deleted for good here.
  trash(path, cx) {
    const ctx = this.ctx;
    if (!ctx) return;
    cx.spawn(async (cx) => {
      const r = await exec("sh", ["-c", TRASH, "office-files", joinPath(ctx.root, path)], { on: ctx.on }).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
      if (this.ctx !== ctx) return;
      if (r.code !== 0) this.flashNote(firstLine(r.stderr) || `Couldn't move ${splitPath(path).name} to the trash`, cx);
      else if (this.folders.has(path)) this.toggle(path, cx);
      this.refresh(cx);
      cx.notify();
    });
  }

  // What went wrong with a menu action, for a few seconds (a refresh clears `error`).
  flashNote(text, cx) {
    const note = { text };
    this.opNote = note;
    cx.timer.after(6000, (cx) => { if (this.opNote === note) { this.opNote = null; cx.notify(); } });
  }

  // The row a name is typed in; Enter does it, Esc or a click elsewhere drops it.
  nameRow(depth, c) {
    const n = this.naming;
    return v_flex().flex_none()
      .child(h_flex().id("of-naming").h(26).flex_none().pl(indent(depth)).pr(8).gap(6).items_center().bg(c.pick)
        .on_key_down((e, cx) => { if (e.key === "escape") { this.naming = null; this.nameNote = null; cx.stop_propagation(); cx.notify(); } })
        .child(div().w(11).flex_none())
        .child(glyph(n.kind === "folder" ? "folder" : "file", n.kind === "folder" ? LAMP : c.dim))
        .child(div().flex_1().min_w(0).child(Input.new(this.nameInput).w_full().text_size(12))))
      .when(Boolean(this.nameNote), (el) => el.child(div().pl(25 + indent(depth)).pb(3).text_size(10.5).text_color(c.red).child(this.nameNote)));
  }

  setFollow(follow, cx) {
    this.follow = follow;
    localStorage.setItem(FOLLOW, follow);
    cx.notify();
  }

  markText(mark, c) {
    return div().w(12).flex_none().text_size(10.5).font_bold()
      .text_color(mark === "A" ? c.tick : mark === "D" || mark === "U" ? c.red : LAMP).child(mark ?? "");
  }

  // One tree line: indent, chevron or not, icon, name, its mark.
  treeRows(prefix, depth, out, c) {
    const n = this.naming;
    if (n && n.kind !== "rename" && n.dir === prefix) out.push(this.nameRow(depth, c));
    for (const e of this.entries.get(prefix) ?? []) {
      if (out.length >= 3000) break;
      const path = prefix ? `${prefix}/${e.name}` : e.name;
      const open = this.folders.has(path);
      const mark = e.dir ? null : this.marks[path];
      if (n?.kind === "rename" && n.path === path) {
        out.push(this.nameRow(depth, c));
        if (e.dir && open) this.treeRows(path, depth + 1, out, c);
        continue;
      }
      out.push(h_flex().id(`of-${path}`).h(24).flex_none().pl(indent(depth)).pr(8).gap(6).items_center()
        .when(!!c.glass, el => c.glass.shine(el, `of-${path}`, 7))
        .cursor_pointer().hover((s) => s.bg(c.hover)).text_size(12)
        .text_color(mark || e.dir ? c.text : c.muted).tooltip(path)
        .on_click((_e, cx) => (e.dir ? this.toggle(path, cx) : this.open(this.ctx.root, path)))
        .on_mouse_down("right", (_ev, cx) => { cx.stop_propagation(); if (e.dir) this.folderMenu(path, cx); else this.fileMenu(this.ctx.root, path, cx); })
        .child(e.dir ? glyph(open ? "chevron-down" : "chevron-right", c.dim, 11) : div().w(11).flex_none())
        .child(glyph(e.dir ? "folder" : "file", e.dir ? LAMP : c.dim))
        .child(div().flex_1().min_w(0).truncate().child(e.name))
        .when(e.dir && this.dirs.has(path), (el) => el.child(div().size(5).rounded(3).flex_none().bg(LAMP)))
        .when(Boolean(mark), (el) => el.child(this.markText(mark, c))));
      if (e.dir && open) this.treeRows(path, depth + 1, out, c);
    }
    return out;
  }

  // A changed file: its mark, name, folder and how long ago it was written.
  fileRow(id, dir, f, c) {
    const { name, dir: folder } = splitPath(f.path);
    return h_flex().id(id).h(24).flex_none().pl(10).pr(8).gap(6).items_center().cursor_pointer().hover((s) => s.bg(c.hover)).text_size(12)
      .when(!!c.glass, el => c.glass.shine(el, id, 7))
      .tooltip(`${f.path}\nClick: open it · right-click: more`)
      .on_click(() => this.open(dir, f.path))
      .on_mouse_down("right", (_ev, cx) => { cx.stop_propagation(); this.fileMenu(dir, f.path, cx); })
      .child(f.mark ? this.markText(f.mark, c) : glyph("file", c.dim))
      .child(div().min_w(0).max_w(170).truncate().text_color(f.mark === "D" ? c.dim : c.text).child(name))
      .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(c.dim).child(folder))
      .when(Boolean(f.at), (el) => el.child(div().flex_none().text_size(10.5).text_color(c.dim).child(ago(f.at, this.now))));
  }

  agentWorktrees(c) {
    const groups = this.groups;
    if (!groups.length) return [];
    const rows = [this.heading("AGENT WORKTREES", "git-branch", c, groups.reduce((n, g) => n + g.total, 0))];
    for (const g of groups) {
      const whole = this.more.has(g.id);
      rows.push(h_flex().h(24).flex_none().px(8).gap(6).items_center().text_size(11).text_color(c.muted)
        .tooltip(g.who ? `${g.label} · ${g.who}` : g.label)
        .child(glyph("git-branch", c.dim, 12))
        .child(div().flex_1().min_w(0).truncate().font_semibold().child(g.label))
        .when(Boolean(g.who), (el) => el.child(div().min_w(0).max_w(96).truncate().text_color(c.dim).child(g.who)))
        .child(countTag(g.total, c)));
      for (const f of g.files.slice(0, whole ? g.files.length : MOST_SHOWN)) rows.push(this.fileRow(`ch-${g.id}-${f.path}`, g.dir, f, c));
      if (g.files.length > MOST_SHOWN || g.total > g.files.length) {
        rows.push(div().id(`ch-${g.id}-more`).h(20).flex_none().pl(28).flex().items_center().text_size(10.5).text_color(c.dim)
          .cursor_pointer().hover((s) => s.text_color(c.text))
          .on_click((_e, cx) => { if (whole) this.more.delete(g.id); else this.more.add(g.id); cx.notify(); })
          .child(whole ? "Show fewer" : `+${g.total - MOST_SHOWN} more`));
      }
    }
    return [section("of-agent-worktrees", c).children(rows)];
  }

  heading(text, icon, c, count) {
    return h_flex().h(28).flex_none().px(8).gap(6).items_center().bg(c.tab).border_b(1).border_color(c.rule)
      .child(glyph(icon, LAMP))
      .child(div().flex_1().min_w(0).truncate().text_size(10).font_bold().text_color(c.muted).child(text))
      .when(count != null, (el) => el.child(countTag(count, c)));
  }

  results(c) {
    const q = this.query.trim();
    if (!this.all) return [div().p(10).text_size(11.5).text_color(c.dim).child(this.loadingAll ? "Listing files…" : "")];
    const hits = rankFiles(this.all, q, 200);
    if (!hits.length) return [div().p(10).text_size(11.5).text_color(c.dim).child(`No file matches “${q}”`)];
    return [this.heading("FOUND", "search", c, hits.length >= 200 ? "200+" : hits.length),
      ...hits.map((p) => this.fileRow(`fd-${p}`, this.ctx.root, { path: p, mark: this.marks[p], at: 0 }, c))];
  }

  render(cx) {
    if (this.viewer) return this.viewer.render(cx);
    if (this.part) return this.part.render(cx);
    this.syncFiles(cx);
    const ask = shared(ASK);
    if (ask && ask.seq !== this.asked && typeof ask.root === "string" && typeof ask.path === "string") {
      this.asked = ask.seq;
      this.open(ask.root, ask.path, ask.on ?? null);
    }
    return this.panel.render(cx);
  }

  // Run ripgrep over the repo the panel is showing. rg runs where the repo lives
  // (exec's `on`), like every git call in this mod; a machine without rg says so.
  runSearch(cx) {
    const ctx = this.ctx;
    const q = this.sQuery.trim();
    if (!ctx || this.resolving || !q || this.sBusy) return;
    this.sBusy = true;
    this.sConfirm = null;
    this.sNote = null;
    cx.notify();
    const opts = { ...this.sOpts };
    cx.spawn(async (cx) => {
      const r = await exec("rg", rgArgs({ query: q, ...opts }), { cwd: ctx.root, on: ctx.on, timeout: 60000 }).catch(() => null);
      this.sBusy = false;
      if (this.ctx !== ctx) return cx.notify();
      if (!r) { this.sResults = null; this.sNote = "Search failed to run."; }
      else if (r.code === 127 || /not found|no such file/i.test(r.stderr ?? "")) { this.sResults = null; this.sNote = "ripgrep (rg) is not installed where this repo lives."; }
      else if (r.code !== 0 && r.code !== 1) { this.sResults = null; this.sNote = firstLine(r.stderr) || `rg stopped (code ${r.code}).`; }
      // The query and toggles this search ran with: a replace uses these, never what the inputs hold now.
      else { this.sResults = { ...parseRgJson(r.stdout), query: q, opts, key: ctx.key }; this.sNote = null; }
      cx.notify();
    });
  }

  // The plan against git status read now (ignored files included, as "!!"), not the
  // Files tab's marks, which only follow the disk while that tab is shown.
  async freshPlan(ctx, res) {
    const paths = res.groups.map((g) => g.path);
    if (!paths.length) return replacePlan([], {});
    const r = await exec("git", ["--literal-pathspecs", ...STATUS, "--ignored=traditional", "--", ...paths], { cwd: ctx.root, on: ctx.on }).catch(() => null);
    if (r?.code !== 0) return null;
    return replacePlan(res.groups, Object.fromEntries(parseStatus(r.stdout).map((s) => [s.path, s.mark])));
  }

  // First click on Replace only works out the plan and shows it; the write happens
  // on Confirm, once the user has seen exactly which files will change.
  armReplace(cx) {
    const ctx = this.ctx, res = this.sResults;
    if (!ctx || !res || !this.sRepl || this.sBusy) return;
    if (res.key !== ctx.key) { this.sResults = null; cx.notify(); return; }
    if (!ctx.git) { this.sNote = "Replace works only in a git repo: there is no way to review or undo it here."; cx.notify(); return; }
    this.sBusy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const plan = await this.freshPlan(ctx, res);
      this.sBusy = false;
      if (this.ctx !== ctx || this.sResults !== res) return cx.notify();
      if (!plan) this.sNote = "Cannot read git status: nothing replaced.";
      else this.sConfirm = { ...plan, res, repl: this.sRepl };
      cx.notify();
    });
  }

  doReplace(cx) {
    const ctx = this.ctx;
    const armed = this.sConfirm;
    this.sConfirm = null;
    if (!ctx || !armed?.files.length || armed.res.key !== ctx.key) { cx.notify(); return; }
    this.sBusy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      // Read git status again: an agent may have touched a file since the plan was shown.
      const now = await this.freshPlan(ctx, armed.res);
      const clean = new Set((now?.files ?? []).map((f) => f.path));
      const files = armed.files.filter((f) => clean.has(f.path));
      const skipped = armed.skipped.length + armed.files.length - files.length;
      if (!files.length) {
        this.sBusy = false;
        if (this.ctx !== ctx) return cx.notify();
        this.sNote = now ? "Nothing replaced: every planned file has changes now." : "Cannot read git status: nothing replaced.";
        cx.notify();
        return;
      }
      const { query, opts } = armed.res;
      const args = ["-c", REPLACE, "office-search", query, armed.repl, perlProg(opts), ...files.map((f) => f.path)];
      const r = await exec("sh", args, { cwd: ctx.root, on: ctx.on, timeout: 60000 }).catch(() => null);
      this.sBusy = false;
      if (this.ctx !== ctx) return cx.notify();
      if (r?.code === 0) {
        this.sNote = `Replaced matches in ${files.length} file${files.length === 1 ? "" : "s"} — see Changes to review or undo.${skipped ? ` Skipped ${skipped} file${skipped === 1 ? "" : "s"} git does not call clean.` : ""}`;
        this.sResults = null;
        this.refresh(cx);
        this.panel?.refresh?.(cx);
      } else {
        this.sNote = firstLine(r?.stderr) || "The replace failed; nothing was changed by the files it did not reach.";
      }
      cx.notify();
    });
  }

  searchTools(ctx, c) {
    const chip = (id, label, key, tip) => {
      const on = this.sOpts[key];
      return h_flex().id(`search-${id}`).h(22).px(6).flex_none().items_center().rounded(6).cursor_pointer()
        .when(!!c.glass, el => c.glass.shine(el, `search-${id}`))
        .role("button").accessibility_label(`${tip}: ${on ? "on" : "off"}`).tooltip(tip)
        .text_size(10.5).font_semibold().text_color(on ? c.text : c.muted).bg(on ? c.pick : c.sheet)
        .border(1).border_color(on ? LAMP : c.edge).hover((s) => s.text_color(c.text))
        .on_click((_e, cx) => { this.sOpts = { ...this.sOpts, [key]: !on }; cx.notify(); }).child(label);
    };
    const action = (id, label, enabled, run) => h_flex().id(id).w(66).h(22).flex_none().items_center().justify_center().rounded(6)
      .role("button").accessibility_label(label).disabled(!enabled).text_size(11).font_semibold().text_color(enabled ? c.text : c.dim)
      .when(enabled && !!c.glass, el => c.glass.shine(el, id))
      .when(enabled, (el) => el.bg(c.pick).cursor_pointer().hover((s) => s.bg(c.hover)).on_click(run)).child(label);
    return section("search-tools", c).p(6).gap(5)
      .child(field(this.sInput, "search", c)
        .child(action("search-go", "Search", Boolean(ctx && this.sQuery.trim() && !this.sBusy), (_e, cx) => this.runSearch(cx))))
      .child(h_flex().gap(4).items_center()
        .child(chip("regex", ".*", "regex", "Treat the query as a regular expression"))
        .child(chip("word", "Word", "word", "Whole words only"))
        .child(chip("case", "Aa", "ci", "Ignore case"))
        .child(chip("ignored", "Ignored", "ignored", "Also search files .gitignore leaves out"))
        .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(c.muted).tooltip(ctx?.root ?? "").child(ctx ? splitPath(ctx.root).name || ctx.root : "")))
      .child(field(this.rInput, "square-pen", c)
        .child(action("search-replace", "Replace…", Boolean(ctx && this.sResults?.total && this.sRepl && !this.sBusy), (_e, cx) => this.armReplace(cx))));
  }

  // Show the exact saved values instead of editable controls until Confirm or Cancel.
  reviewReplace(plan, c) {
    const { regex, word, ci } = plan.res.opts;
    const mode = [regex ? "Regex" : "Literal", word && "Whole words", ci && "Ignore case"].filter(Boolean).join(" · ");
    const confirm = plan.files.length ? `Replace in ${plan.files.length} file${plan.files.length === 1 ? "" : "s"}` : "Nothing to replace";
    const row = (label, value) => h_flex().h(23).px(8).gap(6).items_center().tooltip(value)
      .child(div().w(39).flex_none().text_size(10).text_color(c.muted).child(label))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).child(value));
    const pathRow = (f, skipped) => h_flex().h(22).flex_none().px(8).gap(6).items_center().tooltip(f.path)
      .child(glyph("file", c.dim, 12))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(skipped ? c.dim : c.text).child(f.path))
      .child(countTag(f.count, c));
    return section("search-plan", c)
      .child(this.heading("CHECK REPLACE", "square-pen", c))
      .child(row("Folder", this.ctx.root))
      .child(row("Mode", mode))
      .child(row("Find", plan.res.query))
      .child(row("With", plan.repl))
      .when(plan.files.length > 0, (el) => el.child(div().p(8).text_size(11).text_color(c.muted)
        .child("Replace all matches in the listed clean files. Preview counts may be capped.")))
      .children(plan.files.map((f) => pathRow(f, false)))
      .when(plan.skipped.length > 0, (el) => el
        .child(div().p(8).text_size(11).text_color(c.muted).child("Skipped: changed, untracked or ignored in Git"))
        .children(plan.skipped.map((f) => pathRow(f, true))))
      .child(h_flex().p(8).gap(6).flex_none()
        .child(h_flex().id("search-confirm").h(26).px(8).items_center().rounded(6).text_size(11.5).font_bold()
          .role("button").accessibility_label(confirm).disabled(!plan.files.length).text_color(plan.files.length ? "#fff0e6" : c.dim)
          .when(plan.files.length > 0, (el) => el.cursor_pointer().bg(c.red)
            .on_click((_e, cx) => { if (this.panel.tab === "search" && this.sConfirm === plan && !this.resolving) this.doReplace(cx); }))
          .child(confirm))
        .child(h_flex().id("search-cancel").h(26).px(8).items_center().rounded(6).cursor_pointer().text_size(11.5).text_color(c.muted)
          .role("button").accessibility_label("Cancel replacement").hover((s) => s.bg(c.hover))
          .on_click((_e, cx) => { if (this.sConfirm === plan) { this.sConfirm = null; cx.notify(); } }).child("Cancel")));
  }

  renderSearch(cx) {
    if (this.panel.screen() === "search") this.resolve(cx);
    const c = fileInk(this.panel?.glass);
    const ctx = this.resolving ? null : this.ctx;
    const res = this.sResults;
    const plan = ctx && this.sConfirm;
    const body = [];
    if (!ctx) body.push(div().p(10).text_size(11.5).text_color(c.dim).child(this.resolving ? "Finding the folder…" : "No folder"));
    else if (plan) body.push(this.reviewReplace(plan, c));
    else if (this.sBusy) body.push(div().p(10).text_size(11.5).text_color(c.dim).child(res ? "Checking git status…" : "Searching…"));
    else if (res) {
      body.push(this.heading("FOUND", "search", c, res.capped ? `${res.total} (first 500)` : res.total));
      if (!res.total) body.push(div().p(10).text_size(11.5).text_color(c.dim).child(`No matches for “${res.query}”`));
      for (const g of res.groups) {
        body.push(h_flex().h(25).flex_none().px(8).gap(6).items_center().border_b(1).border_color(c.rule).tooltip(g.path)
          .child(glyph("file-text", c.muted))
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).font_semibold().child(g.path))
          .child(countTag(g.hits.length, c)));
        for (const h of g.hits) body.push(h_flex().id(`hit-${g.path}-${h.line}`).h(22).flex_none().px(8).gap(6).items_center().cursor_pointer()
          .when(!!c.glass, el => c.glass.shine(el, `hit-${g.path}-${h.line}`, 7))
          .hover((s) => s.bg(c.hover)).tooltip(`Open ${g.path} at line ${h.line}`)
          .role("button").accessibility_label(`Open ${g.path} at line ${h.line}`)
          .on_click(() => { if (this.ctx === ctx && !this.resolving) this.open(ctx.root, g.path, ctx.on, false, h.line); })
          .child(div().w(34).flex_none().text_size(10.5).text_color(c.dim).child(String(h.line)))
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).child(h.text.trim())));
      }
    } else body.push(div().p(10).text_size(11.5).text_color(c.muted).child("Search the whole repo. Review replacements first. Files with Git changes are skipped."));
    return v_flex().id("office-search").size_full().min_h(0).p(6).gap(6).overflow_hidden().bg(props()?.aurora === true ? "#00000000" : c.tag).text_color(c.text)
      .when(!plan, (el) => el.child(this.searchTools(ctx, c)))
      .child(v_flex().id("search-body").flex_1().min_h(0).overflow_y_scrollbar()
        .child(plan ? body[0] : section("search-results", c).children(body))
        .when(Boolean(this.sNote), (el) => el.child(div().p(10).text_size(11.5).text_color(c.red).cursor_pointer().tooltip("Click to dismiss")
          .on_click((_e, cx) => { this.sNote = null; cx.notify(); }).child(this.sNote))));
  }

  renderFiles(cx) {
    if (this.shown()) this.resolve(cx);
    const c = fileInk(this.panel?.glass);
    const ctx = this.resolving ? null : this.ctx;
    const pinned = this.follow === "space";
    const pinTip = pinned ? "Pinned to the space's folder · click to follow the focused pane" : "Following the focused pane · click to pin to the space's folder";
    const name = ctx ? splitPath(ctx.root).name || ctx.root : "";
    const body = !ctx ? [div().p(10).text_size(12).text_color(c.dim).child(this.resolving ? "Finding the folder…" : "No folder")]
      : this.query.trim() ? [section("of-results", c).children(this.results(c))]
      : [...this.agentWorktrees(c), section("of-tree", c)
        .child(this.heading("ALL FILES", "changes/icons/list-tree", c).id("of-all").tooltip("Right-click: a new file or folder here")
          .on_mouse_down("right", (_ev, cx) => { cx.stop_propagation(); this.folderMenu("", cx); }))
        .children(this.treeRows("", 0, [], c))
        .when(!this.error && !this.entries.get("")?.length, (el) => el.child(div().p(10).text_size(11.5).text_color(c.dim)
          .child(ctx.loading ? "Loading files…" : "No files")))];
    return v_flex().id("office-files").size_full().min_h(0).p(6).gap(6).overflow_hidden().bg(props()?.aurora === true ? "#00000000" : c.tag).text_color(c.text)
      .child(section("of-tools", c).p(6).gap(4)
        .child(h_flex().h(24).gap(5).items_center()
          .child(glyph("folder", LAMP, 14))
          .child(div().flex_1().min_w(0).truncate().text_size(12).font_semibold().tooltip(ctx?.root ?? "").child(name))
          .child(h_flex().id("of-search").h(24).px(7).gap(4).flex_none().items_center().rounded(6).bg(c.tag)
            .when(!!c.glass, el => c.glass.shine(el, "of-search"))
            .role("button").accessibility_label("Search project contents").tooltip("Search project contents").cursor_pointer()
            .text_size(11.5).font_semibold().hover((s) => s.bg(c.hover))
            .on_click((_e, cx) => this.panel.setTab("search", cx))
            .child(glyph("search", LAMP)).child("Search"))
          .when(Boolean(ctx), (el) => el.child(tool("of-add", "New file or folder in the root", c)
            .on_click((_e, cx) => this.folderMenu("", cx)).child(glyph("changes/icons/plus", c.muted, 15))))
          .child(tool("of-pin", pinTip, c).when(pinned, (el) => el.bg(c.pick))
            .on_click((_e, cx) => this.setFollow(pinned ? "pane" : "space", cx))
            .child(glyph(pinned ? "pin" : "pin-off", pinned ? LAMP : c.muted))))
        .child(field(this.filter, "file", c)
          .when(Boolean(this.query), (el) => el.child(tool("of-clear", "Clear file filter", c)
            .on_click((_e, cx) => { this.query = ""; this.filter.set_value(""); this.filter.focus(); cx.notify(); })
            .child(glyph("x", c.muted)))))
        .child(h_flex().id("of-history").h(24).px(6).gap(6).flex_none().items_center().rounded(6)
          .when(!!c.glass, el => c.glass.shine(el, "of-history"))
          .role("button").accessibility_label("Git history for this folder").tooltip("Git history for this folder")
          .cursor_pointer().text_size(11.5).text_color(c.muted).hover((s) => s.bg(c.hover).text_color(c.text))
          .on_click((_e, cx) => this.panel.setTab("history", cx))
          .child(glyph("changes/icons/history", c.muted)).child("History")
          .child(this.panel.historyRepo(c, ctx)).child(glyph("chevron-right", c.dim, 12))))
      .child(v_flex().id("of-body").flex_1().min_h(0).gap(6).overflow_y_scrollbar()
        .children(body)
        .when(Boolean(this.error), (el) => el.child(div().p(10).text_size(11.5).text_color(c.red).child(this.error)))
        .when(Boolean(this.opNote), (el) => el.child(div().id("of-op-note").p(10).text_size(11.5).text_color(c.red).cursor_pointer().tooltip("Click to dismiss")
          .on_click((_e, cx) => { this.opNote = null; cx.notify(); }).child(this.opNote.text))));
  }
}
