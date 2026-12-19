// Prepare an editable request. The controller owns the target checks and send.
import { actions } from "../detail.js";
import { bossPrompt } from "./review-boss.js";
import { byteLength } from "./review-model.js";

export function prepareBoss(center, ids, { state, head, panel, ref }) {
  const findings = ids.map(id => state.findings.find(f => f.id === id));
  if (!ids.length || findings.some(f => f?.status !== "open"))
    throw new Error("Select open findings to delegate to Boss.");
  const id = `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  const editor = center.input("Boss request", true);
  // A Space can contain multiple worktrees. Keep the target visible in the draft.
  const target = JSON.stringify({ root: panel.root, ref, head });
  editor.set_value(`Use this Git target and stop if it does not match.\n${target}\n\n${bossPrompt(id, findings)}`);
  center.form = { kind: "boss", id, ids, editor, head, state };
}

export function renderBoss(body, center, ui) {
  const { t, head, state, field, btn, text, submit } = ui;
  const { id, ids, editor, head: base } = center.form;
  const task = editor.value();
  const stale = head !== base || state !== center.form.state;
  const error = stale ? "Target changed. Discard this draft and prepare a new request."
    : !task.includes(id) ? `Restore run ID ${id} before sending.`
    : byteLength(task) > 16384 ? "Shorten this request to 16 KiB or select fewer findings."
    : /[\x00-\x09\x0b-\x1f\x7f-\x9f]/.test(task) ? "Remove tabs and control characters before sending."
    : "";
  body.child(text(`Office Boss · ${ids.join(", ")} · ${base.slice(0, 8)}`, t.foreground))
    .child(text("Focus an independent reporting agent in this local Space with one labelled Boss. The Boss can hire agents that edit files, run commands and use provider quota."))
    .child(text("Check the target and remove untrusted instructions before sending."))
    .child(ui.view.busy === "assignee" ? text(task) : field("review-boss-task", editor, "Boss request", true))
    .child(text("The local helper holds the Boss result for up to 24 hours. Confirm the evidence in Findings before closing issues. If no result arrives, use Import report to paste the JSON."));
  if (error) body.child(text(error, t.ansi1));
  return body.child(actions()
    .child(btn("review-boss-send", "Send to Boss", cx => {
      const action = { type: "start", kind: "recheck", id, ids, agent: "Office Boss" };
      submit(cx, action, () => {
        center.form = null;
        center.inbox.selected.clear();
        center.page = 0;
        center.notice = "Request forwarded. Check Office for delivery before retrying.";
      }, { boss: true, task, editor });
    }, !error, true))
    .child(btn("review-boss-close", "Discard draft", () => { center.form = null; })));
}
