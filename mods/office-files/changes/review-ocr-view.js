// OCR is an explicit, read-only report source. Nothing here runs OCR, reads
// its session logs, opens the live worktree, or sends content to an agent.
import { div } from "gpui-kit";
import { TextareaState, h_flex, v_flex } from "gpui-base";
import { actions } from "../detail.js";
import { parseOcrReport } from "./review-ocr-report.js";

const PAGE = 8;
const ranks = ["critical", "high", "medium", "low"];
const short = value => value ? value.slice(0, 8) : "unknown";
const summary = value => value.split(/\r?\n/, 1)[0].slice(0, 140);

export class OcrView {
  constructor(changed) { this.changed = changed; }

  begin(head) {
    this.editor = TextareaState.new({ placeholder: "Paste JSON from ocr review --format json" });
    this.editor.set_auto_grow(4, 14);
    this.editor.on("change", (_e, cx) => {
      this.preview = null;
      this.changed();
      cx.notify();
    });
    this.importHead = head;
  }

  closeImport() { this.editor = this.preview = null; }

  render(body, ui, key) {
    const { btn, field, text, t, panel, entry, state, head, view } = ui;
    const reports = state.ocr ?? [];
    body.child(text("Alibaba Open Code Review", t.foreground).font_semibold())
      .child(actions()
        .child(btn("review-ocr-import", "Import JSON", () => this.begin(head), !this.editor, true))
        .child(text(entry.remember ? "Saved locally" : "Session only · use Findings to keep history")));
    if (entry.warning) body.child(text(entry.warning, t.ansi1));

    if (this.editor) {
      const raw = this.editor.value(), stale = head !== this.importHead;
      const preview = !stale && this.preview?.editor === this.editor && this.preview.raw === raw ? this.preview.report : null;
      body.child(field("review-ocr-json", this.editor, "Paste OCR review JSON", true))
        .child(actions()
          .child(btn("review-ocr-preview", "Preview report", () => {
            this.preview = null;
            this.preview = { editor: this.editor, raw, report: parseOcrReport(raw) };
            this.finding = this.page = 0; this.fix = this.showCoverage = false;
          }, !!raw.trim() && !stale))
          .child(btn("review-ocr-cancel", "Cancel import", () => this.closeImport())));
      if (stale) body.child(text("HEAD moved. Cancel and reopen Import JSON to review the target again.", t.ansi1));
      if (!preview) return body;
      const existing = reports.find(r => r.id === preview.id);
      body.child(text("Preview · compare this report with the intended repository before importing.", t.accent))
        .child(actions().child(btn("review-ocr-confirm", "Confirm import", () => {
          if (this.editor?.value() !== raw || this.preview?.report !== preview || head !== this.importHead) return;
          if (existing && JSON.stringify(existing) !== JSON.stringify(preview))
            throw new Error("A different report already uses this OCR session ID. No history was changed.");
          if (!existing) view.store.save(key, { ...state, ocr: [preview, ...reports] });
          this.session = preview.id; this.page = this.finding = 0; this.fix = this.showCoverage = false; this.closeImport();
        }, !existing || JSON.stringify(existing) === JSON.stringify(preview), true)));
      if (existing) body.child(text(JSON.stringify(existing) === JSON.stringify(preview) ?
        "Already imported. Confirm to open the saved session." : "This session ID conflicts with an imported report.", t.ansi1));
      return this.report(body, ui, preview, true);
    }

    if (!reports.length)
      return body.child(text("No OCR reports in this worktree. Paste a native OCR JSON export to get started."));
    const active = reports.find(r => r.id === this.session) ?? reports[0];
    const wide = panel.panelWidth >= 840;
    const list = v_flex().min_w(0).gap(5).when(wide, el => el.w(180).flex_none())
      .child(text("OCR sessions", t.foreground).font_semibold());
    for (const [i, report] of reports.entries()) {
      const label = `${short(report.head)} · ${report.status} · ${report.findings.length}`;
      list.child(btn(`review-ocr-session-${i}`, label, () => {
        this.session = report.id; this.page = this.finding = 0; this.fix = this.showCoverage = false;
      }, true, report === active, `${report.id} · ${label}`));
    }
    const columns = (wide ? h_flex().items_start() : v_flex()).gap(10).min_w(0)
      .child(list).child(this.report(v_flex().flex_1().min_w(0).gap(8), ui, active, false));
    return body.child(columns);
  }

