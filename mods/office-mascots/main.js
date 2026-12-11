// The mascots: a crab (Claude), a cat (Gemini), a dragon (Codex), a whale
// (DeepSeek), a llama (Meta) and a penguin (Grok), STAGE_H high, by a prompt:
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
import { agents, closeOverlay, focused, layout, nextCommand, openOverlay, props, setShared, settings, shared, window as appWindow } from "herdr";
import { ART } from "./art/assets.js";
import * as M from "./lib.js";
import * as P from "./pipes.js";
import { aimSpell, pickSpell, SPELL_NAMES } from "./spells.js";
import * as S from "./spots.js";
import { BURST_AT, FINISH_MS, followTask, marchFor, TASK_BOSS } from "./task-boss.js";

const DIR = "mods/office-mascots/art";
const ICONS = "mods/office-mascots/icons";
const MUSHROOM_FX = /** @type {const} */ ({
  kiss: { name: "Hôn Gió", icon: "wind-kiss.svg", tint: "#ff75ca", edge: "#ffb9ed", glow: "#ff7ac533" },
  polymorph: { name: "Biến Hóa", icon: "polymorph.svg", tint: "#ba87ff", edge: "#e3c7ff", glow: "#a361ff44" },
  wave: { name: "Sóng Thần", icon: "tidal-wave.svg", tint: "#50dbff", edge: "#c7fbff", glow: "#20c8ff40" },
  portal: { name: "Hành Trình Kỳ Diệu", icon: "bard-gate.svg", tint: "#ffc64b", edge: "#fff1a1", glow: "#ffad3233" },
});
const src = (kind, clip, face) => `${DIR}/${kind}-${clip}-${face}.webp`;
// An idle mascot is drawn still (tools/build-mascots.mjs --stills): a WebP
// animating keeps its whole window redrawing every frame it is on screen.
const still = (kind, face) => `${DIR}/${kind}-idle-${face}.png`;
// Preload only the core clips briefly so startup doesn't decode 100+ WebPs at once.
const WARM = 1200;
const WARM_CLIPS = ["walk", "special", "happy", "wow", "land"];
// Throttle `STAGE(spot)` writes to `shared` (every write wakes all Herdr mods).
const SAVE_MS = 10000;
const KUDOS = "office.bossKudos";
const FX_OFF = "office.fxOff";
const WINDOW_SHOWN = "office-mascots.windowShown";
const TERMINAL_FOCUSED = "office-mascots.terminalFocused";
const PANEL_STRIP = "office-mascots.strip";
const RAID_CAST_GAP = 3200;
const RAID_RETRY = 700;
const RAID_BOLT_WINDUP = 45;
const RAID_BOLT_FLIGHT = 290;
const RAID_W = 104;
const RAID_INSET = 8;
const SOCIAL_GAP = 15_000;
const SOCIAL_RETRY = 2500;
const SOCIAL_START = new Map([["agents", 2500], ["pane", 3600], ["panel", 4700]]);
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
const DEFAULT_ROSTER = { crab: "agents", cat: "agents", dragon: "pane", whale: "pane", llama: "agents", grok: "pane" };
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
// The mascots' pipe network: the pane is the hub, the sidebar lists and the
// right panel each hang off it, so a mascot reaches any other side in two hops.
const LINKS = { pane: ["agents", "panel"], agents: ["pane"], panel: ["pane"] };
const peersOf = (spot, active = readShared(ACTIVE_SPOTS, [])) => (LINKS[spot] ?? []).filter((p) => active.includes(p));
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
    if (p.spacer) { this.spacer = true; return; }
    this.spot = p.spot ?? null;
    // The task's state belongs to this view, not the persistent mascot roster.
    this.raid = null;
    this.raidShot = null;
    this.raidCastAt = Infinity;
    this.raidBurst = false;
    this.raidSpell = null;
    this.raidCursor = 0;
    this.raidPayload = null;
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
    this.s.patrol = this.spot === "pane" || this.spot === "panel";
    this.s.fillPanel = false;
    if (this.s.patrol) M.openFieldMushrooms(this.s, now);
    this.s.bounce = this.spot === "agents";
    this.s.warpPipes = this.s.bounce;
    if (this.spot) {
      const peers = peersOf(this.spot);
      this.s.unified = true;
      this.s.spot = this.spot;
      this.s.panePipe = this.spot === "pane" || this.spot === "panel";
      this.s.rightPipe = this.spot === "pane" && peers.includes("panel");
      this.s.combat = !this.s.bounce;
      this.s.peerSpots = peers;
      this.s.peerSpot = peers[0] ?? null;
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
    if (this.s.bounce) M.openGarden(this.s, now);
    this.saved = null;
    this.savedAt = 0;
    this.incomingPorts = new Set();
    this.sig = null;
    this.kudosSeen = shared(KUDOS);
    this.socialAt = now + (p.quick ? SOCIAL_GAP : SOCIAL_START.get(this.spot) ?? 3600);
    /** @type {number} */
    this.socialCursor = 0;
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
        else if (m) {
          M.interruptScene(this.s, now);
          if (act === "pet") M.pet(this.s, m, now);
          else this.poke(m, now);
        }
        else if (c === "nap" && !this.s.taskMarch) M.napAll(this.s, now);
        else if (c === "wake") M.wakeAll(this.s, now);
        else if (c === "tower" && !this.s.taskMarch) { M.interruptScene(this.s, now); M.towerAll(this.s, now); }
        else if (c === "volley" && !this.s.taskMarch) { if (!M.forceVolley(this.s, now)) continue; }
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
      const win = appWindow();
      if (!win) return false;
      const shown = win.visible, typingArea = Boolean(focused()?.terminal);
      if (shared(WINDOW_SHOWN) !== shown) setShared(WINDOW_SHOWN, shown);
      if (shared(TERMINAL_FOCUSED) !== typingArea) setShared(TERMINAL_FOCUSED, typingArea);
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
      const root = layout();
      this.want = S.spots(root, globalThis.window.viewport_size(), zoom());
      const padding = this.want.panel ? S.panelFooterPadding(root) : 0;
      if (shared(PANEL_STRIP) !== padding) setShared(PANEL_STRIP, padding);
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
        const state = JSON.stringify({ ...this.s, signature: undefined, charm: undefined, fieldMushroom: undefined,
          taskMarch: undefined, marchAt: undefined });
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
    const social = !this.s.taskMarch && this.shown() && !this.quiet() && shared(FX_OFF) !== true && this.s.list.length > 0;
    const at = Math.min(M.nextAt(this.s), social ? this.socialAt : Infinity, this.raidNext());
    if (!Number.isFinite(at)) return;
    // Native GPUI transitions carry smooth motion; 33ms floor avoids redundant JS wakeups.
    const delay = Math.max(this.shown() ? 33 : LOOK, Math.round(at - Date.now()));
    this.task = cx.timer.after(delay, (cx) => {
      this.task = null;
      const now = Date.now();
      const changed = this.tickStage(now);
      const charmed = this.tryAutoCharm(now);
      const socialChanged = this.tryAmbientSignature(now);
      this.schedule(cx);
      if (changed || charmed || socialChanged) cx.notify();
    });
  }

  shown() { return appWindow()?.visible !== false && shared(WINDOW_SHOWN) !== false; }
  quiet() { return this.spot === "pane" && shared(TERMINAL_FOCUSED) === true; }

  tickStage(now) {
    this.s.quiet = this.quiet() || Boolean(this.press);
    this.s.muteMushroomFX = shared(FX_OFF) === true;
    const changed = this.tickTaskBoss(now);
    const board = this.spot === "panel" ? this.raid?.board : readShared(TASK_BOSS, null);
    const march = board && marchFor(this.spot, readShared(ACTIVE_SPOTS, []), board, this.raidTarget().x, this.raid?.defeatedAt != null);
    const rallied = M.setTaskMarch(this.s, march, now);
    const moved = M.tick(this.s, now, Math.random, this.shown() && !(march && this.press));
    return changed || rallied || moved;
  }

  raidNext() {
    const shot = this.raidShot;
    const flight = !shot ? Infinity : shot.phase === "ready" ? shot.goAt : shot.phase === "fly" ? shot.hitAt : shot.until;
    const finish = this.raidFinish();
    return Math.min(this.raidCastAt, flight, finish ? (this.raidBurst ? finish.until : finish.burstAt) : Infinity);
  }

  raidFinish() {
    const at = this.raid?.defeatedAt;
    return at == null ? null : this.raid.board.finish ?? { burstAt: at + BURST_AT, until: at + FINISH_MS };
  }

  raidTarget() { return { x: this.s.width - RAID_INSET - RAID_W / 2, y: 51 }; }

  castAtTaskBoss(now, finish = false) {
    const target = this.raidTarget();
    const actors = this.s.list.filter((m) => !m.asleep && !m.held && !m.warp && !m.on
      && !m.walk && m.clip === "idle" && !M.encounterRole(this.s, m));
    const hands = actors.map((m) => ({ x: M.xAt(m, now) + ART.w * M.mascotScale(this.s, m) / 2,
      y: Math.max(8, M.floorHeight(this.s) - m.lift - 20) }));
    if (!hands.length) return false;
    const skill = finish ? "chain-lightning" : pickSpell(this.raidSpell);
    this.raidSpell = skill;
    const from = hands[this.raidCursor++ % hands.length];
    const shot = Math.abs(from.x - target.x) <= 150 ? aimSpell(skill, from, target) : null;
    const goAt = now + RAID_BOLT_WINDUP, hitAt = goAt + RAID_BOLT_FLIGHT;
    this.raidShot = { shot, from, target, at: now, goAt, hitAt, phase: "ready",
      until: now + (finish ? BURST_AT : Math.min(shot?.ms ?? 760, 1400)) };
    return true;
  }

  tickTaskBoss(now) {
    if (this.spot !== "panel") return false;
    const effects = this.shown() && shared(FX_OFF) !== true;
    const payload = shared(TASK_BOSS);
    let changed = payload !== this.raidPayload;
    if (changed) {
      const board = readShared(TASK_BOSS, null);
      const prev = this.raid;
      this.raidPayload = payload;
      this.raid = followTask(prev, board, now, effects);
      if (board?.id !== prev?.board.id) this.raidCursor = 0;
      if (board?.id !== prev?.board.id || board?.phase !== prev?.board.phase) {
        this.raidShot = null;
        this.raidBurst = false;
        this.raidCastAt = board?.phase === "working" ? now + 800 : Infinity;
        if (this.raid?.defeatedAt != null && !this.press) this.castAtTaskBoss(now, true);
      }
    }
    if (!effects) {
      changed ||= Boolean(this.raidShot) || this.raid?.defeatedAt != null;
      this.raidShot = null;
      if (this.raid) this.raid.defeatedAt = null;
      this.raidCastAt = Infinity;
      return changed;
    }
    const shot = this.raidShot;
    if (shot && now >= shot.until) { this.raidShot = null; changed = true; }
    else if (shot) {
      const phase = now >= shot.hitAt ? "hit" : now >= shot.goAt ? "fly" : "ready";
      if (shot.phase !== phase) { shot.phase = phase; changed = true; }
    }
    const finish = this.raidFinish();
    if (finish && now >= finish.until) {
      this.raid.defeatedAt = null;
      changed = true;
    } else if (finish && !this.raidBurst && now >= finish.burstAt) {
      this.raidBurst = true;
      if (!this.press) M.cheer(this.s, now);
      changed = true;
    }
    if (this.raid?.board.phase === "working") {
      if (!Number.isFinite(this.raidCastAt)) this.raidCastAt = now + RAID_RETRY;
      if (now >= this.raidCastAt) {
        const cast = !this.press && this.s.width > 0 && this.castAtTaskBoss(now);
        this.raidCastAt = now + (cast ? RAID_CAST_GAP : RAID_RETRY);
        changed ||= cast;
      }
    }
    return changed;
  }

  /** @param {number} now */
  tryAutoCharm(now) {
    return !this.s.taskMarch && this.s.list.some((/** @type {*} */ m) => M.charmReady(m, now))
      && this.canCelebrate() && M.autoCharm(this.s, now);
  }

  /** @param {number} now */
  tryAmbientSignature(now) {
    if (this.s.taskMarch || now < this.socialAt || shared(FX_OFF) === true || !this.s.list.length) return false;
    const kind = this.canCelebrate() ? M.ambientSignature(this.s, now, this.socialCursor) : null;
    this.socialAt = now + (kind ? SOCIAL_GAP : SOCIAL_RETRY);
    if (kind) this.socialCursor = (M.KINDS.indexOf(kind) + 1) % M.KINDS.length;
    return Boolean(kind);
  }

  canCelebrate() {
    return !this.press && !this.quiet() && this.shown() && shared(FX_OFF) !== true
      && !(agents() ?? []).some((a) => a.status === "blocked");
  }

  sharedSignature() {
    const kudos = this.spot === "panel" ? shared(KUDOS) : "";
    const task = shared(TASK_BOSS);
    return `${shared(ACTIVE_SPOTS) ?? ""}|${shared(ROSTER) ?? ""}|${shared(TRANSIT(this.spot)) ?? ""}|${shared(SUMMON) ?? ""}|${kudos ?? ""}|${shared(FX_OFF) === true}|${this.shown()}|${shared(TERMINAL_FOCUSED) === true}|${task ?? ""}`;
  }

  // Cross-window state lives in `shared`; apply it a frame later, so render()
  // never writes it and wakes every window again from inside a render.
  sync(cx) {
    if (!this.spot) return;
    const sig = this.sharedSignature();
    if (sig === this.sig) return;
    this.sig = sig;
    cx.timer.after(0, (cx) => {
      const now = Date.now(), hidden = !this.shown();
      const interrupted = (hidden || shared(FX_OFF) === true) && M.interruptScene(this.s, now, hidden);
      const reacted = this.react();
      const changed = this.tickStage(now) || reacted || interrupted;
      this.sig = this.sharedSignature();
      this.schedule(cx);
      if (changed) cx.notify();
    });
  }

  // What the other window did: open or close, send a mascot, or call for one.
  react() {
    if (!this.spot) return false;
    const now = Date.now();
    let changed = false;
    if (this.spot === "panel") {
      const kudos = shared(KUDOS);
      if (kudos !== this.kudosSeen) {
        this.kudosSeen = kudos;
        if (typeof kudos === "number" && now >= kudos && now - kudos < 1000 && this.canCelebrate()) changed = M.cheer(this.s, now);
      }
    }
    const active = readShared(ACTIVE_SPOTS, []);
    const peers = peersOf(this.spot, active);
    const prev = this.s.peerSpots ?? (this.s.peerSpot ? [this.s.peerSpot] : []);
    if (peers.join(",") !== prev.join(",")) changed = true;
    this.s.peerSpots = peers;
    this.s.peerSpot = peers[0] ?? null;
    const right = this.spot === "pane" && peers.includes("panel");
    if (right !== Boolean(this.s.rightPipe)) {
      this.s.rightPipe = right;
      changed = true;
    }
    const residents = right ? rosterFor("panel").length : 0;
    const paneResidents = right ? rosterFor("pane").length : 0;
    const needsMascot = right && paneResidents >= 2 && residents < (paneResidents + residents >= 3 ? 2 : 1);
    if (needsMascot && !this.s.fillPanel) this.s.crossWarpAt = Math.min(this.s.crossWarpAt, now + 600);
    this.s.fillPanel = needsMascot;
    // Consume any mascots arriving in our dedicated directional transit queue.
    const mine = readShared(TRANSIT(this.spot), []);
    this.incomingPorts = new Set(mine.map((t) => t.toPort ?? P.portalPort(this.spot, peers[0] ?? "pane")));
    if (mine.length) {
      setShared(TRANSIT(this.spot), "[]");
      for (const t of mine) if (M.receiveFromPipe(this.s, t, now, Math.random)) changed = true;
      this.attribute(mine.map((t) => t.kind));
      this.incomingPorts = new Set();
    }
    if (active.includes(this.spot)) {
      // A closed neighbour's queue and any of its mascots stranded on the way
      // are gone; normalizeRoster hands them to a spot still open.
      for (const p of prev) if (!peers.includes(p) && readShared(TRANSIT(p), []).length) setShared(TRANSIT(p), "[]");
      // Self-heal: ensure every mascot assigned to this spot in ROSTER is present here.
      const missing = rosterFor(this.spot).filter((kind) => !this.s.list.some((m) => m.kind === kind));
      if (missing.length && M.reclaimMascots(this.s, missing, now, Math.random)) changed = true;
    }
    const summon = readShared(SUMMON, null);
    if (summon && summon.fromSpot === this.spot && active.includes(summon.toSpot)) {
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
    const now = Date.now();
    M.interruptScene(this.s, now);
    const p = { m, x0: e.position.x, y0: e.position.y, start: M.xAt(m, now), lift: m.lift, moved: false, petted: false };
    cx.notify();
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

  /** @param {*} m @param {number} now */
  poke(m, now) {
    const previous = this.s.signature;
    if (this.s.taskMarch) { M.pet(this.s, m, now); return; }
    M.poke(this.s, m, now, Math.random, shared(FX_OFF) !== true);
    if (this.s.signature !== previous) this.socialAt = now + SOCIAL_GAP;
  }

  release(cx) {
    const p = this.press;
    if (!p) return;
    this.press = null;
    this.hold?.cancel();
    const now = Date.now();
    if (p.moved) M.drop(this.s, p.m, now);
    else if (!p.petted) this.poke(p.m, now);
    else return;
    this.schedule(cx, true);
    cx.notify();
  }

  // Keep the cue above the sprite (and behind its hit target). One native
  // pulse, tied to the clip's lifetime; no per-frame script work.
  signatureBadge() {
    if (shared(FX_OFF) === true) return [];
    const now = Date.now();
    const trick = M.activeSignature(this.s, now);
    if (!trick) return [];
    const kind = /** @type {keyof typeof M.SIGNATURES} */ (trick.kind);
    const m = this.s.list.find((/** @type {{kind: string}} */ o) => o.kind === kind);
    if (!m || M.charmReady(m, now)) return []; // the held spell icon takes priority
    const info = M.SIGNATURES[kind];
    const b = ART.species[kind].box;
    const sc = M.mascotScale(this.s, m);
    const centre = m.x + b.x + b.w / 2;
    const size = 19;
    const x = Math.max(0, Math.min(this.s.width - size, centre - size / 2));
    const y = Math.max(0, M.floorHeight(this.s) - m.lift - (ART.h - b.y) * sc - size - 2);
    return [div().id(`signature-${kind}-${trick.serial}`).absolute().left(x).top(y).size(size)
      .rounded(size / 2).border(1).border_color(info.color).bg("#101427")
      .flex().items_center().justify_center()
      .loop("opacity", { from: 0.65, to: 1, period: 520, easing: "ease-in-out" })
      .child(svg(`${ICONS}/trick-${kind}.svg`).size(12).text_color(info.color))];
  }

  // The same element moves from the mascot to the landing point natively.
  charmEffect() {
    const shot = this.s.charm;
    if (!shot || shared(FX_OFF) === true || shot.spell === "wave" || shot.spell === "portal") return [];
    const impact = shot.phase === "hit" || shot.phase === "poof";
    const fx = MUSHROOM_FX[M.mushroomSpellOf({ mushroomSpell: shot.spell })];
    const icon = `${ICONS}/${fx.icon}`;
    const x = shot.phase === "ready" ? shot.fromX : shot.toX;
    const trail = shot.toX >= shot.fromX ? -1 : 1;
    /** @type {Movement} */
    const flight = { duration: M.CHARM_FLIGHT, easing: "linear" };
    const burst = !shot.transformed || shot.phase === "poof";
    return [div().id(`mushroom-shot-${shot.id}`).absolute().left(x - 12).top(shot.y - 12).size(24)
      .transition("left", flight)
      .when(impact && burst, (el) => el.child(div().absolute().left(-5).top(-5).size(34).rounded(17)
        .border(2).border_color(fx.edge).bg(fx.glow)))
      .when(!impact, (el) => el.child(svg(icon).absolute()
        .left(10 + trail * 17).top(9).size(9).text_color(fx.edge).opacity(0.65)))
      .when(!impact || burst, (el) => el.child(svg(icon).absolute().left(0).top(0).size(24).text_color(impact ? fx.edge : fx.tint)))];
  }

  areaSpell() {
    const shot = this.s.charm;
    if (!shot || shared(FX_OFF) === true) return [];
    if (shot.spell === "wave") return this.tidalWave(shot);
    if (shot.spell === "portal") return this.magicGates(shot);
    return [];
  }

  /** @param {*} shot */
  tidalWave(shot) {
    const { width } = this.s, floor = M.floorHeight(this.s);
    const h = Math.min(116, floor * 0.85), w = Math.min(230, Math.max(84, width * 0.4));
    const ready = shot.phase === "ready", wash = shot.phase === "wash";
    const branches = shot.otherX == null ? [shot.toX] : [shot.toX, shot.otherX];
    return branches.flatMap((toX, index) => {
      const length = Math.abs(toX - shot.fromX);
      /** @type {Movement} */
      const glide = { duration: Math.max(16, Math.round(length / shot.span * shot.ms)), easing: "linear" };
      const wake = div().id(`tidal-wake-${shot.id}-${index}`).absolute().top(floor - h * 0.36).h(h * 0.36)
        .w(ready ? 0 : length).transition("width", glide).bg("#20bbfa55").border_t(2).border_color("#79f4ff99")
        .opacity(wash ? 0.38 : 0.9).transition("opacity", { duration: 400, easing: "ease-out" });
      if (toX > shot.fromX) wake.left(shot.fromX); else wake.right(width - shot.fromX);
      const crest = div().id(`tidal-crest-${shot.id}-${index}`).absolute().top(floor - h)
        .left((ready ? shot.fromX : toX) - w / 2).w(w).h(h).transition("left", glide)
        .opacity(wash ? 0 : 1).transition("opacity", { duration: 250, easing: "ease-out" })
        .child(image(`${DIR}/tidal-crest.svg`).w(w).h(h));
      return [wake, crest];
    });
  }

  /** @param {*} shot */
  magicGates(shot) {
    const floor = M.floorHeight(this.s);
    const active = shot.phase === "flight", arrived = shot.phase === "hit";
    const gates = [shot.fromX, shot.toX].map((x, i) => div().id(`magic-gate-${shot.id}-${i}`).absolute()
      .left(x - 18).top(floor - 54).w(36).h(56)
      .child(div().absolute().left(0).top(0).w(36).h(56).rounded(18)
        .bg("#ffbc5644").border(2).border_color("#ffbd61"))
      .child(div().absolute().left(4).top(4).w(28).h(48).rounded(14)
        .bg("#442948").border(2).border_color("#fff1a1"))
      .child(div().id(`magic-gate-glow-${shot.id}-${i}`).absolute().left(8).top(8).w(20).h(40)
        .rounded(10).bg("#ffdb7788").loop("opacity", { from: 0.35, to: 1, period: 620 })));
    /** @type {Movement} */
    const trip = { duration: shot.ms, easing: "linear" };
    gates.push(div().id(`magic-traveller-${shot.id}`).absolute().left((active || arrived ? shot.toX : shot.fromX) - 7)
      .top(floor - 35).size(14).rounded(7).bg("#fff1a1").border(2).border_color("#ffffff")
      .opacity(arrived ? 0 : 1).transition("left", trip));
    return gates;
  }

  /** @param {*} m @param {number} centre @param {number} h @param {number} scale */
  frogSprite(m, centre, h, scale) {
    const size = 29 * scale;
    const at = h - size;
    return div().id(`frog-hop-${m.kind}-${m.serial}`).absolute().left(centre * scale - size / 2).top(at).size(size)
      .loop("top", { from: at, to: at - 10 * scale, period: M.FROG_MS, easing: "ease-in-out" })
      .child(image(`${ICONS}/polymorph-frog.svg`).size(size));
  }

  /** @param {*} m @param {number} centre @param {number} h @param {number} scale */
  mascotArt(m, centre, h, scale) {
    const effects = shared(FX_OFF) !== true, now = Date.now();
    if (effects && M.frogForm(this.s, m, now)) return this.frogSprite(m, centre, h, scale);
    const art = image(m.clip === "idle" ? still(m.kind, m.face) : src(m.kind, m.clip, m.face))
      .id(`mascot-${m.kind}-${m.serial}`).absolute().left(0).top(0).w(ART.w * scale).h(h);
    if (effects && M.surfing(this.s, m, now)) {
      return div().id(`surf-${m.kind}-${m.serial}`).absolute().left(0).top(0).w(ART.w * scale).h(h)
        .loop("top", { from: 0, to: -18 * scale, period: M.SURF_MS, easing: "ease-in-out" })
        .child(art).child(div().absolute().left(centre * scale - 15).top(h - 4).w(30).h(5)
          .rounded(3).bg("#61e9ff").border(1).border_color("#e5fcff"));
    }
    return art.opacity(effects && M.gateTravel(this.s, m) ? 0.14 : 1);
  }

  // A shot is the Boss's own aimed WebP, painted at the hand and carried to the
  // target; an unblocked hit or spar flashes a neon burst.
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
        if (a.step === "hit" && !shot.blocked) {
          out.push(div().id(`volley-hit-${key}`).absolute().left(shot.target.x - 9).top(shot.target.y - 9).w(18).h(18)
            .rounded(9).border(2).border_color("#ffd477").bg("#ffd477").opacity(0.45));
        }
      } else if (e?.phase === "spar") {
        const runner = this.s.list.find((m) => m.kind === e.runner);
        if (runner && !M.shielding(this.s, runner)) {
          const b = ART.species[runner.kind].box;
          const cx = runner.x + b.x + b.w / 2;
          const cy = floor - runner.lift - Math.round(12 * M.mascotScale(this.s, runner));
          const sparkColor = e.used?.[e.chaser] === "stun" ? "#dbadff" : "#ffbf77";
          out.push(div().id(`spar-spark-${e.id ?? 0}`).absolute().left(cx - 8).top(cy - 8).w(16).h(16)
            .rounded(8).border(2).border_color(sparkColor).opacity(0.8));
        }
      }
    }
    return out;
  }

  taskBossArt() {
    const raid = this.raid;
    if (!raid || (raid.board.phase === "done" && raid.defeatedAt == null)) return [];
    const { board } = raid, shield = board.phase === "waiting", burst = this.raidBurst;
    const finalHit = board.phase === "done" && !burst;
    const hue = finalHit ? board.finish?.chargeColor ?? "#d5a0ff"
      : board.badge?.color ?? (burst ? "#a1f1bb" : shield ? "#ffc071" : "#d5a0ff");
    const x = this.raidTarget().x - RAID_W / 2;
    const badge = div().id("task-boss").absolute().left(x).top(3).w(RAID_W).h(69)
      .tooltip(shield && board.reason ? `${board.request} — ${board.reason}` : board.request)
      .child(div().h(16).w_full().text_center().text_size(10).font_semibold().text_color(hue)
        .child(finalHit ? "TASK BOSS" : board.badge?.title ?? (burst ? "VICTORY" : shield ? "WAITING" : "TASK BOSS")))
      .child(div().absolute().left(5).right(5).top(18).h(5).rounded(2).bg("#2b2038")
        .child(div().h(5).w(Math.round((RAID_W - 10) * board.hp / 100)).rounded(2).bg(hue)))
      .when(!burst, (el) => el
        .when(shield, (e) => e.child(div().absolute().left(27).top(25).w(50).h(48).rounded(24)
          .border(1).border_color(hue).bg("#ffc07122")))
        .child(image(`${ICONS}/task-boss.svg`).absolute().left(31).top(30).w(42).h(35)))
      .when(burst, (el) => el.children([[26, 41], [42, 29], [52, 47], [65, 31], [75, 43], [60, 62]]
        .map(([px, py], i) => div().absolute().left(px).top(py).size(i % 2 ? 5 : 4)
          .bg(i % 2 ? hue : "#ffe6a1").loop("opacity", { from: 0.3, to: 1, period: 330 + i * 50, easing: "ease-in-out" }))));
    return [badge];
  }

  taskBossShot() {
    if (!this.raidShot || shared(FX_OFF) === true) return [];
    const { shot, at, from, target, phase } = this.raidShot;
    const point = phase === "ready" ? from : target;
    /** @type {Movement} */
    const flight = { duration: RAID_BOLT_FLIGHT, easing: "linear" };
    // At any distance the bolt visibly travels from the mascot to the boss.
    // Close casts can also use the baked art without blowing up the sprite.
    return [
      ...(shot ? [image(`${DIR}/aim/${shot.skill}-${shot.index}.webp`).id(`task-cast-${at}`)
        .absolute().left(shot.start.x).top(shot.start.y).w(shot.w * shot.scale).h(shot.h * shot.scale)] : []),
      div().id(`task-bolt-${at}`).absolute().left(point.x - 3).top(point.y - 3).size(7)
        .transition("left", flight).transition("top", flight).rounded(3)
        .bg("#fff0b8").border(1).border_color("#df93ff").opacity(phase === "hit" ? 0 : 1),
      ...(phase === "hit" ? [div().id(`task-hit-${at}`).absolute().left(target.x - 17).top(target.y - 17).size(34)
        .rounded(17).border(2).border_color("#ffe18b").bg("#ffbb702f").opacity(0.85)] : []),
    ];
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
    const now = Date.now(), effects = shared(FX_OFF) !== true;
    const charged = effects && M.charmReady(m, now) && !clipped && !base.held;
    const chargeFx = MUSHROOM_FX[M.mushroomSpellOf(m)];
    const freshCharge = charged && now < (m.charmShowUntil ?? 0);
    const badge = freshCharge ? 24 : 19;
    const sprite = div().id(`mascot-${m.kind}${clipped ? `-pipe-${warp.port}` : ""}`).absolute().w(w).h(h)
      .left(Math.round(left * 2) / 2).transition("left", across)
      .top(Math.round(top * 2) / 2).transition("top", up)
      // A new id each clip, so it plays from its first frame; idle is a still.
      .child(this.mascotArt(m, centre, h, sc))
      .when(effects && M.shielding(this.s, m), (el) => el.child(div().id(`mascot-${m.kind}-shield`)
        .absolute().left(b.x * sc - 4).top(b.y * sc - 4).w(b.w * sc + 8).h(b.h * sc + 8)
        .rounded(Math.min(b.w, b.h) * sc / 2 + 4).border(2).border_color("#83e4ed").bg("#83e4ed22")))
      .when(charged, (el) => el.child(div().id(`charge-${m.kind}`).absolute()
        .left(centre * sc - badge / 2).top(Math.max(-top, b.y * sc - badge + 2)).size(badge)
        .rounded(badge / 2).border(freshCharge ? 2 : 1).border_color(chargeFx.tint).bg("#251737")
        .flex().items_center().justify_center()
        .child(svg(`${ICONS}/${chargeFx.icon}`).size(badge - 7).text_color(chargeFx.edge))))
      .child(div().id(`mascot-${m.kind}-hit`).absolute().left(b.x * sc).top(b.y * sc).w(b.w * sc).h(b.h * sc)
        .when(m.held, (el) => el.cursor_grabbing()).when(!m.held, (el) => el.cursor_grab())
        .tooltip(charged ? `${chargeFx.name} · looking for a companion · hold to pet`
          : "Click for trick · hold to pet")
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

  garden() {
    const floor = M.floorHeight(this.s), g = this.s.garden;
    const { shelves, crate, pickup } = M.gardenLayout(this.s);
    const ready = !g.crateAt && !g.mushroomAt;
    return [
      div().id("garden-floor").absolute().left(0).right(0).top(floor).h(1).bg("#58978a").opacity(0.65),
      ...shelves.map((sh, i) => div().id(`garden-shelf-${i}`).absolute().left(sh.from).top(floor - sh.h)
        .w(sh.to - sh.from).h(6).rounded(2).bg("#24423f").border_t(2).border_color("#58978a")),
      div().id("garden-crate").absolute().left(crate.x - 10).top(floor - crate.h - 20).w(20).h(20)
        .flex().items_center().justify_center().rounded(3).border(1).border_color(ready ? "#fbd981" : "#53615a")
        .bg(ready ? "#604923" : "#263432").text_color(ready ? "#fff1b5" : "#a5aaa1").text_size(13).child("?"),
      div().id("garden-tray").absolute().left(pickup - 10).top(floor - 3).w(20).h(3).rounded(1).bg("#b69152"),
      ...(g.mushroomAt === -1 ? [image(`${DIR}/item-mushroom.png`).id("garden-mushroom").absolute()
        .left(pickup - M.PROP / 2).top(floor - M.PROP).w(M.PROP).h(M.PROP)] : []),
    ];
  }

  // Luminous neon pipe renderer: vertical (normal/hanging) or horizontal ("l"/"r" wall portal).
  /** @param {string} id @param {P.Port} port @param {*} options */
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
    // A hanging pipe is mounted on a thin rail at the ceiling, lit like the floor's.
    const rail = hanging ? div().absolute().left(-(x - w / 2)).right(-(this.s.width - x - w / 2)).top(0).h(2)
      .bg("#00f5ff").child(div().absolute().left(0).right(0).top(2).h(4).bg("#00f5ff").opacity(0.22)) : null;
    return div().id(id).absolute().left(x - w / 2)
      .top(floor - Math.max(lift, base)).w(w).h(height).cursor_pointer()
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_mouse_down("left", (_e, cx) => {
        cx.stop_propagation();
        if (!this.press) onClick(cx);
      }).child(halo).child(body).child(lip).when(Boolean(flare), (el) => el.child(flare))
      .when(Boolean(rail), (el) => el.child(rail));
  }

  warpPipes() {
    const floor = M.floorHeight(this.s), width = this.s.width;
    if (width < P.PIPE_MIN_W || this.s.h < P.FIELD_H - 1) return div();
    const ports = P.stagePorts(this.s);
    const activePort = this.s.list.find((m) => m.warp)?.warp?.port ?? -1;
    const hasPeer = this.s.peerSpot === "pane";
    return div().id("mascot-warp-pipes").absolute().left(0).top(0).w(width).h(floor)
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
          onClick: (/** @type {import("gpui-kit").Context} */ cx) => {
            if (isPortal) this.portal(cx, "pane", i);
            else if (this.s.list.length === 0 && hasPeer) this.summon(cx, i, "pane");
            else if (M.sendThroughPipe(this.s, i, Date.now(), Math.random, { force: true })) { this.schedule(cx, true); cx.notify(); }
          },
        });
      }));
  }

  // Ask `fromSpot` to send one mascot over, to emerge at `toPort` here.
  summon(cx, toPort, fromSpot) {
    if (!fromSpot) return;
    setShared(SUMMON, JSON.stringify({ toSpot: this.spot, fromSpot, toPort, at: Date.now() }));
    cx.notify();
  }

  // A portal: send the nearest mascot over to `toSpot`, or ask that side for one.
  portal(cx, toSpot, fromPort) {
    if (!toSpot) return;
    const now = Date.now();
    if (this.s.list.length > 0) {
      if (M.sendToSpot(this.s, toSpot, P.portalPort(toSpot, this.spot), now, Math.random, { force: true, fromPort })) { this.schedule(cx); cx.notify(); }
      return;
    }
    this.summon(cx, fromPort, toSpot);
  }

  render(cx) {
    if (this.launcher || this.spacer) return div();
    this.sync(cx);
    const preload = this.warm
      ? div().absolute().left(0).top(0).w(1).h(1).overflow_hidden().opacity(0).children([
        ...M.KINDS.flatMap((kind) => WARM_CLIPS.flatMap((clip) =>
          ["r", "l"].map((face) => image(src(kind, clip, face)).w(1).h(1)))),
        ...((this.s.patrol || this.s.combat) ? SPELL_NAMES.flatMap((name) => [0, 12].map((i) =>
          image(`${DIR}/aim/${name}-${i}.webp`).w(1).h(1))) : []),
        image(`${ICONS}/polymorph-frog.svg`).w(1).h(1),
        image(`${DIR}/tidal-crest.svg`).w(1).h(1),
        ...((this.s.garden || this.s.patrol) ? [image(`${DIR}/item-mushroom.png`).w(1).h(1)] : []),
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
      .when(Boolean(this.s.garden), (el) => el.children(this.garden()))
      .when(this.s.warpPipes, (el) => el.child(this.warpPipes()))
      .when(Boolean(preload), (el) => el.child(preload))
      .when(Boolean(this.s.fieldMushroom), (el) => el.child(image(`${DIR}/item-mushroom.png`).id("field-mushroom")
        .absolute().left(Math.max(0, Math.min(this.s.width - M.PROP, this.s.fieldMushroom.x - M.PROP / 2)))
        .top(Math.max(0, M.floorHeight(this.s) - M.PROP - 3)).size(M.PROP)))
      .children(this.areaSpell())
      .when(this.spot === "panel", (el) => el.children(this.taskBossArt()))
      .children(this.signatureBadge())
      .children(order.flatMap((m) => this.mascot(m)))
      .when(this.spot === "panel", (el) => el.children(this.taskBossShot()))
      .children(this.charmEffect())
      .when(Boolean(this.s.garden), (el) => el.children(this.popEffects()))
      .when(this.s.patrol || this.s.combat, (el) => el.children(this.volleyEffect()));
  }
}
