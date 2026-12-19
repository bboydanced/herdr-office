// A target owns its own filters, selection and dismissal draft. Only the
// controller can save changes, pick a diff or prepare an agent prompt.
import { InputState, v_flex } from "gpui-base";
import { actions } from "../detail.js";
import { duplicates } from "./review-model.js";

const levels = ["critical", "high", "medium", "low"];
const status = {
  open: "Open", requested: "Fix requested", pending: "Pending verification",
  verified: "Verified", dismissed: "Dismissed",
};
const selectable = f => f.status === "open" || f.status === "requested";
const location = f => f.path ? f.path + (f.line ? `:${f.line}` : "") : "No file";
const plain = text => text.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, " ");
const sortFindings = (a, b) => levels.indexOf(a.severity) - levels.indexOf(b.severity) ||
  (a.path ?? "").localeCompare(b.path ?? "") || (a.line || 0) - (b.line || 0);

export class Inbox {
  constructor(changed) {
    this.filters = {};
    this.selected = new Set();
    this.page = 0;
    this.file = InputState.new({ placeholder: "Filter by file…" });
    this.file.on("change", (_e, cx) => { this.page = 0; cx.notify(); });
    this.reason = InputState.new({ placeholder: "Reason for dismissal" });
    this.reason.on("change", (_e, cx) => { changed(); cx.notify(); });
  }

  filter({ btn, panel }, key, label, choices, name = v => v) {
    const value = this.filters[key];
    const caption = value ? name(value) : label;
    return btn(`review-filter-${key}`, `${caption.length > 18 ? caption.slice(0, 17) + "…" : caption} ▾`, cx => {
      panel.menu([null, ...choices].map(option => ({
        label: option ? name(option) : `Any ${key}`, check: option === (value || null),
        run: () => { this.filters[key] = option; this.page = 0; },
      })), cx, 260, label.toUpperCase());
    }, true, !!value, `${label} · ${caption}`);
  }

  render(body, ui) {
    const { state, t, text, field, btn, prepare } = ui;
    const all = state.findings;
    if (!all.length) return body.child(text("No findings yet. Import a report or add a finding."));

    const runs = new Map(state.runs.map(r => [r.id, r]));
    const agents = [...new Set(all.map(f => runs.get(f.run).agent))];
    const open = all.filter(f => f.status === "open");
    const dismissed = all.filter(f => f.status === "dismissed").length;
    if (this.dismissing && !open.some(f => f.id === this.dismissing)) this.dismissing = null;
    body.child(text("Open · " + levels.map(level => `${open.filter(f => f.severity === level).length} ${level}`).join(" · "), t.foreground))
      .when(!!dismissed, el => el.child(text(`Dismissed · ${dismissed}`)))
      .child(actions()
        .child(this.filter(ui, "status", "Status", Object.keys(status), key => status[key]))
        .child(this.filter(ui, "run", "Run", [...new Set(all.map(f => f.run))]))
        .child(this.filter(ui, "reviewer", "Reviewer", agents)))
      .child(field("review-filter-file", this.file, "Filter by file"));

    const { status: wanted, run, reviewer } = this.filters;
    const file = this.file.value().trim().toLowerCase();
    const rows = all.filter(f => (!wanted || f.status === wanted) && (!run || f.run === run) &&
      (!reviewer || runs.get(f.run).agent === reviewer) && (!file || f.path?.toLowerCase().includes(file))).sort(sortFindings);

    // Keep selections across pages, but never send a hidden or closed finding.
    const chosen = rows.filter(f => this.selected.has(f.id) && selectable(f));
    const ids = chosen.map(f => f.id);
    this.selected = new Set(ids);
    if (ids.length) {
      const allOpen = chosen.every(f => f.status === "open");
      body.child(text(`Selected · ${ids.join(", ")}`, t.accent))
        .child(actions()
          .child(btn("review-prepare-fix", "Prepare fix", cx => prepare("fix", ids, cx),
            allOpen, true, "Only open findings can be assigned a fix"))
          .child(btn("review-request-recheck", "Request recheck", cx => prepare("recheck", ids, cx)))
          .child(btn("review-boss", "Delegate to Boss", cx => prepare("boss", ids, cx),
            allOpen, false, "Preview a request for this Space's Boss to fix and verify open findings"))
          .child(btn("review-clear-selection", "Clear", () => this.selected.clear())));
    }
    if (!rows.length) return body.child(text("No findings match these filters."));
    const size = 8, last = Math.ceil(rows.length / size) - 1;
    this.page = Math.max(0, Math.min(this.page, last));
    if (last) body.child(actions()
      .child(btn("review-previous", "Previous", () => this.page--, this.page > 0))
      .child(text(`${this.page + 1} / ${last + 1}`))
      .child(btn("review-next", "Next", () => this.page++, this.page < last)));
    for (const f of rows.slice(this.page * size, (this.page + 1) * size))
      body.child(this.row(ui, f, runs.get(f.run)));
    return body;
  }

