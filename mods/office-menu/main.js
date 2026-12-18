// Office right-click menu: Herdr's own menu items on an office card. The
// office's mods open it for a pane, a tab or a space, and the office layout
// names it its terminal_menu. Opened as a popup with
// props { tab: "pane" | "tab" | "space" | "global", target }.
// Other surfaces: { surface: "add", mode, ... } or { surface: "new" }.
// ↑/↓ move, Enter runs, Esc closes. An item is [label, command, args, optional parent];
// a command "worktree" opens the worktree dialog instead.
//
// Modified from Herdr's `menu` mod for the office (the items are Herdr's).
// Upstream: https://github.com/herdrdev/herdr-app (Apache-2.0).

import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, appHome, closeOverlay, exec, hc, keys, knownAgents, openOverlay, panes, props, readTextFile, run, setShared, shared, spaces, terminals, window } from "herdr";
import { LAMP, caption, card, ink, keyTag, line, rule } from "./card.js";
import { lobbyTabs } from "./lobby.js";
import { panelGlass } from "./glass.js";

const WIDTH = 230;
const DEFAULT_REPLIES = ["continue", "run the tests", "commit it", "explain what you changed"];

function parseReplies(text) {
  try {
    const list = JSON.parse(text);
    const clean = Array.isArray(list) ? list.filter((s) => typeof s === "string" && s.trim()).map((s) => s.trim()) : [];
    return clean.length ? clean : DEFAULT_REPLIES;
  } catch {
    return DEFAULT_REPLIES;
  }
}

function quickReplyAgent(terminal, allTerms) {
  if (!terminal) return false;
  const agent = (agents() ?? []).find((a) => a.address === terminal);
  if (agent) return agent.status !== "blocked";
  const term = allTerms.find((t) => t.address === terminal);
  return Boolean(term?.program?.agent && term.status !== "blocked");
}

// Where a space is now: its first terminal's live folder, else where it was made.
function place(s) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return panes().find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}

// A space's checkout: "main" (a repo's own), "linked" (a worktree), or null.
async function checkout(folder, on) {
  const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: folder, on });
  const common = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: folder, on });
  if (top.code !== 0 || common.code !== 0) return null;
  return common.stdout.trim() === `${top.stdout.trim()}/.git` ? "main" : "linked";
}

function items(p, git, replies = DEFAULT_REPLIES) {
  p = p ?? {};
  const tg = p.target ?? {};
  switch (p.tab) {
    case "pane": {
      // A kept sub-agent can go back under its parent, still running.
      const all = terminals();
      const term = all.find((t) => t.address === tg.terminal);
      const parent = term?.parent && all.find((t) => t.address === term.parent);
      // Once they go to the program, Shift+right-click still opens this menu.
      const toProgram = term?.labels?.["herdr.right-click"] === "program";
      // A terminal shown outside a tab (a layout terminal block, a window) has
      // no pane to split, zoom or close: its pane is the block's id.
      const inTab = panes().some((pane) => pane.pane === tg.pane);
      const quickReplies = quickReplyAgent(tg.terminal, all)
        ? (replies ?? DEFAULT_REPLIES).map((text) => [text, "quick.reply", { terminal: tg.terminal, text }])
        : [];
      return [
        ...(inTab
          ? [
              ["Split right", "pane.split", { direction: "right", pane: tg.pane }],
              ["Split down", "pane.split", { direction: "down", pane: tg.pane }],
              ["Zoom", "pane.zoom", { pane: tg.pane }],
            ]
          : []),
        ...(term
          ? [
              toProgram
                ? ["Use Herdr right-click menu", "terminal.right_click", { terminal: term.address, to: "menu" }]
                : ["Send right-clicks to pane", "terminal.right_click", { terminal: term.address, to: "program" }],
            ]
          : []),
        ...(parent ? [[`Send back to ${parent.name || parent.address}`, "terminal.park", { terminal: term.address }, parent.address]] : []),
        ...quickReplies,
        ...(inTab ? [["Close pane", "pane.close", { pane: tg.pane }]] : []),
      ];
    }
    case "tab": {
      const space = spaces().find(s => s.id === tg.space);
      const lobbies = lobbyTabs(panes());
      const ids = (space?.tabs ?? []).filter(t => !lobbies.has(t.id)).map(t => t.id);
      const at = ids.indexOf(tg.id);
      if (at < 0) return [];
      const batch = (label, scope, targets) => [label, "tabs.close", { scope, ids: targets }];
      return [
        ["Rename", "tab.rename", { id: tg.id }],
        ["New tab", "tab.new", { space: tg.space }],
        ["Close", "tab.close", { id: tg.id }],
        ...(ids.length > 1 ? [batch("Close others", "others", ids.filter(id => id !== tg.id))] : []),
        ...(at > 0 ? [batch("Close to the left", "left", ids.slice(0, at))] : []),
        ...(at < ids.length - 1 ? [batch("Close to the right", "right", ids.slice(at + 1))] : []),
        ...(ids.length > 1 ? [batch("Close all", "all", ids)] : []),
      ];
    }
    case "space":
      return [
        ["Rename", "space.rename", { id: tg.id }],
        ...(git ? [["New worktree", "worktree", { space: tg.id, action: "new" }], ["Open worktree", "worktree", { space: tg.id, action: "open" }]] : []),
        ...(git === "linked" ? [["Remove worktree", "worktree", { space: tg.id, action: "remove" }]] : []),
        ["Close", "space.close", { id: tg.id }],
      ];
    default:
      return [
        ["New space", "space.new", {}],
        ["Keybinds", "app.help", {}],
        ["Theme: graphite", "app.theme", { name: "graphite" }],
        ["Theme: ink", "app.theme", { name: "ink" }],
        ["Theme: moss", "app.theme", { name: "moss" }],
        ["Theme: atom one dark", "app.theme", { name: "atom-one-dark" }],
      ];
  }
}

