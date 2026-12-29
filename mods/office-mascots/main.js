// The mascots: a crab (Claude), a cat (Gemini), a robot (Codex), a whale
// (DeepSeek), a white llama (local LLM), a red octopus (MiniMax Code) Jolly (Muse),
// a moon ghost (Kiro), a lobster (OpenClaw) and a black cat (GitHub Copilot):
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
import * as host from "herdr";
import { agents, closeOverlay, focused, layout, nextCommand, openOverlay, props, setShared, settings, shared, window as appWindow } from "herdr";
import { ART } from "./art/assets.js";
import { officeStyle } from "./glass.js";
import * as M from "./lib.js";
import * as Friends from "./friends.js";
import { OfficeLife } from "./office-life.js";
import * as Personality from "./personality.js";
import { GESTURES, moodAction, petAction, plainAction } from "./actions.js";
import * as P from "./pipes.js";
import * as S from "./spots.js";

const DIR = "mods/office-mascots/art";
// Display names only: the kind keys still address sprites and saved rosters.
const MASCOT_NAMES = {
  crab: "Claude", cat: "Gemini", dragon: "Codex", whale: "DeepSeek",
  llama: "Llama", minimax: "MiniMax", muse: "Jolly", kiro: "Kiro", openclaw: "OpenClaw",
  copilot: "GitHub Copilot", aichan: "AI-chan",
};
const ICONS = "mods/office-mascots/icons";
const src = (kind, clip, face) => `${DIR}/${kind}-${clip}-${face}.webp`;
// An idle mascot is drawn still (tools/build-mascots.mjs --stills): a WebP
// animating keeps its whole window redrawing every frame it is on screen.
const still = (kind, face) => `${DIR}/${kind}-idle-${face}.png`;
// Warm the likely first move and both possible first-click reactions only.
// The rendered sprite and rare effects already load their art on demand.
const WARM = 1200;
const WARM_CLIPS = ["walk", "special", "happy"];
// Throttle `STAGE(spot)` writes to `shared` (every write wakes all Herdr mods).
const SAVE_MS = 10000;
const KUDOS = "office.bossKudos";
const fxOn = () => shared("office.fxOff") !== true;
const WINDOW_SHOWN = "office-mascots.windowShown";
const TERMINAL_FOCUSED = "office-mascots.terminalFocused";
const PANEL_STRIP = "office-mascots.strip";
const SOCIAL_GAP = 15_000;
const OFF_DRAG = 16; // points a mascot can be nudged left or right when pixel effects are off
const SOCIAL_RETRY = 2500;
const POINTER_GRACE = 600; // let the hand settle or click after a nuzzle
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
// shared (every window): the windows the launcher has open, so a reloaded
// launcher closes leftovers before opening new ones; and each spot's stage,
// so a window put back in place picks up where it was instead of starting over.
const OPEN = "office-mascots.open";
const STAGE = (spot) => `office-mascots.stage.${spot}`;
const readOpen = () => { try { return JSON.parse(shared(OPEN) ?? "null"); } catch { return null; } };
const writeOpen = (ids) => setShared(OPEN, JSON.stringify(ids));
const readStage = (spot) => { try { return JSON.parse(shared(STAGE(spot)) ?? "null"); } catch { return null; } };
// `shared` (every window): the Office's open spots, who lives where, what is
// crossing between them, and a call for the other side to send one over.
const ACTIVE_SPOTS = "office-mascots.activeSpots";
const ROSTER = "office-mascots.roster";
const WALL_VISIT = "office-mascots.wallVisit";
const TRANSIT = (spot) => `office-mascots.transit.${spot}`;
const SUMMON = "office-mascots.summon";
const DEFAULT_ROSTER = {
  crab: "agents", cat: "agents", dragon: "pane", whale: "pane", llama: "agents",
  minimax: "panel", muse: "panel", kiro: "pane", openclaw: "panel", copilot: "agents",
  aichan: "pane",
};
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
// Choose feasible starting counts on layout changes only. With two windows
// the eleven split five and six; with one, everyone stays in that window.
function balancedRoster(raw, active, rand = Math.random) {
  const roster = normalizeRoster(raw, active);
  const spare = [];
  const vacancies = [];
  let left = M.KINDS.length;
  active.forEach((spot, i) => {
    const remaining = active.length - i - 1;
    const low = Math.max(M.MIN_RESIDENTS, left - remaining * M.MAX_RESIDENTS);
    const high = Math.min(M.MAX_RESIDENTS, left - remaining * M.MIN_RESIDENTS);
    const quota = remaining ? low + Math.floor(rand() * (high - low + 1)) : left;
    left -= quota;
    const residents = rosterFor(spot, roster);
    spare.push(...residents.slice(quota));
    for (let n = residents.length; n < quota; n++) vacancies.push(spot);
  });
  spare.forEach((kind, i) => { roster[kind] = vacancies[i]; });
  return roster;
}
const currentRoster = (active = readShared(ACTIVE_SPOTS, [])) => normalizeRoster(readShared(ROSTER, DEFAULT_ROSTER), active);
const rosterFor = (spot, roster = currentRoster()) => M.KINDS.filter((kind) => roster[kind] === spot);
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
// Translucent tinted glass palettes for Office Glass mode (same port identities).
const GLASS_PIPES = [
  { body: "#14b8662e", hi: "#d8ffec", lip: "#14b8664d", lipActive: "#3dff9e85", border: "#88ffca66", glow: "#3dff9e" },
  { body: "#0cb8de30", hi: "#dffeff", lip: "#0cb8de52", lipActive: "#4df8ff8c", border: "#8ff7ff70", glow: "#4df8ff" },
  { body: "#e024822e", hi: "#ffdcf0", lip: "#e024824d", lipActive: "#ff5cb085", border: "#ff99ce66", glow: "#ff5cb0" },
  { body: "#8b42f533", hi: "#f0e0ff", lip: "#8b42f552", lipActive: "#c07aff8c", border: "#d4a8ff6b", glow: "#c07aff" },
  { body: "#eb7d0e2e", hi: "#ffefd1", lip: "#eb7d0e4d", lipActive: "#ffb03885", border: "#ffd08866", glow: "#ffb038" },
  { body: "#2474f533", hi: "#dceeff", lip: "#2474f552", lipActive: "#5ca8ff8c", border: "#8ec8ff6b", glow: "#5ca8ff" },
];
const glassOn = () => typeof officeStyle === "function" && officeStyle() === "glass";

