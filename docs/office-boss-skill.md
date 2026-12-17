# Office Boss skill

Install or update Herdr Office with `./install.sh`. The installer adds the Codex skill under `~/.agents/skills/office-boss/` and the Claude Code command under `~/.claude/commands/`. Existing customized companions are not overwritten unless you pass `--replace`, which backs them up first.

From an independent local agent in an open Herdr Office layout, use either:

- Codex: `$office-boss Review the diff and run the relevant tests`
- Claude Code: `/office-boss Review the diff and run the relevant tests`

The skill needs Python 3.9+ and a reporting terminal with `HC_TERMINAL_ID` (start Codex with `--no-daemon` if it is missing). Name the repository and branch or worktree when asking about a diff: one Space can contain multiple checkouts.

To check the caller's Space and Boss without opening the panel or sending a task, run:

```sh
python3 -I "${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods/office-agents/office-boss.py" check
```

This checks routing only. The panel revalidates both terminals at send time.

Office forwards the request only to the single verified Boss in the caller's Space, not the focused or pinned Space. Requests use the existing Send flow and leave any composer draft intact. The command confirms forwarding, not delivery or acceptance; check the Office panel before retrying.

- No Boss yet: select the caller's Space and use **Hire Boss** only if another Boss is not already starting. The skill never hires automatically.
- Remote or unavailable agent, unknown state, or Boss waiting for input: check the target directly in Office rather than retrying or forcing a send. If asked to use **Send** after a finished turn, do so in the panel.
- Use plain text up to 16 KiB. Line breaks are allowed, tabs and other control characters are not. Do not include secrets or unrelated conversation context.

The skill uses a private single-use request, expires unclaimed requests, and does not add a background watcher or an Office mod. It does not grant permission to approve, push, or merge.
