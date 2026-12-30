// Office Agent (the sidebar) is the staff as a list: one row per agent, its
// status and for how long, and the space and tab it sits in; the spaces you put
// in a group are banded under the group's name, folded with it. A click goes to
// its terminal. The sidebar reads jobs.json and Herdr's layout document only and
// opens no connection; the one command it runs is `hc label`, once per boss it
// finds (see findBosses).
//
// With props { wide: true } (the side panel's Office tab) the office proper is
// drawn: one room for every agent, each space a rug in its Spaces colour and
// order, each tab a cubicle, each pane a desk placed the way the tab is split
// (side by side or one above the other, read from Herdr's layout document), else
// in pane order. Desks at 2 points an art pixel (3 with "+"), as many across as fit,
// each with its status and for how long, a live board on the wall
// and filters, "+" buttons for a new tab, desk or space (the Office add popup)
// and the tabs put away. A desk dragged onto another tab's Move here spot moves there,
// its terminal still running (moveTerminal). Only the sidebar's office sets the agent.next /
// agent.prev order. In both, right-click opens Herdr's own menu for a desk, a
// cubicle or a rug, and middle-click peeks at a desk's terminal. A rug under the
// pointer lights its room in the Spaces list and back ("office.hover"); the
// sidebar's office tells Spaces who wears which role ("office.faces").
//
// The panel is also where you work with them: a click on a desk picks that staff
// member (a double-click goes to their terminal) and opens their real terminal
// in a window (desk.js: a header with Go, Stop and quick replies over a terminal
// block Herdr draws like any pane); the inspector under the floor says who and
// where they are. With props { desk } this mod is that window's header.
//
// The boss: in a band at the top of the panel stands the team lead you give
// requests to, one per space (a tab named "Boss"). The first request for a space hires
// one (tab.new with the agent you pick and bossBrief as its first message, which
// points it at its playbook, boss.md); later requests go to it (`hc send`). It
// reports in labels: its own office.say is its speech bubble, each hire's
// office.task the line under its desk. It hires its staff with `hc run`: they are its
// children, get a desk in its cubicle (and roles from their names), and the
// sidebar's office seats them in panes beside it while you look at its tab.
// Above the floor, "Needs you": a waiting agent's question read from its screen,
// its numbered choices (or Enter / Esc) pressed with `hc keys` when you click.
import { View, div, image, svg } from "gpui-kit";
import { Input, InputState, Popover, Textarea, TextareaState, h_flex, v_flex } from "gpui-base";
import { glassControls, plainControls, panelGlass, watchFields, dialogFrame } from "./glass.js";
import { openDeskWindow } from "./desk-window.js";
import * as host from "herdr";
import { agents, appHome, closeOverlay, commands, exec, focused, hc, home, knownAgents, layout, machines, nextCommand, openOverlay, panes, props, readTextFile, run, setAgentOrder, setShared, settings, shared, spaces, terminals, theme, window as appWindow } from "herdr";
import { WORKTREE_PROBE, STAFF_CAP, acceptMessage, ago, backings, bossBrief, bossStage, bossTabOf, deskColumns, requestOf, labelOf, deskJobs, deskLabel, deskState, deskTip, filterPlan, findBosses, firstLine, fitAcross, isBossTab, isHire, isSwarmMember, localId, mixHex, officePlan, oneLine, parseProbe, planAge, planNotes, portraitPath, screenLines, seatStep, shortPath, spaceColor, speechLine, splitTree, staffOf, standIn, tabDesks, tally, teamFinished, teamLeads, treeWidth, underHc, uniqueFaces, withAlpha, worktreeOf } from "./lib.js";
import { briefFiles } from "./hiring.js";
import { Desk } from "./desk.js";
import { resolveDesk } from "./last-desk.js";
import { LOOKS, deskFigure } from "./figure.js";
import { sidebarWall } from "./room.js";
import { holidays } from "./season.js";
import { Effects, officeChanges, officeSnapshot } from "./fx.js";
import { Approval } from "./approval.js";
import { officeIcon } from "./icons.js";
import { presentTaskBoss, TASK_BOSS, taskBoard } from "./encounter.js";
import { BOARD, NEON, neonColor, neonFrame, neonSign } from "./neon.js";
import { lobbyTabs } from "./lobby.js";
import { groupFolds, groupOf, loadGroups, planGroups, saveGroups } from "./groups.js";
import { branchesBySpace, nestRows, roomCount } from "./worktrees.js";
import { LAMP, card, line as menuLine } from "./card.js";
import { usageBar } from "./usage.js";

const JOBS_FILE = `${appHome()}/mods/office-agents/jobs.json`;
// The inspector's height; how often the panel reads the questions of those
// waiting for you and the boss's screen (and the sidebar seats hires).
const INSPECT_H = 56;
const READ_EVERY = 4000;
const SEAT_EVERY = 5000;
// Nobody looking: the window hidden, or another app in front.
const away = () => appWindow()?.visible === false || appWindow()?.active === false;

// Herdr returns fresh, plain data snapshots. Compare by value without turning
// terminal metadata into a large JSON string on every hover or animation frame.
function sameSnapshot(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameSnapshot(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && sameSnapshot(a[k], b[k]));
}
// Event positions and on_size_change sizes are window px; styles are points.
const zoom = () => Number(settings()?.zoom) || 1;
// Pixel effects are on by default. Only an explicit true turns them off in any mod.
const FX_OFF = "office.fxOff", FX_WARM = 8000;
const KUDOS = "office.bossKudos", KUDOS_FX = "boss-kudos";
// The sidebar garden's height (office-mascots' FIELD_H): its window overlays
// the bottom of the list, so the rows keep that much room at their foot.
const SIDEBAR_MASCOTS_H = 320;
// herdr-core keeps every app's shared documents here, Herdr's layout among them.
const CORE_DOCS = ".local/state/herdr-core/default/docs.json";
// Let the enclosing Office card supply the backdrop; keep standalone views opaque.
const panelChrome = (t) => props()?.aurora === true ? "#110e1952" : t.chrome;
const TAG = "#c8392f";
// Corner radii: tags and plates, buttons and chips, cubicles and rows, rugs and cards.
const R = { tag: 3, control: 5, card: 6, room: 8 };
// A hard pixel shadow: a dark bar just under a box, clear of its corners (no blur).
const dropShadow = (r) => div().absolute().left(r).right(r).bottom(-2).h(2).bg("#00000066");
// Desks (figure.js) on its 36x30 grid, in a slot wide enough for a name. pad:
// the floor, rug and cubicle padding around a row of desks. The sidebar's at 2
// points a unit; the panel's bigger so faces read, 84x70 (figure.js rounds
// every edge to a whole pixel), with room for a desk's two lines.
const SMALL = { deskW: 72, deskH: 60, slot: 80, label: 13, text: 10, gap: 6, pad: 40 };
const WIDE = { deskW: 84, deskH: 70, slot: 92, label: 15, text: 11, gap: 6, pad: 40 };
// Add desk (panel only): a small "+" taped out on a cubicle's name row.
const TAPE = "#c9b48a";
// The tube round a group of spaces (here and in Spaces).
const GROUP_NEON = "#7fe3f0";
// Shared status colours for the Boss's plan and request.
const STOP_NEON = "#ff6b5a";
const DONE_NEON = "#a6da95", NIGHT_TEXT = "#c3cbe6", NIGHT_OFF = "#6f7898";
// A face (positioned absolute in its frame) that moves with its status: shaking
// while it waits for you. Working stays still: a loop runs forever and every
// frame repaints the whole window, and agents work most of the time.
const lively = (el, id, status) => (status === "blocked" && shared(FX_OFF) !== true ? el.id(id).loop("left", { from: -1, to: 1, period: 160, easing: "linear" }) : el);
// In the sidebar, wider than this many desks a split tree falls back to rows.
const MOST_ACROSS = 3;
const FILTERS = [["all", "All"], ["working", "Working"], ["blocked", "Needs You"], ["done", "Done"]];
const SIDEBAR_FILTERS = [["all", "All"], ["blocked", "Needs you"], ["working", "Working"], ["space", "Space"]];
const BOSS_TEMPLATES = [
  ["bugfix", "Bugfix", "Fix the bug in <area>: reproduce it, identify the root cause, implement a minimal fix, and add a regression test."],
  ["feature", "Feature", "Implement <feature>: follow existing patterns, handle edge cases, and add unit tests."],
  ["refactor", "Refactor", "Refactor <module> to improve clarity and maintainability without changing external behavior."],
  ["tests", "Tests", "Add focused unit tests for <module> covering happy paths and edge cases."],
];
// The Boss band's inner margin; the controls and composer fill the rest.
const BOSS_INSET = 10;
// How a boss works, in order (bossStage): what each step means.
const FLOW_TIPS = [
  "Plan: reads your request and splits it into pieces that can run side by side",
  `Hire: one coding agent per piece, at most ${STAFF_CAP} at work at once and one per role`,
  "Review: reads each agent's changes and runs the check before calling it done",
  "Report: tells you what was done, and asks before anything destructive",
];
// The plan board pairs each state with an icon and a readable label.
const NOTE = {
  todo: { neon: "#8a93b8", icon: "file", text: "To do" },
  hired: { neon: "#c6a0f6", icon: "members", text: "Hired" },
  working: { neon: "#ffe27a", icon: "play", text: "At work" },
  blocked: { neon: "#ff6b5a", icon: "prompt", text: "Needs you" },
  done: { neon: "#7fe3f0", icon: "peek", text: "To review" },
  ok: { neon: "#a6da95", icon: "check", text: "Passed review" },
  merged: { neon: "#8fa39a", icon: "branch", text: "Merged" },
  skipped: { neon: "#8a93b8", icon: "right", text: "Skipped" },
};
const FAINT = new Set(["todo", "merged", "skipped"]);
// How often a piece done in a worktree has its diff read again.
const DIFF_EVERY = 15000;
// The usage meter (usage.js + usage-collect.mjs): the sidebar runs the collector every
// USAGE_EVERY and shares the result plus a pre-formatted bar payload, which
// office-chrome draws in the status bar, right of the sidebar's footer.
const USAGE_KEY = "office.usage";
const USAGE_BAR = "office.usageBar";
const USAGE_EVERY = 900000;
// The Usage window's refresh: it stamps USAGE_ASK, the sidebar answers with USAGE_DONE.
const USAGE_ASK = "office.usageRefresh";
const USAGE_DONE = "office.usageRefreshed";
const COLLECTOR = `${appHome()}/mods/office-agents/usage-collect.mjs`;
const readJson = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
// The orchestrator picked by default, when it is installed.
const DEFAULT_BOSS = "claude";
const BAND_FOLDED_H = 34;
// The requests recently given, per space, so a request you sent is still there when
// you come back (and a long spec can be pasted again): { [space id]: [request] }.
const REQUESTS = "office.requests";
const REQUESTS_KEPT = 5;
// Each boss's plan as the request before the current one left it: { address: { plan, request } }.
const BOARDS = "office.boards";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

const clock = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

// After a space's name in the wide office: its machine and an unusual branch.
const where = (space) => [space.machine, ["main", "master"].includes(space.branch) ? null : space.branch].filter(Boolean).join(" · ");

// An empty desk: its space, its tab, then its pane.
function goTo(space, tab, pane) {
  if (!space.active) run("space.select", { id: space.id });
  if (!tab.active) run("tab.select", { id: tab.id });
  run("pane.focus", { pane: pane.pane });
}

// To a desk's terminal: an agent through Herdr's own focus; a stand-in (a hire
// Herdr gets no status from) or a shell at its pane; with no pane, a peek.
function reach(a, space, tab, pane, terminal) {
  if (a && !a.standIn) return run("agent.focus", { terminal: a.address });
  if (space && tab && pane) return goTo(space, tab, pane);
  if (terminal) openDeskWindow(terminal);
}

// Moving a desk's terminal into another tab of its machine, still running.
// With pane.move (herdr-app PR #444) one command; until then the recipe the
// "Move to" mod uses: park, wait for the pane to go, relabel, keep — in that order.
const bare = (id) => String(id).slice(String(id).lastIndexOf("/") + 1);
const sleep = (ms) => exec("sleep", [String(ms / 1000)]);

function hasCommand(name) {
  try {
    const all = commands();
    if (Array.isArray(all)) return all.some((c) => (typeof c === "string" ? c : c?.name ?? c?.id ?? c?.command) === name);
    return Boolean(all && typeof all === "object" && name in all);
  } catch {
    return false;
  }
}

async function moveTerminal(from, to) {
  if (hasCommand("pane.move")) return run("pane.move", { pane: from.pane, tab: to.tab });
  const seated = () => panes().some((p) => p.terminal === from.terminal);
  run("terminal.park", { terminal: from.terminal });
  for (let i = 0; i < 40 && seated(); i++) await sleep(150);
  if (seated()) throw new Error("The desk didn't let go of its terminal");
  const failed = (r) => new Error(firstLine(r.stderr) || firstLine(r.stdout) || "Couldn't move the terminal");
  const r = await hc(["label", from.terminal, `herdr.space=${bare(to.space)}`, `herdr.tab=${bare(to.tab)}`]);
  if (r.code !== 0) {
    await hc(["keep", from.terminal]).catch(() => null); // back to its own tab
    throw failed(r);
  }
  const k = await hc(["keep", from.terminal]);
  if (k.code !== 0) throw failed(k);
}

// How a desk or a rug shows that someone there is busy or waiting for you,
// with one thin frame: busy, a steady glow under it and the frame lit with it;
// waiting, a red tint and the frame blinking fast. Only waiting moves: a loop
// runs forever and the whole window repaints each frame.
function activity(id, status, t, r = 0) {
  const fill = () => div().absolute().top(0).left(0).right(0).bottom(0).rounded(r);
  const frame = () => div().absolute().top(0).left(0).right(0).bottom(0).rounded(r).border(1);
  if (status === "working") {
    return {
      under: [fill().id(`${id}-glow`).bg(withAlpha(t.working, "2e"))],
      over: [frame().id(`${id}-edge`).border_color(withAlpha(mixHex(t.working, "#ffffff", 0.3), "b3"))],
    };
  }
  if (status === "blocked") {
    const blink = frame().id(`${id}-blink`).border_color(t.blocked);
    return {
      under: [fill().bg(withAlpha(t.blocked, "30"))],
      over: [shared(FX_OFF) === true ? blink : blink.loop("opacity", { from: 0.2, to: 1, period: 600, easing: "linear" })],
    };
  }
  return { under: [], over: [] };
}

// The space under the pointer, here or in Spaces: set only when it changes
// (every mod redraws on a shared value, and a redraw reports hover again).
function hoverSpace(id, on) {
  const now = shared("office.hover") ?? null;
  const next = on ? id : now === id ? null : now;
  if (next !== now) setShared("office.hover", next);
}

