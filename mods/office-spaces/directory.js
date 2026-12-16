import { planGroups } from "./groups.js";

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
