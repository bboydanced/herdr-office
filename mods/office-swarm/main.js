// Office Swarm: Antigravity-style heterogeneous multi-agent swarm panel.
// 4-tab layout: Overview (Goal / Tasks / Threads / The team), Board (Search + Rich Feed + Composer),
// Members (Heterogeneous CLI Engines + Worktree Handoffs + Hot-Swap), Graph (Hive Honeycomb + Mentions + Replay).
import { View, div, svg, image, PathBuilder } from "gpui-kit";
import {
  h_flex,
  v_flex,
  InputState,
  Input,
  TextareaState,
  Textarea,
  TextView,
  ScrollHandle,
  SliderState,
  Slider,
  SliderTrack,
  SliderIndicator,
  SliderThumb,
} from "gpui-base";
import {
  spaces,
  agents as liveAgents,
  panes,
  terminals,
  theme,
  exec,
  home,
  appHome,
  checking,
  run,
  layout,
  window as herdrWindow,
  props,
  closeOverlay,
  nextCommand,
  watchFolder,
  settings,
  shared,
} from "herdr";
import { Approval } from "./approval.js";
import { panelGlass, watchFields } from "./glass.js";
import { openDeskWindow } from "./desk-window.js";
import { officeIcon } from "./icons.js";
import { BOARD, neonColor, neonSign } from "./neon.js";

// Keep the carpet between sections; give text an opaque surface.
const CARPET = "#242738";
const R = { tag: 3, control: 5, card: 6, room: 8 };
const GROUP_NEON = "#7fe3f0";
const SWARM_NEON = "#f9e2af"; // the Swarm button's sign in the tab bar (office-tabs)
const DONE_NEON = "#a6da95";
const STOP_NEON = "#ff6b5a";
const NIGHT_TEXT = "#c3cbe6";
const NIGHT_OFF = "#6f7898";
const NIGHT_HOVER = "#241c42";
// One native edge per section. Rows in the same card share their background.
const sectionCard = (c, id, border = c.border) => v_flex().id(id).relative().flex_none().min_w(0)
  .rounded(c.glass ? 13 : R.room).bg(c.card).border(1).border_color(border).overflow_hidden()
  .when(!!c.glass, el => el.child(c.glass.topRim(13)));

function sectionTitle(c, icon, title, count) {
  return h_flex().gap(7).items_center().min_w(0)
    .child(officeIcon(icon, c.blue, 15))
    .child(div().text_size(13).font_semibold().text_color(c.fg).child(title))
    .when(count != null, el => el.child(div().text_size(11.5).text_color(c.muted).child(String(count))));
}

function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

const MANAGED_ENGINES = {
  claude: { key: "claude", label: "Claude Code", icon: "icons/claude.svg", tint: false },
  codex: { key: "codex", label: "Codex", icon: "icons/codex.svg", tint: false },
  pi: { key: "pi", label: "Pi", icon: "icons/pi.svg", tint: true },
};

// UI presets for new launches only. Never rewrite an existing member's engine.
const ROLE_ENGINES = new Map([
  ["coordinator", ["claude", "codex"]],
  ["worker", ["claude", "pi"]],
  ["verifier", ["claude", "pi"]],
  ["monitor", ["claude", "pi"]],
]);

// These local preferences are for new launches only, never explicit switches or revives.
const ENGINE_MEMORY = "office.swarm.rememberEngines";
const MEMORY_ROLES = ["coordinator", "worker", "verifier"];

const ROLE_LABELS = {
  coordinator: "Coordinator",
  worker: "Worker",
  verifier: "Verifier",
  monitor: "Monitor",
};

function liveCoordinatorEngine(agent) {
  const normalize = value => String(value || "").trim().toLowerCase().replace(/\s+/g, "-");
  const engine = name => {
    if (["claude", "claude-code", "cc"].includes(name)) return "claude";
    if (["codex", "openai-codex"].includes(name)) return "codex";
    return "";
  };
  // The reported app and program key identify the engine; the display name can
  // be customized. Herdr uses the generic "agent" key for unrecognized reports.
  const reportedApp = normalize(agent.app);
  const programKey = normalize(agent.program?.key);
  const app = engine(reportedApp);
  const program = engine(programKey);
  if (reportedApp) {
    if (!app || (programKey && programKey !== "agent" && program !== app)) return "";
    return app;
  }
  if (programKey) return program;
  // Older metadata may only have a display name.
  return engine(normalize(agent.program?.name));
}

const WORKER_TONES = ["blue", "emerald", "violet", "amber"];

