// The Office Agent logo in blocks: a chibi at a laptop in a night office, a
// moon in the window and a plant, in a rounded tile. A 16-cell grid at
// `size / 16` points a cell, every edge rounded to a whole point.
import { div } from "gpui-kit";

const SKIN = "#f6d3b9", HAIR = "#7a4b32", SUIT = "#5b6f9e", INK = "#2a2230";

export function logo(size = 32) {
  const u = size / 16;
  const q = (v) => Math.round(v * u);
  const r = (x, y, w, h, c, rad = 0, line = null) => {
    const L = q(x), T = q(y);
    const el = div().absolute().left(L).top(T).w(Math.max(1, q(x + w) - L)).h(Math.max(1, q(y + h) - T)).bg(c).rounded(q(rad));
    return line ? el.border(1).border_color(line) : el;
  };
  const CYAN = "#7fe3f0", NIGHT = "#121633";
  const parts = [
    r(0, 0, 16, 16, "#1d2245", 4, "#9d8cf0"),
    // Night shift: a crescent above the skyline and a sprout by the desk.
    r(9, 1.5, 5.5, 5.5, NIGHT, 0.5, "#3a4170"),
    r(12, 2.5, 2, 2, "#f3e8c0", 1), r(11.5, 2, 2, 2, NIGHT, 1),
    r(12, 4.5, 2, 2, "#353e72"),
    r(12.5, 5, 0.5, 0.5, "#e9c45a"), r(13.5, 5.5, 0.5, 0.5, "#e9c45a"),
    r(1, 9.5, 1.5, 1.5, "#a6da95", 0.5), r(2, 10.5, 1.5, 1, "#65bea6", 0.5),
    r(2, 11, 0.5, 1, "#65bea6"),
    r(1.5, 12, 2, 2, "#d9844f", 0.5),
    // A cyan headset around the chibi's chestnut fringe.
    r(3.5, 2.5, 9, 7, CYAN, 3), r(4, 3, 8, 7.5, HAIR, 2.5),
    r(4.5, 5.5, 7, 6.5, SKIN, 2),
    r(4, 4.5, 4, 2, HAIR, 0.5), r(5, 6, 1.5, 1, HAIR),
    r(7, 4, 2, 2, HAIR), r(9, 4.5, 2.5, 2.5, HAIR, 0.5),
    r(5.5, 4, 2, 0.5, "#b97a50"),
    ...[3, 11.5].map((x) => r(x, 7, 1.5, 3, CYAN, 0.5, "#4594b7")),
    ...[6, 9].flatMap((x) => [r(x, 7.5, 1, 2, INK), r(x, 7.5, 0.5, 0.5, "#ffffff")]),
    r(5, 9.5, 1.5, 0.5, "#f29a9a"), r(9.5, 9.5, 1.5, 0.5, "#f29a9a"),
    r(7.5, 10, 1, 0.5, "#7a3b3b"), r(3.5, 11.5, 9, 3, SUIT, 1),
    // A tiny >_ prompt on the laptop lid.
    r(4, 11, 8, 4, "#353e72", 0.5, "#8aadf4"),
    ...[[6, 12], [6.5, 12.5], [6, 13]].map(([x, y]) => r(x, y, 0.5, 0.5, CYAN)),
    r(7.5, 13, 2, 0.5, CYAN), r(3, 14, 10, 1, "#e0b07a", 0.5),
  ];
  return div().relative().size(size).flex_none().children(parts);
}
