// The office's file window (office-files with props { viewer: true }): the
// files the Files panel opened, one tab each. Code with syntax colours and
// line numbers; Markdown rendered, with its source a click away. Read-only
// until Edit; Ctrl+S saves, and only over the text it read: when an agent
// wrote the file meanwhile, it says so and you keep yours or theirs. A file
// you aren't editing follows the disk. "Send to" names the file (and the
// lines picked) to an agent; Copy path puts it on the clipboard. Files on
// another machine are read-only here. Selected text goes to the clipboard by
// itself while you read (not while you edit). A picture shows as itself (an SVG has its
// source a click away); "Open ↗" hands any file here to the browser or the app
// the system picks, which is how HTML and PDF are seen.
//
// The window is dragged by its tab bar; a Herdr file tab uses the same body
// without that bar, reads its own props, and keeps a draft on native close.
import { div, image, svg } from "gpui-kit";
import { Editor, Input, InputState, Popover, TextView, h_flex, v_flex } from "gpui-base";
import { agents, closeOverlay, focused, hc, props, readTextFile, setShared, shared, terminals, theme } from "herdr";
import { LAMP, ink } from "./card.js";
import { panelGlass, watchFields } from "./glass.js";
import { actions, button, detailCard, notice } from "./detail.js";
import { claimFileTab } from "./file-tab.js";
import { codeEditor, keepTheirs, picked, saveDoc, takeDisk } from "./editing.js";
import { CLOSED, OPEN, fileRef, isImage, isMarkdown, lineRange, opensOutside, refFor, splitPath } from "./lib.js";
import { cachedImage, openOutside } from "./preview.js";

const ICON = (name) => `mods/office-files/${name}.svg`;
const MOST_TABS = 12;
const DRAFT = "file-tab.draft"; // Herdr scopes storage to these pane props.
const firstLine = (s) => String(s ?? "").split("\n").find((l) => l.trim()) ?? "";
const abs = (tab) => `${tab.root.replace(/\/+$/, "")}/${tab.path}`;
const stop = (_e, cx) => cx.stop_propagation();
const sourceLine = (line) => Number.isSafeInteger(line) && line > 0 ? line : null;

export class Viewer {
  constructor(cx, file = null) {
    this.file = file;
    this.overlay = file ? null : props()?.overlay ?? null;
    this.tabs = []; // [{ id, root, path, on, text, editor, editing, source, dirty, stale, gone, error, loading, closing, image, picture, pictureError }]
    this.at = 0;
    this.seen = null; // the OPEN taken last
    this.note = null; // { text, tone }
    this.saving = false;
    this.sending = false;
    this.sendOpen = false;
    this.closingAll = false;
    this.sendNote = InputState.new({ placeholder: "What should they do with it? (optional)" });
    watchFields(this, this.sendNote);
    this.handle = cx.focus_handle();
    if (file) this.add(file, cx);
    else this.take(cx);
    cx.timer.every(15000, (cx) => this.follow(cx));
  }

  // The file the panel asked for: its tab again, or a new one.
  take(cx) {
    const req = shared(OPEN);
    if (!req || req.seq === this.seen || typeof req.root !== "string" || typeof req.path !== "string") return;
    this.seen = req.seq;
    const i = this.tabs.findIndex((x) => x.root === req.root && x.path === req.path && x.on === (req.on ?? null));
    if (i >= 0) {
      this.at = i;
      const tab = this.tabs[i];
      tab.wantLine = sourceLine(req.line);
      if (tab.loading) {
        if (req.edit) tab.wantEdit = true;
      } else if (tab.wantLine || (req.edit && !tab.editing)) {
        // take() also runs in render. Change the editor once layout can run.
        cx.timer.after(0, (cx) => {
          if (this.seen !== req.seq || this.tabs[this.at] !== tab) return;
          if (req.edit && !tab.editing) this.edit(tab, true, cx);
          if (this.jumpToLine(tab)) cx.notify();
        });
      }
      return;
    }
    // Past MOST_TABS, the oldest tab with nothing unsaved goes.
    if (this.tabs.length >= MOST_TABS) {
      const old = this.tabs.findIndex((x) => !x.dirty);
      if (old >= 0) this.drop(old);
    }
    this.add(req, cx);
  }

