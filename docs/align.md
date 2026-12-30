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

### A blank surface: `align start`

To begin with nothing but a page to work on, say "let's make a new one". One command makes it, serves it and opens
it in the browser; the voice partner can type it in a terminal, or pass the words to the agent, which runs it:

```bash
reelplanner align start                    # a blank surface: .reelplanner/align/<date>-surface/page.html, served, opened
reelplanner align start "the retry path"   # the same, with a title
reelplanner align open                     # later: the newest session's page again (or: align open <dir>)
```

`start` prints the page's address and one line that gives the session to the coding agent, which the page shows
above the board too: `Align: take .reelplanner/align/<date>-surface`. Say or type that line in the agent's message
box. The agent reads the page's file, starts watching the page, says so in chat, and takes the line off the page.
`--no-browser` leaves the browser alone. `open` uses the server already running for that session, or starts one;
what was on the page and everything sent from it are in the session's folder, so they are there after a reload, a
restart of the server or of the computer.

The surface is one free page (`page.html`) holding a **board**: an empty drawing, 1200 by 600, with a faint grid
numbered every 100 along the top and the left. Three things happen on it:

- **Drawing.** Draw over the board with the partner's own pen, then say what you drew by the grid: "a box from
  200,100 to 500,220 called Queue, an arrow from it to a box at 700,100". The partner passes the shapes, places
  and labels to the agent, which rebuilds them on the board as plain SVG shapes it can move and change. Ink is
  not read off the screen: the first time through, the relay is by hand, and what comes of it is a sketch until
  the agent ties it to lines of code.
- **Commenting on text.** Select some text on the page and type in the bar at the bottom: the comment reaches the
  agent with the text it is about.
- **Answering a choice.** The agent puts the ways forward as buttons; the last question's buttons are also in the
  bar at the bottom.

What the page says about the code still stands on the repo: code shown with `<rp-code>`, statements with the
lines they name, as on any page here.

### Starting with a voice partner on the desktop

The same steps are in the skill, which the agent shows in its UI so the voice partner can read them:

1. **Same computer.** The page is served on `127.0.0.1` of the machine the agent runs on. The agent must run on
   the computer whose screen the voice partner sees (a local terminal or desktop app). A cloud agent's localhost
   is not reachable from the desktop: if the agent is in the cloud, say so and stop; do not hand out its address.
2. **The agent makes and serves the page**, then states the address on a line of its own in its UI:
   `reelplanner align new "<topic>" --html`, then `reelplanner align serve <dir> --detach`, which prints
   `http://127.0.0.1:<port>/`. The agent checks the page answers (`curl -sI <address>`) before saying
   `Page: <address>`. For a blank surface, `reelplanner align start` does both and opens the page.
