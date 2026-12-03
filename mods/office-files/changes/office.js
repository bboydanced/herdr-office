// The office's look for the Git Changes fork: the theme with its tokens
// pointed at the office palette (card.js), so the panel, its menus, the diff
// tab and the graph read like the Files tab beside them. The lamp amber is
// the accent; added is green, removed red, modified amber, as in the tree.
import { theme } from "herdr";
import { LAMP, ink } from "../card.js";

export { LAMP };
export const ON_LAMP = "#2a1d10";

// A colour with its alpha set to `aa` (two hex digits): a theme colour may
// already carry one (#rrggbbaa), or be short (#rgb).
export function alpha(color, aa) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(String(color ?? ""));
  if (!m) return color;
  const hex = m[1].length === 3 ? m[1].replace(/./g, (d) => d + d) : m[1].slice(0, 6);
  return `#${hex}${aa}`;
}

export function palette() {
  const t = theme() ?? {}, c = ink();
  return {
    ...t,
    background: c.sheet, foreground: c.text, muted: c.muted, dim: c.dim,
    border: c.edge, hover: c.hover, selected: c.pick, raised: c.tab, chrome: c.tab, popover: c.sheet, input: c.edge,
    accent: LAMP, accent_foreground: ON_LAMP, solid: LAMP, solid_foreground: ON_LAMP,
    ansi1: c.red, ansi2: c.tick, blocked: LAMP,
    tag: c.tag, rule: c.rule,
  };
}
