#!/usr/bin/env node
// A codebase tour (light mode, step 4), against a scratch repo (tour-fixture.mjs):
//   explain --tour  — refused with no system map; else a folder with sources.json (tour: true), runs/ and an
//                     explain.md to fill; no video
//   the stops       — the files the components name, at the pinned commit; tier 1 for what the code does (a model
//                     call, a metric), not what a comment or a doc says, and for a finding's file; the core logic
//                     most depended on first; tests and docs glue, last; a file not there, one that says nothing of
//                     itself, a finding on no stop: each a gap; a key in a file masked
//   the chapters    — tier by tier, about ten a chapter; quick checks on the chapter they name
//   the pipelines   — a step with components, one whose words name one (matched), one with neither (a gap); the
//                     saved run's samples on each stage and its shape × count on each arrow; its secret masked
//   the map         — frameless, review "explainer", tour: the quick checks with their chapters and the findings
//   the page        — guideTarget calls it an explainer with no video; plan-map and the guide build it; the review
//                     page packs it (pageTours, bundlePage)
//   the record      — the findings judged and the stops read go in the review's .md, never the ledger
import { readFileSync, existsSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeTourRepo, TOKEN } from "./tour-fixture.mjs";
import { tourModel, tourMap, readFindings, readRuns, maskAll, isTour, CHAPTER } from "../lib/tour.mjs";
import { guideTarget } from "../lib/guide/model.mjs";
import { pageTours, bundlePage } from "../lib/page-bundle.mjs";
import { explainerReviewMd, findingsOf, planQuotes } from "../lib/explainer.mjs";

