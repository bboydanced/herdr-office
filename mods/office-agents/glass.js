// One pointer reflection per view, shared by tabs and sidebar controls. Compose
// handlers here so installing a highlight never replaces a row's drag or hover.
import { div, PathBuilder, Background } from "gpui-kit";
import { layoutOptions, settings, shared } from "herdr";

// Overlay windows have their own layout and no options of their own. Fall back
// to the saved choice for the shown Office layout there instead of drawing the
// non-glass style.
function officeOptions() {
  const opts = layoutOptions() ?? {};
  let config, name;
  const current = () => config ??= settings() ?? {};
  const get = (key, fallback) => {
    if (typeof opts[key] === "string") return opts[key];
    const layouts = current().layouts;
    name ??= shared("layout") ?? "office";
    return layouts?.[name]?.[key] ?? layouts?.office?.[key] ?? fallback;
  };
  return {
    style: get("office_style", "glass"),
    get tint() { return get("glass_tint", "medium"); },
    get paper() { return get("wallpaper", "black_violet"); },
    get zoom() { return Number(current().zoom) || 1; },
  };
}

export function officeStyle() {
  return officeOptions().style;
}

// Track retained input states, not the order of fields in a dynamic form.
// A late blur from one field must not remove the next field's focus ring.
export function watchFields(view, ...states) {
  for (const state of states) {
    state.on("focus", (_e, cx) => { view.focusedField = state; cx.notify(); });
    state.on("blur", (_e, cx) => {
      if (view.focusedField === state) { view.focusedField = null; cx.notify(); }
    });
  }
}

// Remove the host frame only when the dialog paints its own rounded border.
export function dialogFrame() {
  return officeStyle() === "glass" ? { frame: "none" } : {};
}

// Match the Office layout's frosted glass panel surface for overlay windows
// that host a layout tree (e.g. the desk terminal window). Floating windows
// sit over live terminal text, so they use a denser tint than wallpaper panels.
export function deskPanelStyle() {
  const options = officeOptions();
  if (options.style !== "glass") return {};
  const { tint } = options;
  const background = tint === "light"
    ? { gradient: ["#262235d9", "#141120e6"], angle: 155 }
    : tint === "dark"
      ? { gradient: ["#151220f2", "#0c0a13f7"], angle: 155 }
      : { gradient: ["#242033e6", "#12101cf0"], angle: 155 };
  return {
    background,
    radius: 18,
    shadow: "lg",
    border: { width: 1, color: "#ffffff36" },
  };
}

// Estimate the brightest part of the sidebar from the wallpaper and tint.
// Custom photos can be white; keep their text on a darker backing. No image
// reads on the render path, and no changes to status or workspace colours.
const SIDEBAR = {
  radius: 9, rimInset: 9, rowGap: 3, agentHeight: 34,
  text: { foreground: "#f3f4ff", muted: "#c7cee9", dim: "#abb5d6" },
  row: "#17152357", rowHover: "#50496785", rowActive: "#69568c88", shade: "#00000000",
};
const BRIGHT_SIDEBAR = {
  ...SIDEBAR,
  text: { foreground: "#ffffff", muted: "#e5e9ff", dim: "#cbd3f1" },
  row: "#17152399", rowHover: "#38324ac9", rowActive: "#453961de",
};
const PHOTO_SIDEBAR = { ...BRIGHT_SIDEBAR, shade: "#100e1b80" };

// All wallpaper/tint pairs share just three palettes, reused across renders.
function sidebarContrast({ paper, tint }) {
  if (tint === "dark") return SIDEBAR;
  if (paper === "custom") return PHOTO_SIDEBAR;
  return tint === "light" || paper === "violet" || paper === "ocean" ? BRIGHT_SIDEBAR : SIDEBAR;
}

