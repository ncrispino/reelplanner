#!/usr/bin/env node
// Get a person's picture of some code and the code to agree, out loud (issue #57). The person talks with a voice
// partner, a model that hears them and sees their screen (OpenAI's Skydive, Thinking Machines' Inkling, or any
// other); the coding agent, which can read the repo, keeps one page current: each thing asked, what the person said,
// what the code does with the lines that show it, and how the two were settled. The page is the explainer, built as
// the talk goes, and its file is the record.
//
// usage: reelplanner align new "<topic>" [--html] [--repo <dir>] [--slug <slug>]
//        reelplanner align serve <dir> [--port <n>] [--detach]
//        reelplanner align prompt <dir> [--partner acts|talks] [--page <url>]
//        reelplanner align check <dir> [--done]
//        reelplanner align canon [--repo <dir>]
//        reelplanner align pin <dir>
//   new     make .reelplanner/align/<date>-<slug>/align.md (its format is at the top of the file) and print the folder.
//           The repo needs no `reel init`.
//   serve   the page, on this machine only (127.0.0.1): it follows align.md and the files it points at, and brings the
//           section that just changed into view. --detach leaves it running and prints its address and process id; it
//           stops by itself three hours after the last change.
//   prompt  what to say or paste to the voice partner to start: the rules of the session. --partner acts: it can use
//           the computer, so it types to the agent itself; talks: it only sees and speaks, so it tells the person what
//           to type. With neither, the prompt covers both.
//   check   ✗ a claim about the code with no lines, an at: the repo does not hold, a gap with no status, a settled
//           gap that does not say how. --done also fails while a gap is open, a question waits, or there is no Summary.
// A section can also show a drawing (`- show: <file in the session's folder>`: .svg, an image, or .html), marked with
// the at: lines it is drawn from or as an unchecked sketch; and hold a change the person asked for (`- want:`,
// `- build: planned|building|built`). A file saved in the folder's sketches/ is shown with no line in align.md.
// new --html makes page.html instead: the page is any HTML the agent writes, with <rp-code at="path:from-to"> read
// from the repo and data-status, data-build and id="summary" marking where things stand (the file's top says how).
// canon makes .reelplanner/canon/page.html: the one page of what is true of this repo's code, kept across sessions
//         (a session's page is scratch). On it, and on any free page, data-at="path:from-to" on an element names the
//         lines what it says stands on, and data-step marks the elements to walk through (Play, arrow keys).
// pin     after the agent has checked a page's statements against their lines: writes each one's data-seen, the
//         lines' hash. When the lines change, the page marks the statement and check fails until it is pinned again.
// An at with no line numbers (at="src/upload.js") shows the whole file, up to 1500 lines, in a box that scrolls.
// The code is never copied into align.md: `- at: <path>:<from>-<to>` names lines and the page reads them from the
// repo. A key, a password or an email address in those lines is masked on the page.
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync, createReadStream } from "node:fs";
import { join, resolve, relative } from "node:path";
import { createServer } from "node:http";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ROOT, rpDirOf, repoRoot, serverUp } from "./lib/env.mjs";
import { slugOf, repoTop } from "./lib/explainer.mjs";
import { loadAlign, checkAlign, tally, mainHtml, pageHtml, STATUSES, BUILDS, readShown, pinFree } from "./lib/align.mjs";

const args = process.argv.slice(2);
const VALUED = new Set(["--repo", "--slug", "--date", "--port", "--partner", "--page"]);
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
  if (!existsSync(join(dir, "align.md")) && !existsSync(join(dir, "page.html"))) die(`${target}: no align.md or page.html there (reelplanner align new "<topic>" makes one)`);
  return { dir, repo: repoRoot(dir) };
}

