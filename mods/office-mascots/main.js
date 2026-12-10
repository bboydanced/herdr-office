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
// Preload only the core clips briefly so startup doesn't decode 100+ WebPs at once.
const WARM = 1200;
const WARM_CLIPS = ["idle", "walk", "special", "happy", "wow", "land"];
// Throttle `STAGE(spot)` writes to `shared` (every write wakes all Herdr mods).
const SAVE_MS = 2500;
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
const TRANSIT = (spot) => `office-mascots.transit.${spot}`;
const SUMMON = "office-mascots.summon";
const DEFAULT_ROSTER = { crab: "agents", cat: "agents", dragon: "pane", whale: "pane" };
const readShared = (key, fallback) => { try { return JSON.parse(shared(key) ?? "null") ?? fallback; } catch { return fallback; } };
const normalizeRoster = (raw, active = []) => {
  const out = {};
  const valid = active.length ? active : S.SPOTS;
  for (const kind of M.KINDS) {
    const spot = raw?.[kind];
    out[kind] = valid.includes(spot) ? spot : (valid.includes(DEFAULT_ROSTER[kind]) ? DEFAULT_ROSTER[kind] : valid[0]);
  }
  return out;
};
const rosterFor = (spot) => {
  const roster = normalizeRoster(readShared(ROSTER, DEFAULT_ROSTER), readShared(ACTIVE_SPOTS, []));
  return M.KINDS.filter((kind) => roster[kind] === spot);
};
const peerOf = (spot) => {
  const other = spot === "pane" ? "agents" : "pane";
  return readShared(ACTIVE_SPOTS, []).includes(other) ? other : null;
};
// Electric neon palettes for each pipe (5 sidebar ports + 1 terminal portal).
const NEON_PIPES = [
  { body: "#0c6b3a", hi: "#a8ffd4", lip: "#14b866", lipActive: "#3dff9e", border: "#00ff88" }, // Port 0: electric emerald
  { body: "#086685", hi: "#c2ffff", lip: "#0cb8de", lipActive: "#4df8ff", border: "#00f5ff" }, // Port 1: electric cyan (portal)
  { body: "#8c1152", hi: "#ffc2e2", lip: "#e02482", lipActive: "#ff5cb0", border: "#ff2e97" }, // Port 2: hot neon pink
  { body: "#541fa8", hi: "#ebd1ff", lip: "#8b42f5", lipActive: "#c07aff", border: "#c060ff" }, // Port 3: electric violet
  { body: "#9c4606", hi: "#ffe4a8", lip: "#eb7d0e", lipActive: "#ffb038", border: "#ff9e00" }, // Port 4: blazing neon amber
  { body: "#1448ad", hi: "#bfe2ff", lip: "#2474f5", lipActive: "#5ca8ff", border: "#2b9dff" }, // Terminal: electric azure (portal)
];

export default class Mascots extends View {
  init(_props, cx) {
    const p = props() ?? {};
    if (p.launcher) return this.launch(cx);
    this.spot = p.spot ?? null;
    const now = Date.now();
    const saved = this.spot ? M.revive(readStage(this.spot), now, Math.random, { partial: true }) : null;
    if (saved && this.spot) {
      const owned = rosterFor(this.spot);
      const ownedSet = new Set(owned);
      saved.list = saved.list.filter((m) => ownedSet.has(m.kind));
      for (const m of saved.list) if (m.on && !ownedSet.has(m.on)) m.on = null;
      const incoming = new Set(readShared(TRANSIT(this.spot), []).map((t) => t.kind));
      const missing = owned.filter((kind) => !saved.list.some((m) => m.kind === kind) && !incoming.has(kind));
      if (missing.length) M.reclaimMascots(saved, missing, now, Math.random);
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
      this.s.combat = true;
      this.s.peerSpot = peerOf(this.spot);
    }
    // A newly opened pane can't resume a transition from the previous window.
    // It also discards any shelf hop; what it grew and its Boss move stay.
    if (this.s.patrol) {
      for (const m of this.s.list) { m.hop = null; m.hopAt = 0; m.lift = 0; }
    }
    if (this.s.patrol || this.s.combat) {
      M.resetEncounter(this.s, now);
      M.enableBossMoves(this.s, now);
    }
    this.saved = null;
    this.savedAt = 0;
    this.incomingPorts = new Set();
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
    if (active.length) {
      const prev = readShared(ROSTER, null);
      const next = normalizeRoster(prev, active);
      if (JSON.stringify(prev) !== JSON.stringify(next)) setShared(ROSTER, JSON.stringify(next));
    }
  }

