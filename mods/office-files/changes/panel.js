// Git panel: Changes, Review and History (under Files when hosted); a
// toolbar with View Diff, the tree/flat and one/two-column switches, and
// Stage All; the files grouped Conflicts, Tracked, Untracked, as a folder tree
// or a flat list, each with a staging checkbox, then the stashes; and at the
// bottom the branch with its remote button, the commit message, the Commit
// button and the last commit. Whatever you pick opens in the main area, in
// one diff tab per space (diff.js).
// Menus are popups of this same mod (menu.js); what's picked comes back
// through the shared "office-files.pick" and runs here.
//
// Started as `herdr-app do mod.clone '{"name":"changes"}'` of Herdr's shipped
// Changes panel (Apache-2.0): location(), the folder watch and the context-keyed
// refresh are still its. Listens to herdr-git-graph's "git-graph.changed" so
// both panels refresh after either acts.
//
// Office (office-files): forked from Git Changes 0.1.11
// (https://github.com/aBER0724/herdr-git-changes, MIT). Added: the Files tab
// (office-files' tree, drawn by the host), Open and Open ↗ on a file, and a
// commit message written by a one-shot agent from the diff.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea } from "gpui-base";
import * as host from "herdr";
import { spaces, panes, focused, exec, watchFolder, theme, settings, notify, shared, setShared, openOverlay, run, props, knownAgents } from "herdr";
import { MESSAGE, MESSAGE_PROMPT, cleanMessage, opensOutside, writersOf, writerArgs } from "../lib.js";
import { openOutside } from "../preview.js";
import { LAMP, alpha, palette } from "./office.js";
import { panelGlass } from "../glass.js";
import * as G from "./git.js";
import { icon, menuHeight, writerIcon } from "./menu.js";
import { canEdit, showInTab, shownIn, shownSource, getLayout, setLayout } from "./diff.js";
import { fileTabSource } from "../file-tab.js";
import { History } from "./history.js";
import { ReviewView } from "./review-ui.js";

// The focused terminal's folder, or `props.folder` when opened as a pane on one repository.
function location() {
  const fixed = props()?.folder;
  if (fixed) return { cwd: fixed, on: props()?.on ?? null };
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  // File and diff tabs are mod panes with no folder: use their repository.
  if (pane?.mod === "office-files") {
    const shown = fileTabSource(f.tab) ?? shownSource(space?.id);
    if (shown) return { cwd: shown.root, on: shown.on ?? null };
  }
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}
function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}
const itemKey = (it) => (it ? `${it.area}:${it.hash ?? it.ref ?? it.path ?? ""}` : "");
const ROW = 26;
const DRAFT_LIMIT = 24;
const draftKey = (on, root, branch) => JSON.stringify([on ?? null, root, branch.detached ? null : branch.head,
  branch.detached ? branch.oid : null]);
const sameBranch = (a, b) => Boolean(a && b && a.head === b.head && a.detached === b.detached);
async function readTrackedStatus(root, on) {
  const r = await exec("git", [...G.READ, ...G.STATUS, "--untracked-files=no"], { cwd: root, on });
  if (r.code !== 0) throw new Error(G.gitError(r));
  return G.parseStatus(r.stdout);
}
const card = (el, t) => el.rounded(t.glass ? 13 : 8).bg(t.background).border_1().border_color(t.border).overflow_hidden();
const stageState = (list) => list.every((e) => e.staged === "all") ? "all" : list.some((e) => e.staged !== "none") ? "some" : "none";
const plain = (it) => JSON.parse(JSON.stringify(it));
const mono = () => settings().font_family ?? "JetBrains Mono";
// The lamp-amber edge on the left of the picked row, as on the office's menus.
const pickedEdge = () => div().absolute().left(0).top(0).bottom(0).w(2).bg(LAMP);
const notGit = r => /not a git repository/i.test(r?.stderr ?? "");
const firstLine = (s) => String(s ?? "").split("\n").find((l) => l.trim()) ?? "";

