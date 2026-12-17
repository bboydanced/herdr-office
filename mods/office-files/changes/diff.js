// Diffs: loading one for a file, a stash, a commit or every change, and drawing
// it unified (one column) or split (before | after) in the main area.
//
// The panel doesn't draw diffs itself. Picking something posts it to
// shared("office-files.view") under the space's id, and opens (or selects and
// renames) one tab per space whose only pane is this mod with props
// { role: "diff", space }. That tab reads the shared entry, so every later pick
// reuses it; closing the tab ends it, and the next pick makes a new one.
// The one/two-column choice is shared("office-files.layout"), so both the
// panel's toggle and the tab's own reach every diff.
//
// diffRow() and the virtual-list layout come from Herdr's shipped `changes`
// mod (Apache-2.0). The before/after pairing follows the same rule as
// better-changes by Tawsif Aqib (https://github.com/munza/herdr-mods, Apache-2.0):
// replacements pair by position inside one block, never across a hunk or a
// context line. That code isn't used here; git.js has its own splitRows().
//
// Office: a picked picture shows as itself (Picture | Diff), and a file opens
// in the office's file window (Open) or outside, in a browser or app (Open ↗).
// Edit (or a double-click on a line) swaps the diff for the file itself, saved
// as the file window saves (editing.js); Done goes back to the diff.
import { div, image, svg } from "gpui-kit";
import { Editor, v_flex, h_flex, Scrollbar, v_virtual_list } from "gpui-base";
import { exec, readTextFile, watchFolder, settings, props, shared, setShared, spaces, panes, run } from "herdr";
import * as G from "./git.js";
import { icon } from "./menu.js";
import { ASK, isImage, opensOutside } from "../lib.js";
import { cachedGitImage, cachedImage, openOutside } from "../preview.js";
import { codeEditor, keepTheirs, saveDoc, takeDisk } from "../editing.js";
import { ink } from "../card.js";
import { actions, button, detailCard, notice } from "../detail.js";
import { fileTabSource } from "../file-tab.js";
import { panelGlass } from "../glass.js";
import { alpha, palette } from "./office.js";

const MAX = 5000;
const MAX_LINE = 4000, MAX_UNTRACKED_LINES = 3000, MAX_UNTRACKED_TEXT = 400000;
const ROW = 20, HEAD = 24;
const mono = () => settings().font_family ?? "JetBrains Mono";

// Read only the part of the text we will render. A final newline terminates
// the last line; it does not consume another slot in the preview.
function appendLines(lines, text, limit = MAX, prefix = "") {
  let start = 0;
  while (start < text.length && lines.length < limit) {
    const nl = text.indexOf("\n", start), end = nl < 0 ? text.length : nl;
    const cut = Math.min(end, start + MAX_LINE - prefix.length);
    lines.push(prefix + text.slice(start, cut) + (cut < end ? "… (line truncated)" : ""));
    start = nl < 0 ? text.length : nl + 1;
  }
  return start < text.length;
}

async function appendUntracked(lines, root, on, path) {
  if (lines.length >= MAX) return true;
  const text = await readTextFile(`${root}/${path}`, { on }).catch(() => null);
  if (text === null) lines.push("Cannot preview this file (binary, too large, or unreadable)");
  else if (text.includes("\0")) lines.push("Binary file · no text diff");
  else if (!text) lines.push("Empty new file");
  else {
    const preview = text.slice(0, MAX_UNTRACKED_TEXT);
    let n = text.endsWith("\n") ? 0 : 1;
    for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) n++;
    lines.push(`@@ -0,0 +1,${n} @@`);
    return appendLines(lines, preview, Math.min(MAX, lines.length + MAX_UNTRACKED_LINES), "+") || preview.length < text.length;
  }
  return false;
}

