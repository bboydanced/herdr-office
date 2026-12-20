// Reuse the active Review refresh. Never poll terminal screens or run a timer.
import { spaces } from "herdr";
import { readVerdict, dropVerdict } from "./review-boss.js";
import { parseReport } from "./review-model.js";
import { actions } from "../detail.js";

const pending = run => run.kind === "recheck" && run.agent === "Office Boss" &&
  run.status === "awaiting" && /^b-[a-z0-9-]+$/.test(run.id);
const expired = run => Date.now() - Date.parse(run.time) >= 86400000;

export class BossReplies {
  constructor() {
    this.results = new Map();
    this.next = 0;
    this.cursor = 0;
  }

  refresh(panel, view, cx, requested) {
    if (this.reading || (!requested && Date.now() < this.next)) return;
    const { root, branch, contextVersion } = panel;
    const { center, space, store, key } = view;
    const head = branch.oid ?? "(initial)";
    const state = () => store.get(key).state;
    const active = () => view.center === center && !center.ocrOpen && panel.screen() === "review" && !panel.on &&
      panel.root === root && panel.contextVersion === contextVersion && panel.contextKey() === panel.context &&
      panel.draftTarget === view.target && panel.branch?.oid === branch.oid &&
      spaces().some(s => s.active && !s.machine && s.id === space);
    if (!active()) return;
    const runs = state().runs.filter(r => pending(r) && r.head === head && !expired(r) &&
      !this.results.has(r.id) && (!requested || requested === r.id));
    if (!runs.length) return;
    const run = runs[requested ? 0 : this.cursor++ % runs.length];
    this.next = Date.now() + 9500;
    this.reading = run.id;
    cx.spawn(async cx => {
      try {
        const raw = await readVerdict(run.id, space, root, head);
        if (!active() || !state().runs.some(r => r.id === run.id && pending(r))) return;
        if (raw) {
          this.results.set(run.id, { raw, report: parseReport(raw, run) });
          this.message = null;
        } else if (requested) this.message = { id: run.id, text: "No reply yet. Check again later or import manually." };
      } catch {
        this.message = { id: run.id, text: "Cannot load a valid Boss report. Check the reply or import manually." };
      } finally {
        this.reading = null;
        cx.notify();
      }
    });
  }

  controls(body, ui, run) {
    if (!pending(run) || run.head !== ui.head) return;
    const { view, panel, text, btn } = ui;
    const result = this.results.get(run.id);
    if (expired(run) && !result) {
      body.child(text("Reply window expired. Import manually or request a fresh check."));
      return;
    }
    if (this.message?.id === run.id) body.child(text(this.message.text));
    body.child(actions().child(result ?
      btn("review-verdict-" + run.id, "Preview verdicts", () => {
        view.center.form = { kind: "import", run, capture: result };
        view.center.preview = { ...result, head: run.head };
      }, true, true) :
      btn("review-check-" + run.id, this.reading === run.id ? "Checking…" : "Check reply",
        cx => this.refresh(panel, view, cx, run.id), !this.reading)));
  }

  forget(cx, runs, space, root) {
    const remove = runs.filter(pending);
    if (!remove.length) return;
    for (const r of remove) this.results.delete(r.id);
    cx.spawn(async () => {
      for (const r of remove) await dropVerdict(r.id, space, root, r.head).catch(() => {});
    });
  }
}
