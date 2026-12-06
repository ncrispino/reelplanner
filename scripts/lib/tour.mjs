// A codebase tour (light mode, step 4): an explainer read on its page, with no video, that walks the repo as it was at
// one commit, riskiest first, and traces its pipelines stage by stage.
//
// A tour is an explainer whose sources.json says `"tour": true` (`reelplanner explain --tour`). Its stops are the files
// .reelplanner/system.json's components name (a folder stands for the files in it), read at the commit the tour was
// made at, each put in a tier by the same rule the Built side uses (lib/guide/risk.mjs):
//
//   1  Needs your eyes   a mistake here would be silent (prompts, agent environments, data, eval, metrics) or costly
//                        (a model or API call, a job launch, a retry loop, checkpoint and resume, a delete or a write
//                        outside the repo), or one of the agent's findings names it. Shown open.
//   2  Core logic        the rest that is not glue, the most depended on first (incoming imports and edges, then how
//                        often git has changed it). Shown open, folded past 40 lines.
//   3  Glue              tests, docs, config wiring. Folded, a line each.
//
// The stops are grouped into chapters of about ten. Each stop says what the file does in two lines (explain.md's
// `## Stops`, else the file's own header comment), quotes its lines with their numbers, and names who imports it and
// what it imports among the stops, and the saved run of a pipeline stage it is in, if there is one.
//
// explain.md's `## Findings` are the agent's: a silent fallback, a magic constant, a config that overrides another,
// two paths that do the same thing, a split that leaks. The reader answers each "That's a bug" or "That's intended";
// the answers go into the review, never into the decision log (the doc's Q5: a tour's answers become a rule only when
// you say so, by way of a plan). Its `## Quick checks` may name a chapter, "(chapter 2)"; three a chapter at most.
//
// A pipeline is system.json's `pipelines`: each step a stage. A stage needs files to be traced: a step written
// { "say": "…", "components": ["narrate"] } or with "files" names them; a step that is only words is matched to the
// components it names (marked as matched, so the page says so), else it is a gap. A trace is a file in the tour's
// runs/ (`<pipeline>-<when>.json`): per stage, a sample of what went in and came out with its shape and count; for an
// agent's stage its prompt, reply and tool calls; the time and the cost. Secrets in it are masked when it is read.
// Nothing here runs a pipeline: the skill prefers a log already there, and asks first, with a cost estimate, before a
// new run (SKILL.md, "A codebase tour").
//
//   tourModel(explainerDir, { repo })   { commit, since, stops, chapters, findings, pipelines, quiz, gaps }
//   tourMap(explainerDir, model)        the frameless map the page's Finish reads (<explainer>/plan-map.json)
//   readFindings(md), readStopWords(md), readRuns(dir), pipelinesOf(sys, stops, runs)
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, basename, posix, relative, sep } from "node:path";
import { execFileSync } from "node:child_process";
import { SIGNALS, isGlue, isRisky, FOLD_AT } from "./guide/risk.mjs";
import { riskyGlobs, parseQuickChecks } from "./light.mjs";
import { privateIn, maskOf, readSources } from "./explainer.mjs";
import { repoRoot, rpDirOf } from "./env.mjs";

export const TOUR_TIERS = { 1: "Needs your eyes", 2: "Core logic", 3: "Glue" };
/** About this many stops a chapter. */
export const CHAPTER = 10;
/** A stop quotes at most this many lines; the rest is a note. */
export const STOP_LINES = 400;
/** A glue stop (folded, a line each) quotes fewer: a page of hundreds of them stays small. */
export const GLUE_LINES = 120;
/** The most stops a tour takes (a component list that names a huge folder is cut, and the page says so). */
export const MAX_STOPS = 300;
/** The kinds of finding the agent looks for; another kind is kept as it is written. */
export const FINDING_KINDS = ["silent fallback", "magic constant", "overriding config", "duplicate paths", "split leakage"];

const readJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
const read = (p) => { try { return readFileSync(p, "utf8").replace(/\r\n/g, "\n"); } catch { return null; } };
const git = (repo, ...a) => { try { return execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 }); } catch { return null; } };
const section = (md, name) => { const m = new RegExp(`^## ${name}[^\\n]*$`, "mi").exec(md); if (!m) return ""; const rest = md.slice(m.index + m[0].length), e = rest.search(/^#{1,2} /m); return (e < 0 ? rest : rest.slice(0, e)).replace(/<!--[\s\S]*?-->/g, ""); };

/** Every secret, email address and home path in a text, masked (privateIn finds one of each kind at a time). */
export function maskAll(text) {
  let s = String(text ?? "");
  for (let i = 0; i < 50; i++) { const p = privateIn(s); if (!p.length) break; for (const x of p) s = s.split(x.found).join(maskOf(x.found)); }
  return s;
}

/**
 * explain.md's `## Findings`, one a line:
 *
 *     1. **Silent fallback** `src/cache.py:40-44`: when the file is missing it returns [], so a run with no data scores 0.
 *
 * → [{ id: "f1", kind, known, path, from, to, text }] (path, from and to null when the line names no place).
 */
export function readFindings(md) {
  const out = [];
  for (const line of section(String(md || ""), "Findings").split("\n")) {
    const m = /^\s*(?:[-*]|\d+\.)\s+\*\*([^*]+)\*\*\s*(?:`([^`]+)`)?\s*[:·—-]?\s*(.*)$/.exec(line); if (!m) continue;
    const kind = m[1].trim().replace(/[.:]$/, ""), at = /^(.*?)(?::(\d+)(?:-(\d+))?)?$/.exec(m[2] || "");
    out.push({ id: `f${out.length + 1}`, kind, known: FINDING_KINDS.includes(kind.toLowerCase()), path: at?.[1] ? at[1].replace(/^\.\//, "") : null,
      from: at?.[2] ? +at[2] : null, to: at?.[3] ? +at[3] : at?.[2] ? +at[2] : null, text: m[3].trim() });
  }
  return out;
}
/** explain.md's `## Stops`: what a file does, in the agent's two lines ("- `path`: …") → { path: text }. */
export function readStopWords(md) {
  const out = {};
  for (const line of section(String(md || ""), "Stops").split("\n")) { const m = /^\s*[-*]\s+`([^`]+)`\s*[:—-]\s*(.+)$/.exec(line); if (m) out[m[1].replace(/^\.\//, "")] = m[2].trim(); }
  return out;
}
// a file's own header comment: its first two lines of prose, when it opens with one
function headerOf(lines) {
  const said = [];
  for (const l of lines.slice(0, 40)) {
    const t = l.trim();
    if (!t || /^#!/.test(t) || /^(?:"use strict"|'use strict');?$/.test(t)) { if (said.length) break; continue; }
    const c = /^(?:\/\/+|#+(?!!)|\*|\/\*\*?|"""|''')\s?(.*?)(?:\*\/|"""|''')?$/.exec(t);
    if (!c) break;
    const x = c[1].trim(); if (!x || /^[-=─━*#]{3,}/.test(x) || /^@/.test(x) || /^usage:/i.test(x)) { if (said.length) break; continue; }
    said.push(x); if (said.length === 2) break;
  }
  return said.length ? said.join(" ") : null;
}

// the files a component names, at the commit (a folder stands for the files in it)
function filesAt(repo, commit, entry) {
  const p = String(entry).replace(/^\.\//, "");
  if (p.endsWith("/")) return (git(repo, "ls-tree", "-r", "--name-only", commit, "--", p) || "").split("\n").filter(Boolean);
  const kind = (git(repo, "cat-file", "-t", `${commit}:${p}`) || "").trim();
  if (kind === "tree") return (git(repo, "ls-tree", "-r", "--name-only", commit, "--", p) || "").split("\n").filter(Boolean);
  return kind === "blob" ? [p] : [];
}

// imports among the stops: a relative JS import, or a Python module that is a stop
const JS_IMPORT = /(?:\bimport\s+(?:[^'"`;]*?\s+from\s+)?|\bimport\(\s*|\brequire\(\s*|\bexport\s+[^'"`;]*?\s+from\s+)["'`](\.{1,2}\/[^"'`]+)["'`]/g;
const PY_IMPORT = /^\s*(?:from\s+(\.*[\w.]*)\s+import\s+([\w*, ]+)|import\s+([\w.]+))/gm;
function importsOf(path, text, have) {
  const out = new Set(), dir = posix.dirname(path);
  if (/\.(?:m?js|cjs|jsx?|tsx?)$/.test(path)) for (const m of text.matchAll(JS_IMPORT)) {
    const t = posix.normalize(posix.join(dir, m[1]));
    for (const c of [t, `${t}.mjs`, `${t}.js`, `${t}.ts`, `${t}/index.mjs`, `${t}/index.js`]) if (have.has(c)) { out.add(c); break; }
  }
  if (/\.py$/.test(path)) for (const m of text.matchAll(PY_IMPORT)) {
    const mod = m[1] ?? m[3]; if (!mod) continue;
    const dots = /^\.*/.exec(mod)[0].length, name = mod.slice(dots).replace(/\./g, "/");
    const base = dots ? posix.join(dir, ...Array(dots - 1).fill("..")) : "";
    const tries = [posix.join(base, name)];
    if (m[2]) for (const n of m[2].split(",").map((x) => x.trim()).filter((x) => x && x !== "*")) tries.push(posix.join(base, name, n));
    for (const t of tries) for (const c of [`${t}.py`, `${t}/__init__.py`]) if (have.has(c.replace(/^\.\//, ""))) out.add(c.replace(/^\.\//, ""));
  }
  out.delete(path);
  return [...out];
}

/** The saved traces in a tour's runs/: [{ file, pipeline, at, from, command, stages: [{ stage, …, masked }] }]. */
export function readRuns(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const f of readdirSync(dir).filter((x) => /\.json$/.test(x)).sort()) {
    const raw = read(join(dir, f)); if (raw == null) continue;
    const masked = maskAll(raw), r = (() => { try { return JSON.parse(masked); } catch { return null; } })();
    if (!r || !Array.isArray(r.stages)) continue;
    out.push({ file: `runs/${f}`, pipeline: r.pipeline || null, at: r.at || null, from: r.from === "run" ? "run" : "log", command: r.command || null, masked: masked !== raw,
      stages: r.stages.map((s) => ({ stage: s.stage ?? null, seconds: Number.isFinite(+s.seconds) ? +s.seconds : null, cost: Number.isFinite(+s.cost) ? +s.cost : null,
        input: s.input || null, output: s.output || null, agent: s.agent ? { prompt: s.agent.prompt ?? null, reply: s.agent.reply ?? null, tools: Array.isArray(s.agent.tools) ? s.agent.tools : [] } : null, error: s.error || null })) });
  }
  return out;
}
const CODE = /\.(?:m?js|cjs|jsx?|tsx?|py|sh|bash|go|rs|rb|java|kt|scala|slurm|ipynb)$/i, COMMENT = /^\s*(?:\/\/|#|\*|\/\*|--|"""|\'\'\')/;
const flowOf = (o) => (o ? [o.shape, o.count != null ? `${o.count}` : null].filter(Boolean).join(" × ") || null : null);

/**
 * The pipelines, stage by stage: [{ id, name, stages: [{ n, say, files, components, matched, risky, why, trace, gap }],
 * edges: [{ from, to, flowed }], run }]. `stops` is the tour's stops (for the tier of each stage's files); `runs` its
 * saved traces (the newest of a pipeline's is used).
 */
export function pipelinesOf(sys, stops = [], runs = []) {
  const comps = sys?.components || [], byPath = new Map(stops.map((s) => [s.path, s]));
  const compFiles = (id) => (comps.find((c) => c.id === id)?.files || []).map((f) => f.replace(/^\.\//, ""));
  const expand = (files) => [...new Set(files.flatMap((f) => (f.endsWith("/") ? stops.filter((s) => s.path.startsWith(f)).map((s) => s.path) : [f])))];
  return (sys?.pipelines || []).map((p) => {
    const run = runs.filter((r) => r.pipeline === p.id).at(-1) || null;
    const stages = (p.steps || p.stages || []).map((st, i) => {
      const o = typeof st === "string" ? { say: st } : st || {};
      const say = o.say || o.name || o.text || `stage ${i + 1}`;
      let components = Array.isArray(o.components) ? o.components : [], matched = false;
      if (!components.length && !o.files?.length) {
        // only words: the components it names, by id or name as a whole word ("narrate voices …", "finish-project …")
        const words = say.toLowerCase();
        // (a name without its "The"; an id only when it is not a plain word, so "finish" never matches "presses Finish")
        components = comps.filter((c) => [/-/.test(c.id || "") ? c.id : null, String(c.name || "").replace(/^(?:the|an?)\s+/i, "")].filter((x) => x && x.length > 3).some((x) => new RegExp(`(?:^|[^\\w-])${x.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`).test(words))).map((c) => c.id);
        matched = components.length > 0;
      }
      const files = expand([...(o.files || []).map((f) => f.replace(/^\.\//, "")), ...components.flatMap(compFiles)]);
      const tier1 = files.map((f) => byPath.get(f)).filter((s) => s?.tier === 1);
      const trace = run?.stages.find((x) => x.stage === i + 1 || (typeof x.stage === "string" && x.stage === (o.id || say))) || null;
      const why = [...new Set(tier1.flatMap((s) => s.why.filter((w) => w.half !== "glue").map((w) => `${w.half}: ${w.says}`)))].slice(0, 4);
      if (trace?.agent) why.push("costly: an agent's turn");
      if (trace?.cost > 0 && !why.includes("costly: an agent's turn")) why.push(`costly: $${trace.cost}`);
      return { n: i + 1, say, files, components, matched, risky: why.length > 0, why, trace, gap: files.length ? null : "names no files: write it as { \"say\": …, \"components\": [ids] } in system.json" };
    });
    const edges = stages.slice(1).map((s, i) => ({ from: i + 1, to: s.n, flowed: flowOf(stages[i].trace?.output) || flowOf(s.trace?.input) }));
    return { id: p.id, name: p.name || p.id, stages, edges, run: run && { file: run.file, at: run.at, from: run.from, command: run.command, masked: run.masked,
      seconds: run.stages.reduce((a, s) => a + (s.seconds || 0), 0) || null, cost: run.stages.some((s) => s.cost != null) ? +run.stages.reduce((a, s) => a + (s.cost || 0), 0).toFixed(4) : null } };
  });
}

/**
 * The tour: its stops in tiers, in chapters, its findings, its pipelines and its quick checks.
 *   explainerDir   the tour's folder (.reelplanner/explainers/<date>-<slug>/)
 *   repo           the repo's root (found from the folder when not given)
 */
export function tourModel(explainerDir, { repo = repoRoot(explainerDir), sys = null } = {}) {
  const pinned = readSources(explainerDir) || {}, md = read(join(explainerDir, "explain.md")) || "", rp = rpDirOf(repo);
  const commit = pinned.commit || (git(repo, "rev-parse", "--short=12", "HEAD") || "").trim() || null;
  sys ??= readJson(join(rp, "system.json")) || { components: [] };
  const gaps = [], risky = riskyGlobs(rp), findings = readFindings(md), words = readStopWords(md);
  const since = commit ? Number((git(repo, "rev-list", "--count", `${commit}..HEAD`) || "").trim()) : null;

  // the files, in the order the components name them; each under the first component that names it
  const owner = new Map();
  for (const c of sys.components || []) for (const f of c.files || []) {
    const got = commit ? filesAt(repo, commit, f) : [];
    if (!got.length) gaps.push({ where: `component ${c.id}`, what: `${f} is not in the repo at ${String(commit).slice(0, 7)}` });
    for (const p of got) if (!owner.has(p)) owner.set(p, c);
  }
  let paths = [...owner.keys()];
  // too many: glue goes first (tests, docs, config), then the last named
  if (paths.length > MAX_STOPS) {
    const keep = paths.filter((p) => !isGlue(p)), cut = paths.length;
    paths = [...keep.slice(0, MAX_STOPS), ...paths.filter((p) => isGlue(p)).slice(0, Math.max(0, MAX_STOPS - keep.length))];
    paths = [...owner.keys()].filter((p) => paths.includes(p));
    gaps.push({ where: "the tour", what: `the components name ${cut} files; ${MAX_STOPS} are stops (glue left out first)` });
  }
  if (!paths.length) gaps.push({ where: ".reelplanner/system.json", what: "names no file in the repo, so the tour has no stops (map the code's components and their files into it)" });
  const have = new Set(paths);
  // how often each has changed (up to the commit), for the order of the core logic
  const churn = {};
  for (const l of (commit ? git(repo, "log", "--format=", "--name-only", "-n", "2000", commit) || "" : "").split("\n")) if (have.has(l)) churn[l] = (churn[l] || 0) + 1;
  const into = {}; for (const e of sys.edges || []) into[e.to] = (into[e.to] || 0) + 1;

  const stops = paths.map((path) => {
    const raw = commit ? git(repo, "show", `${commit}:${path}`) : null, text = raw == null ? null : maskAll(raw);
    const all = text == null ? [] : text.replace(/\n$/, "").split("\n"), c = owner.get(path);
    const why = [], push = (w) => { if (!why.some((x) => x.half === w.half && x.says === w.says)) why.push(w); };
    if (risky.length && isRisky(path, risky)) push({ half: "silent", says: "a path where a mistake is silent or costly" });
    // what the code does: its lines that are code, not comments or prose (a doc that says "retries" retries nothing)
    if (CODE.test(path)) for (const l of all) if (!COMMENT.test(l)) for (const s of SIGNALS) if (s.re.test(l)) push({ half: s.half, says: s.says });
    const fs = findings.filter((f) => f.path && (f.path === path || path.endsWith(`/${f.path}`)));
    for (const f of fs) push({ half: "silent", says: `a finding: ${f.kind.toLowerCase()} (${f.id})` });
    const glue = isGlue(path), tier = why.length ? 1 : glue ? 3 : 2;
    if (tier === 3) why.push({ half: "glue", says: /\.(?:md|txt|rst)$/i.test(path) ? "docs" : /(?:spec|test)/i.test(path) ? "tests" : "config and wiring" });
    return { id: `s-${createHash("sha1").update(path).digest("hex").slice(0, 8)}`, path, component: c?.id || null, componentName: c?.name || null, tier, why,
      what: words[path] || headerOf(all), whatFrom: words[path] ? "explain.md" : headerOf(all) ? "its header" : null,
      lines: all.slice(0, tier === 3 ? GLUE_LINES : STOP_LINES), total: all.length, binary: raw != null && /\0/.test(raw), missing: raw == null, findings: fs.map((f) => f.id),
      fold: tier === 3 || (tier === 2 && all.length > FOLD_AT), callers: [], callees: importsOf(path, text || "", have), churn: churn[path] || 0, edgesIn: into[c?.id] || 0, run: null };
  });
  for (const s of stops) if (s.binary) { s.lines = []; s.what ||= "a file that is not text"; }
  const byPath = new Map(stops.map((s) => [s.path, s]));
  for (const s of stops) for (const p of s.callees) byPath.get(p)?.callers.push(s.path);
  for (const s of stops) if (!s.what && !s.binary && !s.missing && s.tier !== 3) gaps.push({ where: s.path, what: "no header comment and no line in explain.md's Stops, so the page can't say what it does" });

  // the pipelines, and each stop's saved run (the first stage it is in that has one)
  const runs = readRuns(join(explainerDir, "runs")), pipelines = pipelinesOf(sys, stops, runs);
  for (const p of pipelines) for (const st of p.stages) {
    if (st.gap) gaps.push({ where: `${p.name}, stage ${st.n}`, what: st.gap });
    if (st.trace) for (const f of st.files) { const s = byPath.get(f); if (s && !s.run) s.run = { pipeline: p.id, stage: st.n, say: st.say, file: p.run.file }; }
  }

  // the order: tier 1 as the components name them; the core logic most depended on first; glue last
  const order = new Map((sys.components || []).map((c, i) => [c.id, i]));
  const rank = (s) => s.callers.length * 3 + s.edgesIn * 2 + Math.min(s.churn, 30) / 3;
  const t1 = stops.filter((s) => s.tier === 1), t2 = stops.filter((s) => s.tier === 2), t3 = stops.filter((s) => s.tier === 3);
  // core logic: its components in order of their best-ranked file, each component's files together, best first
  const comp2 = [...new Set(t2.map((s) => s.component))].sort((a, b) => Math.max(...t2.filter((s) => s.component === b).map(rank)) - Math.max(...t2.filter((s) => s.component === a).map(rank)) || (order.get(a) ?? 99) - (order.get(b) ?? 99));
  const core = comp2.flatMap((c) => t2.filter((s) => s.component === c).sort((a, b) => rank(b) - rank(a)));
  const chapters = [];
  const pack = (list, tier, titleOf) => {
    for (let i = 0; i < list.length; i += CHAPTER) {
      // a chapter of core logic does not break a component in two when the next one fits within a few
      const part = list.slice(i, i + CHAPTER);
      chapters.push({ id: `ch${chapters.length + 1}`, tier, title: titleOf(part, i), stops: part.map((s) => s.id) });
    }
  };
  const names = (part) => { const n = [...new Set(part.map((s) => s.componentName || s.component).filter(Boolean))]; return n.length > 2 ? `${n.slice(0, 2).join(", ")} and ${n.length - 2} more` : n.join(" and ") || "Core logic"; };
  pack(t1, 1, (part, i) => (t1.length > CHAPTER ? `${TOUR_TIERS[1]}, ${Math.floor(i / CHAPTER) + 1} of ${Math.ceil(t1.length / CHAPTER)}` : TOUR_TIERS[1]));
  // core logic: chapters cut at a component's edge where one is near the tenth stop
  for (let i = 0; i < core.length;) {
    let end = Math.min(i + CHAPTER, core.length);
    if (end < core.length && core[end].component === core[end - 1].component) { let j = end; while (j > i + 6 && core[j - 1].component === core[j].component) j--; if (j > i + 6) end = j; }
    const part = core.slice(i, end); chapters.push({ id: `ch${chapters.length + 1}`, tier: 2, title: names(part), stops: part.map((s) => s.id) }); i = end;
  }
  if (t3.length) chapters.push({ id: `ch${chapters.length + 1}`, tier: 3, title: TOUR_TIERS[3], stops: t3.map((s) => s.id) });
  const ordered = chapters.flatMap((c) => c.stops.map((id) => stops.find((s) => s.id === id)));

  // quick checks: three a chapter at most, each on the chapter it names (else the first)
  const all = parseQuickChecks(md, { max: 3 * Math.max(1, chapters.length) }), per = {}, quiz = [];
  for (const k of all) { const ch = chapters.some((c) => c.id === k.chapter) ? k.chapter : chapters[0]?.id || "ch1"; if ((per[ch] = (per[ch] || 0) + 1) > 3) { gaps.push({ where: `quick check ${k.n}`, what: `${ch} has three already` }); continue; } quiz.push({ ...k, chapter: ch }); }
  for (const s of all.skipped || []) gaps.push({ where: "explain.md's Quick checks", what: s });
  for (const f of findings) if (f.path && !byPath.has(f.path) && !stops.some((s) => s.path.endsWith(`/${f.path}`))) gaps.push({ where: `finding ${f.id}`, what: `${f.path} is not one of the tour's stops` });

  return { commit, since: Number.isFinite(since) ? since : null, created: pinned.created || null, stops: ordered, chapters, findings, pipelines, quiz, gaps,
    counts: { stops: stops.length, tiers: { 1: t1.length, 2: t2.length, 3: t3.length }, runs: runs.length } };
}

/**
 * The map the page's Finish reads, beside explain.md (<explainer>/plan-map.json): no frames; `review: "explainer"`, so
 * Finish offers Done, Explain more and Plan this; the quick checks as quizzes and the findings, for `reel record`.
 */
export function tourMap(explainerDir, model) {
  const pinned = readSources(explainerDir) || {}, top = repoRoot(explainerDir), rel = relative(top, explainerDir).split(sep).join("/");
  const sig = createHash("sha1").update(read(join(explainerDir, "explain.md")) || "").update("\0").update(String(model.commit)).digest("hex").slice(0, 12);
  return { project: `${basename(explainerDir)}--explainer`, title: pinned.title || basename(explainerDir), planDir: rel && !rel.startsWith("..") ? rel : null, kind: "explainer", frameless: true, review: "explainer", tour: true, sig,
    commit: model.commit, since: model.since, totalSeconds: 0, watchedSeconds: 0, chapters: [], levels: null, frames: [], decisions: [], autonomy: [], details: [],
    quizzes: model.quiz.map((k) => ({ id: k.id, frameIndex: null, planStep: null, chapter: k.chapter, question: k.question, options: k.options.map(({ id, label, text }) => ({ id, label, ...(text ? { why: text } : {}) })), answer: k.answer, explain: k.explain, at: null })),
    findings: model.findings.map(({ id, kind, path, from, text }) => ({ id, kind, where: path ? `${path}${from ? `:${from}` : ""}` : null, text })),
    stops: model.stops.length };
}
export const isTour = (explainerDir) => !!readSources(explainerDir)?.tour;
