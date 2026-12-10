// The mascots: a crab, a cat, a dragon and a whale, STAGE_H high, by a prompt:
// on a strip under the terminal of the Office's desk window (office-agents puts
// this mod there), and in frameless windows over the bottom right of the tab's
// panes and of the sidebar's Office Agent list, which the copy the Office
// layout floats (props { launcher }, drawing nothing) keeps open and in place;
// each of those is a copy with props { spot }. Click one and keep clicking (it gets
// more and more put out), hold it still to pet it, drag it about and drop it
// on another's head to build a tower (pick one out of a tower and those on it
// come along). In the desk they stroll, show off or nap; in the pane they
// walk and hop back and forth; in the sidebar they bounce onto shelves.
// After obsidian-prism's "All Four" companions (github.com/RMvdesi/obsidian-prism,
// GPL-3.0; the idea only, see lib.js). Their art is animated WebP
// (tools/build-mascots.mjs), which Herdr plays natively; this mod draws only
// when something changes (a click, a clip ending, a stroll) and lets native
// transitions carry a stroll, a slide and a fall.
import { View, div, image, svg } from "gpui-kit";
import { closeOverlay, layout, nextCommand, openOverlay, props, setShared, settings, shared, window as appWindow } from "herdr";
import { ART } from "./art/assets.js";
import * as M from "./lib.js";
import * as P from "./pipes.js";
import { SPELL_NAMES } from "./spells.js";
import * as S from "./spots.js";

const DIR = "mods/office-mascots/art";
/** @type {Record<string, {name: string, color: `#${string}`}>} */
const MOVE_BADGES = {
  dash: { name: "Dash", color: "#ffd477" },
  shield: { name: "Shield", color: "#83e4ed" },
  stun: { name: "Stun", color: "#dbadff" },
  volley: { name: "Air Volley", color: "#85f7db" },
};
const src = (kind, clip, face) => `${DIR}/${kind}-${clip}-${face}.webp`;
// Every clip loads unseen for this long first: an image's first load takes a moment.
const WARM = 5000;
const zoom = () => Number(settings()?.zoom) || 1;
/** @typedef {{duration: number, easing: "linear" | "ease-in" | "ease-out"}} Movement */
/** @type {Movement} */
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
// `shared` (every window): the Office's open spots, who lives where, what is
// crossing between them, and a call for the other side to send one over.
const ACTIVE_SPOTS = "office-mascots.activeSpots";
const ROSTER = "office-mascots.roster";
const TRANSIT = "office-mascots.transit";
const SUMMON = "office-mascots.summon";
const DEFAULT_ROSTER = { crab: "agents", cat: "agents", dragon: "pane", whale: "pane" };
const readShared = (key, fallback) => { try { return JSON.parse(shared(key) ?? "null") ?? fallback; } catch { return fallback; } };
const rosterFor = (spot) => {
  const roster = readShared(ROSTER, DEFAULT_ROSTER);
  return M.KINDS.filter((kind) => roster[kind] === spot);
};
const peerOf = (spot) => {
  const other = spot === "pane" ? "agents" : "pane";
  return readShared(ACTIVE_SPOTS, []).includes(other) ? other : null;
};

