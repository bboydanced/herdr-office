// The desk window's header. A click on a desk in the Office panel opens one
// window (openOverlay, kind "window") holding this header over that staff
// member's real terminal, a terminal block Herdr draws like any pane: type into
// it as you would in the main area. The header says who and where, has Go to
// desk, Stop (`hc interrupt`) and close, and the quick replies from
// replies.json: a click sends one (`hc send`, then Enter), refused while it
// waits for an answer. Buttons stop the press, so only the header's background
// drags the window.
//
// props: { desk: terminal address, job: the face it wears or null, overlay: the window }
import { div, image } from "gpui-kit";
import { Popover, Textarea, TextareaState, h_flex, v_flex } from "gpui-base";
import { agents, appHome, closeOverlay, hc, panes, props, readTextFile, run, spaces, terminals, theme } from "herdr";
import { DEFAULT_REPLIES, backings, deskLabel, deskState, firstLine, formatHandoff, mixHex, parseReplies, portraitPath, shortPath, withAlpha } from "./lib.js";
import { panelGlass } from "./glass.js";

const REPLIES_FILE = `${appHome()}/mods/office-agents/replies.json`;

export class Desk {
  constructor(cx) {
    this.replies = DEFAULT_REPLIES;
    this.busy = false; // a reply or a stop on its way
    this.note = null; // { text, tone }: what the last one did
    this.handoffOpen = false;
    this.handoffFor = null;
    this.handoffInput = TextareaState.new({ placeholder: "Edit handoff before copying…" });
    this.handoffInput.set_auto_grow(6, 12);
    cx.spawn(async (cx) => {
      this.replies = parseReplies(await readTextFile(REPLIES_FILE).catch(() => null));
      cx.notify();
    });
  }

  flash(text, tone, cx) {
    const note = { text, tone };
    this.note = note;
    cx.timer.after(4000, (cx) => { if (this.note === note) { this.note = null; cx.notify(); } });
  }

