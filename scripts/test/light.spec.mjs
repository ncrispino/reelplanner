#!/usr/bin/env node
// Light mode (a plan reviewed on its page, no video), against a scratch repo:
//   the mode        — plan.md's `**Review:** page|video` line wins over config.json's review.mode, which wins over
//                     "video"; `reel init --review page` writes it, and changes only it on a set-up repo
//   the map         — plan-map on a plan folder with no storyboard writes <plan-dir>/plan-map.json with no frames: the
//                     open questions as q<n> (the recommended option marked), walkthrough.md's quick checks as k<n>,
//                     the calls that pause on their own, the rest on one list; guideTarget still calls the plan
//                     plan-only (no video/)
//   quick checks    — walkthrough.md's `## Quick checks`: two to four options, the answer a letter, three at most
//   the stage       — "plan to review" with no video, "built to review" once walkthrough.md is written
//   reel record     — a page review of the plan answers its questions into the ledger, filed as a plan review by its
//                     own reviewKind (its src looks like a plan video's either way); a page review of what was built
//                     records its calls (the listed ones listed, not judged) and a quick check disagreed with as a fix
//   the Built side  — tiers: a prompt or a model call is tier 1 with its half named, the planned logic tier 2 (folded
//                     past 40 lines), tests and docs tier 3, and a file no category or Interface names "Not in the plan"
//   the review page — a page-mode plan with no video is packed as its guide and its frameless map (lib/page-bundle.mjs)
//   reel status     — in page mode the system video is not called behind
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ROOT } from "../lib/env.mjs";
import { reviewMode, parseQuickChecks, framelessMap, mapOf, DEFAULT_RISKY } from "../lib/light.mjs";
import { reviewKind, planStage } from "../lib/reviews.mjs";
import { guideTarget, buildModel } from "../lib/guide/model.mjs";
import { tierCategories, isRisky } from "../lib/guide/risk.mjs";
import { pagePlans, bundlePage } from "../lib/page-bundle.mjs";

