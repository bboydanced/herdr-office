# Herdr Swarm

An Antigravity-inspired heterogeneous multi-agent swarm panel and shared `@mention` message board for Herdr, letting Claude Code, Codex, Pi, Antigravity (`agy`), Cursor, oh-my-pi, and Grok collaborate as persistent `herdr-core` terminals across shared workspaces or isolated Git worktrees.

![Herdr Swarm](preview.png)

## What you see

- **Adaptive window modes**: Below 680 logical px wide (docked in the right-hand `panel-body` stack at 368 px), the mod renders a compact vertical panel (`t.surface` background) with a 40 px `t.chrome` header, an optional `t.blocked` approval alert banner, and a 3-tab segmented strip (`Board`, `Members`, `Graph`). At 680 px or wider (`mod.open` 1040×720 window or full tab), it automatically expands into a 3-column cockpit: a 285 px `Roster` column on the left, a flexible `Posts` / `Graph` center pane, and a 320 px `Message` Markdown inspector on the right with keyboard hints at the bottom.
- **Header & Swarm Switcher**: Shows the honeycomb `swarm.svg` glyph in `t.accent`, the active swarm title, a live counter badge (`N Live` with a 900 ms spinning `spinner.svg` in `t.working`, or `Idle` / `Done`), and action buttons (`+ 成员`, `+ 蜂群`, expand-to-window, refresh). When multiple swarms exist in the current space, a 28 px horizontal pill bar lets you switch between them.
- **Board tab**: A 30 px filter bar (`全部`, `@member` pills, `Follow ●/○` toggle), a scrollable feed of bordered cards (`#seq`, native program icon, `@sender → @recipients`, `BRIEF`/`DONE` tags, relative timestamp, and `TextView.markdown` body), and a `t.chrome` composer bar with one-click `@mention` chips, text input, and send button.
- **Members tab**: Groups roster cards into `Coordinator`, `Active`, `Standing by`, and collapsible `Stopped / Retired`. Each card displays the agent's icon (`icons/claude.svg`, `icons/antigravity.svg`, `icons/pi.svg`, `icons/codex.svg`, etc.), `@name`, role tag, model, `hc` terminal address, `wt:<branch>` badge when isolated in a Git worktree, latest post `#seq` summary, and hover actions (`Peek 预览`, `转 Tab` / `聚焦`, `私聊干预`, `@看板`, `Diff`, `移除`).
- **Graph tab**: Displays the Swarm Goal card, step-by-step replay controls (`|<`, `◀`, `Post #k / #N`, `▶`, `Live`), per-node `↑sent ↓received` pills, and proportional `@sender ──▶ @recipient` weighted flow bars.

## How it behaves

- **Live status fusion**: Member cards combine persisted SQLite state with Herdr's reactive `terminals()` and `panes()` signals:
  - `working`: spinning `t.working` indicator (`Active`).
  - `blocked` / `error`: `Needs you` badge in `t.blocked` plus a top banner with one-click `立即处理` (`terminal.peek`), while pausing auto-delivery so permission prompts are never bypassed.
  - `done` / `idle`: hollow ring (`Waiting` under `Standing by`), sleeping at zero token cost until a new `@mention` wakes the terminal via `hc send`.
  - Exited `hc` terminal: `Stopped` with a `重新拉起` (`revive`) button; explicitly removed members move to `Retired` (`killed`) permanently.
- **Clicks, hovers, and keys**: Clicking a live member card opens `terminal.peek`; `转 Tab` runs `terminal.keep {place: "tab"}` (or `pane.focus` if already kept). In focused non-input mode, `j`/`k` (or `↓`/`↑`) steps through posts, `f` toggles Follow auto-scroll, `p` filters by selected sender, `o` peeks the sender's terminal, `1`/`2`/`3` switches views, and `Escape` backs out of drawers, filters, replay, or the overlay window.
- **Instant reactivity**: Writing a post or adding/killing a member updates `~/.config/office-swarm/events/pulse.json`, waking `watchFolder` immediately without rapid polling; a gentle 5-second fallback timer pauses whenever `window()?.visible === false` or the side panel is hidden.

