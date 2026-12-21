// `reelplanner align` (issue #57): the record of an alignment session, align.md, and the page that follows it. On a
// scratch repo: `new` makes the folder; the page shows the repo's own lines for each `at:`, never text typed into the
// record, and masks a key in them; `check` holds a claim about the code to its lines and a settled gap to how it was
// settled, and `--done` to nothing open; `prompt` starts the voice partner; `serve` tells an open page of a change to
// align.md or to a file it points at.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { ROOT, testPort, serverUp } from "../lib/env.mjs";
import { parseAlign, readRef, flowSteps, MAX_LINES } from "../lib/align.mjs";

const repo = mkdtempSync(join(tmpdir(), "rp-align-"));
const BIN = join(ROOT, "bin", "reelplanner.mjs");
const rp = (...a) => spawnSync(process.execPath, [BIN, "align", ...a], { cwd: repo, encoding: "utf8" });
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
  const events = await fetch(`${base}/events`), reader = events.body.getReader(), dec = new TextDecoder();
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
  const b2 = `http://127.0.0.1:${port2}`, postReply = (body, headers = {}) => fetch(`${b2}/reply`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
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
  ok(pn.status === 0 && /2 pinned/.test(pn.stdout) && (readFileSync(cpage, "utf8").match(/data-seen="[0-9a-f]{12}"/g) || []).length === 2 && rp("check", cdir).stdout.startsWith("✓"), "pin writes each statement's lines' hash, and check passes", pn.stdout);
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
} finally { server?.kill(); rmSync(repo, { recursive: true, force: true }); }
console.log(failed ? `\n${failed} failing` : "\nall passed");
process.exit(failed ? 1 : 0);