// What the card's tab says: what was clicked, and its name when it has one.
function title(p) {
  const tg = p?.target ?? {};
  const named = (kind, name) => (name ? `${kind} · ${name}` : kind);
  switch (p?.tab) {
    case "pane": {
      const term = terminals().find((t) => t.address === tg.terminal);
      return named("DESK", term?.name || term?.program?.name || "");
    }
    case "tab": {
      const tab = spaces().flatMap((s) => s.tabs ?? []).find((c) => c.id === tg.id);
      return named("TAB", tab?.name ?? "");
    }
    case "space":
      return named("SPACE", spaces().find((s) => s.id === tg.id)?.name ?? "");
    default:
      return "OFFICE";
  }
}

function menuIcon(command) {
  if (command === "cancel") return "mods/workspace-chrome/x.svg";
  if (command === "quick.reply") return "mods/office-swarm/send.svg";
  const name = command.endsWith(".close") ? "x" : command.endsWith(".rename") ? "square-pen" : command.endsWith(".new") ? "plus" : command === "worktree" ? "git-branch" : command === "app.help" ? "terminal" : command === "app.theme" ? "settings" : command === "pane.split" ? "panel-right" : command === "pane.zoom" ? "square" : "terminal";
  return `mods/workspace-chrome/${name}.svg`;
}

// The key bound to a command, for the tag on the right.
function shortcut(name, args, bindings) {
  // `pane.split:right` binds pane.split with { direction: "right" }.
  const value = args && Object.values(args)[0];
  const specific = `${name}:${value}`;
  const k = bindings.find((b) => b.action === name || b.action === specific);
  return k ? k.keys : "";
}

// The Git probe and terminal list can change between paint and activation.
// The parent is part of Send back's identity, never a command argument.
const actionKey = ([, command, args, parent]) => JSON.stringify([command, args, parent]);
const closes = (it) => it[1].endsWith(".close");

const agentIcon = (program) => {
  if (!program?.icon) return div().size(14).flex_none();
  return (program.tint ? svg(program.icon).text_color(ink().text) : image(program.icon)).size(14).flex_none();
};

// Tab launcher adapted from Herdr new-menu (Apache-2.0).
// The last agents each machine reported, shown at once while knownAgents() checks again
// (the same key as Herdr's new-menu, so both start from what either saw).
const KNOWN = "new-menu.agents";

function formattedShortcut(name) {
  const k = keys().find((b) => b.section === "global" && b.action === name);
  if (!k?.keys.trim()) return "";
  const mac = window()?.platform === "macos";
  const names = mac ? { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘", fn: "fn" } : { ctrl: "Ctrl", alt: "Alt", shift: "Shift", cmd: "Super", fn: "Fn" };
  const alias = { secondary: mac ? "cmd" : "ctrl", super: "cmd", win: "cmd" };
  return k.keys.trim().split(/\s+/).map((stroke) => {
    const parts = stroke.split("-");
    let key = parts.pop();
    if (key === "") { key = "-"; parts.pop(); }
    const held = new Set(parts.map((m) => alias[m.toLowerCase()] ?? m.toLowerCase()));
    if (/^[A-Z]$/.test(key)) held.add("shift");
    const label = key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1).toLowerCase();
    return [...Object.keys(names).filter((m) => held.has(m)).map((m) => names[m]), label].join(mac ? "" : "+");
  }).join(" ");
}

