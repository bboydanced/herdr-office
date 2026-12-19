// Agent analysis: a one-shot writer drafts the prompt. Only a separate click
// opens a normal interactive reviewer with the exact text in the editor.
import { div, svg } from "gpui-kit";
import { Input, InputState, Textarea, TextareaState, h_flex, v_flex } from "gpui-base";
import { exec, knownAgents, run, spaces } from "herdr";
import { ink } from "../card.js";
import { actions, button } from "../detail.js";
import { icon, writerIcon } from "./menu.js";
import { canGenerate, checkReviewTarget, generatePrompt, reviewerLaunch, writerInput } from "./review-context.js";
import { sendBoss } from "./review-boss.js";
import { OcrView } from "./review-ocr-view.js";
import { ReviewCenter } from "./review-center.js";
import { apply } from "./review-model.js";
import { ReviewStore } from "./review-store.js";

const preference = role => `office.review.${role}`;
const preferred = (role, list) => list.find(a => a.key === localStorage.getItem(preference(role))) ??
  list.find(a => a.key === "claude") ?? list[0];

const FOCUS_STORAGE = "office.review.focus";
const FOCUS_LIMIT = 24;
export const FOCUS_PRESETS = [
  { id: "security", label: "Security", text: "security & injection risks" },
  { id: "performance", label: "Performance", text: "performance & unnecessary work" },
  { id: "edge-cases", label: "Edge cases", text: "edge cases & error handling" },
  { id: "tests", label: "Tests", text: "missing tests & regressions" },
  { id: "readability", label: "Readability", text: "readability & maintainability" },
];

const splitFocus = value => String(value ?? "").split(",").map(part => part.trim()).filter(Boolean);
const hasFocusPreset = (value, text) => splitFocus(value).some(part => part.toLowerCase() === text.toLowerCase());
function toggleFocusPreset(value, text) {
  const parts = splitFocus(value), needle = text.toLowerCase();
  const next = parts.some(part => part.toLowerCase() === needle)
    ? parts.filter(part => part.toLowerCase() !== needle)
    : [...parts, text];
  return next.join(", ");
}

