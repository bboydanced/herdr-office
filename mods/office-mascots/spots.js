// Where the mascots' frameless windows sit over the Office layout
// (layouts/office.json): the bottom right of the tab's panes, and of the
// sidebar's Office Agent list. Herdr tells no block where it is, so this works
// it out from the layout's sizes and the window's; test/mascots.test.mjs runs it.
import { STAGE_H } from "./lib.js";
import { FIELD_H } from "./pipes.js";

/** @param {Spot} spot */
export const stageHeight = (spot) => spot === "agents" ? FIELD_H : STAGE_H;

const PANE_MAX_W = 760;
export const SPOTS = /** @type {const} */ (["pane", "agents"]);
/** @typedef {(typeof SPOTS)[number]} Spot */
/** @typedef {{ id?: string, children?: LayoutNode[], hidden?: boolean, size?: { px?: number }, padding?: number, gap?: number }} LayoutNode */
/** @typedef {{ x: number, y: number, w: number }} Placement */
// Points in from the edge: the pane's clear of its scrollbar, the list's of
// the sidebar's border. The list's window spans the sidebar's width.
const INSET = { pane: { x: 16, y: 6 }, agents: { x: 8, y: 3 } };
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
  /** @param {Spot} spot @param {number} right @param {number} bottom @param {number} left @param {number} width */
  const corner = (spot, right, bottom, left, width) => {
    const x = right - INSET[spot].x - width, y = bottom - INSET[spot].y - stageHeight(spot);
    if (width >= MIN_W && x >= left && y >= 0) out[spot] = { x: Math.round(x * zoom), y: Math.round(y * zoom), w: Math.round(width * zoom) };
  };
  const main = find(root, "main");
  if (main && !main.hidden) {
    const panel = px(find(root, "panel")), status = px(find(root, "status"));
    const left = pad + (side ? side + gap : 0);
    const right = W - pad - (panel ? panel + (find(root, "work-body")?.gap ?? 0) : 0);
    const bottom = H - pad - (status ? status + (find(root, "work")?.gap ?? 0) : 0);
    const width = Math.min(PANE_MAX_W, right - left - 2 * INSET.pane.x);
    corner("pane", right, bottom, left, width);
  }
  const agents = find(root, "agents");
  if (agents && !agents.hidden && side) {
    // Across the whole sidebar, not the bottom-right corner of 200 points.
    corner("agents", pad + side, H - pad - px(find(root, "sidebar-footer")), pad, side - 2 * INSET.agents.x);
  }
  return out;
}
