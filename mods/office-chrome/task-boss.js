export const TASK_BOSS = "office.taskBoss";
export const SEGMENTS = 6;
export const SEGMENT_W = 7;

export function taskBossStatus(payload, now, effects = true) {
  let board;
  try { board = JSON.parse(payload ?? "null"); } catch { return null; }
  if (!board?.badge?.color) return null;
  let { color, label } = board.badge;
  if (!effects && board.phase === "working") label = "Working";
  let nextAt = null;
  let finished = false;
  const hp = Math.max(0, Math.min(100, Number(board.hp) || 0));
  if (board.phase === "done") {
    const finish = board.finish;
    if (!finish || now >= finish.until) return null;
    finished = true;
    nextAt = finish.until;
    if (!effects) label = "Done";
    else if (now < finish.burstAt) {
      color = finish.chargeColor;
      label = "Final hit";
      nextAt = finish.burstAt;
    }
  }
  const widths = Array.from({ length: SEGMENTS }, (_, i) => Math.round(SEGMENT_W * Math.max(0, Math.min(1, hp / 100 * SEGMENTS - i))));
  return { color, label, hp, widths, nextAt, tip: [board.request, board.reason].filter(Boolean).join(" — "), finished };
}