if (cmd === "new") {
  if (!target) die('usage: reelplanner align new "<topic>" [--repo <dir>] [--slug <slug>]');
  const repo = repoTop(resolve(flag("repo") || process.cwd())) || die("not inside a git repo: the page shows a repo's code");
  const date = flag("date") || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) die(`--date ${date}: a day as yyyy-mm-dd`);
  const slug = (flag("slug") || slugOf(target)).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "align";
  const base = join(rpDirOf(repo), "align");
  let name = `${date}-${slug}`; for (let i = 2; existsSync(join(base, name)); i++) name = `${date}-${slug}-${i}`;
  let head = ""; try { head = execFileSync("git", ["-C", repo, "rev-parse", "--short=12", "--verify", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { /* no commit yet: the page shows the files as they are */ }
  const topic = target.replace(/\s+/g, " ").trim().replace(/^./, (c) => c.toUpperCase());
  const dir = join(base, name);
  mkdirSync(dir, { recursive: true });
  if (has("html")) {
    // one free page: the agent writes any HTML; code is named, not typed, and where things stand is marked
    writeFileSync(join(dir, "page.html"), `<!-- The page of this session: everything under here is shown, and the page loads again when you save.
Write any HTML: drawings (inline <svg>), tables, scripts, your own <style>. Two things are kept exact:

  <rp-code at="path/in/repo.js:41-44" mark="42"></rp-code>
      Code is never typed here: this is replaced by those lines read from the repo (at most 40; mark colours lines).
  data-status="${Object.keys(STATUSES).join(" | ")} | waiting"
      on the element (a <section>) holding one thing the person said and what the code does; waiting is a question
      they have not answered. data-build="${Object.keys(BUILDS).join(" | ")}" marks a change they asked for.
      A <section data-status> shows its state beside its <h2>.
  id="summary" on what you write when nothing is open.  data-new on the one element to bring into view.

The page's own look is there to use, so write plain elements and let it style them: each <section> is a card,
its <h2> numbered; .eye (a small line over a title) .ask (a question) .pair (two <div>s, each an <h3> and a <p>:
what they said, what the code does) .note .flow (an <ol>; li.mark) .settled; .stms holding .stm lines (statements,
each ending in a <code>file:line</code>). A drawing is an inline <svg class="dg" viewBox="0 0 900 150"> of
<rect rx="12">, <text>, <line>, <path> (class hd: an arrow head, bar: a filled bar, thick: a heavy line, hot: the
one part to look at; text sm: small, st: from its left): it takes the page's colours in light and dark. A file saved in this folder is at files/<name> (.svg, images, .html).
Check with: reelplanner align check ${rel(dir)} -->
<header><p class="eye">A session · scratch</p><h1>${topic.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c])}</h1><p class="meta">${[date, head ? `at commit ${head}` : ""].filter(Boolean).join(" · ")}</p></header>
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
      \`reelplanner align pin ${rel(dir)}\`: it writes data-seen, the lines' hash. When the lines change, the page
      marks the statement and \`align check\` fails until you read them again, correct it, and pin.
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

if (cmd === "pin") {
  const { dir, repo } = session();
  if (!existsSync(join(dir, "page.html"))) die(`${target}: pin is for a free page (page.html)`);
  const { pinned, bad } = pinFree(dir, repo);
  console.log(`${bad ? "✗" : "✓"} ${rel(dir)}: ${pinned} pinned to its lines as they are now${bad ? `, ${bad} whose lines cannot be read (align check says which)` : ""}`);
  process.exit(bad ? 1 : 0);
}

if (cmd === "check") {
  const { dir, repo } = session(), done = has("done");
  const model = loadAlign(dir, repo), problems = checkAlign(model, { done }), t = tally(model);
  for (const p of problems) console.log(`${p.level} ${p.where}: ${p.msg}`);
  const failed = problems.filter((p) => p.level === "✗").length;
  const state = `${t.open} open, ${t.waiting} waiting for an answer, ${t.settled} settled, ${t.matched} matched`;
  console.log(failed ? `✗ ${rel(dir)}: ${failed} to fix · ${state}` : `✓ ${rel(dir)}: ${state}${done ? " · done" : ""}`);
  process.exit(failed ? 1 : 0);
}

if (cmd === "prompt") {
  const { dir, repo } = session(), model = loadAlign(dir, repo), partner = flag("partner");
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
  const canonDir = join(rpDirOf(repo), "canon"), hasCanon = () => resolve(here) !== resolve(canonDir) && existsSync(join(canonDir, "page.html"));
  const modelIn = (dir) => { try { return loadAlign(dir, repo); } catch (e) { return { topic: "align.md cannot be read", meta: {}, sections: [], sketches: [], files: [join(dir, "align.md"), join(dir, "page.html")], error: e.message }; } };
  const clients = new Set();
  const server = createServer((req, res) => {
    let path = new URL(req.url, "http://x").pathname, dir = here, nav = null;
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405).end(); return; }
    // the canon, where the repo has one, is served beside the session's page, each linking to the other
    if (hasCanon()) {
      if (path === "/canon") { res.writeHead(302, { location: "/canon/" }).end(); return; }
      if (path.startsWith("/canon/")) { dir = canonDir; path = path.slice(6); nav = { href: "../", text: "← The session" }; }
      else nav = { href: "canon/", text: "The canon →" };
    }
    const model = () => ({ ...modelIn(dir), nav });
    const send = (type, body) => res.writeHead(200, { "content-type": type, "cache-control": "no-store" }).end(req.method === "HEAD" ? undefined : body);
    if (path === "/") send("text/html; charset=utf-8", pageHtml(template, model()));
    else if (path === "/main") send("text/html; charset=utf-8", mainHtml(model()));
    else if (path === "/model.json") { const m = model(); send("application/json", JSON.stringify({ topic: m.topic, meta: m.meta, tally: tally(m), problems: checkAlign(m), sections: m.sections, free: m.free !== undefined })); }
    else if (path.startsWith("/files/")) {
      // a drawing a show: names, or one in sketches/: nothing else in the folder, and nothing outside it
      let x = null; try { x = readShown(dir, decodeURIComponent(path.slice(7))); } catch {}
      const m = x && !x.error ? model() : null, range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
      if (!m || ![...m.sections.flatMap((s) => s.shown), ...m.sketches, ...(m.shown || [])].some((y) => y.path === x.path)) res.writeHead(404, { "content-type": "text/plain" }).end("not found");
      else if (range && x.type.startsWith("video/")) {
        // a player asks for a video in parts
        const from = Number(range[1]), to = Math.min(range[2] ? Number(range[2]) : x.size - 1, x.size - 1);
        if (from > to) res.writeHead(416, { "content-range": `bytes */${x.size}` }).end();
        else { res.writeHead(206, { "content-type": x.type, "accept-ranges": "bytes", "content-range": `bytes ${from}-${to}/${x.size}`, "content-length": to - from + 1 }); if (req.method === "HEAD") res.end(); else createReadStream(x.path, { start: from, end: to }).pipe(res); }
      } else res.writeHead(200, { "content-type": x.type, "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": "sandbox allow-scripts", ...(x.type.startsWith("video/") ? { "accept-ranges": "bytes" } : {}) }).end(req.method === "HEAD" ? undefined : readFileSync(x.path));
    } else if (path === "/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
      res.write("retry: 2000\n\n"); clients.add(res); req.on("close", () => clients.delete(res));
    } else res.writeHead(404, { "content-type": "text/plain" }).end("not found");
  });
  // what the page is made from: align.md and each file an at: names. Looked at twice a second; a change tells the page.
  const stamp = () => { const m = modelIn(here); return [...m.files, join(here, "page.html"), ...(hasCanon() ? modelIn(canonDir).files : [join(canonDir, "page.html")])].map((f) => { try { const s = statSync(f); return `${f}:${s.mtimeMs}:${s.size}`; } catch { return `${f}:gone`; } }).join("|") + `|${(m.sketches || []).length}`; };
  let seen = stamp(), changedAt = Date.now();
  const tick = setInterval(() => {
    const now = stamp();
    if (now !== seen) { seen = now; changedAt = Date.now(); for (const c of clients) c.write("event: change\ndata: 1\n\n"); }
    else if (Date.now() - changedAt > IDLE_MS) { console.error("· align: three hours with no change; the page's server stops"); process.exit(0); }
  }, 500);
  const stop = () => { clearInterval(tick); for (const c of clients) c.end(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 500).unref(); };
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, stop);
  const port = want || await freePort(DEFAULT_PORT);
  server.on("error", (e) => die(`port ${port}: ${e.message}`));
  server.listen(port, "127.0.0.1", () => console.log(`✓ http://127.0.0.1:${port}/   the page for ${rel(here)} (Ctrl-C stops it)`));
} else if (!["new", "check", "prompt", "canon", "pin"].includes(cmd)) {
  die(`usage: reelplanner align new "<topic>" [--html] | canon | serve <dir> [--detach] | prompt <dir> [--partner acts|talks] | check <dir> [--done] | pin <dir>   (--help says more)`);
}

/** The first port from `from` that nothing on this machine is listening on (ten tried). */
async function freePort(from) {
  for (let p = from; p < from + 10; p++) {
    const free = await new Promise((done) => { const s = createServer(); s.once("error", () => done(false)); s.listen(p, "127.0.0.1", () => s.close(() => done(true))); });
    if (free) return p;
  }
  die(`ports ${from}–${from + 9} are all in use: name one with --port`);
}