function menuRow(glass, id, mark, label, action, hint, style) {
  return line(h_flex().id(id), { ...style, glass, id })
    .on_click((_e, cx) => { if (style?.enabled !== false) action(cx); })
    .child(mark)
    .child(div().flex_1().min_w(0).truncate().child(label))
    .when(Boolean(hint), (el) => el.child(keyTag(hint, glass)));
}

export default class OfficeMenu extends View {
  init(_props, cx) {
    this.surface = props()?.surface;
    if (this.surface === "add") return this.initAdd(cx);
    if (this.surface === "new") return this.initNew(cx);
    this.initContext(cx);
  }

  render() {
    this.glass = panelGlass(this);
    if (this.surface === "add") return this.renderAdd();
    if (this.surface === "new") return this.renderNew();
    return this.renderContext();
  }

  initContext(cx) {
    this.selected = null;
    this.repo = null;
    this.reframed = false;
    this.replies = DEFAULT_REPLIES;
    this.handle = cx.focus_handle();
    this.handle.focus();
    const p = props();
    if (p?.tab === "pane" && p.target?.terminal) {
      cx.spawn(async (cx) => {
        const text = await readTextFile(`${appHome()}/mods/office-agents/replies.json`).catch(() => null);
        this.replies = parseReplies(text);
        cx.notify();
      });
    }
    const space = p?.tab === "space" && spaces().find((s) => s.id === p.target?.id);
    const folder = space && place(space);
    if (folder) {
      const repo = { id: space.id, machine: space.machine, folder };
      this.repo = repo;
      cx.spawn(async (cx) => {
        repo.kind = await checkout(folder, repo.machine).catch(() => null);
        cx.notify();
      });
    }
  }

  contextItems(p) {
    const repo = this.repo;
    // A Space can keep its ID while its live folder or machine changes.
    const space = repo?.kind && p?.tab === "space" && repo.id === p.target?.id &&
      spaces().find((s) => s.id === repo.id);
    const list = items(p, space && space.machine === repo.machine && place(space) === repo.folder ? repo.kind : null, this.replies);
    if (!this.confirming) return list;
    // Never widen a confirmed set after a tab opens, moves or becomes a lobby.
    const batch = list.find(it => actionKey(it) === this.confirming);
    const cancel = ["Cancel", "cancel", {}];
    if (!batch) return [cancel];
    const count = batch[2].ids.length;
    return [cancel, [`Close ${count} ${count === 1 ? "tab" : "tabs"}`, "confirmed.close", batch[2]]];
  }

  choose(key, cx) {
    const it = this.contextItems(props()).find((item) => actionKey(item) === key);
    if (!it) return;
    if (it[1] === "tabs.close") {
      this.confirming = key;
      this.selected = null;
      cx.notify();
      return;
    }
    if (it[1] === "quick.reply") {
      hc(["send", it[2].terminal, "--", it[2].text]).catch(() => null);
      closeOverlay(props()?.overlay);
      return;
    }
    closeOverlay(props()?.overlay);
    if (it[1] === "cancel") return;
    if (it[1] === "confirmed.close") {
      for (const id of it[2].ids) run("tab.close", { id, confirmed: true });
      return;
    }
    if (it[1] === "worktree") openOverlay({ mod: "worktree", kind: "dialog", ...(it[2].action === "open" ? { width: 560, height: 480 } : { width: 440, height: 260 }), props: it[2] });
    else run(it[1], it[2]);
  }

