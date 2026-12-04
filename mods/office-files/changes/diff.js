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
import { exec, notify, readTextFile, watchFolder, theme, settings, props, shared, setShared, spaces, panes, run } from "herdr";
import * as G from "./git.js";
import { icon } from "./menu.js";
import { ASK, isImage, opensOutside } from "../lib.js";
import { cachedImage, openOutside } from "../preview.js";
import { codeEditor, keepTheirs, picked, saveDoc, takeDisk } from "../editing.js";
import { alpha, palette } from "./office.js";

const MAX = 5000;
const clip = (line) => (line.length > 4000 ? line.slice(0, 4000) + "… (line truncated)" : line);
const ROW = 20, HEAD = 24;
const mono = () => settings().font_family ?? "JetBrains Mono";

async function untrackedLines(root, on, path) {
  const text = await readTextFile(`${root}/${path}`, { on }).catch(() => null);
  if (text === null) return ["Cannot preview this file (binary, too large, or unreadable)"];
  if (text.includes("\0")) return ["Binary file · no text diff"];
  if (!text) return ["Empty new file"];
  const n = G.countLines(text);
  return [`@@ -0,0 +1,${n} @@`, ...text.slice(0, 400000).replace(/\n$/, "").split("\n").slice(0, 3000).map((l) => `+${l}`)];
}

// The diff's lines, ready for G.diffRows. `untracked` lists the untracked paths an "all" diff shows too.
export async function loadDiff(item, { root, on, hasHead, untracked = [] }) {
  if (item.untracked) return untrackedLines(root, on, item.path);
  let lines = [];
  for (const args of G.diffArgs(item, hasHead)) {
    const r = await exec("git", [...G.READ, ...args], { cwd: root, on });
    if (r.code !== 0) throw new Error(G.gitError(r));
    lines.push(...r.stdout.replace(/\n$/, "").split("\n").filter((l, i, a) => l || i < a.length - 1));
  }
  if (item.area === "all") {
    for (const path of untracked.slice(0, 50)) lines.push(`diff --git a/${path} b/${path}`, ...(await untrackedLines(root, on, path)));
  }
  if (item.area === "file" && !lines.some((l) => l.startsWith("@@") || l.startsWith("Binary") || /^[-+ ]?Subproject/.test(l)))
    lines = [item.submodule ? `Submodule: ${item.submodule}` : item.binary ? "Binary file changed" : "No text diff available"];
  if (!lines.length) lines = ["No changes"];
  return lines.slice(0, MAX).map(clip);
}

export const itemTitle = (item) => item.area === "all" ? "All changes" : item.area === "stash" ? `${item.ref} · ${item.subject}`
  : item.area === "commit" ? `${item.short} · ${item.subject}` : item.path;
