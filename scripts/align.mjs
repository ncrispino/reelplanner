#!/usr/bin/env node
// Get a person's picture of some code and the code to agree, out loud (issue #57). The person talks with a voice
// partner, a model that hears them and sees their screen (OpenAI's Skydive, Thinking Machines' Inkling, or any
// other); the coding agent, which can read the repo, keeps one page current: each thing asked, what the person said,
// what the code does with the lines that show it, and how the two were settled. The page is the explainer, built as
// the talk goes, and its file is the record.
//
// usage: reelplanner align start ["<topic>"] [--no-browser] [--port <n>] [--repo <dir>]
//        reelplanner align open [<dir>] [--no-browser] [--port <n>]
//        reelplanner align new "<topic>" [--html] [--repo <dir>] [--slug <slug>]
//        reelplanner align serve <dir> [--port <n>] [--detach]
//        reelplanner align prompt <dir> [--partner acts|talks] [--page <url>]
//        reelplanner align check <dir> [--done]
//        reelplanner align change [<dir>] [--base <ref> | --pr <number | URL>] [--repo <dir>]
//        reelplanner align map [<dir>] [--out <file.html> | --take <dir> | --quiz <file.html> [--at <box>]] [--repo <dir>]
//        reelplanner align record <dir> [--case <name>]
//        reelplanner align say <dir> "<words>" [--to <note number>] [--at <box>]
//        reelplanner align canon [--repo <dir>]
//        reelplanner align pin <dir> [--box <box>] [--accept <path:from-to>=<code>]…
//        reelplanner align inbox <dir> [--wait <seconds>] [--keep]
//   start   a blank surface, from "let's make a new one" to a page to hand over: makes
//           .reelplanner/align/<date>-surface/page.html (a free page holding one empty board), serves it as
//           `serve --detach` does, opens it in the browser, and prints its address and the line that gives it to
//           the coding agent (`Align: take <dir>`), which the page shows too. A topic in quotes names it.
//   open    a session's page in the browser again: the one named, or the newest in this repo. It uses the server
//           already running for that session, or starts one. --no-browser (or RP_NO_BROWSER=1) only prints the address.
//   new     make .reelplanner/align/<date>-<slug>/align.md (its format is at the top of the file) and print the folder.
//           The repo needs no `reel init`.
//   serve   the page, on this machine only (127.0.0.1): it follows align.md and the files it points at, and brings the
//           section that just changed into view. --detach leaves it running and prints its address and process id; it
//           stops by itself three hours after the last change.
//   prompt  what to say or paste to the voice partner to start: the rules of the session. --partner acts: it can use
//           the computer, so it types to the agent itself; talks: it only sees and speaks, so it tells the person what
//           to type. With neither, the prompt covers both.
//   change  put a change on a session's page: this checkout's work since it left the default branch, or --base, with what
//           is not committed; or a pull request, with --pr, fetched and not checked out. With no <dir>, on a new page.
//           Again, it brings the change up to date. It prints the files, riskiest first, and the choices a pull request
//           tells of itself, and makes decisions.md, where the agent writes what it decided (docs/align.md).
//   check   ✗ a claim about the code with no lines, an at: the repo does not hold, a gap with no status, a settled
//           gap that does not say how. --done also fails while a gap is open, a question waits, or there is no Summary,
//           and while lines the record names are not pinned.
// A section can also show a drawing (`- show: <file in the session's folder>`: .svg, an image, or .html), marked with
// the at: lines it is drawn from or as an unchecked sketch; and hold a change the person asked for (`- want:`,
// `- build: planned|building|built`). A file saved in the folder's sketches/ is shown with no line in align.md.
// new --html makes page.html instead: the page is any HTML the agent writes, with <rp-code at="path:from-to"> read
// from the repo and data-status, data-build and id="summary" marking where things stand (the file's top says how).
// map     the repo's map, .reelplanner/canon/map.json: one drawing of what the code does, which a person opens box by box,
//         watches run, draws on and edits, and which `change` shows a change on, before and after. --out writes a map's
//         page as one file that opens with no server (it holds the code it shows);
//         --take makes what was drawn for a change the repo's map, once the change is in this checkout.
// record  runs what the session's flow.json says, on the code before its change and after it (or on the code as it is), each
//         from an empty home folder of its own, and keeps what really happened in run.json: what was printed, the files on
//         disk, what a browser showed. The page then shows that run (docs/align.md, "A real run"). flow-<name>.json is
//         another case; --case runs one of them. It runs the change's own
//         code on this machine, so for a pull request from someone else, read it first.
// say     the agent's answer on a map's page: to the note numbered --to, at the box --at.
// canon makes .reelplanner/canon/page.html: the one page of what is true of this repo's code, kept across sessions
//         (a session's page is scratch). On it, and on any free page, data-at="path:from-to" on an element names the
//         lines what it says stands on, and data-step marks the elements to walk through (Play, arrow keys).
// pin     after the agent has checked what the record says against the lines it names: writes beside each name (data-at,
//         <rp-code>, an at: in align.md) hashes of those lines and of three lines on each side. When the same lines
//         move, the page and check follow them and pin writes the new numbers. When they changed, are in more than one
//         place or among other code, or the pin is damaged or for other numbers, nothing is guessed: the page says so
//         and check fails. pin leaves those as they are and shows each: what is said of it, what is there now, and the
//         --accept that pins it. --accept takes one name and the code of what was shown, and is refused when the lines
//         are not those any more; give it again for each one that was read. It says nothing of code further off.
// inbox   what the person clicked or typed on the page since the agent last read (a button with data-reply, or the
//         box under the page): printed once and then shown on the page as read. --wait <seconds> waits for the
//         next one; --keep leaves them unread. The page says "sent" when the server has it and "read" when this
//         command has printed it; nothing reaches the agent until it runs this. While it waits, the page's bar says
//         the inbox is watched (inbox.watch in the session's folder); when no wait is running it tells the person
//         to say it in the agent's chat. That is about delivery: the page never says the agent saw a reply.
// On a free page, <svg class="dg board" data-board viewBox="0 0 1200 600"> is a board: the page lays a grid over it,
// numbered every 100, so a sketch can be said aloud and rebuilt as shapes at those numbers.
// An at with no line numbers (at="src/upload.js") shows the whole file, up to 1500 lines, in a box that scrolls.
// The code is never copied into align.md: `- at: <path>:<from>-<to>` names lines and the page reads them from the
// repo. A key, a password or an email address in those lines is masked on the page.
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync, readdirSync, createReadStream } from "node:fs";
import { join, resolve, relative, basename, dirname } from "node:path";
import { createServer } from "node:http";
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { ROOT, rpDirOf, repoRoot, serverUp, realPath } from "./lib/env.mjs";
import { slugOf, repoTop } from "./lib/explainer.mjs";
import { loadAlign, checkAlign, tally, mainHtml, pageHtml, STATUSES, BUILDS, readShown, pinSession, readInbox, addReply, takeInbox, markRead, MAX_REPLY,
  startWatch, endWatch, readWatch, markServing, endServing, servingPort, surfaceHtml, BOARD, sessionId, loadChange } from "./lib/align.mjs";
