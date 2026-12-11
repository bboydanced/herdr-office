// Office MOD pure functions: no herdr / gpui-kit imports, loadable by node for
// tests. Who sits where, roles, labels and picture paths; drawing lives in
// main.js. tabDesks, deskJobs and the role helpers are copied verbatim into
// mods/office-tabs/lib.js, so the faces on a tab match the desks here.
// Labels, the plan and the staff come from plan.js, hiring from hiring.js;
// both re-exported here.
import { firstLine, labelOf, parsePlan, pieceKey, planNotes, screenLines, staffOf } from "./plan.js";
import { HIRE_FLAGS, HIRE_RULES, ROLES, bossBrief, hireCommand, hireTemplate, underHc, word } from "./hiring.js";
export { firstLine, labelOf, parsePlan, pieceKey, planNotes, screenLines, staffOf };
export { HIRE_FLAGS, HIRE_RULES, ROLES, bossBrief, hireCommand, hireTemplate, underHc };

// The eight office roles. Order is the fallback rotation for unlisted tabs.
export const JOBS = [
  "analyst",
  "designer",
  "developer",
  "intern",
  "manager",
  "support",
  "tester",
  "writer",
];

const JOB_SET = new Set(JOBS);
const PORTRAITS_DIR = "mods/office-agents/art";

// Tab name to role: exact match only, case-insensitive, whitespace-trimmed.
// Only own keys are scanned, so constructor/__proto__ cannot match by accident.
export function jobFor(name, jobs) {
  if (typeof name !== "string") return null;
  const wanted = name.trim().toLowerCase();
  if (wanted === "") return null;
  if (jobs === null || typeof jobs !== "object" || Array.isArray(jobs)) return null;
  for (const key of Object.keys(jobs)) {
    if (key.trim().toLowerCase() !== wanted) continue;
    const job = jobs[key];
    return typeof job === "string" && JOB_SET.has(job.trim()) ? job.trim() : null;
  }
  return null;
}

// Every tab name in screen order, then any that only exist as agents, so a new
// tab lands at the end and existing tabs keep their face.
export function tabNames(spaces, agents) {
  return [
    ...(spaces ?? []).flatMap((s) => (s.tabs ?? []).map((t) => t.name)),
    ...(agents ?? []).map((a) => a.tab_name),
  ];
}

const nameKey = (name) => name.trim().toLowerCase();

// Assign roles: jobs.json wins, the rest rotate from a hash of the name and skip
// roles already taken; only past eight names does anything repeat.
export function assignJobs(names, jobs) {
  const list = [...new Set((names ?? []).filter((n) => typeof n === "string" && n.trim() !== "").map(nameKey))];
  const out = new Map();
  const used = new Set();
  for (const key of list) {
    const job = jobFor(key, jobs);
    if (job) { out.set(key, job); used.add(job); }
  }
  for (const key of list) {
    if (out.has(key)) continue;
    if (used.size >= JOBS.length) used.clear();
    const start = [...key].reduce((n, c) => n + c.codePointAt(0), 0);
    const job = Array.from({ length: JOBS.length }, (_, i) => JOBS[(start + i) % JOBS.length]).find((j) => !used.has(j));
    out.set(key, job);
    used.add(job);
  }
  return out;
}

export function jobIn(name, assigned) {
  return typeof name === "string" ? assigned.get(nameKey(name)) ?? null : null;
}

// image() only reads paths relative to the Herdr home; only the known roles can
// be composed, so no traversal path is ever built.
export function portraitPath(job) {
  return typeof job === "string" && JOB_SET.has(job) ? `${PORTRAITS_DIR}/${job}.png` : null;
}

