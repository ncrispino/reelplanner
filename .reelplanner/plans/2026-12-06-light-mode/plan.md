# Light mode: review a plan and what was built on the page, with no video

**Review:** page

**In one sentence:** a repo (or one plan) can choose to be reviewed on the guide's own page instead of in a video:
the plan's questions answered there, what was built read riskiest part first, and one Finish review that sends it
all, as the player's Finish does.

## The problem

> "Yes agreed. Anything else that is risky? Just something costing money or long cpu/gpu/other resource runs? We
> have a good principle rule for this?" (the owner, on what a light review should put first)

A video costs minutes of building and narration for every plan, and for a small change the guide already says all
of it. The guide has no way to send a review on its own: its answers wait for the player's Finish, and what was
built is listed in the order the walkthrough wrote it, not by what could go wrong. The spec is the Claude Doc
"reelplanner: light review mode and codebase tour".

## Steps

### Step 1 — The review mode: page or video

`review.mode` in `.reelplanner/config.json` (default `video`), set by `reel init --review page|video`; a plan's own
`**Review:** page|video` line before its first step wins over it.

#### Cases

| Case | Input | What happens | Example |
|---|---|---|---|
| Nothing set | no line, no config | video, as now | `reviewMode(pd)` is `"video"` |
| Config says page | `review.mode: "page"` | every plan is reviewed on its page | the library row says "plan to review" with no video |
| The plan says video | `**Review:** video` in a page repo | that plan gets a video | the plan's line wins |
| A set-up repo | `reel init . --review page` | only `review.mode` changes | "only its review mode changed" |

#### Interface

`scripts/lib/light.mjs` `reviewMode(planDir, { config })`, `MODES`; `reel init --review page|video`.

#### Example

```
✓ review: page: plans are reviewed on their guide's page, with no video
```

### Step 2 — A frameless plan map, and Finish review on the page

`plan-map` on a plan folder with no storyboard writes `<plan-dir>/plan-map.json` with no frames; the guide's
Finish review bar reads it, and Send posts to `/api/review` (else the download and `reel record`).

#### Cases

| Case | Input | What happens | Example |
|---|---|---|---|
| A plan, unbuilt | two open questions | `q1`, `q2`, the recommended option marked | "plan-map.json (no video, reviewed on the page): 2 open question(s)" |
| Answered on the page | B on question 1 | kept under the review's `:decisions`, `via: "guide"` | `reel record` adds the decision |
| In my own words | "neither: keep both flags" | `option: "own"` | the ledger keeps the reviewer's words |
| No review server | a file opened directly | Send downloads annotations.json | the command to record it is shown |

#### Interface

`scripts/lib/light.mjs` `framelessMap(planDir)`; `packages/player/guide-review.js` the Finish bar (`planMap.frameless`).

#### Example

```
Finish review · 1 of 2 questions answered. Nothing has to be answered to send it.
```

### Step 3 — What was built, riskiest first

Once walkthrough.md is written the guide's Built side is the review: Needs your eyes, Not in the plan, Planned
logic, Glue; Accept or Flag on the agent's choices; up to three quick checks.

#### Cases

| Case | Input | What happens | Example |
|---|---|---|---|
| A prompt changed | `+ system_prompt = ...` | tier 1, "silent if wrong: changes a prompt" | the category opens with its whole diff |
| A model call | `client.messages.create(...)` | tier 1, "costly if wrong" | |
| A file nobody planned | `src/extra.mjs` | Not in the plan | listed above tier 1 |
| Tests only | `test/flag.spec.mjs` | Glue, folded | one line |
| A wrong quick check | B where A is right | "read again" on its category; Send still works | |

#### Interface

`scripts/lib/guide/risk.mjs` `tierCategories`; `scripts/lib/light.mjs` `parseQuickChecks`, `riskyGlobs`
(`review.risky` in config.json).

#### Example

```
NEEDS YOUR EYES 2 · Not in the plan · The help text (costly if wrong: calls a model or an API)
```

### Step 4 — A codebase tour, and its pipelines traced

