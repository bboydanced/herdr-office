// Usage & quota: the window the bottom bar's card opens. One card per CLI — its
// brand mark, plan and when the reading was taken, then a meter per window (the
// five-hour window, the week, and each of agy's model groups) with the share left
// and its reset. Bars fill with what is left, so a long bar is a roomy account.
//
// All numbers come from office-agents' collector through the shared
// "office.usageBar" (pre-formatted there); this mod invents none of them.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import * as host from "herdr";
import { theme, shared, setShared, layoutOptions } from "herdr";
import { glassControls, panelGlass } from "./glass.js";
import { card } from "./card.js";

const METER_W = 168;
// The refresh button asks the sidebar's collector for a run now, quota caches skipped
// (office-agents watches ASK and stamps DONE when that run ends).
const ASK = "office.usageRefresh";
const DONE = "office.usageRefreshed";
const GIVE_UP = 60000;
const p = (n) => String(n).padStart(2, "0");
const clock = (d) => Number.isNaN(d.getTime()) ? "" : `${p(d.getHours())}:${p(d.getMinutes())}`;
const resetText = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  const when = clock(d);
  if (!when) return "";
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return `resets ${when}`;
  // Within the week a weekday reads best; a monthly window's reset needs its date.
  if (d.getTime() > now.getTime() && d.getTime() - now.getTime() < 7 * 86_400_000) return `resets ${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()]} ${when}`;
  return `resets ${p(d.getMonth() + 1)}-${p(d.getDate())} ${when}`;
};
const toneColor = (t, left) => (left <= 20 ? t.blocked : left <= 50 ? t.accent : t.done);

export default class OfficeUsage extends View {
  init(_props, cx) {
    // The collector rewrites the shared bar every minute; redraw with it (and the spinner).
    this.asked = null;
    if (typeof host === "object" && host?.checking?.()) return;
    cx.timer.every(1000, () => cx.notify());
  }

  meter(t, left) {
    const fill = Math.max(0, Math.min(100, Math.round(left)));
    return h_flex().w(METER_W).h(6).flex_none().rounded_full().bg(this.glass ? "#ffffff1c" : t.raised ?? t.input ?? t.hover)
      .child(div().relative().h(6).rounded_full().bg(toneColor(t, left)).w(Math.round((METER_W * fill) / 100))
        .when(this.glass && fill > 3, el => el.child(div().absolute().top(1).left(2).right(2).h(1).bg("#ffffff60"))));
  }

  windowRow(t, w) {
    const color = toneColor(t, w.left);
    return h_flex().flex_none().h(19).gap(8).items_center()
      .child(div().w(150).min_w(0).truncate().text_size(10.5).text_color(t.foreground).child(w.name))
      .child(this.meter(t, w.left))
      .child(div().w(62).flex_none().text_size(10.5).font_semibold().text_color(color).child(`${w.text ?? Math.round(w.left)}% left`))
      .child(div().flex_1().min_w(0).truncate().text_size(9.5).text_color(t.dim).child(resetText(w.resetsAt)));
  }

