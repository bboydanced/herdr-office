// Where the mascots' frameless windows sit over the Office layout
// (layouts/office.json): the bottom right of the tab's panes, and of the
// sidebar's Office Agent list. Herdr tells no block where it is, so this works
// it out from the layout's sizes and the window's; test/mascots.test.mjs runs it.
import { STAGE_H } from "./lib.js";

export const STAGE_W = 200;
export const SPOTS = ["pane", "agents"];
// Points in from the edge: the pane's clear of its scrollbar, the list's of
// the sidebar's border. The list's window spans the sidebar's width.
const INSET = { pane: { x: 16, y: 6 }, agents: { x: 8, y: 3 } };
const MIN_W = 120;   // narrower than this, no room for the shelf and its mascots

function find(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) {
    const hit = find(c, id);
    if (hit) return hit;
  }
  return null;
}
const px = (node) => (node && !node.hidden ? node.size?.px ?? 0 : 0);

// `root`: layout(); `viewport`: the window's size in window px. Each spot's top
// left and width in window px, or absent where its block is missing or too
// narrow.
export function spots(root, viewport, zoom = 1) {
  const out = {};
  if (!root || !(viewport?.width > 0) || !(viewport?.height > 0)) return out;
  const W = viewport.width / zoom, H = viewport.height / zoom;
  const pad = root.padding ?? 0, gap = root.gap ?? 0;
  const side = px(find(root, "sidebar"));
  const corner = (spot, right, bottom, left, width = STAGE_W) => {
    const x = right - INSET[spot].x - width, y = bottom - INSET[spot].y - STAGE_H;
    if (width >= MIN_W && x >= left && y >= 0) out[spot] = { x: Math.round(x * zoom), y: Math.round(y * zoom), w: Math.round(width * zoom) };
  };
  const main = find(root, "main");
  if (main && !main.hidden) {
    const panel = px(find(root, "panel")), status = px(find(root, "status"));
    corner("pane",
      W - pad - (panel ? panel + (find(root, "work-body")?.gap ?? 0) : 0),
      H - pad - (status ? status + (find(root, "work")?.gap ?? 0) : 0),
      pad + (side ? side + gap : 0));
  }
  const agents = find(root, "agents");
  if (agents && !agents.hidden && side) {
    // Across the whole sidebar, not the bottom-right corner of 200 points.
    corner("agents", pad + side, H - pad - px(find(root, "sidebar-footer")), pad, side - 2 * INSET.agents.x);
  }
  return out;
}