let failed = 0;
const ok = (name, cond, detail = "") => { console.log(`${cond ? "✓" : "✗"} ${name}${!cond && detail ? `\n  ${String(detail).slice(0, 2500)}` : ""}`); if (!cond) failed++; };
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const f = makeTourRepo();
try {
  // ── explain --tour ──
  ok("explain --tour: refused with no system map, and says why", f.before.code !== 0 && /system\.json's components/.test(f.before.out), f.before.out);
  const src = json(join(f.dir, "sources.json"));
  ok("explain --tour: a folder with sources.json (tour: true), runs/ and explain.md, and no video", f.made.code === 0 && src.tour === true && /^[0-9a-f]{12}$/.test(src.commit)
    && existsSync(join(f.dir, "runs")) && existsSync(join(f.dir, "explain.md")) && !existsSync(join(f.dir, "video")) && isTour(f.dir), f.made.out);
  ok("explain --tour: its source is the system map", src.sources.length === 1 && /system\.json/.test(src.sources[0].id || src.sources[0].path || JSON.stringify(src.sources[0])), JSON.stringify(src.sources));

  const m = tourModel(f.dir, { repo: f.repo });
  const at = (p) => m.stops.find((s) => s.path === p);
  // ── the stops ──
  ok("since: the commits after the pinned one", m.commit === src.commit && m.since === 1, `${m.commit} ${m.since}`);
  ok("stops: the files the components name (a folder its files), not the one that is not there", m.counts.stops === 8 && !at("src/gone.py") && at("tests/test_score.py") && at("docs/eval.md"), m.stops.map((s) => s.path).join(" "));
  ok("tier 1: a model call is costly", at("src/agent.py").tier === 1 && at("src/agent.py").why.some((w) => w.half === "costly" && /model/.test(w.says)));
  ok("tier 1: a metric is silent", at("src/score.py").tier === 1 && at("src/score.py").why.some((w) => w.half === "silent" && /measured/.test(w.says)));
  ok("tier 1: a finding's file, named by the finding", at("src/cache.py").tier === 1 && at("src/cache.py").findings.join() === "f1" && at("src/cache.py").why.some((w) => /silent fallback \(f1\)/.test(w.says)));
  ok("tier 2: \"retry\" in a comment retries nothing", at("src/notes.py").tier === 2, JSON.stringify(at("src/notes.py").why));
  ok("tier 3: a doc that names a model call is glue, not costly", at("docs/eval.md").tier === 3 && at("tests/test_score.py").tier === 3 && at("tests/test_score.py").fold === true);
  ok("order: needs your eyes, then core logic, then glue", m.stops.map((s) => s.tier).every((t, i, a) => !i || a[i - 1] <= t), m.stops.map((s) => `${s.tier}:${s.path}`).join(" "));
  ok("core logic: the most imported first", m.stops.filter((s) => s.tier === 2)[0].path === "src/util.py" && at("src/util.py").callers.sort().join() === "src/agent.py,src/score.py");
  ok("imports: a Python import among the stops, both ways", at("src/agent.py").callees.join() === "src/util.py" && at("tests/test_score.py").callees.join() === "src/score.py" && at("src/score.py").callers.includes("tests/test_score.py"));
  ok("what it does: explain.md's Stops wins, else the header", at("src/util.py").whatFrom === "explain.md" && /share/.test(at("src/util.py").what) && at("src/cache.py").whatFrom === "its header" && /cached answers/.test(at("src/cache.py").what));
  ok("masking: a key in a file is masked on its stop", !at("src/agent.py").lines.join("\n").includes(TOKEN) && /ghp_…REDACTED/.test(at("src/agent.py").lines.join("\n")));
  const gapAt = (re) => m.gaps.some((g) => re.test(`${g.where}: ${g.what}`));
  ok("gaps: the file not there, the file that says nothing of itself, the finding on no stop", gapAt(/src\/gone\.py is not in the repo/) && gapAt(/^src\/format\.py: no header/) && gapAt(/finding f3: src\/nowhere\.py/), JSON.stringify(m.gaps));

  // ── the chapters and the quick checks ──
  ok("chapters: one a tier here, in tier order", m.chapters.map((c) => `${c.id}:${c.tier}:${c.stops.length}`).join() === "ch1:1:3,ch2:2:3,ch3:3:2" && m.chapters[0].title === "Needs your eyes" && m.chapters[2].title === "Glue", JSON.stringify(m.chapters));
  ok(`chapters: about ${CHAPTER} stops at most`, m.chapters.every((c) => c.stops.length <= CHAPTER));
  ok("quick checks: each on the chapter it names", m.quiz.map((k) => `${k.id}:${k.chapter}:${k.answer}`).join() === "k1:ch1:a,k2:ch2:b", JSON.stringify(m.quiz));

  // ── the pipelines ──
  const p = m.pipelines[0], [s1, s2, s3] = p.stages;
  ok("pipeline: a step with components traces their files", s1.files.join() === "src/agent.py" && !s1.matched && s1.risky && s1.why.includes("costly: an agent's turn"), JSON.stringify(s1));
  ok("pipeline: a step that is only words is matched to the component it names, and says so", s2.matched && s2.components.join() === "scoring" && s2.files.length === 3 && s2.risky, JSON.stringify(s2));
  ok("pipeline: a step with neither is a gap", s3.files.length === 0 && /names no files/.test(s3.gap) && gapAt(/The eval, stage 3/));
  ok("pipeline: each arrow says what flowed, from the saved run", p.edges.map((e) => e.flowed).join() === "answer × 50,score × 1", JSON.stringify(p.edges));
  ok("pipeline: the run's time and cost, read from a log", p.run.from === "log" && p.run.seconds === 13 && p.run.cost === 0.42 && p.run.masked === true, JSON.stringify(p.run));
  ok("saved run: a stop in a traced stage points at it", at("src/agent.py").run?.stage === 1 && at("src/cache.py").run?.stage === 2 && !at("src/notes.py").run);
  ok("saved run: its secret is masked when read", !JSON.stringify(readRuns(join(f.dir, "runs"))).includes(TOKEN) && /ghp_…REDACTED/.test(s1.trace.agent.prompt) && s1.trace.agent.tools[0].name === "calc");
  ok("maskAll: every one, not only the first", !maskAll(`${TOKEN} and ${TOKEN.replace("ghp_a", "ghp_z")} and a@b.example`).includes("ghp_a1") && !/a@b\.example/.test(maskAll("mail a@b.example and c@d.example")));
  ok("readFindings: a kind of its own is kept, and said so", readFindings("## Findings\n\n- **Odd thing** `x.py`: y\n")[0]?.known === false && readFindings("## Findings\n\n1. **Silent fallback**: no place\n")[0]?.path === null);

  // ── the map ──
  const map = tourMap(f.dir, m);
  ok("map: frameless, an explainer's ends, a tour", map.frameless && map.review === "explainer" && map.kind === "explainer" && map.tour === true && map.frames.length === 0 && map.decisions.length === 0 && map.stops === 8);
  ok("map: named for the tour, with its folder", map.project === `${f.name}--explainer` && map.planDir === `.reelplanner/explainers/${f.name}`, `${map.project} ${map.planDir}`);
  ok("map: the quick checks with their chapters, the findings with their places", map.quizzes.map((k) => `${k.id}:${k.chapter}`).join() === "k1:ch1,k2:ch2" && map.findings.map((x) => `${x.id}:${x.where}`).join() === "f1:src/cache.py:3,f2:src/score.py:4,f3:src/nowhere.py", JSON.stringify(map.findings));

  // ── the page ──
  const t = guideTarget(f.dir);
  ok("guideTarget: an explainer with no video, frameless", t.kind === "explainer" && t.videoDir == null && t.frameless === true && t.own === "explainer" && t.slug === `${f.name}--explainer`, JSON.stringify(t));
  const pm = f.run("plan-map.mjs", f.dir);
  ok("plan-map: writes the tour's map beside explain.md", pm.code === 0 && json(join(f.dir, "plan-map.json")).tour === true, pm.out);
  ok("pageTours: the tour is listed for the review page", pageTours(f.rp).length === 1 && pageTours(f.rp)[0] === f.dir);
  const out = join(f.tmp, "bundle", f.name);
  const why = bundlePage(f.dir, out);
  const html = why ? "" : readFileSync(join(out, "guide", "index.html"), "utf8");
  ok("bundlePage: the guide and its map", !why && json(join(out, "plan-map.json")).tour === true && /"tour":\{/.test(html), why || html.slice(0, 300));
  ok("the guide: the stops, the findings, the pipeline and the tiers are in it; the key is not", /"path":"src\/agent\.py"/.test(html) && /"kind":"Silent fallback"/.test(html) && /"flowed":"answer × 50"/.test(html) && /"Needs your eyes"/.test(html) && !html.includes(TOKEN));

  // ── the record ──
  const review = { version: 1, kind: "explainer", end: "plan", verdict: "plan", reviewKind: "explainer", exportedAt: "2026-12-06T12:00:00Z", annotations: [], questions: [], quizzes: [{ id: "k1", answer: "b", correct: false }],
    findings: [{ id: "f1", verdict: "bug", note: "fail loudly" }, { id: "f2", verdict: "intended" }, { id: "f3", verdict: "maybe" }], read: ["s-1", "s-2"] };
  ok("findingsOf: the judged ones only", findingsOf(review).map((x) => `${x.id}:${x.verdict}`).join() === "f1:bug,f2:intended");
  const md = explainerReviewMd({ id: "explainer-1", review, name: f.name });
  ok("review .md: the findings judged, the stops read, and nothing in the decision log", /## Findings you judged/.test(md) && /\*\*f1\*\* That's a bug: .fail loudly./.test(md) && /\*\*f2\*\* That's intended/.test(md) && !/\bf3\b/.test(md)
    && /Stops read: 2\./.test(md) && /Nothing goes into the decision log/.test(md) && /not in the decision log: Plan this/.test(md), md);
  ok("Plan this: a finding called a bug is quoted in the plan's problem", /f1/.test(planQuotes({ name: f.name, review })) && /fail loudly/.test(planQuotes({ name: f.name, review })), planQuotes({ name: f.name, review }));
  writeFileSync(join(f.tmp, "tour-review.json"), JSON.stringify({ project: map.project, planDir: map.planDir, title: map.title, verdict: "plan", kind: "explainer", submittedAt: review.exportedAt, review }, null, 2));
  const rec = f.run("reel.mjs", "record", f.dir, join(f.tmp, "tour-review.json"));
  const filed = existsSync(join(f.dir, "reviews")) ? readdirSync(join(f.dir, "reviews")).filter((x) => x.endsWith(".md")) : [];
  const filedMd = filed.length ? readFileSync(join(f.dir, "reviews", filed[0]), "utf8") : "";
  ok("reel record: filed with the tour, the findings in it, the ledger untouched", rec.code === 0 && /## Findings you judged/.test(filedMd) && json(join(f.rp, "decisions.json")).decisions.length === 0, rec.out + filedMd.slice(0, 400));
} catch (e) { failed++; console.log("✗", e?.stack || e); }
finally { rmSync(f.tmp, { recursive: true, force: true }); }
console.log(failed ? `\n${failed} failed` : "\nall tour checks passed");
process.exit(failed ? 1 : 0);