// Floating surfaces use a denser tint than cards drawn over the wallpaper.
export function panelGlass(view) {
  const options = officeOptions();
  if (options.style !== "glass") {
    view.glint = null;
    return null;
  }
  const reflect = glassControls(view, options);
  let sidebar;
  return {
    reflect,
    get sidebar() { return sidebar ??= sidebarContrast(options); },
    sidebarRow(el, active, hot) {
      const { row, rowActive, rowHover, radius, rimInset } = this.sidebar;
      return el.relative().rounded(radius).border(1).border_color(active ? this.focus : hot ? this.rim : this.edge)
        .bg(active ? rowActive : hot ? rowHover : row)
        .hover(s => s.bg(active ? rowActive : rowHover).border_color(active ? this.focus : this.rim))
        .child(this.topRim(rimInset));
    },
    card: "#17152380", bar: "#100e1b52", input: "#261f3d99",
    edge: "#ffffff2b", rule: "#ffffff17", raised: "#ffffff12",
    hover: "#ffffff1c", selected: "#ded4ff29",
    popup: "#1e1930e8", rim: "#ffffff42", focus: "#cbbaffcc",
    field(el, state) {
      const focused = state === view.focusedField;
      return el.rounded(11).border(1).border_color(focused ? this.focus : this.edge)
        .bg(focused ? "#30264ca6" : this.input)
        .hover(s => s.border_color(focused ? this.focus : "#ffffff55"));
    },
    primary(el, id) {
      return this.shine(el, id, 15).border(1).border_color("#fff2cba6")
        .bg("#f7ca83ed").text_color("#271b11").hover(s => s.bg("#ffdda3"));
    },
    danger(el, id, radius = 15) {
      return this.shine(el, id, radius).border(1).border_color("#ff746352")
        .bg("#ff74631a").hover(s => s.bg("#ff74632e").border_color("#ff746380"));
    },
    pill(el, { active = false, danger = false, radius = 8 } = {}) {
      return el.rounded(radius).border(1)
        .border_color(danger ? "#ff9b8f80" : active ? this.focus : this.edge)
        .bg(danger ? "#d9453acc" : active ? this.selected : this.raised);
    },
    control(el, id, { enabled = true, selected = false, radius = 10 } = {}) {
      const surface = this.pill(el.relative(), { active: selected, radius }).child(this.topRim(radius));
      if (!enabled) return surface;
      return this.shine(surface, id, radius)
        .hover(s => s.border_color(this.focus).bg(selected ? "#ded4ff40" : this.hover));
    },
    check(el, on) {
      return el.rounded(5).border(1)
        .border_color(on ? "#8ff0b399" : this.rim)
        .bg(on ? "#3ca367cc" : this.raised);
    },
    well(el, radius = 13) {
      return el.rounded(radius).border(1).border_color(this.edge).bg(this.card);
    },
    topRim(inset = 14) {
      return div().absolute().top(0).left(inset).right(inset).h(1).bg("#ffffff38");
    },
    shine: (el, id, radius = 10) => reflect(id, { radius })(el.rounded(radius)),
  };
}

// Layered Liquid Glass specular sheen clipped strictly to the control's rounded
// silhouette. GPUI paint_path clips to rectangular bounds, not border-radius,
// so every surface wash and pointer sweep follows the exact corner arc and all
// rim strips stay within the flat edge between the left and right curves.
const RECT = [["0%", "0%"], ["100%", "0%"], ["100%", "100%"], ["0%", "100%"]];

function pct(v, total) {
  return `${((v / total) * 100).toFixed(2)}%`;
}

function cornerInset(x, w, r) {
  if (r <= 0) return 0;
  const dx = x < r ? r - x : x > w - r ? x - (w - r) : 0;
  return dx > 0 ? r - Math.sqrt(Math.max(0, r * r - dx * dx)) : 0;
}

function roundedSlicePts(left, right, w, h, r) {
  const span = right - left;
  if (span <= 0) return null;
  const xs = [left];
  const push = x => { if (x > left + 0.25 && x < right - 0.25) xs.push(x); };
  const steps = 6;
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    push(r * (1 - Math.cos(a)));
    push(w - r + r * Math.sin(a));
  }
  xs.push(right);
  xs.sort((a, b) => a - b);
  const top = [];
  const bottom = [];
  for (const x of xs) {
    const dy = cornerInset(x, w, r);
    const lx = pct(x - left, span);
    top.push([lx, pct(Math.min(h / 2, dy + 1), h)]);
    bottom.push([lx, pct(Math.max(h / 2, h - dy - 1), h)]);
  }
  return [...top, ...bottom.reverse()];
}

function fill(win, pts, angle, from, to) {
  const path = PathBuilder.fill().add_polygon(pts, true).build();
  return win.paint_path(path, Background.linear_gradient(angle, from, to))
    .absolute().top(0).left(0).size_full();
}

