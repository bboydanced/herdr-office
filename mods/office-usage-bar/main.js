// The usage bar under the terminal pane. Its numbers come pre-formatted from
// office-agents' collector through "office.usageBar"; clicking opens office-usage.
import { View, div, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, shared, openOverlay, layoutOptions } from "herdr";
import { glassControls } from "./glass.js";

export default class UsageBar extends View {
  render() {
    const t = theme() ?? {};
    const glass = layoutOptions()?.office_style === "glass";
    const frame = h_flex().size_full().rounded(13).overflow_hidden()
      .px(2).gap(4).items_center();
    const bar = shared("office.usageBar");
    // Round the painted hover surface itself, not just the layout frame.
    const usage = h_flex().id("office-usage-bar").flex_1().min_w(0).h(22).rounded(11)
      .pl(glass ? 2 : 10).gap(glass ? 4 : 9).items_center().overflow_hidden().cursor_pointer()
      .map(glassControls(this)("office-usage-bar"))
      .hover((s) => s.bg(glass ? "#ffffff0d" : t.hover))
      .on_click(() => openOverlay({ mod: "office-usage", kind: "popup", frame: "none", width: 520, height: 500 }));
    const chip = id => h_flex().id(id).flex_none().gap(4).items_center()
      .when(glass, el => el.h(20).px(6).rounded(10).border(1).border_color("#ffffff21")
        .bg("#ffffff0e").hover(s => s.bg("#ffffff21").border_color("#ffffff42")));
    if (bar?.items?.length) usage
      .child(chip("usage-total").tooltip(bar.total?.tip ?? "")
        .child(div().text_size(9).font_bold().text_color(t.dim).child(bar.label))
        .child(div().text_size(11).font_semibold().text_color(t.foreground).child(bar.total?.text ?? "")))
      .children(bar.items.map((it, i) => chip(`usage-item-${i}`)
        .tooltip(it.tip ?? "")
        .when(Boolean(it.icon), (el) => el.child(image(it.icon).w(13).h(13).flex_none()))
        .when(Boolean(it.quota), (el) => el
          .child(div().text_size(11).font_semibold().text_color(it.quota.tone === "crit" ? t.blocked : it.quota.tone === "low" ? t.accent : t.done).child(`${it.quota.label ?? it.quota.pct}%`))
          .when(Boolean(it.quota.tag), (el2) => el2.child(div().text_size(9).text_color(t.dim).child(it.quota.tag))))
        .when(!it.quota, (el) => el.child(div().text_size(10.5).text_color(t.dim).child(it.text)))));
    return frame.child(usage);
  }
}
