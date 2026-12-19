# Herdr Office

An office for your coding agents. Herdr Office is a layout and mod set for
Herdr that turns every space into a project room and every agent into a
member of staff at their own desk: you see who is typing, who is waiting on
you and who has dozed off, and one click takes you to their terminal. One
agent can be the room's Boss — a team lead you give requests to. The Boss
plans, hires other agents (whichever agent CLIs you have installed) into
Herdr terminals, follows each piece of the work on a whiteboard, checks it
itself, and reports back to you.

The bottom status bar shows task progress for the active space's Boss request,
including when a worker is waiting for your input. Direct agent turns do not
show this badge. With a custom `boss.md`, add `waiting` and `done` from the
bundled playbook so the lead can report those states explicitly.

![Herdr Office](preview.png)

## What the layout includes

- **Glass** is the default. Open **Settings → Look** to select a wallpaper, tint and terminal darkness. Sidebar contrast follows wallpaper and tint presets, not live image sampling. Aurora and Solid are alternatives.
- **Agent desks and Peek** in Boss and Swarm share one movable terminal window. It includes quick replies, a stop control and mascots. A background terminal can be kept as a tab.
- **Needs you** shows a waiting agent's prompt in Boss and Swarm. Select an option, send text or inspect the terminal. A prompt is checked again before sending.
- **Files** includes Git Changes, history, diffs, editing and project search. **Swarm** adds a shared board and isolated worktrees.

## Install

From the repository root, review the side effects below, then run:

```sh
./install.sh --dry-run   # preview changes
./install.sh             # install or update
```

It excludes local IDE stubs, Python caches and `.DS_Store` from installed mods.
It backs up anything it would replace, keeps your own `jobs.json`,
`replies.json` and `boss.md` on update, and switches to the Office layout only
once `herdr-app check` passes for every mod. Use `--replace` to back up and
overwrite differing companions. `./install.sh --uninstall` removes Office and
its managed companions, shortcuts and `~/.config/office-swarm` data, but leaves
Git worktrees. See the [user guide](docs/office-guide.md) for details.

## What it runs — read this before installing

- The office starts programs: when you (or the Boss) hire, Herdr starts the
  agent CLI you picked with flags that skip its permission prompts
  (`HIRE_FLAGS` in `mods/office-agents/hiring.js`), so only hire agents you
  trust, in projects you trust. The Boss merges nothing without your approval.
- The mods run git, ripgrep, `hc` and the shell commands the Boss's checks
  name, where your spaces live. Search's Replace writes only into files git
  calls clean, after showing you the plan. **Files → Review** lists installed
  agents. **Generate prompt** uses Git status and diff to send your optional
  focus, filtered paths and bounded diff excerpts to a one-shot Antigravity,
  Claude Code, Pi or Codex CLI. Antigravity uses `stream-json` with session-only
  deny rules for commands, files, URLs and MCP. Review uses `mktemp -d` under
  `/tmp`, passes a temporary file on stdin and removes it with `rm` and
  `rmdir`. Filtering may miss secrets.
  **Send to new agent** opens an interactive terminal at the local
  Git root with the displayed prompt as its first message (`agy -i` for
  Antigravity, so the prompt can be visible in process arguments). Each
  agent uses its CLI’s account and quota. Interactive agents can run commands,
  edit files and send code to their providers.
- In [Review Center](docs/office-review.md), **Run reviews** starts each
  selected CLI once at the Git root. It can read files and send code to its
  provider. **Sync PR comments** uses the signed-in GitHub CLI (`gh`) to read
  inline comments on the current pull request. Both actions run on demand.
  Review the results before importing them. **Delegate to Boss** drafts a
  request for the current Space’s Boss. Sending it can lead to hires with
  the permissions above. The Boss keeps its own request history.
  The Boss can return verdicts through the Python helper. Its private local
  cache expires after 24 hours, even with review history saving off. Expired
  files are cleaned up on use. The active Review panel checks for replies
  during refresh. You confirm verdicts before they change finding status.
  **Copy summary** puts Markdown on your clipboard.
- The installer adds the [Office Boss skill](docs/office-boss-skill.md) under
  `~/.agents/skills/office-boss/` and `~/.claude/commands/office-boss.md`.
  The skill leads in the current chat by default; `--send` forwards to the Space's Boss.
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
  `home.qwencloud.com` and `cs-data.qwencloud.com`; `OFFICE_USAGE_QUOTA=0` turns both off. No other mod opens a
  network connection of its own.

For new Office Swarms, coordinate with Claude Code or Codex. Use Claude Code
or Pi for workers and the verifier. Antigravity uses its own Swarm.

## Requirements

Herdr (app + herdr-core `hc`) and at least one agent CLI where your spaces
live. Optional: Node 18+ for the usage meter, ripgrep for the Search tab,
terminal-browser for in-pane links, Python 3 for the Swarm panel (without it
the Swarm tab is hidden and install skips merging its `keys.json` shortcuts) —
each feature steps aside when its tool is missing. Running `./install.sh` from
the repo needs `bash`. The optional Boss skill and review delegation need
Python 3.9+. Only PR comment sync requires an authenticated GitHub CLI.

## Rebuilding from this recipe

Start with `layouts/office.json` and `themes/office-night.json`. Each mod's
`main.js` describes its block. The Boss follows `mods/office-agents/boss.md`.
Run `bash tools/sync-shared.sh` before loading individual mods; QuickJS imports
must stay inside each mod. See the [architecture map](docs/office-architecture.md).

## Contributing

See [AGENTS.md](AGENTS.md) for source ownership, generated files, tests and CI requirements.
