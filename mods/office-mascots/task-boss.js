export const TASK_BOSS = "office.taskBoss";
export const FINISH_MS = 1450;
export const BURST_AT = 470;

export function marchFor(spot, open, board, targetX, finishing = false) {
  if (!board || (board.phase === "done" && !finishing) || !open.includes("panel") || !open.includes(spot)) return null;
  const id = board.id;
  if (spot === "panel") return { id, x: targetX };
  if (spot === "pane") return { id, to: "panel" };
  if (spot === "agents" && open.includes("pane")) return { id, to: "pane" };
  return { id }; // hold without sparring if the route is unavailable
}

// Only celebrate a request this strip actually saw in progress, once.
// Opening the panel on an old report or switching spaces isn't a victory.
export function followTask(previous, board, now, effects) {
  if (!board) return null;
  if (board.phase !== "done") return { board, defeatedAt: null };
  const same = previous?.board.id === board.id;
  const defeatedAt = !effects || !same || (board.finish && now >= board.finish.until) ? null
    : previous.board.phase === "done" ? previous.defeatedAt : board.finish?.at ?? now;
  return { board, defeatedAt };
}