const tmp = mkdtempSync(join(tmpdir(), "reel-light-"));
const home = join(tmp, "home"); mkdirSync(home, { recursive: true });
const repo = join(tmp, "repo"), rp = join(repo, ".reelplanner"), pd = join(rp, "plans", "2026-12-06-rename-flag");
const env = { ...process.env, HOME: home, REELPLANNER_HOME: join(home, ".reelplanner") };
const git = (...a) => execFileSync("git", a, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const run = (script, ...a) => { try { return { code: 0, out: execFileSync("node", [join(ROOT, "scripts", script), ...a], { encoding: "utf8", cwd: repo, env, stdio: ["ignore", "pipe", "pipe"] }) }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
const reel = (...a) => run("reel.mjs", ...a);
const write = (p, text) => { mkdirSync(join(p, ".."), { recursive: true }); writeFileSync(p, text); };
const commit = (msg) => { git("add", "-A"); git("commit", "-q", "-m", msg); return git("rev-parse", "--short", "HEAD").trim(); };
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
let failed = 0;
const ok = (name, cond, detail = "") => { console.log(`${cond ? "✓" : "✗"} ${name}${!cond && detail ? `\n  ${String(detail).slice(0, 2500)}` : ""}`); if (!cond) failed++; };

const PLAN = (review = "") => `# Rename the flag: --out becomes --to
${review ? `\n**Review:** ${review}\n` : ""}
## The problem

The flag says where, not what.

## Steps

### Step 1 — Rename the flag

The command's \`--out\` becomes \`--to\`; \`--out\` still works, with a warning.

#### Cases

| Case | Example | What happens |
|---|---|---|
| The new flag | \`build --to a.html\` | writes a.html |

#### Interface

\`\`\`
src/build.mjs   # the flag
\`\`\`

### Step 2 — Ask the model for the help text

The help text is written by a model call.

#### Cases

| Case | Example | What happens |
|---|---|---|
| The help | \`build --help\` | shows --to |

#### Interface

\`\`\`
src/help.mjs    # the help text
\`\`\`

## Components touched

- **The CLI** — the flag (steps 1, 2)

## Open questions for the reviewer

1. **Keep --out working?** (step 1)
Say a script of yours runs \`build --out a.html\`.
- **A · Keep it, with a warning.** Your script still runs, and prints one warning line.
- **B · Drop it.** It stops.
I recommend A: nothing breaks.

## Decisions in force

None yet: this is the first plan.
`;

const WALK = (c1, c2, c3) => `# Rename the flag: what was built

**Started from:** \`${c1}\`
**Commits:** ${c2} ${c3}

### Step 1 — Rename the flag ✅

\`--to\` works; \`--out\` warns.

### Step 2 — Ask the model for the help text ✅

The help comes from the model.

## Categories of change

- **The flag** {flag} (\`src/build.mjs\`) (step 1): the new name.
- **The help** {help} (\`src/help.mjs\`, \`src/prompts/\`) (step 2): asked of the model.
- **Tests** {tests} (\`test/\`): the flag's.

## Autonomy

| Id | Step | Chose | Instead of | Why | Where to check |
|---|---|---|---|---|---|
| A1 | 1 | The warning goes to stderr [hard-to-undo] | stdout | scripts read stdout | \`src/build.mjs\` |
| A2 | 2 | One model call per help [close] | a cached help | simpler | \`src/help.mjs\` |
| m1 | 1 | A const for the flag name | a string | tidier | \`src/build.mjs\` |

## Quick checks

1. **What does \`build --out a.html\` do now?** (category flag)
   - **A · It writes a.html and warns.** On stderr.
   - **B · It stops.** With an error.
   Answer: A. --out still works, with one warning.
2. **Where does the help text come from?** (category help)
   - **A · A file.** Committed.
   - **B · A model call.** Each time.
   Answer: B. Step 2 asks the model.
3. **A check with one option** (category help)
   - **A · Only.** One.
   Answer: A. Not asked.

## Code check

**✓ 2 of 2 steps** — \`src/build.mjs\` matches step 1.
`;

try {
  mkdirSync(repo, { recursive: true });
  git("init", "-q"); git("config", "user.email", "t@example.com"); git("config", "user.name", "t");
  write(join(rp, "decisions.json"), JSON.stringify({ decisions: [] }, null, 2) + "\n");
  write(join(rp, "system.json"), JSON.stringify({ components: [{ id: "cli", name: "The CLI" }] }, null, 2) + "\n");
  write(join(rp, "decisions.md"), "# Decisions\n");
  write(join(pd, "plan.md"), PLAN());
  write(join(repo, "src", "build.mjs"), "export const build = (out) => out;\n");
  const c1 = commit("start");

  // ── the mode ──
  ok("mode: video with no config and no line", reviewMode(pd) === "video");
  write(join(rp, "config.json"), JSON.stringify({ review: { mode: "page" } }) + "\n");
  ok("mode: config.json's review.mode", reviewMode(pd) === "page");
  write(join(pd, "plan.md"), PLAN("video"));
  ok("mode: plan.md's own line wins over config", reviewMode(pd) === "video");
  write(join(pd, "plan.md"), PLAN().replace("### Step 1 — Rename the flag\n", "### Step 1 — Rename the flag\n\n**Review:** video\n"));
  ok("mode: a line inside a step is not the plan's", reviewMode(pd) === "page");
  write(join(pd, "plan.md"), PLAN());

  // ── before the build: the plan side ──
  const m0 = framelessMap(pd);
  ok("map: the open question as q1, A recommended, with its step", m0.frameless && m0.review === "plan" && m0.frames.length === 0 && m0.decisions.length === 1
    && m0.decisions[0].id === "q1" && m0.decisions[0].planStep === 1 && m0.decisions[0].options.map((o) => `${o.id}${o.recommended ? "*" : ""}`).join(",") === "a*,b", JSON.stringify(m0.decisions));
  ok("map: named for its plan, with its folder", m0.project === "2026-12-06-rename-flag" && m0.planDir === ".reelplanner/plans/2026-12-06-rename-flag" && /^[0-9a-f]{12}$/.test(m0.sig));
  const pm = run("plan-map.mjs", pd);
  ok("plan-map: a plan folder with no storyboard gets a map beside plan.md", pm.code === 0 && existsSync(join(pd, "plan-map.json")) && /1 open question/.test(pm.out), pm.out);
  ok("guideTarget: still plan-only (the map is not a video's)", guideTarget(pd).kind === "plan-only" && guideTarget(pd).own === "plan");
  ok("mapOf: the page's map when there is no video", mapOf(pd, "plan")?.frameless === true && mapOf(pd, "walkthrough")?.frameless === true);
  ok("stage: plan to review, with no video", planStage(pd).label === "plan to review" && planStage(pd).stage === "plan video to review", JSON.stringify(planStage(pd)));

  // a page review of the plan: its src looks like a plan video's whatever it judged, so it says which
  const planReview = { project: m0.project, planDir: m0.planDir, title: m0.title, verdict: "approve", submittedAt: "2026-12-06T10:00:00Z",
    review: { version: 1, src: "2026-12-06-rename-flag/index.html", project: m0.project, exportedAt: "2026-12-06T10:00:00Z", reviewKind: "plan", verdict: "approve",
      decisions: [{ id: "q1", option: "a", label: "Keep it, with a warning", recommended: true, planStep: 1, question: "Keep --out working?", via: "guide" }],
      quizzes: [], autonomy: [], questions: [], annotations: [] } };
  ok("reviewKind: an explicit reviewKind wins over src", reviewKind(planReview.review, planReview) === "plan" && reviewKind({ ...planReview.review, reviewKind: "walkthrough" }) === "walkthrough");
  write(join(tmp, "plan-review.json"), JSON.stringify(planReview, null, 2));
  rmSync(join(pd, "plan-map.json"));   // (record makes the map itself when none is on disk: it is never committed)
  const r1 = reel("record", pd, join(tmp, "plan-review.json"));
  const L1 = json(join(rp, "decisions.json")).decisions;
  ok("record: the page's answer joins the ledger", r1.code === 0 && L1.length === 1 && L1[0].questionId === "q1" && L1[0].chosenId === "a" && L1[0].question === "Keep --out working?"
    && L1[0].options.length === 2 && /plan review/.test(r1.out), r1.out + JSON.stringify(L1));
  ok("map: an answered question is no longer asked", framelessMap(pd).decisions.length === 0);

  // ── the build ──
  write(join(repo, "src", "build.mjs"), "const FLAG = '--to';\nexport const build = (to) => { if (process.argv.includes('--out')) console.error('--out is --to now'); return to; };\n");
  const c2 = commit("Rename the flag: --to");
  write(join(repo, "src", "help.mjs"), "import Anthropic from '@anthropic-ai/sdk';\nexport const help = async (c) => (await c.messages.create({ model: 'm', messages: [] })).content;\n");
  write(join(repo, "src", "prompts", "help.txt"), "Say what --to does.\n");
  write(join(repo, "test", "build.test.mjs"), "import { build } from '../src/build.mjs';\nconsole.assert(build('a') === 'a');\n");
  write(join(repo, "src", "extra.mjs"), "export const nobodyPlannedThis = 1;\n");
  const c3 = commit("Rename the flag: the help");
  write(join(pd, "walkthrough.md"), WALK(c1, c2, c3));

  const qc = parseQuickChecks(WALK(c1, c2, c3));
  ok("quick checks: two kept, one with a single option skipped", qc.length === 2 && qc[0].id === "k1" && qc[0].answer === "a" && qc[1].answer === "b" && qc[0].category === "flag"
    && qc[0].options.length === 2 && /--out still works/.test(qc[0].explain) && qc.skipped.length === 1, JSON.stringify(qc));
  const four = parseQuickChecks(`## Quick checks\n\n${[1, 2, 3, 4].map((n) => `${n}. **Q${n}?**\n   - **A · a.** x\n   - **B · b.** y\n   Answer: A. z\n`).join("\n")}`);
  ok("quick checks: three at most", four.length === 3 && /past the third/.test(four.skipped.join()));

  const m1 = framelessMap(pd);
  ok("map: once built, the calls that pause on their own and the list", m1.review === "walkthrough" && m1.autonomy.map((a) => a.id).join() === "a1" && m1.autonomyGroups?.[0]?.list === true
    && m1.autonomyGroups[0].ids.join() === "a2" && m1.quizzes.length === 2 && m1.quizzes[1].answer === "b", JSON.stringify({ a: m1.autonomy, g: m1.autonomyGroups }));
  ok("stage: built to review", planStage(pd).label === "built to review" && planStage(pd).stage === "walkthrough to review", JSON.stringify(planStage(pd)));
  ok("guideTarget: a page-mode plan once built is the built side's", guideTarget(pd).own === "built");

  // ── the Built side, riskiest first ──
  const { data } = await buildModel(guideTarget(pd), { thumbs: false, whole: false });
  const cats = data.built.cats, tierOf = (id) => cats.find((c) => c.id === id)?.tier;
  ok("built: page mode is said, and the quick checks are there", data.review?.page === true && data.review.mode === "page" && data.review.quiz.length === 2 && data.side === "built", JSON.stringify(data.review));
  ok("built: the help (a prompt, a model call) is tier 1, its halves named", tierOf("help") === 1 && cats.find((c) => c.id === "help").why.some((w) => w.half === "costly" && /model/.test(w.says))
    && cats.find((c) => c.id === "help").why.some((w) => w.half === "silent" && /prompt/.test(w.says)), JSON.stringify(cats.map((c) => [c.id, c.tier, c.why])));
  ok("built: the flag is tier 1 too (A1 is hard to undo)", tierOf("flag") === 1 && cats.find((c) => c.id === "flag").why.some((w) => /A1/.test(w.says)));
  ok("built: the tests are glue, tier 3", tierOf("tests") === 3);
  ok("built: a file no category or Interface names is Not in the plan", tierOf("everything-else") === 1 && data.review.notInPlan?.files.map((f) => f.path).join() === "src/extra.mjs", JSON.stringify(data.review.notInPlan));
  ok("built: sorted by tier", cats.map((c) => c.record ? 9 : c.tier).every((t, i, a) => !i || a[i - 1] <= t), cats.map((c) => `${c.id}:${c.tier}`).join(" "));
  {
    const big = [{ id: "logic", steps: [1], files: [{ path: "src/a.mjs", add: 30, del: 20, commits: [] }], counts: { add: 30, del: 20 } }];
    tierCategories(big, { risky: DEFAULT_RISKY });
    ok("tiers: planned logic past 40 lines folds", big[0].tier === 2 && big[0].fold === true);
    const found = [{ id: "logic", steps: [1], files: [{ path: "src/a.mjs", add: 3, del: 0, commits: [] }], counts: { add: 3, del: 0 } }];
    const r = tierCategories(found, { codeCheck: "- **✗ Step 1** (no case for empty input): `src/a.mjs` returns undefined\n- **✗ Step 2**: fixed in abc1234" });
    ok("tiers: an open code check finding lifts the file's kind, and is listed; a fixed one is not", found[0].tier === 1 && found[0].why.some((w) => /code check/.test(w.says))
      && r.notInPlan?.open.length === 1 && /empty input/.test(r.notInPlan.open[0]), JSON.stringify({ found, r }));
    ok("risky globs: the defaults match a prompt, data, eval and a launch script", ["a/prompts/x.txt", "x/data/y.csv", "evals/run.py", "jobs/launch_train.sh", "train.slurm"].every((p) => isRisky(p, DEFAULT_RISKY)) && !isRisky("src/util.mjs", DEFAULT_RISKY));
  }

  // ── the review page carries it: its guide and its map, no video ──
  {
    const out = join(tmp, "bundle", "2026-12-06-rename-flag");
    ok("page bundle: a page-mode plan with no video is listed", pagePlans(rp).length === 1 && pagePlans(rp)[0] === pd);
    const why = bundlePage(pd, out);
    const html = why ? "" : readFileSync(join(out, "guide", "index.html"), "utf8");
    ok("page bundle: its guide (in page mode, the built side) and its frameless map beside it", !why && /"page":true/.test(html) && /RPGuideReview\.init/.test(html) && json(join(out, "plan-map.json")).frameless === true, why || html.slice(0, 300));
    ok("page bundle: the guide carries Accept and Flag, the quick checks and the tiers", /verdictHtml/.test(html) && /checksSection/.test(html) && /"tiers":\{"1":"Needs your eyes"/.test(html) && /rpn-finish/.test(html));
  }

  // a page review of what was built: A1 accepted, the list approved, a quick check disagreed with
  const wtReview = { project: m1.project, planDir: m1.planDir, title: m1.title, verdict: "approve", submittedAt: "2026-12-06T12:00:00Z",
    review: { version: 1, src: "2026-12-06-rename-flag/index.html", project: m1.project, exportedAt: "2026-12-06T12:00:00Z", reviewKind: "walkthrough", verdict: "approve",
      decisions: [], autonomy: [{ id: "a1", verdict: "accept" }, { id: "list-page", verdict: "accept" }],
      quizzes: [{ id: "k2", answer: "a", correct: false, note: "I thought the help was a file" }], questions: [], annotations: [] } };
  write(join(tmp, "wt-review.json"), JSON.stringify(wtReview, null, 2));
  const r2 = reel("record", pd, join(tmp, "wt-review.json"));
  const L2 = json(join(rp, "decisions.json")).decisions;
  const a1 = L2.find((d) => d.questionId === "autonomy-a1"), a2 = L2.find((d) => d.questionId === "autonomy-a2");
  ok("record: a walkthrough page review files under its own kind", r2.code === 0 && /walkthrough review/.test(r2.out), r2.out);
  ok("record: A1 accepted, A2 listed, not judged", a1?.status === "active" && a1.verdict === "accept" && a2?.status === "listed", JSON.stringify(L2.slice(1)));
  const act = readFileSync(join(pd, "reviews", `${json(join(pd, "reviews", "walkthrough-20261206T120000Z.json")).id || "walkthrough-20261206T120000Z"}.md`), "utf8");
  ok("record: the quick check disagreed with is a fix", /help was a file/.test(act), act);

  // ── reel status, reel init ──
  write(join(rp, "system-video", "index.html"), "<html></html>"); write(join(rp, "spec.md"), "# Spec\n");
  commit("system video");
  write(join(rp, "spec.md"), "# Spec\n\nChanged.\n");   // (uncommitted: changed now, after the video)
  const st = reel("status", repo);
  ok("status: page mode does not call the system video behind", st.code === 0 && !/△ the system video is behind/.test(st.out) && /not kept current/.test(st.out), st.out);
  const fresh = join(tmp, "fresh"); mkdirSync(fresh);
  const i1 = reel("init", fresh, "--review", "page");
  ok("init --review page: written to config.json", i1.code === 0 && json(join(fresh, ".reelplanner", "config.json")).review?.mode === "page" && /review: page/.test(i1.out), i1.out);
  const i2 = reel("init", fresh, "--review", "video");
  ok("init --review on a set-up repo: only the mode changes", i2.code === 0 && json(join(fresh, ".reelplanner", "config.json")).review?.mode === "video" && /only its review mode changed/.test(i2.out), i2.out);
  ok("init --review: anything else is refused", reel("init", fresh, "--review", "slides").code !== 0);
} catch (e) { console.log(`✗ threw: ${e.stack}`); failed++; }
finally { rmSync(tmp, { recursive: true, force: true }); }
if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log("\nall light-mode checks passed");
