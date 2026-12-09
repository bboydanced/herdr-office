// The mascots: a crab, a cat, a dragon and a whale, STAGE_H high, by a prompt:
// on a strip under the terminal of the Office's desk window (office-agents puts
// this mod there), and in frameless windows over the bottom right of the tab's
// panes and of the sidebar's Office Agent list, which the copy the Office
// layout floats (props { launcher }, drawing nothing) keeps open and in place;
// each of those is a copy with props { spot }. Click one and keep clicking (it gets
// more and more put out), hold it still to pet it, drag it about and drop it
// on another's head to build a tower (pick one out of a tower and those on it
// come along); now and then one strolls, shows off or naps. In the sidebar's
// narrow strip they skip the naps and bounce onto a shelf, knocking its things off.
// After obsidian-prism's "All Four" companions (github.com/RMvdesi/obsidian-prism,
// GPL-3.0; the idea only, see lib.js). Their art is animated WebP
// (tools/build-mascots.mjs), which Herdr plays natively; this mod draws only
// when something changes (a click, a clip ending, a stroll) and lets native
// transitions carry a stroll, a slide and a fall.
import { View, div, image } from "gpui-kit";
import { closeOverlay, layout, nextCommand, openOverlay, props, setShared, settings, shared, theme, window as appWindow } from "herdr";
import { ART } from "./art/assets.js";
import * as M from "./lib.js";
import * as S from "./spots.js";

const DIR = "mods/office-mascots/art";
const src = (kind, clip, face) => `${DIR}/${kind}-${clip}-${face}.webp`;
// Every clip loads unseen for this long first: an image's first load takes a moment.
const WARM = 5000;
const zoom = () => Number(settings()?.zoom) || 1;
const INSTANT = { duration: 16, easing: "linear" };
// How often the launcher checks the layout and the window's size (no redraw),
// and how often while a spot is moving: a divider being dragged moves a spot
// every frame, and each move reopens that spot's window where it now belongs.
const LOOK = 500;
const FOLLOW = 32;
// sessionStorage (this window only): the windows the launcher has open.
// `shared` (every window): each spot's stage, so a window put back in place
// picks up where it was instead of starting over.
const OPEN = "office-mascots.open";
const STAGE = (spot) => `office-mascots.stage.${spot}`;
const readOpen = () => { try { return JSON.parse(sessionStorage.getItem(OPEN) ?? "null"); } catch { return null; } };
const readStage = (spot) => { try { return JSON.parse(shared(STAGE(spot)) ?? "null"); } catch { return null; } };

export default class Mascots extends View {
  init(_props, cx) {
    const p = props() ?? {};
    if (p.launcher) return this.launch(cx);
    this.spot = p.spot ?? null;
    const now = Date.now();
    this.s = (this.spot && M.revive(readStage(this.spot), now)) || M.stage(0, now);
    // The sidebar's narrow strip is for bouncing; the desk and the panes roam.
    this.s.bounce = this.spot === "agents";
    this.saved = null;
    this.press = null;
    this.task = null;
    this.hold = null;
    // A window put back in place by a move has its art loaded already.
    this.warm = !p.quick;
    if (this.warm) cx.timer.after(WARM, (cx) => { this.warm = false; cx.notify(); });
    this.schedule(cx);
    // `office-mascots.poke-<kind>`, `pet-<kind>`, `nap`, `wake`, `tower` (herdr-app do).
    cx.spawn(async (cx) => {
      for (;;) {
        const c = String(await nextCommand()).replace(/^.*\./, "");
        const [, act, kind] = c.match(/^(poke|pet)-(\w+)$/) ?? [];
        const m = this.s.list.find((x) => x.kind === kind);
        const now = Date.now();
        if (m) (act === "pet" ? M.pet : M.poke)(this.s, m, now);
        else if (c === "nap") M.napAll(this.s, now);
        else if (c === "wake") M.wakeAll(this.s, now);
        else if (c === "tower") M.towerAll(this.s, now);
        else continue;
        this.schedule(cx);
        cx.notify();
      }
    });
  }