import { casesIn, readFlow, record, runFile } from "./lib/align-run.mjs";
import { DECISIONS, decisionsFile, filesIn, isHere, localChange, pullChange, putChange, readChanges, toldBy } from "./lib/align-change.mjs";
import { TIERS } from "./lib/align-review.mjs";
import { changeRoutes, cspOf, sentReview } from "./lib/align-routes.mjs";
import { NEW_MAP, canonMap, checkMap, isMap, loadMap, boxesOf, mapData, mapFiles, mapPage, pinMap, readTalk, sayOn, shownBy, quiz } from "./lib/align-map.mjs";

const args = process.argv.slice(2);
const VALUED = new Set(["--repo", "--slug", "--date", "--port", "--partner", "--page", "--wait", "--accept", "--base", "--pr", "--box", "--at", "--to", "--out", "--take", "--quiz", "--case"]);
const flag = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] ? args[i + 1] : null; };
const has = (n) => args.includes(`--${n}`);
const die = (m) => { console.error(`✗ align: ${m}`); process.exit(1); };
const [cmd, target] = args.filter((a, i) => !a.startsWith("--") && !VALUED.has(args[i - 1]));
const rel = (p) => relative(process.cwd(), p) || ".";
const DEFAULT_PORT = 4747, IDLE_MS = 3 * 60 * 60 * 1000;

/** The session folder named on the command line, and the repo it is in. */
function session() {
  if (!target) die(`usage: reelplanner align ${cmd} <dir>   (the folder \`align new\` made)`);
  const dir = resolve(target);
  if (!existsSync(join(dir, "align.md")) && !existsSync(join(dir, "page.html")) && !isMap(dir)) die(`${target}: no align.md or page.html there (reelplanner align new "<topic>" makes one)`);
  return { dir, repo: repoRoot(dir) };
}

/** What a free page's file starts with: how the agent writes it. Left out of what is shown. */
function freeHead(dir) {
  return `<!-- The page of this session: everything under here is shown, and the page loads again when you save.
Write any HTML: drawings (inline <svg>), tables, scripts, your own <style>. Two things are kept exact:

  <rp-code at="path/in/repo.js:41-44" mark="42"></rp-code>
      Code is never typed here: this is replaced by those lines read from the repo (at most 40; mark colours lines).
  data-status="${Object.keys(STATUSES).join(" | ")} | waiting"
      on the element (a <section>) holding one thing the person said and what the code does; waiting is a question
      they have not answered. data-build="${Object.keys(BUILDS).join(" | ")}" marks a change they asked for.
      A <section data-status> shows its state beside its <h2>.
  id="summary" on what you write when nothing is open.  data-new on the one element to bring into view.
  data-reply="Use a queue"   on a <button>: a click sends that choice to you. Put the buttons of one question in an
      element with data-pivot="<the question, short>", so the choice says what it answers; the page also shows the
      last question's buttons in the bar at the bottom of the window, where they do not move when you write. The
      person can also type a direction in that bar, and a direction typed with some of the page's text selected
      comes to you as a comment about that text. None of it reaches you by itself: run
      \`reelplanner align inbox ${rel(dir)} --wait 600\` to get the next one. While that command waits the bar says
      a reader is waiting; when none is, it tells the person to say it in your chat. The bar never says you saw a
      reply: show that yourself, in chat and by changing the page.
      An option is an intention, not code: say on the page what choosing it would lead to.
  <svg class="dg board" data-board viewBox="0 0 ${BOARD.w} ${BOARD.h}">   a board: the page lays a faint grid over it,
      numbered every 100 along the top and the left, so a place can be said aloud ("a box from 200,100 to 500,220").
      Rebuild what you are told as plain shapes at those numbers, each with an id so it can be named, moved or taken
      away: <rect id="queue" x="200" y="100" width="300" height="120" rx="12">, <text x="350" y="165">Queue</text>,
      <path id="q-to-worker" d="M500 160 L700 160">. What is drawn from a description is a sketch: say so under it,
      until you have tied it to lines with <rp-code> or data-at.

The page's own look is there to use, so write plain elements and let it style them: each <section> is a card,
its <h2> numbered; .eye (a small line over a title) .ask (a question) .pair (two <div>s, each an <h3> and a <p>:
what they said, what the code does) .note .flow (an <ol>; li.mark) .settled; .stms holding .stm lines (statements,
each ending in a <code>file:line</code>). A drawing is an inline <svg class="dg" viewBox="0 0 900 150"> of
<rect rx="12">, <text>, <line>, <path> (class hd: an arrow head, bar: a filled bar, thick: a heavy line, hot: the
one part to look at; text sm: small, st: from its left): it takes the page's colours in light and dark. A file saved in this folder is at files/<name> (.svg, images, .html).
Check with: reelplanner align check ${rel(dir)} -->
`;
}

