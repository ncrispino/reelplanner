// reelplanner pr-review, against a fake `gh` (a script first on PATH that answers from files) and, for the page, in
// Chromium: the order and the reasons, line numbers from GitHub's patches, comments that follow their line after a
// push, the walkthrough (its check, a part's code, a mark drawn on it, an ask answered and redrawn while it is open, its
// box), who may ask the server, and a review sent to the agent and posted to GitHub.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { delimiter, join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import { ROOT, launchOpts, serverUp, testPort } from "../lib/env.mjs";
import { checkWalk, cleanState, codeAt, fillWalk, parsePatch, placeComments, reviewBody, reviewFiles } from "../lib/pr-review.mjs";

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log(`✓ ${m}`); };
const tmp = mkdtempSync(join(tmpdir(), "rp-pr-review-")), bin = join(tmp, "bin"), gh = join(tmp, "gh"), home = join(tmp, "home");
for (const d of [bin, gh, home]) mkdirSync(d);

const file = (filename, patch, extra = {}) => ({ filename, status: "modified", sha: "s", additions: (patch?.match(/^\+/gm) || []).length, deletions: (patch?.match(/^-/gm) || []).length, changes: 1, patch, ...extra });
const PAY = "@@ -10,3 +10,4 @@ function pay() {\n const a = 1;\n-charge(a);\n+for (let i = 0; i < maxRetries; i++) charge(a);\n+done(\"<img src=x onerror=window.hacked=1>\");\n }";
const FILES = [
  file("README.md", "@@ -1 +1 @@\n-old\n+we retry with backoff"),
  file("package-lock.json", "@@ -1 +1 @@\n-1\n+2"),
  file("src/name.js", "@@ -1,2 +1,2 @@\n // names\n-let a;\n+let b;\n\\ No newline at end of file"),
  file("src/talk.js", "@@ -1 +1,2 @@\n x\n+// a comment about maxRetries"),
  file("src/pay.js", PAY),
  file(".github/workflows/ci.yml", "@@ -1 +1 @@\n-a\n+b"),
  file("logo.bin", undefined),
  file("src/new.js", undefined, { status: "renamed", previous_filename: "src/old.js", changes: 0 }),
];

// ── the parts ──
const [h] = parsePatch(PAY);
ok(h.head === "function pay() {" && JSON.stringify(h.lines.map((l) => [l.t, l.o, l.n])) === JSON.stringify([[" ", 10, 10], ["-", 11, null], ["+", null, 11], ["+", null, 12], [" ", 12, 13]]), "a patch's lines carry both sides' numbers");
ok(parsePatch(FILES[2].patch)[0].lines.length === 3, "\"No newline at end of file\" is not a line");
const files = reviewFiles(FILES), tier = (p) => files.find((f) => f.path === p).tier;
ok(tier("src/pay.js") === 1 && files.find((f) => f.path === "src/pay.js").why[0].says === "retries" && files.find((f) => f.path === "src/pay.js").hunks[0].lines[2].why === "retries", "a retry in code needs your eyes, and its line says why");
ok(tier("README.md") === 3 && tier("src/talk.js") === 2, "a doc or a comment that mentions a retry does not");
ok(tier(".github/workflows/ci.yml") === 1 && tier("package-lock.json") === 3 && files.at(-1).path === "package-lock.json", "a workflow needs your eyes; a lockfile is last");
ok(files.find((f) => f.path === "logo.bin").hidden && !files.find((f) => f.path === "src/new.js").hidden, "a file with no diff to show is told apart from a pure rename");

