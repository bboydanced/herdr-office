# Office Swarm Audit — Findings & Fix List

Date: 2026-12-15
Scope: `mods/office-swarm/swarm.py`, `mods/office-swarm/main.js`, `extensions/office-swarm.ts`,
`skills/office-swarm/SKILL.md`, `adapters/claude/commands/office-swarm.md`, `tests/test_swarm_core.py`.
Baseline: upstream `shentry/herdr-swarm` at `743b4d004275737c536389d9c80d315cb6d23206` (pinned in
`mods/office-swarm/UPSTREAM.md`).
Evidence: static review + `python3 tests/test_swarm_core.py` (9/9 pass). `npm test` was not run; no
runtime reproduction against a live Herdr.

Tags: `[shared]` = same defect exists in upstream HEAD; `[fork]` = introduced by this repo.

Excluded as intentional / not issues: `office.task` terminal label on spawn/switch/revive;
standalone installer + its test and light/dark palette (not needed). Antigravity's `.gemini` skill
target and the Swarm README/RECIPE documentation are still required — see F1/F2 below. The
upstream Chinese-only README is not needed; integrate only the relevant Swarm sections into the
local English README/RECIPE.

---

## P0 — High

### H1. Coordinator bound to an existing terminal never receives the goal or wakes `[shared]`
- **Where:** `swarm.py:1856-1860` (coordinator inserted with `last_read_seq = 1`), `swarm.py:1915-1942`
  (`wake_existing` only when `--wake-coordinator`), `swarm.py:1925-1932` (goal post is `seq = 1`),
  `main.js:1086-1092` (UI passes `--coordinator-address` but never `--wake-coordinator`),
  `extensions/office-swarm.ts:56-60`.
- **Failure:** creating a swarm from the UI with "Bind Current Space Agent" (or any
  `init --coordinator-address <addr>`) leaves the coordinator with zero unread posts; it never sees
  the goal and never dispatches work. A title-only `init` has the same bug: the next post is `seq = 1`
  and already marked read, so the first `@coordinator` never wakes it.
- **Fix:** default an externally bound coordinator to `last_read_seq = 0` (wake/queue the goal), set
  it to `1` only when the goal was delivered inline; have `main.js` pass `--wake-coordinator` for
  existing-agent mode, and make the extension bind any non-empty `HC_TERMINAL_ID` (or spawn a
  coordinator) instead of falling back to `--no-spawn` with no address.

### H2. Agents with `prompt_mode: "send"` never receive their bootstrap prompt `[shared]`
- **Where:** `swarm.py:63-107` (profiles), `swarm.py:204-218` (fallback profile),
  `swarm.py:1040-1041` (brief written to `briefs/<member>.md`, never read),
  `swarm.py:1051-1060` (bootstrap only attached for `positional` / `flag:` profiles),
  `swarm.py:2545-2563` (`cmd_switch`), `swarm.py:2651-2695` (`cmd_revive`).
- **Failure:** `omp`, `gemini`, `opencode`, and any unknown agent start without role, roster,
  workspace, handoff, or board-command instructions; `add` only delivers the brief body via wake.
  `switch` drops `switch_brief`; `revive` dispatches nothing at all, so a revived send-mode member
  gets no prompt.
- **Fix:** when the bootstrap is not delivered inline, deliver it via `hc send` after the terminal
  is ready (through the same acceptance gate/claim used by dispatch) or queue it as the first wake
  payload. On `revive`, post/dispatch the bootstrap or role brief before returning.

### H3. `run_hc` raises on timeout/missing but callers assume a tuple `[shared]`
- **Where:** `swarm.py:375-391` (`SwarmError` on timeout / missing `hc`), callers at
  `swarm.py:404` (`list_hc_terminals`), `swarm.py:420` (`get_hc_terminal`),
  `swarm.py:1245,1257` (dispatch), `swarm.py:2218-2221` (`cmd_post`),
  `swarm.py:2885-2907` (daemon loop has no `try/except`).
