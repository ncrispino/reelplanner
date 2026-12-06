// Light review mode (light-mode step 1): a plan reviewed on its guide page, with no video.
//
// The mode is `page` or `video`. A plan says which at the top of its plan.md (`**Review:** page`), and that wins;
// else the repo's `.reelplanner/config.json` says it (`"review": {"mode": "page"}`); else it is `video`, as before.
// In page mode the guide is the review (D-264's guide becomes the page): the plan side answers the open questions
// on the page, the built side judges the calls and asks walkthrough.md's quick checks, and a Finish bar sends the
// review to the same inbox a video's review goes to.
//
// What the page's review is judged against is a plan map with no frames, written beside plan.md
// (<plan-dir>/plan-map.json, `framelessMap`). It carries what a video's map carries for `reel record`: the open
// questions as decisions (q<n>, the plan's own numbers), the quick checks (k<n>), the calls the page asks about
// (the pausing ones each on their own, the rest on one list), and the plan's text. It sits beside plan.md, not in
// video/, so guideTarget never takes a page-mode plan for one with a video. `mapOf` finds a plan's map: a video's
// when it has one, else this one.
//
//   reviewMode(planDir)              "page" | "video"
//   riskyGlobs(rp)                   config's review.risky, else DEFAULT_RISKY: paths where a mistake is silent or costly
//   parseQuickChecks(md)             walkthrough.md's `## Quick checks`, as a map's quizzes
//   framelessMap(planDir, opts)      the map, as plan-map.mjs writes it for a plan with no storyboard
//   mapOf(planDir, kind)             the map a review of this plan is judged against, or null
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { parseQuestions, answeredIn, readPlanMd } from "./plan-md.mjs";
import { parseCalls, PAUSING } from "./autonomy.mjs";
import { repoRoot } from "./env.mjs";

const readJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
const read = (p) => { try { return readFileSync(p, "utf8").replace(/\r\n/g, "\n"); } catch { return null; } };
/** The plan's `.reelplanner/` folder: plans live in <rp>/plans/<plan>. */
const rpOf = (planDir) => dirname(dirname(resolve(planDir)));
const configOf = (rp) => readJson(join(rp, "config.json")) || {};

