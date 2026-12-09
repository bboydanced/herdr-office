// Office floor bug hunt. Native motion handles the wandering, flight and fade;
// JS redraws only when a bug changes phase.
import { div, image } from "gpui-kit";
import { FX } from "./fx/assets.js";
import { FX_END, pickBossSkill, place } from "./fx.js";

/** @type {(keyof FX)[]} */
export const BUGS = ["bug-slime", "bug-bat", "bug-ghost", "bug-eyeball"];
/** @type {(keyof FX)[]} */
export const BUG_DEATH = ["poof", "soul-rise"];
export const BUG_EVERY = [20000, 45000];
export const BUG_MAX = 3;
export const BUG_STAY = 60000;
export const BUG_EDGE = 28, BUG_TOP = 70;
const BOLT_READY = 48; // paint the starting position before changing the native target
const BOLT_SETTLE = 34; // let the last frame of the flight reach its target
const FADE = /** @type {const} */ ({ delay: 100, duration: 560, easing: "ease-out" });

/** @typedef {import("gpui-kit").Context} Context */
/** @typedef {import("gpui-kit").MouseButtonEvent} MouseButtonEvent */
/** @typedef {import("gpui-kit").Point} Point */
/** @typedef {{ from: number, to: number, period: number }} Leg */
/** @typedef {ReturnType<typeof pickBossSkill>} BossSkill */
/** @typedef {{ x: number, y: number, from: Point, to: Point, ux: number, uy: number, ms: number, skill: BossSkill, go: boolean, death: keyof FX | null }} Strike */
/** @typedef {[along: number, across: number, size: number, color: string, opacity: number]} Pixel */
/** @type {Record<BossSkill, { pace: number, spread: number[], pixels: Pixel[] }>} */
const SHOTS = {
  "arcane-missiles": {
    pace: 1.35, spread: [0, -12, 12],
    pixels: [[-10, 0, 3, "#a66bff", 0.45], [-5, 0, 5, "#cb89ff", 0.8], [0, 0, 8, "#bd79ff", 0.75], [0, 0, 4, "#fff2ff", 1]],
  },
  "chain-lightning": {
    pace: 0.95, spread: [0],
    pixels: [[-24, -4, 4, "#4fbcff", 0.5], [-20, -4, 5, "#74ddff", 0.7], [-16, -1, 5, "#70e7ff", 0.9],
      [-12, 2, 5, "#91f6ff", 0.95], [-8, 4, 5, "#b9ffff", 1], [-4, 2, 5, "#d2ffff", 1], [0, 0, 5, "#f7ffff", 1]],
  },
  "ice-lance-throw": {
    pace: 1.65, spread: [0],
    pixels: [[-24, -4, 3, "#52a3ed", 0.55], [-20, 5, 4, "#7db9ff", 0.75], [-15, 0, 7, "#4898f0", 0.85],
      [-10, 0, 10, "#70baff", 0.95], [-5, 0, 8, "#aedcff", 1], [-2, 0, 6, "#d7f1ff", 1], [0, 0, 3, "#ffffff", 1]],
  },
};
/** @typedef {{ id: number, kind: keyof FX, x: Leg, y: Leg, strike: Strike | null }} Bug */

export class BugHunt {
  /** @param {() => boolean} free @param {(cx: Context) => void} onSquash */
  constructor(free, onSquash = () => {}, rand = Math.random) {
    this.free = free;
    this.onSquash = onSquash;
    this.rand = rand;
    /** @type {Bug[]} */
    this.bugs = [];
    this.n = 0;
    /** @type {BossSkill | null} */
    this.lastSkill = null;
    /** @type {import("gpui-kit").Size | null} */
    this.box = null; // the floor's size in points
    this.hit = false; // the release of a bug press is not a lucky click
    /** @type {{ bug: Bug, local: Point | undefined } | null} */
    this.picked = null; // from the bug's handler to the stage's handler, in the same press
  }

  /** @param {Context} cx */
  start(cx) {
    const [lo, hi] = BUG_EVERY;
    cx.timer.after(lo + this.rand() * (hi - lo), (cx) => this.spawn(cx));
  }

  /** @param {(keyof FX)[]} list */
  pick(list) {
    return list[Math.min(list.length - 1, Math.floor(this.rand() * list.length))];
  }

  /** @param {Context} cx */
  spawn(cx) {
    this.start(cx);
    const box = this.box;
    if (!box || this.bugs.length >= BUG_MAX || !this.free()) return false;
    const x0 = BUG_EDGE, x1 = box.width - BUG_EDGE, y0 = BUG_TOP, y1 = box.height - BUG_EDGE;
    if (x1 - x0 < 40 || y1 - y0 < 40) return false;
    /** @param {number} lo @param {number} hi */
    const leg = (lo, hi) => {
      const from = Math.round(lo + this.rand() * (hi - lo)), to = Math.round(lo + this.rand() * (hi - lo));
      return { from, to, period: Math.max(3000, Math.round((Math.abs(to - from) * 2000) / (18 + this.rand() * 14))) };
    };
    /** @type {Bug} */
    const bug = { id: ++this.n, kind: this.pick(BUGS), x: leg(x0, x1), y: leg(y0, y1), strike: null };
    this.bugs.push(bug);
    cx.timer.after(BUG_STAY, (cx) => { if (!bug.strike) this.remove(cx, bug); });
    cx.notify();
    return true;
  }