// The diff's lines, ready for G.diffRows. `untracked` lists the untracked paths an "all" diff shows too.
export async function loadDiff(item, { root, on, hasHead, untracked = [] }) {
  const lines = [];
  if (item.untracked) return { lines, truncated: await appendUntracked(lines, root, on, item.path) };
  let truncated = false, hasContent = false;
  for (const args of G.diffArgs(item, hasHead)) {
    const r = await exec("git", [...G.READ, ...args], { cwd: root, on });
    if (r.code !== 0) throw new Error(G.gitError(r));
    // Preserve the file fallback independently of the bounded preview.
    hasContent ||= item.area === "file" && /(?:^|\n)(?:@@|Binary|[-+ ]?Subproject)/.test(r.stdout);
    truncated = appendLines(lines, r.stdout) || truncated;
  }
  if (item.area === "all") {
    truncated ||= untracked.length > 50;
    for (const path of untracked.slice(0, 50)) {
      if (lines.length >= MAX) { truncated = true; break; }
      lines.push(`diff --git a/${path} b/${path}`);
      truncated = await appendUntracked(lines, root, on, path) || truncated;
    }
  }
  if (item.area === "file" && !hasContent) {
    return { lines: [item.submodule ? `Submodule: ${item.submodule}` : item.binary ? "Binary file changed" : "No text diff available"], truncated: false };
  }
  if (!lines.length) lines.push(item.area === "staged" ? "No staged changes" : item.area === "review" ? "No text diff between these revisions" : "No changes");
  return { lines, truncated };
}

const shortRev = (oid) => String(oid ?? "").slice(0, 7);
export const itemTitle = (item) => item.area === "all" ? "All changes" : item.area === "staged" ? "Staged changes" : item.area === "stash" ? item.subject || item.ref
  : item.area === "commit" ? `${item.short} · ${item.subject}` : item.area === "review" ? `${shortRev(item.base)} → ${shortRev(item.tip)} · ${item.path}` : item.path;
export const itemName = (item) => item.area === "all" ? "All changes" : item.area === "staged" ? "Staged changes" : item.area === "stash" ? `Stash ${item.hash?.slice(0, 7) ?? item.ref}`
  : item.area === "commit" ? item.short : item.path.split("/").pop();
export const getLayout = () => (shared("office-files.layout") === "split" ? "split" : "unified");
export const setLayout = (layout) => setShared("office-files.layout", layout);

// A file of this machine, still there, with text to edit (an SVG's source too).
export function canEdit(item, on) {
  return item?.area === "file" && !on && item.status !== "D" && !item.binary && !item.submodule && (!isImage(item.path) || /\.svg$/i.test(item.path));
}

// Show `item` of the repository at { root, on } in this space's diff tab, making the tab if it's gone.
// `edit` opens it in the editor, at the first change.
export function showInTab(spaceId, item, source, { edit = false } = {}) {
  const views = shared("office-files.view") ?? {};
  const old = views[spaceId], tab = liveTab(spaceId, old?.tab);
  // Fast double picks: a tab asked for in the last 1.5 s is still coming.
  const opening = !tab && old?.opening && Date.now() - old.opening < 1500;
  // Entries of spaces that are gone are dropped on the way.
  const live = new Set(spaces().map((sp) => sp.id));
  const kept = Object.fromEntries(Object.entries(views).filter(([id]) => live.has(id)));
  setShared("office-files.view", { ...kept, [spaceId]: { item: JSON.parse(JSON.stringify(item)), source, edit, at: Date.now(), tab, opening: tab ? null : opening ? old.opening : Date.now() } });
  if (tab) { run("tab.rename", { id: tab, name: itemName(item) }); run("tab.select", { id: tab }); }
  else if (!opening) run("tab.new", { space: spaceId, name: itemName(item), mod: "office-files", props: { role: "diff", space: spaceId } });
}

// The diff tab of a space, if it's still open. The tab writes its own id into its entry.
function liveTab(spaceId, id) {
  return id && spaces().find((s) => s.id === spaceId)?.tabs.some((t) => t.id === id) ? id : null;
}