export class Panel {
  // `files`: the host's Files tab, with render, show, open and openInTab callbacks,
  // and an optional `search` (render and show) for Search within Files.
  init(cx, files = null) {
    this.files = files;
    this.writers = new Map(); // machine ("" here) -> [{ key, name, argv }], or "loading"
    this.pendingWrites = new Map(); // draft target -> writer used for this request
    this.uid = `gc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    this.entries = []; this.stashes = []; this.remotes = []; this.last = null;
    this.panelWidth = 400;
    this.branch = null;
    this.listMode = localStorage.getItem("list") === "flat" ? "flat" : "tree";
    this.folded = new Set(JSON.parse(localStorage.getItem("folded") ?? "[]"));
    this.tab = props()?.tab ?? localStorage.getItem("tab") ?? "changes";
    if (this.tab === "files" && !files) this.tab = "changes";
    if (this.tab === "search" && !files?.search) this.tab = "changes";
    this.collapsed = JSON.parse(localStorage.getItem("collapsed") ?? "{}");
    this.signoff = localStorage.getItem("signoff") === "1";
    this.message = ""; this.menuActions = {}; this.menuSerial = 0;
    this.commitDrafts = new Map(); this.draftTarget = null;
    this.editSerial = 0; this.messageRevision = 0;
    this.pickSeen = shared("office-files.pick")?.at; this.seenChange = shared("git-graph.changed");
    this.filesTabSeen = 0;
    this.handle = cx.focus_handle();
    this.editor = TextareaState.new({ placeholder: "" });
    this.editor.set_auto_grow(3, 10);
    this.editor.on("change", (_e, cx) => {
      const had = Boolean(this.message.trim());
      const value = this.editor.value();
      if (value !== this.message) { this.message = value; this.messageRevision = ++this.editSerial; }
      if (had !== Boolean(this.message.trim())) cx.notify();
    });
    this.editor.on("submit", (e, cx) => { if (e.secondary && this.showsCommit()) this.commit(cx, false); });
    this.editor.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.editor.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    this.review = new ReviewView();
    if (host.checking?.()) return;
    this.refresh(cx);
    cx.timer.every(30000, (cx) => {
      // Hidden in the sidebar, the badge is one git status read; a minute is enough.
      if (this.screen() === "badge") {
        const now = Date.now();
        if (now - (this.badgeAt ?? 0) < 60000) return;
        this.badgeAt = now;
      }
      this.refresh(cx);
    });
  }

  // --- reading ----------------------------------------------------------------

  // History follows the Files pin. Keep Changes (including AI and commit
  // actions) and standalone History on the focused terminal as before.
  location() {
    return this.tab === "history" && this.files?.historyLocation ? this.files.historyLocation() : location();
  }
  contextKey(place = this.location()) { return JSON.stringify(place); }

  // Standalone/custom instances cannot infer their visibility from the Office sidebar.
  screen() {
    const w = host.window?.();
    if (w?.active === false || w?.visible === false) return "inactive";
    if (props()?.officeSidebar) {
      const panel = findNode(host.layout?.(), "panel"), body = findNode(panel, "panel-body");
      if (body && (panel.hidden || (body.active && body.active !== "files"))) return "badge";
    }
    return this.tab;
  }

  watch(root, cx) {
    if (this.on || this.watched === root) return;
    this.watchHandle?.cancel?.();
    this.watchHandle = null;
    this.watched = root;
    cx.spawn(async (cx) => {
      try {
        while (this.watched === root) {
          const w = watchFolder(root);
          this.watchHandle = w;
          const changed = await w;
          if (this.watchHandle === w) this.watchHandle = null;
          if (Array.isArray(changed) && changed.length === 0) break;
          // Hidden tabs already get a focused badge on the timer. A burst
          // of agent writes in the watched checkout must not start more polls.
          const screen = this.screen();
          if (this.watched === root && screen !== "badge" && screen !== "inactive") this.refresh(cx);
        }
      } catch { if (this.watched === root) this.watched = null; }
    });
  }

  reset() {
    this.watchHandle?.cancel?.();
    this.watchHandle = null;
    this.watched = null;
    this.menuActions = {}; this.armed = null;
    this.root = null; this.branch = null; this.entries = []; this.stashes = []; this.last = null;
    // A late log read must not populate the graph of the next repository.
    this.history = new History();
    this.limited = false; this.fullStatus = null;
  }

  publishDirtyCount(spaceId, count) {
    if (!spaceId) return;
    const activeId = spaces().find((s) => s.active)?.id ?? null;
    if (activeId !== spaceId) return;
    const next = Math.max(0, Number(count) || 0);
    const prev = shared("office.dirtyCount");
    if (prev && prev.spaceId === spaceId && prev.count === next) return;
    setShared("office.dirtyCount", { spaceId, count: next });
  }

  // Pinned History and a collapsed sidebar still report the *focused* checkout.
  // Porcelain reports paths for the whole worktree even from a subdirectory.
  refreshBadge(place, spaceId, key, cx) {
    if (this.badgeRequest?.key === key) return;
    const request = this.badgeRequest = { key };
    cx.spawn(async () => {
      try {
        const r = place.cwd && await exec("git", [...G.READ, ...G.STATUS], { cwd: place.cwd, on: place.on });
        if (this.badgeRequest !== request || this.contextKey(location()) !== this.contextKey(place)) return;
        if (r?.code === 0) this.publishDirtyCount(spaceId, G.parseStatus(r.stdout).entries.length);
        else if (!place.cwd || notGit(r)) this.publishDirtyCount(spaceId, 0);
        // Failed remote/helper calls are not evidence that the checkout is clean.
      } catch { /* a transient host error isn't a clean status */ }
      finally { if (this.badgeRequest === request) this.badgeRequest = null; }
    });
  }

  refresh(cx) {
    const screen = this.lastScreen = this.screen();
    if (screen === "inactive") { this.badgeRequest = null; return; }
    const place = this.location(), { cwd, on } = place, context = this.contextKey(place);
    const spaceId = spaces().find((s) => s.active)?.id ?? null;
    const focus = location(), scope = JSON.stringify([spaceId, focus]);
    if (scope !== this.focusScope) {
      // The outer badge is keyed by Space, not checkout. Never leave the
      // old checkout's count on a newly focused pane while its Git is offline.
      if (this.focusScope && shared("office.dirtyCount")?.spaceId === spaceId) setShared("office.dirtyCount", null);
      this.focusScope = scope;
    }
    const ownBadge = screen !== "badge" && context === this.contextKey(focus);
    if (!ownBadge) this.refreshBadge(focus, spaceId, scope, cx);
    else this.badgeRequest = null;
    if (screen === "badge") return;
    if (context !== this.context) {
      this.context = context; this.contextVersion = (this.contextVersion ?? 0) + 1;
      this.switchDraft(null);
      if (this.message) this.setMessage("");
      this.reset();
      this.error = null; this.note = null; this.watched = null;
    }
    if (this.loading || this.busy) { this.again = true; return; }
    if (!cwd) { if (ownBadge) this.publishDirtyCount(spaceId, 0); return; }
    this.loading = true; this.again = false;
    const version = this.contextVersion;
    const current = () => this.contextVersion === version && this.contextKey() === context && this.screen() === screen;
    const publish = count => { if (ownBadge && this.contextKey(location()) === context) this.publishDirtyCount(spaceId, count); };
    cx.spawn(async (cx) => {
      try {
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on });
        if (!current()) return;
        if (top.code !== 0) {
          this.switchDraft(null); this.reset(); this.error = notGit(top) ? "Not a git repository" : G.gitError(top);
          if (notGit(top)) publish(0);
          return;
        }
        const root = top.stdout.trim(), git = (args) => exec("git", [...G.READ, ...args], { cwd: root, on });
        const status = await git(G.STATUS);
        if (status.code !== 0) throw new Error(G.gitError(status));
        const s = G.parseStatus(status.stdout), hasHead = Boolean(s.branch.oid);
        if (!current()) return;
        const commit = this.showsCommit(), history = screen === "history";
        // Review/Files/Search need identity and count, not the Changes cards.
        // History also has a stash menu on its uncommitted row.
        const [stats, stash, remote, last] = await Promise.all([
          !commit || !s.entries.length ? [] : hasHead ? git(["diff", "HEAD", ...G.NUMSTAT]).then((r) => [r]) : Promise.all([git(["diff", "--cached", ...G.NUMSTAT]), git(["diff", ...G.NUMSTAT])]),
          commit || (history && s.entries.length) ? git(G.STASHES) : null, commit ? git(["remote"]) : null,
          commit && hasHead ? git(G.historyArgs({ all: false, limit: 1 })) : null]);
        if (!current()) return;
        // The graph is read only while it shows; switching to it reads it.
        if (history) await this.history.read(git, { changes: s.entries.length, head: s.branch.oid, upstream: s.branch.upstream });
        if (!current()) return;
        const numstat = G.parseNumstat(...stats.filter((r) => r.code === 0).map((r) => r.stdout));
        this.entries = s.entries.slice(0, G.LIMIT).map((e) => ({ ...e, area: "file", add: 0, del: 0, ...(numstat[e.path] ?? {}) }));
        this.limited = s.entries.length > G.LIMIT;
        // Commit scope and the stage-all control must agree with the whole index, not the visible slice.
        this.fullStatus = this.limited ? {
          mode: G.commitMode(s.entries),
          staged: s.entries.filter((e) => e.staged !== "none").length,
          allStaged: s.entries.every((e) => e.staged === "all"),
        } : null;
        this.switchDraft(draftKey(on, root, s.branch));
        if (this.amend && this.branch?.oid !== s.branch.oid) {
          this.amend = false;
          this.note = "HEAD changed. Amend was turned off; your draft was kept.";
        }
        this.root = root; this.on = on; this.branch = s.branch; this.hasHead = hasHead;
        if (this.tab === "review" && !on) this.review.bind(this.draftTarget, cx);
        this.stashes = stash?.code === 0 ? G.parseStashes(stash.stdout).map((x) => ({ ...x, area: "stash" })) : [];
        this.remotes = remote?.code === 0 ? remote.stdout.split("\n").filter(Boolean) : [];
        this.last = last?.code === 0 ? G.parseLog(last.stdout).map((c) => ({ ...c, area: "commit" }))[0] ?? null : history ? this.history.find(s.branch.oid) ?? null : null;
        this.error = null;
        publish(s.entries.length);
        this.watch(root, cx);
      } catch (e) { if (current()) this.error = String(e?.message ?? e); }
      finally {
        this.loading = false; cx.notify();
        if (this.again) this.refresh(cx);
      }
    });
  }

  // What the space's diff tab shows now, when it's this repository.
  shown() { return this.root ? shownIn(spaces().find((sp) => sp.active)?.id, this.root) : null; }
  // Read once per render: shared() and spaces() are host calls, and one per row
  // interrupted the render on changes lists of a few hundred files.
  isShown(item) { return itemKey(this.shownNow) === itemKey(item); }

  // Show it in the main area: one diff tab per space, reused and renamed.
  pick(item, cx, { edit = false } = {}) {
    const space = spaces().find((sp) => sp.active);
    if (!space || !this.root) return;
    this.note = null;
    showInTab(space.id, item, { root: this.root, on: this.on ?? null }, { edit });
    cx.notify();
  }

  setTab(tab, cx) {
    if (this.tab === tab) return;
    this.menuActions = {}; this.armed = null;
    this.tab = tab;
    if (tab !== "review") localStorage.setItem("tab", tab);
    if (tab === "files") this.files?.show(cx);
    if (tab === "search") this.files?.search?.show(cx);
    this.refresh(cx); cx.notify();
  }

  // --- acting -----------------------------------------------------------------

  // Runs git commands in order, stopping at the first failure. `what` names the
  // work for the busy label and errors; remote work always toasts.
  act(cx, what, cmds, { done, remote, after, completed, beforeStep } = {}) {
    if (!this.root || this.busy || this.context !== this.contextKey()) return;
    const root = this.root, on = this.on, context = this.context, version = this.contextVersion;
    this.busy = what; this.note = null; this.armed = null;
    cx.spawn(async (cx) => {
      try {
        for (const [step, args] of cmds.entries()) {
          if (beforeStep) await beforeStep({ step, root, on });
          const r = await exec("git", args, { cwd: root, on });
          if (r.code !== 0) throw new Error(G.gitError(r));
        }
        if (this.contextVersion === version && this.contextKey() === context) after?.();
        completed?.();
        if (done) notify({ title: done, level: "success", timeout: 3000 });
      } catch (e) {
        const message = String(e?.message ?? e);
        if (this.contextVersion === version && this.contextKey() === context) this.note = `${what} failed: ${message}`;
        if (remote) notify({ title: `${what} failed`, body: message, level: "error" });
      } finally {
        this.busy = null;
        setShared("git-graph.changed", Date.now());
        this.refresh(cx); cx.notify();
      }
    });
    cx.notify();
  }

  fail(cx, message) { this.note = message; cx.notify(); }

  // Never probe the host in refresh/render. Resume the first click only if
  // the user is still looking at the same draft when discovery completes.
  loadWriters(cx, resume) {
    const machine = this.on ?? "", draft = this.captureDraft(), version = this.contextVersion;
    if (this.writers.get(machine) === "loading") return;
    this.writers.set(machine, "loading"); cx.notify();
    cx.spawn(async (cx) => {
      const list = writersOf(await knownAgents(machine ? { on: machine } : undefined).catch(() => []));
      this.writers.set(machine, list);
      if (this.contextVersion === version && this.context === this.contextKey() && this.sameDraft(draft, this.captureDraft())) resume(cx);
      if (!list.length) this.writers.delete(machine);
      cx.notify();
    });
  }

  writer() {
    const list = this.writers.get(this.on ?? "");
    if (!Array.isArray(list) || !list.length) return null;
    const key = localStorage.getItem("writer")?.split(":")[0];
    return list.find(w => w.key === key) ?? list.find(w => w.key === "claude" || w.key === "gemini") ?? list[0];
  }

  get writing() { return this.pendingWrites.get(this.draftTarget); }

  // An agent reads the staged diff (all tracked changes when nothing is staged)
  // and the last subjects, and its answer goes into the message box.
  writeMessage(cx) {
    if (this.writing || this.busy || !this.root || !this.draftTarget || this.context !== this.contextKey()) return;
    if (!Array.isArray(this.writers.get(this.on ?? ""))) return this.loadWriters(cx, cx => this.writeMessage(cx));
    const w = this.writer(), mode = this.mode();
    if (!w) return this.fail(cx, "No agent here can write it: install Claude Code, Gemini CLI, Codex, Pi or OpenCode");
    if (mode !== "staged" && mode !== "tracked") return this.fail(cx, mode === "conflict" ? "Resolve the conflicts first" : "Nothing to describe yet");
    const root = this.root, on = this.on, draft = this.captureDraft();
    this.pendingWrites.set(draft.target, w); this.note = null;
    cx.spawn(async (cx) => {
      try {
        const argv = await writerArgs(w, (cmd, args) => exec(cmd, args, { cwd: root, on, timeout: 3000 }));
        const r = await exec("sh", ["-c", MESSAGE, "office-files", MESSAGE_PROMPT, mode === "staged" ? "--cached" : "HEAD", ...argv], { cwd: root, on, timeout: 180000 });
        const text = cleanMessage(r.stdout);
        if (r.code !== 0 || !text) throw new Error(firstLine(r.stderr) || firstLine(r.stdout) || `${w.name} wrote nothing`);
        if (this.draftTarget !== draft.target) {
          if (this.sameDraft(draft, this.commitDrafts.get(draft.target))) {
            this.commitDrafts.set(draft.target, { ...draft, text, revision: ++this.editSerial });
          }
        } else if (this.sameDraft(draft, this.captureDraft())) {
          this.setMessage(text);
        } else {
          this.note = "The draft changed while the agent was writing. Your edits were kept.";
        }
      } catch (e) {
        if (this.draftTarget === draft.target) this.note = `${w.name} couldn't write it: ${String(e?.message ?? e)}`;
      } finally { this.pendingWrites.delete(draft.target); cx.notify(); }
    });
    cx.notify();
  }

  writerMenu(cx) {
    const list = this.writers.get(this.on ?? "");
    if (!Array.isArray(list)) return this.loadWriters(cx, cx => this.writerMenu(cx));
    const current = this.writer();
    this.menu([
      ...list.map(w => ({ label: w.name, agent: w.agent, check: w.key === current?.key,
        run: () => localStorage.setItem("writer", w.key) })),
      !list.length && { label: "No supported writer installed here", disabled: true, icon: "x" },
    ], cx, 240, "WRITE THE MESSAGE WITH");
  }

  // The file in the office's file window, or outside (browser, app) on this machine.
  openFile(e) { this.files?.open(this.root, e.path, this.on ?? null); }
  openOutside(e, cx) {
    const abs = `${this.root}/${e.path}`;
    cx.spawn(async (cx) => {
      try { await openOutside(abs); } catch (err) { this.note = String(err?.message ?? err); }
      cx.notify();
    });
  }
  setMessage(text, revision = ++this.editSerial) {
    this.message = text; this.messageRevision = revision;
    this.editor.set_value(text);
  }

  captureDraft() { return { target: this.draftTarget, text: this.message, revision: this.messageRevision }; }
  sameDraft(a, b) { return Boolean(b) && a.target === b.target && a.text === b.text && a.revision === b.revision; }

  // Keep only a small working set, per machine, Git worktree and branch.
  // The draft is never persisted to disk or copied to another checkout.
  switchDraft(target) {
    if (target === this.draftTarget) return;
    const leaving = this.captureDraft();
    if (leaving.target) {
      this.commitDrafts.delete(leaving.target);
      // An empty draft still owns its pending result and revision.
      if (leaving.text || this.writing) this.commitDrafts.set(leaving.target, leaving);
      if (this.commitDrafts.size > DRAFT_LIMIT) this.commitDrafts.delete(this.commitDrafts.keys().next().value);
    }
    this.draftTarget = target;
    this.amend = false;
    // Don't replace edits entered after this location was selected but before
    // Git resolved its worktree. A location change clears an unbound editor.
    if (target && !leaving.target && leaving.text) return;
    const stored = this.commitDrafts.get(target);
    this.setMessage(stored?.text ?? "", stored?.revision);
  }

  clearMessage() { this.setMessage(""); this.amend = false; }

  finishCommitDraft(draft) {
    if (this.sameDraft(draft, this.commitDrafts.get(draft.target))) this.commitDrafts.delete(draft.target);
    if (this.sameDraft(draft, this.captureDraft())) this.clearMessage();
    else if (this.draftTarget === draft.target) this.amend = false;
  }

  mode() { return this.fullStatus?.mode ?? G.commitMode(this.entries); }
  stagedCount() { return this.fullStatus?.staged ?? this.entries.filter((e) => e.staged !== "none").length; }
  suggestion() { return G.suggestMessage(this.entries); }

  commit(cx, push) {
    if (this.busy || this.loading) return;
    const message = this.message.trim() || (this.amend ? "" : this.suggestion());
    const mode = this.mode(), branch = this.branch;
    const c = G.commitArgs({ message, amend: this.amend, signoff: this.signoff, mode });
    if (c.error) return this.fail(cx, c.error);
    let cmds = c.cmds;
    if (push) {
      // An amended commit that was already pushed needs a lease to replace it.
      const p = G.pushArgs(this.branch ?? {}, this.remotes, { force: this.amend && Boolean(this.branch?.upstream) && this.branch.ahead === 0 });
      if (p.error) return this.fail(cx, p.error);
      cmds = [...cmds, ...p.cmds];
    }
    const label = this.amend ? "Amend" : "Commit", draft = this.captureDraft();
    this.act(cx, push ? `${label} & push` : label, cmds, {
      remote: push, done: push ? `Committed and pushed ${branch.head}` : null,
      beforeStep: async ({ step, root, on }) => {
        // Refresh isn't synchronous with terminal activity. Refuse stale
        // branch or staging scope without changing the draft or Git commands.
        const live = await readTrackedStatus(root, on), b = live.branch;
        const moved = !sameBranch(b, branch) || (push && b.upstream !== branch.upstream);
        if (step > 0) {
          if (moved) throw new Error("Commit created, but the branch or upstream changed. Nothing was pushed.");
        } else if (moved || b.oid !== branch.oid || G.commitMode(live.entries) !== mode) {
          throw new Error("The branch, HEAD or staged changes changed. Review Changes and try again; your draft was kept.");
        }
      },
      completed: () => this.finishCommitDraft(draft),
    });
  }

  remote(cx, type, opts = {}) {
    const b = this.branch ?? {};
    if (type === "fetch") return this.act(cx, "Fetch", G.fetchArgs(), { remote: true, done: "Fetched" });
    if (type === "pull") {
      const p = G.pullArgs(b, opts);
      if (p.error) return this.fail(cx, p.error);
      return this.act(cx, "Pull", p.cmds, { remote: true, done: `Pulled ${b.upstream}` });
    }
    const p = G.pushArgs(b, this.remotes, opts);
    if (p.error) return this.fail(cx, p.error);
    this.act(cx, opts.force ? "Force push" : "Push", p.cmds, { remote: true, done: `Pushed ${b.head}${p.remote ? ` to ${p.remote}` : ""}` });
  }

  stash(cx, staged) {
    if (staged ? !this.stagedCount() : !this.entries.length) return this.fail(cx, staged ? "Nothing staged to stash" : "Nothing to stash");
    const draft = this.captureDraft();
    this.act(cx, "Stash", G.stashPushArgs(draft.text, { staged }), { completed: () => this.finishCommitDraft(draft) });
  }

  actOnStash(cx, op, stash) {
    const ref = G.stashReflogRef(stash?.ref), hash = stash?.hash, branch = this.branch;
    if (!ref || !hash) return this.fail(cx, "Refresh Changes and pick the stash again.");
    const apply = G.stashArgs("apply", hash), drop = G.stashArgs("drop", ref);
    const cmds = op === "pop" ? [...apply, ...drop] : op === "apply" ? apply : drop;
    this.act(cx, `${op[0].toUpperCase()}${op.slice(1)} stash`, cmds, {
      // A reflog index can move while the menu is open or during the apply
      // phase of Pop. Apply by object ID; recheck right before dropping.
      beforeStep: async ({ step, root, on }) => {
        if (step === 0 && op !== "drop") {
          const live = (await readTrackedStatus(root, on)).branch;
          if (!sameBranch(live, branch) || live.oid !== branch.oid) throw new Error("HEAD changed. Review the branch and pick the stash again.");
        }
        const r = await exec("git", [...G.READ, "rev-parse", "--verify", "--quiet", ref], { cwd: root, on });
        if (r.code === 0 && r.stdout.trim() === hash) return;
        throw new Error(step > 0
          ? "Changes applied, but the stash list moved. No stash was dropped; review the updated list."
          : "The stash list moved. Review the updated list and pick the stash again.");
      },
    });
  }

  uncommitItem(c, label = "Uncommit") {
    const branch = this.branch?.head, version = this.contextVersion;
    return { label, icon: "undo", hint: c?.short, danger: true, disabled: !c,
      run: (cx) => this.uncommit(cx, c, branch, version) };
  }

  uncommit(cx, c, branch, version) {
    const current = () => this.contextVersion === version && this.context === this.contextKey()
      && this.branch?.head === branch && this.branch?.oid === c.hash && this.last?.hash === c.hash;
    const moved = "HEAD changed. Review the latest commit and try again.";
    if (!c || !current()) return this.fail(cx, moved);
    const cmds = G.uncommitArgs(c, branch), draft = this.captureDraft();
    if (!cmds) return this.fail(cx, "Switch to a branch before undoing its first commit.");
    this.act(cx, "Uncommit", cmds, {
      // A terminal can move HEAD before the next refresh. This check and a
      // soft reset are separate Git calls; only root deletion has a ref lease.
      beforeStep: async ({ root, on }) => {
        const r = await exec("git", [...G.READ, "rev-parse", "--is-shallow-repository", "HEAD", "--symbolic-full-name", "HEAD"], { cwd: root, on });
        const [shallow, hash, ref] = r.stdout.trim().split(/\r?\n/);
        if (!current() || this.root !== root || r.code !== 0 || hash !== c.hash || ref !== (branch ? `refs/heads/${branch}` : "HEAD")) throw new Error(moved);
        if (!c.parents.length && shallow !== "false") throw new Error("Fetch full history before undoing a shallow boundary commit.");
      },
      after: () => { if (!draft.text.trim() && this.sameDraft(draft, this.captureDraft())) this.setMessage(c.subject); } });
  }

  toggleAmend(cx) {
    if (this.busy) return;
    this.amend = !this.amend;
    if (this.amend && !this.message.trim() && this.last) {
      // The whole last message, body too.
      const root = this.root, on = this.on, context = this.context, version = this.contextVersion;
      const draft = this.captureDraft();
      cx.spawn(async (cx) => {
        const r = await exec("git", [...G.READ, "log", "-1", "--format=%B"], { cwd: root, on });
        if (this.contextVersion === version && this.contextKey() === context && r.code === 0 && this.amend && this.sameDraft(draft, this.captureDraft())) this.setMessage(r.stdout.trim());
        cx.notify();
      });
    }
    cx.notify();
  }

  // The section checkbox: all staged unstages them, else stages them all.
  toggleSection(list, cx) {
    const paths = list.map((e) => e.path);
    if (!paths.length) return;
    const all = list.every((e) => e.staged === "all");
    this.act(cx, all ? "Unstage" : "Stage", [all ? (this.hasHead ? ["restore", "--staged", "--", ...paths] : ["rm", "--cached", "-q", "-r", "--", ...paths]) : ["add", "-A", "--", ...paths]]);
  }

  setListMode(mode, cx) { this.listMode = mode; localStorage.setItem("list", mode); cx.notify(); }
  fold(key, cx) {
    if (this.folded.has(key)) this.folded.delete(key); else this.folded.add(key);
    localStorage.setItem("folded", JSON.stringify([...this.folded]));
    cx.notify();
  }

  // Inline destructive buttons ask on the button itself: the first click arms it, the second runs it.
  arm(id, cx, then) {
    if (this.armed === id) { this.armed = null; then(); return; }
    this.armed = id;
    cx.timer.after(3000, (cx) => { if (this.armed === id) { this.armed = null; cx.notify(); } });
    cx.notify();
  }

  // --- menus ------------------------------------------------------------------

  menu(items, cx, width = 250, title = "GIT") {
    if (!this.root || this.context !== this.contextKey()) return;
    const root = this.root, on = this.on, context = this.context, branch = this.branch, version = this.contextVersion;
    this.popup(items, cx, width, title, () => {
      if (this.root !== root || this.on !== on || this.contextVersion !== version || this.context !== context || this.contextKey() !== context) return false;
      if (!sameBranch(this.branch, branch) || this.branch.oid !== branch.oid) {
        this.fail(cx, "HEAD changed. Reopen the Git menu and try again.");
        return false;
      }
      return true;
    });
  }

  // A card menu over the pointer. `still()` is checked when an item runs: the
  // menu belongs to what was shown when it opened (the Files tab passes its own).
  popup(items, cx, width = 250, title = "GIT", still = () => true) {
    const actions = this.menuActions = {}, serial = ++this.menuSerial;
    const out = items.filter(Boolean).map((it, i) => {
      if (it.separator) return { separator: true };
      // IDs never repeat in this panel, even when an old popup delivers late.
      const id = `m${serial}-${i}`;
      if (it.run) actions[id] = (cx) => {
        // Check at execution, not just receipt: takePick schedules another task.
        if (this.menuActions !== actions || !still()) return;
        this.menuActions = {};
        it.run(cx);
      };
      const { run: _r, ...rest } = it;
      return { ...rest, id };
    }).filter((it, i, a) => !(it.separator && (i === 0 || i === a.length - 1 || a[i - 1].separator)));
    openOverlay({ mod: "office-files", kind: "popup", frame: "none", at: "pointer", width, height: menuHeight(out), props: { role: "menu", owner: this.uid, items: out, title } });
    cx.notify();
  }

  takePick(cx) {
    const pick = shared("office-files.pick");
    if (!pick || pick.owner !== this.uid || pick.at === this.pickSeen) return;
    this.pickSeen = pick.at;
    const fn = this.menuActions[pick.id];
    if (fn) cx.spawn(async (cx) => { fn(cx); cx.notify(); });
  }

  takeFilesTab(cx) {
    const req = shared("office.filesTab");
    if (!req || typeof req !== "object" || typeof req.at !== "number" || req.at <= this.filesTabSeen) return;
    this.filesTabSeen = req.at;
    const valid = req.tab === "changes" || req.tab === "review" || req.tab === "history"
      || (req.tab === "files" && Boolean(this.files))
      || (req.tab === "search" && Boolean(this.files?.search));
    if (valid) this.setTab(req.tab, cx);
  }

  fileMenu(e, cx) {
    const staged = e.staged === "all";
    const space = spaces().find((s) => s.active)?.id;
    this.menu([
      { label: staged ? "Unstage" : e.conflict ? "Mark resolved" : "Stage", icon: staged ? "minus" : "plus", run: (cx) => this.act(cx, staged ? "Unstage" : "Stage", G.toggleArgs(e, this.hasHead)) },
      { label: "Show diff", icon: "diff", run: (cx) => this.pick(e, cx) },
      { label: "Edit", icon: "square-pen", disabled: !canEdit(e, this.on), run: (cx) => this.pick(e, cx, { edit: true }) },
      this.files && { label: "Open file", icon: "file", disabled: e.status === "D", run: () => this.openFile(e) },
      this.files?.openInTab && { label: "Open in tab", icon: "file", disabled: !space || e.status === "D",
        run: () => this.files.openInTab({ space, root: this.root, path: e.path, on: this.on }) },
      { label: opensOutside(e.path) ? "Open in browser" : "Open in its app", icon: "cloud", disabled: e.status === "D" || Boolean(this.on), run: (cx) => this.openOutside(e, cx) },
      { separator: true },
      { label: "Copy path", icon: "copy", copy: e.path },
      { label: "Copy full path", icon: "copy", copy: `${this.root}/${e.path}` },
      { separator: true },
      { label: e.untracked ? "Permanently delete file" : "Discard changes", icon: e.untracked ? "trash" : "undo", danger: true, run: (cx) => this.act(cx, "Discard", G.discardArgs(e, this.hasHead)) },
    ], cx, 250, e.path.split("/").pop().toUpperCase());
  }

  stashMenu(s, cx) {
    this.menu([
      { label: "Apply", icon: "check", hint: "keep", run: (cx) => this.actOnStash(cx, "apply", s) },
      { label: "Pop", icon: "fetch", hint: "apply & drop", run: (cx) => this.actOnStash(cx, "pop", s) },
      { label: "Show diff", icon: "diff", run: (cx) => this.pick(s, cx) },
      { separator: true },
      { label: "Drop", icon: "trash", danger: true, run: (cx) => this.actOnStash(cx, "drop", s) },
    ], cx, 250, s.subject || s.ref);
  }

  commitMenu(c, cx) {
    const head = this.last && c.hash === this.last.hash, current = this.branch?.head;
    const refs = c.refs ?? [], local = refs.filter((r) => r.kind === "branch" && r.name !== current);
    const remote = refs.filter((r) => r.kind === "remote" && !refs.some((b) => b.kind === "branch" && r.name.endsWith(`/${b.name}`)));
    this.menu([
      ...local.map((r) => ({ label: `Checkout ${r.name}`, icon: "branch", run: (cx) => this.act(cx, "Checkout", G.checkoutArgs(r.name), { done: `Switched to ${r.name}` }) })),
      ...remote.map((r) => ({ label: `Checkout ${r.name}`, icon: "cloud", hint: "track", run: (cx) => this.act(cx, "Checkout", G.checkoutRemoteArgs(r.name), { done: `Tracking ${r.name}` }) })),
      !head && { label: "Checkout this commit", icon: "commit", hint: "detached", run: (cx) => this.act(cx, "Checkout", G.detachArgs(c.hash), { done: `Checked out ${c.short}` }) },
      { separator: true },
      { label: "Show diff", icon: "diff", run: (cx) => this.pick(c, cx) },
      { label: "Copy hash", icon: "copy", hint: "⌘C", copy: c.hash },
      { label: "Copy short hash", icon: "copy", hint: c.short, copy: c.short },
      { label: "Copy message", icon: "copy", copy: c.subject },
      { separator: true },
      head && this.uncommitItem(c),
      { label: "Revert commit", icon: "reset", run: (cx) => this.act(cx, "Revert", G.revertArgs(c.hash), { done: `Reverted ${c.short}` }) },
    ], cx, 270, `COMMIT ${c.short}`);
  }

  optionsMenu(cx) {
    const any = this.entries.length > 0, tracked = this.entries.some((e) => !e.untracked), untracked = this.entries.some((e) => e.untracked);
    const latest = this.stashes[0];
    this.menu([
      { label: "Agent analysis…", icon: "check", run: (cx) => this.setTab("review", cx) },
      { separator: true },
      { label: "Stage all", icon: "plus", disabled: !any, run: (cx) => this.act(cx, "Stage", G.stageAllArgs()) },
      { label: "Unstage all", icon: "minus", disabled: !this.stagedCount(), run: (cx) => this.act(cx, "Unstage", G.unstageAllArgs(this.hasHead)) },
      { separator: true },
      { label: "Stash all", icon: "stash", disabled: !any, run: (cx) => this.stash(cx, false) },
      { label: "Stash staged", icon: "stash", disabled: !this.stagedCount(), run: (cx) => this.stash(cx, true) },
      { label: "Pop latest stash", icon: "fetch", disabled: !latest, run: (cx) => this.actOnStash(cx, "pop", latest) },
      { separator: true },
      { label: "Discard tracked changes", icon: "undo", danger: true, disabled: !tracked, run: (cx) => this.act(cx, "Discard", G.discardTrackedArgs(this.hasHead)) },
      { label: "Permanently delete untracked files", icon: "trash", danger: true, disabled: !untracked, run: (cx) => this.act(cx, "Trash", G.trashUntrackedArgs()) },
    ], cx, 250, "CHANGES");
  }

  remoteMenu(cx) {
    const b = this.branch ?? {}, has = this.remotes.length > 0, onBranch = !b.detached && Boolean(b.head);
    this.menu([
      { label: "Fetch", icon: "refresh", disabled: !has, run: (cx) => this.remote(cx, "fetch") },
      { label: "Pull", icon: "fetch", hint: b.behind ? `↓${b.behind}` : "", disabled: !b.upstream, run: (cx) => this.remote(cx, "pull") },
      { label: "Pull (rebase)", icon: "fetch", disabled: !b.upstream, run: (cx) => this.remote(cx, "pull", { rebase: true }) },
      { separator: true },
      { label: b.upstream ? "Push" : "Publish branch", icon: "push", hint: b.ahead ? `↑${b.ahead}` : "", disabled: !has || !onBranch, run: (cx) => this.remote(cx, "push") },
      { label: "Force push (with lease)", icon: "push", danger: true, disabled: !has || !onBranch, run: (cx) => this.remote(cx, "push", { force: true }) },
    ], cx, 250, "REMOTE");
  }

  commitOptions(cx) {
    const remote = this.remotes.length > 0 && this.branch && !this.branch.detached;
    this.menu([
      { label: "Amend last commit", check: Boolean(this.amend), disabled: !this.last, run: (cx) => this.toggleAmend(cx) },
      { label: "Signoff", check: this.signoff, run: () => { this.signoff = !this.signoff; localStorage.setItem("signoff", this.signoff ? "1" : "0"); } },
      { separator: true },
      { label: this.amend ? "Amend & push" : "Commit & push", icon: "push", disabled: !remote, run: (cx) => this.commit(cx, true) },
      { label: "Stash all", icon: "stash", disabled: !this.entries.length, run: (cx) => this.stash(cx, false) },
      { separator: true },
      this.uncommitItem(this.last, "Uncommit last commit"),
    ], cx, 250, "COMMIT");
  }

  branchMenu(cx) {
    if (!this.root) return;
    const root = this.root, on = this.on, branch = this.branch, current = branch?.head, context = this.context, version = this.contextVersion;
    cx.spawn(async (cx) => {
      const r = await exec("git", [...G.READ, ...G.BRANCHES], { cwd: root, on });
      if (this.contextVersion !== version || this.contextKey() !== context || this.root !== root || this.on !== on
        || !sameBranch(this.branch, branch) || this.branch.oid !== branch.oid) return;
      const names = r.code === 0 ? r.stdout.split("\n").filter(Boolean) : [];
      this.menu([
        ...names.map((n) => ({ label: n, check: n === current, run: (cx) => n !== current && this.act(cx, "Switch branch", G.checkoutArgs(n), { done: `Switched to ${n}` }) })),
        { separator: true },
        current && { label: "Copy branch name", icon: "copy", copy: current },
      ], cx, 280, "BRANCHES");
    });
  }

  // --- drawing ----------------------------------------------------------------

  iconButton(id, name, tip, onClick, t, { confirm, disabled, label, active, size = 24 } = {}) {
    const armed = this.armed === id, danger = Boolean(confirm);
    if (armed) tip = `Click again to confirm: ${tip}`;
    return h_flex().id(id).h(size).min_w(size).px(label || armed ? 5 : 4).gap(4).flex_none().items_center().justify_center().rounded(6)
      .when(!disabled && !!this.glass, el => this.glass.shine(el, id))
      .role("button").accessibility_label(tip).disabled(Boolean(disabled))
      .text_color(disabled ? t.dim : armed || danger ? t.ansi1 : t.muted).text_size(12).tooltip(tip)
      .when(armed, (e) => e.bg(alpha(t.ansi1, "22"))).when(Boolean(active) && !disabled, (e) => e.bg(t.selected).text_color(t.accent))
      .when(!disabled, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover).text_color(danger || armed ? t.ansi1 : t.foreground)))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); if (!disabled) onClick(cx); })
      .child(svg(icon(name)).size(13).flex_none())
      .when(Boolean(label || armed), (e) => e.child(armed ? confirm : label));
  }

  // Connected icon toggles: one cell per choice, the chosen one highlighted.
  pills(id, choices, value, onPick, t) {
    return h_flex().p(1).gap(2).flex_none().rounded(6).bg(t.tag).children(choices.map(([v, name, tip, label]) =>
      h_flex().id(`${id}-${v}`).h(22).min_w(22).items_center().justify_center().rounded(5).cursor_pointer()
        .when(!!this.glass, el => this.glass.shine(el, `${id}-${v}`, 7))
        .role("button").accessibility_label(tip).tooltip(tip).aria_selected(value === v)
        .text_color(value === v ? t.accent : t.muted).when(value === v, (e) => e.bg(t.selected)).hover((s) => s.bg(value === v ? t.selected : t.hover))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); if (value !== v) onPick(v, cx); })
        .child(svg(icon(name)).size(13))
        .when(Boolean(label), (e) => e.px(6).gap(4).text_size(11.5).child(label))));
  }

  // A button with a dropdown half, like Zed's "Push ⌄" and "Commit ⌄".
  split(id, text, t, { primary, enabled, onClick, onMenu, tip, menuTip, iconName, agent }) {
    const version = this.contextVersion, target = this.draftTarget, head = this.branch?.oid;
    const current = () => this.showsCommit() && this.contextVersion === version && this.context === this.contextKey()
      && this.draftTarget === target && this.branch?.oid === head;
    const fg = !enabled ? t.dim : primary ? t.solid_foreground : t.foreground, bg = primary && enabled ? t.solid : t.raised;
    return h_flex().id(id).h(28).flex_none().items_center().rounded(6).border_1().border_color(primary && enabled ? t.solid : t.border).bg(bg).text_color(fg).text_size(12)
      .child(h_flex().id(`${id}-main`).h_full().px(7).gap(4).items_center().rounded_l(6)
        .role("button").accessibility_label(text ? `${text}: ${tip}` : tip).tooltip(tip).disabled(!enabled)
        .when(enabled && !!this.glass, el => this.glass.shine(el, `${id}-main`, 6))
        .when(enabled, (e) => e.cursor_pointer().hover((s) => s.bg(primary ? t.solid : t.hover).opacity(0.88)))
        .on_click((_e, cx) => { if (enabled && current()) onClick(cx); })
        .when(Boolean(agent), (e) => e.child(writerIcon(agent, fg)))
        .when(Boolean(iconName), (e) => e.child(svg(icon(iconName)).size(12).flex_none()))
        .when(Boolean(text), (e) => e.child(text)))
      .child(div().w(1).h(14).bg(primary && enabled ? alpha(t.solid_foreground, "44") : t.border))
      .child(h_flex().id(`${id}-menu`).h_full().px(6).items_center().rounded_r(6)
        .when(!!this.glass, el => this.glass.shine(el, `${id}-menu`, 6))
        .role("button").accessibility_label(menuTip).tooltip(menuTip).cursor_pointer().hover((s) => s.bg(primary && enabled ? t.solid : t.hover).opacity(0.88))
        .on_click((_e, cx) => { if (current()) onMenu(cx); })
        .child(svg(icon("chevron-down")).size(12).text_color(primary && enabled ? t.solid_foreground : t.muted)));
  }

  checkbox(id, state, target, t, onClick) {
    const on = state === "all", some = state === "some";
    const tip = `${on ? "Unstage" : some ? "Stage remaining changes in" : "Stage"} ${target}`;
    return h_flex().id(id).size(16).role("button").accessibility_label(tip).tooltip(tip).flex_none().items_center().justify_center().rounded(3).border_1()
      .border_color(on || some ? t.accent : t.input).when(on, (e) => e.bg(t.accent)).text_size(10).text_color(on ? t.accent_foreground : t.accent)
      .cursor_pointer().hover((s) => s.border_color(t.accent))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(on ? "✓" : some ? "−" : "");
  }

  sectionHeader(area, title, list, t) {
    const folded = this.collapsed[area], conflict = area === "conflict";
    const tip = `${folded ? "Expand" : "Collapse"} ${title} (${list.length})`;
    return h_flex().id(`section-${area}`).h(28).flex_none().px(8).gap(6).items_center().bg(t.raised)
      .when(!!this.glass, el => this.glass.shine(el, `section-${area}`, 8))
      .role("button").accessibility_label(tip).tooltip(tip).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.collapsed[area] = !folded; localStorage.setItem("collapsed", JSON.stringify(this.collapsed)); cx.notify(); })
      .child(svg(icon(folded ? "chevron-right" : "chevron-down")).size(12).flex_none().text_color(t.muted))
      .child(div().text_size(10).font_bold().text_color(conflict ? t.ansi1 : t.muted).child(title.toUpperCase()))
      .child(div().px(5).rounded(5).bg(t.tag).text_size(10.5).text_color(t.muted).child(String(list.length)))
      .child(div().flex_1())
      .when(area !== "stash", (e) => e.child(this.checkbox(`check-${area}`, stageState(list), title, t, (cx) => this.toggleSection(list, cx))));
  }

  // Even a deep path must leave room for the file name and the confirmation button.
  indent(depth) { return 8 + Math.min(depth * 14, Math.max(0, this.panelWidth - 236)); }

  treeGuide(depth, t) {
    return div().absolute().left(this.indent(depth) - 7).top(0).bottom(0).w(1).bg(t.rule);
  }

  fileRow(e, t, depth = 0) {
    const parts = e.path.split("/"), name = parts.pop(), id = e.path, tree = this.listMode === "tree";
    const hovered = this.hovered === id || this.armed === `discard-${id}`;
    const color = e.conflict || e.status === "D" ? t.ansi1 : e.untracked || e.status === "A" ? t.ansi2 : t.blocked;
    const selected = this.isShown(e);
    return h_flex().id(`row-${id}`).h(ROW).flex_none().pl(this.indent(depth)).pr(6).gap(6).items_center().cursor_pointer()
      .relative().when(depth > 0, (el) => el.child(this.treeGuide(depth, t)))
      .when(selected, (el) => el.bg(t.selected).child(pickedEdge())).hover((s) => s.bg(t.hover))
      .role("button").accessibility_label(`View diff for ${e.path}`).tooltip(e.path)
      .on_hover((h, cx) => { if (h) this.hovered = id; else if (this.hovered === id) this.hovered = null; cx.notify(); })
      .on_click((_ev, cx) => this.pick(e, cx))
      .on_mouse_down("right", (_ev, cx) => { cx.stop_propagation(); this.fileMenu(e, cx); })
      .child(this.checkbox(`stage-${id}`, e.staged, id, t, (cx) => this.act(cx, e.staged === "all" ? "Unstage" : "Stage", G.toggleArgs(e, this.hasHead))))
      .child(div().w(16).flex_none().rounded(4).text_center().text_size(10.5).font_semibold().bg(alpha(color, "19")).text_color(color).child(e.untracked ? "U" : e.status))
      .child(h_flex().flex_1().min_w(0).items_center()
        .child(div().max_w(240).min_w(0).truncate().text_color(e.status === "D" ? t.muted : t.foreground).when(e.status === "D", (el) => el.line_through()).child(name))
        .when(!tree, (el) => el.child(div().pl(6).min_w(0).flex_1().truncate().text_size(11).text_color(t.dim).child(parts.join("/")))))
      .when(hovered, (el) => el
        .child(this.iconButton(`discard-${id}`, e.untracked ? "trash" : "undo", e.untracked ? `Permanently delete ${id}` : `Discard changes to ${id}`,
          (cx) => this.arm(`discard-${id}`, cx, () => this.act(cx, "Discard", G.discardArgs(e, this.hasHead))), t, { confirm: e.untracked ? "Delete?" : "Discard?" })))
      .when(!hovered && !e.untracked, (el) => el
        .child(div().text_size(11).text_color(t.ansi2).child(`+${e.add}`))
        .child(div().text_size(11).text_color(t.ansi1).child(`−${e.del}`)));
  }

  folderRow(row, area, list, t) {
    const key = `${area}:${row.path}`, open = !this.folded.has(key);
    const inside = list.filter((e) => e.path.startsWith(`${row.path}/`));
    const count = `${row.files} changed file${row.files === 1 ? "" : "s"}`, tip = `${row.path} · ${count}`;
    return h_flex().id(`folder-${key}`).h(ROW).flex_none().pl(this.indent(row.depth)).pr(6).gap(6).items_center().cursor_pointer()
      .relative().when(row.depth > 0, (el) => el.child(this.treeGuide(row.depth, t)))
      .bg(alpha(t.raised, "55")).hover((s) => s.bg(t.hover))
      .role("button").accessibility_label(`${open ? "Collapse" : "Expand"} ${tip}`).tooltip(tip)
      .on_click((_e, cx) => this.fold(key, cx))
      .child(this.checkbox(`stage-dir-${key}`, stageState(inside), `${area} files in ${row.path}`, t, (cx) => this.toggleSection(inside, cx)))
      .child(svg(icon(open ? "chevron-down" : "chevron-right")).size(11).flex_none().text_color(t.muted))
      .child(svg(icon("folder")).size(13).flex_none().text_color(t.accent))
      .child(div().flex_1().min_w(0).truncate().font_semibold().text_color(t.foreground).child(row.name))
      .child(div().flex_none().px(5).rounded(4).bg(t.tag).text_size(10.5).text_color(t.muted).child(String(row.files)));
  }

  // A group's files, as a folder tree or a flat list.
  groupRows(area, list, t) {
    if (this.listMode === "flat") return list.map((e) => this.fileRow(e, t));
    const closed = new Set([...this.folded].filter((k) => k.startsWith(`${area}:`)).map((k) => k.slice(area.length + 1)));
    return G.fileTree(list, closed).map((r) => (r.kind === "folder" ? this.folderRow(r, area, list, t) : this.fileRow(r.entry, t, r.depth)));
  }

  stashRow(s, t) {
    const id = `stash-${s.ref}-${s.hash}`, drop = `drop-${id}`, selected = this.isShown(s);
    const hovered = this.hovered === id || this.armed === drop;
    return h_flex().id(`row-${id}`).h(ROW).flex_none().pl(8).pr(6).gap(8).items_center().cursor_pointer()
      .role("button").accessibility_label(`View ${s.ref}: ${s.subject}`).tooltip(`${s.ref} · ${s.subject}`)
      .relative().when(selected, (el) => el.bg(t.selected).child(pickedEdge())).hover((st) => st.bg(t.hover))
      .on_hover((h, cx) => { if (h) this.hovered = id; else if (this.hovered === id) this.hovered = null; cx.notify(); })
      .on_click((_ev, cx) => this.pick(s, cx))
      .on_mouse_down("right", (_ev, cx) => { cx.stop_propagation(); this.stashMenu(s, cx); })
      .child(svg(icon("stash")).size(13).flex_none().text_color(t.dim))
      .child(div().flex_1().min_w(0).truncate().child(s.subject || s.ref))
      .when(!hovered, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(s.when)))
      .when(hovered, (el) => el
        .child(this.iconButton(`apply-${id}`, "check", "Apply (keep the stash)", (cx) => this.actOnStash(cx, "apply", s), t))
        .child(this.iconButton(`pop-${id}`, "fetch", "Pop (apply and drop)", (cx) => this.actOnStash(cx, "pop", s), t))
        .child(this.iconButton(drop, "trash", `Drop stash: ${s.subject || s.ref}`, (cx) => this.arm(drop, cx, () => this.actOnStash(cx, "drop", s)), t, { confirm: "Drop?" })));
  }

  // A row of the graph picked: the uncommitted row shows every change.
  pickCommit(c, _clicks, cx) { this.pick(c.uncommitted ? { area: "all" } : c, cx); }

  historyView(t) {
    const graph = this.history;
    const current = () => this.tab === "history" && this.history === graph && this.context === this.contextKey();
    return graph.view(t, {
      selected: ((s) => (s?.area === "all" ? G.UNCOMMITTED : s?.area === "commit" ? s.hash : null))(this.shown()),
      panelWidth: Math.max(0, this.panelWidth - 14), loading: this.loading,
      onPick: (c, clicks, cx) => current() && this.pickCommit(c, clicks, cx),
      onMenu: (c, cx) => current() && (c.uncommitted ? this.optionsMenu(cx) : this.commitMenu(c, cx)),
      onMore: (cx) => { if (!current()) return; graph.more(); this.refresh(cx); cx.notify(); },
    });
  }

  changesList(t) {
    const out = [], conflicts = [], tracked = [], untracked = [];
    for (const e of this.entries) (e.conflict ? conflicts : e.untracked ? untracked : tracked).push(e);
    for (const [area, title, list] of [["conflict", "Conflicts", conflicts], ["tracked", "Tracked", tracked], ["untracked", "Untracked", untracked], ["stash", "Stashes", this.stashes]]) {
      if (!list.length) continue;
      out.push(card(v_flex().id(`group-${area}`).flex_none(), t)
        .child(this.sectionHeader(area, title, list, t))
        .when(!this.collapsed[area], (el) => el.children(area === "stash" ? list.map((it) => this.stashRow(it, t)) : this.groupRows(area, list, t))));
    }
    if (!this.entries.length) {
      out.unshift(card(v_flex().flex_none().py(16).gap(4).items_center().text_color(t.muted), t)
        .child(svg(icon("check")).size(16).text_color(t.ansi2))
        .child(div().child(this.loading && !this.root ? "Loading…" : "No changes to commit"))
        .when(this.branch?.ahead > 0, (e) => e.child(div().text_size(11).child(`${this.branch.ahead} commit${this.branch.ahead > 1 ? "s" : ""} to push`))));
    }
    return { out };
  }

  // Preserve the standalone Git panel. Hosted History is a Files subview,
  // so a hidden commit editor must not handle either submit shortcut.
  showsCommit() { return this.tab === "changes" || (this.tab === "history" && !this.files); }

  // Keep the original persisted IDs and refresh gates. Only navigation is nested.
  tabs(t) {
    const active = this.files && (this.tab === "search" || this.tab === "history") ? "files" : this.tab;
    // Don't put the pinned repo's count on the focused repo's Changes tab.
    const same = !this.files || this.tab !== "history" || this.contextKey(location()) === this.context;
    const tab = (id, title, path) => {
      const on = active === id, count = id === "changes" && same && this.entries.length ? `${this.entries.length}${this.limited ? "+" : ""}` : "";
      const tip = count ? `${title} (${count})` : title;
      return h_flex().id(`tab-${id}`).h(28).min_w(26).px(5).gap(4).rounded(6).items_center().justify_center()
        .when(!!this.glass, el => this.glass.shine(el, `tab-${id}`, 14))
        .flex_auto()
        .role("tab").aria_selected(on).accessibility_label(tip).tooltip(tip).cursor_pointer()
        .text_size(10).font_bold().text_color(on ? t.accent : t.muted).when(on, (e) => e.bg(t.selected))
        .hover((s) => s.bg(on ? t.selected : t.hover).text_color(on ? t.accent : t.foreground))
        .on_click((_e, cx) => this.setTab(id, cx))
        .child(svg(path).size(14).flex_none())
        .child(div().min_w(0).truncate().child(title.toUpperCase()))
        .when(Boolean(count), (e) => e.child(div().px(4).flex_none().rounded(4).bg(t.tag).child(count)));
    };
    return h_flex().h(38).flex_none().px(6).gap(3).items_center().bg(t.raised).role("tab_list").accessibility_label("Files panel")
      .child(tab("changes", "Changes", icon("diff")))
      .child(tab("review", "Review", icon("check")))
      .child(this.files ? tab("files", "Files", icon("folder")) : tab("history", "History", icon("history")));
  }

  // Files can be pinned to a different folder. Name the actual Git target.
  historyRepo(t, repo = this) {
    const path = repo?.root ?? "";
    return div().id("history-repo").flex_1().min_w(0).truncate().text_right().text_size(11).text_color(t.muted)
      .tooltip(repo?.on && path ? `${repo.on}:${path}` : path).child(path.split("/").pop() || path);
  }

  filesHeader(t) {
    const history = this.tab === "history";
    return h_flex().h(28).mt(4).px(6).flex_none().gap(6).items_center()
      .child(this.iconButton("files-back", "folder", "Back to Files", (cx) => this.setTab("files", cx), t, { label: "Back to Files" }))
      .child(svg(icon("chevron-right")).size(12).flex_none().text_color(t.dim))
      .child(div().flex_none().text_size(12).font_semibold().child(history ? "History" : "Search"))
      .when(history, (el) => el.child(this.historyRepo(t)));
  }

  toolbar(t) {
    const busy = Boolean(this.busy), compact = this.panelWidth < 360;
    const bar = card(h_flex().mx(6).mt(6).px(4).gap(compact ? 2 : 3).h(34).flex_none().items_center(), t).role("toolbar");
    if (this.tab === "history") {
      const h = this.history, n = h.base.length;
      return bar.accessibility_label("History")
        .child(this.pills("history", [["all", "list-tree", "All branches", compact ? "All" : "All branches"], ["current", "branch", "Current branch", "Current"]],
          h.all ? "all" : "current", (value, cx) => { h.setAll(value === "all"); this.refresh(cx); cx.notify(); }, t))
        .child(this.iconButton("history-remotes", "cloud", h.remotes ? "Showing every remote branch: click to show only the upstream" : "Showing only the upstream: click to show every remote branch",
          (cx) => { h.setRemotes(!h.remotes); this.refresh(cx); cx.notify(); }, t, { active: h.remotes, disabled: !h.all }))
        .child(div().flex_1().min_w(0).truncate().text_right().text_size(11).text_color(t.dim).child(n ? `${n}${h.hasMore ? "+" : ""}` : ""))
        .child(this.iconButton("refresh-h", "refresh", "Refresh history", (cx) => this.refresh(cx), t, { disabled: busy }));
    }
    const any = this.entries.length > 0, allStaged = any && (this.fullStatus?.allStaged ?? this.entries.every((e) => e.staged === "all"));
    const add = this.entries.reduce((n, e) => n + e.add, 0), del = this.entries.reduce((n, e) => n + e.del, 0);
    const tip = any ? `View diff · +${add} −${del}` : "View diff";
    // Keep both view names and Stage/Unstage All visible in the narrow sidebar.
    // Only the layout controls move to a second row, inside the same toolbar card.
    const wrap = this.panelWidth < 416;
    const modes = this.pills("list", [
      ["tree", "list-tree", "Folder tree", "Folder tree"],
      ["flat", "list", "Flat list", "Flat list"],
    ], this.listMode, (m, cx) => this.setListMode(m, cx), t);
    const layout = this.pills("layout", [["unified", "rows", "Diff in one column"], ["split", "columns", "Diff in two columns: before | after"]],
      getLayout(), (m, cx) => { setLayout(m); cx.notify(); }, t);
    const row = () => h_flex().px(4).gap(3).h(32).flex_none().items_center();
    return card(v_flex().mx(6).mt(6).flex_none(), t).role("toolbar").accessibility_label("Changes")
      .when(wrap, (e) => e.child(row().border_b(1).border_color(t.rule)
        .child(modes).child(div().flex_1()).child(layout)))
      .child(row()
        .child(this.iconButton("view-diff", "diff", tip, (cx) => this.pick({ area: "all" }, cx), t, { label: this.panelWidth < 276 ? null : "Diff", disabled: !any }))
        .child(h_flex().flex_1().min_w(0).gap(3).text_size(11).overflow_hidden().tooltip(tip)
          .when(any && (wrap || this.panelWidth >= 448), (e) => e
            .child(div().min_w(0).truncate().text_color(t.ansi2).child(`+${add}`))
            .child(div().min_w(0).truncate().text_color(t.ansi1).child(`−${del}`))))
        .when(!wrap, (e) => e.child(modes).child(layout))
        .child(this.iconButton("options", "sliders", "More actions for changes", (cx) => this.optionsMenu(cx), t))
        .child(this.iconButton("stage-all", allStaged ? "minus" : "plus", allStaged ? "Unstage everything" : "Stage everything",
          (cx) => this.act(cx, allStaged ? "Unstage" : "Stage", allStaged ? G.unstageAllArgs(this.hasHead) : G.stageAllArgs()), t,
          { label: this.panelWidth < 276 ? null : allStaged ? "Unstage All" : "Stage All", disabled: busy || !any })));
  }

  branchRow(t) {
    const b = this.branch, busy = Boolean(this.busy), action = G.remoteAction(b, this.remotes, this.hasHead);
    const name = b.detached ? `detached ${b.oid?.slice(0, 7) ?? ""}` : b.head;
    const tip = `${this.root} · ${name} · ${b.upstream ? "Tracking " + b.upstream : "No upstream"}`;
    return h_flex().h(38).flex_none().px(8).gap(6).items_center()
      .child(h_flex().id("branch").min_w(0).flex_1().gap(5).items_center().cursor_pointer().text_size(12)
        .role("button").accessibility_label(`Switch branch: ${tip}`).tooltip(tip)
        .on_click((_e, cx) => this.branchMenu(cx))
        .child(svg(icon("branch")).size(13).flex_none().text_color(t.muted))
        .child(div().max_w(this.panelWidth < 340 && action ? 44 : Math.floor(this.panelWidth * 0.26)).min_w(0).truncate()
          .text_color(t.muted).child(this.root.split("/").pop()))
        .child(div().flex_none().text_color(t.dim).child("/"))
        .child(div().min_w(0).truncate().hover((s) => s.text_color(t.accent)).child(name))
        .child(svg(icon("chevron-down")).size(11).flex_none().text_color(t.dim)))
      .when(Boolean(action), (e) => e.child(this.split("remote", busy && /Push|Pull|Fetch/.test(this.busy) ? `${this.busy}…` : action.count ? `${action.count} ${action.label}` : action.label, t, {
        enabled: !busy, menuTip: "Remote actions", iconName: action.count ? null : action.type === "pull" ? "fetch" : action.type === "push" ? "push" : "refresh",
        tip: action.type === "push" ? (b.upstream ? `Push to ${b.upstream}` : "Push and set upstream") : action.type === "pull" ? `Pull ${b.upstream} (fast-forward only)` : "Fetch from every remote",
        onClick: (cx) => this.remote(cx, action.type), onMenu: (cx) => this.remoteMenu(cx),
      })));
  }

  editorBox(t) {
    const hint = this.amend ? "" : this.suggestion();
    return div().id("commit-editor").relative().mx(8).min_h(70).px(10).py(8).rounded(6).border_1().border_color(this.typing ? t.accent : t.border).bg(t.tag).cursor_text()
      .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); this.editor.focus(); })
      .when(!this.message, (e) => e.child(div().absolute().top(8).left(10).right(10).truncate().text_size(12).text_color(t.dim)
        .font_family(mono()).child(hint || (this.amend ? "Amend message (empty keeps the last one)" : "Enter commit message"))))
      .child(Textarea.new(this.editor).accessibility_label("Commit message").w_full().text_size(12).text_color(t.foreground).font_family(mono()));
  }

  footer(t) {
    const busy = Boolean(this.busy) || this.loading, mode = this.mode();
    const hasMessage = Boolean(this.message.trim() || this.suggestion()), staged = this.stagedCount();
    const stagedItem = { area: "staged" };
    const canCommit = !busy && mode !== "conflict" && (this.amend ? Boolean(this.last) : hasMessage && (mode === "staged" || mode === "tracked"));
    const action = this.amend ? "Amend" : "Commit";
    const label = this.busy && /Commit|Amend/.test(this.busy) ? "Committing…" : mode === "tracked" ? `${action} Tracked` : action;
    const scope = mode === "tracked" ? "all tracked changes (git commit -a)" : mode === "none" ? "no staged changes" : "staged changes";
    const tip = mode === "conflict" ? "Resolve the conflicts first" : `${this.amend ? "Replace the last commit" : "Commit"} · ${scope} · Ctrl/⌘ + Enter`;
    return v_flex().flex_none().gap(8).pt(2).pb(8)
      .child(this.editorBox(t))
      .child(h_flex().px(8).gap(5).flex_wrap().items_center().justify_end()
        .when(staged > 0, (e) => e.child(h_flex().mr_auto().flex_none().child(
          this.iconButton("review-staged", "check", `Review staged changes · ${staged} file${staged === 1 ? "" : "s"}`,
            (cx) => this.pick(stagedItem, cx), t, { label: this.panelWidth < 340 ? "Staged" : `Staged · ${staged}`, active: this.isShown(stagedItem) }))))
        .when(this.signoff, (e) => e.child(div().px(5).py(1).rounded(4).bg(t.tag).text_size(11).text_color(t.muted).child("signoff")))
        .child(this.writeButton(t, busy))
        .child(this.split("commit", label, t, { primary: true, enabled: canCommit, tip, menuTip: "Commit options", iconName: "commit",
          onClick: (cx) => this.commit(cx, false), onMenu: (cx) => this.commitOptions(cx) })));
  }

  writeButton(t, busy) {
    const w = this.writing ?? this.writer(), mode = this.mode();
    const loading = this.writers.get(this.on ?? "") === "loading";
    const can = !busy && !loading && !this.writing && (mode === "staged" || mode === "tracked");
    const compact = this.panelWidth < (this.signoff ? 360 : 306);
    return this.split("write", this.writing ? "Writing…" : loading ? "Loading…" : compact ? null : w?.name ?? "Write", t, {
      primary: false, enabled: can, agent: w?.agent, iconName: w?.agent ? null : "square-pen", menuTip: "Choose a commit message writer",
      tip: w ? `Write message with ${w.name} from the ${mode === "tracked" ? "tracked changes" : "staged diff"}` : "Write message with an installed agent",
      onClick: (cx) => this.writeMessage(cx), onMenu: (cx) => this.writerMenu(cx),
    });
  }

  // A short hash that copies the full one when clicked, and says so for a moment.
  copyHash(c, cx) {
    cx.write_to_clipboard(c.hash);
    this.copied = c.hash;
    notify({ title: "Copied commit hash", body: c.hash, level: "success", timeout: 2000 });
    cx.timer.after(1500, (cx) => { if (this.copied === c.hash) { this.copied = null; cx.notify(); } });
    cx.notify();
  }

  hashChip(c, t) {
    const done = this.copied === c.hash;
    return h_flex().id(`hash-${c.hash}`).flex_none().h(20).px(5).gap(4).items_center().rounded(2).cursor_pointer()
      .font_family(settings().font_family ?? "JetBrains Mono").text_size(11).text_color(done ? t.ansi2 : t.dim)
      .role("button").accessibility_label(`Copy ${c.hash}`).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(`Copy ${c.hash}`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); this.copyHash(c, cx); })
      .child(c.short)
      .child(svg(icon(done ? "check" : "copy")).size(11).flex_none());
  }
  lastCommit(t) {
    const c = this.last, undo = this.uncommitItem(c);
    const id = `uncommit-${this.contextVersion}-${this.branch.head ?? ""}-${c.hash}`;
    return h_flex().id("last-commit").h(30).flex_none().px(10).gap(6).items_center().border_t(1).border_color(t.border).text_size(12).cursor_pointer()
      .role("button").accessibility_label(`Last commit: ${c.subject}`).hover((s) => s.bg(t.hover)).tooltip(`${c.short} · ${c.author} · ${c.when} · ${c.subject}`)
      .on_click((_e, cx) => this.pick(c, cx))
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.commitMenu(c, cx); })
      .child(this.hashChip(c, t))
      .child(div().flex_1().min_w(0).truncate().text_color(this.isShown(c) ? t.accent : t.muted).child(c.subject))
      .child(this.iconButton(id, undo.icon, `Uncommit ${c.short} (keep changes staged)`, (cx) => this.arm(id, cx, () => undo.run(cx)), t, { confirm: "Uncommit?", disabled: Boolean(this.busy) }))
      .child(this.iconButton("history", "history", this.files ? "History in Files (follows the Files pin)" : "History", (cx) => this.setTab("history", cx), t));
  }

  render(cx) {
    const screen = this.screen();
    const focus = location(), spaceId = spaces().find(s => s.active)?.id ?? null;
    if (screen !== this.lastScreen || (screen !== "inactive" && (
      (screen !== "badge" && this.contextKey() !== this.context) ||
      this.focusScope !== JSON.stringify([spaceId, focus])))) this.refresh(cx);
    const changed = shared("git-graph.changed");
    if (changed !== this.seenChange) { this.seenChange = changed; if (!this.busy) this.refresh(cx); }
    this.takePick(cx);
    this.takeFilesTab(cx);
    const g = this.glass = props()?.aurora === true ? panelGlass(this) : null;
    const t = g ? { ...palette(), glass: g, background: g.card, chrome: g.card, raised: g.bar,
      tag: g.input, border: g.edge, rule: g.rule, selected: g.selected, hover: g.hover } : palette();
    this.shownNow = this.shown();
    // The mascots' strip over the panel's bottom takes its clicks; keep the content above it.
    const strip = Number(shared("office-mascots.strip")) || 0;
    const backing = props()?.aurora === true ? "#00000000" : t.background;
    const panel = (id) => v_flex().id(id).size_full().min_h(0).overflow_hidden().bg(backing).pb(strip).text_color(t.foreground).text_size(13)
      .on_size_change((size, cx) => {
        const width = Math.round(size.width / (settings().zoom ?? 1));
        if (width !== this.panelWidth) { this.panelWidth = width; cx.notify(); }
      });
    if (this.tab === "review") return panel("ofc-review").child(this.tabs(t)).child(this.review.render(this, t));
    if (this.tab === "files" && this.files)
      return panel("ofc-files").child(this.tabs(t)).child(v_flex().flex_1().min_h(0).child(this.files.render(cx)));
    if (this.tab === "search" && this.files?.search)
      return panel("ofc-search").child(this.tabs(t)).child(this.filesHeader(t)).child(v_flex().flex_1().min_h(0).child(this.files.search.render(cx)));
    const history = this.tab === "history" && Boolean(this.root);
    const loading = this.tab === "history" ? "Loading history…" : "Loading changes…";
    const list = !history && this.root ? this.changesList(t).out : [];
    const graph = history && (this.history.commits.length
      ? this.historyView(t)
      : div().flex_1().p(12).text_color(t.dim).child(this.hasHead ? "Loading history…" : "No commits yet"));
    return panel("ofc").track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (this.showsCommit() && (e.keystroke === "cmd-enter" || e.keystroke === "ctrl-enter")) { this.commit(cx, false); cx.stop_propagation(); }
        // ⌘C on the panel (not while typing) copies the selected commit's hash.
        else if ((e.keystroke === "cmd-c" || e.keystroke === "ctrl-shift-c") && !this.typing && this.shown()?.area === "commit") { this.copyHash(this.shown(), cx); cx.stop_propagation(); }
        else if (e.key === "escape" && this.typing) { this.typing = false; this.handle.focus(); cx.stop_propagation(); cx.notify(); }
      })
      .child(this.tabs(t))
      .when(this.tab === "history" && Boolean(this.files), (e) => e.child(this.filesHeader(t)))
      .when(Boolean(this.root), (e) => e.child(this.toolbar(t)))
      .when(history, (e) => e.child(card(v_flex().flex_1().min_h(0).m(6), t).child(graph)))
      .when(!history, (e) => e.child(v_flex().id("ofc-list").flex_1().min_h(0).overflow_y_scrollbar().p(6).gap(6)
        .children(list)
        .when(!this.root, (el) => el.child(div().p(8).text_color(t.dim).child(this.error || (this.loading ? loading : "No folder"))))))
      .when(this.limited, (e) => e.child(div().px(12).py(4).text_size(11).text_color(t.dim).child(`Showing the first ${G.LIMIT.toLocaleString()} files`)))
      .when(Boolean(this.note), (e) => e.child(div().id("note").role("button").accessibility_label(`Dismiss: ${this.note}`).px(10).py(6).flex_none().border_t(1).border_color(t.border).text_size(11).text_color(t.ansi1).cursor_pointer().tooltip("Click to dismiss")
        .on_click((_e, cx) => { this.note = null; cx.notify(); }).child(this.note)))
      .when(this.showsCommit() && Boolean(this.root && this.branch), (e) => e.child(card(v_flex().id("commit-card").mx(6).mb(6).flex_none(), t).bg(t.chrome)
        .child(this.branchRow(t))
        .child(this.footer(t))
        .when(Boolean(this.last), (e) => e.child(this.lastCommit(t)))));
  }
}