if (cmd === "new" || cmd === "start") {
  // start is new for a blank surface, served and opened: one command from "let's make a new one" to a page to hand over
  const surface = cmd === "start";
  if (!target && !surface) die('usage: reelplanner align new "<topic>" [--repo <dir>] [--slug <slug>]');
  const repo = repoTop(resolve(flag("repo") || process.cwd())) || die("not inside a git repo: the page shows a repo's code");
  const date = flag("date") || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) die(`--date ${date}: a day as yyyy-mm-dd`);
  const slug = (flag("slug") || (target ? slugOf(target) : "surface")).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "align";
  const base = join(rpDirOf(repo), "align");
  let name = `${date}-${slug}`; for (let i = 2; existsSync(join(base, name)); i++) name = `${date}-${slug}-${i}`;
  let head = ""; try { head = execFileSync("git", ["-C", repo, "rev-parse", "--short=12", "--verify", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { /* no commit yet: the page shows the files as they are */ }
  const topic = (target || "Untitled").replace(/\s+/g, " ").trim().replace(/^./, (c) => c.toUpperCase());
  const dir = join(base, name);
  mkdirSync(dir, { recursive: true });
  if (surface) {
    // a blank surface: a free page holding one empty board, served and opened, with the line that hands it to the agent
    const hand = `Align: take ${relative(repo, dir)}`;
    writeFileSync(join(dir, "page.html"), freeHead(dir) + surfaceHtml({ topic, meta: [date, head ? `at commit ${head}` : ""].filter(Boolean).join(" · "), hand }));
    console.log(`✓ ${rel(dir)}/page.html   a blank surface`);
    const url = await served(dir);
    const opened = openBrowser(url);
    console.log(`Page: ${url}${opened ? "   (opened in the browser)" : ""}
To start, give the coding agent this line in its message box:
  ${hand}
  later: reelplanner align open ${rel(dir)}     the same page again, after a restart too`);
    process.exit(0);
  }
  if (has("html")) {
    // one free page: the agent writes any HTML; code is named, not typed, and where things stand is marked
    writeFileSync(join(dir, "page.html"), freeHead(dir) + `<header><p class="eye">A session · scratch</p><h1>${topic.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c])}</h1><p class="meta">${[date, head ? `at commit ${head}` : ""].filter(Boolean).join(" · ")}</p></header>
<p class="empty">Nothing here yet. Say how you think this part works, or what you want changed.</p>
`);
    console.log(`✓ ${rel(dir)}/page.html
  next: reelplanner align serve ${rel(dir)} --detach     the page (give its address to the person)
        reelplanner align prompt ${rel(dir)}             what starts the voice partner`);
    process.exit(0);
  }
  writeFileSync(join(dir, "align.md"), `# ${topic}
${head ? `- commit: ${head}\n` : ""}- started: ${date}

<!-- One section per thing shown, asked or disagreed on; the page follows this file as you save it.

## <a short title>
- ask: <a question for the person: put it here BEFORE the answer, so they commit first>
- said: <what they said, in their words>
- code: <what the code does, a sentence or two>
- at: <path>:<from>-<to>        (the lines that show it; any number of at: lines; at most 40 lines each)
- flow: A -> B -> *C* -> D      (a row of boxes; *…* marks where the gap is)
- show: <file>                  (a drawing you saved in this folder: .svg, an image, or .html with a height after it;
                                 with at: lines in the section it reads "Drawn from …", with none "A sketch")
- want: <a change they asked for, in their words>
- build: planned                (${Object.keys(BUILDS).join(" | ")}; built needs the at: lines that were written)
- status: open                  (${Object.keys(STATUSES).join(" | ")})
- settled: <how the two of you left it>
Any other line is a note.

A section with no said: and no ask: is a picture of how something works. When nothing is open, add \`## Summary\`.
Never paste code here: an at: line shows it, read from the repo. Check with: reelplanner align check ${rel(dir)} -->
`);
  console.log(`✓ ${rel(dir)}/align.md
  next: reelplanner align serve ${rel(dir)} --detach     the page (give its address to the person)
        reelplanner align prompt ${rel(dir)}             what starts the voice partner`);
  process.exit(0);
}

if (cmd === "change") {
  // a change on a page: the work in this checkout, or a pull request
  const repo = target ? session().repo : repoTop(resolve(flag("repo") || process.cwd())) || die("not inside a git repo");
  let dir = target ? resolve(target) : null, change;
  if (flag("pr") && flag("base")) die("--pr or --base: a pull request is measured from its own base");
  if ((has("pr") && !flag("pr")) || (has("base") && !flag("base"))) die("--pr <number | URL>, --base <ref>");
  try { change = flag("pr") ? await pullChange(repo, flag("pr")) : localChange(repo, flag("base") || (dir && readChanges(dir).find((c) => c.id === "here")?.base) || null); } catch (e) { die(e.message); }
  if (!dir) {
    const date = new Date().toISOString().slice(0, 10), base = join(rpDirOf(repo), "align"), slug = change.number ? `pr-${change.number}` : slugOf(change.branch || "change") || "change";
    let name = `${date}-${slug}`; for (let i = 2; existsSync(join(base, name)); i++) name = `${date}-${slug}-${i}`;
    dir = join(base, name); mkdirSync(dir, { recursive: true });
    // a repo that has a map shows its changes on it (lib/align-map.mjs)
    const onMap = has("map") || existsSync(canonMap(repo));
    const esc = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
    if (!onMap) writeFileSync(join(dir, "page.html"), freeHead(dir) + `<header><p class="eye">${change.number ? `Pull request ${change.number} · by ${esc(change.author)}` : "A change"}</p><h1>${esc(change.title || change.branch || "What changed here")}</h1></header>
<rp-decisions></rp-decisions>
`);
  }
  // what was built here and then opened as a pull request is one change, not two
  putChange(dir, change, { replaces: change.number && isHere(repo, change) ? "here" : null });
  if (!existsSync(decisionsFile(dir))) writeFileSync(decisionsFile(dir), DECISIONS);
  if (isMap(dir)) {
    // the map as the change leaves it: the change's own when it brings one, else the agent draws it from this copy
    const { map, before } = loadMap(dir, repo), canon = canonMap(repo), brings = change.number && map && before && JSON.stringify(map) !== JSON.stringify(before);
    if (change.number && !brings && !existsSync(join(dir, "map.json"))) writeFileSync(join(dir, "map.json"), before ? JSON.stringify(before, null, 1) : existsSync(canon) ? readFileSync(canon) : NEW_MAP(change.title));
    if (!before && !existsSync(join(dir, "before.json"))) writeFileSync(join(dir, "before.json"), existsSync(canon) ? readFileSync(canon) : NEW_MAP(change.title));
    if (!existsSync(join(dir, "walk.json"))) writeFileSync(join(dir, "walk.json"), `${JSON.stringify({ says: "", stops: [] }, null, 2)}\n`);
  }
  const files = filesIn(repo, change), told = toldBy(repo, change), n = (k) => files.reduce((t, f) => t + f[k], 0);
  console.log(`✓ ${rel(dir)}: ${change.number ? `pull request ${change.number}, ${JSON.stringify(change.title)}, at ${change.head.slice(0, 12)}` : `the work here since ${change.base.slice(0, 12)}`} · ${files.length} files, +${n("add")} -${n("del")}`);
  for (const t of [1, 2, 3]) {
    const fs = files.filter((f) => f.tier === t);
    if (fs.length) console.log(`\n${TIERS[t]}\n${fs.map((f) => `  +${f.add} -${f.del}\t${f.path}${f.why.length ? `   (${f.why.map((w) => `${w.half}: ${w.says}`).join("; ")})` : ""}`).join("\n")}`);
  }
  if (told.length) console.log(`\nChoices it tells of itself (there are always more):\n${told.map((t) => `  - ${t}`).join("\n")}`);
  console.log(`
  its code on the page: ${change.number ? `<rp-code at="@pr/${change.number}:path:3-9">, and @pr/${change.number}/base:path:3-9 for how it was` : `<rp-code at="path:3-9">, and @${change.base.slice(0, 12)}:path:3-9 for how it was`}
  next: write ${rel(decisionsFile(dir))}, ${isMap(dir) ? `draw the change in ${change.number ? "map.json (and before.json as it was, when it is there)" : rel(canonMap(repo))}, say in walk.json what each box's change means` : "draw the change in page.html"}, then reelplanner align check ${rel(dir)}
        reelplanner align open ${rel(dir)}     the page`);
  process.exit(0);
}

if (cmd === "canon") {
  // the one page of what is true of this repo's code, kept across sessions: a free page whose claims are pinned
  const repo = repoTop(resolve(flag("repo") || process.cwd())) || die("not inside a git repo");
  const dir = join(rpDirOf(repo), "canon"), file = join(dir, "page.html");
  if (existsSync(file)) { console.log(`✓ ${rel(dir)}/page.html   (it was there)`); process.exit(0); }
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, `<!-- The canon: what is true of this repo's code, condensed, on one page. A session's page is scratch; what a
session settles is written here, and this is what the next session starts from. Any HTML, as on a session's page
(<rp-code at="path"> or at="path:from-to" shows code read from the repo; files/<name> is a file in this folder,
a video included).

  data-at="src/a.js:10-24 src/b.js:3"   on any element: the lines what it says stands on. Every statement about
      the code has one. After you have read those lines and found the statement true, run
      \`reelplanner align pin ${rel(dir)}\`: it writes data-seen, which finds those lines again when they
      move. When they change, the page marks the statement and \`align check\` fails until you read them again,
      correct it, and accept it as pin shows.
  data-step="1" (2, 3 …)   on the elements to walk through in order: the page gets Play and arrow keys, one step
      lit at a time. data-seconds="6" holds a step longer.

Keep it short: purpose, the parts, each path through them, what must always hold. One statement a line:
<div class="stms"><p class="stm" data-step="1" data-at="src/a.js:3-5">A failed part is tried again.<code>a.js:3</code></p></div>,
under a drawing of the path (<svg class="dg">; the classes are listed at the top of a session's page.html). -->
<header><p class="eye">The canon · kept between sessions</p><h1>How this code works</h1><p class="meta">Each statement is checked against the lines it names.</p></header>
<p class="empty">Nothing here yet.</p>
`);
  console.log(`✓ ${rel(dir)}/page.html
  next: reelplanner align serve ${rel(dir)} --detach     the page; a session's page links to it too
        reelplanner align pin ${rel(dir)}                after checking what it says against the lines it names`);
  process.exit(0);
}

if (cmd === "record") {
  // what the code really does, before and after: run, and kept
  if (!target) die("which one? reelplanner align record <dir>"); const { dir, repo } = session(); if (!isMap(dir)) die(`${rel(dir)}: no map there: a run is shown on a map's page (\`align map\`, \`align change\`)`);
  const change = readChanges(dir)[0] || null; console.log(`running ${change ? "the code before the change, then the code after it" : "the code as it is"}`);
  const all = casesIn(dir), only = flag("case") ? all.filter((n) => n === flag("case")) : all; if (!only.length) die(flag("case") ? `no flow-${flag("case")}.json in ${rel(dir)}` : `${rel(dir)}: no flow.json: say what to run and what to watch (docs/align.md, "A real run")`);
  for (const name of only) { if (all.length > 1) console.log(readFlow(dir, name).title || name); try { await record(dir, repo, change, { say: console.log, name }); } catch (e) { die(e.message); } console.log(`✓ ${rel(runFile(dir, name))}   ${Math.round(statSync(runFile(dir, name)).size / 1024)} KB`); }
  console.log(`  read what each step did against what flow.json says of it, then: reelplanner align check ${rel(dir)}`); process.exit(0);
}

if (cmd === "map") {
  // the repo's canonical page: one drawing of what its code does
  const repo = repoTop(resolve(flag("repo") || process.cwd())) || die("not inside a git repo"), file = canonMap(repo), dir = dirname(file);
  if (flag("out")) {
    // a map, or a change on it, as one file to open anywhere
    const from = target ? session().dir : dir; if (!isMap(from)) die(`${rel(from)}: no map there`);
    const page = mapPage(readFileSync(join(ROOT, "templates", "align", "map.html"), "utf8"), from, repo, { alone: true });
    writeFileSync(resolve(flag("out")), page); console.log(`✓ ${flag("out")}   ${Math.round(page.length / 1024)} KB: it holds code from this repo, so mind who gets it`); process.exit(0);
  }
  if (flag("quiz")) {
    // the swap test: the drawings without their names, and which is which in a file of its own
    const from = target ? session().dir : dir, out = resolve(flag("quiz")), q = quiz(readFileSync(join(ROOT, "templates", "align", "map.html"), "utf8"), from, repo, { at: flag("at") ?? null });
    if (!q.count) die(`${rel(from)}: ${q.errors[0] || "no drawings there: give its steps a `look`"}`);
    const key = `${out.replace(/\.html$/, "")}.key.json`; writeFileSync(out, q.html); writeFileSync(key, `${JSON.stringify(q.key, null, 2)}\n`);
    console.log(`✓ ${flag("quiz")}   ${q.count} drawings without their names\n  give it to a reader who has not seen the map, and ask which drawing is which step\n  answers: ${rel(key)}. A drawing they put with another step has to say more of what its own step does`); process.exit(0);
  }
  if (flag("take")) {
    // a change that has landed: what was drawn for it is now what is so
    const from = resolve(flag("take")), { map, change } = loadMap(from, repo); if (!existsSync(join(from, "map.json")) || !map) die(`${flag("take")}: no map.json there to take`);
    const code = mapData(from, repo).code, off = boxesOf(map).flatMap((b) => (code[b.path] || []).filter((c) => !c.error && !existsSync(join(repo, c.file))).map((c) => c.file));
    if (change && off.length) die(`this checkout has no ${[...new Set(off)].slice(0, 3).join(", ")}: take a change's map once the change is here`);
    mkdirSync(dir, { recursive: true }); writeFileSync(file, readFileSync(join(from, "map.json")));
    console.log(`✓ ${rel(file)}: as drawn in ${flag("take")}\n  next: reelplanner align check ${rel(dir)}`); process.exit(0);
  }
  const had = existsSync(file); if (!had) { mkdirSync(dir, { recursive: true }); writeFileSync(file, NEW_MAP(basename(repo))); }
  console.log(`✓ ${rel(file)}${had ? "   (it was there)" : ""}
  next: draw it (the format is in skills/align/SKILL.md, "The map"), then reelplanner align check ${rel(dir)}
        reelplanner align open ${rel(dir)}     the page`);
  process.exit(0);
}

if (cmd === "say") {
  // the agent, on the page: an answer to a note, or the next box to look at
  const { dir, repo } = session(), says = args.filter((a, i) => !a.startsWith("--") && !VALUED.has(args[i - 1]))[2];
  if (!isMap(dir)) die(`${target}: only a map's page shows what you say; on another page, write it in the page`);
  if (!says) die('usage: reelplanner align say <dir> "<words>" [--to <note number>] [--at <box>]');
  if (flag("at") && !boxesOf(loadMap(dir, repo).map).some((b) => b.path === flag("at"))) die(`--at ${flag("at")}: no such box`);
  if (flag("to") && !readInbox(dir).replies.some((r) => r.n === Number(flag("to")))) die(`--to ${flag("to")}: no note with that number`);
  sayOn(dir, { says, to: Number(flag("to")) || null, at: flag("at") }); console.log("✓ on the page"); process.exit(0);
}

if (cmd === "inbox") {
  // what was clicked or typed on the page since the agent last read: printed once, then counted as read
  const { dir } = session(), wait = has("wait") ? Number(flag("wait")) || 0 : 0, until = Date.now() + wait * 1000;
  if (has("wait") && !(wait > 0 && wait <= 3600)) die("--wait <seconds>: from 1 to 3600");
  // while it waits, the page is told a reader is here (inbox.watch): that is what lets it say "answer here" or
  // "say it in chat". The mark ends with the wait, however the wait ends.
  let again = true;
  if (wait) {
    startWatch(dir, until);
    process.on("exit", () => endWatch(dir, { again }));
    for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => { again = false; process.exit(130); });
  }
  // A reader nobody is listening to must not take a reply: it would show as read, and reach no one. So the wait
  // ends, taking nothing, when the command that started it has gone (an agent's app stopping a background watch
  // can leave this process behind); and a reply counts as read only once it has been written out.
  const parent = process.ppid, orphaned = () => process.ppid !== parent;
  let fresh = takeInbox(dir, { keep: true });
  while (!fresh.length && Date.now() < until && !orphaned()) { await new Promise((r) => setTimeout(r, 500)); fresh = takeInbox(dir, { keep: true }); }
  if (wait && orphaned()) { again = false; process.exit(0); }
  const total = readInbox(dir).replies.length;
  const out = fresh.map((r) => `#${r.n} ${r.kind === "choice" ? "chose" : "typed"}${r.about ? ` · about "${r.about}"` : ""} · ${JSON.stringify(r.value)}   (${r.at})\n${r.decision ? `   ${r.decision.answer ? "their answer to" : "a question about"} decision ${r.decision.id} in decisions.md${r.decision.answer === "adjust" ? ": make the change, then correct its row, and they are asked again" : ""}\n` : ""}${r.mark?.at ? `   its code: ${r.mark.at}\n` : ""}${r.mark?.picture ? `   the drawing with the mark on it: ${join(dir, "marks", r.mark.picture)}\n` : ""}${sentReview(dir, r)}`).join("")
    + (fresh.length ? `✓ ${rel(dir)}: ${fresh.length} new from the page${has("keep") ? " (left unread)" : ", now shown there as read"} · ${total} in all` : `· ${rel(dir)}: nothing new from the page${wait ? ` in ${wait} s` : ""} · ${total} in all`) + "\n";
  process.stdout.on("error", () => { again = false; process.exit(1); });   // nobody at the other end: nothing is marked read
  await new Promise((done) => process.stdout.write(out, (err) => { if (!err && fresh.length && !has("keep")) markRead(dir, fresh[fresh.length - 1].n); done(); }));
  process.exit(0);
}

if (cmd === "open") {
  // the page of a session that exists, in the browser: the one named, or the newest in this repo. A page already
  // being served is used as it is; otherwise a server is started for it.
  let dir = target ? session().dir : null;
  if (!dir) {
    const repo = repoTop(resolve(flag("repo") || process.cwd())) || die("not inside a git repo");
    const base = join(rpDirOf(repo), "align"), when = (d) => Math.max(...["page.html", "align.md", "map.json", "change.json"].map((f) => { try { return statSync(join(base, d, f)).mtimeMs; } catch { return 0; } }));
    const all = existsSync(base) ? readdirSync(base).filter((d) => when(d) > 0).sort((a, b) => when(b) - when(a)) : [];
    if (!all.length) die('no session in this repo yet: reelplanner align start   makes a blank one');
    dir = join(base, all[0]);
  }
  const url = await served(dir);
  const opened = openBrowser(url);
  console.log(`Page: ${url}${opened ? "   (opened in the browser)" : ""}   the page for ${rel(dir)}
  to hand it to the coding agent: Align: take ${relative(repoRoot(dir), dir)}`);
  process.exit(0);
}

if (cmd === "pin") {
  const { dir, repo } = session();
  const accept = args.flatMap((a, i) => a === "--accept" ? [args[i + 1] || ""] : a.startsWith("--accept=") ? [a.slice(9)] : []).map((a) => { const m = /^(.+)=([0-9a-f]{6})$/.exec(a); return m ? { ref: m[1], code: m[2] } : die(`--accept ${a}: <path>:<from>-<to>=<code>, as \`align pin ${rel(dir)}\` shows it`); });
  if (has("changed")) die("there is no --changed: `align pin <dir>` shows each place that changed and how to accept it");
  if (isMap(dir)) {
    if (readChanges(dir).length) die("a change's map is not pinned: `align map --take <dir>` makes it the repo's once the change is in, and that one is");
    const p = pinMap(dir, repo, { only: flag("box") }); for (const m of p.cannot) console.log(`△ ${m}`);
    console.log(`✓ ${rel(dir)}: ${p.seen} places read${flag("box") ? ` in ${flag("box")}` : ""}`); process.exit(0);
  }
  const p = pinSession(dir, repo, { accept }), show = (r) => r.error ? `      (${r.error})` : r.lines.map((l, i) => `      ${String(r.from + i).padStart(5)}  ${l}`).slice(0, 40).join("\n") + (r.covered ? "\n      (part of this is masked here: read the file itself)" : "");
  for (const m of p.moved) console.log(`· ${m}`);
  for (const { r, owner } of p.accepted) console.log(`! accepted: ${r.ref}, for ${owner}, is now pinned to\n${show(r)}`);
  for (const { r, owner } of p.held) console.log(`${r.pin.note ? "△" : "✗"} ${r.ref}, for ${owner}: ${r.pin.note || (r.pin.state === "changed" ? "changed since it was pinned" : r.pin.why)}${r.pin.at?.length ? ` (those lines are at ${r.pin.at.join(", ")})` : ""}. There now:\n${show(r)}\n${r.error || r.hides ? "      name other lines for it" : `      if what is said of it holds for exactly this: reelplanner align pin ${rel(dir)} --accept '${r.ref}=${r.code}'`}`);
  for (const m of p.bad) console.log(`✗ ${m}`);
  const left = p.held.filter((h) => !h.r.pin.note).length, wrong = left + p.bad.length;
  console.log(p.refused ? `✗ ${rel(dir)}: nothing was written` : `${wrong ? "✗" : "✓"} ${rel(dir)}: ${p.pinned} pinned for the first time, ${p.moved.length} with new numbers, ${p.accepted.length} accepted${left ? `, ${left} left as they were: read each, and correct or accept it` : ""}`);
  process.exit(wrong ? 1 : 0);
}

if (cmd === "check") {
  const { dir, repo } = session(), done = has("done");
  if (isMap(dir)) {
    const problems = checkMap(dir, repo, { done }), failed = problems.filter((p) => p.level === "✗").length, d = mapData(dir, repo);
    for (const p of problems) console.log(`${p.level} ${p.where}: ${p.msg}`);
    const beside = d.beside.reduce((n, b) => n + b.lines, 0), state = `${boxesOf(d.map).length} boxes${d.change ? ` · ${d.change.total} changed lines: ${d.drawn} in the drawing, ${beside} beside it, ${d.loose.lines} in neither` : ""}`;
    console.log(failed ? `✗ ${rel(dir)}: ${failed} to fix · ${state}` : `✓ ${rel(dir)}: ${state}${done ? " · done" : ""}`); process.exit(failed ? 1 : 0);
  }
  const model = loadAlign(dir, repo), problems = checkAlign(model, { done }), t = tally(model);
  for (const p of problems) console.log(`${p.level} ${p.where}: ${p.msg}`);
  const failed = problems.filter((p) => p.level === "✗").length;
  const state = `${t.open} open, ${t.waiting} waiting for an answer, ${t.settled} settled, ${t.matched} matched`;
  console.log(failed ? `✗ ${rel(dir)}: ${failed} to fix · ${state}` : `✓ ${rel(dir)}: ${state}${done ? " · done" : ""}`);
  process.exit(failed ? 1 : 0);
}

if (cmd === "prompt") {
  const { dir, repo } = session(), model = isMap(dir) ? { topic: loadMap(dir, repo).map?.title } : loadAlign(dir, repo), partner = flag("partner");
  if (partner && !["acts", "talks"].includes(partner)) die(`--partner ${partner}: acts (it can use the computer) or talks (it only sees and speaks)`);
  const relay = {
    acts: "Type it into the terminal where the agent is, then wait for the page to change before you go on: the agent can take a minute.",
    talks: "You cannot type for me, so tell me the one line to give the agent and I will type it; then wait for the page to change before you go on.",
  }[partner] || "If you can use my computer, type it into the terminal where the agent is; if you cannot, tell me the one line to give the agent. Either way, wait for the page to change before you go on: the agent can take a minute.";
  const page = flag("page") ? `at ${flag("page")}` : "open in my browser";
  console.log(readFileSync(join(ROOT, "templates", "align", "partner-prompt.md"), "utf8")
    .replace("{{topic}}", () => model.topic || "this part of the code").replace("{{page}}", () => page).replace("{{relay}}", () => relay).trimEnd());
  process.exit(0);
}

if (cmd === "serve") {
  const { dir: here, repo } = session();
  const want = flag("port") ? Number(flag("port")) : null;
  if (flag("port") && !(want > 0 && want < 65536)) die(`--port ${flag("port")}: a port number`);
  if (has("detach")) {
    // the same command without --detach, left running; this one waits for it to answer and prints where it is
    const port = want || await freePort(DEFAULT_PORT);
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "serve", here, "--port", String(port)], { detached: true, stdio: "ignore" });
    child.unref();
    try { await serverUp(port, { child, timeout: 15000, path: "/main" }); } catch (e) { die(`the page did not start on port ${port}: ${e.message}`); }
    console.log(`✓ http://127.0.0.1:${port}/   the page for ${rel(here)} (process ${child.pid}; it stops three hours after the last change, or: kill ${child.pid})`);
    process.exit(0);
  }
  const template = readFileSync(join(ROOT, "templates", "align", "page.html"), "utf8");
  const canonDir = join(rpDirOf(repo), "canon"), hasCanon = () => resolve(here) !== resolve(canonDir) && (existsSync(join(canonDir, "page.html")) || isMap(canonDir));
  const modelIn = (dir) => { try { return loadAlign(dir, repo); } catch (e) { return { topic: "align.md cannot be read", meta: {}, sections: [], sketches: [], files: [join(dir, "align.md"), join(dir, "page.html")], error: e.message }; } };
  const mapHtml = readFileSync(join(ROOT, "templates", "align", "map.html"), "utf8");
  const routes = changeRoutes(here, repo);
  const clients = new Set(), served = sessionId(here, { make: true });
  // the folder can be deleted, and another made in its place, while this runs: it is then not this session any more
  const mine = () => sessionId(here) === served;
  const server = createServer((req, res) => {
    let path = new URL(req.url, "http://x").pathname, dir = here, nav = null;
    // which session is at this address, on every answer: a tab left from another one that had this port can tell
    if (!mine()) return res.writeHead(410, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ error: "this session's folder is gone, or another was made in its place" }));
    res.setHeader("x-align-session", served);
    const json = (status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
    // Only this page may send, or read the code and the review of a pull request: a request another site's page makes
    // carries that site's Origin, or its own name for this address, and is refused.
    const origin = req.headers.origin, host = req.headers.host || "", ownPage = /^(127\.0\.0\.1|localhost):\d+$/.test(host) && (!origin || origin === `http://${host}`);
    const answer = (r) => { if (!r) return json(404, { error: "no such page" }); if (r.json) return json(r.status || 200, r.json); const nonce = randomBytes(12).toString("base64"); res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...(r.csp ? { "content-security-policy": cspOf(nonce) } : {}) }).end(r.csp ? r.html.replaceAll("<script>", `<script nonce="${nonce}">`) : r.html); };
    if (req.method === "POST" && /^\/(?:reply|picture|keep|review\/.*)$/.test(path)) {
      if (!ownPage) return json(403, { error: "only this page can send a reply" });
      if (!/^application\/json\b/.test(req.headers["content-type"] || "")) return json(415, { error: "a reply is sent as JSON" });
      // a reply is short; a picture of a drawing and a review are not
      const most = path === "/reply" ? 16000 : 4e6; let raw = "", over = false;
      req.setEncoding("utf8");
      req.on("data", (c) => { raw += c; if (raw.length > most) { over = true; req.destroy(); } });
      req.on("end", async () => {
        if (over) return;
        let body = null; try { body = JSON.parse(raw); } catch { return json(400, { error: "not JSON" }); }
        // every reply says which session it is for. A tab from before that was so sends none, and it cannot be told whose it is
        if (typeof body?.session !== "string" || !body.session) return json(409, { error: "this tab does not say which session it is for: copy what you typed, load the page again, and send it from there" });
        if (body.session !== served || !mine()) return json(409, { error: "another session is at this address now" });
        if (path !== "/reply") { try { return answer(await routes.post(path, body)); } catch (e) { return json(500, { error: e.message }); } }
        const r = addReply(here, body);
        if (r.error) return json(r.status, { error: r.error });
        json(200, { ok: true, n: r.reply.n });
      });
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405).end(); return; }
    if (path === "/inbox") return json(200, { ...readInbox(here), max: MAX_REPLY, watch: readWatch(here), now: Date.now() });
    if (path === "/code" || path === "/kept" || path.startsWith("/review/")) {
      if (!ownPage) return json(403, { error: "only this page may ask" });
      try { return answer(routes.get(path, new URL(req.url, "http://x").searchParams)); } catch (e) { return json(500, { error: e.message }); }
    }
    // the canon, where the repo has one, is served beside the session's page, each linking to the other
    if (hasCanon()) {
      if (path === "/canon") { res.writeHead(302, { location: "/canon/" }).end(); return; }
      if (path.startsWith("/canon/")) { dir = canonDir; path = path.slice(6); nav = { href: "../", text: "← The session" }; }
      else nav = { href: "canon/", text: "The canon →" };
    }
    if (isMap(dir) && !path.startsWith("/events")) {
      const nonce = randomBytes(12).toString("base64"), canon = dir === canonDir && dir !== here;
      if (path === "/" || path === "/main") { res.setHeader("content-security-policy", cspOf(nonce)); return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(req.method === "HEAD" ? undefined : mapPage(mapHtml.replaceAll("<script>", `<script nonce="${nonce}">`), dir, repo, { served: canon ? "" : served, nav })); }
      if (path === "/map.json") return json(200, { ...mapData(dir, repo), talk: readTalk(dir) });
      if (path === "/model.json") return json(200, { map: true, topic: loadMap(dir, repo).map?.title || "", problems: checkMap(dir, repo), dir: realPath(here) });
      if (path.startsWith("/files/") && !shownBy(dir, repo).has(decodeURIComponent(path.slice(7)))) return json(404, { error: "not found" });
    }
    const model = () => ({ ...modelIn(dir), nav, name: basename(dir), served, canon: dir === canonDir, saved: ["page.html", "align.md"].map((f) => { try { return Math.round(statSync(join(dir, f)).mtimeMs); } catch { return 0; } }).find(Boolean) || 0 });
    const send = (type, body) => res.writeHead(200, { "content-type": type, "cache-control": "no-store" }).end(req.method === "HEAD" ? undefined : body);
    if (path === "/") {
      const m = model(), pr = m.change?.changes.some((c) => c.number); if (!pr) return send("text/html; charset=utf-8", pageHtml(template, m));
      // (the nonce goes in reelplanner's own scripts, before the agent's page is put in)
      const nonce = randomBytes(12).toString("base64"); res.setHeader("content-security-policy", cspOf(nonce));
      send("text/html; charset=utf-8", pageHtml(template.replaceAll("<script>", `<script nonce="${nonce}">`), m));
    }
    else if (path === "/main") send("text/html; charset=utf-8", mainHtml(model()));
    else if (path === "/model.json") { const m = model(); send("application/json", JSON.stringify({ topic: m.topic, meta: m.meta, tally: tally(m), problems: checkAlign(m), sections: m.sections, free: m.free !== undefined, dir: realPath(here) })); }
    else if (path.startsWith("/files/")) {
      // a drawing a show: names, or one in sketches/: nothing else in the folder, and nothing outside it
      let x = null; try { x = readShown(dir, decodeURIComponent(path.slice(7))); } catch {}
      const m = x && !x.error ? model() : null, range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
      if (!m || ![...m.sections.flatMap((s) => s.shown), ...m.sketches, ...(m.shown || [])].some((y) => y.path === x.path) && !isMap(dir)) res.writeHead(404, { "content-type": "text/plain" }).end("not found");
      else if (range && x.type.startsWith("video/")) {
        // a player asks for a video in parts
        const from = Number(range[1]), to = Math.min(range[2] ? Number(range[2]) : x.size - 1, x.size - 1);
        if (from > to) res.writeHead(416, { "content-range": `bytes */${x.size}` }).end();
        else { res.writeHead(206, { "content-type": x.type, "accept-ranges": "bytes", "content-range": `bytes ${from}-${to}/${x.size}`, "content-length": to - from + 1 }); if (req.method === "HEAD") res.end(); else createReadStream(x.path, { start: from, end: to }).pipe(res); }
      } else res.writeHead(200, { "content-type": x.type, "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": "sandbox allow-scripts", ...(x.type.startsWith("video/") ? { "accept-ranges": "bytes" } : {}) }).end(req.method === "HEAD" ? undefined : readFileSync(x.path));
    } else if (path === "/events") {
      // a tab from before pages named their session loads itself again when this opens, and would turn into this session
      // under someone typing in it: it is refused, and does not ask again, so it stays as it is until it is loaded by hand
      if (!new URL(req.url, "http://x").searchParams.get("session")) return json(409, { error: "load the page again" });
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
      res.write("retry: 2000\n\n"); clients.add(res); req.on("close", () => clients.delete(res));
    } else res.writeHead(404, { "content-type": "text/plain" }).end("not found");
  });
  // what the page is made from: align.md and each file an at: names. Looked at twice a second; a change tells the page.
  const stamp = () => { const m = isMap(here) ? { files: mapFiles(here, repo), change: loadChange(here, repo) } : modelIn(here); return [...m.files, join(here, "page.html"), ...(hasCanon() ? modelIn(canonDir).files : [join(canonDir, "page.html")])].map((f) => { try { const s = statSync(f); return `${f}:${s.mtimeMs}:${s.size}`; } catch { return `${f}:gone`; } }).join("|") + `|${(m.sketches || []).length}|${m.change?.at || ""}`; };
  const inboxStamp = () => { const b = readInbox(here); return `${b.replies.length}:${b.read}:${readWatch(here).live}`; };
  let seen = stamp(), boxSeen = inboxStamp(), changedAt = Date.now();
  const tick = setInterval(() => {
    if (!mine()) { console.error("· align: this session's folder is gone, or another was made in its place; the page's server stops"); process.exit(0); }
    const now = stamp();
    const box = inboxStamp();
    if (box !== boxSeen) { boxSeen = box; changedAt = Date.now(); for (const c of clients) c.write("event: inbox\ndata: 1\n\n"); }
    if (now !== seen) { seen = now; changedAt = Date.now(); for (const c of clients) c.write("event: change\ndata: 1\n\n"); }
    else if (Date.now() - changedAt > IDLE_MS) { console.error("· align: three hours with no change; the page's server stops"); process.exit(0); }
  }, 500);
  process.on("exit", () => endServing(here));
  const stop = () => { clearInterval(tick); for (const c of clients) c.end(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 500).unref(); };
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, stop);
  const port = want || await freePort(DEFAULT_PORT);
  server.on("error", (e) => die(`port ${port}: ${e.message}`));
  server.listen(port, "127.0.0.1", () => { markServing(here, port); console.log(`✓ http://127.0.0.1:${port}/   the page for ${rel(here)} (Ctrl-C stops it)`); });
} else if (!["new", "start", "open", "change", "check", "prompt", "canon", "map", "say", "pin", "inbox"].includes(cmd)) {
  die(`usage: reelplanner align start ["<topic>"] | open [<dir>] | new "<topic>" [--html] | change [<dir>] [--pr <n>] | canon | serve <dir> [--detach] | prompt <dir> [--partner acts|talks] | check <dir> [--done] | pin <dir> [--accept <place>=<code>] | inbox <dir> [--wait <s>]   (--help says more)`);
}