// Every tab's desks: a desk per terminal pane in the tab's pane order (an agent,
// or nobody), then one per agent with no pane of its own (a sub-agent). Mod
// panes get none, so a tab holding only views has no cubicle.
export function tabDesks(spaces, panes, agents) {
  const paneIds = new Set((panes ?? []).map((p) => p.pane));
  const byPane = new Map();
  const extra = new Map();
  for (const a of agents ?? []) {
    if (a.pane && paneIds.has(a.pane)) byPane.set(a.pane, a);
    else extra.set(a.tab, [...(extra.get(a.tab) ?? []), a]);
  }
  const out = new Map();
  for (const p of panes ?? []) {
    // A mod's pane (git-changes' diff, a commit view) is a view, not a desk.
    if (p.mod || p.terminal === null) continue;
    out.set(p.tab, [...(out.get(p.tab) ?? []), { pane: p, agent: byPane.get(p.pane) ?? null }]);
  }
  for (const [tab, list] of extra) out.set(tab, [...(out.get(tab) ?? []), ...list.map((agent) => ({ pane: null, agent }))]);
  return out;
}

// Every agent's role, by address. A tab's first agent keeps the tab's role (the
// role jobs.json gives its name); the others get roles of their own, so a tab's
// agents don't share a face while roles last.
export function deskJobs(spaces, panes, agents, jobs) {
  const desks = tabDesks(spaces, panes, agents);
  const seated = [];
  for (const s of spaces ?? []) {
    for (const tab of s.tabs ?? []) {
      (desks.get(tab.id) ?? []).filter((d) => d.agent)
        .forEach((d, i) => seated.push({ tab: tab.name, address: d.agent.address, first: i === 0 }));
    }
  }
  const own = (s) => `#${s.address}`;
  const assigned = assignJobs([...tabNames(spaces, agents), ...seated.filter((s) => !s.first).map(own)], jobs);
  return new Map(seated.map((s) => [s.address, jobIn(s.first ? s.tab : own(s), assigned)]));
}

// A cubicle's columns: up to three desks in a row, four as two by two.
export function deskColumns(n) {
  return n <= 3 ? Math.max(1, n) : n === 4 ? 2 : 3;
}

// The office plan: a rug per space in the Spaces list's order, a cubicle per tab,
// its desks from tabDesks. Put-away tabs stay out unless someone in them needs
// you; empty cubicles and rugs go.
export function officePlan(spaces, panes, agents) {
  const desks = tabDesks(spaces, panes, agents);
  return (spaces ?? [])
    .map((space) => ({
      space,
      tabs: (space.tabs ?? [])
        .filter((tab) => !tab.settled || tab.status === "blocked")
        .map((tab) => ({ tab, desks: desks.get(tab.id) ?? [] }))
        .filter((c) => c.desks.length > 0),
    }))
    .filter((row) => row.tabs.length > 0);
}

const FILTERS = new Set(["working", "blocked", "done"]);

// The plan narrowed to desks whose agent is in `status` (working, blocked or
// done); anything else keeps it whole. Cubicles and rugs left empty go.
export function filterPlan(plan, status) {
  if (!FILTERS.has(status)) return plan ?? [];
  return (plan ?? [])
    .map((row) => ({
      ...row,
      tabs: row.tabs
        .map((c) => ({ ...c, desks: c.desks.filter((d) => d.agent?.status === status) }))
        .filter((c) => c.desks.length > 0),
    }))
    .filter((row) => row.tabs.length > 0);
}

// How many agents are in each status.
export function tally(agents) {
  const out = { working: 0, blocked: 0, done: 0, idle: 0 };
  for (const a of agents ?? []) out[a.status in out ? a.status : "idle"]++;
  return out;
}

// How many desks of `slot` points fit side by side in `width`, `gap` apart.
export function fitAcross(width, slot, gap) {
  if (!(width > 0) || !(slot > 0)) return 1;
  return Math.max(1, Math.min(6, Math.floor((width + gap) / (slot + gap))));
}

