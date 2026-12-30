// A change on an align page (docs/align.md, "A change"): what was built in the session, a branch, or a pull request,
// all read from git the same way, and what the agent decided in it that nobody asked for.
//
//   change.json   in the session's folder: the changes the page is about, [{ id, base, … }]. `here` is this checkout
//                 against `base`, uncommitted work included; `pr/<n>` is a pull request, fetched into this repo under
//                 refs/reelplanner/pr/<n>/ (nothing is checked out), with what GitHub says of it.
//   @<rev>:<path> a file at a commit, wherever align takes a path (`@pr/12:src/a.js:3-9`): `pr/<n>` is the pull
//                 request's code, `pr/<n>/base` what it is measured from, anything else a commit's hash.
//   decisions.md  what the change stands on, written by the agent (its format: DECISIONS below). A decision is a row
//                 of the table walkthrough.md already uses (lib/autonomy.mjs), so one written there can be moved here.
//
// Each changed line is then one of: asked for, decided, routine, or in none of them, which the page says. That a line
// is accounted for does not show that what is said of it is true, and what was left out of a change has no lines.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseCalls, stopFor } from "./autonomy.mjs";
import { masked } from "./align-pins.mjs";
import { DEFAULT_RISKY, reviewFiles } from "./align-review.mjs";
import { rpDirOf } from "./env.mjs";

const git = (repo, ...a) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 });
const tried = (f) => { try { return f(); } catch { return null; } };
const sha = (s, n) => createHash("sha1").update(s).digest("hex").slice(0, n);

// ── files at a commit ──
/** `@<rev>:<path>` as { rev, path }; any other path is a file of this checkout: { rev: null, path }. */
export function sourceOf(path) { const m = /^@([\w./-]+):(.+)$/.exec(path); return m ? { rev: m[1], path: m[2] } : { rev: null, path }; }
const refName = (rev) => { const m = /^pr\/(\d+)(\/base)?$/.exec(rev); return m ? `refs/reelplanner/pr/${m[1]}/${m[2] ? "base" : "head"}` : null; };
// the page looks at every place it names twice a second: a commit's files never change, so they are kept, and where
// the pull requests stand is asked of git at most once in two seconds
const texts = new Map(), stands = new Map();
function commitOf(repo, rev) {
  const name = refName(rev); if (!name) return /^[0-9a-f]{7,40}$/.test(rev) ? rev : null;
  let s = stands.get(repo);
  if (!s || Date.now() - s.when > 2000) {
    const out = tried(() => git(repo, "for-each-ref", "--format=%(refname) %(objectname)", "refs/reelplanner/")) || "";
    stands.set(repo, s = { when: Date.now(), refs: new Map(out.split("\n").filter(Boolean).map((l) => l.split(" "))) });
  }
  return s.refs.get(name) || null;
}
/** The text of `@<rev>:<path>`, or null when that commit is not here or has no such file. */
export function textAt(repo, path) {
  const s = sourceOf(path), commit = commitOf(repo, s.rev); if (!commit) return null;
  const key = `${repo}\n${commit}:${s.path}`;
  if (!texts.has(key)) { if (texts.size > 400) texts.clear(); texts.set(key, tried(() => git(repo, "show", `${commit}:${s.path}`))); }
  return texts.get(key);
}

// ── the changes of a session ──
export const changesFile = (dir) => join(dir, "change.json");
export function readChanges(dir) { const c = tried(() => JSON.parse(readFileSync(changesFile(dir), "utf8"))); return Array.isArray(c) ? c : []; }
export const prOf = (dir, number) => readChanges(dir).find((c) => c.id === `pr/${number}`) || null;
/** Add a change, or bring one that is there up to date. A pull request made from this branch takes the place of `here`. */
export function putChange(dir, change, { replaces = null } = {}) {
  const all = readChanges(dir).filter((c) => c.id !== replaces), i = all.findIndex((c) => c.id === change.id);
  if (i < 0) all.push(change); else all[i] = change;
  writeFileSync(changesFile(dir), JSON.stringify(all, null, 1) + "\n");
}