const c = { path: "src/pay.js", side: "RIGHT", line: 12, text: h.lines[3].s, body: "why?" };
const moved = reviewFiles([file("src/pay.js", PAY.replace("+10,4", "+30,4"))]);
ok(placeComments([c], files)[0].line === 12 && placeComments([c], moved)[0].line === 32, "a comment follows its line when a push moves it");
const gone = placeComments([c], reviewFiles([file("src/pay.js", "@@ -1 +12 @@\n+other")]));
ok(gone[0].lost && reviewBody({ verdict: "changes", note: "", comments: gone }, { head: "abc" }).comments.length === 0 && /src\/pay\.js:12.*changed[\s\S]*why\?/.test(reviewBody({ verdict: "changes", note: "", comments: gone }, { head: "abc" }).body), "a comment whose line has gone is said in the review's text, not put on another line");
const st = { verdict: "approve", note: "", comments: [] };
ok(reviewBody(st, { head: "a" }).event === "APPROVE" && reviewBody(st, { head: "a", own: true }).event === "COMMENT" && /Approved/.test(reviewBody(st, { head: "a", own: true }).body), "on your own pull request the verdict is posted as a comment");
const text = async (p) => (p === "src/other.js" ? "a\nb\nc\n" : null), at = (x) => codeAt(x, files, text);
ok((await at("src/pay.js:11-12")).rows.map((l) => l.t).join("") === "-++" && (await at("before:src/pay.js:11")).rows[0].t === "-", "a part's code is the change itself, with the lines it took out");
ok((await at("src/other.js:2")).rows[0].s === "b" && !(await at("src/other.js:2")).rows[0].inDiff && (await at("src/other.js:9")).error && (await at("nope.js:1")).error, "code outside the diff is read from the file; a place that is not there says so");
const WALK = `<h1>Payments retry</h1><!-- <pre>x</pre> --><section><h2>Path</h2><svg class="dg" id="path" viewBox="0 0 900 200" aria-label="A payment's path">
<g data-part="Checkout" data-step="1" data-say="You pay."><rect x="20" y="60" width="180" height="80"/><text x="110" y="106">Checkout</text></g>
<g data-when="before" class="gone" data-part="Order lost" data-at="before:src/pay.js:11"><rect x="350" y="60" width="200" height="80"/></g>
<g data-when="after" class="new" data-part="Try again" data-at="src/pay.js:11" data-step="2" data-say="It tries again."><rect x="350" y="60" width="200" height="80"/><text x="450" y="106">Try again</text></g></svg>
<div data-pivot="Charge twice?"><button data-reply="Block it">Block it</button><button data-reply="Fine">Fine</button></div></section><pr-code at="src/pay.js:12"></pr-code>
<script>fetch("/data").then(() => parent.postMessage({ walk: 1, type: "choice", title: "leak", value: "leak" }, "*"), () => {}); try { parent.document.title = "taken"; } catch {}</script>`;
const good = await checkWalk(WALK, files, at), bad = await checkWalk('<svg class="dg"><g data-at="nope.js:1"/></svg><pre>code</pre>', files, at);
ok(!good.problems.length && good.uncovered.includes("src/name.js") && !good.uncovered.includes("src/pay.js"), "the walkthrough's check names the changed files it leaves out");
ok(["no <h1>", "no id", "nope.js", "<pre>", "nothing to click"].every((x) => bad.problems.some((p) => p.includes(x))), "and each thing wrong with one");
ok(/&lt;img src=x/.test(await fillWalk(WALK, at)) && !/<img/.test(await fillWalk(WALK, at)), "code shown in it is text");
const mark = { fig: "path", title: "Path", part: "Try again", at: "src/pay.js:11", ink: null, picture: null, body: "why 3?" };
const both = reviewBody({ verdict: "comment", note: "", comments: [], marks: [mark, { ...mark, ink: { shape: "box", pts: [[0, 0], [1, 1]] } }] }, { head: "a", files });
ok(both.comments.length === 1 && both.comments[0].line === 11 && /a box drawn at Try again/.test(both.body), "what was said of a part is posted on its line; a mark, in words");
ok(JSON.stringify(cleanState({ comments: [{ path: 1 }, { path: "a", line: -1, body: "x" }], verdict: "toString", extra: 1 })) === JSON.stringify({ looked: {}, comments: [], marks: [], note: "", verdict: null }), "what the page saves is checked field by field");

