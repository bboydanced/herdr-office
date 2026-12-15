---
name: office-swarm
description: Use Office Swarm inside Herdr for a shared board, isolated worktrees, and Markdown handoffs. Claude Code (default) or Codex can coordinate; Claude Code or Pi can join as workers, verifiers, or monitors. Do not activate this skill in Antigravity; use its own swarm.
---

# Office Swarm

Office Swarm coordinates coding sessions in Herdr with a shared Overview, Board, Members, and Hive Graph. It keeps context and handoffs in `.office-swarm/` and supports isolated Git worktrees for parallel edits.

- **Coordinator:** Claude Code (`claude`, default) or Codex (`codex`).
- **Worker, verifier, monitor:** Claude Code (`claude`) or Pi (`pi`).
- **Antigravity:** Use Antigravity's own swarm. Do not initialize Office Swarm or attach an Antigravity session to it, even if this compatibility skill is installed there.

If you're Pi, follow the member rules below for an assigned swarm. `/office-swarm` or `/office-swarm-board` opens the board; Pi does not start the swarm. If no eligible coordinator is running in Herdr, direct the user to start Claude Code (or Codex) in Herdr instead of trying to coordinate from a member session.

## Coordinator workflow

### 1. Bind the coordinator and write shared context

Run only from a Claude Code or Codex terminal with `HC_TERMINAL_ID` set. If there is no bound terminal, stop and ask the user to open an eligible session in Herdr; board mentions cannot wake an unbound session. Set `SWARM_COORDINATOR` to the engine of the terminal you're binding (`claude` by default, `codex` for Codex). Set `SWARM_TITLE` and `SWARM_GOAL` as literal shell-quoted values, not shell expressions. Run `agents` to confirm the installed engines. Stop if `init` fails or no swarm ID is returned.

```sh
SWARM_CLI="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/office-swarm/swarm.py"
python3 "$SWARM_CLI" agents
SWARM_ID=$(python3 "$SWARM_CLI" init \
  --bind-self --coordinator-agent "$SWARM_COORDINATOR" \
  --title "$SWARM_TITLE" --goal "$SWARM_GOAL" --cwd "$(pwd)" |
  python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["swarm"]["swarm_id"])')
```

Use `.office-swarm/CONTEXT.md` for file boundaries, architecture, and interface contracts. It is mirrored to member worktrees; do not assume different sessions share prompts or cached context.

```sh
python3 "$SWARM_CLI" context --swarm "$SWARM_ID" --set '# Architecture & contracts
- Owned modules, shared types and APIs, and verification commands.'

(herdr-app do layout.select --stack panel-body --child office-swarm &&
 herdr-app do layout.show --id panel) ||
  herdr-app do mod.open --name office-swarm
```

Only report the board as open if one of the panel or board commands succeeds.

### 2. Divide the work and assign roles

Use non-overlapping slices. Prefer `--workspace worktree` for parallel edits and `--workspace inherit` for read-only work. Use `--thread` to group slices in the Hive graph. Choose the other allowed engine for independent verification when it is available. An optional `--role monitor` can report stalls.

```sh
python3 "$SWARM_CLI" add --swarm "$SWARM_ID" \
  --name auth-api --role worker --agent pi --workspace worktree \
  --thread 'Auth & session pipeline' \
  --brief 'Implement the assigned auth slice; read shared context, update the handoff, and notify @verifier.'

python3 "$SWARM_CLI" add --swarm "$SWARM_ID" \
  --name verifier --role verifier --agent claude --workspace inherit \
  --thread 'Final verification' \
  --brief 'Read worker handoffs, inspect branches with the swarm CLI diff command, and run the relevant tests.'
```

### 3. Wait for board updates

Summarize the roster and end your turn. Do not sleep-poll; mentions can wake a coordinator with a bound Herdr terminal. If a worker hits a rate limit, switch it to the other allowed engine without changing its role or worktree:

```sh
python3 "$SWARM_CLI" switch --swarm "$SWARM_ID" --member auth-api --agent claude
```

### 4. Review and complete

```sh
python3 "$SWARM_CLI" board --swarm "$SWARM_ID" --text
python3 "$SWARM_CLI" diff --swarm "$SWARM_ID" --member auth-api
python3 "$SWARM_CLI" complete --swarm "$SWARM_ID" --summary 'All slices verified, merged, and tests passing.'
```

Inspect and integrate the changes before completing. Finish all tracked tasks and require current `[verified]` sign-off from the assigned verifier. If work is reopened, require a fresh sign-off after it is done again.

## Member rules

1. For assigned work, read `.office-swarm/INDEX.md` and `.office-swarm/CONTEXT.md`. For integration or verification, read relevant `.office-swarm/handoffs/<member>.md` files.
2. Record changed files, test results, and next steps in your handoff. Edit the handoff file or use `swarm.py handoff --swarm "$SWARM_ID" --member "$MEMBER" --done "..." --next "..."`.
3. When finished, update your existing task: `swarm.py task --swarm "$SWARM_ID" --id "$TASK_ID" --status done`. Ask the coordinator for the task ID if it was not in the brief. If no explicit task was assigned, close the generated task with `swarm.py task --swarm "$SWARM_ID" --member "$MEMBER" --status done`. Post a concise result to the board, mentioning `@verifier` or `@coordinator` as appropriate.
4. **Verifier:** Inspect the changes and run the relevant tests. Report blockers to the responsible worker. If verification succeeds, mark your assigned verification task done and post `[verified]` to `@coordinator`. Repeat this after reopened work is finished.
5. **Monitor:** When woken for a stall check, inspect the board and roster, then mention the member who can unblock progress. Do not post verification sign-off.