`reelplanner explain --tour` makes an explainer read on its page, with no video, that walks the files the system
map's components name, at one commit, riskiest first, by the same rule as step 3; and traces each pipeline in the
system map stage by stage. Its findings are answered That's a bug or That's intended, and stay in the review: none
becomes a rule unless you plan it (settled before this step, the light-mode doc's Q5).

#### Cases

| Case | Input | What happens | Example |
|---|---|---|---|
| A model call in a stop | `c.messages.create(...)` in `src/agent.py` | tier 1, "costly if wrong" | chapter 1, Needs your eyes |
| "retry" only in a comment or a doc | `# we used to retry here` | not tier 1: the code is read, not the prose | core logic, or glue for a doc |
| A finding | `1. **Silent fallback** \`src/cache.py:3-4\`: …` | its file is tier 1; the page asks bug or intended | the lines are marked |
| A step with components | `{ "say": "The agent answers", "components": ["agent-loop"] }` | traced to its files | stage 1 |
| A step that is only words | `"the scorer grades the answers"` | matched to the component it names, and says so | stage 2 |
| A step with neither | `"Someone looks at the chart"` | a gap the page shows | stage 3 |
| A saved run | `runs/eval-<when>.json` | each arrow says what flowed (`answer × 50`), each stage its sample; secrets masked | |
| No system map | `explain --tour` | refused, saying so | |
| A run that would cost | no log of the pipeline | the agent asks first, with an estimate | nothing runs by itself |

#### Interface

`scripts/lib/tour.mjs` `tourModel`, `tourMap`, `pipelinesOf`, `readRuns`, `readFindings`; `scripts/explain.mjs`
`--tour`; the guide's tour sections (`templates/guide/guide.js`); Finish's Done, Explain more and Plan this on the page
(`packages/player/guide-review.js`); `explainerReviewMd`'s findings (`scripts/lib/explainer.mjs`).

#### Example

```
WHAT NEEDS YOU · 3 findings · THE TOUR 8 stops in 3 chapters, 1 of 8 read
The eval: the agent answers ─ answer × 50 → the scorer grades ─ score × 1 → someone looks at the chart (no files)
```

## Decisions in force

- **D-313** Remote reviews go as far as the local loop and portable exports: still so. A page review is sent the same
  way, to the local review server or as a downloaded annotations.json.
- **D-197** A quick check comes later, on a new case: still so in a video. On the page there is no later: the checks
  come after what was built, and question 4 says what a wrong one does.

## Supersedes

- **D-264** by question 1's answer, in page mode only: in video mode the guide still opens under the video.
- **D-276** by question 2's answer, in page mode only: in video mode an answer still goes into the plan video's record.
- **D-003** by question 3's answer, in page mode only: in video mode the system video still updates after every accept.

## Open questions

1. **In page mode, where is the guide?** (step 2)
Say a plan in a repo set to `review.mode: page`, with no video built.
- **A · The guide is the page; under the video in video mode.** `reelplanner review <plan-dir>` opens the
  guide itself, with Finish review at its bottom. Costs: a second way into a review, beside the player.
- **B · An empty player with the guide under it.** D-264 as it is: the review page, its player showing "no video".
  Costs: a frame with no video in it, above everything that matters.
I recommend A: with no video, the guide is the review.

2. **With no player, where does an answer on the guide go?** (step 2)
Say you pick B on question 1 on the page.
- **A · Into the guide's own review; the plan video's record in video mode.** The same record the player would keep
  (`:decisions`, `via: "guide"`), and the page's own Finish review sends it: `q1 → b`.
- **B · Nowhere until a video exists.** The page shows B's consequences, and says "answer it on the plan video".
I recommend A: an answer you give is one the review sends.

3. **In page mode, is the system video kept current?** (step 1)
Say five plans are approved in a repo set to page.
- **A · No; after every accept in video mode.** `reel status` says "not kept current", and `spec-diff` says what a
  rebuild would touch.
- **B · Yes, as in video mode.** Every accept updates it: about one video build per plan, say 5 builds for 5 plans,
  which page mode exists to skip.
I recommend A: page mode makes no videos.

4. **Does a wrong quick check block Send?** (step 3)
Say you answer B on a check whose answer is A.
- **A · Never.** The category is marked "read again", and the miss goes back as something to say more plainly.
- **B · Until you read the category again.** Send stays greyed out until a second answer, say A, is right.
I recommend A: the check is about the page, not a test of you.

5. **Where does light mode start?** (step 1)
Say someone asks for "just a quick look" at a plan in a repo with no `.reelplanner/`.
- **A · At the walkthrough level, after `reel init`.** The quick level keeps its video: `videos/<slug>/` and a
  plan video, as now.
- **B · At every level.** The quick look is a page too, say `videos/<slug>/guide/index.html`. Costs: a page with no
  record behind it.
I recommend A: the page sends into the record, which the quick level does not keep.

6. **Does `reel pr-check` change for page mode?** (step 3)
Say a PR whose plan is set to `**Review:** page`.
- **A · No.** It reads the same plan and walkthrough either way, and asks for the video's line as now (or the
  `no-video` label).
- **B · It asks for a page review instead of a video.** "page review: sent 6 Dec" in place of the video's line.
I recommend A: nothing it checks depends on the video.

## Components touched

- guide (templates/guide/), the review page (packages/player/guide-review.js, scripts/bundle-player.mjs,
  scripts/review.mjs), the record (scripts/reel.mjs, scripts/lib/reviews.mjs), the plan map (scripts/plan-map.mjs)
- the explainer (scripts/explain.mjs, scripts/lib/explainer.mjs) and the tour (scripts/lib/tour.mjs), step 4

## How it is judged

`scripts/test/light.spec.mjs` passes, and a page-mode plan in a scratch repo is answered on its page and recorded
with `reel record` (`packages/player/test/page-review.spec.mjs`). For step 4, `scripts/test/tour.spec.mjs` and
`packages/player/test/tour-page.spec.mjs` pass, and a tour of this repo reads riskiest first with its gaps said.
