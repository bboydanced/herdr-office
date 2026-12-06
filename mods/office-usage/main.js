// Usage & quota: the window the bottom bar's card opens. One card per CLI — its
// brand mark, plan and when the reading was taken, then a meter per window (the
// five-hour window, the week, and each of agy's model groups) with the share left
// and its reset. Bars fill with what is left, so a long bar is a roomy account.
//
// All numbers come from office-agents' collector through the shared
// "office.usageBar" (pre-formatted there); this mod invents none of them.
import { View, div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, shared } from "herdr";
import { card, ink } from "./card.js";

const METER_W = 168;
const p = (n) => String(n).padStart(2, "0");
const clock = (iso) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
};
const resetText = (iso) => {
  const when = clock(iso);
  if (!when) return "";
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return `resets ${when}`;
  return `resets ${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()]} ${when}`;
};
const toneOf = (left) => (left <= 20 ? "crit" : left <= 50 ? "low" : "ok");
const toneColor = (t, left) => (left <= 20 ? t.blocked : left <= 50 ? t.accent : t.done);

export default class OfficeUsage extends View {
  init(_props, cx) {
    // The collector rewrites the shared bar every few minutes; redraw with it.
    cx.timer.every(2000, () => cx.notify());
  }

  meter(t, left) {
    const fill = Math.max(0, Math.min(100, Math.round(left)));
    return h_flex().w(METER_W).h(6).flex_none().rounded_full().bg(t.raised ?? t.input ?? t.hover)
      .child(div().h(6).rounded_full().bg(toneColor(t, left)).w(Math.round((METER_W * fill) / 100)));
  }

  windowRow(t, w) {
    const color = toneColor(t, w.left);
    return h_flex().flex_none().h(19).gap(8).items_center()
      .child(div().w(150).min_w(0).truncate().text_size(10.5).text_color(t.foreground).child(w.name))
      .child(this.meter(t, w.left))
      .child(div().w(62).flex_none().text_size(10.5).font_semibold().text_color(color).child(`${w.text ?? Math.round(w.left)}% left`))
      .child(div().flex_1().min_w(0).truncate().text_size(9.5).text_color(t.dim).child(resetText(w.resetsAt)));
  }

  viewRow(t, it) {
    const q = it.quota;
    const header = h_flex().flex_none().gap(7).items_center().px(10).pt(7).pb(3)
      .when(Boolean(it.icon), (el) => el.child(image(it.icon).w(18).h(18).flex_none()))
      .child(div().text_size(12).font_bold().text_color(t.foreground).child(it.label))
      .when(Boolean(it.account), (el) => el.child(div().max_w(190).min_w(0).truncate().text_size(9.5).text_color(t.dim)
        .child(it.account.email ? `${it.account.name ? `${it.account.name} · ` : ""}${it.account.email}` : it.account.provider ? `via ${it.account.provider}` : "")))
      .when(Boolean(q?.plan), (el) => el.child(div().text_size(10).text_color(t.dim).child(q.plan)))
      .child(div().flex_1())
      .when(Boolean(q?.asOf), (el) => el.child(div().text_size(9).text_color(t.dim).child(`as of ${clock(q.asOf)}`)));

    if (!q || !q.windows.length) {
      return v_flex().flex_none().border_b(1).border_color(t.border)
        .child(header)
        .child(div().px(10).pb(8).text_size(10).text_color(t.dim).child("No plan quota — signed in through a gateway or API key."))
        .child(div().px(10).pb(9).text_size(10).text_color(t.dim).child(it.text ? `today ${it.text}` : ""));
    }

    // Account windows first, then each model group (agy), in the order the
    // collector emitted them.
    const rows = [];
    let lastScope = null;
    for (const w of q.windows) {
      if (w.scope && w.scope !== lastScope) {
        rows.push(div().flex_none().px(10).pt(2).pb(1).text_size(8.5).font_bold().text_color(t.dim).child(w.scope.toUpperCase()));
        const g = (q.groups ?? []).find((x) => x.name === w.scope);
        if (g?.models?.length) {
          rows.push(div().flex_none().px(10).pb(1).w(460).min_w(0).truncate().text_size(8.5).text_color(t.dim).child(g.models.join(" · ")));
        }
        lastScope = w.scope;
      }
      rows.push(this.windowRow(t, w));
    }
    return v_flex().flex_none().border_b(1).border_color(t.border)
      .child(header)
      .child(v_flex().flex_none().px(10).pb(7).gap(1).children(rows))
      .child(h_flex().flex_none().px(10).pb(9).gap(6).items_center()
        .child(div().text_size(10).text_color(t.dim).child(it.text ? `today ${it.text}` : ""))
        .when(Boolean(q.credits), (el) => el.child(div().text_size(10).text_color(t.dim).child(`· credits ${q.credits}`))));
  }

  render() {
    const t = theme() ?? {};
    const bar = shared("office.usageBar");
    const items = (bar?.items ?? []).slice().sort((a, b) => {
      const ap = a.quota ? a.quota.pct : 101;
      const bp = b.quota ? b.quota.pct : 101;
      return ap - bp;
    });
    const body = items.length
      ? items.map((it) => this.viewRow(t, it))
      : [div().p(14).text_size(11).text_color(t.dim).child("Collecting usage…")];
    return v_flex().size_full().p(8).gap(6).rounded(10).overflow_hidden()
      .bg(t.popover ?? t.chrome ?? t.background).border(1).border_color(t.border)
      .child(div().flex_none().px(2).text_size(11).font_bold().text_color(ink().text).child("USAGE & QUOTA"))
      .child(card("usage-quota", "TIGHTEST LIMIT FIRST", body));
  }
}