- **Failure:** one `hc send` timeout inside `dispatch_unread_for_swarm` aborts `post` (reported as
  failure even though the post is committed) and kills the daemon loop, stopping all wakeups until
  restarted.
- **Fix:** catch `SwarmError` in dispatch and record it as a delivery failure
  (`delivery_error`, release claim); wrap each daemon iteration in `try/except` and keep looping;
  return delivery errors in the command's `data` instead of failing the whole command.

### H4. No sender identity / role enforcement on mutating commands `[shared]`
- **Where:** `swarm.py:1312-1330` (`--from` wins over `HC_TERMINAL_ID`), `swarm.py:2203-2216`
  (`cmd_post`), `swarm.py:2135-2196` (`cmd_add`), `swarm.py:2349-2407` (`kill`),
  `swarm.py:2447-2488` (`close`), `swarm.py:2761-2828` (`context`, `handoff`),
  `swarm.py:2831-2850` (`complete`/`set`), `swarm.py:1957-1968` (`--workers-json` role not validated).
- **Failure:** any member can post as `@coordinator` / `@verifier` / `user` (e.g. fake `[verified]`
  sign-off), overwrite `CONTEXT.md`/handoffs, spawn members with any role without a cap, kill peers,
  or complete/close the swarm. Prompt-injected repo content can exploit the same gap.
- **Fix:** when the caller's terminal maps to a member, reject/ignore a conflicting `--from`/`--sender`;
  restrict `add`, `kill`, `close`, `complete`, `switch`, `context --set` to coordinator/user; enforce
  a per-swarm member cap; validate roles and names in `--workers-json` the same way as `add`.

### H5. Audit/verification is nominal — false "done" and empty diffs `[shared]`
- **Where:** `swarm.py:1420-1423` (`DONE_HINT_RE`), `swarm.py:1470-1487`
  (`infer_member_completion`), `swarm.py:2831-2850` (`complete` has no gate),
  `swarm.py:2410-2444` (`cmd_diff` runs only `git status` + `git diff HEAD`).
- **Failure:**
  - `DONE_HINT_RE` matches "not verified", "all tests do not pass"; any waiting member that posted
    once is inferred `done`.
  - `[verified]` from any (spoofable) sender counts; `complete` accepts no verifier sign-off, no
    done-task check, no commit/handoff/test evidence.
  - Workers commit on their worktree branch; `git diff HEAD` is then empty, so the Diff drawer and
    `swarm.py diff` show nothing to audit. Git return codes and stderr are ignored; output is
    silently truncated at 24k.
- **Fix:** drop negation-prone regex and idle-based inference (require explicit `task --status done`
  or role-checked verifier sign-off); gate `complete` on done tasks + verifier sign-off (and surface
  unverified members); make `diff` compare against the base/merge-base including commits
  (`git log base..branch`, `git diff base...branch`), check rc, show stderr and truncation notices.

### H6. Terminal lifecycle races: duplicate `revive`, destructive `switch` `[shared]`
- **Where:** `swarm.py:2626-2694` (`cmd_revive` has no active/live guard), `swarm.py:2508-2563`
  (`cmd_switch` kills old terminal before spawn, ignores kill/rm rc; self-switch),
  `swarm.py:2381-2382` (`kill` ignores rc), `swarm.py:2473-2474` (`close` ignores rc).
- **Failure:** reviving an active member spawns a second terminal on the same worktree and orphans the
  first (both post as one member). `switch` to an uninstalled agent kills the running worker then
  fails, leaving the row `active` with a dead address; a failed old-kill leaves two engines; a
  coordinator bound via `--bind-self` switching itself can kill the terminal executing the command.
- **Fix:** refuse `revive` while `lifecycle == 'active'` and the terminal is live (or kill old
  first); check `hc kill` rc before proceeding in switch/kill/close; on spawn failure mark the
  member stopped/clear address (or restore old metadata); guard `old_addr == HC_TERMINAL_ID`.

---

## P1 — Medium