export class DiffView {
  init(cx) {
    this.space = props().space;
    this.listId = `gc-diff-${Math.random().toString(36).slice(2)}`;
    this.setRows([]); this.offset = 0;
    this.sync(cx);
    // Picks arrive through shared state, which re-renders this copy; files change under it.
    cx.timer.every(10000, (cx) => this.reload(cx));
  }

  entry() { return (shared("office-files.view") ?? {})[this.space]; }

  // Record this tab's id the first time it's seen, so the panel reuses it:
  // the tab in this space holding an office-files diff pane, the shown one first.
  claim() {
    const e = this.entry();
    if (!e || e.tab) return;
    const space = spaces().find((s) => s.id === this.space);
    if (!space) return;
    const tabs = new Map(space.tabs.map((t) => [t.id, t]));
    const mine = panes().filter((p) => p.mod === "office-files" && tabs.has(p.tab) && !fileTabSource(p.tab));
    const tab = (mine.find((p) => tabs.get(p.tab).active) ?? mine[0])?.tab;
    if (tab) setShared("office-files.view", { ...(shared("office-files.view") ?? {}), [this.space]: { ...e, tab, opening: null } });
  }

  sync(cx) {
    const e = this.entry();
    const id = e ? `${e.at}` : null;
    if (id === this.seen) return;
    // Unsaved edits hold the file on screen; the pick waits for Save or Discard.
    if (this.doc?.dirty) return;
    this.endEdit();
    this.seen = id;
    if (!e) { this.item = null; this.setRows([]); return; }
    if (!e.tab) cx.spawn(async () => this.claim());
    this.item = e.item; this.root = e.source.root; this.on = e.source.on ?? null; this.wantEdit = Boolean(e.edit);
    this.setRows([]); this.offset = 0; this.error = null;
    this.picture = null; this.pictureError = null; this.asDiff = false;
    if (this.root !== this.watched && !this.on) this.watch(this.root, cx);
    this.reload(cx);
  }

  watch(root, cx) {
    this.watched = root;
    cx.spawn(async (cx) => {
      try { while (this.watched === root) { await watchFolder(root); if (this.watched === root && this.item?.area !== "commit") this.reload(cx); } }
      catch { if (this.watched === root) this.watched = null; }
    });
  }

  reload(cx) {
    if (!this.item) return;
    this.follow(cx);
    if (this.loading) { this.again = true; return; }
    this.loading = true; this.again = false;
    const item = this.item, root = this.root, on = this.on, seen = this.seen;
    cx.spawn(async (cx) => {
      try {
        const git = (args) => exec("git", [...G.READ, ...args], { cwd: root, on });
        const hasHead = item.area !== "staged" && (await git(["rev-parse", "--verify", "-q", "HEAD"])).code === 0;
        let untracked = [];
        if (item.area === "all") {
          const r = await git(["ls-files", "--others", "--exclude-standard", "-z"]);
          untracked = r.code === 0 ? r.stdout.split("\0").filter(Boolean) : [];
        }
        const { lines, truncated } = await loadDiff(item, { root, on, hasHead, untracked });
        if (seen !== this.seen) return;
        if (this.pictured(item)) {
          try {
            this.picture = item.status === "D" ? await cachedGitImage(root, item.path, on) : await cachedImage(`${root}/${item.path}`, on);
            this.pictureError = null;
          }
          catch (e) { this.picture = null; this.pictureError = String(e?.message ?? e); }
          if (seen !== this.seen) return;
        }
        const rows = G.diffRows(lines, { headers: item.area !== "file" });
        if (truncated) rows.push({ kind: "", text: item.area === "staged"
          ? "Staged diff preview limited to the first 5,000 lines" : "Diff preview truncated" });
        this.setRows(rows);
        this.error = null;
        if (this.wantEdit) { this.wantEdit = false; this.startEdit(cx, this.firstChange()); }
      } catch (e) { if (seen === this.seen) { this.error = String(e?.message ?? e); this.wantEdit = false; } }
      // A pick that came in meanwhile asked for another load (`again`), or changed `seen`: load it now.
      finally { this.loading = false; cx.notify(); if (this.again || seen !== this.seen) this.reload(cx); }
    });
  }