  add(req, cx) {
    const picture = isImage(req.path);
    const tab = { id: this.file ? "single" : `${req.seq}`, root: req.root, path: req.path, on: req.on ?? null, text: null, editor: null,
      editing: false, source: !isMarkdown(req.path) && !picture, dirty: false, stale: null, gone: false, error: null, loading: true, closing: false,
      image: picture, picture: null, pictureError: null, wantEdit: Boolean(req.edit), wantLine: sourceLine(req.line) };
    this.tabs.push(tab);
    this.at = this.tabs.length - 1;
    this.load(tab, cx);
  }

  load(tab, cx) {
    cx.spawn(async (cx) => {
      if (tab.image) {
        await this.showPicture(tab);
        // Only an SVG has text worth reading too.
        if (!/\.svg$/i.test(tab.path)) { tab.loading = false; cx.notify(); return; }
      }
      try {
        const text = await readTextFile(abs(tab), { on: tab.on });
        if (text === null) tab.error = "This file is not there (any more)";
        else if (text.includes("\0")) tab.error = "A binary file: no text to show";
        else { tab.text = text; tab.error = null; this.makeEditor(tab, text); }
      } catch {
        tab.error = "Cannot read this file (binary, over 1 MB, or unreadable)";
      }
      if (tab.image && tab.picture) tab.error = null;
      if (this.file && tab.editor && !tab.on) this.readDraft(tab);
      tab.loading = false;
      // Asked to open for editing (the tree's Edit, a new file).
      if (tab.wantEdit && tab.editor && !tab.on) { tab.wantEdit = false; this.edit(tab, true, cx); }
      this.jumpToLine(tab);
      cx.notify();
    });
  }

  jumpToLine(tab) {
    const line = tab.wantLine;
    tab.wantLine = null;
    if (!line || !tab.editor) return false;
    // Use the live editor without recreating it. String indices and editor
    // ranges are both UTF-16. If the file changed, stop at its last line.
    const text = tab.editor.value();
    let start = 0;
    for (let i = 1; i < line; i++) {
      const end = text.indexOf("\n", start);
      if (end < 0) break;
      start = end + 1;
    }
    tab.source = true; // Markdown or SVG must show source at a numbered line.
    tab.editor.set_selected_range({ start, end: start });
    if (this.tabs[this.at] === tab) tab.editor.focus();
    return true;
  }

