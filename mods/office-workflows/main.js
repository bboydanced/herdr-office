// Office workflows: the Workflows panel, in the office's own look (the Office
// panel's carpet and floor, its chrome header, dark boards edged in neon).
// On top, a workflow to run: pick one in the header — or Auto, which picks by
// the request's keywords as you type — and its card shows its flow, its steps, a
// box for the request and the agent to lead it. Hire starts a boss of its own for
// that run, apart from the space's boss: a new tab named after the workflow in
// the space you are in, the agent with the boss's brief (hiring.js) and the
// request tagged "[Workflow <id>]", labelled office.workflow so the office finds
// it and seats its hires. Below, every run the bosses are on, read from their
// hc labels (office.workflow, office.plan, and office.piece / office.sendbacks
// on their hires): where it stands, its request and boss, and each step as the
// agent on it; a click opens their desk.
import { View, div, image, svg } from "gpui-kit";
import { Popover, Textarea, TextareaState, h_flex, v_flex } from "gpui-base";
import { agents, appHome, exec, hc, knownAgents, layout, openOverlay, panes, readTextFile, run, shared, spaces, terminals, theme, window as appWindow } from "herdr";
import { bustFigure } from "./figure.js";
import { Ambient, stageBursts } from "./fireworks.js";
import { bossBrief, briefFiles, underHc } from "./hiring.js";
import { BOARD, neonColor, neonFrame, neonSign } from "./neon.js";
import { firstLine } from "./plan.js";
import { WORKFLOWS, readRuns, roleName, runState, selectWorkflow, stagesOf, statusView, workflowRequest, workflowSteps } from "./lib.js";

