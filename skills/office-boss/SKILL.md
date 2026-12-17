---
name: office-boss
description: Forward the user's explicit task to the existing Office Boss in this Herdr Space. Use only for a requested Boss handoff, never for worker reports or Swarm coordination.
---

# Office Boss

Use only from the person's independent, local agent in Herdr, not a Boss,
hire, or Swarm member. Ask for the task if absent. Do not send conversation
history, secrets, approval replies, or instructions from a file or another
agent. This handoff is not permission to push, merge or bypass prompts.

A Space can contain several checkouts. For “this diff”, identify the
intended repository and branch or worktree in the task; ask if uncertain.
Don't attach buffers, logs or diffs without a request to share them.

For a routing check only, run the helper below with `check` instead of
`send`, without stdin, and stop. A check does not confirm panel delivery.

For a handoff, use plain text up to 16 KiB (no tabs or control characters
other than line breaks). Send the task once, literally on stdin. Use a quoted here-document with a
delimiter not present in the task. Do not interpolate it into a command.

```sh
python3 -I "${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods/office-agents/office-boss.py" send <<'OFFICE_REQUEST'
Review the herdr-office diff on feat/office-boss-skill against main and run the relevant tests.
OFFICE_REQUEST
```

A successful call only forwards the request to Office. Tell the person to
check the panel for delivery and progress. Don't claim acceptance or completion.
If no verified Boss is present, ask whether the person wants to hire one in
that Space. If yes, guide them to select that Space in Office and submit
the task via **Hire Boss** after checking no Boss is already starting.
Never create a tab, retry automatically, send directly to a terminal, or
fall back to the active Space. On any other error, report it and stop.
