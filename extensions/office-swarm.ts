import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

const APP_HOME = process.env.HERDR_APP_HOME || join(homedir(), ".config/herdr-app");
const BUNDLED_SCRIPT = fileURLToPath(new URL("../mods/office-swarm/swarm.py", import.meta.url));
const SCRIPT = process.env.HERDR_SWARM_SCRIPT
  ? resolve(process.env.HERDR_SWARM_SCRIPT)
  : [BUNDLED_SCRIPT, join(APP_HOME, "mods/office-swarm/swarm.py")].find(p => existsSync(p)) || join(APP_HOME, "mods/office-swarm/swarm.py");
const PYTHON = process.env.HERDR_SWARM_PYTHON || "python3";

export default function officeSwarmExtension(pi: ExtensionAPI) {
  const address = (process.env.HC_TERMINAL_ID || "").trim();
  if (!existsSync(SCRIPT)) return;

  async function callSwarm(args: string[]) {
    const res = await pi.exec(PYTHON, [SCRIPT, ...args], { timeout: 20000, maxBuffer: 8 * 1024 * 1024 });
    let parsed: any;
    try {
      parsed = JSON.parse(res.stdout);
    } catch {
      throw new Error((res.stderr || res.stdout || "Office Swarm returned invalid JSON").trim());
    }
    if (res.code !== 0 || !parsed?.ok) {
      throw new Error(parsed?.error?.message || "Office Swarm command failed");
    }
    return parsed.data;
  }

  async function revealSwarmPanel() {
    try {
      const sel = await pi.exec("herdr-app", ["do", "layout.select", "--stack", "panel-body", "--child", "office-swarm"], { timeout: 4000 });
      if (sel.code === 0) {
        await pi.exec("herdr-app", ["do", "layout.show", "--id", "panel"], { timeout: 4000 });
        return;
      }
    } catch {}
    try {
      await pi.exec("herdr-app", ["do", "mod.open", "--name", "office-swarm"], { timeout: 4000 });
    } catch {}
  }

  pi.registerCommand("office-swarm", {
    description: "Launch a heterogeneous multi-agent swarm in Herdr (this Pi session acts as @coordinator, alongside Claude/Codex/Pi/AGY)",
    handler: async (rawArgs, ctx) => {
      const goal = String(rawArgs || "").trim();
      if (!goal) {
        await revealSwarmPanel();
        if (ctx.hasUI) ctx.ui.notify("Office Swarm panel opened. Usage: /office-swarm <task description>", "info");
        return;
      }
      await ctx.waitForIdle();
      const initArgs = ["init", "--cwd", ctx.cwd, "--goal", goal];
      if (address) {
        initArgs.push("--coordinator-address", address, "--coordinator-agent", "pi", "--bind-self");
      } else {
        initArgs.push("--coordinator-agent", "pi", "--no-spawn");
      }
      const detail = await callSwarm(initArgs);
      const swarmId = detail?.swarm?.swarm_id;
      await revealSwarmPanel();

      const prompt = [
        `[Herdr Swarm Initialized: ${swarmId}]`,
        `You are now @coordinator for Swarm "${detail?.swarm?.title}" (${swarmId}) in ${ctx.cwd}.`,
        `Goal: ${goal}`,
        ``,
        `Coordinator protocol:`,
        `1. Check installed CLI agents if needed: \`${PYTHON} "${SCRIPT}" agents\``,
        `2. Split the goal into non-overlapping slices and spawn workers + \`@verifier\` (mixing installed agents like claude, agy, pi, codex as appropriate):`,
        `   \`${PYTHON} "${SCRIPT}" add --swarm ${swarmId} --name <worker> --agent <claude|agy|pi|codex> --workspace <inherit|worktree> --brief "..."\``,
        `3. Tasks are done when each worker runs \`${PYTHON} "${SCRIPT}" task --swarm ${swarmId} --member <worker> --status done\`, and @verifier signs off with a \`[verified]\` post to @coordinator.`,
        `4. When all tasks are done and signed off, run \`${PYTHON} "${SCRIPT}" complete --swarm ${swarmId}\` (gated; use --force only when intentional). Summarize the roster to the user and finish your turn (do NOT poll with sleep — board @coordinator mentions will wake this terminal automatically).`,
      ].join("\n");

      pi.sendMessage({ role: "user", content: [{ type: "text", text: prompt }] }, { triggerTurn: true });
    },
  });

  pi.registerCommand("office-swarm-board", {
    description: "Open the full-size three-column Office Swarm board in the Herdr window",
    handler: async (_args, ctx) => {
      try {
        await pi.exec("herdr-app", ["do", "mod.open", "--name", "office-swarm"], { timeout: 5000 });
        if (ctx.hasUI) ctx.ui.notify("Office Swarm board window opened.", "info");
      } catch (error) {
        if (ctx.hasUI) ctx.ui.notify("Failed to open panel: " + String(error), "error");
      }
    },
  });
}