function glowBand(win, x, halfW, w, h, r, peak) {
  const left = Math.max(0, Math.round(x - halfW));
  const mid = Math.max(0, Math.min(w, Math.round(x)));
  const right = Math.min(w, Math.round(x + halfW));
  const box = div().absolute().top(0).left(0).right(0).bottom(0);
  if (mid - left >= 3) {
    const pts = roundedSlicePts(left, mid, w, h, r);
    if (pts) box.child(div().absolute().top(0).bottom(0).left(left).w(mid - left)
      .child(fill(win, pts, 90, "#ffffff00", peak)));
  }
  if (right - mid >= 3) {
    const pts = roundedSlicePts(mid, right, w, h, r);
    if (pts) box.child(div().absolute().top(0).bottom(0).left(mid).w(right - mid)
      .child(fill(win, pts, 90, peak, "#ffffff00")));
  }
  return box;
}

function rimStrip(win, x, desiredW, w, edgeInset, h, peak, edge = "top", offset = 1) {
  const flatW = w - edgeInset * 2;
  if (flatW < 6) return null;
  const sw = Math.min(desiredW, flatW);
  const left = Math.max(edgeInset, Math.min(w - edgeInset - sw, Math.round(x - sw / 2)));
  const half = Math.round(sw / 2);
  const box = div().absolute().left(left).w(sw).h(h);
  if (edge === "bottom") box.bottom(offset); else box.top(offset);
  return box
    .child(div().absolute().top(0).left(0).w(half).h(h)
      .child(fill(win, RECT, 90, "#ffffff00", peak)))
    .child(div().absolute().top(0).left(half).w(sw - half).h(h)
      .child(fill(win, RECT, 90, peak, "#ffffff00")));
}

function sheen(view) {
  const win = globalThis.window;
  if (!win || typeof win.paint_path !== "function") return null;
  const { x, width: w, height: h, radius } = view.glint;
  const r = Math.min(radius ?? Math.min(h / 2, w / 4), h / 2, w / 2);
  const edgeInset = Math.ceil(r) + 1;
  const halfW = Math.min(68, Math.max(24, Math.round(w * 0.30)));
  const coreHalfW = Math.min(34, Math.max(12, Math.round(halfW * 0.48)));
  const rimW = Math.min(84, Math.max(24, Math.round(w * 0.42)));
  const bounceW = Math.max(20, Math.round(rimW * 0.85));
  const domePts = roundedSlicePts(0, w, w, h, r);

  const layer = div().absolute().top(0).left(0).right(0).bottom(0);
  if (domePts) layer.child(fill(win, domePts, 180, "#ffffff14", "#ffffff00"));
  layer
    .child(glowBand(win, x, halfW, w, h, r, "#ffffff18"))
    .child(glowBand(win, x, coreHalfW, w, h, r, "#ffffff12"));
  const topBase = rimStrip(win, w / 2, w - edgeInset * 2, w, edgeInset, 1, "#ffffff2c", "top", 1);
  const topGlint = rimStrip(win, x, rimW, w, edgeInset, 1, "#ffffff99", "top", 1);
  const topBloom = rimStrip(win, x, rimW, w, edgeInset, 2, "#ffffff24", "top", 2);
  const botBounce = rimStrip(win, x, bounceW, w, edgeInset, 1, "#dfd6ff40", "bottom", 1);
  if (topBase) layer.child(topBase);
  if (topGlint) layer.child(topGlint);
  if (topBloom) layer.child(topBloom);
  if (botBounce) layer.child(botBounce);
  return layer;
}

export function plainControls(_id, { hover, move } = {}) {
  return el => {
    if (hover) el.on_hover(hover);
    if (move) el.on_mouse_move(move);
    return el;
  };
}

export function glassControls(view, options = officeOptions()) {
  if (options.style !== "glass") {
    view.glint = null;
    return plainControls;
  }
  const { zoom } = options;
  return (id, { hover, move, radius } = {}) => el => {
    return el.relative().overflow_hidden()
      .active(s => s.bg("#ffffff24"))
      .on_mouse_move((e, cx) => {
        move?.(e, cx);
        if (e.pressed_button) return;
        const width = e.bounds.width / zoom;
        const height = (e.bounds.height ?? 30 * zoom) / zoom;
        const inset = Math.min(12, width / 5);
        const x = Math.max(inset, Math.min(width - inset, Math.round(e.local_position.x / zoom / 2) * 2));
        if (view.glint?.id === id && view.glint.x === x && view.glint.width === width && view.glint.height === height) return;
        view.glint = { id, x, width, height, radius };
        cx.notify();
      })
      .on_hover((over, cx) => {
        hover?.(over, cx);
        if (!over && view.glint?.id === id) { view.glint = null; cx.notify(); }
      })
      .when(view.glint?.id === id, box => {
        const glint = sheen(view);
        return glint ? box.child(glint) : box;
      });
  };
}
