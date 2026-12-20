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

### Drawings, and anything else that shows it better

Code is one way to show a thing. `- show: retry.svg` puts a drawing from the session's folder on the page: an `.svg`
or an image as it is, an `.html` in a frame that cannot reach the page, so it can move or respond.

- An excerpt is read from the repo and cannot be wrong; a drawing is made by someone and can. So the page says what
  each stands on: "Drawn from src/upload.js:3–6" when its section has `at:` lines, "A sketch: not checked against
  the code" when it has none. `check --done` names each sketch still on the page.
- A file saved in the folder's `sketches/` is shown last on the page with no line in `align.md`. That is the way in
  for a drawing the agent did not make: yours, or the voice partner's if it can save a file. The agent then moves it
  into a section and checks it.

### Or one free page

`reelplanner align new "<topic>" --html` makes `page.html` in place of `align.md`, and the page is whatever HTML the
agent writes: diagrams, tables, things to click, laid out however shows the point best. Two things stay fixed, so
that a free page is still an accurate one and still a record:

- Code is named, never typed: `<rp-code at="src/upload.js:41-44" mark="42"></rp-code>` is replaced by those lines
  read from the repo. `check` refuses code typed into the page.
- Where things stand is marked on the page's own elements (`data-status`, `data-build`, `id="summary"`), so
  `check --done` still knows whether anything is open.

What a free page cannot promise is that a drawing matches the code: that rests on the agent drawing from lines it
has read and showing them beside the drawing.

An `at` with no line numbers (`<rp-code at="src/upload.js">`, or `- at: src/upload.js`) shows the whole file, up to
1500 lines, in a box that scrolls.

### The canon: scratch pages, and one page that is kept

A session's page is scratch. `reelplanner align canon` makes the page that is kept, one a repo, at
`.reelplanner/canon/page.html`: what the code does, condensed, as clean as it can be shown. Sessions start from it
and write what they settle back into it, and a session's page and the canon link to each other.

- Each statement names the lines it stands on: `<p data-at="src/upload.js:3-5">A failed part waits 30 seconds and
  is tried again.</p>`.
- `reelplanner align pin <dir>` records those lines as they are, once the agent has read them and found the
  statement true. When the lines change, the page marks the statement "changed since checked" and `align check`
  fails until it is read again and pinned. So the canon cannot quietly fall behind the code; whether a statement
  was right when it was pinned still rests on the agent having read the lines.
- `data-step="1"`, `2`, … make it something to watch: Play and the arrow keys light one step at a time. A video
  saved in the folder plays on the page.
- `.reelplanner/spec.md`, where a repo has one, says what the system is meant to be and the rules in force; the
  canon says what the code does. Whether the two should become one is open.

### A change, not only a picture

A session can start from "I want to go through this" or from "add a step to the pipeline", in a repo with code or an
empty one. A change you ask for is a section too: `- want:` in your words and `- build: planned | building | built`.
You align on it before it is built, the agent builds it in the background while the talk goes on, and when it is
built the section shows the lines that were written, for you to say back what they do.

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
- Whether the voice partner can draw for itself. Skydive can use the computer, so it may be able to save a file into
  `sketches/`; nobody has tried, and what it draws stands on a picture of the screen, not on the repo.
- Whether talking goes on well while a change is being built, and what the page should show of a build in progress.
- How long a useful session is, against Skydive's weekly hours and the playground's six minutes.