  // A window put back in place is a new copy: the stage lives on in `shared`.
  // A layout switch closes the windows, and a reload or a long pause (its layout
  // not shown) starts over: close what may still be open and open afresh.
  launch(cx) {
    this.launcher = true;
    this.open = {};
    this.want = null;
    this.doomed = [];
    this.seen = 0;
    this.moving = 0;
    const keyOf = (at) => (at ? `${at.x},${at.y},${at.w}` : "");
    const apply = (want, cx) => {
      let changed = false;
      for (const spot of S.SPOTS) {
        const at = want[spot] ?? null, key = keyOf(at), had = this.open[spot];
        if ((had?.key ?? "") === key) continue;
        if (had) this.doomed.push(had.id);
        this.open[spot] = at ? { key, id: openOverlay({ mod: "office-mascots", props: { spot, quick: Boolean(had) }, kind: "window", frame: "none", width: at.w ?? S.STAGE_W, height: M.STAGE_H, at }) } : null;
        changed = true;
      }
      // Open the replacement first and close the old one a frame later: closing
      // it in the same frame leaves a frame with neither drawn, which reads as a
      // blink. One timer closes whatever has piled up meanwhile.
      if (this.doomed.length && !this.closeLater) {
        this.closeLater = cx.timer.after(16, () => {
          this.closeLater = null;
          for (const id of this.doomed.splice(0)) try { closeOverlay(id); } catch { /* already closed */ }
        });
      }
      if (changed) sessionStorage.setItem(OPEN, JSON.stringify(Object.values(this.open).filter(Boolean).map((o) => o.id)));
      return changed;
    };
    const look = (cx) => {
      if (!appWindow()) return false;
      const now = Date.now(), stale = now - this.seen > LOOK * 4;
      this.seen = now;
      if (stale || shared("layout") !== "office") {
        const ids = readOpen() ?? [];
        if (ids.length) {
          for (const id of ids) try { closeOverlay(id); } catch { /* already closed */ }
          sessionStorage.setItem(OPEN, "[]");
        }
        this.open = {};
        this.want = null;
        if (shared("layout") !== "office") return false;
      }
      this.want = S.spots(layout(), globalThis.window.viewport_size(), zoom());
      return apply(this.want, cx);
    };
    // Look again sooner while a spot is moving, and for a moment after, so a
    // dragged divider carries the mascots with it instead of leaving them
    // behind until it stops.
    const loop = (cx) => {
      if (look(cx)) this.moving = Date.now() + 250;
      this.look = cx.timer.after(Date.now() < this.moving ? FOLLOW : LOOK, loop);
    };
    this.look = cx.timer.after(100, loop);
  }

  // One timer, for whatever tick has to do next.
  schedule(cx) {
    if (this.spot) {
      // `shared` wakes every mod, so only write when the stage really moved on.
      const state = JSON.stringify(this.s);
      if (state !== this.saved) { this.saved = state; setShared(STAGE(this.spot), state); }
    }
    this.task?.cancel();
    this.task = null;
    const at = M.nextAt(this.s);
    if (!Number.isFinite(at)) return;
    this.task = cx.timer.after(Math.max(16, Math.round(at - Date.now())), (cx) => {
      this.task = null;
      const changed = M.tick(this.s, Date.now(), Math.random, appWindow()?.visible !== false);
      this.schedule(cx);
      if (changed) cx.notify();
    });
  }

  down(m, e, cx) {
    // Stopped, so the press doesn't drag the window it is in.
    cx.stop_propagation();
    const p = { m, x0: e.position.x, y0: e.position.y, start: M.xAt(m, Date.now()), lift: m.lift, moved: false, petted: false };
    this.press = p;
    this.hold?.cancel();
    this.hold = cx.timer.after(M.HOLD, (cx) => {
      if (this.press !== p || p.moved) return;
      p.petted = true;
      M.pet(this.s, m, Date.now());
      this.schedule(cx);
      cx.notify();
    });
  }