  row(ui, f, run) {
    const { t, text, btn, panel, openDiff, act, head } = ui;
    const { id } = f, expanded = this.expanded === id, selected = this.selected.has(id);
    const tone = f.severity === "critical" ? t.ansi1 : f.severity === "high" ? t.accent : t.muted;
    const card = v_flex().id(`review-finding-${id}`).flex_none().min_w(0).p(7).gap(4)
      .border_1().border_color(selected ? t.accent : t.border).rounded(t.glass ? 11 : 6).bg(t.tag)
      .child(actions().child(text(`${id} · ${f.severity}`, tone).font_semibold()).child(text(status[f.status])))
      .child(text(plain(f.title), t.foreground).font_semibold().when(!expanded, el => el.truncate().tooltip(plain(f.title))))
      .child(text(location(f)).truncate().tooltip(location(f)));
    const tools = actions().child(btn(`review-details-${id}`, expanded ? "Less" : "Details", () => {
      this.expanded = expanded ? null : id;
      this.history = 0;
      this.matchPage = 0;
    }, true, expanded, `${expanded ? "Collapse" : "Expand"} ${id}`));
    if (selectable(f)) tools.child(btn(`review-select-${id}`, selected ? "Selected" : "Select",
      () => selected ? this.selected.delete(id) : this.selected.add(id), true, selected, `${selected ? "Deselect" : "Select"} ${id}`));
    const diff = f.path && panel.entries.some(e => e.area === "file" && !e.untracked && e.path === f.path);
    if (diff) tools.child(btn(`review-diff-${id}`, "Diff", cx => openDiff(f, cx), true, false, `Show Changes diff for ${f.path}`));
    card.child(tools);
    if (!expanded) return card;
    const source = `${run.id} · ${run.agent} · ${run.head.slice(0, 7)}`;
    card.child(text(run.head === head ? source : `${source} · Earlier revision`, run.head === head ? t.muted : t.accent))
      .child(text(`Impact · ${plain(f.impact)}`, t.foreground));
    if (f.status === "verified" && f.history.slice().reverse().find(event => event.type === "verified")?.head !== head)
      card.child(text("Verified on an earlier revision. Reopen to request another check.", t.accent));
    if (f.suggestion) card.child(text(`Suggestion · ${plain(f.suggestion)}`));
    if (f.path && !diff) card.child(text("Diff unavailable. Only exact, tracked paths in current Changes can open here."));
    if (f.links.length) card.child(text(`Linked · ${f.links.join(", ")}`));
    const matches = duplicates(ui.state, f);
    if (matches.length) {
      const pages = Math.ceil(matches.length / 4);
      this.matchPage %= pages;
      const start = this.matchPage * 4;
      card.child(text("Possible duplicates · Linking keeps both reports."))
        .child(actions().children(matches.slice(start, start + 4).map(other => btn(`review-link-${other.id}`, `Link ${other.id}`,
          cx => act({ type: "link", id, other: other.id }, cx), true, false, `${other.run} · ${plain(other.title)}`)))
          .when(pages > 1, el => el.child(btn("review-more-matches", `More · ${this.matchPage + 1}/${pages}`, () => this.matchPage++))));
    }
    this.showHistory(card, f, ui);
    if (f.status === "open") this.dismiss(card, id, ui);
    else if (f.status !== "pending") card.child(actions().child(btn(`review-reopen-${id}`, "Reopen", cx => act({ type: "reopen", id }, cx))));
    return card;
  }

  dismiss(card, id, { btn, field, act }) {
    if (this.dismissing !== id) {
      card.child(actions().child(btn(`review-dismiss-${id}`, "Dismiss…", () => {
        this.dismissing = id;
        this.reason.set_value("");
      })));
      return;
    }
    const note = this.reason.value().trim();
    card.child(field("review-reason", this.reason, "Reason for dismissal"))
      .child(actions()
        .child(btn("review-confirm-dismiss", "Confirm dismissal", cx => {
          if (this.dismissing === id && this.expanded === id && this.reason.value().trim() === note)
            act({ type: "dismiss", id, note }, cx);
        }, !!note))
        .child(btn("review-cancel-dismiss", "Cancel", () => { this.dismissing = null; })));
  }

  showHistory(card, f, { text, btn }) {
    const count = f.history.length, end = count - this.history;
    for (const event of f.history.slice(Math.max(0, end - 4), end).reverse()) {
      const stamp = event.time.slice(0, 16).replace("T", " ") + " UTC";
      card.child(text([stamp, event.type, event.run, event.agent, event.head.slice(0, 7)].filter(Boolean).join(" · ")));
      if (event.note) card.child(text(plain(event.note)));
    }
    if (count > 4) card.child(actions()
      .child(btn("review-history-newer", "Newer", () => { this.history -= 4; }, this.history > 0))
      .child(btn("review-history-older", "Older", () => { this.history += 4; }, end > 4)));
  }
}
