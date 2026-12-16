// One set of monochrome controls for Boss and Swarm. Reuse Office artwork.
import { svg } from "gpui-kit";

const paths = {
  spinner: "chrome/spinner", terminal: "chrome/terminal", plus: "chrome/plus",
  monitor: "chrome/monitor", settings: "chrome/settings", branch: "chrome/branch",
  left: "swarm/chev-left", right: "swarm/chev-right", down: "swarm/chev-down",
  peek: "swarm/peek", send: "swarm/send", graph: "swarm/graph", board: "swarm/board",
  expand: "swarm/expand", check: "swarm/check", refresh: "swarm/refresh", play: "swarm/play",
  search: "swarm/search", filter: "swarm/filter",
  close: "files/x", file: "files/file-text", edit: "files/square-pen",
  undo: "files/changes/icons/undo", diff: "files/changes/icons/diff", trash: "files/changes/icons/trash",
  up: "agents/icons/up", members: "agents/icons/members", overview: "agents/icons/overview",
  enter: "agents/icons/enter", prompt: "agents/icons/prompt", stop: "agents/icons/stop",
};

export function officeIcon(name, color, size = 14) {
  const icon = svg(`mods/office-${paths[name]}.svg`).size(size).flex_none().text_color(color);
  return name === "spinner" ? icon.spin(900) : icon;
}