  // One timer, for whatever tick has to do next.
  schedule(cx, saveNow = false) {
    if (this.spot) {
      // A mascot that finished sinking left for the other spot: pass the
      // record on, so that window can send it down its own pipe.
      const gone = M.drainDepartures(this.s);
      if (gone.length) {
        const bySpot = {};
        for (const t of gone) (bySpot[t.toSpot] ??= []).push(t);
        for (const [toSpot, items] of Object.entries(bySpot)) {
          const queue = readShared(TRANSIT(toSpot), []);
          queue.push(...items);
          setShared(TRANSIT(toSpot), JSON.stringify(queue));
        }
        const roster = normalizeRoster(readShared(ROSTER, DEFAULT_ROSTER), readShared(ACTIVE_SPOTS, []));
        let dirty = false;
        for (const t of gone) if (roster[t.kind] !== t.toSpot) { roster[t.kind] = t.toSpot; dirty = true; }
        if (dirty) setShared(ROSTER, JSON.stringify(roster));
        saveNow = true;
      }
      // `shared` wakes EVERY mod in Herdr, so throttle stage persistence to SAVE_MS
      // (immediate only on departure or user interaction).
      const now = Date.now();
      if (saveNow || now - this.savedAt >= SAVE_MS) {
        const state = JSON.stringify(this.s);
        if (state !== this.saved) {
          this.saved = state;
          this.savedAt = now;
          setShared(STAGE(this.spot), state);
        }
      }
    }
    this.task?.cancel();
    this.task = null;
    // Wait for on_size_change before starting a trip on a fresh stage.
    if (this.s.width <= 0 || this.s.h <= 0) return;
    const at = M.nextAt(this.s);
    if (!Number.isFinite(at)) return;
    // Native GPUI transitions carry smooth motion; 33ms floor avoids redundant JS wakeups.
    const delay = Math.max(appWindow()?.visible === false ? LOOK : 33, Math.round(at - Date.now()));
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
    const sig = `${shared(ACTIVE_SPOTS) ?? ""}|${shared(ROSTER) ?? ""}|${shared(TRANSIT(this.spot)) ?? ""}|${shared(SUMMON) ?? ""}`;
    if (sig === this.sig) return;
    this.sig = sig;
    cx.timer.after(0, (cx) => {
      const changed = this.react();
      this.sig = `${shared(ACTIVE_SPOTS) ?? ""}|${shared(ROSTER) ?? ""}|${shared(TRANSIT(this.spot)) ?? ""}|${shared(SUMMON) ?? ""}`;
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
    // Consume any mascots arriving in our dedicated directional transit queue.
    const mine = readShared(TRANSIT(this.spot), []);
    this.incomingPorts = new Set(mine.map((t) => t.toPort ?? (this.spot === "pane" ? P.PANE_PORTAL_PORT : P.SIDEBAR_PORTAL_PORT)));
    if (mine.length) {
      setShared(TRANSIT(this.spot), "[]");
      for (const t of mine) if (M.receiveFromPipe(this.s, t, now, Math.random)) changed = true;
      this.attribute(mine.map((t) => t.kind));
      this.incomingPorts = new Set();
    }
    // The other window is closed: reclaim anyone stranded there or in transit to it.
    if (!peer && active.includes(this.spot)) {
      if (readShared(TRANSIT(other), []).length) setShared(TRANSIT(other), "[]");
      const missing = M.KINDS.filter((kind) => !this.s.list.some((m) => m.kind === kind));
      if (missing.length) {
        this.attribute(missing);
        if (M.reclaimMascots(this.s, missing, now, Math.random)) changed = true;
      }
    } else if (active.includes(this.spot)) {
      // Self-heal: ensure every mascot assigned to this spot in ROSTER is present here.
      const owned = rosterFor(this.spot);
      const missing = owned.filter((kind) => !this.s.list.some((m) => m.kind === kind));
      if (missing.length && M.reclaimMascots(this.s, missing, now, Math.random)) changed = true;
    }
    const summon = readShared(SUMMON, null);
    if (summon && this.s.peerSpot && summon.toSpot === this.s.peerSpot) {
      setShared(SUMMON, "null");
      if (this.s.list.length > 0 && M.sendToSpot(this.s, summon.toSpot, summon.toPort, now, Math.random, { force: true })) changed = true;
    }
    return changed;
  }

  // Keep the shared roster in step with where each mascot now lives.
  attribute(kinds) {
    const roster = normalizeRoster(readShared(ROSTER, DEFAULT_ROSTER), readShared(ACTIVE_SPOTS, []));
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
    this.schedule(cx, true);
    cx.notify();
  }

  // A shot is the Boss's own aimed WebP, painted at the hand and carried to the
  // target; a shield icon marks the hit it blocks, and an unblocked hit / spar flashes a neon burst.
  volleyEffect() {
    const out = [];
    const floor = M.floorHeight(this.s);
    for (const e of this.s.encounters ?? (this.s.encounter ? [this.s.encounter] : [])) {
      const a = e?.air;
      if (a?.shot) {
        const { shot } = a;
        const at = a.go ? shot.end : shot.start;
        /** @type {Movement} */
        const glide = { duration: Math.max(16, shot.hit - M.CAST_READY), easing: "linear" };
        const w = shot.w * shot.scale, h = shot.h * shot.scale;
        const key = `${e.id ?? 0}-${a.index}`;
        out.push(div().id(`volley-cast-${key}`).absolute().left(at.x).top(at.y).w(w).h(h)
          .transition("left", glide).transition("top", glide)
          .child(image(`${DIR}/aim/${shot.skill}-${shot.index}.webp`).id(`volley-art-${key}`)
            .absolute().left(0).top(0).w(w).h(h)));
        if (a.step === "hit" && shot.blocked) {
          out.push(svg("mods/office-mascots/icons/shield.svg").id(`volley-block-${key}`)
            .absolute().left(shot.target.x - 11).top(shot.target.y - 11).size(22).text_color("#83e4ed"));
        } else if (a.step === "hit") {
          out.push(div().id(`volley-hit-${key}`).absolute().left(shot.target.x - 9).top(shot.target.y - 9).w(18).h(18)
            .rounded(9).border(2).border_color("#ffd477").bg("#ffd477").opacity(0.45));
        }
      } else if (e?.phase === "spar") {
        const runner = this.s.list.find((m) => m.kind === e.runner);
        if (runner) {
          const b = ART.species[runner.kind].box;
          const cx = runner.x + b.x + b.w / 2;
          const cy = floor - runner.lift - Math.round(12 * M.mascotScale(this.s, runner));
          const blocked = e.used?.[runner.kind] === "shield";
          const stunned = e.used?.[e.chaser] === "stun" && !blocked;
          if (blocked) {
            out.push(svg("mods/office-mascots/icons/shield.svg").id(`spar-shield-${e.id ?? 0}`)
              .absolute().left(cx - 10).top(cy - 10).size(20).text_color("#83e4ed"));
          } else {
            const sparkColor = stunned ? "#dbadff" : "#ffbf77";
            out.push(div().id(`spar-spark-${e.id ?? 0}`).absolute().left(cx - 8).top(cy - 8).w(16).h(16)
              .rounded(8).border(2).border_color(sparkColor).opacity(0.8));
          }
        }
      }
    }
    return out;
  }

  // Subtle neon sparkle pops when a mascot eats a mushroom or mini bug.
  popEffects() {
    const now = Date.now();
    return (this.s.pops ?? []).filter((p) => now < p.at + M.POP_MS).map((p) =>
      div().id(`mascot-pop-${p.id}`).absolute().left(p.x - 5).top(Math.max(2, p.y - 10)).w(10).h(10)
        .rounded(5).border(1).border_color("#ffffff").bg(p.color).opacity(0.9)
        .transition("top", { duration: M.POP_MS, easing: "ease-out" }));
  }

  mascot(m) {
    const b = ART.species[m.kind].box, base = M.baseOf(this.s, m);
    const warp = m.warp;
    /** @type {keyof typeof P.WARP_MS | "approach" | undefined} */
    const phase = warp?.phase;
    const clipped = ["mouth", "sink", "arrive", "emerge", "stand", "land"].includes(phase);
    const submerged = phase === "sink" || phase === "arrive";
    const floor = M.floorHeight(this.s), edge = floor - m.lift;
    const port = clipped ? P.stagePorts(this.s)[warp.port] : null;
    const horiz = port?.horizontal ?? null;
    const inverted = Boolean(port?.hanging);
    const clipTop = inverted ? floor - port.h : 0;
    // A tower moves as one: its foot's stroll, slide or fall carries the riders too.
    /** @type {Movement} */
    const across = horiz && (phase === "sink" || phase === "emerge")
      ? { duration: P.WARP_MS[phase], easing: "linear" }
      : base.held ? INSTANT : base.walk ? { duration: Math.max(16, base.walk.ms), easing: "linear" }
      : base.slide ? { duration: M.SLIDE, easing: "ease-out" } : INSTANT;
    /** @type {Movement} */
    const up = !horiz && (phase === "sink" || phase === "emerge" || phase === "jump" || phase === "land")
      ? { duration: P.WARP_MS[phase], easing: "linear" }
      : base.held ? INSTANT
      : M.towerFrom(this.s, base).some((o) => o.fall) ? { duration: M.FALL, easing: "ease-in" }
      : base.hop === "rise" ? { duration: M.HOP_MS, easing: "ease-out" }
      : base.hop === "fall" ? { duration: M.HOP_MS, easing: "ease-in" }
      : INSTANT;
    // A mushroom eaten makes it bigger: grow around the body's middle, feet where they were.
    const sc = M.mascotScale(this.s, m), w = ART.w * sc, h = ART.h * sc, centre = b.x + b.w / 2;
    const baseLeft = m.x - centre * (sc - 1);
    const left = horiz === "r" ? (submerged ? port.x + 2 : baseLeft)
      : horiz === "l" ? (submerged ? -w - 2 : baseLeft - port.x)
      : baseLeft;
    const top = horiz ? Math.max(0, edge - h)
      : inverted ? (submerged ? -h : edge - h - clipTop)
      : submerged ? edge : Math.max(0, edge - h);
    const moveColor = MOVE_BADGES[M.usedBossMove(this.s, m) ?? m.bossMove]?.color ?? null;
    const sprite = div().id(`mascot-${m.kind}${clipped ? `-pipe-${warp.port}` : ""}`).absolute().w(w).h(h)
      .left(Math.round(left * 2) / 2).transition("left", across)
      .top(Math.round(top * 2) / 2).transition("top", up)
      // Subtle neon under-glow aura when holding or using a Boss move.
      .when(Boolean(moveColor) && !submerged, (el) => el.child(
        div().absolute().left(b.x * sc + 2).top(h - 3).w(Math.max(8, b.w * sc - 4)).h(3).rounded(2).bg(moveColor).opacity(0.65)))
      // A new id each clip, so it plays from its first frame.
      .child(image(src(m.kind, m.clip, m.face)).id(`mascot-${m.kind}-${m.serial}`).absolute().left(0).top(0).w(w).h(h))
      .child(div().id(`mascot-${m.kind}-hit`).absolute().left(b.x * sc).top(b.y * sc).w(b.w * sc).h(b.h * sc)
        .when(m.held, (el) => el.cursor_grabbing()).when(!m.held, (el) => el.cursor_grab())
        .on_mouse_down("left", (e, cx) => this.down(m, e, cx)));
    if (!clipped) return [sprite];
    if (horiz === "r") {
      return [div().id(`mascot-clip-${m.kind}-${warp.port}`).absolute().left(0).top(0).w(port.x).h(floor)
        .overflow_hidden().child(sprite)];
    }
    if (horiz === "l") {
      return [div().id(`mascot-clip-${m.kind}-${warp.port}`).absolute().left(port.x).right(0).top(0).h(floor)
        .overflow_hidden().child(sprite)];
    }
    return [div().id(`mascot-clip-${m.kind}-${warp.port}`).absolute().left(0).right(0)
      .top(clipTop).h(inverted ? floor - clipTop : edge)
      .overflow_hidden().child(sprite)];
  }

  // The Mario set: shelves, warp pipes, stone blocks, mushrooms and the
  // little agents living there. Landings knock flowers off, eat little agents,
  // and butting a block drops the mushroom it held; lib.js runs the rest.
  shelf() {
    const now = Date.now();
    /** @param {number} f */
    const x = (f) => this.s.width * f;
    const pipe = M.mushroomPipe(this.s), floor = M.floorHeight(this.s);
    const planks = M.SHELVES.map((sh, i) => {
      const c = NEON_PIPES[i % 5];
      return div().id(`mascot-shelf-${i}`).absolute().left(x(sh.from)).top(floor - sh.h)
        .w(x(sh.to) - x(sh.from)).h(5).rounded(2).bg("#14203b")
        .border_t(2).border_color(c.border)
        .child(div().absolute().left(2).right(2).bottom(0).h(2).bg(c.border).opacity(0.28));
    });
    // Neon arcade '?' crates: bright gold glow when holding a mushroom, dim when recharging.
    const blocks = (this.s.blocks ?? []).map((blk, i) => {
      const ready = now >= blk.back;
      return div().id(`mascot-block-${i}`).absolute().left(x(blk.f) - 8).top(floor - blk.h)
        .w(16).h(14).rounded(2).bg(ready ? "#26365e" : "#111728")
        .border(ready ? 2 : 1).border_color(ready ? "#ffe066" : "#273352")
        .when(ready, (el) => el.child(div().absolute().left(4).top(3).w(4).h(4).rounded(1).bg("#fff3b0")));
    });
    // Mushrooms on the floor: the pipe's sits beside the left pipe; a block's falls smoothly to the floor.
    const ground = (this.s.ground ?? []).map((gm, i) => {
      const left = gm.pipe
        ? (this.s.warpPipes ? Math.min(this.s.width - M.PROP, pipe.x + P.PIPE_W / 2 + 4) : pipe.x - M.PROP / 2)
        : x(gm.f) - M.PROP / 2;
      const top = floor - M.PROP - (gm.pipe && !this.s.warpPipes ? pipe.h : 0);
      return div().id(`mascot-ground-${gm.id ?? i}`).absolute().left(left)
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
    const floor = M.floorHeight(this.s);
    // Luminous office-night neon floor rail with soft cyan under-glow.
    return div().id("mascot-turf").absolute().left(0).right(0).top(floor).h(P.GROUND_DEPTH).bg("#0c1324")
      .child(div().absolute().left(0).right(0).top(0).h(2).bg("#00f5ff"))
      .child(div().absolute().left(0).right(0).top(2).h(5).bg("#00f5ff").opacity(0.22));
  }

  // Luminous neon pipe renderer: vertical (normal/hanging) or horizontal ("l"/"r" wall portal).
  drawPipe(id, { x, h: lift, base, hanging, horizontal, len }, { palette, portal = false, active = false, incoming = false, tip = "", onClick }) {
    const floor = M.floorHeight(this.s), w = P.PIPE_W;
    const c = palette ?? NEON_PIPES[0];
    const lit = active || incoming;
    if (horizontal) {
      const pipeLen = len ?? P.H_PIPE_LEN;
      const onRight = horizontal === "r";
      const halo = div().absolute().top(-2).bottom(-2).left(onRight ? -2 : pipeLen - 10).w(12).rounded(4)
        .bg(c.border).opacity(lit ? 0.55 : 0.28);
      const body = div().absolute().top(3).bottom(3).left(onRight ? 8 : 0).right(onRight ? 0 : 8)
        .bg(c.body).border(1).border_color(c.border)
        .child(div().absolute().left(0).right(0).top(3).h(4).bg(c.hi).opacity(0.9))
        .child(div().absolute().left(0).right(0).top(4).h(2).bg("#ffffff").opacity(0.55));
      const lip = div().absolute().top(0).bottom(0).left(onRight ? 0 : pipeLen - 9).w(9).rounded(3)
        .bg(lit ? c.lipActive : c.lip).border(2).border_color(lit ? "#ffffff" : c.border)
        .child(div().absolute().left(1).right(1).top(4).h(4).bg(c.hi).opacity(0.95))
        .when(portal, (el) => el.child(div().absolute().left(2).top(9).w(3).h(8).rounded(1)
          .bg(lit ? "#ffffff" : "#ffe066")));
      const flare = lit ? div().absolute().top(2).bottom(2).left(onRight ? -4 : pipeLen - 1).w(5).rounded(2)
        .bg(c.border).opacity(0.85) : null;
      return div().id(id).absolute().left(onRight ? x : 0).top(floor - lift).w(pipeLen).h(lift).cursor_pointer()
        .when(Boolean(tip), (el) => el.tooltip(tip))
        .on_mouse_down("left", (_e, cx) => {
          cx.stop_propagation();
          if (!this.press) onClick(cx);
        }).child(halo).child(body).child(lip).when(Boolean(flare), (el) => el.child(flare));
    }
    const height = Math.abs(lift - base);
    const halo = div().absolute().left(-2).right(-2).top(hanging ? height - 11 : -2).h(13).rounded(4)
      .bg(c.border).opacity(lit ? 0.5 : 0.25);
    const body = div().absolute().left(3).right(3).top(hanging ? 0 : 8).h(Math.max(4, height - 8))
      .bg(c.body).border(1).border_color(c.border)
      .child(div().absolute().left(3).top(0).bottom(0).w(4).bg(c.hi).opacity(0.9))
      .child(div().absolute().left(4).top(0).bottom(0).w(2).bg("#ffffff").opacity(0.55));
    const lip = div().absolute().left(0).right(0).top(hanging ? height - 9 : 0).h(9).rounded(3)
      .bg(lit ? c.lipActive : c.lip).border(2).border_color(lit ? "#ffffff" : c.border)
      .child(div().absolute().left(4).top(1).bottom(1).w(4).bg(c.hi).opacity(0.95));
    const flare = lit ? div().absolute().left(1).right(1).top(hanging ? height - 1 : -4).h(4).rounded(2)
      .bg(c.border).opacity(0.85) : null;
    return div().id(id).absolute().left(x - w / 2)
      .top(floor - Math.max(lift, base)).w(w).h(height).cursor_pointer()
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_mouse_down("left", (_e, cx) => {
        cx.stop_propagation();
        if (!this.press) onClick(cx);
      }).child(halo).child(body).child(lip).when(Boolean(flare), (el) => el.child(flare));
  }

  warpPipes() {
    const floor = M.floorHeight(this.s), width = this.s.width;
    if (width < P.PIPE_MIN_W || this.s.h < P.FIELD_H - 1) return div();
    const ports = P.portsAt(width);
    const activePort = this.s.list.find((m) => m.warp)?.warp?.port ?? -1;
    const hasPeer = this.s.peerSpot === "pane";
    return div().id("mascot-warp-pipes").absolute().left(0).top(0).w(width).h(floor)
      .children(ports.filter((port) => port.base && !port.hanging).map(({ x, base }, idx) => {
        const left = Math.max(0, Math.min(width - 64, x - 32));
        const glow = NEON_PIPES[(idx + 2) % 5].border;
        return div().absolute().left(left).top(floor - base).w(64).h(10).rounded(2).bg("#14203b")
          .border(1).border_color(glow)
          .child(div().absolute().left(2).right(2).top(0).h(2).bg(glow).opacity(0.45));
      }))
      .children(ports.map((port, i) => {
        const isPortal = i === P.SIDEBAR_PORTAL_PORT && hasPeer;
        const tip = isPortal
          ? (this.s.list.length > 0 ? "Send mascot to terminal →" : "Call mascot from terminal")
          : (this.s.list.length === 0 && hasPeer ? "Call mascot from terminal" : "Warp through pipe");
        return this.drawPipe(`mascot-warp-pipe-${i}`, port, {
          palette: NEON_PIPES[i % 5],
          portal: isPortal,
          active: activePort === i,
          incoming: this.incomingPorts.has(i),
          tip,
          onClick: (cx) => {
            if (isPortal) this.portal(cx);
            else if (this.s.list.length === 0 && hasPeer) this.summon(cx, i);
            else if (M.sendThroughPipe(this.s, i, Date.now(), Math.random, { force: true })) { this.schedule(cx, true); cx.notify(); }
          },
        });
      }));
  }

  // The terminal's left-edge pipe: the way across to the sidebar.
  panePipe() {
    const width = this.s.width;
    if (width < P.PIPE_MIN_W) return div();
    const port = P.panePortsAt(width)[0];
    const active = this.s.list.some((m) => m.warp);
    const hasPeer = this.s.peerSpot === "agents";
    const tip = hasPeer
      ? (this.s.list.length > 0 ? "← Send mascot to sidebar" : "← Call mascot from sidebar")
      : "Warp pipe";
    return this.drawPipe("mascot-pane-pipe", port, {
      palette: NEON_PIPES[5],
      portal: hasPeer,
      active,
      incoming: this.incomingPorts.size > 0,
      tip,
      onClick: (cx) => this.portal(cx),
    });
  }

  // Ask the other side to send one mascot over to a chosen port here.
  summon(cx, toPort) {
    if (!this.s.peerSpot) return;
    setShared(SUMMON, JSON.stringify({ toSpot: this.spot, toPort, at: Date.now() }));
    cx.notify();
  }

  // A portal: send the nearest mascot over, or ask the other side for one.
  portal(cx) {
    const toSpot = this.s.peerSpot;
    if (!toSpot) return;
    const now = Date.now();
    if (this.s.list.length > 0) {
      const toPort = toSpot === "pane" ? P.PANE_PORTAL_PORT : P.SIDEBAR_PORTAL_PORT;
      if (M.sendToSpot(this.s, toSpot, toPort, now, Math.random, { force: true })) { this.schedule(cx); cx.notify(); }
      return;
    }
    const toPort = this.spot === "pane" ? P.PANE_PORTAL_PORT : P.SIDEBAR_PORTAL_PORT;
    this.summon(cx, toPort);
  }

  render(cx) {
    if (this.launcher) return div();
    this.sync(cx);
    const preload = this.warm
      ? div().absolute().left(0).top(0).w(1).h(1).overflow_hidden().opacity(0).children([
        ...M.KINDS.flatMap((kind) => WARM_CLIPS.flatMap((clip) =>
          ["r", "l"].map((face) => image(src(kind, clip, face)).w(1).h(1)))),
        ...((this.s.patrol || this.s.combat) ? SPELL_NAMES.flatMap((name) => [0, 12].map((i) =>
          image(`${DIR}/aim/${name}-${i}.webp`).w(1).h(1))) : []),
        ...(this.s.bounce ? ["flower", "mushroom"].map((kind) => image(`${DIR}/item-${kind}.png`).w(1).h(1)) : []),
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
      .when(this.s.bounce, (el) => el.children(this.popEffects()))
      .when(this.s.patrol || this.s.combat, (el) => el.children(this.volleyEffect()));
  }
}