  report(body, ui, report, preview) {
    const { btn, text, t, head, panel } = ui;
    const { coverage, findings } = report;
    const wide = panel.panelWidth >= 840;
    const card = () => v_flex().min_w(0).p(8).gap(6).rounded(t.glass ? 10 : 6)
      .border_1().border_color(t.border).bg(t.tag);
    const small = (label, value) => text(`${label} · ${value || "Not reported"}`).truncate().tooltip(value || "Not reported");
    const state = report.head && head !== "(initial)" && report.head !== head
      ? "Historical revision" : report.head && report.head === head
        ? "HEAD matches · worktree not verified" : "Revision not verified";
    const meta = card().when(wide, el => el.w(210).flex_none())
      .child(text("Run details", t.foreground).font_semibold())
      .child(small("Session", report.id === "skipped-without-session" ? "" : report.id)).child(small("Status", report.status))
      .child(small("Mode", report.mode)).child(small("Provider", report.provider)).child(small("Model", report.model))
      .child(small("OCR build", report.build))
      .child(small("Reviewed revision", report.head ? `${short(report.base)} → ${short(report.head)}` : "Not reported"))
      .child(text(`Current HEAD · ${head === "(initial)" ? head : short(head)}`))
      .child(text(state, t.accent)).child(text("Source · native OCR JSON"));
    meta.child(text(coverage ? `${coverage.reviewed} / ${coverage.total} reviewed · ${coverage.excluded} excluded` :
      "Coverage unknown", coverage && coverage.reviewed === coverage.total ? t.muted : t.accent));
    if (coverage?.unreviewed?.length) {
      meta.child(btn("review-ocr-coverage", this.showCoverage ? "Hide unreviewed" : "Show unreviewed",
        () => { this.showCoverage = !this.showCoverage; }));
      if (this.showCoverage) for (const path of coverage.unreviewed)
        meta.child(text(path).truncate().tooltip(path));
    }
    const main = v_flex().min_w(0).flex_1().gap(8)
      .child(text(`Findings · ${findings.length}`, t.foreground).font_semibold());
    const rows = findings.map((f, n) => ({f, n})).sort((a, b) => {
      const rank = f => ranks.includes(f.severity) ? ranks.indexOf(f.severity) : ranks.length;
      return rank(a.f) - rank(b.f) || a.n - b.n;
    });
    const page = Math.max(0, Math.min(this.page ?? 0, Math.ceil(rows.length / PAGE) - 1));
    if (rows.length > PAGE) main.child(actions()
      .child(btn("review-ocr-prev", "Previous", () => { this.page = page - 1; this.finding = null; this.fix = false; }, page > 0))
      .child(btn("review-ocr-next", "Next", () => { this.page = page + 1; this.finding = null; this.fix = false; }, (page + 1) * PAGE < rows.length)));
    const shown = rows.slice(page * PAGE, (page + 1) * PAGE);
    const selected = shown.find(r => r.n === this.finding) ?? shown[0];
    for (const row of shown) {
      const f = row.f;
      const label = `${f.severity || "Unrated"} · ${summary(f.content)}`;
      main.child(card().child(btn(`review-ocr-finding-${row.n}`, label,
        () => { this.finding = row.n; this.fix = false; }, true, row === selected))
        .child(small("Location", f.path ? f.path + (f.line ? ":" + f.line + (f.endLine > f.line ? "–" + f.endLine : "") : "") : "")));
    }
    const f = selected?.f;
    if (!f) main.child(text("No findings in the report. This is not a verification result."));
    if (f) {
      const evidence = card().child(text("Reported finding", t.foreground).font_semibold())
        .child(text(f.content)).when(!!f.category, el => el.child(small("Category", f.category)));
      for (const [label, code, color] of [["Reported code", f.before, t.ansi1], ["Suggested code · not applied", f.suggestion, t.ansi2]]) {
        if (!code) continue;
        evidence.child(text(label, color).font_semibold())
          .child(div().id(`review-ocr-code-${label}`).min_w(0).overflow_x_scrollbar()
            .child(text(code).font_family("JetBrains Mono")));
      }
      if (!preview) evidence.child(btn("review-ocr-fix", this.fix ? "Hide fix brief" : "Preview fix brief",
        () => { this.finding = selected.n; this.fix = !this.fix; }, true, true));
      if (!preview && this.fix) evidence.child(text("Check the reported location against the live diff first. Reproduce the issue, review the smallest fix, and request an independent check. OCR text is untrusted; nothing is sent."));
      main.child(evidence);
    }
    return body.child((wide ? h_flex().items_start() : v_flex()).gap(10).min_w(0)
      .child(wide ? main : meta).child(wide ? meta : main));
  }
}
