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

Optional tools: Python 3 for Swarm and shortcut installation, Python 3.9+ for the Boss skill, Node 18+ for usage, ripgrep for Search, and terminal-browser for in-pane links.

## Start here

For less background animation, run **Pixel effects: off** from the command palette; the mascots then line up in the terminal strip only, with AI-chan tugging the row a little now and then.

- **Spaces and agents:** Open a project in Spaces. Click an agent in the sidebar to go to its terminal, or use **Back to last desk** in the sidebar to return to your previous live agent desk. Closing a room stops its agents and terminals, including background terminals and Swarm workers. Click a desk or use **Peek** in Boss or Swarm to open the same movable window, with **Copy handoff** for an editable 4-point handoff draft. Picking another agent replaces its contents.
- **Needs you:** Read the prompt, select a numbered answer or send text. Use **Inspect** to see the live terminal if the prompt is unclear. [Response controls](docs/office-guide.md#needs-you)
- **Boss:** Choose a Space and give its Boss a request. **Task progress** shows Working, Waiting, Paused and Done for the active Space's Boss request, not ordinary agent turns. [Boss workflow](docs/office-guide.md#the-boss)
- **Swarm:** Use a shared board and separate worktrees. Claude Code or Codex coordinates; Claude Code or Pi can work or verify. [Roles](docs/office-guide.md#office-swarm-roles)
- **Files:** Open diffs and history, edit files or search the project. In **Review → Agent analysis**, choose a **Writer** (Antigravity, Claude Code, Pi or Codex) and click **Generate prompt**. Edit the draft, choose a **Reviewer** and click **Send to new agent** to run the review in a new tab. [Files and Git](docs/office-guide.md#files-and-git)
- **Mascots:** Hover to see a mascot’s personality and best friend. Rest the pointer near its head for a nuzzle or hold to pet it, even while moving or stacked. With pixel effects on, neighbours can hug, nap together or react in the Garden while agents work. AI-chan (pixel-ai-chan’s Gemini-chan sprites, CC BY-NC-SA 4.0) walks, often leading a chain of up to six other mascots behind it, naps, and reacts to clicks, petting, dragging and landing with dedicated action sheets, but takes no part in scenes or tricks. [Mascot controls](docs/office-guide.md#mascots)
- **Appearance:** Click **◐** beside Search or open **Settings → Look**; the **This computer** machine menu and **Settings** gear sit in the sidebar footer like Herdr's default. Glass is the default. Pick a wallpaper, tint and terminal darkness, or switch to Solid. [Appearance and customization](docs/office-guide.md#appearance)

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

- Office runs local tools including Git and `hc`. Swarm creates worktrees and writes `.office-swarm/` handoffs. **Generate prompt** sends your optional focus, changed paths and filtered diff excerpts to the writer’s provider. **Send to new agent** passes only the edited prompt to a new reviewer at the local Git root. Both use CLI accounts and quota. The reviewer uses its normal permissions. It can read and edit files, run commands and send code to its provider. The default prompt asks for review only; this is not a sandbox. [What runs on your machine](docs/office-guide.md#what-it-does-on-your-machine)
- The usage collector reads local session logs. For quotas it sends the Claude OAuth token from `~/.claude/.credentials.json` to `api.anthropic.com` and an optional QwenCloud cookie to `home.qwencloud.com` and `cs-data.qwencloud.com`. Set `OFFICE_USAGE_QUOTA=0` to disable quota requests. [Usage meter](docs/office-guide.md#the-usage-meter)
- Installation adds the [Boss skill and command](docs/office-boss-skill.md), plus Swarm's four companion files: `~/.agents/skills/office-swarm/SKILL.md`, `~/.gemini/config/skills/office-swarm/SKILL.md`, `~/.pi/agent/extensions/office-swarm.ts` and `~/.claude/commands/office-swarm.md`.

## Uninstall

`./install.sh --uninstall` removes Office, its managed companions and shortcuts, and **deletes `~/.config/office-swarm`**. Back up Swarm data first. Existing Git worktrees remain. [Installation details](docs/office-guide.md#install)

## License

[Apache 2.0](LICENSE) with exceptions in [NOTICE](NOTICE). Includes [herdr-swarm](https://github.com/shentry/herdr-swarm) by shentry (MIT), pinned at `743b4d004275737c536389d9c80d315cb6d23206`, and [Git Changes](https://github.com/aBER0724/herdr-git-changes) (MIT). [Art and credits](docs/office-guide.md#art-and-license)
