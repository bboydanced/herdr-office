// Office tab bar: the built-in tabs with the faces of every agent in the tab
// (the same people as at its desks in the office) and a terminal mark for its
// other panes, the tab you are in lit like a neon sign, and for the side panels
// (Office: the whole office, wider) their picture and a neon sign lit while open.
import { View, div, svg, image } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import * as host from "herdr";
import { agents, spaces, panes, run, openOverlay, theme, window, shared, layout, layoutOptions, settings, appHome, readTextFile, exec } from "herdr";
import { deskJobs, portraitPath, tabDesks } from "./lib.js";
import { NEON, neonFrame, neonSign } from "./neon.js";
import { glassControls } from "./glass.js";
import { lobbyTabs } from "./lobby.js";

const JOBS_FILE = `${appHome()}/mods/office-agents/jobs.json`;
// The side panels' buttons are neon signs, each in its own colour (Office's
// as the office's OA sign): lit while its panel is open.
const SIGN = { files: "#7fe3f0", changes: "#a6da95", office: NEON, "office-swarm": "#f9e2af" };
// The Office panel opens this wide the first time (the others keep the width
// the panel had); dragged, each remembers its own, up to the layout's max.
const OFFICE_PX = 640;

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

export default class OfficeTabs extends View {
  init(_props, cx) {
    this.pressed = null;
    this.scroll = ScrollHandle.new();
    this.compact = false;
    this.jobs = {};
    this.hasPython = true; // Swarm needs python3; default true so it doesn't flicker during the probe
    this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}");
    this.widths = JSON.parse(localStorage.getItem("panel.widths") ?? "{}"); // "office" | "other" -> px
    this.kind = null; // which of them the panel last showed
    this.fit = null; // a resize on its way: { px, until }
    if (typeof host === "object" && host?.checking?.()) return;
    cx.spawn(async (cx) => {
      const r = await exec("python3", ["--version"], { timeout: 3000 }).catch(() => null);
      this.hasPython = Boolean(r && r.code === 0);
      cx.notify();
    });
    cx.spawn(async (cx) => {
      const text = await readTextFile(JOBS_FILE).catch(() => null);
      try { const parsed = JSON.parse(text); if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) this.jobs = parsed; } catch {}
      cx.notify();
    });
  }

  // Office and the other panels each keep their own width: switching between
  // them puts the panel back to the one's last width, dragging it records it.
  fitPanel(panel, body) {
    const px = panel?.size?.px;
    if (!panel || panel.hidden || typeof px !== "number") return;
    const kind = body?.active === "office" ? "office" : "other";
    // Until the resize lands (or something else won), the old width isn't a choice.
    if (this.fit) {
      if (px !== this.fit.px && Date.now() < this.fit.until) return;
      this.fit = null;
    }
    const keep = (w) => {
      if (this.widths[kind] === w) return;
      this.widths[kind] = w;
      localStorage.setItem("panel.widths", JSON.stringify(this.widths));
    };
    if (kind === this.kind) return keep(px);
    this.kind = kind;
    const want = this.widths[kind] ?? (kind === "office" ? OFFICE_PX : px);
    keep(want);
    if (want !== px) {
      this.fit = { px: want, until: Date.now() + 1000 };
      run("layout.resize", { id: "panel", px: want });
    }
  }

  // The side panel is remembered per space: switching shows that space's choice
  // (closed if it never had one), and opening or closing it records it.
  syncPanel(space, panel, body, enabled) {
    if (!space || !panel) return;
    const now = panel.hidden ? null : body?.active ?? null;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!(first && !(space.id in this.panels))) {
        const stored = this.panels[space.id] ?? null, want = enabled.includes(stored) ? stored : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          if (want) { run("layout.select", { stack: "panel-body", child: want }); run("layout.show", { id: "panel" }); }
          else run("layout.hide", { id: "panel" });
          return;
        }
      }
    }
    // Until the restore lands (or something else won), the old state isn't a choice.
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[space.id] === now) return;
    this.panels[space.id] = now;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  render() {
    const t = theme();
    const sp = spaces(), ps = panes(), list = agents();
    const space = sp.find(p => p.active);
    // A room's lobby (lobby.js) is never a tab here.
    const lobbies = lobbyTabs(ps);
    const shown = (space?.tabs ?? []).filter((c) => !lobbies.has(c.id));
    const active = shown.findIndex(c => c.active);
    const selected = shown[active]?.id;
    if (selected !== this.selected || active !== this.selectedIndex) {
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    const reveal = (_size, cx) => {
      if (active < 0) return;
      this.scroll.scroll_to_item(active);
      cx.notify();
    };
    const programs = new Map();
    for (const p of ps) {
      if (!programs.has(p.tab) || (p.program?.agent && !programs.get(p.tab)?.agent)) programs.set(p.tab, p.program);
    }
    const desks = tabDesks(sp, ps, list);
    // The office's own faces when it has shared them (they know the boss and its
    // hires); else the same reckoning here, with a "Boss" tab as the manager.
    // Only calculate fallback roles if a visible portrait is missing from the sidebar.
    let sharedFaces, fallback;
    const roleFor = (address) => {
      if (sharedFaces === undefined) sharedFaces = shared("office.faces") ?? null;
      if (sharedFaces && typeof sharedFaces === "object" && !Array.isArray(sharedFaces)
          && Object.hasOwn(sharedFaces, address) && typeof sharedFaces[address] === "string") return sharedFaces[address];
      fallback ??= deskJobs(sp, ps, list, { Boss: "manager", ...this.jobs }, desks);
      return fallback.get(address);
    };
    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, label, action) => div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(5).cursor_pointer().text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop).on_click(action).child(label);
    // One face per agent: a lone one full size, several overlapping, each framed
    // in its status colour; past four, a count.
    const faces = (staff) => {
      if (staff.length === 1) {
        const src = portraitPath(roleFor(staff[0].address));
        return src ? image(src).size(34).flex_none() : null;
      }
      const shown = staff.slice(0, 4), step = 18, size = 28;
      return div().relative().flex_none().w(size + step * (shown.length - 1)).h(size)
        .children(shown.map((a, n) => {
          const src = portraitPath(roleFor(a.address));
          return div().absolute().top(0).left(n * step).size(size).rounded(5).overflow_hidden().bg(t.raised).border(1).border_color(t[a.status] ?? t.dim)
            .when(Boolean(src), el => el.child(image(src).size(size - 2)));
        }))
        .when(staff.length > 4, el => el.child(div().absolute().right(0).bottom(0).px(3).bg(t.chrome).text_size(10).text_color(t.foreground).child(`+${staff.length - 4}`)));
    };
    const glass = layoutOptions().office_style === "glass";
    const reflect = glassControls(this);
    const item = (c, i) => {
      const seats = desks.get(c.id) ?? [];
      const staff = seats.filter(d => d.agent).map(d => d.agent);
      const others = seats.length - staff.length;
      const program = programs.get(c.id);
      const name = c.named === false || /^tb\d+$/.test(c.name) ? program?.name ?? "Terminal" : c.name;
      const people = staff.length ? faces(staff) : null;
      const close = (_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); };
      const fill = glass ? (c.active ? "#ffffff24" : "#00000000") : (c.active ? t.raised : t.chrome);
      const rim = glass ? (c.active ? "#ffffff40" : "#00000000") : (c.active ? `${t.accent}99` : t.chrome);
      return h_flex().id(`tab-${c.id}`).relative().h(glass ? 34 : 38).px(glass ? 10 : 6).gap(5).items_center().flex_none().rounded(glass ? 16 : 7).text_size(12)
        .cursor_pointer().tooltip(name)
        .when(i <= active, el => el.on_size_change(reveal))
        .border(1).border_color(rim).bg(fill).text_color(c.active ? t.foreground : t.muted)
        .hover(s => glass ? s.bg(c.active ? "#ffffff35" : "#ffffff1c").border_color("#ffffff52") : s.bg(t.hover))
        .map(reflect(`tab-${c.id}`))
        // The tab you are in, lit like a neon sign: a tube round it and its glow.
        // It does not breathe: a loop repaints the whole window every frame.
        .when(c.active && !glass, el => el.children(neonFrame(`tab-neon-${c.id}`, t.accent, 7, { width: 2, glow: "40", breathe: false })))
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = c.id; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          if (from === c.id) run("tab.select", { id: c.id });
          else if (from && shown.some(tab => tab.id === from)) run("tab.move", { id: from, index: c.index });
        })
        .on_mouse_down("middle", close)
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "office-menu", kind: "popup", frame: "none", width: 230, height: 230, props: { tab: "tab", target: { id: c.id, space: space.id }, frameless: true } }); })
        .when(Boolean(people), el => el.child(people))
        .when(!people && Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14)))
        .when(staff.length > 0 && others > 0, el => el.child(h_flex().flex_none().gap(2).items_center().text_size(10.5).text_color(t.dim)
          .child(svg("mods/office-chrome/terminal.svg").size(12).text_color(t.dim))
          .when(others > 1, el => el.child(String(others)))))
        .child(div().max_w(148).truncate().child(c.zoomed ? `${name} Z` : name))
        // Held still: a spinning icon repaints the whole window forever.
        .when(c.status === "working", el => el.child(svg("mods/office-chrome/spinner.svg").size(12).flex_none().text_color(t.working)))
        .when(c.status === "blocked" || c.status === "done", el => el.child(div().size(6).rounded(3).bg(t[c.status])))
        .when(c.active, el => el.child(div().id(`close-${c.id}`).size(18).flex_none().flex().items_center().justify_center()
          .rounded(4).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.blocked)).tooltip("Close tab")
          .on_mouse_down("left", stop).on_click(close).child(svg("mods/pane/close.svg").size(12))));
    };
    const root = layout(), sidebar = find(root, "sidebar"), w = window();
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(10, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 10;
    const panel = find(root, "panel"), body = find(root, "panel-body");
    // Changes is the first tab of the Files panel (office-files), not a panel of its own.
    const herdrPanels = shared("workspace.panels") ?? ["files", "changes"];
    const enabled = [...(herdrPanels.includes("files") || herdrPanels.includes("changes") ? ["files"] : []), "office", ...(this.hasPython !== false ? ["office-swarm"] : [])];
    this.syncPanel(space, panel, body, enabled);
    this.fitPanel(panel, body);
    const dirty = shared("office.dirtyCount");
    const dirtyCount = space?.id && dirty && dirty.spaceId === space.id && typeof dirty.count === "number" && dirty.count > 0 ? dirty.count : 0;
    const panelButton = (id, label, icon, badge = 0) => {
      const on = Boolean(panel && !panel.hidden && body?.active === id);
      const countText = badge > 99 ? "99+" : badge > 0 ? String(badge) : "";
      const tip = `${on ? `Close ${label}` : `Open ${label}`}${badge > 0 ? ` (${badge} changed)` : ""}`;
      return h_flex().id(`panel-${id}`).h(glass ? 30 : 26).px(glass ? 8 : 4).gap(4).flex_none().items_center().rounded(glass ? 15 : 5).cursor_pointer()
        .when(glass, el => el.border(1).border_color(on ? "#ffffff35" : "#00000000"))
        .map(reflect(`panel-${id}`))
        .when((glass || this.compact) && on, el => el.bg(t.selected))
        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
        .tooltip(tip)
        .on_click(() => {
          if (on) run("layout.hide", { id: "panel" });
          else { run("layout.select", { stack: "panel-body", child: id }); run("layout.show", { id: "panel" }); }
        })
        .child((icon.endsWith(".svg") ? svg(icon).size(18).text_color(on ? t.foreground : t.muted) : image(icon).size(18)).flex_none().opacity(on ? 1 : 0.75))
        .when(!this.compact && glass, el => el.child(div().text_size(12).text_color(on ? t.foreground : t.muted).child(label)))
        .when(!this.compact && !glass, el => el.child(neonSign(`panel-sign-${id}`, label, SIGN[id] ?? NEON, 2, { lit: on, still: shared("office.fxOff") === true })))
        .when(Boolean(countText), el => el.child(div().id(`panel-${id}-badge`).flex_none().px(glass ? 5 : 4).py(1).rounded(99)
          .bg(glass ? "#7fe3f026" : t.raised).border(1).border_color(glass ? "#7fe3f055" : `${SIGN[id] ?? t.accent}66`)
          .text_size(10).font_semibold().text_color(glass ? "#bdf2fa" : SIGN[id] ?? t.accent).child(countText)));
    };
    return h_flex().id("office-tabs").size_full().min_w(0).px(10).pl(lightsPadding).gap(3).items_center()
      .on_size_change((size, cx) => {
        const compact = size.width / settings().zoom < 680;
        if (compact !== this.compact) { this.compact = compact; cx.notify(); }
      })
      .on_mouse_up("left", () => { this.pressed = null; })
      .on_scroll_wheel(e => {
        const dy = e.delta_lines?.y ?? e.delta.y;
        if (!dy || shown.length < 2 || active < 0) return;
        if (!e.delta_lines && (Math.abs(dy) < 1 || Date.now() - this.lastWheel < 100)) return;
        this.lastWheel = Date.now();
        run("tab.select", { id: shown[(active + (dy > 0 ? -1 : 1) + shown.length) % shown.length].id });
      })
      .child(h_flex().id("tab-scroll").flex_1().min_w(0).h_full().items_center().gap(3).overflow_x_scrollbar()
        .track_scroll(this.scroll).on_size_change(reveal).children(shown.map(item)))
      .child(button("tab-new", "+", () => openOverlay({ mod: "office-menu", kind: "popup", frame: "none", width: 250, height: 512, props: { surface: "new" } })).tooltip("New tab"))
      .when(enabled.includes("files"), el => el.child(panelButton("files", "Files", "mods/office-tabs/art/files.png", dirtyCount)))
      .child(panelButton("office", "Office", "mods/office-tabs/art/office.png"))
      .when(this.hasPython !== false, el => el.child(panelButton("office-swarm", "Swarm", "mods/office-swarm/swarm.svg")))
      .when(w?.buttons, el => el.child(button("minimize", w.platform === "windows" ? svg("mods/office-tabs/win-min.svg").size(16) : "−", () => run("window.minimize")))
        .child(button("maximize", w.platform === "windows" ? svg(`mods/office-tabs/${w.maximized ? "win-restore" : "win-max"}.svg`).size(16) : "□", () => run("window.maximize")))
        .child(button("close-window", w.platform === "windows" ? svg("mods/office-tabs/win-close.svg").size(16) : svg("mods/pane/close.svg").size(13), () => run("window.close"))));
  }
}