### M1. Chat-to-add has no automation and mentions are case-sensitive `[shared]`
- **Where:** `mods/office-swarm/main.js:1169-1188` (composer → `swarm.py post --from user`),
  `swarm.py:2203-2223` (`cmd_post`), `swarm.py:23` (`MENTION_RE` lowercase only),
  `swarm.py:489-509` (`parse_mentions`), `swarm.py:1180-1309` (dispatch idle mentioned terminals).
- **Failure:** typing `@coordinator add a worker ...` only posts free text; the coordinator must be
  awake and interpret it. If the coordinator is human, busy, blocked, stopped, or never got its
  protocol prompt, the request sits forever with no error or "waiting" indicator. `@Coordinator` /
  `@ALL` matches nothing and is silently dropped.
- **Fix:** make mention matching case-insensitive (`re.IGNORECASE`, normalize tokens); surface a
  "woken / waiting for coordinator" delivery state in the UI; optionally parse an explicit
  `@coordinator add ...` intent into a structured request when deterministic add is wanted.

### M2. Wake/read cursor skips mentions `[shared]`
- **Where:** `swarm.py:1150-1166` (wake includes `unread_posts[-4:]`),
  `swarm.py:1260-1269` (`last_read_seq` advances to max seq), `swarm.py:2253-2273`
  (`cmd_board` filters after fetching, still advances to full-board last seq).
- **Failure:** a busy member with >4 unread mentions never sees the oldest ones, yet they are marked
  read. `board --limit/--since/--member` advances the cursor past unread mentions that were filtered
  out, so they are never dispatched.
