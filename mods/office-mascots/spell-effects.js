import { div, image } from "gpui-kit";
import { SPELLS } from "./spells.js";

const DIR = "mods/office-mascots/art";
const FAN = [-60, 10, -38, 23, -16];
const RAY = [0, -4, 3, -2, 5, 0];
const EMBERS = [[-16, -5], [-10, -15], [3, -18], [14, -10], [17, 3], [10, 13], [-6, 16], [-15, 10]];

/**
 * One set of visuals for mushroom casts, Volleys and the Task Boss raid.
 * Stable ids and native transitions keep flight in sync with the hit timer
 * without a JS tick for every frame.
 * @param {string} id
 * @param {ReturnType<import('./spells.js').aimSpell>} shot
 * @param {"ready" | "flight" | "hit"} phase
 * @param {boolean} [landed]
 */
export function bossSpellEffect(id, shot, phase, landed = true) {
  const { skill, from, target, flight } = shot;
  const { sprite, color, core, glow } = SPELLS[skill];
  const ready = phase === "ready", hit = phase === "hit";
  const dx = target.x - from.x, dy = target.y - from.y;
  const dir = dx < 0 ? -1 : 1;
  const distance = Math.hypot(dx, dy);
  const ray = skill === "chain-lightning", swarm = skill === "arcane-missiles";
  const size = ray ? 21 : swarm ? 17 : 34;
  const art = `${DIR}/${sprite}.svg`;
  const projectile = swarm ? `${DIR}/${sprite}-${dir > 0 ? "r" : "l"}.svg` : art;
  const out = [];

  if (ready) out.push(div().id(`${id}-charge`).absolute().left(from.x - 11).top(from.y - 11).size(22)
    .rounded(11).border(1).border_color(color).bg(glow));

  if (ray && !hit) {
    const steps = Math.min(25, Math.max(3, Math.ceil(distance / 19)));
    for (let i = 1; i <= steps; i++) {
      const q = i / steps, w = Math.max(12, Math.abs(dx) / steps + 5);
      const y = from.y + dy * q + (i === steps ? 0 : RAY[i % RAY.length]);
      const move = { duration: Math.round(flight * q), easing: /** @type {const} */ ("linear") };
      const reveal = { duration: 65, delay: Math.max(0, move.duration - 65), easing: /** @type {const} */ ("ease-out") };
      out.push(div().id(`${id}-ray-${i}`).absolute().left(from.x + dx * q - w / 2).top(y - 5).w(w).h(10)
        .opacity(ready ? 0 : 1).transition("opacity", reveal).bg(glow)
        .child(div().absolute().left(0).right(0).top(2).h(6).bg(color))
        .child(div().absolute().left(0).right(0).top(4).h(2).bg(core))
        .child(div().absolute().left(w / 2).top(i % 2 ? -4 : 11).size(3).bg(i % 2 ? color : "#80f4ea")));
    }
  }
  if (!hit) {
    for (const [i, bend] of (swarm ? FAN : [ray ? 0 : -23]).entries()) {
      const { x, y } = ready ? from : target;
      const delay = swarm ? i * 43 : 0;
      const move = { duration: flight - delay, delay, easing: /** @type {const} */ ("linear") };
      const head = div().id(`${id}-head-${i}`).absolute().left(x - size / 2).top(y - size / 2).size(size)
        .transition("left", move).transition("top", move);
      // Opposite easing curves cancel at both endpoints. Between them the
      // missiles fan away from the flight line and converge back on the mark.
      const arc = Math.round(bend * Math.min(1, distance / 170));
      const outer = div().id(`${id}-arc-out-${i}`).absolute().left(0).top(ready ? 0 : arc).size(size)
        .transition("top", { ...move, easing: "ease-out" });
      const inner = div().id(`${id}-arc-in-${i}`).absolute().left(0).top(ready ? 0 : -arc).size(size)
        .transition("top", { ...move, easing: "ease-in" });
      if (!ray) {
        const length = Math.min(swarm ? 31 : 76, Math.round(distance * 0.29));
        const thick = swarm ? 6 : 14;
        const tail = div().id(`${id}-tail-${i}`).absolute().top((size - thick) / 2).h(thick)
          .w(ready ? 0 : length).transition("width", { duration: 245, delay, easing: "ease-out" }).bg(glow)
          .child(div().absolute().left(0).right(0).top(thick / 2 - 1).h(2).bg(color));
        if (dir > 0) tail.right(size - 5); else tail.left(size - 5);
        inner.child(tail);
      }
      out.push(head.child(outer.child(inner.child(image(projectile).size(size)))));
    }
  }
  if (hit && landed) {
    const ice = skill === "ice-lance-throw";
    const radius = ice ? 21 : 17;
    if (ice) out.push(div().id(`${id}-frost-ring`).absolute().left(target.x - 29).top(target.y - 15).w(58).h(30)
      .rounded(15).border(2).border_color(color).bg(glow)
      .loop("opacity", { from: 0.9, to: 0.3, period: 650, easing: "ease-out" }));
    out.push(div().id(`${id}-impact`).absolute().left(target.x - radius).top(target.y - radius).size(radius * 2)
      .rounded(radius).border(2).border_color(color).bg(glow)
      .child(image(art).absolute().left(radius - 8).top(radius - 8).size(16))
      .children(EMBERS.map(([x, y], i) => div().absolute().left(radius + x - 2).top(radius + y - 2)
        .size(i % 2 ? 2 : 4).bg(i % 2 ? core : color))));
  }
  return out;
}