  renderContext() {
    const p = props();
    // Herdr opens a terminal_menu with its frame: open again without it, so
    // the card is all there is. The office's own mods open it frameless.
    if (p?.tab === "pane" && !p.frameless) {
      if (!this.reframed) {
        this.reframed = true;
        const height = quickReplyAgent(p.target?.terminal, terminals()) ? 380 : 260;
        openOverlay({ mod: "office-menu", kind: "popup", frame: "none", at: "pointer", width: WIDTH, height, props: { tab: p.tab, target: p.target, frameless: true } });
        closeOverlay(p.overlay);
      }
      return div();
    }
    const list = this.contextItems(p);
    if (!list.length) { closeOverlay(p.overlay); return div(); }
    const ids = list.map(actionKey);
    this.selected ??= ids[0];
    const c = ink();
    const bindings = keys().filter((b) => b.section === "global");
    const rows = list.flatMap((it, i) => [
      ...(i > 0 && ((closes(it) && !closes(list[i - 1])) || it[1] === "app.help" || (it[1] === "app.theme" && list[i - 1][1] !== "app.theme") || (it[1] === "quick.reply" && list[i - 1][1] !== "quick.reply")) ? [rule(this.glass)] : []),
      ...(it[1] === "quick.reply" && (i === 0 || list[i - 1][1] !== "quick.reply") ? [caption("QUICK REPLY")] : []),
      menuRow(this.glass, `mi-${ids[i]}`, svg(menuIcon(it[1])).size(13).flex_none().text_color(closes(it) ? c.red : c.dim),
        it[0], cx => this.choose(ids[i], cx), it[1] === "tabs.close" ? String(it[2].ids.length) : shortcut(it[1], it[2], bindings), { on: ids[i] === this.selected, danger: closes(it) }),
    ]);
    if (this.confirming) rows.unshift(caption(list.length > 1 ? "RUNNING TERMINALS WILL END" : "TABS CHANGED · TRY AGAIN"));
    return v_flex()
      .id("office-menu")
      .track_focus(this.handle)
      .w_full()
      .min_h(0)
      .on_key_down((e, cx) => {
        if (e.key === "down" || e.key === "up") {
          if (!ids.length) return;
          const at = ids.indexOf(this.selected);
          const next = e.key === "down" ? at + 1 : (at < 0 ? 0 : at) - 1;
          this.selected = ids[(next + ids.length) % ids.length];
        } else if (e.key === "enter") this.choose(this.selected, cx);
        else if (e.key === "escape") closeOverlay(p.overlay);
        else return;
        cx.notify();
      })
      .child(card("office-menu-card", title(p), rows, this.glass));
  }

  initAdd(cx) {
    const p = props() ?? {};
    this.dir = "right";
    this.agents = null; // null: still asking
    cx.spawn(async (cx) => {
      try {
        const known = await knownAgents(p.machine ? { on: p.machine } : undefined);
        this.agents = (known ?? []).filter((a) => a.installed && Array.isArray(a.run) && a.run.length > 0);
      } catch {
        this.agents = [];
      }
      cx.notify();
    });
  }

  // There first, so what opens is in view: its space, its tab (a desk: its pane,
  // since terminal.open opens beside the focused one), then the new terminal.
  startAdd(argv) {
    const p = props() ?? {};
    if (p.space) run("space.select", { id: p.space });
    if (p.mode === "pane") {
      if (p.tab) run("tab.select", { id: p.tab });
      if (argv) {
        run("pane.focus", { pane: p.pane });
        run("terminal.open", { argv, place: this.dir, ...(p.cwd ? { folder: p.cwd } : {}) });
      } else {
        run("pane.split", { direction: this.dir, pane: p.pane });
      }
    } else {
      run("tab.new", { ...(p.space ? { space: p.space } : {}), ...(argv ? { argv } : {}) });
    }
    if (p.overlay) closeOverlay(p.overlay);
  }

  renderAdd() {
    const p = props() ?? {};
    const desk = p.mode === "pane";
    const c = ink();
    // Which way the new desk goes: two buttons, the chosen one highlighted and lamp-edged.
    const way = (dir, label) => {
      const on = this.dir === dir;
      const g = this.glass;
      return div().id(`dir-${dir}`).flex_1().h(24).flex().items_center().justify_center().text_size(11.5)
        .border(1).border_color(g ? (on ? g.focus : g.edge) : (on ? LAMP : c.edge)).text_color(on ? c.text : c.dim)
        .bg(g ? (on ? g.selected : g.raised) : (on ? c.pick : c.tag)).when(on, (el) => el.font_semibold())
        .when(!!g, el => g.shine(el, `dir-${dir}`))
        .cursor_pointer().hover((s) => s.bg(g ? (on ? "#ded4ff38" : g.hover) : (on ? c.pick : c.hover)))
        .on_click((_e, cx) => { this.dir = dir; cx.notify(); })
        .child(label);
    };
    const rows = [
      ...(p.where ? [div().px(10).pt(2).pb(4).flex_none().truncate().text_size(11).text_color(c.dim).child(p.where)] : []),
      ...(desk ? [h_flex().px(10).pb(6).gap(5).flex_none().child(way("right", "→ Split right")).child(way("down", "↓ Split down"))] : []),
      rule(this.glass),
      menuRow(this.glass, "add-terminal", svg("mods/office-chrome/terminal.svg").size(14).flex_none().text_color(c.dim), "Terminal", () => this.startAdd(null), "shell"),
      caption("OR AN AGENT"),
      ...(this.agents === null ? [div().h(28).px(10).flex().items_center().text_size(11.5).text_color(c.dim).child("Looking for agents…")] : []),
      ...(this.agents ?? []).map((a, i) => menuRow(this.glass, `add-agent-${i}`, agentIcon(a), a.name, () => this.startAdd(a.run), a.run[0])),
    ];
    return v_flex().w_full().min_h(0).child(card("office-add-card", desk ? "ADD A DESK" : "NEW TAB", rows, this.glass));
  }

