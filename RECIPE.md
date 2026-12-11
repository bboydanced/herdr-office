# Herdr Office

An office for your coding agents. Herdr Office is a layout and mod set for
Herdr that turns every space into a project room and every agent into a
member of staff at their own desk: you see who is typing, who is waiting on
you and who has dozed off, and one click takes you to their terminal. One
agent can be the room's Boss — a team lead you give requests to. The Boss
plans, hires other agents (whichever agent CLIs you have installed) into
Herdr terminals, follows each piece of the work on a whiteboard, checks it
itself, and reports back to you.

When the right panel is open, the active space's work appears as a Task Boss
at the bottom right. Mascots use the pipes to join the fight, line up in
front of the boss, and pause their usual hopping and sparring until it ends.
No team lead is required: overlapping direct agent turns share one fight and take off HP
as they finish. Victory there means the turns ended, not that their output
passed review. For requests sent through the team lead, reviewed pieces
chip away at HP and `office.stage=done` triggers victory. Waiting for you
raises a shield in either mode. The bottom status bar mirrors the boss's
HP and colors without changing the usage indicators. If you kept a custom
`boss.md` on update, add `waiting` and `done` from the bundled playbook for
lead-run requests.

![Herdr Office](preview.png)

## Install

```sh
./install.sh             # --dry-run to see what it would do, --uninstall to remove it
```

It backs up anything it would replace, keeps your own `jobs.json`,
`replies.json` and `boss.md` on update, and switches to the Office layout only
once `herdr-app check` passes for every mod. README.md covers everything the
office shows and does.

## What it runs — read this before installing

- The office starts programs: when you (or the Boss) hire, Herdr starts the
  agent CLI you picked with flags that skip its permission prompts
  (`HIRE_FLAGS` in `mods/office-agents/hiring.js`), so only hire agents you
  trust, in projects you trust. The Boss merges nothing without your approval.
- The mods run git, ripgrep, `hc` and the shell commands the Boss's checks
  name, where your spaces live. Search's Replace writes only into files git
  calls clean, after showing you the plan.
- The usage meter's Node collector reads the session logs Claude Code, Codex
  and Antigravity keep on your machine. For subscription quotas it sends
  Claude Code's OAuth token (from `~/.claude/.credentials.json`) to
  `api.anthropic.com`, and, if you set one up, your QwenCloud console cookie to
  `qwencloud.com`; `OFFICE_USAGE_QUOTA=0` turns both off. No other mod opens a
  network connection of its own.

## Requirements

Herdr (app + herdr-core `hc`) and at least one agent CLI where your spaces
live. Optional: Node 18+ for the usage meter, ripgrep for the Search tab,
terminal-browser for in-pane links — each feature steps aside when its tool is
missing.

## Rebuilding from this recipe

`layouts/office.json` is the window; each mod's `main.js` opens with what it
draws; the Boss's behaviour is `mods/office-agents/boss.md`. `npm test` pins the
libraries and checks these docs against the code.
