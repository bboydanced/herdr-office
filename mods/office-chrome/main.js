// The window's chrome: the sidebar's brand band and footer, plus the status
// strip for Needs you and Boss task progress. A modified copy of Herdr's
// workspace-chrome.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, spaces, theme, run, openOverlay, props, window, shared, setShared, updates, layout, layoutOptions } from "herdr";
import { logo } from "./logo.js";
import { glassControls } from "./glass.js";
import { SEGMENT_W, TASK_BOSS, taskBossStatus } from "./task-boss.js";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = (width) => (width ?? Infinity) < 160;

// To the rail (on macOS wide enough for the traffic lights), or back to the width it had.
function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  const collapsed = narrow(width);
  if (!collapsed) setShared("sidebar.width", width);
  // Mods edited before the rail went by width still read the flag.
  setShared("sidebar.collapsed", !collapsed);
  run("layout.resize", { id: "sidebar", px: collapsed ? (shared("sidebar.width") ?? 268) : window()?.platform === "macos" ? 76 : 44 });
}

export default class WorkspaceChrome extends View {
  button(id, label, action) {
    const t = theme();
    return div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .map(this.reflect(id)).cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(label);
  }

  needsYouPill(t, glass) {
    const blocked = (agents() ?? []).filter((a) => a.status === "blocked");
    if (!blocked.length) return null;
    const color = t.blocked ?? "#ff6b5a";
    const count = blocked.length;
    const tip = count === 1
      ? `Jump to ${blocked[0].title || blocked[0].name || blocked[0].program?.name || "waiting agent"}`
      : `Cycle ${count} agents needing your input`;
    return h_flex().id("status-needs-you").flex_none().h(glass ? 20 : 19).px(7).gap(5).items_center()
      .rounded(glass ? 10 : 5)
      .bg(glass ? `${color}2e` : `${color}1f`)
      .border(1).border_color(glass ? `${color}88` : `${color}70`)
      .text_color(glass ? "#fff0e6" : color)
      .cursor_pointer()
      .map(glassControls(this)("status-needs-you"))
      .hover((s) => s.bg(glass ? `${color}45` : `${color}33`).border_color(color))
      .role("button").accessibility_label(tip).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => {
        const list = (agents() ?? []).filter((a) => a.status === "blocked");
        if (!list.length) return;
        const focusedIdx = list.findIndex((a) => a.focused);
        const cur = focusedIdx >= 0 ? focusedIdx : list.findIndex((a) => a.address === this.blockedAddr);
        const target = list[(cur + 1) % list.length];
        this.blockedAddr = target.address;
        run("agent.focus", { terminal: target.address });
      })
      .child(div().size(6).rounded_full().bg(color))
      .child(div().text_size(10).font_semibold().child("Needs you"))
      .child(div().text_size(10).font_bold().child(String(count)));
  }

  bossBadge(cx) {
    const state = taskBossStatus(shared(TASK_BOSS), Date.now());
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
    const { color, progress, label, tip, widths, finished } = state;
    return h_flex().id("status-task-progress").flex_none().h(19).px(7).gap(5).items_center().rounded(5)
      .bg(`${color}17`).border(1).border_color(`${color}70`).text_color(color).tooltip(tip)
      .child(div().text_size(10).font_semibold().child("Task"))
      .child(div().text_size(10).child(label))
      .when(!finished, (el) => el
        .child(h_flex().gap(2).items_center().children(widths.map((width) =>
          div().w(SEGMENT_W).h(4).rounded(1).overflow_hidden().bg(`${color}29`)
            .child(div().h(4).w(width).bg(color)))))
        .child(div().text_size(10).child(`${progress}%`)));
  }

  render(cx) {
    const t = theme();
    const options = props();
    if (options?.status) {
      const glass = layoutOptions().office_style === "glass";
      const needs = this.needsYouPill(t, glass);
      const badge = this.bossBadge(cx);
      return h_flex().size_full().rounded(13).overflow_hidden().px(2).gap(4)
        .items_center().justify_end().pr(8)
        .when(Boolean(needs), (el) => el.child(needs))
        .when(Boolean(badge), (el) => el.child(badge));
    }
    this.reflect = glassControls(this);
    const collapsed = narrow(find(layout(), "sidebar")?.size?.px);
    if (options?.footer) {
      const machine = spaces().find(s => s.active)?.machine ?? null;
      const label = machine ?? "This computer";
      const openMachines = () => openOverlay({ mod: "sheet-side", kind: "popup", width: 220, height: 320,
        props: { menu: "machines" } });
      const { app, mode } = updates();
      const settings = this.button("settings", svg("mods/office-chrome/settings.svg").size(15), () => run("app.settings"))
        .relative().when(Boolean(app.ready || (app.available && !(mode === "auto" && app.downloading))),
          el => el.child(div().absolute().top(3).right(3).size(5).rounded_full().bg(t.accent)));
      if (collapsed) return h_flex().size_full().items_center().justify_center()
        .child(this.button("machines", svg(`mods/office-chrome/${machine ? "server" : "monitor"}.svg`).size(15), openMachines)
          .tooltip(label).w(22))
        .child(settings.w(22));
      return h_flex().size_full().px(8).items_center().justify_between().border_t(1).border_color(t.border)
        .child(h_flex().id("machines").h(28).min_w(0).px(8).gap(9).items_center().rounded(7)
          .text_size(12.5).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
          .cursor_pointer().map(this.reflect("machines")).on_click(openMachines)
          .child(svg(`mods/office-chrome/${machine ? "server" : "monitor"}.svg`).size(15).flex_none())
          .child(div().min_w(0).truncate().child(label))
          .child(svg("mods/office-chrome/chevron-down.svg").size(13).flex_none()))
        .child(settings);
    }
    return h_flex().size_full().pl(collapsed ? 6 : 14).pr(10).gap(4).items_center().text_size(13.5)
      .when(window()?.platform === "macos" && !collapsed, el => el.pl(76))
      .when(!collapsed, el => el.child(h_flex().flex_1().min_w(0).gap(10).items_center().child(logo(32))
        .child(v_flex().min_w(0).gap(1)
          .child(div().truncate().text_size(14.5).font_bold().text_color(t.foreground).child("Office Agent"))
          .child(div().truncate().text_size(11).text_color(t.dim).child("on Herdr")))))
      .when(!collapsed, el => el.child(this.button("appearance", "◐", () => run("app.settings", { section: "look" })).tooltip("Office appearance")))
      .when(!collapsed, el => el.child(this.button("search", svg("mods/office-chrome/search.svg").size(15), () => run("mod.open", { name: "picker" }))))
      // On the macOS rail the traffic lights fill the row; the agents list's » unfolds it.
      .when(!(collapsed && window()?.platform === "macos"), el => el.child(this.button("sidebar-toggle", svg("mods/office-chrome/sidebar.svg").size(15), toggleSidebar)));
  }
}
