// A change on an align page (lib/align-change.mjs, lib/align-routes.mjs, docs/align.md "A change"), on a scratch repo
// whose remote is a folder, against a fake `gh` (a script first on PATH that answers from files): the work in a checkout
// and a pull request read the same way; which changed lines come under a request, a decision, routine or nothing; a
// decision kept, adjusted, and asked about again once it changes; a pull request made from work already on the page; and
// in Chromium, a part's code, a mark drawn, the decisions answered, and a review sent and posted to GitHub.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { delimiter, dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import { ROOT, launchOpts } from "../lib/env.mjs";
import { coverage, filesIn, filesOf, readChanges, readDecisions } from "../lib/align-change.mjs";
import { loadChange } from "../lib/align.mjs";
import { cleanState, parsePatch, placeComments, reviewBody, reviewFiles } from "../lib/align-review.mjs";

let n = 0; const ok = (c, m, x = "") => { assert.ok(c, `${m}${x ? `\n${x}` : ""}`); n++; console.log(`✓ ${m}`); };

// ── the files of a change, and a review's words ──
const file = (filename, patch, extra = {}) => ({ filename, status: "modified", sha: "s", additions: (patch?.match(/^\+/gm) || []).length, deletions: (patch?.match(/^-/gm) || []).length, changes: 1, patch, ...extra });
const PAY = "@@ -10,3 +10,4 @@ function pay() {\n const a = 1;\n-charge(a);\n+for (let i = 0; i < maxRetries; i++) charge(a);\n+done();\n }";
const FILES = [file("README.md", "@@ -1 +1 @@\n-old\n+we retry with backoff"), file("package-lock.json", "@@ -1 +1 @@\n-1\n+2"), file("src/name.js", "@@ -1,2 +1,2 @@\n // names\n-let a;\n+let b;\n\\ No newline at end of file"),
  file("src/talk.js", "@@ -1 +1,2 @@\n x\n+// a comment about maxRetries"), file("src/pay.js", PAY), file(".github/workflows/ci.yml", "@@ -1 +1 @@\n-a\n+b"), file("logo.bin", undefined), file("src/new.js", undefined, { status: "renamed", previous_filename: "src/old.js", changes: 0 })];
const [h] = parsePatch(PAY), files = reviewFiles(FILES), of = (p) => files.find((f) => f.path === p);
ok(JSON.stringify(h.lines.map((l) => [l.t, l.o, l.n])) === JSON.stringify([[" ", 10, 10], ["-", 11, null], ["+", null, 11], ["+", null, 12], [" ", 12, 13]]) && parsePatch(FILES[2].patch)[0].lines.length === 3, "a patch's lines carry both sides' numbers");
ok(of("src/pay.js").tier === 1 && of("src/pay.js").why[0].says === "retries" && of("README.md").tier === 3 && of("src/talk.js").tier === 2, "a retry in code needs your eyes; a doc or a comment that mentions one does not");
ok(of(".github/workflows/ci.yml").tier === 1 && files.at(-1).path === "package-lock.json" && of("logo.bin").hidden && !of("src/new.js").hidden, "a workflow needs your eyes, a lockfile is last, and a file with no diff is told from a pure rename");
const c = { path: "src/pay.js", side: "RIGHT", line: 12, text: h.lines[3].s, body: "why?" }, gone = placeComments([c], reviewFiles([file("src/pay.js", "@@ -1 +12 @@\n+other")]));
ok(placeComments([c], reviewFiles([file("src/pay.js", PAY.replace("+10,4", "+30,4"))]))[0].line === 32, "a comment follows its line when a push moves it");
ok(gone[0].lost && /src\/pay\.js:12.*changed[\s\S]*why\?/.test(reviewBody({ verdict: "changes", note: "", comments: gone }, { head: "a" }).body), "one whose line has gone is said in the review's text");
const st = { verdict: "approve", note: "", comments: [] };
ok(reviewBody(st, { head: "a" }).event === "APPROVE" && reviewBody(st, { head: "a", own: true }).event === "COMMENT" && /Approved/.test(reviewBody(st, { head: "a", own: true }).body), "on your own pull request the verdict is posted as a comment");
ok(JSON.stringify(cleanState({ verdict: "x", marks: [{ body: "" }], comments: [{ path: 1 }], extra: 1 })) === JSON.stringify(cleanState(null)), "a saved review keeps only the fields it may hold");

