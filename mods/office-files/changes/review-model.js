// A target's history. No host, Git or clock access here. The caller checks the
// current target before applying actions and owns local persistence.
export const createState = () => ({ version: 1, runs: [], findings: [] });

// QuickJS does not require TextEncoder.
export function byteLength(text) {
  let bytes = 0;
  for (const char of text) {
    const cp = char.codePointAt(0);
    bytes += cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
  }
  return bytes;
}

function check(ok, message) {
  if (!ok) throw new Error(message);
}
const record = v => v !== null && typeof v === "object" && !Array.isArray(v);
const unique = ids => Array.isArray(ids) && new Set(ids).size === ids.length;
const validId = id => typeof id === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(id);
const oneLine = s => typeof s === "string" && !!s.trim() && !/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u.test(s);
const stamped = v => oneLine(v.head) && typeof v.time === "string" && Number.isFinite(Date.parse(v.time));

function detail(value, field, limit = 2000) {
  check(typeof value === "string" && value.length <= limit * 2 && value.trim() &&
    !/[\0\ud800-\udfff]/u.test(value) && [...value].length <= limit,
    `${field} requires text up to ${limit} characters.`);
  return value.trim();
}

// Whitelist fields. A report never supplies IDs, status, history or agent data.
function findingFields(value, index) {
  const at = `Finding ${index + 1}`;
  check(record(value), `${at} must be an object.`);
  const { severity, path, line, suggestion } = value;
  check(["critical", "high", "medium", "low"].includes(severity), `${at} needs a valid severity.`);
  const item = { severity, title: detail(value.title, `${at} title`, 160), impact: detail(value.impact, `${at} impact`) };
  if (path !== undefined) {
    check(oneLine(path) && path.length <= 2000 && !/^(?:\/|[a-zA-Z]:)|\\/.test(path) &&
      path.split("/").every(p => p && p !== "." && p !== ".."), `${at} needs a relative Git path.`);
    item.path = path;
  }
  if (line !== undefined) {
    check(path && Number.isSafeInteger(line) && line > 0, `${at} line needs a path and a positive integer.`);
    item.line = line;
  }
  if (suggestion !== undefined) item.suggestion = detail(suggestion, `${at} suggestion`);
  return item;
}

export function parseReport(text, run) {
  check(run && ["awaiting", "imported"].includes(run.status), "No matching run or run cancelled.");
  check(typeof text === "string" && text.length <= 65536 && byteLength(text) <= 65536, "Report exceeds 64 KiB.");
  const fence = /^```(?:json)?[ \t]*\r?\n([\s\S]*)\r?\n```$/i.exec(text.trim());
  let data;
  try { data = JSON.parse(fence ? fence[1] : text); }
  catch { throw new Error("Paste only one JSON report."); }
  check(record(data) && data.version === 1, "Expected a version 1 report.");
  check(data.run === run.id, "Report run ID does not match this run.");
  const report = { version: 1, run: run.id };
  if (run.kind === "review") {
    check(Array.isArray(data.findings) && data.findings.length <= 50 && data.verdicts === undefined,
      "Expected a findings array with at most 50 findings.");
    return { ...report, findings: data.findings.map(findingFields) };
  }
  check(Array.isArray(data.verdicts) && data.verdicts.length === run.ids.length && data.findings === undefined,
    "Supply one verdict per selected finding.");
  const results = new Map();
  for (const v of data.verdicts) {
    check(record(v) && run.ids.includes(v.id) && !results.has(v.id), "Unknown or duplicate verdict ID.");
    check(["fixed", "still open"].includes(v.verdict), `${v.id} verdict must be fixed or still open.`);
    results.set(v.id, { id: v.id, verdict: v.verdict, evidence: detail(v.evidence, `${v.id} evidence`) });
  }
  return { ...report, verdicts: run.ids.map(id => results.get(id)) };
}

const normalized = title => title.trim().toLowerCase().replace(/\s+/g, " ");
export function duplicates(state, finding) {
  return state.findings.filter(f => f.run !== finding.run && !finding.links.includes(f.id) &&
    f.path === finding.path && f.line === finding.line && normalized(f.title) === normalized(finding.title));
}

