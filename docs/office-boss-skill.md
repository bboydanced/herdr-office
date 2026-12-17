# Office Boss skill

Install or update Herdr Office with `./install.sh`. The installer adds the Codex skill under `~/.agents/skills/office-boss/` and the Claude Code command under `~/.claude/commands/`. Existing customized companions are not overwritten unless you pass `--replace`, which backs them up first.

From an independent local agent in an open Herdr Office layout, use either:

- Codex: `$office-boss Review the diff and run the relevant tests`
- Claude Code: `/office-boss Review the diff and run the relevant tests`

By default the invoking agent leads this task in its existing chat. It reads the same `boss.md` as **Hire Boss** and uses `hire.sh` for workers. No Boss tab, permanent role label, panel handoff or separate Boss process is required. This does not change the Space's designated Boss, avatar or panel Send target. The `lead` helper only validates the session and returns paths; the invoking agent coordinates the work.

To forward instead, use `/office-boss --send <task>` (Claude) or `$office-boss --send <task>` (Codex). Use `--check` to check the designated Boss only. Neither mode falls back to the other.

The skill needs Python 3.9+ and a reporting terminal with `HC_TERMINAL_ID` (start Codex with `--no-daemon` if it is missing). Name the repository and branch or worktree when asking about a diff: one Space can contain multiple checkouts.

To check the caller's Space and Boss without opening the panel or sending a task, run:

```sh
python3 -I "${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods/office-agents/office-boss.py" check
```

This read-only check verifies an existing Boss label, not delivery. While Office is still labelling a newly started Boss, `check` can report no label. For `send`, the panel uses the same `findBosses` resolver as the composer. If there was no label at submission, the same unique Boss tab and reporting agent must still be present in the caller's Space. An already labelled Boss cannot be replaced by a different agent. The panel revalidates both terminals before sending.

With `--send`, Office forwards the request only to the single verified Boss in the caller's Space, not the focused or pinned Space. Requests use the existing Send flow and leave any composer draft intact. The command confirms forwarding, not delivery or acceptance; check the Office panel before retrying.

- No Boss yet: select the caller's Space and use **Hire Boss** only if another Boss is not already starting. The skill never hires automatically.
- Remote or unavailable agent, unknown state, or Boss waiting for input: check the target directly in Office rather than retrying or forcing a send. If asked to use **Send** after a finished turn, do so in the panel.
- Use plain text up to 16 KiB. Line breaks are allowed, tabs and other control characters are not. Do not include secrets or unrelated conversation context.

The skill uses a private single-use request, expires unclaimed requests, and does not add a background watcher or an Office mod. It does not grant permission to approve, push, or merge.
