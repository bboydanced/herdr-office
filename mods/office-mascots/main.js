// The mascots: a crab, a cat, a dragon and a whale, STAGE_H high, by a prompt:
// on a strip under the terminal of the Office's desk window (office-agents puts
// this mod there), and in frameless windows over the bottom right of the tab's
// panes and of the sidebar's Office Agent list, which the copy the Office
// layout floats (props { launcher }, drawing nothing) keeps open and in place;
// each of those is a copy with props { spot }. Click one and keep clicking (it gets
// more and more put out), hold it still to pet it, drag it about and drop it
// on another's head to build a tower (pick one out of a tower and those on it
// come along); now and then one strolls, shows off or naps.
// After obsidian-prism's "All Four" companions (github.com/RMvdesi/obsidian-prism,
// GPL-3.0; the idea only, see lib.js). Their art is animated WebP
// (tools/build-mascots.mjs), which Herdr plays natively; this mod draws only
// when something changes (a click, a clip ending, a stroll) and lets native
// transitions carry a stroll, a slide and a fall.
import { View, div, image } from "gpui-kit";
import { closeOverlay, layout, nextCommand, openOverlay, props, settings, shared, window as appWindow } from "herdr";
import { ART } from "./art/assets.js";
import * as M from "./lib.js";
import * as S from "./spots.js";

const DIR = "mods/office-mascots/art";
const src = (kind, clip, face) => `${DIR}/${kind}-${clip}-${face}.webp`;
// Every clip loads unseen for this long first: an image's first load takes a moment.
const WARM = 5000;
const zoom = () => Number(settings()?.zoom) || 1;
const INSTANT = { duration: 16, easing: "linear" };
// How often the launcher checks the layout and the window's size (no redraw).
const LOOK = 500;
// sessionStorage: the windows the launcher has open, and each spot's stage.
const OPEN = "office-mascots.open";
const STAGE = (spot) => `office-mascots.stage.${spot}`;
const readJSON = (key) => { try { return JSON.parse(sessionStorage.getItem(key) ?? "null"); } catch { return null; } };

export default class Mascots extends View {
  init(_props, cx) {
    const p = props() ?? {};
    if (p.launcher) return this.launch(cx);
    this.spot = p.spot ?? null;
    const now = Date.now();
    this.s = (this.spot && M.revive(readJSON(STAGE(this.spot)), now)) || M.stage(0, now);
    this.press = null;
    this.task = null;
    this.hold = null;
    this.warm = true;
    cx.timer.after(WARM, (cx) => { this.warm = false; cx.notify(); });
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

  // A window put back in place is a new copy: the stage lives on in sessionStorage.
  // A layout switch closes the windows, and a reload or a long pause (its layout
  // not shown) starts over: close what may still be open and open afresh.
  launch(cx) {
    this.launcher = true;
    this.open = {};
    this.seen = 0;
    const look = () => {
      if (!appWindow()) return;
      const now = Date.now(), stale = now - this.seen > LOOK * 4;
      this.seen = now;
      if (stale || shared("layout") !== "office") {
        const ids = readJSON(OPEN) ?? [];
        if (ids.length) {
          for (const id of ids) try { closeOverlay(id); } catch { /* already closed */ }
          sessionStorage.setItem(OPEN, "[]");
        }
        this.open = {};
        if (shared("layout") !== "office") return;
      }
      const want = S.spots(layout(), globalThis.window.viewport_size(), zoom());
      let changed = false;
      for (const spot of S.SPOTS) {
        const at = want[spot] ?? null, key = at ? `${at.x},${at.y}` : "";
        if ((this.open[spot]?.key ?? "") === key) continue;
        if (this.open[spot]) closeOverlay(this.open[spot].id);
        this.open[spot] = at ? { key, id: openOverlay({ mod: "office-mascots", props: { spot }, kind: "window", frame: "none", width: S.STAGE_W, height: M.STAGE_H, at }) } : null;
        changed = true;
      }
      if (changed) sessionStorage.setItem(OPEN, JSON.stringify(Object.values(this.open).filter(Boolean).map((o) => o.id)));
    };
    cx.timer.after(100, look);
    cx.timer.every(LOOK, look);
  }

  // One timer, for whatever tick has to do next.
  schedule(cx) {
    if (this.spot) sessionStorage.setItem(STAGE(this.spot), JSON.stringify(this.s));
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
    const up = base.held ? INSTANT : M.towerFrom(this.s, base).some((o) => o.fall) ? { duration: M.FALL, easing: "ease-in" } : INSTANT;
    const top = Math.max(0, this.s.h - ART.h - m.lift);
    return div().id(`mascot-${m.kind}`).absolute().w(ART.w).h(ART.h)
      .left(Math.round(m.x * 2) / 2).transition("left", across)
      .top(Math.round(top * 2) / 2).transition("top", up)
      // A new id each clip, so it plays from its first frame.
      .child(image(src(m.kind, m.clip, m.face)).id(`mascot-${m.kind}-${m.serial}`).absolute().left(0).top(0).w(ART.w).h(ART.h))
      .child(div().id(`mascot-${m.kind}-hit`).absolute().left(b.x).top(b.y).w(b.w).h(b.h)
        .when(m.held, (el) => el.cursor_grabbing()).when(!m.held, (el) => el.cursor_grab())
        .on_mouse_down("left", (e, cx) => this.down(m, e, cx)));
  }

  render() {
    if (this.launcher) return div();
    const preload = this.warm
      ? div().absolute().left(0).top(0).w(1).h(1).overflow_hidden().opacity(0).children(
        M.KINDS.flatMap((kind) => Object.keys(ART.species[kind].clips).flatMap((clip) =>
          ["r", "l"].map((face) => image(src(kind, clip, face)).w(1).h(1)))))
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
      .when(Boolean(preload), (el) => el.child(preload))
      .children(order.map((m) => this.mascot(m)));
  }
}