// Linking a duplicate can append history after verification. Only the most
// recent accepted verdict establishes which revision was actually checked.
function resolvedAt(finding, head) {
  if (finding.status !== "verified") return finding.status === "dismissed";
  for (let i = finding.history.length - 1; i >= 0; i--) {
    const event = finding.history[i];
    if (event.type === "verified") return event.head === head;
  }
  return false;
}

export function overview(state, head) {
  if (state.findings.some(f => f.status === "open" && ["high", "critical"].includes(f.severity))) return "Needs attention";
  if (state.findings.some(f => !resolvedAt(f, head)) ||
      state.runs.some(r => r.status === "awaiting") ||
      !state.runs.some(r => r.status === "imported" && r.agent !== "Manual" && !r.id.startsWith("gh-") && r.head === head)) return "Pending";
  return "Reviewed";
}

// Reconstruct the canonical result from immutable fields and evidence, without
// retaining a second copy of the report or depending on today's finding status.
function previousResult(run, byId) {
  const items = run.ids.map(id => byId.get(id));
  if (run.kind === "review") return items.map(findingFields);
  return items.map(f => {
    const h = f.history.find(e => e.run === run.id && ["verified", "reopen"].includes(e.type));
    return { id: f.id, verdict: h.type === "verified" ? "fixed" : "still open", evidence: h.note };
  });
}

export function apply(state, action) {
  const { type, id, time, head, agent, ids = [] } = action;
  check(stamped(action), "Missing revision or timestamp.");
  // Stage the whole transaction. Even a late failure in a batch leaves the
  // caller's original state and all nested references untouched.
  const next = JSON.parse(JSON.stringify(state));
  const { runs, findings } = next;
  const byId = new Map(findings.map(f => [f.id, f]));
  const run = runs.find(r => r.id === id);
  const find = (key, allowed) => {
    const f = byId.get(key);
    check(f && (!allowed || allowed.includes(f.status)), "Finding missing or status changed.");
    return f;
  };
  const add = (source, item) => {
    const key = `f-${findings.length + 1}`;
    check(!byId.has(key), "Finding ID already in use.");
    source.ids.push(key);
    findings.push({ ...item, id: key, run: source.id, status: "open", links: [],
      history: [{ type, time, head: source.head, agent: source.agent }] });
  };
  const event = { type, time, head };
  if (type === "start" || type === "fix") {
    const recheck = type === "start" && action.kind === "recheck";
    check(oneLine(agent) && unique(ids), "Missing agent or duplicate selection.");
    if (type === "start") {
      check(validId(id) && !run && (recheck || (action.kind === "review" && !ids.length)), "Invalid or reused run ID or scope.");
      runs.push({ id, kind: action.kind, head, agent, time, status: "awaiting", ids: [...ids] });
      if (!recheck) return next;
    }
    check(ids.length, "Select at least one finding.");
    for (const key of ids) {
      const f = find(key, recheck ? ["open", "requested"] : ["open"]);
      f.history.push(recheck ? { ...event, type: "recheck", run: id, agent, previous: f.status } : { ...event, agent });
      f.status = recheck ? "pending" : "requested";
    }
  } else if (type === "manual") {
    let n = runs.length + 1;
    while (runs.some(r => r.id === `manual-${n}`)) n++;
    const manual = { id: `manual-${n}`, kind: "review", head, agent: "Manual", time, status: "imported", ids: [] };
    runs.push(manual);
    add(manual, findingFields(action.finding, 0));
  } else if (type === "import" || type === "cancel") {
    const cancel = type === "cancel";
    check(run && (run.status === "awaiting" || (!cancel && run.status === "imported")), "Run missing or no longer pending.");
    const report = cancel ? null : parseReport(action.text, run);
    if (run.status === "imported") {
      check(JSON.stringify(previousResult(run, byId)) === JSON.stringify(report.findings ?? report.verdicts),
        "A different report was already imported for this run.");
      return state;
    }
    run.status = cancel ? "cancelled" : "imported";
    if (run.kind === "review") {
      if (!cancel) for (const item of report.findings) add(run, item);
    } else {
      check(cancel || head === run.head, "HEAD changed. Cancel and request a new recheck.");
      run.ids.forEach((key, i) => {
        const f = find(key, ["pending"]);
        const request = f.history.find(h => h.type === "recheck" && h.run === id);
        check(request, "Missing recheck request.");
        if (cancel) {
          f.status = request.previous;
          f.history.push({ ...event, run: id });
        } else {
          const result = report.verdicts[i];
          f.status = result.verdict === "fixed" ? "verified" : "open";
          f.history.push({ type: f.status === "verified" ? "verified" : "reopen", time, head, run: id,
            agent: run.agent, note: result.evidence });
        }
      });
    }
  } else if (type === "dismiss") {
    const f = find(id, ["open"]);
    f.status = "dismissed";
    f.history.push({ ...event, note: detail(action.note, "Dismissal reason") });
  } else if (type === "reopen") {
    const f = find(id, ["dismissed", "requested", "verified"]);
    f.status = "open";
    f.history.push(event);
  } else if (type === "link") {
    const f = find(id), other = find(action.other);
    check(duplicates(next, f).includes(other), "No matching unlinked finding.");
    for (const [item, link] of [[f, other], [other, f]]) {
      item.links.push(link.id);
      item.history.push({ ...event, note: link.id });
    }
  } else throw new Error("Unknown finding action.");
  return next;
}