  move(e, cx) {
    const p = this.press;
    if (!p) return;
    if (e.pressed_button !== "left") return this.release(cx);
    const dx = (e.position.x - p.x0) / zoom(), dy = (e.position.y - p.y0) / zoom();
    if (!p.moved) {
      if (Math.hypot(dx, dy) < M.DRAG) return;
      p.moved = true;
      this.hold?.cancel();
      M.grab(this.s, p.m, Date.now());
      this.schedule(cx);
    }
    const bx = p.m.x, bl = p.m.lift;
    M.dragTo(this.s, p.m, p.start + dx, p.lift - dy);
    if (Math.abs(p.m.x - bx) >= 0.5 || Math.abs(p.m.lift - bl) >= 0.5) cx.notify();
  }

  release(cx) {
    const p = this.press;
    if (!p) return;
    this.press = null;
    this.hold?.cancel();
    const now = Date.now();
    if (p.moved) M.drop(this.s, p.m, now);
    else if (!p.petted) M.poke(this.s, p.m, now);
    else return;
    this.schedule(cx);
    cx.notify();
  }

  mascot(m) {
    const b = ART.species[m.kind].box, base = M.baseOf(this.s, m);
    // A tower moves as one: its foot's stroll, slide or fall carries the riders too.
    const across = base.held ? INSTANT : base.walk ? { duration: Math.max(16, base.walk.ms), easing: "linear" }
      : base.slide ? { duration: M.SLIDE, easing: "ease-out" } : INSTANT;
    const up = base.held ? INSTANT
      : M.towerFrom(this.s, base).some((o) => o.fall) ? { duration: M.FALL, easing: "ease-in" }
      : base.hop === "rise" ? { duration: M.HOP_MS, easing: "ease-out" }
      : base.hop === "fall" ? { duration: M.HOP_MS, easing: "ease-in" }
      : INSTANT;
    // A mushroom eaten makes it bigger: grow around the body's middle, feet where they were.
    const sc = m.scale ?? 1, w = ART.w * sc, h = ART.h * sc, centre = b.x + b.w / 2;
    const left = m.x - centre * (sc - 1), top = Math.max(0, this.s.h - h - m.lift);
    return div().id(`mascot-${m.kind}`).absolute().w(w).h(h)
      .left(Math.round(left * 2) / 2).transition("left", across)
      .top(Math.round(top * 2) / 2).transition("top", up)
      // A new id each clip, so it plays from its first frame.
      .child(image(src(m.kind, m.clip, m.face)).id(`mascot-${m.kind}-${m.serial}`).absolute().left(0).top(0).w(w).h(h))
      .child(div().id(`mascot-${m.kind}-hit`).absolute().left(b.x * sc).top(b.y * sc).w(b.w * sc).h(b.h * sc)
        .when(m.held, (el) => el.cursor_grabbing()).when(!m.held, (el) => el.cursor_grab())
        .on_mouse_down("left", (e, cx) => this.down(m, e, cx)));
  }

