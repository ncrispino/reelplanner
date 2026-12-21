# Align: talk a part of the code through, and settle where you and it differ

**Experimental** ([#57](https://github.com/ncrispino/reelplanner/issues/57)). The page and its checks are tested;
a whole session with a real voice partner has not been run yet. [What is not known](#what-is-not-known) lists what
the first ones should tell us.

You and your agent often picture the same code differently, and it shows up late: a plan that misses the point,
a change that surprises. reelplanner's videos explain in one direction, agent to person. An alignment session
goes both ways, out loud:

1. You say how you think a part of the code works, to a **voice partner**: a model that hears you and sees your
   screen.
2. Your **coding agent**, which can read the repo, checks what you said against the code and puts each
   difference on one **page**, with the lines that show it.
3. You talk each difference through until you settle it: *got it*, *the plan changes*, or *the code is wrong*.

The page is built as you go, and its file is the record.

## Who does what

| | Hears you | Sees your screen | Reads the repo | Writes the page |
|---|---|---|---|---|
| The voice partner | yes | yes | no | no |
| The coding agent (Claude Code, Codex) | no | no | yes | yes |

The voice partner is not part of reelplanner, and anything that can hear you and see a browser tab will do.
Two that were looked at in December 2026, from their announcements and first coverage, not from use:

| | OpenAI's Skydive | Thinking Machines' Inkling Interaction |
|---|---|---|
| Where | the ChatGPT app for Mac; Pro tiers in the US, Business Premium | a browser playground, free, US only; an API by waitlist |
| Sees | a live video of the whole desktop | a shared screen, one frame a second in the playground |
| Can use the computer | yes: it can type what you said to the agent itself | no: it tells you what to type |
| A session | a weekly allowance of hours | six minutes, fifteen a day, in the playground |
| `align prompt` | `--partner acts` | `--partner talks` |

Both send what is on your screen to their maker. The page masks keys, passwords and email addresses in the lines
it shows; keep other windows with secrets closed.

## Run one

Install the skill beside plan-to-video:

```bash
npx skills add "$(npm root -g)/reelplanner" --skill align -g -y
```

Then, in the repo, ask your agent: "align with me on how a review reaches a session". It runs:

```bash
reelplanner align new "how a review reaches a session"   # .reelplanner/align/<date>-<slug>/align.md
reelplanner align serve <dir> --detach                   # the page, at http://127.0.0.1:4747/
reelplanner align prompt <dir> --partner acts            # what you say or paste to the voice partner
```

Put the page beside the agent's terminal, start the voice partner with the prompt, and say how you think it
works. The agent adds a section for each thing you say, each question it has for you, and each thing you ask.

## The page

Each section is one thing:

- **Your turn**: a question for you. The answer is not on the page until you have given yours, because the guess
  you commit to is what shows the difference.
- **You said / The code**: your words beside what the code does, with the lines from the repo under them.
- **A row of boxes**: an order or a path, with the step the difference is at marked.
- **Settled**: how you left it.

The page follows the file within a second and brings the section that just changed into view. It is served on
your machine only, and stops by itself three hours after the last change.

## The record: `align.md`

```
# How a review reaches a session
- commit: 26631ac6f0d1
- started: 2026-12-17

## Where Send goes first
- ask: Where does a review go when you press Send?
- said: It starts a headless run every time.
- code: A waiting session gets it first; the headless run is tried only when none waits.
- at: scripts/review.mjs:120-128
- flow: Send -> save -> *waiting session* -> headless run
- status: got-it
- settled: The headless run is the fallback, not the default.
```

- The code is never in the file. An `at:` names lines (at most 40) and the page reads them from the repo, so an
  excerpt cannot differ from its source, and the file can be committed: it says where the code is, not what it is.
- `status` is `open`, `matched` (you had it right), `got-it`, `plan-changes` or `code-wrong`.
- `reelplanner align check <dir>` fails a claim about the code with no `at:`, an `at:` the repo does not hold, and a
  settled difference that does not say how. `--done` also fails while anything is open or there is no `## Summary`.

What happens after: a `code-wrong` is a fix and a `plan-changes` is a choice, and both go into a plan. Nothing
from a session enters the decision log by itself: only an answer to a plan's question is a decision.

## What is not known

- Whether a voice partner holds back from explaining until you have spoken, and from giving an answer before
  yours.
- Whether it passes your words on as you said them. The skill asks the agent to question a `said:` that reads
  tidied.
- How well it reads the page. Inkling's announcement says it may invent text it cannot read; the page keeps to
  large type and one thing a section for that reason.
- Whether a pointer or a drawing the partner lays over the page stays in place when the page updates.
- How long a useful session is, against Skydive's weekly hours and the playground's six minutes.