function hashString(str) {
  let h = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function workerArt(member) {
  if (!member) return "blue";
  if (member.role === "verifier") return "verifier";
  if (member.role === "monitor") return "monitor";
  return WORKER_TONES[hashString(member.name) % WORKER_TONES.length];
}

// Keep the sprite intact in both the Hive graph and member tiles.
function beeSprite(path, size, round = 0) {
  return image(path).w(size).h(size).flex_none().rounded(round);
}

function memberAvatarPath(member, muted = false) {
  if (member?.role === "coordinator" || member?.name === "coordinator") {
    return "mods/office-swarm/avatar-queen.svg";
  }
  if (muted || member?.lifecycle === "killed") {
    return "mods/office-swarm/avatar-worker-muted.svg";
  }
  return `mods/office-swarm/avatar-worker-${workerArt(member)}.svg`;
}

function memberBeePath(member, muted = false) {
  if (member?.role === "coordinator" || member?.name === "coordinator") {
    return "mods/office-swarm/bee-queen.svg";
  }
  if (muted) {
    return "mods/office-swarm/bee-worker-muted.svg";
  }
  return `mods/office-swarm/bee-worker-${workerArt(member)}.svg`;
}

function agentIcon(meta, size, color) {
  if (!meta?.icon) return null;
  return meta.tint
    ? svg(meta.icon).size(size).flex_none().text_color(color)
    : image(meta.icon).w(size).h(size).flex_none();
}

// Keep the night palette even when the app uses a light theme.
// 'bg' is transparent for the gutter, never behind message or task content.
function buildPalette(t, embedded = false, glass = null) {
  return {
    glass,
    dark: true,
    bg: "#00000000",
    chrome: glass?.bar ?? (embedded ? "#110e1952" : "#1b1830"),
    card: glass?.card ?? BOARD,
    cardRaised: glass?.raised ?? "#211a3b",
    cardHover: glass?.hover ?? NIGHT_HOVER,
    inputBg: glass?.input ?? "#120e22",
    border: glass?.edge ?? "#3a3360",
    borderSubtle: glass?.rule ?? "#2a2448",
    fg: "#eef1ff",
    body: NIGHT_TEXT,
    muted: glass ? t.muted : "#9aa3c4",
    dim: glass ? t.dim : NIGHT_OFF,
    green: DONE_NEON,
    greenSoft: "#1f2e2a",
    greenHexFill: "#18211f",
    blue: GROUP_NEON,
    blueSoft: "#16283a",
    blueHexFill: "#141f2b",
    amber: "#f5c26b",
    amberSoft: "#2e2516",
    amberHexFill: "#221c14",
    danger: t.blocked || STOP_NEON,
    hexFillIdle: "#1a1531",
    hexBorderIdle: "#3b3366",
    pillBg: glass?.selected ?? "#2a2248",
    pillText: NIGHT_TEXT,
    trackBg: "#2e2850",
    trackFill: GROUP_NEON,
    solid: SWARM_NEON,
    solidFg: BOARD,
    accent: t.accent || GROUP_NEON,
    working: t.working || GROUP_NEON,
  };
}

function formField(c, state, { multiline = false, height = 32, border = c.border } = {}) {
  const el = multiline ? Textarea.new(state).h(92).p(10) : Input.new(state).h(height).px(10).items_center();
  el.text_color(c.fg);
  return c.glass ? c.glass.field(el, state) : el.rounded(7).border(1).border_color(border).bg(c.inputBg);
}

function formatBoardTimestamp(epochSeconds) {
  if (!Number.isFinite(epochSeconds) || epochSeconds <= 0) return "";
  const d = new Date(epochSeconds * 1000);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${m}/${day} ${hh}:${mm}`;
}

function formatDurationSpan(posts) {
  if (!posts || posts.length < 2) return "just now";
  const first = Number(posts[0]?.created_at || 0);
  const last = Number(posts[posts.length - 1]?.created_at || 0);
  const secs = Math.max(0, Math.round(last - first));
  if (secs < 60) return `over ${Math.max(1, secs)}s`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `over ${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  return remM > 0 ? `over ${hrs}h ${remM}m` : `over ${hrs}h`;
}

function activeSpaceFolder(space, allPanes) {
  if (!space) return null;
  const tabIds = new Set((space.tabs ?? []).map(c => c.id));
  return allPanes.find(p => tabIds.has(p.tab) && p.cwd)?.cwd || space.folder || null;
}

function truncateText(text, maxLen) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (s.length <= maxLen) return s;
  return s.slice(0, Math.max(1, maxLen - 1)).trimEnd() + "…";
}

function splitGoalHeadline(title, goal) {
  const g = String(goal || "").trim();
  const t = String(title || "").trim();
  if (!g) return { headline: t || "Swarm Goal", subline: "" };
  const lines = g.split(/\n+/).map(l => l.trim()).filter(Boolean);
  if (lines.length >= 2) {
    return { headline: lines[0], subline: lines.slice(1).join(" ") };
  }
  // Split only on true sentence endings (Chinese period or English period+space), never arbitrary mid-sentence spaces
  const m = g.match(/^([^。.!?\n]{8,100}[。!?]|[^.\n]{8,100}\.(?=\s))\s+(.+)$/);
  if (m) {
    return { headline: m[1].trim(), subline: m[2].trim() };
  }
  if (t && t.toLowerCase() !== g.toLowerCase()) {
    return { headline: t, subline: g };
  }
  return { headline: g, subline: "" };
}

// Highlight @mentions and #seq tokens cleanly in Board Markdown without touching existing code blocks/spans
function enhanceBoardMarkdown(raw) {
  const text = String(raw || "");
  if (!text) return "";
  const parts = text.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part; // preserve code blocks & inline code verbatim
      return part
        .replace(/(^|[\s(（\[])(@[a-zA-Z0-9][a-zA-Z0-9_-]{0,30})\b/g, "$1**`$2`**")
        .replace(/(^|[\s(（\[])(#[0-9]{1,5})\b/g, "$1`$2`");
    })
    .join("");
}

function paintPath(path, color) {
  const w = globalThis.window;
  if (w && typeof w.paint_path === "function" && path) {
    return w.paint_path(path, color);
  }
  return null;
}

function hexPolygonPoints(cx, cy, r) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i; // Flat-top hexagon (0°, 60°, 120°, 180°, 240°, 300°)
    pts.push([cx + r * Math.cos(angle), cy + r * Math.sin(angle)]);
  }
  return pts;
}

function buildPolygonFill(pts) {
  if (!PathBuilder || typeof PathBuilder.fill !== "function") return null;
  return PathBuilder.fill().add_polygon(pts, true).build();
}

function buildPolygonStroke(pts, width) {
  if (!PathBuilder || typeof PathBuilder.stroke !== "function") return null;
  return PathBuilder.stroke(width).add_polygon(pts, true).build();
}

function buildArrowPaths(x1, y1, x2, y2, width, dashed = false, headLen = 8, curveOffset = 0) {
  if (!PathBuilder || typeof PathBuilder.stroke !== "function") return { line: null, head: null };
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  const nx = -uy;
  const ny = ux;

  const lineBuilder = PathBuilder.stroke(width);
  if (dashed && typeof lineBuilder.dash_array === "function") {
    lineBuilder.dash_array([5, 4]);
  }
  const mx = (x1 + x2) / 2 + nx * curveOffset;
  const my = (y1 + y2) / 2 + ny * curveOffset;

  let tx = ux;
  let ty = uy;
  if (Math.abs(curveOffset) > 0.5) {
    lineBuilder.move_to(x1, y1).curve_to(x2, y2, mx, my);
    const tdx = x2 - mx;
    const tdy = y2 - my;
    const tdist = Math.hypot(tdx, tdy) || 1;
    tx = tdx / tdist;
    ty = tdy / tdist;
  } else {
    lineBuilder.move_to(x1, y1).line_to(x2, y2);
  }
  const line = lineBuilder.build();

  const px = -ty;
  const py = tx;
  const baseX = x2 - tx * headLen;
  const baseY = y2 - ty * headLen;
  const wing = headLen * 0.52;
  const head = buildPolygonFill([
    [x2, y2],
    [baseX + px * wing, baseY + py * wing],
    [baseX - px * wing, baseY - py * wing],
  ]);
  return { line, head };
}

function seqToSliderVal(seq, maxSeq) {
  if (!maxSeq || maxSeq <= 1 || seq === null) return 1000;
  const clamped = Math.max(1, Math.min(maxSeq, seq));
  return Math.round(((clamped - 1) / (maxSeq - 1)) * 1000);
}

function sliderValToSeq(val, maxSeq) {
  const num = Array.isArray(val) ? Number(val[0]) : Number(val);
  if (!maxSeq || maxSeq <= 1 || !Number.isFinite(num) || num >= 995) return null;
  const seq = Math.round(1 + (Math.max(0, Math.min(1000, num)) / 1000) * (maxSeq - 1));
  return seq >= maxSeq ? null : Math.max(1, seq);
}

export default class SwarmPanel extends View {
  init(initialProps, cx) {
    const p = initialProps ?? props() ?? {};
    this.python = p.python || "python3";
    this.overlayId = p.overlay || null;
    this.width = this.overlayId ? 780 : 420;
    this.tab = p.tab || "overview"; // "overview" | "board" | "members" | "graph"
    this.graphMode = "hive"; // "hive" | "mentions"
    this.drawer = null; // null | "new-swarm" | "add-member" | "steer" | "switch" | "diff" | "docs"

    this.swarms = [];
    this.selectedSwarmId = p.swarm || "";
    this.detail = null;
    this.knownAgents = null; // Set from the CLI snapshot, not inferred from local defaults.
    this.spaceId = "";
    this.busy = false;
    this.refreshing = false;
    this.queuedRefresh = null;
    this.selectionVersion = 0;
    this.error = "";
    this.notice = "";

    // Overview interactive state
    this.tasksExpanded = false;
    this.expandedThreads = new Set();

    // Board interactive state
    this.follow = true;
    this.memberFilter = "";
    this.searchQuery = "";
    this.showFilterBar = false;
    this.kindFilter = "all"; // "all" | "done" | "brief"
    this.selectedPostSeq = 0;
    this.expandedPosts = new Set();

    // Members interactive state
    this.foldedRetired = true;
    this.hoveredMember = null;
    this.steerTarget = "";
    this.switchTarget = "";
    this.switchAgent = "";

    // Graph & Replay state
    this.replaySeq = null; // null = Live
    this.replayPlaying = false;
    this.replayPacing = "even"; // "even" | "realtime"
    this.replaySpeed = 1; // 0.5 | 1 | 2 | 4
    this.playbackTask = null;
    this.selectedHexId = "";

    // Docs drawer state (.office-swarm/ worktree handoffs)
    this.activeDocTab = "CONTEXT.md";

    // Form fields
    this.rememberEngines = false;
    this.engineFormVersion = 0;
    this.coordMode = "spawn"; // "existing" | "spawn" | "human"
    this.coordAddress = "";
    this.coordAgent = "";
    this.newMemberRole = "worker";
    this.newMemberAgent = "";
    this.newMemberWorkspace = "worktree";
    this.newMemberCount = 1;
    this.cleanupWorktreeOnKill = true;
    this.confirmClear = null;
    this.boardDrafts = new Map();

    this.inputFocused = false;
    this.boardScroll = ScrollHandle.new();
    this.handle = cx.focus_handle();

    // Retained slider state for Graph timeline scrubbing
    this.replaySlider = SliderState.new({ min: 0, max: 1000, step: 1, value: 1000 });
    this.replaySlider.on("change", (val, cx) => {
      const posts = this.detail?.posts ?? [];
      const maxSeq = posts.length ? posts[posts.length - 1].seq : 0;
      this.stopPlayback();
      this.replaySeq = sliderValToSeq(val, maxSeq);
      cx.notify();
    });

    // Retained inputs
    this.searchInput = InputState.new({ placeholder: "Search" });
    this.searchInput.on("change", (_e, cx) => {
      this.searchQuery = this.searchInput.value();
      cx.notify();
    });

    this.postInput = InputState.new({ placeholder: "Post to shared board (use @coordinator / @all to wake)…" });
    this.postInput.on("submit", (_e, cx) => this.submitBoardPost(cx));

    this.swarmTitleInput = InputState.new({ placeholder: "Swarm title (e.g., API Auth & Test Refactor)" });

    this.swarmGoalInput = TextareaState.new({
      placeholder: "Describe the overall goal, module boundaries, and verification gate…",
      rows: 4,
    });

    this.memberNameInput = InputState.new({ placeholder: "Member handle (e.g., auth-api, verifier)" });

    this.memberThreadInput = InputState.new({ placeholder: "Optional Thread group (e.g., Final release verification gate)" });

    this.memberModelInput = InputState.new({ placeholder: "Optional model override (leave blank for default)" });

    this.memberBriefInput = TextareaState.new({
      placeholder: "Public assignment brief (owned files, constraints, verification gate, and who to @mention when done)…",
      rows: 4,
    });

    this.steerInput = InputState.new({ placeholder: "Direct 1-on-1 message to member terminal (off-board)…" });
    this.steerInput.on("submit", (_e, cx) => this.submitSteer(cx));

    this.switchModelInput = InputState.new({ placeholder: "Optional new model override (leave blank for default)" });
    this.switchModelInput.on("submit", (_e, cx) => this.submitSwitchEngine(cx));

    this.docAppendInput = InputState.new({ placeholder: "Append note, decision, or handoff checkpoint to .office-swarm/…" });
    watchFields(this, this.searchInput, this.postInput, this.swarmTitleInput, this.swarmGoalInput,
      this.memberNameInput, this.memberThreadInput, this.memberModelInput, this.memberBriefInput,
      this.steerInput, this.switchModelInput, this.docAppendInput);
    this.docAppendInput.on("submit", (_e, cx) => this.submitDocAppend(cx));

    this.watchHandle = null;
    this.watching = false;
    this.approval = new Approval(focused => { this.inputFocused = focused; });

    if (checking()) return;

    // Nothing runs while the panel is closed: the first show loads a snapshot.
    this.wasShown = this.isPanelShown();
    if (this.wasShown) {
      this.refresh(cx, true);
      this.startEventWatch(cx);
    }

    cx.spawn(async cx => {
      for (;;) {
        const cmd = await nextCommand();
        if (cmd === "focus") {
          this.handle.focus();
          cx.notify();
        } else if (cmd === "toggle" || cmd === "collapse" || cmd === "expand") {
          this.toggleSidePanel(cmd, cx);
        } else if (cmd === "board") {
          run("mod.open", { name: "office-swarm" });
        } else if (cmd === "board-tab") {
          this.tab = "board";
          this.drawer = null;
          cx.notify();
        } else if (cmd === "mentions") {
          this.tab = "graph";
          this.graphMode = "mentions";
          this.drawer = null;
          cx.notify();
        } else if (cmd === "hive") {
          this.tab = "graph";
          this.graphMode = "hive";
          this.drawer = null;
          cx.notify();
        } else if (cmd === "docs") {
          this.drawer = "docs";
          cx.notify();
        } else if (cmd === "overview" || cmd === "members" || cmd === "graph") {
          this.tab = cmd;
          this.drawer = null;
          cx.notify();
        }
      }
    });

    cx.timer.every(30000, cx => {
      if (herdrWindow()?.visible === false) return;
      if (!this.isPanelShown()) return;
      if (!this.busy) this.refresh(cx, true);
    });
    cx.timer.every(5000, cx => {
      if (herdrWindow()?.visible === false || !this.isPanelShown()) { this.wasShown = false; return; }
      if (!this.wasShown) {
        this.wasShown = true;
        this.startEventWatch(cx);
        this.refresh(cx, true);
      }
      this.approval.poll(cx);
    });
  }

  async close() {
    this.stopPlayback();
    if (this.watchHandle) {
      this.watchHandle.cancel();
      this.watchHandle = null;
    }
  }

  stopPlayback() {
    this.replayPlaying = false;
    if (this.playbackTask && typeof this.playbackTask.cancel === "function") {
      this.playbackTask.cancel();
    }
    this.playbackTask = null;
  }

  syncSliderToReplay() {
    const posts = this.detail?.posts ?? [];
    const maxSeq = posts.length ? posts[posts.length - 1].seq : 0;
    this.replaySlider.set_value(seqToSliderVal(this.replaySeq, maxSeq));
  }

  setReplaySeq(nextSeq, cx) {
    const posts = this.detail?.posts ?? [];
    const maxSeq = posts.length ? posts[posts.length - 1].seq : 0;
    if (!maxSeq || nextSeq === null || nextSeq >= maxSeq) {
      this.replaySeq = null;
    } else {
      this.replaySeq = Math.max(1, nextSeq);
    }
    this.syncSliderToReplay();
    cx.notify();
  }

  togglePlayback(cx) {
    const posts = this.detail?.posts ?? [];
    const maxSeq = posts.length ? posts[posts.length - 1].seq : 0;
    if (maxSeq <= 1) return;
    if (this.replayPlaying) {
      this.stopPlayback();
      cx.notify();
      return;
    }
    if (this.replaySeq === null || this.replaySeq >= maxSeq) {
      this.replaySeq = 1;
      this.syncSliderToReplay();
    }
    this.replayPlaying = true;
    cx.notify();
    this.schedulePlaybackStep(cx);
  }

  schedulePlaybackStep(cx) {
    if (!this.replayPlaying) return;
    const posts = this.detail?.posts ?? [];
    const maxSeq = posts.length ? posts[posts.length - 1].seq : 0;
    const curSeq = this.replaySeq === null ? maxSeq : this.replaySeq;
    let delayMs = Math.round(720 / this.replaySpeed);
    if (this.replayPacing === "realtime") {
      const idx = posts.findIndex(p => p.seq === curSeq);
      if (idx >= 0 && idx + 1 < posts.length) {
        const dtSec = Math.max(0.2, Number(posts[idx + 1].created_at || 0) - Number(posts[idx].created_at || 0));
        delayMs = Math.round(Math.max(180, Math.min(1800, dtSec * 120)) / this.replaySpeed);
      }
    }
    this.playbackTask = cx.timer.after(Math.max(90, delayMs), cx => {
      if (!this.replayPlaying) return;
      const all = this.detail?.posts ?? [];
      const top = all.length ? all[all.length - 1].seq : 0;
      const nowSeq = this.replaySeq === null ? top : this.replaySeq;
      if (nowSeq >= top) {
        this.replaySeq = null;
        this.syncSliderToReplay();
        this.stopPlayback();
        cx.notify();
        return;
      }
      const next = nowSeq + 1;
      if (next >= top) {
        this.replaySeq = null;
        this.syncSliderToReplay();
        this.stopPlayback();
        cx.notify();
        return;
      }
      this.replaySeq = next;
      this.syncSliderToReplay();
      cx.notify();
      this.schedulePlaybackStep(cx);
    });
  }

  isPanelShown() {
    if (this.overlayId) return true;
    const root = layout();
    const panel = findNode(root, "panel");
    const body = findNode(root, "panel-body");
    if (!panel || !body) return true;
    const hasSwarmSlot = (body.children ?? []).some(c => c.id === "office-swarm");
    if (!hasSwarmSlot) return true;
    return !panel.hidden && body.active === "office-swarm";
  }

  toggleSidePanel(mode, cx) {
    const root = layout();
    const panel = findNode(root, "panel");
    const body = findNode(root, "panel-body");
    if (!panel || !body) {
      run("mod.open", { name: "office-swarm" });
      return;
    }
    const active = !panel.hidden && body.active === "office-swarm";
    if (mode === "collapse" || (mode === "toggle" && active)) {
      run("layout.hide", { id: "panel" });
    } else {
      run("layout.select", { stack: "panel-body", child: "office-swarm" });
      run("layout.show", { id: "panel" });
      this.wasShown = true;
      this.startEventWatch(cx);
      this.refresh(cx, true);
    }
    cx.notify();
  }

  startEventWatch(cx) {
    if (this.watching) return;
    this.watching = true;
    const eventsDir = `${home()}/.config/office-swarm/events`;
    cx.spawn(async cx => {
      try {
        await this.command(["agents"]);
      } catch {}
      for (;;) {
        try {
          const w = watchFolder(eventsDir);
          this.watchHandle = w;
          const changed = await w;
          if (!changed || changed.length === 0) break;
          if (herdrWindow()?.visible !== false && this.isPanelShown() && !this.busy) {
            this.refresh(cx, false);
          }
        } catch {
          break;
        }
      }
      this.watching = false;
    });
  }

  async command(args) {
    const script = `${appHome()}/mods/office-swarm/swarm.py`;
    const res = await exec(this.python, [script, ...args], { timeout: 25000 });
    let parsed;
    try {
      parsed = JSON.parse(res.stdout);
    } catch {
      throw new Error((res.stderr || res.stdout || "Swarm core returned non-JSON output.").trim());
    }
    if (res.code !== 0 || !parsed.ok) {
      const error = new Error(parsed.error?.message || "Swarm operation failed.");
      error.code = parsed.error?.code || "";
      throw error;
    }
    return parsed.data;
  }

  refresh(cx, dispatch = false) {
    const space = spaces().find(s => s.active);
    const spaceId = space?.id || "";
    const cwd = activeSpaceFolder(space, panes()) || "";
    if (spaceId !== this.spaceId) {
      this.spaceId = spaceId;
      this.confirmClear = null;
      this.selectionVersion++;
      if (!props()?.swarm) {
        this.loadSwarmDraft(this.selectedSwarmId, "");
        this.selectedSwarmId = "";
        this.detail = null;
        this.swarms = [];
      }
    }
    if (this.busy) {
      this.queuedRefresh = dispatch || this.queuedRefresh === true;
      return;
    }
    dispatch = dispatch || this.queuedRefresh === true;
    this.queuedRefresh = null;
    this.busy = true;
    this.refreshing = true;
    const reqSwarm = this.selectedSwarmId;
    const version = this.selectionVersion;
    const currentSpace = () => spaces().find(s => s.active)?.id || "";
    const isCurrent = () => version === this.selectionVersion && currentSpace() === spaceId;
    cx.spawn(async cx => {
      try {
        const cliArgs = ["snapshot"];
        if (spaceId) cliArgs.push("--space", spaceId);
        if (cwd) cliArgs.push("--cwd", cwd);
        if (reqSwarm) cliArgs.push("--swarm", reqSwarm);
        if (dispatch) cliArgs.push("--dispatch");
        const snap = await this.command(cliArgs);
        if (!isCurrent()) return;
        this.swarms = snap.swarms || [];
        this.detail = snap.active || null;
        if (Array.isArray(snap.installed_agents)) {
          this.knownAgents = snap.installed_agents;
        }
        if (this.detail?.swarm?.swarm_id) {
          const nextSwarmId = this.detail.swarm.swarm_id;
          this.loadSwarmDraft(this.selectedSwarmId, nextSwarmId);
          this.selectedSwarmId = nextSwarmId;
          const posts = this.filteredPosts();
          if (posts.length > 0) {
            const prevMax = this.lastMaxSeq || 0;
            const curMax = this.detail.swarm.post_count || 0;
            this.lastMaxSeq = curMax;
            if (this.follow && curMax > prevMax) {
              this.selectedPostSeq = posts[posts.length - 1].seq;
              this.boardScroll.scroll_to_item(Math.max(0, posts.length - 1));
            } else if (!this.selectedPostSeq) {
              this.selectedPostSeq = posts[posts.length - 1].seq;
            }
          }
          if (this.replaySeq === null) {
            this.replaySlider.set_value(1000);
          }
        }
        this.error = "";
      } catch (err) {
        if (isCurrent()) this.error = String(err?.message ?? err);
      } finally {
        this.busy = false;
        this.refreshing = false;
        if (this.queuedRefresh !== null || currentSpace() !== spaceId) this.refresh(cx);
        cx.notify();
      }
    });
  }

  loadSwarmDraft(from, to) {
    if (from === to) return;
    if (from) this.boardDrafts.set(from, this.postInput.value());
    this.postInput.set_value(this.boardDrafts.get(to) || "");
  }

  selectSwarm(swarmId, cx) {
    if (!swarmId || swarmId === this.selectedSwarmId || (this.busy && !this.refreshing)) return;
    if (!this.swarms.some(s => s.swarm_id === swarmId)) return;
    if ((spaces().find(s => s.active)?.id || "") !== this.spaceId) {
      this.refresh(cx);
      return;
    }
    this.selectionVersion++;
    this.loadSwarmDraft(this.selectedSwarmId, swarmId);
    this.selectedSwarmId = swarmId;
    this.detail = null;
    this.confirmClear = null;
    this.error = "";
    this.memberFilter = "";
    this.selectedPostSeq = 0;
    this.lastMaxSeq = 0;
    this.stopPlayback();
    this.replaySeq = null;
    this.replaySlider.set_value(1000);
    this.refresh(cx);
    cx.notify();
  }

  // Fuse persisted member snapshot with Herdr's instant live terminals() & panes() signals
  enrichedMembers() {
    const raw = this.detail?.members ?? [];
    if (!raw.length) return [];
    const liveTermMap = new Map();
    const paneByTerm = new Map();
    if (raw.some(m => m.terminal_address)) {
      for (const t of terminals()) liveTermMap.set(t.address, t);
      for (const p of panes()) if (p.terminal) paneByTerm.set(p.terminal, p);
    }
    return raw.map(m => {
      const term = m.terminal_address ? liveTermMap.get(m.terminal_address) : null;
      const pane = m.terminal_address ? paneByTerm.get(m.terminal_address) : null;
      let state = m.state;
      if (m.lifecycle === "killed") {
        state = "killed";
      } else if (term) {
        if (term.state !== "live") state = "stopped";
        else if (term.status === "blocked" || term.status === "error") state = "blocked";
        else if (term.status === "working") state = "working";
        else state = "waiting";
      }
      const prog = pane?.program ?? term?.program ?? null;
      return {
        ...m,
        state,
        hasPane: Boolean(pane),
        paneId: pane?.pane ?? null,
        icon: prog?.icon || m.icon,
        tint: prog?.icon ? Boolean(prog.tint) : Boolean(m.tint),
        liveTitle: term?.title || pane?.title || "",
      };
    });
  }

  filteredPosts() {
    const all = this.detail?.posts ?? [];
    const maxSeq = this.replaySeq !== null ? this.replaySeq : Infinity;
    const f = this.memberFilter.trim().toLowerCase();
    const q = (this.searchQuery || "").trim().toLowerCase();
    return all.filter(p => {
      if (p.seq > maxSeq) return false;
      if (this.kindFilter === "done") {
        const isDone = p.kind === "done" || /\[(done|verified|complete)\]/i.test(p.body || "");
        if (!isDone) return false;
      } else if (this.kindFilter === "brief" && p.kind !== "brief") {
        return false;
      }
      if (f) {
        const matchMember =
          p.sender === f ||
          (p.recipients ?? []).includes(f) ||
          (p.expanded_recipients ?? []).includes(f);
        if (!matchMember) return false;
      }
      if (q) {
        const hay = `#${p.seq} @${p.sender} ${(p.recipients ?? []).map(r => `@${r}`).join(" ")} ${p.body || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  // Synthesize threads/tasks fallback if detail came from an older snapshot or synthetic mock
  resolvedThreadsAndTasks(members) {
    if (Array.isArray(this.detail?.threads) && this.detail.threads.length > 0) {
      const tasks = Array.isArray(this.detail?.tasks) ? this.detail.tasks : [];
      const summary = this.detail?.task_summary || {
        done: tasks.filter(x => x.status === "done").length,
        total: tasks.length,
      };
      return { threads: this.detail.threads, tasks, summary };
    }
    const nonCoord = members.filter(m => m.role !== "coordinator" && m.role !== "monitor");
    const tasks = nonCoord.map(m => ({
      id: `auto-${m.name}`,
      thread_id: m.role === "verifier" ? "verification-gate" : "other",
      title: truncateText(m.brief || m.last_summary || `@${m.name}`, 72),
      member: m.name,
      status: m.state === "blocked" ? "blocked" : m.state === "working" ? "in_progress" : m.lifecycle === "killed" ? "done" : "pending",
      completed_seq: m.last_post_seq || 0,
    }));
    const threads = [];
    const verifiers = nonCoord.filter(m => m.role === "verifier");
    const workers = nonCoord.filter(m => m.role !== "verifier");
    if (workers.length) {
      const wt = tasks.filter(tk => tk.thread_id === "other");
      const done = wt.filter(tk => tk.status === "done").length;
      threads.push({
        id: "other",
        title: workers.length === 1 ? truncateText(workers[0].name, 36) : "Other",
        description: `${workers.length} worker(s) collaborating on the shared board.`,
        members: workers.map(w => w.name),
        tasks: wt,
        done_count: done,
        total_count: wt.length,
        status: wt.length > 0 && done === wt.length ? "done" : workers.some(w => w.state === "blocked") ? "blocked" : "active",
      });
    }
    if (verifiers.length) {
      const vt = tasks.filter(tk => tk.thread_id === "verification-gate");
      const done = vt.filter(tk => tk.status === "done").length;
      threads.push({
        id: "verification-gate",
        title: "Final verification gate",
        description: "Verify worker branches, run test suite, and sign off.",
        members: verifiers.map(v => v.name),
        tasks: vt,
        done_count: done,
        total_count: vt.length,
        status: vt.length > 0 && done === vt.length ? "done" : verifiers.some(v => v.state === "blocked") ? "blocked" : "active",
      });
    }
    return {
      threads,
      tasks,
      summary: { done: tasks.filter(x => x.status === "done").length, total: tasks.length },
    };
  }

  // Recompute Hive & Mentions topology dynamically at curSeq for interactive timeline scrubbing!
  computeGraphSnapshot(members) {
    const allPosts = this.detail?.posts ?? [];
    const maxSeq = allPosts.length ? allPosts[allPosts.length - 1].seq : 0;
    const isLive = this.replaySeq === null;
    const curSeq = isLive ? maxSeq : Math.min(this.replaySeq, maxSeq);
    const visiblePosts = allPosts.filter(p => p.seq <= curSeq);
    const latestPost = visiblePosts.length ? visiblePosts[visiblePosts.length - 1] : null;
    const memberMap = new Map(members.map(m => [m.name, m]));
    const { threads: baseThreads, tasks: baseTasks } = this.resolvedThreadsAndTasks(members);

    const taskDoneAtSeq = tk => {
      if (tk.status !== "done") return false;
      if (isLive) return true;
      const cseq = Number(tk.completed_seq || 0);
      return cseq > 0 ? cseq <= curSeq : curSeq >= maxSeq;
    };

    const doneTotal = baseTasks.filter(taskDoneAtSeq).length;
    const taskTotal = baseTasks.length;

    // Map each member to its hex id ("coordinator" or thread.id)
    const memberHex = new Map();
    for (const m of members) {
      if (m.role === "coordinator") memberHex.set(m.name, "coordinator");
    }
    const threads = baseThreads.map(th => {
      const thTasks = th.tasks || baseTasks.filter(tk => tk.thread_id === th.id);
      const doneN = thTasks.filter(taskDoneAtSeq).length;
      const totalN = thTasks.length || (th.total_count ?? 0);
      for (const mn of th.members || []) {
        memberHex.set(mn, th.id);
      }
      const liveBlocked = isLive && (th.members || []).some(mn => memberMap.get(mn)?.state === "blocked");
      const liveWorking = isLive && (th.members || []).some(mn => memberMap.get(mn)?.state === "working");
      let status = "pending";
      if (liveBlocked) status = "blocked";
      else if (totalN > 0 && doneN === totalN) status = "done";
      else if (liveWorking || visiblePosts.some(p => (th.members || []).includes(p.sender))) status = "active";
      return {
        ...th,
        done_count: doneN,
        total_count: totalN,
        status,
      };
    });

    // Edge aggregation + pending unanswered mentions up to curSeq
    const edgeMap = new Map();
    const sentCount = new Map();
    const recvCount = new Map();
    const pendingMentionFrom = new Map(); // target -> sender
    for (const p of visiblePosts) {
      sentCount.set(p.sender, (sentCount.get(p.sender) ?? 0) + 1);
      // Sender replying clears pending mention for sender
      pendingMentionFrom.delete(p.sender);
      for (const target of p.expanded_recipients ?? []) {
        recvCount.set(target, (recvCount.get(target) ?? 0) + 1);
        const key = `${p.sender}->${target}`;
        const prev = edgeMap.get(key) || { from: p.sender, to: target, count: 0, lastSeq: 0, lastKind: p.kind };
        prev.count += 1;
        prev.lastSeq = p.seq;
        prev.lastKind = p.kind;
        edgeMap.set(key, prev);
        if (target !== p.sender && p.kind !== "done") {
          pendingMentionFrom.set(target, p.sender);
        }
      }
    }

    // Just-sent hex edges from the post at curSeq
    const justSentHexEdges = [];
    const justSentHexSet = new Set();
    if (latestPost && (!isLive || this.detail?.swarm?.status === "active")) {
      const fromHex = memberHex.get(latestPost.sender) || (latestPost.sender === "user" ? "coordinator" : null);
      for (const target of latestPost.expanded_recipients ?? []) {
        const toHex = memberHex.get(target);
        if (fromHex && toHex && fromHex !== toHex) {
          const k = `${fromHex}->${toHex}`;
          if (!justSentHexSet.has(k)) {
            justSentHexSet.add(k);
            justSentHexEdges.push({ from: fromHex, to: toHex, seq: latestPost.seq });
          }
        }
      }
    }

    // Waiting-on hex edges (unanswered @mentions or blocked members)
    const waitingHexEdges = [];
    const waitingHexSet = new Set();
    if (this.detail?.swarm?.status !== "completed" || !isLive) {
      for (const [target, sender] of pendingMentionFrom.entries()) {
        const fromHex = memberHex.get(sender);
        const toHex = memberHex.get(target);
        if (fromHex && toHex && fromHex !== toHex) {
          const k = `${fromHex}->${toHex}`;
          if (!waitingHexSet.has(k) && !justSentHexSet.has(k)) {
            waitingHexSet.add(k);
            waitingHexEdges.push({ from: fromHex, to: toHex });
          }
        }
      }
    }

    const edges = [...edgeMap.values()].sort((a, b) => b.count - a.count || b.lastSeq - a.lastSeq);
    return {
      maxSeq,
      curSeq,
      isLive,
      visiblePosts,
      latestPost,
      threads,
      doneTotal,
      taskTotal,
      edges,
      sentCount,
      recvCount,
      justSentHexEdges,
      waitingHexEdges,
      pendingMentionFrom,
      memberHex,
    };
  }

  // ---------------------------------------------------------------------------
  // User Actions & CLI Commands
  // ---------------------------------------------------------------------------

  prefillMention(handle, cx) {
    const cur = this.postInput.value();
    const token = `@${handle} `;
    if (!cur.includes(`@${handle}`)) {
      this.postInput.set_value((cur ? cur.trimEnd() + " " : "") + token);
    }
    this.tab = "board";
    this.drawer = null;
    this.postInput.focus();
    cx.notify();
  }

  openDocsDrawer(docTab = "CONTEXT.md", cx) {
    this.activeDocTab = docTab || "CONTEXT.md";
    this.drawer = this.drawer === "docs" && docTab === this.activeDocTab ? null : "docs";
    this.error = "";
    cx.notify();
  }

  engineChoices(role) {
    return (ROLE_ENGINES.get(role) || []).map(key => {
      const detected = this.knownAgents?.find(a => a.key === key);
      return { ...MANAGED_ENGINES[key], ...detected, installed: detected?.installed === true };
    });
  }

  selectedEngine(role, preferred) {
    return preferred || this.engineChoices(role).find(a => a.installed)?.key || "";
  }

  // Restore only when opening a form or changing its role, never while typing.
  // An unavailable saved key stays selected (and blocked), not silently replaced.
  restoreFormEngine(role) {
    this.rememberEngines = localStorage.getItem(ENGINE_MEMORY) === "1";
    return this.rememberEngines && MEMORY_ROLES.includes(role)
      ? localStorage.getItem(`${ENGINE_MEMORY}.${role}`) || "" : "";
  }

  formEngine(role, draft) {
    return this.rememberEngines && MEMORY_ROLES.includes(role) ? draft : this.selectedEngine(role, draft);
  }

  captureEngineScope() {
    this.engineFormVersion++;
    const space = spaces().find(s => s.active);
    this.formSpaceId = space?.id || "";
    this.formMachine = space?.machine || "";
  }

  formScopeMatches(role, space) {
    return !!space?.id && this.formSpaceId === space.id && this.formMachine === (space.machine || "") &&
      (role === "coordinator" || !this.detail?.swarm?.space_id || this.detail.swarm.space_id === space.id);
  }

  formEngineError(role, key) {
    if (MEMORY_ROLES.includes(role)) {
      if ((localStorage.getItem(ENGINE_MEMORY) === "1") !== this.rememberEngines)
        return "Engine memory changed in another window. Reopen this form.";
      if (this.rememberEngines) {
        const space = spaces().find(s => s.active);
        if (space?.machine) return "Remembered engines are local. Turn memory off or choose a local Space.";
        if (!this.formScopeMatches(role, space))
          return "Space changed. Reopen this form before launching.";
      }
    }
    return this.launchEngineError(role, key);
  }

  formEngineField(role) {
    if (this.drawer === "new-swarm" && this.coordMode === "spawn" && role === "coordinator") return "coordAgent";
    if (this.drawer === "add-member" && this.newMemberRole === role) return "newMemberAgent";
    return null;
  }

  pickFormEngine(role, key, cx) {
    const field = this.formEngineField(role);
    if (!field || this.formEngineError(role, key)) return;
    this[field] = key;
    if (this.rememberEngines && MEMORY_ROLES.includes(role)) {
      localStorage.setItem(`${ENGINE_MEMORY}.${role}`, key);
    }
    this.error = "";
    cx.notify();
  }

  renderFormEngineGrid(c, role, selected, prefix) {
    const on = this.rememberEngines, version = this.engineFormVersion;
    const grid = this.renderAgentGrid(c, role, selected, (key, cx) => {
      if (this.engineFormVersion === version) this.pickFormEngine(role, key, cx);
    }, prefix, this.formEngineError(role, selected));
    if (!MEMORY_ROLES.includes(role)) return grid;
    const shown = spaces().find(s => s.active);
    const tip = on ? "Turn off and forget saved role engines on this device" : "Remember engine picks per role on this device";
    return grid.child(h_flex().child(this.ghostBtn(c, "remember-role-engines",
      `Remember role engines: ${on ? "on" : "off"}`, tip, (_e, cx) => {
        const field = this.formEngineField(role);
        const space = spaces().find(s => s.active);
        if (!field || this.engineFormVersion !== version || this.rememberEngines !== on ||
            (localStorage.getItem(ENGINE_MEMORY) === "1") !== on ||
            !space?.id || space.id !== shown?.id || (space.machine || "") !== (shown.machine || "")) return;
        if (!on && (space.machine || !this.formScopeMatches(role, space))) {
          this.error = "Open the form in a local Space to remember engines.";
          cx.notify(); return;
        }
        this.engineFormVersion++;
        this.rememberEngines = !on;
        if (on) {
          localStorage.removeItem(ENGINE_MEMORY);
          for (const r of MEMORY_ROLES) localStorage.removeItem(`${ENGINE_MEMORY}.${r}`);
          this[field] = "";
        } else {
          localStorage.setItem(ENGINE_MEMORY, "1");
          // Keep an explicit pick, not the legacy first-installed fallback.
          if (this[field] && !this.launchEngineError(role, this[field])) {
            localStorage.setItem(`${ENGINE_MEMORY}.${role}`, this[field]);
          } else this[field] = this.restoreFormEngine(role);
        }
        this.error = "";
        cx.notify();
      }, on)));
  }

  launchEngineError(role, key) {
    const choices = this.engineChoices(role);
    const label = ROLE_LABELS[role] || "this role";
    const allowed = choices.map(a => a.label).join(" or ");
    const choice = choices.find(a => a.key === key);
    if (!choices.length) return "This role has no managed engine preset.";
    if (key && !choice) return `${label} supports ${allowed} in Office Swarm.`;
    if (!this.knownAgents) return "Checking installed agent engines…";
    if (!choices.some(a => a.installed)) return `Install ${allowed} to launch a ${label.toLowerCase()}.`;
    if (!choice?.installed) return choice ? `${choice.label} is not installed. Pick an installed engine.` : "Pick an installed engine.";
    return "";
  }

  coordinatorBindings(space) {
    if (!space?.id) return [];
    return liveAgents().filter(a => a.space === space.id && a.address && liveCoordinatorEngine(a));
  }

  openNewSwarmDrawer(cx) {
    const space = spaces().find(s => s.active);
    const bindings = this.coordinatorBindings(space);
    this.captureEngineScope();
    this.coordMode = "spawn";
    this.coordAgent = this.restoreFormEngine("coordinator");
    this.coordAddress = (bindings.find(a => a.focused) || bindings[0])?.address || "";
    this.drawer = this.drawer === "new-swarm" ? null : "new-swarm";
    this.error = "";
    cx.notify();
    if (this.drawer === "new-swarm") {
      cx.timer.after(60, () => this.swarmTitleInput.focus());
    }
  }

  openAddMemberDrawer(defaultRole = "worker", cx) {
    this.captureEngineScope();
    this.newMemberRole = defaultRole;
    if (defaultRole === "verifier") {
      if (!this.memberNameInput.value().trim()) this.memberNameInput.set_value("verifier");
      this.newMemberWorkspace = "inherit";
      if (!this.memberThreadInput.value().trim()) this.memberThreadInput.set_value("Final release verification gate");
    } else if (defaultRole === "monitor") {
      if (!this.memberNameInput.value().trim()) this.memberNameInput.set_value("monitor");
      this.newMemberWorkspace = "inherit";
    } else {
      this.newMemberWorkspace = "worktree";
    }
    this.newMemberAgent = this.restoreFormEngine(defaultRole);
    this.drawer = this.drawer === "add-member" ? null : "add-member";
    this.error = "";
    cx.notify();
    if (this.drawer === "add-member") {
      cx.timer.after(60, () => this.memberNameInput.focus());
    }
  }

  submitCreateSwarm(cx) {
    if (this.busy) return;
    const space = spaces().find(s => s.active);
    const cwd = activeSpaceFolder(space, panes()) || home();
    const title = this.swarmTitleInput.value().trim();
    const goal = this.swarmGoalInput.value().trim();
    if (!title && !goal) {
      this.error = "Please enter a swarm title or goal.";
      cx.notify();
      return;
    }
    const mode = this.coordMode;
    const coordAddress = this.coordAddress;
    let coordAgent = "human";
    if (mode === "existing") {
      const bound = this.coordinatorBindings(space).find(a => a.address === coordAddress);
      if (!bound) {
        this.error = "Bind a live Claude Code or Codex terminal in the current space.";
        cx.notify();
        return;
      }
      coordAgent = liveCoordinatorEngine(bound);
    } else if (mode === "spawn") {
      coordAgent = this.formEngine("coordinator", this.coordAgent);
      this.error = this.formEngineError("coordinator", coordAgent);
      if (this.error) { cx.notify(); return; }
    }
    const version = this.selectionVersion;
    const guarded = mode === "spawn" && this.rememberEngines;
    const formVersion = this.engineFormVersion;
    this.busy = true;
    this.error = "";
    cx.spawn(async cx => {
      try {
        const args = ["init", "--cwd", cwd];
        if (space?.id) args.push("--space", space.id);
        if (title) args.push("--title", title);
        if (goal) args.push("--goal", goal);
        if (guarded) {
          const issue = this.formEngineError("coordinator", coordAgent);
          if (issue || version !== this.selectionVersion || this.engineFormVersion !== formVersion ||
              !this.formEngineField("coordinator") || this.coordAgent !== coordAgent)
            throw new Error(issue || "Coordinator selection changed. Review before launching.");
          args.push("--require-installed");
        }
        args.push("--coordinator-agent", coordAgent);
        if (mode === "existing") args.push("--coordinator-address", coordAddress, "--wake-coordinator");
        const created = await this.command(args);
        if (version !== this.selectionVersion || (spaces().find(s => s.active)?.id || "") !== (space?.id || "")) return;
        const createdId = created.swarm?.swarm_id || "";
        this.loadSwarmDraft(this.selectedSwarmId, createdId);
        this.selectedSwarmId = createdId;
        this.confirmClear = null;
        this.detail = created;
        this.swarmTitleInput.set_value("");
        this.swarmGoalInput.set_value("");
        this.drawer = null;
        this.tab = "overview";
        this.notice = `Swarm "${created.swarm?.title}" ready (.office-swarm/ initialized)`;
      } catch (err) {
        this.error = String(err?.message ?? err);
      } finally {
        this.busy = false;
        this.refresh(cx, true);
        cx.notify();
      }
    });
  }

  submitAddMember(cx) {
    if (this.busy || !this.detail?.swarm?.swarm_id) return;
    const name = this.memberNameInput.value().trim();
    const brief = this.memberBriefInput.value().trim();
    const model = this.memberModelInput.value().trim();
    const thread = this.memberThreadInput.value().trim();
    if (!name) {
      this.error = "Please enter a member handle (e.g., api-worker or verifier).";
      cx.notify();
      return;
    }
    if (!brief) {
      this.error = "Please enter an assignment brief.";
      cx.notify();
      return;
    }
    const role = this.newMemberRole;
    if (role === "coordinator") {
      this.error = "The coordinator is selected when creating a swarm.";
      cx.notify();
      return;
    }
    const agent = this.formEngine(role, this.newMemberAgent);
    this.error = this.formEngineError(role, agent);
    if (this.error) { cx.notify(); return; }
    const swarmId = this.detail.swarm.swarm_id;
    const guarded = this.rememberEngines && MEMORY_ROLES.includes(role), formVersion = this.engineFormVersion;
    this.busy = true;
    this.error = "";
    cx.spawn(async cx => {
      try {
        const args = [
          "add",
          "--swarm",
          swarmId,
          "--name",
          name,
          "--agent",
          agent,
          "--role",
          role,
          "--workspace",
          this.newMemberWorkspace,
          "--brief",
          brief,
          "--n",
          String(this.newMemberCount),
        ];
        if (guarded) {
          const issue = this.formEngineError(role, agent);
          if (issue || this.engineFormVersion !== formVersion || !this.formEngineField(role) ||
              this.newMemberAgent !== agent || this.detail?.swarm?.swarm_id !== swarmId)
            throw new Error(issue || "Swarm or engine changed. Review before launching.");
          args.push("--require-installed");
        }
        if (model) args.push("--model", model);
        if (thread) args.push("--thread", thread);
        const res = await this.command(args);
        this.memberNameInput.set_value("");
        this.memberBriefInput.set_value("");
        this.memberModelInput.set_value("");
        this.memberThreadInput.set_value("");
        this.newMemberCount = 1;
        this.drawer = null;
        this.notice = `Spawned ${res.added?.map(a => `@${a.name}`).join(", ")}`;
      } catch (err) {
        this.error = String(err?.message ?? err);
      } finally {
        this.busy = false;
        this.refresh(cx, false);
        cx.notify();
      }
    });
  }

  submitBoardPost(cx) {
    const swarmId = this.detail?.swarm?.swarm_id;
    const draft = this.postInput.value();
    const body = draft.trim();
    if (!swarmId || !body || this.busy) return;
    this.busy = true;
    this.error = "";
    cx.spawn(async cx => {
      try {
        await this.command(["post", "--swarm", swarmId, "--from", "user", "--body", body]);
        if (this.boardDrafts.get(swarmId) === draft) this.boardDrafts.delete(swarmId);
        if (this.selectedSwarmId !== swarmId || this.detail?.swarm?.swarm_id !== swarmId) return;
        if (this.postInput.value() === draft) this.postInput.set_value("");
        this.follow = true;
        this.replaySeq = null;
        this.replaySlider.set_value(1000);
      } catch (err) {
        this.error = String(err?.message ?? err);
      } finally {
        this.busy = false;
        this.refresh(cx, false);
        cx.notify();
      }
    });
  }

  submitSteer(cx) {
    const swarmId = this.detail?.swarm?.swarm_id;
    const text = this.steerInput.value().trim();
    const target = this.steerTarget;
    if (!swarmId || !target || !text || this.busy) return;
    this.busy = true;
    this.error = "";
    cx.spawn(async cx => {
      try {
        await this.command(["steer", "--swarm", swarmId, "--member", target, "--body", text]);
        this.steerInput.set_value("");
        this.drawer = null;
        this.notice = `Sent direct message to @${target}`;
      } catch (err) {
        this.error = String(err?.message ?? err);
      } finally {
        this.busy = false;
        if (this.queuedRefresh !== null || (spaces().find(s => s.active)?.id || "") !== this.spaceId) this.refresh(cx);
        cx.notify();
      }
    });
  }

  submitSwitchEngine(cx) {
    const swarmId = this.detail?.swarm?.swarm_id;
    const target = this.switchTarget;
    const member = this.detail?.members?.find(m => m.name === target);
    const agent = this.selectedEngine(member?.role, this.switchAgent);
    const model = this.switchModelInput.value().trim();
    if (!swarmId || !member || member.agent_key === "human" || member.lifecycle === "killed" || this.busy) return;
    this.error = this.launchEngineError(member.role, agent);
    if (this.error) { cx.notify(); return; }
    this.busy = true;
    this.error = "";
    cx.spawn(async cx => {
      try {
        const args = ["switch", "--swarm", swarmId, "--member", target, "--agent", agent];
        if (model) args.push("--model", model);
        const res = await this.command(args);
        this.switchModelInput.set_value("");
        this.drawer = null;
        this.notice = `Switched @${target} to ${res.agent_label || agent} (git checkpoint synced to handoffs/${target}.md)`;
      } catch (err) {
        this.error = String(err?.message ?? err);
      } finally {
        this.busy = false;
        this.refresh(cx, false);
        cx.notify();
      }
    });
  }

  submitDocAppend(cx) {
    const swarmId = this.detail?.swarm?.swarm_id;
    const text = this.docAppendInput.value().trim();
    if (!swarmId || !text || this.busy) return;
    this.busy = true;
    this.error = "";
    cx.spawn(async cx => {
      try {
        if (this.activeDocTab === "DECISIONS.md") {
          await this.command(["context", "--swarm", swarmId, "--decision", text]);
          this.notice = "Decision recorded & mirrored across all worktrees";
        } else if (this.activeDocTab.startsWith("handoffs/")) {
          const member = this.activeDocTab.replace(/^handoffs\//, "").replace(/\.md$/, "");
          await this.command(["handoff", "--swarm", swarmId, "--member", member, "--notes", text, "--include-git"]);
          this.notice = `Handoff checkpoint synced to .office-swarm/handoffs/${member}.md`;
        } else {
          await this.command(["context", "--swarm", swarmId, "--append", text]);
          this.notice = "CONTEXT.md updated & mirrored across all worktrees";
        }
        this.docAppendInput.set_value("");
      } catch (err) {
        this.error = String(err?.message ?? err);
      } finally {
        this.busy = false;
        this.refresh(cx, false);
        cx.notify();
      }
    });
  }

  memberAction(action, member, cx) {
    const swarmId = this.detail?.swarm?.swarm_id;
    if (!swarmId || this.busy) return;
    if (action === "peek" && member.terminal_address) {
      openDeskWindow(member.terminal_address);
      return;
    }
    if (action === "keep" && member.terminal_address) {
      if (member.hasPane && member.paneId) {
        run("pane.focus", { pane: member.paneId });
      } else {
        run("terminal.keep", { terminal: member.terminal_address, place: "tab" });
      }
      return;
    }
    if (action === "handoff") {
      this.activeDocTab = member.role === "coordinator" ? "CONTEXT.md" : `handoffs/${member.name}.md`;
      this.drawer = "docs";
      cx.notify();
      return;
    }
    if (action === "steer") {
      this.steerTarget = member.name;
      this.drawer = "steer";
      cx.notify();
      cx.timer.after(60, () => this.steerInput.focus());
      return;
    }
    if (action === "switch") {
      if (member.agent_key === "human" || member.lifecycle === "killed") return;
      this.switchTarget = member.name;
      const alt = this.engineChoices(member.role).find(a => a.installed && a.key !== member.agent_key);
      this.switchAgent = alt?.key || "";
      this.switchModelInput.set_value("");
      this.drawer = "switch";
      this.error = "";
      cx.notify();
      return;
    }
    if (action === "revive") {
      this.error = this.launchEngineError(member.role, member.agent_key);
      if (this.error) { cx.notify(); return; }
    }
    this.busy = true;
    this.error = "";
    cx.spawn(async cx => {
      try {
        if (action === "kill") {
          const args = ["kill", "--swarm", swarmId, "--member", member.name];
          let keptDirty = false;
          try {
            await this.command(this.cleanupWorktreeOnKill ? [...args, "--cleanup-worktree"] : args);
          } catch (err) {
            // Uncommitted work in the worktree: still retire the member, but keep its checkout
            if (err?.code !== "worktree_dirty") throw err;
            await this.command(args);
            keptDirty = true;
          }
          this.notice = keptDirty
            ? `Retired @${member.name} (worktree kept: it has uncommitted changes)`
            : `Retired @${member.name}`;
        } else if (action === "revive") {
          await this.command(["revive", "--swarm", swarmId, "--member", member.name]);
          this.notice = `Revived @${member.name} with .office-swarm/ handoff context`;
        } else if (action === "diff") {
          this.diffSnapshot = await this.command(["diff", "--swarm", swarmId, "--member", member.name]);
          this.drawer = "diff";
        }
      } catch (err) {
        this.error = String(err?.message ?? err);
      } finally {
        this.busy = false;
        this.refresh(cx, false);
        cx.notify();
      }
    });
  }

  setSwarmStatus(nextStatus, cx) {
    const swarmId = this.detail?.swarm?.swarm_id;
    if (!swarmId || this.busy) return;
    this.busy = true;
    cx.spawn(async cx => {
      try {
        if (nextStatus === "completed") {
          await this.command(["complete", "--swarm", swarmId]);
        } else {
          await this.command(["set", "--swarm", swarmId, "--status", nextStatus]);
        }
      } catch (err) {
        this.error = String(err?.message ?? err);
      } finally {
        this.busy = false;
        this.refresh(cx, false);
        cx.notify();
      }
    });
  }

  clearSwarm(cx, expectedSwarmId = this.detail?.swarm?.swarm_id) {
    const swarmId = this.detail?.swarm?.swarm_id;
    if (!swarmId || swarmId !== expectedSwarmId || this.busy) return;
    if ((spaces().find(s => s.active)?.id || "") !== this.spaceId) {
      this.confirmClear = null;
      this.refresh(cx);
      return;
    }
    if (this.confirmClear?.swarmId !== swarmId) {
      const confirmation = { swarmId };
      this.confirmClear = confirmation;
      cx.notify();
      cx.timer.after(4000, cx => {
        if (this.confirmClear !== confirmation) return;
        this.confirmClear = null;
        cx.notify();
      });
      return;
    }
    this.confirmClear = null;
    this.busy = true;
    this.error = "";
    cx.spawn(async cx => {
      let keptDirty = false;
      const args = ["close", "--swarm", swarmId, "--archive", "--kill-workers", "--cleanup-worktrees"];
      try {
        try {
          await this.command(args);
        } catch (err) {
          // Dirty worktrees are kept, the swarm still closes
          if (err?.code !== "worktree_dirty") throw err;
          await this.command(["close", "--swarm", swarmId, "--archive", "--kill-workers"]);
          keptDirty = true;
        }
        if (this.selectedSwarmId === swarmId || this.detail?.swarm?.swarm_id === swarmId) {
          this.loadSwarmDraft(swarmId, "");
          this.selectedSwarmId = "";
          this.detail = null;
        }
        this.notice = keptDirty
          ? "Swarm cleared (dirty worktrees kept)"
          : "Swarm cleared";
      } catch (err) {
        this.error = String(err?.message ?? err);
      } finally {
        this.busy = false;
        this.refresh(cx, false);
        cx.notify();
      }
    });
  }

  handleKey(e, cx) {
    if (this.inputFocused || this.focusedField) {
      if (e.key === "escape") {
        this.searchInput.blur();
        this.postInput.blur();
        this.swarmTitleInput.blur();
        this.swarmGoalInput.blur();
        this.memberNameInput.blur();
        this.memberThreadInput.blur();
        this.memberModelInput.blur();
        this.memberBriefInput.blur();
        this.steerInput.blur();
        this.switchModelInput.blur();
        this.docAppendInput.blur();
        this.handle.focus();
        cx.stop_propagation();
        cx.notify();
      }
      return;
    }
    if (e.key === "escape") {
      if (this.drawer) { this.drawer = null; cx.stop_propagation(); cx.notify(); return; }
      if (this.memberFilter || this.searchQuery) {
        this.memberFilter = "";
        this.searchQuery = "";
        this.searchInput.set_value("");
        cx.stop_propagation();
        cx.notify();
        return;
      }
      if (this.replaySeq !== null) {
        this.stopPlayback();
        this.setReplaySeq(null, cx);
        cx.stop_propagation();
        return;
      }
      if (this.overlayId) { closeOverlay(this.overlayId); cx.stop_propagation(); return; }
      return;
    }
    if (e.modifiers?.control || e.modifiers?.platform || e.modifiers?.alt) return;
    const posts = this.filteredPosts();
    if (e.key === " " && this.tab === "graph") {
      this.togglePlayback(cx);
      cx.stop_propagation();
    } else if ((e.key === "j" || e.key === "down") && posts.length) {
      const idx = posts.findIndex(p => p.seq === this.selectedPostSeq);
      const next = Math.min(posts.length - 1, idx < 0 ? 0 : idx + 1);
      this.selectedPostSeq = posts[next].seq;
      this.follow = next === posts.length - 1;
      this.boardScroll.scroll_to_item(next);
      cx.stop_propagation();
      cx.notify();
    } else if ((e.key === "k" || e.key === "up") && posts.length) {
      const idx = posts.findIndex(p => p.seq === this.selectedPostSeq);
      const prev = Math.max(0, idx <= 0 ? 0 : idx - 1);
      this.selectedPostSeq = posts[prev].seq;
      this.follow = false;
      this.boardScroll.scroll_to_item(prev);
      cx.stop_propagation();
      cx.notify();
    } else if (e.key === "f") {
      this.follow = !this.follow;
      cx.stop_propagation();
      cx.notify();
    } else if (e.key === "p" && posts.length) {
      const sel = posts.find(p => p.seq === this.selectedPostSeq);
      if (this.memberFilter) this.memberFilter = "";
      else if (sel) this.memberFilter = sel.sender;
      cx.stop_propagation();
      cx.notify();
    } else if (e.key === "o") {
      const sel = posts.find(p => p.seq === this.selectedPostSeq);
      const members = this.enrichedMembers();
      const target = members.find(m => m.name === sel?.sender) || members.find(m => m.role === "coordinator");
      if (target?.terminal_address) {
        openDeskWindow(target.terminal_address);
        cx.stop_propagation();
      }
    } else if (e.key === "1") {
      this.tab = "overview"; this.drawer = null; cx.notify();
    } else if (e.key === "2") {
      this.tab = "board"; this.drawer = null; cx.notify();
    } else if (e.key === "3") {
      this.tab = "members"; this.drawer = null; cx.notify();
    } else if (e.key === "4") {
      this.tab = "graph"; this.drawer = null; cx.notify();
    } else if (e.key === "q" && this.overlayId) {
      closeOverlay(this.overlayId);
      cx.stop_propagation();
    }
  }

  // ---------------------------------------------------------------------------
  // Shared Chrome: Antigravity-style Top Title Bar + Clean Underline 4-Tab Bar
  // ---------------------------------------------------------------------------

  stateBadge(c, state, compact = false) {
    if (state === "working") {
      return h_flex()
        .gap(5)
        .items_center()
        .flex_none()
        .child(officeIcon("spinner", c.blue, 11))
        .when(!compact, el => el.child(div().text_size(11).text_color(c.blue).child("Active")));
    }
    if (state === "blocked") {
      return div()
        .flex_none()
        .px(7)
        .h(18)
        .rounded(5)
        .bg(c.amberSoft)
        .text_size(10.5)
        .font_semibold()
        .text_color(c.amber)
        .flex()
        .items_center()
        .child(compact ? "!" : "Needs you");
    }
    if (state === "waiting") {
      return h_flex()
        .gap(5)
        .items_center()
        .flex_none()
        .child(div().size(7).rounded(4).border(1.5).border_color(c.dim))
        .when(!compact, el => el.child(div().text_size(11).text_color(c.dim).child("Waiting")));
    }
    if (state === "stopped") {
      return div()
        .flex_none()
        .px(6)
        .h(18)
        .rounded(4)
        .bg(c.cardRaised)
        .text_size(10.5)
        .text_color(c.muted)
        .flex()
        .items_center()
        .child("Stopped");
    }
    return div()
      .flex_none()
      .px(6)
      .h(18)
      .rounded(4)
      .text_size(10.5)
      .text_color(c.dim)
      .flex()
      .items_center()
      .child("Retired");
  }

  ghostBtn(c, id, content, tip, onClick, active = false) {
    return div()
      .id(id)
      .h(24)
      .px(7)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(6)
      .text_size(11.5)
      .bg(active ? c.cardRaised : c.bg)
      .when(!!c.glass, el => c.glass.shine(el, id, 12))
      .text_color(active ? c.fg : c.muted)
      .hover(s => s.bg(c.cardHover).text_color(c.fg))
      .cursor_pointer()
      .role("button").accessibility_label(tip).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(onClick)
      .child(content);
  }

  renderHeader(c, members) {
    const sw = this.detail?.swarm;
    const isReplaying = this.replaySeq !== null;
    const liveAction = isReplaying ? "Return to live swarm" : "Refresh live swarm";
    const isBlocked = members.some(m => m.state === "blocked");
    const docsCount = (this.detail?.docs?.handoffs?.length || 0) + (this.detail?.docs?.context_md ? 2 : 0);
    const compactHdr = this.logicalWidth < 500;

    return v_flex()
      .flex_none()
      .bg(c.chrome)
      // Keep the current title and all essential actions even in the dock.
      .child(
        h_flex()
          .h(40)
          .px(compactHdr ? 8 : 12)
          .gap(compactHdr ? 3 : 6)
          .items_center()
          .when(!compactHdr, el => el.child(div().flex_none().pr(4).child(neonSign("swarm-sign", "SWARM", SWARM_NEON, 2, { still: shared("office.fxOff") === true }))))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .font_semibold()
              .text_size(compactHdr ? 14 : 15)
              .text_color(c.fg)
              .tooltip(sw?.title || "Swarm")
              .child(sw ? sw.title : "Swarm")
          )
          .when(Boolean(sw), el =>
            el.child(
              this.ghostBtn(
                c,
                "hdr-docs",
                compactHdr ? officeIcon("file", c.fg) : h_flex().items_center().gap(5)
                  .child(officeIcon("file", c.muted, 13)).child(docsCount > 0 ? `Docs ${docsCount}` : "Docs"),
                "Open context, decisions and handoffs",
                (_e, cx) => this.openDocsDrawer(this.activeDocTab, cx),
                this.drawer === "docs"
              )
            )
          )
          .when(Boolean(sw), el =>
            el.child(
              this.ghostBtn(
                c,
                "hdr-add-member",
                officeIcon("plus", c.fg),
                "Add a worker, verifier or monitor",
                (_e, cx) => this.openAddMemberDrawer("worker", cx),
                this.drawer === "add-member"
              )
            )
          )
          .child(this.ghostBtn(c, "hdr-new-swarm",
            compactHdr && sw ? officeIcon("members", c.fg)
              : h_flex().gap(4).items_center().child(officeIcon("members", c.fg)).child("New"),
            "Create a new swarm", (_e, cx) => this.openNewSwarmDrawer(cx), this.drawer === "new-swarm"))
          .when(Boolean(sw), el =>
            el.child(
              this.ghostBtn(
                c,
                "hdr-clear-swarm",
                this.confirmClear?.swarmId === sw.swarm_id
                  ? div().text_color(c.danger).child("Clear?") : officeIcon("trash", c.muted),
                this.confirmClear?.swarmId === sw.swarm_id
                  ? "Click again: retire workers, remove clean worktrees, archive this swarm"
                  : "Clear swarm after it is done: retire workers, remove clean worktrees, hide it from the panel",
                (_e, cx) => this.clearSwarm(cx, sw.swarm_id),
                this.confirmClear?.swarmId === sw.swarm_id
              )
            )
          )
          .when(!this.overlayId, el =>
            el.child(
              this.ghostBtn(
                c,
                "hdr-expand",
                officeIcon("expand", c.muted),
                "Open expanded Swarm window",
                () => run("mod.open", { name: "office-swarm" })
              )
            )
          )
          .when(!compactHdr || !sw, el =>
            el.child(
              this.ghostBtn(
                c,
                "hdr-refresh",
                officeIcon("refresh", c.muted),
                "Refresh swarm snapshot & worktree handoffs",
                (_e, cx) => this.refresh(cx, true)
              )
            )
          )
          // Live state and replay exit
          .when(Boolean(sw), el =>
            el.child(
              h_flex()
                .id("hdr-live-pill")
                .h(24).pl(4)
                .gap(6)
                .items_center()
                .flex_none()
                .cursor_pointer()
                .role("button").accessibility_label(liveAction).tooltip(liveAction)
                .on_click((_e, cx) => {
                  if (this.replaySeq !== null) {
                    this.stopPlayback();
                    this.setReplaySeq(null, cx);
                  } else {
                    this.refresh(cx, true);
                  }
                })
                .child(
                  div()
                    .size(7)
                    .rounded(4)
                    .bg(isReplaying ? c.blue : isBlocked ? c.amber : c.green)
                )
                .child(
                  div()
                    .text_size(12.5)
                    .text_color(isReplaying ? c.blue : c.muted)
                    .child(isReplaying ? `#${this.replaySeq}` : "Live")
                )
            )
          )
          .when(Boolean(this.overlayId), el =>
            el.child(
              this.ghostBtn(c, "hdr-close-overlay", officeIcon("close", c.muted), "Close Swarm window (Esc)", () => closeOverlay(this.overlayId))
            )
          )
      )
      // Optional multi-swarm switcher strip when > 1 swarms exist
      .when(this.swarms.length > 1, el =>
        el.child(
          h_flex()
            .id("swarm-switcher")
            .h(28)
            .px(16)
            .pb(4)
            .gap(6)
            .items_center()
            .overflow_x_scrollbar()
            .children(
              this.swarms.map(s => {
                const on = s.swarm_id === sw?.swarm_id;
                return h_flex()
                  .id(`sw-pill-${s.swarm_id}`)
                  .when(!!c.glass, el => c.glass.shine(el, `sw-pill-${s.swarm_id}`))
                  .h(22)
                  .px(8)
                  .gap(5)
                  .rounded(6)
                  .flex_none()
                  .items_center()
                  .cursor_pointer()
                  .border(1)
                  .border_color(on ? c.border : c.bg)
                  .bg(on ? c.cardRaised : c.bg)
                  .text_size(11.5)
                  .text_color(on ? c.fg : c.muted)
                  .hover(st => st.bg(c.cardHover))
                  .on_click((_e, cx) => this.selectSwarm(s.swarm_id, cx))
                  .child(div().max_w(160).truncate().child(s.title))
                  .child(div().text_size(10.5).text_color(c.dim).child(String(s.post_count)));
              })
            )
        )
      );
  }

  renderTabStrip(c, members) {
    const sw = this.detail?.swarm;
    const postCount = sw?.post_count ?? (this.detail?.posts?.length ?? 0);
    const activeMembersCount = members.filter(m => m.lifecycle !== "killed").length;

    // Keep all 4 tabs equal-width so switching tabs never shifts their positions.
    const compact = this.logicalWidth < 480;
    const tabItem = (id, label, count = null) => {
      const active = this.tab === id && !this.drawer;
      return v_flex()
        .id(`tab-btn-${id}`)
        .flex_1().min_w(0)
        .when(!!c.glass, el => c.glass.shine(el, `tab-btn-${id}`, 10)
          .border(1).border_color(active ? c.glass.edge : "#00000000")
          .bg(active ? c.glass.selected : "#00000000")
          .hover(s => s.bg(active ? "#ded4ff38" : c.cardHover)))
        .role("button").accessibility_label(label).tooltip(count == null ? label : `${label} · ${count}`)
        .cursor_pointer()
        .on_click((_e, cx) => {
          this.tab = id;
          this.drawer = null;
          cx.notify();
        })
        .child(
          h_flex()
            .h(c.glass ? 30 : 32).px(4).gap(4).items_center().justify_center()
            .child(officeIcon(id, active ? neonColor(SWARM_NEON) : c.muted, 14))
            .when(!compact || active, el => el.child(
              div().min_w(0).truncate().text_size(12).font_medium().text_color(active ? neonColor(SWARM_NEON) : c.muted)
                .hover(s => s.text_color(c.fg)).child(label)))
            .when(count !== null, el =>
              el.child(div().flex_none().text_size(10.5).text_color(c.muted).child(count > 99 ? "99+" : String(count)))
            )
        )
        .when(!c.glass, el => el.child(div().id(`tab-light-${id}`).h(2).w_full().rounded(1).bg(neonColor(SWARM_NEON))
          .opacity(active ? 1 : 0).transition("opacity", { duration: 150, easing: "ease-out" })));
    };

    return h_flex()
      .gap(c.glass ? 3 : 4)
      .flex_none()
      .items_center()
      .when(!!c.glass, el => el.relative().mx(10).mt(8).p(3).rounded(13).bg(c.card).border(1).border_color(c.border)
        .overflow_hidden().child(c.glass.topRim(13)))
      .when(!c.glass, el => el.px(8).items_end().bg(c.chrome).border_b(1).border_color(c.borderSubtle))
      .child(tabItem("overview", "Overview", null))
      .child(tabItem("board", "Board", postCount))
      .child(tabItem("members", "Members", activeMembersCount))
      .child(tabItem("graph", "Graph", null));
  }

  renderBlockedBanner(c, members) {
    const blocked = members.filter(m => m.state === "blocked");
    const first = this.approval.select(blocked, m => m.terminal_address);
    if (!first) return null;
    const g = c.glass;
    const header = h_flex()
      .px(10)
      .py(7)
      .gap(6)
      .flex_none()
      .items_center()
      .bg(g?.bar ?? c.amberSoft)
      .border_b(1)
      .border_color(g?.rule ?? (c.amber + "55"))
      .child(officeIcon("prompt", c.amber, 17))
      .child(div().flex_none().text_size(12).font_semibold().text_color(c.amber).child(`${blocked.length} waiting`))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(c.fg).tooltip(`@${first.name} · ${first.agent_label}`).child(`@${first.name} (${first.agent_label})`))
      .when(Boolean(first.terminal_address), el =>
        el.child(
          div()
            .id(`jump-blocked-${first.name}`)
            .px(7).flex_none()
            .h(26)
            .when(!!g, el => g.control(el, `jump-blocked-${first.name}`))
            .when(!g, el => el.rounded(6).bg(c.amber))
            .text_color(g ? c.fg : "#0b0c0e")
            .text_size(11.5)
            .font_semibold()
            .flex()
            .items_center()
            .cursor_pointer()
            .role("button").accessibility_label("Inspect terminal").tooltip("Inspect · Preview terminal").gap(5)
            .on_click(() => openDeskWindow(first.terminal_address))
            .child(officeIcon("peek", g ? c.fg : "#0b0c0e", 14))
            .when(this.logicalWidth >= 420, el => el.child("Inspect"))
        )
      )
      .when(first.agent_key !== "human", el =>
        el.child(
          div()
            .id(`switch-blocked-${first.name}`)
            .px(7).flex_none()
            .h(26)
            .when(!!g, el => g.control(el, `switch-blocked-${first.name}`))
            .when(!g, el => el.rounded(6).bg(c.card).border(1).border_color(c.amber + "88").hover(s => s.bg(c.cardHover)))
            .text_color(c.fg)
            .text_size(11.5)
            .flex()
            .items_center()
            .cursor_pointer()
            .role("button").accessibility_label("Switch Engine").tooltip("Switch Engine").gap(5)
            .on_click((_e, cx) => this.memberAction("switch", first, cx))
            .child(officeIcon("settings", c.fg, 14))
            .when(this.logicalWidth >= 520, el => el.child("Switch Engine"))
        )
      );
    return v_flex().relative().flex_none().mx(10).my(6).rounded(g ? 14 : 10).overflow_hidden().border(1)
      .border_color(g?.edge ?? (c.amber + "66")).bg(c.card).child(header)
      .when(!!g, el => el.child(g.topRim(14)))
      .child(this.approval.body({ glass: c.glass, bg: c.cardRaised, border: c.border, fg: c.fg, accent: c.amber,
        hover: c.cardHover, muted: c.muted, ink: CARPET }).px(10).py(8));
  }

  // ---------------------------------------------------------------------------
  // Tab 1: Overview (Overview — Goal / Tasks / Threads / The team)
  // ---------------------------------------------------------------------------

  renderOverviewPane(c, members) {
    const sw = this.detail?.swarm;
    const { threads, tasks, summary } = this.resolvedThreadsAndTasks(members);
    const { headline, subline } = splitGoalHeadline(sw?.title, sw?.goal);
    const allTasksDone = summary.total > 0 && summary.done === summary.total;
    const memberMap = new Map(members.map(m => [m.name, m]));

    const teamList = members.filter(m => m.role === "coordinator" || m.lifecycle !== "killed");
    const handoffCount = this.detail?.docs?.handoffs?.length || 0;

    const compact = this.logicalWidth < 440;
    const disclosure = open => officeIcon(open ? "down" : "right", c.muted, 14);

    return v_flex().flex_1().min_w(0).min_h(0).p(10).gap(8)
      // Pinned top bar matching the exact height rhythm of Board, Members, and Graph.
      .child(sectionCard(c, "overview-controls").px(10).py(7)
        .child(h_flex().h(34).gap(8).items_center()
          .child(sectionTitle(c, "overview", "Goal"))
          .child(div().flex_1())
          .child(div().flex_none().text_size(11.5).text_color(allTasksDone ? c.green : c.muted)
            .child(`${summary.done}/${summary.total} done`))
          .child(this.ghostBtn(c, "overview-open-docs",
            h_flex().items_center().gap(5).child(officeIcon("file", c.muted, 13))
              .child(`${handoffCount} handoff${handoffCount === 1 ? "" : "s"}`),
            "Open worktree context and handoffs", (_e, cx) => this.openDocsDrawer("CONTEXT.md", cx)))))
      // Full-height main card matching Board, Members, and Graph.
      .child(sectionCard(c, "overview-main-card").flex_1().min_h(0)
        .child(v_flex().id("overview-scroll").flex_1().min_h(0).overflow_y_scrollbar()
          .child(v_flex().id("overview-goal-card").flex_none().p(12).gap(6)
            .child(div().text_size(14).font_semibold().text_color(c.fg).child(headline))
            .when(Boolean(subline), el => el.child(div().text_size(12.5).line_height(1.4).text_color(c.body).child(subline))))
          .child(v_flex().id("overview-tasks-card").flex_none().border_t(1).border_color(c.borderSubtle)
            .child(h_flex().id("overview-tasks-toggle").px(12).h(38).gap(8).items_center()
              .when(!!c.glass, el => c.glass.shine(el, "overview-tasks-toggle"))
              .cursor_pointer().hover(s => s.bg(c.cardHover))
              .tooltip(this.tasksExpanded ? "Collapse tasks" : "Show tasks")
              .on_click((_e, cx) => { this.tasksExpanded = !this.tasksExpanded; cx.notify(); })
              .child(sectionTitle(c, "check", "Tasks"))
              .child(div().flex_1())
              .child(div().text_size(12).text_color(allTasksDone ? c.green : c.muted).child(`${summary.done}/${summary.total} done`))
              .child(disclosure(this.tasksExpanded)))
            .when(this.tasksExpanded && tasks.length > 0, el => el.child(
              v_flex().px(12).py(9).gap(7).border_t(1).border_color(c.borderSubtle)
                .children(tasks.map(tk => {
                  const done = tk.status === "done";
                  const blocked = tk.status === "blocked";
                  const color = done ? c.green : blocked ? c.amber : tk.status === "in_progress" ? c.blue : c.dim;
                  return h_flex().id(`overview-task-${tk.id}`).gap(7).items_center()
                    .tooltip(`${tk.title} · ${tk.status}${tk.member ? " · @" + tk.member : ""}`)
                    .child(done || blocked ? officeIcon(done ? "check" : "prompt", color, 13)
                      : div().size(7).mx(3).rounded(4).flex_none().bg(color))
                    .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(done ? c.muted : c.fg).child(tk.title))
                    .when(Boolean(tk.member), x => x.child(
                      div().min_w(0).max_w(compact ? 78 : 130).truncate().text_size(11).text_color(c.muted).child(`@${tk.member}`)));
                })))))
          .when(threads.length > 0, el => el.child(v_flex().id("overview-threads-card").flex_none().border_t(1).border_color(c.borderSubtle)
            .child(sectionTitle(c, "branch", "Threads", threads.length).px(12).h(36))
            .children(threads.map(th => {
              const isDone = th.status === "done";
              const isBlocked = th.status === "blocked";
              const isActive = th.status === "active";
              const dotColor = isDone ? c.green : isBlocked ? c.amber : isActive ? c.blue : c.dim;
              const statusLabel = isDone ? "Done" : isBlocked ? "Needs you" : isActive ? "Active" : "Pending";
              const expanded = this.expandedThreads.has(th.id);
              const thMembers = (th.members || []).map(mn => memberMap.get(mn)).filter(Boolean);
              return v_flex().id(`overview-thread-${th.id}`).border_t(1).border_color(c.borderSubtle)
                .child(v_flex().id(`thread-toggle-${th.id}`).px(12).py(9).gap(4)
                  .when(!!c.glass, el => c.glass.shine(el, `thread-toggle-${th.id}`))
                  .cursor_pointer().hover(s => s.bg(c.cardHover)).tooltip(`${th.title} · ${statusLabel}`)
                  .on_click((_e, cx) => {
                    if (expanded) this.expandedThreads.delete(th.id);
                    else this.expandedThreads.add(th.id);
                    cx.notify();
                  })
                  .child(h_flex().gap(7).items_center()
                    .child(div().size(7).rounded(4).flex_none().bg(dotColor))
                    .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_semibold().text_color(c.fg).child(th.title))
                    .child(div().flex_none().text_size(11).text_color(isBlocked ? c.amber : c.muted).child(statusLabel))
                    .when(!compact && th.total_count > 0, row => row.child(
                      div().w(30).h(4).rounded(2).bg(c.trackBg)
                        .child(div().w(Math.round(30 * Math.min(1, th.done_count / th.total_count))).h(4).rounded(2)
                          .bg(isBlocked ? c.amber : c.green))))
                    .child(div().flex_none().text_size(11.5).text_color(c.body).child(`${th.done_count}/${th.total_count}`))
                    .child(disclosure(expanded)))
                  .when(Boolean(th.description), x => x.child(
                    div().pl(14).text_size(12).line_height(1.4).text_color(c.muted).child(th.description))))
                .when(expanded, x => x.child(v_flex().px(12).py(6).gap(6).bg(c.cardRaised)
                  .children(thMembers.map(m => h_flex().gap(6).items_center()
                    .child(beeSprite(memberAvatarPath(m), 22, 5))
                    .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(c.fg)
                      .tooltip([`@${m.name}`, m.agent_label, m.branch].filter(Boolean).join(" · "))
                      .child(`@${m.name}`))
                    .when(!compact, row => row.child(div().max_w(140).min_w(0).truncate().text_size(11).text_color(c.muted)
                      .child([m.agent_label, m.branch?.split("/").pop()].filter(Boolean).join(" · "))))
                    .child(this.ghostBtn(c, `th-ho-${m.name}`, officeIcon("file", c.body), `Handoff for @${m.name}`,
                      (_e, cx) => this.memberAction("handoff", m, cx)))
                    .child(this.ghostBtn(c, `th-board-${m.name}`, officeIcon("board", c.body), `Show posts for @${m.name}`,
                      (_e, cx) => {
                        this.memberFilter = m.name;
                        this.tab = "board";
                        cx.notify();
                      }))))));
            }))))
          .child(v_flex().id("overview-team-card").flex_none().border_t(1).border_color(c.borderSubtle)
            .child(sectionTitle(c, "members", "Team", teamList.length).px(12).h(36))
            .children(teamList.map(m => {
              const isCoord = m.role === "coordinator";
              const title = isCoord ? "Coordinator" : `@${m.name}`;
              const subtitle = m.last_summary || m.liveTitle || (isCoord ? sw?.goal || sw?.title : m.brief) || "";
              const peek = m.terminal_address && m.lifecycle !== "killed";
              return h_flex().id(`team-card-${m.name}`).px(12).py(9).gap(9).items_center()
                .when(!!c.glass, el => c.glass.shine(el, `team-card-${m.name}`))
                .border_t(1).border_color(c.borderSubtle).cursor_pointer().hover(s => s.bg(c.cardHover))
                .tooltip(`${peek ? "Preview terminal" : "Show members"} · @${m.name} · ${m.agent_label}\n${subtitle}`)
                .on_click((_e, cx) => {
                  if (peek) openDeskWindow(m.terminal_address);
                  else {
                    this.tab = "members";
                    cx.notify();
                  }
                })
                .child(beeSprite(memberAvatarPath(m), 34, 8))
                .child(v_flex().flex_1().min_w(0).gap(3)
                  .child(h_flex().gap(7).items_center()
                    .child(div().flex_1().min_w(0).truncate().text_size(13).font_semibold().text_color(c.fg).child(title))
                    .child(this.stateBadge(c, m.state)))
                  .child(h_flex().gap(5).items_center()
                    .when(Boolean(m.icon), x => x.child(agentIcon(m, 11, c.muted)))
                    .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(c.muted)
                      .child([m.agent_label, subtitle].filter(Boolean).join(" · ")))));
            })))));
  }

  // ---------------------------------------------------------------------------
  // Tab 2: Board (Board — Search Bar + Clean Bee Feed + Composer)
  // ---------------------------------------------------------------------------

  renderBoardPane(c, members, posts) {
    const memberByName = new Map(members.map(m => [m.name, m]));
    const activeHandles = ["all", ...members.filter(m => m.lifecycle !== "killed").map(m => m.name)];
    const hasFilters = Boolean(this.memberFilter || this.kindFilter !== "all");

    const postRow = (p, index) => {
      const selected = p.seq === this.selectedPostSeq;
      const senderMeta = memberByName.get(p.sender);
      const recips = (p.recipients ?? []).length ? p.recipients.map(r => `@${r}`).join(" ") : "";
      const ts = formatBoardTimestamp(p.created_at);
      const sender = senderMeta || { name: p.sender, role: p.sender === "coordinator" ? "coordinator" : "worker" };

      return h_flex()
        .id(`post-${p.seq}`)
        .px(10).py(10).gap(9).flex_none().items_start()
        .bg(selected ? c.cardRaised : c.card)
        .when(!!c.glass, el => c.glass.shine(el, `post-${p.seq}`))
        .border_b(1).border_color(c.borderSubtle)
        .hover(s => s.bg(selected ? c.cardRaised : c.cardHover))
        .cursor_pointer()
        .on_click((_e, cx) => {
          this.selectedPostSeq = p.seq;
          cx.notify();
        })
        // Sender bee and message
        .child(
          div()
            .pt(1)
            .flex_none()
            .tooltip(senderMeta ? `@${senderMeta.name} (${senderMeta.agent_label})` : `@${p.sender}`)
            .child(beeSprite(memberAvatarPath(sender), 28, 7))
        )
        // Right Message Header + Rich Markdown Content
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .gap(6)
            .child(
              h_flex()
                .gap(6)
                .items_center()
                .child(
                  div().min_w(0).truncate().tooltip(`@${p.sender}`)
                    .text_size(13.5)
                    .font_semibold()
                    .text_color(c.fg)
                    .child(`@${p.sender}`)
                )
                .when(Boolean(recips), el =>
                  el
                    .child(officeIcon("right", c.muted, 12))
                    .child(div().flex_1().min_w(0).truncate().tooltip(recips).text_size(12).text_color(c.muted).child(recips))
                )
                .when(!recips, el => el.child(div().flex_1()))
                .child(
                  div()
                    .flex_none()
                    .text_size(11.5)
                    .text_color(c.dim)
                    .child(ts ? `#${p.seq} · ${ts}` : `#${p.seq}`)
                )
            )
            .child(
              div()
                .text_size(13.2)
                .line_height(1.55)
                .text_color(c.body)
                .child(
                  TextView.markdown(`md-${this.selectedSwarmId}-${p.seq}-${index}`, enhanceBoardMarkdown(p.body))
                    .raw_html(false)
                    .selectable(true)
                    .scrollable(false)
                )
            )
        );
    };

    return v_flex()
      .flex_1()
      .min_w(0)
      .min_h(0)
      .p(10).gap(8)
      // Search and filters live in the same top control card rhythm as Members and Graph.
      .child(
        sectionCard(c, "board-controls").px(10).py(7).gap(6)
          .child(
        h_flex()
          .gap(6)
          .flex_none()
          .items_center()
          .child(
            h_flex()
              .flex_1().min_w(0)
              .h(34)
              .px(11)
              .gap(8)
              .rounded(8)
              .border(1)
              .border_color(c.border)
              .bg(c.inputBg)
              .when(!!c.glass, el => c.glass.field(el, this.searchInput))
              .items_center()
              .child(officeIcon("search", c.muted))
              .child(
                Input.new(this.searchInput)
                  .flex_1()
                  .h(30)
                  .items_center()
                  .bg(c.glass ? c.bg : c.inputBg)
                  .text_size(13)
                  .text_color(c.fg)
              )
              .when(Boolean(this.searchQuery), el =>
                el.child(
                  div()
                    .id("clear-search")
                    .size(22).flex_none().flex().items_center().justify_center().rounded(R.control)
                    .role("button").accessibility_label("Clear search").tooltip("Clear search").cursor_pointer().hover(s => s.bg(c.cardHover))
                    .on_click((_e, cx) => {
                      this.searchQuery = "";
                      this.searchInput.set_value("");
                      cx.notify();
                    })
                    .child(officeIcon("close", c.muted))
                )
              )
          )
          .child(
            div()
              .id("toggle-board-filters")
              .size(34)
              .rounded(8)
              .flex_none()
              .flex()
              .items_center()
              .justify_center()
              .cursor_pointer()
              .bg(this.showFilterBar || hasFilters ? c.cardRaised : c.bg)
              .when(!!c.glass, el => c.glass.shine(el, "toggle-board-filters"))
              .border(1)
              .border_color(hasFilters ? c.blue : c.bg)
              .hover(s => s.bg(c.cardHover))
              .role("button").accessibility_label("Filter posts").tooltip("Filter by member or message type")
              .on_click((_e, cx) => {
                this.showFilterBar = !this.showFilterBar;
                cx.notify();
              })
              .child(officeIcon("filter", hasFilters ? c.blue : c.muted, 15))
          )
      )
      // Collapsible Filter Chip Strip
      .when(this.showFilterBar || hasFilters, el =>
        el.child(
          h_flex()
            .id("board-filter-scroll")
            .h(26)
            .gap(6)
            .flex_none()
            .items_center()
            .overflow_x_scrollbar()
            .child(
              div()
                .id("flt-all")
                .px(8)
                .h(22)
                .rounded(6)
                .flex_none()
                .flex()
                .items_center()
                .cursor_pointer()
                .bg(!this.memberFilter && this.kindFilter === "all" ? c.cardRaised : c.bg)
                .border(1)
                .border_color(!this.memberFilter && this.kindFilter === "all" ? c.border : c.borderSubtle)
                .text_size(11.5)
                .text_color(!this.memberFilter && this.kindFilter === "all" ? c.fg : c.muted)
                .on_click((_e, cx) => {
                  this.memberFilter = "";
                  this.kindFilter = "all";
                  cx.notify();
                })
                .child("All")
            )
            .child(
              div()
                .id("flt-done")
                .px(8)
                .h(22)
                .rounded(6)
                .flex_none()
                .flex()
                .items_center()
                .cursor_pointer()
                .bg(this.kindFilter === "done" ? c.greenSoft : c.bg)
                .border(1)
                .border_color(this.kindFilter === "done" ? c.green : c.borderSubtle)
                .text_size(11.5)
                .text_color(this.kindFilter === "done" ? c.green : c.muted)
                .on_click((_e, cx) => {
                  this.kindFilter = this.kindFilter === "done" ? "all" : "done";
                  cx.notify();
                })
                .tooltip("Show done, verified and complete posts")
                .gap(4).child(officeIcon("check", this.kindFilter === "done" ? c.green : c.muted, 12))
                .child("Done")
            )
            .children(
              members.map(m => {
                const on = this.memberFilter === m.name;
                return div()
                  .id(`flt-${m.name}`)
                  .when(!!c.glass, el => c.glass.shine(el, `flt-${m.name}`))
                  .px(8)
                  .h(22)
                  .rounded(6)
                  .flex_none()
                  .flex()
                  .items_center()
                  .cursor_pointer()
                  .bg(on ? c.cardRaised : c.bg)
                  .border(1)
                  .border_color(on ? c.blue : c.borderSubtle)
                  .text_size(11.5)
                  .text_color(on ? c.fg : c.muted)
                  .hover(s => s.bg(c.cardHover))
                  .on_click((_e, cx) => {
                    this.memberFilter = on ? "" : m.name;
                    cx.notify();
                  })
                  .child(`@${m.name}`);
              })
            )
            .child(div().flex_1())
            .child(
              div()
                .id("toggle-follow")
                .px(8)
                .h(22)
                .rounded(6)
                .flex_none()
                .flex()
                .items_center()
                .cursor_pointer()
                .bg(this.follow ? c.blueSoft : c.bg)
                .text_size(11)
                .text_color(this.follow ? c.blue : c.dim)
                .on_click((_e, cx) => { this.follow = !this.follow; cx.notify(); })
                .tooltip(this.follow ? "Stop following new posts" : "Follow new posts")
                .gap(4).child(officeIcon("down", this.follow ? c.blue : c.muted, 12)).child("Follow")
            )
        )
      )
      )
      // Feed Stream
      .child(
        v_flex()
          .id("board-posts-list")
          .relative().flex_1().min_h(0).rounded(c.glass ? 13 : R.room).border(1).border_color(c.border).bg(c.card)
          .overflow_hidden()
          .when(!!c.glass, el => el.child(c.glass.topRim(13)))
          .overflow_y_scrollbar()
          .track_scroll(this.boardScroll)
          .children(posts.map(postRow))
          .when(posts.length === 0, el =>
            el.child(
              div()
                .p(24)
                .text_center()
                .text_size(13)
                .text_color(c.dim)
                .child(
                  this.searchQuery || hasFilters
                    ? "No matching posts on the board."
                    : "No board posts yet. Mention @coordinator below to start collaborating."
                )
            )
          )
      )
      // Docked @mention Composer
      .child(
        sectionCard(c, "board-composer-card").p(8).gap(6)
          .child(
            h_flex()
              .id("mention-quick-bar")
              .h(24)
              .gap(5)
              .flex_none()
              .items_center()
              .overflow_x_scrollbar()
              .children(
                activeHandles.slice(0, 8).map(h =>
                  div()
                    .id(`quick-at-${h}`)
                    .when(!!c.glass, el => c.glass.shine(el, `quick-at-${h}`))
                    .px(7)
                    .h(20)
                    .rounded(5)
                    .bg(c.pillBg)
                    .text_size(11)
                    .text_color(c.muted)
                    .flex_none()
                    .flex()
                    .items_center()
                    .cursor_pointer()
                    .hover(s => s.bg(c.cardHover).text_color(c.fg))
                    .on_click((_e, cx) => this.prefillMention(h, cx))
                    .child(`@${h}`)
                )
              )
          )
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(
                formField(c, this.postInput).flex_1().min_w(0).text_size(12.5)
              )
              .child(
                div()
                  .id("btn-post-board")
                  .px(10).gap(5).text_size(12).font_semibold()
                  .h(32)
                  .rounded(7)
                  .bg(c.solid)
                  .text_color(c.solidFg)
                  .flex_none()
                  .flex()
                  .items_center()
                  .justify_center()
                  .cursor_pointer()
                  .role("button").accessibility_label("Post to shared board").tooltip("Post to shared board & wake @mentioned members")
                  .when(!!c.glass, el => c.glass.primary(el, "btn-post-board"))
                  .on_click((_e, cx) => this.submitBoardPost(cx))
                  .child(officeIcon("send", c.solidFg, 15)).child("Post")
              )
          )
      );
  }

  // ---------------------------------------------------------------------------
  // Tab 3: Members (Heterogeneous CLI Engines + Worktree Handoffs + Hot-Swap)
  // ---------------------------------------------------------------------------

  renderMemberCard(c, m) {
    const hovered = this.hoveredMember === m.name;
    const isKilled = m.lifecycle === "killed";
    const compact = this.logicalWidth < 500;
    const actionIcons = { peek: "peek", keep: "terminal", steer: "send", handoff: "file", at: "board",
      switch: "settings", diff: "diff", revive: "refresh", kill: "trash" };
    const actionChip = (action, label, tip, fn, danger = false) => {
      const ink = danger ? c.danger : c.body;
      return h_flex().id(`act-${action}-${m.name}`).px(6).h(26).gap(4).flex_none().items_center()
        .rounded(R.control).bg(c.cardRaised).text_size(11).text_color(ink)
        .when(!!c.glass, el => c.glass.shine(el, `act-${action}-${m.name}`, 13))
        .cursor_pointer().hover(s => s.bg(c.cardHover)).role("button").accessibility_label(`${label} · @${m.name}`).tooltip(`${label} · ${tip}`)
        .on_click((e, cx) => {
          cx.stop_propagation();
          fn(e, cx);
        })
        .child(officeIcon(actionIcons[action], ink, 14))
        .when(danger || action === "revive" || (!compact && ["peek", "steer", "switch"].includes(action)), el => el.child(label));
    };
    const engine = [m.agent_label, m.model].filter(Boolean).join(" · ");
    const context = [engine, m.terminal_address, m.branch, m.last_post_seq ? `#${m.last_post_seq}` : ""].filter(Boolean).join(" · ");
    const role = ROLE_LABELS[m.role] || m.role;

    return sectionCard(c, `mem-card-${m.name}`, m.state === "blocked" ? c.amber : c.border).p(10).gap(7)
      .when(isKilled, el => el.opacity(0.62))
      .hover(s => s.bg(c.cardHover))
      .on_hover((on, cx) => {
        if (on) this.hoveredMember = m.name;
        else if (this.hoveredMember === m.name) this.hoveredMember = null;
        cx.notify();
      })
      .on_click((_e, cx) => {
        if (m.terminal_address && !isKilled) {
          openDeskWindow(m.terminal_address);
        } else {
          this.memberFilter = m.name;
          this.tab = "board";
          cx.notify();
        }
      })
      .child(h_flex().gap(9).items_center()
        .child(beeSprite(memberAvatarPath(m, isKilled), 34, 8))
        .child(v_flex().flex_1().min_w(0).gap(3)
          .child(h_flex().gap(6).items_center()
            .child(div().flex_1().min_w(0).truncate().font_semibold().text_size(13).text_color(c.fg)
              .tooltip(`@${m.name} · ${role}`).child(`@${m.name}`))
            .when(m.unread_mentions > 0, el => el.child(
              h_flex().flex_none().gap(3).items_center().text_color(c.blue).text_size(11)
                .tooltip(`${m.unread_mentions} unread mentions`)
                .child(officeIcon("board", c.blue, 12)).child(String(m.unread_mentions))))
            .child(this.stateBadge(c, m.state)))
          .child(h_flex().gap(5).items_center().text_size(11.5).text_color(c.muted).tooltip(context)
            .child(div().flex_none().text_color(c.body).child(m.icon || !engine ? role : `${role} ·`))
            .when(Boolean(m.icon), el => el.child(agentIcon(m, 12, c.muted)))
            .child(div().flex_1().min_w(0).truncate().child(engine))
            .when(!compact && Boolean(m.terminal_address), el => el.child(
              div().min_w(0).max_w(90).truncate().child(m.terminal_address)))
            .when(m.workspace_mode === "worktree" && Boolean(m.branch), el => el
              .child(officeIcon("branch", c.muted, 12))
              .when(!compact, row => row.child(div().min_w(0).max_w(110).truncate().child(m.branch.split("/").pop()))))
            .when(!compact && m.last_post_seq > 0, el => el.child(div().flex_none().child(`#${m.last_post_seq}`))))))
      .when(Boolean(m.last_summary || m.liveTitle), el =>
        el.child(div().min_w(0).truncate().text_size(12).text_color(c.body).tooltip(m.last_summary || m.liveTitle)
          .child(m.last_summary || m.liveTitle)))
      .when(!isKilled && (hovered || m.state === "blocked" || m.state === "stopped"), el =>
        el.child(
          h_flex().id(`member-actions-${m.name}`).pt(7).border_t(1).border_color(c.borderSubtle)
            .gap(4).flex_wrap()
            .when(Boolean(m.terminal_address) && m.state !== "stopped", x =>
              x
                .child(actionChip("peek", "Peek", "Floating live terminal preview", (_e, cx) => this.memberAction("peek", m, cx)))
                .child(actionChip("keep", m.hasPane ? "Focus" : "Tab", m.hasPane ? "Focus the existing pane" : "Keep terminal open as a tab", (_e, cx) => this.memberAction("keep", m, cx)))
                .child(actionChip("steer", "Steer", "Send direct off-board terminal message", (_e, cx) => this.memberAction("steer", m, cx)))
            )
            .child(actionChip("handoff", "Handoff Doc", "Open .office-swarm/ handoff checkpoint", (_e, cx) => this.memberAction("handoff", m, cx)))
            .child(actionChip("at", "@Board", "Mention on shared board", (_e, cx) => this.prefillMention(m.name, cx)))
            .when(m.agent_key !== "human", x =>
              x.child(actionChip("switch", "Switch Engine", "Hot-swap CLI agent (auto-snapshots git checkpoint into handoff doc)", (_e, cx) => this.memberAction("switch", m, cx)))
            )
            .child(actionChip("diff", "Diff", "Inspect workspace git diff", (_e, cx) => this.memberAction("diff", m, cx)))
            .when(m.state === "stopped" && m.agent_key !== "human", x => {
              const issue = this.launchEngineError(m.role, m.agent_key);
              return x.child(issue
                ? div().id(`act-revive-unavailable-${m.name}`).text_size(11).text_color(c.dim).tooltip(issue).child("Revive unavailable")
                : actionChip("revive", "Revive", "Respawn in same worktree with handoff doc", (_e, cx) => this.memberAction("revive", m, cx)));
            })
            .when(m.role !== "coordinator", x =>
              x.child(actionChip("kill", "Retire", "End terminal & clean worktree if clean", (_e, cx) => this.memberAction("kill", m, cx), true))
            )
        )
      );
  }

  renderMembersPane(c, members) {
    const coord = members.filter(m => m.role === "coordinator" && m.lifecycle !== "killed");
    const active = members.filter(m => m.role !== "coordinator" && m.lifecycle !== "killed" && (m.state === "working" || m.state === "blocked"));
    const standing = members.filter(m => m.role !== "coordinator" && m.lifecycle !== "killed" && m.state === "waiting");
    const retired = members.filter(m => m.lifecycle === "killed" || (m.role !== "coordinator" && m.state === "stopped"));
    const sw = this.detail?.swarm;
    const hasVerifier = members.some(m => m.role === "verifier" && m.lifecycle !== "killed");

    const groupTitle = (label, count) => h_flex().pt(5).gap(7).items_center().text_size(12)
      .font_medium().text_color(c.muted).child(label).child(String(count));
    const add = (id, role, label) => h_flex().id(id).flex_none().h(26).px(7).gap(4).items_center()
      .rounded(R.control).bg(c.cardRaised).text_size(11.5).text_color(c.fg)
      .when(!!c.glass, el => c.glass.shine(el, id, 13))
      .cursor_pointer().hover(s => s.bg(c.cardHover)).tooltip(`Add ${role}`)
      .on_click((_e, cx) => this.openAddMemberDrawer(role, cx))
      .child(officeIcon("plus", c.body, 13)).child(label);

    return v_flex().flex_1().min_w(0).min_h(0).p(10).gap(8)
      // Pinned top bar matching Overview, Board, and Graph.
      .child(sectionCard(c, "members-controls").px(10).py(7)
        .child(h_flex().min_h(34).gap(5).flex_wrap().items_center()
          .child(add("quick-add-worker", "worker", "Worker"))
          .when(!hasVerifier, el => el.child(add("quick-add-verifier", "verifier", "Verifier")))
          .child(this.ghostBtn(c, "quick-open-docs", officeIcon("file", c.body), "Open worktree docs",
            (_e, cx) => this.openDocsDrawer("CONTEXT.md", cx)))
          .when(sw?.status === "active", el => el.child(
            h_flex().id("quick-complete-swarm").h(26).px(7).gap(4).items_center().flex_none()
              .rounded(R.control).text_size(11.5).text_color(c.green).cursor_pointer().hover(s => s.bg(c.greenSoft))
              .on_click((_e, cx) => this.setSwarmStatus("completed", cx))
              .child(officeIcon("check", c.green, 13)).child("Mark Complete")))))
      // Full-height main card matching Overview, Board, and Graph.
      .child(sectionCard(c, "members-main-card").flex_1().min_h(0)
        .child(v_flex().id("members-scroll").flex_1().min_w(0).min_h(0).p(10).gap(8).overflow_y_scrollbar()
          .when(coord.length > 0, el => el.child(groupTitle("Coordinator", coord.length)).children(coord.map(m => this.renderMemberCard(c, m))))
          .when(active.length > 0, el => el.child(groupTitle("Active", active.length)).children(active.map(m => this.renderMemberCard(c, m))))
          .when(standing.length > 0, el => el.child(groupTitle("Standing by", standing.length)).children(standing.map(m => this.renderMemberCard(c, m))))
          .when(retired.length > 0, el =>
            el
              .child(
                h_flex()
                  .id("toggle-retired")
                  .pt(8)
                  .pb(2)
                  .items_center()
                  .justify_between()
                  .text_size(12)
                  .font_medium()
                  .text_color(c.dim)
                  .cursor_pointer()
                  .on_click((_e, cx) => { this.foldedRetired = !this.foldedRetired; cx.notify(); })
                  .gap(6).child(officeIcon(this.foldedRetired ? "right" : "down", c.muted, 13))
                  .child(div().flex_1().child("Stopped / Retired"))
                  .child(String(retired.length))
              )
              .when(!this.foldedRetired, x => x.children(retired.map(m => this.renderMemberCard(c, m))))
          )));
  }

  // ---------------------------------------------------------------------------
  // Tab 4: Graph (Graph — Timeline Slider + Hive Honeycomb + Mentions + Legend)
  // ---------------------------------------------------------------------------

  renderGraphPane(c, members) {
    const allPosts = this.detail?.posts ?? [];
    const snap = this.computeGraphSnapshot(members);
    const { maxSeq, curSeq, isLive } = snap;
    const logicalW = Math.max(340, Math.floor(this.logicalWidth));

    const ctrlIconBtn = (id, iconPath, tip, onClick, highlighted = false) =>
      div()
        .id(id)
        .size(28)
        .rounded(7)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .cursor_pointer()
        .bg(highlighted ? c.cardRaised : c.bg)
        .when(!!c.glass, el => c.glass.shine(el, id))
        .border(1)
        .border_color(highlighted ? c.border : c.bg)
        .hover(s => s.bg(c.cardHover))
        .role("button").accessibility_label(tip).tooltip(tip)
        .on_click(onClick)
        .child(svg(iconPath).size(13).text_color(highlighted ? c.fg : c.muted));

    return v_flex()
      .id("graph-root")
      .flex_1()
      .min_w(0)
      .min_h(0)
      .p(10)
      .gap(8)
      .bg(c.bg)
      // Pinned top playback bar matching the exact ~50px top card height of Overview/Board/Members.
      .child(
        sectionCard(c, "graph-controls").px(10).py(7)
          .child(
            h_flex()
              .h(34).gap(this.logicalWidth < 400 ? 3 : 6)
              .flex_none()
              .items_center()
              .child(
                ctrlIconBtn("rp-first", "mods/office-swarm/skip-start.svg", "Jump to post #1", (_e, cx) => {
                  this.stopPlayback();
                  this.setReplaySeq(maxSeq ? 1 : null, cx);
                })
              )
              .child(
                ctrlIconBtn("rp-prev", "mods/office-swarm/chev-left.svg", "Previous post", (_e, cx) => {
                  this.stopPlayback();
                  this.setReplaySeq(Math.max(1, curSeq - 1), cx);
                })
              )
              .child(
                ctrlIconBtn(
                  "rp-play",
                  this.replayPlaying ? "mods/office-swarm/pause.svg" : "mods/office-swarm/play.svg",
                  this.replayPlaying ? "Pause replay (Space)" : "Play timeline replay (Space)",
                  (_e, cx) => this.togglePlayback(cx),
                  true
                )
              )
              .child(
                ctrlIconBtn("rp-next", "mods/office-swarm/chev-right.svg", "Next post", (_e, cx) => {
                  this.stopPlayback();
                  const next = curSeq + 1;
                  this.setReplaySeq(next >= maxSeq ? null : next, cx);
                })
              )
              .child(
                div()
                  .flex_1()
                  .px(8)
                  .child(
                    Slider.new(this.replaySlider).child(
                      SliderTrack.new(this.replaySlider)
                        .flex()
                        .items_center()
                        .h(24)
                        .w_full()
                        .cursor_pointer()
                        .child(
                          SliderIndicator.new(this.replaySlider)
                            .relative()
                            .w_full()
                            .h(3.5)
                            .rounded(2)
                            .bg(c.trackBg)
                            .range_style(fill => fill.rounded(2).bg(c.trackFill))
                            .child(
                              SliderThumb.new(this.replaySlider)
                                .id("replay-thumb")
                                .size(11)
                                .rounded(6)
                                .bg(c.fg)
                                .ml(-5.5)
                                .mt(-3.75)
                            )
                        )
                    )
                  )
              )
              .child(
                h_flex()
                  .id("rp-live")
                  .px(6)
                  .h(24)
                  .gap(5)
                  .rounded(6)
                  .flex_none()
                  .items_center()
                  .cursor_pointer()
                  .hover(s => s.bg(c.cardHover))
                  .on_click((_e, cx) => {
                    this.stopPlayback();
                    this.setReplaySeq(null, cx);
                  })
                  .child(div().size(7).rounded(4).bg(isLive ? c.green : c.dim))
                  .child(div().text_size(12.5).text_color(isLive ? c.fg : c.muted).child(isLive ? "Live" : `#${curSeq}`))
              )
          )
      )
      // Full-height main card (stats/mode header + scrollable canvas) matching Overview/Board/Members.
      .child(
        sectionCard(c, "graph-canvas-card")
          .flex_1()
          .min_h(0)
          .child(
            h_flex()
              .px(10).py(7).gap(6)
              .border_b(1).border_color(c.borderSubtle)
              .flex_none()
              .items_center()
              .child(
                h_flex()
                  .gap(5)
                  .items_center()
                  .flex_1()
                  .min_w(0)
                  .child(
                    div().min_w(0).truncate().text_size(12)
                      .tooltip(`${maxSeq} posts ${formatDurationSpan(allPosts)}`)
                      .font_semibold()
                      .text_color(c.fg)
                      .child(isLive ? `${maxSeq} posts` : `${curSeq} / ${maxSeq} posts`)
                  )
                  .when(this.logicalWidth >= 520, el => el.child(div().min_w(0).truncate().text_size(12).text_color(c.muted).child(formatDurationSpan(allPosts))))
              )
              // Hive | Mentions segmented pill
              .child(
                h_flex()
                  .p(2)
                  .rounded(8)
                  .border(1)
                  .border_color(c.border)
                  .bg(c.glass ? c.cardRaised : c.card)
                  .flex_none()
                  .child(
                    div()
                      .id("graph-mode-hive")
                      .px(11)
                      .h(24)
                      .rounded(6)
                      .flex()
                      .items_center()
                      .cursor_pointer()
                      .bg(this.graphMode === "hive" ? (c.glass?.selected ?? c.cardRaised) : "#00000000")
                      .when(!!c.glass, el => c.glass.shine(el, "graph-mode-hive"))
                      .text_size(12)
                      .font_medium()
                      .text_color(this.graphMode === "hive" ? c.fg : c.muted)
                      .on_click((_e, cx) => { this.graphMode = "hive"; cx.notify(); })
                      .child("Hive")
                  )
                  .child(
                    div()
                      .id("graph-mode-mentions")
                      .px(11)
                      .h(24)
                      .rounded(6)
                      .flex()
                      .items_center()
                      .cursor_pointer()
                      .bg(this.graphMode === "mentions" ? (c.glass?.selected ?? c.cardRaised) : "#00000000")
                      .when(!!c.glass, el => c.glass.shine(el, "graph-mode-mentions"))
                      .text_size(12)
                      .font_medium()
                      .text_color(this.graphMode === "mentions" ? c.fg : c.muted)
                      .on_click((_e, cx) => { this.graphMode = "mentions"; cx.notify(); })
                      .child("Mentions")
                  )
              )
              // Pacing selector
              .when(logicalW >= 460, el =>
                el.child(
                  h_flex()
                    .id("rp-pacing")
                    .px(8)
                    .h(26)
                    .gap(5)
                    .rounded(6)
                    .flex_none()
                    .items_center()
                    .cursor_pointer()
                    .hover(s => s.bg(c.cardHover))
                    .on_click((_e, cx) => {
                      this.replayPacing = this.replayPacing === "even" ? "realtime" : "even";
                      cx.notify();
                    })
                    .child(div().text_size(12).text_color(c.muted).child(this.replayPacing === "even" ? "Even pacing" : "Real time"))
                    .child(svg("mods/office-swarm/chev-down.svg").size(11).text_color(c.dim))
                )
              )
              // Speed cycler
              .child(
                div()
                  .id("rp-speed")
                  .px(7)
                  .h(26)
                  .rounded(6)
                  .flex_none()
                  .flex()
                  .items_center()
                  .cursor_pointer()
                  .text_size(12)
                  .text_color(c.muted)
                  .hover(s => s.bg(c.cardHover).text_color(c.fg))
                  .on_click((_e, cx) => {
                    const speeds = [1, 2, 4, 0.5];
                    const next = speeds[(speeds.indexOf(this.replaySpeed) + 1) % speeds.length];
                    this.replaySpeed = next;
                    cx.notify();
                  })
                  .child(`${this.replaySpeed}×`)
              )
          )
          .child(
            v_flex()
              .id("graph-scroll")
              .flex_1()
              .min_h(0)
              .items_center()
              .overflow_y_scrollbar()
              .when(this.graphMode === "hive", el => el.child(this.renderHiveCanvas(c, members, snap, logicalW)))
              .when(this.graphMode === "mentions", el => el.child(this.renderMentionsCanvas(c, members, snap, logicalW)))
          )
      )
      // Current Replay Post Callout (shown when scrubbing or when a hex is selected)
      .when((!isLive && Boolean(snap.latestPost)) || Boolean(this.selectedHexId), el =>
        el.child(this.renderGraphSelectionBar(c, members, snap))
      )
      // Legend card matching the other panes
      .child(
        sectionCard(c, "graph-legend-card").px(10).py(8)
          .child(
            h_flex()
              .gap(10).flex_wrap()
              .items_center()
              .child(
                h_flex()
                  .gap(7)
                  .items_center()
                  .child(div().w(16).h(2).rounded(1).bg(c.green))
                  .child(div().text_size(12).text_color(c.muted).child("Tasks done"))
              )
              .child(
                h_flex()
                  .gap(7)
                  .items_center()
                  .child(div().w(16).h(2).rounded(1).bg(c.blue))
                  .child(div().text_size(12).text_color(c.muted).child("Message just sent"))
              )
              .child(
                h_flex()
                  .gap(7)
                  .items_center()
                  .child(
                    h_flex()
                      .gap(2)
                      .items_center()
                      .child(div().w(4).h(2).bg(c.amber))
                      .child(div().w(4).h(2).bg(c.amber))
                      .child(div().text_size(9).text_color(c.amber).child("▶"))
                  )
                  .child(div().text_size(12).text_color(c.muted).child("Waiting on"))
              )
          )
      );
  }

  renderHiveCanvas(c, members, snap, logicalW) {
    const { threads, doneTotal, taskTotal, justSentHexEdges, waitingHexEdges } = snap;
    const memberMap = new Map(members.map(m => [m.name, m]));
    const visibleThreads = threads.slice(0, 6);

    const canvasW = Math.max(320, Math.min(720, logicalW - 24));
    const widthDivisor = visibleThreads.length <= 2 ? 3.85 : 5.12;
    const R = Math.max(64, Math.min(116, Math.floor((canvasW - 24) / widthDivisor)));
    const hexH = Math.sqrt(3) * R;
    const gap = Math.max(12, Math.round(R * 0.14));
    const D = hexH + gap;

    // Exact Antigravity honeycomb neighbor angles (flat-top hex grid):
    // 0: Top (-90°), 1: Bottom-Right (+30°), 2: Bottom-Left (+150°), 3: Top-Right (-30°), 4: Top-Left (-150°), 5: Bottom (+90°)
    const slotAnglesDeg = [-90, 30, 150, -30, -150, 90];

    // Place nodes around (0, 0) first, then optically center the entire honeycomb bounding box!
    const rawCoords = [{ id: "coordinator", x: 0, y: 0 }];
    visibleThreads.forEach((th, idx) => {
      const rad = (slotAnglesDeg[idx] * Math.PI) / 180;
      rawCoords.push({ id: th.id, x: D * Math.cos(rad), y: D * Math.sin(rad) });
    });
    const minX = Math.min(...rawCoords.map(p => p.x - R));
    const maxX = Math.max(...rawCoords.map(p => p.x + R));
    const minY = Math.min(...rawCoords.map(p => p.y - hexH / 2));
    const maxY = Math.max(...rawCoords.map(p => p.y + hexH / 2));
    const spanY = maxY - minY;
    const padY = 22;
    const canvasH = Math.round(spanY + padY * 2);
    const shiftX = canvasW / 2 - (minX + maxX) / 2;
    const shiftY = padY - minY;

    const hexNodes = [];
    const coordDone = taskTotal > 0 && doneTotal === taskTotal;
    const coordJustSent = justSentHexEdges.some(e => e.from === "coordinator" || e.to === "coordinator");
    const coordBlocked = members.some(m => m.role === "coordinator" && m.state === "blocked");
    const coordPos = {
      id: "coordinator",
      cx: shiftX,
      cy: shiftY,
      isCoordinator: true,
      fill: coordBlocked ? c.amberHexFill : coordDone ? c.greenHexFill : coordJustSent ? c.blueHexFill : c.hexFillIdle,
      stroke: coordBlocked ? c.amber : coordJustSent && !coordDone ? c.blue : coordDone ? c.green : c.hexBorderIdle,
    };
    hexNodes.push(coordPos);

    const posById = new Map([["coordinator", coordPos]]);
    visibleThreads.forEach((th, idx) => {
      const rad = (slotAnglesDeg[idx] * Math.PI) / 180;
      const cx = shiftX + D * Math.cos(rad);
      const cy = shiftY + D * Math.sin(rad);
      const thJustSent = justSentHexEdges.some(e => e.from === th.id || e.to === th.id);
      const thWaiting = waitingHexEdges.some(e => e.from === th.id || e.to === th.id);
      const fill =
        th.status === "blocked" || thWaiting
          ? c.amberHexFill
          : thJustSent && th.status !== "done"
          ? c.blueHexFill
          : th.status === "done"
          ? c.greenHexFill
          : c.hexFillIdle;
      const stroke =
        th.status === "blocked"
          ? c.amber
          : thJustSent
          ? c.blue
          : th.status === "done"
          ? c.green
          : thWaiting
          ? c.amber
          : c.hexBorderIdle;
      const node = { id: th.id, cx, cy, isCoordinator: false, thread: th, fill, stroke };
      hexNodes.push(node);
      posById.set(th.id, node);
    });

    // Vector layer: painted hexagons + arrows
    const vectorChildren = [];
    for (const node of hexNodes) {
      const pts = hexPolygonPoints(node.cx, node.cy, R);
      const fillEl = paintPath(buildPolygonFill(pts), node.fill);
      if (fillEl) vectorChildren.push(fillEl.absolute().inset_0());
      const strokeW = this.selectedHexId === node.id ? 2.8 : 2.0;
      const strokeEl = paintPath(buildPolygonStroke(pts, strokeW), node.stroke);
      if (strokeEl) vectorChildren.push(strokeEl.absolute().inset_0());
    }

    // Waiting-on dashed amber arrows
    for (const edge of waitingHexEdges) {
      const a = posById.get(edge.from);
      const b = posById.get(edge.to);
      if (!a || !b) continue;
      const dx = b.cx - a.cx;
      const dy = b.cy - a.cy;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const { line, head } = buildArrowPaths(
        a.cx + ux * (R * 0.76),
        a.cy + uy * (R * 0.76),
        b.cx - ux * (R * 0.82),
        b.cy - uy * (R * 0.82),
        1.9,
        true,
        7.5
      );
      const lineEl = paintPath(line, c.amber);
      const headEl = paintPath(head, c.amber);
      if (lineEl) vectorChildren.push(lineEl.absolute().inset_0());
      if (headEl) vectorChildren.push(headEl.absolute().inset_0());
    }

    // Message-just-sent solid blue arrows
    for (const edge of justSentHexEdges) {
      const a = posById.get(edge.from);
      const b = posById.get(edge.to);
      if (!a || !b) continue;
      const dx = b.cx - a.cx;
      const dy = b.cy - a.cy;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const { line, head } = buildArrowPaths(
        a.cx + ux * (R * 0.76),
        a.cy + uy * (R * 0.76),
        b.cx - ux * (R * 0.82),
        b.cy - uy * (R * 0.82),
        2.3,
        false,
        8.5
      );
      const lineEl = paintPath(line, c.blue);
      const headEl = paintPath(head, c.blue);
      if (lineEl) vectorChildren.push(lineEl.absolute().inset_0());
      if (headEl) vectorChildren.push(headEl.absolute().inset_0());
    }

    // Interactive Hex Overlay Content (Queen Bee & Worker Clusters)
    const compactHex = R < 78;
    const overlayChildren = hexNodes.map(node => {
      const boxW = Math.round(R * 1.48);
      const boxH = Math.round(hexH * 0.86);
      const left = Math.round(node.cx - boxW / 2);
      const top = Math.round(node.cy - boxH / 2);

      if (node.isCoordinator) {
        const queenSize = compactHex ? 34 : 50;
        return v_flex()
          .id("hive-hex-coordinator")
          .absolute()
          .left(left)
          .top(top)
          .w(boxW)
          .h(boxH)
          .items_center()
          .justify_center()
          .gap(compactHex ? 3 : 6)
          .cursor_pointer()
          .on_click((_e, cx) => {
            this.selectedHexId = this.selectedHexId === "coordinator" ? "" : "coordinator";
            cx.notify();
          })
          .child(beeSprite("mods/office-swarm/bee-queen.svg", queenSize))
          .child(
            div()
              .text_size(compactHex ? 11.5 : 13.5)
              .font_semibold()
              .text_color(c.fg)
              .child("Coordinator")
          )
          .child(
            div()
              .text_size(compactHex ? 10 : 12)
              .text_color(c.muted)
              .child(`${doneTotal} of ${taskTotal} done`)
          );
      }

      const th = node.thread;
      const thMembers = (th.members || []).map(mn => memberMap.get(mn) || { name: mn, role: "worker" });
      const maxShown = compactHex ? 3 : 5;
      const shown = thMembers.slice(0, maxShown);
      const overflow = Math.max(0, thMembers.length - maxShown);
      const row1 = shown.slice(0, 3);
      const row2 = shown.slice(3, 5);
      const beeSz = shown.length === 1 ? (compactHex ? 24 : 32) : compactHex ? 18 : 24;

      const miniBee = m => {
        const isMutedBee = m.lifecycle === "killed" || (th.status === "done" && m.state !== "working");
        return v_flex()
          .items_center()
          .gap(2)
          .w(shown.length === 1 ? boxW - 14 : Math.floor((boxW - 14) / Math.min(3, Math.max(1, row1.length))))
          .child(beeSprite(memberBeePath(m, isMutedBee), beeSz))
          .child(
            div()
              .w_full()
              .truncate()
              .text_center()
              .text_size(compactHex ? 8.5 : 10)
              .text_color(c.dim)
              .child(truncateText(m.name, shown.length === 1 ? 14 : 9))
          );
      };

      return v_flex()
        .id(`hive-hex-${th.id}`)
        .absolute()
        .left(left)
        .top(top)
        .w(boxW)
        .h(boxH)
        .px(6)
        .py(compactHex ? 4 : 8)
        .items_center()
        .justify_between()
        .cursor_pointer()
        .on_click((_e, cx) => {
          this.selectedHexId = this.selectedHexId === th.id ? "" : th.id;
          cx.notify();
        })
        // Top: Thread Title + Fraction
        .child(
          v_flex()
            .w_full()
            .items_center()
            .gap(1)
            .child(
              div()
                .w_full()
                .text_center()
                .text_size(compactHex ? 10 : 12)
                .font_semibold()
                .line_height(1.2)
                .text_color(c.fg)
                .child(truncateText(th.title, compactHex ? 16 : 26))
            )
            .child(
              div()
                .text_size(compactHex ? 9.5 : 11.5)
                .text_color(c.muted)
                .child(`${th.done_count}/${th.total_count}`)
            )
        )
        // Center/Bottom: Pixel Worker Bees + Optional +N Overflow
        .child(
          v_flex()
            .w_full()
            .flex_1()
            .items_center()
            .justify_center()
            .gap(compactHex ? 2 : 5)
            .child(
              h_flex()
                .gap(compactHex ? 3 : 6)
                .items_center()
                .justify_center()
                .children(row1.map(miniBee))
            )
            .when(row2.length > 0 || overflow > 0, el =>
              el.child(
                h_flex()
                  .gap(compactHex ? 4 : 7)
                  .items_center()
                  .justify_center()
                  .children(row2.map(miniBee))
                  .when(overflow > 0, x =>
                    x.child(
                      div()
                        .pl(2)
                        .text_size(compactHex ? 10 : 12)
                        .font_medium()
                        .text_color(c.muted)
                        .child(`+${overflow}`)
                    )
                  )
              )
            )
        );
    });

    return div()
      .id("hive-canvas")
      .relative()
      .w(canvasW)
      .h(canvasH)
      .flex_none()
      .children(vectorChildren)
      .children(overlayChildren);
  }

  renderMentionsCanvas(c, members, snap, logicalW) {
    const { edges, curSeq, sentCount, recvCount, pendingMentionFrom } = snap;
    const memberMap = new Map(members.map(m => [m.name, m]));
    const canvasW = Math.max(320, Math.min(700, logicalW - 24));
    const canvasH = Math.max(300, Math.min(410, Math.round(canvasW * 0.62)));
    const cx0 = canvasW / 2;
    const cy0 = canvasH / 2;

    const coord = members.find(m => m.role === "coordinator");
    const others = members.filter(m => m.role !== "coordinator");
    const ringR = Math.max(85, Math.min(canvasW, canvasH) * 0.36);

    const pos = new Map();
    if (coord && others.length === 2) {
      // Clean equilateral triangle so no edge passes behind Coordinator!
      pos.set(coord.name, { x: cx0, y: cy0 - ringR * 0.72, member: coord });
      pos.set(others[0].name, { x: cx0 - ringR * 0.88, y: cy0 + ringR * 0.62, member: others[0] });
      pos.set(others[1].name, { x: cx0 + ringR * 0.88, y: cy0 + ringR * 0.62, member: others[1] });
    } else {
      if (coord) {
        pos.set(coord.name, { x: cx0, y: cy0, member: coord });
      }
      others.forEach((m, i) => {
        const angle = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, others.length);
        pos.set(m.name, {
          x: cx0 + ringR * Math.cos(angle),
          y: cy0 + ringR * Math.sin(angle),
          member: m,
        });
      });
    }

    const maxEdgeCount = Math.max(1, ...edges.map(e => e.count));
    const vectorChildren = [];

    for (const edge of edges) {
      const a = pos.get(edge.from);
      const b = pos.get(edge.to);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const fresh = edge.lastSeq === curSeq && curSeq > 0;
      const isWaiting = pendingMentionFrom.get(edge.to) === edge.from && !fresh;
      const strokeW = Math.min(3.5, 1.3 + (edge.count / maxEdgeCount) * 1.9);
      const color = fresh ? c.blue : isWaiting ? c.amber : edge.lastKind === "done" ? c.green : c.hexBorderIdle;
      const { line, head } = buildArrowPaths(
        a.x + ux * 24,
        a.y + uy * 24,
        b.x - ux * 26,
        b.y - uy * 26,
        strokeW,
        isWaiting,
        7.5,
        14
      );
      const lineEl = paintPath(line, color);
      const headEl = paintPath(head, color);
      if (lineEl) vectorChildren.push(lineEl.absolute().inset_0());
      if (headEl) vectorChildren.push(headEl.absolute().inset_0());
    }

    const nodeOverlays = [...pos.entries()].map(([name, info]) => {
      const m = info.member;
      const isCoord = m.role === "coordinator";
      const boxW = 92;
      const boxH = 52;
      return v_flex()
        .id(`node-${name}`)
        .absolute()
        .left(Math.round(info.x - boxW / 2))
        .top(Math.round(info.y - boxH / 2))
        .w(boxW)
        .h(boxH)
        .items_center()
        .justify_center()
        .gap(3)
        .cursor_pointer()
        .tooltip(`@${name} (${m.agent_label}) · sent ${sentCount.get(name) ?? 0} · recv ${recvCount.get(name) ?? 0}`)
        .on_click((_e, cx) => {
          this.memberFilter = name;
          this.tab = "board";
          cx.notify();
        })
        .child(beeSprite(memberAvatarPath(m), isCoord ? 34 : 28, 8))
        .child(
          div()
            .px(5)
            .rounded(4)
            .bg(BOARD + "dd")
            .text_size(10.5)
            .font_medium()
            .text_color(c.fg)
            .truncate()
            .max_w(boxW)
            .child(`@${name}`)
        );
    });

    return v_flex()
      .w_full()
      .px(16)
      .pb(12)
      .gap(10)
      .items_center()
      .child(
        div()
          .id("mentions-canvas")
          .relative()
          .w(canvasW)
          .h(canvasH)
          .flex_none()
          .children(vectorChildren)
          .children(nodeOverlays)
      )
      // Ranked Edge Breakdown Cards
      .child(
        v_flex()
          .w_full()
          .gap(6)
          .children(
            edges.map(edge => {
              const fromMeta = memberMap.get(edge.from);
              const toMeta = memberMap.get(edge.to);
              const fresh = edge.lastSeq === curSeq && curSeq > 0;
              return h_flex()
                .id(`edge-${edge.from}-${edge.to}`)
                .px(11)
                .py(7)
                .gap(8)
                .rounded(8)
                .border(1)
                .border_color(fresh ? c.blue : c.border)
                .bg(c.card)
                .items_center()
                .cursor_pointer()
                .hover(s => s.bg(c.cardHover))
                .on_click((_e, cx) => {
                  this.memberFilter = edge.to;
                  this.tab = "board";
                  cx.notify();
                })
                .child(beeSprite(memberAvatarPath(fromMeta), 18, 4))
                .child(div().text_size(12).font_medium().text_color(c.fg).child(`@${edge.from}`))
                .child(div().text_size(11).text_color(fresh ? c.blue : c.dim).child("→"))
                .child(beeSprite(memberAvatarPath(toMeta), 18, 4))
                .child(div().text_size(12).font_medium().text_color(c.fg).child(`@${edge.to}`))
                .child(div().flex_1())
                .child(div().text_size(11.5).text_color(fresh ? c.blue : c.muted).child(`${edge.count}× · #${edge.lastSeq}`));
            })
          )
      );
  }

  renderGraphSelectionBar(c, members, snap) {
    const { latestPost, threads } = snap;
    const selectedThread = threads.find(t => t.id === this.selectedHexId);
    const memberMap = new Map(members.map(m => [m.name, m]));

    if (selectedThread) {
      const firstMember = (selectedThread.members || []).map(n => memberMap.get(n)).find(Boolean);
      return h_flex()
        .px(16)
        .py(8)
        .gap(10)
        .flex_none()
        .items_center()
        .bg(c.card)
        .border_t(1)
        .border_color(c.borderSubtle)
        .child(div().size(7).rounded(4).bg(selectedThread.status === "done" ? c.green : c.blue))
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .child(div().truncate().text_size(12.5).font_semibold().text_color(c.fg).child(`${selectedThread.title} (${selectedThread.done_count}/${selectedThread.total_count})`))
            .child(div().truncate().text_size(11.5).text_color(c.muted).child((selectedThread.members || []).map(n => `@${n}`).join(", ") || selectedThread.description))
        )
        .when(Boolean(firstMember), el =>
          el.child(this.ghostBtn(c, "hex-bar-board", officeIcon("board", c.body), `Show posts for @${firstMember.name}`,
            (_e, cx) => {
              this.memberFilter = firstMember.name;
              this.tab = "board";
              cx.notify();
            })))
        .child(this.ghostBtn(c, "hex-bar-close", officeIcon("close", c.muted), "Clear selection",
          (_e, cx) => { this.selectedHexId = ""; cx.notify(); }));
    }

    if (this.selectedHexId === "coordinator") {
      const coord = members.find(m => m.role === "coordinator");
      return h_flex()
        .px(16)
        .py(8)
        .gap(10)
        .flex_none()
        .items_center()
        .bg(c.card)
        .border_t(1)
        .border_color(c.borderSubtle)
        .child(image("mods/office-swarm/avatar-queen.svg").w(24).h(24).rounded(6).flex_none())
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .child(div().min_w(0).truncate().text_size(12.5).font_semibold().text_color(c.fg).child(`Coordinator (${coord?.agent_label || "Human"})`))
            .child(div().truncate().text_size(11.5).text_color(c.muted).child(coord?.last_summary || this.detail?.swarm?.goal || ""))
        )
        .when(Boolean(coord?.terminal_address), el =>
          el.child(this.ghostBtn(c, "hex-coord-peek", officeIcon("peek", c.body), "Preview coordinator terminal",
            () => openDeskWindow(coord.terminal_address))))
        .child(this.ghostBtn(c, "hex-bar-close", officeIcon("close", c.muted), "Clear selection",
          (_e, cx) => { this.selectedHexId = ""; cx.notify(); }));
    }

    if (latestPost) {
      return h_flex()
        .px(16)
        .py(8)
        .gap(8)
        .flex_none()
        .items_center()
        .bg(c.card)
        .border_t(1)
        .border_color(c.borderSubtle)
        .child(div().text_size(11.5).font_semibold().text_color(c.blue).child(`#${latestPost.seq}`))
        .child(div().text_size(12).font_semibold().text_color(c.fg).child(`@${latestPost.sender}`))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(c.muted).child(latestPost.body.replace(/\s+/g, " ")));
    }
    return div();
  }

  // ---------------------------------------------------------------------------
  // Drawers: Worktree Docs (.office-swarm/), New Swarm, Add Member, Steer, Switch Engine, Diff
  // ---------------------------------------------------------------------------

  drawerTitle(c, id, icon, title, close = false) {
    return h_flex().flex_none().items_center().gap(7)
      .child(officeIcon(icon, c.blue, 15))
      .child(div().min_w(0).flex_1().truncate().tooltip(title).text_size(13.5).font_semibold().text_color(c.fg).child(title))
      .child(this.ghostBtn(c, id, officeIcon(close ? "close" : "left", c.body), close ? "Cancel" : "Back to swarm",
        (_e, cx) => { this.drawer = null; cx.notify(); }));
  }

  renderDocsDrawer(c) {
    const docs = this.detail?.docs || {};
    const handoffs = docs.handoffs || [];
    const tabs = [
      { id: "CONTEXT.md", label: "CONTEXT.md", body: docs.context_md || "(No CONTEXT.md yet)" },
      { id: "DECISIONS.md", label: "DECISIONS.md", body: docs.decisions_md || "(No DECISIONS.md yet)" },
      { id: "INDEX.md", label: "INDEX.md", body: docs.index_md || "(No INDEX.md yet)" },
      ...handoffs.map(h => ({
        id: h.filename,
        label: `@${h.member}`,
        body: h.content || "",
      })),
    ];
    const current = tabs.find(t => t.id === this.activeDocTab) || tabs[0];

    return v_flex()
      .id("drawer-docs").flex_1().min_h(0).m(10).rounded(R.room).overflow_hidden()
      .bg(c.card).border(1).border_color(c.border)
      .child(this.drawerTitle(c, "close-docs-drawer", "file", "Context & handoffs").px(10).pt(8))
      .child(
        h_flex()
          .id("docs-tab-strip")
          .h(42)
          .px(16)
          .gap(6)
          .flex_none()
          .items_center()
          .overflow_x_scrollbar()
          .border_b(1)
          .border_color(c.borderSubtle)
          .children(
            tabs.map(tb => {
              const on = tb.id === current.id;
              return div()
                .id(`doc-tab-${tb.id.replace(/[^a-z0-9]/gi, "-")}`)
                .px(9)
                .h(24)
                .rounded(6)
                .flex_none()
                .flex()
                .items_center()
                .cursor_pointer()
                .border(1)
                .border_color(on ? c.blue : c.border)
                .bg(on ? c.blueSoft : c.card)
                .text_size(11.5)
                .text_color(on ? c.fg : c.muted)
                .when(!!c.glass, el => c.glass.shine(el, `doc-${tb.id}`))
                .on_click((_e, cx) => { this.activeDocTab = tb.id; cx.notify(); })
                .child(tb.label);
            })
          )
      )
      .child(
        v_flex()
          .id("docs-body-scroll")
          .flex_1()
          .min_h(0)
          .p(16)
          .overflow_y_scrollbar()
          .child(
            div()
              .text_size(13)
              .line_height(1.55)
              .text_color(c.body)
              .child(
                TextView.markdown(`doc-md-${this.selectedSwarmId}-${current.id}`, current.body)
                  .raw_html(false)
                  .selectable(true)
                  .scrollable(false)
              )
          )
      )
      .when(current.id !== "INDEX.md", el =>
        el.child(
          h_flex()
            .px(14)
            .py(10)
            .gap(8)
            .flex_none()
            .bg(c.card)
            .border_t(1)
            .border_color(c.borderSubtle)
            .child(
              formField(c, this.docAppendInput).flex_1().min_w(0).text_size(12.5)
            )
            .child(
              div()
                .id("btn-append-doc")
                .px(12)
                .h(32)
                .rounded(7)
                .bg(c.solid)
                .text_color(c.solidFg)
                .text_size(12)
                .font_medium()
                .flex()
                .items_center()
                .cursor_pointer()
                .when(!!c.glass, el => c.glass.primary(el, "btn-append-doc"))
                .on_click((_e, cx) => this.submitDocAppend(cx))
                .gap(5).child(officeIcon("plus", c.solidFg, 13))
                .child(current.id === "DECISIONS.md" ? "Decision" : "Append")
            )
        )
      );
  }

  renderAgentGrid(c, role, selectedKey, onPick, prefix, issue = this.launchEngineError(role, selectedKey)) {
    return v_flex()
      .gap(4)
      .child(h_flex().gap(6).flex_wrap().children(
        this.engineChoices(role).map(ag => {
          const on = selectedKey === ag.key;
          return h_flex()
            .id(`${prefix}-${ag.key}`)
            .h(29)
            .px(9)
            .gap(6)
            .rounded(7)
            .items_center()
            .border(1)
            .border_color(on ? c.blue : c.border)
            .bg(on ? c.blueSoft : c.card)
            .when(!!c.glass && !!ag.installed, el => c.glass.shine(el, `${prefix}-${ag.key}`))
            .when(!ag.installed, el => el.opacity(0.55))
            .when(ag.installed, el => el.cursor_pointer().hover(s => s.bg(c.cardHover)).on_click((_e, cx) => onPick(ag.key, cx)))
            .when(Boolean(ag.icon), el => el.child(agentIcon(ag, 13, on ? c.fg : c.muted)))
            .child(div().text_size(12).text_color(on ? c.fg : c.muted).child(ag.label))
            .when(Boolean(this.knownAgents) && !ag.installed, el => el.child(div().text_size(10).text_color(c.dim).child("not found")));
        })
      ))
      .when(Boolean(issue), el => el.child(div().id(`${prefix}-availability`).text_size(11).text_color(c.dim).child(issue)));
  }

  renderNewSwarmDrawer(c) {
    const space = spaces().find(s => s.active);
    const spaceAgents = this.coordinatorBindings(space);
    const selected = this.formEngine("coordinator", this.coordAgent);
    const guarded = this.coordMode === "spawn" && this.rememberEngines, version = this.engineFormVersion;
    const canCreate = this.coordMode === "human"
      || (this.coordMode === "existing" && spaceAgents.some(a => a.address === this.coordAddress))
      || (this.coordMode === "spawn" && !this.formEngineError("coordinator", selected));
    const modeChip = (id, label) => {
      const on = this.coordMode === id;
      return div()
        .id(`coord-mode-${id}`)
        .px(10)
        .h(26)
        .rounded(7)
        .border(1)
        .border_color(c.glass ? (on ? c.glass.focus : c.glass.edge) : (on ? c.blue : c.border))
        .bg(c.glass ? (on ? c.glass.selected : c.glass.raised) : (on ? c.blueSoft : c.card))
        .text_size(12)
        .text_color(on ? c.fg : c.muted)
        .flex()
        .items_center()
        .cursor_pointer()
        .when(!!c.glass, el => c.glass.shine(el, `coord-mode-${id}`, 13).hover(s => s.bg(on ? "#ded4ff38" : c.cardHover)))
        .on_click((_e, cx) => { this.coordMode = id; cx.notify(); })
        .child(label);
    };

    return v_flex()
      .id("drawer-new-swarm").flex_1().min_h(0).m(10).p(12).gap(10).rounded(R.room)
      .bg(c.card).border(1).border_color(c.border).overflow_y_scrollbar()
      .child(this.drawerTitle(c, "cancel-new-swarm", "members", "New swarm"))
      .child(div().text_size(12).text_color(c.muted).child("Claude Code or Codex can lead. Claude Code or Pi can join the team. Antigravity uses its own swarm."))
      .child(
        formField(c, this.swarmTitleInput, { height: 34 })
      )
      .child(
        formField(c, this.swarmGoalInput, { multiline: true })
      )
      .child(sectionTitle(c, "terminal", "Coordinator").pt(6).border_t(1).border_color(c.borderSubtle))
      .child(
        h_flex()
          .gap(6)
          .flex_wrap()
          .when(spaceAgents.length > 0, el => el.child(modeChip("existing", "Use current agent")))
          .child(modeChip("spawn", "Start new"))
          .child(modeChip("human", "Manual"))
      )
      .when(this.coordMode === "existing" && spaceAgents.length > 0, el =>
        el.child(
          v_flex()
            .gap(5)
            .children(
              spaceAgents.map(a => {
                const on = this.coordAddress === a.address;
                return h_flex()
                  .id(`pick-existing-${a.address}`)
                  .h(30)
                  .px(10)
                  .gap(8)
                  .rounded(7)
                  .items_center()
                  .cursor_pointer()
                  .border(1)
                  .border_color(c.glass ? (on ? c.glass.focus : c.glass.edge) : (on ? c.blue : c.border))
                  .bg(c.glass ? (on ? c.glass.selected : c.glass.raised) : (on ? c.blueSoft : c.card))
                  .when(!!c.glass, el => c.glass.shine(el, `pick-existing-${a.address}`).hover(s => s.bg(on ? "#ded4ff38" : c.cardHover)))
                  .on_click((_e, cx) => { this.coordAddress = a.address; cx.notify(); })
                  .when(Boolean(a.program?.icon), x => x.child(agentIcon(a.program, 14, c.fg)))
                  .child(div().flex_1().truncate().text_size(12.5).text_color(c.fg).child(`${a.program?.name || a.app || "Agent"} · ${a.address}`))
                  .child(div().text_size(11).text_color(c.dim).child(a.status));
              })
            )
        )
      )
      .when(this.coordMode === "spawn", el =>
        el.child(this.renderFormEngineGrid(c, "coordinator", selected, "coord-ag"))
      )
      .when(this.coordMode === "existing" && !canCreate, el =>
        el.child(div().text_size(11).text_color(c.dim).child("Bind a live Claude Code or Codex terminal in the current space."))
      )
      .child(
        h_flex()
          .pt(6)
          .justify_end()
          .child(
            div()
              .id("btn-create-swarm")
              .px(16)
              .h(34)
              .rounded(8)
              .bg(c.solid)
              .text_color(c.solidFg)
              .text_size(12.5)
              .font_semibold()
              .flex()
              .items_center()
              .when(!!c.glass && canCreate, el => c.glass.primary(el, "btn-create-swarm"))
              .when(canCreate, el => el.cursor_pointer().on_click((_e, cx) => {
                if (version === this.engineFormVersion && (!guarded || (this.formEngineField("coordinator") && this.coordAgent === selected)))
                  this.submitCreateSwarm(cx);
              }))
              .when(!canCreate, el => el.opacity(0.55))
              .gap(5).child(officeIcon("plus", c.solidFg, 14)).child(this.busy ? "Creating…" : "Create Swarm")
          )
      );
  }

  renderAddMemberDrawer(c) {
    const role = this.newMemberRole, selected = this.formEngine(role, this.newMemberAgent);
    const guarded = this.rememberEngines && MEMORY_ROLES.includes(role), version = this.engineFormVersion;
    const swarmId = this.detail?.swarm?.swarm_id;
    const canAdd = !this.formEngineError(role, selected);
    const chip = (id, label, on, onClick) =>
      div()
        .id(id)
        .px(10)
        .h(26)
        .rounded(7)
        .border(1)
        .border_color(c.glass ? (on ? c.glass.focus : c.glass.edge) : (on ? c.blue : c.border))
        .bg(c.glass ? (on ? c.glass.selected : c.glass.raised) : (on ? c.blueSoft : c.card))
        .text_size(12)
        .text_color(on ? c.fg : c.muted)
        .flex()
        .items_center()
        .cursor_pointer()
        .when(!!c.glass, el => c.glass.shine(el, id, 13).hover(s => s.bg(on ? "#ded4ff38" : c.cardHover)))
        .on_click(onClick)
        .child(label);

    return v_flex()
      .id("drawer-add-member").flex_1().min_h(0).m(10).p(12).gap(10).rounded(R.room)
      .bg(c.card).border(1).border_color(c.border).overflow_y_scrollbar()
      .child(this.drawerTitle(c, "cancel-add-member", "plus", "Add member"))
      .child(sectionTitle(c, "members", "Role"))
      .child(
        h_flex()
          .gap(6)
          .flex_wrap()
          .child(chip("role-worker", "Worker", this.newMemberRole === "worker", (_e, cx) => {
            if (this.newMemberRole !== "worker" && this.rememberEngines) this.newMemberAgent = this.restoreFormEngine("worker");
            this.newMemberRole = "worker";
            this.newMemberWorkspace = "worktree";
            cx.notify();
          }))
          .child(chip("role-verifier", "Verifier", this.newMemberRole === "verifier", (_e, cx) => {
            if (this.newMemberRole !== "verifier" && this.rememberEngines) this.newMemberAgent = this.restoreFormEngine("verifier");
            this.newMemberRole = "verifier";
            if (!this.memberNameInput.value().trim()) this.memberNameInput.set_value("verifier");
            this.newMemberWorkspace = "inherit";
            cx.notify();
          }))
          .child(chip("role-monitor", "Monitor", this.newMemberRole === "monitor", (_e, cx) => {
            if (this.newMemberRole !== "monitor" && this.rememberEngines) this.newMemberAgent = this.restoreFormEngine("monitor");
            this.newMemberRole = "monitor";
            if (!this.memberNameInput.value().trim()) this.memberNameInput.set_value("monitor");
            this.newMemberWorkspace = "inherit";
            cx.notify();
          }))
      )
      .child(sectionTitle(c, "terminal", "Engine").pt(8).border_t(1).border_color(c.borderSubtle))
      .child(
        this.renderFormEngineGrid(c, this.newMemberRole, selected, "mem-ag")
      )
      .child(
        (this.logicalWidth < 410 ? v_flex() : h_flex())
          .gap(8)
          .child(
            formField(c, this.memberNameInput).when(this.logicalWidth >= 410, el => el.flex_1().min_w(0))
          )
          .child(
            h_flex()
              .gap(4)
              .items_center()
              .children([1, 2, 3, 4].map(n =>
                chip(`cnt-${n}`, `${n}×`, this.newMemberCount === n, (_e, cx) => {
                  this.newMemberCount = n; cx.notify();
                })
              ))
          )
      )
      .child(sectionTitle(c, "branch", "Workspace & thread").pt(8).border_t(1).border_color(c.borderSubtle))
      .child(
        h_flex()
          .gap(6)
          .flex_wrap()
          .child(chip("ws-worktree", "Isolated worktree", this.newMemberWorkspace === "worktree", (_e, cx) => {
            this.newMemberWorkspace = "worktree"; cx.notify();
          }))
          .child(chip("ws-inherit", "Shared repo", this.newMemberWorkspace === "inherit", (_e, cx) => {
            this.newMemberWorkspace = "inherit"; cx.notify();
          }))
      )
      .child(formField(c, this.memberThreadInput))
      .child(formField(c, this.memberModelInput))
      .child(formField(c, this.memberBriefInput, { multiline: true }))
      .child(
        h_flex()
          .pt(4)
          .justify_end()
          .child(
            div()
              .id("btn-spawn-member")
              .px(16)
              .h(34)
              .rounded(8)
              .bg(c.solid)
              .text_color(c.solidFg)
              .text_size(12.5)
              .font_semibold()
              .flex()
              .items_center()
              .when(!!c.glass && canAdd, el => c.glass.primary(el, "btn-spawn-member"))
              .when(canAdd, el => el.cursor_pointer().on_click((_e, cx) => {
                if (version === this.engineFormVersion && this.detail?.swarm?.swarm_id === swarmId &&
                    (!guarded || (this.formEngineField(role) && this.newMemberAgent === selected)))
                  this.submitAddMember(cx);
              }))
              .when(!canAdd, el => el.opacity(0.55))
              .gap(5).child(officeIcon("send", c.solidFg, 14)).child(this.busy ? "Spawning…" : "Spawn & Post Brief")
          )
      );
  }

  renderDiffDrawer(c) {
    const d = this.diffSnapshot;
    const md = d
      ? `### @${d.name} Workspace Changes\n- **Directory**: \`${d.cwd}\`${d.branch ? `\n- **Branch**: \`${d.branch}\`` : ""}\n\n\`\`\`text\n${d.status || "(working tree clean)"}\n\`\`\`\n\n\`\`\`diff\n${d.diff || "(no uncommitted diff)"}\n\`\`\``
      : "No diff available.";
    return v_flex()
      .id("drawer-diff").flex_1().min_h(0).m(10).p(12).gap(10).rounded(R.room)
      .bg(c.card).border(1).border_color(c.border).overflow_y_scrollbar()
      .child(this.drawerTitle(c, "close-diff-drawer", "diff", d ? `Git diff · @${d.name}` : "Git diff"))
      .child(
        div()
          .text_size(12.8)
          .text_color(c.body)
          .child(TextView.markdown("swarm-diff-view", md).raw_html(false).selectable(true).scrollable(false))
      );
  }

  renderSteerDrawer(c) {
    return v_flex()
      .id("drawer-steer").mx(10).mt(8).p(10).gap(8).rounded(R.room).flex_none()
      .bg(c.card).border(1).border_color(c.border)
      .child(this.drawerTitle(c, "close-steer", "send", `Off-board DM · @${this.steerTarget}`, true))
      .child(
        h_flex()
          .gap(8)
          .child(
            formField(c, this.steerInput, { border: c.blue }).flex_1().min_w(0)
          )
          .child(
            div()
              .id("btn-send-steer")
              .px(13)
              .h(32)
              .rounded(7)
              .bg(c.solid)
              .text_color(c.solidFg)
              .text_size(12)
              .font_medium()
              .flex()
              .items_center()
              .cursor_pointer()
              .when(!!c.glass, el => c.glass.primary(el, "btn-send-steer"))
              .on_click((_e, cx) => this.submitSteer(cx))
              .gap(5).child(officeIcon("send", c.solidFg, 14)).child("Send")
          )
      );
  }

  renderSwitchDrawer(c) {
    const member = this.detail?.members?.find(m => m.name === this.switchTarget);
    const selected = this.selectedEngine(member?.role, this.switchAgent);
    const canSwitch = Boolean(member && member.agent_key !== "human" && member.lifecycle !== "killed" && !this.launchEngineError(member.role, selected));
    return v_flex()
      .id("drawer-switch").mx(10).mt(8).p(10).gap(8).rounded(R.room).flex_none()
      .bg(c.card).border(1).border_color(c.border)
      .child(this.drawerTitle(c, "close-switch", "settings", `Switch engine · @${this.switchTarget}`, true))
      .child(div().text_size(11.5).text_color(c.muted).child("Saves a handoff with the Git diff, then starts the replacement in the same worktree."))
      .child(
        this.renderAgentGrid(c, member?.role, selected, (key, cx) => {
          this.switchAgent = key;
          cx.notify();
        }, "sw-ag")
      )
      .child(
        h_flex()
          .gap(8)
          .child(
            formField(c, this.switchModelInput).flex_1().min_w(0)
          )
          .child(
            div()
              .id("btn-confirm-switch")
              .px(14)
              .h(32)
              .rounded(7)
              .bg(c.solid)
              .text_color(c.solidFg)
              .text_size(12)
              .font_semibold()
              .flex()
              .items_center()
              .when(!!c.glass && canSwitch, el => c.glass.primary(el, "btn-confirm-switch"))
              .when(canSwitch, el => el.cursor_pointer().on_click((_e, cx) => this.submitSwitchEngine(cx)))
              .when(!canSwitch, el => el.opacity(0.55))
              .gap(5).child(officeIcon("settings", c.solidFg, 14)).child(this.busy ? "Switching…" : "Switch Now")
          )
      );
  }

  renderEmptyState(c) {
    return v_flex()
      .flex_1()
      .min_h(0)
      .p(24)
      .gap(12)
      .items_center()
      .justify_center()
      .m(10).rounded(R.room).border(1).border_color(c.border).bg(c.card)
      .child(image("mods/office-swarm/avatar-queen.svg").w(60).h(60).rounded(14))
      .child(div().text_center().font_semibold().text_size(15).text_color(c.fg).child("No active swarm in this space"))
      .child(
        div()
          .max_w(340)
          .text_center()
          .text_size(12.5)
          .line_height(1.5)
          .text_color(c.muted)
          .child("Choose Claude Code or Codex to lead, then add Claude Code or Pi workers.")
      )
      .child(
        div()
          .id("empty-create-swarm")
          .px(18)
          .h(35)
          .rounded(8)
          .bg(c.solid)
          .text_color(c.solidFg)
          .text_size(13)
          .font_semibold()
          .flex()
          .items_center()
          .cursor_pointer()
          .when(!!c.glass, el => c.glass.primary(el, "empty-create-swarm"))
          .on_click((_e, cx) => this.openNewSwarmDrawer(cx))
          .gap(5).child(officeIcon("plus", c.solidFg, 15)).child("New Swarm")
      )
      .child(
        div()
          .max_w(340)
          .text_center()
          .text_size(11.5)
          .text_color(c.dim)
          .child("Or invoke /office-swarm inside any agent terminal.")
      );
  }

  render() {
    const t = theme();
    const embedded = props()?.aurora === true;
    const glass = embedded || Boolean(this.overlayId) ? panelGlass(this) : null;
    const c = buildPalette(t, embedded, glass);
    // Herdr reports physical window pixels; breakpoints and card sizes are points.
    this.logicalWidth = this.width / (Number(settings()?.zoom) || 1);
    const members = this.enrichedMembers();
    const posts = this.filteredPosts();
    const hasSwarm = Boolean(this.detail?.swarm);
    const blockedBanner = this.renderBlockedBanner(c, hasSwarm ? members : []);
    const fullDrawer = ["new-swarm", "add-member", "diff", "docs"].includes(this.drawer);

    return v_flex()
      .id("swarm-root")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.handleKey(e, cx))
      .on_size_change((sz, cx) => {
        if (sz && Math.abs((sz.width || 0) - this.width) > 10) {
          this.width = sz.width;
          cx.notify();
        }
      })
      .size_full()
      .min_h(0)
      .relative()
      .overflow_hidden()
      .bg(embedded ? c.bg : c.glass ? c.glass.popup : CARPET)
      .when(!embedded && Boolean(this.overlayId) && Boolean(c.glass), el => el.rounded(16).border(1).border_color(c.glass.rim).child(c.glass.topRim(16)))
      .text_color(c.body)
      .text_size(13)
      .child(this.renderHeader(c, members))
      .when(hasSwarm, el => el.child(this.renderTabStrip(c, members)))
      .when(Boolean(this.error), el =>
        el.child(
          h_flex()
            .px(16)
            .py(7)
            .bg(c.amberSoft)
            .border_b(1)
            .border_color(c.danger + "55")
            .text_size(12)
            .text_color(c.danger)
            .child(div().flex_1().min_w(0).child(this.error))
            .child(this.ghostBtn(c, "dismiss-err", officeIcon("close", c.body), "Dismiss error",
              (_e, cx) => { this.error = ""; cx.notify(); }))
        )
      )
      .when(Boolean(this.notice) && !this.error, el =>
        el.child(
          h_flex()
            .px(16)
            .py(6)
            .bg(c.blueSoft)
            .border_b(1)
            .border_color(c.borderSubtle)
            .text_size(12)
            .text_color(c.fg)
            .child(div().flex_1().truncate().child(this.notice))
            .child(this.ghostBtn(c, "dismiss-notice", officeIcon("close", c.body), "Dismiss notice",
              (_e, cx) => { this.notice = ""; cx.notify(); }))
        )
      )
      .when(Boolean(blockedBanner), el => el.child(blockedBanner))
      .when(this.drawer === "steer", el => el.child(this.renderSteerDrawer(c)))
      .when(this.drawer === "switch", el => el.child(this.renderSwitchDrawer(c)))
      .when(this.drawer === "diff", el => el.child(this.renderDiffDrawer(c)))
      .when(this.drawer === "docs" && hasSwarm, el => el.child(this.renderDocsDrawer(c)))
      .when(this.drawer === "new-swarm", el => el.child(this.renderNewSwarmDrawer(c)))
      .when(this.drawer === "add-member" && hasSwarm, el => el.child(this.renderAddMemberDrawer(c)))
      .when(!fullDrawer && !hasSwarm, el => el.child(this.renderEmptyState(c)))
      .when(!fullDrawer && hasSwarm && this.tab === "overview", el => el.child(this.renderOverviewPane(c, members)))
      .when(!fullDrawer && hasSwarm && this.tab === "board", el => el.child(this.renderBoardPane(c, members, posts)))
      .when(!fullDrawer && hasSwarm && this.tab === "members", el => el.child(this.renderMembersPane(c, members)))
      .when(!fullDrawer && hasSwarm && this.tab === "graph", el => el.child(this.renderGraphPane(c, members)));
  }
}
