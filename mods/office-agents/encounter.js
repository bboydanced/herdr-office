import { labelOf, parsePlan } from "./plan.js";

export const TASK_BOSS = "office.taskBoss";
const BADGE = {
  working: { color: "#d5a0ff", label: "Fighting", title: "TASK BOSS" },
  waiting: { color: "#ffc071", label: "Waiting", title: "WAITING" },
  paused: { color: "#aeb6c8", label: "Paused", title: "PAUSED" },
  done: { color: "#a1f1bb", label: "Victory", title: "VICTORY" },
};

// Both panels read this single palette and victory clock. An old completed
// request without a matching active snapshot doesn't replay its victory.
export function presentTaskBoss(board, previous, now) {
  if (!board) return null;
  let finish = null;
  if (board.phase === "done" && previous?.id === board.id) {
    // Timings mirror mods/office-mascots/task-boss.js BURST_AT/FINISH_MS; pinned by test/task-boss.test.mjs.
    finish = previous.phase === "done" ? previous.finish
      : { at: now, burstAt: now + 470, until: now + 1450, chargeColor: BADGE.working.color };
  }
  return { ...board, badge: BADGE[board.phase], finish };
}

// No turn/status heuristic can prove a request is finished: only the lead's
// explicit `done` stage can. Reviewed pieces chip away at HP but leave the KO.
export function taskBoard({ space, address, request, stage, status, crew = [], term, oldPlan }) {
  if (!space || !address || !request) return null;
  if (!["plan", "hire", "review", "report", "waiting", "done"].includes(stage)
      && status !== "working" && status !== "blocked") return null;
  const plan = labelOf(term, "office.plan", 400);
  const pieces = stage !== "plan" && plan !== oldPlan ? parsePlan(plan) : [];
  const cleared = pieces.filter(({ mark }) => mark === "ok" || mark === "merged" || mark === "skipped").length;
  const waiting = stage === "waiting" || status === "blocked" || crew.includes("blocked")
    || pieces.some(({ mark }) => mark === "stuck");
  const activeStage = ["plan", "hire", "review", "report"].includes(stage);
  const unknown = status == null || crew.some((s) => s == null);
  const working = status === "working" || crew.includes("working") || (activeStage && unknown);
  const done = stage === "done" && !waiting && !working;
  return {
    id: JSON.stringify([space, address, request]),
    request, stage,
    hp: done ? 0 : Math.round(100 - 90 * cleared / (pieces.length || 1)),
    phase: done ? "done" : waiting ? "waiting" : working ? "working" : "paused",
    reason: waiting ? (stage === "waiting" ? labelOf(term, "office.say") : "") || "An agent needs your input" : "",
  };
}

const active = (status) => status === "working" || status === "blocked";

// Without a lead, a fight represents the overlapping agent turns in one space.
// Only enroll agents seen working or blocked; background idle agents aren't
// tasks. The core can acknowledge `done` as `idle` before a focused view sees
// it. In that case require a fresh report timestamp, not just a focus change.
export function directEncounter(previous, space, agents, now) {
  if (!space) return null;
  const here = agents.filter((a) => a.space === space);
  const byAddress = new Map(here.map((a) => [a.address, a]));
  const busy = here.filter((a) => active(a.status));
  const prev = previous?.space === space ? previous : null;
  if (!busy.length && (!prev || prev.board.phase === "done")) return prev;
  const running = prev && prev.board.phase !== "done" ? prev : null;
  const members = new Map(running?.members);
  for (const a of busy) members.set(a.address, {
    status: a.status, since: a.since, finished: members.get(a.address)?.finished ?? false, missing: false,
  });
  for (const [address, old] of members) {
    if (old.finished || old.missing) continue;
    const a = byAddress.get(address);
    if (!a) members.set(address, { ...old, missing: true });
    else if (a.status === "done" || (a.status === "idle" && (old.status === "working" || old.status === "blocked")
      && Number.isFinite(old.since) && Number.isFinite(a.since) && a.since > old.since)) {
      members.set(address, { ...old, finished: true });
    }
  }
  const finished = [...members.values()].filter((a) => a.finished).length;
  const live = [...members.values()].filter((a) => !a.missing).length;
  const waiting = busy.some((a) => a.status === "blocked");
  if (!busy.length && !(finished > 0 && finished === live)) return null;
  const phase = !busy.length ? "done" : waiting ? "waiting" : "working";
  return { space, members, board: {
    id: running?.board.id ?? JSON.stringify(["direct", space, now]),
    request: `${members.size} agent ${members.size === 1 ? "turn" : "turns"} in this workspace`,
    hp: phase === "done" ? 0 : Math.round(100 - 90 * finished / (live || 1)),
    phase,
    reason: waiting ? "An agent needs your input" : "",
  } };
}
