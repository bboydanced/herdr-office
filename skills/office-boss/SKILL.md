---
name: office-boss
description: Lead the user's task as Office Boss in this Herdr session. Use --send only to forward to another Boss. Explicit invocation only, never for worker reports or Swarm coordination.
---

# Office Boss

Use only on the person's explicit request in a local Herdr agent, never from a
hire or Swarm member. Ask for the task if absent. Do not push, merge, bypass
prompts, or delegate secrets, approval replies or conversation history.

## Default: lead here

For `office-boss <task>`, YOU are the coordinator for this task. Do not
look for a Boss, open a tab, rename the session, set `office.role` or
`office.space`, or forward the request. Validate your own session first:

```sh
python3 -I "${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods/office-agents/office-boss.py" lead
```

On failure, report the error and stop. On success, read the returned
`playbook` (the same `boss.md` as Hire Boss) in full before the first task
and after compaction. Use the user's task as the brief, the current project
as the working folder, `caller` as the reporting address, and `hire` as the
path to `hire.sh`. Use an available, permitted worker from `hc templates`
or an installed agent allowed by the user's policy. Never relax permissions.
Plan, hire, follow, review and report here. The helper only checks readiness;
it does not start workers. Verify each hire before reporting it as started.
Keep normal follow-ups in this chat; do not assume a permanent Space role.

## Explicit handoff or routing check only

Use this section instead for `--send <task>` (strip the option) or an
explicit request to forward to another Boss, or `--check` for routing.
Never fall back between modes. Only a non-Boss caller can forward.

A Space can contain several checkouts. For “this diff”, identify the
intended repository and branch or worktree in the task; ask if uncertain.
Don't attach buffers, logs or diffs without a request to share them.

For a routing check only, run the helper below with `check` instead of
`send`, without stdin, and stop. A check verifies an existing label only;
a starting Boss may not have one yet. It does not confirm panel delivery.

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
If Office reports no Boss, ask whether the person wants to hire one in
that Space. If yes, guide them to select that Space in Office and submit
the task via **Hire Boss** after checking no Boss is already starting.
Never create a tab, retry automatically, send directly to a terminal, or
fall back to the active Space. On any other error, report it and stop.