  // A picture picked in Changes: the file on disk, or HEAD's version when deleted.
  pictured(item) { return item?.area === "file" && isImage(item.path); }

  outside(cx) {
    const abs = `${this.root}/${this.item.path}`;
    cx.spawn(async (cx) => {
      try { await openOutside(abs); } catch (e) { this.error = String(e?.message ?? e); }
      cx.notify();
    });
  }

  // --- editing ----------------------------------------------------------------

  editable() { return canEdit(this.item, null); }

  setRows(rows) {
    this.rows = rows;
    this.pairs = null;
    this.width = 300;
    this.added = this.deleted = 0;
    for (const row of rows) {
      this.width = Math.max(this.width, row.text.length * 7 + 20);
      if (row.kind === "+") this.added++;
      else if (row.kind === "-") this.deleted++;
    }
  }

  firstChange() { return this.lineOf(this.rows, Math.max(0, this.rows.findIndex((r) => r.kind === "+" || r.kind === "-"))); }

  // The file's new-side line a diff row stands for: a removed line goes to the line after it.
  lineOf(rows, i) {
    const at = (r) => (r?.kind === "+" || r?.kind === " " ? r.number : r?.kind === "pair" ? (r.right?.number ?? null) : null);
    for (let j = i; j < rows.length && rows[j].kind !== "@" && rows[j].kind !== "f"; j++) if (at(rows[j]) != null) return at(rows[j]);
    for (let j = i - 1; j >= 0 && rows[j].kind !== "@" && rows[j].kind !== "f"; j--) if (at(rows[j]) != null) return at(rows[j]) + 1;
    return 1;
  }