/** GitHub's REST API through the person's own `gh`. */
export function gh(path, { method = "GET", body = null } = {}) {
  return new Promise((done, fail) => {
    const c = spawn("gh", ["api", path, "-X", method, ...(body ? ["--input", "-"] : [])], { stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    c.stdout.setEncoding("utf8").on("data", (d) => (out += d)); c.stderr.setEncoding("utf8").on("data", (d) => (err += d));
    c.on("error", (e) => fail(new Error(e.code === "ENOENT" ? "the GitHub CLI is not installed: https://cli.github.com, then `gh auth login`" : e.message)));
    c.on("close", (code) => {
      const json = tried(() => JSON.parse(out)); if (code === 0 && json) return done(json);
      const more = (json?.errors || []).map((x) => (typeof x === "string" ? x : x.message)).filter(Boolean).join("; ");
      fail(new Error([json?.message || err.trim() || `gh stopped with ${code}`, more].filter(Boolean).join(": ")));
    });
    c.stdin.on("error", () => {}); c.stdin.end(body ? JSON.stringify(body) : "");
  });
}
const slugFrom = (url) => /[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url || "")?.[1] || null;

/** This checkout's own work since `base` (a ref; else where it left the default branch): { id: "here", base, branch }. */
export function localChange(repo, base = null) {
  const names = base ? [base] : ["upstream/HEAD", "upstream/main", "origin/HEAD", "origin/main", "origin/master", "main", "master"];
  const from = names.map((n) => tried(() => git(repo, "rev-parse", "--verify", "-q", `${n}^{commit}`).trim())).find(Boolean);
  if (!from) throw new Error(base ? `--base ${base}: no such commit here` : "no default branch to measure the change from: name one with --base <ref>");
  const at = tried(() => git(repo, "merge-base", from, "HEAD").trim());
  if (!at) throw new Error(`${base || "the default branch"} and this checkout have no commit in common: name another --base`);
  return { id: "here", base: at, branch: tried(() => git(repo, "branch", "--show-current").trim()) || "" };
}

/** A pull request, by number or address, fetched into this repo: nothing is checked out. */
export async function pullChange(repo, target) {
  const url = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)(?:[/?#].*)?$/.exec(target), number = url ? Number(url[2]) : /^#?[1-9]\d*$/.test(target) ? Number(target.replace("#", "")) : 0;
  if (!number) throw new Error(`${target}: a pull request's number, or its https://github.com/<owner>/<name>/pull/<number> address`);
  const remotes = ["upstream", "origin", ...(tried(() => git(repo, "remote")) || "").split("\n")].map((name) => ({ name, slug: slugFrom(tried(() => git(repo, "remote", "get-url", name).trim())) })).filter((r) => r.slug);
  const remote = url ? remotes.find((r) => r.slug.toLowerCase() === url[1].toLowerCase()) : remotes[0];
  if (!remote) throw new Error(url ? `this checkout has no remote for ${url[1]}: run it in a checkout of that repo` : "this checkout has no GitHub remote");
  const [pr, me] = await Promise.all([gh(`repos/${remote.slug}/pulls/${number}`), gh("user").then((u) => u.login, () => null)]);
  const at = `refs/reelplanner/pr/${number}`;
  try { git(repo, "fetch", "-q", "--no-tags", remote.name, `+refs/pull/${number}/head:${at}/head`, `+refs/heads/${pr.base.ref}:${at}/onto`); }
  catch (e) { throw new Error(`git could not fetch pull request ${number}: ${String(e.stderr || e.message).trim()}`); }
  const head = git(repo, "rev-parse", `${at}/head`).trim();
  // measured from where it left its base, as GitHub does; a merged one from the base it was merged into
  const base = tried(() => git(repo, "merge-base", pr.base.sha, head).trim()) || tried(() => git(repo, "merge-base", `${at}/onto`, head).trim());
  if (!base) throw new Error(`pull request ${number} and ${pr.base.ref} have no commit in common here (a shallow clone? \`git fetch --unshallow\`)`);
  git(repo, "update-ref", `${at}/base`, base); stands.delete(repo);
  return { id: `pr/${number}`, number, slug: remote.slug, title: pr.title, url: pr.html_url, author: pr.user?.login || "?", own: !!me && me === pr.user?.login,
    state: pr.merged_at ? "merged" : pr.state, draft: !!pr.draft, onto: pr.base.ref, branch: pr.head.ref, base, head, body: pr.body || "" };
}
/** Whether a pull request is what this checkout holds: its commit is HEAD, or its branch is the one checked out. */
export const isHere = (repo, pr) => tried(() => git(repo, "rev-parse", "HEAD").trim()) === pr.head || tried(() => git(repo, "branch", "--show-current").trim()) === pr.branch;

/** git's diff text as GitHub's list of files: [{ filename, previous_filename, status, additions, deletions, changes, patch }]. */
export function filesOf(diff) {
  return diff.split(/^(?=diff --git )/m).filter((d) => d.startsWith("diff --git ")).map((d) => {
    const at = d.search(/^@@ /m), head = at < 0 ? d : d.slice(0, at), patch = at < 0 ? undefined : d.slice(at).replace(/\n$/, "");
    const name = (re) => { const m = re.exec(head); return m ? m[1].replace(/\t$/, "") : null; };
    const a = name(/^--- a\/(.+)$/m), b = name(/^\+\+\+ b\/(.+)$/m), from = name(/^rename from (.+)$/m), to = name(/^rename to (.+)$/m), both = /^diff --git a\/(.+) b\/\1$/m.exec(head)?.[1];
    const lines = (patch || "").split("\n"), n = (c) => lines.filter((l) => l[0] === c).length;
    return { filename: to || b || a || both, previous_filename: from, status: from ? "renamed" : /^new file/m.test(head) ? "added" : /^deleted file/m.test(head) ? "removed" : "modified", additions: n("+"), deletions: n("-"), changes: n("+") + n("-"), patch };
  }).filter((f) => f.filename);
}
const DIFF = ["-c", "core.quotepath=false", "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--src-prefix=a/", "--dst-prefix=b/", "-M", "-U3"], diffs = new Map();
/** A change's files, riskiest first (lib/align-review.mjs), with keys and passwords in their lines masked. */
export function filesIn(repo, change) {
  const key = `${repo}\n${change.id}\n${change.base}\n${change.head || ""}`, had = diffs.get(key);
  if (had && (change.head || Date.now() - had.when < 1500)) return had.files;
  let text = git(repo, ...DIFF, change.base, ...(change.head ? [change.head] : []), "--");
  if (!change.head) for (const f of git(repo, "ls-files", "-o", "--exclude-standard", "-z").split("\0").filter(Boolean)) {
    // a new file git does not know yet is part of the work; `git diff --no-index` answers 1 when there is a difference
    try { git(repo, ...DIFF, "--no-index", "--", "/dev/null", f); } catch (e) { if (e.status === 1) text += e.stdout; }
  }
  const risky = tried(() => JSON.parse(readFileSync(join(rpDirOf(repo), "config.json"), "utf8")).review?.risky);
  // an align session's own folder is about the change, not in it
  const own = /^\.reelplanner\/(?:align|canon)\//;
  const files = reviewFiles(filesOf(text).filter((f) => !own.test(f.filename)), { risky: Array.isArray(risky) && risky.length ? risky.map(String) : DEFAULT_RISKY });
  for (const f of files) for (const h of f.hunks) for (const l of h.lines) l.s = masked(l.s);
  if (diffs.size > 20) diffs.clear();
  diffs.set(key, { when: Date.now(), files }); return files;
}

// ── what the change stands on ──
export const decisionsFile = (dir) => join(dir, "decisions.md");
/** What `align change` leaves in a new decisions.md. */
export const DECISIONS = `# What this change stands on

<!-- Every changed line comes under one of these three; the page says which come under none. Places are in backticks, one in each pair:
\`src/a.js:3-9\`, \`src/a.js\` for a whole file, \`@pr/12:src/a.js:3-9\` in a pull request, \`@pr/12/base:src/a.js:3\` for a
line it took out.

Decided: what you chose that nobody asked for in so many words, one row each, written when you choose it. The tag says
whether it stops the person: visible (they would notice it), hard-to-undo (stored data, permissions, what others rely
on), deviation (not what was agreed), close (a reasonable person could pick the other way: listed, does not stop).
Why includes the catch. Write "worked out afterwards" when the reason is a guess at someone else's.
Change a row when the choice changes: the person is asked again. -->

## Asked for
<!-- - <their words> · \`<place>\` \`<place>\` -->

## Decided
| # | About | Chose | Instead of | Why | Where |
|---|---|---|---|---|---|

## Routine
<!-- - <tests for the above, a version bump, …> · \`<place>\` -->
`;
/** A place in decisions.md: { ref, rev, path, from, to }, the whole file when it names no lines. */
function placeIn(ref) {
  const m = /^(.+?)(?::(\d+)(?:-(\d+))?)?$/.exec(ref), s = sourceOf(m[1]);
  return { ref, ...s, from: m[2] ? Number(m[2]) : 1, to: m[2] ? Number(m[3] || m[2]) : Infinity, whole: !m[2] };
}
const places = (text) => [...text.matchAll(/`([^`]+)`/g)].map((m) => placeIn(m[1].trim()));

/** decisions.md read: { asked: [{ says, places }], routine: […], calls: [{ id, about, chose, insteadOf, why, tags, unknown, places, stops, because }] }, or null with none. */
export function readDecisions(dir) {
  if (!existsSync(decisionsFile(dir))) return null;
  const md = readFileSync(decisionsFile(dir), "utf8").replace(/<!--[\s\S]*?-->/g, "");
  const part = (name) => (md.match(new RegExp(`^## ${name}[^\\n]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "mi")) || [])[1] || "";
  const list = (name) => part(name).split(/^- /m).slice(1).map((t) => t.trim()).filter(Boolean).map((t) => ({ says: t.replace(/\s*·?\s*`[^`]+`[\s,]*/g, " ").trim(), places: places(t) }));
  const calls = parseCalls(part("Decided")).map((c) => {
    const s = stopFor(c);
    return { id: c.id.toUpperCase(), about: c.ask || (c.step ? `step ${c.step}` : ""), chose: c.chose, insteadOf: c.insteadOf, why: c.why, tags: c.tags, unknown: c.unknown, places: c.check.split(/[\s,]+/).filter(Boolean).map(placeIn), stops: s.stops,
      because: { deviation: "Not what was agreed", notice: "You'll notice it", undo: "Hard to undo later" }[s.rule] || "" };
  });
  return { asked: list("Asked for"), routine: list("Routine"), calls };
}

/**
 * Whether a place is in a change's file. A place in this checkout counts for a pull request too while the two hold the
 * same text: what was built here and then opened as one keeps its record.
 */
function inFile(repo, change, file, p, side = "new") {
  if (p.path !== file.path && !(side === "old" && p.path === file.from)) return false;
  const base = p.rev === `${change.id}/base` || (p.rev && change.base.startsWith(p.rev)), head = change.head ? p.rev === change.id || (p.rev && change.head.startsWith(p.rev)) : p.rev === null;
  if (side === "old") return base || (p.whole && (head || inFile(repo, change, file, p)));
  if (head) return true;
  return p.rev === null && !!change.head && tried(() => readFileSync(join(repo, p.path), "utf8")) === textAt(repo, `@${change.id}:${p.path}`);
}
/** Where in a change's diff a place's code is: { path, side, line } of its last line the diff shows, or null. */
export function lineOf(repo, change, files, ref) {
  const p = placeIn(ref); if (p.whole) return null;
  for (const side of ["new", "old"]) for (const f of files) if (inFile(repo, change, f, p, side)) {
    const l = f.hunks.flatMap((h) => h.lines).filter((x) => (side === "new" ? x.t !== "-" && x.n >= p.from && x.n <= p.to : x.t === "-" && x.o >= p.from && x.o <= p.to)).at(-1);
    if (l) return { path: f.path, side: side === "new" ? "RIGHT" : "LEFT", line: side === "new" ? l.n : l.o };
  }
  return null;
}

/**
 * Each changed line of a change, by what it comes under: { total, asked, decided, routine, none, gaps: [{ ref, n }],
 * wide: [{ says, path, n }] }. Generated files and blank lines are left out. A line under a decision counts there
 * first. `gaps` are the runs of lines under nothing; `wide`, a whole file of code said to be asked for or routine in
 * one line, where a decision is easy to miss.
 */
export function coverage(repo, change, files, record) {
  const out = { total: 0, asked: 0, decided: 0, routine: 0, none: 0, gaps: [], wide: [] };
  const kinds = [["decided", (record?.calls || []).flatMap((c) => c.places)], ["asked", (record?.asked || []).flatMap((a) => a.places)], ["routine", (record?.routine || []).flatMap((a) => a.places)]];
  for (const f of files.filter((x) => !x.generated)) {
    const mine = kinds.map(([k, ps]) => [k, ps.filter((p) => inFile(repo, change, f, p)), ps.filter((p) => inFile(repo, change, f, p, "old"))]);
    const path = change.head ? `@${change.id}:${f.path}` : f.path, was = change.head ? `@${change.id}/base:${f.from || f.path}` : `@${change.base.slice(0, 12)}:${f.from || f.path}`;
    let run = null;
    const end = () => { if (run) out.gaps.push({ ref: `${run.old ? was : path}:${run.from}${run.to > run.from ? `-${run.to}` : ""}`, n: run.n, path: f.path }); run = null; };
    for (const h of f.hunks) {
      h.lines.forEach((l, i) => {
        if (l.t === " ") return end();
        if (!l.s.trim()) return;
        const old = l.t === "-", num = old ? l.o : l.n;
        // a line taken out goes with the lines put in its place
        let by = null; const next = old ? h.lines.slice(i).find((x) => x.t !== "-") : null;
        for (const [k, now, before] of mine) if ((old ? before : now).some((p) => num >= p.from && num <= p.to) || (next?.t === "+" && now.some((p) => next.n >= p.from && next.n <= p.to))) { by = k; break; }
        out.total++; out[by || "none"]++;
        if (by) return end();
        // lines taken out and the ones put in their place are one place
        if (run && run.old && !old) run = { old, from: num, n: run.n };
        else if (run && run.old !== old) end();
        run ||= { old, from: num, n: 0 }; run.to = num; run.n++;
      });
      end();
    }
    if (f.hidden && !mine.some(([, now]) => now.length)) out.gaps.push({ ref: path, n: 0, path: f.path });
    if (f.tier < 3 && f.add > 40) for (const x of [...(record?.asked || []), ...(record?.routine || [])]) if (x.places.some((p) => p.whole && inFile(repo, change, f, p))) out.wide.push({ says: x.says, path: f.path, n: f.add });
  }
  return out;
}

// ── what the person said of each decision ──
/** What a decision is, in ten characters: its words and its code. An answer is for that, and lapses when it changes. */
export const markOf = (call, codes) => sha([call.chose, call.insteadOf, call.why, ...codes].join("\n"), 10);
/** Each decision with the person's answer from the inbox: state "" (not answered), "keep", "adjust" or "again" (answered, and it has changed since), and `words`. */
export function answered(calls, replies) {
  return calls.map((c) => {
    const r = replies.filter((x) => x.decision?.id === c.id && x.decision.answer).at(-1); if (!r) return { ...c, state: "", words: "" };
    return { ...c, state: r.decision.mark === c.mark ? r.decision.answer : "again", said: r.decision.answer, words: r.decision.answer === "adjust" ? r.value.replace(/^Adjust: /, "") : "", n: r.n };
  });
}

/** What a pull request says of its own choices, for the agent to start from: its text's "Other choices", and the rows of any walkthrough.md it brings. */
export function toldBy(repo, change) {
  const other = ((change.body || "").replace(/\r/g, "").match(/^#+ (?:other )?(?:choices|decisions)[^\n]*\n([\s\S]*?)(?=^#+ |(?![\s\S]))/mi) || [])[1] || "";
  const rows = filesIn(repo, change).filter((f) => /(?:^|\/)walkthrough\.md$/.test(f.path) && f.status !== "removed")
    .flatMap((f) => parseCalls((change.head ? textAt(repo, `@${change.id}:${f.path}`) : tried(() => readFileSync(join(repo, f.path), "utf8"))) || "").map((c) => `${c.id} ${c.chose}, instead of ${c.insteadOf} (${f.path})`));
  return [...other.split(/^- /m).slice(1).map((t) => t.replace(/\s+/g, " ").trim()), ...rows];
}