  /** @param {Context} cx @param {Bug} bug */
  remove(cx, bug) {
    this.bugs = this.bugs.filter((b) => b !== bug);
    cx.notify();
  }

  swallow() {
    const was = this.hit;
    this.hit = false;
    return was;
  }

  firing() {
    return this.bugs.some((b) => b.strike && !b.strike.death);
  }

  /** @param {MouseButtonEvent} e @param {Context} cx @param {Point} from @param {number} zoom @param {boolean} left */
  press(e, cx, from, zoom, left) {
    const picked = this.picked;
    this.picked = null;
    if (!picked) return;
    cx.stop_propagation();
    if (left) this.hit = true;
    const { bug, local } = picked;
    const at = e.local_position;
    if (!local || !at || bug.strike || !this.free()) return;
    // Both positions are from the same event: their difference is the live
    // top-left of the moving sprite, relative to the stage (not the window).
    const fx = FX[bug.kind];
    const x = (at.x - local.x) / zoom, y = (at.y - local.y) / zoom;
    const to = { x: x + fx.w / 2, y: y + fx.h / 2 };
    const dx = to.x - from.x, dy = to.y - from.y;
    const distance = Math.hypot(dx, dy);
    const skill = pickBossSkill(this.lastSkill, this.rand());
    this.lastSkill = skill;
    const ms = Math.round(Math.max(220, Math.min(850, distance * SHOTS[skill].pace)));
    /** @type {Strike} */
    const strike = { x: x + fx.ox, y: y + fx.oy, from, to, ux: distance ? dx / distance : 1, uy: distance ? dy / distance : 0,
      ms, skill, go: false, death: null };
    bug.strike = strike; // pin the selected bug in place, still fully visible
    cx.notify();
    cx.timer.after(BOLT_READY, (cx) => {
      if (!this.free()) return this.remove(cx, bug);
      strike.go = true;
      cx.notify();
      cx.timer.after(ms + BOLT_SETTLE, (cx) => {
        if (!this.free()) return this.remove(cx, bug);
        strike.death = this.pick(BUG_DEATH);
        this.onSquash(cx);
        // Bug effects have their own cap (BUG_MAX), so a busy desk effect
        // cannot make a bug disappear instead of playing its hit animation.
        cx.timer.after(FX[strike.death].ms - FX_END, (cx) => this.remove(cx, bug));
        cx.notify();
      });
    });
  }

  /** @param {Point} from */
  draw(from, zoom = 1) {
    if (!this.bugs.length) return [];
    return [div().id("bug-stage").absolute().left(0).top(0).size_full()
      .on_mouse_down("left", (e, cx) => this.press(e, cx, from, zoom, true))
      .on_mouse_down("right", (e, cx) => this.press(e, cx, from, zoom, false))
      .children(this.bugs.map((b) => this.sprite(b)))
      .children(this.bugs.filter((b) => b.strike && !b.strike.death).map((b) => bolt(b.id, b.strike)))];
  }

  /** @param {Bug} b */
  sprite(b) {
    const { strike } = b, fx = FX[b.kind];
    /** @param {MouseButtonEvent} e */
    const pick = (e) => { this.picked ??= { bug: b, local: e.local_position }; };
    const x = div().id(`bug-${b.id}`).absolute().left(strike?.x ?? b.x.from).top(strike?.y ?? b.y.from).w(0).h(0);
    const y = div().id(`bug-y-${b.id}`).absolute().left(0).top(0).w(0).h(0);
    if (!strike) {
      x.loop("left", { from: b.x.from, to: b.x.to, period: b.x.period });
      y.loop("top", { from: 0, to: b.y.to - b.y.from, period: b.y.period });
    }
    const body = div().id(`bug-hit-${b.id}`).absolute().left(-fx.ox).top(-fx.oy).w(fx.w).h(fx.h)
      .opacity(strike?.death ? 0 : 1).transition("opacity", FADE)
      .child(image(`mods/office-agents/fx/${b.kind}.webp`).id(`bug-img-${b.id}`).w(fx.w).h(fx.h));
    if (!strike) body.cursor_pointer().on_mouse_down("left", pick).on_mouse_down("right", pick);
    y.child(body);
    if (strike?.death) y.child(place(strike.death, `bug-impact-${b.id}`, { x: 0, top: 0 }));
    return x.child(y);
  }
}

/** @param {number} id @param {Strike} strike */
function bolt(id, { go, from, to, ux, uy, ms, skill }) {
  const { spread, pixels } = SHOTS[skill];
  return div().id(`bug-bolt-${id}-${skill}`).absolute().left(0).top(0).w(0).h(0)
    .children(spread.map((offset, i) => {
      const x = go ? to.x : from.x - uy * offset, y = go ? to.y : from.y + ux * offset;
      // The extra missiles fan out from the hand and launch a beat later,
      // but all three arrive together on the same impact frame.
      const delay = i * 45;
      const glide = /** @type {const} */ ({ duration: ms - delay, delay, easing: "linear" });
      return div().id(`bug-missile-${id}-${i}`).absolute().left(x).top(y).w(0).h(0)
        .transition("left", glide).transition("top", glide)
        .children(pixels.map(([along, across, size, color, opacity]) => div().absolute()
          .left(ux * along - uy * across - size / 2).top(uy * along + ux * across - size / 2)
          .size(size).bg(color).opacity(opacity)));
    }));
}