export default class Mascots extends View {
  init(_props, cx) {
    const p = props() ?? {};
    if (p.launcher) return this.launch(cx);
    if (p.spacer) { this.spacer = true; return; }
    this.spot = p.spot ?? null;
    this.off = Boolean(this.spot) && !fxOn();
    const now = Date.now();
    if (this.off) {
      // Pixel effects off: one local row of everyone, with no shared state for other windows.
      this.s = M.stage(0, now, Math.random, 0, M.KINDS);
      M.lineup(this.s, now);
      this.s.lineup = this.spot === "pane";
    } else {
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
    }
    this.s.patrol = this.spot === "pane" || this.spot === "panel";
    this.s.fillPanel = false;
    this.s.bounce = this.spot === "agents";
    this.s.warpPipes = this.s.bounce && !this.off;
    if (this.spot) {
      const peers = this.off ? [] : peersOf(this.spot);
      this.s.unified = !this.off;
      this.s.fullSpots = [];
      this.s.warpAt = this.s.crossWarpAt = now + M.travelDelay(Math.random);
      this.s.spot = this.spot;
      this.s.panePipe = !this.off && (this.spot === "pane" || this.spot === "panel");
      this.s.rightPipe = !this.off && this.spot === "pane" && peers.includes("panel");
      this.s.peerSpots = peers;
      this.s.peerSpot = peers[0] ?? null;
    }
    // A newly opened pane can't resume a transition from the previous window.
    if (this.s.patrol) {
      for (const m of this.s.list) { m.hop = null; m.hopAt = 0; m.lift = 0; }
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
    this.friendCursor = Math.floor(Math.random() * Friends.ROTATION.length);
    this.friendTurn = true;
    this.friends = null;
    // Only the Garden hosts Office Life, so a status change never echoes in every strip.
    this.officeLife = this.spot === "agents" ? new OfficeLife() : null;
    this.press = null;
    this.task = null;
    this.hold = null;
    // A window put back in place by a move has its art loaded already.
    this.warm = !p.quick && fxOn();
    if (typeof host === "object" && host?.checking?.()) return;
    if (this.warm) cx.timer.after(WARM, (cx) => { this.warm = false; cx.notify(); });
    this.schedule(cx);
    // `office-mascots.poke-<kind>`, `pet-<kind>`, `nap`, `wake`, `tower`.
    cx.spawn(async (cx) => {
      for (;;) {
        const c = String(await nextCommand()).replace(/^.*\./, "");
        const [, act, kind] = c.match(/^(poke|pet)-(\w+)$/) ?? [];
        const m = this.s.list.find((x) => x.kind === kind);
        const now = Date.now();
        if (m) {
          M.interruptScene(this.s, now);
          if (act === "pet") M.pet(this.s, m, now);
          else this.poke(m, now);
        }
        else if (c === "nap") M.napAll(this.s, now);
        else if (c === "wake") M.wakeAll(this.s, now);
        else if (c === "tower") { M.interruptScene(this.s, now); M.towerAll(this.s, now); }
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
    this.off = null;
    this.doomed = [];
    this.seen = 0;
    this.moving = 0;
    if (typeof host === "object" && host?.checking?.()) return;
    /** @param {import("./spots.js").Placement|null} at */
    const keyOf = (at) => (at ? `${at.x},${at.y},${at.w}` : "");
    /** @param {ReturnType<typeof S.spots>} want @param {*} cx @param {boolean} off */
    const apply = (want, cx, off) => {
      const active = S.SPOTS.filter((spot) => want[spot]);
      if (!off) this.publish(active);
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
      if (changed) writeOpen(Object.values(this.open).filter(Boolean).map((o) => o.id));
      return changed;
    };
    const look = (cx) => {
      const win = appWindow();
      if (!win) return false;
      const off = !fxOn();
      const shown = win.visible, typingArea = Boolean(focused()?.terminal);
      if (!off) {
        if (shared(WINDOW_SHOWN) !== shown) setShared(WINDOW_SHOWN, shown);
        if (shared(TERMINAL_FOCUSED) !== typingArea) setShared(TERMINAL_FOCUSED, typingArea);
      }
      if (off && this.off !== true) {
        if (shared(WALL_VISIT) != null) setShared(WALL_VISIT, null);
        for (const spot of S.SPOTS) if (readShared(TRANSIT(spot), []).length) setShared(TRANSIT(spot), "[]");
        if (readShared(SUMMON, null) != null) setShared(SUMMON, "null");
      }
      this.off = off;
      const now = Date.now(), stale = now - this.seen > LOOK * 4;
      this.seen = now;
      if (stale || shared("layout") !== "office") {
        const ids = readOpen() ?? [];
        if (ids.length) {
          for (const id of ids) try { closeOverlay(id); } catch { /* already closed */ }
          writeOpen([]);
        }
        this.open = {};
        this.want = null;
        if (off) this.spots = "";
        else this.publish([]);
        if (shared("layout") !== "office") return false;
      }
      const root = layout();
      const all = S.spots(root, globalThis.window.viewport_size(), zoom());
      this.want = off ? S.offSpots(all) : all;
      const padding = this.want.panel ? S.panelFooterPadding(root) : 0;
      if (shared(PANEL_STRIP) !== padding) setShared(PANEL_STRIP, padding);
      return apply(this.want, cx, off);
    };
    // Look again sooner while a spot is moving, and for a moment after, so a
    // dragged divider carries the mascots with it instead of leaving them
    // behind until it stops.
    const loop = (cx) => {
      if (look(cx)) this.moving = Date.now() + 250;
      this.layoutTask = cx.timer.after(Date.now() < this.moving ? FOLLOW : LOOK, loop);
    };
    this.layoutTask = cx.timer.after(100, loop);
  }

  // Which spots are open, for the spot windows to find their peer; and the
  // roster to start out with. Later changes come from individual trips.
  publish(active) {
    const sig = active.join(",");
    if (sig === this.spots) return;
    this.spots = sig;
    setShared(ACTIVE_SPOTS, JSON.stringify(active));
    if (active.length) {
      const prev = readShared(ROSTER, null);
      const next = balancedRoster(prev, active);
      if (JSON.stringify(prev) !== JSON.stringify(next)) setShared(ROSTER, JSON.stringify(next));
    }
  }

  // One timer, for whatever tick has to do next.
  schedule(cx, saveNow = false) {
    if (this.spot && !this.off) {
      // Hand off only on entry/exit. The wall animates locally between them.
      if (this.spot === "agents") {
        const visitor = this.s.list.find(m => m.hop === "wall");
        const until = visitor?.hopAt ?? 0;
        if (this.wallUntil !== until) {
          this.wallUntil = until;
          if (visitor) setShared(WALL_VISIT, { kind: visitor.kind, until });
          else if (shared(WALL_VISIT)) setShared(WALL_VISIT, null);
        }
      }
      // A mascot that finished sinking left for the other spot: pass the
      // record on, so that window can send it down its own pipe.
      const gone = M.drainDepartures(this.s);
      if (gone.length) {
        // Two sides can both head for the hub before either trip finishes.
        // Recheck capacity at handoff, not just when the walk starts.
        const active = readShared(ACTIVE_SPOTS, []);
        const roster = currentRoster(active);
        const bySpot = {};
        for (const t of gone) {
          if (roster[t.kind] !== this.spot) continue;
          if (!active.includes(t.toSpot) || rosterFor(t.toSpot, roster).length >= M.MAX_RESIDENTS
              || rosterFor(this.spot, roster).length <= M.MIN_RESIDENTS) {
            M.receiveFromPipe(this.s, { ...t, toPort: undefined }, Date.now());
            continue;
          }
          roster[t.kind] = t.toSpot;
          (bySpot[t.toSpot] ??= []).push(t);
        }
        for (const [toSpot, items] of Object.entries(bySpot)) {
          const queue = readShared(TRANSIT(toSpot), []);
          queue.push(...items);
          setShared(TRANSIT(toSpot), JSON.stringify(queue));
        }
        if (Object.keys(bySpot).length) setShared(ROSTER, JSON.stringify(roster));
        saveNow = true;
      }
      // `shared` wakes EVERY mod in Herdr, so throttle stage persistence to SAVE_MS
      // (immediate only on departure or user interaction).
      const now = Date.now();
      if (saveNow || now - this.savedAt >= SAVE_MS) {
        const state = JSON.stringify({ ...this.s, signature: undefined });
        // Throttle comparisons too: an unchanged stage can tick many times a second.
        this.savedAt = now;
        if (state !== this.saved) {
          this.saved = state;
          setShared(STAGE(this.spot), state);
        }
      }
    }
    this.task?.cancel();
    this.task = null;
    // The hidden-stage path finishes a drag, reaction or pipe trip without
    // scheduling new patrols or garden runs.
    const shown = this.shown(), ambient = shown && fxOn();
    this.scheduledAmbient = ambient;
    // Wait for on_size_change before starting a trip on a fresh stage.
    if (this.s.width <= 0 || this.s.h <= 0) return;
    const now = Date.now();
    // Do not wake every 33ms for an overdue patrol while the hand owns the strip.
    // Active clips still get their deadlines. A press is resumed by release().
    const paused = this.pointerBusy(now);
    const social = ambient && !paused && !this.friends && !this.quiet() && this.s.list.length > 0;
    const resume = ambient && paused && !this.press ? this.look.until : Infinity;
    const at = Math.min(M.nextAt(this.s, now, ambient && !paused && !this.friends),
      social ? this.socialAt : Infinity, resume, this.friends?.at ?? Infinity,
      ambient && !this.friends && this.pendingHug ? this.pendingHug.at : Infinity);
    if (!Number.isFinite(at)) return;
    // Native GPUI transitions carry smooth motion; 33ms floor avoids redundant JS wakeups.
    const delay = Math.max(shown ? 33 : LOOK, Math.round(at - now));
    this.task = cx.timer.after(delay, (cx) => {
      this.task = null;
      const now = Date.now();
      const changed = this.tickStage(now);
      const socialChanged = this.tryAmbientSignature(now);
      this.schedule(cx);
      if (changed || socialChanged) cx.notify();
    });
  }

  shown() { return appWindow()?.visible !== false && shared(WINDOW_SHOWN) !== false; }
  quiet() { return this.spot === "pane" && shared(TERMINAL_FOCUSED) === true; }

  pointerBusy(now) {
    return Boolean(this.press || (this.look && now < this.look.until));
  }

  tickStage(now) {
    const effects = fxOn();
    const staff = agents() ?? [];
    // A waiting terminal suppresses celebrations, not the sidebar's walkways.
    this.s.quiet = !effects || this.quiet() || Boolean(this.press)
      || (!this.s.garden && staff.some((a) => a.status === "blocked"));
    const visible = effects && this.shown();
    if (this.officeLife?.observe(staff, visible, now)) this.socialAt = now;
    const scene = this.friends;
    let changed = M.tick(this.s, now, Math.random, visible && !this.pointerBusy(now) && !scene);
    if (this.off && !this.press && appWindow()?.visible !== false && M.offPull(this.s, now)) changed = true;
    if (!visible || this.quiet()) this.pendingHug = null;
    if (scene) {
      if (!visible || (this.quiet() && scene.kind !== "stack") || !Friends.valid(scene, this.s)
          || (scene.office && !this.officeLife.valid(scene.kind))) this.friends = null;
      else if (now >= scene.at) {
        this.friends = Friends.advance(scene, now);
        if (!this.friends && !scene.office) Personality.completed(scene, now);
        if (!this.friends && scene.kind === "blanket" && scene.sleeping) {
          this.blanket = { m: scene.team[0], serial: scene.serials[0] };
        }
      } else return changed;
      return true;
    }
    if (this.pendingHug && now >= this.pendingHug.at) {
      const { m, pal, until } = this.pendingHug;
      if (now > until || !this.s.list.includes(m) || !this.s.list.includes(pal) || m.on || m.held || m.asleep || pal.asleep) {
        this.pendingHug = null;
      } else if (!m.fall && m.clip === "idle") {
        this.pendingHug = null;
        if (this.startFriends("hug", now, m, pal)) return true;
      }
    }
    return changed;
  }

  startFriends(kind, now, actor = null, partner = null) {
    if (this.friends || !fxOn() || !this.shown() || this.quiet()
        || (agents() ?? []).some(a => a.status === "blocked")) return false;
    const scene = Friends.start(this.s, kind, now, actor, partner);
    if (!scene) return false;
    this.clearLook();
    this.friends = scene;
    this.socialAt = now + SOCIAL_GAP;
    return true;
  }

  /** @param {number} now */
  tryAmbientSignature(now) {
    if (this.friends || now < this.socialAt || !fxOn() || !this.s.list.length) return false;
    if (this.officeLife && !this.pointerBusy(now) && !this.quiet() && this.shown()) {
      const scene = this.officeLife.start(this.s, now);
      if (scene) {
        this.clearLook();
        this.friends = scene;
        this.socialAt = now + SOCIAL_GAP;
        return true;
      }
    }
    const free = this.canCelebrate();
    if (free && this.friendTurn) {
      const index = this.friendCursor % Friends.ROTATION.length;
      const kind = Friends.ROTATION[index];
      const played = this.startFriends(kind, now);
      // A narrow strip may never fit a 3-mascot scene. Don't starve the other scenes.
      if (played || kind === "train" || kind === "sleepPile") this.friendCursor++;
      if (played) { this.friendTurn = false; return true; }
    }
    const kind = free ? M.ambientSignature(this.s, now, this.socialCursor) : null;
    if (kind) this.friendTurn = true;
    this.socialAt = now + (kind ? SOCIAL_GAP : SOCIAL_RETRY);
    if (kind) this.socialCursor = (M.KINDS.indexOf(kind) + 1) % M.KINDS.length;
    return Boolean(kind);
  }

  canCelebrate() {
    return !this.friends && !this.pointerBusy(Date.now()) && !this.quiet() && this.shown() && fxOn()
      && !(agents() ?? []).some((a) => a.status === "blocked");
  }

  sharedSignature() {
    const kudos = this.spot === "panel" ? shared(KUDOS) : "";
    const effects = fxOn(), shown = this.shown();
    const staff = this.officeLife && effects && shown
      ? (agents() ?? []).map(a => `${a.address}:${a.status}`).join(",") : "";
    return `${staff}|${shared(ACTIVE_SPOTS) ?? ""}|${shared(ROSTER) ?? ""}|${shared(TRANSIT(this.spot)) ?? ""}|${shared(SUMMON) ?? ""}|${kudos ?? ""}|${!effects}|${shown}|${this.quiet()}`;
  }

  // Cross-window state lives in `shared`; apply it a frame later, so render()
  // never writes it and wakes every window again from inside a render.
  sync(cx) {
    if (!this.spot) {
      const ambient = this.shown() && fxOn();
      if (this.scheduledAmbient !== ambient) {
        this.scheduledAmbient = ambient;
        cx.timer.after(0, (cx) => this.schedule(cx));
      }
      return;
    }
    if (!fxOn()) {
      if (this.off) return;
      if (this.syncPending) return;
      this.syncPending = true;
      cx.timer.after(0, (cx) => {
        this.syncPending = false;
        if (fxOn()) return;
        this.off = true;
        this.enterOff(Date.now());
        this.schedule(cx);
        cx.notify();
      });
      return;
    }
    if (this.off) {
      if (this.syncPending) return;
      this.syncPending = true;
      cx.timer.after(0, (cx) => {
        this.syncPending = false;
        if (!fxOn()) return;
        this.off = false;
        this.leaveOff(Date.now());
        this.sig = this.sharedSignature();
        this.schedule(cx);
        cx.notify();
      });
      return;
    }
    // One pending callback consumes the latest state, even across a burst of writes.
    if (this.syncPending || this.sharedSignature() === this.sig) return;
    this.syncPending = true;
    cx.timer.after(0, (cx) => {
      this.syncPending = false;
      const now = Date.now(), hidden = !this.shown();
      const interrupted = (hidden || !fxOn()) && M.interruptScene(this.s, now);
      const reacted = this.react();
      const changed = this.tickStage(now) || reacted || interrupted;
      this.sig = this.sharedSignature();
      this.schedule(cx);
      if (changed) cx.notify();
    });
  }

  enterOff(now) {
    this.clearLook();
    this.friends = null;
    this.blanket = null;
    this.pendingHug = null;
    M.interruptScene(this.s, now);
    this.s.peerSpots = [];
    this.s.peerSpot = null;
    this.s.rightPipe = false;
    this.s.fullSpots = [];
    this.s.unified = false;
    this.s.panePipe = false;
    this.s.warpPipes = false;
    this.s.departures = [];
    const missing = M.KINDS.filter((kind) => !this.s.list.some((m) => m.kind === kind));
    M.reclaimMascots(this.s, missing, now, Math.random);
    M.lineup(this.s, now);
    this.s.lineup = this.spot === "pane";
  }

  leaveOff(now) {
    this.s.lineup = false;
    delete this.s.pullAt;
    this.s.unified = true;
    this.s.warpPipes = this.s.bounce;
    this.s.panePipe = this.spot === "pane" || this.spot === "panel";
    this.s.peerSpots = [];
    this.s.peerSpot = null;
    this.s.rightPipe = false;
    for (const m of this.s.list) m.leash = null;
    this.react();
    this.socialAt = now + (SOCIAL_START.get(this.spot) ?? 3600);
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
    const roster = currentRoster(active);
    this.s.fullSpots = peers.filter(spot => rosterFor(spot, roster).length >= M.MAX_RESIDENTS);
    const needsMascot = right && rosterFor("pane", roster).length > M.MIN_RESIDENTS
      && rosterFor("panel", roster).length < M.MIN_RESIDENTS;
    if (needsMascot && !this.s.fillPanel) this.s.crossWarpAt = Math.min(this.s.crossWarpAt, now + 600);
    this.s.fillPanel = needsMascot;
    // Consume any mascots arriving in our dedicated directional transit queue.
    const queue = readShared(TRANSIT(this.spot), []);
    const mine = queue.filter(t => roster[t.kind] === this.spot);
    if (queue.length) setShared(TRANSIT(this.spot), "[]");
    this.incomingPorts = new Set(mine.map((t) => t.toPort ?? P.portalPort(this.spot, peers[0] ?? "pane")));
    if (mine.length) {
      for (const t of mine) if (M.receiveFromPipe(this.s, t, now, Math.random)) changed = true;
      this.incomingPorts = new Set();
    }
    if (active.includes(this.spot)) {
      // A closed neighbour's queue and any of its mascots stranded on the way
      // are gone; normalizeRoster hands them to a spot still open.
      for (const p of prev) if (!peers.includes(p) && readShared(TRANSIT(p), []).length) setShared(TRANSIT(p), "[]");
      // A newly opened panel can take residents from an already live window.
      // Drop old copies before reclaiming so a mascot never lives in two spots.
      const owned = rosterFor(this.spot, roster);
      if (this.s.list.some(m => roster[m.kind] !== this.spot)) {
        M.interruptScene(this.s, now);
        this.s.list = this.s.list.filter(m => roster[m.kind] === this.spot);
        for (const m of this.s.list) if (m.on && roster[m.on] !== this.spot) m.on = null;
        if (this.press && !this.s.list.includes(this.press.m)) this.press = null;
        changed = true;
      }
      const missing = owned.filter((kind) => !this.s.list.some((m) => m.kind === kind));
      if (missing.length && M.reclaimMascots(this.s, missing, now, Math.random)) changed = true;
    }
    const summon = readShared(SUMMON, null);
    if (summon && summon.fromSpot === this.spot && active.includes(summon.toSpot)) {
      setShared(SUMMON, "null");
      if (this.s.list.length > 0 && M.sendToSpot(this.s, summon.toSpot, summon.toPort, now, Math.random, { force: true })) changed = true;
    }
    return changed;
  }

  clearLook() {
    this.lookTask?.cancel();
    this.lookTask = null;
    this.look = null;
  }

  lookValid() {
    const v = this.look;
    return v && !this.press && fxOn() && this.shown() && v.serial === v.m.serial
      && M.pointerTarget(this.s, v.x, v.y, Date.now(), v)?.m === v.m;
  }

  // One timer per visit, not one per mouse event. A moving hand postpones
  // the reaction; after it plays we keep looking until the pointer leaves.
  waitForNuzzle(cx, v, delay) {
    this.lookTask = cx.timer.after(delay, (cx) => {
      if (this.look !== v) return;
      this.lookTask = null;
      if (!this.lookValid()) this.clearLook();
      else if (v.peeking) {
        v.peeking = false;
        v.done = true;
      }
      else if (v.dizzy) {
        v.dizzy = false;
        v.face = v.afterFace ?? v.face;
      }
      else if (v.puzzled) {
        v.puzzled = false;
        v.face = v.afterFace ?? v.face;
      }
      else if (v.nuzzling) {
        v.nuzzling = false;
        v.face = v.afterFace ?? v.face;
      }
      else {
        if (!v.nearHead) return;
        const remaining = v.restAt - Date.now();
        if (remaining > 0) return this.waitForNuzzle(cx, v, remaining);
        v.nuzzling = v.done = true;
        const duration = ART.species[v.m.kind].clips[GESTURES.nuzzle.clip].ms;
        v.until = Date.now() + duration + POINTER_GRACE;
        this.waitForNuzzle(cx, v, duration);
      }
      cx.notify();
    });
  }

  watchPointer(e, cx) {
    const prev = this.look;
    if (this.press || e.pressed_button || !e.local_position || !fxOn() || !this.shown()) {
      if (prev) { this.clearLook(); cx.notify(); }
      return;
    }
    const z = zoom(), x = e.local_position.x / z, y = e.local_position.y / z, now = Date.now();
    // Use the visual position, including a friend's native timeline offset.
    const scene = this.friends;
    const target = M.pointerTarget(this.s, x, y, now, prev,
      scene ? m => Friends.offsetAt(scene, m, now) : null);
    if (!target) {
      if (prev) {
        const m = prev.m;
        const b = ART.species[m.kind].box;
        const mid = M.xAt(m, now) + b.x + b.w / 2;
        const dx = x - mid;
        const slowLeave = !prev.peeking && !prev.dizzy && !this.friends
          && Math.abs(x - (prev.x ?? x)) <= 45 && Math.abs(dx) >= 12 && Math.abs(dx) <= 96;
        this.clearLook();
        if (slowLeave) {
          const dist = m.kind === "cat" && Personality.trust(m, now) >= 3 ? 24 : 16;
          if (M.curiousStep(this.s, m, dx > 0 ? 1 : -1, now, dist)) this.schedule(cx);
        }
        cx.notify();
      }
      return;
    }
    const fresh = prev?.m !== target.m || prev.serial !== target.m.serial;
    if (fresh) {
      this.clearLook();
      const m = target.m;
      if (scene?.team.includes(m)) {
        Friends.catchAt(scene, m, now);
        this.friends = null;
      }
      if (target.moving) M.stopForPress(this.s, m, now);
      this.look = { ...target, serial: m.serial, group: target.peeking ? [m] : M.groupOf(this.s, m),
        caughtLift: target.moving ? target.lift : null, nearHead: false, done: false, nuzzling: false,
        puzzled: false, dizzy: false, peeking: Boolean(target.peeking),
        lastX: x, moveDir: 0, shakes: 0, shakeAt: 0 };
    }
    const v = this.look;
    if (fresh && v.peeking) {
      v.face = v.m.face;
      v.until = now + M.PEEK_MS + POINTER_GRACE;
      this.waitForNuzzle(cx, v, M.PEEK_MS);
    }
    if (!v.peeking && !v.puzzled && !v.dizzy && (fresh || !target.nearHead || v.done && !v.nuzzling)) {
      v.until = now + POINTER_GRACE;
    }
    let shook = false;
    if (!fresh && !v.peeking && !v.m.asleep && Math.abs(x - v.lastX) >= 5) {
      const dir = x > v.lastX ? 1 : -1;
      if (v.moveDir && dir !== v.moveDir) {
        v.shakes = now - v.shakeAt > 750 ? 1 : v.shakes + 1;
        v.shakeAt = now;
        if (v.shakes >= 4 && !v.dizzy) {
          this.lookTask?.cancel();
          this.lookTask = null;
          v.dizzy = true;
          v.nuzzling = false;
          v.puzzled = false;
          v.shakes = 0;
          v.until = now + M.DIZZY_MS + POINTER_GRACE;
          Personality.shaken(v.m, now);
          this.waitForNuzzle(cx, v, M.DIZZY_MS);
          shook = true;
        }
      }
      v.moveDir = dir;
      v.lastX = x;
    }
    const stop = !shook && v.nuzzling && !target.nearHead;
    if (stop) {
      this.lookTask?.cancel();
      this.lookTask = null;
      v.nuzzling = false;
      v.puzzled = true;
      v.until = now + M.PUZZLED_MS + POINTER_GRACE;
      this.waitForNuzzle(cx, v, M.PUZZLED_MS);
    }
    const turn = !v.m.asleep && !v.nuzzling && !v.dizzy && v.face !== target.face;
    if (!v.done && !v.dizzy && target.nearHead && (!v.nearHead || Math.hypot(x - v.ax, y - v.ay) > 3)) {
      const delay = Personality.dwell(v.m, now, M.NUZZLE_WAIT);
      v.ax = x; v.ay = y; v.restAt = now + delay;
      v.until = v.restAt + POINTER_GRACE;
      if (!this.lookTask) this.waitForNuzzle(cx, v, delay);
    }
    if (!v.m.asleep) {
      if (!v.nuzzling && !v.dizzy) v.face = target.face;
      else v.afterFace = target.face;
    }
    v.nearHead = target.nearHead;
    v.x = x; v.y = y;
    if (fresh || turn || stop || shook) cx.notify();
  }

  down(m, e, cx) {
    const now = Date.now();
    const lift = this.look?.m === m && this.look.caughtLift != null ? this.look.caughtLift : M.liftAt(m, now);
    this.clearLook();
    this.pendingHug = null;
    // Stopped, so the press doesn't drag the window it is in.
    cx.stop_propagation();
    if (this.friends) {
      Friends.catchAt(this.friends, m, now);
      this.friends = null;
    }
    M.interruptScene(this.s, now);
    M.stopForPress(this.s, m, now);
    const p = { m, x0: e.position.x, y0: e.position.y, lastX: e.position.x, moveDir: 0, shakes: 0, shakeAt: 0,
      lean: 0, dizzy: false, start: M.xAt(m, now), lift, moved: false, petted: false };
    cx.notify();
    this.press = p;
    this.hold?.cancel();
    this.hold = cx.timer.after(M.HOLD, (cx) => {
      if (this.press !== p || p.moved) return;
      p.petted = true;
      const now = Date.now();
      M.pet(this.s, m, now);
      if (!M.isPlain(m.kind) && M.groupOf(this.s, m).length === 1) this.startFriends("jealous", now, m);
      this.schedule(cx);
      cx.notify();
    });
  }

  move(e, cx) {
    const p = this.press;
    if (!p) return;
    if (e.pressed_button !== "left") return this.release(cx);
    const z = zoom(), dx = (e.position.x - p.x0) / z, dy = (e.position.y - p.y0) / z;
    const now = Date.now();
    if (this.off) {
      if (!p.moved && Math.hypot(dx, dy) < M.DRAG) return;
      p.moved = true;
      this.hold?.cancel();
      const shift = Math.max(-OFF_DRAG, Math.min(OFF_DRAG, dx));
      M.dragTo(this.s, p.m, p.start + shift, 0);
      cx.notify();
      return;
    }
    if (!p.moved) {
      if (Math.hypot(dx, dy) < M.DRAG) return;
      p.moved = true;
      this.hold?.cancel();
      this.friends = null;
      M.grab(this.s, p.m, now);
      this.hold = cx.timer.after(M.HOLD_AIR, (cx) => {
        if (this.press !== p || !p.moved || !p.m.held) return;
        p.restless = true;
        cx.notify();
      });
      this.schedule(cx);
    }
    let stateChanged = false;
    const stepX = (e.position.x - p.lastX) / z;
    if (Math.abs(stepX) >= 5) {
      const dir = stepX > 0 ? 1 : -1;
      if (p.lean !== dir) { p.lean = dir; stateChanged = true; }
      if (p.moveDir && dir !== p.moveDir) {
        p.shakes = now - p.shakeAt > 700 ? 1 : p.shakes + 1;
        p.shakeAt = now;
        if (p.shakes >= 4 && !p.dizzy && !M.isPlain(p.m.kind)) {
          p.dizzy = true;
          p.shakes = 0;
          Personality.shaken(p.m, now);
          stateChanged = true;
        }
      }
      p.moveDir = dir;
      p.lastX = e.position.x;
    }
    const bx = p.m.x, bl = p.m.lift;
    M.dragTo(this.s, p.m, p.start + dx, p.lift - dy);
    if (stateChanged || Math.abs(p.m.x - bx) >= 0.5 || Math.abs(p.m.lift - bl) >= 0.5) cx.notify();
  }

  /** @param {*} m @param {number} now */
  poke(m, now) {
    const previous = this.s.signature;
    M.poke(this.s, m, now, Math.random, fxOn());
    if (this.s.signature !== previous) this.socialAt = now + SOCIAL_GAP;
    if (m.clip === "sulk") this.startFriends("comfort", now, m);
  }

  release(cx) {
    const p = this.press;
    if (!p) return;
    this.press = null;
    this.hold?.cancel();
    const now = Date.now();
    if (p.moved) {
      if (this.off) { cx.notify(); return; }
      M.drop(this.s, p.m, now);
      if (p.m.on && fxOn() && this.shown()) {
        this.friends = Friends.stackWelcome(this.s, p.m, now);
        this.socialAt = now + SOCIAL_GAP;
      } else if (!p.m.on && fxOn() && this.shown() && M.groupOf(this.s, p.m).length === 1) {
        const best = Personality.favorite(p.m, now);
        const pal = best ? this.s.list.find(o => o.kind === best) : null;
        if (pal) {
          const settle = Math.max(M.FALL, ART.species[p.m.kind].clips.land.ms) + 30;
          this.pendingHug = { m: p.m, pal, at: now + settle, until: now + 1800 };
        }
      }
    } else if (!p.petted) this.poke(p.m, now);
    else { this.schedule(cx); return; }
    this.schedule(cx, true);
    cx.notify();
  }

  // Keep the cue above the sprite (and behind its hit target). One native
  // pulse, tied to the clip's lifetime; no per-frame script work.
  signatureBadge(now = Date.now()) {
    if (!fxOn()) return [];
    const trick = M.activeSignature(this.s, now);
    if (!trick) return [];
    const kind = /** @type {keyof typeof M.SIGNATURES} */ (trick.kind);
    const m = this.s.list.find((/** @type {{kind: string}} */ o) => o.kind === kind);
    if (!m) return [];
    const info = M.SIGNATURES[kind];
    const b = ART.species[kind].box;
    const sc = M.mascotScale(this.s, m);
    const centre = m.x + b.x + b.w / 2;
    const size = 19;
    const x = Math.max(0, Math.min(this.s.width - size, centre - size / 2));
    const y = Math.max(0, M.floorHeight(this.s) - m.lift - (M.frameH(kind) - b.y) * sc - size - 2);
    return [div().id(`signature-${kind}-${trick.serial}`).absolute().left(x).top(y).size(size)
      .rounded(size / 2).border(1).border_color(info.color).bg("#101427")
      .flex().items_center().justify_center()
      .loop("opacity", { from: 0.65, to: 1, period: 520, easing: "ease-in-out" })
      .child(svg(`${ICONS}/trick-${kind}.svg`).size(12).text_color(info.color))];
  }

  /** @param {*} m @param {number} centre @param {number} h @param {number} scale */
  friendProp(m, pose, centre, h, scale) {
    const dir = pose.face === "r" ? 1 : -1;
    const edge = centre + dir * ART.species[m.kind].box.w * scale / 2;
    if (pose.prop === "flower") return null;
    if (pose.prop === "pat") {
      const top = Math.max(0, h - 22 * scale);
      return div().id(`pat-${m.kind}`).absolute().left(edge + dir * 6 - 5).top(top).w(10).h(5)
        .bg("#ffd4ac").rounded(2).border(1).border_color("#784873")
        .loop("top", { from: top, to: top + 4, period: 360, easing: "ease-in-out" });
    }
    const folded = pose.prop === "carry", width = folded ? 14 : Math.round(ART.species[m.kind].box.w * scale + 2);
    return div().absolute().left((folded ? edge : centre) - width / 2).top(h - (folded ? 14 : 10))
      .w(width).h(9).bg("#7971ce").rounded(2).border(1).border_color("#483f89")
      .child(div().absolute().left(0).right(0).top(0).h(2).bg("#e2dbff"))
      .children([0.25, 0.7].map(f => div().absolute().top(4).left(Math.round(width * f)).size(2).bg("#ffd982")));
  }

  gestureLayer(m, layer, centre, h, scale, face) {
    const { gaze, box } = ART.species[m.kind];
    const dir = face === "r" ? 1 : -1;
    const x = face === "r" ? gaze.x : ART.w - gaze.x - gaze.w;
    if (layer === "eyes") {
      // Clip another view of the same cached PNG to the eyes. Moving this
      // patch by one cell keeps the feet and the entire hit target still.
      return div().absolute().left(x * scale).top(gaze.y * scale).w(gaze.w * scale).h(gaze.h * scale).overflow_hidden()
        .child(image(still(m.kind, face)).absolute().left((dir * gaze.shift - x) * scale)
          .top(-gaze.y * scale).w(ART.w * scale).h(h));
    }
    if (layer === "peek") {
      // Half the eye patch from the idle PNG opens one eye over the sleep clip.
      const pw = Math.max(2, Math.ceil(gaze.w / 2));
      const px = face === "r" ? x + gaze.w - pw : x;
      return div().absolute().left(px * scale).top(gaze.y * scale).w(pw * scale).h(gaze.h * scale).overflow_hidden()
        .child(image(still(m.kind, face)).absolute().left(-px * scale)
          .top(-gaze.y * scale).w(ART.w * scale).h(h));
    }
    if (layer === "mouth") {
      return div().absolute().left((x + gaze.w / 2 - 2) * scale)
        .top(Math.min(h - 6 * scale, (gaze.y + gaze.h + 3) * scale))
        .w(4 * scale).h(5 * scale).rounded(2).bg("#58223e").border(1).border_color("#281527");
    }
    if (layer === "pout") {
      return div().absolute().left((centre - 5) * scale).top(h - 10 * scale)
        .w(10 * scale).h(3 * scale).rounded(1).bg(M.SIGNATURES[m.kind].color).border(1).border_color("#3d2642");
    }
    if (layer === "blush") {
      const cy = Math.min(h - 4 * scale, (gaze.y + gaze.h + 1) * scale);
      return div().absolute().left(x * scale).top(cy).w(gaze.w * scale).h(3 * scale)
        .child(div().absolute().left(0).top(0).w(2.5 * scale).h(2 * scale).rounded(1).bg("#ff8fb3").opacity(0.85))
        .child(div().absolute().right(0).top(0).w(2.5 * scale).h(2 * scale).rounded(1).bg("#ff8fb3").opacity(0.85));
    }
    if (layer === "droop") {
      return div().absolute().left(x * scale).top(gaze.y * scale)
        .w(gaze.w * scale).h(Math.max(1.5, 2 * scale)).rounded(1).bg("#2a1e38").opacity(0.7);
    }
    if (layer === "stars") {
      const sy = Math.max(0, (box.y - 5) * scale);
      return div().absolute().left((centre - 9) * scale).top(sy).w(18 * scale).h(6 * scale)
        .child(div().id(`dizzy-a-${m.kind}`).absolute().left(0).top(1).size(Math.max(2, 3 * scale))
          .rounded(1).bg("#ffe066").loop("left", { from: 0, to: 14 * scale, period: 480, easing: "ease-in-out" }))
        .child(div().id(`dizzy-b-${m.kind}`).absolute().left(14 * scale).top(3).size(Math.max(2, 2.5 * scale))
          .rounded(1).bg("#fff6c4").loop("left", { from: 14 * scale, to: 0, period: 480, easing: "ease-in-out" }))
        .child(div().id(`dizzy-c-${m.kind}`).absolute().left(7 * scale).top(0).size(Math.max(2, 2 * scale))
          .rounded(1).bg("#ff9a73").loop("top", { from: 0, to: 3 * scale, period: 360, easing: "ease-in-out" }));
    }
    const edge = centre + dir * (box.w / 2 - 1);
    return div().absolute().left((edge - 5) * scale).top(h - 11 * scale).w(10 * scale).h(5 * scale)
      .rounded(2).border(1).border_color("#402b46").bg(M.SIGNATURES[m.kind].color)
      .child(div().absolute().left(dir > 0 ? 6 : 1).top(1).size(2).bg("#fff0d4"));
  }

  drawGesture(m, action, art, centre, h, scale, face) {
    const dir = face === "r" ? 1 : -1;
    const motion = action.motion;
    const body = div().id(`gesture-${m.kind}-${m.serial}-${action.layer ?? action.clip}-${face}`)
      .absolute().left(0).top(0).w(M.frameW(m.kind) * scale).h(h).child(art)
      .when(Boolean(action.layer), el => el.child(this.gestureLayer(m, action.layer, centre, h, scale, face)));
    if (motion) body.loop(motion.axis, { from: 0, to: motion.amount * scale * (motion.axis === "left" ? dir : 1),
      period: motion.period, easing: "ease-in-out" });
    const room = M.floorHeight(this.s) - m.lift - h;
    return body
      .children(action.marks.map(mark => svg(`${ICONS}/${mark.icon}.svg`).absolute()
        .left((centre + dir * mark.x) * scale - mark.size / 2)
        .top(Math.max(-Math.max(0, room), h - mark.y * scale - mark.size / 2))
        .size(mark.size).text_color(mark.color)));
  }

  personalityLabel(m, now) {
    if (M.isPlain(m.kind)) return MASCOT_NAMES[m.kind];
    const friend = Personality.favorite(m, now);
    const feeling = Personality.mood(m, now);
    const relation = friend && Personality.PROFILES[m.kind].rival === friend ? "Friendly rival" : "Best friend";
    return `${MASCOT_NAMES[m.kind]} · ${Personality.PROFILES[m.kind].trait}`
      + (feeling === "calm" ? "" : ` · ${feeling}`)
      + (friend ? ` · ${relation}: ${MASCOT_NAMES[friend]}` : "");
  }

  mascotArt(m, centre, h, scale, pose = null, now = Date.now()) {
    const effects = fxOn();
    const look = this.look?.group.includes(m) ? this.look : null;
    const lookGesture = !look ? null
      : look.peeking ? GESTURES.peek
      : look.dizzy ? GESTURES.dizzy
      : look.puzzled ? GESTURES.puzzled
      : look.nuzzling ? GESTURES.nuzzle
      : m.asleep ? null
      : GESTURES.look;
    const plain = M.isPlain(m.kind);
    const held = effects && this.press?.moved && this.press.m === m;
    const heldGesture = !held ? null
      : this.press.dizzy && !plain ? GESTURES.dizzy
      : this.press.restless ? (plainAction(m.kind, "restless") ?? GESTURES.restless)
      : this.press.lean && !plain ? GESTURES.dragLean
      : null;
    const bounceKey = m.dropLift >= 24 ? "bounce" : "hopLand";
    const landBounce = effects && m.clip === "land" && !m.on && m.dropLift > 0
      ? (plainAction(m.kind, bounceKey) ?? GESTURES[bounceKey]) : null;
    const clips = ART.species[m.kind].clips;
    const plainClip = effects && plain ? plainAction(m.kind, m.clip) : null;
    const gesture = pose?.clip ? pose.gesture : lookGesture ?? heldGesture ?? (effects ? petAction(m) : null)
      ?? landBounce ?? plainClip ?? (effects ? moodAction(m, Personality.mood(m, now)) : null);
    const clip = gesture?.clip ?? pose?.clip ?? m.clip;
    const artClip = clips[clip]?.base ?? clip;
    const face = pose?.face ?? (held && this.press.lean ? (this.press.lean > 0 ? "r" : "l") : null)
      ?? (look && !m.asleep ? look.face : null) ?? m.face;
    const art = image(artClip === "idle" ? still(m.kind, face) : src(m.kind, artClip, face))
      .id(`mascot-${m.kind}-${m.serial}${pose?.clip ? `-${pose.key}` : look ? `-${clip}-${face}` : ""}`).absolute().left(0).top(0).w(M.frameW(m.kind) * scale).h(h);
    if (gesture) return this.drawGesture(m, gesture, art, centre, h, scale, face);
    return art;
  }

  leash(m) {
    if (!Array.isArray(m.leash) || !m.leash.length || m.held || m.warp || m.on) return [];
    const moving = Boolean(m.walk), floor = M.floorHeight(this.s), sc = M.mascotScale(this.s, m), b = ART.species[m.kind].box;
    const frameLeft = m.x - (b.x + b.w / 2) * (sc - 1);
    const top = Math.max(0, floor - M.frameH(m.kind) * sc);
    const body = (o) => {
      const os = M.mascotScale(this.s, o), ob = ART.species[o.kind].box;
      const fl = o.x - (ob.x + ob.w / 2) * (os - 1);
      return [fl + ob.x * os, fl + (ob.x + ob.w) * os];
    };
    const cy = Math.round(floor - 18 - top) - 3;
    let prev = m, prevBody = body(m);
    const out = [];
    for (let i = 0; i < m.leash.length; i++) {
      const f = this.s.list.find((o) => o.kind === m.leash[i]);
      const inStep = moving
        ? f?.walk && f.walk.t0 === m.walk.t0 && f.walk.ms === m.walk.ms
        : f && !f.walk && !f.hop && !f.held && !f.warp && f.clip === "idle";
      if (!inStep) break;
      const fb = body(f);
      const followerLeft = fb[0] + fb[1] < prevBody[0] + prevBody[1];
      const start = followerLeft ? fb[1] - 1 : prevBody[1] - 1;
      const end = followerLeft ? prevBody[0] + 1 : fb[0] + 1;
      const x0 = Math.round(Math.min(start, end) - frameLeft);
      const span = Math.max(4, Math.round(Math.abs(end - start)));
      const count = Math.max(1, Math.floor(span / 6));
      const links = Array.from({ length: count }, (_, k) => {
        const x = count === 1 ? Math.max(0, (span - 4) / 2) : 2 + k * ((span - 6) / (count - 1));
        return div().absolute().left(Math.round(x)).top(k % 2 ? 0 : 1).w(4).h(4).rounded(2)
          .bg(k % 2 ? "#f2d07a" : "#b98d4c").border(1).border_color("#3a2930");
      });
      out.push(div().id(`leash-${m.kind}-${i}`).absolute().left(x0).top(cy).w(span).h(6)
        .child(div().absolute().left(1).right(1).top(2).h(2).bg("#2b2030"))
        .children(links));
      prev = f;
      prevBody = fb;
    }
    return out;
  }

  mascot(m, now = Date.now()) {
    const b = ART.species[m.kind].box, base = M.baseOf(this.s, m);
    const pose = this.friends ? Friends.pose(this.friends, m) : null;
    const warp = m.warp;
    /** @type {keyof typeof P.WARP_MS | "approach" | undefined} */
    const phase = warp?.phase;
    const clipped = ["mouth", "sink", "arrive", "emerge", "stand", "land"].includes(phase);
    const submerged = phase === "sink" || phase === "arrive";
    const caught = this.press?.m === m && !this.press.moved ? this.press.lift
      : this.look?.m === m ? this.look.caughtLift : null;
    const floor = M.floorHeight(this.s), edge = floor - (caught ?? m.lift);
    const port = clipped ? P.stagePorts(this.s)[warp.port] : null;
    const horiz = port?.horizontal ?? null;
    const inverted = Boolean(port?.hanging);
    const clipTop = inverted ? floor - port.h : 0;
    // A tower moves as one: its foot's stroll, slide or fall carries the riders too.
    /** @type {Movement} */
    const across = pose ? { duration: pose.ms, easing: "linear" } : horiz && (phase === "sink" || phase === "emerge")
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
    const sc = M.mascotScale(this.s, m), w = M.frameW(m.kind) * sc, h = M.frameH(m.kind) * sc, centre = b.x + b.w / 2;
    const baseLeft = m.x + (pose?.dx ?? 0) - centre * (sc - 1);
    const left = horiz === "r" ? (submerged ? port.x + 2 : baseLeft)
      : horiz === "l" ? (submerged ? -w - 2 : baseLeft - port.x)
      : baseLeft;
    const top = horiz ? Math.max(0, edge - h)
      : inverted ? (submerged ? -h : edge - h - clipTop)
      : submerged ? edge : Math.max(0, edge - h);
    const propEl = pose?.prop && (!this.friends?.office || pose.prop === "blanket")
      ? this.friendProp(m, pose, centre * sc, h, sc) : null;
    const sprite = div().id(`mascot-${m.kind}${clipped ? `-pipe-${warp.port}` : ""}`).absolute().w(w).h(h)
      .left(Math.round(left * 2) / 2).transition("left", across)
      .top(Math.round(top * 2) / 2).transition("top", up)
      // A new id each clip, so it plays from its first frame; idle is a still.
      .child(this.mascotArt(m, centre, h, sc, pose, now))
      .children(this.leash(m))
      .when(Boolean(propEl), el => el.child(propEl))
      .when(this.blanket?.m === m && !pose?.prop, el => el.child(this.friendProp(m, { prop: "blanket", face: m.face }, centre * sc, h, sc)))
      .child(div().id(`mascot-${m.kind}-hit`).absolute().left(b.x * sc).top(b.y * sc).w(b.w * sc).h(b.h * sc)
        .when(m.held, (el) => el.cursor_grabbing()).when(!m.held, (el) => el.cursor_grab())
        .tooltip(M.isPlain(m.kind) ? `${this.personalityLabel(m, now)} · Click to say hi · hold to pet` : `${this.personalityLabel(m, now)} · Click for trick · hold to pet`)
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
    const floor = M.floorHeight(this.s);
    const { shelves } = M.gardenLayout(this.s);
    const glass = glassOn();
    return [
      glass
        ? div().id("garden-floor").absolute().left(0).right(0).top(floor).h(1).bg("#ffffff30")
        : div().id("garden-floor").absolute().left(0).right(0).top(floor).h(1).bg("#58978a").opacity(0.65),
      ...shelves.map((sh, i) => {
        const walkway = shelves.length > 1 && i === shelves.length - 1;
        if (glass) {
          return div().id(`garden-shelf-${i}`).absolute().left(sh.from).top(floor - sh.h)
            .w(sh.to - sh.from).h(walkway ? 8 : 6).rounded(walkway ? 4 : 3).overflow_hidden()
            .bg(walkway ? "#221e387a" : "#1c192b66")
            .border(1).border_color(walkway ? "#cbbaff5c" : "#ffffff36")
            .child(div().absolute().left(1).right(1).top(1).bottom(1).rounded(walkway ? 3 : 2)
              .bg(walkway ? "#cbbaff18" : "#a8e6ff12"))
            .child(div().absolute().left(walkway ? 4 : 3).right(walkway ? 4 : 3).top(0).h(1)
              .bg(walkway ? "#ffffff88" : "#ffffff66"));
        }
        return div().id(`garden-shelf-${i}`).absolute().left(sh.from).top(floor - sh.h)
          .w(sh.to - sh.from).h(walkway ? 7 : 5).rounded(2).bg(walkway ? "#293b55" : "#24423f")
          .border_t(2).border_color(walkway ? "#83b8df" : "#58978a");
      }),
    ];
  }

  // Luminous neon or tinted glass pipe renderer: vertical (normal/hanging) or horizontal ("l"/"r" wall portal).
  /** @param {string} id @param {P.Port} port @param {*} options */
  drawPipe(id, { x, h: lift, base, hanging, horizontal, len }, { palette, portal = false, active = false, incoming = false, tip = "", onClick, glass = false }) {
    const floor = M.floorHeight(this.s), w = P.PIPE_W;
    const c = palette ?? (glass ? GLASS_PIPES[0] : NEON_PIPES[0]);
    const lit = active || incoming;
    const glow = glass ? (c.glow ?? c.border) : c.border;
    if (horizontal) {
      const pipeLen = len ?? P.H_PIPE_LEN;
      const onRight = horizontal === "r";
      const halo = div().absolute().top(-2).bottom(-2).left(onRight ? -2 : pipeLen - 10).w(12).rounded(glass ? 6 : 4)
        .bg(glow).opacity(glass ? (lit ? 0.36 : 0.12) : (lit ? 0.55 : 0.28));
      const body = div().absolute().top(3).bottom(3).left(onRight ? 8 : 0).right(onRight ? 0 : 8)
        .when(glass, (el) => el.rounded(2).overflow_hidden())
        .bg(c.body).border(1).border_color(c.border)
        .when(glass, (el) => el
          .child(div().absolute().left(0).right(0).top(1).h(1).bg("#ffffff66"))
          .child(div().absolute().left(0).right(0).top(3).h(4).bg(c.hi).opacity(0.45))
          .child(div().absolute().left(0).right(0).bottom(1).h(1).bg(c.hi).opacity(0.25)))
        .when(!glass, (el) => el
          .child(div().absolute().left(0).right(0).top(3).h(4).bg(c.hi).opacity(0.9))
          .child(div().absolute().left(0).right(0).top(4).h(2).bg("#ffffff").opacity(0.55)));
      const lip = div().absolute().top(0).bottom(0).left(onRight ? 0 : pipeLen - 9).w(9).rounded(glass ? 4 : 3)
        .bg(lit ? c.lipActive : c.lip).border(glass ? 1 : 2).border_color(lit ? (glass ? "#ffffffd9" : "#ffffff") : c.border)
        .when(glass, (el) => el
          .child(div().absolute().left(1).right(1).top(2).h(3).rounded(1).bg("#ffffff75"))
          .child(div().absolute().left(1).right(1).top(5).h(3).bg(c.hi).opacity(0.45)))
        .when(!glass, (el) => el.child(div().absolute().left(1).right(1).top(4).h(4).bg(c.hi).opacity(0.95)))
        .when(portal, (el) => el.child(div().absolute().left(2).top(9).w(3).h(8).rounded(1)
          .bg(lit ? "#ffffff" : (glass ? "#fff2b2cc" : "#ffe066"))));
      const flare = lit ? div().absolute().top(2).bottom(2).left(onRight ? -4 : pipeLen - 1).w(5).rounded(2)
        .bg(glow).opacity(glass ? 0.65 : 0.85) : null;
      return div().id(id).absolute().left(onRight ? x : 0).top(floor - lift).w(pipeLen).h(lift).cursor_pointer()
        .when(Boolean(tip), (el) => el.tooltip(tip))
        .on_mouse_down("left", (_e, cx) => {
          cx.stop_propagation();
          if (!this.press) onClick(cx);
        }).child(halo).child(body).child(lip).when(Boolean(flare), (el) => el.child(flare));
    }
    const height = Math.abs(lift - base);
    const halo = div().absolute().left(-2).right(-2).top(hanging ? height - 11 : -2).h(13).rounded(glass ? 6 : 4)
      .bg(glow).opacity(glass ? (lit ? 0.36 : 0.12) : (lit ? 0.5 : 0.25));
    const body = div().absolute().left(3).right(3).top(hanging ? 0 : 8).h(Math.max(4, height - 8))
      .when(glass, (el) => el.rounded(2).overflow_hidden())
      .bg(c.body).border(1).border_color(c.border)
      .when(glass, (el) => el
        .child(div().absolute().left(2).top(0).bottom(0).w(2).bg("#ffffff52"))
        .child(div().absolute().left(4).top(0).bottom(0).w(3).bg(c.hi).opacity(0.32))
        .child(div().absolute().right(1).top(0).bottom(0).w(1).bg(c.hi).opacity(0.22)))
      .when(!glass, (el) => el
        .child(div().absolute().left(3).top(0).bottom(0).w(4).bg(c.hi).opacity(0.9))
        .child(div().absolute().left(4).top(0).bottom(0).w(2).bg("#ffffff").opacity(0.55)));
    const lip = div().absolute().left(0).right(0).top(hanging ? height - 9 : 0).h(9).rounded(glass ? 4 : 3)
      .bg(lit ? c.lipActive : c.lip).border(glass ? 1 : 2).border_color(lit ? (glass ? "#ffffffd9" : "#ffffff") : c.border)
      .when(glass, (el) => el
        .child(div().absolute().left(2).right(2).top(1).h(1).bg("#ffffff80"))
        .child(div().absolute().left(4).top(1).bottom(1).w(3).bg(c.hi).opacity(0.55)))
      .when(!glass, (el) => el.child(div().absolute().left(4).top(1).bottom(1).w(4).bg(c.hi).opacity(0.95)));
    const flare = lit ? div().absolute().left(1).right(1).top(hanging ? height - 1 : -4).h(4).rounded(2)
      .bg(glow).opacity(glass ? 0.65 : 0.85) : null;
    // A hanging pipe is mounted on a thin rail at the ceiling, lit like the floor's.
    const rail = hanging ? div().absolute().left(-(x - w / 2)).right(-(this.s.width - x - w / 2)).top(0).h(glass ? 1 : 2)
      .bg(glass ? "#ffffff42" : "#00f5ff")
      .child(div().absolute().left(0).right(0).top(glass ? 1 : 2).h(4).bg(glass ? "#8ff7ff1c" : "#00f5ff").opacity(glass ? 1 : 0.22)) : null;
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
    const glass = glassOn();
    const palettes = glass ? GLASS_PIPES : NEON_PIPES;
    return div().id("mascot-warp-pipes").absolute().left(0).top(0).w(width).h(floor)
      .children(ports.map((port, i) => {
        const isPortal = i === P.SIDEBAR_PORTAL_PORT && hasPeer;
        const tip = isPortal
          ? (this.s.list.length > 0 ? "Send mascot to terminal →" : "Call mascot from terminal")
          : (this.s.list.length === 0 && hasPeer ? "Call mascot from terminal" : "Warp through pipe");
        return this.drawPipe(`mascot-warp-pipe-${i}`, port, {
          palette: palettes[i % 5],
          glass,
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

  warmArt() {
    if (!this.warm || !this.s.list.length || !this.shown() || !fxOn()) return null;
    const images = this.s.list.flatMap(({ kind, face, clip: active }) =>
      (M.isPlain(kind) ? ["walk"] : WARM_CLIPS).filter((clip) => clip !== active).map((clip) => image(src(kind, clip, face)).w(1).h(1)));
    return div().absolute().left(0).top(0).w(1).h(1).overflow_hidden().opacity(0).children(images);
  }

  render(cx) {
    if (this.launcher || this.spacer) return div();
    if (this.spot && this.spot !== "pane" && !fxOn()) return div();
    this.sync(cx);
    if (this.look && !this.lookValid()) this.clearLook();
    if (this.friends && (!fxOn() || !this.shown() || (this.quiet() && this.friends.kind !== "stack")
        || !Friends.valid(this.friends, this.s))) this.friends = null;
    if (this.blanket) {
      const { m, serial } = this.blanket;
      if (!fxOn() || !m.asleep || m.serial !== serial || m.warp || !this.s.list.includes(m)) this.blanket = null;
    }
    const preload = this.warmArt(), now = Date.now();
    // Low to high, so a rider draws over the one it stands on, and what's in hand over all.
    const inHand = (m) => (M.baseOf(this.s, m).held ? 1 : 0);
    const order = [...this.s.list].sort((a, b) => inHand(a) - inHand(b) || a.lift - b.lift);
    return div().id("mascots").size_full().relative().overflow_hidden()
      .on_size_change((size, cx) => {
        if (M.resize(this.s, size.width / zoom(), size.height / zoom(), Date.now())) { this.schedule(cx); cx.notify(); }
      })
      .on_mouse_move((e, cx) => this.watchPointer(e, cx))
      .on_hover((inside, cx) => {
        if (!inside && this.look) { this.clearLook(); cx.notify(); }
      })
      .on_window_mouse_move((e, cx) => this.move(e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.release(cx))
      // In its own window, a press beside them doesn't drag the window off its spot.
      .when(Boolean(this.spot), (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation()))
      .when(Boolean(this.s.garden), (el) => el.children(this.garden()))
      .when(this.s.warpPipes, (el) => el.child(this.warpPipes()))
      .when(Boolean(preload), (el) => el.child(preload))
      .children(this.signatureBadge(now))
      .children(order.flatMap((m) => m.hop === "wall" ? [] : this.mascot(m, now)));
  }
}