/**
 * The address of this session's page, served: the server already running for it, or one started now and left
 * running (as `serve --detach`). A record of a server that has gone, that serves another folder, or that is from
 * before a page said which session it is of, is not used (such a server is left running; it is not ours to stop).
 */
async function served(dir) {
  const known = servingPort(dir);
  if (known) {
    try { const r = await fetch(`http://127.0.0.1:${known}/model.json`, { signal: AbortSignal.timeout(2000) }); if (r.headers.get("x-align-session") && r.headers.get("x-align-session") === sessionId(dir) && (await r.json()).dir === realPath(dir)) return `http://127.0.0.1:${known}/`; } catch { /* not answering: start one */ }
  }
  const want = flag("port") ? Number(flag("port")) : null;
  if (flag("port") && !(want > 0 && want < 65536)) die(`--port ${flag("port")}: a port number`);
  const port = want || await freePort(DEFAULT_PORT);
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "serve", dir, "--port", String(port)], { detached: true, stdio: "ignore" });
  child.unref();
  try { await serverUp(port, { child, timeout: 15000, path: "/main" }); } catch (e) { die(`the page did not start on port ${port}: ${e.message}`); }
  return `http://127.0.0.1:${port}/`;
}

/** Show an address in the person's browser. False when asked not to (--no-browser, RP_NO_BROWSER=1) or when it cannot. */
function openBrowser(url) {
  if (has("no-browser") || process.env.RP_NO_BROWSER === "1") return false;
  const [bin, a] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  try { const c = spawn(bin, a, { detached: true, stdio: "ignore" }); c.on("error", () => {}); c.unref(); return true; } catch { return false; }
}

/** The first port from `from` that nothing on this machine is listening on (ten tried). */
async function freePort(from) {
  for (let p = from; p < from + 10; p++) {
    const free = await new Promise((done) => { const s = createServer(); s.once("error", () => done(false)); s.listen(p, "127.0.0.1", () => s.close(() => done(true))); });
    if (free) return p;
  }
  die(`ports ${from}–${from + 9} are all in use: name one with --port`);
}
