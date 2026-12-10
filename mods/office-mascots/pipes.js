// Geometry shared by the sidebar playfield and mascot movement. The pane
// and desk mascots keep their separate 88-point strips.
export const FIELD_H = 236;
export const GROUND_DEPTH = 16;
export const PIPE_W = 34;
export const PIPE_MIN_W = 120;
export const GROUND_PORTS = [0, 1];
export const SIDEBAR_PORTAL_PORT = 1;
export const PANE_PORTAL_PORT = 0;
const MARGIN = 23;
const PORTS = [
  { f: 0, h: 34, base: 0 },
  { f: 1, h: 34, base: 0 },
  { f: 0.79, h: 94, base: 63 },
  { f: 0.52, h: 138, base: 108 },
  { f: 0.20, h: 173, base: FIELD_H - GROUND_DEPTH, hanging: true },
];

/** @param {number} width */
export function portsAt(width) {
  const edge = Math.min(MARGIN, width / 2);
  return PORTS.map(({ f, ...port }) => ({ ...port, x: Math.round(edge + (width - edge * 2) * f) }));
}

/** @param {number} width */
export function panePortsAt(width) {
  return [{ h: 34, base: 0, x: Math.round(Math.min(MARGIN, width / 2)) }];
}

/** @param {{ warpPipes?: boolean, panePipe?: boolean, width: number }} s */
export function stagePorts(s) {
  return s?.warpPipes ? portsAt(s.width) : s?.panePipe ? panePortsAt(s.width) : [];
}

export const WARP_MS = { jump: 290, mouth: 80, sink: 260, arrive: 80, emerge: 260, stand: 2200, land: 390 };
