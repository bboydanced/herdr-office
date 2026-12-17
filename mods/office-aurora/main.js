// Paints soft moving color along the edges of the Office panes.
import { View, div, image } from "gpui-kit";
import { layout, layoutOptions, props, settings, shared, window as appWindow } from "herdr";

const ASSET = "mods/office-aurora";
const BOTTOM_ASPECT = 432 / 144;
const EDGE_ASPECT = 432 / 40;
const area = () => props()?.area ?? "center";
const animate = (win) => win.visible && win.active && shared("office.fxOff") !== true;

/** @typedef {{ id?: string, children?: LayoutNode[], hidden?: boolean, size?: { px?: number }, padding?: number | [number, number], gap?: number }} LayoutNode */

/** @param {LayoutNode} node @returns {number} */
function verticalPadding(node) {
  return Array.isArray(node.padding) ? node.padding[0] : node.padding ?? 0;
}

// The top and bottom bars are the other children of the work column. Sizes
// in the layout are unzoomed; the GPUI viewport and size events are zoomed.
function stageHeight(side = area(), zoom = Number(settings().zoom) || 1) {
  const height = globalThis.window.viewport_size().height / zoom;
  const root = /** @type {LayoutNode | null} */ (layout());
  if (!root) return height;
  const inner = height - 2 * verticalPadding(root);
  if (side === "left") return Math.max(0, inner);
  const work = root.children?.find((node) => node.id === "work");
  if (!work) return Math.max(0, inner);
  let body, fixed = 0, shown = 0;
  for (const node of work.children ?? []) {
    if (node.hidden) continue;
    shown++;
    if (!body && node.id === "work-body") body = node;
    else fixed += node.size?.px ?? 0;
  }
  const panel = side === "right" && body?.children?.find((node) => node.id === "panel");
  const gaps = Math.max(0, shown - 1) * (work.gap ?? 0);
  const padding = verticalPadding(work) + (body ? verticalPadding(body) : 0)
    + (panel ? verticalPadding(panel) : 0);
  return Math.max(0, inner - fixed - gaps - 2 * padding);
}

// A zero-height stack header paints before the active tab. The stack clips
// the absolutely positioned art; the terminal and header stay interactive.
export default class BottomAurora extends View {
  width = 0;
  height = 0;
  animated = false;

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    // Options re-render this same instance; don't keep a timer for static styles.
    const style = layoutOptions().office_style ?? "aurora";
    const win = appWindow();
    if (!win || style !== "aurora") {
      this.resizeTimer?.cancel();
      this.resizeTimer = null;
      return div();
    }
    // A height-only resize doesn't change the zero-height header's bounds.
    // GPUI drives image frames; this timer only refreshes geometry on resize.
    this.resizeTimer ??= cx.timer.every(250, (cx) => {
      const current = appWindow();
      if (current && (animate(current) !== this.animated || (current.visible && stageHeight() !== this.height))) cx.notify();
    });
    this.animated = animate(win);
    const side = area(), zoom = Number(settings().zoom) || 1;
    this.height = stageHeight(side, zoom);
    const height = this.height;
    const width = this.width / zoom;
    const center = side === "center";
    const bottom = Math.max(width / BOTTOM_ASPECT, height * (center ? 0.50 : 0.42));
    const top = Math.max(width / EDGE_ASPECT, height * 0.14);
    const edge = Math.max(height / EDGE_ASPECT, width * 0.055);
    const halo = center ? 0.60 : 0.14;
    /** @param {string} name @param {number} x @param {number} y @param {number} w @param {number} h @param {number} opacity */
    const strip = (name, x, y, w, h, opacity) => image(`${ASSET}/${name}.${this.animated ? "webp" : "png"}`)
      .id(`office-aurora-${name}-${this.animated ? "moving" : "still"}`)
      .absolute().left(x).top(y).w(w).h(h).opacity(opacity);
    return div().relative().w_full()
      .on_size_change((size, cx) => {
        if (size.width !== this.width) { this.width = size.width; cx.notify(); }
      })
      .when(width > 0 && height > 0, (el) => el
        .child(strip("bottom", (width - bottom * BOTTOM_ASPECT) / 2, height - bottom, bottom * BOTTOM_ASPECT, bottom, center ? 1 : 0.26))
        .child(strip("top", (width - top * EDGE_ASPECT) / 2, 0, top * EDGE_ASPECT, top, halo))
        .child(strip("left", 0, (height - edge * EDGE_ASPECT) / 2, edge, edge * EDGE_ASPECT, halo))
        .child(strip("right", width - edge, (height - edge * EDGE_ASPECT) / 2, edge, edge * EDGE_ASPECT, halo)));
  }
}
