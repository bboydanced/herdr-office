import { readdirSync } from "node:fs";
import { join } from "node:path";

// Herdr's ignored editor files can outlive a retired mod after a checkout.
export function repoModsAt(root) {
  const dir = join(root, "mods");
  return readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && readdirSync(join(dir, entry.name))
      .some(file => file !== "gpui-kit.d.ts" && file !== "jsconfig.json"))
    .map(entry => entry.name).sort();
}
