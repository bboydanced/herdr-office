// A file tab carries its own source in pane props. The shared index only
// lets the Files panel select tabs that are already open in the same space.
import { panes, run, setShared, shared, spaces } from "herdr";
import { splitPath } from "./lib.js";

const INDEX = "office-files.file-tabs";
const index = () => shared(INDEX) ?? {};
const fileKey = ({ root, path, on }) => JSON.stringify([on ?? null, `${root.replace(/\/+$/, "")}/${path}`]);

export function fileTabSource(tab) {
  return index()[tab] ?? null;
}

export function openFileTab({ space, root, path, on }) {
  const target = spaces().find((s) => s.active && s.id === space);
  if (!target) return;
  const source = { root, path, on: on ?? null };
  const known = index(), key = fileKey(source);
  const open = target.tabs.find((t) => known[t.id] && fileKey(known[t.id]) === key);
  if (open) return run("tab.select", { id: open.id });
  return run("tab.new", { space, name: splitPath(path).name, mod: "office-files", props: { role: "file", space, ...source } });
}

// Herdr does not pass a tab id in the pane's props. Register on its first
// visible render (not when a window or another file tab asks to open a file).
export function claimFileTab({ space, root, path, on }) {
  const all = spaces();
  const tab = all.find((s) => s.active && s.id === space)?.tabs.find((t) => t.active)?.id;
  if (!tab || !panes().some((p) => p.tab === tab && p.mod === "office-files")) return null;
  const known = index(), source = { root, path, on };
  if (known[tab] && fileKey(known[tab]) === fileKey(source)) return tab;
  const live = new Set(all.flatMap((s) => s.tabs.map((t) => t.id)));
  const kept = Object.fromEntries(Object.entries(known).filter(([id]) => live.has(id)));
  setShared(INDEX, { ...kept, [tab]: source });
  return tab;
}