// How long ago `since` (ms since the epoch; seconds are taken too) was, short:
// "now", "4m", "2h 5m", "3d". Nothing for nothing.
export function ago(since, now) {
  if (typeof since !== "number" || !Number.isFinite(since) || since <= 0 || typeof now !== "number") return "";
  const at = since < 1e12 ? since * 1000 : since;
  const m = Math.floor(Math.max(0, now - at) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

// The second line under a wide desk: the agent's status and for how long (the
// tab's: working since, else last changed). null for a desk with nobody.
export function deskState(agent, tab, now) {
  if (!agent) return null;
  if (agent.standIn) return { status: "idle", text: "Running" };
  const status = agent.status in STATUS ? agent.status : "idle";
  const when = ago(status === "working" ? tab?.working_since : tab?.changed_at, now);
  return { status, text: when ? `${STATUS[status]} · ${when}` : STATUS[status] };
}

export const DEFAULT_REPLIES = ["continue", "run the tests", "commit it", "explain what you changed"];

// replies.json: the quick replies under the message box, a list of strings
// (at most eight, each at most 80 characters); anything else keeps the defaults.
export function parseReplies(text) {
  let list;
  try { list = JSON.parse(text); } catch { return DEFAULT_REPLIES; }
  if (!Array.isArray(list)) return DEFAULT_REPLIES;
  const out = list.filter((r) => typeof r === "string").map((r) => r.replace(/\s+/g, " ").trim()).filter((r) => r && r.length <= 80);
  return out.length ? out.slice(0, 8) : DEFAULT_REPLIES;
}

// Split directions as layout documents write them: side by side, or stacked.
const ACROSS = new Set(["row", "right", "left", "horizontal", "h", "x"]);
const STACKED = new Set(["column", "col", "down", "up", "vertical", "v", "y"]);

// Which of `want` a value names anywhere inside it.
function named(value, want, out = new Set()) {
  if (typeof value === "string") {
    if (want.has(value)) out.add(value);
  } else if (Array.isArray(value)) {
    for (const v of value) named(v, want, out);
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value)) named(v, want, out);
  }
  return out;
}

// The objects right under a node, arrays flattened, in order.
function kids(node) {
  const out = [];
  for (const v of Object.values(node)) {
    for (const x of Array.isArray(v) ? v : [v]) if (x && typeof x === "object" && !Array.isArray(x)) out.push(x);
  }
  return out;
}

function direction(node) {
  for (const v of Object.values(node)) {
    const word = typeof v === "string" ? v.toLowerCase() : "";
    if (ACROSS.has(word)) return "across";
    if (STACKED.has(word)) return "stacked";
  }
  return null;
}

// A tab's pane tree, read from Herdr's layout document without relying on its
// exact shape: the smallest object naming every one of the tab's panes, then
// down through splits (child objects sharing the panes out between them, with
// a direction word) to single panes. { pane } or { dir: "across" | "stacked",
// children }; null when the document doesn't say, and desks keep pane order.
export function splitTree(doc, paneIds) {
  const want = new Set((paneIds ?? []).filter((p) => typeof p === "string" && p !== ""));
  if (want.size === 0 || !doc || typeof doc !== "object") return null;
  if (named(doc, want).size < want.size) return null;
  let node = doc;
  for (let next; (next = kids(node).find((k) => named(k, want).size === want.size)); ) node = next;
  const build = (n, ids) => {
    if (ids.size === 1) return { pane: [...ids][0] };
    const parts = kids(n).map((k) => [k, named(k, ids)]).filter(([, found]) => found.size > 0);
    if (parts.length === 1 && parts[0][1].size === ids.size) return build(parts[0][0], ids);
    const dir = direction(n);
    if (!dir || parts.length < 2 || parts.reduce((sum, [, found]) => sum + found.size, 0) !== ids.size) return null;
    const children = parts.map(([k, found]) => build(k, found));
    return children.every(Boolean) ? { dir, children } : null;
  };
  return build(node, want);
}

// How many desks wide a pane tree is.
export function treeWidth(tree) {
  if (!tree) return 0;
  if (tree.pane) return 1;
  const widths = tree.children.map(treeWidth);
  return tree.dir === "across" ? widths.reduce((a, b) => a + b, 0) : Math.max(...widths);
}

// A pane id as its own machine's document writes it: without the "machine/".
export function localId(id, machine) {
  return machine && typeof id === "string" && id.startsWith(`${machine}/`) ? id.slice(machine.length + 1) : id;
}

