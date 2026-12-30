// `reelplanner align` (issue #57): the record of an alignment session, align.md, and the page that follows it. On a
// scratch repo: `new` makes the folder; the page shows the repo's own lines for each `at:`, never text typed into the
// record, and masks a key in them; `check` holds a claim about the code to its lines and a settled gap to how it was
// settled, and `--done` to nothing open; `prompt` starts the voice partner; `serve` tells an open page of a change to
// align.md or to a file it points at. `start` makes a blank surface, serves it and says how to hand it to the agent,
// and `open` finds it again, after its server has stopped too; `inbox --wait` marks the inbox as watched while it
// waits; and, in a browser, the bar at the bottom stays where it is when the agent writes, says which way to answer,
// and sends a choice, or a comment about the text selected.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, cpSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { ROOT, testPort, serverUp, launchOpts, chromiumPath } from "../lib/env.mjs";
import { parseAlign, readRef, flowSteps, MAX_LINES, readWatch, WATCH_GRACE_MS, sessionId } from "../lib/align.mjs";

const repo = mkdtempSync(join(tmpdir(), "rp-align-"));
const BIN = join(ROOT, "bin", "reelplanner.mjs");
const rp = (...a) => spawnSync(process.execPath, [BIN, "align", ...a], { cwd: repo, encoding: "utf8", env: { ...process.env, RP_NO_BROWSER: "1" } });
/** Send a reply as a page of session `id` does; `id` undefined: as a tab from before replies named their session. */
  // one connection each: a server stopped and another started on its port would leave fetch a dead one to use again
