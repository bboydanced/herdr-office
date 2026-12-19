// On-demand read only. GitHub CLI handles authentication. Neither tokens nor
// review bodies go on argv. Pin both pagination levels to the original PR.
import { exec } from "herdr";
import { byteLength, parseReport } from "./review-model.js";

const identity = "id number state headRefOid headRefName";
const page = "pageInfo { hasNextPage endCursor }";
const fields = `id path line diffSide isResolved isOutdated
  comments(first: 20, after: $reply) {
    ${page}
    nodes { id body author { login } isMinimized outdated state }
  }`;
const threads = `query($id:ID!,$cursor:String,$reply:String) {
  node(id:$id) { ... on PullRequest {
    ${identity}
    reviewThreads(first: 10, after:$cursor) { ${page} nodes { ${fields} } }
  } }
}`;
const replies = `query($id:ID!,$reply:String!) {
  node(id:$id) { ... on PullRequestReviewThread {
    pullRequest { ${identity} }
    ${fields}
  } }
}`;
const unavailable = "Cannot read PR comments. Check GitHub CLI (gh), sign-in, remote and open pull request.";
const changed = "The open pull request must still match the local HEAD.";
const invalid = "GitHub returned an incomplete response. Retry sync.";

async function gh(root, args) {
  let result;
  try { result = await exec("gh", args, { cwd: root, on: null, timeout: 20000 }); }
  catch { throw new Error(unavailable); }
  if (result.code !== 0) throw new Error(unavailable);
  try { return JSON.parse(result.stdout); }
  catch { throw new Error(invalid); }
}

function cursor(connection) {
  if (!Array.isArray(connection?.nodes) || typeof connection.pageInfo?.hasNextPage !== "boolean")
    throw new Error(invalid);
  if (!connection.pageInfo.hasNextPage) return null;
  if (!connection.pageInfo.endCursor) throw new Error(invalid);
  return connection.pageInfo.endCursor;
}

function clip(text, limit) {
  const chars = [...text];
  return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : text;
}

export async function fetchComments(root, head, state, branch) {
  if (!head || head === "(initial)") throw new Error(changed);
  const pr = await gh(root, ["pr", "view", "--json", "id,number,state,headRefOid,headRefName"]);
  const check = node => {
    if (!pr?.id || !Number.isSafeInteger(pr.number) || node?.id !== pr.id || node.number !== pr.number ||
        node.state !== "OPEN" || node.headRefOid !== head || !branch || node.headRefName !== branch) throw new Error(changed);
  };
  check(pr);
  const number = pr.number, agent = "GitHub PR #" + number;
  const id = `gh-${number}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  const imported = new Set(state.runs.filter(r => r.agent === agent && r.id.startsWith("gh-")).map(r => r.id));
  const seen = new Set(state.findings.filter(f => imported.has(f.run)).map(f => f.impact.split("\n", 1)[0]));
  const findings = [];
  let pages = 0;
  async function read(query, nodeId, key, after) {
    if (++pages > 50) throw new Error("PR too large for a single sync. Review the remaining threads on GitHub.");
    const args = ["api", "graphql", "-f", "query=" + query, "-f", "id=" + nodeId];
    if (after) args.push("-f", key + "=" + after);
    const result = await gh(root, args);
    if (result?.errors?.length || !result?.data?.node) throw new Error(invalid);
    return result.data.node;
  }

  let next = null, bytes = 256;
  scan: do {
    const node = await read(threads, pr.id, "cursor", next);
    check(node);
    next = cursor(node.reviewThreads);
    for (let thread of node.reviewThreads.nodes) {
      while (thread?.isOutdated === false && thread.isResolved === false) {
        const more = cursor(thread.comments);
        for (const comment of thread.comments.nodes) {
          if (comment?.state !== "SUBMITTED" || comment.isMinimized !== false || comment.outdated !== false) continue;
          if (!comment.id || typeof comment.body !== "string") throw new Error(invalid);
          const marker = "[GitHub " + comment.id + "]";
          const body = comment.body.trim();
          if (seen.has(marker) || !body) continue;
          seen.add(marker);
          const author = comment.author?.login || "deleted";
          const item = {
            severity: "medium", title: clip("@" + author + " · " + body.split(/\r?\n/, 1)[0], 160),
            impact: clip(marker + "\n" + body, 2000), path: thread.path,
          };
          if (thread.diffSide === "RIGHT" && thread.line > 0) item.line = thread.line;
          bytes += byteLength(JSON.stringify(item)) + 1;
          if (bytes > 65536 || findings.length === 50) break scan;
          findings.push(item);
        }
        if (!more) break;
        const continuation = await read(replies, thread.id, "reply", more);
        check(continuation.pullRequest);
        if (!thread.id || continuation.id !== thread.id) throw new Error(invalid);
        thread = continuation;
      }
    }
  } while (next);

  if (!findings.length) throw new Error("No new unresolved inline PR comments for this revision.");
  const text = JSON.stringify({ version: 1, run: id, findings });
  parseReport(text, { id, kind: "review", status: "awaiting" });
  return { id, agent, number, text };
}
