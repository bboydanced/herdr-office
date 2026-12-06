# Herdr Office

An office for your coding agents. Herdr Office is a layout and mod set for
Herdr that turns every space into a project room and every agent into a
member of staff at their own desk: you see who is typing, who is waiting on
you and who has dozed off, and one click takes you to their terminal. One
agent can be the room's Boss — a team lead you give goals to. The Boss
plans, hires other agents (Claude Code, Codex, agy, Gemini, Cursor, Grok,
Pi, OMP — whichever you have installed) into Herdr terminals, follows their
work, checks it at explicit gates, and reports back to you.

![Herdr Office](preview.png)

## What you see

A 300px sidebar (draggable 44–480px) holds the office: a brand band on top,
the Spaces list (each space a room with a door), the Agents list (the staff:
one card per agent with its face, what it is doing, and its state — working,
blocked on you, done, idle), and a footer band. The Boss stands in a band of
its own at the top of its room, with its current goal, its whiteboard plan
and a Stop button. Terminals fill the rest of the window as desks.

Two panels matter most:

- **Office panel** — the room itself: the Boss in its office, hires at their
  desks, speech lines, and the plan whiteboard (`office.plan`) the Boss
  keeps updated: pieces in order, finished ones marked `:ok`.
- **Workflows panel** (`mods/office-workflows`) — while a run is live it
  shows every step as the agent hired for it, with its role, model tier and
  status. With no run it lists the ready-made workflows (below).

Side panels: Files (with a Changes tab — a fork of herdr-git-changes, MIT),
Spaces lobby, tab bar with agent faces, office-styled menus and dialogs.

## The Boss and the workflows

Give the Boss a goal in its room. It works through a playbook
(`mods/office-agents/boss.md`): understand, plan, hire, follow, review,
report. When the goal arrives as (or matches) an issue, it does not invent
a process — it picks a ready-made workflow from `mods/office-workflows`:

- **Bugfix** — reproduce → fix → regression test → review
- **Feature** — scope → build → ui (optional) → tests → review
- **Refactor** — impact map → baseline tests → refactor → review
- **Investigation** — a report only; changes nothing
- **Prompt engineering** — for vague goals: grill (up to five pointed
  questions, through the Boss) → gather context → write the prompt → pick
  the workflow
- **Clean code, Optimize code, Security check** — maintenance workflows,
  run only when you ask
- **Retro & lessons** — collects what went wrong and writes it into the
  project's `LESSONS.md`, one dated rule per lesson, each tagged with the
  layer it binds (harness, loop, graph or memory). Every hire reads
  LESSONS.md before starting work.

Every step names a role (analyst, developer, tester, designer, writer) and
a model tier (fast, mid, strong). The Boss hires by tier with a per-tier
fallback order when a hire cannot start or dies, reuses a finished hire
for the next same-role step, and never runs two working hires in the same
role at once (at most four hires total). A step's gate is a check that can
fail; the Boss runs the check itself rather than trusting a hire's report,
and sends failed work back with structured feedback (FAILED / EXPECTED /
SAW / FENCE / DEAD ENDS). The same failure twice, or three send-backs on
one step, stops the step and escalates to you.

Several Bosses can work at once: run state lives in a registry keyed by
space and Boss, the Workflows panel shows every live run, and a Boss
checks the other runs in its space before hiring — on an area clash it
takes its own git worktree or asks you which run goes first. Worktree
merges always wait for your approval.

## Parts

- `layouts/office.json` (+ `office.png`) — the window layout
- `themes/office-night.json` — the office theme
- `mods/office-agents` — the staff list, the Boss, hiring (Herdr templates),
  the playbook (`boss.md`), jobs and replies
- `mods/office-workflows` — the workflow templates (`lib.js`) and the
  Workflows panel
- `mods/office-chrome`, `office-spaces`, `office-tabs`, `office-files`,
  `office-lobby`, `office-add`, `office-menu`, `office-new-menu`,
  `office-space-new` — the rest of the office's furniture
- `mods/office-browser` — a link handler: cmd-clicked URLs open in
  terminal-browser in a pane beside the click, when it is installed
- Inside `mods/office-agents`: `usage-collect.mjs`, a Node collector that
  reads the Claude Code, Codex and Antigravity session logs on the machine
  and feeds the sidebar's usage meter (tokens and estimated cost today)

## Install

The repository README is the canonical install. The repo ships
`install.sh` (with `--dry-run`, timestamped backups, and an update path
that keeps your `jobs.json`, `replies.json` and `boss.md`); by hand, the
same install is: copy the layout, theme and mods into your Herdr config
and switch layout:

```sh
H=~/.config/herdr-app
cp layouts/office.* "$H/layouts/"
cp themes/office-night.json "$H/themes/"
cp -R mods/* "$H/mods/"
herdr-app do layout.switch '{"name":"office"}'
```

`herdr-app check` must pass for every mod before you switch. Never
overwrite your own files: if you already have a mod or theme called
`office-*`, rename yours first. Updating and uninstalling (including the
files to back up first — `jobs.json`, `replies.json`, `boss.md`) are
spelled out in the README.

## What it runs — read this before installing

- The mods are QuickJS UI code. They make **no network calls of their
  own** and read or write only inside the Herdr config/data folders and
  the shared values Herdr mods use.
- The office's whole point is starting programs: when you (or the Boss)
  hire, Herdr starts the agent CLI you picked, in a terminal, in the
  folder you picked, with the hire flags in `mods/office-agents/lib.js`.
  Those flags skip the agent's own permission prompts (a background hire
  would stall unseen on one), so only hire agents you trust, in projects
  you trust. The Boss itself only runs what its playbook says, and merges
  nothing without your approval.
- Hires run shell commands through `hc` jobs for checks (test runs and the
  like) — the commands come from the workflow's `check` fields and the
  project's own tooling.
- The usage meter's collector (Node) reads the session logs Claude Code,
  Codex and Antigravity already keep on your machine (`~/.claude/projects`,
  `~/.codex/sessions`, `~/.gemini/antigravity-cli/brain`,
  `~/.gemini/antigravity/brain`) every five minutes. It sends nothing
  anywhere.
- The Files panel's Search tab runs ripgrep (`rg`) where the repo lives,
  and its Replace rewrites files in place with perl — only after showing
  you the plan, and only in files git calls clean.
- The browser link handler starts `terminal-browser` (a program you
  install separately) in a pane when you cmd-click a link; without it,
  links open in your system browser as usual.

## Requirements

Herdr (app + herdr-core `hc`) and at least one agent CLI installed where
your spaces live, for the Boss and hires. Everything else ships in the
repo; the Changes panel's fork is included under `mods/office-files/`.
Optional: Node 18+ for the usage meter, ripgrep for the Search tab, and
terminal-browser for in-pane links — each feature quietly steps aside
when its tool is missing.

## Rebuilding from this recipe

This file is the brief an agent can rebuild the office from: the layout
tree in `layouts/office.json` is the source of truth for the window, each
mod's `main.js` header comment states what that mod draws, the workflow
contracts live in `mods/office-workflows/lib.js`, and the Boss's behaviour
is specified end-to-end by `mods/office-agents/boss.md`. The test suites
under `test/` pin the behaviour of both libraries.
