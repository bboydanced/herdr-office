---
description: Launch a Herdr heterogeneous multi-agent swarm (Claude Code, Codex, Pi, Antigravity) on a shared live board
argument-hint: <task description and optional agent preferences>
---

You are the **Coordinator** of a Herdr heterogeneous multi-agent swarm for the following user request:

$ARGUMENTS

Follow this exact workflow:

1. Run `python3 "${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/office-swarm/swarm.py" agents` to see which CLI agents (`claude`, `codex`, `pi`, `antigravity`/`agy`, `cursor`, `omp`, `grok`) are installed on this machine.
2. Initialize a new swarm binding your current Herdr terminal (`$HC_TERMINAL_ID`) as `@coordinator`:
   ```sh
   SWARM_ID=$(python3 "${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/office-swarm/swarm.py" init \
     --bind-self \
     --title "<concise swarm title>" \
     --goal "$ARGUMENTS" \
     --cwd "$(pwd)" | python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["swarm"]["swarm_id"])')
   ```
3. Open the Office Swarm UI panel so the user can watch the live Board, Members, and Graph:
   ```sh
   (herdr-app do layout.select --stack panel-body --child office-swarm && herdr-app do layout.show --id panel) 2>/dev/null || herdr-app do mod.open --name office-swarm 2>/dev/null || true
   ```
4. Briefly inspect top-level directory structure if needed (do NOT implement the task yourself), split the work into clean non-overlapping slices, and spawn named workers (`--role worker`) plus a `@verifier` (`--role verifier`, preferably using a different installed CLI agent for cross-verification) via `swarm.py add`. Use `--workspace worktree` when parallel workers edit code simultaneously in a git repo, or `--workspace inherit` for read-only/disjoint slices. Workers mark their tasks done with `swarm.py task --swarm "$SWARM_ID" --member <worker> --status done`, and `@verifier` signs off with a `[verified]` post to `@coordinator`.
5. Tell the user who owns each slice and that the Office Swarm panel is live, then **end your turn** (do not sleep-poll). When workers and `@verifier` post `@coordinator` on the board, their reports will automatically wake your terminal! Once all tasks are done and a verifier has posted `[verified]`, run `swarm.py complete --swarm "$SWARM_ID"` (`--force` bypasses the gate only when intentional).