  // One hc call, and what it did in the note.
  act(args, said, cx) {
    if (this.busy) return;
    this.busy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await hc(args);
        if (r.code === 0) this.flash(said(r), "done", cx);
        else this.flash(firstLine(r.stderr) || firstLine(r.stdout) || "Couldn't do it", "blocked", cx);
      } catch (e) {
        this.flash(firstLine(String(e?.message ?? e)) || "Couldn't do it", "blocked", cx);
      }
      this.busy = false;
      cx.notify();
    });
  }

  render(_cx) {
    const t = theme();
    const bk = backings(t);
    const g = this.glass = panelGlass(this);
    const { desk: key, job, overlay } = props() ?? {};
    if (this.handoffOpen && this.handoffFor && this.handoffFor !== key) this.handoffOpen = false;
    const a = agents().find((x) => x.address === key) ?? null;
    const pane = panes().find(p => a?.pane != null ? p.pane === a.pane : p.terminal === key) ?? null;
    const tabId = a?.tab ?? pane?.tab;
    const space = spaces().find((s) => (s.tabs ?? []).some((c) => c.id === tabId)) ?? null;
    const tab = space?.tabs?.find((c) => c.id === tabId) ?? null;
    const state = deskState(a, tab, Date.now());
    const waiting = a?.status === "blocked";
    const src = portraitPath(job);
    // A hire Herdr gets no status from has no agent: its terminal names it.
    const term = a ? null : (terminals() ?? []).find((x) => x.address === key) ?? null;
    const what = a?.program?.name ?? term?.program?.name ?? (job ? term?.name : null) ?? (deskLabel({ pane }) || "Terminal");
    // Its name, not its face: a role says who it looks like, not who it is.
    const title = a ? `${deskLabel({ agent: a }) || "Agent"} · ${what || "Agent"}` : what;
    const place = [space && tab ? `${space.name} › ${tab.name}` : "", shortPath(pane?.cwd), pane?.branch].filter(Boolean).join(" · ");
    const tone = { working: mixHex(t.working, "#ffffff", 0.3), blocked: t.blocked, done: t.done }[state?.status] ?? t.dim;
    const close = () => overlay && closeOverlay(overlay);
    // Focus the original pane or give a background hire a tab of its own.
    const go = () => {
      close();
      if (!pane) run("terminal.keep", { terminal: key, place: "tab" });
      else if (a) run("agent.focus", { terminal: a.address });
      else if (space && tab) {
        if (!space.active) run("space.select", { id: space.id });
        if (!tab.active) run("tab.select", { id: tab.id });
        run("pane.focus", { pane: pane.pane });
      } else run("pane.focus", { terminal: key });
    };
    const button = (id, label, tip, action, color) => {
      const el = div().id(id).h(22).px(8).flex().flex_none().items_center().max_w(220).rounded(g ? 11 : 5)
        .text_size(11).text_color(color ?? t.muted)
        .border(1).border_color(g ? (color ? withAlpha(color, "66") : g.edge) : withAlpha(t.muted, "55"))
        .bg(g?.raised ?? bk.button)
        .cursor_pointer().hover((s) => s.bg(g?.hover ?? t.hover).text_color(t.foreground)).tooltip(tip)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .when(Boolean(action), (el) => el.on_click(action));
      return (g ? g.shine(el, id, 11) : el).child(div().min_w(0).truncate().child(label));
    };
    const reply = (r) => (_e, cx) => {
      if (waiting) return this.flash("It waits for an answer: answer it in the terminal below", "blocked", cx);
      this.act(["send", key, "--", r], () => `Sent: ${r}`, cx);
    };
    const stop = (_e, cx) => this.act(["interrupt", key, "--json"], (r) => {
      let outcome = firstLine(r.stdout);
      try { outcome = JSON.parse(r.stdout)?.outcome ?? outcome; } catch {}
      return `Stop: ${String(outcome).replace(/_/g, " ")}`;
    }, cx);
    const seedHandoff = () => {
      this.handoffFor = key;
      this.handoffInput.set_value(formatHandoff({
        space: space?.name,
        tab: tab?.name,
        branch: pane?.branch,
        agent: what,
      }));
    };
    const toggleHandoff = (open, cx) => {
      this.handoffOpen = open;
      if (open) {
        if (this.handoffFor !== key || !this.handoffInput.value().trim()) seedHandoff();
        this.handoffInput.focus();
      }
      cx.notify();
    };
    const copyHandoff = (_e, cx) => {
      const text = this.handoffInput.value().trim();
      if (!text) return this.flash("Handoff draft is empty", "blocked", cx);
      cx.write_to_clipboard(text);
      this.handoffOpen = false;
      this.flash("Copied handoff to clipboard", "done", cx);
      cx.notify();
    };
    const handoffButton = Popover.new("desk-handoff-pop").anchor("top_right").open(this.handoffOpen)
      .on_open_change((open, cx) => toggleHandoff(open, cx))
      .trigger(button("desk-handoff", "Copy handoff",
        "Review and edit a short 4-point handoff draft, then copy to clipboard", null))
      .content(v_flex().id("desk-handoff-card").w(420).p(10).gap(8)
        .rounded(g ? 14 : 8).border(1).border_color(g?.edge ?? t.border)
        .bg(g?.bar ?? bk.panel).text_color(t.foreground)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(h_flex().gap(6).items_center()
          .child(div().flex_1().text_size(12).font_semibold().text_color(t.foreground).child("Copy handoff"))
          .child(div().text_size(10).text_color(t.dim).child("Edit before copying · never sent automatically")))
        .child(div().min_h(110).px(8).py(6).rounded(g ? 10 : 5)
          .border(1).border_color(g?.edge ?? t.border).bg(g?.input ?? t.canvas)
          .cursor_text().on_click(() => this.handoffInput.focus())
          .child(Textarea.new(this.handoffInput).w_full().text_size(11.5)))
        .child(h_flex().gap(6).items_center()
          .child(button("desk-handoff-reset", "Reset", "Reset draft to this desk's template",
            (_e, cx) => { seedHandoff(); this.handoffInput.focus(); cx.notify(); }))
          .child(div().flex_1())
          .child(button("desk-handoff-cancel", "Cancel", "Close without copying",
            (_e, cx) => toggleHandoff(false, cx)))
          .child(button("desk-handoff-copy", "Copy", "Copy draft to clipboard", copyHandoff, t.accent))));
    if (!key) return div().size_full().bg(g ? g.bar : bk.panel);
    return v_flex().id("desk-head").relative().size_full().px(10).py(7).gap(6)
      .bg(g ? g.bar : bk.panel).border_b(1).border_color(g?.rule ?? t.accent)
      .when(!!g, el => el.rounded_t(17).overflow_hidden().child(g.topRim(16)))
      .child(h_flex().gap(8).items_center()
        .child(div().size(30).flex_none().rounded(g ? 10 : 6).overflow_hidden().border(1).border_color(state ? t[state.status] ?? t.dim : t.dim).bg(g?.raised ?? t.raised)
          .when(Boolean(src), (el) => el.child(image(src).size(28))))
        .child(v_flex().flex_1().min_w(0)
          .child(div().truncate().text_size(12.5).font_semibold().text_color(t.foreground).child(title))
          .child(div().truncate().text_size(10.5).text_color(t.dim).child(place || " ")))
        .child(div().flex_none().text_size(11).text_color(tone).child(state ? state.text : "Terminal"))
        .child(handoffButton)
        .child(button("desk-go", pane ? "Go to desk" : "Keep as tab",
          pane ? "Their terminal in its space and tab (closes this window)" : "Keep this terminal open as a tab", go))
        .child(button("desk-stop", "Stop", "The stop key: Esc for an agent, else Ctrl+C", stop, t.blocked))
        .child(button("desk-close", "✕", "Close this window (Esc goes to the terminal)", close)))
      .child(h_flex().gap(5).items_center().overflow_hidden()
        .children(this.replies.map((r, i) => button(`desk-reply-${i}`, r,
          waiting ? "It waits for an answer: answer it in the terminal below" : `Send “${r}” and press Enter`, reply(r),
          waiting || this.busy ? t.dim : t.muted)))
        .child(div().flex_1())
        .when(Boolean(this.note), (el) => el.child(div().flex_none().text_size(11).text_color(t[this.note.tone] ?? t.muted).child(this.note.text))));
  }
}
