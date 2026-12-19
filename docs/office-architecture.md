# Herdr Office architecture

Herdr owns the spaces, tabs, panes, terminals, and agent state. Office mods
turn that state into a room directory and a floor plan. Office Boss and Office
Swarm are two ways to coordinate agents on top of the same Herdr runtime.

## Window map

```mermaid
flowchart TB
  Layout["Office layout · office-night"]
  Core["Herdr app + herdr-core (hc)<br/>Spaces · tabs · panes · agents"]
  Layout --> Left["Left sidebar"]
  Layout --> Center["Center workspace"]
  Layout --> Right["Right panel"]
  Left --> Spaces["Spaces · room directory"]
  Left --> Staff["Office Agent · staff list"]
  Center --> Tabs["Office Tabs · active terminal"]
  Center --> Chrome["Office Chrome · usage and task progress"]
  Right --> Floor["Office · rugs, cubicles, desks, Boss"]
  Right --> Files["Files · Changes and file tools"]
  Right --> Swarm["Swarm · Overview, Board, Members, Graph"]
  Core -. room and agent state .-> Spaces
  Core -. live terminal state .-> Staff
  Core -. pane and agent state .-> Floor
  Spaces <-->|"hover, worktree nesting, portraits"| Floor
```

The same [office-agents mod](../mods/office-agents/main.js) renders the staff
list and the wider Office panel. The
[layout](../layouts/office.json) mounts them separately.

## Spaces and Office Agents

```mermaid
flowchart LR
  Host["Machine"] --> Room["Space = project room / rug"]
  Group["Optional group · display only"] -.-> Room
  Room --> Tab["Tab = cubicle"]
  Tab --> Pane["Pane = desk"]
  Pane --> Agent["Agent terminal · working / needs you / done / idle"]
  Pane --> Shell["Shell terminal · empty chair"]
  Room --> Lobby["Hidden lobby · keeps the room open"]
  Room -. nested in Spaces and Office .-> Worktree["Worktree space · own branch"]
```

- The [Spaces mod](../mods/office-spaces/main.js) shows rooms, worktrees, Git
  indicators, and agent portraits. Groups change how rooms are displayed,
  not their folders or Herdr order.
- On the Office floor, desks follow the tab's pane splits when Office can read
  them, and fall back to pane order otherwise. Clicking a staff row focuses
  the terminal; selecting a desk in the floor opens its terminal preview.
- The lobby keeps the room open when its last regular tab closes. Reopening a
  closed room restores its place, not its old processes.

## Office Boss versus Office Swarm

```mermaid
flowchart TB
  subgraph Office["Office Boss · one lead per space"]
    Request["Office request"] --> Lead["Boss tab · team lead"]
    Lead --> Plan["Plan / whiteboard"]
    Plan --> Hires["Hire child agent terminals"]
    Hires --> Review["Review changes and checks"]
    Review --> Report["Report"]
    Lead -. active space's lead request .-> Progress["Status bar · task progress"]
  end
  subgraph Swarm["Office Swarm · multi-CLI coordination"]
    Panel["Swarm panel or CLI companion"] --> Engine["Python Swarm engine"]
    Engine --> Board["SQLite · board, roster, task state"]
    Board --> Wake["@mentions · dispatch to members"]
    Engine --> Members["Herdr terminals · coordinator and members"]
    Wake --> Members
    Members --> Docs["Worktrees + .office-swarm/ context and handoffs"]
    Members --> Gate["Completion · tasks done + verifier sign-off if present"]
  end
  Members -. "labeled members and terminal ancestry" .-> View["Office Agent list / Office floor"]
  Hires -. "terminal and task state" .-> View
```

- **Office Boss** works through the [Boss playbook](../mods/office-agents/boss.md).
  It tracks a request on its whiteboard and reports through terminal labels
  such as `office.plan` and `office.stage`. The bottom status bar shows task
  progress for the active space's Boss request. Direct agent turns do not
  trigger it.
- **Office Swarm** uses a separate [panel](../mods/office-swarm/main.js) and
  [Python engine](../mods/office-swarm/swarm.py). The engine persists board and
  member state in SQLite and uses Herdr terminals for dispatch. Members can
  work in separate Git worktrees and hand off through Markdown. A supported
  engine swap keeps the member's worktree and records a handoff.
- Office recognizes Swarm members by the `herdr.swarm.member` terminal label.
  Where a live coordinator is the parent of a live member and has a tab,
  Office can show that team. If the coordinator is already the room's Boss,
  members can appear as its hires; a standalone coordinator is not promoted
  to Office Boss merely by running a Swarm.

### Review Center

[Review Center](office-review.md) lives in Office Files. **Generate prompt**
asks a one-shot writer to draft instructions from the Git changes. Each
source has an explicit entry point into **Findings**.

| Source | How results reach Findings |
| --- | --- |
| Interactive reviewer | **Add report format** inserts a run ID into the draft. The user sends the prompt, then pastes the reply from the new terminal. |
| Parallel reviewers | **Run reviews** starts one CLI process per selection at the Changes root. Office collects each reply under a separate run ID. |
| GitHub PR | **Sync PR comments** reads the current PR through `gh` and checks the PR head against local HEAD. |
| Space Boss | **Delegate to Boss** prepares an editable handoff. The Boss submits the verifier’s JSON through the Python helper. Manual import remains available. |

Each import requires preview and confirmation. There is no terminal scraping
or background PR polling. Review history belongs to the local Space, Changes
worktree and branch (or detached commit). Persistence is opt-in per target.
The Boss tracks its own requests independently.

The Boss helper uses a private local cache with a 24-hour expiry for routing
data and verdicts, independently of the review history setting. The active
Review panel checks pending Boss runs for the current HEAD during refresh,
with throttling and no background watcher. Returned evidence stays pending
until the user confirms the verdicts.

## Mods by responsibility

| Area | Mods | Responsibility |
| --- | --- | --- |
| Rooms | office-spaces, office-space-new, office-lobby | Room directory, new-room dialog, persistent lobby |
| Staff | office-agents | Staff list, Office floor, terminal preview, Boss and whiteboard |
| Window | office-chrome, office-tabs, office-aurora | Header/status, terminal tabs and panel switcher, animated frame |
| Actions | office-menu | Right-click, tab launcher and Add Desk / Tab popups |
| Files | office-files | Changes, Review, file views and search |
| Extras | office-usage, office-mascots | Usage panel and animated mascots |
| Coordination | office-swarm | Swarm UI and Python engine; companion skill, command and extension are installed separately from the mod files |

The [installer](../install.sh) copies the layout, theme, and mods. Mods run
under Herdr's QuickJS and do not import across mod folders; they exchange view
state through Herdr's shared state or read the same runtime state. Some helper
files are copied between mods and checked for drift by the repository tests.
