// Where the mascots' frameless windows sit over the Office layout
// (layouts/office.json): the bottom right of the tab's panes, of the
// sidebar's Office Agent list, and of the right panel (Files / Office / Swarm,
// whichever is open). Herdr tells no block where it is, so this works it
// out from the layout's sizes and the window's; test/mascots.test.mjs runs it.
import { STRIP_H } from "./lib.js";
import { FIELD_H, GROUND_DEPTH } from "./pipes.js";

/** @param {Spot} spot */
export const stageHeight = (spot) => spot === "agents" ? FIELD_H : STRIP_H;

export const SPOTS = /** @type {const} */ (["pane", "agents", "panel"]);
/** @typedef {(typeof SPOTS)[number]} Spot */
/** @typedef {{ id?: string, children?: LayoutNode[], hidden?: boolean, size?: { px?: number }, padding?: number, gap?: number }} LayoutNode */
/** @typedef {{ x: number, y: number, w: number }} Placement */
// Points in from the edges: pane's left sits flush against the sidebar (2px border)
// and clears its right scrollbar (16px); agents' right sits flush against the divider (2px).
// The panel's strip sits inside its 4px padding.
const INSET = { pane: { l: 2, r: 16, y: 6 }, agents: { l: 8, r: 2, y: 3 }, panel: { l: 6, r: 6, y: 6 } };
const MIN_W = 120;   // narrower than this, no room for the shelf and its mascots

/** @param {LayoutNode|null} node @param {string} id @returns {LayoutNode|null} */
function find(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) {
    const hit = find(c, id);
    if (hit) return hit;
  }
  return null;
}
/** @param {LayoutNode|null} node */
const px = (node) => (node && !node.hidden ? node.size?.px ?? 0 : 0);

// The sidebar footer (Settings / Add machine) under the lists takes room from
// the sidebar's garden floor in the Office layout.
function sidebarFooterHeight(root) {
  const lists = find(root, "sidebar-lists"), footer = find(root, "sidebar-footer");
  if (!lists || !footer) return 0;
  for (const node of [find(root, "sidebar-content"), find(root, "sidebar")]) {
    const kids = node?.children ?? [];
    if (kids.includes(lists) && kids.includes(footer)) {
      return kids.indexOf(footer) > kids.indexOf(lists) ? px(footer) : 0;
    }
  }
  return 0;
}

// Older/custom layouts still need the Files footer's own legacy padding.
export const panelFooterPadding = (root) => px(find(root, "panel-mascot-floor")) >= STRIP_H + INSET.panel.y ? 0 : STRIP_H;

// Pixel effects off: only the centre pane strip stays, the sidebar and panel ones close.
/** @param {Partial<Record<Spot, Placement>>} all */
export const offSpots = (all) => (all.pane ? { pane: all.pane } : {});

// `root`: layout(); `viewport`: the window's size in window px. Each spot's top
// left and width in window px, or absent where its block is missing or too
// narrow.
/** @param {LayoutNode|null} root @param {{width: number, height: number}|null} viewport */
export function spots(root, viewport, zoom = 1) {
  /** @type {Partial<Record<Spot, Placement>>} */
  const out = {};
  if (!root || !viewport || !(viewport.width > 0) || !(viewport.height > 0)) return out;
  const W = viewport.width / zoom, H = viewport.height / zoom;
  const pad = root.padding ?? 0, gap = root.gap ?? 0;
  const side = px(find(root, "sidebar"));
  /** @param {Spot} spot @param {number} right @param {number} bottom @param {number} left */
  const span = (spot, right, bottom, left) => {
    const x = left + INSET[spot].l;
    const width = right - INSET[spot].r - x;
    const y = bottom - INSET[spot].y - stageHeight(spot);
    if (width >= MIN_W && x >= left && y >= 0) out[spot] = { x: Math.round(x * zoom), y: Math.round(y * zoom), w: Math.round(width * zoom) };
  };
  const main = find(root, "main");
  const statusNode = find(root, "status");
  const status = px(statusNode);
  const bottom = H - pad - (status ? status + (find(root, "center")?.gap ?? gap) : 0);
  if (main && !main.hidden) {
    const panelNode = find(root, "panel"), panel = px(panelNode);
    const sideGap = find(root, "body")?.gap ?? gap;
    const left = pad + (side ? side + sideGap : 0);
    const right = W - pad - (panel ? panel + (find(root, "work-body")?.gap ?? 0) : 0);
    span("pane", right, bottom, left);
    // The panel's strip spans the panel inside its own padding, over whichever mod shows there.
    if (panel) {
      const inset = find(root, "panel-card")?.padding ?? panelNode?.padding ?? 0;
      const panelStatus = px(find(root, "panel-status"));
      const panelBottom = panelStatus ? H - pad - panelStatus - (panelNode?.gap ?? gap) : bottom;
      span("panel", W - pad - inset, panelBottom, W - pad - panel + inset);
    }
  }
  const agents = find(root, "agents");
  if (agents && !agents.hidden && side) {
    // Level with the pane's floor, above the sidebar footer: its ground depth
    // sits below the floor line. A root-level status bar still sits below the sidebar.
    const rootStatus = statusNode && (root.children ?? []).includes(statusNode) ? bottom : H - pad;
    span("agents", pad + side, rootStatus - sidebarFooterHeight(root) - INSET.pane.y + GROUND_DEPTH + INSET.agents.y, pad);
  }
  return out;
}
