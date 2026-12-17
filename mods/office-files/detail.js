// Shared by a file (in its own tab or the floating viewer) and a diff. Leave
// room for the filename first. In a narrow pane the action group wraps below
// it; the controls themselves never shrink. No layout polling or resize state.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { LAMP } from "./card.js";

export const actions = () => h_flex().flex_none().max_w_full().flex_wrap().items_center().gap(4);

export function detailCard(c, id, title, tools) {
  return h_flex().id(id).flex_none().mx(6).my(5).px(7).py(5).gap(6).items_center().flex_wrap()
    .rounded(8).bg(c.tab).border(1).border_color(c.edge)
    .child(title.flex_1().min_w(160).max_w_full())
    .child(tools);
}

export function button(c, id, label, tip, action, { icon, symbol, enabled = true, on = false, tone } = {}) {
  const color = !enabled ? c.dim : tone ?? (on ? c.text : c.muted);
  return h_flex().id(id).h(26).flex_none().items_center().justify_center().rounded(6)
    .role("button").accessibility_label(label || tip).tooltip(tip).disabled(!enabled)
    .text_size(11.5).text_color(color)
    .when(!label, (el) => el.w(26))
    .when(Boolean(label), (el) => el.px(7).border(1).border_color(on && enabled ? LAMP : c.edge).bg(on && enabled ? c.pick : c.sheet))
    .when(enabled, (el) => el.cursor_pointer().hover((s) => s.bg(c.hover).text_color(tone ?? c.text)))
    .on_click((_e, cx) => { if (enabled) action(cx); })
    .when(Boolean(icon), (el) => el.child(svg(icon).size(14).flex_none().text_color(color)))
    .when(Boolean(symbol), (el) => el.text_size(15).child(symbol))
    .when(Boolean(label), (el) => el.child(label));
}

// Recovery actions must not squeeze out the message explaining the choice.
export function notice(c, id, message, color, tools) {
  return h_flex().id(id).flex_none().px(10).py(4).gap(6).items_center().flex_wrap()
    .bg(color).border_b(1).border_color(c.edge).text_size(11.5)
    .child(div().flex_1().min_w(164).max_w_full().truncate().tooltip(message).child(message))
    .child(tools);
}