export const itemName = (item) => item.area === "all" ? "All changes" : item.area === "stash" ? item.ref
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
    this.rows = []; this.pairs = null; this.width = 300; this.offset = 0;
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
    const mine = panes().filter((p) => p.mod === "office-files" && tabs.has(p.tab));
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
    if (!e) { this.item = null; this.rows = []; this.pairs = null; return; }
    if (!e.tab) cx.spawn(async () => this.claim());
    this.item = e.item; this.root = e.source.root; this.on = e.source.on ?? null; this.wantEdit = Boolean(e.edit);
    this.rows = []; this.pairs = null; this.offset = 0; this.error = null;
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
        const head = await git(["rev-parse", "--verify", "-q", "HEAD"]);
        let untracked = [];
        if (item.area === "all") {
          const r = await git(["ls-files", "--others", "--exclude-standard", "-z"]);
          untracked = r.code === 0 ? r.stdout.split("\0").filter(Boolean) : [];
        }
        const lines = await loadDiff(item, { root, on, hasHead: head.code === 0, untracked });
        if (seen !== this.seen) return;
        if (this.pictured(item)) {
          try { this.picture = await cachedImage(`${root}/${item.path}`, on); this.pictureError = null; }
          catch (e) { this.picture = null; this.pictureError = String(e?.message ?? e); }
          if (seen !== this.seen) return;
        }
        this.rows = G.diffRows(lines, { headers: item.area !== "file" }); this.pairs = null;
        this.width = Math.max(300, ...this.rows.map((r) => r.text.length * 7 + 20)); this.error = null;
        if (this.wantEdit) { this.wantEdit = false; this.startEdit(cx, this.firstChange()); }
      } catch (e) { if (seen === this.seen) { this.error = String(e?.message ?? e); this.wantEdit = false; } }
      // A pick that came in meanwhile asked for another load (`again`), or changed `seen`: load it now.
      finally { this.loading = false; cx.notify(); if (this.again || seen !== this.seen) this.reload(cx); }
    });
  }

  // A picture still there: a file picked, not deleted.
  pictured(item) { return item?.area === "file" && isImage(item.path) && item.status !== "D"; }

  outside(cx) {
    const abs = `${this.root}/${this.item.path}`;
    cx.spawn(async (cx) => {
      try { await openOutside(abs); } catch (e) { this.error = String(e?.message ?? e); }
      cx.notify();
    });
  }

  // --- editing ----------------------------------------------------------------

  editable() { return canEdit(this.item, null); }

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

  // Copy on select, as the file window does.
  autoCopy(cx) {
    const p = picked(this.doc?.editor), key = p?.key ?? null;
    if (key === this.doc?.copied) return;
    if (this.doc) this.doc.copied = key;
    if (!p) return;
    cx.write_to_clipboard(p.text);
    const lines = p.text.replace(/\n$/, "").split("\n").length;
    notify({ title: lines > 1 ? `Copied ${lines} lines` : "Copied", level: "success", timeout: 1500 });
  }

  editHeader(t) {
    const doc = this.doc;
    return h_flex().h(38).px(12).gap(8).items_center()
      .child(svg(icon("file")).size(14).flex_none().text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().font_semibold().child(`Editing ${this.item.path}`))
      .when(doc.dirty, (e) => e.child(div().size(6).flex_none().rounded(3).bg(t.accent)))
      .child(this.textButton("save", doc.saving ? "Saving…" : "Save", "Save (Ctrl+S)", t, (cx) => this.save(cx), { on: doc.dirty, enabled: doc.dirty && !doc.saving }))
      .when(doc.dirty, (e) => e.child(this.textButton("discard", "Discard", "Drop your edits and go back to the diff", t, (cx) => this.leaveEdit(cx))))
      .child(this.textButton("done", "Done", doc.dirty ? "Save or discard your edits first" : "Back to the diff", t, (cx) => this.leaveEdit(cx), { enabled: !doc.dirty }));
  }

  editBanner(t) {
    const doc = this.doc;
    const bar = (id) => h_flex().id(`gc-diff-${id}`).h(30).px(12).gap(8).flex_none().items_center().border_b(1).border_color(t.border).text_size(11.5);
    if (doc.stale !== null) return bar("stale").bg(alpha(t.accent, "33"))
      .child(div().flex_1().min_w(0).truncate().child("The file changed on disk while you edited it (an agent?)"))
      .child(this.textButton("theirs", "Keep theirs", "Drop your edits and take the file as it is now", t, (cx) => { keepTheirs(doc); cx.notify(); }))
      .child(this.textButton("mine", "Keep mine", "Save your text over theirs", t, (cx) => this.save(cx, true)));
    if (doc.gone) return bar("gone").text_color(t.dim).child(doc.dirty ? "The file was removed: Save puts it back" : "The file was removed");
    const e = this.entry();
    if (e && `${e.at}` !== this.seen) return bar("held").text_color(t.dim)
      .child(`${itemName(e.item)} was picked: save or discard to see it`);
    return null;
  }

  // --- drawing ----------------------------------------------------------------

  textButton(id, label, tip, t, onClick, { on = false, enabled = true } = {}) {
    return h_flex().id(`gc-diff-${id}`).h(24).px(8).flex_none().items_center().rounded(2).text_size(11.5).tooltip(tip)
      .text_color(!enabled ? t.dim : on ? t.accent : t.muted).when(on, (e) => e.bg(t.selected))
      .when(enabled, (e) => e.cursor_pointer().hover((s) => s.bg(on ? t.selected : t.hover).text_color(t.foreground)))
      .on_click((_e, cx) => { if (enabled) onClick(cx); })
      .child(label);
  }

  toggle(t, layout) {
    const cell = (id, name, tip, on) => h_flex().id(`gc-diff-${id}`).size(22).items_center().justify_center().rounded(2).cursor_pointer().tooltip(tip)
      .text_color(on ? t.accent : t.muted).when(on, (e) => e.bg(t.selected)).hover((s) => s.bg(on ? t.selected : t.hover))
      .on_click((_e, cx) => { setLayout(id); cx.notify(); })
      .child(svg(icon(name)).size(13));
    return h_flex().p(2).gap(2).flex_none().rounded(3).border_1().border_color(t.border)
      .child(cell("unified", "rows", "One column", layout === "unified"))
      .child(cell("split", "columns", "Two columns: before | after", layout === "split"));
  }

  header(t, layout) {
    const add = this.rows.filter((r) => r.kind === "+").length, del = this.rows.filter((r) => r.kind === "-").length;
    const what = this.item.area === "commit" ? `Commit ${this.item.short} · ${this.item.author} · ${this.item.when}`
      : this.item.area === "stash" ? `Stash ${this.item.ref}` : "Working tree and index against HEAD";
    return v_flex().flex_none().border_b(1).border_color(t.border)
      .when(Boolean(this.doc), (e) => e.child(this.editHeader(t)))
      .when(!this.doc, (e) => e.child(h_flex().h(38).px(12).gap(8).items_center()
        .child(svg(icon(this.item.area === "commit" ? "commit" : this.item.area === "stash" ? "stash" : "file")).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().min_w(0).truncate().font_semibold().child(this.item.area === "commit" ? this.item.subject : itemTitle(this.item)))
        .when(add > 0, (e) => e.child(div().text_size(11.5).text_color(t.ansi2).child(`+${add}`)))
        .when(del > 0, (e) => e.child(div().text_size(11.5).text_color(t.ansi1).child(`−${del}`)))
        .when(this.pictured(this.item), (e) => e.child(this.textButton("pic", this.asDiff ? "Picture" : "Diff",
          this.asDiff ? "Show the picture" : "Show the diff", t, (cx) => { this.asDiff = !this.asDiff; cx.notify(); })))
        .when(this.editable(), (e) => e.child(this.textButton("edit", "Edit",
          this.on ? "Files on another machine are read-only here" : "Edit the file right here (or double-click a line)", t,
          (cx) => this.startEdit(cx, this.firstChange()),
          { enabled: !this.on && !this.opening })))
        .when(this.item.area === "file" && this.item.status !== "D", (e) => e
          .child(this.textButton("open", "Open", "Open it in the office's file window", t,
            () => setShared(ASK, { root: this.root, path: this.item.path, on: this.on ?? null, seq: Date.now() })))
          .child(this.textButton("out", opensOutside(this.item.path) ? "Browser ↗" : "Open ↗",
            this.on ? "Files on another machine open there, not here" : "Open it in the browser or the app your system picks", t,
            (cx) => this.outside(cx), { enabled: !this.on })))
        .when(!this.pictured(this.item) || this.asDiff, (e) => e.child(this.toggle(t, layout)))
        .child(h_flex().id("gc-diff-close").size(24).items_center().justify_center().rounded(2).cursor_pointer().text_color(t.muted).tooltip("Close")
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => { const tab = this.entry()?.tab; if (tab) run("tab.close", { id: tab }); })
          .child(svg(icon("x")).size(13)))))
      .child(h_flex().h(22).px(12).gap(8).items_center().text_size(11).text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().child(`${what} · ${this.root}`))
        .child(div().child(this.loading ? "Loading…" : "")));
  }

  unifiedRow({ kind, old, number, text }, t) {
    if (kind === "f") return div().w_full().px(12).h(HEAD).flex_none().flex().items_center().truncate().bg(t.raised).border_t(1).border_color(t.border).font_semibold().text_color(t.foreground).child(text);
    if (kind === "@") return div().w_full().px(12).h(ROW).flex_none().truncate().bg(t.raised).text_color(t.dim).child(text);
    const color = kind === "+" ? t.ansi2 : kind === "-" ? t.ansi1 : t.foreground;
    return h_flex().w_full().h(ROW).flex_none().gap(8).when(kind === "+" || kind === "-", (e) => e.bg(alpha(color, "18")))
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
    const t = palette(), layout = getLayout();
    const root = v_flex().id("ofc-diff").size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(12.5);
    if (!this.item) return root.child(div().p(16).text_color(t.dim).child("Pick a file in Changes to see its diff here."));
    if (this.doc) {
      const banner = this.editBanner(t);
      return root
        .on_key_down((e, cx) => {
          if ((e.modifiers.control || e.modifiers.platform) && e.key === "s") { this.save(cx); cx.stop_propagation(); }
        })
        .child(this.header(t, layout))
        .when(Boolean(banner), (e) => e.child(banner))
        .when(Boolean(this.error), (e) => e.child(div().px(12).py(8).text_color(t.ansi1).child(this.error)))
        .child(div().id("gc-diff-editor").flex_1().min_h(0).overflow_hidden()
          // After the editor has taken the release, so the selection is settled.
          .on_window_mouse_up("left", (_e, cx) => cx.timer.after(0, (cx) => this.autoCopy(cx)))
          .child(Editor.new(this.doc.editor).size_full()));
    }
    if (this.pictured(this.item) && !this.asDiff) {
      return root.child(this.header(t, layout))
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
    return root.child(this.header(t, layout))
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