export const MODES = ["page", "video"];
/** A plan's review mode: its plan.md's `**Review:** page|video` line, else the repo's config, else "video". */
export function reviewMode(planDir, { config } = {}) {
  const md = read(join(planDir, "plan.md")) || "";
  // only the plan's head counts: the line before its first step, so a step that quotes the line changes nothing
  const head = md.split(/^### Step /m)[0];
  const own = (/^\*\*Review:\*\*\s*(page|video)\b/im.exec(head) || [])[1];
  if (own) return own.toLowerCase();
  const c = (config ?? configOf(rpOf(planDir)))?.review?.mode;
  return MODES.includes(c) ? c : "video";
}

/** Where a mistake is silent (prompts, agent environments, data, evaluation, metrics) or costly (job launches). The
 *  paths are examples: risk.mjs also reads what the code does, so a model call or a delete outside these is caught too. */
export const DEFAULT_RISKY = ["**/prompts/**", "**/*prompt*", "**/env*/**", "**/data/**", "**/eval*/**", "**/*metric*", "**/launch*", "**/*.slurm"];
export function riskyGlobs(rp, { config } = {}) {
  const r = (config ?? configOf(rp))?.review?.risky;
  return Array.isArray(r) && r.length ? r.map(String) : DEFAULT_RISKY;
}

/**
 * walkthrough.md's `## Quick checks`: at most three questions the agent writes after the build, on what the change does.
 *
 *     1. **What happens when the cache is empty?** (category cache)
 *        - **A · It is rebuilt.** On the next read.
 *        - **B · It errors.** Until someone runs warm.
 *        Answer: A. The read path calls rebuild() when it finds no file.
 *
 * → [{ id: "k1", n, question, category, options: [{ id: "a", label, text }], answer: "a", explain }]. A check with fewer
 * than two options or no answer naming one of them is left out, with its reason in `skipped`.
 */
export function parseQuickChecks(md, { max = 3 } = {}) {
  const text = String(md || "").replace(/\r\n/g, "\n"), m = /^## Quick checks[^\n]*$/m.exec(text);
  const out = [], skipped = [];
  if (!m) return Object.assign(out, { skipped });
  const rest = text.slice(m.index + m[0].length), end = rest.search(/^#{1,2} /m), sec = end < 0 ? rest : rest.slice(0, end);
  for (const chunk of sec.split(/^(?=\d+\.\s+\*\*)/m)) {
    const h = /^(\d+)\.\s+\*\*([^*]+)\*\*([^\n]*)\n?([\s\S]*)$/.exec(chunk.trim()); if (!h) continue;
    const options = []; let answer = null, explain = "";
    for (const line of h[4].split("\n")) {
      const o = /^\s*- \*\*([A-Z])\s*[·.:-]\s*([^*]+?)\.?\*\*\s*(.*)$/.exec(line);
      if (o) { options.push({ id: o[1].toLowerCase(), label: o[2].trim(), text: o[3].trim() }); continue; }
      const a = /^\s*Answer:\s*([A-Z])\b[.:)]?\s*(.*)$/i.exec(line);
      if (a) { answer = a[1].toLowerCase(); explain = a[2].trim(); continue; }
      if (answer && line.trim()) explain = `${explain} ${line.trim()}`.trim();
    }
    const n = +h[1], category = (/\(category\s+`?([a-z0-9][a-z0-9-]*)`?\)/i.exec(h[3]) || [])[1] || null;
    // a tour's checks name their chapter instead: "(chapter 2)" (lib/tour.mjs keeps three a chapter)
    const chapter = (/\(chapter\s+`?(?:ch)?(\d+)`?\)/i.exec(h[3]) || [])[1];
    if (options.length < 2) { skipped.push(`check ${n}: fewer than two options`); continue; }
    if (!answer || !options.some((o) => o.id === answer)) { skipped.push(`check ${n}: no "Answer: <letter>" naming one of its options`); continue; }
    out.push({ id: `k${out.length + 1}`, n, question: h[2].trim(), category, ...(chapter ? { chapter: `ch${chapter}` } : {}), options: options.slice(0, 4), answer, explain });
  }
  // three at most: the page asks a few, the build's quick checks are not an exam
  if (out.length > max) { skipped.push(`${out.length - max} check(s) past the ${max === 3 ? "third" : `${max}th`}`); out.length = max; }
  return Object.assign(out, { skipped });
}

/** A call pauses the page (it gets its own card, with Accept and Flag) when it would pause a video: a deviation, or
 *  one tagged visible or hard-to-undo. A smaller call (m<n) is not asked; the rest are one list, each with its Flag. */
const pausesOnPage = (c) => c.kind === "deviation" || c.tags.some((t) => PAUSING.includes(t));

/**
 * The plan map for a review on the page (no frames). `review` is "walkthrough" once walkthrough.md exists, else "plan".
 * `project` is the plan folder's name, as a plan video's map would have it under the review server (a review row's
 * project, and the id it is filed under). `sig` changes when plan.md or walkthrough.md does: the review page's
 * "changed since your review" reads it where a video's map has its frames.
 */
export function framelessMap(planDir, { ledger } = {}) {
  const pd = resolve(planDir), planPath = join(pd, "plan.md"), wtPath = join(pd, "walkthrough.md");
  const planMd = read(planPath); if (planMd == null) throw new Error(`no plan.md in ${planDir}`);
  const wt = read(wtPath), planName = basename(pd), rp = rpOf(pd);
  ledger ??= (() => { const L = readJson(join(rp, "decisions.json")); return Array.isArray(L) ? L : L?.decisions || []; })();
  const plan = readPlanMd(planPath);
  // the open questions: the ones neither plan.md nor the ledger answers. Ids are the plan's own numbers (q2 stays q2
  // when q1 is decided), as a plan video's are, so `reel record` files the answer under the question it was.
  const decisions = parseQuestions(planMd).filter((q) => !answeredIn(q, ledger, planName)).map((q) => {
    const rec = (/\b(?:recommend|Recommendation\s*:)\s*\**\s*([A-Z])\b/i.exec(q.recommend || "") || [])[1]?.toLowerCase() || null;
    return { id: `q${q.n}`, kind: "one", frameIndex: null, compositionId: null, planStep: Array.isArray(q.steps) && q.steps.length ? q.steps[0] : null, question: q.title,
      ...(q.setup ? { questionMore: q.setup } : {}), at: null, resumeAt: null,
      options: q.options.map((o) => ({ id: o.letter.toLowerCase(), label: o.label, why: o.text, recommended: o.letter.toLowerCase() === rec, branch: null })), summary: null };
  });
  const calls = wt ? parseCalls(wt).filter((c) => c.kind !== "small") : [];
  const row = (c) => ({ id: c.key, frameIndex: null, planStep: c.step, chose: c.chose, insteadOf: c.insteadOf || null, why: c.why || null, check: c.check || null, tags: c.tags, at: null });
  const autonomy = calls.filter(pausesOnPage).map(row), listed = calls.filter((c) => !pausesOnPage(c));
  const quizzes = wt ? parseQuickChecks(wt).map((k) => ({ id: k.id, frameIndex: null, planStep: null, category: k.category, question: k.question,
    options: k.options.map(({ id, label, text }) => ({ id, label, ...(text ? { why: text } : {}) })), answer: k.answer, explain: k.explain, at: null })) : [];
  const sig = createHash("sha1").update(planMd).update("\0").update(wt || "").digest("hex").slice(0, 12);
  const top = repoRoot(pd), rel = relative(top, pd).split(sep).join("/");
  return { project: planName, title: plan.title || planName, planDir: rel && !rel.startsWith("..") ? rel : null, frameless: true, review: wt ? "walkthrough" : "plan", sig,
    totalSeconds: 0, watchedSeconds: 0, chapters: [], levels: null, frames: [], decisions, quizzes, autonomy,
    ...(listed.length ? { autonomyGroups: [{ id: "list-page", list: true, frameIndex: null, planStep: null, ids: listed.map((c) => c.key), calls: listed.map(row), at: null }] } : {}),
    details: [], plan };
}

/** The plan map a review of this plan is judged against: the video's for its kind (a walkthrough's own, else the plan
 *  video's), else the page's frameless one beside plan.md. */
export function mapOf(planDir, kind = "plan") {
  for (const f of kind === "walkthrough" ? ["walkthrough-video", "video"] : ["video"]) { const m = readJson(join(planDir, f, "plan-map.json")); if (m) return m; }
  return readJson(join(planDir, "plan-map.json"));
}
/** The path of that map, or null. */
export function mapPathOf(planDir, kind = "plan") {
  for (const f of kind === "walkthrough" ? ["walkthrough-video", "video"] : ["video"]) { const p = join(planDir, f, "plan-map.json"); if (existsSync(p)) return p; }
  const p = join(planDir, "plan-map.json"); return existsSync(p) ? p : null;
}
