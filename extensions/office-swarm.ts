import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const START_GUIDANCE =
  "Pi can join Office Swarm as a worker, verifier, or monitor, but cannot start one as coordinator. " +
  "Start it in Claude Code (default) or Codex in a Herdr terminal. " +
  "Use /office-swarm-board to view the board and swarm.py handoff to record results. " +
  "Finish your assigned task with swarm.py task --id <id> --status done; after successful review, verifiers post [verified] to @coordinator.";

export default function officeSwarmExtension(pi: ExtensionAPI) {
  async function runHerdr(args: string[], timeout: number) {
    const res = await pi.exec("herdr-app", ["do", ...args], { timeout });
    if (res.code !== 0) {
      throw new Error(res.stderr?.trim() || res.stdout?.trim() || `herdr-app exited with status ${res.code}`);
    }
  }

  async function openBoard() {
    await runHerdr(["mod.open", "--name", "office-swarm"], 5000);
  }

  async function revealPanel() {
    try {
      await runHerdr(["layout.select", "--stack", "panel-body", "--child", "office-swarm"], 4000);
      await runHerdr(["layout.show", "--id", "panel"], 4000);
      return "Office Swarm panel opened.";
    } catch {
      await openBoard();
      return "Office Swarm board window opened.";
    }
  }

  pi.registerCommand("office-swarm", {
    description: "Open the Office Swarm panel in Herdr. Pi joins as a worker, verifier, or monitor.",
    handler: async (rawArgs, ctx) => {
      if (String(rawArgs || "").trim()) {
        if (!ctx.hasUI) throw new Error(START_GUIDANCE);
        ctx.ui.notify(START_GUIDANCE, "warning");
        return;
      }
      try {
        const message = await revealPanel();
        if (ctx.hasUI) ctx.ui.notify(message, "info");
      } catch (error) {
        if (!ctx.hasUI) throw error;
        ctx.ui.notify("Failed to open Office Swarm: " + String(error), "error");
      }
    },
  });

  pi.registerCommand("office-swarm-board", {
    description: "Open the full-size three-column Office Swarm board in the Herdr window",
    handler: async (_args, ctx) => {
      try {
        await openBoard();
        if (ctx.hasUI) ctx.ui.notify("Office Swarm board window opened.", "info");
      } catch (error) {
        if (!ctx.hasUI) throw error;
        ctx.ui.notify("Failed to open the Office Swarm board: " + String(error), "error");
      }
    },
  });
}
