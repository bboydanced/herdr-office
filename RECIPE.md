# Herdr Office

An office for your coding agents. Herdr Office is a layout and mod set for
Herdr that turns every space into a project room and every agent into a
member of staff at their own desk: you see who is typing, who is waiting on
you and who has dozed off, and one click takes you to their terminal. One
agent can be the room's Boss — a team lead you give requests to. The Boss
plans, hires other agents (whichever agent CLIs you have installed) into
Herdr terminals, follows each piece of the work on a whiteboard, checks it
itself, and reports back to you.

When the right panel is open, the active space's team lead request appears as a Task Boss
at the bottom right. Mascots use the pipes to join the fight, line up in
front of the boss, and pause their usual hopping and sparring until it ends.
Direct agent turns don't trigger a fight. Reviewed pieces chip away at HP
and `office.stage=done` triggers victory. Waiting for you raises a shield.
The bottom status bar mirrors the boss's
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
- The Swarm panel (`office-swarm`) needs Python 3: it runs `python3` on
  `mods/office-swarm/swarm.py`, which keeps data in `~/.config/office-swarm`,
  creates git worktrees under Herdr's worktrees directory, writes
  `.office-swarm/` handoff docs (ignored through `.git/info/exclude`), and
  starts agent terminals with `hc`. `./install.sh` also copies its four
  companion files (`~/.agents/skills/office-swarm/SKILL.md`,
  `~/.gemini/config/skills/office-swarm/SKILL.md`,
  `~/.pi/agent/extensions/office-swarm.ts` and
  `~/.claude/commands/office-swarm.md`) and merges its shortcuts into Herdr's
  `keys.json`.
- The usage meter's Node collector reads the session logs Claude Code, Codex
  and Antigravity keep on your machine. For subscription quotas it sends
  Claude Code's OAuth token (from `~/.claude/.credentials.json`) to
  `api.anthropic.com`, and, if you set one up, your QwenCloud console cookie to
  `qwencloud.com`; `OFFICE_USAGE_QUOTA=0` turns both off. No other mod opens a
  network connection of its own.

For new Office Swarms, coordinate with Claude Code or Codex. Use Claude Code
or Pi for workers and the verifier. Antigravity uses its own Swarm.

## Requirements

Herdr (app + herdr-core `hc`) and at least one agent CLI where your spaces
live. Optional: Node 18+ for the usage meter, ripgrep for the Search tab,
terminal-browser for in-pane links, Python 3 for the Swarm panel (without it
the Swarm tab is hidden and install skips merging its `keys.json` shortcuts) —
each feature steps aside when its tool is missing. Running `./install.sh` from
the repo needs `bash`.

## Rebuilding from this recipe

`layouts/office.json` is the window; each mod's `main.js` opens with what it
draws; the Boss's behaviour is `mods/office-agents/boss.md`. `npm test` pins the
libraries and checks these docs against the code.

## Contributing

Run `npm test` (Node 22+, git, perl, python3): it runs the Node tests
(`test/*.test.mjs`), the Swarm mod self-test (`tests/test_mod.mjs`) and the
Python Swarm tests (`tests/test_*.py`). Mods run in Herdr's QuickJS and cannot
import outside their own folder. Edit shared helpers in `mods/office-agents/`
and run `bash tools/sync-shared.sh` before checking a mod directly. Installation
and `npm test` generate the local copies automatically. `test/docs.test.mjs`
pins paths, identifiers, tables, disclosure and mod boundaries in the docs.
Update README for user-visible mod changes (CI checks docs are touched); Boss
changes touch `mods/office-agents/boss.md`, `hiring.js` (`HIRE_FLAGS`,
`HIRE_RULES`, `bossBrief`), README and tests. Keep vendored copies and their
upstream provenance recorded in `NOTICE` and `UPSTREAM.md`.
