// Geometry shared by the sidebar playfield and mascot movement. The pane,
// panel and desk mascots keep their separate 88-point strips.
export const FIELD_H = 320;
export const GROUND_DEPTH = 16;
export const PIPE_W = 26;
export const H_PIPE_LEN = 26;
export const PIPE_MIN_W = 120;
export const GROUND_PORTS = [0, 1];
export const SIDEBAR_PORTAL_PORT = 1;
export const PANE_PORTAL_PORT = 0;
export const PANEL_PORTAL_PORT = 0;
export const PANE_RIGHT_PORTAL_PORT = 1;
const MARGIN = 18;
/** @typedef {{ h: number, base: number, hanging?: boolean, horizontal?: "l"|"r", len?: number }} PortShape */
/** @typedef {PortShape & {x: number}} Port */
/** @type {(PortShape & {f: number})[]} */
const PORTS = [
  { f: 0, h: 28, base: 0 },
  { f: 1, h: PIPE_W, base: 0, horizontal: "r", len: H_PIPE_LEN },
  { f: 0.78, h: 120, base: 80 },
  { f: 0.50, h: 190, base: 140 },
  { f: 0.20, h: FIELD_H - GROUND_DEPTH - 42, base: FIELD_H - GROUND_DEPTH, hanging: true },
];

/** @param {number} width */
export function portsAt(width) {
  const edge = Math.min(MARGIN, width / 2);
  return PORTS.map(({ f, ...port }) => ({
    ...port,
    x: port.horizontal === "r" ? Math.round(width - (port.len ?? H_PIPE_LEN)) : Math.round(edge + (width - edge * 2) * f),
  }));
}

/** @param {number} width @param {boolean} [right] also a pipe at the right edge (the way to the panel) */
export function panePortsAt(width, right = false) {
  const len = Math.min(H_PIPE_LEN, Math.round(width / 2));
  /** @type {Port[]} */
  const ports = [{ h: PIPE_W, base: 0, x: len, horizontal: "l", len }];
  if (right) ports.push({ h: PIPE_W, base: 0, x: width - len, horizontal: "r", len });
  return ports;
}

/** @param {{ garden?: object, warpPipes?: boolean, panePipe?: boolean, rightPipe?: boolean, width: number }} s */
export function stagePorts(s) {
  if (s?.warpPipes) return s.garden ? portsAt(s.width).slice(0, GROUND_PORTS.length) : portsAt(s.width);
  return s?.panePipe ? panePortsAt(s.width, Boolean(s.rightPipe)) : [];
}

// The pipe a mascot leaves or enters `spot` by when crossing to/from `peer`:
// the pane's side depends on which neighbour, the others each have one portal.
/** @param {string} spot @param {string} peer */
export function portalPort(spot, peer) {
  if (spot === "pane") return peer === "panel" ? PANE_RIGHT_PORTAL_PORT : PANE_PORTAL_PORT;
  return spot === "agents" ? SIDEBAR_PORTAL_PORT : PANEL_PORTAL_PORT;
}

export const WARP_MS = { jump: 290, mouth: 80, sink: 260, arrive: 80, emerge: 260, stand: 2200, land: 390 };
