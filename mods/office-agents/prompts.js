// A terminal's screen as `hc read` prints it, made safe to draw: escape
// sequences, control and bidi characters out, tabs as spaces, trailing blanks
// and empty lines at the end dropped; the last `n` lines, each at most `width`.
export function screenLines(text, n = 14, width = 240) {
  if (typeof text !== "string" || n <= 0) return [];
  const lines = text
    .replace(/\u001b\[[0-9;?]*[ -\/]*[@-~]/g, "")
    .replace(/\u001b\][^\u0007\u001b]*(\u0007|\u001b\\)/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "    ")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, "")
    .split("\n")
    .map((line) => line.replace(/\s+$/, "").slice(0, width));
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines.slice(-n);
}

export const bare = (line) => (typeof line === "string" ? line.replace(/^[\s│┃|╭╰╮╯─━┌└┐┘]+/, "").replace(/[\s│┃|╭╰╮╯─━┌└┐┘]+$/, "") : "");
const OPTION = /^(?:[❯›>▶➜→]\s*)?(\d)[.)]\s+(.+)$/;

// Only offer shortcuts for an intact menu, not a numbered line in old output.
export function parsePrompt(lines) {
  const shown = (lines ?? []).map(bare).filter(Boolean);
  const tail = shown.slice(-12);
  const plain = { question: tail, options: [] };
  let end = shown.length - 1;
  while (end >= 0 && /^(?:enter to |esc to |press (?:enter|esc)|↑↓)/i.test(shown[end])) end--;
  let start = end;
  while (start >= 0 && OPTION.test(shown[start])) start--;
  const options = shown.slice(start + 1, end + 1).map((line) => {
    const [, key, label] = line.match(OPTION);
    return { key, label, selected: !line.startsWith(key) };
  });
  if (options.length < 2 || options.some((o, i) => Number(o.key) !== i + 1)) return plain;
  return { question: shown.slice(Math.max(0, start - 2), start + 1), options };
}
