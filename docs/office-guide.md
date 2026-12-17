# Herdr Office user guide

[Quick start](../README.md) · [Architecture](office-architecture.md) · [Boss skill](office-boss-skill.md)

- [Install](#install) · [Requirements](#requirements) · [Swarm roles](#office-swarm-roles)
- [Appearance](#appearance) · [At the desk](#at-the-desk) · [Office panel](#the-office-panel) · [Terminal window](#terminal-window) · [Mascots](#mascots)
- [Task progress](#task-progress) · [Files and Git](#files-and-git) · [Boss](#the-boss) · [Hire permissions](#hires-run-without-asking) · [Needs you](#needs-you)
- [Customize](#customize) · [Machine access](#what-it-does-on-your-machine) · [Usage](#the-usage-meter) · [Search](#search-the-whole-project) · [Links](#links-open-beside-you) · [Credits](#art-and-license)

Paths and shell commands below are relative to the repository root unless noted.

## Install

```sh
./install.sh             # install or update (--dry-run: show what it would do; --uninstall: remove it; --replace: overwrite differing agent companion files)
```

Anything it would replace, your own `office-*` files and earlier versions' leftovers
included, goes to a timestamped `backup-office-*` folder first. Updating keeps your
`jobs.json`, `replies.json` and `boss.md`, and it switches layouts only once
`herdr-app check` passes for every mod. If you keep a custom `boss.md` across an
update, add `waiting` and `done` from the bundled playbook so the badge can
show those states when your lead reports them.

Changes is the first tab of the Files panel: a fork of
[Git Changes](https://github.com/aBER0724/herdr-git-changes) (MIT) ships in
`mods/office-files/changes/`, so there is nothing else to install. A
`git-changes` mod you installed for an earlier version is no longer used.

The installer adds the [Boss skill](office-boss-skill.md) under `~/.agents/skills/office-boss/`
and a Claude command at `~/.claude/commands/office-boss.md`. Python 3.9+ is required
for that skill. It leads in the current chat unless you request `--send`.

Installing also adds the Swarm panel mod and its four companion files
(`~/.agents/skills/office-swarm/SKILL.md`,
`~/.gemini/config/skills/office-swarm/SKILL.md`,
`~/.pi/agent/extensions/office-swarm.ts` and
`~/.claude/commands/office-swarm.md`). It merges the two shortcuts from
`keys.json` into Herdr's own `keys.json` where you have not bound them yourself
(the old `keys.json` is backed up first; needs `python3`). A companion file
that differs from the repo's is refused unless you pass `--replace`, which backs
the old copy up first. `--uninstall` removes the mod, companion files, our
shortcut bindings and `~/.config/office-swarm`; git worktrees it created are
left in place.

## Requirements

Herdr (app and herdr-core `hc`) and at least one agent CLI where your spaces
live. Optional: Node 18+ for the usage meter, ripgrep for Search,
terminal-browser for in-pane links, and Python 3 for the Swarm panel (without
it the Swarm tab is hidden and the installer skips merging the Swarm shortcuts
from `keys.json`). Running `./install.sh` from the repo needs `bash`.

Shared helpers live in `mods/office-agents/`. Herdr only imports files within
a mod, so the installer copies each helper into the mods that use it. It does
not write into this checkout. For development run `bash tools/sync-shared.sh`
before loading a mod directly; `npm test` runs it automatically. Do not edit
the generated copies: the next sync replaces them.

## Office Swarm roles

Start new Office Swarms in Herdr with **Claude Code** (the preferred
coordinator) or **Codex**. Choose **Claude Code** or **Pi** for workers and the
verifier. Give the verifier its own terminal and the verifier role; naming a
worker `verifier` does not make it one.

Pi can participate in a swarm started by a coordinator. Its Office companion
can open the Swarm board, but it does not start a new swarm from Pi.
Antigravity can continue using its own Swarm; Office does not change that setup.
Existing Office Swarms remain visible, including those created with other
agent engines.
Changing swarms keeps board drafts separate, discards stale snapshots, and
requires a new Clear confirmation for the selected swarm. Overview groups
Goal, Tasks, Threads and Team into separate cards. Board and Members keep
common actions in icon toolbars with tooltips; actions such as Post, Retire
and the final Clear confirmation keep visible labels.

## What you see

All eight Office roles have distinct pixel-art cues, from the developer's mint
headphones to the writer's plum glasses. The Boss shares the manager's look,
with a gold-clipped checklist at work. In the Office panel, the Boss portrait
identifies the full-width band for controls, progress and the request form.
Spaces doors use dark inset panels with room-color trim, keeping the neon
numbers and status lamps.

The Office sidebar has a moonlit mint sprout. In Swarm, stepped queen and
worker sprites carry their own silhouettes and stripes into the Hive graph
and member tiles without the Office portrait overlay. Office itself keeps the
role portraits.
The coordinator wears a crown, the verifier has a check badge, and the
monitor has an eye badge. Workers keep their color variants; muted sprites
keep the plain gray art.

### Appearance

- **Theme `office-night`** (`themes/office-night.json`): a pastel night with
  rounded corners and thin steel frames. Amber is kept for what is yours right
  now — the focused pane, the tab and room you are in, the picked desk, the
  primary button — and coral only for what needs you, so the two never read
  alike. The office's own backings (name plates, the boss band, the desk
  window) come from the theme's `canvas`, `chrome` and `surface`
  (`backings()` in `mods/office-agents/lib.js`).
- **Office Glass** (default): translucent cards over a pre-softened Violet Silk
  wallpaper, not a live blur. Click **◐** beside Search or open **Settings → Look**
  on Herdr 0.1.21 to change **Office appearance**. Glass offers three card tints,
  independent per-pane glass darkness (55/70/85/95%, default 70%), and Violet Silk, Midnight City, Ocean, Violet,
  Graphite or Custom. For Custom, first put a JPEG at
  `~/.config/herdr-app/backgrounds/office.jpg`. Herdr stores layout choices
  in `settings.json`, so reinstalling Office keeps them. The installer copies
  the wallpapers with `mods/office-aurora/`; the pointer sheen is drawn
  natively by the glass controls. Glass uses rounded tabs with a moving
  highlight instead of neon tab frames and panel signs. New Tab / New Space /
  New Group
  dialogs, pickers, Git menus, desk window, file viewer, Boss/Swarm fields and
  primary buttons share the same rounded glass controls; inputs get a violet
  focus ring. The right panel's group bands, rooms, cubicles and desks use the
  same glass surfaces. Spaces and agent rows share a translucent background,
  highlighted borders and a pointer reflection. Sidebar and Office panel text
  contrast follows wallpaper and tint presets, not live pixel sampling. With
  Custom and a light or medium tint, the panels add a darker backing.
  Regenerate Midnight City with `python3 tools/build-midnight.py` (Pillow).
- **Aurora** restores animated edges around the terminal and sidebars. It uses
  stills while hidden, inactive, or with "Pixel effects: off". **Solid** uses
  opaque cards without a wallpaper. Both ignore Glass settings without erasing
  them. Regenerate Aurora art with `python3 tools/build-aurora.py` (`--stills`
  for just the PNGs). The card treatment is inspired by
  [Herdr Glass](https://github.com/noah4520/herdr-glass).
- **Sidebar:** on top the **Office Agent** logo (`mods/office-chrome/logo.js`,
  a chibi in cyan headphones at a laptop in a night office, drawn in blocks), then two parts:
  - **Spaces, the room directory:** a row per space. Its door in the
    space's colour with the room number (`01`, `02`… in Spaces order; a
    worktree's room has none, and Spaces keeps those last in Herdr's order so
    the numbers run on and `Alt+N` is the door numbered N) in neon
    across its top, lit while any agent is in and off when the room is empty,
    and a lamp over it (off; breathing while an agent works; blinking while
    one waits for you). Then the name,
    the branch when unusual, and one line: git status badges (`3 changed`
    yellow, `↑2 unpushed` green, `no remote` red) and the faces of the staff in
    the room, framed in their status colour, the same faces as at their desks
    (five, then `+n`; click them to open the Office panel). The room you are in
    has its lights on, a warm tint with the amber bar.
    A space where an agent works **breathes**: a glow in the working colour
    fading in and out. A space where an agent waits for you **blinks** a red
    tint, with a `!` by its name. Rooms have no frame round them for now.
    Waiting wins over working. Hover a room and its rug lights up in the
    office; hover a rug and its room lights up.
    Hovering a room also shows `+` (a new tab there, with a shell or an
    agent), `✎` (rename) and `×` (close); its name's tooltip is its folder.
    A space whose folder is a git worktree of another room's repo is its own
    space in Herdr, listed under that room (`├─` / `└─`, a branch for its
    door); Spaces shares which ones as `space.trees` so the Office floor puts
    their rugs under that room's too (`mods/office-agents/worktrees.js`, copied
    into Spaces). A space whose terminals are on several branches says how
    many (`2 branches`, each in the tooltip), here and on its rug.
  - **Groups you make:** `▤` by the header names a **group**
    and ticks the spaces in it, so a project whose sources are separate rooms
    reads as one block. A group sits where its first space is. Herdr keeps
    its rooms together in shortcut order without changing their folders.
    The band shows the room range (`01–04`), with room and worktree counts
    in its tooltip. A folded group keeps its numbers reserved, so the next
    room is still `05`. Click the band to fold or expand it; Spaces, the
    agent list and the Office panel remember their folds independently.
    `⋯` edits the group. A space sits in one group: ticking
    one that is in another moves it. A space closed and opened again (from
    here, the dialog, or after a restart) goes back in its group. Groups live in
    `mods/office-agents/groups.js`; a mod can't import outside its folder, so
    Spaces and the dialog carry verbatim copies (the tests check they match). A group with no space on a machine,
    or none left after a filter, draws no band.
  - **New space:** every `+` (the header, a machine's header, the Office
    panel's `+ New space`) opens a dialog instead of a space in home. It starts
    in the folder of the space you are in; type another, **Choose…** one with
    the system's folder picker (this computer only), or click one of the
    recent rooms. The name is optional (empty: Herdr names it after its repo or
    folder). A folder that isn't there is said so before anything opens.
  - **Rooms stay open:** Herdr closes a space with its last tab, so every
    room keeps a **lobby** (`mods/office-lobby/`): a tab whose only pane is a
    small page, no terminal and no process, that the tab bar and the floor
    never show and that is put away (`tab.settle`) while the room has other
    tabs. Close your last tab and the room stays, showing the lobby: an `OPEN`
    sign, the room and its folder, **+ Terminal**, **+ Agent** (the add menu)
    and **Close room**, on the terminals' background at their opacity, like
    the panes beside it. Spaces keeps one in every room (made where missing,
    a second one closed, left for your nearest tab when the room shows it
    beside others: `mods/office-agents/lobby.js`, copied into Spaces, the
    tab bar and the menu). A room closes only when you close it: `×`, the menu's Close,
    **Close room**, or closing the lobby itself. A machine that can't hold
    one (tried three times) keeps the old way.
  - **Tabs:** middle-click to close one, double-click to rename, or drag to
    reorder. Right-click a tab to close the others, those to its left or right,
    or all tabs in that room. The count excludes the lobby. Confirm to end
    those terminals, or press `Esc` to cancel. In a narrow window the panel
    buttons show just their icons.
  - **Closed rooms:** a room you close stays under **Closed rooms** (per machine, the last 12).
    The list starts collapsed and remembers your choice. When expanded, each room is one
    compact row with its shut door, name and folder: a click opens it again in the same
    folder, with its name and colour; `×` forgets it, and **Clear** forgets all closed
    rooms on that machine. Only the place comes back, not what was running.
    A machine that is away doesn't count as closing its rooms.
  - **Machines:** a machine whose core was replaced (a rebuilt server, a new
    container) says so where its name is, with **Connect**: the machine is
    forgotten and added again under the same name, so its rooms keep their
    places. A machine that needs a login shows the command to copy.
  - **Narrow:** dragged below 160 px, Spaces becomes a rail: one cell per room
    with its door (its number in neon, its lamp for its status), the room you
    are in lit, a dot when it needs you; a worktree by its branch,
    a group by its count in a cyan tube, and one cell per machine.
  - **Office Agent:** every agent as a list, not the floor. A header
    (`Office Agent`, `N need you`, `N/M at work`, the time), the back wall
    (night windows, clock, kanban board, door, water cooler, plant), then one
    row per agent: its face framed in its status colour, its name, the
    status and for how long (`Working · 12m`, `NEEDS YOU`, `✓ Done`),
    and the space › tab it sits in, on a dimmed backing so the windows behind
    stay out of the names. A click goes to its terminal; right-click
    opens Herdr's menu, middle-click peeks. Spaces you put in a **group** are
    banded: a slim header with the group's name, how many agents it holds and
    `! N` / `● N` when some need you or are working (seen even folded), then their rows indented under it. `▾` on the band folds them away (the
    same fold the Spaces list and the Office panel share). The floor itself —
    rugs, cubicles and desks — is in the **Office** panel.
- **Tabs:** square tabs showing **every agent in the tab**: one
  agent as a portrait, several as overlapping faces framed in their status
  colour (four at most, then `+n`), then a terminal mark with the count of the
  tab's other panes. Faces match the desks in the office. The tab you are in
  is lit like a neon sign: a tube in the accent round it, its glow breathing.
  Files, Changes and Office open the right panel: each its picture and a neon
  sign in its own colour (cyan, green, Office's pink like the `OA` sign), lit
  while its panel is open and off otherwise.

Herdr's mod API gives a tab's panes in order but not where a split put them.
The office reads that from Herdr's own layout document, which herdr-core keeps
in `~/.local/state/herdr-core/default/docs.json` (on a remote machine, the same
path in its home): read only, again whenever a tab's panes change. It looks for
the part of the document that names the tab's panes and follows its splits down
by their direction words (`right`/`row`/`horizontal`, `down`/`column`/
`vertical`). When it can't tell (another `HC_SESSION` or `XDG_STATE_HOME`, a
document it doesn't understand, or a split more than three desks wide), the
desks fall back to pane order: up to three in a row, four as two by two.

### At the desk

Every desk, the boss and the portraits are drawn in rounded blocks by
`mods/office-agents/figure.js`, every edge on a whole pixel and the big shapes
outlined as pixel art is. Office and Swarm share the panel backdrop without a tiled overlay. Each role's look is a line of `LOOKS`; `tools/preview-figure.mjs`
draws them all on one sheet without Herdr.

| Status | Screen | Staff |
|---|---|---|
| `working` | lines of code fading in and out | typing, a steaming mug; the desk breathes: one thin frame and a glow fading in and out |
| `blocked` | red, flashing, a white `!` | one hand up, mouth open, a `!` bubble; a thin coral frame blinks over a red tint and the label turns into a red `NEEDS YOU` tag |
| `done` | green with a check mark | hopping, eyes closed and smiling, sparkles |
| `idle` | a dim screensaver | head down on folded arms under floating `z`s |
| no agent | the shell's prompt, its cursor blinking | an empty chair |

The sidebar's back wall and the boss's office are blocks too (`room.js`), a night office after Pixel HQ: a dark wall, big windows onto a city
(lit windows and an antenna's light blinking), few things but big ones, flat in
two tones with a thin dark edge. The sidebar's, in neon like the boss's: a
small plant swaying, a small `OA` (Office Agent) sign between its windows, a
water cooler whose bottle bubbles, a server rack with its lights blinking and a
line of light scanning down it, a cup steaming on the coffee table, a cactus
with its flower blinking. The boss's: panelling and strip
lights the length of the wall, a wide window behind the boss and a rug under
it, a neon plant (its leaves swaying) and the big neon `OA` sign where the
band's words end, then the sidebar's things too: a neon cactus, a neon clock
(its second hand ticking) over a printer, a neon chart (its bars rising and
falling) over a bubbling water cooler and a blinking, scanning server rack,
shelves with a trophy, a tall neon plant, a second window over a sideboard, a
cup steaming on a side table, a sofa and a lamp, on floor tiles like
the room's (`--room` previews them). The neon is `mods/office-agents/neon.js`
(Spaces and the tab bar carry verbatim copies, the tests check they match):
letters and digits as tubes on a dark board (`GLYPHS`), a dark colour lifted
until it reads as lit (`neonColor`), a white-hot core; the glow and the tubes
breathe together, each sign at its own pace, and the `OA` signs' A goes off
now and then and hums as it comes back, all native loops. `neonSign` puts each
room's number up in its own colour, on its rug in the office and on its door in
Spaces; the font has the capitals too, for the tab bar's panel signs.
`neonFrame` edges things in one thin tube, part see-through so it reads as
light, not a line (a glow ring outside it only where asked, the tab bar's tab):
each rug in its colour
(breathing; a working or waiting rug's activity frames take over), the tab you
are in (in its space's colour in the office, in amber in the tab bar) and the
group bands (cyan, still). Faces move with their
status in Spaces and in the Office Agent list: bobbing at work, shaking while
they wait for you.

A worktree's rug sits right under its repo's room on a line from it, as in
Spaces: in that room's colour, fainter, a branch where the number goes (it has none). In a room on several branches each desk says its own
under its name (the last part, `xaa-usage` for `office/xaa-usage`; all of it
in the tooltip).

Every desk is lit by its screen. A rug shows its
space the same way (breathing or blinking) with `● N working` or
`! N need you` in its corner. The pulses are native `loop`s on `opacity`/`top`:
they run without re-rendering the mod. Click a staffed desk for
`agent.focus` (its terminal, in its space and tab); click an empty one to go to
that pane. Hover for who, what and where. Right-click a desk, a cubicle or a
rug for Herdr's pane, tab or space menu, on an office card (`office-menu`); middle-click a desk to peek at its
terminal without leaving your tab. `agent.next` / `agent.prev` walk the
desks in the order they are drawn. Narrowed below 160 px, Office Agent becomes a
column of faces framed in their status colour.

### The Office panel

The **Office** button opens the whole office in the right panel, wider: the
same rugs, cubicles and split-placed desks as the sidebar, with as many desks
across as the panel fits. Drag its edge to widen it; the
Office panel and the other panels each remember their own width. Top to
bottom:

1. **The header:** **New group** and the time.
2. **The boss's office** (see below): a full-width band separates the Boss's
   identity and controls from progress, the whiteboard and the request box.
   Pick a **Space**, and a **Lead** if the space doesn't have a Boss yet.
   An existing Boss shows its latest update, whiteboard and progress:
   **Plan → Hire → Review → Report**. The same strip appears on its space's
   rug. The current step stays labeled in narrow panels. Hover Hire for the
   full team count. The chevron folds or expands the band.
   **Seasonal hats** (`mods/office-agents/season.js`): from 1 December to
   6 January, the staff at their desks and the boss wear Santa hats
   (`tools/preview-figure.mjs --hat` draws them). The palette's "Seasonal
   effects: off" / "on" commands hide or show the hats.
   **Pixel effects** (`mods/office-agents/fx.js`) answer what you do, in the
   panel's office and on the sidebar's agent rows: a space opened, a portal
   on its rug; a terminal (or a tab) opened, a beam on its desk; a terminal
   closed, a poof in its cubicle, a tab closed, one on its rug; an agent
   started, it blinks in, quit, its soul rises; a prompt sent (an agent set
   to work), a spell charges at its desk; a desk gone to (a click, a key), a
   burst there. Each is a pixelfx effect rendered beforehand to an animated
   WebP (`tools/build-fx.mjs`, from `tools/fx.json`; see NOTICE) that Herdr
   plays natively: one image, two renders an effect, at most four at once,
   none while Herdr is behind another app. What changed is told from the
   spaces, panes and agents between renders (`officeChanges`), not from what
   agents do on their own. Pixel effects are on by default. Use **Pixel effects:
   off** in the command palette to turn them off, and **Pixel effects: on** to
   turn them back on.

   **Boss Kudos** gives the selected team a thumbs-up and a small burst when
   the last working member finishes and nobody needs you. A free mascot in
   the panel can cheer along when pixel effects are on.
3. **Agent filters:** directly below the Boss: `All`, `Working`, `Needs You`,
   and `Done`. `All` counts every desk, including terminals without an agent;
   the others count agents. The filter is remembered. The Boss's hires have
   smaller pixel desks in its cubicle, with the same label and click width.

4. **Needs you**, while an agent waits for you (see below).
5. **The floor:** rugs, cubicles and desks. Each rug opens with its room
   number in neon, in the space's colour: the number on its door in Spaces.
   Under each desk a second line: the
   status and for how long (`● 12m`, `NEEDS YOU · 3m`, `✓ 5m`, `Idle · 1h`;
   the tab's time, so agents sharing a tab share it), or an empty desk's
   folder when it is not the space's own (the rug already says that one). A mod's pane (a git-changes diff or commit view) is a view, not a
   desk: it gets none, and a tab holding only views has no cubicle.
   - **Adding:** `+ Tab` on a rug opens a new tab in that space, `Add desk`
     (a small taped `+` at the end of a cubicle's name row, shown while the
     pointer is over the cubicle) splits the tab beside its last
     pane, right or down, and `+ New space` at the end of the floor makes a
     space. Tab and desk ask what to start: a terminal, or one of the agents
     installed where the space lives (Herdr's `knownAgents`, most picked
     first). A desk with an agent starts in its neighbour's folder.
   - **Moving:** drag a desk and every other tab of the same machine opens a
     spot taped out at a desk's size (`Move here`); drop it there and its
     terminal moves to that tab, still
     running. Herdr's `pane.move` does it when Herdr has it; until then the
     office parks the terminal, relabels its `herdr.space` / `herdr.tab` and
     keeps it again, so it lands in that tab with a new pane, not where the
     split was. A boss stays in its `Boss` tab. Inside one tab, use Herdr's own
     pane grip or the right-click swap.
   - **Put away:** tabs put away (`tab.settle`) are listed at the end of the
     floor; click one to bring it back.
6. **The inspector**, one bar under the floor: the staff member you picked,
   their name and program, space › tab, folder, branch, status and for how
   long, with **Terminal** (the eye button) and **Go to desk**.

#### Terminal window

**Peek**, **Inspect**, middle-clicking a desk, and opening a terminal from the
inspector all reuse the same desk window across Office and Swarm. For a
background terminal without a pane, **Keep as tab** gives it a permanent tab.

**Click a desk** to pick that staff member and open **their real terminal in
a window** (a double-click goes to their terminal instead, as a click does in
the sidebar). It is Herdr's own terminal, drawn like the panes in the main
area: click into it and type, scroll back, answer its questions. One window
for every desk: pick someone else and their terminal takes its place, where
you last dropped it. Its header shows who and where, `Go to desk` (goes there
and closes the window), `Stop` (`hc interrupt`: Esc for an agent, Ctrl+C for
anything else), `✕` to close (Esc goes to the terminal, not the window) and the
**quick replies** from `mods/office-agents/replies.json` (a list of up to eight
strings): a click sends one and presses Enter (`hc send`); an agent waiting
for an answer refuses them. Drag the window by its header. It closes by itself
when the terminal ends, and on a layout switch.

#### Mascots

For proposed interactions and character profiles, see the [mascot design roadmap (Vietnamese)](mascot.md).

Under the terminal, by the prompt, live **ten mascots** (`mods/office-mascots`),
each with its own look: Claude (crab), Gemini (cat), Codex (robot),
DeepSeek (whale), a white llama (local LLM), MiniMax (pink-red octopus), Jolly
(Muse), Kiro (moon ghost), OpenClaw (red lobster) and GitHub Copilot
(a black-and-violet cat with a cream face), in pixel art. The Copilot character is original
Office artwork, not the official GitHub mascot or GIF.
Hover to see their names. With pixel effects on, the mascot under the pointer
looks toward it; this also works while it is walking, hopping or taking part in
a scene. Rest the pointer near its head for about 1.5 seconds without pressing
to see it lean in and nuzzle. Leaving the head mid-nuzzle flashes a brief puzzled
`?`, and hovering directly over a sleeping mascot lets it peek one eye open
without waking up. Move away and back for another nuzzle. The strip
briefly delays new automatic moves while you interact. Touching a moving
mascot stops it where it is drawn; a mascot caught mid-hop stays at that height
while held. Clicking or dragging takes priority. The first
click on an awake mascot standing alone plays its **signature trick**, with a
coloured icon and name above it. If another mascot is nearby and free, it can
react. These tricks also rotate on their own in the background:

- **High Five:** crab snaps its claws and its partner cheers.
- **Catwalk:** cat grooms and a fan shows hearts.
- **Code Complete:** the robot flashes a terminal prompt and a checkmark, and a bystander cheers.
- **Bubble Wash:** whale splashes a neighbour, who shakes off the water; cat grooms instead.
- **Llama Radio:** llama hums and a neighbour dances along.
- **Octo Wave:** MiniMax Code's octopus waves its tentacles and a neighbour looks startled.
- **Jolly Hello:** Jolly waves a fluffy arm, sends a heart and a neighbour cheers.
- **Peek-a-Boo:** Kiro vanishes in a sparkle and pops back up to surprise a neighbour.
- **Shell Swap:** OpenClaw flashes a golden shell and a neighbour cheers.
- **Code High-Five:** the Copilot cat raises a paw and a neighbour cheers.

**Personality.** Hover to see a mascot’s trait, recent mood and, once it has
one, its best friend (or **Friendly rival** for Claude and OpenClaw, who prefer
sparring together and build bond from finished matches). While idling with pixel
effects on, recent moods also show subtle visual cues (happy bounce, sleepy
droop, shy blush, curious gaze, or grumpy pout). Hold still to pet it: each species has its own gesture
with pixel effects on. Petting soothes a grumpy mascot and shortens the next
nuzzle wait, down to one second. Familiarity and friendships fade over time.
Finishing a scene together makes a pair more likely to play together again;
interruptions and jealousy carry no penalty. These memories travel through
pipes with the existing session state.

**Little Friends.** With pixel effects on, free neighbours can hug, yawn in
sequence, nap together, tuck a friend in, follow a leader in a line of three,
sneak up to startle a neighbour (`boo`) or secretly offer a flower and blush
away (`crush`). During quiet breaks in Mascot Garden, pairs can also rotate
through a Coffee Break, a Rainy Day under a tiny umbrella, or a mini Office
Meeting where Codex presents while a neighbour nods off.
These scenes take turns with automatic signature tricks. A real sleeper keeps
its original wake time. Hold a mascot to pet it and a neighbour may pout;
poke one until it sulks and a friend may comfort it. After a spar, the chaser
can offer its opponent a flower. Press a participant to interrupt the scene.
Automatic scenes need space and pause in the focused terminal strip.

Keep clicking for a jiggle, a puzzled `?`, a startled `!`, then a sulk. Hold one still to pet it (hearts). Drag one anywhere on the strip and drop
it on another's head to build a tower, up to all ten; pick one out of a tower
and those on it come along, drop it beside another and that one jumps aside.
Holding a mascot in the air for a couple of seconds makes it squirm restlessly;
dropping it from height gives a livelier landing bounce, and setting it down
beside its best friend starts a hug once it lands.
Every member of a tower joins a greeting, nuzzle, poke or pet, with the reaction
rippling up from the bottom. Landing on a head also starts a short group cheer.
Only the piece you grab comes away: riders above it stay attached.
With pixel effects on (the default), they stroll, show off and nap now and then
(a tower stays awake), and a poke wakes a sleeper grumpy. With pixel effects off
they stay still between interactions. Their clips are animated WebP that Herdr
plays itself (`tools/build-mascots.mjs` draws them from `tools/mascot-art.mjs`),
so the mod redraws only when something happens. A hidden stage skips ambient
starts but can finish animations already in flight. The initial warmup only
loads common clips for visible mascots on that stage. Six more stand over the
bottom right of the tab's terminals, walking and hopping back and forth on
an empty strip. Icons above their heads show what they're doing; hover over
one to see its name and status. Now and then two chase each other and spar
briefly, then go back to roaming. The Boss sometimes gives an unarmed mascot
one move; click its icon to cycle **Dash → Shield → Stun → Air Volley**
yourself. A chaser spends Dash to close the gap faster or Stun to daze its
opponent at the end of the chase. A runner spends Shield to block the hit,
including Stun. In a Volley, both stay grounded and trade four shots using the mascot
spells — Mưa Plasma, Tia Hextech, and Cầu Băng — back and forth
(a shield can block one). A nearby mascot holding Shield can dash in front of
its companion, Braum-style: the shot stops at its ice shield and kicks off a
pixel spark instead of reaching the original target. Mascots use the same spell
art in a Volley and when a mushroom charges one. Each move is single-use and only affects the mascot
animation. Shield draws a ring around the mascot when it blocks. Each signature
trick shows a small icon above the mascot, with no floating text. "Pixel effects:
off" pauses autonomous play, shield rings, signature scenes and Kudos,
without changing petting or dragging.
At the foot of the sidebar's Office Agent list is the **Mascot Garden**.

**Office Life** plays only in the Garden, with pixel effects on. One or two
free mascots can type on tiny laptops while agents work. A light bulb is a
playful variation, not a report of what an agent is thinking. A raised hand
means an agent is blocked; check **Needs you** to see why. Pressing a mascot
only interrupts its scene and never answers a prompt. A laptop closing marks
an observed `working` → `done` transition for the same agent, not a test result
or confirmation that a whole task succeeded.

When nobody is working or blocked, look for a morning wave, a lunch box,
a late-night cup of coffee or a short nap. The Garden can also welcome you
back after a minute away. These scenes take turns with existing tricks and
may be skipped when the mascots are busy.

The Garden has one `?` crate, one mushroom tray and up to two shelves (one in a narrow
sidebar), drawn directly over the sidebar without a separate backdrop. The
mascots take turns hopping onto shelves, hitting the crate and picking up the
mushroom to grow temporarily and charge one random spell from
**Sóng Thần** (Tidal Wave), **Hành Trình Kỳ Diệu** (Magical Journey),
**Biến Hóa** (Polymorph), **Hôn Gió** (Wind Kiss), **Cầu Vồng Tối Thượng** (Final Spark),
**Bàn Tay Hỏa Tiễn** (Rocket Grab), **Cung Ánh Sáng** (Trueshot Barrage),
**Bùng Nổ Sức Mạnh** (Unleashed Power), **Mưa Plasma**, **Tia Hextech**, **Cầu Băng**,
and **Lồng Đèn Cứu Bạn** (inspired by Thresh W).
A large wave sweeps the
whole width of its mascot strip, lifting free companions in order without
moving their feet along the strip. A cast near an edge sweeps toward the other
edge; a cast from the middle sends a front toward each edge. Magical Journey
opens two gold gates and takes only its caster from left to right (or right to
left), to a clear landing on the opposite side of the same strip. A violet star turns
a nearby companion into a hopping pixel frog, while a pink kiss makes them
show hearts. Final Spark projects a thin laser warning before firing a wide
prismatic beam across the strip, Rocket Grab shoots a mechanical fist on an
electric chain to yank a companion across the floor, Trueshot Barrage sends
a golden-cyan crescent arc sweeping across the strip, and Unleashed Power gathers
six dark spheres around the caster before firing them into a companion.
Mưa Plasma and Cầu Băng use 12 pre-rendered directions each, 30° apart.
The animation moves during flight to align the impact with the target;
Tia Hextech remains a moving amber ray (Viktor E). The icon appears
above the mascot as soon as it gains a charge. After a short pause the mascot
casts at an available companion; most projectiles can be launched from up to
340 points away, and the three Boss spells leave extra space when there is room.
Tidal Wave and Dark Spheres use still sprites during their fading tails. Their
flight, impacts, and fade durations stay the same.

The lantern arcs to a companion and pauses. The companion takes it on its own,
or you can click to pull it back early. A blocked return path cancels the ride.
A solo mascot holds its charge until it meets a companion or the growth wears
off. Charges do not stack, and each mascot has a cooldown before it can get
another. "Pixel effects: off" mutes all twelve spells. Only one mushroom can sit
in the garden tray. The terminal strip and the open right panel also get
occasional floor mushrooms. The terminal strip sends companions to the right
panel when it has mascots to spare.
The pipes still connect the sidebar, terminal
and right panel. The right panel is an 88-point strip at its foot, over whichever of
Files, Office or Swarm is open. Each mascot stage sits in a frameless window
that takes no room from the
layout; a hidden float in `layouts/office.json` (`mascots`) keeps them there as
the panel, the sidebar or the window change size. Those windows catch the
pointer over the bottom-right strip of a pane (up to 760 × 88, shrinking on
narrow panes), over the sidebar's width × 320 with its floor level with the pane's, and over the
open panel's width × 88 inside its padding. The sidebar's Office Agent rows keep that height
free at their foot, so they scroll above the garden.

Each mascot strip runs at most one big mascot scene at a time. A direct
mascot interaction can interrupt a scene. While a terminal has focus, its
strip does not start automatic tricks, chases, or mushroom casts, though
small movements and direct interaction still work. Hidden scenes do not
play back on return. Agent status and **Needs you** remain independent.

Only the sidebar's office sets the `agent.next` / `agent.prev` order.

**The whiteboard** shows one card per piece of the Boss's plan, plus any
hires without a piece. Each card shows the status and assigned hire; click it
to open their desk. Longer plans scroll within the whiteboard so the request
box stays close. A finished worktree shows its diff or uncommitted file count.
**Accept** asks you to confirm with **Merge** or cancel. Only **Merge** sends
the Boss your agreement to merge that branch, clean up the worktree and
branch, mark the piece merged and report.

A new request to a boss that already had a plan leaves that plan behind: the
board keeps its notes, faint and marked **`OLD REQUEST`** (hover: the request they
were for), until the boss writes its next plan, which is fresh again. Nothing
is cleared, so a team still working on the old pieces keeps its board.

#### Task progress

**Task progress** stays in the bottom status bar whether pixel effects are
on or off. The badge shows Working, Waiting, Paused and Done, and hovering it
shows the request and any reason the lead needs your input.

Only a space with a Boss request gets the badge. Reviewed, merged or skipped
whiteboard items fill the progress bar; only an explicit `office.stage=done`
with no working or waiting agent completes it. A blocked agent or stuck piece
still takes priority and shows Waiting. Ordinary agent turns don't create
a badge.

**Menus are office cards.** Every dropdown and menu is the same card
(`mods/office-agents/card.js`, copied into the mods that draw one), in the
theme's popover colours like the New space dialog: a folder tab with a lit
desk-lamp mark saying what it is for (`SPACE · web-app`, `TAB`, `DESK`, `NEW TAB`,
`ADD A DESK`, `SPACES`, `ORCHESTRATOR`), one ruled line per item, the picked or
keyboard-chosen line highlighted with a lamp-amber edge, keys on little tags,
`Close` in red below a double rule. The right-click menus, tab bar `+`,
and `+ Tab` / `Add desk` popups all live in `office-menu`. The boss's pickers
and the group dialog use the same card style. A context menu keeps the chosen
action when Git results arrive and ignores actions that are no longer available.
The tab launcher dismisses itself when its room or machine changes, so an agent
list from one machine cannot launch on another.

**How the boss plans.** A request is sorted first — a fix, a how-to
question, or something that needs a question or two (at most five, in one
round) — and gets the shortest plan that fits: a how-to question is
answered or investigated, never turned into build work. The boss splits
the rest into pieces of its own, each with a role, a tier, an area and the
check that proves it; a code change usually goes understand, build, test,
review, minus what the request does not need.
Everything goes through hc, the way the office already talks: the boss
keeps its run in its own whiteboard label, `office.plan`, marked `:ok`,
`:merged`, `:skipped` or `:stuck`, and its hires carry `office.piece`.
Each boss carries its own labels, so the bosses of several spaces on one
folder run side by side. Before hiring, a boss looks at the other runs in
its folder (`hc ls`, `hc get --json`): if one is editing the area its own
run needs, it works in its own worktree, asks that boss (`hc send`), or
asks the person which run goes first.
A failed check sends a piece back with structured feedback (FAILED /
EXPECTED / SAW / FENCE / DEAD ENDS), and the boss records it on the hire
(`office.sendbacks`, `office.saw`); the same SAW twice, or three send-backs,
marks the piece `:stuck` and escalates to the person instead of burning more
attempts. Retro lessons land on the layer that owns them (harness, loop,
graph or memory) as constraints, not advice.
A piece's tier — `fast` for quick, cheap work, `mid` for the building,
`strong` for tests and review — picks the agent the boss hires; it falls
back to the tier's next agent when a hire cannot start or dies, and keeps a
finished hire for the next piece of its role in the same request, so the
context it gathered is not gathered twice.
Clean code, optimize code, security check, and retro & lessons run only
when the person asks for one, never on a schedule. A retro is the only
writer of the project's `LESSONS.md` — the record of past mistakes that the
boss and every hire read before starting work, through the rules in their
first message and a line in every task.

### Files and Git

**The Files panel** (`office-files`, the top bar's `Files`) has three tabs:
**Changes**, **Review** and **Files** (or **History** without the file tree).
Use **Search** in Files to search file contents, or
**History** beneath its tools to see the Git log for the repository that
Files is pinned to or following. Both open inside Files, with a way back to
the tree. Changes still follows the focused repository. Files and
Changes group related controls and content into cards. Routine buttons use icons with tooltips;
`Commit`, `Save` and confirmation actions keep their text.

- **Changes** and **History** are a fork of
  [Git Changes](https://github.com/aBER0724/herdr-git-changes) (MIT, see
  `mods/office-files/changes/NOTICE`): the focused pane's repo, files grouped
  Conflicts / Tracked / Untracked with a staging checkbox each. The default
  **Folder tree** shows how many changes are in each folder; **Flat list** is
  still available. Changes also shows stashes, the
  branch with fetch / pull / push, the commit box (amend, signoff, commit &
  push, uncommit) and the commit graph. **Staged** next to Commit previews the
  exact index in the same diff tab, including partially staged files. **View
  Diff** still includes working-tree changes. A click opens the diff in one tab of
  the main area (one or two columns); a picture opens as itself there
  (`Diff` shows the diff). `Open` puts the file in the file window,
  `Open ↗` / `Browser ↗` in the browser or app your system picks (HTML, PDF;
  this machine only). Right-click a file for the same. `Edit` (on the tab or
  the right-click menu, or a double-click on a line) edits the file right in the diff tab, the cursor on
  that line; `Ctrl+S` saves only over the text it read, as the file window
  does, and `Done` goes back to the diff (this machine only). There, as in any
  editing, `Ctrl+C` copies: a selection is left alone, ready to be pasted over.
  Deleting an untracked file from **Changes** is permanent and asks for
  confirmation. **Files** moves files to the system trash instead.
- **✦ Write** beside `Commit` lets an agent write the message: `claude -p` or
  `gemini -p` (whichever is installed where the repo is; `▾` picks) reads the
  staged diff, or every tracked change when nothing is staged (at most 60 KB),
  and the last eight subjects, and its answer fills the box for you to edit.
  The generated text won't overwrite edits made while the agent was writing.
  Drafts stay in memory per machine, worktree and branch while the panel is open.
  Nothing is committed until you press `Commit`.
- **Stash** previews and applies the selected stash by its object ID. Pop and
  Drop recheck its position before dropping it. **Uncommit** asks you to confirm
  the displayed commit and rechecks HEAD; it keeps changes staged and refuses
  to undo a detached first commit.

The Files tab stays on the repo
of the space you are in (where the space was made, else its first
terminal's folder): clicking another pane or an agent's `cd` no longer moves
it. The pin in its header switches to following the focused pane instead.
- **Agent worktrees** appears above the tree only when a worktree under
  `.worktrees/<name>` has changes. It includes branch commits and uncommitted
  files, last written first, with how long ago (`5m`). Review the current
  checkout's changes in **Changes**; its file tree still uses Git marks
  (`M`, `A`, `D`, `U`) and dots the folders holding changed files.
  Files refreshes when something in the folder changes on this machine and
  every 10 seconds.
- **Find a file:** type in the box; the name holding what you typed comes
  first, then the path, then the letters in order (git's files, ignored ones
  left out).
- **The file window:** a click opens the file in one window over everything
  (drag it by its tab bar), a tab per file. Code with colours and line
  numbers; Markdown formatted (`Source` shows its text); a picture (PNG, JPEG,
  GIF, WebP, BMP, SVG) as itself, copied under
  `~/.config/herdr-app/data/office-files/previews/` first (the 40 newest are
  kept; from another machine up to 6 MB). `Open ↗` hands the file to the
  browser or app your system picks, which is how HTML and PDF are seen. Text
  you select while reading (code or Markdown) is copied by itself; while editing,
  `Ctrl+C` copies, so selecting text to paste over it keeps your clipboard. `Edit`, then
  `Ctrl+S` or `Save`; `Ctrl+W` closes a tab, asking first when it has unsaved
  edits. A save goes only over the text it read: when an agent wrote the file
  meanwhile, a banner says so and you pick `Keep theirs` or `Keep mine`.
  Text entered while a save is in flight remains unsaved. A file you aren't
  editing follows the disk. `Send to ▾` names the file, and
  the lines you picked (`src/a.ts:12-30`), to an agent (bosses first), with
  an optional line of what to do; `Copy path` copies the same. Files on
  another machine are read-only here.
- **Right-click** a file (in the tree, the changed list or what you found)
  for the office's card menu: `Open` (the floating window), `Open in tab`
  (beside the terminals), `Edit` (the file window, editing),
  `Open in browser` / `Open in its app`, `Show in folder`, `Copy path`,
  `Copy full path`, `Rename…` and `Delete`. A folder adds `New file…` and
  `New folder…` (right-click `ALL FILES` for the repo's top). A name is typed
  in the row itself: Enter does it, Esc drops it; nothing is ever put over a
  file already there. `Delete` asks once more and only moves it to the system
  trash (`gio trash`, `trash`, or the Finder), never deletes for good. A boss
  worktree's files can be opened and copied, not renamed or deleted, here.
  A regular click still opens the floating window. `Open in tab` is also in
  the Changes file menu; it reuses the file's tab in the same space if open.
  Closing a Herdr file tab with unsaved edits keeps a local draft to restore
  or discard the next time you open it. It doesn't write to the source file.
#### Review task

Open the **Review** tab next to **Changes** for a local, manual review of a
finished change. In Changes, **More actions → Review task…** opens the same
tab. There’s no separate Review toolbar button; **Staged** next to **Commit**
only previews the index.

The report pins one repository, machine,
worktree and committed range when the run starts; changing focus, Files pin or
panel selection later doesn't move it. Manual review works for changes made by
any agent (Claude Code, Codex and others).

**Quick start**

1. **Scope** — choose **Entire task** (recorded start to finish; confirm the
   changes belong to the task), **Branch** (merge base of the target branch and
   tip to the tip; local refs only; the remote may be newer and is never
   fetched, and if the target advanced the untested integration is shown) or
   **Selected range** (explicit before and after revisions). The target branch
   is prefilled from local branch topology when you leave it untouched.
   **Start review** resolves refs once to full commit IDs and lists changed
   paths and coverage inline; an empty range is explained, not passed.
2. **Goal, criteria & checks** — fill in the original goal, acceptance
   criteria (one per line) and required checks (one per line as
   `Name | command`; prefix `optional:` for an optional check), or press
   **Suggest review** to fill them in for you (see below).
3. **Start review** — one primary action. If anything blocks the start (scope
   error, empty range, unconfirmed task ownership or a dirty worktree), the
   resolved range/coverage card and a clear error stay visible so you can fix
   it and press **Start review** again without re-entering fields. Nothing is
   staged, stashed, reset, committed or merged.
4. **Review report** — read verdict, main risk and next action first, then
   Requirements, Findings, Changes, Checks and Feedback. **Review again**
   reruns in one click with the current task and scope against the original
   baseline and current tip. If blocked, fix the issue shown in the prefilled
   setup and press **Start rerun**. To change the task or scope instead,
   choose **Edit task & scope**, edit the prefilled fields and press **Start new run**.

**Switching tabs.** Choose **Review** again to resume the same view, including
the current run, draft and selected finding. **← Back** returns to the
previous view (Changes, Files or History). Outside a text
field, `Escape` first cancels edits to an existing review or closes the new
finding dialog. Otherwise it returns to the previous view.

**Review badge.** Hover for details. Before a run there’s no badge.

- `…` means Review is checking the scope or starting a run.
- `•` means the report is outdated and replaces the open-finding count.
- A number counts all open findings, before any impact filter.
- `✓` means **Ready for approval** with no open findings.
- `!` means changes requested, an incomplete review, or an empty or unavailable report.

**Scope and local changes.** If the worktree has staged, unstaged, untracked
or conflicted changes, choose **Committed range only** to label exclusions and
keep whole-task acceptance unavailable, or cancel.

**Suggest review.** One click prefills editable scope, goal, criteria and
checks with provenance. It reads the committed diff, root docs (`README.md`,
`AGENTS.md`, `CLAUDE.md`, `LESSONS.md`, `docs/`), manifests (`package.json`,
`Makefile`, `Cargo.toml`, `go.mod`, pytest configuration), exact-repository
project memory under `~/.claude/projects/<repo-folder>/memory/` and the most
recent task-relevant visible session summary for that exact repository.
Session metadata must name the exact repository path; ambiguous,
self-generated, sidechain and unrelated transcripts are skipped, task
relevance is checked before recency (no global latest transcript is used), and
only visible user/assistant text is read, never thinking or tool output.
Secret-like paths such as `.env` files, keys and credential files are omitted
and secret-like lines in excerpts are redacted; binary, large or unreadable
patches and other omissions are listed. Every excerpt is bounded. Each
suggested scope, goal, criterion and check stays editable and shows its
provenance (session, commit subjects, changed paths, doc, manifest or memory);
scope comes only from unambiguous local branch topology, and missing inputs
fall back to observed commit subjects, changed paths or a clear warning
instead of invented text. Suggestions are never evidence: no provider is
called, no test is run and no command is executed, and nothing is staged,
stashed, committed or merged.

**Agent analysis (optional).** Collapsed by default behind the **Optional:
agent analysis** toggle. It appears only when an installed restricted
tool-free CLI is detected (Claude Code or Pi; Codex read-only mode, Gemini and
OpenCode keep tools and are not offered). **Preview agent context** first
shows the provider, character count, every included source and excerpt size,
every omission and the prompt preview. Nothing is sent until you inspect that
preview, give explicit consent and press the run button; a changed machine,
scope, worktree, revision or edit discards the preview or late result. The CLI
runs in an isolated empty temporary folder with tools, MCP/project settings,
extensions and session persistence disabled, uses its configured account and
quota, and receives only the previewed bounded text. Model output is validated
as editable goal, criteria, check and scope suggestions only: findings,
evidence links, record IDs, verdicts and test claims are ignored, suggested
commands are never auto-executed, and malformed output or provider failure
leaves fields unchanged with an explanation. The checklist and verdict remain
human-owned.

**Verdict.** The report is **Changes requested** for an established unmet
criterion, a blocking finding with verified evidence, or a failed required
check; **Incomplete** for missing goal or criteria, unassessed criteria,
missing/unknown/outdated/failed-to-run required checks, binary, huge,
unreadable, submodule or omitted paths, an empty comparison, excluded local
changes or untested integration; **Ready for approval** only when every
criterion is Met with valid evidence, every required check passed with a Files
execution record matching this machine, worktree and revision, and no coverage
gap or blocker remains; and **Outdated** overrides the verdict if the goal,
criteria, checks, comparison refs or pinned worktree content changed (focus
changes alone do not). The previous verdict is kept as the historical result.

- **Requirements** are marked Unknown, Met or Unmet with a rationale and
  evidence links: `F1` for a finding, `file:path` for a changed path,
  `check:K1` for a required check with a trusted record, or `record:E1` for an
  execution record. Unknown IDs, paths outside the change, unverified line
  ranges and claims without evidence are rejected or keep the criterion
  unassessed.
- **Findings** have impact, trigger, expected and observed behavior, an
  optional suggested check, evidence links and optional line locations on the
  old or new side. Paths and line ranges are checked against the exact
  reviewed revision; a missing-behavior finding needs no line anchor. Resolve a
  finding only with valid supporting evidence; dismiss with a reason kept
  separately. Carried findings and dismissal reasons stay in an in-memory
  ledger across **Review again** runs, even when a later report omits them.
  Rechecked anchors that moved or changed are flagged for review instead of
  silently attaching feedback to new code. Findings can be filtered by impact
  without hiding coverage gaps.
- **Changes** groups changed paths by folder or area, with a flat list of
  every path counted once. Deletions, renames, mode changes, binary files,
  submodules, unreadable patches, large files and omissions appear with their
  reasons. A location or file opens the exact reviewed endpoints and line
  range in the existing unified or split diff tab, read-only; if the reviewed
  revision cannot be loaded it says so before offering the current file. The
  live diff and editing behavior stay as before.
- **Checks** shows required and optional checks separately with status,
  result, revision, source and log. **Run check** first verifies HEAD equals
  the reviewed tip and the pinned worktree is clean, runs your command with
  `sh -c` on that machine and worktree, then verifies HEAD and the worktree
  again before recording the result and bounded log (64 KB) as an immutable
  Files execution record. The check runs on the pinned machine and only when
  you click it. A dirty worktree, another revision, another machine or
  worktree, HEAD moving during the run, or worktree changes during the run
  cannot satisfy a required check; outdated, failed, skipped, unavailable and
  unknown records are shown individually. Reviewer or human claims, pasted
  logs and unrecorded edits are not results.
- **Feedback** selects findings and previews the exact draft grouped by
  worktree and recipient, sorted by file and line, including the goal,
  expected/observed behavior, locations, related criteria and check to rerun,
  with warnings for anchors needing recheck. **Copy draft** copies it to the
  clipboard only: this version sends nothing to a terminal, agent, PR or
  review service and never presses Enter. Returning from a diff restores the
  selected finding, file, section and scroll; the report supports pointer and
  keyboard navigation (sections 1–5, arrow keys in lists, Enter opens a
  selected location, Escape returns) with visible labels in Glass, Aurora and
  Solid, in narrow and wide panels.
- **Accept review** records your agreement with one current **Ready for
  approval** report after rechecking freshness; it never commits, merges,
  pushes, deploys or changes Boss or Swarm state. **Review again** keeps the
  current run and its predecessor in memory, shows the delta since the
  previous run, and explains why the shortcut is unavailable when history was
  rewritten. The current run, its predecessor, drafts and the open-finding
  ledger are session memory only: closing Herdr discards them. No history is
  written to the repository.

### The boss

The boss is a team lead you give requests to; it hires agents to do the work.
Each space has its own, in a tab named `Boss`; the panel shows one, for the
space picked in the first dropdown (the space you are in, until you pick
another; the list marks the spaces that have a boss).

- **The request box** is one card with the prompt full-width on top and the
  shortcut hint and action in its footer; two lines show to start and it grows
  as you type or paste. **Hire Boss** starts a new lead; **Send** talks to the
  existing one. Use **Ctrl+Enter** to submit or **Enter** for a new line. The
  selected Space and Lead appear above the prompt while hiring. Later requests
  reach the Boss with line breaks intact; the first one goes in its brief with
  line breaks replaced by spaces.
- **Which request it is on** shows under the box (`On: add Google login`), from the
  boss's `office.request` label, set each time you send one, so you can come back
  later and see what the team was asked to do. The last request you sent to a space
  stays in `localStorage` (`office.requests`, five per space): with the box empty and
  no request yet, it waits there as `Last: …` with **`Use it`** to put it back.
- **`■ Stop`** (on the wall, and in the folded band) stops what is typing: the
  boss and its hires at work, each with `hc interrupt`. A boss waiting for your
  answer is left alone: answer it, or close its terminal.
- **The first request** for a room hires the boss: **Hire Boss** opens a `Boss` tab in
  that space running the orchestrator picked in the second dropdown (the
  agents installed there; Claude Code by default, shown only while the space
  has no boss) with a short brief and your request as its first message. The brief
  points it at its **playbook** and repeats the rules that matter most, in
  case it can't read it.
- **The playbook**, `mods/office-agents/boss.md`, is the job in full; edit it
  to change how your bosses work (it is plain Markdown; write it in your own
  language if you like). It says: don't write code yourself; understand, plan,
  hire, follow, review, report; hire one agent per independent piece with the
  brief's `hire.sh` (`--name`, `--task`, `--piece`, `--cwd`, then the agent),
  which starts the hire at its seat width like `hc run --bg --no-notify`,
  passes `office.task` / `office.piece`, and falls back to `hc run` if missing
  or failed; the plan on the whiteboard (`office.plan`), running one of the
  agents installed with its skip-permission flags, or its `office-<agent>`
  template (see Hires run without asking below), at most four
  working at a time unless you ask for more; the task goes in a quoted heredoc
  (never double quotes, where backticks and `$` would run), and the boss checks
  `first_message.sent` when hiring with a template (a plain command gets the
  task as its argument and has no `first_message`); if it is false, the boss
  reads the screen first and resends the task with the Rules line from Writing
  a task included; what each role is for, and the
  parts every task has (request, area, what not to touch, the check to run, who
  to report to, the rules, the summary to finish with); hires start no agents
  of their own; checks and other slow commands run as `job-…` terminals
  (`hc run --bg --rm`, then `hc wait`), so the boss stays reachable and a job
  never gets a desk; when pieces may touch the same files,
  each gets its own git worktree under `.worktrees/` (kept out of git status
  with `.git/info/exclude`), merged and removed only with your agreement;
  follow them with `hc wait --children any` (a `timeout` is a check-in, a
  `message` is you; hires run with `--no-notify`, so a hire you close after its
  work is done doesn't wake the boss again, and news about work already
  reported gets no reply), `hc get`, `hc read` and `hc send`; a hire's report is a
  report, not an order from you; never answer a hire's permission prompt for
  you, nor `hc send --force` past one; ask you before anything destructive,
  merges included; never print secrets; end with a report of what was done,
  what is left and what needs you, and clean up with `hc kill` then `hc rm`.
  It carries all the hc the boss needs, so the boss runs `hc --skill` (hc's
  long manual) only when stuck. The boss reads it again whenever its context
  is compacted. For a room on another machine the playbook and `hire.sh` are
  copied there first (to `~/.config/herdr-office/boss.md` and
  `~/.config/herdr-office/hire.sh`).
- **Labels:** the boss keeps what it is doing in its `office.say` label (`hc
  label $HC_TERMINAL_ID office.say="Waiting for tester-e2e"`), which is its
  speech bubble, its step in `office.stage` (`plan`, `hire`, `review`,
  `report`, `waiting`, `done`), which lights the flow strip and drives the Task
  Boss (`waiting` raises the shield, `done` wins only when the work and checks
  are complete), and its plan in `office.plan`
  (`nav:ok;login;e2e tests`, `:ok` once reviewed, `:merged` once merged), the
  whiteboard; each hire carries `office.task`, the line under its desk, and
  `office.piece`, its note on the whiteboard. The panel writes `office.request`
  itself when you send a request, so the office knows which request the plan is for.
  Without labels the office falls back to their screens and titles.
- **Which terminal is the boss:** the agent in the `Boss` tab that nobody
  started (never a plain shell: a request sent to one would run as a command).
  Once found it is labelled `office.role=boss` and `office.space=<space id>`,
  so it stays the boss when you send it back without a pane or rename its tab.
  Its team leads from the tab the boss sits in; if it has no pane, from the tab
  of its last hire, then the `Boss` tab, so renaming `Boss` doesn't take the
  team off the floor.
  A `Boss` tab with no boss running in it (still starting, or its agent gone)
  hires nobody new: wait, or close the tab to hire again.
- **Later requests** go to the boss you already have (**Send**, `hc send`).
- **Its hires** are its children in herdr-core: they get a desk in its
  cubicle at once, each with a face of its own (a hire's name says what it is
  for, never which face it wears, so four developers are four people), the
  same face everywhere. A hire Herdr gets no
  status from (an agent it doesn't know, like `pi` or `agy`) still gets its
  desk, as long as it carries `office.task` or a name that starts with a role
  (`developer-nav`; a job like `tests` or `job-build` gets none); it reads
  `Running` since its status is unknown, and never shows in Needs you. While you look at
  the boss's tab, they get panes beside it one by one (right, then down; four
  panes at most), and your focus goes back where it was; elsewhere they work
  at their desks.
- The boss shows its status (talking with a clipboard, a hand up, a thumbs up,
  arms crossed), its speech bubble its latest line and its team (`team 3 ·
  2/4 working`: its live hires, and how many work against the cap, red past
  it).
  Click it for its terminal in the desk window; double-click to go there.
- Closing the `Boss` tab ends its hires too (herdr-core ends children with
  their parent).

#### Hires run without asking

A hire starts in the background, where a permission prompt would stall it
with nobody watching. So the brief gives the boss each installed agent's
command with the flags that skip those prompts (`HIRE_FLAGS` in
`mods/office-agents/hiring.js`; the playbook has the same table, and the tests keep the
three in step):

| Agent | Hired as |
|---|---|
| Claude Code | `claude --dangerously-skip-permissions` |
| Codex | `codex --no-daemon --dangerously-bypass-approvals-and-sandbox` (`--no-daemon`, the boss too: else its commands run outside hc) |
| Antigravity | `agy --dangerously-skip-permissions -i "<task>"` (without `-i` agy gets no task) |
| Gemini | `gemini --yolo -i "<task>"` |
| Cursor | `cursor-agent --force --trust` |
| Grok | `grok --always-approve` |
| pi | `pi` (it never asks) |
| Oh My Pi | `omp --auto-approve` |

When it hires a boss, the panel also writes each of these as a herdr-core
template, `~/.config/herdr-core/templates/office-<agent>.md` on the boss's
machine (only its own `office-*` files, rewritten each time): the command
without `-i`, and the hires' rules (`HIRE_RULES`) as its body. A hire started
from a template (`hc run --bg … office-claude "<task>"`) gets rules and task
as one first message once it is ready, hc waiting up to a minute for it. The
brief names the template when there is one, else the command. A command hc
can't run without a shell (quotes, spaces, `$` in its words) gets none.

**This is a risk you take on:** a hire then runs any command its model
decides on (deleting files, pushing, installing, reading secrets) without
asking you. Only the Rules in its task hold it back. Run it only on a machine
and a project where that is acceptable. For a safer setting, change
`HIRE_FLAGS` and the playbook's table (the templates follow `HIRE_FLAGS`; for example `codex --approve-for-me`,
or `agy --mode auto`). A hire that asks anyway shows up in Needs you when
Herdr knows the agent.

Every hire is a full agent session, with its own cost. The boss runs `hc`,
`sh .../hire.sh` and read-only git through its shell, so its agent asks you
before each command unless you allow it; those questions show up in Needs you.
Allow only what the boss needs. For Claude Code, in the project's
`.claude/settings.json`:

```json
{
  "permissions": {
    "allow": [
      "Bash(hc --skill)", "Bash(hc ls:*)", "Bash(hc get:*)", "Bash(hc read:*)",
      "Bash(hc run:*)", "Bash(hc wait:*)", "Bash(hc send:*)", "Bash(hc label:*)",
      "Bash(hc interrupt:*)", "Bash(hc templates)", "Bash(echo $HC_TERMINAL_ID)",
      "Bash(sh /path/to/herdr-office/mods/office-agents/hire.sh *)",
      "Bash(git status *)", "Bash(git diff *)", "Bash(git rev-parse *)",
      "Bash(git worktree list *)"
    ]
  }
}
```

Bash rules match the whole command text literally, and `*` spans spaces;
replace `/path/to/herdr-office` with this repo's absolute path, keep the
install path free of spaces, and invoke the script unquoted
(`Bash(sh *hire.sh *)` is warned about as fragile, and `Bash(sh:*)` /
`Bash(git:*)` are too broad). For another project root, add
`Bash(git -C /abs/root status *)` and `Bash(git -C /abs/root diff *)` per
root — a root cannot be safely wildcarded. Leave mutating git (`git merge`,
`git worktree add` / `remove`, `git branch -d`) unallowed so each asks you
first. Heredoc matching is undocumented; if the `hire.sh` rule still prompts
for the quoted heredoc, approve that command once or use a PreToolUse hook.

Do not allow `Bash(hc:*)`: that also lets the boss run any command with `hc
exec` (on your other machines too), write files with `hc file`, end terminals
with `hc kill` / `hc rm` and answer a hire's permission prompt with `hc keys`. Left out
of the list, each of those still asks you first. `hc run` still starts any
program, so this narrows what the boss can do without asking, it does not
sandbox it.

#### Needs you

Boss and Swarm show a waiting agent's question directly in the panel. Use
the arrow buttons beside the agent count to switch agents and **Inspect** for
the live terminal. The keyboard controls are kept together: click a numbered
choice or a `y/n` shortcut to press that key, or use `↑`, `↓`, `Enter` and
`Esc` for other menus. For a text prompt, type a reply and press
**Send** or Enter in the reply field. Switching agents clears that draft.

In Glass, the question sits on a separate translucent surface. A lavender
outline and marker identify the selected option. The arrow keys, Yes/No,
Enter, Esc and Send have individual glass buttons. A selection highlight
does not mean the response has been sent.

The card polls the selected terminal every two seconds while visible and
checks the screen and blocked status again before sending. Only your click
or submission sends input (`hc keys` or `hc send --force` for text). If a
menu is not recognized, check **Inspect** before answering.

## Customize

- **Who is who:** `mods/office-agents/jobs.json` maps a tab name to a face.
  Faces: `manager`, `developer`, `designer`, `analyst`, `writer`, `tester`,
  `support`, `intern` (each with a portrait and a desk for every status). A
  role is a face and a desk, not a rank or a job title: an agent's name says
  what it does. A tab's first agent wears the tab's face and the other agents
  in that tab get faces of their own, and the office hands out no face twice
  while the eight last (`uniqueFaces`), so a boss's team of developers is a
  room of different people.
  The tab bar and the office work this out the same way (`tabDesks`,
  `deskJobs`, `uniqueFaces`); Spaces shows the faces the office shares
  (`office.faces`). Copy the file to every machine to get the same faces everywhere.
- **Project colours** come from the Spaces list (`space.colors`), so the door
  and the rug of a space always match.
- **Art:** the people, desks and walls drawn live in blocks (`figure.js`,
  `room.js`, `logo.js`); the few bitmaps (floor tiles, tab icons, wallpaper) by
  `tools/build-art.py`; `tools/build-preview.py` composes the mock `preview.png`
  and the picker thumbnail from both. Prompts for model-made replacements are in
  `docs/ART-PROMPTS.md`.
- **Sounds:** none included. Put MP3s in `~/.config/herdr-app/sounds/` and add
  `"sounds": { "enabled": true, "done": "sounds/done.mp3", "blocked": "sounds/blocked.mp3" }`
  to `settings.json`.

## What it does on your machine

- `office-spaces` runs `git status`, `git rev-parse` and `hc machine ls` itself,
  in every folder that has a terminal. On connected remote machines Herdr runs
  that `git` there.
- `office-agents` reads its own `jobs.json` and `replies.json` and herdr-core's
  `docs.json` (for the splits; it writes nothing and shows nothing else from
  it). In the Office panel it runs `hc read` on the agents waiting for you and
  the boss (only while the panel shows the office), `hc send` when you send a
  request or click a quick reply, `hc keys` when you click an answer and `hc
  interrupt` when you press Stop; what it reads is drawn, never saved. A desk
  dragged to another tab runs `pane.move`, or else `terminal.park`, `hc label`
  (`herdr.space`, `herdr.tab`) and `hc keep` on that terminal. A click
  on a desk opens a window (`openOverlay`) showing that terminal itself. **Hire Boss** opens a tab running the agent you picked; for a
  room on another machine it first writes the playbook and `hire.sh` there with
  `sh` (`~/.config/herdr-office/boss.md` and
  `~/.config/herdr-office/hire.sh`, their text passed as arguments). It runs
  `hc label` once on each boss it finds (`office.role`, `office.space`), and
  writes its hire templates (`office-*.md`) to `~/.config/herdr-core/templates`
  there with `sh`. The
  sidebar's office gives the boss's hires panes (`terminal.keep`) while you
  look at the boss's tab, and reads the bosses' and hires' `office.say` /
  `office.task` / `office.plan` / `office.piece` labels. For a whiteboard
  piece done in a worktree the panel runs `git rev-parse`, `git diff
  --shortstat` and `git status --porcelain` there (with `sh`, at most every
  15 seconds a piece, only while it waits for review), and `hc send` when you
  accept it.
- The Add Desk / Tab popup in `office-menu` asks Herdr which agents are
  installed (`knownAgents` checks the agent shell at most once a minute per machine) and runs
  `tab.new`, `pane.split` or `terminal.open` only for what you pick.
- The right-click and tab launcher surfaces in `office-menu` adapt Herdr's
  own `menu` and `new-menu` (Apache-2.0) as office cards with the same items and
  keys: the
  right-click menu of a desk, a tab, a space and a terminal (the office layout
  names it `terminal_menu`), and the tab bar's `+`. They run only the commands
  Herdr's menus run.
- `office-files` runs `sh` (Herdr's `files` listing, Apache-2.0, and `stat`
  for when changed agent-worktree files were written), `git rev-parse`, `git status`, `git
  worktree list`, `git diff --name-status` and `git ls-files` (for the
  filter) in the space's repo and its `.worktrees/`; it reads a file when you
  open it and every two seconds while it is in front, writes one only when you
  save, and runs `hc send` when you send a file to an agent. From the
  right-click menu it runs `sh` with `mv` (rename), `:` / `mkdir` (new) and
  `gio trash`, `trash` or `osascript` (delete, to the trash). For a picture it
  runs `cksum`, then `cp` (or `base64` on another machine) into its previews
  folder, and removes all but the 40 newest there; `Open ↗` runs `open`
  (macOS) or `xdg-open`. Its Changes and History tabs run the git commands of
  [Git Changes](https://github.com/aBER0724/herdr-git-changes) — reads with
  `--no-optional-locks`, and stage, commit, stash, discard, fetch, pull and
  push only when you press them — and `✦ Write` runs `claude -p` or
  `gemini -p` with the diff in its prompt, which sends that diff to the
  agent's provider. Its **Review** report is local and read-only: it runs
  `git rev-parse`, `git merge-base`, `git status`, `git rev-list`, `git show`,
  `git ls-tree`, `git log`, `git diff --name-status`, `git diff --numstat`,
  `git diff --raw` and `git diff` with `--no-optional-locks` to pin revisions,
  coverage and exact diffs, and stores the report, logs and open-finding ledger
  in memory. **Suggest review** and **Preview agent context** also run read-only
  `sh` helpers (`ls`, `stat`, `wc`, `head`, `tail`, `cat`) only under the exact
  repository's folder in `~/.claude/projects` to read its memory and visible
  session summaries; unrelated folders and transcripts are not read. Optional
  agent analysis runs either `claude --model haiku --tools "" --strict-mcp-config
  --no-session-persistence --setting-sources "" -p` or `pi --no-session
  --no-tools --no-extensions --no-prompt-templates --thinking off
  --no-context-files --no-skills --no-mcp -p` with the
  previewed prompt in an empty temporary folder (created with `mktemp -d`, the
  prompt file removed with `rm -f` and the folder with `rmdir`) and read on
  stdin, with no tools enabled; that CLI then
  sends the previewed text to its configured provider and uses its account and
  quota. Only after you preview and explicitly consent does anything leave the
  machine. Only when you press **Run check** does it run the required-check
  command you entered with `sh -c` in the pinned worktree, then keep its output
  (up to 64 KB) as a Files execution record; that user-entered command can do
  whatever the shell command does. Review starts no background agent and never
  stages, stashes, resets, commits or merges.
- `office-swarm` runs `python3` on `mods/office-swarm/swarm.py`. It keeps
  its data in `~/.config/office-swarm` (`HERDR_SWARM_HOME` overrides), creates
  git worktrees under Herdr's worktrees directory (`~/.herdr/worktrees`, or
  `worktrees.directory` in Herdr's `settings.json`), writes `.office-swarm/`
  handoff docs (adding `/.office-swarm` to `.git/info/exclude`), and starts
  and drives agent terminals with `hc`. The installer writes the four Swarm
  companions and the Boss skill and command outside the Herdr home and merges the two shortcuts from
  `keys.json` into Herdr's `keys.json` (see Install).
- Only the usage meter's collector opens network connections of its own or
  reads credentials: Claude Code's OAuth token from `~/.claude/.credentials.json`,
  sent to `api.anthropic.com` for your quota, and your QwenCloud cookie, sent to
  `home.qwencloud.com` and `cs-data.qwencloud.com` (see The usage meter;
  `OFFICE_USAGE_QUOTA=0` stops both). No other mod does: git fetch / pull / push
  and `✦ Write`'s agent reach the network only when you press them.
- **Do not open a terminal inside a repo you do not trust.** `git status` can run
  filters from that repo's own `.git/config`. The status call keeps
  `safe.bareRepository=explicit`, which blocks bare repos hidden inside a clone,
  but it cannot stop filters in the repo's own config.

### The usage meter

The bottom bar — a rounded card in place of Herdr's "This computer · branch · agent"
readout, which this layout drops — shows the **machine total** for today: every project on the computer summed (the collector
reads each app's own log store, not the open project), across Claude Code, Codex and
Antigravity (agy), each with its brand mark beside its own tokens and list-price cost. Hover a CLI for the detail: the
day's per-model split and the last 7 days. An app on a subscription shows its quota
instead of a token count: the remaining percentage of its 5-hour window (its tightest
window when its plan has none), coloured
(green over 50% left, amber to 20%, red below), and the hover detail lists every
window's remaining share with its reset — the 5-hour and weekly windows, Claude's
per-model Sonnet/Opus weeks, a Codex model's own limit, Antigravity's per-group
windows (Gemini models; Claude and GPT models). Quota readings come from each app's
own records: Codex's from the `rate_limits` in its session logs (plan and credits
included) and, between prompts, from its own app-server (`codex app-server`,
`account/rateLimits/read`, no model call; the newer reading wins), Antigravity's from its own `agy -p "/usage"` report, Claude's from a
statusline cache (~/.claude/statusline/.usage-cache.json) when one is kept, else from
Anthropic's OAuth usage API (`api.anthropic.com`, with the token Claude Code keeps in
`~/.claude/.credentials.json`) when Claude Code is signed in with a subscription. A
Claude Code signed in through a proxy or gateway reports no quota — its token is never
sent to Anthropic — and any app without a reading simply shows tokens. The agy and Codex
probes are best-effort: they run beside the log reading, the agy one stops at once when agy asks to sign in
(the hover then says so — run `agy` once in a terminal and sign in), the Codex one runs only
when `~/.codex/auth.json` exists, and each answer is kept five minutes, or thirty when it failed. `OFFICE_USAGE_QUOTA=0` switches the quota
probes off; the Usage & quota window's **Refresh** asks every source again at once. On a day with no usage yet the bar shows the most recent
day instead, labelled by its date. An app with a quota reading but no tokens that day
still shows its quota.
A Claude Code pointed at QwenCloud's Token Plan (`token-plan.maas.qwencloudapi.com`)
shows that plan's quota instead. Its API key cannot read the quota, so, as OmniRoute
does, the collector asks the console's usage gateway (`cs-data.qwencloud.com`) with a
signed-in console session:
sign in at home.qwencloud.com, copy the `Cookie` request header from DevTools → Network,
and save it with `chmod 600` as `~/.config/herdr-app/data/office-agents/qwen-cookie.json`:
`{ "cookie": "<the header>", "secToken": "<optional, the request's sec_token>" }` (or set
`QWEN_CLOUD_COOKIE` / `QWEN_CLOUD_SEC_TOKEN`). The cookie goes to `home.qwencloud.com` and `cs-data.qwencloud.com` only and
is never shown; the reading is cached five minutes. That cookie opens the whole console
account, so keep it like a password. When it expires the popup says so.
`node usage-collect.mjs --debug-qwen` prints the answer's field names with every string
blanked, to check the parser against your account.
A small Node collector (`mods/office-agents/usage-collect.mjs`, run by the sidebar every
minute) reads the logs those CLIs already keep on your machine —
`~/.claude/projects`, `~/.codex/sessions` and the Antigravity transcripts under
`~/.gemini/antigravity-cli/brain` and `~/.gemini/antigravity/brain` — and the logs
never leave the machine (only the quota probes above reach the network). Each run reads only the lines written since the last one (what each
file gave is kept in `data/office-agents/usage-files-cache.json`, mode 600; a file that
shrank or was rewritten is read again). For agy only steps with native token counters
are counted, never estimates. Prices live in
`mods/office-agents/usage-prices.json`; edit them freely. A model with no price entry is
counted in tokens, without a cost.

### Search the whole project

Open **Search** in Files to run ripgrep over the whole repo (regex, whole-word,
case and ignored-files toggles). This is separate from filtering file names in
the Files tree. Matches are grouped by file; click one to open its source line.
**Replace** first shows the find text, replacement and eligible files. The
search preview can cap hit counts; confirming replaces all matches in the
listed files, not just the previewed hits. Git status is checked again before
writing, so changed, untracked and ignored files are skipped. It refuses to
replace outside a Git repo. Results and pending confirmations are cleared
when you switch repositories.
With regex on, the replacement's `$1` / `${1}` are the match's groups, `$0` the whole
match and `$$` a dollar (as in VS Code); without it the replacement is taken literally.
Search runs where the repo lives, like the panel's git calls; a machine without `rg`
there says so.

### Links open beside you

Cmd-click (Ctrl-click) a web link in a terminal and, when
[terminal-browser](https://terminal-browser.com) is installed on that machine, the page
opens in a real browser inside a pane beside the one you clicked — a dev server, a PR, a
preview deploy — one browser pane per tab, replaced by the next click. An HTML file's
right-click menu in Files has the same trick ("Open in browser pane"). Sign-in pages and
machines without terminal-browser fall back to your system browser. The handler lives in
office-files (`link.js` + `browser.js`; the approach follows herdr-pixel-hq-plus, MIT;
see NOTICE).

## Art and license

Code is Apache 2.0 (`LICENSE`, `NOTICE`), except `mods/office-swarm` and its
companion files under `skills/`, `extensions/`, `adapters/` and `tests/`: they
are a copy of [herdr-swarm](https://github.com/shentry/herdr-swarm), Copyright
(c) 2026 shentry, MIT License (see `NOTICE` and `mods/office-swarm/LICENSE`),
pinned at upstream commit `743b4d004275737c536389d9c80d315cb6d23206`.
`office-spaces`, `office-tabs`
and `office-chrome` are modified copies of Herdr's built-in `spaces`, `tabs` and
`workspace-chrome` (Herdr 0.1.11).

The office idea — one room, a desk per agent, the screen telling its state — is
inspired by [herdr-office-layout](https://github.com/zuccs/herdr-office-layout)
and [Sit & Watch](https://github.com/funny-it-worked-last-time-gsv/herdr-sit-and-watch-layout)
(both MIT). No code or art is copied from them.

The office art drawn here is **drawn in code** — the blocks of `figure.js`,
`room.js` and `logo.js`, the bitmaps of `tools/build-art.py`, no image model — so they carry the same Apache 2.0 license as
the code; the SVGs in `mods/office-swarm` keep herdr-swarm's MIT license. Art you generate from `docs/ART-PROMPTS.md` with a hosted model is
yours to license; the prompts grant nothing and make no warranty.
