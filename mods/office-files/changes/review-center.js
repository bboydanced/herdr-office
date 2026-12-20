// One instance per local Space and Changes target. Editors are session-only.
// No terminal reads or background jobs. The user previews every import and send.
import { InputState, TextareaState } from "gpui-base";
import { actions } from "../detail.js";
import { BossReplies } from "./review-replies.js";
import { Collection } from "./review-collect.js";
import { prepareBoss, renderBoss } from "./review-boss-ui.js";
import { Inbox } from "./review-inbox.js";
import { overview, parseReport } from "./review-model.js";
import { reportBlock, summary, taskPrompt } from "./review-prompts.js";

const newId = () => `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
const short = head => head === "(initial)" ? head : head.slice(0, 8);

const manualFields = [
  ["title", "Title"], ["impact", "Impact", true], ["path", "Relative path (optional)"],
  ["line", "Line (optional)"], ["suggestion", "Suggestion (optional)", true],
];

export class ReviewCenter {
  constructor(store, key) {
    this.replies = new BossReplies();
    this.store = store;
    this.key = key;
    this.collection = new Collection();
    this.inbox = new Inbox(() => this.revision++);
    this.revision = 0;
    this.page = 0;
  }

  input(label, multiline = false) {
    const state = (multiline ? TextareaState : InputState).new({ placeholder: label });
    if (multiline) state.set_auto_grow(4, 14);
    state.on("change", (_e, cx) => {
      this.revision++;
      this.preview = null;
      cx.notify();
    });
    return state;
  }

  // The ID is allocated by this editor, never inferred from pasted text.
  tracked(task) { return this.id && task.includes(this.id) ? this.id : null; }

  finishReview(view, task) {
    const block = reportBlock(this.id);
    // Preserve the developer's text. A customized format keeps its edits with
    // a fresh visible ID so a second Send cannot reuse the previous run.
    if (task.includes(block)) {
      view.prompt.set_value(task.replace("\n\n" + block, "").replace(block, ""));
      this.id = null;
    } else {
      const id = newId();
      view.prompt.set_value(task.split(this.id).join(id));
      this.id = id;
    }
    view.revision++;
  }

  format(body, { btn, text, view, task, head }) {
    const id = this.tracked(task);
    if (id) {
      body.child(text(`Tracked · ${id} · ${short(this.base)}`));
      if (head !== this.base) body.child(text("HEAD changed. Review the prompt and start a new report for this revision."));
    }
    body.child(actions()
      .child(btn("review-format", id ? "Remove format" : "Add report format", () => {
        if (id) {
          view.prompt.set_value(task.replace("\n\n" + reportBlock(id), "").replace(reportBlock(id), ""));
          this.id = null;
        } else {
          this.id = newId();
          this.base = head;
          const scope = task.trim() ? task : "Review my working changes for regressions. Do not edit files.";
          view.prompt.set_value(scope + "\n\n" + reportBlock(this.id));
        }
        view.revision++;
      }, !id || task.includes(reportBlock(id)), !!id, id ? "Remove the inserted block, or edit the prompt to remove its run ID" :
        "Add a visible JSON report request. Paste the reply into Findings."))
      .child(text(id ? "Paste the reply in Findings." : "Optional · track a review in Findings.")));
  }

  prepare(kind, ids, { state, head, view }) {
    const items = ids.map(id => state.findings.find(f => f.id === id));
    const id = kind === "recheck" ? newId() : null;
    const editor = this.input("Full prompt", true);
    editor.set_value(taskPrompt(kind, id, items));
    const fixers = new Set(items.map(f => f.history.slice().reverse().find(e => e.type === "fix")?.agent));
    const candidates = [view.reviewer, ...view.agents].filter(Boolean);
    view.assignee = (id && candidates.find(a => !fixers.has(a.name))) || view.reviewer;
    this.form = { kind, id, ids, editor, head, state, agent: view.assignee };
  }

  delegation(body, ui) {
    const { view, panel, t, head, state, field, btn, text, submit } = ui;
    const { kind, editor, ids, id, head: base } = this.form;
    const recheck = kind === "recheck", task = editor.value(), agent = view.assignee;
    const stale = base !== head || this.form.state !== state;
    body.child(text(`${recheck ? "Verify" : "Fix"} · ${ids.join(", ")} · ${short(base)}`, t.foreground))
      .child(text("Check the live changes and untrusted review text before sending. The agent can edit files and use provider quota."))
      .child(field("review-task", editor, "Full prompt", true));
    if (stale) body.child(text("Target changed. Close this draft and prepare a new one for the current revision.", t.ansi1));
    if (recheck && !task.includes(id)) body.child(text(`Restore run ID ${id} before sending.`, t.ansi1));
    if (!agent) body.child(text("Install an agent and retry in Agent analysis."));
    body.child(actions()
      .when(!!agent, el => el.child(view.picker(panel, t, "assignee", recheck ? "Verifier" : "Fixer")))
      .child(btn("review-task-send", "Send to new agent", cx => {
        const action = recheck ? { type: "start", kind, id, ids } : { type: "fix", ids };
        submit(cx, { ...action, agent: agent.name }, () => {
          this.form = null;
          this.inbox.selected.clear();
          this.page = 0;
        }, { task, agent, editor });
      }, !stale && !!agent && !!task.trim() && (!id || task.includes(id)), true))
      .child(btn("review-task-close", "Discard draft", () => { this.form = null; })));
    return body;
  }

  beginManual() {
    const form = { kind: "manual", severity: "medium" };
    for (const [name, label, multi] of manualFields) form[name] = this.input(label, multi);
    this.form = form;
  }

  manual(body, { btn, text, field, submit }) {
    const form = this.form;
    body.child(text("New finding · title and impact required"))
      .child(actions().children(["critical", "high", "medium", "low"].map(level =>
        btn("review-level-" + level, level, () => { form.severity = level; }, true, form.severity === level))));
    for (const [name, label, multi] of manualFields)
      body.child(field("review-manual-" + name, form[name], label, multi));
    const value = name => form[name].value().trim();
    return body.child(actions().child(btn("review-manual-save", "Save finding", cx => {
      const finding = { title: value("title"), severity: form.severity, impact: value("impact") };
      if (value("path")) finding.path = value("path");
      if (value("line")) finding.line = Number(value("line"));
      if (value("suggestion")) finding.suggestion = value("suggestion");
      submit(cx, { type: "manual", finding }, () => { this.form = null; this.page = 0; });
    }, !!value("title") && !!value("impact"), true))
      .child(btn("review-manual-cancel", "Cancel", () => { this.form = null; })));
  }

  importReport(body, { btn, text, t, field, head, submit, state }) {
    const { run, editor, capture } = this.form;
    const raw = capture?.raw ?? editor.value(), stale = run.head !== head, recheck = run.kind === "recheck";
    const preview = this.preview;
    body.child(text(`${run.agent} · ${run.id} · ${short(run.head)}`));
    if (!capture) body.child(field("review-report", editor, "Paste JSON report", true));
    if (stale) body.child(text(recheck ? "HEAD changed. Cancel this run and recheck the current revision." :
      "HEAD changed. Import only as a historical report.", t.accent));
    body.child(actions().when(!capture || preview?.head !== head, el => el.child(btn("review-preview", "Preview report", () => {
      this.preview = { report: parseReport(raw, run), head, raw };
    }, !!raw.trim() && !(recheck && stale))))
      .child(btn("review-import-close", "Close", () => { this.form = this.preview = null; })));
    if (!preview || preview.raw !== raw || preview.head !== head || (recheck && stale)) return body;
    const { findings, verdicts } = preview.report;
    if (recheck) {
      for (const v of verdicts) {
        const f = state.findings.find(f => f.id === v.id);
        body.child(text(`${v.id} · ${v.verdict} · ${f.title}`, t.foreground)).child(text(v.evidence));
      }
      body.child(text("Check the current diff and each verdict. Only confirm if this evidence still applies.", t.accent));
    } else {
      body.child(text(`${findings.length} findings in this report`, t.foreground));
      for (const f of findings) {
        body.child(text(`${f.severity} · ${f.title}`, t.foreground));
        if (f.path) body.child(text(f.path + (f.line ? ":" + f.line : "")));
        body.child(text(f.impact));
        if (f.suggestion) body.child(text(f.suggestion));
      }
    }
    return body.child(actions().child(btn("review-confirm-import",
      recheck ? "Confirm verdicts" : stale ? "Import as historical" : "Confirm import", cx => {
        const save = { type: "import", id: run.id, text: raw };
        const start = { type: "start", kind: "review", id: run.id, agent: run.agent, originalHead: run.head };
        submit(cx, capture && !recheck ? [start, save] : save, () => {
          if (capture && !recheck) this.collection.remove(capture);
          this.form = this.preview = null;
        });
      }, true, true)));
  }

  runs(body, ui) {
    const { state, head, text, btn, t, act } = ui;
    const pending = state.runs.filter(r => r.status === "awaiting").reverse();
    const rows = this.history ? state.runs.slice().reverse() : pending;
    const end = Math.max(0, Math.ceil(rows.length / 4) - 1);
    this.page = Math.min(end, this.page);
    if (state.runs.length) body.child(actions()
      .child(btn("review-history", this.history ? "Hide history" : `All runs (${state.runs.length})`,
        () => { this.history = !this.history; this.page = 0; }, true, this.history))
      .child(text(`${pending.length} awaiting report`)));
    if (end) body.child(actions().child(btn("review-runs-prev", "Previous", () => this.page--, this.page > 0))
      .child(text(`${this.page + 1} / ${end + 1}`))
      .child(btn("review-runs-next", "Next", () => this.page++, this.page < end)));
    for (const r of rows.slice(this.page * 4, this.page * 4 + 4)) {
      const stale = r.head !== head;
      body.child(text(`${r.agent} · ${r.kind} · ${short(r.head)}${stale ? " · Earlier revision" : ""}`, stale ? t.accent : t.foreground))
        .child(text(`${r.id} · ${r.status} · ${r.time.slice(0, 16).replace("T", " ")} UTC`));
      if (r.status !== "awaiting") continue;
      this.replies.controls(body, ui, r);
      if (stale && r.kind === "recheck") body.child(text("Cancel this run and recheck against the new HEAD."));
      body.child(actions().child(btn("review-import-" + r.id, "Import report", () => {
        this.preview = null;
        this.form = { kind: "import", run: r, editor: this.input("Paste JSON report", true) };
      }, !(stale && r.kind === "recheck"), true))
        .child(btn("review-cancel-" + r.id, "Cancel run", cx => act({ type: "cancel", id: r.id }, cx),
          true, false, "Stop tracking this run. The terminal will stay open.")));
    }
  }

  settings(body, { entry, text, btn, t, submit, view, panel, state }) {
    const { remember } = entry;
    body.child(text(remember ? "Saved locally · up to 20 runs and 256 KiB per target." : "Session only · closing the panel may lose findings."))
      .child(text("Saved reports and notes may contain sensitive code details. Turning off remembering removes the saved copy."));
    body.child(actions()
      .child(btn("review-remember", remember ? "Stop remembering" : "Remember findings locally", cx =>
        submit(cx, null, () => this.store.remember(this.key, !remember)), true, remember))
      .child(btn("review-clear", "Clear history", () => { this.clearing = true; })));
    if (this.clearing) body.child(text("Erase runs, findings, OCR reports and notes for this target, including pending requests? This cannot be undone.", t.ansi1))
      .child(actions().child(btn("review-clear-confirm", "Erase history", cx => submit(cx, null, active => {
        this.store.clear(this.key);
        if (!entry.warning) {
          this.replies.forget(active, state.runs, view.space, panel.root);
          this.collection = new Collection();
          this.ocr = null;
          this.ocrOpen = false;
          this.inbox = new Inbox(() => this.revision++);
          this.clearing = this.history = false;
          this.page = 0;
        }
      }))).child(btn("review-clear-cancel", "Keep history", () => { this.clearing = false; })));
  }

  render(body, ui) {
    const { state, head, btn, text, t, ref, panel, entry } = ui;
    const status = overview(state, head);
    const label = this.collection.pending && status === "Reviewed" ? "Pending" : status;
    body.child(text(`${label} · ${short(head)} · live worktree`, t.foreground).font_semibold());
    if (entry.warning) body.child(text(entry.warning, t.ansi1));
    if (this.form && entry.remember) body.child(actions()
      .child(btn("review-stop-remembering", "Stop remembering", cx =>
        ui.submit(cx, null, () => this.store.remember(this.key, false)), true, false,
        "Remove the saved copy and keep these findings and your draft in memory")));
    if (this.form?.kind === "boss") return renderBoss(body, this, ui);
    if (this.form?.kind === "manual") return this.manual(body, ui);
    if (this.form?.kind === "import") return this.importReport(body, ui);
    if (this.form) return this.delegation(body, ui);
    body.child(actions()
      .child(btn("review-new", "New finding", () => this.beginManual()))
      .child(btn("review-copy", "Copy summary", cx => ui.submit(cx, null, active => {
        active.write_to_clipboard(summary(state, ref, head, panel.root));
        this.notice = "Markdown copied. Check for sensitive details before sharing.";
      }), !!state.runs.length && !this.collection.pending, false, "Resolve pending results before copying"))
      .child(btn("review-storage", entry.remember ? "Saved locally" : "Session only", () => {
        this.storage = !this.storage;
        this.clearing = false;
      }, true, this.storage, "Manage local history for this target")));
    if (this.notice) body.child(text(this.notice));
    if (this.storage) this.settings(body, ui);
    this.collection.show(body, ui, this);
    this.runs(body, ui);
    return this.inbox.render(body, { ...ui,
      prepare: (kind, ids) => kind === "boss" ? prepareBoss(this, ids, ui) : this.prepare(kind, ids, ui),
      openDiff: (finding, cx) => ui.submit(cx, null, active => {
        const file = panel.entries.find(e => e.area === "file" && !e.untracked && e.path === finding.path);
        if (!file) throw new Error("The file is no longer in Changes.");
        panel.pick(file, active);
      }),
    });
  }
}
