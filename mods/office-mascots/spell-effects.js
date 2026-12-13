import { div, image } from "gpui-kit";
import { bossAnimation, SPELLS } from "./spells.js";

const DIR = "mods/office-mascots/art";
const RAY = [0, -4, 3, -2, 5, 0];
const EMBERS = [[-16, -5], [-10, -15], [3, -18], [14, -10], [17, 3], [10, 13], [-6, 16], [-15, 10]];

/**
 * One set of visuals for mushroom casts, Volleys and the Task Boss raid.
 * Stable ids and native transitions keep flight in sync with the hit timer.
 * @param {string} id
 * @param {ReturnType<import('./spells.js').aimSpell>} shot
 * @param {"ready" | "flight" | "hit"} phase
 * @param {boolean} [landed]
 */
export function bossSpellEffect(id, shot, phase, landed = true) {
  const { skill, from, target, flight } = shot;
  const { sprite, color, core, glow } = SPELLS[skill];
  const ready = phase === "ready", hit = phase === "hit";
  const out = [];

  if (ready) out.push(div().id(`${id}-charge`).absolute().left(from.x - 11).top(from.y - 11).size(22)
    .rounded(11).border(1).border_color(color).bg(glow));

  const animation = bossAnimation(shot);
  if (animation) {
    if (hit && !landed) return out;
    const { x, y } = ready ? animation.start : animation.end;
    const move = { duration: flight, easing: /** @type {const} */ ("linear") };
    out.push(div().id(`${id}-boss-cast`).absolute().left(x).top(y).size(0)
      .transition("left", move).transition("top", move)
      .when(!ready, (el) => el.child(image(animation.art).id(`${id}-boss-art`).absolute()
        .left(0).top(0).w(animation.w).h(animation.h))));
    return out;
  }

  const art = `${DIR}/${sprite}.svg`;
  if (!hit) {
    const dx = target.x - from.x, dy = target.y - from.y;
    const steps = Math.min(25, Math.max(3, Math.ceil(Math.hypot(dx, dy) / 19)));
    for (let i = 1; i <= steps; i++) {
      const q = i / steps, w = Math.max(12, Math.abs(dx) / steps + 5);
      const y = from.y + dy * q + (i === steps ? 0 : RAY[i % RAY.length]);
      const reveal = { duration: 65, delay: Math.max(0, Math.round(flight * q) - 65), easing: /** @type {const} */ ("ease-out") };
      out.push(div().id(`${id}-ray-${i}`).absolute().left(from.x + dx * q - w / 2).top(y - 5).w(w).h(10)
        .opacity(ready ? 0 : 1).transition("opacity", reveal).bg(glow)
        .child(div().absolute().left(0).right(0).top(2).h(6).bg(color))
        .child(div().absolute().left(0).right(0).top(4).h(2).bg(core))
        .child(div().absolute().left(w / 2).top(i % 2 ? -4 : 11).size(3).bg(i % 2 ? color : "#80f4ea")));
    }
    const { x, y } = ready ? from : target;
    const move = { duration: flight, easing: /** @type {const} */ ("linear") };
    out.push(div().id(`${id}-head`).absolute().left(x - 10.5).top(y - 10.5).size(21)
      .transition("left", move).transition("top", move).child(image(art).size(21)));
  } else if (landed) {
    const radius = 17;
    out.push(div().id(`${id}-impact`).absolute().left(target.x - radius).top(target.y - radius).size(radius * 2)
      .rounded(radius).border(2).border_color(color).bg(glow)
      .child(image(art).absolute().left(radius - 8).top(radius - 8).size(16))
      .children(EMBERS.map(([x, y], i) => div().absolute().left(radius + x - 2).top(radius + y - 2)
        .size(i % 2 ? 2 : 4).bg(i % 2 ? core : color))));
  }
  return out;
}