const READ_EVERY = 2000;
// Fireworks on and on in a strip by the RUNS sign, right of its words, while
// the panel shows (fireworks.js Ambient, as in the Office panel's window);
// none while FIRE_OFF (office-agents main.js) is set or nobody is looking.
const FIRE_OFF = "office.fireworksOff";
const RUNS_H = 48;
const find = (node, id) => (node?.id === id ? node : (node?.children ?? []).reduce((hit, c) => hit ?? find(c, id), null));
const panelShows = () => {
  const root = layout();
  const panel = find(root, "panel");
  return Boolean(panel && !panel.hidden && find(root, "panel-body")?.active === "workflows");
};
// The Office panel's look (office-agents main.js): its carpet and floor, its
// night text, corners and neon.
const CARPET = "#242738";
const FLOOR = "mods/office-agents/room/floor-tiles.png";
const NIGHT_TEXT = "#c3cbe6", NIGHT_OFF = "#6f7898", NIGHT_HOVER = "#241c42";
const GROUP_NEON = "#7fe3f0";
const FLOW_NEON = "#c6a0f6";
const R = { tag: 3, control: 5, card: 6, room: 8 };
const dropShadow = (r) => div().absolute().left(r).right(r).bottom(-2).h(2).bg("#00000066");
const alpha = (c, a) => (typeof c === "string" && /^#[0-9a-f]{6}/i.test(c) ? `${c.slice(0, 7)}${a}` : c);
// The Office panel's desk window (DESK_WINDOW, DESK_HEAD_H there): opened
// under the same key, it replaces the one already open.
const DESK_WINDOW = "office-desk";
const DESK_HEAD_H = 76;
// The workflow picked in the header and the agent that leads it, kept across
// restarts; Claude Code leads when none is picked or it is gone.
const PICK = "office-workflows.pick";
const AGENT = "office-workflows.agent";
const AUTO = "auto";
const DEFAULT_BOSS = "claude";
// How long Hire looks for the new boss's terminal, to label it.
const FIND_FOR = 10000, FIND_EVERY = 400;
const RUN_LOOK = {
  running: { label: "RUNNING", tone: "working" },
  blocked: { label: "NEEDS YOU", tone: "blocked" },
  done: { label: "DONE", tone: "done" },
};
const toneColor = (t, tone) => ({ working: t.working, blocked: t.blocked, done: t.done, text: NIGHT_TEXT })[tone] ?? NIGHT_OFF;
const oneLine = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
// Where a space works: its first terminal's folder, else where it was made
// (as the Office panel hires its boss).
const spaceFolder = (space, ps) => {
  const tabs = new Set((space?.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || space?.folder || "";
};
// A program's icon, as the app's program table gives it.
const programIcon = (program, size = 14) => {
  if (!program?.icon) return div().size(size).flex_none();
  return (program.tint ? svg(program.icon).text_color(program.color ?? NIGHT_OFF) : image(program.icon)).size(size).flex_none();
};

export default class OfficeWorkflows extends View {
  init(_props, cx) {
    this.ambient = new Ambient(() => shared(FIRE_OFF) === true || appWindow()?.visible === false || appWindow()?.active === false || !panelShows(),
      (seed, w, h) => stageBursts(seed, w, h, 0.42, 0.92));
    this.ambient.start(cx);
    const saved = localStorage.getItem(PICK);
    this.pick = saved === AUTO || WORKFLOWS.some((w) => w.id === saved) ? saved : AUTO;
    this.agentPick = localStorage.getItem(AGENT) || null; // a program key
    this.picking = null; // the open picker: "flow" | "agent"
    this.busy = false;
    this.note = null; // { text, tone }: what Hire just did
    this.known = {}; // machine ("" here) -> the agents installed there
    this.loadingKnown = new Set();
    this.request = TextareaState.new({ placeholder: "Request or issue · Ctrl+Enter" });
    this.request.set_auto_grow(2, 6);
    this.request.on("submit", (e, cx) => { if (e?.secondary) this.hire(cx); });
    // Auto shows the workflow it picks as you type.
    this.request.on("change", (_e, cx) => { if (this.pick === AUTO) cx.notify(); });
    // Labels change outside Herdr's own events: read them each tick and
    // redraw only when a run moved.
    this.seen = "";
    cx.timer.every(READ_EVERY, (cx) => {
      const key = JSON.stringify(this.runs());
      if (key !== this.seen) { this.seen = key; cx.notify(); }
    });
  }

  runs() {
    const status = new Map((agents() ?? []).map((a) => [a.address, a.status]));
    return readRuns(terminals() ?? [], (address) => status.get(address) ?? null);
  }

  room() {
    return (spaces() ?? []).find((s) => s.active) ?? null;
  }

  // The agents installed on the room's machine, read once each (knownAgents).
  agentsFor(room, cx) {
    const key = room?.machine ?? "";
    if (!room || key in this.known || this.loadingKnown.has(key)) return this.known[key] ?? null;
    this.loadingKnown.add(key);
    cx.spawn(async (cx) => {
      let list = [];
      try {
        list = ((await knownAgents(room.machine ? { on: room.machine } : undefined)) ?? []).filter((a) => a.installed && Array.isArray(a.run) && a.run.length > 0);
      } catch {}
      this.known[key] = list;
      this.loadingKnown.delete(key);
      cx.notify();
    });
    return null;
  }

  // The agent that leads: the one you picked, else Claude Code, else the
  // first installed.
  agentOf(known) {
    if (!Array.isArray(known)) return null;
    return known.find((k) => k.key === this.agentPick) ?? known.find((k) => k.key === DEFAULT_BOSS) ?? known[0] ?? null;
  }

  // The workflow Hire runs: the one picked, or Auto's pick for the request.
  flowFor(text) {
    if (this.pick !== AUTO) return { workflow: WORKFLOWS.find((w) => w.id === this.pick) ?? WORKFLOWS[0], by: "picked" };
    return selectWorkflow({ title: text });
  }

  setPick(key) {
    this.pick = key;
    localStorage.setItem(PICK, key);
  }

  flash(text, tone, cx) {
    const note = { text, tone };
    this.note = note;
    cx.timer.after(5000, (cx) => { if (this.note === note) { this.note = null; cx.notify(); } });
    cx.notify();
  }

  // Hire: a boss of its own for this run, in a new tab named after the
  // workflow in the space you are in: the agent picked, with the boss's brief
  // and the request tagged "[Workflow <id>]" as its first message. Its terminal is
  // then labelled (office.workflow, office.space, office.request), so its run
  // shows here and the office seats its hires, before it has said a word.
  hire(cx) {
    const request = this.request.value() ?? "";
    const w = this.flowFor(request).workflow;
    const text = workflowRequest(w.id, request);
    if (!text || this.busy) return;
    const room = this.room();
    if (!room) return this.flash("Open a space first", "blocked", cx);
    const known = this.agentsFor(room, cx);
    if (!known) return this.flash("Looking for agents…", "text", cx);
    const pick = this.agentOf(known);
    if (!pick) return this.flash("No agent installed to lead it", "blocked", cx);
    const folder = spaceFolder(room, panes() ?? []);
    this.busy = true;
    this.flash(`Hiring a ${w.title} boss (${pick.name})…`, "text", cx);
    cx.spawn(async (cx) => {
      try {
        const hires = known.map((k) => k.run);
        const { playbook, hire, templates } = await briefFiles(room.machine ?? null, [pick.run, ...hires], appHome(), { exec, readTextFile });
        const before = new Set((panes() ?? []).map((p) => p.terminal).filter(Boolean));
        run("tab.new", { space: room.id, name: w.title, argv: underHc(pick.run), task: bossBrief({ request: text, playbook, argv: pick.run, hires, templates, folder, space: room.name, hire, workflow: w.id, steps: workflowSteps(w) }) });
        this.request.set_value("");
        const boss = await this.newBoss(room.id, w.title, before, cx);
        if (boss) await hc(["label", boss, `office.workflow=${w.id}`, `office.space=${room.id}`, `office.request=${oneLine(request)}`, "office.stage=plan"]).catch(() => null);
        this.flash(boss ? `${w.title} boss hired in ${room.name}` : `${w.title} boss hired: its run shows once it labels itself`, "done", cx);
      } catch (e) {
        this.flash(firstLine(String(e?.message ?? e)) || "Couldn't open its tab", "blocked", cx);
      }
      this.busy = false;
      cx.notify();
    });
  }

  // The terminal tab.new just opened: in a tab of that name in the space, one
  // that was not there before. null when it has not shown in time.
  async newBoss(spaceId, name, before, cx) {
    for (let waited = 0; waited <= FIND_FOR; waited += FIND_EVERY) {
      const space = (spaces() ?? []).find((s) => s.id === spaceId);
      const tabs = new Set((space?.tabs ?? []).filter((c) => c.name === name).map((c) => c.id));
      const pane = (panes() ?? []).find((p) => p.terminal && tabs.has(p.tab) && !before.has(p.terminal));
      if (pane) return pane.terminal;
      await cx.sleep(FIND_EVERY);
    }
    return null;
  }

  // Someone's real terminal in the desk window, as the Office panel opens it.
  openDesk(terminal, job) {
    openOverlay({
      kind: "window",
      key: DESK_WINDOW,
      width: 760,
      height: 540,
      layout: {
        id: "office-desk",
        type: "column",
        children: [
          { id: "office-desk-head", type: "block", content: { mod: "office-agents", props: { desk: terminal, job } }, size: { px: DESK_HEAD_H } },
          { id: "office-desk-terminal", type: "block", content: { terminal }, size: { weight: 1 } },
        ],
      },
    });
  }

  // The room a run is in: the boss's office.space, else the space whose tab
  // holds the boss's pane.
  spaceName(run) {
    const sp = spaces() ?? [];
    const labelled = run.space ? sp.find((s) => s.id === run.space) : null;
    if (labelled) return labelled.name ?? "";
    const tab = (panes() ?? []).find((p) => p.terminal === run.boss)?.tab;
    return (tab ? sp.find((s) => (s.tabs ?? []).some((x) => x.id === tab)) : null)?.name ?? "";
  }

  render(cx) {
    const t = theme();
    const runs = this.runs();
    const live = runs.filter((r) => runState(r).state !== "done").length;
    const room = this.room();
    const known = this.agentsFor(room, cx);
    const fire = this.ambient.layer("fx-runs");
    return v_flex().id("office-workflows").size_full().min_h(0).relative().overflow_hidden().bg(CARPET).text_color(t.foreground)
      .child(div().absolute().top(0).left(0).child(image(FLOOR).w(912).h(800)))
      .child(this.header(t, live))
      .child(v_flex().id("ow-floor").flex_1().min_h(0).p(10).gap(10).overflow_y_scrollbar()
        .child(this.workflowCard(t, room, known))
        .child(h_flex().id("ow-runs").flex_none().h(RUNS_H).relative().overflow_hidden().gap(8).items_center()
          .on_size_change((size) => this.ambient.sized({ width: size.width, height: RUNS_H }))
          .when(Boolean(fire), (el) => el.child(fire))
          .child(neonSign("ow-runs-sign", "RUNS", GROUP_NEON, 2))
          .child(div().text_size(10.5).text_color(NIGHT_OFF).child(live ? `${live} running` : runs.length ? "every run is done" : "none yet")))
        .when(runs.length === 0, (el) => el.child(div().flex_none().px(2).text_size(11).text_color(NIGHT_OFF)
          .child("A workflow you hire shows here, each step as the agent on it.")))
        .children(runs.map((r) => this.runCard(r, t))));
  }

  // The panel's header, as the Office panel's: its name, the workflow to run
  // (a neon picker), and how many runs are at work.
  header(t, live) {
    const chosen = WORKFLOWS.find((w) => w.id === this.pick);
    const option = (key, title, note) => ({
      key, on: key === this.pick,
      label: [div().flex_1().min_w(0).truncate().child(title), div().flex_none().text_size(10).text_color(NIGHT_OFF).child(note)],
    });
    const options = [option(AUTO, "Auto", "by its keywords"), ...WORKFLOWS.map((w) => option(w.id, w.title, plural(w.steps.length, "step")))];
    return h_flex().h(34).flex_none().pl(14).pr(10).gap(8).items_center().bg(t.chrome ?? t.background).overflow_hidden()
      .child(div().flex_none().text_size(12.5).font_semibold().text_color(t.foreground).child("Workflows"))
      .child(this.picker({ key: "flow", title: "WORKFLOWS", tip: "The workflow to run", value: [div().min_w(0).truncate().child(chosen ? chosen.title : "Auto")],
        options, onPick: (key) => this.setPick(key) }))
      .child(div().flex_1())
      .when(live > 0, (el) => el.child(h_flex().flex_none().gap(5).items_center().text_size(11).text_color(t.muted)
        .child(div().size(6).flex_none().rounded(3).bg(t.working)).child(`${live} running`)));
  }

  // A neon picker, as the Office panel's: a trigger lit in its colour, and a
  // dark card listing the options (the workflows, or the agents to lead).
  picker({ key, title, tip, value, options, onPick, color = FLOW_NEON }) {
    const open = this.picking === key;
    const lit = neonColor(color);
    const id = `ow-pick-${key}`;
    const trigger = h_flex().id(id).relative().h(24).px(9).gap(6).flex_none().max_w(180).items_center().rounded(R.control)
      .text_size(11.5).font_semibold().text_color(lit).bg(alpha(BOARD, "f2"))
      .cursor_pointer().hover((s) => s.bg(NIGHT_HOVER)).tooltip(tip)
      .child(div().absolute().top(0).left(0).right(0).bottom(0).rounded(R.control).bg(alpha(lit, open ? "2e" : "17")))
      .children(neonFrame(`${id}-neon`, color, R.control, { breathe: open, alpha: open ? "ff" : "d9" }))
      .child(h_flex().min_w(0).gap(5).items_center().children(value))
      .child(svg(`mods/office-chrome/chevron-${open ? "right" : "down"}.svg`).size(10).flex_none().text_color(lit));
    const card = v_flex().id(`${id}-card`).relative().w(240).flex_none().pt(8).pb(5).rounded(R.card).bg(BOARD)
      .child(dropShadow(R.card))
      .children(neonFrame(`${id}-card-neon`, color, R.card, { breathe: false, alpha: "b3" }))
      .child(h_flex().flex_none().px(10).pb(6).child(neonSign(`${id}-title`, title, color, 2)))
      .when(options.length === 0, (el) => el.child(div().px(10).pb(4).text_size(11).text_color(NIGHT_OFF).child("Looking…")))
      .child(v_flex().id(`${id}-list`).max_h(340).px(5).gap(1).overflow_y_scrollbar()
        .children(options.map((o) => h_flex().id(`${id}-${o.key}`).relative().h(28).flex_none().px(10).gap(8).items_center()
          .rounded(R.control).text_size(12).text_color(o.on ? "#ffffff" : NIGHT_TEXT).cursor_pointer()
          .when(o.on, (el) => el.bg(alpha(lit, "24")).child(div().absolute().left(0).top(6).bottom(6).w(2).rounded(1).bg(lit)))
          .hover((s) => s.bg(o.on ? alpha(lit, "33") : NIGHT_HOVER))
          .on_click((_e, cx) => { this.picking = null; onPick(o.key); cx.notify(); })
          .children(o.label)
          .child(div().w(12).flex_none().text_size(11).font_bold().text_color(lit).child(o.on ? "✓" : "")))));
    return Popover.new(`ow-picker-${key}`).anchor("top_left").open(open)
      .on_open_change((on, cx) => { this.picking = on ? key : this.picking === key ? null : this.picking; cx.notify(); })
      .trigger(trigger).content(card);
  }

  // The picked workflow on a dark board: its sign, how it is picked, its flow
  // (steps side by side marked ∥), its steps, the request box, then the agent to
  // lead it, where it goes and Hire.
  workflowCard(t, room, known) {
    const text = this.request.value() ?? "";
    const auto = this.pick === AUTO;
    const { workflow: w, by } = this.flowFor(text);
    const lead = this.agentOf(known);
    const lit = neonColor(FLOW_NEON);
    const accent = t.accent ?? "#f5c47a";
    const why = !auto ? `${plural(w.steps.length, "step")} · Auto picks it for ${(w.keywords ?? []).slice(0, 3).join(", ")}…`
      : !text.trim() ? "Type the request: Auto picks by its keywords, else Investigation"
      : by === "keyword" ? `Auto picks ${w.title}, by keyword` : "Nothing matched: Auto only investigates";
    const where = !room ? "Open a space first"
      : `A boss of its own in ${room.name}: a ${w.title} tab beside the space's boss`;
    const dim = (s) => div().flex_none().text_color(NIGHT_OFF).child(s);
    const tag = (s) => div().flex_none().px(4).rounded(R.tag).border(1).border_color(alpha(lit, "80")).text_size(9.5).text_color(lit).child(s);
    const flow = h_flex().flex_wrap().flex_none().gap(4).items_center().text_size(11)
      .children(stagesOf(w).flatMap((stage, i) => [
        ...(i ? [dim("→")] : []),
        ...stage.flatMap((s, j) => [...(j ? [dim("∥")] : []), div().flex_none().text_color(NIGHT_TEXT).child(s.optional ? `${s.piece} (optional)` : s.piece)]),
      ]));
    const steps = w.steps.map((s) => {
      const after = (s.needs ?? []).map((id) => w.steps.find((x) => x.id === id)?.piece).filter(Boolean);
      const tip = [s.piece, `${roleName(s.role)} (${s.tier})`, after.length ? `After: ${after.join(", ")}` : "",
        `Gate: ${s.gate}`, s.check ? `Check: ${s.check}` : ""].filter(Boolean).join("\n");
      return h_flex().id(`ow-step-${w.id}-${s.id}`).h(26).flex_none().gap(7).items_center().text_size(11.5).tooltip(tip)
        .child(div().flex_none().w(22).h(22).overflow_hidden().rounded(R.card).bg(t.raised ?? BOARD).child(bustFigure(`ow-step-${w.id}-${s.id}-bust`, s.role, 22)))
        .child(div().flex_none().min_w(0).max_w(150).truncate().text_color(NIGHT_TEXT).child(s.piece))
        .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(NIGHT_OFF).child(`${roleName(s.role)} · ${s.tier}`))
        .when(s.optional === true, (el) => el.child(tag("optional")));
    });
    const agentPicker = this.picker({
      key: "agent", title: "LEADS IT", color: GROUP_NEON,
      tip: "The agent that leads this run as its boss (it picks its own hires)",
      value: lead ? [programIcon(lead, 13), div().min_w(0).truncate().child(lead.name)] : [div().child(known ? "No agent" : "Agents…")],
      options: (known ?? []).map((k) => ({ key: k.key, on: k.key === lead?.key,
        label: [programIcon(k, 14), div().flex_1().min_w(0).truncate().child(k.name)] })),
      onPick: (key) => { this.agentPick = key; localStorage.setItem(AGENT, key); },
    });
    const off = this.busy || !room;
    const hireButton = div().id("ow-hire").relative().h(28).px(12).flex().flex_none().items_center().rounded(R.control).bg(alpha(BOARD, "f2"))
      .child(dropShadow(R.control))
      .child(div().absolute().top(0).left(0).right(0).bottom(0).rounded(R.control).bg(alpha(neonColor(accent), off ? "0d" : "2e")))
      .children(neonFrame("ow-hire-neon", accent, R.control, { breathe: false, alpha: off ? "59" : "ff" }))
      .hover((s) => s.bg(NIGHT_HOVER))
      .text_size(12).font_bold().text_color(off ? NIGHT_OFF : neonColor(accent)).cursor_pointer()
      .tooltip(`Hire ${lead ? lead.name : "an agent"} as the boss of this run: it leads the ${w.title} workflow in a tab of its own (Ctrl+Enter)`)
      .on_click((_e, cx) => this.hire(cx))
      .child("Hire ⏎");
    return v_flex().id("ow-card").relative().flex_none().p(10).gap(6).rounded(R.room).bg(alpha(BOARD, "f2"))
      .child(dropShadow(R.room))
      .children(neonFrame("ow-card-neon", FLOW_NEON, R.room, { breathe: false, alpha: "80" }))
      .child(h_flex().gap(8).items_center().min_w(0)
        .child(neonSign("ow-card-sign", auto ? "AUTO" : w.id.toUpperCase(), FLOW_NEON, 2))
        .when(auto, (el) => el.child(dim("→")))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_semibold().text_color(NIGHT_TEXT).child(w.title))
        .children((w.labels ?? []).slice(0, 2).map(tag)))
      .child(div().min_w(0).truncate().text_size(10.5).text_color(NIGHT_OFF)
        .tooltip(`Keywords: ${(w.keywords ?? []).join(", ")}`).child(why))
      .child(flow)
      .child(v_flex().gap(0).children(steps))
      .child(div().id("ow-request").relative().mt(2).min_h(28).px(8).py(3).rounded(R.control).bg(alpha(BOARD, "e6"))
        .children(neonFrame("ow-request-neon", GROUP_NEON, R.control, { breathe: false, alpha: "66" }))
        .cursor_text().on_click(() => this.request.focus())
        .child(Textarea.new(this.request).w_full().text_size(12)))
      .child(h_flex().gap(8).items_center()
        .child(agentPicker)
        .child(div().flex_1().min_w(0).truncate().text_size(10.5)
          .text_color(this.note ? toneColor(t, this.note.tone) : NIGHT_OFF)
          .child(this.note?.text ?? where))
        .child(hireButton));
  }

  // A run on a dark board edged in where it stands: its workflow, its state
  // and progress, its request, its boss (a click opens the boss's desk), then
  // its steps.
  runCard(run, t) {
    const st = runState(run);
    const look = RUN_LOOK[st.state];
    const color = toneColor(t, look.tone);
    const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
    const where = [`Boss ${run.name || run.boss}`, this.spaceName(run)].filter(Boolean).join(" · ");
    const id = `ow-run-${run.boss}`;
    return v_flex().id(id).relative().flex_none().p(8).gap(3).rounded(R.room).bg(alpha(BOARD, "e6"))
      .children(neonFrame(`${id}-neon`, color, R.room, { breathe: st.state !== "done", alpha: "80" }))
      .child(h_flex().h(22).gap(6).items_center()
        .child(neonSign(`${id}-sign`, run.workflow.toUpperCase(), FLOW_NEON, 2))
        .child(div().flex_1())
        .child(div().flex_none().px(5).rounded(R.tag).border(1).border_color(color).text_size(9.5).font_bold().text_color(color).child(look.label))
        .child(div().flex_none().text_size(10.5).text_color(NIGHT_OFF).child(`${st.done}/${st.total}`)))
      .child(h_flex().h(3).flex_none().rounded(2).overflow_hidden().bg(alpha(NIGHT_OFF, "40"))
        .child(div().h_full().w(`${pct}%`).bg(color)))
      .when(Boolean(run.request), (el) => el.child(div().pt(2).min_w(0).truncate().text_size(12).text_color(NIGHT_TEXT).child(run.request)))
      .child(h_flex().id(`${id}-boss`).h(22).px(4).gap(6).items_center().rounded(R.control).cursor_pointer().hover((s) => s.bg(NIGHT_HOVER))
        .tooltip(`${where}\nClick: the boss's desk`)
        .on_click(() => this.openDesk(run.boss, "manager"))
        .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(NIGHT_OFF).child(where))
        .child(div().flex_none().text_size(11).text_color(NIGHT_OFF).child("↗")))
      .children(run.steps.map((s) => this.runStep(s, run, t)));
  }

  // One step of a run as its agent: the bust of its role, the piece, how often
  // it was sent back, the role and tier, and where it stands. The role gives
  // way first when the panel is narrow, so the status always shows.
  runStep(s, run, t) {
    const v = statusView(s.status, s.ready);
    const color = toneColor(t, v.tone);
    const back = s.sendbacks ?? 0;
    const after = s.needs.map((id) => run.steps.find((x) => x.id === id)?.piece).filter(Boolean);
    const tip = [s.piece, `${roleName(s.role)} (${s.tier})${s.hire ? ` · ${s.hire}` : ""}`,
      after.length ? `After: ${after.join(", ")}` : "", back ? `Sent back ${back}×` : "",
      s.gate ? `Gate: ${s.gate}` : "", s.terminal ? "Click: their desk" : ""].filter(Boolean).join("\n");
    return h_flex().id(`ow-run-${run.boss}-${s.id}`).h(32).flex_none().px(4).gap(7).items_center().rounded(R.control).text_size(12).tooltip(tip)
      .when(Boolean(s.terminal), (el) => el.cursor_pointer().hover((st) => st.bg(NIGHT_HOVER)).on_click(() => this.openDesk(s.terminal, s.role)))
      .child(div().flex_none().w(24).h(24).overflow_hidden().rounded(R.card).bg(t.raised ?? BOARD).child(bustFigure(`ow-run-${run.boss}-${s.id}-bust`, s.role, 24)))
      .child(div().flex_none().min_w(0).max_w(140).truncate().text_color(s.status === "skipped" ? NIGHT_OFF : NIGHT_TEXT).child(s.piece))
      .when(back > 0, (el) => el.child(div().flex_none().text_size(10.5).text_color(back >= 2 ? t.blocked : NIGHT_OFF).child(`↺${back}`)))
      .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(NIGHT_OFF).child(`${roleName(s.role)} · ${s.tier}`))
      .child(div().flex_none().w(7).h(7).rounded(4).bg(color))
      .child(div().flex_none().text_size(10.5).text_color(color).child(v.label));
  }
}