const replyTo = (base, body, id, headers = {}) => fetch(`${base}/reply`, { method: "POST", headers: { connection: "close", "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(id === undefined ? body : { ...body, session: id }) });
const detached = [];   // the servers `start` and `open` leave running: stopped at the end
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Wait until `f` is true (looked at every 100 ms), or give up after `ms`. */
const until = async (f, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { try { if (await f()) return true; } catch { /* not yet */ } } return false; };
const rpAsync = (...a) => new Promise((done) => { const c = spawn(process.execPath, [BIN, "align", ...a], { cwd: repo, env: { ...process.env, RP_NO_BROWSER: "1" } }); let o = ""; c.stdout.on("data", (d) => (o += d)); c.stderr.on("data", (d) => (o += d)); c.on("exit", () => done(o)); });
let failed = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "✓" : "✗"} ${m}${!c && x ? ` — ${x}` : ""}`); if (!c) failed++; };

mkdirSync(join(repo, "src"));
writeFileSync(join(repo, "src/send.js"), `export function deliver(review, { waiting, headless }) {
  save(review);
  if (waiting) return waiting.hand(review);
  if (headless) return headless.start(review);
  return queue(review); // token = "sk-ant-abcdefghijklmnop123456"
}
`);
writeFileSync(join(repo, "long.txt"), Array.from({ length: 60 }, (_, i) => `line ${i + 1}`).join("\n") + "\n");
execFileSync("git", ["init", "-q"], { cwd: repo });
execFileSync("git", ["add", "-A"], { cwd: repo });
execFileSync("git", ["-c", "user.email=a@example.com", "-c", "user.name=a", "commit", "-qm", "init"], { cwd: repo });

let server;
try {
  // ── new ──
  const made = rp("new", "How a review reaches a session", "--date", "2026-12-17");
  const dir = join(repo, ".reelplanner/align/2026-12-17-review-reaches-session"), file = join(dir, "align.md");
  ok(made.status === 0 && readdirSync(join(repo, ".reelplanner/align")).join() === "2026-12-17-review-reaches-session", "new makes .reelplanner/align/<date>-<slug>/ in a repo with no reel init", made.stderr);
  const start = readFileSync(file, "utf8");
  ok(/^# How a review reaches a session\n- commit: [0-9a-f]{12}\n- started: 2026-12-17\n/.test(start), "align.md starts with the topic, the commit and the day");
  ok(parseAlign(start).sections.length === 0, "the format's comment in a new align.md is no section");
  ok(rp("check", dir).status === 0, "a new session passes check");
  ok(rp("new", "How a review reaches a session", "--date", "2026-12-17").stdout.includes("review-reaches-session-2/"), "a second session on the same topic and day gets a folder of its own");

  // ── the record, read ──
  const write = (body) => writeFileSync(file, `${start}\n${body}`);
  write(`## The path
- flow: Send -> save -> *waiting session?* → queue
- at: src/send.js:1-6
The server tries each in order.
It stops at the first that takes it.

## Where Send goes first
- ask: Where does a review go when you press Send?
- said: It starts a headless run
  every time.
- code: A waiting session gets it first.
- at: src/send.js:3-4
- status: got-it
- settled: The headless run is the fallback.

## With nobody waiting
- ask: What happens when no session waits?
`);
  const m = parseAlign(readFileSync(file, "utf8"));
  ok(m.sections.map((s) => s.kind).join() === "picture,gap,ask", "a section with said: is a gap, with only ask: a question waiting, with neither a picture");
  ok(m.sections[1].said === "It starts a headless run every time.", "a line indented under a field goes on with it", m.sections[1].said);
  ok(m.sections[0].notes.join("|") === "The server tries each in order. It stops at the first that takes it.", "any other lines are a note, one paragraph until a blank line");
  ok(JSON.stringify(flowSteps(m.sections[0].flow)) === JSON.stringify([{ text: "Send", mark: false }, { text: "save", mark: false }, { text: "waiting session?", mark: true }, { text: "queue", mark: false }]), "a flow: is split on -> or →, *…* marking a step");
  ok(rp("check", dir).status === 0, "the record passes check");
  const done = rp("check", dir, "--done");
  ok(done.status === 1 && /1 question asked and not answered/.test(done.stdout) && /no `## Summary`/.test(done.stdout), "--done fails while a question waits and there is no Summary", done.stdout);

  // ── an at: is read from the repo ──
  const r = readRef(repo, "src/send.js:3-4");
  ok(r.lines?.join("\n") === "  if (waiting) return waiting.hand(review);\n  if (headless) return headless.start(review);", "an at: gives the repo's own lines");
  ok(readRef(repo, "src/send.js:5").lines[0].includes("sk-ant-…REDACTED") && !readRef(repo, "src/send.js:5").lines[0].includes("abcdefghij"), "a key in the lines is masked");
  const w = readRef(repo, "long.txt");
  ok(w.whole && w.from === 1 && w.to === 60 && w.lines.length === 60, "an at: with no line numbers is the whole file, past the 40 of a range");
  for (const [ref, why] of [["src/nope.js:1", /no file/], ["src/send.js:9", /has 6 lines/], ["../outside.txt:1", /inside the repo/], ["/etc/passwd:1", /inside the repo/],
    ["src", /no file/], ["src/send.js:4-2", /runs forward/], [`long.txt:1-${MAX_LINES + 1}`, new RegExp(`at most ${MAX_LINES}`)]])
    ok(why.test(readRef(repo, ref).error || ""), `at: ${ref} is refused`, readRef(repo, ref).error);

  // ── check ──
  const failing = (body, re, what) => { write(body); const c = rp("check", dir); ok(c.status === 1 && re.test(c.stdout), `check fails ${what}`, c.stdout); };
  failing("## A\n- said: x\n- code: y\n- status: open\n", /code: claim with no at:/, "a claim about the code with no lines");
  failing("## A\n- said: x\n", /with no status/, "what the person said with no status");
  failing("## A\n- said: x\n- code: y\n- at: src/send.js:2\n- status: got-it\n", /no settled:/, "a settled gap that does not say how");
  failing("## A\n- said: x\n- status: sorted\n", /status "sorted"/, "a status that is not one of the five");
  failing("## A\n- said: x\n- status: code-wrong\n- settled: z\n", /with no code:/, "a gap settled with nothing said about the code");
  failing("## A\n- code: y\n- at: src/gone.js:1\n", /no file src\/gone\.js/, "an at: the repo does not hold");
  failing("## A\n- status: open\n", /status with no said:/, "a status on a section the person said nothing in");
  failing("## A\n- flow: one\n", /two or more steps/, "a flow of one step");
  failing("## A\nx\n\n## a\ny\n", /two sections with this title/, "two sections with one title");
  write("## A\n- said: x\n- code: y\n- at: src/send.js:2\n- status: matched\n\n## Summary\nThey had it right.\n");
  ok(/not pinned/.test(rp("check", dir, "--done").stdout) && rp("pin", dir).status === 0, "--done waits for the lines it names to be pinned (align-pins.spec: what a pin is for)");
  ok(rp("check", dir, "--done").status === 0, "--done passes with nothing open, no question waiting and a Summary");

  // ── prompt ──
  const acts = rp("prompt", dir, "--partner", "acts").stdout, talks = rp("prompt", dir, "--partner", "talks", "--page", "http://127.0.0.1:1/").stdout;
  ok(/The topic: How a review reaches a session\./.test(acts) && /Type it into the terminal/.test(acts) && !/\{\{/.test(acts), "prompt names the topic, and has a partner that can act type to the agent");
  ok(/tell me the one line/.test(talks) && /A page, at http:\/\/127\.0\.0\.1:1\/\./.test(talks), "a partner that only talks tells the person what to type; --page names the page");
  ok(/Never tell me the answer before I have given mine/.test(acts), "the prompt keeps the answer back until the person has given theirs");
  ok(rp("prompt", dir, "--partner", "sings").status === 1, "--partner takes acts or talks");

  // ── serve ──
  write(`## Where Send goes first
- said: It starts a headless run every time.
- code: A waiting session gets it <first>.
- at: src/send.js:3-4
- status: open
`);
  const port = testPort(8950);
  server = spawn(process.execPath, [BIN, "align", "serve", dir, "--port", String(port)], { cwd: repo, stdio: ["ignore", "pipe", "pipe"] });
  await serverUp(port, { child: server, path: "/main" });
  const base = `http://127.0.0.1:${port}`, get = async (p) => (await fetch(base + p)).text();
  const page = await get("/");
  ok(/<title>How a review reaches a session · align<\/title>/.test(page) && page.includes('data-state="open"') && !page.includes("<!--MAIN-->"), "the page is the template with the session in it");
  ok(page.includes("if (waiting) return waiting.hand(review);") && page.includes("src/send.js<span> · lines 3–4"), "it shows the repo's lines under their file and line numbers");
  ok(page.includes("gets it &lt;first&gt;.") && !page.includes("<first>"), "what the record says is escaped");
  const model = JSON.parse(await get("/model.json"));
  ok(model.tally.open === 1 && model.problems.length === 0 && model.sections[0].refs[0].from === 3, "model.json has the tally, check's findings and each at: read");
  ok((await fetch(`${base}/nope`)).status === 404 && (await fetch(`${base}/main`, { method: "POST" })).status === 405, "anything else is a 404, and nothing but GET is answered");

  // an open page is told of a change to align.md, and to a file an at: names
  const events = await fetch(`${base}/events?session=${sessionId(dir)}`), reader = events.body.getReader(), dec = new TextDecoder();
  const nextChange = async () => { const until = Date.now() + 5000; let buf = "";
    while (Date.now() < until) { const { value, done: end } = await Promise.race([reader.read(), new Promise((r) => setTimeout(() => r({ done: true }), until - Date.now()))]); if (end) break; buf += dec.decode(value); if (buf.includes("event: change")) return true; }
    return false; };
  const hashOf = async () => /data-hash="([0-9a-f]+)"/.exec(await get("/main"))[1], h0 = await hashOf();
  writeFileSync(file, readFileSync(file, "utf8").replace("- status: open\n", "- status: got-it\n- settled: The run is the fallback.\n"));
  ok(await nextChange(), "a change to align.md reaches an open page");
  const main = await get("/main"), h1 = await hashOf();
  ok(main.includes('data-state="got-it"') && main.includes("<b>Settled:</b> The run is the fallback.") && h1 !== h0, "the section is shown settled, and its hash moved so the page marks it");
  writeFileSync(join(repo, "src/send.js"), readFileSync(join(repo, "src/send.js"), "utf8").replace("waiting.hand(review)", "waiting.take(review)"));
  ok(await nextChange(), "a change to a file an at: names reaches an open page");
  ok((await get("/main")).includes("waiting.take(review)") && (await hashOf()) !== h1, "the excerpt is the file as it is now");

  // ── drawings, and a change being built ──
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 60"><rect width="200" height="60" fill="none" stroke="currentColor"/></svg>`;
  writeFileSync(join(dir, "retry.svg"), svg);
  writeFileSync(join(dir, "loop.html"), "<p>a loop</p>");
  writeFileSync(join(dir, "notes.txt"), "not a drawing");
  writeFileSync(file, readFileSync(file, "utf8") + `
## How a part is retried
- at: src/send.js:2-3
- show: retry.svg

## A rough loop
- show: loop.html 300
- show: notes.txt
- show: ../../../src/send.js

## Stop after three tries
- want: Give up after three tries.
- build: building
`);
  ok(await nextChange(), "a new drawing reaches an open page");
  const drawn = await get("/main");
  ok(/<img src="files\/retry\.svg\?v=\w+"[^>]*><figcaption>Drawn from src\/send\.js:2–3</.test(drawn), "a drawing in a section with at: lines says which lines it is drawn from");
  ok(/<iframe src="files\/loop\.html\?v=\w+" sandbox="allow-scripts"[^>]*height:300px[^>]*><\/iframe><figcaption>A sketch: not checked against the code</.test(drawn), "one with none is shown as a sketch, an .html in a frame that cannot reach the page");
  ok(drawn.includes('data-state="building"') && drawn.includes("You asked for") && drawn.includes("1 being built"), "a change the person asked for shows where it is");
  const got = await fetch(`${base}/files/retry.svg`);
  ok(got.status === 200 && got.headers.get("content-type") === "image/svg+xml" && (await got.text()) === svg, "the page's server gives a drawing a show: names");
  ok((await fetch(`${base}/files/align.md`)).status === 404 && (await fetch(`${base}/files/notes.txt`)).status === 404 && (await fetch(`${base}/files/..%2F..%2F..%2Fsrc%2Fsend.js`)).status === 404, "and nothing else in the folder or outside it");
  const c1 = rp("check", dir);
  ok(c1.status === 1 && /show: notes\.txt: a show: is one of/.test(c1.stdout) && /show: \.\.\/\.\.\/\.\.\/src\/send\.js: a file inside the session's folder/.test(c1.stdout), "check refuses a show: that is no drawing, or is outside the folder", c1.stdout);
  writeFileSync(file, readFileSync(file, "utf8").replace("- show: notes.txt\n- show: ../../../src/send.js\n", ""));
  await nextChange();
  const c2 = rp("check", dir, "--done");
  ok(c2.status === 1 && /1 change still being built/.test(c2.stdout) && /△ align\.md: 1 drawing not checked against the code/.test(c2.stdout), "--done waits for a change being built, and names a drawing that stands on no lines", c2.stdout);
  writeFileSync(file, readFileSync(file, "utf8").replace("- build: building\n", "- build: built\n"));
  const c3 = rp("check", dir);
  ok(c3.status === 1 && /built, with no at: line/.test(c3.stdout), "built needs the lines that were written", c3.stdout);
  // a file anyone drops in sketches/ is on the page with no line in align.md
  mkdirSync(join(dir, "sketches"));
  writeFileSync(join(dir, "sketches", "idea.svg"), svg);
  ok(await nextChange(), "a file put in sketches/ reaches an open page");
  ok(/id="s-sketches"[\s\S]*files\/sketches\/idea\.svg[\s\S]*A sketch: not checked/.test(await get("/main")) && (await fetch(`${base}/files/sketches/idea.svg`)).status === 200, "it is shown last, as a sketch");
  await reader.cancel();
  server.kill();

  // ── one free page: any HTML, with the code still read from the repo and the state still marked ──
  const made2 = rp("new", "A free page", "--html", "--date", "2026-12-18");
  const fdir = join(repo, ".reelplanner/align/2026-12-18-free-page"), fpage = join(fdir, "page.html");
  ok(made2.status === 0 && /<h1>A free page<\/h1>/.test(readFileSync(fpage, "utf8")), "new --html makes page.html", made2.stderr);
  writeFileSync(join(fdir, "d.svg"), svg);
  writeFileSync(fpage, readFileSync(fpage, "utf8") + `<section data-status="open"><h2>Where it goes</h2>
<svg viewBox="0 0 10 10"><circle r="4"/></svg><img src="files/d.svg">
<rp-code at="src/send.js:3-4" mark="3"></rp-code>
<script>window.ran = 1;</script></section>
<section data-status="waiting"><h2>And then?</h2></section>
`);
  const port2 = testPort(8951);
  server = spawn(process.execPath, [BIN, "align", "serve", fdir, "--port", String(port2)], { cwd: repo, stdio: ["ignore", "pipe", "pipe"] });
  await serverUp(port2, { child: server, path: "/main" });
  const fp = await (await fetch(`http://127.0.0.1:${port2}/`)).text();
  ok(fp.includes('<main id="main" data-free>') && fp.includes("<circle r=\"4\"/>") && fp.includes("<script>window.ran = 1;</script>") && !fp.includes("Write any HTML"), "the page is what the agent wrote, its drawing and script as they are, the format's comment left out");
  ok(/<tr class="hit"><td class="n">3<\/td><td class="l">  if \(waiting\) return waiting\.take\(review\);/.test(fp) && !fp.includes("<rp-code"), "an <rp-code> is those lines read from the repo, the marked line marked");
  ok((await fetch(`http://127.0.0.1:${port2}/files/d.svg`)).status === 200 && (await fetch(`http://127.0.0.1:${port2}/files/page.html`)).status === 404, "a file the page names is served, and no other");
  const f1 = rp("check", fdir, "--done");
  ok(f1.status === 1 && /1 gap is still open/.test(f1.stdout) && /1 question asked and not answered/.test(f1.stdout) && /no summary/.test(f1.stdout), "check reads where things stand from the page's marks", f1.stdout);
  writeFileSync(fpage, readFileSync(fpage, "utf8").replace('at="src/send.js:3-4"', 'at="src/nope.js:1"') + "<pre>if (a) {\n  b();\n  c();\n}\n</pre>\n");
  const f2 = rp("check", fdir);
  ok(f2.status === 1 && /no file src\/nope\.js/.test(f2.stdout) && /lines of code typed into the page/.test(f2.stdout), "it refuses an <rp-code> the repo does not hold, and code typed into the page", f2.stdout);

  // ── a reply from the page reaches the agent's inbox, and the page can see that it was read ──
  const b2 = `http://127.0.0.1:${port2}`, postReply = (body, headers) => replyTo(b2, body, sessionId(fdir), headers);
  ok(rp("inbox", fdir).stdout.includes("nothing new from the page") && (await (await fetch(`${b2}/inbox`)).json()).replies.length === 0, "the inbox starts empty");
  const p1 = await postReply({ kind: "choice", about: "Queue or direct?", value: "Use a queue" }), p2 = await postReply({ kind: "text", value: "Start with the\nretry path." }, { origin: b2 });
  ok(p1.status === 200 && (await p1.json()).n === 1 && (await p2.json()).n === 2, "a clicked option and a typed direction are each accepted and numbered");
  const box1 = await (await fetch(`${b2}/inbox`)).json();
  ok(box1.replies.length === 2 && box1.read === 0 && box1.replies[0].about === "Queue or direct?" && box1.max === 2000, "the page can see them as sent and not yet read");
  ok((await postReply({ kind: "text", value: "x" }, { origin: "http://evil.example" })).status === 403 && (await postReply({ kind: "text", value: "x".repeat(2001) })).status === 413
    && (await postReply({ kind: "text", value: "  " })).status === 400 && (await postReply({ kind: "run", value: "x" })).status === 400 && (await postReply("{", {})).status === 400
    && (await fetch(`${b2}/reply`, { method: "POST", body: "value=x" })).status === 415, "another site's page, a reply too long, an empty one, an unknown kind and a body that is not JSON are refused");
  ok((await (await fetch(`${b2}/inbox`)).json()).replies.length === 2, "and a refused reply is not kept");
  const kept = rp("inbox", fdir, "--keep"), got1 = rp("inbox", fdir);
  ok(/left unread/.test(kept.stdout) && /#1 chose · about "Queue or direct\?" · "Use a queue"/.test(got1.stdout) && /#2 typed · "Start with the\\nretry path\."/.test(got1.stdout) && /2 new from the page/.test(got1.stdout), "align inbox prints what is new, each on one line", got1.stdout);
  ok((await (await fetch(`${b2}/inbox`)).json()).read === 2 && rp("inbox", fdir).stdout.includes("nothing new"), "and then they are read: the page can show it, and they are not printed twice");
  const waiter = spawn(process.execPath, [BIN, "align", "inbox", fdir, "--wait", "20"], { cwd: repo, stdio: ["ignore", "pipe", "pipe"] });
  let heard = ""; waiter.stdout.on("data", (c) => (heard += c));
  await new Promise((r) => setTimeout(r, 700)); await postReply({ kind: "text", value: "And now the canon." });
  const code = await new Promise((r) => waiter.on("exit", r));
  ok(code === 0 && /#3 typed · "And now the canon\."/.test(heard), "align inbox --wait returns as soon as the next reply comes", heard);
  ok(readFileSync(join(ROOT, "templates/align/page.html"), "utf8").includes('id="say"') && fp.includes('id="say"'), "the page carries the box for a typed direction");

  // ── the canon: one page of what is true of the code, each statement pinned to its lines ──
  server.kill();
  const cn = rp("canon"), cdir = join(repo, ".reelplanner/canon"), cpage = join(cdir, "page.html");
  ok(cn.status === 0 && rp("canon").stdout.includes("it was there"), "canon makes .reelplanner/canon/page.html once", cn.stderr);
  writeFileSync(cpage, readFileSync(cpage, "utf8") + `<p data-step="1" data-at="src/send.js:2-3">A review is saved, then a waiting session takes it.</p>
<p data-step="2" data-at="src/send.js:4">With none waiting, a headless run starts.</p>
<rp-code at="long.txt"></rp-code>
`);
  const k1 = rp("check", cdir), k1d = rp("check", cdir, "--done");
  ok(k1.status === 0 && (k1.stdout.match(/△ .*not pinned/g) || []).length === 2 && k1d.status === 1, "a statement not yet pinned is a warning, and fails --done", k1.stdout);
  const pn = rp("pin", cdir);
  ok(pn.status === 0 && /3 pinned/.test(pn.stdout) && (readFileSync(cpage, "utf8").match(/data-seen="[^"]+"/g) || []).length === 3 && rp("check", cdir).stdout.startsWith("✓"), "pin writes what each statement's lines are, and the whole file's shown, and check passes", pn.stdout);
  const port3 = testPort(8952);
  server = spawn(process.execPath, [BIN, "align", "serve", fdir, "--port", String(port3)], { cwd: repo, stdio: ["ignore", "pipe", "pipe"] });
  await serverUp(port3, { child: server, path: "/main" });
  const b3 = `http://127.0.0.1:${port3}`, sess = await (await fetch(`${b3}/`)).text(), canon = await (await fetch(`${b3}/canon/`)).text();
  ok(sess.includes('<a class="nav" href="canon/">') && canon.includes('<a class="nav" href="../">') && canon.includes("A review is saved"), "a session's page and the canon are served together, each linking to the other");
  ok((canon.match(/data-claim="true"/g) || []).length === 2 && canon.includes("the whole file, 60 lines") && canon.includes('id="walk"'), "the canon shows its statements as checked, a whole file, and the walk-through's controls");
  writeFileSync(join(repo, "src/send.js"), readFileSync(join(repo, "src/send.js"), "utf8").replace("headless.start(review)", "headless.begin(review)"));
  const canon2 = await (await fetch(`${b3}/canon/main`)).text(), k2 = rp("check", cdir);
  ok(/data-step="2"[^>]*data-claim="stale"/.test(canon2) && /data-step="1"[^>]*data-claim="true"/.test(canon2), "when a statement's lines change, the page marks that statement and no other");
  ok(k2.status === 1 && /data-at="src\/send\.js:4": these lines changed since/.test(k2.stdout), "and check fails until it is read again and pinned", k2.stdout);
  writeFileSync(join(cdir, "clip.mp4"), Buffer.alloc(1000, 7));
  writeFileSync(cpage, readFileSync(cpage, "utf8") + '<video controls src="files/clip.mp4"></video>\n');
  const part = await fetch(`${b3}/canon/files/clip.mp4`, { headers: { range: "bytes=100-199" } });
  ok(part.status === 206 && part.headers.get("content-range") === "bytes 100-199/1000" && (await part.arrayBuffer()).byteLength === 100, "a video in the folder is served in the parts a player asks for");

  // ── a blank surface: start makes it, serves it and says how to hand it over; open finds it again ──
  const sport = testPort(8953, 1), sbase = `http://127.0.0.1:${sport}`;
  const st = rp("start", "--port", String(sport), "--date", "2026-12-18");
  const sdir = join(repo, ".reelplanner/align/2026-12-18-surface"), spage = join(sdir, "page.html");
  const servingPid = () => { try { return JSON.parse(readFileSync(join(sdir, "serving.json"), "utf8")).pid; } catch { return 0; } };
  const sendReply = (body) => replyTo(sbase, body, sessionId(sdir));
  const boxNow = async () => (await fetch(`${sbase}/inbox`)).json();
  detached.push(servingPid());
  ok(st.status === 0 && st.stdout.includes(`Page: ${sbase}/`) && st.stdout.includes("Align: take .reelplanner/align/2026-12-18-surface") && !st.stdout.includes("opened in the browser"),
    "start makes a blank surface, serves it, and prints its address and the line that hands it to the agent", st.stdout + st.stderr);
  const sp = await (await fetch(`${sbase}/`)).text();
  ok(/<h1>Untitled<\/h1>/.test(sp) && /<svg class="dg board" data-board viewBox="0 0 1200 600"/.test(sp) && sp.includes("<code>Align: take .reelplanner/align/2026-12-18-surface</code>") && sp.includes('id="dock"') && sp.includes('<body data-session="2026-12-18-surface"') && rp("check", sdir).status === 0,
    "the surface is a free page holding one empty board and the handing-over line, and passes check");
  const op = rp("open");
  ok(op.status === 0 && op.stdout.includes(`Page: ${sbase}/`) && op.stdout.includes("2026-12-18-surface") && servingPid() === detached[0], "open with no folder finds the newest session, on the server it already has", op.stdout + op.stderr);
  await sendReply({ kind: "choice", about: "Which first?", value: "The queue" });
  writeFileSync(spage, readFileSync(spage, "utf8") + "<section><h2>Kept</h2><p>Written before the restart.</p></section>\n");
  process.kill(servingPid());
  ok(await until(() => servingPid() === 0), "a server that is stopped takes its record with it");
  const op2 = rp("open", sdir, "--port", String(sport));
  detached.push(servingPid());
  await new Promise((r) => setTimeout(r, 100)); // `open` held this process up: let it see that the stopped server closed the connection it kept
  const keptBox = await boxNow();
  ok(op2.status === 0 && servingPid() !== detached[0] && keptBox.replies.length === 1 && keptBox.replies[0].value === "The queue" && keptBox.read === 0 && (await (await fetch(`${sbase}/main`)).text()).includes("Written before the restart."),
    "after its server has stopped, open starts one again: the page and what was sent from it are as they were", op2.stdout + op2.stderr);
  const st2 = rp("start", "The retry path", "--port", String(testPort(8953, 2)), "--date", "2026-12-18");
  const tdir = join(repo, ".reelplanner/align/2026-12-18-retry-path");
  try { detached.push(JSON.parse(readFileSync(join(tdir, "serving.json"), "utf8")).pid); } catch { /* the check below says it did not start */ }
  ok(st2.status === 0 && /<h1>The retry path<\/h1>/.test(readFileSync(join(tdir, "page.html"), "utf8")) && st2.stdout.includes("Align: take .reelplanner/align/2026-12-18-retry-path"), "start with a topic names the surface and its folder", st2.stdout + st2.stderr);
  ok(rp("open", join(repo, "nowhere")).status === 1, "open refuses a folder that holds no session");

  // ── which session a reply is for ──
  const n0 = (await boxNow()).replies.length, sent = { kind: "text", value: "Whose?" }, codes = [];
  for (const id of [undefined, "", null, 0, false, [], {}, true, "0123456789abcdef", ` ${sessionId(sdir)}`, [sessionId(sdir)], sessionId(tdir)]) codes.push((await replyTo(sbase, sent, id)).status);
  ok(codes.every((c) => c === 409) && (await boxNow()).replies.length === n0, "a reply with no session, an empty one, one that is not text, or another session's is refused and not kept", codes.join());
  ok(/load the page again/.test((await (await replyTo(sbase, sent)).json()).error), "a tab from before replies named their session is told to load the page again");
  ok((await fetch(`${sbase}/events`)).status === 409, "and is not told of changes, which would make it load itself again as this session");
  ok(sessionId(sdir) !== sessionId(tdir) && (await fetch(`${sbase}/main`)).headers.get("x-align-session") === sessionId(sdir), "every answer says which session it is from");
  const copy = join(repo, ".reelplanner/align/copy"); cpSync(sdir, copy, { recursive: true });
  ok(readFileSync(join(copy, "session.id"), "utf8") === readFileSync(join(sdir, "session.id"), "utf8") && sessionId(copy) !== sessionId(sdir), "a copy of a session's folder is another session");
  rmSync(copy, { recursive: true });
  // a session's folder deleted and made again at the same path, its server still running: that server takes nothing for the new one
  const again = ["start", "Again", "--slug", "again", "--date", "2026-12-18"], adir = join(repo, ".reelplanner/align/2026-12-18-again"), serving = (d) => JSON.parse(readFileSync(join(d, "serving.json"), "utf8"));
  rp(...again, "--port", String(testPort(8953, 3))); const a1 = serving(adir), id1 = sessionId(adir); detached.push(a1.pid);
  rmSync(adir, { recursive: true }); mkdirSync(adir); writeFileSync(join(adir, "page.html"), "<h1>Again</h1>");
  let got410 = 0; try { got410 = (await replyTo(`http://127.0.0.1:${a1.port}`, sent, id1)).status; } catch { got410 = -1; /* it had stopped already */ }
  ok((got410 === 410 || got410 === -1) && !readdirSync(adir).includes("inbox.jsonl"), "a folder deleted and made again: the server of the first takes no reply for the second", String(got410));
  ok(await until(async () => { try { await fetch(`http://127.0.0.1:${a1.port}/main`); return false; } catch { return true; } }), "and it stops");
  rp("open", adir, "--port", String(a1.port)); const a2 = serving(adir); detached.push(a2.pid);
  const abase = `http://127.0.0.1:${a2.port}`;
  ok(a2.port === a1.port && sessionId(adir) !== id1 && (await replyTo(abase, sent, id1)).status === 409 && (await replyTo(abase, sent, sessionId(adir))).status === 200, "the second, at the same path and address, is another session: a reply for the first is refused, its own is kept");
  const id2 = sessionId(adir); process.kill(a2.pid); await until(() => { try { serving(adir); return false; } catch { return true; } });
  rp("open", adir, "--port", String(a1.port)); detached.push(serving(adir).pid);
  ok(sessionId(adir) === id2 && (await replyTo(abase, sent, id2)).status === 200, "a server started again on the same folder is the same session");
  // a server from before this one, still up and recorded for the folder, is not used for its page
  process.kill(serving(adir).pid); await until(() => { try { serving(adir); return false; } catch { return true; } });
  const took = [], oldServer = createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
    const url = req.url.split("?")[0], json = (o) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(o));
    if (url === "/reply") { took.push(b); return json({ ok: true, n: took.length }); }
    if (url === "/inbox") return json({ replies: [], read: 0, max: 2000, watch: { live: false, until: 0 } });
    if (url === "/model.json") return json({ dir: adir });
    if (url === "/events") { res.writeHead(200, { "content-type": "text/event-stream" }); return res.write("retry: 200\n\n"); }
    res.writeHead(200, { "content-type": "text/html" }).end("<h1>Old</h1>"); }); });
  const oldPort = testPort(8953, 4); await new Promise((r) => oldServer.listen(oldPort, "127.0.0.1", r));
  writeFileSync(join(adir, "serving.json"), JSON.stringify({ port: oldPort, pid: process.pid }));
  const op3 = rpAsync("open", adir, "--port", String(testPort(8953, 5)));
  ok((await op3).includes(`Page: http://127.0.0.1:${testPort(8953, 5)}/`), "open does not use a server from before pages named their session", await op3);
  detached.push(serving(adir).pid);
  oldServer.closeAllConnections(); await new Promise((r) => oldServer.close(r));

  // ── whether anything is reading the inbox: said while `inbox --wait` waits, and no longer ──
  rp("inbox", sdir);
  ok(keptBox.watch.live === false && (await boxNow()).read === 1, "with no wait running the inbox is not watched");
  const w1 = spawn(process.execPath, [BIN, "align", "inbox", sdir, "--wait", "20"], { cwd: repo, stdio: ["ignore", "pipe", "pipe"] });
  let heard1 = ""; w1.stdout.on("data", (c) => (heard1 += c));
  ok(await until(async () => { const w = (await boxNow()).watch; return w.live && w.until > Date.now(); }), "while inbox --wait waits, the page is told the inbox is watched, and until when");
  await sendReply({ kind: "text", value: "Go on." });
  await new Promise((r) => w1.on("exit", r));
  const ended = (await boxNow()).watch;
  ok(/#2 typed · "Go on\."/.test(heard1) && ended.live && ended.until === 0 && readWatch(sdir, Date.now() + WATCH_GRACE_MS + 1).live === false,
    "when the wait ends the inbox counts as watched for a few seconds more (a watch started again leaves no gap), then not", JSON.stringify(ended));
  const w2 = spawn(process.execPath, [BIN, "align", "inbox", sdir, "--wait", "20"], { cwd: repo, stdio: "ignore" });
  await until(async () => (await boxNow()).watch.until > 0);
  w2.kill("SIGKILL"); await new Promise((r) => w2.on("exit", r));
  ok(await until(async () => (await boxNow()).watch.live === false, 3000), "a wait whose command is killed outright stops by itself, and the inbox is no longer counted as watched");
  await sendReply({ kind: "text", value: "Anyone?" });
  await sleep(1200);
  ok((await boxNow()).read === 2, "and it takes no reply with it: one sent just after is still unread");
  const w4 = spawn(process.execPath, [BIN, "align", "inbox", sdir, "--wait", "20"], { cwd: repo, stdio: ["ignore", "pipe", "ignore"] });
  w4.stdout.destroy();
  await new Promise((r) => w4.on("exit", r));
  ok((await boxNow()).read === 2, "a reply printed to nobody (the reader's output is closed) is not marked read");
  ok(/#3 typed · "Anyone\?"/.test(rp("inbox", sdir).stdout) && (await boxNow()).read === 3, "it is read by the next command that has someone to print to");

  // ── in a browser: the bar at the bottom ──
  let chromium = null; try { ({ chromium } = await import("playwright-core")); } catch { /* skipped below */ }
  if (chromium && chromiumPath()) {
    const browser = await chromium.launch(launchOpts());
    try {
      const pg = await browser.newPage({ viewport: { width: 1200, height: 850 } });
      const text = (sel) => pg.locator(sel).first().textContent();
      const shows = (sel, re, ms) => until(async () => re.test(await text(sel)), ms);
      const place = (sel) => pg.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: Math.round(r.x), top: Math.round(r.top + scrollY), fixedTop: Math.round(r.top), w: Math.round(r.width) }; }, sel);
      await pg.goto(`${sbase}/`);
      ok(await shows("#dock-watch", /Inbox not watched: tell the agent in its chat/) && await pg.locator("svg[data-board] g.grid line").count() === 16 && !readFileSync(spage, "utf8").includes('class="grid"'),
        "the board has its numbered grid, laid on by the page and not kept in page.html; the bar says nothing is reading the inbox");
      ok(await shows("#dock-log summary", /Sent from this page: 3, all read/), "what was sent before is listed, from the server");
      const pivot = `<section data-status="waiting"><h2>Which first?</h2><div data-pivot="Queue or worker first?"><button data-reply="The queue">The queue</button><button data-reply="The worker">The worker</button></div><p id="quote">The worker retries a failed part three times.</p></section>\n`;
      writeFileSync(spage, readFileSync(spage, "utf8") + pivot);
      ok(await until(() => pg.locator("#dock-choices button").count().then((n) => n === 2)) && (await text("#dock-q")) === "Queue or worker first?", "the last question's choices are repeated in the bar");
      const barBefore = await place("#dock-choices button"), pageBefore = await place("#main button[data-reply]");
      writeFileSync(spage, readFileSync(spage, "utf8").replace('<section data-status="waiting">', '<section><h2>Added above</h2><p>The agent wrote this.</p><p>And this.</p></section>\n<section data-status="waiting">'));
      await until(() => pg.locator("text=Added above").count().then((n) => n === 1));
      const barAfter = await place("#dock-choices button"), pageAfter = await place("#main button[data-reply]");
      ok(pageAfter.top > pageBefore.top + 50 && barAfter.x === barBefore.x && barAfter.fixedTop === barBefore.fixedTop, "when the agent writes above a question its buttons move in the page, and stay where they were in the bar", JSON.stringify({ pageBefore, pageAfter, barBefore, barAfter }));
      await pg.locator("#dock-choices button").first().click();
      ok(await shows("#say-state", /#4 chosen: “The queue” · sent, not read yet/) && (await boxNow()).replies[3].about === "Queue or worker first?", "a choice clicked in the bar is sent with its question, and the bar says it is sent and not read");
      const barSent = await place("#dock-choices button");
      ok(await pg.locator('button[data-reply="The queue"][data-sent="sent"]').count() === 2 && barSent.w === barBefore.w, "both copies of the button show it as sent, at the size they were");
      rp("inbox", sdir);
      ok(await shows("#say-state", /read by the agent's inbox command\. That is delivery/) && await pg.locator('button[data-reply="The queue"][data-sent="read"]').count() === 2, "once the inbox command has printed it the bar says so, as delivery and not as the agent having seen it");
      // a comment about the text selected, sent while a wait is running
      const w3 = spawn(process.execPath, [BIN, "align", "inbox", sdir, "--wait", "20"], { cwd: repo, stdio: ["ignore", "pipe", "pipe"] });
      let heard3 = ""; w3.stdout.on("data", (c) => (heard3 += c));
      ok(await shows("#dock-watch", /Inbox watched until about \d\d:\d\d/), "while a wait is running the bar says the inbox is watched, and until when");
      await pg.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById("quote")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
      ok(await shows("#say-about q", /The worker retries a failed part three times\./), "text selected on the page is what a comment will be about");
      await pg.locator("#say-text").fill("Why three?"); await pg.locator("#say-text").press("Enter");
      await new Promise((r) => w3.on("exit", r));
      ok(/#5 typed · about "The worker retries a failed part three times\." · "Why three\?"/.test(heard3) && (await pg.locator("#say-text").inputValue()) === "", "a comment typed with text selected reaches the agent with that text", heard3);
      // an unread reply grows old: the bar says to use the chat
      await sendReply({ kind: "text", value: "Still there?" });
      const lines = readFileSync(join(sdir, "inbox.jsonl"), "utf8").trim().split("\n"), last = JSON.parse(lines.pop());
      writeFileSync(join(sdir, "inbox.jsonl"), [...lines, JSON.stringify({ ...last, at: new Date(Date.now() - 125000).toISOString() })].join("\n") + "\n");
      await pg.reload();
      ok(await shows("#say-state", /#6 typed: “Still there\?” · not read after 2 min: say it in the agent's chat, and that it repeats this reply/) && await shows("#dock-watch", /Inbox not watched/),
        "a reply unread after a minute, with nothing watching: the bar says to say it in the agent's chat");
      // what is being typed is kept when the page loads again; what was sent is there after the server is started again
      await pg.locator("#say-text").fill("half a thought");
      writeFileSync(spage, readFileSync(spage, "utf8") + "<p>One more line.</p>\n");
      await until(() => pg.locator("text=One more line.").count().then((n) => n === 1));
      ok((await pg.locator("#say-text").inputValue()) === "half a thought", "what is being typed is kept while the page loads again");
      process.kill(servingPid());
      ok(await shows("#dock-watch", /This page's server has stopped: nothing can be sent from here\. Tell the agent in its chat/), "when the server stops the bar says so, and where to say it instead");
      await pg.locator("#dock-choices button").nth(1).click();
      ok(await shows("#say-state", /Not sent: the page's server is not answering\. Tell the agent in its chat/) && await pg.locator('#dock-choices button[data-sent="failed"]').count() === 1, "a click then is shown as not sent");
      await until(() => servingPid() === 0);
      rp("open", sdir, "--port", String(sport)); detached.push(servingPid());
      ok(await shows("#dock-log summary", /Sent from this page: 6, 1 not read yet/, 15000) && (await pg.locator("#say-text").inputValue()) === "half a thought" && await pg.locator("text=One more line.").count() === 1,
        "with the server started again the open page comes back by itself: the page, what was sent and what was being typed");

      // the line that hands a new surface over is in sight when the page opens, above the bar, in a small window too
      const tport = JSON.parse(readFileSync(join(tdir, "serving.json"), "utf8")).port;
      for (const [width, height] of [[1200, 850], [1000, 600]]) {
        const np = await browser.newPage({ viewport: { width, height } });
        await np.goto(`http://127.0.0.1:${tport}/`);
        await until(() => np.locator("#dock").isVisible());
        const seen = await np.evaluate(() => { const h = document.getElementById("hand").getBoundingClientRect(), d = document.getElementById("dock").getBoundingClientRect(); return { top: h.top, bottom: h.bottom, bar: d.top }; });
        ok(seen.top >= 0 && seen.bottom <= seen.bar, `a new surface opens with the line for the agent in sight, not under the bar (${width} by ${height})`, JSON.stringify(seen));
        await np.close();
      }

      // another session at the address of one whose server stopped: a tab of the first stays on the first, sends
      // nothing to the second, and comes back when its own session does. The second is in another repo, of the same name.
      const repo2 = join(repo, "other"), odir = join(repo2, ".reelplanner/align/2026-12-18-surface"), opage = join(odir, "page.html");
      const otherPid = () => JSON.parse(readFileSync(join(odir, "serving.json"), "utf8")).pid;
      mkdirSync(repo2); execFileSync("git", ["init", "-q"], { cwd: repo2 });
      const mdPage = await browser.newPage();
      process.kill(servingPid()); await until(() => servingPid() === 0);
      rp("start", "--repo", repo2, "--port", String(sport), "--date", "2026-12-18"); detached.push(otherPid());
      const elsewhere = /Another session is at this address now: nothing can be sent from this tab/;
      ok(await shows("#dock-watch", elsewhere, 15000) && (await text("#say-state")).includes("reelplanner align open .reelplanner/align/2026-12-18-surface"), "a tab whose address now serves another session says so, and how to show its own again", JSON.stringify([await text("#dock-watch"), await text("#say-state")]));
      writeFileSync(opage, readFileSync(opage, "utf8") + "<p>The other session.</p>\n"); await sleep(1500);
      ok(await pg.locator("text=One more line.").count() === 1 && await pg.locator("text=The other session.").count() === 0 && await shows("#dock-watch", elsewhere, 1000), "it keeps showing its own session, and does not follow the other's changes");
      await pg.locator("#dock-choices button").nth(1).click();
      ok(await shows("#say-state", /Not sent: another session is at this address now/) && (await boxNow()).replies.length === 0, "a choice clicked there is not sent, and the other session's inbox stays empty");
      await pg.locator("#say-text").press("Enter");
      ok(await shows("#say-state", /Not sent: another session is at this address now.*still in the box/) && (await pg.locator("#say-text").inputValue()) === "half a thought" && (await boxNow()).replies.length === 0, "nor is a typed direction, which stays in the box");
      // the plain page (align.md), which is updated in place and not loaded again, is held to the same
      process.kill(otherPid()); await until(() => { try { return !otherPid(); } catch { return true; } });
      rp("open", dir, "--port", String(sport)); detached.push(JSON.parse(readFileSync(join(dir, "serving.json"), "utf8")).pid);
      await mdPage.goto(`${sbase}/`);
      const h1 = await mdPage.locator("h1").textContent();
      await until(async () => /Inbox/.test(await mdPage.locator("#dock-watch").textContent()));
      process.kill(detached.at(-1)); await sleep(600);
      rp("open", odir, "--port", String(sport)); detached.push(otherPid());
      ok(await until(async () => elsewhere.test(await mdPage.locator("#dock-watch").textContent()), 15000) && (await mdPage.locator("h1").textContent()) === h1, "a tab on an align.md page keeps its own session too");
      // its own session back at the address: the tab is usable again
      process.kill(otherPid()); await sleep(600);
      rp("open", sdir, "--port", String(sport)); detached.push(servingPid());
      ok(await shows("#dock-watch", /Inbox not watched/, 15000) && (await pg.locator("#say-text").inputValue()) === "half a thought" && await pg.locator("text=One more line.").count() === 1, "when its own session is served there again the tab takes up where it was");
      await pg.locator("#say-text").press("Enter");
      ok(await until(async () => (await boxNow()).replies.at(-1)?.value === "half a thought"), "and what is typed is sent to it");

      // this page, at a server from before replies named their session, which would keep anything: the page sends nothing,
      // whether it has noticed or not
      process.kill(servingPid()); await until(() => servingPid() === 0);
      await new Promise((r) => oldServer.listen(sport, "127.0.0.1", r));
      await pg.evaluate(() => { document.querySelector("#dock-choices button").click(); });
      ok(await shows("#say-state", /Not sent: /) && took.length === 0, "a click at once, before the tab has noticed an older server at its address, is not sent", took.join());
      ok(await shows("#dock-watch", elsewhere, 15000), "it then says another session is there");
      await pg.locator("#dock-choices button").nth(1).click(); await pg.locator("#say-text").fill("not for you"); await pg.locator("#say-text").press("Enter");
      ok(await shows("#say-state", /Not sent: another session is at this address now.*still in the box/) && took.length === 0, "and neither a choice nor a typed direction is sent to it", took.join());
      oldServer.closeAllConnections(); await new Promise((r) => oldServer.close(r));

      // a tab left open on a folder that is deleted and made again, served at the same address
      const rport = testPort(8953, 6), rdir = join(repo, ".reelplanner/align/2026-12-18-remade"), mk = () => { rp("start", "Remade", "--slug", "remade", "--date", "2026-12-18", "--port", String(rport)); detached.push(serving(rdir).pid); };
      mk(); const tab = await browser.newPage(); await tab.goto(`http://127.0.0.1:${rport}/`);
      await until(async () => /Inbox not watched/.test(await tab.locator("#dock-watch").textContent()));
      await tab.locator("#say-text").fill("for the first");
      const gone = serving(rdir).pid; rmSync(rdir, { recursive: true }); await until(() => { try { process.kill(gone, 0); return false; } catch { return true; } });
      mk();
      ok(await until(async () => elsewhere.test(await tab.locator("#dock-watch").textContent()), 15000), "a tab on a folder that was deleted and made again says another session is there");
      await tab.locator("#say-text").press("Enter"); await sleep(500);
      ok(!readdirSync(rdir).includes("inbox.jsonl") && (await tab.locator("#say-text").inputValue()) === "for the first", "and what was typed for the first is not sent to the second");
      await tab.reload(); await until(async () => /Inbox not watched/.test(await tab.locator("#dock-watch").textContent()));
      ok((await tab.locator("#say-text").inputValue()) === "", "nor put in its box when the page is loaded again");
    } finally { await browser.close(); }
  } else console.log("· skipped the in-browser checks: playwright-core or Chromium is not available here");
} finally { server?.kill(); for (const pid of detached) { try { if (pid) process.kill(pid); } catch { /* it had stopped */ } } rmSync(repo, { recursive: true, force: true }); }
console.log(failed ? `\n${failed} failing` : "\nall passed");
process.exit(failed ? 1 : 0);