## Built from

- **`mods/office-swarm/mod.json` & `mods/office-swarm/main.js`**: Focusable GPUI `View` (`780×780` default overlay, command palette entries for window and tab modes). Uses `spaces`, `agents`, `panes`, `terminals`, `theme`, `settings`, `exec`, `home`, `appHome`, `checking`, `run`, `layout`, `window`, `props`, `closeOverlay`, `nextCommand`, and `watchFolder` from `"herdr"`, plus `InputState`, `Input`, `TextareaState`, `Textarea`, `TextView`, and `ScrollHandle` from `"gpui-base"`. Reuses `mods/workspace-chrome/spinner.svg` and `icons/*.svg`, alongside the mod's own SVG icon set in `mods/office-swarm/`.
- **`mods/office-swarm/swarm.py`**: Python 3.9+ standard-library backend storing state in `~/.config/office-swarm/swarm.sqlite3` (WAL mode, `0700`/`0600` permissions). Launches interactive agents via `hc run --bg --json --no-notify --outlive-parent`, creates and cleans isolated checkouts via `git worktree` under `settings.json`'s `worktrees.directory` (default `~/.herdr/worktrees`), and runs a single-instance `flock`-guarded background dispatcher (`daemon`) that delivers unread `@mention` posts via `hc send`. Board `#seq` numbers are allocated inside `BEGIN IMMEDIATE`; `hc`/git subprocesses never run inside a write transaction; each delivery is claimed with a compare-and-set, the terminal state is re-read, and only then is `hc send` issued; shared docs edited in several worktrees are 3-way merged (`git merge-file --union`) against the last mirrored copy in `docs/.base/`, and `snapshot` only reads them.
- **Agent adapters**: `skills/office-swarm/SKILL.md` (`~/.agents/skills/office-swarm/`), `extensions/office-swarm.ts` (Pi `/office-swarm` and `/office-swarm-board`), and `adapters/claude/commands/office-swarm.md`.

## Watch out

- **Guard `checking()`**: `InputState.new`, `TextareaState.new`, and `ScrollHandle.new` are initialized synchronously in `init()`, followed immediately by `if (checking()) return;` so `herdr-app check` never spawns `python3`, `watchFolder`, or timers.
- **Interactive CLI flags differ across agents**: `claude`, `codex --no-daemon`, and `pi` accept an initial bootstrap prompt positionally while staying interactive; `agy` requires `-i` (`--prompt-interactive`) rather than `-p` (which exits after one turn). Other agents launch bare and receive their bootstrap brief on the first `hc send` pass.
- **Never edit shipped Herdr layouts directly**: Wire the `office-swarm` stack block and tab-bar button only into cloned personal layouts (such as `main-timers`), or open the mod via `mod.open --name office-swarm` / `tab.new --mod office-swarm`.
- **Worktree safety**: `kill` only stops the member and keeps its worktree. `--cleanup-worktree` also removes the checkout, but checks `git status --porcelain` first and refuses (without stopping the member) to delete uncommitted changes unless `--force` is passed; the panel's `Retire` falls back to a plain `kill` in that case.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/office-swarm` exits 0 with `check passed` and produces zero runtime files or processes.
- `npm test` passes Python core tests (monotonic `#seq` posts, `@name` / `@group` / `@all` routing, `blocked` gate safety and pre-send re-check, concurrent posts, git worktree creation & dirty-tree refusal, kill without cleanup, 3-way doc merge, spawn-failure recovery) and GPUI mod render/state tests.
- Opening Swarm in the 368 px side panel shows `Board / Members / Graph` tabs, and opening `herdr-app do mod.open --name office-swarm` renders the 3-column `Roster | Posts | Message` board with zero errors in `herdr-app status`.
