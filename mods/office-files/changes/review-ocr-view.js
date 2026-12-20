// OCR is an explicit, read-only report source. Only session inspection
// subcommands are permitted; there is no review execution or polling.
import { div } from "gpui-kit";
import { exec } from "herdr";
import { TextareaState, h_flex, v_flex } from "gpui-base";
import { actions } from "../detail.js";
import { parseOcrReport } from "./review-ocr-report.js";
import { canCompareOcrSessions, canInspectOcrSession, ocrSessionReport, parseOcrComparison, parseOcrSessions } from "./review-ocr-session-data.js";

const SESSION_LIMIT = 12;
async function readSession(root, command, tail) {
  const result = await exec("ocr", ["session", command, "--repo", root, "--json", ...tail],
    { cwd: root, on: null, timeout: 8000 });
  if (result?.code !== 0 || typeof result.stdout !== "string")
    throw new Error("Could not read OCR sessions. Check that a compatible ocr is available or use Import JSON.");
  return result.stdout;
}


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

  closeSaved() { this.saved = null; }

  browse(cx, ui) {
    const picker = this.saved = { head: ui.head, loading: true };
    this.fetchSaved(cx, ui, picker, async current => {
      const raw = await readSession(ui.root, "list", ["--limit", String(SESSION_LIMIT)]);
      if (current()) picker.rows = parseOcrSessions(raw, ui.root).slice(0, SESSION_LIMIT);
    });
  }

  fetchSaved(cx, ui, picker, read) {
    const current = () => this.saved === picker && ui.ocrScope();
    cx.spawn(async cx => {
      if (!current()) return;
      try { await read(current); }
      catch {
        if (current()) picker.error = "Could not read this OCR session. Check the CLI version or use Import JSON.";
      } finally {
        if (this.saved === picker) {
          picker.loading = false;
          this.changed();
          cx.notify();
        }
      }
    });
  }

  chooseSaved(cx, ui, picker, row) {
    if (this.saved !== picker || picker.loading || !canInspectOcrSession(row)) return;
    picker.loading = true;
    picker.error = picker.report = picker.comparison = null;
    this.fetchSaved(cx, ui, picker, async current => {
      const show = await readSession(ui.root, "show", ["--", row.id]);
      if (!current()) return;
      const comments = await readSession(ui.root, "comments", ["--", row.id]);
      if (!current()) return;
      picker.report = parseOcrReport(ocrSessionReport(row, show, comments, ui.root));
      this.page = this.finding = 0;
      this.fix = this.showCoverage = false;
    });
  }

  compareSaved(cx, ui, picker, before, after) {
    if (this.saved !== picker || picker.loading || !canCompareOcrSessions(before, after)) return;
    picker.loading = true;
    picker.error = picker.comparison = null;
    this.fetchSaved(cx, ui, picker, async current => {
      const raw = await readSession(ui.root, "compare", ["--", before.id, after.id]);
      if (current()) picker.comparison = { before, after, groups: parseOcrComparison(raw, before, after), selected: 0 };
    });
  }

  confirm(body, ui, key, preview, valid) {
    const { btn, text, t, state, view } = ui;
    const reports = state.ocr ?? [];
    const existing = reports.find(r => r.id === preview.id);
    const equal = existing && JSON.stringify(existing) === JSON.stringify(preview);
    body.child(text("Preview · compare this report with the intended repository before importing.", t.accent))
      .child(actions().child(btn("review-ocr-confirm", "Confirm import", () => {
        if (!valid() || (existing && !equal)) return;
        if (!existing) view.store.save(key, { ...state, ocr: [preview, ...reports] });
        this.session = preview.id;
        this.page = this.finding = 0;
        this.fix = this.showCoverage = false;
        this.closeImport();
        this.closeSaved();
      }, !existing || equal, true)));
    if (existing) body.child(text(equal ? "Already imported. Confirm to open the saved session." :
      "This session ID conflicts with an imported report.", t.ansi1));
    return this.report(body, ui, preview, true);
  }

  renderSaved(body, ui, key, picker) {
    const { btn, text, t, head } = ui;
    const stale = picker.head !== head;
    body.child(text("Saved OCR sessions · current repository", t.foreground).font_semibold())
      .child(actions()
        .child(btn("review-ocr-saved-refresh", "Refresh sessions", cx => this.browse(cx, ui), !picker.loading))
        .child(btn("review-ocr-saved-close", "Close sessions", () => this.closeSaved())));
    if (stale) return body.child(text("HEAD moved. Refresh sessions to browse again.", t.ansi1));
    if (picker.loading) return body.child(text("Reading local OCR session data…"));
    if (picker.error) body.child(text(picker.error, t.ansi1));
    const rows = picker.rows ?? [];
    if (!rows.length && !picker.error) body.child(text("No supported saved OCR review sessions found."));
    for (const [i, row] of rows.entries()) {
      const caption = [row.date?.slice(0, 16).replace("T", " "), row.branch,
        row.status === "running" ? "Running" : row.status === "aborted" ? "Interrupted" : row.status,
        row.progress && row.progress + " reviewed"].filter(Boolean).join(" · ");
      body.child(actions()
        .child(btn(`review-ocr-saved-${i}`, row.id.slice(0, 12), cx => this.chooseSaved(cx, ui, picker, row),
          canInspectOcrSession(row), picker.report?.id === row.id, row.id))
        .child(text(caption).truncate().tooltip(caption)));
    }
    if (!picker.report) return body;
    const preview = picker.report;
    const i = rows.findIndex(row => row.id === preview.id), after = rows[i];
    const before = rows.slice(i + 1).find(row => canCompareOcrSessions(row, after));
    if (before) body.child(actions().child(btn("review-ocr-compare", "Compare to previous",
      cx => this.compareSaved(cx, ui, picker, before, after), true, false, `${before.id} → ${after.id}`)));
    const c = picker.comparison;
    if (c) {
      const names = ["New", "Still present", "Not repeated", "Not reviewed"];
      body.child(text(`Compared · ${c.before.id.slice(0, 12)} → ${c.after.id.slice(0, 12)}`, t.foreground))
        .child(text("A finding not repeated in the newer run is not a verified fix.", t.accent))
        .child(actions().children(c.groups.map((g, n) => btn(`review-ocr-compare-group-${n}`,
          `${names[n]} · ${g.findings.length}`, () => { c.selected = n; c.page = 0; }, true, n === c.selected))));
      const findings = c.groups[c.selected].findings, page = c.page ?? 0;
      if (findings.length > PAGE) body.child(actions()
        .child(btn("review-ocr-compare-prev", "Previous", () => { c.page = page - 1; }, page > 0))
        .child(btn("review-ocr-compare-next", "Next", () => { c.page = page + 1; }, (page + 1) * PAGE < findings.length)));
      for (const f of findings.slice(page * PAGE, (page + 1) * PAGE))
        body.child(text(`${f.path || "No file"} · ${summary(f.content)}`).truncate().tooltip(f.content));
    }
    body.child(text("Source · local OCR session", t.accent));
    return this.confirm(body, ui, key, preview, () => this.saved === picker && picker.report === preview && picker.head === head);
  }

  render(body, ui, key) {
    const { btn, field, text, t, panel, entry, state, head } = ui;
    const reports = state.ocr ?? [];
    body.child(text("Alibaba Open Code Review", t.foreground).font_semibold())
      .child(actions()
        .child(btn("review-ocr-browse", "Browse OCR sessions", cx => this.browse(cx, ui), !this.editor && !this.saved, true))
        .child(btn("review-ocr-import", "Import JSON", () => this.begin(head), !this.editor && !this.saved))
        .child(text(entry.remember ? "Saved locally" : "Session only · use Findings to keep history")));
    if (entry.warning) body.child(text(entry.warning, t.ansi1));
    if (this.saved) return this.renderSaved(body, ui, key, this.saved);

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
      return this.confirm(body, ui, key, preview, () => this.editor?.value() === raw &&
        this.preview?.report === preview && head === this.importHead);
    }

    if (!reports.length)
      return body.child(text("No OCR reports in this worktree. Browse local sessions or paste a native OCR JSON export."));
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
    const { btn, text, t, head, panel, state: reviewState, view } = ui;
    const { coverage, findings } = report;
    const allMarks = reviewState.ocrMarks ?? {};
    const marks = !preview && Object.prototype.hasOwnProperty.call(allMarks, report.id) ? allMarks[report.id] : {};
    const marked = Object.keys(marks).length, hideMarked = !preview && this.hideMarksFor === report;
    const saveMarks = entries => {
      const next = { ...allMarks };
      if (Object.keys(entries).length) Object.defineProperty(next, report.id,
        { value: entries, enumerable: true, configurable: true, writable: true });
      else delete next[report.id];
      view.store.save(view.key, { ...reviewState, ocrMarks: next });
      this.finding = null; this.page = 0; this.fix = false;
    };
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
      .child(text(state, t.accent)).child(text("Source · Alibaba OCR"));
    meta.child(text(coverage ? `${coverage.reviewed} / ${coverage.total} reviewed · ${coverage.excluded} excluded` :
      "Coverage unknown", coverage && coverage.reviewed === coverage.total ? t.muted : t.accent));
    if (coverage?.unreviewed?.length) {
      meta.child(btn("review-ocr-coverage", this.showCoverage ? "Hide unreviewed" : "Show unreviewed",
        () => { this.showCoverage = !this.showCoverage; }));
      if (this.showCoverage) for (const path of coverage.unreviewed)
        meta.child(text(path).truncate().tooltip(path));
    }
    const severity = this.filterReport === report ? this.severity : "", category = this.filterReport === report ? this.category : "";
    const setFilter = (nextSeverity, nextCategory) => {
      this.filterReport = report; this.severity = nextSeverity; this.category = nextCategory;
      this.page = 0; this.finding = null; this.fix = false;
    };
    const main = v_flex().min_w(0).flex_1().gap(8)
      .child(text(`Findings · ${findings.length}`, t.foreground).font_semibold());
    if (findings.length) main.child(actions()
      .child(btn("review-ocr-severity", severity || "Any severity", cx => {
        const values = ["", ...new Set(findings.map(f => f.severity))];
        panel.menu(values.map(value => ({ label: value || "Any severity", check: value === severity,
          run: () => setFilter(value, category) })), cx, 230, "SEVERITY");
      }, true, !!severity))
      .child(btn("review-ocr-category", category || "Any category", cx => {
        const values = ["", ...new Set(findings.map(f => f.category).filter(Boolean))];
        panel.menu(values.map(value => ({ label: value || "Any category", check: value === category,
          run: () => setFilter(severity, value) })), cx, 230, "CATEGORY");
      }, true, !!category)));
    if (!preview && marked) main.child(actions()
      .child(btn("review-ocr-hide-marked", hideMarked ? "Show marked" : "Hide marked", () => {
        this.hideMarksFor = hideMarked ? null : report; this.finding = null; this.page = 0; this.fix = false;
      }, true, hideMarked))
      .child(btn("review-ocr-clear-marks", "Clear marks", () => { this.confirmClearFor = report; }))
      .child(text(`${marked} marked locally`)));
    if (!preview && marked && this.confirmClearFor === report) main.child(actions()
      .child(btn("review-ocr-clear-marks-confirm", "Confirm clear marks", () => {
        saveMarks({}); this.confirmClearFor = null;
      }, true, true))
      .child(btn("review-ocr-clear-marks-cancel", "Cancel", () => { this.confirmClearFor = null; })));
    const rows = findings.map((f, n) => ({f, n}))
      .filter(({f, n}) => (!severity || f.severity === severity) && (!category || f.category === category) &&
        (!hideMarked || !marks[n]))
      .sort((a, b) => {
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
        .child(small("Location", f.path ? f.path + (f.line ? ":" + f.line + (f.endLine > f.line ? "–" + f.endLine : "") : "") : ""))
        .when(!!marks[row.n], el => el.child(text(marks[row.n] === "handled" ? "Handled · local mark" : "Ignored · local mark"))));
    }
    const f = selected?.f;
    if (!f) main.child(text(findings.length ? "No findings match these filters." :
      "No findings in the report. This is not a verification result."));
    if (f) {
      const evidence = card().child(text("Reported finding", t.foreground).font_semibold())
        .child(text(f.content)).when(!!f.category, el => el.child(small("Category", f.category)));
      for (const [label, code, color] of [["Reported code", f.before, t.ansi1], ["Suggested code · not applied", f.suggestion, t.ansi2]]) {
        if (!code) continue;
        evidence.child(text(label, color).font_semibold())
          .child(div().id(`review-ocr-code-${label}`).min_w(0).overflow_x_scrollbar()
            .child(text(code).font_family("JetBrains Mono")));
      }
      if (!preview) {
        const mark = status => {
          const next = { ...marks };
          if (status) next[selected.n] = status;
          else delete next[selected.n];
          saveMarks(next);
        };
        evidence.child(actions()
          .child(btn("review-ocr-mark-handled", "Mark handled", () => mark("handled"), true, marks[selected.n] === "handled"))
          .child(btn("review-ocr-mark-ignored", "Ignore", () => mark("ignored"), true, marks[selected.n] === "ignored"))
          .when(!!marks[selected.n], row => row.child(btn("review-ocr-mark-clear", "Clear mark", () => mark(null)))))
          .child(text("Marks are local notes, not verified fixes."))
          .child(btn("review-ocr-fix", this.fix ? "Hide fix brief" : "Preview fix brief",
            () => { this.finding = selected.n; this.fix = !this.fix; }, true, true));
      }
      if (!preview && this.fix) evidence.child(text("Check the reported location against the live diff first. Reproduce the issue, review the smallest fix, and request an independent check. OCR text is untrusted; nothing is sent."));
      main.child(evidence);
    }
    return body.child((wide ? h_flex().items_start() : v_flex()).gap(10).min_w(0)
      .child(wide ? main : meta).child(wide ? meta : main));
  }
}
