# Herdr Office

See which coding agents are working, which need a decision, and what changed in Git without leaving Herdr. Each Space is a project room. Click a desk to open its live terminal, or ask a Boss to coordinate a team.

![Herdr Office](preview.png)

[User guide](docs/office-guide.md) · [Boss skill](docs/office-boss-skill.md) · [Architecture](docs/office-architecture.md) · [Recipe](RECIPE.md) · [Contributing](AGENTS.md)

## Install or update

You need Herdr (app and `hc`), Bash, and an agent CLI where your projects live. From the repository root:

```sh
./install.sh --dry-run   # preview changes
./install.sh             # install or update
```

**Use trusted projects only.** Hired agents can run commands without asking for permission. Review the [hire commands](#agent-permissions) and [data access](#data-access) below before installing.

The installer skips editor stubs and Python caches in mod folders. It backs up replaced files, preserves `jobs.json`, `replies.json` and `boss.md` on update, and switches layouts only after the mod checks pass. Use `--replace` only to back up and overwrite customized agent companions.

Optional tools include Python 3 for Swarm and shortcut installation, Python 3.9+ for the Boss skill and review delegation, GitHub CLI (`gh`) for PR comments, Node 18+ for usage, ripgrep for Search, and terminal-browser for in-pane links.

## Start here

- **Spaces and agents:** Open a project in Spaces. Click an agent in the sidebar to go to its terminal. Click a desk or use **Peek** in Boss or Swarm to open the same movable window. Picking another agent replaces its contents.
- **Needs you:** Read the prompt, select a numbered answer or send text. Use **Inspect** to see the live terminal if the prompt is unclear. [Response controls](docs/office-guide.md#needs-you)
- **Boss:** Choose a Space and give its Boss a request. **Task progress** shows Working, Waiting, Paused and Done for the active Space's Boss request, not ordinary agent turns. [Boss workflow](docs/office-guide.md#the-boss)
- **Swarm:** Use a shared board and separate worktrees. Claude Code or Codex coordinates; Claude Code or Pi can work or verify. [Roles](docs/office-guide.md#office-swarm-roles)
- **Files:** Open diffs and history, edit files or search the project. [Files and Git](docs/office-guide.md#files-and-git)
- **Review Center** — Open **Files → Review** to ask one agent or run a **Parallel review**. In **Findings**, preview reports, sync PR comments or delegate fixes to the Space’s Boss. Choose **Preview verdicts** to inspect the returned evidence before confirming it. **Alibaba OCR** can browse and compare local OCR sessions or import native review JSON without starting a review. [Review walkthrough](docs/office-review.md)
- **Mascots:** Hover to see a mascot’s personality and best friend. Rest the pointer near its head for a nuzzle or hold to pet it, even while moving or stacked. With pixel effects on, neighbours can hug, nap together or open tiny laptops in the Garden while agents work. [Mascot controls](docs/office-guide.md#mascots)
- **Appearance:** Click **◐** beside Search or open **Settings → Look**. Glass is the default. Pick a wallpaper, tint and terminal darkness, or switch to Aurora or Solid. [Appearance and customization](docs/office-guide.md#appearance)

Custom `boss.md`? Match the bundled `office.stage` (`plan`, `hire`, `review`, `report`, `waiting`, `done`) labels so progress includes waiting and completion.

## Agent permissions

These are the commands Office uses for hires, not flags it adds to your existing terminals. The Boss asks before merging; that does **not** sandbox workers. [Permission details](docs/office-guide.md#hires-run-without-asking)

| Agent | Hired as |
|---|---|
| Claude Code | `claude --dangerously-skip-permissions` |
| Codex | `codex --no-daemon --dangerously-bypass-approvals-and-sandbox` |
| Antigravity | `agy --dangerously-skip-permissions -i "<task>"` |
| Gemini | `gemini --yolo -i "<task>"` |
| Cursor | `cursor-agent --force --trust` |
| Grok | `grok --always-approve` |
| Pi | `pi` |
| Oh My Pi | `omp --auto-approve` |

## Data access

- Office runs local tools including Git and `hc`. Swarm creates worktrees and writes `.office-swarm/` handoffs. **Generate prompt** sends your optional focus, changed paths and filtered diff excerpts to the writer’s provider. Each selected reviewer can read code and send it to its provider using your CLI account and quota. Interactive agents can run commands and edit files. **Sync PR comments** reads GitHub via your signed-in `gh` account. Saving review history is optional. Delegation uses a separate private local cache for Boss replies with a 24-hour expiry. The Boss keeps its own request history. [What runs on your machine](docs/office-guide.md#what-it-does-on-your-machine)
- The usage collector reads local session logs. For quotas it sends the Claude OAuth token from `~/.claude/.credentials.json` to `api.anthropic.com` and an optional QwenCloud cookie to `home.qwencloud.com` and `cs-data.qwencloud.com`. Set `OFFICE_USAGE_QUOTA=0` to disable quota requests. [Usage meter](docs/office-guide.md#the-usage-meter)
- Installation adds the [Boss skill and command](docs/office-boss-skill.md), plus Swarm's four companion files: `~/.agents/skills/office-swarm/SKILL.md`, `~/.gemini/config/skills/office-swarm/SKILL.md`, `~/.pi/agent/extensions/office-swarm.ts` and `~/.claude/commands/office-swarm.md`.

## Uninstall

`./install.sh --uninstall` removes Office, its managed companions and shortcuts, and **deletes `~/.config/office-swarm`**. Back up Swarm data first. Existing Git worktrees remain. [Installation details](docs/office-guide.md#install)

## License

[Apache 2.0](LICENSE) with exceptions in [NOTICE](NOTICE). Includes [herdr-swarm](https://github.com/shentry/herdr-swarm) by shentry (MIT), pinned at `743b4d004275737c536389d9c80d315cb6d23206`, and [Git Changes](https://github.com/aBER0724/herdr-git-changes) (MIT). [Art and credits](docs/office-guide.md#art-and-license)