3. **The voice partner opens that address** in a browser window, moves it to the other monitor and centres it
   (or beside the agent's UI on one monitor), and says when it can read the page's title. If it cannot open it,
   it says what it saw and the person opens it.
4. **Talking goes through the agent's UI.** The voice partner types the person's words into the agent's message
   box, starting the message with `Said:` for their words as spoken, `Want:` for a change they ask for, and
   `Partner:` for anything that is the partner's own (a question, something it could not read). The agent answers
   with one line, `Page updated: <what changed>`, and the content goes on the page.
   The page can carry the answer too: at a pivot the agent puts each way as a button, and the bar at the bottom
   of every page has a box for a typed direction (the partner can type the person's words there). The page shows
   a reply as "sent" when its server has it and "read by the agent's inbox command" once that command has
   printed it. That is delivery, not attention: it does not show the agent has seen the reply. Answer on the
   page only while the agent has said it is watching the page and the bar says "Inbox watched"; when it has not
   said so, when the bar says "Inbox not watched", when nothing visible follows a reply within about a minute
   (no line in chat, no change on the page), or when the page says "Not sent", say it in the agent's UI instead. When that repeats a reply already given on the page, say so (`Said: … (same as my reply on
   the page)`), so the agent takes the two as one direction.
5. **What is on the page says what it is.** Code shown by `<rp-code>` is read from the repo: checked. A statement
   with the lines it stands on is checked once pinned. A change asked for and not built is an intention
   (`data-build="planned"`). Anything else drawn, by the agent or as the partner's overlay, is a sketch until the
   agent has tied it to lines; an overlay is not saved, so ask the agent to draw what should be kept.
6. **A visual leads, and the person stays in charge.** Show each topic with whatever fits it: a figure of the
   path through the code, a table, a video on the page. Tie each part to the lines it stands for where those
   lines exist, and bring code up when asked for or when it settles a point. Planned work with no code yet is
   labelled as an intention or a sketch, and gains its links as the lines are written. The person directs aloud:
   a spoken go-ahead, or a scope they have already agreed, is enough to build. At a pivot, where the work could
   reasonably go more than one way, the agent and the partner stop and ask, showing the ways on the page;
   routine steps inside an agreed scope go ahead without asking. The person can redirect at any moment.
7. **What is kept** goes in `.reelplanner/`: the session's page under `align/`, and what was settled in
   `canon/page.html` (`reelplanner align canon`).

None of this has been tried with a real voice partner yet.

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
  settled difference that does not say how. `--done` also fails while anything is open, there is no `## Summary`, or
  an `at:` is not pinned.
- `reelplanner align pin <dir>` adds `{pin …}` to each `at:`: hashes, no code, that find those lines again after the
  file is edited ([below](#when-the-code-moves-or-changes)).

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

### The map: the repo, drawn one layer above the code

`reelplanner align map` starts `.reelplanner/canon/map.json`: one drawing of what the code does, committed with the code.
It is the page to read instead of a diff. This repo's own is there to look at:

```bash
reelplanner align map                          # start the map (once a repo); the agent then draws it
reelplanner align serve .reelplanner/canon     # open it
reelplanner align change --pr 42               # a change, shown on it: before and after
reelplanner align map <dir> --out page.html    # the same page as one file, to open on a phone or send
```

**Reading it.** Each step is a small moving scene of what it takes in, does and gives out, with a sentence that says it.
What travels, such as a plan or a video, looks the same wherever it goes, so you can follow it from one step into the
next. A step with a › opens into its own drawing, down to the code. "Watch it run" sends one case through the drawing,
step by step, with the words read aloud if you want them. A step nobody has drawn gets a plain shape for its kind.

No step's drawing should fit another step. `align check` refuses two that share most of their shapes, and
`align map --quiz quiz.html` writes the drawings without their names, for a reader who has not seen them to match (the
answers go to `quiz.key.json`).

**Reading a change.** What changed is in red, on the same drawing, down to the part of a scene that is new. A changed step shows its
scene before and after side by side, and the first screen offers the runs that show the difference. Before and After switch the whole picture, runs
included, so you can watch the old behaviour and then the new. "Walk me through it" goes from one change to the next and
says what each means for you. What the agent chose without asking is in yellow on the box it is in, with Keep it and Change
it. You can first say what you think the change does; the agent compares.

**A real run.** Where a change does something that can be run, the page opens on that instead of the drawing: the real page in a
browser, the terminal, the folders and the server, laid out by what matters in this case. `align record <dir>` runs what
`flow.json` describes twice, on the code before the change and on the code after it, each from an empty home folder, and keeps
what happened in `run.json`. You take each step by pressing its button on the thing it acts on. A file goes because it
went, and a page says "not found" because it did. Open any folder or file for what was in it, switch to Before or After at the
same step, and draw on any of it. Parts that differ between the two are marked; that is worked out, not written. The drawing
is one press away, under "The code". What stands in for something real, such as a week that was not waited for, is said on
the page. A session can hold more than one case (`flow-<name>.json`), such as an older version still running, picked above the
picture, each saying whether the change fixes it. Where the person decided something in the case, you decide it too: every answer was
run when the case was recorded, so you see where yours leads and what it leaves in the decision log. What was built after
it is the real answer's, and the page says so. The repo's own map can open on one too: this repo's follows one idea from a comment on a video to the feature in
use. Recording runs the change's own code on your machine, so read a stranger's pull request first.

**Changing it.** Everything you do is in blue: draw on the picture, add a box, connect two, rewrite what a box should do,
cross one out, or comment on a line. The agent gets your words, the box, its code and a picture of a mark. It changes the
code, then the drawing, and answers on the page at the box it is about (`align say`). You never edit code there, and what
you write is an instruction, not yet true: it stays blue until the code does it.

**What is worked out, and what is only said.** The words are the agent's. These are not:

- *Every changed line is in one box.* It goes to the smallest box whose code holds it, to a named group beside the drawing
  (docs, tests), or to "in no box", which the page shows and `align check --done` fails on.
- *A box whose code changed since it was read* is marked with a question mark, and `align check` fails until the agent
  has read it again and run `align pin` (`--box <path>` for one box). A place is a name in a file (`src/pay.js#charge`), so
  lines that only move change nothing.
- *A box whose code changed and whose words did not* is said, since either the change does the same job or the words are
  now wrong.

Whether a sentence is true still rests on the agent having read the code, and on you asking. The page of a pull request
runs only this template: nothing the agent wrote on it is code, and a drawing is cut down to shapes, words and named
colours before it is shown. The one-file version holds the lines of code it shows, so
mind who gets it; it has no agent behind it, and gives you your notes to copy instead.

A repo that has a map shows its changes on it. One that has none gets the free page below.

### The canon: scratch pages, and one page that is kept

The map above is the kept page for new work. This is the older form, a page of statements, and both can be kept.

A session's page is scratch. `reelplanner align canon` makes the page that is kept, one a repo, at
`.reelplanner/canon/page.html`: what the code does, condensed, as clean as it can be shown. Sessions start from it
and write what they settle back into it, and a session's page and the canon link to each other.

- Each statement names the lines it stands on: `<p data-at="src/upload.js:3-5">A failed part waits 30 seconds and
  is tried again.</p>`.
- `reelplanner align pin <dir>` records those lines as they are, once the agent has read them and found the
  statement true. When they move the statement follows them; when they change the page marks it "changed since
  checked" and `align check` fails until it is read again and accepted. Whether a statement was right
  when it was pinned still rests on the agent having read the lines.
- `data-step="1"`, `2`, … make it something to watch: Play and the arrow keys light one step at a time. A video
  saved in the folder plays on the page.
- `.reelplanner/spec.md`, where a repo has one, says what the system is meant to be and the rules in force; the
  canon says what the code does. Whether the two should become one is open.

### When the code moves or changes

A record names code by file and line, and the next edit above those lines makes the numbers other code. So `align
pin` keeps, beside each name (a statement's `data-at`, an `<rp-code>`, an `at:` in `align.md`), hashes of the lines
and of the nearest three lines with words in them on each side. `check`, `check --done` and the page then say one of:

| What happened | The page | `check`, with `--done` or not | `align pin` |
|---|---|---|---|
| The same lines, in the same place | shows them | passes | nothing to do |
| The same lines, moved in their file | shows them where they are now | passes, with a △ naming the new lines | writes the new numbers |
| Either, and the code on one side changed | shows them | passes, with a △ | shows it; `--accept` ends the △ |
| Edited, split by a new line, or taken out | says they changed | fails | shows it, leaves it |
| In more than one place, or among other code | says it is not known | fails | shows it, leaves it |
| Its numbers edited by hand, or its pin damaged | says it is not known | fails | shows it, leaves it |
| Never pinned | shows the lines at those numbers | `--done` fails | pins it |

**Accepting a change.** `align pin` shows each place it left: what is said of it, the lines at its numbers now, and a
command such as `align pin <dir> --accept 'src/upload.js:9-10=3fa9c1'`. The six characters stand for the lines that were
shown, so it is refused when they have been edited since. There is no way to accept everything at once: give one
`--accept` for each place that was read again. What was accepted is printed, and is in the record's diff.

What this does not do:

- **It is about the named lines, not the function they are in.** The three lines on each side are there to tell which
  lines are meant. A change further off (an `if` around them, a caller, a constant) is not seen, and nothing here says
  that what is said of the lines is still true.
- Lines that hold a password or a key cannot be pinned, since no hash of one is kept: name lines without it. In a
  source file an unquoted value (`token = readCookie(req)`) is code, and is pinned, though the page masks it.
- A copy can be taken for the original in one case: the original and the code around it were all rewritten or taken
  out, and a copy with the same three lines beside it is the only one left.
- A pin taken out of the record by hand leaves a name that was never pinned.
- Any edit to the lines is a change, a new indent included. A whole file named has no place to lose: any edit is one.
- Code moved to another file is not looked for, and a renamed file is a missing one.
- It errs towards asking: lines near the start or end of a short file, or whose neighbours changed too, have to be
  read again more often.
- Until something is pinned there is nothing to tell a move by: pin soon after writing.
- A line number typed in the page's own words is not changed by `pin`.

### Answering on the page

At a pivot the agent can put each way forward on the page as a button (`<button data-reply="…">` inside an element
with `data-pivot="<the question>"`), and every page has a bar at the bottom of the window for a typed direction. A
click or typed text is saved in the session's folder (`inbox.jsonl`); the agent gets it by running
`reelplanner align inbox <dir>` (`--wait <seconds>` waits for the next one). Only the page itself can send a
reply; a request from another site's page is refused.

The bar stays where it is while the agent writes to the page, which the page's own content does not: a section
added above a button moves the button, and a click aimed from an earlier picture of the screen then lands on
nothing. So the bar repeats the last question's buttons, and holds, from the top:

- **Sent from this page**: every reply, newest first, each "not read yet" or "read by the inbox command". It is
  the server's list, so it is the same after a reload and in another window.
- **Inbox watched until about 14:20**, or **Inbox not watched: tell the agent in its chat**. This says whether an
  `align inbox --wait` is running now (it leaves a mark, `inbox.watch`, while it waits). A watched inbox means a
  reply is printed at once; it does not mean the agent will notice.
- **The last question's choices.** A button fills when the choice is sent and gains a ring when the inbox command
  has printed it; its size does not change, so the button beside it stays put.
- **About**: the text selected on the page, which a typed comment is then sent with. Nothing selected: the
  comment is about the page as a whole.
- **The box and Send** (Enter sends; Shift+Enter makes a new line). What is typed is kept while the page loads
  again.
- **What became of the last reply**: "Sending…", "sent, not read yet", "read by the agent's inbox command", after
  a minute unread "not read after 1 min: say it in the agent's chat, and that it repeats this reply", or "Not
  sent" with the reason (the server is gone, or the text is over 2,000 characters).

A port is used again: when a session's server has stopped, the next session served can get its address. Every reply
says which session it is for, and the server refuses one that says nothing or names another. A tab left open at an
address that now holds another session keeps showing its own, says "Another session is at this address now" with the
command that shows its own again, and sends nothing. When its own session is served there again the tab takes up where
it was. Loading the tab again by hand shows whichever session is at the address.

Which session a folder is comes from `session.id`, written in it when it is first served, and from where the folder
is. So a server started again is the same session; a folder deleted and made again, a copy, and another clone are
others; and after a folder is renamed its open tab has to be loaded again. A tab from before replies named their
session is refused, and stays as it is until it is loaded again: copy what is typed in it first. A tab that old, at a server that old, is as it
was: stop servers and close tabs from before this.

#### Whether the agent notices a reply

"Read by the agent" on the page means the inbox command printed the reply. Delivery to the inbox and the agent's
attention are two things: reelplanner does the first; the second comes from the agent's own app, and differs by
app. What shows attention is something visible: the agent's line in chat, or the page changing.

- **While a watch is known to be live, answer on the page.** An agent whose app can turn a background command's
  output into a notice (Claude Code's Monitor) keeps one on `align inbox <dir> --wait <seconds>` and starts it
  again each time it ends or prints a reply. It says in chat when the watch starts and when it has ended.
- **A watch is bounded.** It lapses at the app's time limit, and a notice arrives between the agent's steps, so a
  long step delays it.
- **A reader nobody hears takes nothing.** When an app stops a watch it can leave the inbox command running with
  no one to print to. The command ends by itself when the command that started it has gone, and marks a reply
  read only once it has been written out, so a reply is not shown as read when it reached no one.
- **When no watch is known to be live, use the agent's message box.** That is: the agent has not said it is
  watching, it has said the watch ended, it has finished its turn, or nothing visible has followed a reply
  within about a minute, whatever status the page shows. The partner types the person's words there, as in
  step 4 above.
- **A reply repeated in chat is one direction, not two.** The partner says it is the same as the reply on the
  page. When the page's copy reaches the agent later, the agent compares it with what it was told in chat since
  the reply was sent, does not act on it again, and says so; when it cannot tell, it asks.

The page now says the first of these for itself: the bar reads "Inbox watched" only while an inbox command is
waiting, and tells the person to use the agent's chat when none is or when a reply has sat unread for a minute.
It still cannot say the agent saw a reply; only the agent's line in chat or a change to the page does.

What this rests on: one desktop session, in one agent app, on a Node below this repo's floor. With a watch live, a
clicked choice and a typed reply were each noticed between steps with nothing said in chat, and the page was
updated. After the watch lapsed, a typed reply sat unread for about a minute until someone wrote in chat. A reply
sent as a turn was ending started a new turn once; whether a reply wakes an agent that has been idle for long was
not tried. These are single observations, not a measure of how often it works.

### A change, not only a picture

A session can start from "I want to go through this" or from "add a step to the pipeline", in a repo with code or an
empty one. A change you ask for is a section too: `- want:` in your words and `- build: planned | building | built`.
You align on it before it is built, the agent builds it in the background while the talk goes on, and when it is
built the section shows the lines that were written, for you to say back what they do.

What happens after: a `code-wrong` is a fix and a `plan-changes` is a choice, and both go into a plan. Nothing
from a session enters the decision log by itself: only an answer to a plan's question is a decision.

### A change, and what the agent decided in it

A page can hold a change that is there already: what was just built in the session, a branch, or a pull request. They are
one kind of thing, so they share one page, one way to answer and one record.

```bash
reelplanner align change                       # the work in this checkout since it left the default branch
reelplanner align change <dir>                 # the same, on a page you already have
reelplanner align change [<dir>] --pr 42       # a pull request of this repo: fetched, not checked out
```

It needs git, and for a pull request the GitHub CLI, signed in. Run it again to bring the change up to date. When you open
a pull request from work that is on the page, `--pr` puts it in that work's place and keeps what was written about it.

**What the agent decided.** You ask for a thing in general, and the agent settles the rest. It writes each such choice in
the session's `decisions.md` as it makes it: what it chose, instead of what, why, and the lines. The rows and tags are
those of `walkthrough.md`. A choice you would notice, could not easily undo, or that is not what was agreed is marked on
the drawing with its number and waits for you; the rest are a list. The page shows one at a time: what was done beside
what was not, with a small picture of each where the agent drew one, then why, and the catch. A number on the drawing
opens its decision, and an answer brings up the next one still open. On each:

- **Keep**: settled. It lapses if the choice, its reason or its code changes, and you are asked again.
- **Adjust**: say what it should do instead. The agent changes it, and it comes back.
- **Ask**: a question. The decision stays open.

Your answers are kept in the session, and go with the review of a pull request. They are not entered in the decision log.

**Whether any are missing.** `decisions.md` also says what you asked for and what is routine, each with its lines. Every
changed line then comes under one of the three or under nothing, and the page lists the places under nothing.
`align check --done` fails while there are any. A whole file of code under one line is pointed out, since a decision in it
is easy to miss. This cannot promise that nothing is missing: it shows that a line has a reason, not that the reason is
right, and something left out of a change has no lines. So the skill has a second agent, which did not write the change,
look for decisions the first did not list.

**On the drawing.** Click a part for the code it stands for, with what it replaced. Draw on it with a pen, an arrow or a
box: the agent gets your words, the parts the mark touches and a picture. `data-when="before"` and `"after"` make a switch.

**A pull request** also has a page of its files, those where a mistake would be silent or costly first
(`scripts/lib/guide/risk.mjs`; `review.risky` in `.reelplanner/config.json` names the risky paths), where a click on a line
comments on it. "Keep for the review" holds a remark until you finish. Finish says which risky files you have not marked as
looked at, which decisions have no answer, and what GitHub will not get: a drawing goes as words, and what you only asked is
not posted. **Post to GitHub** posts as you, through `gh`. On your own pull request GitHub takes only comments, so the
verdict is said in the text.

The agent wrote the page after reading someone else's code, so on a page about a pull request no script in `page.html` runs
and nothing loads from the network. Something that moves or responds goes in an `.html` file in the folder, shown in an
`<iframe>`.

Not there yet: other people's comments on the pull request, a comment on several lines, and a pull request of a repo you
have no checkout of.

## What is not known

- Whether a voice partner can read the map and draw on it. The boxes are numbered and the pen takes a plain mouse drag so
  that one can; no session has been run.
- Whether someone who has not seen the code understands a change from the map alone.

- Whether a voice partner holds back from explaining until you have spoken, and from giving an answer before
  yours.
- Whether it passes your words on as you said them. The skill asks the agent to question a `said:` that reads
  tidied.
- How well it reads the page. Inkling's announcement says it may invent text it cannot read; the page keeps to
  large type and one thing a section for that reason.
- Whether a pointer or a drawing the partner lays over the page stays in place when the page updates.
- Whether the voice partner can draw for itself. Skydive can use the computer, so it may be able to save a file into
  `sketches/`; nobody has tried, and what it draws stands on a picture of the screen, not on the repo.
- Whether an agent notices a page reply dependably. It was seen to in one session while a watch was live (above);
  how often it fails and what other agent apps do are not known. An agent idle for about eight minutes was woken
  by a reply once, in one app, with a watch live (the reply was posted by a timer); longer than that was not tried.
- Why a button clicked after the watch had lapsed left nothing in the inbox and no status on the page, once. It
  was not the lapse: on the same page rebuilt, a click on that button with no watch is saved and shown. Between
  the picture the click was aimed from and the click, the agent had written above the buttons, which moved them
  about 560 px on a rebuilt page, and a click at the old place lands on plain text and sends nothing. That fits
  what was seen and is not proof of it. The bar at the bottom, which does not move, is the answer to it.
- Whether a partner's pen stays on the page when the page loads again, and how well a sketch said by the grid's
  numbers comes through: the board has not been drawn on with a real voice partner.
- Whether talking goes on well while a change is being built, and what the page should show of a build in progress.
- How long a useful session is, against Skydive's weekly hours and the playground's six minutes.