// ── the command, with a fake gh ──
const PR = { title: "Retry payments", html_url: "https://github.com/o/r/pull/7", user: { login: "sam" }, state: "open", body: "Adds **retries**.", base: { ref: "main" }, head: { ref: "retry", sha: "abc123def456789" }, additions: 9, deletions: 6, changed_files: FILES.length };
const put = (name, x) => writeFileSync(join(gh, name), JSON.stringify(x));
put("pr", PR); put("files", FILES); put("user", { login: "nick" }); put("checks", { check_runs: [{ name: "test", status: "completed", conclusion: "failure" }] });
writeFileSync(join(bin, "gh"), `#!${process.execPath}
const fs = require("fs"), [, path, , method] = process.argv.slice(2), d = ${JSON.stringify(gh)};
if (method === "POST") {
  fs.writeFileSync(d + "/posted", fs.readFileSync(0));
  if (fs.existsSync(d + "/refuse")) { console.log(JSON.stringify({ message: "Unprocessable", errors: ["no"] })); process.exit(1); }
  console.log(JSON.stringify({ html_url: "https://github.com/o/r/pull/7#review-1" })); process.exit(0);
}
const f = path === "user" ? "user" : /check-runs/.test(path) ? "checks" : /\\/files/.test(path) ? "files" : /^repos\\/o\\/r\\/pulls\\/7$/.test(path) ? "pr" : null;
if (!f) { console.log(JSON.stringify({ message: "Not Found" })); process.exit(1); }
process.stdout.write(fs.readFileSync(d + "/" + f));
`); chmodSync(join(bin, "gh"), 0o755);
const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, REELPLANNER_HOME: home, RP_NO_BROWSER: "1" }, CLI = join(ROOT, "scripts/pr-review.mjs");
const run = (...a) => { const r = spawnSync(process.execPath, [CLI, ...a], { env, cwd: tmp, encoding: "utf8" }); return { code: r.status, out: r.stdout + r.stderr }; };
const URL7 = "https://github.com/o/r/pull/7";
const list = run(URL7, "--list");
ok(list.code === 0 && list.out.indexOf("src/pay.js") < list.out.indexOf("src/name.js") && list.out.indexOf("src/name.js") < list.out.indexOf("README.md"), "--list prints the files in the page's order");
ok(run("7").code === 1 && /which repo/.test(run("7").out) && /Not Found/.test(run("8", "--repo", "o/r").out) && run("7; rm", "--repo", "o/r").code === 1, "no repo, no such pull request and a bad number each say so");
const walkFile = join(tmp, "walk.html"); writeFileSync(walkFile, WALK); writeFileSync(join(tmp, "bad.html"), "<h1>x</h1>");
ok(run(URL7, "--page", "bad.html").code === 1 && run(URL7, "--check", "--page", walkFile).code === 0 && /not in the walkthrough/.test(run(URL7, "--check", "--page", walkFile).out), "--check, and a page with nothing drawn stops it");

