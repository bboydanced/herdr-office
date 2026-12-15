# Upstream provenance

mods/office-swarm and the accompanying skills/, extensions/, adapters/,
tests/ files in this repository are a copy of herdr-swarm
(https://github.com/shentry/herdr-swarm), Copyright (c) 2026
shentry, MIT License — see LICENSE in this folder. The upstream
standalone installer is not carried; this repo's install.sh is the only
installer.

Pinned upstream commit: 743b4d004275737c536389d9c80d315cb6d23206
Imported as-is on 2026-12-09 (fork stage 0). The full attribution entry
is in the repository NOTICE and README (stage 6); UI integration into
this repo's office layout happened at stage 4.

Stage 1 (2026-12-09) — rename + translate, applied on top of the stage-0
import:
- Mod id/name `swarm` -> `office-swarm` (mod.json palette/tab entries,
  `mod.open --name office-swarm`, panel slot ids in main.js, keys.json
  `office-swarm.toggle`, the upstream installer targets and UI-integration
  patches).
- Skill `herdr-swarm` -> `office-swarm`: `skills/office-swarm/SKILL.md`
  (frontmatter name/description), install targets under
  `~/.agents/skills/office-swarm/` and
  `~/.gemini/config/skills/office-swarm/` (the Antigravity path was
  restored after the stage-6 drop; see stage 6).
- Commands -> `/office-swarm`: Claude adapter file
  `adapters/claude/commands/office-swarm.md`; Pi extension
  `extensions/office-swarm.ts` registering `office-swarm` and
  `office-swarm-board` (its default-export function renamed to match).
- Data home `~/.config/herdr-swarm/` -> `~/.config/office-swarm/`
  (swarm.py `data_home()`, main.js events watch folder, upstream
  installer backup root).
- Shared docs dir `.herdr-swarm/` -> `.office-swarm/` everywhere,
  including the git info/exclude marker in swarm.py.
- Asset paths in main.js and package.upstream.json `files` now point at
  `mods/office-swarm/`; tests updated to the new names/paths only.
- User-facing Chinese strings translated to English: swarm.py error
  messages, the board timestamp format in main.js, and the Pi
  extension's descriptions/notifications.
- Kept unchanged (internal identifiers, per fork plan): core filename
  `swarm.py` and its subcommands, hc labels `herdr.swarm=` /
  `herdr.swarm.member=` / `herdr.swarm.role=`, git branch prefix
  `swarm/<id>/<member>`, worktree dir prefix `swarm-<id>-<member>`, and
  the `HERDR_SWARM_*` environment variables.

Stage 4 (2026-12-09) — UI integration into this repo's office set, done
by hand (the upstream installer's --integrate-herdr-ui patches the
author's personal main-timers layout / tabs-timers mod, which do not
exist here, so it is not used):
- layouts/office.json: an `office-swarm` block added to the panel-body
  stack, after the office block (the workflows block was removed later,
  with the office-workflows mod).
- mods/office-tabs/main.js: a "Swarm" panel button (icon
  mods/office-swarm/swarm.svg, neon sign colour #f9e2af), following the
  existing Files/Office panelButton pattern, and
  `office-swarm` added to the per-space remembered panels list.

Stage 5 (2026-12-09) — installer folded into this repo's install.sh
(option (b) of the fork plan; the standalone installer was retired at
stage 6):
- install.sh: `office-swarm` added to MODS (so the mod folder, its
  herdr-app check and its uninstall/data cleanup come along for free).
- The companion files outside the Herdr home — the skill under
  ~/.agents/skills/office-swarm/ and ~/.gemini/config/skills/office-swarm/,
  the Pi extension under ~/.pi/agent/extensions/, and the Claude command
  under ~/.claude/commands/ (listed in `SWARM_FILES`) — keep the upstream
  installer's stricter rules: symbolic links on the destination path are
  refused, a differing destination is refused unless --replace (which
  backs the old copy up at mode 0600 into the run's backup folder first),
  identical files are left alone, and --dry-run only prints. They are
  checked before anything is installed, so a refusal changes nothing.
  --uninstall removes the four files.
- The two shortcuts in this repo's keys.json (Cmd+Alt+S toggles the
  Swarm panel, Cmd+Shift+S opens the board window) are merged into
  Herdr's own keys.json as the upstream installer did: only into a
  keys.json that already exists, only keys not bound yet, the old file
  backed up first; --uninstall takes back only those still bound as ours.
- The standalone installer, which overlapped install.sh on the same
  targets, was removed at stage 6 to avoid drift.

Stage 6 — installer drift resolved, attribution and tests wired:
- The upstream standalone installer and its test were deleted; install.sh
  is the one installer. Its `SWARM_FILES` list has four destinations:
  ~/.agents/skills/office-swarm/SKILL.md,
  ~/.gemini/config/skills/office-swarm/SKILL.md,
  ~/.pi/agent/extensions/office-swarm.ts, and
  ~/.claude/commands/office-swarm.md. The stage-6 drop of Antigravity's
  ~/.gemini/config/skills/office-swarm/ target was restored, as were the
  upstream skill destinations; the upstream installer's personal layout
  patches (--integrate-herdr-ui) remain dropped.
- install.sh --uninstall also removes swarm's data home
  ~/.config/office-swarm/ (swarm.py's `data_home()` default) when it
  exists. Member git worktrees under Herdr's worktree directory are
  intentionally left in place; uninstall never deletes worktrees.
- Attribution added to the repository NOTICE and README; LICENSE in this
  folder is kept.
- Tests wired into npm test and CI: Node tests under test/, the Swarm mod
  test in tests/, and Python unittest discovery over tests/test_*.py
  (the Swarm core tests); CI installs Python 3 via actions/setup-python.

Deviations from a literal tree copy, to avoid clobbering this repo:
- upstream README.md / RECIPE.md are not copied (this repo has its own
  README/RECIPE, and theirs name paths that only exist upstream); read
  them at the pinned commit:
  https://github.com/shentry/herdr-swarm/blob/743b4d004275737c536389d9c80d315cb6d23206/README.md
  https://github.com/shentry/herdr-swarm/blob/743b4d004275737c536389d9c80d315cb6d23206/RECIPE.md
- upstream package.json is kept as package.upstream.json in this folder
  (this repo already has a root package.json);
- upstream .gitignore was not imported (this repo has its own).

Local artwork refresh: the queen and worker bees and their avatar variants
use new pixel silhouettes and details. They retain the upstream MIT license,
asset names, view boxes, avatar tiles, and portrait alignment.

Local role artwork: the verifier and monitor have dedicated pixel-badge bees
and member tiles derived from the blue and amber workers, respectively.
These variants retain the upstream MIT license and portrait alignment.

Swarm now renders the bee and avatar sprites directly, without compositing
Office portraits. The Office layout continues to use its own staff portraits.