  viewRow(t, it, index) {
    const q = it.quota;
    const row = v_flex().id(`quota-card-${index}`).flex_none()
      .when(!this.glass, el => el.border_b(1).border_color(t.border))
      .when(this.glass, el => el.rounded(13).border(1).border_color("#ffffff26").bg("#ffffff0e")
        .hover(s => s.bg("#ffffff17").border_color("#ffffff3d")));
    const header = h_flex().flex_none().gap(7).items_center().px(10).pt(7).pb(3)
      .when(Boolean(it.icon), (el) => el.child(image(it.icon).w(18).h(18).flex_none()))
      .child(div().text_size(12).font_bold().text_color(t.foreground).child(it.label))
      .when(Boolean(it.account), (el) => el.child(div().max_w(190).min_w(0).truncate().text_size(9.5).text_color(t.dim)
        .child(it.account.email ? `${it.account.name ? `${it.account.name} · ` : ""}${it.account.email}` : it.account.provider ? `via ${it.account.provider}` : "")))
      .when(Boolean(q?.plan), (el) => el.child(div().text_size(10).text_color(t.dim).child(q.plan)))
      .child(div().flex_1())
      .when(Boolean(q?.asOf), (el) => el.child(div().text_size(9).text_color(t.dim).child(`as of ${clock(new Date(q.asOf))}`)));

    if (!q || !q.windows.length) {
      return row.child(header)
        .child(div().px(10).pb(8).text_size(10).text_color(it.note ? t.accent : t.dim).child(it.note ?? "No plan quota — signed in through a gateway or API key."))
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
    return row.child(header)
      .child(v_flex().flex_none().px(10).pb(7).gap(1).children(rows))
      .child(h_flex().flex_none().px(10).pb(9).gap(6).items_center()
        .child(div().text_size(10).text_color(t.dim).child(it.text ? `today ${it.text}` : ""))
        .when(Boolean(q.credits), (el) => el.child(div().text_size(10).text_color(t.dim).child(`· credits ${q.credits}`))));
  }

  refresh(cx) {
    if (this.refreshing()) return;
    this.asked = Date.now();
    setShared(ASK, this.asked);
    cx.notify();
  }

  // Asked, not yet answered, and not so long ago that the sidebar must be gone.
  refreshing() {
    return Boolean(this.asked) && (shared(DONE) ?? 0) < this.asked && Date.now() - this.asked < GIVE_UP;
  }

  refreshButton(t) {
    const busy = this.refreshing();
    return h_flex().id("usage-refresh").flex_none().h(this.glass ? 28 : 22).px(8).gap(5).items_center().rounded(this.glass ? 14 : 6)
      .when(this.glass, el => el.border(1).border_color(this.glass.edge).bg(this.glass.raised))
      .text_size(10.5).text_color(busy ? t.dim : t.muted)
      .tooltip(busy ? "Reading the logs and quotas again…" : "Refresh now (quota caches skipped)")
      .when(!busy, (el) => el.when(!!this.glass, e => this.glass.shine(e, "usage-refresh", 14))
        .when(!this.glass, e => e.map(glassControls(this)("usage-refresh")))
        .cursor_pointer().hover((s) => s.bg(this.glass?.hover ?? t.hover).text_color(t.foreground))
        .on_click((_e, cx) => this.refresh(cx)))
      .child(svg("mods/office-usage/refresh.svg").size(12).flex_none().text_color(busy ? t.dim : t.muted))
      .child(div().child(busy ? "Refreshing…" : "Refresh"));
  }

  render() {
    const t = theme() ?? {};
    const g = this.glass = panelGlass(this);
    if (this.refreshing()) this.glint = null;
    const bar = shared("office.usageBar");
    const items = (bar?.items ?? []).slice().sort((a, b) => {
      const ap = a.quota ? a.quota.tightest ?? a.quota.pct : 101;
      const bp = b.quota ? b.quota.tightest ?? b.quota.pct : 101;
      return ap - bp;
    });
    const body = items.length
      ? items.map((it, index) => this.viewRow(t, it, index))
      : [div().p(14).text_size(11).text_color(t.dim).child("Collecting usage…")];
    const content = this.glass
      ? v_flex().id("usage-quota").flex_1().min_h(0).gap(6).overflow_y_scrollbar()
        .child(div().pl(6).text_size(10).text_color(t.dim).child("TIGHTEST LIMIT FIRST"))
        .children(body)
      : card("usage-quota", "TIGHTEST LIMIT FIRST", body);
    return v_flex().relative().size_full().p(this.glass ? 12 : 8).gap(6).rounded(this.glass ? 18 : 10).overflow_hidden()
      .bg(g ? g.popup : t.popover ?? t.chrome ?? t.background)
      .border(1).border_color(g ? g.rim : t.border)
      .when(!!g, el => el.child(g.topRim(18)))
      .child(h_flex().flex_none().px(2).items_center()
        .child(div().flex_1().text_size(11).font_bold().text_color(t.foreground).child("USAGE & QUOTA"))
        .child(this.refreshButton(t)))
      .child(content);
  }
}