  startEdit(cx, line = 1) {
    if (this.doc || this.opening || !this.editable() || this.on) return;
    const path = `${this.root}/${this.item.path}`, seen = this.seen;
    this.opening = true;
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(path).catch(() => undefined);
        if (seen !== this.seen) return;
        if (text === undefined || text === null || text.includes("\0")) { this.error = "Cannot edit this file (gone, binary, over 1 MB, or unreadable)"; return; }
        const doc = { path, text, editor: codeEditor(this.item.path, text, false), dirty: false, stale: null, gone: false, saving: false };
        doc.editor.on("change", (_e, cx) => {
          const dirty = doc.editor.value() !== doc.text;
          if (dirty !== doc.dirty) { doc.dirty = dirty; cx.notify(); }
        });
        // UTF-16 offset of the line's start: JS string indices are UTF-16 too.
        const lines = text.split("\n"), n = Math.min(Math.max(1, line), lines.length);
        const offset = lines.slice(0, n - 1).reduce((sum, l) => sum + l.length + 1, 0);
        doc.editor.set_selected_range({ start: offset, end: offset });
        this.doc = doc; this.error = null;
        doc.editor.focus();
      } finally { this.opening = false; cx.notify(); }
    });
  }

  endEdit() {
    this.doc?.editor.release();
    this.doc = null;
  }

  // Done (nothing unsaved) or Discard: back to the diff, read again.
  leaveEdit(cx) {
    this.endEdit();
    this.sync(cx);
    this.reload(cx);
    cx.notify();
  }

  save(cx, overwrite = false) {
    const doc = this.doc;
    if (!doc || doc.saving || (!doc.dirty && !overwrite)) return;
    doc.saving = true; cx.notify();
    cx.spawn(async (cx) => {
      this.error = (await saveDoc(doc, doc.path, overwrite)) ? null : "Not saved: the file changed meanwhile";
      doc.saving = false;
      cx.notify();
    });
  }

  follow(cx) {
    const doc = this.doc;
    if (!doc || doc.reading) return;
    doc.reading = true;
    cx.spawn(async (cx) => {
      const text = await readTextFile(doc.path).catch(() => undefined);
      doc.reading = false;
      if (text !== undefined && this.doc === doc && takeDisk(doc, text)) cx.notify();
    });
  }

  editTools(c) {
    const doc = this.doc;
    return actions()
      .child(button(c, "gc-diff-save", doc.saving ? "Saving…" : "Save", "Save (Ctrl+S)", (cx) => this.save(cx), { on: doc.dirty, enabled: doc.dirty && !doc.saving }))
      .when(doc.dirty, (e) => e.child(button(c, "gc-diff-discard", "Discard", "Drop your edits and go back to the diff", (cx) => this.leaveEdit(cx), { tone: c.red })))
      .child(button(c, "gc-diff-done", "Done", doc.dirty ? "Save or discard your edits first" : "Back to the diff", (cx) => this.leaveEdit(cx), { enabled: !doc.dirty }));
  }

  editBanner(c, t) {
    const doc = this.doc;
    if (doc.stale !== null) return notice(c, "gc-diff-stale", "File changed on disk", alpha(t.accent, "22"), actions()
      .child(button(c, "gc-diff-theirs", "Keep theirs", "Drop your edits and take the file as it is now", (cx) => { keepTheirs(doc); cx.notify(); }))
      .child(button(c, "gc-diff-mine", "Keep mine", "Save your text over theirs", (cx) => this.save(cx, true), { tone: c.red })));
    const bar = (id) => h_flex().id(`gc-diff-${id}`).min_h(30).px(12).flex_none().items_center().border_b(1).border_color(t.border).text_color(t.dim).text_size(11.5);
    if (doc.gone) return bar("gone").child(doc.dirty ? "The file was removed: Save puts it back" : "The file was removed");
    const e = this.entry();
    if (e && `${e.at}` !== this.seen) return bar("held")
      .child(`${itemName(e.item)} was picked: save or discard to see it`);
    return null;
  }

  // --- drawing ----------------------------------------------------------------

  toggle(t, layout) {
    const cell = (id, name, tip, on) => h_flex().id(`gc-diff-${id}`).size(24).items_center().justify_center().rounded(5)
      .role("button").accessibility_label(tip).aria_selected(on).cursor_pointer().tooltip(tip)
      .text_color(on ? t.accent : t.muted).when(on, (e) => e.bg(t.selected)).hover((s) => s.bg(on ? t.selected : t.hover))
      .on_click((_e, cx) => { setLayout(id); cx.notify(); })
      .child(svg(icon(name)).size(13));
    return h_flex().p(1).gap(2).flex_none().rounded(6).border_1().border_color(t.border).bg(t.background)
      .child(cell("unified", "rows", "Unified diff · One column", layout === "unified"))
      .child(cell("split", "columns", "Split diff · Before and after", layout === "split"));
  }

  diffTools(c, t, layout) {
    const picture = this.pictured(this.item);
    const review = this.item.area === "review";
    return actions()
      .when(review, (e) => e.child(div().flex_none().text_size(10.5).text_color(t.dim).child("Read-only · exact revisions")))
      .when(review && Boolean(this.error), (e) => e.child(button(c, "gc-diff-live", "Open current",
        "The reviewed revision could not be loaded; open the current working file instead",
        () => setShared(ASK, { root: this.root, path: this.item.path, on: this.on ?? null, seq: Date.now() }), { symbol: "↗" })))
      .when(picture, (e) => e.child(button(c, "gc-diff-pic", this.asDiff ? "Picture" : "Diff",
        this.asDiff ? "Show the picture" : "Show the diff", (cx) => { this.asDiff = !this.asDiff; cx.notify(); })))
      .when(this.editable(), (e) => e.child(button(c, "gc-diff-edit", "",
        this.on ? "Edit unavailable: remote file is read-only" : "Edit this file (or double-click a line)",
        (cx) => this.startEdit(cx, this.firstChange()), { icon: icon("square-pen"), enabled: !this.on && !this.opening })))
      .when(this.item.area === "file" && this.item.status !== "D", (e) => e
        .child(button(c, "gc-diff-open", "", "Open in the Office file window",
          () => setShared(ASK, { root: this.root, path: this.item.path, on: this.on ?? null, seq: Date.now() }), { icon: icon("file") }))
        .child(button(c, "gc-diff-out", "", this.on ? "Open externally unavailable for remote files"
          : opensOutside(this.item.path) ? "Open in the browser" : "Open in the default app",
          (cx) => this.outside(cx), { symbol: "↗", enabled: !this.on })))
      .when(!picture || this.asDiff, (e) => e.child(this.toggle(t, layout)))
      .child(button(c, "gc-diff-close", "", "Close diff tab",
        () => { const tab = this.entry()?.tab; if (tab) run("tab.close", { id: tab }); }, { icon: icon("x") }));
  }

  header(c, t, layout) {
    const { item, added: add, deleted: del } = this;
    const name = this.doc ? `Editing ${item.path}` : item.area === "commit" ? item.subject : itemTitle(item);
    const range = item.area === "review" && item.lineRange
      ? ` · lines ${item.lineRange.start}${item.lineRange.end !== item.lineRange.start ? `–${item.lineRange.end}` : ""} (${item.lineRange.side || "new"} side)` : "";
    const what = item.area === "commit" ? `Commit ${item.short} · ${item.author} · ${item.when}`
      : item.area === "stash" ? itemName(item)
        : item.area === "review" ? `Reviewed revisions ${shortRev(item.base)} → ${shortRev(item.tip)} · read-only${range}`
          : item.area === "staged" ? "Git index · Excludes unstaged files and edits" : "Working tree and index against HEAD";
    const detail = `${what} · ${this.root}`;
    const glyph = this.doc ? "square-pen" : item.area === "commit" || item.area === "stash" ? item.area : (item.area === "all" || item.area === "staged") ? "diff" : "file";
    const title = v_flex().gap(2)
      .child(h_flex().min_w(0).gap(6).items_center()
        .child(svg(icon(glyph)).size(14).flex_none().text_color(t.accent))
        .child(div().min_w(0).flex_1().truncate().font_semibold().tooltip(name).child(name))
        .when(Boolean(this.doc?.dirty), (e) => e.child(div().size(6).flex_none().rounded(3).bg(t.accent).tooltip("Unsaved edits")))
        .when(!this.doc && add > 0, (e) => e.child(div().flex_none().text_size(11.5).text_color(t.ansi2).child(`+${add}`)))
        .when(!this.doc && del > 0, (e) => e.child(div().flex_none().text_size(11.5).text_color(t.ansi1).child(`−${del}`))))
      .child(h_flex().min_w(0).gap(4).text_size(11).text_color(t.dim)
        .child(div().min_w(0).flex_1().truncate().tooltip(detail).child(detail))
        .when(this.loading, (e) => e.child(div().flex_none().child("Loading…"))));
    return detailCard(c, "gc-diff-tools", title, this.doc ? this.editTools(c) : this.diffTools(c, t, layout));
  }

  inRange(row) {
    const r = this.item?.lineRange;
    if (!r || !row) return false;
    if (r.side === "old") {
      const n = row.kind === " " ? row.old : row.kind === "-" ? row.number : null;
      return n != null && n >= r.start && n <= r.end;
    }
    if (r.side === "new") {
      const n = row.kind === " " ? row.number : row.kind === "+" ? row.number : null;
      return n != null && n >= r.start && n <= r.end;
    }
    const old = row.kind === "-" ? row.number : row.kind === " " ? row.old : null;
    const next = row.kind === "+" ? row.number : row.kind === " " ? row.number : null;
    return (old != null && old >= r.start && old <= r.end) || (next != null && next >= r.start && next <= r.end);
  }

  unifiedRow({ kind, old, number, text }, t) {
    if (kind === "f") return div().w_full().px(12).h(HEAD).flex_none().flex().items_center().truncate().bg(t.raised).border_t(1).border_color(t.border).font_semibold().text_color(t.foreground).child(text);
    if (kind === "@") return div().w_full().px(12).h(ROW).flex_none().truncate().bg(t.raised).text_color(t.dim).child(text);
    const color = kind === "+" ? t.ansi2 : kind === "-" ? t.ansi1 : t.foreground;
    return h_flex().w_full().h(ROW).flex_none().gap(8).when(kind === "+" || kind === "-", (e) => e.bg(alpha(color, "18")))
      .when(this.inRange({ kind, old, number }), (e) => e.bg(alpha(t.accent, "26")))
      .child(div().w(38).flex_none().text_right().text_color(t.dim).child(kind === "-" ? String(number) : kind === " " ? String(old) : ""))
      .child(div().w(38).flex_none().text_right().text_color(t.dim).child(kind === "+" || kind === " " ? String(number) : ""))
      .child(div().w(10).flex_none().text_color(color).child(kind === "+" || kind === "-" ? kind : ""))
      .child(div().flex_1().min_w(0).whitespace_nowrap().text_color(kind === " " ? t.foreground : color).child(text));
  }

  // One row of both columns. Both sides move by the same horizontal offset, so they stay lined up.
  splitRow(row, t) {
    if (row.kind !== "pair") return this.unifiedRow(row, t);
    const side = (entry, left) => {
      const kind = entry?.kind, color = kind === "+" ? t.ansi2 : kind === "-" ? t.ansi1 : t.foreground;
      const number = !entry ? "" : left ? String(kind === " " ? entry.old : entry.number) : String(entry.number);
      return h_flex().flex_1().min_w(0).h_full().gap(6).items_center().overflow_hidden()
        .when(!left, (e) => e.border_l(1).border_color(t.border))
        .when(kind === "+" || kind === "-", (e) => e.bg(alpha(color, "18"))).when(!entry, (e) => e.bg(alpha(t.raised, "88")))
        .when(this.inRange(entry), (e) => e.bg(alpha(t.accent, "26")))
        .child(div().w(38).flex_none().text_right().text_color(t.dim).child(number))
        .child(div().flex_1().min_w(0).overflow_hidden()
          .child(div().w(this.width).flex_none().ml(-this.offset).whitespace_nowrap().text_color(kind === " " ? t.foreground : color).child(entry?.text ?? "")));
    };
    return h_flex().w_full().h(ROW).flex_none().child(side(row.left, true)).child(side(row.right, false));
  }

  // A double-click on a diff line edits the file at that line. A row handler
  // can't go inside the list's renderer (it throws), and the list's own click
  // has no click count: two clicks on one row within 400 ms make a double.
  rowClick(rows, i, cx) {
    const last = this.lastClick, now = Date.now();
    this.lastClick = { i, at: now };
    if (!last || last.i !== i || now - last.at > 400) return;
    this.lastClick = null;
    const row = rows[i];
    if (row && row.kind !== "@" && row.kind !== "f" && this.editable() && !this.on) this.startEdit(cx, this.lineOf(rows, i));
  }

  render(cx) {
    this.sync(cx);
    const g = this.glass = panelGlass(this);
    const t = g ? { ...palette(), glass: g, background: g.card, chrome: g.card, raised: g.bar,
      tag: g.input, border: g.edge, rule: g.rule, selected: g.selected, hover: g.hover } : palette();
    const c = g ? { ...ink(), glass: g, sheet: g.popup, tab: g.bar, edge: g.edge, rule: g.rule,
      hover: g.hover, pick: g.selected, tag: g.input } : ink();
    const layout = getLayout();
    const root = v_flex().id("ofc-diff").size_full().min_h(0).bg(g ? "#00000000" : t.background).text_color(t.foreground).text_size(12.5);
    if (!this.item) return root.child(div().p(16).text_color(t.dim).child("Pick a file in Changes to see its diff here."));
    if (this.doc) {
      const banner = this.editBanner(c, t);
      return root
        .on_key_down((e, cx) => {
          if ((e.modifiers.control || e.modifiers.platform) && e.key === "s") { this.save(cx); cx.stop_propagation(); }
        })
        .child(this.header(c, t, layout))
        .when(Boolean(banner), (e) => e.child(banner))
        .when(Boolean(this.error), (e) => e.child(div().px(12).py(8).text_color(t.ansi1).child(this.error)))
        // No copy on select here: this editor is always editing, where a selection is
        // often about to be pasted over, and must not take the clipboard with it.
        .child(div().id("gc-diff-editor").flex_1().min_h(0).overflow_hidden()
          .child(Editor.new(this.doc.editor).size_full()));
    }
    if (this.pictured(this.item) && !this.asDiff) {
      return root.child(this.header(c, t, layout))
        .child(div().id("gc-diff-picture").flex_1().min_h(0).p(16).flex().items_center().justify_center().bg(t.raised)
          .child(this.picture ? image(this.picture).size_full()
            : div().text_color(t.dim).child(this.pictureError ?? "Loading the picture…")));
    }
    if (layout === "split" && !this.pairs) this.pairs = G.splitRows(this.rows);
    const rows = layout === "split" ? this.pairs : this.rows;
    const heights = rows.map((r) => (r.kind === "f" ? HEAD : ROW));
    const list = v_virtual_list(`${this.listId}-${layout}`, rows.length, heights, (i) => String(i),
      (range) => rows.slice(range.start, range.end).map((row) => (layout === "split" ? this.splitRow(row, t) : this.unifiedRow(row, t))))
      .on_item_click((key, cx) => this.rowClick(rows, Number(key), cx)).size_full();
    const body = div().flex_1().min_h(0).relative().font_family(mono()).text_size(12)
      .when(layout === "unified", (e) => e.child(div().id(`${this.listId}-x`).size_full().overflow_x_scrollbar()
        .child(div().w_full().min_w(this.width + 110).h_full().child(list))))
      // Split: one list for both columns keeps them level; sideways scrolling moves both texts.
      .when(layout === "split", (e) => e.child(div().id(`${this.listId}-split`).size_full()
        .on_scroll_wheel((ev, cx) => {
          const dx = ev.delta.x || (ev.modifiers?.shift ? ev.delta.y : 0);
          if (!dx) return;
          this.offset = Math.max(0, Math.min(Math.max(0, this.width - 200), this.offset - dx));
          cx.stop_propagation(); cx.notify();
        })
        .child(list)))
      .child(Scrollbar.vertical(`${this.listId}-${layout}`).viewport_from_layout().absolute().inset_0());
    return root.child(this.header(c, t, layout))
      .when(layout === "split", (e) => e.child(h_flex().h(22).flex_none().items_center().border_b(1).border_color(t.border).text_size(11).text_color(t.muted)
        .child(div().flex_1().px(12).child("Before")).child(div().flex_1().px(12).border_l(1).border_color(t.border).child("After"))))
      .when(Boolean(this.error), (e) => e.child(div().px(12).py(8).text_color(t.ansi1).child(this.error)))
      .child(body);
  }
}

// What this space's diff tab shows, if it's open (or opening) on this repository.
export function shownIn(spaceId, root) {
  const e = (shared("office-files.view") ?? {})[spaceId];
  if (!e || e.source.root !== root) return null;
  return liveTab(spaceId, e.tab) || (e.opening && Date.now() - e.opening < 1500) ? e.item : null;
}

// The repository a space's diff tab shows: a mod pane has no folder of its own.
export function shownSource(spaceId) {
  return (shared("office-files.view") ?? {})[spaceId]?.source ?? null;
}
