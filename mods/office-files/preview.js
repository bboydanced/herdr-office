// Pictures and outside apps for the file window and the diff tab. image()
// reads only under the app's folder, so a picture is copied into PREVIEWS
// first (fetched as base64 from another machine) and drawn from there.
import { appHome, exec, writeTextFile } from "herdr";
import { COPY, DECODE, HAVE, MOST_PREVIEWS, MOST_REMOTE_BYTES, OPEN_OUTSIDE, PREVIEWS, PRUNE, previewName } from "./lib.js";

const firstLine = (s) => String(s ?? "").split("\n").find((l) => l.trim()) ?? "";

// A deleted file is gone from disk, so its last picture comes from HEAD.
const GIT = 'git --no-optional-locks -c core.fsmonitor=false -c diff.autoRefreshIndex=false';
const GIT_HAS = `${GIT} cat-file -e "HEAD:$1" 2>/dev/null || exit 1`;
const GIT_SUM = `${GIT_HAS}; ${GIT} cat-file blob "HEAD:$1" | cksum`;
const GIT_COPY = `${GIT_HAS}; ${GIT} cat-file blob "HEAD:$1" > "$2.part" && mv -f "$2.part" "$2"`;
const GIT_BASE64 = `${GIT_HAS}; ${GIT} cat-file blob "HEAD:$1" | base64`;

// The picture at `abs` (on machine `on`) as a path image() takes.
export async function cachedImage(abs, on) {
  const sum = await exec("cksum", [abs], { on });
  const id = sum.code === 0 ? previewName(sum.stdout, abs) : null;
  if (!id) throw new Error(firstLine(sum.stderr) || "Cannot read this picture");
  const dir = `${appHome()}/${PREVIEWS}`;
  const copy = `${dir}/${id.name}`;
  if ((await exec("sh", ["-c", HAVE, "office-files", dir, copy])).code === 0) return `${PREVIEWS}/${id.name}`;
  if (!on) {
    const r = await exec("sh", ["-c", COPY, "office-files", abs, copy]);
    if (r.code !== 0) throw new Error(firstLine(r.stderr) || "Cannot copy this picture");
  } else {
    if (id.bytes > MOST_REMOTE_BYTES) throw new Error("Too big to fetch from the other machine");
    const b = await exec("base64", [abs], { on });
    if (b.code !== 0) throw new Error(firstLine(b.stderr) || "Cannot fetch this picture");
    const text = `${copy}.${Date.now()}.b64`;
    await writeTextFile(text, b.stdout, null);
    const r = await exec("sh", ["-c", DECODE, "office-files", text, copy]);
    if (r.code !== 0) throw new Error(firstLine(r.stderr) || "Cannot decode this picture");
  }
  exec("sh", ["-c", PRUNE, "office-files", dir, String(MOST_PREVIEWS)]).catch(() => {});
  return `${PREVIEWS}/${id.name}`;
}

// The deleted picture at `path` as HEAD has it, in the same PREVIEWS cache.
export async function cachedGitImage(root, path, on) {
  const sum = await exec("sh", ["-c", GIT_SUM, "office-files", path], { cwd: root, on });
  const id = sum.code === 0 ? previewName(sum.stdout, path) : null;
  if (!id) throw new Error(firstLine(sum.stderr) || "Cannot read this picture from HEAD");
  const dir = `${appHome()}/${PREVIEWS}`;
  const copy = `${dir}/${id.name}`;
  if ((await exec("sh", ["-c", HAVE, "office-files", dir, copy])).code === 0) return `${PREVIEWS}/${id.name}`;
  if (!on) {
    const r = await exec("sh", ["-c", GIT_COPY, "office-files", path, copy], { cwd: root });
    if (r.code !== 0) throw new Error(firstLine(r.stderr) || "Cannot copy this picture");
  } else {
    if (id.bytes > MOST_REMOTE_BYTES) throw new Error("Too big to fetch from the other machine");
    const b = await exec("sh", ["-c", GIT_BASE64, "office-files", path], { cwd: root, on });
    if (b.code !== 0) throw new Error(firstLine(b.stderr) || "Cannot fetch this picture");
    const text = `${copy}.${Date.now()}.b64`;
    await writeTextFile(text, b.stdout, null);
    const r = await exec("sh", ["-c", DECODE, "office-files", text, copy]);
    if (r.code !== 0) throw new Error(firstLine(r.stderr) || "Cannot decode this picture");
  }
  exec("sh", ["-c", PRUNE, "office-files", dir, String(MOST_PREVIEWS)]).catch(() => {});
  return `${PREVIEWS}/${id.name}`;
}

// The file in the browser or app the system picks (this machine only).
export async function openOutside(abs) {
  const r = await exec("sh", ["-c", OPEN_OUTSIDE, "office-files", abs]);
  if (r.code !== 0) throw new Error(firstLine(r.stderr) || "Cannot open it outside");
}