- **Fix:** include all unread up to a size cap with an explicit "N earlier mentions omitted — read
  BOARD.md" note, or only advance to the highest included seq; do not advance `last_read_seq` when
  board filters are active (or advance only to the filtered result's max seq).

### M3. `steer` bypasses idle safety and has no audit trail `[shared]`
- **Where:** `swarm.py:2226-2250` (`cmd_steer`: raw `hc send`, hardcoded "Direct message from
  user", no gate/board record/retry), `mods/office-swarm/main.js:1192-1212`.
- **Failure:** steering a worker mid-turn or at a permission prompt injects text into the wrong
  input; a successful send leaves no record that the worker saw it; failures only show transient UI
  errors.
- **Fix:** apply the same `get_hc_terminal` + `terminal_accepts_delivery` gate as dispatch (or queue
  for next idle); record steer in the board/delivery table with the real sender and retries.

### M4. Blocked/stalled workers fail silently `[shared]`
- **Where:** `swarm.py:1225-1226,1271-1279` (dispatch skips non-idle; only send errors set
  `delivery_error`), `swarm.py:1282-1307` (monitor stall check requires *all* active members
  `waiting` and is permanently disabled by any historical done post),
  `mods/office-swarm/swarm.py` monitor not auto-created; `extensions/office-swarm.ts:65-75` omits
  monitor from the coordinator protocol.
- **Failure:** one worker stuck on a permission prompt/error makes the stall condition false
  forever; nobody wakes the coordinator, the swarm hangs silently.
- **Fix:** alert the coordinator when an active member is `blocked` or has unread mentions it cannot
  receive past a threshold; treat `blocked` as stalled; scope `has_done_post` to relevant/current
  tasks; offer/auto-create a monitor; mention monitor in coordinator prompts.

### M5. Delivery gate types into shells/non-reporting terminals `[shared]`
- **Where:** `swarm.py:1172-1177` (`terminal_accepts_delivery`: `status_word is None` and age >= 4s
  counts as deliverable), `swarm.py:1244-1251`, `swarm.py:1283-1307` (monitor nudge skips recheck).
- **Failure:** existing bound terminals, shells, or a newly spawned agent still booting can receive
  injected text; no check that the live app/agent matches the member. The monitor nudge can double-
  send or type into a prompt that just appeared.
- **Fix:** require explicit idle/done for previously existing terminals; allow the 4s settle only
  for freshly spawned known agents; verify live app/agent matches; route the monitor nudge through
  the same gate + claim + recheck.

### M6. Concurrency, workspace, and filesystem safety `[shared]`
- **Duplicate `add` race / orphan worktree:** existence check and insert are not under
  `BEGIN IMMEDIATE` (`swarm.py:2001-2063`); concurrent adds both create worktrees, loser gets
  `internal_error` and leaves a stray branch/worktree. Catch SQLite's unique-constraint error →
  `duplicate_member`; reserve the row before creating the worktree and clean up on failure.
- **Unverified existing worktree dir:** `create_member_worktree` returns any pre-existing path
  without checking repo/branch/ownership or symlink status (`swarm.py:565-592`). Validate with
  `git -C <dir> rev-parse --show-toplevel` and expected branch; reject symlinks.
- **Unsafe worktree removal:** `remove_member_worktree` only blocks exact `repo_main == wt_path` and
  `rmtree`s `<wt>/.office-swarm` before `git worktree remove` validates the path
  (`swarm.py:931-944`). Verify realpath containment under the worktrees base; remove docs only after
  successful worktree removal.
- **Symlinked `.office-swarm` mirror:** harvest rejects symlinks (`swarm.py:718`) but
  `_sync_swarm_docs_locked` writes through a symlinked `.office-swarm`/`handoffs`
  (`swarm.py:810-908`). Skip cwd when either is a symlink.
- **Non-atomic `.git/info/exclude`:** read-modify-write without lock/temp-rename
  (`swarm.py:595-617`). Use temp+rename or the swarm docs lock.
- **Daemon double-start:** `ensure_daemon_running` releases the flock before `Popen`
  (`swarm.py:1116-1145`). Hold lock through spawn.
- **Spawn retry duplicates terminal:** `hc run` nonzero retry without `--name`, success with
  unparsable JSON never kills the created terminal (`swarm.py:1097-1112`). Kill/reuse created
  terminal before retry/raise.
- **Schema migration race:** `ALTER TABLE members ADD COLUMN thread_id` can collide across
  processes (`swarm.py:363-365`). Ignore duplicate-column error / migrate under lock.
- **Internal error leak / snapshot crash:** `main()` returns raw exception text
  (`swarm.py:3193-3194`); `read_swarm_docs` calls `stat()` outside try after glob
  (`swarm.py:784-789`). Return generic error, log detail; handle vanished files.
- **Concurrent doc reads/removal:** `remove_member_worktree` symlink/stale path can delete
  `.office-swarm` elsewhere (covered above).

### M7. Mutating commands operate on completed/archived swarms `[shared]`
- **Where:** `swarm.py:1319-1330` (`--swarm` bypasses status check), `swarm.py:1184` (dispatch
  requires `status = 'active'`), callers `add`, `revive`, `switch`, `steer`, `post`.
- **Failure:** spawning live terminals into a closed swarm that will never receive wakes.
- **Fix:** reject mutating commands when status is completed/archived/closed unless an explicit
  override flag is passed.

### M8. UI timing, feedback, and side effects `[shared]` + `[fork]`
- **Passive refresh mutates:** `snapshot --dispatch` defaults true (`swarm.py:2966-2967`); UI polls
  every 5s and file pulses without `--no-dispatch` (`main.js:682-684,723-727`), so every refresh
  runs `hc get/send` and `ensure_daemon_running`. Default `--dispatch` to false in the parser and
  pass `--dispatch` only from explicit UI actions.
- **Errors disappear:** `refresh()` clears `this.error` on every successful snapshot every 5s
  (`main.js:752-754`). Keep action errors separate from refresh state.
- **Silent submit drop:** every action starts with `if (... || this.busy) return;` and `refresh`
  toggles `busy` (`main.js:539-543,1067-1112,1172-1272,1345`); pressing Send during a poll does
  nothing with no feedback. Use per-action in-flight flags or queue input; show busy state on the
  specific control.
- **Timeout shorter than batch add:** UI 25s timeout (`main.js:693-707`) vs sequential
  `add --n 4` spawning up to ~25s per attempt with retry (`main.js:4160-4164`,
  `swarm.py:2179-2194,1097-1104`). Timeout reports failure while Python keeps spawning; retry hits
  duplicates. Parallelize spawns or raise the mutate timeout and report "still spawning".
- **`[fork]` Clear confirm shared across swarms:** `this.confirmClear` is one flag not reset when
  switching swarms (`main.js:421,1364-1377`); Clear on swarm A then Clear on swarm B within 4s
  clears B without confirmation. Key the confirm state by swarm id / reset on switch.
- **`[fork]` Clear leaves the coordinator alive:** `clearSwarm` passes `--kill-workers`
  (`main.js:1382`) but `cmd_close` excludes the coordinator unless `--kill-coordinator`
  (`swarm.py:2454-2459`); the spawned coordinator stays running while its swarm is archived and
  hidden from snapshots. Pass `--kill-coordinator` when clearing (or document intent).

### M9. Input validation and trust boundaries `[shared]`
- Sender has no name regex/length/control-char check and body has no max length or control-char
  stripping before storage and `hc send` terminal input (`swarm.py:1323-1329,1374-1376,2208`).
  A malicious/buggy body can send ESC/C0 sequences into a terminal.
- Coordinator/terminal addresses from `--coordinator-address`/env are unvalidated before being
  passed to `hc get/send/kill/rm` (`swarm.py:1829,420,2382,2512`). Validate `^t[0-9a-z]+$` like the
  extension does (`extensions/office-swarm.ts:56`).
- `--agent` falls back to running any canonical `[a-z0-9._-]` binary via `hc run`
  (`swarm.py:204-214`). Allow-list known agents or require explicit opt-in.
- `cmd_task` member_name unvalidated (`swarm.py:2737`); `workers_json` roles unvalidated
  (`swarm.py:1957-1958`).
- **Fix:** validate sender against `NAME_RE`/reserved set, cap body (e.g. 64KB), strip C0/ESC
  controls; validate addresses and member names at every CLI boundary.

### M10. Shell quoting in docs and prompts `[shared]`
- **Where:** `skills/office-swarm/SKILL.md:44-53`, `adapters/claude/commands/office-swarm.md:12-19`
  (raw `$ARGUMENTS` inside double quotes), `extensions/office-swarm.ts:72-73`.
- **Failure:** quotes/backticks/`$(...)` in goals or briefs break commands or execute shell syntax;
  the SKILL examples themselves embed backticks inside double-quoted `--brief`.
- **Fix:** use single-quoting/heredoc/temp file or `--brief-file` in examples; never interpolate
  raw `$ARGUMENTS` inside double quotes.

### M11. Wake-loop / resource limits `[shared]`
- **Where:** `swarm.py:1219-1280` (immediate dispatch per post), `swarm.py:489-509,512-516`
  (`@all` expands to everyone), `DELIVERY_CLAIM_TTL = 18` only prevents duplicate same-seq sends.
- **Failure:** two agents can `@` ping-pong forever; `@all` wakes every member on every post;
  spawning has no per-swarm cap (see H4). Token/time burn with no operator control.
- **Fix:** per-member minimum wake interval and/or per-swarm deliveries-per-minute cap; cap total
  members; optionally rate-limit `@all`.

---

## Fork parity gaps (to restore)

### F1. Antigravity `.gemini` skill target dropped `[fork]`
- **Where:** `install.sh:35-40` (`SWARM_FILES` has only three destinations; `.gemini` absent;
  removed in commit `d71d16e`), `mods/office-swarm/UPSTREAM.md:24-25,83-88` (records the drop),
  `README.md:27-30,866-868` ("three companion files"), `RECIPE.md:50-52` (vague
  "companion skill/extension/command files").
- **Upstream behavior:** `scripts/install.py:94-103` installs `skills/herdr-swarm/SKILL.md` to both
  `<agents_dir>/skills/herdr-swarm/SKILL.md` and `<agy_config_dir>/skills/herdr-swarm/SKILL.md`,
  where `--agy-config-dir` defaults to `~/.gemini/config` (`scripts/install.py:234,245`).
  Upstream `README.md:55` documents Antigravity invoking `/herdr-swarm` from
  `~/.gemini/config/skills/herdr-swarm/` (avoiding AGY's built-in `/swarm`).
- **Failure:** Antigravity/AGY users never get `/office-swarm`; install, `--dry-run`, `--replace`,
  and `--uninstall` all iterate `SWARM_FILES` (`install.sh:97,129-150,185-200`), so the target must
  be in that list to be managed.
- **Fix:** add to `SWARM_FILES`:
  `skills/office-swarm/SKILL.md:.gemini/config/skills/office-swarm/SKILL.md` (skill frontmatter
  `name: office-swarm` already matches the destination dir). Update the comment at
  `install.sh:35-37`, README "four companion files" + list the path at `README.md:27-30,866`,
  `RECIPE.md:50-52`, and `UPSTREAM.md:21-25,63-72,81-88`.

### F2. Swarm README/RECIPE content absent from root docs `[fork]`
- **Where:** `README.md` (root) and `RECIPE.md` (Swarm appears only at `RECIPE.md:46-52,64-65`
  with no usage/behavior/architecture notes); upstream docs at the pinned commit were never
  integrated (`UPSTREAM.md:99-104`).
- **What upstream documents that we lack:**
  - `README.md:1-16` swarm overview, public `@mention` board, idle/wake, `inherit` vs `worktree`,
    Overview/Board/Members/Graph tabs and keys.
  - `README.md:41-45` three ways to open the panel (Swarm button / `Cmd+Alt+S`,
    `Cmd+Shift+S` or palette, `tab.new --mod swarm`).
  - `README.md:49-69` launching per agent (`/herdr-swarm` from Pi/Claude/Antigravity/`.agents`),
    UI `+ swarm` / `+ member`, roles, engines, models, workspace modes, shards.
  - `README.md:72-104` `swarm.py` CLI reference (`agents`, `init --bind-self`, `add`, `post`,
    `board`, `status`, `diff`, `kill --cleanup-worktree`, `complete`) and the blocked-terminal
    safety boundary (`! waiting approval` banner, never auto-injects Enter).
  - `README.md:108-124` dev/test commands, `HERDR_SWARM_HOME` isolation, concurrency/idempotency
    invariants, three-way doc merge, startup-failure cleanup.
  - `RECIPE.md:7-13` adaptive layout (<680 px 3-tab vs >=680 px 3-column cockpit),
    header/switcher, Board/Members/Graph details; `:15-23` status fusion, blocked gate,
    keyboard/mouse actions, pulse reactivity; `:25-29` architecture; `:31-36` watch-outs
    (`checking()` guard, `agy -i`, layout safety, worktree cleanup); `:38-42` done criteria
    (`herdr-app check`, `npm test`, panel render).
- **Failure:** users have no in-repo reference for launching/using the Swarm panel, CLI protocol,
  safety boundaries, or dev/test steps; docs drift from the renamed mod.
- **Fix:** extend root `README.md` and `RECIPE.md` with concise Swarm sections naming the local
  paths/commands (`mods/office-swarm`, `office-swarm`, `~/.config/office-swarm`,
  `/office-swarm`, `install.sh`). Do not restore upstream files verbatim (they mention the deleted
  standalone installer, upstream `workspace-chrome` spinner asset, Chinese-only README (not
  needed), and old `herdr-swarm` commands). Update `UPSTREAM.md:99-104`.

### F3. Minor fork drift from the rename/stage-6 cleanup `[fork]`
- `mods/office-swarm/package.upstream.json:56` still lists `scripts/install.py` in `files` (file
  deleted); `:58-59` lists upstream README/RECIPE. Update or annotate as reference-only.
- `test/docs.test.mjs:74-77` only checks `install.sh` `MODS` against `mods/`; it ignores
  `SWARM_FILES`. Add assertions: each `SWARM_FILES` source exists; exact destinations include
  `.agents/skills/office-swarm/SKILL.md`,
  `.gemini/config/skills/office-swarm/SKILL.md`, `.pi/agent/extensions/office-swarm.ts`,
  `.claude/commands/office-swarm.md`; README mentions the `.gemini` path and not "three companion
  files"; SKILL frontmatter `name` matches destination dirname; no docs reference
  `scripts/install.py`/`tests/test_install.py`.
- `tests/test_install.py` was deleted with `scripts/install.py`; no installer test covers the
  destinations. Optional: an `install.sh --dry-run`/`--uninstall` test with temp `HOME`/
  `HERDR_APP_HOME` covering all four targets.

---

## P2 — Low

- `prefillMention` substring check `cur.includes('@' + handle)` (`main.js:1006-1013`) blocks adding
  `@api` when text already contains `@api-worker`; match token boundary.
- Add Member drawer defaults `newMemberAgent = "claude"` (`main.js:417`) so the "first installed
  agent" fallback at `main.js:1058` never fires; uninstalled-engine spawn fails. Initialize from
  installed agents.
- Thread input / new-member state not reset when switching role or drawer (`main.js:1038-1065`);
  adding a worker after a verifier can inherit the verifier thread title.
- `swarm.py task` (`swarm.py:2725-2758`) is absent from coordinator prompts (extension + SKILL) and
  UI; task tracking is inference-only (ties into H5).
- `cmd_diff` returns camelCase `swarmId` (`swarm.py:2437`) while the rest of the API uses
  `swarm_id`.
- UI event watcher hardcodes `${home()}/.config/office-swarm/events` (`main.js:671`), ignoring
  `HERDR_SWARM_HOME` (`swarm.py:137-145`); custom home gets no live pulses.
- Skill/command hardcode `${HERDR_APP_HOME}/mods/office-swarm/swarm.py`, ignoring
  `HERDR_SWARM_SCRIPT` / bundled mod resolution used by the extension.
- Extension `/office-swarm` prompt is weaker than SKILL: omits `complete`, `context`, `switch`,
  `handoff`, `task`, and only lists `<claude|agy|pi|codex>`; align with SKILL.

---

## Per-fork note vs upstream

All H1–H6, M1–M11 and the P2 items above are present in upstream `743b4d0` as well. Fork-originated
items are the two `[fork]` bugs in M8 (Clear confirm shared; Clear leaves coordinator alive) and the
parity gaps F1–F3 (`.gemini` target, README/RECIPE content, rename drift). Upstream has no newer
commits, branches, or tags to pull.

---

## Suggested fix order

1. H1 coordinator wake/cursor + H2 send-mode bootstrap + M1 case-insensitive mentions.
2. H4 identity/role enforcement + M9 input validation + M10 quoting.
3. H5 audit gates (`complete`, done inference, branch-aware `diff`) + M2 read cursor + M3 steer gate.
4. H3 `run_hc` tolerance + daemon resilience; H6 lifecycle races; M6 filesystem/concurrency safety.
5. M4 blocked/stall alerting + M5 delivery gate; M7 archived-swarm guard; M8 UI fixes.
6. F1 `.gemini` target + F2 README/RECIPE docs + F3 drift/tests; M11 limits; then P2 cleanups;
   add tests:
   - hc timeout/error during dispatch and daemon resilience;
   - bound coordinator wake, title-only init, send-mode bootstrap on add/switch/revive;
   - mention case handling, `@all`, wake-loop limits;
   - sender spoof / `--from` mismatch, body length/control chars, role checks, member cap;
   - diff including commits, audit gate on `complete`, negation text in done inference;
   - revive on active member, switch failure/kill failure/self-switch;
   - symlink `.office-swarm`, `.git/info/exclude` concurrency, stale/symlink worktree, duplicate add;
   - steer delivery gating; board filter cursor; monitor stall/nudge; Clear confirm state;
   - install destinations (`SWARM_FILES` sources + four targets incl `.gemini`), README/RECIPE
     references to the local names, no stale `scripts/install.py` mentions.