  readDraft(tab) {
    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT) ?? "null");
      if (typeof draft?.base === "string" && typeof draft.value === "string" && draft.value !== tab.text) tab.draft = draft;
    } catch { /* No readable draft; the file itself still opens. */ }
  }

  restoreDraft(tab, cx) {
    const draft = tab.draft;
    tab.draft = null;
    this.edit(tab, true, cx);
    tab.editor.set_value(draft.value);
    tab.dirty = draft.value !== tab.text;
    if (tab.dirty && draft.base !== tab.text) {
      tab.stale = tab.text;
      tab.text = draft.base; // The draft still belongs to the original disk version.
    }
    cx.notify();
  }

  clearDraft(tab) {
    tab.draft = null;
    try { localStorage.removeItem(DRAFT); } catch { /* best effort */ }
  }

  // The picture's copy under the app's folder; true when it changed.
  async showPicture(tab) {
    try {
      const picture = await cachedImage(abs(tab), tab.on);
      const changed = picture !== tab.picture || tab.pictureError !== null;
      tab.picture = picture;
      tab.pictureError = null;
      return changed;
    } catch (e) {
      const error = firstLine(e?.message ?? e) || "Cannot show this picture";
      const changed = error !== tab.pictureError;
      tab.pictureError = error;
      return changed;
    }
  }

  outside(tab, cx) {
    if (tab.on) return this.flash("Files on another machine open there, not here", "blocked", cx);
    cx.spawn(async (cx) => {
      try { await openOutside(abs(tab)); this.flash(`Opened ${splitPath(tab.path).name} outside`, "done", cx); }
      catch (e) { this.flash(firstLine(e?.message ?? e) || "Cannot open it outside", "blocked", cx); }
      cx.notify();
    });
  }

  makeEditor(tab, value) {
    tab.editor?.release();
    tab.editor = codeEditor(tab.path, value, !tab.editing);
    tab.editor.on("change", (_e, cx) => {
      const dirty = tab.editing && tab.editor.value() !== tab.text;
      if (dirty !== tab.dirty) { tab.dirty = dirty; cx.notify(); }
    });
  }

  flash(text, tone, cx) {
    const note = { text, tone };
    this.note = note;
    cx.timer.after(4000, (cx) => { if (this.note === note) { this.note = null; cx.notify(); } });
  }

  // The tab in front follows the disk: read again every fifteen seconds (thirty
  // on another machine). Unedited, it takes the new text; with your edits, it
  // keeps them and says the file changed. A picture is copied again when its
  // content changed.
  follow(cx) {
    if (this.tabId && focused()?.tab !== this.tabId) return;
    const tab = this.tabs[this.at];
    if (!tab || tab.loading || tab.reading) return;
    if (tab.on && Date.now() - (tab.readAt ?? 0) < 30000) return;
    if (!tab.image && tab.error) return;
    tab.reading = true;
    cx.spawn(async (cx) => {
      if (tab.image && await this.showPicture(tab)) cx.notify();
      if (!tab.editor) { tab.reading = false; tab.readAt = Date.now(); return; }
      const text = await readTextFile(abs(tab), { on: tab.on }).catch(() => undefined);
      tab.reading = false;
      tab.readAt = Date.now();
      if (text !== undefined && takeDisk(tab, text)) cx.notify();
    });
  }

  edit(tab, on, cx) {
    if (!tab?.editor || tab.on) return;
    if (!on && tab.dirty) return this.flash("Save or keep theirs first", "blocked", cx);
    tab.editing = on;
    if (on) tab.source = true;
    this.makeEditor(tab, tab.editor.value());
    if (on) tab.editor.focus();
    cx.notify();
  }

  // Over the text it read, or (yours) over what is there now.
  save(tab, cx, overwrite = false) {
    if (!tab?.editor || tab.on || this.saving || (!tab.dirty && !overwrite)) return;
    if (tab.stale !== null && !overwrite) { this.flash("Choose Keep theirs or Keep mine first", "blocked", cx); cx.notify(); return; }
    this.saving = true;
    cx.notify();
    cx.spawn(async (cx) => {
      if (this.disposed) return;
      const saved = await saveDoc(tab, abs(tab), overwrite);
      this.saving = false;
      // Closing already stored the draft. A late completion no longer owns
      // that recovery record, and a reopened tab may have another draft.
      if (this.disposed || !this.tabs.includes(tab)) return;
      if (saved) {
        if (this.file && !tab.dirty) this.clearDraft(tab);
        this.flash(tab.dirty ? "Saved; newer edits are unsaved" : `Saved ${splitPath(tab.path).name}`, "done", cx);
      } else this.flash("Not saved: the file changed meanwhile", "blocked", cx);
      cx.notify();
    });
  }

  // Copy on select, while reading only: a selection made while editing is often about
  // to be pasted over, and must not take the clipboard with it.
  autoCopy(tab, cx) {
    if (!tab?.editor || !tab.source || tab.editing) return;
    const p = picked(tab.editor), key = p && `${tab.id}:${p.key}`;
    if (key === this.copied) return;
    this.copied = key;
    if (p) this.copyText(p.text, cx);
  }

  copyText(text, cx) {
    if (!text?.trim()) return;
    cx.write_to_clipboard(text);
    const lines = text.replace(/\n$/, "").split("\n").length;
    this.flash(lines > 1 ? `Copied ${lines} lines` : "Copied", "done", cx);
    cx.notify();
  }

  // Theirs: what is on disk now, your edits dropped.
  theirs(tab, cx) {
    keepTheirs(tab);
    cx.notify();
  }

  drop(i) {
    this.tabs[i]?.editor?.release();
    this.tabs.splice(i, 1);
    if (this.at >= this.tabs.length) this.at = Math.max(0, this.tabs.length - 1);
  }

  closeTab(i, cx) {
    const tab = this.tabs[i];
    if (!tab) return;
    if (tab.dirty && !tab.closing) { tab.closing = true; cx.notify(); return; }
    this.drop(i);
    if (!this.tabs.length) return this.closeWindow(cx, true);
    cx.notify();
  }

  closeWindow(cx, sure = false) {
    if (!sure && this.tabs.some((x) => x.dirty) && !this.closingAll) { this.closingAll = true; cx.notify(); return; }
    for (const x of this.tabs) x.editor?.release();
    this.tabs = [];
    this.closed();
    if (this.overlay) closeOverlay(this.overlay);
  }

  // Native tab closes cannot ask the viewer for confirmation. Save any
  // unsaved text as a local draft, without touching the source file.
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (!this.file) return this.closed();
    const tab = this.tabs[0];
    if (!tab?.editor || tab.on) return;
    // Undoing back to the old disk text clears dirty, but a pending write
    // may still put a different snapshot on disk after the tab closes.
    if (tab.dirty || this.saving) {
      try { localStorage.setItem(DRAFT, JSON.stringify({ base: tab.text, value: tab.editor.value() })); }
      catch (e) { console.warn("Could not keep the office file tab's draft:", e); }
    } else if (!tab.draft) this.clearDraft(tab);
  }

  // The panel opens a new window once this one is gone.
  closed() {
    if (this.overlay && shared(CLOSED) !== this.overlay) setShared(CLOSED, this.overlay);
  }

  // The file (and the lines picked in it) as the agent will find it.
  ref(tab, agentCwd) {
    const range = tab.source && tab.editor ? lineRange(tab.editor.value(), tab.editor.selected_range()) : null;
    return fileRef(refFor(tab.root, tab.path, agentCwd), range);
  }

  send(tab, a, cx) {
    if (this.sending) return;
    if (a.status === "blocked") return this.flash("It waits for an answer first", "blocked", cx);
    const term = (terminals() ?? []).find((x) => x?.address === a.address);
    const note = this.sendNote.value().trim();
    const text = `${this.ref(tab, term?.cwd)}${note ? `: ${note}` : ""}`;
    const name = term?.name || a.program?.name || a.address;
    this.sending = true;
    this.sendOpen = false;
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await hc(["send", a.address, "--", text]).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
      if (r.code === 0) { this.sendNote.set_value(""); this.flash(`Sent to ${name}`, "done", cx); }
      else this.flash(firstLine(r.stderr) || firstLine(r.stdout) || `Couldn't reach ${name}`, "blocked", cx);
      this.sending = false;
      cx.notify();
    });
  }

  // Who can be sent a file: the bosses first, then the rest by name.
  targets(tab) {
    const bosses = new Set(Object.values(shared("office.bosses") ?? {}));
    const terms = terminals() ?? [];
    const name = (a) => terms.find((x) => x?.address === a.address)?.name || a.program?.name || a.address;
    const sameMachine = (a) => (tab.on ? a.address.startsWith(`${tab.on}/`) : !a.address.includes("/"));
    return agents().filter(sameMachine).map((a) => ({ a, name: name(a), boss: bosses.has(a.address) }))
      .sort((x, y) => Number(y.boss) - Number(x.boss) || x.name.localeCompare(y.name));
  }

  sendMenu(tab, c) {
    const list = this.targets(tab), glass = panelGlass(this);
    const trigger = button(c, "ofv-send", this.sending ? "Sending…" : "Send to", "Name this file (and the lines you picked) to an agent", () => {}, { on: this.sendOpen })
      .gap(4).child(svg(ICON("chevron-down")).size(11).flex_none().text_color(c.muted));
    const card = v_flex().id("ofv-send-card").relative().w(300).flex_none().bg(glass?.popup ?? c.sheet).border(1).border_color(glass?.rim ?? c.edge).on_mouse_down("left", stop)
      .when(!!glass, el => el.rounded(15).p(4).overflow_hidden().child(glass.topRim(14)))
      .child(h_flex().h(20).px(9).gap(6).items_center().bg(glass ? "#00000000" : c.tab).border_b(1).border_color(glass?.rule ?? c.edge)
        .child(glass ? div().size(5).rounded_full().flex_none().bg("#cbbaff") : div().w(7).h(4).flex_none().bg(LAMP))
        .child(div().min_w(0).truncate().text_size(9.5).font_bold().text_color(c.muted).child(`SEND ${this.ref(tab, null).split("/").pop()}`)))
      .child(div().px(8).py(6).when(!glass, el => el.border_b(1).border_color(c.rule))
        .when(!!glass, el => glass.field(el.my(3), this.sendNote)).child(Input.new(this.sendNote).w_full().text_size(12)))
      .child(v_flex().id("ofv-send-list").max_h(260).when(!!glass, el => el.gap(2)).overflow_y_scrollbar()
        .children(list.map(({ a, name, boss }) => h_flex().id(`ofv-to-${a.address}`).h(28).px(10).gap(8).items_center().flex_none()
          .when(!glass, el => el.border_b(1).border_color(c.rule))
          .when(!!glass, el => glass.shine(el, `ofv-to-${a.address}`))
          .text_size(12).text_color(a.status === "blocked" ? c.dim : c.text)
          .cursor_pointer().hover((s) => s.bg(c.hover))
          .on_click((_e, cx) => this.send(tab, a, cx))
          .child(div().size(6).flex_none().when(!!glass, el => el.rounded_full()).bg(theme()[a.status] ?? c.dim))
          .child(div().flex_1().min_w(0).truncate().child(name))
          .when(boss, (el) => el.child(div().flex_none().px(glass ? 6 : 4).when(!!glass, e => e.py(1).rounded(7)).text_size(9.5).font_bold().bg(LAMP).text_color("#2a1d10").child("BOSS")))
          .child(div().flex_none().text_size(10.5).text_color(c.dim).child(a.status === "blocked" ? "needs you" : a.program?.name ?? ""))))
        .when(list.length === 0, (el) => el.child(div().p(10).text_size(11.5).text_color(c.dim).child("No agent running here"))));
    return Popover.new("ofv-send-pop").anchor("top_right").open(this.sendOpen)
      .on_open_change((on, cx) => { this.sendOpen = on; cx.notify(); })
      .trigger(trigger).content(card);
  }

  render(cx) {
    if (this.file) this.tabId ??= claimFileTab(this.file);
    else this.take(cx);
    const t = theme();
    const g = this.glass = panelGlass(this);
    const base = ink();
    const c = g ? { ...base, glass: g, sheet: g.popup, tab: g.bar, edge: g.edge, rule: g.rule,
      hover: g.hover, pick: g.selected, tag: g.input } : base;
    const tab = this.tabs[this.at] ?? null;
    const md = tab && isMarkdown(tab.path);
    const remote = Boolean(tab?.on);
    const tabsBar = this.file ? null : h_flex().id("ofv-tabs").h(30).flex_none().pl(4).gap(2).items_end()
      .bg(c.tab).border_b(1).border_color(c.edge).when(!!g, el => el.rounded_t(16).overflow_hidden())
      .children(this.tabs.map((x, i) => {
        const on = i === this.at;
        const { name } = splitPath(x.path);
        return h_flex().id(`ofv-tab-${x.id}`).relative().h(26).max_w(200).pl(9).pr(4).gap(5).flex_none().items_center()
          .when(!!g, el => el.rounded_t(10).bg(on ? g.selected : "#00000000").border_t(1).border_l(1).border_r(1).border_color(on ? g.edge : "#00000000"))
          .when(!g, el => el.bg(on ? c.sheet : "#00000000").border_t(1).border_l(1).border_r(1).border_color(on ? c.edge : "#00000000"))
          .text_size(11.5).text_color(on ? c.text : c.muted).cursor_pointer().hover((s) => s.text_color(c.text))
          .tooltip(abs(x)).on_mouse_down("left", stop)
          .on_click((_e, cx) => { this.at = i; this.sendOpen = false; cx.notify(); })
          .when(on && !g, (el) => el.child(div().absolute().top(0).left(0).right(0).h(2).bg(LAMP)))
          .child(div().min_w(0).truncate().child(x.closing ? "Unsaved: close?" : name))
          .when(x.dirty && !x.closing, (el) => el.child(div().size(6).flex_none().when(!!g, e => e.rounded_full()).bg(LAMP)))
          .child(div().id(`ofv-x-${x.id}`).size(16).flex().flex_none().items_center().justify_center().hover((s) => s.bg(c.hover))
            .rounded(5).role("button").accessibility_label(x.closing ? `Discard edits and close ${name}` : `Close ${name}`)
            .tooltip(x.closing ? "Close it, dropping your edits" : "Close").on_mouse_down("left", stop)
            .on_click((_e, cx) => { cx.stop_propagation(); this.closeTab(i, cx); })
            .child(svg(ICON("x")).size(11).text_color(x.closing ? c.red : c.dim)));
      }))
      .child(div().flex_1().h_full())
      .when(this.closingAll, (el) => el.child(div().flex_none().pr(6).pb(6).text_size(11).text_color(c.red).child("Unsaved edits:")))
      .child(div().id("ofv-close").size(26).flex().flex_none().items_center().justify_center().mb(2).mr(2).hover((s) => s.bg(c.hover))
        .rounded(6).role("button").accessibility_label(this.closingAll ? "Discard unsaved edits and close window" : "Close window")
        .tooltip(this.closingAll ? "Close anyway, dropping unsaved edits" : "Close the window").on_mouse_down("left", stop)
        .on_click((_e, cx) => this.closeWindow(cx, this.closingAll))
        .child(svg(ICON("x")).size(13).text_color(this.closingAll ? c.red : c.muted)));
    if (!tab) return v_flex().id("ofv").size_full().bg(c.sheet).border(1).border_color(c.edge)
      .when(!!g && !this.file, el => el.rounded(16).overflow_hidden()).child(tabsBar)
      .child(div().p(14).text_size(12).text_color(c.dim).child("Open a file from the Files panel"));
    const { name, dir } = splitPath(tab.path);
    const detail = this.note?.text ?? (remote ? `${tab.on} · Read-only` : dir || tab.root);
    const title = h_flex().gap(6).items_center().tooltip(abs(tab))
      .child(svg(ICON(tab.editing ? "square-pen" : "file-text")).size(14).flex_none().text_color(LAMP))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().truncate().text_size(12).font_semibold().text_color(c.text).child(name))
        .child(div().truncate().text_size(11).text_color(this.note ? t[this.note.tone] ?? c.muted : c.dim).tooltip(detail).child(detail)))
      .when(tab.dirty, (el) => el.child(div().size(6).flex_none().rounded(3).bg(LAMP).tooltip("Unsaved edits")));
    const tools = actions()
      .when(md && !tab.editing && Boolean(tab.editor), (el) => el.child(button(c, "ofv-md", tab.source ? "Preview" : "Source",
        tab.source ? "Show it formatted" : "Show its Markdown source", (cx) => { tab.source = !tab.source; cx.notify(); })))
      .when(tab.image && !tab.editing && Boolean(tab.editor), (el) => el.child(button(c, "ofv-pic", tab.source ? "Picture" : "Source",
        tab.source ? "Show the picture" : "Show its SVG source", (cx) => { tab.source = !tab.source; cx.notify(); })))
      .when(Boolean(tab.editor) && !tab.editing && !tab.draft, (el) => el.child(button(c, "ofv-edit", "",
        remote ? "Edit unavailable: remote file is read-only" : "Edit this file (Ctrl+S saves)", (cx) => this.edit(tab, true, cx),
        { icon: ICON("square-pen"), enabled: !remote })))
      .when(tab.editing, (el) => el
        .child(button(c, "ofv-save", this.saving ? "Saving…" : "Save", "Save (Ctrl+S)", (cx) => this.save(tab, cx), { on: tab.dirty, enabled: tab.dirty && !this.saving }))
        .child(button(c, "ofv-done", "Done", tab.dirty ? "Save or drop your edits first" : "Back to reading", (cx) => this.edit(tab, false, cx), { enabled: !tab.dirty })))
      .when(Boolean(tab.editor) || tab.image, (el) => el.child(this.sendMenu(tab, c)))
      .child(button(c, "ofv-out", "", remote ? "Open externally unavailable for remote files"
        : opensOutside(tab.path) ? "Open in the browser" : "Open in the default app",
        (cx) => this.outside(tab, cx), { symbol: "↗", enabled: !remote }))
      .child(button(c, "ofv-copy", "", "Copy full path (with the lines you picked)", (cx) => {
        cx.write_to_clipboard(this.ref(tab, null));
        this.flash("Path copied", "done", cx);
      }, { icon: ICON("changes/icons/copy") }));
    const banner = tab.draft
      ? notice(c, "ofv-draft", "Unsaved draft from last time", withTone(t.blocked), actions()
        .child(button(c, "ofv-restore", "Restore draft", "Keep editing the draft", (cx) => this.restoreDraft(tab, cx)))
        .child(button(c, "ofv-forget", "Discard draft", "Keep the file as it is on disk", (cx) => { this.clearDraft(tab); cx.notify(); }, { tone: c.red })))
        .on_mouse_down("left", stop)
      : tab.stale !== null
      ? notice(c, "ofv-stale", "File changed on disk", withTone(t.blocked), actions()
        .child(button(c, "ofv-theirs", "Keep theirs", "Drop your edits and show the file as it is now", (cx) => this.theirs(tab, cx)))
        .child(button(c, "ofv-mine", "Keep mine", "Save your text over theirs", (cx) => this.save(tab, cx, true), { tone: c.red })))
        .on_mouse_down("left", stop)
      : tab.gone ? h_flex().min_h(28).flex_none().px(10).items_center().border_b(1).border_color(c.edge).text_size(11.5).text_color(c.dim)
        .child(tab.dirty ? "The file was removed: Save puts it back" : "The file was removed")
      : null;
    const picture = tab.image && !tab.source;
    const body = picture ? (tab.picture
        ? div().id("ofv-picture").size_full().p(14).flex().items_center().justify_center().bg(c.tag).child(image(tab.picture).size_full())
        : div().p(14).text_size(12).text_color(c.dim).child(tab.pictureError ?? "Loading…"))
      : tab.error ? div().p(14).text_size(12).text_color(c.dim).child(tab.error)
      : tab.loading || !tab.editor ? div().p(14).text_size(12).text_color(c.dim).child("Loading…")
      : md && !tab.source ? div().id("ofv-md-view").size_full().px(18).py(10).child(TextView.markdown(`ofv-md-${tab.id}`, tab.text ?? "").scrollable(true).selectable(true).size_full()
        .on_selection_change((sel, cx) => { if (sel?.text) this.copyText(sel.text, cx); }))
      : Editor.new(tab.editor).size_full();
    return v_flex().id("ofv").relative().size_full().min_h(0).bg(c.sheet).text_color(c.text).border(1).border_color(c.edge)
      .when(!!g && !this.file, el => el.rounded(16).overflow_hidden().border_color(g.rim).child(g.topRim(16)))
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        const mod = e.modifiers.control || e.modifiers.platform;
        if (mod && e.key === "s") { this.save(tab, cx); cx.stop_propagation(); }
        else if (!this.file && mod && e.key === "w") { this.closeTab(this.at, cx); cx.stop_propagation(); }
        else if (e.key === "escape" && this.sendOpen) { this.sendOpen = false; cx.notify(); }
      })
      .when(Boolean(tabsBar), (el) => el.child(tabsBar))
      .child(detailCard(c, "ofv-tools", title, tools).on_mouse_down("left", stop))
      .when(Boolean(banner), (el) => el.child(banner))
      .child(div().id("ofv-body").flex_1().min_h(0).overflow_hidden().on_mouse_down("left", stop)
        // After the editor has taken the release, so the selection is settled.
        .on_window_mouse_up("left", (_e, cx) => cx.timer.after(0, (cx) => this.autoCopy(this.tabs[this.at], cx)))
        .child(body));
  }
}

// A theme colour, faint, for a banner.
function withTone(color) {
  return typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? `${color}33` : color;
}
