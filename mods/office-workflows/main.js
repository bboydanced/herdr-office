// Office workflows: the Workflows panel. The boss's ready-made processes and,
// while one runs, its steps as the office's people at work: each step is the
// agent the boss hired for it (its bust, as in the Office panel), its piece
// and where it stands — waiting, working, blocked on the person, done. The
// boss drives the run (it sets the shared RUN value as steps move, the same
// states it marks on the whiteboard); this panel only shows it. With no run,
// it lists the workflows and the steps each one will hire, so the person can
// see the process before an issue ever arrives.
import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { shared, theme } from "herdr";
import { LAMP, ink } from "./card.js";
import { bustFigure } from "./figure.js";
import { RUN, WORKFLOWS, roleName, runDone, statusView } from "./lib.js";

const toneColor = (c, tone) => tone === "lamp" ? LAMP : tone === "red" ? c.red : tone === "tick" ? c.tick : tone === "text" ? c.text : c.dim;

export default class OfficeWorkflows extends View {
  render(_cx) {
    const t = theme();
    const c = ink();
    const run = shared(RUN);
    const steps = run?.steps?.length ? run.steps : null;
    const body = [];
    if (steps) {
      body.push(this.heading(runDone(run) ? "DONE" : "RUNNING", c, run.title ?? ""));
      body.push(div().px(10).pb(4).flex_none().text_size(12).text_color(c.text).truncate().child(run.topic ? `Topic: ${run.topic}` : ""));
      for (const s of steps) body.push(this.stepRow(s, c));
    } else {
      body.push(this.heading("READY-MADE PROCESSES", c, String(WORKFLOWS.length)));
      for (const w of WORKFLOWS) {
        body.push(div().px(10).pt(6).pb(2).flex_none().text_size(11).font_semibold().text_color(c.text).child(w.title));
        for (const s of w.steps) body.push(this.stepRow({ ...s, status: "waiting" }, c));
      }
    }
    return v_flex().id("office-workflows").size_full().min_h(0).overflow_hidden().bg(c.sheet).text_color(c.text).border_1().border_color(c.edge)
      .child(h_flex().h(36).flex_none().px(10).gap(8).items_center().bg(c.tab).border_b(1).border_color(c.edge)
        .child(div().w(7).h(4).flex_none().bg(LAMP))
        .child(div().flex_none().text_size(10).font_bold().text_color(c.muted).child("WORKFLOWS"))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(c.dim).child(steps ? "the boss is following one process" : "the boss follows these, as written")))
      .child(v_flex().id("ow-body").flex_1().min_h(0).py(2).overflow_y_scrollbar().children(body));
  }

  heading(text, c, count = "") {
    return h_flex().h(24).flex_none().px(8).mt(4).gap(6).items_center().border_b(1).border_color(c.rule)
      .child(div().w(7).h(4).flex_none().bg(LAMP))
      .child(div().flex_1().text_size(9.5).font_bold().text_color(c.dim).child(text))
      .when(Boolean(count), (el) => el.child(div().text_size(10).text_color(c.dim).child(count)));
  }

  // One step as its agent: the bust of its role, the piece, the role, and
  // where it stands.
  stepRow(s, c) {
    const v = statusView(s.status);
    return h_flex().id(`ow-${s.id}`).h(40).flex_none().pl(8).pr(10).gap(8).items_center().text_size(12)
      .child(div().flex_none().w(30).h(30).overflow_hidden().rounded(6).child(bustFigure(`ow-${s.id}`, s.role, 30)))
      .child(div().flex_none().min_w(0).max_w(150).truncate().text_color(c.text).child(s.piece))
      .child(div().flex_none().text_size(10.5).text_color(c.dim).child(s.tier ? `${roleName(s.role)} · ${s.tier}` : roleName(s.role)))
      .child(div().flex_1())
      .child(div().flex_none().w(7).h(7).rounded(4).bg(toneColor(c, v.tone)))
      .child(div().flex_none().text_size(10.5).text_color(toneColor(c, v.tone)).child(v.label));
  }
}
