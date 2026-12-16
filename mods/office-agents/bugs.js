// Office floor bug hunt. Native motion handles the wandering, flight and fade;
// JS redraws only when a bug changes phase.
import { div, image } from "gpui-kit";
import { FX } from "./fx/assets.js";
import { AIM_DIRECTIONS, BOSS_AIM } from "./fx/aim/assets.js";
import { FX_END, pickBossSkill, place } from "./fx.js";

/** @type {(keyof FX)[]} */
export const BUGS = ["bug-slime", "bug-bat", "bug-ghost", "bug-eyeball"];
/** @type {(keyof FX)[]} */
export const BUG_DEATH = ["poof", "soul-rise"];
export const BUG_EVERY = [20000, 45000];
export const BUG_MAX = 3;
export const BUG_STAY = 60000;
export const BUG_EDGE = 28, BUG_TOP = 70;
const CAST_READY = 48; // paint the starting position before changing the native target
const HIT_SETTLE = 34; // allow the host to paint the WebP's impact frame
const FADE = /** @type {const} */ ({ delay: 100, duration: 560, easing: "ease-out" });

/** @typedef {import("gpui-kit").Context} Context */
/** @typedef {import("gpui-kit").MouseButtonEvent} MouseButtonEvent */
/** @typedef {import("gpui-kit").Point} Point */
/** @typedef {{ from: number, to: number, period: number }} Leg */
/** @typedef {ReturnType<typeof pickBossSkill>} BossSkill */
/** @typedef {{ x: number, y: number, aim: ReturnType<typeof aimCast>, go: boolean, playing: boolean, death: keyof FX | null, deathDone: boolean }} Strike */
/** @typedef {{ id: number, kind: keyof FX, x: Leg, y: Leg, strike: Strike | null }} Bug */

export class BugHunt {
  /** @param {() => boolean} free @param {(cx: Context) => void} onSquash @param {() => number} rand
   * @param {(cx: Context, bossChanged: boolean) => void} redraw */
  constructor(free, onSquash = () => {}, rand = Math.random, redraw = (cx) => cx.notify()) {
    this.free = free;
    this.onSquash = onSquash;
    this.rand = rand;
    this.redraw = redraw;
    /** @type {Bug[]} */
    this.bugs = [];
    this.n = 0;
    this.gen = 0;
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
    const gen = ++this.gen;
    this.timer = cx.timer.after(lo + this.rand() * (hi - lo), (cx) => {
      if (gen === this.gen) this.spawn(cx);
    });
  }

  stop() {
    this.gen++;
    this.timer?.cancel?.();
    this.bugs.length = 0; // outstanding hit/fade callbacks now see an inactive bug
    this.picked = null;
    this.hit = false;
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
    this.redraw(cx, false);
    return true;
  }

  /** @param {Context} cx @param {Bug} bug */
  remove(cx, bug) {
    const index = this.bugs.indexOf(bug);
    if (index < 0) return;
    const wasFiring = this.firing();
    this.bugs.splice(index, 1);
    this.redraw(cx, wasFiring !== this.firing());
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
    const skill = pickBossSkill(this.lastSkill, this.rand());
    this.lastSkill = skill;
    const aim = aimCast(skill, from, to);
    /** @type {Strike} */
    const strike = { x: x + fx.ox, y: y + fx.oy, aim, go: false, playing: true, death: null, deathDone: false };
    const wasFiring = this.firing();
    bug.strike = strike; // pin the selected bug in place, still fully visible
    const active = () => this.bugs.includes(bug);
    /** @param {Context} cx */
    const finish = (cx) => {
      if (!active()) return;
      if (!strike.playing && strike.deathDone) this.remove(cx, bug);
      else this.redraw(cx, false);
    };
    this.redraw(cx, !wasFiring);
    cx.timer.after(CAST_READY, (cx) => {
      if (!active()) return;
      if (!this.free()) return this.remove(cx, bug);
      strike.go = true;
      this.redraw(cx, false);
    });
    cx.timer.after(aim.hit + HIT_SETTLE, (cx) => {
      if (!active()) return;
      if (!this.free()) return this.remove(cx, bug);
      strike.death = this.pick(BUG_DEATH);
      this.onSquash(cx);
      cx.timer.after(FX[strike.death].ms - FX_END, (cx) => {
        strike.deathDone = true;
        finish(cx);
      });
      this.redraw(cx, true); // the Boss changes pose and shows the squash note
    });
    // Each WebP owns its full wind-up/flight/aftermath. Stop before its loop;
    // that can be before or after the bug's separate death animation ends.
    cx.timer.after(aim.ms - FX_END, (cx) => {
      strike.playing = false;
      finish(cx);
    });
  }

  /** @param {Point} from @param {number} zoom @param {import("gpui-kit").Entity} [sprites] */
  draw(from, zoom = 1, sprites) {
    if (!sprites && !this.bugs.length) return [];
    // Leave the stage's press handlers on the Office view: sprite presses
    // bubble here, where the aim uses the Office's current hand position.
    return [div().id("bug-stage").absolute().left(0).top(0).size_full()
      .on_mouse_down("left", (e, cx) => this.press(e, cx, from, zoom, true))
      .on_mouse_down("right", (e, cx) => this.press(e, cx, from, zoom, false))
      .children(sprites ? [sprites] : this.sprites())];
  }

  sprites() {
    return [
      ...this.bugs.filter((b) => !b.strike?.deathDone).map((b) => this.sprite(b)),
      ...this.bugs.flatMap((b) => b.strike?.playing ? [drawCast(b.id, b.strike)] : []),
    ];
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

// Scale the original frames uniformly, then make a small native translation
// during the flight: exact hand on launch and exact bug center on impact,
// even if the nearest baked direction differs from the true bearing.
/** @param {BossSkill} skill @param {Point} from @param {Point} to */
function aimCast(skill, from, to) {
  const { aim, hit, ms, range } = BOSS_AIM[skill];
  const dx = to.x - from.x, dy = to.y - from.y;
  const angle = Math.round(Math.atan2(dy, dx) * AIM_DIRECTIONS / (2 * Math.PI));
  const index = (angle + AIM_DIRECTIONS) % AIM_DIRECTIONS;
  const frame = aim[index];
  const scale = Math.max(0.3, Math.hypot(dx, dy) / range);
  return { skill, frame, scale, hit, ms, index,
    start: { x: from.x - frame.ox * scale, y: from.y - frame.oy * scale },
    end: { x: to.x - (frame.ox + frame.dx) * scale, y: to.y - (frame.oy + frame.dy) * scale } };
}

/** @param {number} id @param {Strike} strike */
function drawCast(id, { go, aim }) {
  const at = go ? aim.end : aim.start;
  const glide = /** @type {const} */ ({ duration: aim.hit - CAST_READY, easing: "linear" });
  return div().id(`bug-cast-${id}`).absolute().left(at.x).top(at.y).w(0).h(0)
    .transition("left", glide).transition("top", glide)
    .child(image(`mods/office-agents/fx/aim/${aim.skill}-${aim.index}.webp`).id(`bug-cast-art-${id}`).absolute()
      .left(0).top(0).w(aim.frame.w * aim.scale).h(aim.frame.h * aim.scale));
}