export default class Mascots extends View {
  init(_props, cx) {
    const p = props() ?? {};
    if (p.launcher) return this.launch(cx);
    this.spot = p.spot ?? null;
    const now = Date.now();
    const saved = this.spot ? M.revive(readStage(this.spot), now, Math.random, { partial: true }) : null;
    if (saved && this.spot) {
      const owned = new Set(rosterFor(this.spot));
      saved.list = saved.list.filter((m) => owned.has(m.kind));
      for (const m of saved.list) if (m.on && !owned.has(m.on)) m.on = null;
      M.place(saved);
    }
    this.s = saved ?? M.stage(0, now, Math.random, 0, this.spot ? rosterFor(this.spot) : M.KINDS);
    this.s.patrol = this.spot === "pane";
    this.s.bounce = this.spot === "agents";
    this.s.warpPipes = this.s.bounce;
    if (this.spot) {
      this.s.unified = true;
      this.s.spot = this.spot;
      this.s.panePipe = this.spot === "pane";
      this.s.peerSpot = peerOf(this.spot);
    }
    // A newly opened pane can't resume a transition from the previous window.
    // It also discards any shelf hop; what it grew and its Boss move stay.
    if (this.s.patrol) {
      for (const m of this.s.list) { m.hop = null; m.hopAt = 0; m.lift = 0; }
      M.resetEncounter(this.s, now);
      M.enableBossMoves(this.s, now);
    }
    this.saved = null;
    this.sig = null;
    this.press = null;
    this.task = null;
    this.hold = null;
    // A window put back in place by a move has its art loaded already.
    this.warm = !p.quick;
    if (this.warm) cx.timer.after(WARM, (cx) => { this.warm = false; cx.notify(); });
    this.schedule(cx);
    // `office-mascots.poke-<kind>`, `pet-<kind>`, `grant-<kind>`, `nap`, `wake`, `tower`, `volley`.
    cx.spawn(async (cx) => {
      for (;;) {
        const c = String(await nextCommand()).replace(/^.*\./, "");
        const [, act, kind] = c.match(/^(poke|pet|grant)-(\w+)$/) ?? [];
        const m = this.s.list.find((x) => x.kind === kind);
        const now = Date.now();
        if (act === "grant") { if (!m || !M.cycleBossMove(this.s, m)) continue; }
        else if (m) (act === "pet" ? M.pet : M.poke)(this.s, m, now);
        else if (c === "nap") M.napAll(this.s, now);
        else if (c === "wake") M.wakeAll(this.s, now);
        else if (c === "tower") M.towerAll(this.s, now);
        else if (c === "volley") { if (!M.forceVolley(this.s, now)) continue; }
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
    /** @type {Partial<Record<import("./spots.js").Spot, { key: string, id: string } | null>>} */
    this.open = {};
    this.want = null;
    this.doomed = [];
    this.seen = 0;
    this.moving = 0;
    /** @param {import("./spots.js").Placement|null} at */
    const keyOf = (at) => (at ? `${at.x},${at.y},${at.w}` : "");
    /** @param {ReturnType<typeof S.spots>} want @param {*} cx */
    const apply = (want, cx) => {
      const active = S.SPOTS.filter((spot) => want[spot]);
      this.publish(active);
      let changed = false;
      for (const spot of S.SPOTS) {
        const at = want[spot] ?? null, key = keyOf(at), had = this.open[spot];
        if ((had?.key ?? "") === key) continue;
        if (had) this.doomed.push(had.id);
        this.open[spot] = at ? { key, id: openOverlay({ mod: "office-mascots", props: { spot, quick: Boolean(had) }, kind: "window", frame: "none", width: at.w, height: S.stageHeight(spot), at }) } : null;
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
        this.publish([]);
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

  // Which spots are open, for the spot windows to find their peer; and the
  // roster to start out with (two in the sidebar, two in the terminal).
  publish(active) {
    const sig = active.join(",");
    if (sig === this.spots) return;
    this.spots = sig;
    setShared(ACTIVE_SPOTS, JSON.stringify(active));
    if (!shared(ROSTER) && active.length) {
      const init = active.length === 1
        ? Object.fromEntries(M.KINDS.map((kind) => [kind, active[0]]))
        : DEFAULT_ROSTER;
      setShared(ROSTER, JSON.stringify(init));
    }
  }

  // One timer, for whatever tick has to do next.
  schedule(cx) {
    if (this.spot) {
      // A mascot that finished sinking left for the other spot: pass the
      // record on, so that window can send it down its own pipe.
      const gone = M.drainDepartures(this.s);
      if (gone.length) {
        const transit = readShared(TRANSIT, []);
        transit.push(...gone);
        setShared(TRANSIT, JSON.stringify(transit));
        const roster = readShared(ROSTER, DEFAULT_ROSTER);
        let dirty = false;
        for (const t of gone) if (roster[t.kind] !== t.toSpot) { roster[t.kind] = t.toSpot; dirty = true; }
        if (dirty) setShared(ROSTER, JSON.stringify(roster));
      }
      // `shared` wakes every mod, so only write when the stage really moved on.
      const state = JSON.stringify(this.s);
      if (state !== this.saved) { this.saved = state; setShared(STAGE(this.spot), state); }
    }
    this.task?.cancel();
    this.task = null;
    // Wait for on_size_change before starting a trip on a fresh stage.
    if (this.s.width <= 0 || this.s.h <= 0) return;
    const at = M.nextAt(this.s);
    if (!Number.isFinite(at)) return;
    // A due stroll or pipe trip waits for a visible window without a frame-by-frame poll.
    const delay = Math.max(appWindow()?.visible === false ? LOOK : 16, Math.round(at - Date.now()));
    this.task = cx.timer.after(delay, (cx) => {
      this.task = null;
      const now = Date.now(), visible = appWindow()?.visible !== false;
      const changed = M.tick(this.s, now, Math.random, visible);
      this.schedule(cx);
      if (changed) cx.notify();
    });
  }

  // Cross-window state lives in `shared`; apply it a frame later, so render()
  // never writes it and wakes every window again from inside a render.
  sync(cx) {
    if (!this.spot) return;
    const sig = `${shared(ACTIVE_SPOTS) ?? ""}|${shared(TRANSIT) ?? ""}|${shared(SUMMON) ?? ""}`;
    if (sig === this.sig) return;
    this.sig = sig;
    cx.timer.after(0, (cx) => {
      const changed = this.react();
      this.sig = `${shared(ACTIVE_SPOTS) ?? ""}|${shared(TRANSIT) ?? ""}|${shared(SUMMON) ?? ""}`;
      if (changed) { this.schedule(cx); cx.notify(); }
    });
  }

  // What the other window did: open or close, send a mascot, or call for one.
  react() {
    if (!this.spot) return false;
    const now = Date.now();
    let changed = false;
    const other = this.spot === "pane" ? "agents" : "pane";
    const active = readShared(ACTIVE_SPOTS, []);
    const peer = active.includes(other) ? other : null;
    if (peer !== this.s.peerSpot) {
      this.s.peerSpot = peer;
      changed = true;
    }
    // The other window is closed: reclaim anyone stranded there or in transit to it.
    if (!peer && active.includes(this.spot)) {
      const transit = readShared(TRANSIT, []);
      if (transit.some((t) => t.toSpot === other)) {
        setShared(TRANSIT, JSON.stringify(transit.filter((t) => t.toSpot !== other)));
      }
      const missing = M.KINDS.filter((kind) => !this.s.list.some((m) => m.kind === kind));
      if (missing.length) {
        this.attribute(missing);
        if (M.reclaimMascots(this.s, missing, now, Math.random)) changed = true;
      }
    }
    const transit = readShared(TRANSIT, []);
    const mine = transit.filter((t) => t.toSpot === this.spot);
    if (mine.length) {
      setShared(TRANSIT, JSON.stringify(transit.filter((t) => t.toSpot !== this.spot)));
      for (const t of mine) if (M.receiveFromPipe(this.s, t, now, Math.random)) changed = true;
      this.attribute(mine.map((t) => t.kind));
    }
    const summon = readShared(SUMMON, null);
    if (summon && this.s.peerSpot && summon.toSpot === this.s.peerSpot) {
      setShared(SUMMON, "null");
      if (this.s.list.length > 0 && M.sendToSpot(this.s, summon.toSpot, summon.toPort, now, Math.random)) changed = true;
    }
    return changed;
  }

  // Keep the shared roster in step with where each mascot now lives.
  attribute(kinds) {
    const roster = readShared(ROSTER, DEFAULT_ROSTER);
    let dirty = false;
    for (const kind of kinds) if (roster[kind] !== this.spot) { roster[kind] = this.spot; dirty = true; }
    if (dirty) setShared(ROSTER, JSON.stringify(roster));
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

  // A shot is the Boss's own aimed WebP, painted at the hand and carried to the
  // target; a shield icon marks the hit it blocks.
  volleyEffect() {
    const a = this.s.encounter?.air;
    if (!a?.shot) return [];
    const { shot } = a;
    const at = a.go ? shot.end : shot.start;
    /** @type {Movement} */
    const glide = { duration: Math.max(16, shot.hit - M.CAST_READY), easing: "linear" };
    const w = shot.w * shot.scale, h = shot.h * shot.scale;
    const cast = div().id(`volley-cast-${a.index}`).absolute().left(at.x).top(at.y).w(w).h(h)
      .transition("left", glide).transition("top", glide)
      .child(image(`${DIR}/aim/${shot.skill}-${shot.index}.webp`).id(`volley-art-${a.index}`)
        .absolute().left(0).top(0).w(w).h(h));
    if (!(a.step === "hit" && shot.blocked)) return [cast];
    return [cast, svg("mods/office-mascots/icons/shield.svg").id(`volley-block-${a.index}`)
      .absolute().left(shot.target.x - 12).top(shot.target.y - 12).size(24).text_color("#83e4ed")];
  }

  /** @param {*} m @param {number} x @param {number} y @param {Movement} across @param {Movement} up */
  badge(m, x, y, across, up) {
    const role = M.encounterRole(this.s, m);
    let icon = "rest";
    if (role) icon = role === "oof" ? "react" : role === "air" ? "volley" : role;
    else if (m.held) icon = "held";
    else if (m.asleep) icon = "sleep";
    else if (m.on || m.clip === "carry") icon = "stack";
    else if (m.hop === "rise" || m.hop === "fall") icon = "hop";
    else if (m.walk) icon = "walk";
    else if (m.clip === "pet") icon = "pet";
    else if (m.until) icon = "react";
    const leading = role === "chase" || role === "spar";
    const used = M.usedBossMove(this.s, m), move = used ?? m.bossMove;
    const power = MOVE_BADGES[move];
    const color = power?.color ?? (leading ? "#ffbf77" : role ? "#9adffc" : icon === "pet" ? "#ff9db8" : "#d7e0ed");
    const detail = power ? `${used ? "Used" : "Boss move"}: ${power.name}` : role === "oof" ? "Startled" : icon;
    const label = `${m.kind[0].toUpperCase()}${m.kind.slice(1)} · ${detail}`;
    const size = 20;
    return div().id(`mascot-badge-${m.kind}`).absolute().size(size)
      .left(Math.max(0, Math.min(this.s.width - size, x - size / 2))).transition("left", across)
      .top(Math.max(0, y - (leading ? 31 : 22))).transition("top", up)
      .flex().justify_center().items_center().rounded(5).bg(used ? "#303853" : "#171e2c")
      .when(Boolean(power), (el) => el.border(1).border_color(color))
      .cursor_pointer().accessibility_label(label).tooltip(`${label}\nClick to choose a Boss move,\nused at the end of a chase`)
      .on_mouse_down("left", (_e, cx) => {
        cx.stop_propagation();
        if (M.cycleBossMove(this.s, m)) { this.schedule(cx); cx.notify(); }
      })
      .child(svg(`mods/office-mascots/icons/${power ? move : icon}.svg`).size(14).text_color(color));
  }

  mascot(m) {
    const b = ART.species[m.kind].box, base = M.baseOf(this.s, m);
    // A tower moves as one: its foot's stroll, slide or fall carries the riders too.
    /** @type {Movement} */
    const across = base.held ? INSTANT : base.walk ? { duration: Math.max(16, base.walk.ms), easing: "linear" }
      : base.slide ? { duration: M.SLIDE, easing: "ease-out" } : INSTANT;
    const warp = m.warp;
    /** @type {keyof typeof P.WARP_MS | "approach" | undefined} */
    const phase = warp?.phase;
    const clipped = ["mouth", "sink", "arrive", "emerge", "stand", "land"].includes(phase);
    const submerged = phase === "sink" || phase === "arrive";
    const floor = M.floorHeight(this.s), edge = floor - m.lift;
    const port = clipped ? P.stagePorts(this.s)[warp.port] : null;
    const inverted = Boolean(port?.hanging);
    const clipTop = inverted ? floor - port.h : 0;
    /** @type {Movement} */
    const up = phase === "sink" || phase === "emerge" || phase === "jump" || phase === "land"
      ? { duration: P.WARP_MS[phase], easing: "linear" }
      : base.held ? INSTANT
      : M.towerFrom(this.s, base).some((o) => o.fall) ? { duration: M.FALL, easing: "ease-in" }
      : base.hop === "rise" ? { duration: M.HOP_MS, easing: "ease-out" }
      : base.hop === "fall" ? { duration: M.HOP_MS, easing: "ease-in" }
      : INSTANT;
    // A mushroom eaten makes it bigger: grow around the body's middle, feet where they were.
    const sc = M.mascotScale(this.s, m), w = ART.w * sc, h = ART.h * sc, centre = b.x + b.w / 2;
    const left = m.x - centre * (sc - 1);
    const top = inverted ? (submerged ? -h : edge - h - clipTop) : submerged ? edge : Math.max(0, edge - h);
    const sprite = div().id(`mascot-${m.kind}${clipped ? `-pipe-${warp.port}` : ""}`).absolute().w(w).h(h)
      .left(Math.round(left * 2) / 2).transition("left", across)
      .top(Math.round(top * 2) / 2).transition("top", up)
      // A new id each clip, so it plays from its first frame.
      .child(image(src(m.kind, m.clip, m.face)).id(`mascot-${m.kind}-${m.serial}`).absolute().left(0).top(0).w(w).h(h))
      .child(div().id(`mascot-${m.kind}-hit`).absolute().left(b.x * sc).top(b.y * sc).w(b.w * sc).h(b.h * sc)
        .when(m.held, (el) => el.cursor_grabbing()).when(!m.held, (el) => el.cursor_grab())
        .on_mouse_down("left", (e, cx) => this.down(m, e, cx)));
    const clippedSprite = clipped ? div().id(`mascot-clip-${m.kind}-${warp.port}`).absolute().left(0).right(0)
      .top(clipTop).h(inverted ? floor - clipTop : edge)
      .overflow_hidden().child(sprite) : sprite;
    // The Boss move badge rides along, except while it is down the pipe.
    if (this.s.patrol) return submerged ? [clippedSprite] : [clippedSprite, this.badge(m, m.x + centre, top, across, up)];
    return [clippedSprite];
  }

  // The Mario set: shelves, warp pipes, stone blocks, mushrooms and the
  // little agents living there. Landings knock flowers off, eat little agents,
  // and butting a block drops the mushroom it held; lib.js runs the rest.
  shelf() {
    const now = Date.now();
    /** @param {number} f */
    const x = (f) => this.s.width * f;
    const pipe = M.mushroomPipe(this.s), floor = M.floorHeight(this.s);
    const planks = M.SHELVES.map((sh, i) =>
      div().id(`mascot-shelf-${i}`).absolute().left(x(sh.from)).top(floor - sh.h)
        .w(x(sh.to) - x(sh.from)).h(3).bg("#945638").border_t(1).border_color("#d89861"));
    // Stone blocks; one already opened is dark until it holds another mushroom.
    const blocks = (this.s.blocks ?? []).map((blk, i) =>
      div().id(`mascot-block-${i}`).absolute().left(x(blk.f) - 8).top(floor - blk.h)
        .w(16).h(14).rounded(1).bg(now < blk.back ? "#4a4a5c" : "#8d93a8").border(1).border_color("#5d6275"));
    // Mushrooms on the pipe and on the floor: a block's falls from it, the pipe's sits on top.
    const ground = (this.s.ground ?? []).map((gm, i) => {
      const falling = gm.knocked > 0 && now < gm.knocked + M.ITEM_FALL;
      const top = floor - M.PROP - (gm.pipe ? pipe.h : falling ? gm.h : 0);
      return div().id(`mascot-ground-${i}`).absolute().left((gm.pipe ? pipe.x : x(gm.f)) - M.PROP / 2)
        .top(top).w(M.PROP).h(M.PROP)
        .transition("top", gm.knocked && !gm.pipe ? { duration: M.ITEM_FALL, easing: "ease-in" } : INSTANT)
        .child(image(`${DIR}/item-mushroom.png`).w(M.PROP).h(M.PROP));
    });
    const items = (this.s.items ?? []).flatMap((it) => {
      const falling = it.knocked > 0 && now < it.knocked + M.ITEM_FALL;
      if (!falling && it.back > now) return [];
      const on = floor - M.SHELVES[it.shelf].h - M.PROP;
      return [div().id(`mascot-item-${it.kind}-${it.f}`).absolute().left(x(it.f) - M.PROP / 2)
        .top(falling ? floor - M.PROP : on).w(M.PROP).h(M.PROP)
        .transition("top", falling ? { duration: M.ITEM_FALL, easing: "ease-in" } : INSTANT)
        .child(image(`${DIR}/item-${it.kind}.png`).w(M.PROP).h(M.PROP))];
    });
    const minis = (this.s.minis ?? []).flatMap((mn) => {
      if (mn.back > now) return [];
      return [div().id(`mascot-mini-${mn.kind}`).absolute().left(x(mn.f) - M.MINI / 2)
        .top(floor - M.SHELVES[mn.shelf].h - M.MINI).w(M.MINI).h(M.MINI)
        .child(image(`mods/office-agents/fx/${mn.kind}.webp`).w(M.MINI).h(M.MINI))];
    });
    const pipes = this.s.warpPipes ? this.warpPipes() : div().id("mascot-pipe").absolute()
      .left(pipe.x - M.PIPE.w / 2).top(floor - pipe.h).w(M.PIPE.w).h(pipe.h).bg("#3fae57")
      .child(div().absolute().left(-2).top(0).w(M.PIPE.w + 4).h(5).bg("#2f8a45"));
    return [...planks, ...blocks, ...items, ...minis, pipes, ...ground];
  }

  turf() {
    const floor = M.floorHeight(this.s), width = this.s.width;
    // Draw only the floor strip, leaving the Office sidebar visible above it.
    return div().id("mascot-turf").absolute().left(0).right(0).top(floor).h(P.GROUND_DEPTH).bg("#a75e36")
      .child(div().absolute().left(0).right(0).top(0).h(6).bg("#4a9e38").border_t(2).border_color("#98d54f"))
      .children(Array.from({ length: Math.ceil(width / 16) }, (_, i) =>
        div().absolute().left(i * 16 + 3).top(9 + i % 2 * 3).w(7).h(2).bg("#d18950")));
  }

  warpPipes() {
    const floor = M.floorHeight(this.s), w = P.PIPE_W, width = this.s.width;
    if (width < P.PIPE_MIN_W || this.s.h < P.FIELD_H - 1) return div();
    const ports = P.portsAt(width);
    return div().id("mascot-warp-pipes").absolute().left(0).top(0).w(width).h(floor)
      .children(ports.filter((port) => port.base && !port.hanging).map(({ x, base }) => {
        const left = Math.max(0, Math.min(width - 64, x - 32));
        return div().absolute().left(left).top(floor - base).w(64).h(16).bg("#773d29")
          .children(Array.from({ length: 4 }, (_, i) => div().absolute().left(i * 16).top(0).w(15).h(15)
            .bg("#a75a35").border(1).border_color("#df9a60")
            .child(div().absolute().left(3).top(3).right(2).bottom(2).bg("#bb693c"))));
      }))
      .children(ports.map(({ x, h: lift, base, hanging }, i) => {
        const height = Math.abs(lift - base);
        const body = div().absolute().left(4).right(4).top(hanging ? 0 : 8).h(height - 8)
          .bg("#178436").border(1).border_color("#123d28")
          .child(div().absolute().left(4).top(0).bottom(0).w(5).bg("#83e651"))
          .child(div().absolute().left(10).top(0).bottom(0).w(7).bg("#3cbd48"))
          .child(div().absolute().right(1).top(0).bottom(0).w(5).bg("#146331"));
        const lip = div().absolute().left(0).right(0).top(hanging ? height - 11 : 0).h(11)
          .bg("#34ad42").border(1).border_color("#103c28")
          .child(div().absolute().left(6).top(2).bottom(2).w(6).bg("#8beb58"))
          .child(div().absolute().left(2).right(2).top(hanging ? 7 : 0).h(2).bg("#183b25"));
        return div().id(`mascot-warp-pipe-${i}`).absolute().left(x - w / 2)
          .top(floor - Math.max(lift, base)).w(w).h(height).cursor_pointer()
          .on_mouse_down("left", (_e, cx) => {
            cx.stop_propagation();
            if (this.press) return;
            // This ground pipe faces the terminal: it carries a mascot across
            // the Office instead of down a shelf.
            if (i === P.SIDEBAR_PORTAL_PORT && this.s.peerSpot === "pane") this.portal(cx);
            else if (M.sendThroughPipe(this.s, i, Date.now())) { this.schedule(cx); cx.notify(); }
          }).child(body).child(lip);
      }));
  }

  // The terminal's left-edge pipe: the way across to the sidebar.
  panePipe() {
    const width = this.s.width, floor = M.floorHeight(this.s);
    if (width < P.PIPE_MIN_W) return div();
    const { x, h } = P.panePortsAt(width)[0], w = P.PIPE_W;
    const body = div().absolute().left(4).right(4).top(8).h(h - 8)
      .bg("#178436").border(1).border_color("#123d28")
      .child(div().absolute().left(4).top(0).bottom(0).w(5).bg("#83e651"))
      .child(div().absolute().left(10).top(0).bottom(0).w(7).bg("#3cbd48"))
      .child(div().absolute().right(1).top(0).bottom(0).w(5).bg("#146331"));
    const lip = div().absolute().left(0).right(0).top(0).h(11)
      .bg("#34ad42").border(1).border_color("#103c28")
      .child(div().absolute().left(6).top(2).bottom(2).w(6).bg("#8beb58"))
      .child(div().absolute().left(2).right(2).top(0).h(2).bg("#183b25"));
    return div().id("mascot-pane-pipe").absolute().left(x - w / 2).top(floor - h).w(w).h(h).cursor_pointer()
      .on_mouse_down("left", (_e, cx) => {
        cx.stop_propagation();
        if (!this.press) this.portal(cx);
      }).child(body).child(lip);
  }

  // A portal: send the nearest mascot over, or ask the other side for one.
  portal(cx) {
    const toSpot = this.s.peerSpot;
    if (!toSpot) return;
    const now = Date.now();
    if (this.s.list.length > 0) {
      const toPort = toSpot === "pane" ? P.PANE_PORTAL_PORT : P.SIDEBAR_PORTAL_PORT;
      if (M.sendToSpot(this.s, toSpot, toPort, now, Math.random)) { this.schedule(cx); cx.notify(); }
      return;
    }
    const toPort = this.spot === "pane" ? P.PANE_PORTAL_PORT : P.SIDEBAR_PORTAL_PORT;
    setShared(SUMMON, JSON.stringify({ toSpot: this.spot, toPort, at: now }));
    cx.notify();
  }

  render(cx) {
    if (this.launcher) return div();
    this.sync(cx);
    const preload = this.warm
      ? div().absolute().left(0).top(0).w(1).h(1).overflow_hidden().opacity(0).children([
        ...M.KINDS.flatMap((kind) => Object.keys(ART.species[kind].clips).flatMap((clip) =>
          ["r", "l"].map((face) => image(src(kind, clip, face)).w(1).h(1)))),
        ...(this.s.patrol ? SPELL_NAMES.flatMap((name) => [0, 12].map((i) =>
          image(`${DIR}/aim/${name}-${i}.webp`).w(1).h(1))) : []),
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
      .when(this.s.warpPipes, (el) => el.child(this.turf()))
      .when(this.s.bounce, (el) => el.children(this.shelf()))
      .when(this.s.panePipe, (el) => el.child(this.panePipe()))
      .when(Boolean(preload), (el) => el.child(preload))
      .children(order.flatMap((m) => this.mascot(m)))
      .when(this.s.patrol, (el) => el.children(this.volleyEffect()));
  }
}
