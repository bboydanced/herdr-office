import { planGroups } from "./groups.js";
import { lobbyTabs } from "./lobby.js";

// Order worktree clusters with pinned spaces first while preserving relative
// order and keeping each worktree nested under its main checkout.
export function orderPinnedClusters(clusters) {
  const pinned = [], rest = [];
  for (const cluster of clusters ?? []) {
    const kids = cluster.kids ?? [];
    const orderedKids = [
      ...kids.filter((k) => k.pinned),
      ...kids.filter((k) => !k.pinned),
    ];
    const next = { root: cluster.root, kids: orderedKids };
    if (cluster.root?.pinned || orderedKids.some((k) => k.pinned)) pinned.push(next);
    else rest.push(next);
  }
  return [...pinned, ...rest];
}

// Live terminals left behind when `space` closes: terminals labelled with its
// Herdr/Office space id (or a Swarm bound to it), and live children whose
// parent chain reaches one of them (children kept with --outlive-parent).
// A child now labelled for another space is left alone.
export function roomLeftovers(space, terminals = [], swarmIds = []) {
  const id = space?.id;
  if (typeof id !== "string" || !id) return [];
  const machine = space?.machine ?? null;
  const local = machine && id.startsWith(`${machine}/`) ? id.slice(machine.length + 1) : id;
  const swarms = new Set((swarmIds ?? []).filter(Boolean));
  const onMachine = (t) => {
    if (typeof t?.address !== "string") return false;
    const cut = t.address.indexOf("/");
    return (cut > 0 ? t.address.slice(0, cut) : null) === machine;
  };
  const labels = (t) => t?.labels ?? {};
  const own = (t) => {
    const l = labels(t);
    return l["herdr.space"] === local || l["office.space"] === local || l["office.space"] === id
      || (swarms.size > 0 && typeof l["herdr.swarm"] === "string" && swarms.has(l["herdr.swarm"]));
  };
  const mine = (terminals ?? []).filter((t) => onMachine(t) && own(t));
  const roots = new Set(mine.map((t) => t.address));
  const byAddress = new Map((terminals ?? []).filter(onMachine).map((t) => [t.address, t]));
  const child = (t) => {
    const l = labels(t);
    if (l["herdr.space"] && l["herdr.space"] !== local) return false;
    if (l["office.space"] && l["office.space"] !== local && l["office.space"] !== id) return false;
    const seen = new Set([t.address]);
    for (let p = t.parent; p && !seen.has(p); p = byAddress.get(p)?.parent) {
      if (roots.has(p)) return true;
      seen.add(p);
    }
    return false;
  };
  return (terminals ?? [])
    .filter((t) => t?.state === "live" && onMachine(t) && (own(t) || child(t)))
    .map((t) => t.address);
}

// Regular (non-lobby, non-active) tabs in `space` whose status is "done" and
// that have no working or blocked pane or agent.
export function closableDoneTabs(space, panes = [], agents = [], lobbies = lobbyTabs(panes)) {
  const paneToTab = new Map();
  const termToTab = new Map();
  const busyTabs = new Set();
  for (const p of panes ?? []) {
    if (!p?.tab) continue;
    if (p.pane) paneToTab.set(p.pane, p.tab);
    if (p.terminal) termToTab.set(p.terminal, p.tab);
    if (p.status === "working" || p.status === "blocked") busyTabs.add(p.tab);
  }
  for (const a of agents ?? []) {
    if (a?.status !== "working" && a?.status !== "blocked") continue;
    if (a.tab) busyTabs.add(a.tab);
    if (a.pane && paneToTab.has(a.pane)) busyTabs.add(paneToTab.get(a.pane));
    if (a.address && termToTab.has(a.address)) busyTabs.add(termToTab.get(a.address));
  }
  return (space?.tabs ?? []).filter((tab) =>
    Boolean(tab?.id)
    && !tab.active
    && !lobbies.has(tab.id)
    && tab.status === "done"
    && !busyTabs.has(tab.id),
  );
}

// Number the full directory before folding. Herdr uses this order for Alt+N;
// worktrees keep their branch icons and take the remaining shortcut slots.
export function roomDirectory(rows, groups, machines) {
  const directory = new Map(machines.map(m => [m, []]));
  for (const row of rows) directory.get(row.w.machine ?? null).push(row);
  const rooms = [], trees = [];
  const numbers = {};
  for (const [machine, mine] of directory) {
    const parts = planGroups(mine, groups, row => row.w.id);
    directory.set(machine, parts);
    for (const part of parts) {
      const start = rooms.length;
      for (const row of part.rows) {
        if (row.tree) {
          trees.push(row.w);
        } else {
          rooms.push(row.w);
          numbers[row.w.id] = String(rooms.length).padStart(2, "0");
        }
      }
      if (!part.band) continue;
      part.count = rooms.length - start;
      const first = numbers[rooms[start]?.id];
      part.range = part.count > 1 ? `${first}–${numbers[rooms.at(-1).id]}` : first;
    }
  }
  return { directory, numbers, order: rooms.concat(trees) };
}
