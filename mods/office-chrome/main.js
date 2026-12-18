// The window's chrome: the sidebar's brand band (the Office Agent logo and the
// rail toggle) and, in the bottom bar, the usage card. A modified copy of
// Herdr's workspace-chrome.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, theme, run, openOverlay, props, window, shared, setShared, updates, layout, layoutOptions } from "herdr";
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
    if (options?.usage) {
      // The usage bar: the office's block in the status bar, right of workspace-status.
      // Fed by office-agents' collector through the shared "office.usageBar"
      // (pre-formatted there, detail and all — this block only draws it).
      // A rounded card like the panes above it, spanning the whole bottom bar —
      // it replaced Herdr's workspace-status readout in this layout.
      // The layout paints the frame so the status bar follows the selected tint.
      const glass = layoutOptions().office_style === "glass";
      const frame = h_flex().size_full().rounded(13).overflow_hidden()
        .px(2).gap(4).items_center();
      const bar = shared("office.usageBar");
      const needs = this.needsYouPill(t, glass);
      const badge = this.bossBadge(cx);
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
      return frame.child(usage)
        .when(Boolean(needs || badge), (el) => el.pr(8))
        .when(Boolean(needs), (el) => el.child(needs))
        .when(Boolean(badge), (el) => el.child(badge));
    }
    this.reflect = glassControls(this);
    const collapsed = narrow(find(layout(), "sidebar")?.size?.px);
    if (options?.footer) {
      const row = (id, icon, label, dim, action) => h_flex().id(id).h(28).px(8).gap(9).items_center().rounded(8)
        .text_color(dim ? t.dim : t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
        .map(this.reflect(id)).on_click(action).child(svg(`mods/office-chrome/${icon}.svg`).size(14))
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
      .when(!collapsed, el => el.child(this.button("appearance", "◐", () => run("app.settings", { section: "look" })).tooltip("Office appearance")))
      .when(!collapsed, el => el.child(this.button("search", svg("mods/office-chrome/search.svg").size(15), () => run("mod.open", { name: "picker" }))))
      // On the macOS rail the traffic lights fill the row; the agents list's » unfolds it.
      .when(!(collapsed && window()?.platform === "macos"), el => el.child(this.button("sidebar-toggle", svg("mods/office-chrome/sidebar.svg").size(15), toggleSidebar)));
  }
}
