# Herdr Office

An office for your coding agents. Herdr Office is a layout and mod set for
Herdr that turns every space into a project room and every agent into a
member of staff at their own desk: you see who is typing, who is waiting on
you and who has dozed off, and one click takes you to their terminal. One
agent can be the room's Boss — a team lead you give requests to. The Boss
plans, hires other agents (whichever agent CLIs you have installed) into
Herdr terminals, follows their work through ready-made workflows (bugfix,
feature, refactor, investigation and more), checks it at gates it runs
itself, and reports back to you.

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
- The mods run git, ripgrep, `hc` and the shell commands a workflow's checks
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
draws; the workflow contracts are `WORKFLOWS` in `mods/office-workflows/lib.js`;
the Boss's behaviour is `mods/office-agents/boss.md`. `npm test` pins the
libraries and checks these docs against the code.
