// Worktree rooms and the branches in a room, the same in Spaces and the office.
// Spaces knows from git which rooms are worktrees of another room's repo and
// lists them under it; it shares that as "space.trees" (room id -> the room of
// its main checkout) so the office puts their rugs under that room's too.
//
// Canonical helper. Run bash tools/sync-shared.sh to refresh mod-local copies.

// The branches a room's terminals are on, each once, in the order of its panes
// (from panes(); a mod's pane has none).
export function branchesOf(space, panes) {
  return space ? branchesBySpace([space], panes).get(space.id) : [];
}

// Tab ids are global. Walk panes in host order once for the entire office.
export function branchesBySpace(spaces, panes) {
  const byTab = new Map(), result = new Map();
  for (const space of spaces ?? []) {
    const branches = new Set();
    result.set(space.id, branches);
    for (const tab of space.tabs ?? []) byTab.set(tab.id, branches);
  }
  for (const p of panes ?? []) {
    if (p.terminal && p.branch) byTab.get(p.tab)?.add(p.branch);
  }
  for (const [id, branches] of result) result.set(id, [...branches]);
  return result;
}

// A group's count: its rooms (the ones with a number), then its worktrees'
// rooms, which have none, when it has any: "1 space · 2 worktrees".
export const roomCount = (rooms, trees = 0) =>
  `${rooms} space${rooms === 1 ? "" : "s"}${trees > 0 ? ` · ${trees} worktree${trees === 1 ? "" : "s"}` : ""}`;

// Rows ({ space, ... }) with each worktree room moved into its main room's
// `kids` (from "space.trees"), when that room is among them and under no other;
// every row left gets `kids` ([] for most).
export function nestRows(rows, trees) {
  const ids = new Set((rows ?? []).map((r) => r.space.id));
  const want = (r) => {
    const p = trees?.[r.space.id];
    return typeof p === "string" && p !== r.space.id && ids.has(p) ? p : null;
  };
  const tops = new Set((rows ?? []).filter((r) => !want(r)).map((r) => r.space.id));
  const kids = new Map(), roots = [];
  for (const r of rows ?? []) {
    const p = want(r);
    if (!p || !tops.has(p)) roots.push(r);
    else {
      if (!kids.has(p)) kids.set(p, []);
      kids.get(p).push(r);
    }
  }
  return roots.map((r) => ({ ...r, kids: kids.get(r.space.id) ?? [] }));
}
