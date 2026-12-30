// Office spaces: the lobby's room directory. Each space is a room: a door in the
// space's colour (the same colour as its rug in the office below) with its room
// number, a lamp over it (off, breathing while someone works, blinking while
// someone waits for you) and its window lit while anyone is in. Worktrees under
// their checkout, grouped by machine when more than one is known. After a space's
// name, the repo its first terminal is in now, only where unusual: branch,
// ahead/behind; under it git status badges and the faces of the staff inside
// (as the office draws them: it shares who wears which role as "office.faces").
// Hovering a room lights its rug in the office and back ("office.hover"); a click
// on the faces opens the Office panel. Click to switch, right-click for its menu,
// drag to reorder; hovering shows + (a tab), rename and close. A space Herdr
// closes (its last tab went) stays as a closed room, its door shut and its lamp
// off: a click opens it again in the same folder, × forgets it. Every "+" opens
// the office-space-new dialog, which starts where you are, not in home. A machine
// that answers as a different core is rebuilt in place ("Connect"); dragging a
// room into place is retried until every machine has echoed the move.

import { View, div, image, svg } from "gpui-kit";
import { plainControls, panelGlass, dialogFrame } from "./glass.js";
import { v_flex, h_flex } from "gpui-base";
import * as host from "herdr";
import { spaces, machines, panes, agents, terminals, appHome, run, openOverlay, exec, hc, home, theme, shared, setShared, watchFolder, window, layout } from "herdr";
import { groupFolds, groupOf, loadGroups, regroup, saveGroups } from "./groups.js";
import { closableDoneTabs, orderPinnedClusters, roomDirectory, roomLeftovers } from "./directory.js";
import { neonSign, signSize } from "./neon.js";
import { LOBBY_MOD, lobbyPlan, lobbyTabs } from "./lobby.js";
import { branchesBySpace, roomCount } from "./worktrees.js";

// The group dialog: a group id to edit, "@new" to make one.
const openGroupDialog = (group) => openOverlay({ mod: "office-space-new", kind: "popup", ...dialogFrame(), width: 420, height: 430, props: { group } });