const clean = (v) => typeof v === "string"
  ? v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, "").replace(/^[^\p{L}\p{N}]+/u, "").replace(/\s+/g, " ").trim().slice(0, 60)
  : "";
// A shell's own title: "user@host:~/some/folder".
const PROMPT = /^[^\s@]+@[^\s:]+:/;

// The line under a desk. An agent: its terminal's title without the spinner or
// status marks in front, else its program. A shell: "Terminal". Anything else:
// its program's name.
export function deskLabel({ agent, pane } = {}) {
  if (agent) {
    const title = clean(agent.title);
    return (title && !PROMPT.test(title) ? title : clean(agent.program?.name)) || "Agent";
  }
  if (!pane) return "";
  if (pane.mod) return clean(pane.title) || clean(pane.mod) || "Panel";
  if (!pane.program || pane.program.shell) return "Terminal";
  return clean(pane.program.name) || "Terminal";
}

// The last two folders of a path, enough to tell terminals apart.
export function shortPath(path) {
  if (typeof path !== "string" || path === "") return "";
  const parts = path.replace(/\/+$/, "").split("/").filter(Boolean);
  return parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : path;
}

const STATUS = { working: "Working", blocked: "Needs you", done: "Done", idle: "Idle" };

// Hover text for a desk: who, doing what, where. The who is its name: a role
// is the face it wears, not who it is.
export function deskTip({ agent, pane, space, tab }) {
  const where = `${space?.name ?? ""} › ${tab?.name ?? ""}`;
  if (!agent) return [deskLabel({ pane }) || "Terminal", shortPath(pane?.cwd) || "No agent here", where].join("\n");
  const who = deskLabel({ agent }) || "Agent";
  const said = agent.standIn ? "Running, no status from it" : STATUS[agent.status] ?? agent.status;
  return [`${who} · ${said}`, agent.program?.name, where]
    .filter(Boolean).join("\n");
}

const HEX = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;

// A theme colour with a two-digit alpha; anything that isn't #rrggbb(aa) stays as is.
export function withAlpha(color, alpha) {
  return typeof color === "string" && HEX.test(color) ? `${color.slice(0, 7)}${alpha}` : color;
}

