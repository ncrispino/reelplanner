// A pull request made into something to review quickly (scripts/pr-review.mjs serves it; templates/pr-review/page.html
// draws it). No GitHub calls here: everything takes what GitHub answered and returns plain data.
//
//   parsePatch(patch)            GitHub's patch text for one file, as hunks with both sides' line numbers
//   reviewFiles(files, opts)     the PR's files in the order to read them: each with its tier and why (guide/risk.mjs)
//   parseNotes(md, files)        the agent's notes: an overview, then `## <path>` or `## <path>:<line>` sections
//   placeComments(list, files)   saved comments put back on their lines after a push; one whose line has gone is `lost`
//   cleanState(raw)              what the page saved, with only the fields it may hold
//   reviewBody / reviewMd        the review as GitHub takes it, and as the agent reads it
import { createHash } from "node:crypto";
import { isGenerated } from "./guide/built.mjs";
import { SIGNALS, isGlue, isRisky, tierCategories } from "./guide/risk.mjs";

export const TIERS = { 1: "Needs your eyes", 2: "The rest of the change", 3: "Tests, docs and generated files" };
export const VERDICTS = { approve: "Approved", changes: "Changes requested", comment: "Comments only" };
/** Paths where a mistake is silent or costly, unless .reelplanner/config.json's review.risky names others. */
export const DEFAULT_RISKY = ["**/prompts/**", "**/*prompt*", "**/env*/**", "**/data/**", "**/eval*/**", "**/*metric*", "**/launch*", "**/*.slurm"];
// what guide/built.mjs calls generated is what this repo makes; other repos' lockfiles and built files too
const MADE = /(?:^|\/)(?:yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|npm-shrinkwrap\.json|Cargo\.lock|poetry\.lock|uv\.lock|Pipfile\.lock|Gemfile\.lock|composer\.lock|go\.sum)$|\.min\.(?:js|css)$|\.map$|\.snap$|(?:^|\/)(?:dist|vendor|node_modules)\//;
/** Two kinds of file guide/risk.mjs takes for wiring or a doc, and a reviewer should not. */
const ALSO = [[/^\.github\/(?:workflows|actions)\//, { half: "costly", says: "runs in CI, with the repo's permissions" }], [/^(?:AGENTS|CLAUDE)\.md$|(?:^|\/)SKILL\.md$/, { half: "silent", says: "what agents are told to do" }]];
/** A line that is only a comment does nothing, whatever it mentions. */
const COMMENT = /^\s*(?:\/\/|\/?\*|#(?!!)|<!--|--\s)/;

/** [{ head, lines: [{ t: "+" | "-" | " ", o, n, s }] }]: o is the line's number before the change, n after it. */
export function parsePatch(patch) {
  const hunks = []; let o = 0, n = 0, h = null;
  for (const l of String(patch || "").split("\n")) {
    const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/.exec(l);
    if (m) { o = +m[1]; n = +m[2]; hunks.push(h = { head: m[3], lines: [] }); continue; }
    if (!h || l[0] === "\\") continue;   // "\ No newline at end of file"
    if (l[0] === "+") h.lines.push({ t: "+", o: null, n: n++, s: l.slice(1) });
    else if (l[0] === "-") h.lines.push({ t: "-", o: o++, n: null, s: l.slice(1) });
    else if (l[0] === " ") h.lines.push({ t: " ", o: o++, n: n++, s: l.slice(1) });
  }
  return hunks;
}

/** GitHub's files (`pulls/<n>/files`), riskiest first. `hash` changes when the file's change does. */
export function reviewFiles(files, { risky = DEFAULT_RISKY } = {}) {
  const out = files.map((f) => {
    const hunks = parsePatch(f.patch), generated = isGenerated(f.filename) || MADE.test(f.filename), path = f.filename;
    // no patch: a pure rename, or a file GitHub will not show (binary, or too large)
    const hidden = !f.patch && !(f.status === "renamed" && !f.changes);
    const cat = { id: path, files: [{ path, add: f.additions, del: f.deletions, generated, commits: [{ hunks: hunks.map((h) => ({ l: h.lines.filter((l) => !COMMENT.test(l.s)).map((l) => l.t + l.s) })) }] }] };
    const also = ALSO.find(([re]) => re.test(path)); let tier, why;
    if (also) [tier, why] = [1, [also[1]]];
    else if (isGlue(path) && !isRisky(path, risky)) [tier, why] = [3, []];   // a test or a doc that only mentions a retry is not a retry
    else { tierCategories([cat], { risky }); ({ tier, why } = cat); }
    if (tier === 1 && !isGlue(path)) for (const h of hunks) for (const l of h.lines) if (l.t === "+" && !COMMENT.test(l.s)) { const s = SIGNALS.find((x) => x.re.test(`+${l.s}`)); if (s) l.why = s.says; }
    return { path, from: f.status === "renamed" ? f.previous_filename : null, status: f.status, add: f.additions, del: f.deletions, generated, hidden, tier,
      why: tier === 3 ? [] : why.map(({ half, says }) => ({ half, says })), hunks, hash: createHash("sha256").update(`${f.status}\n${f.sha || ""}\n${f.patch || ""}`).digest("hex").slice(0, 16) };
  });
  // riskiest first; in a tier, the larger change first; generated files last of all
  return out.sort((a, b) => a.tier - b.tier || a.generated - b.generated || (b.add + b.del) - (a.add + a.del) || (a.path < b.path ? -1 : 1));
}

const lineAt = (file, side, line) => { for (const h of file?.hunks || []) for (const l of h.lines) if ((side === "LEFT" ? l.t === "-" && l.o : l.t !== "-" && l.n) === line) return l; return null; };

/** { overview, notes: [{ path, line, text }], problems: [text] }. A line is one of the new file's, shown in the diff. */
export function parseNotes(md, files) {
  const [overview, ...parts] = String(md || "").replace(/\r\n/g, "\n").split(/^## +/m), notes = [], problems = [];
  for (const p of parts) {
    const nl = p.indexOf("\n"), head = (nl < 0 ? p : p.slice(0, nl)).trim().replace(/^`(.*)`$/, "$1"), text = nl < 0 ? "" : p.slice(nl + 1).trim();
    let file = files.find((f) => f.path === head), line = null;
    if (!file) { const m = /^(.*):(\d+)$/.exec(head); if (m) { file = files.find((f) => f.path === m[1]); line = +m[2]; } }
    if (!file) { problems.push(`"## ${head}": the pull request changes no such file`); continue; }
    if (line && !lineAt(file, "RIGHT", line)) { problems.push(`"## ${head}": line ${line} is not in the diff`); notes.push({ path: file.path, line: null, text: `(line ${line}) ${text}` }); continue; }
    if (!text) { problems.push(`"## ${head}": nothing under it`); continue; }
    notes.push({ path: file.path, line, text });
  }
  return { overview: overview.trim(), notes, problems };
}

/** What the page saved, field by field: anything else in it is dropped. */
export function cleanState(raw) {
  const s = raw && typeof raw === "object" ? raw : {}, str = (x, n) => (typeof x === "string" ? x.slice(0, n) : "");
  return {
    looked: Object.fromEntries(Object.entries(s.looked && typeof s.looked === "object" ? s.looked : {}).filter(([, v]) => typeof v === "string").map(([k, v]) => [k, v.slice(0, 64)])),
    comments: (Array.isArray(s.comments) ? s.comments : []).filter((c) => c && typeof c.path === "string" && Number.isInteger(c.line) && c.line > 0 && str(c.body, 1).length)
      .map((c) => ({ path: c.path, side: c.side === "LEFT" ? "LEFT" : "RIGHT", line: c.line, text: str(c.text, 4000), body: str(c.body, 20000) })),
    note: str(s.note, 40000),
    verdict: Object.hasOwn(VERDICTS, s.verdict) ? s.verdict : null,
  };
}

/** Each comment on the line it was made on: where it was, else where the same text now is (when only one line has it). */
export function placeComments(comments, files) {
  return comments.map(({ lost, ...c }) => {
    const file = files.find((f) => f.path === c.path);
    if (lineAt(file, c.side, c.line)?.s.slice(0, 4000) === c.text) return c;
    const same = (file?.hunks || []).flatMap((h) => h.lines).filter((l) => (c.side === "LEFT" ? l.t === "-" : l.t !== "-") && l.s.slice(0, 4000) === c.text);
    if (same.length === 1 && c.text.trim()) return { ...c, line: c.side === "LEFT" ? same[0].o : same[0].n };
    return { ...c, lost: true };
  });
}

const where = (c) => `${c.path}:${c.line}${c.side === "LEFT" ? " (removed line)" : ""}`;
const fence = (s) => { const n = Math.max(3, ...[...s.matchAll(/`+/g)].map((m) => m[0].length + 1)); return ["`".repeat(n), s, "`".repeat(n)].join("\n"); };

/** The body of GitHub's "create a review". On your own pull request GitHub takes comments only, so the verdict is said in words. */
export function reviewBody(state, { head, own = false }) {
  const lost = state.comments.filter((c) => c.lost), verdict = state.verdict;
  const body = [own && verdict !== "comment" ? `**${VERDICTS[verdict]}.**` : "", state.note.trim(), ...lost.map((c) => `**${where(c)}** (the line has since changed)\n\n${c.body}`)].filter(Boolean).join("\n\n");
  return {
    commit_id: head,
    event: own || verdict === "comment" ? "COMMENT" : verdict === "approve" ? "APPROVE" : "REQUEST_CHANGES",
    // GitHub refuses these two without a body
    body: body || (verdict === "approve" ? "" : verdict === "changes" ? "Changes requested: see the comments." : "Comments on the lines below."),
    comments: state.comments.filter((c) => !c.lost).map(({ path, side, line, body: b }) => ({ path, side, line, body: b })),
  };
}

/** The review as it is printed for the agent that is waiting. */
export function reviewMd(state, { slug, number, title, url, head, files, posted = null }) {
  const seen = files.filter((f) => state.looked[f.path] === f.hash), eyes = files.filter((f) => f.tier === 1 && !seen.includes(f));
  return [
    `# Review of ${slug}#${number}: ${title}`,
    `${VERDICTS[state.verdict]} · at commit ${head.slice(0, 12)} · ${seen.length} of ${files.length} files marked as looked at · ${posted ? `posted to GitHub: ${posted}` : `not posted to GitHub`} · ${url}`,
    state.note.trim() && `## Overall\n\n${state.note.trim()}`,
    state.comments.length && `## Comments\n\n${state.comments.map((c) => `### ${where(c)}${c.lost ? " (this line has since changed)" : ""}\n\n${fence(c.text)}\n\n${c.body}`).join("\n\n")}`,
    eyes.length && `## Not marked as looked at, though it needs a look\n\n${eyes.map((f) => `- ${f.path}`).join("\n")}`,
  ].filter(Boolean).join("\n\n") + "\n";
}