// A theme colour with a two-digit alpha (theme colours are #rrggbb).
const alpha = (c, a) => (typeof c === "string" && /^#[0-9a-fA-F]{6}/.test(c) ? `${c.slice(0, 7)}${a}` : c);
// A #rrggbb colour darkened by `k` (0..1); anything else stays.
const darken = (c, k) => (typeof c === "string" && /^#[0-9a-fA-F]{6}/.test(c)
  ? `#${[1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, "0")).join("")}`
  : c);

// The office's roles: only these name a portrait, whatever "office.faces" holds.
const ROLES = new Set(["analyst", "designer", "developer", "intern", "manager", "support", "tester", "writer"]);
const portrait = (job) => (ROLES.has(job) ? `mods/office-agents/art/${job}.png` : null);

// The most urgent status among some agents: waiting beats working.
const urgent = (list) => (list.some((a) => a.status === "blocked") ? "blocked" : list.some((a) => a.status === "working") ? "working" : null);

// The space under the pointer, here or in the office: set only when it changes
// (every mod redraws on a shared value, and a redraw reports hover again).
function hoverSpace(id, on) {
  const now = shared("office.hover") ?? null;
  const next = on ? id : now === id ? null : now;
  if (next !== now) setShared("office.hover", next);
}

// A room's door in the space's colour, its number in neon across the top of
// it (as on its rug in the office): lit while anyone is in, off when it is
// empty. A lamp above (off; breathing while someone works; blinking while
// someone waits) and a knob.
function door(id, number, color, status, occupied, t) {
  const box = (top, left, w, h, bg, r = 0) => div().absolute().top(top).left(left).w(w).h(h).bg(bg).rounded(r);
  const lamp = { working: t.working, blocked: t.blocked }[status] ?? "#3a4250";
  const unit = number.length > 2 ? 1.5 : 2;
  const still = shared("office.fxOff") === true;
  return div().relative().w(30).h(34).flex_none()
    .when(status === "working", (el) => el.child(box(0, 7, 16, 6, alpha(t.working, "50"), 3).id(`${id}-halo`)))
    .child(box(0, 10, 10, 3, lamp, 1.5).id(`${id}-lamp`)
      .when(status === "blocked" && !still, (el) => el.loop("opacity", { from: 0.2, to: 1, period: 600, easing: "linear" })))
    .child(box(4, 0, 30, 30, "#0e1124").rounded_t(5).rounded_b(2))
    .child(box(5, 2, 26, 29, darken(color, 0.53)).rounded_t(4).rounded_b(1))
    .child(box(8, 3, 2, 23, color, 1))
    .child(div().absolute().top(8).left(Math.round(15 - signSize(number, unit).w / 2)).child(neonSign(`${id}-no`, number, color, unit, { lit: occupied, still })))
    .child(box(25, 7, 14, 7, darken(color, 0.73), 1))
    .child(box(26, 8, 12, 1, darken(color, 0.26)))
    .child(box(25, 23, 5, 5, "#0e1124", 1))
    .child(box(26, 24, 3, 3, "#e8ba62", 1.5));
}

const note = (color, text) => div().flex_none().h(15).px(5).flex().items_center().rounded(4)
  .bg(alpha(color, "1f")).text_size(10.5).font_semibold().text_color(color).child(text);

// A row where someone works is tinted in the working colour; one where someone
// waits blinks red. Only the blink moves: a loop repaints the whole window
// every frame. No frame: the door's lamp says it too.
function activity(id, status, t) {
  const fill = () => div().absolute().top(0).left(0).right(0).bottom(0).rounded(6);
  if (status === "working") {
    return { under: [fill().id(`${id}-glow`).bg(alpha(t.working, "2e"))], over: [] };
  }
  if (status === "blocked") {
    const blink = fill().id(`${id}-blink`).bg(alpha(t.blocked, "40"));
    return { under: [shared("office.fxOff") === true ? blink : blink.loop("opacity", { from: 0.3, to: 1, period: 600, easing: "linear" })], over: [] };
  }
  return { under: [], over: [] };
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// Where a space is now: its first terminal's live folder, else where it was made.
// `ps`: panes(), read once by the caller (each read copies every pane).
function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}
// Every folder a space has a terminal in: its tabs are often different projects.
function keysOf(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  const dirs = new Set(ps.filter((p) => tabs.has(p.tab) && p.cwd).map((p) => p.cwd));
  if (!dirs.size && s.folder) dirs.add(s.folder);
  return [...dirs].map((d) => JSON.stringify([s.machine ?? null, d]));
}
// Attach agents in host order, including the first three shown on a folded group.
function seatStaff(directory, staff) {
  const bySpace = new Map();
  for (const parts of directory.values()) {
    for (const part of parts) {
      if (part.band) part.staff = [];
      for (const row of part.rows) {
        row.staff = [];
        bySpace.set(row.w.id, { row, group: part.staff });
      }
    }
  }
  for (const agent of staff) {
    const seat = bySpace.get(agent.space);
    if (!seat) continue;
    seat.row.staff.push(agent);
    seat.group?.push(agent);
  }
}

const SPACE_COLORS = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
const rowHeight = ({ tree }) => (tree ? 28 : 44);
// The rail: the sidebar dragged narrow shows one cell per row, not a full row
// (wide enough for a door with room for its neon edge).
const RAIL_CELL = 36;
const railCell = (el) => h_flex().flex_none().justify_center().child(el);
const where = (s, ps) => JSON.stringify([s.machine ?? null, place(s, ps)]);
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
// Changes made outside Herdr (an editor's save, a commit in another app): looked
// for this often, in repos the list shows, while the window is in front.
const FALLBACK = 60000;
// Closed rooms remembered, newest first; shared as "office.rooms" for the dialog.
const ROOMS = 12;
const roomKey = (r) => JSON.stringify([r.machine ?? null, r.folder]);
const PINNED_KEY = "office.pinnedSpaces";

function loadPinned() {
  try {
    const raw = JSON.parse(localStorage.getItem(PINNED_KEY) ?? "[]");
    return new Set(Array.isArray(raw) ? raw.filter((k) => typeof k === "string") : []);
  } catch {
    return new Set();
  }
}

// The new-space dialog, on that machine (null: this computer).
function newSpace(machine) {
  const rooms = (shared("office.rooms") ?? []).filter((r) => (r.machine ?? null) === (machine ?? null)).length;
  openOverlay({ mod: "office-space-new", kind: "dialog", ...dialogFrame(), width: 480, height: 300 + Math.min(rooms + 3, 6) * 30, props: { machine: machine ?? null } });
}

// What a stored color name looks like on an avatar (the same in every mod
// that draws space avatars): one strong color per hue, light and dark alike.

// A space speaks up only when something in it needs you.
export function glyph(status) {
  return status === "blocked" || status === "done" ? "●" : "·";
}

export function tone(t, status) {
  return t[status] ?? t.unknown;
}

export default class Spaces extends View {
  init(_props, cx) {
    this.colors = {};
    this.git = {}; // where() -> { name, branch, ahead, behind, repo, linked }, null: not a repo
    this.checked = {}; // where() -> when it was last looked at
    this.unsure = new Set(); // where()s git couldn't answer for (a machine away)
    this.pending = new Set(); // where()s to look at next
    this.busy = {}; // pane -> an agent working or a program in front of its shell
    this.ready = {}; // machine -> its layout was readable at the last look
    this.at = {}; // space -> its where() at the last look
    this.watching = new Set(); // local repos' git folders
    // Spaces made while this runs wait (at most a moment) for their git, so a
    // worktree appears under its repo instead of jumping there.
    this.shown = new Set(spaces().map((s) => s.id));
    this.born = {};
    this.pressed = null;
    this.over = null;
    this.machines = [];
    this.folded = new Set(JSON.parse(localStorage.getItem("machines.folded") ?? "[]"));
    this.groupFolds = groupFolds("spaces");
    // A machine whose core was replaced (a rebuilt server, a new container) is
    // removed and added again under the same name; this is that work in flight.
    this.reconnecting = JSON.parse(localStorage.getItem("machines.reconnecting") ?? "{}");
    for (const state of Object.values(this.reconnecting)) state.busy = false;
    this.copiedLogin = null; // the login command last copied, so the button says so
    this.ordering = null; // a batch of space.move writes waiting for its echo
    // Rooms: the open ones as last seen (id -> { name, named, folder, machine, color }),
    // and the closed ones, newest first.
    this.known = JSON.parse(localStorage.getItem("rooms.known") ?? "{}");
    this.closed = JSON.parse(localStorage.getItem("rooms.closed") ?? "[]");
    this.closedOpen = localStorage.getItem("rooms.folded") === "0";
    this.pinned = loadPinned();
    // Groups you made (shared with the Office panel), started from what was kept.
    if (!Array.isArray(shared("office.groups"))) {
      setShared("office.groups", loadGroups(null));
    }
    this.reopening = null; // { machine, folder, color, before, until }: its colour comes back
    this.hovering = null;
    // Lobbies (lobby.js): each step's key -> until when it waits for its echo,
    // and how often a room's lobby was asked for.
    this.lobbyWait = new Map();
    this.lobbyTries = new Map();
    setShared("office.rooms", this.closed);
    if (typeof host === "object" && host?.checking?.()) return;
    // One host snapshot feeds room history and Git detection; paused while hidden.
    cx.timer.every(5000, (cx) => {
      if (window()?.visible === false) return;
      const sp = spaces(), ps = panes();
      this.remember(cx, sp, ps);
      this.checkNew(cx, sp, ps);
    });
    this.refreshMachines(cx);
    cx.timer.every(60000, (cx) => {
      if (machines().some((m) => m.name) || this.machines.length) this.refreshMachines(cx);
    });
  }

  // Notes where each open room is; one gone from a machine that answers was closed.
  remember(cx, sp = spaces(), ps = panes()) {
    const ready = new Set(machines().filter((m) => m.layout === "ready").map((m) => m.name ?? null));
    const colors = shared("space.colors") ?? {};
    const groups = this.groups();
    this.keepLobbies(sp, ps, ready);
    const known = {};
    for (const s of sp) {
      const folder = place(s, ps);
      known[s.id] = { name: s.name, named: s.named, folder, machine: s.machine ?? null, color: colors[s.id] ?? this.known[s.id]?.color ?? null, group: groupOf(groups, s.id) };
    }
    let closed = this.closed;
    const gone = [], vanished = [];
    for (const [id, r] of Object.entries(this.known)) {
      if (known[id]) continue;
      // A machine away or still loading hides its spaces: they aren't closed.
      if (!ready.has(r.machine ?? null)) { known[id] = r; continue; }
      vanished.push({ id, ...r });
      if (!r.folder || (!r.machine && r.folder === this.homeDir())) continue;
      // Its id leaves its group; the closed room remembers the group (r.group).
      gone.push(id);
      closed = [{ ...r, at: Date.now() }, ...closed.filter((c) => roomKey(c) !== roomKey(r))];
    }
    // A room open again isn't closed any more, and goes back in its group under
    // its new id, however it was opened (here, the dialog, a restart).
    const open = new Map(sp.map((s) => [roomKey(known[s.id]), s.id]));
    const back = closed.filter((c) => c.group && open.has(roomKey(c))).map((c) => [open.get(roomKey(c)), c.group]);
    const regrouped = regroup(groups, gone, back);
    if (regrouped) {
      saveGroups(regrouped, setShared);
      for (const [id, gid] of back) if (groupOf(regrouped, id) === gid) known[id].group = gid;
    }
    const live = new Set(Object.values(known).map(roomKey));
    closed = closed.filter((c) => !live.has(roomKey(c))).slice(0, ROOMS);
    const k = JSON.stringify(known), c = JSON.stringify(closed);
    if (k !== JSON.stringify(this.known)) localStorage.setItem("rooms.known", k);
    this.known = known;
    if (c !== JSON.stringify(this.closed)) {
      this.closed = closed;
      localStorage.setItem("rooms.closed", c);
      setShared("office.rooms", closed);
      cx.notify();
    }
    if (vanished.length) this.reapClosed(vanished, cx);
  }

  // A closed room leaves nothing behind: marked terminals still live (parked
  // or outliving children) end, and any Swarm bound to the room is archived
  // with its workers stopped. Its worktrees stay.
  reapClosed(rooms, cx) {
    for (const room of rooms) {
      const killed = new Set();
      const kill = (swarmIds = []) => {
        for (const terminal of roomLeftovers({ id: room.id, machine: room.machine }, terminals() ?? [], swarmIds)) {
          if (killed.has(terminal)) continue;
          killed.add(terminal);
          try { run("terminal.kill", { terminal }); } catch {}
        }
      };
      kill();
      if (!cx?.spawn) continue;
      cx.spawn(async (cx) => {
        const script = `${appHome()}/mods/office-swarm/swarm.py`;
        const ask = async (args) => {
          const r = await exec("python3", [script, ...args], { timeout: 25000 }).catch(() => null);
          if (!r || r.code !== 0) return null;
          try { return JSON.parse(r.stdout); } catch { return null; }
        };
        const snap = await ask(["snapshot", "--space", room.id, "--no-dispatch"]);
        if (!snap?.ok) return;
        const local = room.machine && room.id.startsWith(`${room.machine}/`) ? room.id.slice(room.machine.length + 1) : room.id;
        const ids = (snap.data?.swarms ?? [])
          .filter((s) => s?.swarm_id && (s.space_id === room.id || s.space_id === local))
          .map((s) => s.swarm_id);
        for (const swarmId of ids) {
          await ask(["close", "--swarm", swarmId, "--archive", "--kill-workers"]);
        }
        if (ids.length) kill(ids);
      });
    }
  }

  // Every room keeps a lobby (lobby.js), so closing its last tab leaves it
  // open: one made where missing (three tries a room, so a machine that can't
  // hold one is left alone), a second one closed, put away while the room has
  // other tabs, left for the nearest tab when the shown room shows it beside
  // them. Only on machines whose layout answers; each step waits a moment for
  // its echo before it is tried again.
  keepLobbies(sp, ps, ready) {
    const now = Date.now();
    const once = (key, ms, act) => {
      if ((this.lobbyWait.get(key) ?? 0) > now) return false;
      this.lobbyWait.set(key, now + ms);
      try { act(); } catch {}
      return true;
    };
    const plan = lobbyPlan(sp.filter((s) => ready.has(s.machine ?? null)), lobbyTabs(ps));
    for (const id of plan.add) {
      const tries = this.lobbyTries.get(id) ?? 0;
      if (tries < 3 && once(`add:${id}`, 5000, () => run("tab.new", { space: id, mod: LOBBY_MOD, props: { space: id }, focus: false }))) {
        this.lobbyTries.set(id, tries + 1);
      }
    }
    for (const id of plan.close) once(`close:${id}`, 3000, () => run("tab.close", { id, confirmed: true }));
    for (const id of plan.settle) once(`settle:${id}`, 3000, () => run("tab.settle", { id }));
    for (const { space, to } of plan.leave) once(`leave:${space}`, 1500, () => run("tab.select", { id: to }));
  }

  homeDir() {
    try { return home(); } catch { return null; }
  }

  // A closed room opened again: same folder, its name if it had one, its colour.
  reopen(r) {
    this.reopening = { machine: r.machine ?? null, folder: r.folder, color: r.color, before: new Set(spaces().map((s) => s.id)), until: Date.now() + 15000 };
    run("space.new", { machine: r.machine ?? "", folder: r.folder, ...(r.named && r.name ? { name: r.name } : {}) });
  }

  forget(r, cx) {
    this.closed = this.closed.filter((c) => roomKey(c) !== roomKey(r));
    localStorage.setItem("rooms.closed", JSON.stringify(this.closed));
    setShared("office.rooms", this.closed);
    cx.notify();
  }

  forgetAll(machine, cx) {
    this.closed = this.closed.filter((c) => (c.machine ?? null) !== (machine ?? null));
    localStorage.setItem("rooms.closed", JSON.stringify(this.closed));
    setShared("office.rooms", this.closed);
    cx.notify();
  }

  checkNew(cx, sp, ps) {
    const now = Date.now();
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    const due = this.due(now, sp, ps);
    if (due.size) this.refreshGit(due, cx);
    if (sp.some((s) => !this.shown.has(s.id)) || this.orderingDue(now)) cx.notify();
  }

  // Places whose git could have changed: new ones (a new space, a cd), where a
  // command or an agent's turn just ended (a checkout, a commit, edits), those on
  // a machine that is back, and repos in view whose fallback is due.
  due(now, sp, ps) {
    // Moved there: what it knew of that place may be old.
    const at = {};
    for (const s of sp) at[s.id] = where(s, ps);
    const keys = new Set(Object.values(at).filter((k) => JSON.parse(k)[1]));
    for (const s of sp) for (const k of keysOf(s, ps)) keys.add(k);
    const due = new Set([...keys].filter((k) => !(k in this.git)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const spaceOf = {};
    for (const s of sp) for (const t of s.tabs ?? []) spaceOf[t.id] = s;
    const busy = {};
    for (const p of ps) {
      if (!p.terminal || !spaceOf[p.tab]) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) {
        this.sameRepo(at[spaceOf[p.tab].id], keys).forEach((k) => due.add(k));
        if (p.cwd) this.sameRepo(JSON.stringify([spaceOf[p.tab].machine ?? null, p.cwd]), keys).forEach((k) => due.add(k));
      }
    }
    this.busy = busy;
    for (const m of machines()) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) for (const k of keys) if (JSON.parse(k)[0] === m.name) due.add(k);
      this.ready[m.name] = ready;
    }
    if (window().active) {
      for (const k of keys) {
        const asks = this.git[k] || this.unsure.has(k);
        if (asks && !this.folded.has(JSON.parse(k)[0]) && now - (this.checked[k] ?? 0) > FALLBACK) due.add(k);
      }
    }
    return due;
  }

  // `key` and the other places in its repo (a commit there moves their ahead/behind).
  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  }

  refreshMachines(cx) {
    cx.spawn(async cx => {
      try {
        const r = await hc(["machine", "ls", "--json"]);
        if (r.code !== 0) return;
        const next = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary);
        if (JSON.stringify(next) === JSON.stringify(this.machines)) return;
        this.machines = next;
        cx.notify();
      } catch {}
    });
  }

  // Herdr's own words for it: the core there is not the one this machine knew.
  rebuilt(machine) {
    return machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");
  }

  // Connect to the core that answers there now: forget the machine, add it again
  // from what was known of it (same name, so its spaces keep their places).
  reconnect(machine, cx) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = this.reconnecting[name] ??= { machine, removed: false };
    state.busy = true;
    state.error = null;
    localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
    cx.notify();
    cx.spawn(async cx => {
      try {
        const ask = async args => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try { error = JSON.parse(r.stdout || r.stderr).error?.message; } catch {}
            throw new Error(error || r.stderr || r.stdout || "Couldn't connect.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        this.folded.delete(name);
        localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
        delete this.reconnecting[name];
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
      this.refreshMachines(cx);
      cx.notify();
    });
  }

  // One look at a time, each place once however often it was asked for meanwhile.
  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        for (const key of keys) await this.check(key, cx);
      }
      const used = new Set(Object.values(this.git).filter(Boolean).map((g) => JSON.parse(g.repo)).filter(([on]) => !on).map(([, repo]) => repo));
      for (const repo of this.watching) if (!used.has(repo)) this.watching.delete(repo);
      this.refreshing = false;
      cx.notify();
    });
  }

  // One place's git: branch, ahead/behind, its repo.
  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    try {
      // No optional locks: a status that touched the index would wake the watch again.
      // Writes nothing under .git (index lock, fsmonitor cookie): watch() would wake on it.
      const r = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "safe.bareRepository=explicit", "status", "--porcelain=v2", "--branch"], { cwd, on });
      if (r.code !== 0) {
        // Only git's own "no" is remembered as no repo; anything else is asked again.
        if (!/not a git repository/i.test(r.stderr)) this.unsure.add(key);
        this.git[key] = null;
        return;
      }
      // The repo's own .git folder names it; a worktree's top differs from it.
      const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on });
      const common = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on });
      const repo = common.stdout.trim();
      const name = repo.endsWith("/.git") ? base(repo.slice(0, -5)) : base(repo).replace(/\.git$/, "");
      const info = { name, branch: null, ahead: 0, behind: 0, dirty: 0, upstream: false, top: top.stdout.trim(), repo: JSON.stringify([on, repo]), linked: repo !== `${top.stdout.trim()}/.git` };
      for (const line of r.stdout.split("\n")) {
        if (line && !line.startsWith("# ")) info.dirty++;
        else if (line.startsWith("# branch.upstream ")) info.upstream = true;
        else if (line.startsWith("# branch.head ")) info.branch = line.slice(14);
        else if (line.startsWith("# branch.ab ")) {
          const [a, b] = line.slice(12).split(" ");
          info.ahead = Math.abs(parseInt(a, 10)) || 0;
          info.behind = Math.abs(parseInt(b, 10)) || 0;
        }
      }
      this.git[key] = info;
      if (!on) this.watch(repo, cx);
    } catch {
      // Couldn't ask (the machine is away): keep what it showed, look again later.
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    this.watching.add(repo);
    cx.spawn(async (cx) => {
      try {
        while (this.watching.has(repo)) {
          const changed = await watchFolder(repo);
          if (Array.isArray(changed) && changed.length === 0) break;
          const mine = JSON.stringify([null, repo]);
          if (this.watching.has(repo)) this.refreshGit(Object.keys(this.git).filter((k) => this.git[k]?.repo === mine), cx);
        }
      } catch { /* watch ended */ }
      this.watching.delete(repo);
    });
  }

  menu(w) {
    // A popup is as tall as its items; height is only the most.
    openOverlay({ mod: "office-menu", kind: "popup", frame: "none", width: 230, height: 260, props: { tab: "space", target: { id: w.id }, frameless: true } });
  }

  pinKey(w, folder) {
    return roomKey({ machine: w.machine ?? null, folder: folder ?? w.folder });
  }

  isPinned(w, folder) {
    return this.pinned.has(this.pinKey(w, folder));
  }

  togglePin(w, folder, cx) {
    const key = this.pinKey(w, folder);
    if (this.pinned.has(key)) this.pinned.delete(key);
    else this.pinned.add(key);
    localStorage.setItem(PINNED_KEY, JSON.stringify([...this.pinned]));
    cx?.notify();
  }

  closeDoneTabs(w, cx) {
    const ps = panes();
    const current = spaces().find((s) => s.id === w.id) ?? w;
    const closable = closableDoneTabs(current, ps, agents(), lobbyTabs(ps));
    for (const tab of closable) run("tab.close", { id: tab.id });
    if (closable.length) cx?.notify();
  }

  // A move is written to every machine that holds a space: its echo has to land
  // before the next write of the same list, or they fight.
  orderingDue(now) {
    return this.ordering && now - this.ordering.at >= 1000
      && this.ordering.machines.every(name => machines().some(m => m.name === name && m.layout === "ready"));
  }

  // Spaces in order, pinned spaces first, each worktree space moved under its main checkout's.
  ordered(sp, ps = panes()) {
    const branches = branchesBySpace(sp, ps);
    // Keep pane order: the first live cwd is the folder for the tooltip and menu.
    const byTab = new Map(), folders = new Map();
    for (const w of sp) {
      const dirs = new Set();
      folders.set(w.id, dirs);
      for (const tab of w.tabs ?? []) byTab.set(tab.id, dirs);
    }
    for (const p of ps) if (p.cwd) byTab.get(p.tab)?.add(p.cwd);
    const now = Date.now(), list = [];
    for (const [i, w] of sp.entries()) {
      const dirs = folders.get(w.id);
      if (!dirs.size && w.folder) dirs.add(w.folder);
      const folder = dirs.values().next().value ?? w.folder;
      const key = JSON.stringify([w.machine ?? null, folder]);
      if (!this.shown.has(w.id)) {
        if (!(key in this.git) && now - (this.born[w.id] ??= now) <= 1500) continue;
        this.shown.add(w.id);
      }
      list.push({ w, i, folder, pinned: this.isPinned(w, folder), g: this.git[key] ?? null, sum: this.sum(w, dirs), branches: branches.get(w.id) });
    }
    // Keep the first main space as parent, even when its worktrees appear earlier.
    const mains = new Map();
    for (const r of list) {
      if (r.g && !r.g.linked && !mains.has(r.g.repo)) mains.set(r.g.repo, r);
    }
    const children = new Map();
    for (const r of list) {
      if (!r.g?.linked) continue;
      const parent = mains.get(r.g.repo);
      if (!parent) continue;
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(r);
    }
    const clusters = [];
    for (const r of list) {
      if (r.g?.linked && mains.has(r.g.repo)) continue;
      clusters.push({ root: r, kids: children.get(r) ?? [] });
    }
    const out = [];
    const trees = {}; // a worktree's space -> the space it is listed under
    for (const { root, kids } of orderPinnedClusters(clusters)) {
      out.push({ ...root, tree: null });
      kids.forEach((k, n) => {
        trees[k.w.id] = root.w.id;
        out.push({ ...k, tree: n === kids.length - 1 ? "└─" : "├─" });
      });
    }
    // The office puts their rugs under that room's too (worktrees.js).
    const shareTrees = JSON.stringify(trees);
    if (shareTrees !== this.treesShared) {
      this.treesShared = shareTrees;
      setShared("space.trees", trees);
    }
    return out;
  }

  syncOrder(sp, target) {
    // A newly opened room can still be waiting for git. Never move a partial list.
    if (sp.length !== target.length) return;
    if (sp.every((w, i) => w.id === target[i].id)) {
      this.ordering = null;
      return;
    }
    // Simulate the batch so later indexes include earlier moves. An attempted
    // write can lose a sync conflict: allow the echo to settle before retrying.
    const order = sp.map(w => w.id);
    const key = JSON.stringify([order, target.map(w => w.id), machines()]);
    if (this.ordering?.key !== key || this.orderingDue(Date.now())) {
      const moved = new Set();
      this.ordering = { key, at: Date.now(), machines: [] };
      for (let i = 0; i < target.length; i++) {
        const from = order.indexOf(target[i].id, i);
        if (from === i) continue;
        run("space.move", { id: target[i].id, index: i + 1 });
        moved.add(target[i].machine ?? null);
        order.splice(i, 0, order.splice(from, 1)[0]);
      }
      this.ordering.machines = [...moved];
    }
  }

  // The groups you made, as kept.
  groups() {
    return loadGroups(shared("office.groups"));
  }

  // The rows, under a header per machine once one isn't this computer.
  grouped(t, collapsed, sp) {
    const ps = panes();
    const staff = agents();
    const lobbies = lobbyTabs(ps);
    const rows = this.ordered(sp, ps);
    for (const row of rows) row.doneCount = closableDoneTabs(row.w, ps, staff, lobbies).length;
    const groups = this.groupFolds.apply(this.groups());
    const draw = (r) => (collapsed ? this.compact(r, t) : this.row(r, t));
    const remote = [...new Set([...rows.map(r => r.w.machine).filter(Boolean), ...this.machines.map(m => m.name), ...Object.keys(this.reconnecting)])].sort();
    const machineNames = [null, ...remote];
    const { directory, numbers, order } = roomDirectory(rows, groups, machineNames);
    seatStaff(directory, staff);
    this.numbers = numbers;
    const snapshot = JSON.stringify(numbers);
    if (snapshot !== this.numbersShared) {
      this.numbersShared = snapshot;
      setShared("space.numbers", numbers);
    }
    this.syncOrder(sp, order);
    const divider = (boundary) => {
      const gap = collapsed ? 2 : boundary ? 6 : 2;
      return div().flex_none().h(1).ml(collapsed ? 10 : boundary ? 6 : 56).mr(collapsed ? 10 : 6)
        .mt(gap).mb(gap).bg(t.border).opacity(boundary ? 1 : 0.65);
    };
    const parts = (m) => {
      const items = [];
      let afterGroup = false;
      for (const part of directory.get(m)) {
        if (part.band) {
          items.push(this.groupBand(part, t, collapsed, m));
          if (!part.band.folded) {
            const body = v_flex().flex_none().when(!collapsed, el => el.ml(20).pl(3).mt(3).border_l(1).border_color(t.border));
            for (const row of part.rows) {
              if (row !== part.rows[0] && !row.tree) body.child(divider(false));
              body.child(draw(row));
            }
            items.push(body);
          }
        } else {
          const row = part.rows[0];
          if (afterGroup || (items.length && !row.tree)) items.push(divider(afterGroup));
          items.push(draw(row));
        }
        afterGroup = Boolean(part.band);
      }
      return items;
    };
    const loading = m => {
      const layout = machines().find(k => k.name === m)?.layout;
      return layout === "loading" || (!layout && this.machines.some(k => k.name === m && k.state === "connected"))
        || sp.some(s => (s.machine ?? null) === m && !this.shown.has(s.id));
    };
    const shut = (m) => (collapsed ? [] : this.closedRooms(m, t));
    const loadingRow = m => h_flex().id(`machine-loading-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).items_center().when(collapsed, el => el.justify_center()).text_size(12).text_color(t.dim).child(collapsed ? "…" : "Loading…");
    if (!remote.length) return loading(null) && !rows.length ? [loadingRow(null)] : [...parts(null), ...shut(null)];
    return machineNames.flatMap((m) => {
      const mine = directory.get(m);
      const repair = this.reconnecting[m];
      const machine = this.machines.find(k => k.name === m) ?? repair?.machine;
      const connected = !m || machine?.state === "connected";
      const rebuilt = this.rebuilt(machine) || !!repair;
      const login = machine?.state === "needs_login" ? `hc machine login ${m}` : null;
      const folded = this.folded.has(m);
      const icon = svg(`mods/office-chrome/${m ? "server" : "monitor"}.svg`).size(13).flex_none();
      const badge = div().absolute().right(-3).bottom(-2).size(6).rounded(3).border_1().border_color(t.chrome).bg(connected ? t.ansi2 : t.dim);
      const head = h_flex().id(`machine-${m ?? "local"}`).h(26).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().text_size(11).text_color(t.dim)
        .when(collapsed, el => el.mt(4).w(RAIL_CELL).justify_center().rounded(6).tooltip(login ? `${m} needs a login: run ${login}. Click for Copy.` : m ? `${m} · ${connected ? "connected" : (machine?.state ?? "asleep").replace(/_/g, " ")}` : "This computer"))
        .cursor_pointer().hover(s => s.bg(t.hover))
        .on_click((_e, cx) => {
          if (collapsed && login) { run("app.settings", { section: "machines" }); return; }
          if (folded) this.folded.delete(m);
          else this.folded.add(m);
          localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
          cx.notify();
        })
        .when(!collapsed, el => el.child(icon))
        .when(collapsed, el => el.child(div().relative().flex_none().child(icon).when(Boolean(m), el => el.child(badge))))
        .when(!collapsed, el => el.child(div().flex_1().truncate().child(m ?? "This computer"))
          .when(!connected && !rebuilt && !login, el => el.child(div().flex_none().child((machine?.state ?? "asleep").replace(/_/g, " "))))
          .when(rebuilt, el => el.child(h_flex().flex_none().gap(3).items_center()
            .child(div().max_w(140).truncate().child(repair?.error || "rebuilt ·"))
            .child(div().id(`machine-connect-${m}`).text_color(repair?.error ? t.blocked : t.muted)
              .hover(s => s.text_color(t.foreground))
              .tooltip(repair?.error || "This machine was rebuilt or replaced. Click to connect to the new one.")
              .on_click((_e, cx) => { cx.stop_propagation(); this.reconnect(machine, cx); })
              .child(repair?.busy ? "Connecting…" : "Connect"))))
          .when(connected, el => el.child(div().id(`machine-add-${m ?? "local"}`).flex_none().px(4).rounded(4).hover(s => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => { cx.stop_propagation(); newSpace(m); }).child("+")))
          .child(div().size(6).rounded(3).flex_none().bg(connected ? t.ansi2 : t.dim))
          .child(svg(`mods/office-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11).flex_none()));
      const empty = h_flex().id(`machine-new-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().rounded(7)
        .text_size(12).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_click(() => newSpace(m))
        .when(collapsed, el => el.w(RAIL_CELL).rounded(6).justify_center().tooltip(`New space on ${m ?? "this computer"}`)
          .child(h_flex().size(18).rounded(5).border_1().border_color(t.dim).items_center().justify_center()
            .child(svg("mods/office-chrome/plus.svg").size(10))))
        .when(!collapsed, el => el.child(svg("mods/office-chrome/plus.svg").size(12)).child("New space there"));
      if (!collapsed && rebuilt) return [head];
      const cell = collapsed ? railCell : (el) => el;
      // A machine that needs a login says so, and offers the command to copy.
      const guidance = !collapsed && login ? [v_flex().px(8).pb(6).gap(3).flex_none()
        .child(div().text_size(11).text_color(t.blocked).child("needs a login: run"))
        .child(h_flex().gap(5).items_center()
          .child(div().flex_1().min_w(0).truncate().tooltip(login).text_size(11).text_color(t.muted).child(login))
          .child(div().id(`machine-login-copy-${m}`).flex_none().px(5).py(2).rounded(4)
            .text_size(11).text_color(t.foreground).bg(t.raised).cursor_pointer().hover(s => s.bg(t.hover))
            .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(login); this.copiedLogin = login; cx.notify(); })
            .child(this.copiedLogin === login ? "Copied" : "Copy")))] : [];
      return [cell(head), ...guidance, ...(folded ? [] : [...(mine.length ? parts(m) : [loading(m) ? loadingRow(m) : cell(empty)]), ...shut(m)])];
    });
  }

  // Only what's unusual, after the name: "herdr \u00b7 spike \u21912 \u21931". The repo or
  // branch goes when the name already says it (a worktree is named after its branch),
  // and master/main go: nearly every space is on one. Its terminals on several
  // branches (`branches`, worktrees.js): how many, each in the tooltip.
  gitTail(g, tree, name, t, branches = [], id = name) {
    const raw = g.branch ?? "detached";
    const same = (a) => a.toLowerCase() === name.toLowerCase();
    const several = branches.length > 1;
    const branch = several ? `${branches.length} branches` : same(raw) || raw === "master" || raw === "main" ? "" : raw;
    const repo = tree || same(g.name) ? "" : g.name;
    const where = [repo, branch].filter(Boolean).join(" \u00b7 ");
    return h_flex()
      .flex_1()
      .min_w(0)
      .gap(5)
      .justify_end()
      .items_center()
      .text_size(11.5)
      .text_color(t.dim)
      .when(Boolean(where), (el) => el.child(div().id(`git-${id}`).min_w(0).truncate()
        .when(several, (d) => d.tooltip(`Its terminals are on ${branches.length} branches:\n${branches.join("\n")}`)).child(where)))
      .when(g.ahead > 0, (el) => el.child(div().flex_none().text_color(t.ansi2).child(`\u2191${g.ahead}`)))
      .when(g.behind > 0, (el) => el.child(div().flex_none().text_color(t.ansi1).child(`\u2193${g.behind}`)));
  }

  // A space's git added up over its folders; a repo seen from two folders counts once.
  sum(w, dirs) {
    const repos = new Map();
    for (const dir of dirs) {
      const git = this.git[JSON.stringify([w.machine ?? null, dir])];
      if (git) repos.set(git.top, git);
    }
    const all = [...repos.values()];
    return {
      dirty: all.reduce((n, g) => n + g.dirty, 0),
      ahead: all.reduce((n, g) => n + g.ahead, 0),
      local: all.filter((g) => !g.upstream && g.branch !== "(detached)").length,
    };
  }

  // A staff member's face (a dot until the office has said who is who), which
  // moves with its status: shaking while it waits for you; still at work.
  // `key`: where it is drawn, so its motion has an id of its own.
  face(a, t, key) {
    const src = portrait(this.faces[a.address]);
    const id = `${key}-${a.address}`;
    const lively = (el) => (a.status === "blocked" && shared("office.fxOff") !== true ? el.id(id).loop("left", { from: -1, to: 1, period: 160, easing: "linear" }) : el);
    return src
      ? div().relative().size(14).flex_none().rounded(4).overflow_hidden().border(1).border_color(t[a.status] ?? t.dim).bg(t.raised)
        .child(lively(image(src).absolute().top(0).left(0).size(12)))
      : div().relative().size(6).flex_none().child(lively(div().absolute().top(0).left(0).size(6).rounded(3).bg(t[a.status] ?? t.dim)));
  }

  // One line: git status badges, then the faces of the staff in the room
  // (a dot each until the office has said who is who). A click on the faces
  // opens the Office panel.
  summary(w, sum, mine, t) {
    const notes = [
      sum.dirty > 0 && [t.ansi11, `${sum.dirty} changed`],
      sum.ahead > 0 && [t.ansi10, `\u2191${sum.ahead} unpushed`],
      sum.local > 0 && [t.ansi9, sum.local === 1 ? "no remote" : `${sum.local} without remote`],
    ].filter(Boolean);
    const face = (a) => this.face(a, t, `face-${w.id}`);
    return h_flex().h(15).gap(4).items_center().text_size(11)
      .child(h_flex().flex_1().min_w(0).gap(4).overflow_hidden().children(notes.map(([color, text]) => note(color, text))))
      .when(mine.length > 0, (el) => el.child(h_flex().id(`faces-${w.id}`).flex_none().gap(2).items_center().cursor_pointer()
        .tooltip(`${mine.length} in · open the office`)
        .on_click(() => {
          run("layout.select", { stack: "panel-body", child: "office" });
          run("layout.show", { id: "panel" });
        })
        .children(mine.slice(0, 5).map(face))
        .when(mine.length > 5, (el) => el.child(div().flex_none().text_size(10).text_color(t.dim).child(`+${mine.length - 5}`)))));
  }

  // A group you made: a slim band with its name, its spaces, the faces of the
  // staff in them and their status, then the rows of the spaces you put in it.
  // No door, git or actions of its own: the rows carry those. `count`: its
  // rooms; `trees`: its worktrees' rooms, counted apart (they have no number).
  groupBand({ band: g, rows, count, range, staff }, t, collapsed, m) {
    const active = rows.some(r => r.w.active);
    const label = roomCount(count, rows.length - count);
    const tint = active ? t.accent : t.ansi6;
    const status = urgent(staff);
    const waiting = staff.filter((a) => a.status === status).length;
    const id = `group-${g.id}-${m ?? "local"}`;
    return v_flex()
      .id(id)
      .mt(collapsed ? 4 : 6).h(collapsed ? 24 : 30).flex_none()
      .when(collapsed, el => el.w(RAIL_CELL).self_center().items_center())
      .when(!collapsed, el => el.mx(6).px(7))
      .justify_center().cursor_pointer()
      .when(!!this.glass, el => this.glass.sidebarRow(el, active && g.folded, false))
      .when(!this.glass, el => el.rounded(6).bg(active && g.folded ? alpha(t.accent, "18") : t.surface)
        .border(1).border_color(alpha(tint, active ? "80" : "36"))
        .hover(s => s.bg(t.hover).border_color(alpha(tint, "88"))))
      .map(this.reflect(id, { radius: this.glass?.sidebar.radius }))
      .tooltip(`${g.name} · ${label}${range ? ` · ${range}` : ""}`)
      .on_click((_e, cx) => this.foldGroup(g.id, cx))
      .child(h_flex().gap(collapsed ? 3 : 7).items_center()
        .child(svg(`mods/office-chrome/chevron-${g.folded ? "right" : "down"}.svg`).size(10).flex_none().text_color(tint))
        .when(collapsed, el => el.child(div().text_size(11).text_color(t.muted).child(String(count))))
        .when(!collapsed, (el) => el
          .child(div().min_w(0).flex_1().truncate().text_size(12.5).font_semibold().text_color(t.foreground).child(g.name))
          .when(status === "blocked", (el) => el.child(div().flex_none().px(4).rounded(3).bg("#c8392f").text_size(10).font_bold()
            .text_color("#ffffff").child(`! ${waiting}`)))
          .when(status === "working", (el) => el.child(div().flex_none().text_size(10).text_color(t.ansi4)
            .child(`\u25cf ${waiting}`)))
          .when(staff.length > 0 && g.folded, (el) => el.child(h_flex().min_w(0).overflow_hidden().gap(2).items_center()
            .children(staff.slice(0, 3).map((a) => this.face(a, t, `face-${id}`)))))
          .child(div().flex_none().px(6).py(2).rounded(4).bg(alpha(tint, "17")).text_size(11).font_semibold()
            .text_color(tint).child(range ?? `${rows.length} WT`))
          .child(div().id(`group-menu-${id}`).flex_none().size(20).flex().items_center().justify_center().rounded(4).text_size(13).text_color(t.muted)
            .hover((s) => s.bg(t.raised).text_color(t.foreground))
            .on_click((_e, cx) => { cx.stop_propagation(); this.groupMenu(g); })
            .child("\u22ef"))));
  }

  // What can be done with a group: rename it, put spaces in it, delete it.
  groupMenu(g) {
    openGroupDialog(g.id);
  }

  foldGroup(id, cx) {
    this.groupFolds.toggle(id);
    cx.notify();
  }

  spaceSurface(el, t, active, hot, compact = false) {
    if (this.glass) return this.glass.sidebarRow(el, active, hot);
    el.rounded(6);
    if (active) return el.bg(compact ? t.raised : `${t.surface}c8`);
    return el.hover(s => s.bg(t.hover)).when(hot, box => box.bg(t.hover));
  }

  row({ w, i, g, sum, tree, branches, folder, staff: mine, pinned, doneCount }, t) {
    const on = w.active;
    const status = tree ? null : urgent(mine);
    const shown = activity(`space-${w.id}`, status, t);
    const color = t[this.colors[w.id]] ?? t.muted;
    // Lit from the office: its rug is under the pointer there.
    const hot = this.hot === w.id;
    return v_flex()
      .relative()
      .id(`space-${w.id}`)
      .mx(6)
      .px(8)
      .h(rowHeight({ tree }))
      .flex_none()
      .justify_center()
      .map(el => this.spaceSurface(el, t, on, hot))
      .children(shown.under)
      .when(on && !this.glass, (el) => el
        .child(div().absolute().top(0).left(0).right(0).bottom(0).rounded(6).bg(alpha(t.accent, "12"))))
      .when(on, el => el
        .child(div().absolute().left(0).top(8).bottom(8).w(3).rounded(2).bg(t.accent)))
      .map(this.reflect(`space-${w.id}`, {
        radius: this.glass?.sidebar.radius,
        hover: hov => {
          this.hovering = hov ? w.id : this.hovering === w.id ? null : this.hovering;
          hoverSpace(w.id, hov);
        },
        move: (_e, cx) => {
          if (this.pressed === null) return;
          const source = spaces()[this.pressed];
          const over = source && (source.machine ?? null) === (w.machine ?? null) ? i : null;
          if (this.over !== over) {
            this.over = over;
            cx.notify();
          }
        },
      }))
      .when(this.pressed === i && this.over !== i, (el) => el.opacity(0.5))
      .when(this.pressed !== null && this.over === i && this.pressed !== i, (el) => el.child(
        div().absolute().left(0).right(0).h(2).bg(t.accent)
          .when(this.pressed < i, line => line.bottom(0))
          .when(this.pressed > i, line => line.top(0)),
      ))
      .on_mouse_down("left", () => {
        this.pressed = i;
        this.over = i;
      })
      .on_mouse_up("left", (_e, cx) => {
        const from = this.pressed;
        const over = this.over;
        this.pressed = null;
        this.over = null;
        if (from !== null && over === i && from !== i) run("space.move", { id: spaces()[from].id, index: i + 1 });
        else if (from === i) run("space.select", { id: w.id });
        cx.notify();
      })
      .on_mouse_down("right", () => this.menu(w))
      .child(
        h_flex()
          .gap(10)
          .items_center()
          .when(Boolean(tree), el => el.pl(22).child(svg("mods/office-chrome/branch.svg").size(13).text_color(t.dim)))
          .when(!tree, el => el.pl(2).child(door(`door-${w.id}`, this.numbers[w.id], color, status, mine.length > 0, t)))
          .child(v_flex().flex_1().min_w(0).gap(3)
            .child(h_flex().gap(9).items_center()
              .child(h_flex().flex_shrink(1).min_w(0).gap(4).items_center()
                .when(pinned, el => el.child(div().id(`pin-${w.id}`).flex_none().text_size(10).text_color(t.accent).tooltip("Pinned space").child("\u2605")))
                .child(div().id(`name-${w.id}`).flex_shrink(1).min_w(0).truncate().text_color(t.foreground)
                  .when(on, el => el.font_semibold())
                  .tooltip(this.short(folder, w.machine) || "~").child(w.name)))
              .when(status === "blocked", el => el.child(div().flex_none().px(4).rounded(3).bg("#c8392f").text_size(10).font_bold().text_color("#ffffff").child("!")))
              .child(g && this.hovering !== w.id ? this.gitTail(g, tree, w.name, t, branches, w.id) : div().flex_1())
              .when(this.hovering === w.id && this.pressed === null, (el) => el.child(this.actions(w, t, folder, pinned, doneCount))))
            .when(!tree && (sum.dirty || sum.ahead || sum.local || mine.length), el => el.child(this.summary(w, sum, mine, t)))),
      )
      .children(shown.over);
  }

  // On a hovered room: close done tabs (when any), pin/unpin, new tab, rename, close.
  actions(w, t, folder, pinned = false, doneCount = 0) {
    const act = (id, label, tip, fn, active = false) => div().id(`${id}-${w.id}`).size(20).flex_none().flex().items_center().justify_center()
      .text_size(12).text_color(active ? t.accent : t.muted).rounded(5).bg(t.raised).border(1).border_color(active ? alpha(t.accent, "66") : t.border)
      .hover((s) => s.text_color(t.foreground).border_color(t.accent)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_mouse_up("left", (_e, cx) => { cx.stop_propagation(); fn(cx); })
      .child(label);
    const doneColor = t.done ?? t.ansi2;
    const closeDoneTip = doneCount === 1 ? "Close 1 done tab" : `Close ${doneCount} done tabs`;
    return h_flex().flex_none().gap(3)
      .when(doneCount > 0, (el) => el.child(
        div().id(`space-close-done-${w.id}`).h(20).px(5).flex_none().flex().items_center().justify_center()
          .text_size(10.5).font_semibold().text_color(doneColor).rounded(5).bg(t.raised).border(1).border_color(alpha(doneColor, "66"))
          .hover((s) => s.text_color(t.foreground).border_color(t.accent)).tooltip(closeDoneTip)
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_mouse_up("left", (_e, cx) => { cx.stop_propagation(); this.closeDoneTabs(w, cx); })
          .child(`\u2713${doneCount}`),
      ))
      .child(act("space-pin", pinned ? "\u2605" : "\u2606", pinned ? "Unpin space" : "Pin space", (cx) => this.togglePin(w, folder, cx), pinned))
      .child(act("space-tab", "+", "New tab here", () => openOverlay({ mod: "office-menu", kind: "popup", frame: "none", width: 250, height: 380,
        props: { surface: "add", mode: "tab", space: w.id, machine: w.machine ?? null, where: `${w.name} · ${this.short(folder, w.machine) || "~"}` } })))
      .child(act("space-rename", "✎", "Rename", () => run("space.rename", { id: w.id })))
      .child(act("space-close", "×", "Close space (it stays under Closed rooms)", () => run("space.close", { id: w.id })));
  }

  // A path with this computer's home as "~".
  short(path, machine) {
    const h = machine ? null : this.homeDir();
    return path && h && (path === h || path.startsWith(`${h}/`)) ? `~${path.slice(h.length)}` : path || "";
  }

  // The closed rooms of a machine: a compact fold, then one-line rows with their door shut.
  closedRooms(m, t) {
    const mine = this.closed.filter((r) => (r.machine ?? null) === (m ?? null));
    if (!mine.length) return [];
    const clear = h_flex().id(`rooms-closed-clear-${m ?? "local"}`).flex_none().h(18).px(5).rounded(4)
      .text_size(10).text_color(t.dim).hover((s) => s.text_color(t.foreground).bg(t.hover))
      .tooltip(`Forget all closed rooms on ${m ?? "this computer"}`)
      .on_click((_e, cx) => { cx.stop_propagation(); this.forgetAll(m, cx); })
      .child("Clear");
    const head = h_flex().id(`rooms-closed-${m ?? "local"}`).h(26).mt(4).pt(4).border_t(1).border_color(t.border)
      .flex_none().mx(6).px(6).gap(5).items_center()
      .text_size(11).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.muted))
      .on_click((_e, cx) => {
        this.closedOpen = !this.closedOpen;
        localStorage.setItem("rooms.folded", this.closedOpen ? "0" : "1");
        cx.notify();
      })
      .child(svg(`mods/office-chrome/chevron-${this.closedOpen ? "down" : "right"}.svg`).size(9).flex_none())
      .child(div().flex_1().min_w(0).truncate().child(`Closed rooms · ${mine.length}`))
      .when(this.closedOpen, (el) => el.child(clear));
    if (!this.closedOpen) return [head];
    return [head, ...mine.map((r, n) => {
      const id = `closed-${m ?? "local"}-${n}`;
      const color = darken(t[r.color] ?? t.muted, 0.35);
      return h_flex().id(id).h(26).flex_none().mx(6).pl(5).pr(3).gap(6).items_center().rounded(5).cursor_pointer().opacity(0.82)
        .hover((s) => s.bg(t.hover).opacity(1))
        .tooltip(`Open again in ${this.short(r.folder, r.machine)}`)
        .on_click(() => this.reopen(r))
        .child(div().relative().w(13).h(17).flex_none().rounded_t(3).rounded_b(1).overflow_hidden().bg(darken(color, 0.4))
          .child(div().absolute().top(1).left(1).w(11).h(16).rounded_t(2).bg(color))
          .child(div().absolute().top(3).left(3).w(7).h(3).rounded(1).bg("#16202b"))
          .child(div().absolute().top(9).left(9).size(2).rounded(1).bg("#8a7a5a")))
        .child(div().flex_shrink(1).min_w(0).max_w(112).truncate().text_size(12).text_color(t.muted).child(r.name || base(r.folder)))
        .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child(this.short(r.folder, r.machine)))
        .child(div().id(`${id}-forget`).size(18).flex_none().flex().items_center().justify_center().rounded(4).text_size(12).text_color(t.dim)
          .hover((s) => s.text_color(t.foreground).bg(t.raised)).tooltip("Forget this room")
          .on_click((_e, cx) => { cx.stop_propagation(); this.forget(r, cx); }).child("×"));
    })];
  }

  // The rail: each room by its door, as in the full list (a worktree by its
  // branch); the one you are in lit; a dot when something there needs you.
  compact({ w, tree, staff: mine, pinned }, t) {
    const color = t[this.colors[w.id]] ?? t.muted;
    const hot = this.hot === w.id && !w.active;
    return railCell(h_flex()
      .id(`space-${w.id}`)
      .relative()
      .w(RAIL_CELL)
      .h(tree ? 24 : 40)
      .justify_center()
      .items_center()
      .tooltip(pinned ? `${w.name} · pinned` : w.name)
      .map(el => this.spaceSurface(el, t, w.active, hot, true))
      .map(this.reflect(`space-${w.id}`, { radius: this.glass?.sidebar.radius, hover: hov => hoverSpace(w.id, hov) }))
      .on_click(() => run("space.select", { id: w.id }))
      .child(tree
        ? svg("mods/office-chrome/branch.svg").size(12).text_color(w.active ? t.foreground : t.dim)
        : door(`rail-door-${w.id}`, this.numbers[w.id], color, urgent(mine), mine.length > 0, t))
      .when(pinned, (el) => el.child(div().id(`rail-pin-${w.id}`).absolute().top(2).left(2).size(5).rounded(3).bg(t.accent)))
      .when(glyph(w.status) === "●", (el) => el.child(div().absolute().top(2).right(2).size(6).rounded(3).bg(tone(t, w.status)))));
  }

  render() {
    const glass = this.glass = panelGlass(this);
    this.reflect = glass?.reflect ?? plainControls;
    const base = theme();
    const t = glass ? { ...base, ...glass.sidebar.text, raised: glass.raised, hover: glass.hover, border: glass.edge } : base;
    const collapsed = narrow();
    const sp = spaces();
    const ids = new Set(sp.map(p => p.id));
    const saved = shared("space.colors") ?? {};
    const kept = Object.fromEntries(Object.entries(saved).filter(([id]) => ids.has(id)));
    let changed = Object.keys(kept).length !== Object.keys(saved).length;
    let counts;
    const count = color => counts.set(color, (counts.get(color) ?? 0) + 1);
    const back = this.reopening;
    if (back && Date.now() > back.until) this.reopening = null;
    for (const p of sp) {
      if (kept[p.id]) continue;
      if (back && back.color && !back.before.has(p.id) && (p.machine ?? null) === back.machine) {
        kept[p.id] = back.color;
        if (counts) count(back.color);
        this.reopening = null;
        changed = true;
        continue;
      }
      if (p.name === "~") continue;
      if (!counts) {
        counts = new Map();
        for (const color of Object.values(kept)) count(color);
      }
      kept[p.id] = SPACE_COLORS.reduce((best, c) => (counts.get(c) ?? 0) < (counts.get(best) ?? 0) ? c : best);
      count(kept[p.id]);
      changed = true;
    }
    if (changed) setShared("space.colors", kept);
    this.colors = kept;
    const faces = shared("office.faces");
    this.faces = faces && typeof faces === "object" && !Array.isArray(faces) ? faces : {};
    this.hot = shared("office.hover") ?? null;
    return v_flex().size_full().min_h(0).text_size(13)
      .when(!!glass, el => el.bg(glass.sidebar.shade))
      .child(h_flex().h(31).flex_none().pl(16).pr(10).gap(2).items_center().justify_between().text_size(12).text_color(t.muted)
        .when(!!glass, el => el.bg(glass.bar).border_b(1).border_color(glass.rule))
        .when(collapsed, el => el.pl(0).pr(0).justify_center())
        .when(!collapsed, el => el.child(div().font_semibold().child("Spaces")))
        .when(!collapsed, el => el.child(div().flex_1()))
        .when(!collapsed, el => el.child(div().id("group-new").size(26).flex_none().flex().items_center().justify_center().rounded(6)
          .hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip("New group of spaces")
          .map(this.reflect("group-new")).cursor_pointer()
          .on_click(() => openGroupDialog("@new"))
          .child("\u25a4")))
        .child(div().id("space-new").size(26).flex_none().flex().items_center().justify_center().rounded(6).hover(s => s.bg(t.hover).text_color(t.foreground))
          .map(this.reflect("space-new")).cursor_pointer()
          .tooltip("New space").on_click(() => newSpace(spaces().find((s) => s.active)?.machine ?? null))
          .child(svg("mods/office-chrome/plus.svg").size(14))))
      .child(v_flex().flex_1().min_h(0).px(collapsed ? 0 : 8).pb(14).overflow_y_scrollbar().mode("always")
        .on_mouse_up("left", (_e, cx) => { this.pressed = null; cx.notify(); })
        .children(this.grouped(t, collapsed, sp)));
  }
}