// Where a space works: its first terminal's folder, else where it was made.
const spaceFolder = (space, ps) => {
  const tabs = new Set((space?.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || space?.folder || "";
};

// A program's icon, as the app's program table gives it.
const programIcon = (program, t, size = 14) => {
  if (!program?.icon) return div().size(size).flex_none();
  return (program.tint ? svg(program.icon).text_color(program.color ?? t.muted) : image(program.icon)).size(size).flex_none();
};

// The group dialog (name and the spaces in it): a group id, or "@new".
const openGroupDialog = (group) => openOverlay({ mod: "office-space-new", kind: "popup", ...dialogFrame(), width: 420, height: 430, props: { group } });
// The sidebar list's rows: per space, its staff with the tab and pane each sits
// in (spaces with nobody left out), folded into the groups you made.
function listDeck(plan, groups) {
  const rows = plan
    .map((row) => ({
      space: row.space,
      staff: row.tabs.flatMap((c) => c.desks.filter((d) => d.agent).map((d) => ({ agent: d.agent, tab: c.tab, pane: d.pane }))),
    }))
    .filter((row) => row.staff.length > 0);
  return planGroups(rows, groups);
}
function filterDeck(deck, filter) {
  if (!filter || filter === "all") return deck;
  return deck.map((part) => {
    const rows = part.rows
      .filter((r) => filter !== "space" || r.space?.active)
      .map((r) => ({
        ...r,
        staff: filter === "space" ? r.staff : r.staff.filter((d) => d.agent?.status === filter),
      }))
      .filter((r) => r.staff.length > 0);
    return rows.length ? { ...part, rows } : null;
  }).filter(Boolean);
}
// The most urgent status among some agents: waiting beats working.
const urgent = (list) => (list.some((a) => a.status === "blocked") ? "blocked" : list.some((a) => a.status === "working") ? "working" : null);

export default class Office extends View {
  init(_props, cx) {
    // The desk window's header: nothing of the office below runs there.
    if (props()?.desk) { this.deskHead = new Desk(cx); return; }
    this.jobs = {};
    this.time = clock();
    this.docs = {}; // machine ("" here) -> its herdr-core documents
    this.docTexts = {}; // machine -> the text they were read from
    this.trees = null; // tab id -> split tree, worked out once per change
    this.shape = null; // every tab's panes, to notice splits and closes
    this.filter = localStorage.getItem("office.filter") ?? "all"; // wide only
    const savedSidebarFilter = localStorage.getItem("office.sidebarFilter") ?? "all";
    this.sidebarFilter = SIDEBAR_FILTERS.some(([k]) => k === savedSidebarFilter) ? savedSidebarFilter : "all"; // sidebar only
    this.tried = new Map(); // a hire -> when it was last given a pane (sidebar)
    this.marked = new Set(); // bosses this copy has labelled office.role=boss
    this.requests = readJson(REQUESTS, {}); // space id -> the requests given there, newest first
    this.boards = readJson(BOARDS, {}); // boss address -> the plan its last request left
    this.groupFolds = groupFolds(props()?.wide ? "boss" : "agents");
    if (props()?.wide) {
      this.selected = localStorage.getItem("office.selected") || null; // a terminal's address
      this.deskWindow = null; // the open desk window's overlay id
      this.bandFolded = localStorage.getItem("office.bossBand") === "folded";
      // What is on its way, each on its own so one never silently blocks another.
      this.bossBusy = false; // a request to the boss, or a boss being hired
      this.bossRoom = localStorage.getItem("office.bossRoom") || null; // a space id
      this.bossPick = localStorage.getItem("office.bossAgent") || null; // a program key
      this.picking = null; // the boss band's open picker: "room" | "agent" | null
      this.stopping = false; // a Stop on its way to the boss
      this.known = {}; // machine ("" here) -> installed agents (knownAgents)
      this.loadingKnown = new Set();
      // Multi-line, so a pasted spec keeps its lines (hc send pastes it whole).
      this.bossInput = TextareaState.new({ placeholder: "What should the team do?" });
      this.bossInput.set_auto_grow(2, 6);
      watchFields(this, this.bossInput);
      // Redraw the history hint only when the box becomes empty or stops being empty.
      let empty = true;
      this.bossInput.on("change", (_e, cx) => {
        const next = !this.bossInput.value();
        if (empty !== next) { empty = next; cx.notify(); }
      });
      this.bossInput.on("submit", (e, cx) => { if (e?.secondary) this.assign(cx); });
      this.bossSay = null; // { key, seq, at, line }: the boss's latest line
      this.bossNote = null;
      this.bossReading = false;
      this.approval = new Approval();
      this.drag = null; // a desk held down: { terminal, pane, tab, space, machine, name, moved }
      this.hoverTab = null; // the cubicle under the pointer: its "+" shows
      this.moving = false;
      this.moveNote = null;
      this.boardNow = null; // the whiteboard in view: { boss, machine, notes }
      this.diffs = new Map(); // a hire in a worktree -> { cwd, at, branch, files, add, del, dirty } | { err }
      this.probing = false;
      this.accepting = null; // the exact worktree whose Accept asks "Merge?"
      if (!(typeof host === "object" && host?.checking?.())) cx.timer.every(READ_EVERY, (cx) => this.poll(cx));
    } else if (!(typeof host === "object" && host?.checking?.())) {
      // The sidebar's office is always there, so it runs the hires' seating.
      cx.timer.every(SEAT_EVERY, () => this.seat());
      cx.timer.every(USAGE_EVERY, () => {
        if (appWindow()?.visible === false) return;
        this.collectUsage(cx);
      });
      this.usageAsked = shared(USAGE_ASK) ?? null;
      this.collectUsage(cx);
    }
    // A new Office view must never override the current session's choice.
    if (shared(FX_OFF) == null) {
      const saved = readJson(FX_OFF, null);
      if (typeof saved === "boolean") setShared(FX_OFF, saved);
    }
    this.fx = new Effects((asked) => shared(FX_OFF) === true || (!asked && away()));
    this.fxSeen = null;
    this.fxLoad = null;
    this.fxReadyAt = Date.now() + FX_WARM; // ignore changes while Office is still loading
    if (typeof host === "object" && host?.checking?.()) return;
    // Palette commands toggle the optional pixel effects.
    cx.spawn(async (cx) => {
      for (;;) {
        const command = String(await nextCommand());
        const handoff = /^boss-request:([0-9a-f]{32})$/.exec(command);
        // Commands fan out to visible copies. Only a wide panel can claim
        // a ticket; the helper unlinks it atomically before returning it.
        if (handoff && props()?.wide && this.shown()) this.receiveBoss(handoff[1], cx);
        const c = command.replace(/^.*\./, "");
        if (c === "fx-off" || c === "fx-on") {
          const off = c === "fx-off";
          try { localStorage.setItem(FX_OFF, String(off)); } catch { /* session only */ }
          setShared(FX_OFF, off);
        }
      }
    });
    cx.spawn(async (cx) => {
      const text = await readTextFile(JOBS_FILE).catch(() => null);
      try {
        const parsed = JSON.parse(text);
        if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) this.jobs = parsed;
      } catch {}
      cx.notify();
    });
    // The wall clock: redraw only when the minute turns.
    const wakeClock = (cx) => {
      const now = clock();
      if (now !== this.time) { this.time = now; cx.notify(); }
      cx.timer.after(60050 - (Date.now() % 60000), wakeClock);
    };
    cx.timer.after(60050 - (Date.now() % 60000), wakeClock);
  }

  // Each machine's layout document, read whole and all at once; a machine away
  // keeps none. Text unchanged since the last read keeps what came of it.
  loadDocs(cx, machines) {
    cx.spawn(async (cx) => {
      const keys = machines.map((m) => m ?? "");
      const texts = await Promise.all(machines.map((m) =>
        readTextFile(m ? CORE_DOCS : `${home()}/${CORE_DOCS}`, m ? { on: m } : undefined).catch(() => null)));
      const same = keys.length === Object.keys(this.docTexts).length && keys.every((k, i) => k in this.docTexts && this.docTexts[k] === texts[i]);
      if (same) return;
      const next = {};
      keys.forEach((k, i) => { try { next[k] = JSON.parse(texts[i]); } catch {} });
      this.docTexts = Object.fromEntries(keys.map((k, i) => [k, texts[i]]));
      this.docs = next;
      this.trees = null;
      cx.notify();
    });
  }

  // A pane set that changed (a split, a close, a move) is read again at once and
  // a moment later, in case Herdr saves its document after the panes change.
  watchShape(cx, sp, ps) {
    const shape = ps.map((p) => `${p.tab}:${p.pane}`).join("|");
    if (shape === this.shape) return;
    this.shape = shape;
    this.trees = null;
    const machines = [...new Set(sp.map((s) => s.machine ?? null))];
    this.loadDocs(cx, machines);
    cx.timer.after(1200, (cx) => this.loadDocs(cx, machines));
  }

  treesFor(plan) {
    if (this.trees && this.treesMost === this.most) return this.trees;
    this.trees = new Map();
    this.treesMost = this.most;
    for (const row of plan) {
      const m = row.space.machine ?? null;
      for (const c of row.tabs) {
        const ids = c.desks.filter((d) => d.pane).map((d) => localId(d.pane.pane, m));
        const tree = ids.length > 1 ? splitTree(this.docs[m ?? ""], ids) : null;
        if (tree && treeWidth(tree) <= this.most) this.trees.set(c.tab.id, tree);
      }
    }
    return this.trees;
  }

  desk(row, c, d, roles, t) {
    const z = this.z, gs = this.glass;
    const { space } = row;
    const a = d.agent;
    const job = a ? roles.get(a.address) : null;
    // Compact only the Boss's hires in their cubicle. Keep the full label and
    // click width, and leave the lead, unrelated desks and Swarm alone.
    const hire = this.wide && a ? this.teamNow?.staff.get(a.address) : null;
    const compact = hire && hire.tab.id === c.tab.id && this.bossAddrs.has(hire.boss);
    const { deskW, deskH } = compact ? SMALL : z;
    const focused = a ? a.focused : d.pane.focused;
    const id = `desk-${a ? a.address : d.pane.pane}`;
    const shown = activity(id, a?.status, t, R.card);
    const terminal = a?.address ?? d.pane?.terminal ?? null;
    const picked = this.wide && terminal !== null && terminal === this.selected;
    // Wide, a desk with a terminal in a pane can be dragged to another tab's
    // Add desk; a boss stays in its Boss tab, where it is found.
    const movable = this.wide && Boolean(terminal && d.pane) && !this.bossAddrs.has(terminal);
    const held = this.drag?.moved && this.drag.terminal === terminal;
    const line = (h, size) => div().h(h).max_w(z.slot).px(4).flex().items_center().text_size(size).rounded(R.tag);
    // Wide, in a room on several branches: the one this desk's terminal is on.
    const branch = this.wide && (row.branches?.length ?? 0) > 1 ? d.pane?.branch ?? null : null;
    const tag = (text) => line(z.label, z.text - 1.5).px(6)
      .when(!!gs, el => gs.pill(el, { danger: true, radius: 8 }))
      .when(!gs, el => el.bg(TAG))
      .font_bold().text_color("#fff0e6").child(div().min_w(0).truncate().child(text));
    const name = line(z.label, z.text)
      .when(!!gs, el => gs.pill(el.px(6), { active: focused, radius: 8 }))
      .when(!gs, el => el.bg(withAlpha(this.bk.shade, "b8")))
      .text_color(focused ? t.accent : a ? t.foreground : t.muted)
      .child(div().min_w(0).truncate().child(deskLabel(d) || " "));
    // The sidebar has room for one line: who, or that they wait for you. Wide,
    // both: the name, then the status and for how long (an empty desk: where).
    const lines = [];
    if (!this.wide) lines.push(a?.status === "blocked" ? tag("NEEDS YOU") : name);
    else {
      const state = deskState(a, c.tab, this.now);
      const tone = { working: mixHex(t.working, "#ffffff", 0.3), done: t.done }[state?.status] ?? t.dim;
      // Working and done say so with the mark and the desk's glow: the line keeps
      // the time, which is what a slot this narrow has room for.
      const mark = { working: "● ", done: "✓ " }[state?.status] ?? "";
      const since = mark ? state.text.split(" · ").slice(1).join(" · ") : "";
      // An empty desk's folder, unless it is the space's own (the rug says that).
      const path = shortPath(d.pane?.cwd);
      if (branch) {
        lines.push(name, line(z.label - 4, z.text - 2).gap(3).text_color(t.muted)
          .child(svg("mods/office-chrome/branch.svg").size(9).flex_none().text_color(t.dim))
          .child(div().min_w(0).truncate().child(branch.split("/").pop())));
      } else lines.push(name);
      lines.push(state?.status === "blocked" ? tag(state.text.replace("Needs you", "NEEDS YOU"))
        : line(z.label - 3, z.text - 1.5).text_color(a ? tone : t.dim)
          .child(div().min_w(0).truncate().child(a ? `${mark}${since || state.text}` : path && path !== this.roots.get(space.id) ? path : " ")));
    }
    return v_flex()
      .id(id)
      .relative()
      .w(z.slot)
      .flex_none()
      .items_center()
      .gap(1)
      .rounded(gs ? 12 : R.card)
      .when(!!gs, el => el.pb(3).overflow_hidden()
        .bg(picked ? "#f7ca8322" : "#ffffff10")
        .border(1).border_color(picked ? "#f7ca83cc" : gs.edge)
        .child(gs.topRim(10)))
      .cursor_pointer()
      .hover((s) => gs ? s.bg(picked ? "#f7ca832e" : gs.hover).border_color(picked ? "#ffdda3" : gs.rim) : s.bg(t.hover))
      .tooltip(`${deskTip({ agent: a, pane: d.pane, space, tab: c.tab })}${branch ? `\nBranch: ${branch}` : ""}\n${this.wide && terminal ? "Click: their terminal in a window · Double-click: go there · " : ""}${movable ? "Drag to another tab's Move here: move it there · " : ""}Right-click: menu${terminal ? " · Middle-click: peek" : ""}`)
      .when(this.wide, (el) => el
        .on_mouse_down("left", () => {
          this.drag = movable ? { terminal, pane: d.pane.pane, tab: c.tab.id, space: space.id, machine: space.machine ?? null, name: deskLabel(d) || "the desk", moved: false } : null;
        })
        .on_mouse_move((_e, cx) => this.dragOver(terminal, cx)))
      .when(held, (el) => el.opacity(0.4))
      .on_click((e, cx) => {
        if (held) return;
        // In the panel a click picks them (the desk window opens); a double-click, or a click in the sidebar, goes there.
        if (this.wide && terminal && e.click_count < 2) return this.pick(terminal, cx);
        if (this.wide) this.closeDesk();
        reach(a, space, c.tab, d.pane, terminal);
      })
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.menu("pane", { ...(d.pane ? { pane: d.pane.pane } : {}), ...(terminal ? { terminal } : {}) });
      })
      .on_mouse_down("middle", (_e, cx) => {
        cx.stop_propagation();
        if (terminal) this.openDesk(terminal);
      })
      .children(shown.under)
      .child(deskFigure(`fig-${a ? a.address : d.pane.pane}`, a && LOOKS[job] ? job : null, a?.status, deskW, deskH, t, { hat: this.hat, still: shared(FX_OFF) === true }))
      .children(lines)
      .children(shown.over)
      .children(d.pane ? this.fx.at(`pane:${d.pane.pane}`, { x: Math.round((z.slot - deskW) / 2 + (deskW * 22) / 36), top: Math.round(deskH * 0.7) }) : [])
      .when(picked && !gs, (el) => el.child(div().absolute().top(-4).left(-4).right(-4).bottom(-4).rounded(R.card + 4).border(2).border_color(t.accent)));
  }

  // Desks the way the tab is split: a row for side by side, a column for stacked.
  arranged(node, byId, row, c, roles, t) {
    if (node.pane) return this.desk(row, c, byId.get(node.pane), roles, t);
    return (node.dir === "across" ? h_flex() : v_flex()).gap(this.z.gap).items_start()
      .children(node.children.map((child) => this.arranged(child, byId, row, c, roles, t)));
  }

  // A spot taped out on the floor, `w` x `h` (even): an L of tape at each
  // corner and a "+" in the middle, in `ink`; lit with `lit` under the pointer.
  spot(id, w, h, ink, fill, lit) {
    const arm = Math.min(8, Math.floor(Math.min(w, h) / 3));
    const plus = Math.min(12, Math.floor(Math.min(w, h) / 2.5)) & ~1;
    const bar = (left, top, bw, bh) => div().absolute().left(left).top(top).w(bw).h(bh).bg(ink);
    return div().id(id).relative().w(w).h(h).flex_none().rounded(R.tag).bg(fill).hover((s) => s.bg(lit))
      .child(bar(0, 0, arm, 2)).child(bar(0, 0, 2, arm))
      .child(bar(w - arm, 0, arm, 2)).child(bar(w - 2, 0, 2, arm))
      .child(bar(0, h - 2, arm, 2)).child(bar(0, h - arm, 2, arm))
      .child(bar(w - arm, h - 2, arm, 2)).child(bar(w - 2, h - arm, 2, arm))
      .child(bar((w - plus) / 2, (h - 2) / 2, plus, 2)).child(bar((w - 2) / 2, (h - plus) / 2, 2, plus));
  }

  // Wide, while a desk from another tab of the same machine is dragged: a spot
  // taped out on the floor at a desk's size, in the accent, to drop it on (it
  // moves into this tab). Adding a desk is the "+" on the cubicle's name row.
  // Returns { el, w } (the cubicle sizes itself by it), else null.
  ghost(row, c, t) {
    const z = this.z;
    const { space } = row;
    const takes = (drag) => Boolean(drag?.moved && !this.moving && drag.tab !== c.tab.id && drag.machine === (space.machine ?? null));
    if (!c.desks.some((d) => d.pane) || !takes(this.drag)) return null;
    const to = { tab: c.tab.id, space: space.id, where: `${space.name} › ${c.tab.name}` };
    const el = v_flex()
      .id(`ghost-${c.tab.id}`)
      .w(z.slot)
      .flex_none()
      .items_center()
      .gap(1)
      .tooltip("Drop the desk here to move it to this tab")
      .on_mouse_move((_e, cx) => this.dragOver(`ghost-${c.tab.id}`, cx))
      .on_mouse_up("left", (_e, cx) => {
        const from = this.drag;
        if (!takes(from)) return;
        cx.stop_propagation();
        this.drag = null;
        this.moveDesk(from, to, cx);
      })
      .child(div().w(z.slot).h(z.deskH).flex().flex_col().items_center().justify_end().pb(2)
        .child(this.spot(`ghost-spot-${c.tab.id}`, z.deskW, z.deskH - 4, t.accent, withAlpha(t.accent, "1f"), withAlpha(t.accent, "3d"))))
      .child(div().h(z.label).px(4).flex().items_center().text_size(z.text).text_color(t.accent).child("Move here"));
    return { el, w: z.slot };
  }

  // The cubicle under the pointer, for its "+" (Add desk): redrawn only when it changes.
  hoverCubicle(id, on, cx) {
    const next = on ? id : this.hoverTab === id ? null : this.hoverTab;
    if (next === this.hoverTab) return;
    this.hoverTab = next;
    cx.notify();
  }

  cubicle(row, c, roles, color, tree, t) {
    const z = this.z, gs = this.glass;
    const m = row.space.machine ?? null;
    const here = row.space.active && c.tab.active;
    // Dragging a desk, the place to drop it goes beside a split that has room,
    // else after the desks, counted as one of them.
    const ghost = this.wide ? this.ghost(row, c, t) : null;
    // Add desk splits beside the tab's last pane; shown on the cubicle under the pointer.
    const adding = this.wide && this.hoverTab === c.tab.id && !this.drag?.moved ? c.desks.filter((d) => d.pane).map((d) => d.pane).pop() ?? null : null;
    const beside = Boolean(tree && ghost) && treeWidth(tree) < this.most;
    const loose = [...(tree ? c.desks.filter((d) => !d.pane) : c.desks), ...(ghost && !beside ? [{ ghost }] : [])];
    const cols = tree
      ? Math.max(treeWidth(tree) + (beside ? 1 : 0), Math.min(loose.length, this.most))
      : Math.min(this.most, deskColumns(loose.length));
    const lines = [];
    const step = tree ? this.most : cols;
    for (let i = 0; i < loose.length; i += step) lines.push(loose.slice(i, i + step));
    const byId = new Map(c.desks.filter((d) => d.pane).map((d) => [localId(d.pane.pane, m), d]));
    const split = tree ? this.arranged(tree, byId, row, c, roles, t) : null;
    // As wide as its widest row: a slot a desk, Add desk its own width.
    const across = (items) => items.reduce((sum, d) => sum + (d.ghost ? d.ghost.w : z.slot), 0) + Math.max(0, items.length - 1) * z.gap;
    const splitW = tree ? treeWidth(tree) * z.slot + (treeWidth(tree) - 1) * z.gap + (beside ? z.gap + ghost.w : 0) : 0;
    const width = Math.max(splitW, ...lines.map(across));
    return v_flex()
      .id(`cubicle-${c.tab.id}`)
      .flex_none()
      .px(this.wide ? 5 : 4)
      .pb(this.wide ? 5 : 4)
      .gap(z.gap)
      .relative()
      .rounded(gs ? 14 : R.card)
      .when(!!gs, el => el.overflow_hidden().bg(here ? "#ffffff15" : "#ffffff0b").border(1)
        .border_color(this.hoverTab === c.tab.id ? gs.rim : here ? "#f7ca8399" : gs.edge)
        .child(gs.topRim(12)))
      .when(!gs, el => el.bg(withAlpha(this.bk.shade, "70"))
        // A faint line of the space's neon; the tab you are in lit in it, breathing
        // (its name in amber; amber's bright frame stays the picked desk's).
        .border(1).border_color(here ? "#00000000" : withAlpha(neonColor(color), "2e")))
      .when(here && !gs, (el) => el.children(neonFrame(`cubicle-neon-${c.tab.id}`, color, R.card, { alpha: "b3", still: shared(FX_OFF) === true })))
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.menu("tab", { id: c.tab.id, space: row.space.id });
      })
      .when(this.wide, (el) => el.on_hover((on, cx) => this.hoverCubicle(c.tab.id, on, cx)))
      // Its name; wide, under the pointer, a small taped "+" at the end of the
      // row: Add desk, a split beside the tab's last pane (the Office add popup).
      .child(h_flex().w(width).h(this.wide ? 16 : z.text + 4).gap(4).items_center()
        .child(div().flex_1().min_w(0).pt(1).truncate().text_size(z.text).text_color(here ? t.accent : t.muted).child(c.tab.name))
        .when(Boolean(adding), (el) => el.child(this.spot(`add-desk-${c.tab.id}`, 16, 16, withAlpha(TAPE, "cc"), withAlpha(this.bk.shade, "99"), withAlpha(TAPE, "40"))
          .cursor_pointer().tooltip("Add a desk: split this tab with a terminal or an agent")
          .on_click(() => this.add({ mode: "pane", space: row.space.id, tab: c.tab.id, pane: adding.pane, cwd: adding.cwd ?? null, machine: m, where: `${row.space.name} › ${c.tab.name}` })))))
      .when(Boolean(split), (el) => el.child(beside ? h_flex().gap(z.gap).items_start().child(split).child(ghost.el) : split))
      .children(lines.map((line) => h_flex().gap(z.gap).children(line.map((d) => (d.ghost ? d.ghost.el : this.desk(row, c, d, roles, t))))))
      .children(this.fx.at(`tab:${c.tab.id}`, { bottom: 4 }));
  }

  // A rug per space; one where someone works or waits shows it as a desk does,
  // with a count in its corner. Its worktrees' rooms (row.kids, worktrees.js)
  // right under it, on a line from it as Spaces lists them: in its colour,
  // fainter, a branch where the number goes (`parent`: the room it is under).
  // Its terminals on several branches: how many, and each desk says its own.
  rug(row, roles, colors, trees, t, parent = null) {
    const gs = this.glass;
    const color = spaceColor(t, colors, (parent ?? row).space.id);
    const branches = this.branches?.get(row.space.id) ?? [];
    const several = branches.length > 1;
    const room = { ...row, branches };
    const staff = row.tabs.flatMap((c) => c.desks.filter((d) => d.agent).map((d) => d.agent));
    const status = urgent(staff);
    const count = staff.filter((a) => a.status === status).length;
    const shown = activity(`rug-${row.space.id}`, status, t, R.room);
    const hot = this.hot === row.space.id;
    const flow = this.wide ? this.bossFlow(row.space.id) : null;
    const rug = v_flex()
      .id(`rug-${row.space.id}`)
      .relative()
      .flex_none()
      .px(this.wide ? 8 : 6)
      .pt(this.wide ? 5 : 3)
      .pb(this.wide ? 8 : 6)
      .gap(this.wide ? 7 : 5)
      .rounded(gs ? 15 : R.room)
      .when(!!gs, el => el.overflow_hidden().bg(hot ? gs.hover : gs.card).border(1)
        .border_color(hot ? withAlpha(neonColor(color), "b8") : withAlpha(neonColor(color), parent ? "40" : "6e"))
        .child(gs.topRim(16)))
      .when(!gs, el => el.bg(withAlpha(color, parent ? (hot ? "2e" : "17") : hot ? "3a" : "24")))
      .on_hover((hov) => hoverSpace(row.space.id, hov))
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.menu("space", { id: row.space.id });
      })
      .when(!!gs, el => el.child(div().absolute().top(0).left(0).right(0).bottom(0).rounded(15)
        .bg(withAlpha(color, parent ? "0e" : "16"))))
      .child(dropShadow(gs ? 15 : R.room))
      .children(shown.under)
      .child(h_flex().h(this.wide ? 18 : 15).gap(6).items_center()
        // Wide, its room number in neon in its colour: the number on its door in
        // Spaces; a worktree's room, a branch, as its line in Spaces.
        .child(this.worktrees[row.space.id]
          ? div().id(`rug-tree-${row.space.id}`).flex_none()
            .tooltip(parent ? `A worktree of ${parent.space.name}'s repo: a space of its own, with no room number` : "Worktree · no room number")
            .child(svg("mods/office-chrome/branch.svg").size(this.wide ? 13 : 11).text_color(neonColor(color)))
          : this.wide && this.roomNo[row.space.id]
          ? neonSign(`rug-no-${row.space.id}`, this.roomNo[row.space.id], color, 2, { still: shared(FX_OFF) === true }).id(`rug-no-${row.space.id}`)
            .tooltip(`Room ${this.roomNo[row.space.id]}: the same number is on its door in Spaces`)
          : div().size(7).flex_none().rounded(2).bg(color))
        .child(div().min_w(0).truncate().text_size(this.wide ? 12.5 : 11).font_semibold().text_color(t.foreground).child(row.space.name))
        .child(div().id(`rug-where-${row.space.id}`).flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim)
          .when(this.wide && several, (el) => el.tooltip(`Its terminals are on ${branches.length} branches:\n${branches.join("\n")}`))
          .child(!this.wide ? "" : several ? [row.space.machine, `${branches.length} branches`].filter(Boolean).join(" · ") : where(row.space)))
        .when(status === "blocked", (el) => el.child(div().flex_none().px(6)
          .when(!!gs, e => gs.pill(e, { danger: true, radius: 8 }))
          .when(!gs, e => e.rounded(R.tag).bg(TAG))
          .text_size(10).font_bold().text_color("#ffffff")
          .child(`! ${count} need${count === 1 ? "s" : ""} you`)))
        .when(status === "working", (el) => el.child(div().flex_none().text_size(10).text_color(mixHex(t.working, "#ffffff", 0.3))
          .child(`● ${count} working`)))
        .when(this.wide, (el) => el.child(this.button(`add-tab-${row.space.id}`, "+ Tab", "New tab: a terminal or an agent", t,
          () => this.add({ mode: "tab", space: row.space.id, machine: row.space.machine ?? null, where: row.space.name })))))
      .when(Boolean(flow), (el) => el.child(h_flex().gap(6).items_center()
        .child(div().flex_none().text_size(10).font_semibold().text_color(t.muted).child("BOSS"))
        .child(this.flowNotes(`rug-${row.space.id}`, flow, t, true))))
      .child(h_flex().flex_wrap().items_start().gap(this.wide ? 8 : 6)
        .children(row.tabs.map((c) => this.cubicle(room, c, roles, color, trees.get(c.tab.id) ?? null, t))))
      // Its edge a thin tube of its neon, breathing; glowing more under the
      // pointer. While someone works or waits there, the frames of that (activity) take over.
      .when(!status && !gs, (el) => el.children(neonFrame(`rug-neon-${row.space.id}`, color, R.room, { alpha: parent ? (hot ? "99" : "4d") : hot ? "b3" : "66", still: shared(FX_OFF) === true })))
      .children(shown.over)
      .children(this.fx.at(`space:${row.space.id}`, { bottom: 8 }));
    if (parent || !row.kids?.length) return rug;
    return v_flex().flex_none().gap(this.wide ? 6 : 4).child(rug)
      .child(v_flex().flex_none().gap(this.wide ? 6 : 4).ml(this.wide ? 12 : 8).pl(this.wide ? 10 : 8)
        .border_l(1).border_color(withAlpha(neonColor(color), "59"))
        .children(row.kids.map((kid) => this.rug(kid, roles, colors, trees, t, row))));
  }

  // The groups you made yourself (see groups.js).
  groups() {
    return loadGroups(shared("office.groups"));
  }

  // A group is a band with its name and counts, then the rugs of the spaces in
  // it, exactly as they would be on their own. It holds nothing else: making it,
  // naming it and picking its spaces is yours, not worked out from folders.
  groupBand(part, roles, colors, trees, t) {
    const g = part.band, gs = this.glass;
    const all = part.rows.flatMap((row) => [row, ...(row.kids ?? [])]);
    const staff = all.flatMap((row) => row.tabs.flatMap((c) => c.desks.filter((d) => d.agent).map((d) => d.agent)));
    const status = urgent(staff);
    const count = staff.filter((a) => a.status === status).length;
    return v_flex()
      .id(`group-${g.id}`)
      .flex_none()
      .gap(this.wide ? 8 : 6)
      // Its band edged in a cyan tube that holds still (the rugs under it breathe).
      .child(h_flex().relative().h(this.wide ? 26 : 22).gap(7).items_center().px(4)
        .rounded(gs ? 13 : R.card)
        .when(!!gs, el => el.bg(gs.bar).border(1).border_color(gs.edge)
          .child(div().absolute().top(0).left(12).right(12).h(1).bg("#ffffff30")))
        .when(!gs, el => el.bg(withAlpha(this.bk.shade, "99")))
        .when(!gs, el => el.children(neonFrame(`group-neon-${g.id}`, GROUP_NEON, R.card, { breathe: false, alpha: "66" })))
        .child(div().id(`group-fold-${g.id}`).size(14).flex_none().flex().items_center().justify_center()
          .cursor_pointer().hover((s) => s.opacity(0.7))
          .tooltip(g.folded ? "Show its spaces" : "Fold its spaces away")
          .on_click((_e, cx) => this.foldGroup(g.id, cx))
          .child(svg(`mods/office-chrome/chevron-${g.folded ? "right" : "down"}.svg`).size(10).flex_none().text_color(t.muted)))
        .child(div().min_w(0).truncate().text_size(this.wide ? 13 : 11.5).font_semibold().text_color(t.foreground).child(g.name))
        .child(div().flex_none().px(6)
          .when(!!gs, e => gs.pill(e, { radius: 8 }))
          .when(!gs, e => e.rounded(R.control).bg(withAlpha(t.muted, "33")))
          .text_size(9.5).text_color(t.foreground)
          .child(roomCount(part.rows.length, all.length - part.rows.length)))
        .child(div().flex_1().min_w(0))
        .when(status === "blocked", (el) => el.child(div().flex_none().px(6)
          .when(!!gs, e => gs.pill(e, { danger: true, radius: 8 }))
          .when(!gs, e => e.rounded(R.tag).bg(TAG))
          .text_size(10).font_bold()
          .text_color("#ffffff").child(`! ${count} need${count === 1 ? "s" : ""} you`)))
        .when(status === "working", (el) => el.child(div().flex_none().text_size(10).text_color(mixHex(t.working, "#ffffff", 0.3))
          .child(`\u25cf ${count} working`)))
        .child(this.button(`group-edit-${g.id}`, officeIcon("edit", t.muted, 13), "Rename this group, or change its spaces", t, () => openGroupDialog(g.id)))
        .child(this.button(`group-drop-${g.id}`, officeIcon("close", t.muted, 13), "Delete the group (the spaces stay)", t, () => this.dropGroup(g.id))))
      .when(!g.folded, (el) => el.child(v_flex().flex_none().gap(this.wide ? 10 : 8).pl(this.wide ? 12 : 8)
        .border_l(1).border_color(withAlpha(t.muted, "2e"))
        .children(part.rows.map((row) => this.rug(row, roles, colors, trees, t)))));
  }

  foldGroup(id, cx) {
    this.groupFolds.toggle(id);
    cx.notify();
  }

  dropGroup(id) {
    saveGroups(this.groups().filter((g) => g.id !== id), setShared);
  }

  setSidebarFilter(filter, cx) {
    this.sidebarFilter = filter;
    localStorage.setItem("office.sidebarFilter", filter);
    cx.notify();
  }

  focusNextBlocked(deck, all) {
    const entries = deck.flatMap((part) => part.rows.flatMap((r) => r.staff
      .filter((d) => d.agent?.status === "blocked")
      .map((d) => ({ space: r.space, ...d }))));
    if (entries.length) {
      const focusedIdx = entries.findIndex((e) => e.agent.focused);
      const cur = focusedIdx >= 0 ? focusedIdx : entries.findIndex((e) => e.agent.address === this.sidebarBlockedAddr);
      const next = entries[(cur + 1) % entries.length];
      this.sidebarBlockedAddr = next.agent.address;
      reach(next.agent, next.space, next.tab, next.pane, next.agent.address);
      return;
    }
    const blocked = (all ?? []).filter((a) => a.status === "blocked");
    if (!blocked.length) return;
    const focusedIdx = blocked.findIndex((a) => a.focused);
    const cur = focusedIdx >= 0 ? focusedIdx : blocked.findIndex((a) => a.address === this.sidebarBlockedAddr);
    const next = blocked[(cur + 1) % blocked.length];
    this.sidebarBlockedAddr = next.address;
    run("agent.focus", { terminal: next.address });
  }

  // Snapshot reads subscribe this view to Herdr's existing focus updates. Only an
  // observed, model-backed desk changes the pair; a click never rotates it.
  observeDesk(f, model) {
    const desk = resolveDesk(f, model);
    if (desk && desk.key !== this.deskNow?.key) {
      this.deskBefore = this.deskNow;
      this.deskNow = desk;
    }
    const previous = this.deskBefore;
    if (!previous) return null;
    const target = resolveDesk(previous, model);
    return { from: desk?.key, to: previous, label: target?.key === previous.key ? target.label : previous.label,
      enabled: !!desk && target?.key === previous.key };
  }

  backToDesk(action) {
    if (!action?.enabled || this.deskBefore?.key !== action.to.key || this.deskNow?.key !== action.from
      || away() || find(layout(), "sidebar")?.hidden) return;
    const model = { sp: spaces(), ps: panes(), live: agents(), terms: terminals() ?? [], hosts: machines };
    if (resolveDesk(focused(), model)?.key !== action.from || resolveDesk(action.to, model)?.key !== action.to.key) return;
    run("pane.focus", { pane: action.to.pane });
  }

  backControl(action, t, compact) {
    const tip = `Back to last desk: ${action.label}` + (action.enabled ? "" : " (unavailable)");
    return h_flex().id("sidebar-back-desk").h(24).flex_none().px(5).gap(5).items_center().rounded(R.control)
      .role("button").accessibility_label(tip).tooltip(tip).disabled(!action.enabled)
      .text_color(action.enabled ? t.foreground : t.dim)
      .when(action.enabled, el => el.cursor_pointer().hover(s => s.bg(t.hover)).on_click(() => this.backToDesk(action)))
      .child(officeIcon("left", action.enabled ? t.accent : t.dim, 14))
      .when(!compact, el => el.child(div().flex_none().text_size(10.5).child("Back to last desk"))
        .child(div().flex_1().min_w(0).truncate().text_size(10).text_color(t.dim).child(action.label)));
  }

  // The sidebar's list: one row per agent — its face, name and role, its status
  // and for how long, then the space and tab it sits in. Spaces in a group are
  // banded under its name (folded, its rows go too); the rest follow as they come.
  list(deck, roles, all, t, cx, back) {
    const now = (this.now = Date.now());
    const n = tally(all);
    const sidebar = this.glass?.sidebar;
    const sf = SIDEBAR_FILTERS.some(([k]) => k === this.sidebarFilter) ? this.sidebarFilter : "all";
    const filtered = filterDeck(deck, sf);
    const activeCount = deck.flatMap((part) => part.rows.filter((r) => r.space?.active).flatMap((r) => r.staff)).length;
    const sfCounts = { all: all.length, blocked: n.blocked, working: n.working, space: activeCount };
    const reflect = this.reflect ?? (() => (el) => el);
    const emptyHint = !deck.length ? "Nobody in yet. Open a space to start."
      : { blocked: "Nobody needs you right now.", working: "Nobody at work right now.", space: "No agents in the active space." }[sf]
      ?? "No matching agents.";
    const row = ({ space }, { agent: a, tab, pane }) => {
      const job = roles.get(a.address);
      const src = portraitPath(job);
      const state = deskState(a, tab, now);
      const tone = state?.status === "working" ? mixHex(t.working, "#ffffff", 0.3) : t[state?.status] ?? t.dim;
      const hot = this.hot === space.id;
      return h_flex().id(`agent-${a.address}`).flex_none().h(sidebar?.agentHeight ?? 30).px(6).gap(6).items_center()
        .cursor_pointer()
        .when(!!this.glass, el => this.glass.sidebarRow(el, false, hot))
        .when(!this.glass, el => el.rounded(R.card).hover(s => s.bg(t.hover)).when(hot, box => box.bg(withAlpha(t.accent, "22"))))
        .map(this.reflect(`agent-${a.address}`, { radius: sidebar?.radius, hover: hov => hoverSpace(space.id, hov) }))
        .tooltip(`${deskTip({ agent: a, pane, space, tab })}\nClick: go to its terminal · Right-click: menu · Middle-click: peek`)
        .on_click(() => reach(a, space, tab, pane, a.address))
        .on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          this.menu("pane", { ...(pane ? { pane: pane.pane } : {}), terminal: a.address });
        })
        .on_mouse_down("middle", (_e, cx) => {
          cx.stop_propagation();
          this.openDesk(a.address);
        })
        .child(div().relative().size(22).flex_none().rounded(R.control).overflow_hidden().border(1).border_color(t[state?.status] ?? t.dim).bg(this.glass?.raised ?? t.raised)
          .when(Boolean(src), (el) => el.child(lively(image(src).absolute().top(0).left(0).size(20), `agent-face-${a.address}`, state?.status))))
        .child(v_flex().flex_1().min_w(0).gap(0)
          .child(div().min_w(0).truncate().text_size(11.5).text_color(t.foreground).child(deskLabel({ agent: a }) || "Agent"))
          .child(div().min_w(0).truncate().text_size(10).text_color(t.dim)
            .child(`${space.name} › ${tab.name}`)))
        .children(this.fx.at(`pane:${a.pane}`, { x: 17, bottom: 3, scale: 0.5 }))
        .child(state?.status === "blocked"
          ? div().flex_none().px(5).rounded(R.tag).bg(TAG).text_size(9.5).font_bold().text_color("#fff0e6").child("NEEDS YOU")
          : div().flex_none().text_size(10).text_color(tone).child(state ? state.text : "Terminal"));
    };
    const band = (part) => {
      const staff = part.rows.flatMap((r) => r.staff.map((d) => d.agent));
      const status = urgent(staff);
      const count = staff.filter((a) => a.status === status).length;
      return v_flex().flex_none().gap(1)
      .child(h_flex().id(`agent-group-${part.band.id}`).relative().h(22).px(6).gap(6).items_center().rounded(sidebar?.radius ?? R.card)
        .when(!!this.glass, (el) => el.overflow_hidden().bg(this.glass.bar).border(1).border_color(this.glass.edge)
          .child(div().absolute().top(0).left(10).right(10).h(1).bg("#ffffff2b")))
        .when(!this.glass, (el) => el.bg(withAlpha(this.bk.shade, "99"))
          .children(neonFrame(`agent-group-neon-${part.band.id}`, GROUP_NEON, R.card, { breathe: false, alpha: "59" })))
        .child(div().size(12).flex_none().flex().items_center().justify_center().cursor_pointer()
          .hover((s) => s.opacity(0.7))
          .tooltip(part.band.folded ? "Show its agents" : "Fold its agents away")
          .on_click((_e, cx) => this.foldGroup(part.band.id, cx))
          .child(svg(`mods/office-chrome/chevron-${part.band.folded ? "right" : "down"}.svg`).size(9).flex_none().text_color(t.dim)))
        .child(div().min_w(0).truncate().text_size(10.5).font_semibold().text_color(t.foreground).child(part.band.name))
        .child(div().flex_1())
        .when(status === "blocked", (el) => el.child(div().flex_none().px(5).rounded(R.tag).bg(TAG).text_size(9.5).font_bold()
          .text_color("#ffffff").child(`! ${count}`)))
        .when(status === "working", (el) => el.child(div().flex_none().text_size(10).text_color(mixHex(t.working, "#ffffff", 0.3))
          .child(`\u25cf ${count}`)))
        .child(div().flex_none().text_size(10).text_color(t.dim).child(String(staff.length))))
      .when(!part.band.folded, (el) => el.child(v_flex().flex_none().pl(10).gap(sidebar?.rowGap ?? 0)
        .children(part.rows.flatMap((r) => r.staff.map((d) => row(r, d))))));
    };
    return v_flex().id("office-agent-list").relative().size_full().min_h(0).text_size(11.5)
      .when(!!this.glass, el => el.bg(this.glass.sidebar.shade))
      .when(this.fxLoad === true, (el) => el.children(this.fx.preload()))
      .child(h_flex().h(28).flex_none().pl(16).pr(12).gap(6).items_center().bg(this.glass?.bar ?? panelChrome(t)).text_size(11.5).text_color(t.dim)
        .when(!!this.glass, (el) => el.border_b(1).border_color(this.glass.rule))
        .child(div().flex_none().font_semibold().text_color(t.foreground).child("Office Agent"))
        .child(div().flex_1())
        .when(n.blocked > 0, (el) => el.child(div().id("sidebar-needs-you").flex_none().px(5).py(1).rounded(this.glass ? 8 : R.tag)
          .text_color(t.blocked).font_semibold().cursor_pointer()
          .hover((s) => s.bg(this.glass ? this.glass.hover : withAlpha(t.blocked, "22")))
          .role("button").accessibility_label("Jump to next agent needing you")
          .tooltip(n.blocked === 1 ? "Jump to the agent needing you" : `Cycle ${n.blocked} agents needing you`)
          .on_click(() => this.focusNextBlocked(deck, all))
          .child(`${n.blocked} need${n.blocked === 1 ? "s" : ""} you ·`)))
        .child(div().flex_none().text_size(10.5).child(`${n.working}/${all.length} at work · ${this.time}`)))
      .child(this.wall(cx))
      .child(h_flex().id("sidebar-filters").h(26).flex_none().px(8).gap(3).items_center()
        .bg(this.glass?.bar ?? panelChrome(t))
        .border_b(1).border_color(this.glass?.rule ?? t.border)
        .children(SIDEBAR_FILTERS.map(([key, label]) => {
          const on = sf === key;
          const count = sfCounts[key] ?? 0;
          return h_flex().id(`sidebar-filter-${key}`).h(20).px(5).gap(3).flex_none().items_center().rounded(this.glass ? 8 : R.control)
            .text_size(10)
            .border(1).border_color(on ? (this.glass ? this.glass.focus : t.accent) : "#00000000")
            .text_color(on ? t.foreground : t.muted)
            .when(on, (el) => el.font_semibold().bg(this.glass?.selected ?? withAlpha(t.accent, "26")))
            .cursor_pointer().hover((s) => s.bg(this.glass?.hover ?? t.hover).text_color(t.foreground))
            .map(reflect(`sidebar-filter-${key}`, { radius: this.glass ? 8 : R.control }))
            .role("button").accessibility_label(`${label}: ${count}`).tooltip(`${label}: ${count}`)
            .on_click((_e, cx) => this.setSidebarFilter(key, cx))
            .child(label)
            .when(key === "blocked" && count > 0, (el) => el.child(div().text_size(9.5).font_bold().text_color(t.blocked).child(String(count))));
        })))
      .when(!!back, el => el.child(this.backControl(back, t, false)))
      .child(v_flex().id("office-agent-rows").flex_1().min_h(0).px(8).pt(4).pb(SIDEBAR_MASCOTS_H).gap(sidebar?.rowGap ?? 1).bg(props()?.aurora === true ? "#00000000" : withAlpha(t.canvas, "d9")).overflow_y_scrollbar()
        .children(filtered.flatMap((part) => (part.band ? [band(part)] : part.rows.flatMap((r) => r.staff.map((d) => row(r, d))))))
        .when(!filtered.length, (el) => el.child(div().p(8).text_size(11.5).text_color(t.dim).child(emptyHint))));
  }

  // A rail too narrow for the list: one face per agent, framed in its status colour.
  rail(plan, roles, t, back) {
    const seated = plan.flatMap((row) => row.tabs.flatMap((c) => c.desks.filter((d) => d.agent).map((d) => d.agent)));
    return v_flex().id("office-rail").size_full().min_h(0).items_center().gap(4).py(6).overflow_y_scrollbar()
      .when(!!back, el => el.child(this.backControl(back, t, true)))
      .children(seated.map((a) => {
        const src = portraitPath(roles.get(a.address));
        return div().id(`face-${a.address}`).size(30).flex_none().rounded(R.card).overflow_hidden().border(2).border_color(t[a.status] ?? t.dim)
          .when(!!this.glass, el => el.bg(this.glass.sidebar.row).hover(s => s.bg(this.glass.sidebar.rowHover)))
          .cursor_pointer().tooltip(deskLabel({ agent: a }))
          .on_click(() => reach(a, null, null, null, a.address))
          .when(Boolean(src), (el) => el.child(image(src).size(26)))
          .map(this.reflect(`face-${a.address}`));
      }));
  }

  // Run the usage collector (a Node script reading the CLIs' own session logs on this
  // machine) and share the result, when it changed. Silent when node or the logs are absent.
  // `fresh` (the Usage window's refresh button) skips the quota caches.
  collectUsage(cx, fresh = false) {
    // A slow run (agy's probe, big logs) can outlast the interval: never two at once.
    // A refresh asked for meanwhile runs right after it.
    if (this.collecting) { if (fresh) this.freshAgain = true; return; }
    this.collecting = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("node", fresh ? [COLLECTOR, "--fresh"] : [COLLECTOR], { timeout: 50000 }).catch(() => null);
        if (!r || r.code !== 0 || !r.stdout) return;
        let data;
        try { data = JSON.parse(r.stdout); } catch { return; }
        const d = new Date();
        const p = (n) => String(n).padStart(2, "0");
        const today = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
        // The signature covers limits too (a reset, an agy probe moves on its own) and
        // the date, so the bar's "today" turns over at midnight even when nothing moved.
        const sig = (x, day) => JSON.stringify([x?.schema ?? 1, x?.days ?? null, x?.limits ?? null, day]);
        if (sig(shared(USAGE_KEY), this.usageDay) === sig(data, today)) return;
        this.usageDay = today;
        setShared(USAGE_KEY, data);
        setShared(USAGE_BAR, usageBar(data, today));
        cx.notify();
      } finally {
        this.collecting = false;
        // The window's spinner stops on this, whether or not any number moved.
        if (fresh) setShared(USAGE_DONE, Date.now());
        if (this.freshAgain) { this.freshAgain = false; this.collectUsage(cx, true); }
      }
    });
  }

  // Shared writes re-render every mod; that is how the Usage window's refresh reaches the sidebar.
  syncUsageAsk(cx) {
    const ask = shared(USAGE_ASK) ?? null;
    if (ask === this.usageAsked) return;
    this.usageAsked = ask;
    this.collectUsage(cx, true);
  }

  // Who wears which role, for the faces in Spaces: shared only when it changes.
  shareFaces(roles) {
    const faces = Object.fromEntries([...roles].filter(([, job]) => job));
    const key = JSON.stringify(faces);
    if (key === this.faces) return;
    this.faces = key;
    if (JSON.stringify(shared("office.faces") ?? null) !== key) setShared("office.faces", faces);
  }

  // Herdr's menu for a pane, a tab or a space, on an office card (office-menu).
  menu(tab, target) {
    openOverlay({ mod: "office-menu", kind: "popup", frame: "none", width: 230, height: tab === "pane" && target?.terminal ? 380 : 260, props: { tab, target, frameless: true } });
  }

  // The Office add popup: a new tab or desk, with a shell or an agent.
  add(spec) {
    openOverlay({ mod: "office-menu", kind: "popup", frame: "none", width: 250, height: 380, props: { ...spec, surface: "add" } });
  }

  // A held desk becomes a drag once the pointer moves over another desk or an
  // Add desk (each listens itself, as Spaces' rows do), not on a twitch.
  dragOver(key, cx) {
    if (!this.drag || this.drag.moved || this.drag.terminal === key) return;
    this.drag.moved = true;
    cx.notify();
  }

  // A dragged desk dropped on another tab's Add desk. While it moves its
  // terminal is shared as office.moving, so the sidebar's seating leaves a
  // parked hire alone.
  moveDesk(from, to, cx) {
    if (!from || this.moving) return;
    this.moving = true;
    setShared("office.moving", from.terminal);
    this.flash(`Moving ${from.name} to ${to.where}…`, "muted", cx, "moveNote");
    cx.spawn(async (cx) => {
      try {
        await moveTerminal(from, to);
        this.flash(`${from.name} moved to ${to.where}`, "done", cx, "moveNote");
      } catch (e) {
        this.flash(firstLine(String(e?.message ?? e)) || "Couldn't move the desk", "blocked", cx, "moveNote");
      }
      this.moving = false;
      setShared("office.moving", null);
      cx.notify();
    });
  }

  button(id, label, tip, t, action) {
    return div().id(id).h(20).px(7).flex().flex_none().items_center().rounded(R.control).text_size(10.5).text_color(t.muted)
      .border(1).border_color(this.glass?.edge ?? withAlpha(t.muted, "55")).bg(this.glass?.raised ?? withAlpha(this.bk.shade, "99"))
      .when(!!this.glass, el => this.glass.shine(el, id))
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .role("button").accessibility_label(tip).tooltip(tip).on_click(action).child(label);
  }

  // Tabs put away (tab.settle) stay off the floor; wide, they wait here and a
  // click brings one back. Not a room's lobby (lobby.js): that is no tab of yours.
  storage(sp, ps, t) {
    const lobbies = lobbyTabs(ps);
    const away = sp.flatMap((s) => (s.tabs ?? []).filter((tab) => tab.settled && tab.status !== "blocked" && !lobbies.has(tab.id)).map((tab) => ({ s, tab })));
    if (!away.length) return null;
    const gs = this.glass;
    return v_flex().flex_none().gap(5).p(8).rounded(gs ? 14 : R.room)
      .bg(gs?.card ?? withAlpha(this.bk.shade, "70")).border(1).border_color(gs?.edge ?? withAlpha(t.muted, "33"))
      .child(div().text_size(10.5).text_color(t.dim).child(`Put away · ${away.length}`))
      .child(h_flex().flex_wrap().gap(5).children(away.map(({ s, tab }) => div().id(`away-${tab.id}`).h(20).px(7).flex().items_center().rounded(R.control)
        .text_size(11).text_color(t.muted).bg(gs?.raised ?? t.raised).cursor_pointer().hover((st) => st.bg(gs?.hover ?? t.hover).text_color(t.foreground))
        .tooltip("Bring it back")
        .on_click(() => { if (!s.active) run("space.select", { id: s.id }); run("tab.select", { id: tab.id }); })
        .child(`${s.name} › ${tab.name}`))));
  }

  // ---- the inspector (wide only) ----

  // A desk picked: the inspector shows them and their terminal opens in the
  // desk window.
  pick(terminal, cx) {
    if (this.selected !== terminal) {
      this.selected = terminal;
      localStorage.setItem("office.selected", terminal);
    }
    this.openDesk(terminal);
    cx.notify();
  }

  openDesk(terminal) {
    this.deskWindow = openDeskWindow(terminal, this.roles?.get(terminal));
  }

  closeDesk() {
    if (this.deskWindow) closeOverlay(this.deskWindow);
    this.deskWindow = null;
  }

  // The panel shows the office (the stack's "office" child, the panel open).
  shown() {
    const root = layout();
    const panel = find(root, "panel");
    return Boolean(panel && !panel.hidden && find(root, "panel-body")?.active === "office");
  }

  // The picked terminal: its agent (if it is one), pane, space and tab; null
  // when it is gone.
  target() {
    const key = this.selected;
    if (!key) return null;
    const agent = agents().find((a) => a.address === key) ?? this.standIns?.get(key) ?? null;
    const ps = panes();
    const pane = (agent ? ps.find((p) => p.pane === agent.pane) : ps.find((p) => p.terminal === key)) ?? null;
    if (!agent && !pane) return null;
    const tabId = agent?.tab ?? pane?.tab;
    const space = spaces().find((s) => (s.tabs ?? []).some((c) => c.id === tabId)) ?? null;
    const tab = space?.tabs?.find((c) => c.id === tabId) ?? null;
    return { key, agent, pane, space, tab };
  }

  // While the panel shows the office: the questions of those waiting for you and
  // what the boss says, read from their screens.
  poll(cx) {
    if (!this.wide || !this.shown() || appWindow()?.visible === false) return;
    this.approval.poll(cx);
    // What the boss of the room in view says.
    const room = this.room(spaces());
    const boss = room ? this.bosses()[room.id] : null;
    const labelled = boss ? labelOf((terminals() ?? []).find((t) => t?.address === boss), "office.say") : "";
    if (boss && !labelled && !this.bossReading) {
      const agent = agents().find((a) => a.address === boss);
      const seq = agent ? `${agent.seq}:${agent.status}` : "";
      const said = this.bossSay;
      if (!said || said.key !== boss || said.seq !== seq || (agent?.status === "working" && Date.now() - said.at > 4000)) this.readBoss(boss, seq, cx);
    }
    // The whiteboard's pieces done in a worktree: their diff, one a tick.
    const board = this.boardNow;
    if (board && !this.probing) {
      const now = Date.now();
      const due = board.notes.find((n) => n.wt && (n.state === "done" || n.state === "ok")
        && (this.diffs.get(n.hire.address)?.cwd !== n.hire.cwd || now - this.diffs.get(n.hire.address).at > DIFF_EVERY));
      if (due) this.probe(due, board.machine, cx);
    }
  }

  // A worktree's branch and diff against the repo's own checkout (WORKTREE_PROBE).
  probe(n, machine, cx) {
    this.probing = true;
    const { address, cwd } = n.hire;
    cx.spawn(async (cx) => {
      const r = await exec("sh", ["-c", WORKTREE_PROBE, "sh", n.wt.root, n.wt.path], { timeout: 10000, ...(machine ? { on: machine } : {}) }).catch(() => null);
      const got = r?.code === 0 ? parseProbe(r.stdout) : null;
      this.diffs.set(address, { cwd, at: Date.now(), ...(got ?? { err: true }) });
      this.probing = false;
      cx.notify();
    });
  }

  // A confirmation names the room, Boss, hire, piece and branch shown to the
  // user. A refreshed diff is OK only while that same worktree is still clean.
  mergeTarget(n, board = this.boardNow) {
    if (!board?.boss || !n.wt || !["done", "ok"].includes(n.state)) return null;
    const { address, cwd } = n.hire;
    const d = this.diffs.get(address);
    if (!d?.branch || d.cwd !== cwd || d.err || !(d.files > 0) || d.dirty !== 0) return null;
    return { key: JSON.stringify([board.room, board.boss, address, n.piece, cwd, d.branch]), branch: d.branch };
  }

  // Accept on the whiteboard: tell only the confirmed Boss about that branch.
  accept(confirmation, cx) {
    if (!confirmation || confirmation !== this.accepting) return;
    this.accepting = null;
    const board = this.boardNow;
    const n = board?.notes.find(note => this.mergeTarget(note, board)?.key === confirmation.key);
    if (!n) return;
    const { boss } = board;
    const { branch } = confirmation;
    if (this.listNow?.find((a) => a.address === boss)?.status === "blocked") {
      return this.flash("The boss waits for your answer first", "blocked", cx, "bossNote");
    }
    cx.spawn(async (cx) => {
      const r = await hc(["send", boss, "--", acceptMessage({ piece: n.piece, name: n.hire.name || n.hire.address, branch, root: n.wt.root })])
        .catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
      if (r.code === 0) this.flash(`Sent to the boss: merge ${branch}`, "done", cx, "bossNote");
      else this.flash(firstLine(r.stderr) || firstLine(r.stdout) || "Couldn't reach the boss", "blocked", cx, "bossNote");
      cx.notify();
    });
  }

  flash(text, tone, cx, slot) {
    const note = { text, tone };
    this[slot] = note;
    cx.timer.after(5000, (cx) => { if (this[slot] === note) { this[slot] = null; cx.notify(); } });
  }

  small(id, label, tip, t, action, icon) {
    return h_flex().id(id).h(26).px(6).gap(5).flex_none().items_center().rounded(6).text_size(11).text_color(t.muted)
      .border(1).border_color(this.glass?.edge ?? withAlpha(t.muted, "55")).bg(this.glass?.raised ?? this.bk.button)
      .when(!!this.glass, el => this.glass.shine(el, id, 12))
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .role("button").accessibility_label(tip).tooltip(tip).on_click(action).child(officeIcon(icon, t.foreground, 13))
      .when(Boolean(label), el => el.child(div().min_w(0).truncate().child(label)));
  }

  // The picked staff member, in one bar: who and where, their status, and the
  // ways to their terminal (the desk window or their existing pane).
  inspector(target, roles, t) {
    const frame = h_flex().id("office-inspector").h(INSPECT_H).flex_none().px(12).gap(10).items_center()
      .bg(this.glass ? this.glass.bar : this.bk.panel)
      .border_t(this.glass ? 1 : 2).border_color(this.glass ? this.glass.edge : t.accent);
    const { key, agent: a, pane, space, tab } = target;
    const job = a ? roles.get(a.address) : null;
    const src = portraitPath(job);
    const state = deskState(a, tab, this.now);
    const who = a ? deskLabel({ agent: a }) || "Agent" : "";
    const program = a?.program?.name ?? "Agent";
    const title = a ? (who.toLowerCase() === program.toLowerCase() ? who : `${who} · ${program}`) : deskLabel({ pane });
    const place = [`${space?.name ?? ""} › ${tab?.name ?? ""}`, shortPath(pane?.cwd), pane?.branch].filter(Boolean).join(" · ");
    const tone = { working: mixHex(t.working, "#ffffff", 0.3), blocked: t.blocked, done: t.done }[state?.status] ?? t.dim;
    const go = () => {
      this.closeDesk();
      reach(a, space, tab, pane, key);
    };
    return frame
      .child(div().size(36).flex_none().rounded(R.card).overflow_hidden().border(1).border_color(state ? t[state.status] ?? t.dim : t.dim).bg(t.raised)
        .when(Boolean(src), (el) => el.child(image(src).size(34))))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().gap(6).items_center()
          .child(div().min_w(0).truncate().text_size(12.5).font_semibold().text_color(t.foreground).child(title))
          .child(div().flex_none().text_size(11).text_color(tone).child(state ? state.text : "Terminal")))
        .child(div().truncate().text_size(10.5).text_color(t.dim).child(place)))
      .child(this.small("inspect-open", "Terminal", "Peek at their terminal in the desk window", t, () => this.openDesk(key), "peek"))
      .child(this.small("inspect-go", "", "Go to desk in its space and tab", t, go, "expand"));
  }

  setFilter(filter, cx) {
    this.filter = filter;
    localStorage.setItem("office.filter", filter);
    cx.notify();
  }

  // The sidebar's back wall, over the list: what the sidebar's width shows of it.
  wall(cx) {
    const shown = this.sideW ?? 300;
    const wall = div().h(44).flex_none().relative().overflow_hidden()
      .when(!!this.glass, (el) => el.border_b(1).border_color(this.glass.rule))
      .child(sidebarWall("wall", 300, 44, shown, { glass: Boolean(this.glass), still: shared(FX_OFF) === true }));
    const visit = shared("office-mascots.wallVisit");
    const now = Date.now();
    if (!(visit?.until > now) || !/^[a-z]+$/.test(visit.kind) || shared(FX_OFF) === true) return wall;
    // One visitor in the actual skyline, not in the bottom overlay. GPUI
    // draws the journey; JS only changes targets on entry, mid-wall emote, and departure.
    if (this.wallVisit !== visit.until) {
      this.wallVisit = visit.until;
      this.wallPhase = "mount";
      const remain = visit.until - now;
      cx.timer.after(32, (cx) => {
        if (this.wallVisit !== visit.until) return;
        this.wallPhase = "in";
        cx.notify();
      });
      if (remain > 2200) {
        cx.timer.after(Math.round(remain * 0.36), (cx) => {
          if (this.wallVisit !== visit.until) return;
          this.wallPhase = "play";
          cx.notify();
        });
        cx.timer.after(Math.round(remain * 0.62), (cx) => {
          if (this.wallVisit !== visit.until) return;
          this.wallPhase = "out";
          cx.notify();
        });
      }
      cx.timer.after(Math.max(1, remain - 300), (cx) => cx.notify());
    }
    const leaving = visit.until - now <= 310;
    const across = Math.min(300, shown) - 52;
    const midX = Math.max(12, Math.round(across * 0.44));
    const phase = this.wallPhase ?? "mount";
    const clip = phase === "play" ? (visit.until % 2 ? "special" : "happy") : "walk";
    const left = phase === "mount" ? 12 : phase === "out" ? across : midX;
    const walkMs = phase === "out" ? 1550 : 1500;
    return wall.child(div().id(`wall-guest-${visit.until}`).absolute().w(40).h(28)
      .left(left).transition("left", { duration: walkMs, easing: "linear" })
      .top(phase !== "mount" && !leaving ? 12 : 44).transition("top", { duration: 280, easing: leaving ? "ease-in" : "ease-out" })
      .child(image(`mods/office-mascots/art/${visit.kind}-${clip}-r.webp`).id(`wall-guest-art-${visit.until}-${phase}`).w(40).h(28)));
  }

  header(t) {
    return h_flex().id("office-header").h(30).flex_none().px(10).gap(5).items_center().bg(panelChrome(t))
      .child(div().flex_1().min_w(0).truncate().text_size(12).font_semibold().text_color(t.foreground).child("Office"))
      .child(this.small("office-new-group", "New group", "New group of spaces", t,
        () => openGroupDialog("@new"), "plus"))
      .child(div().flex_none().pl(4).text_size(11).text_color(t.dim).child(this.time));
  }

  // The floor's filters sit below the Boss, separate from hiring and sending.
  floorFilters(n, total, t, width) {
    // Keep all four labels visible in a narrow, busy office. The full counts
    // remain in the tooltips; only the actionable count stays on the row.
    const compact = width < 324 && total > 9;
    return h_flex().id("office-filters").h(30).flex_none().px(8).gap(3).items_center().bg(panelChrome(t))
      .border_b(1).border_color(t.border)
      .children(FILTERS.map(([key, label]) => {
        const on = this.filter === key;
        const count = key === "all" ? total : n[key];
        return h_flex().id(`filter-${key}`).h(24).px(5).gap(3).flex_none().items_center().text_size(11).rounded(R.control)
          .border(1).border_color(on ? t.accent : "#00000000").text_color(on ? t.foreground : t.muted)
          .when(!!this.glass, el => this.glass.shine(el, `filter-${key}`, 12))
          .when(on, (el) => el.bg(this.glass?.selected ?? withAlpha(t.accent, "26")))
          .cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(`${label}: ${count}`)
          .on_click((_e, cx) => this.setFilter(key, cx))
          .when(width >= 400, el => el.child(officeIcon(({ all: "members", working: "play", blocked: "prompt", done: "check" })[key], on ? t.accent : t.muted, 12)))
          .child(label)
          .when(!compact || key === "blocked", (el) => el
            .child(div().text_color(key === "blocked" && count ? t.blocked : t.dim).child(count > 99 ? "99+" : String(count))));
      }));
  }

  // ---- the boss ----

  // Every space's boss: { space id: terminal address }, as the sidebar found them.
  bosses() {
    const map = shared("office.bosses");
    return map && typeof map === "object" && !Array.isArray(map) ? map : {};
  }

  // Every copy (sidebar or panel, whichever the layout shows) works out each
  // space's boss (findBosses) and shares it when it changes. A boss found by its
  // tab is labelled office.role=boss once, so it stays found without a pane.
  shareBosses(found, terms, cx, byAddress = this.terminalIndex(terms)) {
    const now = this.bosses();
    if (JSON.stringify(found) !== JSON.stringify(now)) setShared("office.bosses", found);
    for (const [space, addr] of Object.entries(found)) {
      const term = byAddress.get(addr);
      if (this.marked.has(addr) || labelOf(term, "office.role") === "boss") continue;
      this.marked.add(addr);
      // A boss hired here gets the request it was hired with, so the band says what
      // it is on before it has said anything itself.
      const first = this.requests[space]?.[0] ?? "";
      cx.spawn(async () => {
        const result = await hc(["label", addr, "office.role=boss", `office.space=${space}`, ...(first ? [`office.request=${oneLine(first)}`] : [])]).catch(() => null);
        if (result?.code !== 0) this.marked.delete(addr);
      });
    }
    // A boss that is gone takes its board's mark with it.
    for (const addr of Object.keys(this.boards ?? {})) if (!Object.values(found).includes(addr)) this.markPlan(addr, null);
  }

  // Each boss's tab and hires, and where every hire sits: in the boss's tab.
  // A skill or Swarm coordinator leads its workers from its existing tab.
  team(sp, ps, list, terms, byAddress = this.terminalIndex(terms), byTerminal = this.paneIndex(ps), spaceBosses = this.bosses()) {
    const staff = new Map(); // hire -> { space, tab, boss }
    const bosses = new Map(); // boss -> { space, tab, staff }
    const leads = teamLeads({ spaces: sp, panes: ps, terminals: terms, agents: list, bosses: spaceBosses });
    const leaders = [...Object.entries(spaceBosses), ...Object.entries(leads).map(([lead, space]) => [space, lead])];
    const rooms = leaders.length ? new Map(sp.map(s => [s.id, s])) : null;
    const live = leaders.length ? new Map(list.map(a => [a.address, a])) : null;
    for (const [spaceId, boss] of leaders) {
      const space = rooms.get(spaceId);
      if (!space) continue;
      const hires = staffOf(terms, boss).filter((addr) => isHire(byAddress.get(addr)));
      // A boss sent back without a pane still leads from its space's tab: the one
      // it has, or its last hire's (a renamed Boss tab keeps its team), or the
      // Boss tab.
      const own = byTerminal.get(boss)?.tab ?? live.get(boss)?.tab;
      const hireTabs = hires.map((h) => (byTerminal.get(h) ?? live.get(h))?.tab);
      const tab = bossTabOf(space, own, hireTabs);
      if (!tab) continue;
      bosses.set(boss, { space, tab, staff: hires });
      for (const hire of hires) staff.set(hire, { space, tab, boss });
    }
    const names = new Map();
    for (const [address, t] of byAddress) names.set(address, t.name);
    // What the bosses say and what their hires do, as they label themselves.
    const say = new Map([...bosses.keys()].map((boss) => [boss, labelOf(byAddress.get(boss), "office.say")]));
    const stages = new Map([...bosses.keys()].map((boss) => [boss, labelOf(byAddress.get(boss), "office.stage")]));
    const requests = new Map([...bosses.keys()].map((boss) => [boss, requestOf(byAddress.get(boss))]));
    const tasks = new Map([...staff.keys()].map((hire) => [hire, labelOf(byAddress.get(hire), "office.task")]));
    // The whiteboard: each boss's plan, and the piece and folder of each hire.
    const plans = new Map([...bosses.keys()].map((boss) => [boss, labelOf(byAddress.get(boss), "office.plan", 400)]));
    const pieces = new Map([...staff.keys()].map((hire) => [hire, labelOf(byAddress.get(hire), "office.piece")]));
    const cwds = new Map([...staff.keys()].map((hire) => [hire, byAddress.get(hire)?.cwd ?? ""]));
    return { staff, bosses, names, say, stages, requests, tasks, plans, pieces, cwds };
  }

  // Sidebar, every tick: while you look at a boss's tab, its next hire without a
  // pane gets one beside it (seatStep), and your focus goes back where it was.
  seat() {
    if (appWindow()?.visible === false) return;
    const f = focused();
    if (!f?.tab) return;
    const bosses = Object.values(this.bosses());
    if (!bosses.length) return;
    const ps = panes();
    const boss = bosses.find((addr) => ps.some((p) => p.terminal === addr && p.tab === f.tab));
    if (!boss) return;
    const mine = ps.filter((p) => p.tab === f.tab);
    const step = seatStep(mine.length);
    if (!step) return;
    const terms = terminals() ?? [];
    const live = new Set(agents().map((a) => a.address));
    const seated = new Set(ps.map((p) => p.terminal).filter(Boolean));
    const moving = shared("office.moving");
    if (moving) seated.add(moving); // the panel is moving it to another tab
    const now = Date.now();
    // An agent Herdr knows, or a hire it gets no status from (pi, agy); never a
    // swarm member, which the Swarm panel peeks at or opens in a tab of its own.
    const hire = staffOf(terms, boss).find((addr) => {
      const term = terms.find((x) => x.address === addr);
      return (live.has(addr) || isHire(term)) && !isSwarmMember(term) && !seated.has(addr) && now - (this.tried.get(addr) ?? 0) > 10000;
    });
    const from = step.from === "boss" ? mine.find((p) => p.terminal === boss) : mine[mine.length - 1];
    if (!hire || !from) return;
    this.tried.set(hire, now);
    run("pane.focus", { pane: from.pane });
    run("terminal.keep", { terminal: hire, place: step.place });
    if (f.pane) run("pane.focus", { pane: f.pane });
  }

  // Panel: the space requests go to (picked, else the one you are in).
  room(sp) {
    return sp.find((s) => s.id === this.bossRoom) ?? sp.find((s) => s.active) ?? sp[0] ?? null;
  }

  loadKnown(machine, cx) {
    const key = machine ?? "";
    this.loadingKnown.add(key);
    cx.spawn(async (cx) => {
      let list = [];
      try {
        list = ((await knownAgents(machine ? { on: machine } : undefined)) ?? []).filter((a) => a.installed && Array.isArray(a.run) && a.run.length > 0);
      } catch {}
      this.known[key] = list;
      this.loadingKnown.delete(key);
      cx.notify();
    });
  }

  // A skill invocation is for the caller's room, never the active or
  // pinned one. The helper rechecks live core identities; also check the
  // window's own view just before Send. Never borrow the person's draft.
  receiveBoss(token, cx) {
    cx.spawn(async (cx) => {
      try {
        const result = await exec("python3", ["-I", `${appHome()}/mods/office-agents/office-boss.py`, "claim", token], { timeout: 20000 });
        if (result.code === 3) return;
        if (result.code !== 0) throw new Error();
        const ticket = JSON.parse(result.stdout);
        if (this.bossBusy || !this.shown() || !ticket?.caller || !(ticket.boss || ticket.tabs) || !ticket.request) throw new Error();
        this.assign(cx, ticket);
      } catch {
        this.flash("Office handoff unavailable or expired. Check the Boss before retrying.", "blocked", cx, "bossNote");
      }
      cx.notify();
    });
  }

  // Local top-level reporting agents only. A parked, labelled Boss can be
  // without a pane; the caller must still have one in its original Space.
  handoffTarget(ticket, boss) {
    const room = spaces().find((s) => s.id === ticket.space);
    if (!room || room.machine || ticket.boss[0] !== boss) return null;
    const ps = panes(), terms = terminals() ?? [];
    const local = (id) => room.tabs.some((t) => t.id === id);
    // While Office is still labelling the Boss, require the same unique Boss
    // tab and terminal at submission, before Send and after Send.
    if (ticket.tabs) {
      const tabs = room.tabs.filter(isBossTab);
      const original = ticket.tabs.filter(isBossTab);
      if (tabs.length !== 1 || original.length !== 1 || original[0].id !== tabs[0].id
        || original[0].agents.length !== 1 || original[0].agents[0][0] !== boss || original[0].agents[0][1] !== ticket.boss[3]
        || !ps.some(p => p.tab === tabs[0].id && p.terminal === boss)
        || !(ticket.boss[1] <= ticket.issued_ms)) return null;
    }
    const valid = ([address, created, pid, app], lead) => {
      const t = terms.find((t) => t.address === address);
      const seated = ps.filter((p) => p.terminal === address);
      return t?.state === "live" && created && pid && app && t.created_ms === created && t.pid === pid && !t.parent
        && t.report?.app === app && t.program?.agent === true && !t.program.shell && !isHire(t)
        && !t.labels?.["office.piece"] && !Object.values(t.records ?? {}).some((r) => r.state === "blocked")
        && (t.status === "idle" || t.status === "working" || (t.status === "done"
          && (!lead || (t.keep === false && /^(claude|codex)$/.test(t.argv?.[0]?.split("/").pop())))))
        && (lead ? (t.labels?.["office.role"] === "boss" && t.labels["office.space"] === room.id)
          || (ticket.tabs && !t.labels?.["office.role"] && !t.labels?.["office.space"] && seated.length === 1)
          : !t.labels?.["office.role"] && seated.length === 1)
        && (seated.length === 0 || (seated.length === 1 && local(seated[0].tab)))
        && (t.labels?.["herdr.space"] === room.id || (lead && !seated.length && !t.labels?.["herdr.space"]));
    };
    const current = findBosses({ spaces: [room], panes: ps, terminals: terms, agents: agents(), unique: true });
    return current[room.id] === boss && ticket.caller[0] !== boss && valid(ticket.caller, false)
      && valid(ticket.boss, true) ? terms.find(t => t.address === boss) : null;
  }

  // A request for the room's boss: sent to it, or, with no boss yet, a boss hired
  // in a new "Boss" tab with the brief and the request as its first message.
  // Worked out afresh rather than read from what was last shared, so a request never
  // goes to a boss that is gone and never hires a second one.
  assign(cx, ticket = null) {
    if (this.bossBusy) return;
    const draft = this.bossInput.value();
    const request = ticket ? ticket.request : draft.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
    if (!request) {
      this.bossInput.focus();
      this.flash("Type or paste a request first", "muted", cx, "bossNote");
      cx.notify();
      return;
    }
    const sp = spaces();
    const ps = panes();
    const list = agents();
    const room = ticket ? sp.find((s) => s.id === ticket.space) : this.room(sp);
    if (!room) return this.flash("Open a space first", "blocked", cx, "bossNote");
    // You can start the next request while this one is on its way.
    const sent = () => {
      if (!ticket && this.bossInput.value() === draft) this.bossInput.set_value("");
      this.rememberRequest(room.id, request);
    };
    const terms = terminals() ?? [];
    const boss = findBosses({ spaces: sp, panes: ps, terminals: terms, agents: list, prev: this.bosses(), unique: !!ticket })[room.id];
    if (ticket?.tabs && !ticket.boss && boss && /^t[1-9][0-9bcdfghjkmnpqrstvwxyz]*$/.test(boss)) {
      const t = terms.find(t => t.address === boss);
      if (t) ticket.boss = [boss, t.created_ms, t.pid, t.report?.app];
    }
    if (ticket && !boss) {
      const starting = ticket.boss || room.tabs.some(isBossTab) || terms.some(t => t.labels?.["office.space"] === room.id && t.labels?.["office.role"] === "boss");
      return this.flash(starting ? "Cannot verify a single ready Boss. Check Office. Nothing sent."
        : "No Boss in this Space. Use Hire Boss in Office. Nothing sent.", "blocked", cx, "bossNote");
    }
    if (ticket && ticket.boss?.[0] !== boss) {
      return this.flash("Check the agent and Boss in Office. Nothing sent.", "blocked", cx, "bossNote");
    }
    if (boss) {
      if (list.find((a) => a.address === boss)?.status === "blocked") {
        return this.flash("The boss waits for your answer first", "blocked", cx, "bossNote");
      }
      // The plan it had is marked as the old request's once this request is in, so its
      // notes never read as this request's work; a new plan replaces it (planAge).
      const term = terms.find((t) => t?.address === boss);
      const was = labelOf(term, "office.plan", 400);
      const previous = ticket && term?.labels?.["office.request"];
      const stageBefore = ticket && term?.labels?.["office.stage"];
      this.bossBusy = true;
      cx.notify();
      cx.spawn(async (cx) => {
        try {
          const target = ticket && this.handoffTarget(ticket, boss);
          if (ticket && (!this.shown() || !target || target.labels["office.request"] !== previous)) {
            throw new Error("Boss changed. Nothing sent.");
          }
          const condition = ticket ? ["--json", ...(target.status === "done" ? [] : ["--if", target.status])] : [];
          const r = await hc(["send", boss, ...condition, "--", request]);
          const live = ticket && this.handoffTarget(ticket, boss);
          if (ticket) {
            let started;
            try { started = JSON.parse(r.stdout).started; } catch {}
            if (r.code !== 0 || started !== true || !live || live.labels["office.request"] !== previous) {
              throw new Error("Delivery unconfirmed. Check the Boss before retrying.");
            }
          }
          if (r.code === 0) {
            sent();
            this.markPlan(boss, was ? { plan: was, request: requestOf(term) } : null);
            this.flash(ticket ? `Sent to the boss in ${room.name}` : "Sent to the boss", "done", cx, "bossNote");
            // A request from here starts the flow over: Plan, until the boss says otherwise.
            const stage = !ticket || live.labels["office.stage"] === stageBefore ? ["office.stage=plan"] : [];
            await hc(["label", boss, ...stage, `office.request=${oneLine(request)}`]).catch(() => null);
          }
          else this.flash(firstLine(r.stderr) || firstLine(r.stdout) || "Couldn't reach the boss", "blocked", cx, "bossNote");
        } catch (e) {
          this.flash(firstLine(String(e?.message ?? e)) || "Couldn't reach the boss", "blocked", cx, "bossNote");
        }
        this.bossBusy = false;
        cx.notify();
      });
      return;
    }
    // A Boss tab with no boss found in it is one still starting, or one whose
    // agent is gone: hiring now would make a second.
    if ((room.tabs ?? []).some(isBossTab)) {
      return this.flash("The Boss tab has no boss running yet: wait, or close it to hire again", "blocked", cx, "bossNote");
    }
    const known = this.known[room.machine ?? ""];
    if (!known) return this.flash("Looking for agents…", "muted", cx, "bossNote");
    const pick = this.bossAgent(known);
    if (!pick) return this.flash("No agent installed to be the boss", "blocked", cx, "bossNote");
    const folder = spaceFolder(room, ps);
    this.bossBusy = true;
    this.flash(`Hiring a boss (${pick.name})…`, "done", cx, "bossNote");
    cx.spawn(async (cx) => {
      // The request stays in the box until the tab is open.
      try {
        const hires = known.map((k) => k.run);
        const { playbook, hire, templates } = await briefFiles(room.machine ?? null, [pick.run, ...hires], appHome(), { exec, readTextFile });
        run("tab.new", { space: room.id, name: "Boss", argv: underHc(pick.run), task: bossBrief({ request, playbook, argv: pick.run, hires, templates, folder, space: room.name, hire, most: STAFF_CAP }) });
        sent();
      } catch (e) {
        this.flash(firstLine(String(e?.message ?? e)) || "Couldn't open the Boss tab", "blocked", cx, "bossNote");
      }
      this.bossBusy = false;
      cx.notify();
    });
    cx.notify();
  }

  readBoss(boss, seq, cx) {
    this.bossReading = true;
    cx.spawn(async (cx) => {
      let line = "";
      try {
        const r = await hc(["read", boss, "--lines", "20", "--json"]);
        if (r.code === 0) {
          let text = r.stdout;
          try { text = JSON.parse(r.stdout)?.text ?? ""; } catch {}
          line = speechLine(screenLines(text, 30));
        }
      } catch {}
      this.bossReading = false;
      const changed = this.bossSay?.line !== line || this.bossSay?.key !== boss;
      this.bossSay = { key: boss, seq, at: Date.now(), line };
      if (changed) cx.notify();
    });
  }

  foldBand(folded) {
    this.bandFolded = folded;
    if (folded) this.accepting = null;
    localStorage.setItem("office.bossBand", folded ? "folded" : "open");
  }

  // The requests given in a space, newest first: up to REQUESTS_KEPT deduplicated
  // entries so a recent spec can be reused quickly.
  rememberRequest(spaceId, request) {
    const text = String(request ?? "").trim();
    if (!spaceId || !text) return;
    const prev = Array.isArray(this.requests?.[spaceId]) ? this.requests[spaceId] : [];
    this.requests = { ...this.requests, [spaceId]: [text, ...prev.filter((g) => g !== text)].slice(0, REQUESTS_KEPT) };
    localStorage.setItem(REQUESTS, JSON.stringify(this.requests));
  }

  // The whiteboard a new request left behind, per boss: { plan, request }. The office's
  // own bookkeeping, never a label the boss has to keep; null drops it.
  markPlan(boss, mark) {
    if (!boss) return;
    const boards = { ...this.boards };
    if (mark) boards[boss] = mark;
    else delete boards[boss];
    this.boards = boards;
    localStorage.setItem(BOARDS, JSON.stringify(boards));
  }

  // Stop what is typing (hc interrupt each), so a team told the wrong thing
  // stops instead of finishing it. A boss waiting for your answer is not in the
  // list: its turn is yours to answer, not to drop.
  stop(addrs, cx) {
    const who = (addrs ?? []).filter(Boolean);
    if (!who.length || this.stopping) return;
    this.stopping = true;
    cx.spawn(async (cx) => {
      const bad = [];
      for (const one of who) {
        const r = await hc(["interrupt", one, "--json"]).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
        if (r.code !== 0) bad.push(one);
      }
      this.flash(bad.length ? `Couldn't stop ${bad.join(", ")}` : `Stopped ${who.length} terminal${who.length === 1 ? "" : "s"}`, bad.length ? "blocked" : "done", cx, "bossNote");
      this.stopping = false;
      cx.notify();
    });
  }

  // The orchestrator a new boss runs: the one you picked, else Claude Code, else
  // the first agent installed.
  bossAgent(known) {
    if (!Array.isArray(known)) return null;
    return known.find((k) => k.key === this.bossPick) ?? known.find((k) => k.key === DEFAULT_BOSS) ?? known[0] ?? null;
  }

  // The right strip follows the visible workspace, not the room picker in Office.
  shareTaskBoss(space, team, list, terms) {
    const address = this.bosses()[space];
    const request = team.requests.get(address);
    const oldPlan = readJson(BOARDS, {})[address]?.plan;
    const crew = new Set(team.bosses.get(address)?.staff ?? []);
    const lead = taskBoard({ space, address, request, stage: team.stages.get(address),
      status: list.find((a) => a.address === address)?.status,
      crew: list.filter((a) => crew.has(a.address)).map((a) => a.status),
      term: terms.find((t) => t.address === address), oldPlan });
    this.taskBossPublished = presentTaskBoss(lead, this.taskBossPublished, Date.now());
    const payload = JSON.stringify(this.taskBossPublished);
    if (shared(TASK_BOSS) !== payload) setShared(TASK_BOSS, payload);
  }

  // A space's boss and where it is in its flow; null with no boss there.
  bossFlow(spaceId) {
    const addr = this.bosses()[spaceId];
    if (!addr || !this.teamNow) return null;
    const list = this.listNow ?? [];
    const hires = this.teamNow.bosses.get(addr)?.staff ?? [];
    return bossStage(list.find((a) => a.address === addr) ?? null, list.filter((a) => hires.includes(a.address)), this.teamNow.stages?.get(addr));
  }

  // One quiet progress strip in both the card and the rug. Small panels show
  // the current step in words and keep the other labels in the tooltips.
  flowNotes(id, f, t, compact = false) {
    const finished = !f.live && f.stage === "report";
    const steps = [["file", "Plan"], ["members", f.hired ? `Hire ${f.hired}` : "Hire"], ["peek", "Review"], ["board", "Report"]];
    return h_flex().id(`flow-${id}`).min_w(0).flex_wrap().min_h(26).p(2).gap(3).items_center().rounded(this.glass ? 10 : R.card)
      .bg(this.glass ? this.glass.raised : this.bk.button)
      .when(!!this.glass, (el) => el.border(1).border_color(this.glass.edge))
      .children(steps.map(([icon, label], i) => {
        const past = i < f.step || (finished && i === f.step);
        const current = i === f.step;
        const tone = current && (f.blocked || f.busy > STAFF_CAP) ? t.blocked : past ? t.done : current ? t.accent : t.muted;
        const tip = i === 1 ? `${FLOW_TIPS[i]}\n${f.hired} hired · ${f.busy} active` : FLOW_TIPS[i];
        return h_flex().id(`flow-${id}-${i}`).h(22).px(5).gap(4).flex_none().items_center().rounded(R.control)
          .role("label").accessibility_label(tip).text_size(10.5).font_semibold().text_color(tone).tooltip(tip)
          .when(current, el => el.bg(withAlpha(tone, "21")))
          .child(officeIcon(past ? "check" : icon, tone, 13))
          .when(!compact || current, el => el.child(label));
      }));
  }

  // Use the same popover card and menu rows as the other Office controls.
  picker(id, t, value, tip, options, onPick, { title, color = GROUP_NEON, maxW = 170 }) {
    const open = this.picking === id;
    const trigger = h_flex().id(`pick-${id}`).h(26).px(7).gap(5).flex_none().max_w(maxW).items_center().rounded(R.card)
      .bg(this.glass?.raised ?? this.bk.button).border(1).border_color(open ? color : this.glass?.edge ?? t.border)
      .when(!!this.glass, el => this.glass.shine(el, `pick-${id}`, 13))
      .text_size(11.5).font_semibold().text_color(t.foreground)
      .role("button").accessibility_label(tip).cursor_pointer().hover(s => s.bg(this.glass?.hover ?? t.hover)).tooltip(tip)
      .child(h_flex().min_w(0).gap(5).items_center().children(value))
      .child(officeIcon(open ? "up" : "down", t.muted, 12));
    const rows = v_flex().id(`pick-${id}-list`).max_h(264).overflow_y_scrollbar()
      .children(options.map(o => menuLine(h_flex().id(`pick-${id}-${o.key}`), { on: o.on, glass: this.glass, id: `pick-${id}-${o.key}` })
        .on_click((_e, cx) => { this.picking = null; onPick(o.key); cx.notify(); })
        .children(o.label)
        .when(o.on, el => el.child(officeIcon("check", t.accent, 13)))));
    return Popover.new(`picker-${id}`).anchor("top_left").open(open)
      .on_open_change((on, cx) => { this.picking = on ? id : null; cx.notify(); })
      .trigger(trigger).content(div().w(240).child(card(`pick-${id}-card`, title, [rows], this.glass)));
  }

  // A piece picks its hire's desk. Worktrees still need explicit confirmation
  // before the Boss gets a merge request. Long plans scroll inside the card.
  board(t, bossAddr, room, list, team, noteW = 132) {
    const hires = (team.bosses.get(bossAddr)?.staff ?? []).map((address) => ({
      address,
      name: team.names.get(address) ?? "",
      piece: team.pieces?.get(address) ?? "",
      task: team.tasks.get(address) ?? "",
      status: list.find((a) => a.address === address)?.status ?? null,
      cwd: team.cwds?.get(address) ?? "",
    }));
    const plan = team.plans?.get(bossAddr) ?? "";
    const notes = planNotes(plan, hires).map((n) => ({ ...n, wt: n.hire ? worktreeOf(n.hire.cwd) : null }));
    this.boardNow = { boss: bossAddr, room: room.id, machine: room.machine ?? null, notes };
    if (this.accepting && !notes.some(n => this.mergeTarget(n)?.key === this.accepting.key)) this.accepting = null;
    if (!notes.length) return null;
    // A request sent after this plan was written leaves it behind: it is still on
    // the board, faint, labelled with the request it was for (planAge).
    const age = planAge({ plan, mark: this.boards[bossAddr] });
    const request = team.requests?.get(bossAddr) ?? "";
    const passed = notes.filter((n) => n.state === "ok" || n.state === "merged").length;
    const chip = (id, text, color, tip, action) => h_flex().id(id).h(20).px(6).flex_none().items_center().rounded(R.control)
      .bg(withAlpha(color, "22")).border(1).border_color(withAlpha(color, "66"))
      .when(!!this.glass, el => this.glass.shine(el, id))
      .role("button").accessibility_label(tip).text_size(10).font_semibold().text_color(color).cursor_pointer().hover(s => s.bg(withAlpha(color, "38"))).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); action(cx); cx.notify(); })
      .child(text);
    const note = (n, i) => {
      const look = NOTE[n.state] ?? NOTE.todo;
      const who = n.hire?.name || "";
      const ready = n.wt && (n.state === "done" || n.state === "ok") ? this.diffs.get(n.hire.address) : null;
      const diff = ready && ready.cwd === n.hire.cwd && !ready.err ? ready : null;
      const target = this.mergeTarget(n);
      const c = { working: t.working, blocked: t.blocked }[n.state] ?? look.neon;
      const lit = neonColor(c);
      let foot;
      const confirmation = this.accepting;
      if (target && confirmation?.key === target.key) {
        foot = [div().flex_1().min_w(0).truncate().tooltip(target.branch).child(target.branch),
          chip(`wb-${i}-yes`, "Merge", DONE_NEON, `Tell the boss to merge ${target.branch}`, cx => this.accept(confirmation, cx)),
          chip(`wb-${i}-no`, officeIcon("close", NIGHT_TEXT, 12), NIGHT_TEXT, "Cancel merge", () => {
            if (this.accepting === confirmation) this.accepting = null;
          })];
      } else if (diff) {
        foot = [div().min_w(0).truncate().text_color(DONE_NEON).child(`+${diff.add}`), div().min_w(0).truncate().text_color(STOP_NEON).child(`−${diff.del}`),
          div().flex_1().min_w(0).truncate().child(diff.dirty ? `${diff.dirty} not committed` : diff.files ? "" : "no changes"),
          ...(target ? [chip(`wb-${i}-accept`, "Accept", GROUP_NEON, `Accept: the boss merges ${target.branch} (asks once more)`, () => {
            if (this.boardNow?.notes.some(note => this.mergeTarget(note)?.key === target.key)) this.accepting = target;
          })] : [])];
      } else {
        foot = [officeIcon(look.icon, lit, 12), div().flex_none().child(look.text), div().flex_1().min_w(0).truncate().text_color(NIGHT_TEXT).child(who)];
      }
      const tip = [n.piece, `${look.text}${who ? ` · ${who}` : ""}`, n.hire?.task && n.hire.task !== n.piece ? n.hire.task : "",
        diff ? `${diff.branch}: ${diff.files} file${diff.files === 1 ? "" : "s"}, +${diff.add} −${diff.del}${diff.dirty ? `, ${diff.dirty} not committed` : ""}` : "",
        n.hire ? "Click: their desk" : "Nobody on it yet"].filter(Boolean).join("\n");
      return v_flex().id(`wb-${i}`).w(noteW).h(44).flex_none().py(3).px(7).gap(1).rounded(R.card)
        .bg(withAlpha(lit, "10")).border(1).border_color(withAlpha(lit, FAINT.has(n.state) ? "33" : "66"))
        .when(n.state === "merged" || n.state === "skipped", el => el.opacity(0.7))
        .tooltip(tip)
        .when(!!this.glass && !!n.hire, el => this.glass.shine(el, `wb-${i}`, 8))
        .when(Boolean(n.hire), el => el.cursor_pointer().hover(s => s.bg(withAlpha(lit, "1c"))).on_click((_e, cx) => this.pick(n.hire.address, cx)))
        .child(div().min_w(0).truncate().text_size(11).font_semibold().text_color("#eef1ff").child(n.piece))
        .child(h_flex().h(20).gap(4).items_center().text_size(10).text_color(lit).children(foot));
    };
    const gold = neonColor(NOTE.working.neon);
    return v_flex().id("whiteboard").flex_none().min_w(0).p(6).gap(5).rounded(this.glass ? 12 : R.room).bg(this.glass?.card ?? BOARD)
      .border(1).border_color(withAlpha(GROUP_NEON, "4d"))
      .child(h_flex().min_h(16).gap(5).items_center().text_size(10.5).text_color(NIGHT_TEXT)
        .child(officeIcon("overview", GROUP_NEON, 14))
        .child(div().font_semibold().child("Plan"))
        .when(age.stale, el => el.child(div().flex_none().px(4).rounded(R.tag).bg(withAlpha(gold, "21")).text_color(gold)
          .tooltip(`Sent after this plan: the boss has not written its new one yet.\nThat plan was for: ${age.previous || "an earlier request"}`).child("OLD REQUEST")))
        .child(div().flex_1().min_w(0).truncate()
          .when(Boolean(request) && !age.stale, el => el.tooltip(request).child(request)))
        .child(div().flex_none().tooltip(`${passed}/${notes.length} passed review`)
          .child(`${passed}/${notes.length}${age.stale ? "" : " passed"}`)))
      .child(v_flex().id(`plan-notes-${bossAddr}`).max_h(94).overflow_y_scrollbar()
        .child(h_flex().flex_none().flex_wrap().gap(6).children(notes.map(note)).when(age.stale, el => el.opacity(0.55))));
  }

  // A thumbs-up only when the selected room actually finishes. Keep snapshots
  // while folded or muted too, so opening the band never replays a finish.
  /** @param {import("gpui-kit").Context} cx @param {string | null} key
   * @param {{address: string, status: string} | null} boss @param {string[]} hires
   * @param {{address: string, status: string, standIn?: boolean}[]} crew @param {boolean} needsYou */
  trackKudos(cx, key, boss, hires, crew, needsYou) {
    const before = this.kudosTeam;
    const statuses = boss && hires.length === crew.length && !crew.some((a) => a.standIn)
      ? new Map([boss, ...crew].map((a) => [a.address, a.status])) : new Map();
    this.kudosTeam = { key, statuses };
    const quiet = !key || needsYou || this.drag?.moved || this.bandFolded || !this.shown() || this.fx.quiet();
    if (quiet) { this.kudosFor = null; return false; }
    if (before && before.key === key && teamFinished(before.statuses, statuses)
      && this.fx.play(cx, "collect-burst", KUDOS_FX)) {
      this.kudosFor = key;
      const at = Date.now();
      cx.timer.after(0, () => { if (this.kudosFor === key && !this.fx.quiet(true)) setShared(KUDOS, at); });
    }
    return this.kudosFor === key && Boolean(this.fx.playing(KUDOS_FX));
  }

  // Keep the editor on its own row: at the panel's minimum width (280), the
  // agent picker and action together used to leave no space to type.
  bossComposer(t, width, bossAddr, pick, request, remembered) {
    const empty = !this.bossInput.value();
    const shortcut = "Enter: new line · Ctrl+Enter: send";
    const action = bossAddr ? "Send" : "Hire Boss";
    const tip = bossAddr ? "Send to the current boss" : `Hire ${pick?.name ?? "an agent"} as the boss with this request`;
    const history = Array.isArray(remembered) ? remembered.filter(Boolean).slice(0, REQUESTS_KEPT) : remembered ? [remembered] : [];
    const last = history[0] ?? "";
    const historyPicker = history.length ? this.picker(
      "history",
      t,
      [officeIcon("undo", t.muted, 11), div().text_size(10.5).child(`Recent (${history.length})`)],
      "Reuse a recent request for this space",
      history.map((item, i) => ({
        key: String(i),
        on: this.bossInput.value() === item,
        label: [div().flex_1().min_w(0).truncate().text_size(11).child(oneLine(item))],
      })),
      (key) => {
        const chosen = history[Number(key)];
        if (!chosen) return;
        this.bossInput.set_value(chosen);
        this.bossInput.focus();
      },
      { title: "RECENT REQUESTS", color: GROUP_NEON, maxW: 130 },
    ) : null;
    const templates = h_flex().id("boss-templates").flex_wrap().gap(4).items_center()
      .children(BOSS_TEMPLATES.map(([key, label, prompt]) => h_flex()
        .id(`boss-tpl-${key}`).h(20).px(6).flex_none().items_center().rounded(this.glass ? 8 : R.control)
        .text_size(10).font_semibold().text_color(t.muted)
        .bg(this.glass?.raised ?? this.bk.button)
        .border(1).border_color(this.glass?.edge ?? withAlpha(t.muted, "44"))
        .when(Boolean(this.glass?.shine), (el) => this.glass.shine(el, `boss-tpl-${key}`, 10))
        .cursor_pointer().hover((s) => s.bg(this.glass?.hover ?? t.hover).text_color(t.foreground))
        .role("button").accessibility_label(`Use ${label} template`).tooltip(prompt)
        .on_click((_e, cx) => {
          this.bossInput.set_value(prompt);
          this.bossInput.focus();
          cx.stop_propagation();
          cx.notify();
        })
        .child(label)))
      .when(Boolean(historyPicker), (el) => el.child(historyPicker));
    return v_flex().min_w(0).gap(6)
      .child(templates)
      .child(v_flex().id("boss-request").min_h(48).rounded(this.glass ? 12 : R.card).bg(this.glass?.input ?? BOARD)
        .border(1).border_color(withAlpha(GROUP_NEON, empty ? "4d" : "99"))
        .when(!!this.glass, el => this.glass.field(el, this.bossInput))
        .child(div().min_h(46).px(10).py(7).cursor_text().on_click(() => this.bossInput.focus())
          .child(Textarea.new(this.bossInput).w_full().text_size(13)))
        .child(h_flex().px(10).pb(8).pt(2).gap(8).items_center()
          .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(NIGHT_OFF)
            .tooltip(shortcut).child(width < 480 ? "Ctrl+Enter" : shortcut))
          .child(h_flex().id("boss-assign").h(28).px(10).gap(5).flex_none().items_center().rounded(7)
            .text_size(12).font_semibold()
            .text_color(this.bossBusy ? t.accent : t.accent_foreground ?? BOARD)
            .bg(this.bossBusy ? withAlpha(t.accent, "26") : t.accent)
            .border(1).border_color(this.bossBusy ? withAlpha(t.accent, "66") : t.accent)
            .when(!this.bossBusy && !!this.glass, el => this.glass.primary(el, "boss-assign"))
            .when(!this.bossBusy && !this.glass, el => el.hover(s => s.bg(mixHex(t.accent, "#ffffff", 0.2))))
            .when(!this.bossBusy, (el) => el.cursor_pointer()
              .tooltip(`${tip} (Ctrl+Enter)`).on_click((_e, cx) => this.assign(cx)))
            .child(officeIcon(this.bossBusy ? "spinner" : bossAddr ? "send" : "plus", this.bossBusy ? t.accent : t.accent_foreground ?? BOARD, 13))
            .child(this.bossBusy ? (bossAddr ? "Sending…" : "Hiring…") : action))))
      .when(empty && Boolean(request), (el) => el
        .child(h_flex().px(2).gap(5).items_center()
          .child(officeIcon("file", GROUP_NEON, 12))
          .child(div().flex_1().min_w(0).truncate().text_size(10).text_color(NIGHT_TEXT)
            .tooltip(`The request the boss works on: ${request}`).child(`On: ${request}`))))
      .when(empty && !request && Boolean(last), (el) => el
        .child(h_flex().px(2).gap(4).items_center()
          .child(div().flex_1().min_w(0).truncate().text_size(10).text_color(t.muted).child(`Last: ${oneLine(last)}`))
          .child(div().id("boss-request-again").flex_none().text_size(11).font_semibold().text_color(t.accent).cursor_pointer()
            .when(Boolean(this.glass?.shine), el => this.glass.shine(el.px(6).bg(this.glass.raised), "boss-request-again"))
            .tooltip("Put your last request back in the box")
            .on_click((_e, cx) => {
              // A click from the previous render must not overwrite new typing.
              if (!this.bossInput.value()) this.bossInput.set_value(last);
              this.bossInput.focus();
              cx.stop_propagation();
              cx.notify();
            })
            .flex().items_center().gap(4).child(officeIcon("undo", t.accent, 12)).child("Use it"))));
  }

  // Keep Boss identity, progress and assignment on one plain, full-width
  // card. Folded: portrait and latest line, with Stop still actionable.
  /** @param {import("gpui-kit").Context} cx */
  bossBand(t, sp, list, team, width, cx) {
    this.boardNow = null;
    const room = this.room(sp);
    const bosses = this.bosses();
    const bossAddr = room ? bosses[room.id] ?? null : null;
    if (!bossAddr || this.bandFolded) this.accepting = null;
    const boss = bossAddr ? list.find((a) => a.address === bossAddr) ?? null : null;
    const hires = bossAddr ? team.bosses.get(bossAddr)?.staff ?? [] : [];
    const crew = list.filter((a) => hires.includes(a.address));
    const busy = crew.filter((a) => a.status === "working").length;
    // The cap counts hires at work; past it the count turns red.
    const crewText = hires.length ? `team ${hires.length} · ${busy}/${STAFF_CAP} working` : "";
    const over = busy > STAFF_CAP;
    const state = boss?.status ?? "idle";
    const kudos = this.trackKudos(cx, bossAddr ? `${room.id}:${bossAddr}` : null, boss, hires, crew,
      list.some((a) => a.status === "blocked"));
    // What it says: its office.say label, else its screen's last line.
    const said = (bossAddr && team.say.get(bossAddr)) || (bossAddr && this.bossSay?.key === bossAddr ? this.bossSay.line : "");
    const line = this.bossNote?.text ?? (said || (bossAddr ? (boss ? deskLabel({ agent: boss }) : "Getting ready…") : "No boss here yet · a request below hires one"));
    const lineColor = this.bossNote ? t[this.bossNote.tone] ?? t.foreground : bossAddr ? t.foreground : t.dim;
    // The request it was given: the box keeps your recent ones for this space
    // and the label says what it is working on now.
    const request = bossAddr ? team.requests?.get(bossAddr) ?? "" : "";
    const remembered = Array.isArray(this.requests?.[room?.id ?? ""]) ? this.requests[room.id] : [];
    // What Stop may stop: a boss at work (not one waiting for your answer or
    // blocked), and its hires at work or with no status (stand-ins).
    const stage = bossAddr ? team.stages?.get(bossAddr) : null;
    const bossDone = Boolean(bossAddr) && (stage === "done" || boss?.status === "done");
    const reviewButton = bossDone ? h_flex().id("boss-review-changes").h(26).px(7).flex_none().items_center().gap(4).rounded(R.card)
      .text_size(11).font_semibold().text_color(DONE_NEON).bg(this.glass?.raised ?? withAlpha(DONE_NEON, "1c"))
      .border(1).border_color(withAlpha(DONE_NEON, "66"))
      .when(Boolean(this.glass?.shine), (el) => this.glass.shine(el, "boss-review-changes", 13))
      .cursor_pointer().hover((s) => s.bg(this.glass?.hover ?? withAlpha(DONE_NEON, "30")))
      .role("button").accessibility_label("Review changes").tooltip("Open Changes → Review in the panel")
      .on_click(() => {
        setShared("office.filesTab", { tab: "review", at: Date.now() });
        run("layout.select", { stack: "panel-body", child: "files" });
        run("layout.show", { id: "panel" });
      })
      .child(officeIcon("diff", DONE_NEON, 12))
      .child("Review changes") : null;
    const activeStage = ["plan", "hire", "review", "report"].includes(stage);
    const bossStoppable = Boolean(bossAddr) && stage !== "waiting" && boss?.status !== "blocked"
      && (boss?.status === "working" || (boss?.status == null && activeStage));
    const stoppable = [...(bossStoppable ? [bossAddr] : []),
      ...crew.filter((a) => a.status === "working" || a.standIn).map((a) => a.address)];
    const tip = bossAddr ? "The boss · click for details, double-click for its terminal" : "The boss: give it a request and it hires the team";
    const onBoss = (e, cx) => {
      if (bossAddr) return e.click_count >= 2 ? run("agent.focus", { terminal: bossAddr }) : this.pick(bossAddr, cx);
      if (this.bandFolded) { this.foldBand(false); cx.notify(); }
      this.bossInput.focus();
    };
    const foldTip = this.bandFolded ? "Show the boss" : "Fold the boss away";
    const fold = div().id("boss-fold").size(24).flex().flex_none().items_center().justify_center().rounded(R.control).bg(this.glass?.raised ?? withAlpha(this.bk.shade, "cc"))
      .when(!!this.glass, el => this.glass.shine(el, "boss-fold", 12))
      .text_size(11).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground))
      .role("button").accessibility_label(foldTip).tooltip(foldTip)
      .on_click((_e, cx) => { this.foldBand(!this.bandFolded); cx.notify(); })
      .child(officeIcon(this.bandFolded ? "down" : "up", t.foreground, 13));
    // Stop, in the band and when it is folded: whoever is typing, the boss and
    // its hires. Only while there is something to stop.
    const hireStops = stoppable.length - Number(bossStoppable);
    const targets = [bossStoppable && "the boss", hireStops && `${hireStops} ${hireStops === 1 ? "hire" : "hires"}`].filter(Boolean);
    const stopTip = `Stop ${targets.join(" and ")}`;
    const stopButton = stoppable.length ? h_flex().id("boss-stop").h(26).px(7).flex_none().items_center().gap(4).rounded(R.card)
      .text_size(11).font_semibold().text_color("#ffd9d2").bg("#381e2c")
      .border(1).border_color(withAlpha(STOP_NEON, "66"))
      .when(!!this.glass, el => this.glass.shine(el, "boss-stop", 13))
      .cursor_pointer().hover((s) => s.bg("#3a1630"))
      .role("button").accessibility_label(stopTip).tooltip(stopTip)
      .on_click((_e, cx) => this.stop(stoppable, cx))
      .child(officeIcon(this.stopping ? "spinner" : "stop", "#ffd9d2", 12))
      .child(this.stopping ? "Stopping…" : "Stop") : null;
    if (this.bandFolded) {
      return h_flex().id("boss-band").h(BAND_FOLDED_H).flex_none().px(10).gap(8).items_center().bg(this.glass?.bar ?? this.bk.panel).border_b(1).border_color(this.glass?.rule ?? this.bk.edge)
        .child(div().id("boss").size(24).flex_none().border(1).border_color(t[state] ?? t.dim).bg(t.raised)
          .cursor_pointer().role("button").accessibility_label(tip).tooltip(tip).on_click(onBoss)
          .child(image(portraitPath("manager")).size(22)))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(lineColor).child(line))
        .when(Boolean(crewText) && width >= 480, el => el.child(div().max_w(150).truncate().text_size(10.5).text_color(over ? t.blocked : t.dim).tooltip(crewText).child(crewText)))
        .when(Boolean(reviewButton), (el) => el.child(reviewButton))
        .when(Boolean(stopButton), (el) => el.child(stopButton))
        .child(fold);
    }
    const known = this.known[room?.machine ?? ""];
    const pick = this.bossAgent(known);
    const colors = shared("space.colors") ?? {};
    const swatch = (s) => div().size(8).flex_none().bg(spaceColor(t, colors, s.id));
    const roomName = (s) => div().min_w(0).truncate().child(s.name);
    // Reserve the real header widths (including the parent panel inset).
    // At narrow widths the Lead / Stop control lives on an existing second row.
    const inner = width - 2 * BOSS_INSET - 22 - 10;
    const inlineLead = !bossAddr && width >= 520;
    const inlineStop = Boolean(stopButton) && width >= 380;
    const showCrew = Boolean(crewText) && width >= 560;
    const extras = (inlineLead ? 180 + 6 : 0) + (inlineStop ? 100 + 6 : 0) + (showCrew ? 104 + 6 : 0);
    const roomsMaxW = Math.min(240, inner - 82 - 24 - 3 * 6 - extras);
    const label = text => div().flex_none().text_size(10.5).font_semibold().text_color(t.muted).child(text);
    const rooms = room ? this.picker("room", t, [...(roomsMaxW >= 154 ? [label("Space")] : []), swatch(room), roomName(room)], `Requests go to ${room.name}`,
      sp.map((s) => ({ key: s.id, on: s.id === room.id,
        label: [swatch(s), div().flex_1().min_w(0).truncate().child(s.name),
          div().flex_none().px(4).rounded(R.tag).text_size(9.5).font_bold()
            .when(Boolean(bosses[s.id]), (el) => el.border(1).border_color(withAlpha(neonColor(NEON), "99")).text_color(neonColor(NEON)))
            .when(!bosses[s.id], (el) => el.text_color(NIGHT_OFF)).child(bosses[s.id] ? "BOSS" : "no boss")] })),
      (id) => {
        if (this.bossRoom !== id) this.accepting = null;
        this.bossRoom = id;
        localStorage.setItem("office.bossRoom", id);
      }, { title: "SPACES", color: spaceColor(t, colors, room.id), maxW: roomsMaxW }) : null;
    // Who leads a new team: only while the space has no boss.
    const agentsPick = bossAddr || !room ? null
      : known === undefined ? div().flex_none().text_size(10.5).text_color(t.dim).child("Looking for agents…")
      : !known.length ? div().flex_none().text_size(10.5).text_color(t.blocked).child("No agent installed")
      : this.picker("agent", t, [label("Lead"), programIcon(pick, t, 13), div().min_w(0).truncate().child(pick.name)], "The agent that leads the team (the orchestrator)",
        known.map((k) => ({ key: k.key, on: k.key === pick.key,
          label: [programIcon(k, t, 14), div().flex_1().min_w(0).truncate().child(k.name),
            ...(k.key === DEFAULT_BOSS ? [div().flex_none().text_size(10).text_color(t.dim).child("default")] : [])] })),
        (key) => { this.bossPick = key; localStorage.setItem("office.bossAgent", key); }, { title: "ORCHESTRATOR", color: NEON, maxW: 180 });
    const flow = bossAddr ? this.bossFlow(room.id) : null;
    const boardInner = inner - 14 - 6; // card padding, border and scrollbar
    const cols = Math.max(1, Math.floor((boardInner + 6) / 150));
    const noteW = Math.floor((boardInner - (cols - 1) * 6) / cols);
    const board = bossAddr ? this.board(t, bossAddr, room, list, team, noteW) : null;
    const stateColor = t[state] ?? t.dim;
    const stateText = { working: "Working", blocked: "Waiting", done: "Done" }[state] ?? "Idle";
    const lineTone = this.bossNote ? t[this.bossNote.tone] ?? t.foreground : bossAddr ? stateColor : t.dim;
    const portrait = h_flex().id("boss").w(82).h(30).gap(6).flex_none().items_center()
      .role("button").accessibility_label(tip).cursor_pointer().tooltip(tip).on_click(onBoss)
      .child(div().size(26).flex_none().rounded(R.card).overflow_hidden().border(1).border_color(stateColor).bg(t.raised)
        .child(image(portraitPath("manager")).size(24)))
      .child(v_flex().min_w(0)
        .child(div().text_size(11).font_bold().text_color(t.foreground).child("BOSS"))
        .when(Boolean(bossAddr), el => el.child(div().truncate().text_size(10).text_color(stateColor).child(stateText))))
      .when(kudos, el => el.child(div().relative().size(0).children(this.fx.at(KUDOS_FX, { top: 8, scale: 0.4 }))));
    return v_flex().id("boss-band").flex_none().p(BOSS_INSET)
      .bg(this.glass?.bar ?? this.bk.panel).border_b(1).border_color(this.glass?.rule ?? this.bk.edge)
      .child(v_flex().id("boss-controls").w_full().min_w(0).p(10).gap(8).rounded(this.glass ? 14 : R.room)
        .bg(this.glass?.card ?? t.canvas ?? BOARD).border(1).border_color(this.glass?.edge ?? t.border)
        .child(h_flex().id("boss-header").h(30).gap(6).items_center()
          .child(portrait)
          .when(!rooms, el => el.child(div().min_w(0).truncate().text_size(11).text_color(t.muted).child("Open a space first")))
          .when(Boolean(rooms), el => el.child(rooms))
          .when(Boolean(agentsPick) && inlineLead, el => el.child(agentsPick))
          .child(div().flex_1().min_w(0))
          .when(showCrew, el => el.child(h_flex().max_w(104).h(24).gap(4).items_center().tooltip(crewText)
            .child(officeIcon("members", over ? t.blocked : t.muted, 13))
            .child(div().min_w(0).truncate().text_size(10.5).text_color(over ? t.blocked : t.muted).child(`${busy}/${STAFF_CAP} working`))))
          .when(inlineStop, el => el.child(stopButton))
          .child(fold))
        .when(Boolean(agentsPick) && !inlineLead, el => el.child(h_flex().h(26).items_center().child(agentsPick)))
        .when(Boolean(flow), el => el.child(this.flowNotes("band", flow, t, width < 360)))
        .when(Boolean(board), el => el.child(board))
        .when(Boolean(bossAddr || this.bossNote), el => el.child(h_flex().id("boss-update").min_h(18).gap(6).items_center()
          .child(officeIcon("board", lineTone, 14))
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(lineColor).tooltip(line).child(line))
          .when(Boolean(reviewButton), row => row.child(reviewButton))
          .when(Boolean(stopButton) && !inlineStop, row => row.child(stopButton))))
        .child(this.bossComposer(t, width, bossAddr, pick, request, remembered)));
  }

  // ---- needs you ----

  // One waiting agent at a time (› for the next): who, its question as its
  // screen shows it, and its choices. Nothing is answered for you.
  needsYou(list, roles, sp, t, mono) {
    const waiting = list.filter((a) => a.status === "blocked");
    const a = this.approval.select(waiting, a => a.address);
    if (!a) return null;
    const job = roles.get(a.address);
    const src = portraitPath(job);
    const tab = sp.flatMap((s) => s.tabs ?? []).find((c) => c.id === a.tab);
    const since = ago(tab?.changed_at, this.now);
    return v_flex().id("needs-you").relative().flex_none().mx(8).mt(8).p(9).gap(6).rounded(this.glass ? 14 : 10)
      .when(!!this.glass, (el) => el.overflow_hidden().bg(this.glass.card).border(1).border_color(this.glass.edge).child(this.glass.topRim(14)))
      .when(!this.glass, (el) => el.bg(this.bk.alert).border(1).border_color(withAlpha(t.blocked, "99")))
      .child(h_flex().gap(8).items_center()
        .child(div().size(30).flex_none().rounded(R.card).overflow_hidden().border(1).border_color(t.blocked).bg(this.glass?.raised ?? t.raised).when(Boolean(src), (el) => el.child(image(src).size(28))))
        .child(v_flex().flex_1().min_w(0)
          .child(div().truncate().text_size(12).font_bold().text_color(t.foreground)
            .child(`Needs you · ${deskLabel({ agent: a }) || "Agent"} · ${a.program?.name ?? "Agent"}`))
          .child(div().truncate().text_size(10.5).text_color(t.dim).child(`${a.space_name} › ${a.tab_name}${since ? ` · waiting ${since}` : ""}`)))
        .child(this.small("ask-inspect", "", "Inspect · Preview terminal", t, (_e, cx) => this.pick(a.address, cx), "peek"))
        .child(this.small("ask-open", "", "Open terminal in its tab", t, () => run("agent.focus", { terminal: a.address }), "expand")))
      .child(this.approval.body({ glass: this.glass, bg: this.glass?.input ?? this.bk.panel, border: this.glass?.edge ?? t.border, fg: t.foreground, accent: t.blocked,
        hover: t.hover, muted: t.muted, ink: BOARD }, mono));
  }

  // Off means no effect-only snapshot/diff or preload nodes.
  // Take a fresh baseline when effects come back on, never replay work done while muted.
  syncEffects(cx, sp, ps, live) {
    if (this.fx.quiet(true)) {
      if (this.fxLoad !== null) {
        this.fxTimer?.cancel();
        this.fxTimer = this.fxLoad = this.fxSeen = null;
        this.fx.on.clear();
      }
      return;
    }
    if (this.fxLoad === null) {
      if (this.wide && !this.shown()) return;
      this.fxLoad = true;
      const warm = this.fxTimer = cx.timer.after(FX_WARM, (cx) => {
        if (this.fxTimer !== warm) return;
        this.fxLoad = false;
        cx.notify();
      });
    }
    const seen = officeSnapshot(sp, ps, live, focused()?.pane ?? null, machines());
    if (this.fxSeen && Date.now() >= this.fxReadyAt) {
      for (const e of officeChanges(this.fxSeen, seen)) this.fx.play(cx, e.name, e.key);
    }
    this.fxSeen = seen;
  }

  terminalIndex(terms) {
    const index = new Map();
    for (const t of terms) if (typeof t?.address === "string") index.set(t.address, t);
    return index;
  }

  paneIndex(ps) {
    const index = new Map();
    // A terminal can appear in multiple panes. Keep the first, like Array.find.
    for (const p of ps) if (p.terminal && !index.has(p.terminal)) index.set(p.terminal, p);
    return index;
  }

  // Cache only the inputs deskJobs and uniqueFaces use, never live agent objects.
  deskRoles(sp, ps, list, byTab, bosses) {
    const inputs = [this.jobs, bosses.length, ...bosses, list.length];
    for (const a of list) inputs.push(a.tab_name);
    for (const s of sp) for (const tab of s.tabs ?? []) {
      const desks = byTab.get(tab.id) ?? [];
      inputs.push(tab.name, desks.length);
      for (const d of desks) inputs.push(d.agent?.address);
    }
    const prev = this.roleInputs;
    if (prev?.length === inputs.length && inputs.every((v, i) => v === prev[i])) return this.roles;
    const seats = deskJobs(sp, ps, list, { Boss: "manager", ...this.jobs }, byTab);
    for (const boss of bosses) seats.set(boss, "manager");
    this.roles = uniqueFaces(seats, bosses);
    this.roleInputs = inputs;
    return this.roles;
  }

  publishOrder(seated) {
    const next = seated.filter(a => !a.standIn).map(a => a.address);
    if (this.lastOrder?.length === next.length && next.every((addr, i) => addr === this.lastOrder[i])) return;
    setAgentOrder(next);
    this.lastOrder = next;
  }

  render(cx) {
    if (this.deskHead) return this.deskHead.render(cx);
    const { aurora, wide } = props() ?? {};
    this.wide = Boolean(wide);
    if (this.wide && !this.shown()) {
      this.fxSeen = null;
      return div();
    }
    if (!this.wide) this.syncUsageAsk(cx);
    this.glass = aurora === true ? panelGlass(this) : null;
    const base = theme();
    const t = this.glass ? { ...base, ...this.glass.sidebar.text } : base;
    this.bk = backings(t);
    const sp = spaces();
    const ps = panes();
    const terms = terminals() ?? [];
    this.hot = shared("office.hover") ?? null;
    // Only the panel lays desks out the way a tab is split (Herdr's layout document).
    if (this.wide) this.watchShape(cx, sp, ps);
    const live = agents();
    this.syncEffects(cx, sp, ps, live);
    return this.drawOffice(cx, this.deskModel(cx, sp, ps, live, terms), aurora, t);
  }

  deskModel(cx, sp, ps, live, terms) {
    const prev = this.bosses();
    const last = this.cachedDesks;
    if (last && sameSnapshot(prev, last.found) && sameSnapshot(live, last.live)
        && sameSnapshot(sp, last.sp) && sameSnapshot(ps, last.ps) && sameSnapshot(terms, last.terms)) {
      // Marking a boss can fail asynchronously; don't cache the retry away.
      this.shareBosses(last.found, terms, cx, last.byAddress);
      return last;
    }
    const byAddress = this.terminalIndex(terms), byTerminal = this.paneIndex(ps);
    const found = findBosses({ spaces: sp, panes: ps, terminals: terms, agents: live, prev });
    this.shareBosses(found, terms, cx, byAddress);
    // A boss's hires without a pane of their own sit in the boss's tab.
    const team = this.team(sp, ps, live, terms, byAddress, byTerminal, found);
    const paneIds = new Set(ps.map((p) => p.pane));
    // A hire Herdr gets no status from (an agent it doesn't know) still gets a
    // desk: its terminal stands in.
    const reporting = new Set(live.map((a) => a.address));
    this.standIns = new Map();
    for (const [addr, at] of team.staff) {
      const term = byAddress.get(addr);
      if (reporting.has(addr) || !isHire(term)) continue;
      this.standIns.set(addr, standIn(term, byTerminal.get(addr), at));
    }
    const list = [...live, ...this.standIns.values()].map((a) => {
      const at = team.staff.get(a.address);
      if (!at) return a;
      // A hire's desk says its task (office.task), when it has one.
      const task = team.tasks.get(a.address);
      const hire = task ? { ...a, title: task } : a;
      return a.pane && paneIds.has(a.pane)
        ? hire
        : { ...hire, tab: at.tab.id, tab_name: at.tab.name, space: at.space.id, space_name: at.space.name };
    });
    this.teamNow = team; // the rugs read their space's boss flow from these
    this.listNow = list;
    const byTab = tabDesks(sp, ps, list);
    const plan = officePlan(sp, ps, list, byTab);
    this.cachedDesks = { sp, ps, live, terms, found, byAddress, team, list, byTab, plan };
    return this.cachedDesks;
  }

  drawOffice(cx, { sp, ps, live, terms, team, list, byTab, plan }, aurora, t) {
    // A face each: the boss keeps the manager's, and its hires take the room's
    // free ones, so a team of developers is a team of different people (their
    // names say what they do; a name no longer picks a face).
    const roles = this.deskRoles(sp, ps, list, byTab, [...team.bosses.keys()]);
    if (!this.wide) {
      this.reflect = aurora === true ? (this.glass?.reflect ?? plainControls) : glassControls(this);
      this.shareTaskBoss(sp.find((s) => s.active)?.id, team, list, terms);
      if (this.sharedRoles !== roles) {
        this.shareFaces(roles);
        this.sharedRoles = roles;
      }
      // agent.next / agent.prev walk the agents in the order they are drawn.
      const sidebar = find(layout(), "sidebar");
      const back = away() || sidebar?.hidden ? null : this.observeDesk(focused(), { sp, ps, live, terms, hosts: machines });
      this.sideW = sidebar?.size?.px ?? Infinity;
      if (this.sideW < 160) {
        this.publishOrder(plan.flatMap((row) => row.tabs.flatMap((c) => c.desks.filter((d) => d.agent).map((d) => d.agent))));
        return this.rail(plan, roles, t, back);
      }
      const deck = listDeck(plan, this.groupFolds.apply(this.groups()));
      this.publishOrder(deck.flatMap((part) => part.rows.flatMap((r) => r.staff.map((d) => d.agent))));
      return this.list(deck, roles, list, t, cx, back);
    }
    const width = this.wide ? find(layout(), "panel")?.size?.px ?? 640 : 300;
    this.z = this.wide ? WIDE : SMALL;
    this.most = this.wide ? fitAcross(width - this.z.pad, this.z.slot, this.z.gap) : MOST_ACROSS;
    this.now = Date.now();
    this.hat = holidays(new Date());
    this.bossAddrs = new Set(Object.values(this.bosses()));
    // Each space's own folder, as a desk shows one (shortPath), and its room
    // number, as Spaces numbers its doors.
    this.roots = new Map(sp.map((s) => [s.id, shortPath(s.folder || spaceFolder(s, ps))]));
    this.roomNo = shared("space.numbers") ?? {};
    this.worktrees = shared("space.trees") ?? {};
    // The branches each room's terminals are on (worktrees.js): several, each desk says its own.
    this.branches = branchesBySpace(sp, ps);
    // All counts what the floor shows: every desk, a terminal's too.
    const desks = plan.reduce((sum, row) => sum + row.tabs.reduce((k, c) => k + c.desks.length, 0), 0);
    const filter = this.wide ? this.filter : "all";
    // Filtered, a tab shows some of its desks: the split no longer fits them.
    const trees = filter === "all" ? this.treesFor(plan) : new Map();
    const shown = filterPlan(plan, filter);
    // Groups you made yourself: each band holds the spaces you put in it.
    const groups = this.groupFolds.apply(this.groups());
    // A worktree's room under its repo's, as Spaces lists it ("space.trees",
    // worktrees.js), when the two are in the same group.
    const nest = Object.fromEntries(Object.entries(this.worktrees)
      .filter(([kid, top]) => groupOf(groups, kid) === groupOf(groups, top)));
    const deck = planGroups(nestRows(shown, nest), groups);
    const colors = shared("space.colors") ?? {};
    const n = tally(list);
    // The terminals' code font, for the inspector's screen.
    let mono = "monospace";
    try { mono = cx.theme()?.typography?.mono || mono; } catch {}
    const storage = this.wide && filter === "all" ? this.storage(sp, ps, t) : null;
    if (this.wide) {
      const room = this.room(sp);
      const key = room?.machine ?? "";
      if (room && !(key in this.known) && !this.loadingKnown.has(key)) this.loadKnown(room.machine ?? null, cx);
    }
    const moveLine = !this.wide ? null
      : this.drag?.moved ? { text: `Drop ${this.drag.name} on Move here in another tab to move them there`, tone: t.accent }
      : this.moveNote ? { text: this.moveNote.text, tone: t[this.moveNote.tone] ?? t.muted } : null;
    const empty = plan.length === 0 ? "Nobody in yet. Open a space to start."
      : { working: "Nobody at work right now.", blocked: "Nobody needs you.", done: "Nothing finished yet." }[filter];
    const target = this.wide ? this.target() : null;
    return v_flex()
      .id("office")
      .size_full()
      .min_h(0)
      .relative()
      .overflow_hidden()
      .bg(this.glass?.sidebar.shade ?? (aurora === true ? "#00000000" : t.canvas))
      .text_color(t.foreground)
      // Letting go anywhere but a lit Add desk (which stops this) drops a drag.
      .when(this.wide, (el) => el.on_mouse_up("left", (_e, cx) => {
        const was = this.drag?.moved;
        this.drag = null;
        if (was) cx.notify();
      }))
      .when(this.fxLoad === true, (el) => el.children(this.fx.preload()))
      .when(this.wide, (el) => {
        const ask = this.needsYou(list, roles, sp, t, mono);
        return el.child(this.header(t)).child(this.bossBand(t, sp, list, team, width, cx))
          .child(this.floorFilters(n, desks, t, width))
          .when(Boolean(ask), (el) => el.child(ask));
      })
      .child(v_flex().id("office-floor").flex_1().min_h(0).p(this.wide ? 10 : 8).gap(this.wide ? 10 : 8).overflow_y_scrollbar()
        .when(Boolean(moveLine), (el) => el.child(div().flex_none().text_size(11).text_color(moveLine.tone).child(moveLine.text)))
        .children(deck.map((part) => (part.band ? this.groupBand(part, roles, colors, trees, t) : this.rug(part.rows[0], roles, colors, trees, t))))
        .when(deck.length === 0, (el) => el.child(div().p(8).text_size(12).text_color(t.dim).child(empty ?? "Nobody here.")))
        .when(Boolean(storage), (el) => el.child(storage))
        .when(this.wide, (el) => el.child(h_flex().flex_none().child(this.button("office-new-space", "+ New space", "A new space where you are now, or in a folder you pick", t, () => openOverlay({ mod: "office-space-new", kind: "dialog", ...dialogFrame(), width: 480, height: 480, props: { machine: spaces().find((s) => s.active)?.machine ?? null } }))))))
      .when(Boolean(target), (el) => el.child(this.inspector(target, roles, t)));
  }
}