// Two #rrggbb colours mixed, `t` of the way from `a` to `b`; a non-hex `a` stays.
export function mixHex(a, b, t) {
  if (typeof a !== "string" || !HEX.test(a) || typeof b !== "string" || !HEX.test(b)) return a;
  const ch = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, "0")).join("")}`;
}

// The office's backings, from the theme so a lighter theme lifts them too:
// shade goes (with an alpha) behind text over the art, panel and button are
// solid boxes, edge their dark rim, alert the "Needs you" card.
export function backings(t) {
  const base = t?.canvas ?? t?.background ?? "#101820";
  const panel = t?.chrome ?? base;
  return {
    shade: mixHex(base, "#000000", 0.4),
    panel,
    button: t?.surface ?? panel,
    edge: mixHex(base, "#000000", 0.3),
    alert: mixHex(panel, t?.blocked ?? "#e5675c", 0.14),
  };
}

// A space's colour: the one the Spaces list gave it (`space.colors`, a theme key
// such as "ansi6"), else muted like its folder there (home gets none).
export function spaceColor(theme, colors, id) {
  const key = colors && typeof colors === "object" ? colors[id] : null;
  return (typeof key === "string" && typeof theme?.[key] === "string" && theme[key]) || theme?.muted || theme?.accent;
}

// ---- the boss ---------------------------------------------------------------

// Where a boss is in its flow (plan → hire → review → report). The step it
// says it is on (its office.stage label, `said`) wins while it or its hires
// are at it; without one, it is read from their statuses: no hire yet while it
// works is planning; hires at work (or waiting) is hiring; hires finished while
// it still works is reviewing. All quiet is reporting, unless it never had a
// team and isn't done (it waits for a request, or asks about one), or says plan.
// -> { stage, step (0..3), live (the boss is at it), hired, busy, blocked }.
export const BOSS_STAGES = ["plan", "hire", "review", "report"];
export function bossStage(boss, crew, said) {
  const team = Array.isArray(crew) ? crew : [];
  const st = boss?.status ?? "idle";
  const live = st === "working" || st === "blocked";
  const busy = team.filter((a) => a.status === "working" || a.status === "blocked").length;
  const blocked = st === "blocked" || team.some((a) => a.status === "blocked");
  const told = BOSS_STAGES.includes(said) ? said : null;
  let stage;
  if (live || busy > 0) stage = told ?? (busy > 0 ? "hire" : team.length ? "review" : "plan");
  else if (told) stage = told === "plan" && st !== "done" ? "plan" : "report";
  else stage = team.length || st === "done" ? "report" : "plan";
  return { stage, step: BOSS_STAGES.indexOf(stage), live: live || busy > 0, hired: team.length, busy, blocked };
}

const ROLE_WORDS = [
  ["developer", ["developer", "dev", "frontend", "backend", "fe", "be", "api", "code", "coder", "engineer", "fix", "impl", "build"]],
  ["designer", ["designer", "design", "ui", "ux", "css", "style", "layout"]],
  ["tester", ["tester", "test", "tests", "qa", "e2e", "spec"]],
  ["analyst", ["analyst", "review", "reviewer", "research", "data", "audit", "plan"]],
  ["writer", ["writer", "docs", "doc", "readme", "write", "copy"]],
  ["support", ["support", "ops", "deploy", "devops", "infra", "ci", "release"]],
  ["intern", ["intern", "helper", "misc"]],
];

// The faces of a room, all different while the eight roles last. A face someone
// already wears stays with them (`keep`: a boss's, and the like), and the agent
// that came wearing it moves to the next free role. A role here is only a face
// and a desk: an agent's name says what it is for, not who it looks like, so a
// team of developers is a room of different people.
/** @param {Map<string, string>} roles @param {string[]} [keep] @returns {Map<string, string>} address -> role */
export function uniqueFaces(roles, keep = []) {
  const out = new Map([...(roles ?? [])].filter(([address, job]) => typeof address === "string" && JOB_SET.has(job)));
  const fixed = new Set((Array.isArray(keep) ? keep : []).filter((address) => out.has(address)));
  const held = new Set([...fixed].map((address) => out.get(address)));
  for (const [address, job] of out) {
    if (fixed.has(address)) continue;
    if (!held.has(job)) { held.add(job); continue; }
    const start = JOBS.indexOf(job);
    const free = [...JOBS.slice(start + 1), ...JOBS.slice(0, start + 1)].find((j) => !held.has(j));
    // All eight worn: the room is bigger than the cast, so this one shares.
    if (!free) continue;
    out.set(address, free);
    held.add(free);
  }
  return out;
}

// A member office-swarm started (labelled herdr.swarm.member).
export const isSwarmMember = (term) => labelOf(term, "herdr.swarm.member") !== "";

// A boss's child hired as the playbook says (an office.task label, or a name
// that starts with a role: developer-nav), or a swarm member; not a command it
// runs on the side (job-tests, build), however its name reads.
const HIRE_NAME = new RegExp(`^(${ROLE_WORDS.map(([role]) => role).join("|")})-`);
export const isHire = (term) => labelOf(term, "office.task") !== "" || isSwarmMember(term)
  || (typeof term?.name === "string" && HIRE_NAME.test(term.name));

// The coordinators of office-swarm runs that are no space's boss (`bosses`, as
// findBosses gives them; a boss that runs a swarm leads its members as hires
// already): { address: space id } for every live terminal that is the parent
// of a live swarm member, in the space whose tab holds it (its pane, else the
// tab Herdr reports it in). A coordinator in no tab has no room to lead from.
export function swarmLeads({ spaces, panes, terminals, agents, bosses } = {}) {
  const office = new Set(Object.values(bosses ?? {}));
  const spaceOfTab = new Map((spaces ?? []).flatMap((s) => (s.tabs ?? []).map((c) => [c.id, s.id])));
  const live = new Set((terminals ?? []).filter((t) => t && typeof t.address === "string" && t.state !== "finished").map((t) => t.address));
  const out = {};
  for (const t of terminals ?? []) {
    if (!t || !live.has(t.address) || !isSwarmMember(t) || typeof t.parent !== "string" || !t.parent) continue;
    // A remote member names its parent without the machine.
    const cut = t.address.lastIndexOf("/");
    const lead = cut > 0 && !t.parent.includes("/") ? `${t.address.slice(0, cut)}/${t.parent}` : t.parent;
    if (office.has(lead) || Object.hasOwn(out, lead) || !live.has(lead)) continue;
    const tab = (panes ?? []).find((p) => p.terminal === lead)?.tab ?? (agents ?? []).find((a) => a.address === lead)?.tab;
    const space = spaceOfTab.get(tab);
    if (space) out[lead] = space;
  }
  return out;
}

// A desk for a hire Herdr gets no status from (an agent it doesn't know, like
// pi or agy): its terminal stands in for the agent, in its pane, else at the
// boss's tab. It never claims a status it doesn't have.
export function standIn(term, pane, at) {
  return {
    address: term.address,
    pane: pane?.pane ?? null,
    tab: pane?.tab ?? at?.tab?.id ?? null,
    status: null,
    standIn: true,
    focused: Boolean(pane?.focused),
    title: firstLine(typeof term.name === "string" ? term.name : ""),
    program: { name: term.program?.name || term.name || "Agent" },
  };
}

// A tab with this name holds a space's boss.
export const isBossTab = (tab) => typeof tab?.name === "string" && tab.name.trim().toLowerCase() === "boss";

// The tab a boss leads from: the one it sits in (`bossTab`), else its last hire's
// (`hireTabs`), else the space's Boss tab. A renamed Boss tab takes its hires
// with it, so its team must not vanish from the office over a tab's name.
export function bossTabOf(space, bossTab, hireTabs) {
  const tabs = Array.isArray(space?.tabs) ? space.tabs : [];
  const byId = (...ids) => tabs.find((c) => ids.some((id) => id && c.id === id)) ?? null;
  return byId(bossTab, ...(hireTabs ?? [])) ?? tabs.find(isBossTab) ?? null;
}

// Every space's boss: { space id: terminal address }. First a live agent labelled
// office.role=boss with that space in office.space (labelled once found, so a boss
// sent back without a pane or a renamed tab keeps it); else the agent nobody
// started in the space's "Boss" tab. Never a shell: a request sent to one would run
// as a command. `prev` (the last answer) wins ties.
export function findBosses({ spaces, panes, terminals, agents, prev } = {}) {
  const live = (terminals ?? []).filter((t) => t && typeof t.address === "string" && t.state !== "finished");
  const byAddress = new Map(live.map((t) => [t.address, t]));
  const reporting = new Set((agents ?? []).map((a) => a?.address));
  const isAgent = (address, pane) => reporting.has(address) || byAddress.get(address)?.program?.agent === true
    || Boolean(pane && (pane.status || pane.program?.agent));
  const ids = new Set((spaces ?? []).map((s) => s.id));
  const marked = new Map();
  for (const t of live) {
    const space = labelOf(t, "office.space");
    if (labelOf(t, "office.role") !== "boss" || !ids.has(space) || !isAgent(t.address)) continue;
    marked.set(space, [...(marked.get(space) ?? []), t.address]);
  }
  const out = {};
  for (const s of spaces ?? []) {
    const was = prev?.[s.id];
    const labelled = marked.get(s.id) ?? [];
    let boss = labelled.find((a) => a === was) ?? labelled[0];
    if (!boss) {
      const tab = (s.tabs ?? []).find(isBossTab);
      const mine = tab ? (panes ?? []).filter((p) => p.tab === tab.id && p.terminal
        && !byAddress.get(p.terminal)?.parent && isAgent(p.terminal, p)) : [];
      boss = (mine.find((p) => p.terminal === was) ?? mine[0])?.terminal;
    }
    if (boss) out[s.id] = boss;
  }
  return out;
}

// Where the next hire sits in the boss's tab, by how many panes it has: beside
// the boss, under that, under the boss; past four panes, at a desk only.
export function seatStep(panes) {
  return { 1: { from: "boss", place: "right" }, 2: { from: "last", place: "down" }, 3: { from: "boss", place: "down" } }[panes] ?? null;
}

// A screen line without a box around it.
const bare = (line) => (typeof line === "string" ? line.replace(/^[\s│┃|╭╰╮╯─━┌└┐┘]+/, "").replace(/[\s│┃|╭╰╮╯─━┌└┐┘]+$/, "") : "");
const OPTION = /^(?:[❯›>▶➜→]\s*)?(\d)[.)]\s+(.+)$/;

// A waiting agent's question, from the end of its screen: the numbered choices
// it offers (1. Yes / 2. ... / 3. No) and the last three lines above them. Without
// numbered choices, its last two lines and no options.
export function parsePrompt(lines) {
  const shown = (lines ?? []).map(bare);
  let end = -1;
  for (let i = shown.length - 1; i >= 0 && i >= shown.length - 20; i--) if (OPTION.test(shown[i])) { end = i; break; }
  if (end < 0) {
    return { question: shown.filter((l) => /\p{L}.*\p{L}/u.test(l)).slice(-2), options: [] };
  }
  let start = end;
  while (start > 0 && OPTION.test(shown[start - 1])) start--;
  const options = shown.slice(start, end + 1).map((l) => {
    const [, key, label] = l.match(OPTION);
    return { key, label: label.trim().slice(0, 80) };
  });
  const question = shown.slice(Math.max(0, start - 8), start)
    .filter((l) => /\p{L}|\p{N}/u.test(l)).slice(-3).map((l) => l.trim().slice(0, 160));
  return { question, options };
}

// The boss's speech bubble: the last line on its screen that says something
// (not the input box, its hints and mode line, or the spinner's "esc to interrupt").
export function speechLine(lines) {
  const list = lines ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    const line = bare(list[i]).replace(/\s*\([^)]*esc to interrupt[^)]*\)\s*$/i, "").trim();
    if ((line.match(/\p{L}/gu) ?? []).length < 3) continue;
    if (/^[>?]|for shortcuts|auto-accept|auto mode|plan mode|bypass permissions|accept edits|shift\+tab|^esc to|ctrl\+/i.test(line)) continue;
    return line.slice(0, 140);
  }
  return "";
}

// ---- the whiteboard: the boss's plan, one note per piece ----

// A hire working in a worktree the playbook's way (<repo>/.worktrees/<name>):
// { root, name, path }, else null.
export function worktreeOf(cwd) {
  const m = typeof cwd === "string" ? cwd.match(/^(.+?)\/\.worktrees\/([^/]+)\/?$/) : null;
  return m ? { root: m[1], name: m[2], path: `${m[1]}/.worktrees/${m[2]}` } : null;
}

// What the office asks a worktree (WORKTREE_PROBE, run with the repo and the
// worktree): its branch, `git diff --shortstat` against the repo's own
// checkout, a line "@@", then how many files are not committed yet.
export const WORKTREE_PROBE = 'cd "$2" || exit 1; b=$(git rev-parse --abbrev-ref HEAD) || exit 1; echo "$b"; git -C "$1" diff --shortstat "HEAD...$b" || exit 1; echo @@; git status --porcelain | wc -l';
// -> { branch, files, add, del, dirty }, or null when it isn't that.
export function parseProbe(text) {
  if (typeof text !== "string") return null;
  const [head, tail] = text.split(/^@@$/m);
  if (tail === undefined) return null;
  const lines = head.split("\n").map((l) => l.trim()).filter(Boolean);
  const branch = lines[0];
  if (!branch || branch === "HEAD") return null;
  const stat = lines.slice(1).join(" ");
  const count = (re) => Number(stat.match(re)?.[1] ?? 0);
  const dirty = Number(tail.trim());
  return {
    branch,
    files: count(/(\d+) files? changed/),
    add: count(/(\d+) insertions?\(\+\)/),
    del: count(/(\d+) deletions?\(-\)/),
    dirty: Number.isFinite(dirty) ? dirty : 0,
  };
}

// What the boss is told when you accept a hire's piece from the whiteboard.
export function acceptMessage({ piece, name, branch, root }) {
  const git = root ? `git -C ${word(root)}` : "git";
  return `[Office] The person accepts "${piece}" (${name}) and agrees to merge it: merge ${branch} into the checked-out branch${root ? ` of ${root}` : ""} now (${git} merge --no-ff ${branch}), then remove its worktree and branch as your playbook says, mark the piece :merged in office.plan and report. If the merge conflicts, stop and ask.`;
}

// A request written to a label: its lines joined with spaces, cut at `max`. A label
// is one line and has room for a sentence, not a pasted spec.
export const oneLine = (text, max = 200) => (typeof text === "string" ? text.replace(/\s+/g, " ").trim().slice(0, max) : "");

// The request a boss is working on, as it was given: its office.request label, one
// line. A long request (a pasted spec) is cut at `max`, for the room a label gets.
export const requestOf = (term, max = 200) => labelOf(term, "office.request", max);

// The whiteboard of a request the boss has moved on from: when a new request goes to
// a boss that already had a plan, the office marks that plan (`mark`: the plan
// as it was, and the request it was for). The plan is old while it is still the
// marked one; as soon as the boss writes its next plan it is fresh again, so
// nothing has to be cleared. -> { stale, previous } (previous: that request, "").
export function planAge({ plan, mark } = {}) {
  const text = typeof plan === "string" ? plan : "";
  const was = typeof mark?.plan === "string" ? mark.plan : "";
  const previous = typeof mark?.request === "string" ? mark.request : "";
  return { stale: Boolean(text && was && text === was), previous };
}

// ---- after hours ----

// The office's night: "19-7" is 19:00 to 07:00. -> { from, to } (hours);
// anything else is that default.
export function parseHours(text) {
  const m = typeof text === "string" ? text.trim().match(/^(\d{1,2})\s*-\s*(\d{1,2})$/) : null;
  const from = m ? Number(m[1]) : NaN;
  const to = m ? Number(m[2]) : NaN;
  return from >= 0 && from < 24 && to >= 0 && to < 24 && from !== to ? { from, to } : { from: 19, to: 7 };
}

export function isNight(date, hours) {
  const h = date.getHours();
  const { from, to } = hours ?? parseHours();
  return from > to ? h >= from || h < to : h >= from && h < to;
}

// Celebrate a real finish on the same team, not a refresh, a room switch,
// or a still-working agent disappearing from the snapshot.
/** @param {Map<string, string> | undefined} before @param {Map<string, string>} after */
export function teamFinished(before, after) {
  if (!before || before.size !== after.size) return false;
  let finished = false;
  for (const [id, status] of after) {
    if (!before.has(id) || (status !== "idle" && status !== "done")) return false;
    if (before.get(id) === "working" && status === "done") finished = true;
  }
  return finished;
}

// What changed while you were away: agents seen before (`before`: address ->
// status) that finished or now wait for you. -> [{ at, address, name, status }].
export function nightEvents(before, list, names, now) {
  const out = [];
  for (const a of Array.isArray(list) ? list : []) {
    if (!a?.address || !before?.has(a.address)) continue;
    const was = before.get(a.address);
    if (was === a.status || !["done", "blocked"].includes(a.status)) continue;
    out.push({ at: now, address: a.address, name: names?.get(a.address) || a.program?.name || a.address, status: a.status });
  }
  return out;
}

// The morning memo from the night's events: each agent once, by what it did
// last. -> { done: [names], blocked: [names] }.
export function morningSummary(log) {
  const last = new Map();
  for (const e of Array.isArray(log) ? log : []) if (e?.address) last.set(e.address, e);
  const pick = (status) => [...last.values()].filter((e) => e.status === status).map((e) => e.name);
  return { done: pick("done"), blocked: pick("blocked") };
}
