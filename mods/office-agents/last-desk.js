// Keep at most two verified desks, in the sidebar view's memory only.
// A Herdr model pane can remain selected while Peek shows a different terminal.
const only = (rows, matches) => {
  let found = null;
  for (const row of rows) {
    if (!matches(row)) continue;
    if (found) return null;
    found = row;
  }
  return found;
};

export function resolveDesk(f, { ps, live, terms, sp, hosts }) {
  if (!f?.pane || !f.terminal || !f.space || !f.tab || f.shown) return null;
  const p = only(ps, p => p.pane === f.pane || p.terminal === f.terminal);
  if (!p || p.mod || p.pane !== f.pane || p.terminal !== f.terminal || p.tab !== f.tab) return null;
  const a = only(live, a => a.pane === f.pane || a.address === f.terminal);
  if (!a || a.standIn || a.pane !== f.pane || a.address !== f.terminal || a.space !== f.space || a.tab !== f.tab) return null;
  const term = only(terms, t => t.address === f.terminal);
  if (term?.state !== "live" || !term.created_ms || !term.pid || !term.program?.agent || term.program.shell || !term.program.key) return null;
  const room = only(sp, s => s.id === f.space);
  const tab = room && only(room.tabs ?? [], t => t.id === f.tab);
  if (!tab || (room.machine && !hosts().some(m => m.name === room.machine && m.layout === "ready"))) return null;
  return {
    pane: p.pane, terminal: p.terminal, space: room.id, tab: tab.id,
    key: JSON.stringify([p.pane, p.terminal, room.id, tab.id, room.machine ?? null, term.created_ms, term.pid, term.program.key]),
    label: [room.name || room.id, tab.name || tab.id].join(" › "),
  };
}