  initNew(cx) {
    const space = spaces().find((s) => s.active);
    const machine = space?.machine;
    this.launchSpace = space?.id;
    this.launchMachine = machine;
    const where = machine ?? "";
    this.agents = shared(KNOWN)?.[where] ?? [];
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.spawn(async (cx) => {
      try {
        this.agents = await knownAgents({ on: machine });
        setShared(KNOWN, { ...shared(KNOWN), [where]: this.agents });
      } catch { this.failed = true; }
      cx.notify();
    });
  }

  // A cached or pending agent list belongs to the original machine. Dismiss
  // on a context change, including callbacks queued before the next paint.
  currentLauncher(space) {
    if (this.stale) return false;
    if (space?.id === this.launchSpace && space?.machine === this.launchMachine) return true;
    this.stale = true;
    closeOverlay(props().overlay);
    return false;
  }

  launch(action) {
    if (!this.currentLauncher(spaces().find((s) => s.active))) return;
    closeOverlay(props().overlay);
    action();
  }

  newRow(id, icon, name, action, hint = "", enabled = true) {
    return menuRow(this.glass, id, icon, name, () => this.launch(action), hint, { enabled });
  }

  renderNew() {
    const space = spaces().find((s) => s.active);
    if (!this.currentLauncher(space)) return div();
    const installed = this.agents.filter((a) => a.installed);
    const choices = this.failed ? installed : [...installed, ...this.agents.filter((a) => !a.installed).slice(0, 2)];
    const c = ink();
    const folder = () => panes().find((p) => p.focused)?.cwd;
    const branch = svg("mods/office-chrome/branch.svg").size(13).flex_none().text_color(c.dim);
    const rows = [
      this.newRow("terminal", svg("mods/office-chrome/terminal.svg").size(13).flex_none().text_color(c.dim), "Terminal",
        () => run("tab.new", { space: space?.id }), formattedShortcut("tab.new")),
      caption("START AN AGENT"),
      v_flex().id("office-new-agents").flex_none().h(Math.min(308, Math.max(1, choices.length + (this.failed ? 1 : 0)) * 28)).overflow_y_scrollbar()
        .children(choices.map((a, i) => this.newRow(`agent-${a.key}`,
          (a.tint ? svg(a.icon).text_color(c.text) : image(a.icon)).size(13).flex_none(), a.name,
          () => run("tab.new", { name: a.name, space: space?.id, argv: a.run }),
          a.installed ? (i < 9 ? String(i + 1) : "") : "not installed", a.installed)))
        .when(this.failed || this.agents.length === 0, (el) => el.child(div().h(28).px(10).flex().items_center().text_size(11.5)
          .text_color(c.dim).child(this.failed ? "Could not check installed agents" : "Checking installed agents…"))),
      rule(this.glass),
      this.newRow("space", svg("mods/office-chrome/plus.svg").size(13).flex_none().text_color(c.dim), "New space", () => run("space.new"), formattedShortcut("space.new")),
      this.newRow("worktree", branch, "New worktree…", () => openOverlay({ mod: "worktree", kind: "dialog", width: 460, height: 280, props: { space: space?.id, folder: folder(), action: "new" } }), "", Boolean(space)),
      this.newRow("worktree-open", svg("mods/office-chrome/branch.svg").size(13).flex_none().text_color(c.dim), "Open worktree…", () => openOverlay({ mod: "worktree", kind: "dialog", width: 560, height: 480, props: { space: space?.id, folder: folder(), action: "open" } }), "", Boolean(space)),
    ];
    return v_flex().id("office-new-menu").w_full().min_h(0).track_focus(this.handle)
      .on_key_down((e) => {
        if (e.key === "escape") return closeOverlay(props().overlay);
        if (e.modifiers.control || e.modifiers.platform || e.modifiers.alt) return;
        const agent = /^[1-9]$/.test(e.key) ? installed[Number(e.key) - 1] : null;
        if (!agent) return;
        this.launch(() => run("tab.new", { name: agent.name, space: space?.id, argv: agent.run }));
      })
      .child(card("office-new-card", space?.name ? `NEW TAB · ${space.name}` : "NEW TAB", rows, this.glass));
  }
}
