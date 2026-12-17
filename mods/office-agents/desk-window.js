// Agent desks and Peek share a single keyed window. Opening another terminal
// replaces its contents in place, including when switching between Office and Swarm.
import { openOverlay, shared } from "herdr";
import { deskPanelStyle } from "./glass.js";

const DESK_HEAD_H = 76;
const DESK_MASCOTS_H = 224; // office-mascots' STAGE_H

export function openDeskWindow(terminal, job = shared("office.faces")?.[terminal] ?? null) {
  const glass = deskPanelStyle();
  return openOverlay({
    kind: "window", key: "office-desk", width: 760, height: 540 + DESK_MASCOTS_H,
    ...(glass.background ? { frame: "none" } : {}),
    layout: {
      id: "office-desk", type: "column", ...glass,
      children: [
        { id: "office-desk-head", type: "block", size: { px: DESK_HEAD_H },
          content: { mod: "office-agents", props: { desk: terminal, job } } },
        { id: "office-desk-terminal", type: "block", size: { weight: 1 },
          content: { terminal }, ...(glass.background ? { background: "#00000000" } : {}) },
        { id: "office-desk-mascots", type: "block", size: { px: DESK_MASCOTS_H },
          content: { mod: "office-mascots" } },
      ],
    },
  });
}
