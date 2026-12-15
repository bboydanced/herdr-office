---
description: Coordinate an Office Swarm in Herdr from Claude Code, with Claude Code or Pi as members
argument-hint: <task description and optional agent preferences>
---

You are `@coordinator` for this Office Swarm request:

$ARGUMENTS

Claude Code (`claude`) is the default coordinator; Codex (`codex`) can also coordinate. Only Claude Code or Pi (`pi`) can join as workers, verifiers, or monitors. Antigravity uses its own swarm, not Office Swarm.

1. Start from an existing Claude Code terminal in Herdr. If `HC_TERMINAL_ID` is missing, stop and ask the user to open Claude Code in Herdr; don't start an unbound swarm. Use the `agents` command to check that the required engines are installed.
2. Bind that terminal as `@coordinator`. Set `SWARM_TITLE` and `SWARM_GOAL` to the literal title and task above, shell-quoting them as data. If `init` fails, report the error and stop rather than continuing without a swarm ID.
   ```sh
   SWARM_CLI="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/office-swarm/swarm.py"
   python3 "$SWARM_CLI" agents
   SWARM_ID=$(python3 "$SWARM_CLI" init \
     --bind-self --coordinator-agent claude \
     --title "$SWARM_TITLE" --goal "$SWARM_GOAL" --cwd "$(pwd)" |
     python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["swarm"]["swarm_id"])')
   ```
3. Open the panel; if either layout step fails, try the standalone board. Only say it opened if one succeeds.
   ```sh
   (herdr-app do layout.select --stack panel-body --child office-swarm &&
    herdr-app do layout.show --id panel) ||
     herdr-app do mod.open --name office-swarm
   ```
4. Split the goal into non-overlapping slices. Add members with an explicit role and `--agent claude` or `--agent pi`. Use `--workspace worktree` for edits in parallel and `--workspace inherit` for read-only or disjoint work. For example:
   ```sh
   python3 "$SWARM_CLI" add --swarm "$SWARM_ID" --name implementation \
     --role worker --agent claude --workspace worktree --brief 'Implement the assigned slice.'
   python3 "$SWARM_CLI" add --swarm "$SWARM_ID" --name verifier \
     --role verifier --agent pi --workspace inherit --brief 'Review worker handoffs and diffs, and run the relevant tests.'
   ```
   If needed, add a Claude Code or Pi `--role monitor` to report stalls. Use the other allowed engine for verification when available.
5. Tell the user who owns each slice and whether the board opened, then end your turn instead of sleep-polling. On the bound terminal, board mentions to `@coordinator` can wake the session. Workers and the verifier update their existing task with `swarm.py task --swarm "$SWARM_ID" --id "$TASK_ID" --status done` If no explicit task was assigned, close the generated task with `swarm.py task --swarm "$SWARM_ID" --member "$MEMBER" --status done` instead. The verifier closes their task after reviewing the work, then posts `[verified]` to `@coordinator`. If any work is reopened, require another sign-off after it is finished. Run `swarm.py complete --swarm "$SWARM_ID"` when all tasks are done and the verification is current.
