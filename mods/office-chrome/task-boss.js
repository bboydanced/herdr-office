export const TASK_BOSS = "office.taskBoss";
export const SEGMENTS = 6;
export const SEGMENT_W = 7;

export function taskBossStatus(payload, now) {
  let board;
  try { board = JSON.parse(payload ?? "null"); } catch { return null; }
  if (!board?.badge?.color) return null;
  const { color, label } = board.badge;
  let nextAt = null;
  let finished = false;
  // The shared work snapshot still records the amount remaining.
  const progress = 100 - Math.max(0, Math.min(100, Number(board.hp ?? 100) || 0));
  if (board.phase === "done") {
    const finish = board.finish;
    if (!finish || now >= finish.until) return null;
    finished = true;
    nextAt = finish.until;
  }
  const widths = Array.from({ length: SEGMENTS }, (_, i) => Math.round(SEGMENT_W * Math.max(0, Math.min(1, progress / 100 * SEGMENTS - i))));
  return { color, label, progress, widths, nextAt, tip: [board.request, board.reason].filter(Boolean).join(" — "), finished };
}