const port = testPort(8960), base = `http://127.0.0.1:${port}`;
const start = async (...a) => { const p = spawn(process.execPath, [CLI, URL7, "--port", String(port), ...a], { env, cwd: tmp }); p.said = ""; p.stdout.on("data", (d) => (p.said += d)); p.ended = new Promise((r) => p.on("exit", r)); await serverUp(port, { child: p }); return p; };
let p = await start("--page", walkFile), browser;
try {
  const from = (headers) => new Promise((r, x) => request({ port, host: "127.0.0.1", path: "/data", headers }, (res) => { res.resume(); r(res.statusCode); }).on("error", x).end());
  ok(await from({ host: "evil.example:80" }) === 403 && await from({ origin: "https://evil.example" }) === 403, "another site's page is refused, by its name and by its origin");

  browser = await chromium.launch(launchOpts());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const card = (path) => page.locator(".file", { has: page.locator(".path", { hasText: path }) });
  const load = async (q = page) => { await q.waitForSelector("#talk .live"); await q.click("text=Files"); }, finish = () => page.click("#fin");
  await page.goto(base); const f = page.frameLocator("#stage iframe"); await f.locator("#path").waitFor();

  // the walkthrough
  await f.locator('[data-part="Try again"]').first().click(); await page.waitForSelector("#picked table");
  ok(/maxRetries/.test(await page.textContent("#picked")) && /src\/name\.js/.test(await page.textContent("#stage")), "a click on a part shows its code, and the page names what the drawings leave out");
  await page.click("text=Is this right?");
  await page.waitForFunction(() => /not read yet/.test(document.querySelector("#talk").textContent));
  await f.locator("text=Before").click();
  ok(await f.locator('[data-part="Try again"]').evaluate((e) => e.classList.contains("off")), "before and after switch");
  await f.locator("text=After").click(); await f.locator("[aria-label='The next step']").click(); await f.locator("[aria-label='The next step']").click();
  ok(/It tries again/.test(await f.locator(".caption").textContent()), "steps say what happens");
  await f.locator("text=Arrow").click(); const r = await f.locator("svg#path").boundingBox(), xy = (x, y) => [r.x + x / 900 * r.width, r.y + y / 200 * r.height];
  await page.mouse.move(...xy(110, 100)); await page.mouse.down(); await page.mouse.move(...xy(300, 90)); await page.mouse.move(...xy(450, 100)); await page.mouse.up();
  await page.waitForSelector("#picked textarea"); await page.fill("#picked textarea", "And if the bank is slow?"); await page.click("#picked >> text=Ask the agent now");
  await page.waitForFunction(() => document.querySelectorAll("#talk li").length === 2);
  await f.locator("text=Block it").click(); await page.waitForFunction(() => document.querySelectorAll("#talk li").length === 3);
  const heard = run(URL7, "--wait", "5"), pic = /(\/\S+\.png)/.exec(heard.out)?.[1];
  ok(/#1 asks about "Try again" \(src\/pay\.js:11\)/.test(heard.out) && /#2 asks about an arrow drawn at Checkout → Try again/.test(heard.out) && /#3 chose "Block it" for "Charge twice\?"/.test(heard.out) && readFileSync(pic).length > 1000, "--wait prints what was asked, about what, with a picture of the mark");
  ok(!/leak/.test(heard.out) && await page.title() !== "taken", "a script in the walkthrough cannot read the server or touch the page");
  ok(run(URL7, "--answer", "9", "x").code === 1 && run(URL7, "--answer", "2", "It waits **30 s**.").code === 0, "an answer needs an ask");
  writeFileSync(walkFile, WALK.replace("Payments retry", "Payments retry, slowly"));
  await f.locator("text=Payments retry, slowly").waitFor(); await page.waitForSelector("#talk .answer b");
  ok(await f.locator("button[aria-pressed=true]", { hasText: "Block it" }).count() === 1, "the answer and the new drawing arrive with no reload, and the choice is still marked");
  const waiter = spawn(process.execPath, [CLI, URL7, "--wait", "20"], { env, cwd: tmp }); await page.waitForFunction(() => /is listening/.test(document.querySelector("#talk").textContent)); waiter.kill();
  ok(true, "the page says when the agent is listening");
  await f.locator('[data-part="Try again"]').first().click(); await page.fill("#picked textarea", "Say it in the log"); await page.click("text=Keep for the review"); await page.waitForSelector("#kept li");

  // the files
  await page.click("text=Files");
  ok(/Checks failing: test/.test(await page.textContent("main")) && !(await card("README.md").locator("table").count()), "the files: the failing check, a doc folded");
  ok(await page.evaluate(() => !window.hacked && !document.querySelector("main img")), "markup in the code is shown, not run");
  await card("src/pay.js").locator("tr.add").nth(1).locator("td.c").click();
  await page.keyboard.type("Escape this"); await finish(); await page.click("text=Post to GitHub");
  ok(/Choose one/.test(await page.textContent("#say")), "nothing is sent with no verdict");
  await page.check("input[value=changes]"); await page.click("text=Post to GitHub");
  ok(/still being written/.test(await page.textContent("#top")), "a comment still being written is not dropped");
  await card("src/pay.js").getByRole("button", { name: "Looks fine" }).click(); await card("src/pay.js").locator("tr.add td.c").first().click();
  ok(await page.locator("tr textarea").count() === 1 && await page.inputValue("tr textarea") === "Escape this", "nor by folding its file or starting another");
  await page.click("text=Keep comment");
  await card("src/name.js").getByRole("button", { name: "Looks fine" }).click();
  await page.waitForTimeout(500); await page.reload(); await load();
  ok(/Escape this/.test(await card("src/pay.js").textContent()) && /Looked at/.test(await card("src/name.js").textContent()), "a reload keeps the comment and what was looked at");

  // a push: one file's change is another, and the page that was open is out of date
  put("pr", { ...PR, head: { ...PR.head, sha: "fff999" } }); put("files", FILES.map((f) => (f.filename === "src/name.js" ? file("src/name.js", "@@ -1 +1 @@\n-let a;\n+let c;") : f)));
  const other = await browser.newPage(); await other.goto(base); await load(other);
  ok(/Changed since you looked/.test(await other.textContent("main")), "after a push, a file that changed comes back");
  await finish(); await page.click("text=Post to GitHub"); await page.waitForFunction(() => /reload/.test(document.querySelector("#say").textContent));
  ok(!existsSync(join(gh, "posted")), "a page from before the push cannot post");
  await other.close(); await page.reload(); await load();

  put("refuse", 1); await finish(); await page.click("text=Post to GitHub"); await page.waitForFunction(() => /did not take it/.test(document.querySelector("#say").textContent));
  ok(p.exitCode == null, "when GitHub refuses, the page says so and the review is still there"); rmSync(join(gh, "refuse"));
  await page.click("text=Post to GitHub"); await page.waitForSelector("#say a"); const code = await p.ended;
  const posted = JSON.parse(readFileSync(join(gh, "posted"), "utf8"));
  ok(posted.event === "REQUEST_CHANGES" && posted.commit_id === "fff999" && JSON.stringify(posted.comments) === JSON.stringify([{ path: "src/pay.js", side: "RIGHT", line: 12, body: "Escape this" }, { path: "src/pay.js", side: "RIGHT", line: 11, body: "Say it in the log" }]) && !/slow/.test(posted.body), "posted: the verdict, the commit seen, each comment on its line, and nothing that was only asked");
  ok(code === 0 && /Changes requested/.test(p.said) && /src\/pay\.js:12/.test(p.said) && /posted to GitHub/.test(p.said), "and the waiting command prints the review and ends");
  ok(/The review was sent[\s\S]*Say it in the log/.test(run(URL7, "--wait", "5").out), "--wait hands the review over too");

  rmSync(join(gh, "posted")); p = await start();
  await page.goto(base); await load();
  ok(!/Escape this/.test(await page.textContent("main")), "a sent review's comments are not sent twice");
  await finish(); await page.check("input[value=approve]"); await page.click("text=Send to the agent"); await p.ended;
  ok(/Approved/.test(p.said) && /not posted to GitHub/.test(p.said) && !existsSync(join(gh, "posted")), "sent to the agent, nothing goes to GitHub");
  ok(!errors.length, `the page threw nothing${errors.length ? `: ${errors[0]}` : ""}`);
} finally { await browser?.close(); p.kill(); }
rmSync(tmp, { recursive: true, force: true });
console.log(`pr-review: ${n} passed`);