// Validate local storage before letting a restored run match an incoming report.
export function validateState(state) {
  const valid = ok => check(ok, "Invalid saved review history.");
  valid(record(state) && state.version === 1 && Array.isArray(state.runs) && Array.isArray(state.findings));
  const runs = new Map(), findings = new Map(), pending = new Map();
  for (const r of state.runs) {
    valid(record(r) && validId(r.id) && !runs.has(r.id) && oneLine(r.agent) && stamped(r) &&
      ["review", "recheck"].includes(r.kind) && ["awaiting", "imported", "cancelled"].includes(r.status) &&
      unique(r.ids) && r.ids.every(validId));
    valid(r.kind === "recheck" ? r.ids.length : r.ids.length <= 50 && (r.status === "imported" || !r.ids.length));
    runs.set(r.id, r);
  }
  for (const [index, f] of state.findings.entries()) {
    valid(record(f) && f.id === `f-${index + 1}` && unique(f.links) && Array.isArray(f.history) && f.history.length &&
      ["open", "requested", "pending", "verified", "dismissed"].includes(f.status));
    findingFields(f, index);
    const source = runs.get(f.run);
    valid(source?.kind === "review" && source.ids.includes(f.id));
    let status, active, previous;
    for (const h of f.history) {
      valid(record(h) && stamped(h) && (h.agent === undefined || oneLine(h.agent)) &&
        (h.note === undefined || detail(h.note, "History note")));
      if (h.type === "link") {
        valid(status && f.links.includes(h.note));
      } else if (h.type === "import" || h.type === "manual") {
        valid(!status && h.head === source.head && h.agent === source.agent);
        status = "open";
      } else if (h.type === "fix" || h.type === "dismiss") {
        valid(status === "open" && (h.type === "fix" ? h.agent : h.note));
        status = h.type === "fix" ? "requested" : "dismissed";
      } else if (h.type === "recheck") {
        active = runs.get(h.run);
        valid(["open", "requested"].includes(status) && h.previous === status && active?.kind === "recheck" &&
          active.head === h.head && active.agent === h.agent && active.ids.includes(f.id));
        previous = status;
        status = "pending";
      } else if (h.type === "reopen" && !h.run) {
        valid(["requested", "verified", "dismissed"].includes(status));
        status = "open";
      } else {
        valid(status === "pending" && active.id === h.run);
        if (h.type === "cancel") {
          valid(active.status === "cancelled");
          status = previous;
        } else {
          valid(["verified", "reopen"].includes(h.type) && active.status === "imported" && h.note &&
            active.head === h.head && active.agent === h.agent);
          status = h.type === "verified" ? "verified" : "open";
        }
      }
    }
    valid(f.status === status);
    if (status === "pending") {
      valid(active.status === "awaiting");
      pending.set(f.id, active.id);
    }
    findings.set(f.id, f);
  }
  for (const f of findings.values()) valid(f.links.every(id => id !== f.id && findings.get(id)?.links.includes(f.id)));
  for (const r of runs.values()) for (const id of r.ids) {
    const f = findings.get(id);
    valid(f && (r.kind === "review" ? f.run === r.id : r.status === "awaiting" ? pending.get(id) === r.id :
      f.history.some(h => h.run === r.id && ["cancel", "verified", "reopen"].includes(h.type))));
  }
  return state;
}