// ── a repo, its remote, and GitHub ──
const tmp = mkdtempSync(join(tmpdir(), "rp-align-change-")), repo = join(tmp, "shop"), hub = join(tmp, "acme", "shop.git"), bin = join(tmp, "bin"), api = join(tmp, "api");
for (const d of [repo, dirname(hub), bin, api]) mkdirSync(d, { recursive: true });
const git = (...a) => execFileSync("git", ["-C", repo, "-c", "user.email=a@example.com", "-c", "user.name=a", ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const put = (p, t) => { mkdirSync(dirname(join(repo, p)), { recursive: true }); writeFileSync(join(repo, p), t); };
writeFileSync(join(bin, "gh"), `#!/usr/bin/env node
const fs = require("fs"), [, , , path, , method] = process.argv, f = ${JSON.stringify(api)} + "/" + method + "-" + path.replace(/[/?=&]/g, "_");
if (method === "POST") { fs.writeFileSync(f, fs.readFileSync(0)); console.log(JSON.stringify({ html_url: "https://github.com/acme/shop/pull/7#review" })); }
else if (fs.existsSync(f)) process.stdout.write(fs.readFileSync(f)); else { console.log('{"message":"Not Found"}'); process.exit(1); }
`); chmodSync(join(bin, "gh"), 0o755);
const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, RP_NO_BROWSER: "1" };
const rp = (...a) => { const r = spawnSync(process.execPath, [join(ROOT, "bin", "reelplanner.mjs"), "align", ...a], { cwd: repo, encoding: "utf8", env }); return { ...r, out: r.stdout + r.stderr }; };
const lines = (a, b, f = (i) => `line ${i}`) => Array.from({ length: b - a + 1 }, (_, i) => f(a + i));
const OLD = [...lines(1, 9), "charge(a);", ...lines(11, 20)].join("\n") + "\n", NEW = OLD.replace("charge(a);\n", "for (let i = 0; i < maxRetries; i++) charge(a);\nwait(30);\nconst key = \"sk-ant-abcdefghijklmnop123456\";\n");
let server = null, browser = null;
try {
  execFileSync("git", ["init", "-q", "--bare", hub]); execFileSync("git", ["init", "-q", "-b", "main", repo]); git("remote", "add", "origin", hub);
  put("src/pay.js", OLD); put("src/log.js", "log(1);\n"); git("add", "-A"); git("commit", "-qm", "one"); git("push", "-q", "origin", "main"); git("fetch", "-q", "origin");
  const base = git("rev-parse", "HEAD");

  // ── the work in this checkout ──
  git("checkout", "-qb", "retry"); put("src/pay.js", NEW); put("src/fresh file.js", "a();\nb();\n");
  const made = rp("change"), dir = join(repo, ".reelplanner/align", readdirSync(join(repo, ".reelplanner/align"))[0]), D = join(dir, "decisions.md"), start = readFileSync(D, "utf8");
  ok(made.status === 0 && /-retry$/.test(dir) && made.out.includes("+3 -1\tsrc/pay.js   (costly: retries)") && made.out.includes("src/fresh file.js"), "change makes a page about the work here, what is not committed and not yet added included", made.out);
  ok(readDecisions(dir).calls.length === 0 && rp("check", dir).status === 0 && /4 changed lines|6 changed lines/.test(rp("check", dir).out) && rp("check", dir, "--done").status === 1, "with nothing written, check names the changed lines nobody has accounted for, and --done fails on them", rp("check", dir).out);
  const record = (rows, asked = "", routine = "") => writeFileSync(D, start.replace("|---|---|---|---|---|---|\n", `|---|---|---|---|---|---|\n${rows}\n`).replace(/<!-- - <their[^\n]*/, asked).replace(/<!-- - <tests[^\n]*/, routine));
  const A1 = "| A1 | waiting | Waits 30 seconds [visible] | trying at once | The bank asks for it. | `src/pay.js:11` |";
  record(A1, "- \"try again\" · `src/pay.js:10`", "- a file · `src/fresh file.js`".replace("fresh file", "log"));
  let ch = loadChange(dir, repo), cov = ch.changes[0].cover;
  ok(cov.decided === 1 && cov.asked === 2 && cov.none === 3 && cov.gaps.some((g) => g.ref === "src/pay.js:12") && cov.gaps.some((g) => g.ref === "src/fresh file.js:1-2"), "each changed line is asked for, decided, or under nothing; a line taken out goes with what replaced it", JSON.stringify(cov));
  record("");
  ok(JSON.stringify(loadChange(dir, repo).changes[0].cover.gaps.find((g) => g.path === "src/pay.js")) === JSON.stringify({ ref: "src/pay.js:10-12", n: 4, path: "src/pay.js" }), "a line taken out and those put in its place are one place, not two");
  record(A1);
  ok(ch.calls[0].stops && ch.calls[0].because === "You'll notice it" && ch.calls[0].state === "", "a decision they would notice stops them");
  record(`${A1}\n| A1 | x | y | z | w | \`src/nope.js:1\` |\n| A2 | x | y | | | |`);
  const wrong = rp("check", dir);
  ok(wrong.status === 1 && ["two decisions with this number", "no file src/nope.js", "instead of what", "no place"].every((x) => wrong.out.includes(x)), "check fails a decision with no reason, no place, a place that is not there, or another's number", wrong.out);
  record(A1, "- \"the whole of it\" · `src/pay.js` `src/fresh`");
  ok(filesOf("diff --git a/x b/y\nsimilarity index 100%\nrename from x\nrename to y\n")[0].filename === "y" && filesIn(repo, { id: "here", base })[0].hunks[0].lines.some((l) => /sk-ant-\S*REDACTED/.test(l.s)), "a rename is read, and a key in a changed line is masked");
  const wideRepo = { path: "src/pay.js", from: null, tier: 1, add: 60, generated: false, hunks: parsePatch(`@@ -0,0 +1,60 @@\n${lines(1, 60, (i) => `+x${i}`).join("\n")}`) };
  ok(coverage(repo, { id: "here", base }, [wideRepo], readDecisions(dir)).wide[0]?.n === 60, "a whole file of code under one line of the record is said to be too wide to trust");

  // ── the pull request made from it ──
  git("add", "src"); git("commit", "-qm", "retry"); const head = git("rev-parse", "HEAD"); git("push", "-q", "origin", "HEAD:refs/pull/7/head");
  const pull = (more = {}) => writeFileSync(join(api, "GET-repos_acme_shop_pulls_7"), JSON.stringify({ number: 7, title: "Retry <b>payments</b>", html_url: "https://github.com/acme/shop/pull/7", user: { login: "sam" }, state: "open", merged_at: null, draft: false, body: "## Other choices\n\n- Waits 30 s,\n  not 10\n- Logs nothing\n\n## Tests\n- no", base: { ref: "main", sha: base }, head: { ref: "retry", sha: head }, ...more }));
  pull(); writeFileSync(join(api, "GET-user"), '{"login":"nick"}');
  record(A1.replace("Waits 30 seconds", "Waits 30 seconds, `always`"), "- \"try again\" · `src/pay.js:10`");
  const pr = rp("change", dir, "--pr", "7");
  ok(pr.status === 0 && pr.out.includes("- Waits 30 s, not 10\n  - Logs nothing") && !pr.out.includes("- no"), "a pull request joins a page already open, and says the choices it tells of itself", pr.out);
  ch = loadChange(dir, repo);
  ok(readChanges(dir).length === 1 && ch.changes[0].id === "pr/7" && ch.changes[0].cover.decided === 1 && ch.changes[0].cover.asked === 2, "made from the work on the page, it takes that work's place and keeps its record");
  put("src/pay.js", OLD);
  ok(loadChange(dir, repo).changes[0].cover.decided === 0, "a place in this checkout stops counting for it once the file here is another");
  const P = "`@pr/7:src/pay.js:11`"; record(A1.replace("`src/pay.js:11`", P), "- \"try again\" · `@pr/7:src/pay.js:10`", "- the rest · `@pr/7:src/pay.js:12` `@pr/7:src/fresh`");
  ok(loadChange(dir, repo).changes[0].cover.decided === 1 && git("status", "--porcelain", "src/pay.js") === "M src/pay.js", "its own lines are read without checking it out");
  ok(rp("change", "--pr", "https://github.com/other/repo/pull/7").out.includes("no remote for other/repo") && rp("change", "--pr", "8").out.includes("Not Found") && rp("change", dir, "--base", "nope").out.includes("no such commit"), "a pull request of another repo, one that is not there, and a base that is not there are said");

  // ── the page ──
  writeFileSync(join(dir, "page.html"), `<header><h1>Retry</h1></header><section><h2>Path</h2><svg class="dg" id="path" viewBox="0 0 900 200" aria-label="A payment's path">
<g data-part="Order lost" data-when="before" class="gone" data-at="@pr/7/base:src/pay.js:10"><rect x="20" y="60" width="180" height="80"/></g>
<g data-part="Try again" data-when="after" class="new" data-at="@pr/7:src/pay.js:10-12"><rect x="20" y="60" width="180" height="80"/><text x="110" y="106">Try again</text></g>
<g data-decision="A1" data-at="@pr/7:src/pay.js:11"><rect x="350" y="60" width="200" height="80"/><text x="450" y="106">Wait</text></g></svg></section>
<rp-code at="@pr/7:src/pay.js:9-11"></rp-code><script>window.hacked = 1; fetch("review/7/data")</script><img src="x" onerror="window.hacked=1">`);
  const chk = rp("check", dir);
  ok(chk.status === 0 && chk.out.includes("a <script> does not run") && !chk.out.includes("not marked on a drawing"), "check passes a page that draws its decision, and says its own scripts will not run", chk.out);
  const opened = rp("open", dir), url = /http:\S+/.exec(opened.out)?.[0]; server = JSON.parse(readFileSync(join(dir, "serving.json"), "utf8")).pid;
  const raw = (path, headers) => new Promise((done) => request(new URL(path, url), { headers }, (r) => { r.resume(); done(r.statusCode); }).end());
  ok(await raw("review/7/data", { host: "evil.example:80" }) === 403 && await raw("code?at=src/pay.js:1", { origin: "https://evil.example" }) === 403 && (await fetch(`${url}review/7/send`, { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: "{}" })).status === 403 && (await fetch(`${url}review/7/send`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status === 409, "another site cannot read the review or send one, and neither can a tab that names no session");
  browser = await chromium.launch(launchOpts()); const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } }), errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url); await page.waitForSelector(".pin");
  ok(await page.evaluate(() => window.hacked) === undefined && (await page.locator(".ex tr.del").count()) === 1 && (await page.locator(".ex tr.add").count()) === 2, "the page's own script does not run, and code from the pull request shows what it replaced");
  await page.click("[data-part='Try again'] rect"); await page.waitForSelector("#peek table");
  ok(/maxRetries/.test(await page.textContent("#peek")) && /REDACTED/.test(await page.textContent("#peek")) && !(await page.textContent("#peek")).includes("sk-ant-abcdefghijklmnop123456") && /Try again/.test(await page.textContent("#say-about")), "a click on a part shows its code, with a key masked, and what is typed is about it");
  await page.fill("#say-text", "Three tries?"); await page.click("#keep"); await page.waitForFunction(() => /1 kept/.test(document.querySelector(".navs").textContent));
  ok(!existsSync(join(dir, "inbox.jsonl")), "what is kept for the review is not sent to the agent yet");
  await page.click("[data-w=before]"); ok(await page.locator("[data-part='Try again']").evaluate((e) => getComputedStyle(e).visibility) === "hidden", "before and after are one drawing"); await page.click("[data-w=after]");
  const draw = async () => { await page.locator("#path").scrollIntoViewIfNeeded(); await page.click("[data-tool=box]"); const b = await page.locator("#path").boundingBox(), k = b.width / 900; await page.mouse.move(b.x + 330 * k, b.y + 40 * k); await page.mouse.down(); await page.mouse.move(b.x + 570 * k, b.y + 160 * k, { steps: 3 }); await page.mouse.up(); await page.waitForFunction(() => /box/.test(document.querySelector("#say-about").textContent)); };
  await draw(); await page.fill("#say-text", "Why here?"); await page.click("#say>div>button:first-of-type"); await page.waitForFunction(() => /#1/.test(document.querySelector("#say-state").textContent));
  const asked = rp("inbox", dir).out, pic = /mark on it: (.+)/.exec(asked)?.[1];
  ok(/about "A box: Wait" · "Why here\?"/.test(asked) && asked.includes("its code: @pr/7:src/pay.js:11") && readFileSync(pic).readUInt32BE(0) === 0x89504e47, "a mark reaches the agent with its words, its code and a picture", asked);
  await draw(); await page.fill("#say-text", "Move it"); await page.click("#keep"); await page.waitForFunction(() => /2 kept/.test(document.querySelector(".navs").textContent));

  // ── the decision, answered ──
  await page.click(".pin"); await page.click("[data-do=ask]"); await page.fill(".d-say textarea", "Who says 30?"); await page.click(".d-say button"); await page.waitForFunction(() => /stays open/.test(document.querySelector(".d-note")?.textContent));
  ok(loadChange(dir, repo).calls[0].state === "", "a question about a decision leaves it open");
  await page.click("[data-do=keep]"); await page.waitForFunction(() => document.querySelector(".pin").dataset.state === "keep");
  ok(loadChange(dir, repo).calls[0].state === "keep" && /1 of 1 settled/.test(await page.textContent("#decisions")) && /answer to decision A1/.test(rp("inbox", dir).out), "Keep settles it, on the card and the drawing, and the agent is told");
  const was = readFileSync(D, "utf8"); writeFileSync(D, was.replace("The bank asks for it.", "It felt right."));
  await page.waitForFunction(() => /look again/.test(document.querySelector(".d-st")?.textContent), null, { timeout: 8000 });
  ok(loadChange(dir, repo).calls[0].state === "again", "a decision that changes after its answer is asked again");
  await page.click("[data-do=adjust]"); await page.fill(".d-say textarea", "Make it 10"); await page.click(".d-say button"); await page.waitForFunction(() => document.querySelector(".pin").dataset.state === "adjust");
  const adj = rp("check", dir, "--done").out; ok(adj.includes('to change, as the person asked: "Make it 10"') && /"Adjust: Make it 10"/.test(rp("inbox", dir).out), "Adjust gives the agent their words, and --done waits for the change", adj);

  const adjusted = readFileSync(D, "utf8"), said = readFileSync(join(dir, "inbox.jsonl"));
  // ── several decisions: one at a time, with its picture ──
  writeFileSync(D, was.replace(/^(\| A1 \|.*)$/m, (l) => `${l}\n${l.replace("A1", "A8").replace("The bank asks for it.", "The bank asks. The catch: it is slow.")}`));
  const pg = join(dir, "page.html"), html = readFileSync(pg, "utf8"); writeFileSync(pg, html.replace("<rp-code", '<svg class="dg" data-view="A8" viewBox="0 0 320 60"><rect width="90" height="44"/></svg><svg class="dg" data-view="A9" viewBox="0 0 9 9"></svg><rp-code'));
  ok(rp("check", dir).out.includes('data-view="A9"') && !rp("check", dir).out.includes('data-view="A8"'), "check names a picture that belongs to no decision");
  await page.waitForSelector(".d-card .d-did [data-view=A8]", { state: "attached" }); await page.click("[data-go=A8]");
  ok((await page.locator(".d-card:visible").count()) === 1 && /The catch: it is slow/.test(await page.textContent(".d-card.on .d-risk")) && await page.locator(".d-card.on .d-did [data-view=A8]").isVisible() && !(await page.locator("[data-view=A9]").isVisible()), "one decision shows at a time, its picture beside its words and its catch apart");
  await page.click("[data-go=A1]"); await page.click(".d-card.on [data-do=keep]"); await page.waitForSelector(".d-card.on[data-d=A8]");
  ok(await page.locator("[data-go=A1]").getAttribute("data-state") === "keep", "an answer ticks it in the list and brings up the next one still open");
  writeFileSync(pg, html); writeFileSync(D, adjusted); writeFileSync(join(dir, "inbox.jsonl"), said); await page.waitForFunction(() => document.querySelector(".pin") && !document.querySelector("[data-go=A8],[data-view]"));

  // ── the review ──
  await page.goto(`${url}review/7/`); await page.waitForSelector(".file");
  ok(await page.textContent("h1") === "Retry <b>payments</b>" && (await page.locator("#kept .comment").count()) === 2, "the files page shows the pull request's text as text, and what was kept");
  await page.locator(".file", { hasText: "pay.js" }).locator("tr.l.add td.c").first().click(); await page.fill(".file textarea", "How many?"); await page.click("text=Keep comment");
  await page.click("#fin"); const know = await page.textContent(".know");
  ok(/risky file.*src\/pay\.js/.test(know) && /drawing as words only/.test(know) && /1 to change/.test(know) && /not posted to GitHub/.test(know), "before it is sent, it says which risky files were not opened and that GitHub gets no picture", know);
  await page.click("#finish input[value=changes]");
  pull({ head: { ref: "retry", sha: "f".repeat(40) } }); await page.click("text=Post to GitHub"); await page.waitForFunction(() => /newer commit/.test(document.querySelector("#say").textContent));
  ok(!readdirSync(api).some((f) => f.startsWith("POST")), "a review of an older commit is not posted"); pull();
  await page.click("text=Post to GitHub"); await page.waitForFunction(() => /Posted to GitHub/.test(document.querySelector("#say").textContent));
  const sent = JSON.parse(readFileSync(join(api, "POST-repos_acme_shop_pulls_7_reviews"), "utf8")), at = (t) => sent.comments.find((x) => x.body.includes(t));
  ok(sent.event === "REQUEST_CHANGES" && sent.commit_id === head && at("How many?").line === 10 && at("Three tries?").line === 12 && at("Make it 10").line === 11 && at("Make it 10").path === "src/pay.js", "each comment, remark and change to a decision goes on its line", JSON.stringify(sent));
  ok(/a box drawn at Wait \(src\/pay\.js:11\)/.test(sent.body) && !sent.body.includes("@pr/") && !JSON.stringify(sent).includes("Why here?") && !JSON.stringify(sent).includes("Who says 30?"), "a drawing goes as words, and what was only asked does not go", sent.body);
  const told = rp("inbox", dir).out;
  ok(told.includes("# Review of acme/shop#7") && told.includes("posted to GitHub: https://github.com/acme/shop/pull/7#review") && told.includes("A1 Waits 30 seconds: **adjust**: Make it 10") && /marks\/mark-\S+\.png/.test(told), "the agent gets the whole review, with the pictures", told);
  ok(!errors.length, "nothing on the page failed", errors.join("\n"));
  console.log(`\n${n} checks passed`);
} finally { await browser?.close(); if (server) try { process.kill(server); } catch { /* gone */ } rmSync(tmp, { recursive: true, force: true }); }