function readStoredFocus() {
  try {
    const parsed = JSON.parse(localStorage.getItem(FOCUS_STORAGE) ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveStoredFocus(target, value) {
  if (!target) return;
  const map = readStoredFocus();
  delete map[target];
  const text = String(value ?? "");
  if (text.trim()) map[target] = text;
  const keys = Object.keys(map);
  while (keys.length > FOCUS_LIMIT) delete map[keys.shift()];
  localStorage.setItem(FOCUS_STORAGE, JSON.stringify(map));
}

export class ReviewView {
  constructor() {
    this.drafts = new Map();
    this.store = new ReviewStore();
    this.agents = [];
    this.revision = 0;
    this.focus = InputState.new({ placeholder: "Optional focus, e.g. checkout edge cases" });
    this.prompt = TextareaState.new({ placeholder: "Generate from Git or write your own review prompt…" });
    this.prompt.set_auto_grow(8, 24);
    for (const state of [this.focus, this.prompt]) {
      state.on("change", (_e, cx) => {
        this.revision++; this.error = null;
        if (state === this.focus) saveStoredFocus(this.key, this.focus.value());
        cx.notify();
      });
      state.on("focus", (_e, cx) => { this.typing = state; cx.notify(); });
      state.on("blur", (_e, cx) => { if (this.typing === state) this.typing = null; cx.notify(); });
    }
  }

  // Reuse Changes' worktree/branch identity, never its commit message.
  bind(target, cx) {
    const space = spaces().find(s => s.active)?.id;
    const key = JSON.stringify([space, target]);
    if (this.key === key) return;
    const task = this.prompt.value(), focus = this.focus.value();
    if (this.key) {
      this.center?.ocr?.closeSaved();
      this.drafts.set(this.key, { task, focus, center: this.center });
    }
    this.key = key;
    this.space = space;
    this.target = target;
    this.revision++;
    const draft = this.drafts.get(key);
    this.center = draft?.center ?? new ReviewCenter(this.store, key);
    this.assignee = this.agents.find(a => a.key === this.center.form?.agent?.key) ?? this.reviewer;
    this.prompt.set_value(draft?.task ?? "");
    this.focus.set_value(draft ? draft.focus : (readStoredFocus()[key] ?? readStoredFocus()[target] ?? ""));
    this.drafts.delete(key);
    if (this.drafts.size > 24) this.drafts.delete(this.drafts.keys().next().value);
    this.error = null;
    if (!this.agents.length) this.loadAgents(cx);
  }

  loadAgents(cx) {
    if (this.loading) return;
    this.loading = true;
    this.error = null;
    cx.notify();
    cx.spawn(async cx => {
      try {
        this.agents = (await knownAgents()).filter(a => a.installed && !a.shell && a.agent !== false &&
          Array.isArray(a.run) && a.run[0] && a.run.every(word => typeof word === "string"));
        this.writers = this.agents.filter(canGenerate);
        this.writer = preferred("writer", this.writers);
        this.reviewer = preferred("reviewer", this.agents);
        this.assignee = this.agents.find(a => a.key === this.assignee?.key) ?? this.reviewer;
      } catch { this.error = "Could not check installed agents."; }
      finally { this.loading = false; cx.notify(); }
    });
  }

  togglePreset(preset, cx) {
    if (this.busy) return;
    const next = toggleFocusPreset(this.focus.value(), preset.text);
    this.focus.set_value(next);
    this.revision++;
    this.error = null;
    saveStoredFocus(this.key, next);
    cx.notify();
  }

  focusPresets(t, focus, idle) {
    return actions().id("review-focus-presets").children(FOCUS_PRESETS.map(preset => {
      const active = hasFocusPreset(focus, preset.text);
      const id = `review-preset-${preset.id}`;
      const tip = `${active ? "Remove" : "Add"} focus: ${preset.text}`;
      return h_flex().id(id).h(22).px(7).flex_none().items_center().justify_center()
        .rounded(t.glass ? 11 : 5).border(1)
        .border_color(active ? t.accent : t.border)
        .bg(active ? t.selected : (t.glass?.raised ?? t.raised))
        .text_size(11).font_semibold().text_color(!idle ? t.dim : active ? t.accent : t.muted)
        .role("button").accessibility_label(tip).tooltip(tip).aria_selected(active).disabled(!idle)
        .when(idle && !!t.glass, el => t.glass.shine(el, id, 11))
        .when(idle, el => el.cursor_pointer().hover(s => s.bg(active ? t.selected : t.hover).text_color(active ? t.accent : t.foreground)))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); if (idle) this.togglePreset(preset, cx); })
        .child(preset.label);
    }));
  }

  // Use the Files popup's keyboard navigation, icons and checked selection.
  picker(panel, t, role, label) {
    const center = this.center, form = center.form;
    const agent = this[role], list = role === "writer" ? this.writers : this.agents;
    const id = `review-${role}`, tip = `${label}: ${agent.name}`;
    return h_flex().id(id).h(28).px(7).gap(5).flex_none().max_w(200).items_center().rounded(t.glass ? 11 : 6)
      .bg(t.glass?.raised ?? t.raised).border(1).border_color(t.border).text_size(11.5).font_semibold()
      .role("button").accessibility_label(tip).tooltip(tip).disabled(!!this.busy)
      .when(!this.busy && !!t.glass, el => t.glass.shine(el, id, 11))
      .when(!this.busy, el => el.cursor_pointer().hover(s => s.bg(t.hover)))
      .on_click((_e, cx) => {
        if (this.busy) return;
        panel.menu(list.map(a => ({ label: a.name, check: a.key === agent.key,
          agent: a.icon ? { icon: a.icon, tint: !!a.tint } : null,
          run: () => {
            if (this.busy || panel.tab !== "review" || center !== this.center || center.form !== form) return;
            this[role] = a;
            if (role === "assignee") {
              if (center.form) center.form.agent = a;
            } else localStorage.setItem(preference(role), a.key);
            this.error = null;
          },
        })), cx, 240, label.toUpperCase());
      })
      .child(div().flex_none().text_size(10.5).text_color(t.muted).child(label))
      .when(!!agent.icon, el => el.child(writerIcon(agent, t.foreground)))
      .child(div().min_w(0).truncate().child(agent.name))
      .child(svg(icon("chevron-down")).size(12).flex_none().text_color(t.muted));
  }

  // All sends, imports and saved decisions share the same Git and UI checks.
  start(cx, panel, snapshot, { role, action, after, launch } = {}) {
    const { root, branch, head, space, task, focus, center, state, current } = snapshot;
    const generating = role === "writer";
    const agent = launch?.agent ?? snapshot[role];
    const prompt = launch?.task ?? task;
    const valid = () => current() && (!role || this[role] === agent) &&
      (!launch || ((launch.boss || this.assignee === agent) && launch.editor.value() === prompt));
    if (this.busy || !valid() || (role && !agent) || (agent && !generating && !prompt.trim())) return;
    const { cwd } = panel.location();
    this.busy = role || (launch ? "assignee" : "saving");
    this.error = null;
    cx.notify();
    cx.spawn(async cx => {
      let launched = false;
      try {
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on: null });
        if (!valid() || top.code !== 0 || top.stdout.replace(/\n$/, "") !== root)
          throw new Error("Repository or prompt changed. Check the target and try again.");
        if (generating) {
          const input = await writerInput(root, focus, branch);
          if (!valid()) throw new Error("The draft changed. Generate again when ready.");
          const text = await generatePrompt(agent, input, valid);
          if (!valid() || input !== await writerInput(root, focus, branch) || !valid())
            throw new Error("Draft or Git changes moved during generation. Your text was kept.");
          this.prompt.set_value(text);
          this.prompt.set_selected_range({ start: 0, end: 0 });
          center.id = null;
          return;
        }

        const id = role === "reviewer" && center.tracked(task);
        if (id) {
          if (center.base !== head) throw new Error("HEAD changed. Start a new report for this revision.");
          action = { type: "start", kind: "review", id, agent: agent.name };
        }
        const time = new Date().toISOString();
        const next = action && [action].flat().reduce((prev, step) =>
          apply(prev, { ...step, time, head: step.originalHead ?? head }), state);
        if (next) this.store.check(center.key, next);
        await checkReviewTarget(root, branch);
        if (!valid()) throw new Error("Review target or draft changed. Nothing was sent or saved.");
        if (launch?.boss) {
          await sendBoss(root, space, prompt, valid, branch, action.id, action.ids);
        } else if (agent) {
          // Never append instructions or use hire flags. Only send visible text.
          run("tab.new", { space, folder: root, name: `Review · ${agent.name}`, ...reviewerLaunch(agent, prompt) });
          launched = true;
        }
        if (next) {
          const saved = this.store.save(center.key, next);
          if (!saved.warning && ["import", "cancel"].includes(action.type))
            center.replies.forget(cx, state.runs.filter(r => r.id === action.id), space, root);
        }
        if (id) {
          center.finishReview(this, task);
          center.findings = true;
          center.page = 0;
        }
        after?.(cx);
        center.revision++;
      } catch (e) {
        if (this.center === center) this.error = String(e?.message || "Could not complete the review action.");
      } finally {
        // tab.new returns before the tab appears. Ignore a double click.
        if (launched) cx.timer.after(1200, cx => { this.busy = null; cx.notify(); });
        else this.busy = null;
        cx.notify();
      }
    });
  }

  render(panel, t) {
    const c = { ...ink(), glass: t.glass };
    const space = spaces().find(s => s.active);
    const body = v_flex().id("office-review").flex_1().min_h(0).overflow_y_scrollbar().p(8).gap(8);
    const text = (message, color = t.muted) => div().flex_none().text_size(11.5).text_color(color)
      .child(message.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, " "));
    if (!space || space.machine || panel.location().on) return body.child(text("Open a local Space and Git repository to review changes."));
    if (panel.error) return body.child(text(panel.error, t.ansi1));
    if (!panel.root || !panel.draftTarget || this.target !== panel.draftTarget || this.space !== space.id)
      return body.child(text(panel.loading ? "Finding the repository…" : "Open a Git repository to review changes."));

    const { root, contextVersion, draftTarget, branch } = panel;
    const { writer, reviewer, revision, center } = this;
    const task = this.prompt.value(), focus = this.focus.value(), serial = center.revision;
    const ref = branch.head || branch.oid?.slice(0, 7) || "HEAD", head = branch.oid ?? "(initial)";
    const entry = this.store.get(center.key), state = entry.state;
    const spaceId = space.id;
    const sameTarget = () => panel.tab === "review" && !panel.busy && !panel.error && !panel.on && panel.root === root &&
      panel.contextVersion === contextVersion && panel.contextKey() === panel.context && panel.draftTarget === draftTarget &&
      panel.branch?.oid === branch.oid && this.center === center &&
      spaces().some(s => s.active && !s.machine && s.id === spaceId);
    const current = () => sameTarget() && center.revision === serial && entry.state === state &&
      this.revision === revision && this.prompt.value() === task && this.focus.value() === focus;
    const snapshot = { root, branch, head, space: spaceId, writer, reviewer, task, focus, center, state, current };
    const idle = !this.busy && !panel.busy;
    const btn = (id, label, callback, enabled = true, on = false, tip = label) => button(c, id, label, tip, cx => {
      if (this.busy || !current()) return;
      this.error = center.notice = null;
      try { callback(cx); }
      catch (err) { this.error = String(err.message || err); }
      if (!this.busy) center.revision++;
      cx.notify();
    }, { enabled: idle && enabled, on });
    const field = (id, state, label, multi = false) => div().id(id).flex_none().min_w(0).px(8).py(6).rounded(t.glass ? 10 : 6).border_1()
      .border_color(this.typing === state ? t.accent : t.border).bg(t.tag).cursor_text()
      .child((multi ? Textarea : Input).new(state).accessibility_label(label).w_full().text_size(12).text_color(t.foreground));
    const ui = { view: this, panel, c, t, state, entry, head, ref, task, idle, text, field, btn, root,
      ocrScope: () => sameTarget() && center.ocrOpen && !this.busy,
      local: () => spaces().some(s => s.active && !s.machine && s.id === spaceId),
      submit: (cx, action, after, launch) => this.start(cx, panel, snapshot, { action, after, launch }),
      act: (action, cx) => this.start(cx, panel, snapshot, { action, after: () => {
        if (action.type === "dismiss") center.inbox.dismissing = null;
      } }),
    };
    body.child(actions()
      .child(btn("review-analysis", "Agent analysis", () => { center.ocr?.closeSaved(); center.ocrOpen = false; center.findings = false; }, true, !center.ocrOpen && !center.findings))
      .child(btn("review-findings", "Findings", () => { center.ocr?.closeSaved(); center.ocrOpen = false; center.collection.batch = null; center.findings = true; }, true, !center.ocrOpen && !!center.findings))
      .child(btn("review-ocr", "Alibaba OCR", () => {
        center.ocr ??= new OcrView(() => center.revision++);
        center.ocrOpen = true;
      }, true, !!center.ocrOpen)))
      .child(text(`${root.split("/").pop() || root} · ${ref}`).truncate().tooltip(`${root} · ${ref}`));
    if (this.error) body.child(text(this.error, t.ansi1));
    if (center.ocrOpen) return center.ocr.render(body, ui, center.key);
    if (center.findings) return center.render(body, ui);
    if (center.collection.batch) return center.collection.choose(body, ui);
    if (this.loading) body.child(text("Finding installed agents…"));
    else if (writer) body
      .child(this.focusPresets(t, focus, idle))
      .child(field("review-focus", this.focus, "Optional review focus"))
      .child(text("Generate sends your focus, file names and filtered Git diff excerpts to the writer using its quota. Check the prompt before sending."))
      .child(actions().child(this.picker(panel, t, "writer", "Writer"))
        .child(button(c, "review-generate", this.busy === "writer" ? "Generating…" : task.trim() ? "Regenerate prompt" : "Generate prompt",
          `Use ${writer.name} to replace the prompt with a draft based on Git changes`, cx => this.start(cx, panel, snapshot, { role: "writer" }),
          { enabled: idle }).h(28)));
    else body.child(text("Install Antigravity, Claude Code, Pi or Codex to generate a prompt, or write one below."))
      .child(actions().child(button(c, "review-retry", "Retry", "Check installed agents again", cx => this.loadAgents(cx))));
    body.child(text("Full prompt", t.foreground).font_semibold())
      .child(field("review-prompt", this.prompt, "Full review prompt", true));
    center.format(body, ui);
    center.collection.analysis(body, ui, center);
    return body
      .child(text("The reviewer uses normal CLI permissions and quota. It can run commands, edit files and send code to its provider."))
      .child(actions().when(!!reviewer, el => el.child(this.picker(panel, t, "reviewer", "Reviewer")))
        .child(button(c, "review-send", this.busy === "reviewer" ? "Opening…" : "Send to new agent",
          reviewer ? `Start ${reviewer.name} in ${root} with this prompt` : "Install an agent first",
          cx => this.start(cx, panel, snapshot, { role: "reviewer" }),
          { on: true, enabled: !!reviewer && !!task.trim() && idle }).h(30).font_semibold()));
  }
}
