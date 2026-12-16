// The window's chrome: the sidebar's brand band (the Office Agent logo and the
// rail toggle) and, in the bottom bar, the usage card. A modified copy of
// Herdr's workspace-chrome.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, openOverlay, props, window, shared, setShared, updates, layout, settings } from "herdr";
import { logo } from "./logo.js";
import { Effects, Lucky } from "./fx.js";
import { SEGMENT_W, TASK_BOSS, taskBossStatus } from "./task-boss.js";

// Now and then a click brings a little surprise (fx.js, a copy of
// office-agents'; its effects-off switch holds here too).
const FX_OFF = "office.fxOff";
const zoom = () => Number(settings()?.zoom) || 1;

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// To the rail (on macOS wide enough for the traffic lights), or back to the width it had.
function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("sidebar.width", width);
  // Mods edited before the rail went by width still read the flag.
  setShared("sidebar.collapsed", !narrow());
  run("layout.resize", { id: "sidebar", px: narrow() ? (shared("sidebar.width") ?? 268) : window()?.platform === "macos" ? 76 : 44 });
}

export default class WorkspaceChrome extends View {
  init(_props, _cx) {
    this.lucky = new Lucky(new Effects(() => shared(FX_OFF) !== false));
  }
  button(id, label, action) {
    const t = theme();
    return div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(label);
  }
  render(cx) {
    return this.lucky.wrap(cx, this.body(cx), zoom());
  }

  bossBadge(cx) {
    const effects = shared(FX_OFF) === false;
    const state = taskBossStatus(shared(TASK_BOSS), Date.now(), effects);
    const at = state?.nextAt ?? null;
    if (this.bossWakeAt !== at) {
      this.bossWake?.cancel();
      this.bossWakeAt = at;
      this.bossWake = at === null ? null : cx.timer.after(Math.max(1, at - Date.now()), (cx) => {
        this.bossWake = this.bossWakeAt = null;
        cx.notify();
      });
    }
    if (!state) return null;
    const { color, hp, label, tip, widths, finished } = state;
    return h_flex().id("status-task-boss").flex_none().h(19).px(7).gap(5).items_center().rounded(5)
      .bg(`${color}17`).border(1).border_color(`${color}70`).text_color(color).tooltip(tip)
      .child(div().text_size(10).font_semibold().child(effects ? (label === "Victory" ? "✓ Task Boss" : "Task Boss") : "Task"))
      .child(div().text_size(10).child(label))
      .when(!finished, (el) => el
        .child(h_flex().gap(2).items_center().children(widths.map((width) =>
          div().w(SEGMENT_W).h(4).rounded(1).overflow_hidden().bg(`${color}29`)
            .child(div().h(4).w(width).bg(color)))))
        .child(div().text_size(10).child(`${hp}%`)));
  }

  body(cx) {
    const t = theme();
    const collapsed = narrow();
    if (props()?.usage) {
      // The usage bar: the office's block in the status bar, right of workspace-status.
      // Fed by office-agents' collector through the shared "office.usageBar"
      // (pre-formatted there, detail and all — this block only draws it).
      // A rounded card like the panes above it, spanning the whole bottom bar —
      // it replaced Herdr's workspace-status readout in this layout.
      const frame = h_flex().size_full().border(1).border_color(t.border).rounded(10).bg(t.chrome).overflow_hidden()
        .pr(8).gap(6).items_center();
      const bar = shared("office.usageBar");
      const badge = this.bossBadge(cx);
      const usage = h_flex().flex_1().min_w(0).h_full().pl(12).gap(9).items_center().overflow_hidden().cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click(() => openOverlay({ mod: "office-usage", kind: "popup", frame: "none", width: 520, height: 500 }));
      if (bar?.items?.length) usage
        .child(h_flex().flex_none().gap(5).items_center().tooltip(bar.total?.tip ?? "")
          .child(div().text_size(9).font_bold().text_color(t.dim).child(bar.label))
          .child(div().text_size(11).font_semibold().text_color(t.foreground).child(bar.total?.text ?? "")))
        .children(bar.items.map((it) => h_flex().flex_none().gap(4).items_center()
          .tooltip(it.tip ?? "")
          .when(Boolean(it.icon), (el) => el.child(image(it.icon).w(13).h(13).flex_none()))
          .when(Boolean(it.quota), (el) => el
            .child(div().text_size(11).font_semibold().text_color(it.quota.tone === "crit" ? t.blocked : it.quota.tone === "low" ? t.accent : t.done).child(`${it.quota.label ?? it.quota.pct}%`))
            .when(Boolean(it.quota.tag), (el2) => el2.child(div().text_size(9).text_color(t.dim).child(it.quota.tag))))
          .when(!it.quota, (el) => el.child(div().text_size(10.5).text_color(t.dim).child(it.text)))));
      return frame.child(usage).when(Boolean(badge), (el) => el.child(badge));
    }
    if (props()?.footer) {
      const row = (id, icon, label, dim, action) => h_flex().id(id).h(28).px(8).gap(9).items_center().rounded(8)
        .text_color(dim ? t.dim : t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
        .on_click(action).child(svg(`mods/office-chrome/${icon}.svg`).size(14))
        .when(!collapsed, el => el.child(label));
      return v_flex().size_full().border_t(1).border_color(t.border).px(8).pt(4).pb(8).text_size(13)
        .child(row("settings", "settings", "Settings", false, () => run("app.settings"))
          .when(Boolean(updates().app.ready), el => el.child(div().size(6).rounded_full().bg(t.accent))))
        .child(row("machine", "plus", "Add machine", true, () => run("mod.open", { name: "machine-add" })));
    }
    return h_flex().size_full().pl(collapsed ? 6 : 14).pr(10).gap(4).items_center().text_size(13.5)
      .when(window()?.platform === "macos" && !collapsed, el => el.pl(76))
      .when(!collapsed, el => el.child(h_flex().flex_1().min_w(0).gap(10).items_center().child(logo(32))
        .child(v_flex().min_w(0).gap(1)
          .child(div().truncate().text_size(14.5).font_bold().text_color(t.foreground).child("Office Agent"))
          .child(div().truncate().text_size(11).text_color(t.dim).child("on Herdr")))))
      .when(!collapsed, el => el.child(this.button("search", svg("mods/office-chrome/search.svg").size(15), () => run("mod.open", { name: "picker" }))))
      // On the macOS rail the traffic lights fill the row; the agents list's » unfolds it.
      .when(!(collapsed && window()?.platform === "macos"), el => el.child(this.button("sidebar-toggle", svg("mods/office-chrome/sidebar.svg").size(15), toggleSidebar)));
  }
}