  // The sidebar's Mario set: shelves, a pipe, stone blocks, mushrooms and the
  // little agents living there. Landings knock flowers off, eat little agents,
  // and butting a block drops the mushroom it held; lib.js runs the rest.
  shelf() {
    const t = theme(), now = Date.now();
    const planks = M.SHELVES.map((sh, i) =>
      div().id(`mascot-shelf-${i}`).absolute().left(sh.from * this.s.width).top(M.STAGE_H - sh.h)
        .w((sh.to - sh.from) * this.s.width).h(3).bg(t.border));
    // A green pipe on the floor, a lip overhanging its mouth.
    const pipe = div().id("mascot-pipe").absolute()
      .left(M.PIPE.f * this.s.width - M.PIPE.w / 2).top(M.STAGE_H - M.PIPE.h)
      .w(M.PIPE.w).h(M.PIPE.h).bg("#3fae57")
      .child(div().absolute().left(-2).top(0).w(M.PIPE.w + 4).h(5).bg("#2f8a45"));
    // Stone blocks; one already opened is dark until it holds another mushroom.
    const blocks = (this.s.blocks ?? []).map((blk, i) =>
      div().id(`mascot-block-${i}`).absolute().left(blk.f * this.s.width - 8).top(M.STAGE_H - blk.h)
        .w(16).h(14).rounded(1).bg(now < blk.back ? "#4a4a5c" : "#8d93a8").border(1).border_color("#5d6275"));
    // Mushrooms on the pipe and on the floor: a block's falls from it, the pipe's sits on top.
    const ground = (this.s.ground ?? []).map((gm, i) => {
      const falling = gm.knocked > 0 && now < gm.knocked + M.ITEM_FALL;
      const top = (falling || gm.pipe) ? M.STAGE_H - gm.h - M.PROP : M.STAGE_H - M.PROP;
      return div().id(`mascot-ground-${i}`).absolute().left(gm.f * this.s.width - M.PROP / 2)
        .top(top).w(M.PROP).h(M.PROP)
        .transition("top", gm.knocked && !gm.pipe ? { duration: M.ITEM_FALL, easing: "ease-in" } : INSTANT)
        .child(image(`${DIR}/item-mushroom.png`).w(M.PROP).h(M.PROP));
    });
    const items = (this.s.items ?? []).flatMap((it) => {
      const falling = it.knocked > 0 && now < it.knocked + M.ITEM_FALL;
      if (!falling && it.back > now) return [];
      const on = M.STAGE_H - M.SHELVES[it.shelf].h - M.PROP;
      return [div().id(`mascot-item-${it.kind}-${it.f}`).absolute().left(it.f * this.s.width - M.PROP / 2)
        .top(falling ? M.STAGE_H - M.PROP : on).w(M.PROP).h(M.PROP)
        .transition("top", falling ? { duration: M.ITEM_FALL, easing: "ease-in" } : INSTANT)
        .child(image(`${DIR}/item-${it.kind}.png`).w(M.PROP).h(M.PROP))];
    });
    const minis = (this.s.minis ?? []).flatMap((mn) => {
      if (mn.back > now) return [];
      return [div().id(`mascot-mini-${mn.kind}`).absolute().left(mn.f * this.s.width - M.MINI / 2)
        .top(M.STAGE_H - M.SHELVES[mn.shelf].h - M.MINI).w(M.MINI).h(M.MINI)
        .child(image(`mods/office-agents/fx/${mn.kind}.webp`).w(M.MINI).h(M.MINI))];
    });
    return [pipe, ...planks, ...blocks, ...ground, ...items, ...minis];
  }

  render() {
    if (this.launcher) return div();
    const preload = this.warm
      ? div().absolute().left(0).top(0).w(1).h(1).overflow_hidden().opacity(0).children([
        ...M.KINDS.flatMap((kind) => Object.keys(ART.species[kind].clips).flatMap((clip) =>
          ["r", "l"].map((face) => image(src(kind, clip, face)).w(1).h(1)))),
        ...(this.s.bounce ? ["flower", "mushroom"].map((kind) => image(`${DIR}/item-${kind}.png`).w(1).h(1)) : []),
        ...(this.s.bounce ? (this.s.minis ?? []).map((mn) => image(`mods/office-agents/fx/${mn.kind}.webp`).w(1).h(1)) : []),
      ])
      : null;
    // Low to high, so a rider draws over the one it stands on, and what's in hand over all.
    const inHand = (m) => (M.baseOf(this.s, m).held ? 1 : 0);
    const order = [...this.s.list].sort((a, b) => inHand(a) - inHand(b) || a.lift - b.lift);
    return div().id("mascots").size_full().relative().overflow_hidden()
      .on_size_change((size, cx) => {
        if (M.resize(this.s, size.width / zoom(), size.height / zoom(), Date.now())) { this.schedule(cx); cx.notify(); }
      })
      .on_window_mouse_move((e, cx) => this.move(e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.release(cx))
      // In its own window, a press beside them doesn't drag the window off its spot.
      .when(Boolean(this.spot), (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation()))
      .when(this.s.bounce, (el) => el.children(this.shelf()))
      .when(Boolean(preload), (el) => el.child(preload))
      .children(order.map((m) => this.mascot(m)));
  }
}
