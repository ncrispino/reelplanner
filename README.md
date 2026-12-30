<h1 align="center">🎬 reelplanner</h1>

<p align="center"><b>Review your coding agent's plans by watching them, not reading them.</b></p>

Your agent turns its plan into a short narrated video that stops at each open choice and asks you.
You answer on the video, and the agent updates the plan.

<img src="docs/media/system-video.gif" alt="The start of reelplanner's own overview video: a long plan becomes a short narrated video that stops at each question." width="100%">

**Works with:** Claude Code and Codex CLI, tested on macOS and Linux ([what was tested](./docs/agents.md#support)) ·
GitHub Copilot, Cursor, OpenCode, Antigravity CLI, untested ([what each needs](./docs/agents.md))

**For now, use Claude Code if you can.** Codex runs the same loop, but its videos tend to be more technical and
harder to follow. We are working on that.

## Before you try

- macOS (Homebrew) or Linux (apt), Node 22.20+ ([nodejs.org](https://nodejs.org/en/download); apt's own `nodejs`
  is older), and Python 3.10+ for the local voice. Setup may ask for sudo. Windows: not yet (WSL untested).
- About 1 GB in all: the download from GitHub (about 64 MB, mostly reelplanner's own plans and the sample videos
  it ships with), then setup's headless Chrome and a one-time 840 MB of voice and caption models.
- reelplanner sends none of your code anywhere; an optional [hosted voice](#the-voice) gets only the narration text.

## Install

The narration needs a voice, and setup installs it, so choose one first:

- **Local (the default):** free, and nothing leaves your machine. Setup downloads about 840 MB of voice and caption
  models once, and it needs Python 3.10+. On a slow machine it takes minutes per line.
- **Hosted:** nothing to download, 1–3 seconds a line, about $0.03 a minute of narration with your own OpenRouter key.
  Run `reelplanner setup --hosted-voice` in place of `reelplanner setup` below: it skips the local voice and prints
  two lines to put in `~/.reelplanner/.env` ([the voice](#the-voice) says more).

```bash
npm i -g github:ncrispino/reelplanner                                  # the `reelplanner` and `reel` commands
reelplanner setup                                                      # ffmpeg, Chrome, a local voice (--dry-run to preview)
npx skills add "$(npm root -g)/reelplanner" --skill plan-to-video -g -y   # the skill, for every agent found
```

- **In Claude Code,** [allow its commands once](./docs/agents.md#claude-code), so each step runs without a prompt.
- **Where it goes:** the skill in `~/.agents/skills`, linked into `~/.claude/skills` and other agents' folders.
  Trouble or uninstalling: [install details](./docs/reference.md#install).
- **Had it as reelplanning,** its name until October 2026? Run `npm rm -g reelplanning` first: npm will not install
  over its commands ([moving over](./docs/reference.md#install)).

### Or the skill as a plugin

In place of the third line. The first two lines are still what install the commands and their tools (the skill
installs them itself when they are missing, but running them first is quicker).

- **Claude Code,** kept up to date through `/plugin`:

  ```
  /plugin marketplace add ncrispino/reelplanner
  /plugin install reelplanner@reelplanner
  ```

- **Codex,** from the package the first line installed. Codex keeps its own copy of the plugin, so after updating
  reelplanner, run the second line again ([Codex](./docs/agents.md#codex)):

  ```bash
  codex plugin marketplace add "$(npm root -g)/reelplanner"
  codex plugin add reelplanner@reelplanner
  ```

## Quick start

Run these in a terminal, or type the quoted text into your agent's chat. They use Claude Code; in Codex it's the same
with `codex "…"` (or `$plan-to-video <plan.md>` in a session). In Copilot, Cursor and other agents, add "with the
plan-to-video skill" to the request ([what each needs](./docs/agents.md)).

**A project you already have:** in its folder, ask for the next change as a plan.

```bash
cd my-app
claude "Use reelplanner to plan adding dark mode"
```

Nothing in the project has to change first: the agent reads the code that is there and plans with its names. If
you keep a record ([ways 2 and 3](#three-ways-to-use-it)), it also maps the project's parts into `.reelplanner/`
as it plans. Two more ways in, from the same folder:

```bash
claude "Make a video of the plan in docs/plan.md"              # a plan you already wrote
claude "Make a quick video explaining how src/auth works"      # code that is already there
```

**A new project**, from an empty folder:

```bash
mkdir bakery-site && cd bakery-site && git init
claude "Use reelplanner to plan a small website for a neighborhood bakery"
```

The first time in a repo, the agent asks how much you want: just a video, or more ([three ways](#three-ways-to-use-it)).
Say "quick" in the request ("make a quick video plan for …") to skip the question and get just the video.

### How thorough

A quick video is the lightest: 1–3 minutes, and no second agent checks it. Any other video has a depth, set in your
own words: low, medium (the default) or high.

- "Rough", "a first look" or "low depth" gets low: about 2 minutes and at most 8 scenes, and no second agent
  checks it, so you see it soonest.
- "Thorough", "polished" or "high depth" gets high: two rounds of fresh agents (one new to the project, one a
  designer) watch it, and everything they find is fixed.
- Anything else is medium: a plan video's usual 3–5 minutes, and one round of checks by an agent new to the
  project.

The agent writes it as `depth:` in the video's `BRIEF.md`; ask for another depth and it changes it for the next build.

### What happens

<img src="docs/media/review-page.gif" alt="The review page: the video plays, stops at a question, an answer is picked, a comment is drawn on the frame, and the review is finished." width="100%">

<p align="center"><i>The review page on one of this repo's own plans (45 s, sped up).</i></p>

- The agent writes the plan and makes a narrated video of it, in `videos/<name>/`. Building the video takes
  minutes; how many depends mostly on the voice (see [The voice](#the-voice)).
- The video opens in your browser and stops at each open question. Pick an answer, or write your own.
- Comment on any moment, then press **Finish review** and **Send**: the review goes to the agent, which updates
  the plan. The local page saves it directly, with no file to download. A portable copy of the page (one sent to
  someone, with no server behind it) exports a review file instead, which goes back to the agent.
  - For a quick video, nothing is added to the repo: the review waits on your machine, in `~/.reelplanner/inbox/`,
    until the agent picks it up. If no agent session is waiting, tell it the review is sent.
  - Otherwise, the agent also keeps the review in a `.reelplanner/` folder in the repo (see
    [three ways](#three-ways-to-use-it)).

## Three ways to use it

1. **Just a video.** A plan video, or a video explaining code that is already there.
2. **Plus a walkthrough.** After the agent builds the plan, a walkthrough video of what was built: the change
   running. It stops at the choices the agent made on its own that you'd notice or can't easily undo, and
   lists the rest at the end.
3. **Everything recorded.** Your answers are kept in the repo and later plans must follow them. One
   overview video of the whole project is updated as changes land.

Ways 2 and 3 add a `.reelplanner/` folder to the repo (commit it). The first time in a repo, the agent asks
which way you want, unless you said "quick". To move to a fuller way later, ask the agent. [How it fits together](./docs/lifecycle.md).

## Review a change, or a pull request

See what a change does, and what the agent decided in it without asking you, instead of reading its files. Add the
skill once, then ask your agent:

```bash
npx skills add "$(npm root -g)/reelplanner" --skill align -g -y
claude "Draw PR 42 for me to review"          # or: "show me what you changed, and what you decided"
```

Keep your repo as a picture instead of a pile of files: `reelplanner align map` holds one drawing of what the code does, in
plain words, that opens box by box. A change is shown on it, before and after, and you can watch either run, draw on it, or
rewrite a box and have the agent change the code to match ([the map](./docs/align.md#the-map-the-repo-drawn-one-layer-above-the-code)).

Your agent draws the change on a page, the same page you talk code through on ([align](./docs/align.md)). Click a part to
see its code, draw on it with a pen, an arrow or a box, and ask; the agent answers or redraws it. Its own decisions are
marked in purple: keep one, or say what to do instead. The page also says which changed lines have no reason given. For a
pull request, what you keep becomes a review, sent to the agent or posted to GitHub.

A pull request needs the [GitHub CLI](https://cli.github.com), signed in, and a checkout of its repo. No video, no plan
and no setup. [More](./docs/align.md#a-change-and-what-the-agent-decided-in-it).

## Review beside your agent in the terminal

<img src="docs/media/terminal-review.gif" alt="Codex in a terminal opens a plan video's review in a split beside it; the reviewer answers the questions and presses Send; the split closes, Codex wakes with the review, rebuilds the video and opens the new version beside it." width="100%">

Ask your agent to open a video's review "beside me in the terminal". It opens in a split next to the agent. Watch,
answer, comment and press **Send**: the split closes, the agent wakes with your review and gets to work, and when
the new version is built it opens beside you again. You never leave the terminal or tell the agent it was sent.

Your agent's own permissions still apply while it works. In our Linux trial, between Send and the new version:

- **Codex,** on its default settings, asked you to approve 15 of its commands (where it keeps the review, the build
  and its checks, `git`, reopening the split); 9 in a repo set up with `reel init`, where the review is kept in the
  repo. Its "Approve for me" setting decides them for you instead.
- **Claude Code** in auto mode, with reelplanner's commands allowed ([Claude Code](./docs/agents.md#claude-code)),
  asked none.

### Set it up

Once, from your own terminal (not inside an agent), and after reading [what you allow](#security-what-you-allow).
Install [terminal-browser](https://github.com/zenbu-labs/terminal-browser), then remember the workspace:

```sh
brew install --cask terminal-browser          # macOS (Linux: curl -fsSL https://terminal-browser.sh/install | bash)
reelplanner review-setup --workspace terminal-browser                       # Claude Code and other agents
reelplanner review-setup --workspace terminal-browser --codex-allow-open    # Codex: it also opens reviews with no prompt
```

Restart Codex afterwards. Tested with Codex and Claude Code, in Ghostty on macOS and in tmux (in Ghostty) on Linux,
where the split is a new tmux pane beside the agent's.

- `reelplanner review-setup --check` checks the setup.
- `--codex-disable-open` removes Codex's rule; `--workspace browser` goes back to your ordinary browser, the default.
- With Codex, start the session with a model Codex does not mark as cyber (`codex -m <model>`). For those models,
  Codex ignores the saved rule, and you open the link yourself.

Details: [terminal review](./docs/terminal-review.md).

### Security: what you allow

- **Codex runs the opener outside its sandbox, without asking.** `--codex-allow-open` saves a Codex rule for one
  command, reelplanner's `review-open`. It reads your process list to find the Codex window (with several in one
  folder, it asks tmux which pane you are looking at), reads that window's terminal settings, and opens a local
  review page beside it. It starts no server and sends nothing.
- **Your terminal may be scripted.** On macOS, the first split asks you to let Codex (or your terminal) control
  Ghostty. That permission is broad: a program run with it can type into any Ghostty window. reelplanner uses it only
  to split, and to close its own split with Ctrl+Q after Send, but the permission is not limited to that.
- **Send wakes your agent.** The review server listens on 127.0.0.1 only, but any program running as you on this
  machine can post a "review" to it, and a waiting agent will start working on it with nobody typing. The review is
  passed as data, not as instructions, yet it still reaches your agent. Use it on a machine you trust, and stop the
  server when you are not reviewing: `reelplanner review --stop`.
- **The server runs outside the sandbox.** Starting it needs one approval in Codex: it writes its log and your
  review outside the workspace.
- **The skill adds a Stop hook in Claude Code.** Once the skill is loaded, Claude Code runs
  `reelplanner review-hook stop` at the end of each turn. It reads which review page the session opened and whether
  a `review --wait` is waiting for it, and if none is, tells the session to start one. It writes nothing but
  reelplanner's own notes, and asks for no permission.

## Case studies

Real projects built with reelplanner, each with its videos, reviews and session:
[reelplanner-case-studies](https://github.com/ncrispino/reelplanner-case-studies)
([browse them](https://ncrispino.github.io/reelplanner-case-studies/)).

- **[A Bob Dylan site](https://ncrispino.github.io/reelplanner-case-studies/bob-dylan/):** an interactive site about
  Bob Dylan's life and music, from an empty folder through four plans; seven videos, each reviewed.

## Why, and how it compares

Agents write plans faster than people can read them. A long plan gets skimmed, and the choices in it go unseen.
The original name, reelplanning, sounded like “real planning”: watching a plan makes long proposals easier to understand.

> "The output format I am most bullish on is fully custom / bespoke explainer videos generated on any arbitrary
> topic." — Andrej Karpathy, [on X](https://x.com/karpathy/status/2105819303471976479), October 2026

| | What you look at | How you respond | When |
|---|---|---|---|
| **reelplanner** | a short narrated video of the plan, with the details on a page under it | answer each open question on the video; comment on any moment | before the code, and again after it is built (the walkthrough) |
| Plan mode ([Claude Code](https://code.claude.com/docs/en/common-workflows), [Codex](https://developers.openai.com/codex/cli/slash-commands)) | the plan as text, in the chat | reply in the chat | before the code |
| [GitHub Spec Kit](https://github.com/github/spec-kit), [Kiro](https://kiro.dev/docs/specs/) | Markdown spec files | edit the files, or reply in the chat | before the code; Spec Kit's `converge` step also runs after it |
| [Plannotator](https://github.com/backnotprop/plannotator) | the plan (or a diff) as text, in a browser | highlight and comment on the text | before the code, or on its diff after |
| [Builder.io Agent-Native Plans](https://github.com/BuilderIO/agent-native/tree/main/templates/plan) | the plan as a visual document: diagrams, wireframes, code walkthroughs | comment on any part | before the code, and a recap after it |
| PR-to-video skills ([shipreel](https://github.com/theBstar/shipreel), [Covi](https://github.com/imsungbin/covi)) | a narrated video of a finished change | as on any pull request | after the code |

Spec Kit is far more widely used, and for a one-line fix or a plan you can read in a minute, text is faster.
More tools, with sources, checked October 2026: [docs/comparison.md](./docs/comparison.md).

## How it works

reelplanner is an agent skill plus two commands: `reelplanner` (setup and videos) and `reel` (the
`.reelplanner/` record). Each scene is a web page rendered with [HyperFrames](https://github.com/heygen-com/hyperframes),
pinned to one exact version so a change upstream cannot break a build ([why](./docs/reference.md#hyperframes-pinned));
everything is kept as text, so any video can be rebuilt.

This repo is planned with reelplanner: its own plans are in [`.reelplanner/plans/`](./.reelplanner/plans/).
More: [how it fits together](./docs/lifecycle.md) · [the `.reelplanner/` folder](./docs/project-dir.md) ·
[every command](./docs/reference.md) · [what works today](./docs/status.md) · [what's new](./CHANGELOG.md).

## The voice

By default the narration is made on your machine, free and private: a local voice (Kokoro) reads the script and
whisper.cpp times the captions. Nothing to sign up for, and nothing leaves your machine. It costs about 840 MB of
models, downloaded once, and needs Python 3.10+.

On a slow machine that can take minutes per line, so `reelplanner setup` times one line and tells you if it is
too slow here. If it is, or you would rather not install the local voice at all, use a hosted voice through OpenRouter:

- **Faster:** 1–3 seconds a line.
- **Nothing to install:** no voice models to download, no Python.
- **Costs** about $0.03 per minute of narration, paid with your own OpenRouter account and API key.
- **Sends** the narration text (not your code) to OpenRouter.

To switch, put these two lines in `~/.reelplanner/.env` (one file for every repo on this machine, outside any repo,
so it is never committed), then run `reelplanner narration-check` to hear a test line:

```
REELPLANNER_TTS=openrouter
OPENROUTER_API_KEY=sk-or-…
```

Once the two lines are there, setup skips the local voice and says so; `reelplanner setup --hosted-voice` skips it
even before you add them. To go back to the local voice, delete the two lines and run `reelplanner setup`.

Other providers, or a key for one repo only: [narration engines](./docs/reference.md#narration-engines).

## Contributing

Start with an [issue](https://github.com/ncrispino/reelplanner/issues) for a bug or an idea; a pull request
links the issue it fixes. Setup and tests: [CONTRIBUTING.md](.github/CONTRIBUTING.md).

Where help is most welcome:

- **The bigger ideas:** live feedback while you watch, spoken comments, a review pane inside the agent itself, and
  learning from your edits ([what's next](./docs/status.md#later-open-work-not-for-the-first-release)).
- **More agents:** making Codex's videos as clear as Claude Code's, and making it work as well in Copilot, Cursor,
  OpenCode and others ([what each needs](./docs/agents.md#open-work)).

## Where this is going

Our goal is for people and AI to work well together, with people able to follow what an agent plans and does,
and to steer it, in a form that is easier to take in than code.

As agents grow more capable, people will read less and less of the code agents write. So two things matter more
and more: understanding reliably what is happening, and giving feedback with as little friction as possible.

Video is our first step on both. We plan to keep improving each.

An experiment in the second: [align](./docs/align.md), where you talk a part of the code through with a voice model
that sees your screen, while your agent keeps a page of where your picture and the code differ.

## License

[Apache-2.0](./LICENSE). See [NOTICE](./NOTICE).
