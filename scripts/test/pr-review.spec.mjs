// reelplanner pr-review, against a fake `gh` (a script first on PATH that answers from files) and, for the page, in
// Chromium: the order and the reasons, line numbers from GitHub's patches, comments that follow their line after a
// push, the notes' check, who may ask the server, and a review sent to the agent and posted to GitHub.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { delimiter, join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import { ROOT, launchOpts, serverUp, testPort } from "../lib/env.mjs";
import { cleanState, parseNotes, parsePatch, placeComments, reviewBody, reviewFiles } from "../lib/pr-review.mjs";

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
const notes = parseNotes("Overview.\n\n## src/pay.js:11\nLook.\n\n## nope.js\nx\n\n## src/pay.js:99\ny", files);
ok(notes.overview === "Overview." && notes.notes[0].line === 11 && notes.problems.length === 2, "notes: an overview, a line's note, and the two that fit nothing named");
ok(JSON.stringify(cleanState({ comments: [{ path: 1 }, { path: "a", line: -1, body: "x" }], verdict: "toString", extra: 1 })) === JSON.stringify({ looked: {}, comments: [], note: "", verdict: null }), "what the page saves is checked field by field");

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
writeFileSync(join(tmp, "bad.md"), "## nope.js\nx"); writeFileSync(join(tmp, "notes.md"), "Payments now retry.\n\n## src/pay.js:11\nCould this charge twice?");
ok(run(URL7, "--notes", "bad.md").code === 1, "notes that fit nothing stop it");

const port = testPort(8960), base = `http://127.0.0.1:${port}`;
const start = async (...a) => { const p = spawn(process.execPath, [CLI, URL7, "--port", String(port), ...a], { env, cwd: tmp }); p.said = ""; p.stdout.on("data", (d) => (p.said += d)); p.ended = new Promise((r) => p.on("exit", r)); await serverUp(port, { child: p }); return p; };
let p = await start("--notes", "notes.md"), browser;
try {
  const from = (headers) => new Promise((r, x) => request({ port, host: "127.0.0.1", path: "/data", headers }, (res) => { res.resume(); r(res.statusCode); }).on("error", x).end());
  ok(await from({ host: "evil.example:80" }) === 403 && await from({ origin: "https://evil.example" }) === 403, "another site's page is refused, by its name and by its origin");

  browser = await chromium.launch(launchOpts());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const card = (path) => page.locator(".file", { has: page.locator(".path", { hasText: path }) });
  await page.goto(base); await page.waitForSelector("#finish");
  ok(/Checks failing: test/.test(await page.textContent("main")) && /Could this charge twice/.test(await card("src/pay.js").textContent()) && !(await card("README.md").locator("table").count()), "the page: the failing check, the note on its line, a doc folded");
  ok(await page.evaluate(() => !window.hacked && !document.querySelector("main img")), "markup in the code is shown, not run");
  await card("src/pay.js").locator("tr.add").nth(1).locator("td.c").click();
  await page.keyboard.type("Escape this"); await page.click("text=Post to GitHub");
  ok(/Choose one/.test(await page.textContent("#say")), "nothing is sent with no verdict");
  await page.check("input[value=changes]"); await page.click("text=Post to GitHub");
  ok(/still being written/.test(await page.textContent("#say")), "a comment still being written is not dropped");
  await card("src/pay.js").getByRole("button", { name: "Looks fine" }).click(); await card("src/pay.js").locator("tr.add td.c").first().click();
  ok(await page.locator("tr textarea").count() === 1 && await page.inputValue("tr textarea") === "Escape this", "nor by folding its file or starting another");
  await page.click("text=Keep comment");
  await card("src/name.js").getByRole("button", { name: "Looks fine" }).click();
  await page.waitForTimeout(500); await page.reload(); await page.waitForSelector("#finish");
  ok(/Escape this/.test(await card("src/pay.js").textContent()) && /Looked at/.test(await card("src/name.js").textContent()), "a reload keeps the comment and what was looked at");

  // a push: one file's change is another, and the page that was open is out of date
  put("pr", { ...PR, head: { ...PR.head, sha: "fff999" } }); put("files", FILES.map((f) => (f.filename === "src/name.js" ? file("src/name.js", "@@ -1 +1 @@\n-let a;\n+let c;") : f)));
  const other = await browser.newPage(); await other.goto(base); await other.waitForSelector("#finish");
  ok(/Changed since you looked/.test(await other.textContent("main")) && /before the last push/.test(await other.textContent("main")), "after a push, a file that changed comes back, and the notes say they are older");
  await page.click("text=Post to GitHub"); await page.waitForFunction(() => /reload/.test(document.querySelector("#say").textContent));
  ok(!existsSync(join(gh, "posted")), "a page from before the push cannot post");
  await other.close(); await page.reload(); await page.waitForSelector("#finish");

  put("refuse", 1); await page.click("text=Post to GitHub"); await page.waitForFunction(() => /did not take it/.test(document.querySelector("#say").textContent));
  ok(p.exitCode == null, "when GitHub refuses, the page says so and the review is still there"); rmSync(join(gh, "refuse"));
  await page.click("text=Post to GitHub"); await page.waitForSelector("#say a"); const code = await p.ended;
  const posted = JSON.parse(readFileSync(join(gh, "posted"), "utf8"));
  ok(posted.event === "REQUEST_CHANGES" && posted.commit_id === "fff999" && JSON.stringify(posted.comments) === JSON.stringify([{ path: "src/pay.js", side: "RIGHT", line: 12, body: "Escape this" }]), "posted: the verdict, the commit seen, the comment on its line");
  ok(code === 0 && /Changes requested/.test(p.said) && /src\/pay\.js:12/.test(p.said) && /posted to GitHub/.test(p.said), "and the waiting command prints the review and ends");

  rmSync(join(gh, "posted")); p = await start();
  await page.goto(base); await page.waitForSelector("#finish");
  ok(!/Escape this/.test(await page.textContent("main")), "a sent review's comments are not sent twice");
  await page.check("input[value=approve]"); await page.click("text=Send to the agent"); await p.ended;
  ok(/Approved/.test(p.said) && /not posted to GitHub/.test(p.said) && !existsSync(join(gh, "posted")), "sent to the agent, nothing goes to GitHub");
  ok(!errors.length, `the page threw nothing${errors.length ? `: ${errors[0]}` : ""}`);
} finally { await browser?.close(); p.kill(); }
rmSync(tmp, { recursive: true, force: true });
console.log(`pr-review: ${n} passed`);
