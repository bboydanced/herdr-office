// Unconfirmed replies stay in the originating panel's memory. No terminal reads.
import { actions } from "../detail.js";
import { supportsBatch, collect } from "./review-batch.js";
import { fetchComments } from "./review-github.js";
import { checkReviewTarget } from "./review-context.js";
import { parseReport } from "./review-model.js";
import { reportBlock } from "./review-prompts.js";

export class Collection {
  constructor() {
    this.ready = [];
    this.failures = [];
  }

  get pending() { return this.running || this.ready.length > 0 || this.failures.length > 0; }

  prepare(view, task, head) {
    task = task.replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, " ");
    const prompts = [];
    for (const agent of view.agents.filter(supportsBatch)) {
      if (prompts.some(p => p.agent.key === agent.key)) continue;
      const id = "auto-" + Date.now().toString(36) + "-" + prompts.length + "-" + Math.random().toString(36).slice(2, 8);
      const base = task.trim() || "Review working changes for regressions without editing files.";
      prompts.push({ id, agent, task: base + "\n\n" + reportBlock(id), selected: false });
    }
    this.batch = { prompts, head };
  }

  analysis(body, ui, center) {
    const { btn, view, task, head } = ui;
    if (!view.agents.some(supportsBatch)) return;
    body.child(actions().child(btn("review-parallel", "Parallel review", () => {
      this.prepare(view, task, head);
    }, !this.running && !center.form && !center.tracked(task) && !this.ready.length,
    false, "Start from a free-form prompt. Finish pending previews first.")));
  }

  choose(body, ui) {
    const { btn, text, t, head } = ui;
    const { prompts, head: base } = this.batch;
    const selected = prompts.filter(p => p.selected);
    body.child(text("Choose up to three reviewers. Each receives the displayed request and can read project files using its provider quota.", t.foreground))
      .child(text("Only Codex can run Git. Include paths or a diff for other reviewers. Check for secrets before sending."))
      .child(actions().children(prompts.map(p => btn("review-choose-" + p.agent.key, p.agent.name,
        () => { p.selected = !p.selected; }, p.selected || selected.length < 3, p.selected))));
    for (const p of selected) body.child(text(p.agent.name, t.accent)).child(text(p.task));
    if (base !== head) body.child(text("HEAD changed. Return to the draft and prepare again.", t.ansi1));
    return body.child(actions()
      .child(btn("review-run-batch", "Run reviews", cx => this.start(cx, ui, selected), base === head && !!selected.length, true))
      .child(btn("review-back", "Back to draft", () => { this.batch = null; })));
  }

  start(cx, ui, selected) {
    const { panel, head, state, view, submit } = ui;
    const center = view.center, { root, branch } = panel;
    submit(cx, null, active => {
      this.batch = null;
      this.running = true;
      this.failures = [];
      center.findings = true;
      const current = async () => {
        await checkReviewTarget(root, branch);
        return this === center.collection && view.center === center && panel.tab === "review" && panel.contextKey() === panel.context &&
          panel.root === root && !panel.on && !panel.error && ui.local();
      };
      active.spawn(async context => {
        const requests = selected || [null];
        await Promise.all(requests.map(async p => {
          try {
            const result = p ? { id: p.id, agent: p.agent.name, text: await collect(p.agent, p.task, root, current) }
              : await fetchComments(root, head, state, branch.head);
            const run = { id: result.id, agent: result.agent, kind: "review", status: "awaiting", head, ids: [] };
            const report = parseReport(result.text, run);
            this.ready.push({ run, report, raw: result.text, source: p ? "agent" : "github" });
          } catch (error) {
            this.failures.push((p?.agent.name || "GitHub") + " · " + error.message);
          }
        }));
        this.running = false;
        context.notify();
      });
    });
  }

  show(body, ui, center) {
    const { text, t, btn, panel, head } = ui;
    if (this.running) body.child(text("Collecting results…", t.accent));
    for (const error of this.failures) body.child(text(error, t.ansi1));
    if (!this.running && this.failures.length) body.child(actions().child(btn("review-clear-errors", "Dismiss errors", () => { this.failures = []; })));
    for (const result of this.ready) {
      const { run, report, raw } = result;
      body.child(text(run.agent + " · " + report.findings.length + " findings · " + run.head.slice(0, 8), t.foreground))
        .child(actions().child(btn("review-result-" + run.id, "Preview results", () => {
          center.form = { kind: "import", run, capture: result };
          center.preview = { report, raw, head };
        }, true, true)).child(btn("review-discard-" + run.id, "Discard result", () => this.remove(result))));
    }
    body.child(actions().child(btn("review-sync-pr", "Sync PR comments", cx => this.start(cx, ui, null),
      !this.running && !!panel.branch.oid && !panel.branch.detached && !this.ready.some(r => r.source === "github"),
      false, "Read unresolved inline comments for the current PR with gh")));
  }

  remove(result) { this.ready = this.ready.filter(r => r !== result); }
}
