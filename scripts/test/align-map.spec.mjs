// The map (lib/align-map.mjs, templates/align/map.html, docs/align.md "The map"), on a scratch repo: places found by name
// when lines move; every changed line of a change in one box, beside the drawing, or said to be in neither; a box whose
// code changed since it was read; and in Chromium, a box opened, a run watched, before and after, and what the person
// draws, rewrites, adds and answers reaching the agent, whose answer comes back on the page.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import { ROOT, launchOpts } from "../lib/env.mjs";
import { mapData, spanOf, writeMap } from "../lib/align-map.mjs";
import { readInbox } from "../lib/align.mjs";

let n = 0; const ok = (c, m, x = "") => { assert.ok(c, `${m}${x ? `\n${x}` : ""}`); n++; console.log(`✓ ${m}`); };
const SRC = `// takes the money
export function charge(card) {
  const fee = 1;

  return bank(card, fee);
}

function log(x) {
  print(x);
}
`;
const at = (name, text = SRC) => { const s = spanOf(text, { name }); return s.error || `${s.from}-${s.to}`; };
ok(at("charge") === "1-6" && at("charge", `let a;\n\n${SRC}`) === "3-8" && at("print(x)") === "9-9", "a place is found by its name wherever it moves to, with the comment over it");
ok(/on 2 lines/.test(at("fee")) || at("fee") === "3-3", "a name is its definition before it is a word"); ok(/nothing called/.test(at("gone")) && /defined at lines/.test(at("log", SRC + SRC)), "a name that is not there, or is two things, is refused");
ok(at("Two", "# One\na\n## Two\nb\n### In\nc\n## Three\n") === "3-6" && at("run", "def run(a):\n    x\n\n    y\n\nz = 1\n") === "1-4", "a heading holds what is under it, and a Python function its body");

const tmp = mkdtempSync(join(tmpdir(), "rp-align-map-")), repo = join(tmp, "shop"), dir = join(repo, ".reelplanner/canon"), put = (p, t) => { mkdirSync(dirname(join(repo, p)), { recursive: true }); writeFileSync(join(repo, p), t); };
const git = (...a) => execFileSync("git", ["-C", repo, "-c", "user.email=a@example.com", "-c", "user.name=a", ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const rp = (...a) => { const r = spawnSync(process.execPath, [join(ROOT, "bin", "reelplanner.mjs"), "align", ...a], { cwd: repo, encoding: "utf8", env: { ...process.env, RP_NO_BROWSER: "1" } }); return { status: r.status, out: r.stdout + r.stderr }; };
const map = (edit = () => {}) => { const m = { title: "Shop", says: "Sells things.", nodes: [
  { id: "you", kind: "person", cell: [0, 0], name: "Buyer", says: "Pays." },
  { id: "pay", kind: "action", cell: [1, 0], name: "Take payment", says: "Charges the card once.", at: ["src/pay.js"], inside: { nodes: [{ id: "charge", kind: "action", cell: [0, 0], name: "Charge", says: "Charges the card, with a fee of 1.", at: ["src/pay.js#charge"] }, { id: "log", kind: "store", cell: [1, 0], name: "Log", says: "Prints it.", at: ["src/pay.js#log"] }], links: [{ from: "charge", to: "log" }] } }],
  links: [{ from: "you", to: "pay", says: "a card" }], stories: [{ id: "buy", name: "A sale", steps: [{ at: "you", says: "You pay.", carries: "a card" }, { at: "pay", says: "It is charged." }] }], beside: [{ name: "Docs", at: ["**/*.md"] }] }; edit(m); return m; };
const save = (m) => writeFileSync(join(dir, "map.json"), writeMap(m));
let browser = null, server = 0;
try {
  execFileSync("git", ["init", "-q", "-b", "main", repo]); put("src/pay.js", SRC); put("README.md", "shop\n"); put("src/other.js", "a();\n");
  ok(rp("map").status === 0 && existsSync(join(dir, "map.json")) && /it was there/.test(rp("map").out) && rp("check", dir).status === 1, "align map starts a map once, and an empty one does not pass");
  save(map((m) => { m.nodes[0].cell = [1, 0]; m.nodes[1].kind = "thing"; m.links[0].to = "nope"; m.nodes[1].inside.nodes[1].at = ["src/nope.js"]; }));
  const bad = rp("check", dir).out; ok(["same cell", 'kind "thing"', "no such box in this picture", "no such file"].every((x) => bad.includes(x)), "check names two boxes in one cell, an unknown kind, an arrow to nowhere and a file that is not there", bad);
  save(map()); git("add", "-A"); git("commit", "-qm", "one");
  ok(/src\/other\.js/.test(rp("check", dir).out) && JSON.stringify(JSON.parse(writeMap(map()))) === JSON.stringify(map()), "a file in no box is said, and writing a map keeps all of it");
  // ── a drawing for every step ──
  const CARD = "<rect x='20' y='30' width='90' height='60' fill='teal2'/><path d='M20 50H110'/><path d='M130 60H180' do='draw .2-.6'/>", COIN = "<circle cx='100' cy='60' r='40' fill='sand'/><thing name='card' x='10' y='10' size='40' do='in -40 0 0-.4'/>", CARD_ = "<rect x='4' y='10' width='32' height='20'/>";
  const looks = (a, b, more = () => {}) => save(map((m) => { m.things = { card: CARD_ }; m.nodes[0].look = a; m.nodes[1].look = b; m.links[0].thing = "card"; more(m); }));
  looks(CARD, CARD); const twin = rp("check", dir); ok(twin.status === 1 && /you/.test(twin.out) && /pay/.test(twin.out), "two steps with one drawing do not pass", twin.out);
  looks("<script>alert(1)</script>", COIN.replace("card", "nope")); const unsafe = rp("check", dir); ok(unsafe.status === 1 && /script/.test(unsafe.out) && /nope/.test(unsafe.out), "a drawing holds shapes only, and things the map has", unsafe.out);
  looks("<path d='M0 0H9' onclick='x()' style='fill:url(//a)'/>", COIN); ok(rp("check", dir).status === 1 && !/onclick|url\(/.test(JSON.stringify(mapData(dir, repo).map)), "and nothing else of it reaches the page");
  looks(CARD, COIN); ok(!/✗/.test(rp("check", dir).out) && rp("map", "--quiz", join(tmp, "quiz.html")).status === 0, "a map with its drawings passes, and is made into a swap test");
  const key = JSON.parse(readFileSync(join(tmp, "quiz.key.json"), "utf8")), quiz = readFileSync(join(tmp, "quiz.html"), "utf8"); ok(Object.values(key).sort().join() === "Buyer,Take payment" && !/data-p=|aria-label/.test(quiz.split("<ol>")[0]), "whose answers are in a file of their own"); save(map());
  rp("pin", dir); put("src/pay.js", `let first;\n${SRC}`); ok(!/pay\/(charge|log): its code changed/.test(rp("check", dir).out), "lines that only moved leave a box as it was");
  put("src/pay.js", SRC.replace("fee = 1", "fee = 2")); const stale = rp("check", dir); ok(stale.status === 1 && /pay\/charge: its code changed/.test(stale.out) && !/pay\/log: its code/.test(stale.out), "a box whose code changed is said, and no other", stale.out);
  put("src/pay.js", SRC); rp("pin", dir); git("add", "-A"); git("commit", "-qm", "pinned");

  // ── a change ──
  git("checkout", "-qb", "fee"); put("src/pay.js", SRC.replace("const fee = 1;", "const fee = 2;\n  if (!card) return;").replace("  print(x);\n", "")); put("README.md", "shop, with fees\n"); put("src/other.js", "a();\nb();\n");
  save(map((m) => { m.nodes[1].inside.nodes[0].says = "Charges the card, with a fee of 2. No card, no charge."; m.nodes[1].inside.nodes.push({ id: "none", kind: "question", cell: [0, 1], name: "A card?", says: "Stops without one.", at: ["src/pay.js#if (!card)"] }); }));
  const made = rp("change"), cd = join(repo, ".reelplanner/align", readdirSync(join(repo, ".reelplanner/align"))[0]); ok(made.status === 0 && !existsSync(join(cd, "page.html")) && existsSync(join(cd, "walk.json")), "a change in a repo with a map is shown on the map", made.out);
  const d = mapData(cd, repo), C = d.change.counts; ok(C["pay/charge"] === 2 && C["pay/none"] === 1 && C["pay/log"] === 1 && d.loose.lines === 1 && d.beside[0].lines === 2 && d.change.total === 7, "each changed line is in the smallest box that holds it, one taken out in the box it was in; the rest is beside, or in neither", JSON.stringify([C, d.loose.lines, d.beside, d.change.total]));
  const ck = rp("check", cd), cdone = rp("check", cd, "--done"); ok(ck.status === 0 && cdone.status === 1 && /1 changed lines in no box: src\/other\.js:2/.test(cdone.out) && /pay\/log: its code changed and its words did not/.test(cdone.out), "--done fails on a changed line nothing explains", cdone.out);
  writeFileSync(join(cd, "walk.json"), JSON.stringify({ title: "Fees go up", says: "Two now.", stops: [{ node: "pay/charge", says: "Twice as much." }] }));
  const D = join(cd, "decisions.md"); writeFileSync(D, readFileSync(D, "utf8").replace("|---|---|---|---|---|---|\n", "|---|---|---|---|---|---|\n| A1 | no card | Says nothing [visible] | an error | Simpler. | `src/pay.js:4` |\n"));

  // ── the page ──
  const url = /Page: (\S+)/.exec(rp("open", cd).out)[1]; server = JSON.parse(readFileSync(join(cd, "serving.json"), "utf8")).pid;
  browser = await chromium.launch(launchOpts()); const p = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" }), errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(`${m.text()} ${m.location().url}`));
  await p.goto(url); ok(await p.title() === "Fees go up" && (await p.textContent("#words")).includes("All 7 changed lines, accounted for") && (await p.textContent("#words")).includes("In no box"), "the page opens on the change, and says what no box explains");
  await p.click('.n[data-p="pay"]'); ok(await p.locator(".n.new").count() === 1 && await p.locator(".n.changed").count() === 1 && await p.locator(".n.code").count() === 1 && (await p.locator('.n[data-p="pay/none"] .k').textContent()).includes("A1"), "a box opens into its parts: new, changed, new code, and the choice on the box it is in");
  await p.click('[data-side="was"]'); ok(await p.locator('.n[data-p="pay/none"]').count() === 0 && await p.locator(".n").count() === 2, "Before shows it as it was"); await p.click('[data-side="now"]');
  await p.click('.n[data-p="pay/none"]'); await p.click('[data-ans="adjust"]'); await p.fill("#say", "Say so <b>loudly</b>"); await p.click("#add"); await p.waitForSelector(".dec.ok");
  ok(readInbox(cd).replies.at(-1).decision?.answer === "adjust" && mapData(cd, repo).decisions[0].state === "adjust", "a choice is changed on its box"); await p.click("#notes"); ok((await p.textContent("#words")).includes("Change it: Say so <b>loudly</b>"), "and is among the notes"); await p.click("#notes");
  await p.click('.n[data-p="pay/charge"]'); await p.click("[data-edit]"); await p.fill("#rewrite", "Charges nothing."); await p.click("[data-rewrite]"); ok(await p.locator('.n.me[data-p="pay/charge"]').count() === 1, "a rewritten box is in the person's own colour");
  const box = await p.locator('.n[data-p="pay/log"]').boundingBox(); await p.click('[data-tool="pen"]'); await p.mouse.move(box.x + 20, box.y + 20); await p.mouse.down(); await p.mouse.move(box.x + 90, box.y + 60, { steps: 8 }); await p.mouse.move(box.x + 30, box.y + 80, { steps: 8 }); await p.mouse.up();
  ok((await p.textContent("#about")).includes("your mark on Log"), "a mark knows the box it is on"); await p.fill("#say", "Keep this"); await p.click("#add");
  await p.click('[data-tool="box"]'); await p.locator(".slot").first().click(); await p.fill("#say", "Refund\nGives it back"); await p.click("#add"); ok((await p.locator(".n.me").allTextContents()).some((t) => t.includes("Refund")), "a new box is drawn where it was put");
  await p.click('[data-tool="link"]'); await p.click('.n[data-p="pay/log"]'); await p.click('.n[data-p="pay/none"]'); await p.fill("#say", "a line"); await p.click("#add");
  await p.click("#notes"); await p.click("#send"); await p.waitForFunction(() => /^Sent/.test(document.querySelector("#state").textContent));
  const got = readInbox(cd).replies.slice(1), v = got.map((r) => r.value).join("\n"); ok(got.length === 4 && /Make "Charge" do this instead: "Charges nothing\."/.test(v) && /Keep this/.test(v) && /Add a box at column \d, row \d of "Take payment": Refund/.test(v) && /Connect log to none/.test(v) && got[1].mark.ink.pts.length > 4 && existsSync(join(cd, "marks", got[1].mark.picture)) && got[0].mark.at === "src/pay.js#charge", "each reaches the agent as words, with its code, and a mark as a picture", v);
  ok(rp("say", cd, "It prints nothing now.", "--to", "3", "--at", "pay/log").status === 0 && rp("say", cd, "x", "--at", "nope").status === 1, "the agent answers"); await p.waitForSelector("#says:not([hidden])");
  ok((await p.textContent("#says")).includes("prints nothing") && (await p.textContent("#words h2")) === "Log" && (await p.textContent("#words")).includes("It prints nothing now."), "and the page goes to the box it is about, with the answer under the note");
  await p.reload(); await p.click('[data-story="buy"]'); await p.click('[data-run="1"]'); ok((await p.textContent("#run p")) === "It is charged." && await p.locator('.n.here[data-p="pay"]').count() === 1, "a run is stepped through");
  await p.setViewportSize({ width: 380, height: 760 }); await p.waitForTimeout(300); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing is wider than a phone"); ok(await p.evaluate(() => [...document.querySelectorAll(".n")].every((n) => { const b = n.getBoundingClientRect(); return getComputedStyle(n).overflow === "visible" && [...n.querySelectorAll("b,small")].every((t) => { const r = document.createRange(); r.selectNodeContents(t); const q = r.getBoundingClientRect(); return !q.width || (q.top > b.top && q.bottom < b.bottom && q.right <= b.right); }); })), "and a box holds its words"); ok(!errs.length, "with no error on the page", errs.join("\n"));

  // ── a real run ──
  const flow = { title: "One sale", panes: [{ id: "term", kind: "terminal", name: "Terminal" }, { id: "out", kind: "files", name: "Receipts", path: "$HOME/out" }, { id: "web", kind: "page", name: "Browser" }], desk: { areas: ["web term", "web out"], rows: [1, 1] },
    steps: [{ id: "sell", name: "A sale", in: "term", run: "mkdir -p $HOME/out && cp $CODE/src/pay.js $HOME/out/pay.txt && echo $HOME && cat $CODE/src/pay.js", says: "It is sold.", code: ["src/pay.js#charge"] }, { id: "see", name: "You look", in: "web", press: "Look", open: "file://$HOME/out/pay.txt", says: { was: "The old one.", now: "The new one." } }, { id: "tidy", name: "Tidied", in: "out", press: "Tidy up", run: "rm $HOME/out/pay.txt", says: "It goes." }] }, put_ = (f) => writeFileSync(join(cd, "flow.json"), JSON.stringify(f));
  put_({ ...flow, steps: [{ ...flow.steps[0], in: "nowhere" }] }); { const r = rp("check", cd); ok(r.status === 1 && /no such pane/.test(r.out) && /two or more/.test(r.out) && rp("record", cd).status === 1, "a flow that cannot be shown is refused, by check and by record"); }
  put_(flow); ok(/nothing recorded yet/.test(rp("check", cd, "--done").out), "a flow not yet run is said"); { const r = rp("record", cd); ok(r.status === 0, "it is run", r.out); }
  const run = JSON.parse(readFileSync(join(cd, "run.json"), "utf8")); ok(run.was.steps[0].out.join() !== run.now.steps[0].out.join() && run.now.steps[0].out[0] === "~" && run.now.steps[2].panes.out.files.length === 0 && run.now.steps[1].shot.startsWith("data:image/jpeg"), "each side runs its own code, and this machine's folders are not named", JSON.stringify(run).slice(0, 1500));
  ok(!JSON.stringify(run).includes(tmpdir() + "/rp-run-"), "nor anywhere else in it"); put_({ ...flow, steps: flow.steps.map((s) => (s.id === "sell" ? { ...s, run: "echo hi" } : s)) }); ok(/changed since it was recorded/.test(rp("check", cd, "--done").out), "a recording older than what it runs is said"); put_(flow);
  await p.setViewportSize({ width: 1280, height: 800 }); await p.goto(url); await p.waitForSelector("#desk .pane"); ok(await p.locator("#desk .pane").count() === 3 && await p.locator('[data-pane="out"] .fl button').count() === 1 && await p.isHidden("#view"), "the page opens on the run, with the drawing behind it");
  await p.click('[data-pane="out"] .fl button'); ok((await p.textContent("#sheet pre")).includes("charge"), "a file opens to what was in it"); await p.keyboard.press("Escape"); await p.click('.do'); ok((await p.textContent("#run p")) === "The old one." && await p.locator('[data-pane="web"] .diffs').count() === 1, "the next step is taken on the thing it acts on, and what differs before is marked");
  await p.click('[data-side="now"]'); ok((await p.textContent("#run p")) === "The new one.", "it opens on Before, and After is the same step on the new code"); await p.click('[data-side="was"]'); await p.click(".do"); ok(await p.locator('[data-pane="out"] .leave').count() === 1, "what went is seen to go");
  { const q = await p.locator('[data-pane="web"]').boundingBox(); await p.click('[data-tool="pen"]'); await p.mouse.move(q.x + 40, q.y + 80); await p.mouse.down(); await p.mouse.move(q.x + 160, q.y + 160, { steps: 8 }); await p.mouse.up(); await p.fill("#say", "Bigger"); await p.click("#add"); await p.click("#notes"); await p.click("#send"); await p.waitForFunction(() => /^Sent/.test(document.querySelector("#state").textContent)); const m = readInbox(cd).replies.at(-1); ok(m.value === "Bigger" && /your mark on Browser, at "Tidied", before the change/.test(m.about) && m.mark?.picture && m.mark.ink.pts[0][0] > 1, "a mark on it reaches the agent with where, when and a picture", JSON.stringify(m).slice(0, 600)); }
  await p.click(".seg [data-map]"); ok(await p.locator('.n[data-p="pay"]').isVisible() && await p.isHidden("#desk"), "and the drawing is one press away"); await p.click(".seg [data-desk]"); await p.setViewportSize({ width: 380, height: 760 }); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "a run fits a phone too"); ok(!errs.length, "with no errors", errs.join("\n"));
  // a second case beside it: a list, buttons pressed on a page, the days since a file was read, and code named by the case
  const base = git("rev-parse", "HEAD"), form = `<button onclick="document.body.append(' paid')">Pay</button>`;
  writeFileSync(join(cd, "flow-later.json"), JSON.stringify({ title: "A week on", sides: { was: "The first try", now: "The second" }, was: base, now: base, old: base, setup: [`cat > $HOME/pay.html <<'E'\n${form}\nE\nmkdir $HOME/out; echo hi > $HOME/out/a.txt; echo '{"all":[{"id":1,"t":"one"}]}' > $HOME/log.json; test -f $OLD/src/pay.js && echo old > $HOME/out/old.txt`],
    panes: [{ id: "web", kind: "page", name: "Browser" }, { id: "log", kind: "list", name: "Log", path: "$HOME/log.json", at: "all", show: ["id", "t"] }, { id: "out", kind: "files", name: "Receipts", path: "$HOME/out", ages: 3 }, { id: "term", kind: "terminal", name: "Terminal" }],
    steps: [{ id: "pay", name: "You pay", in: "web", open: "file://$HOME/pay.html", do: [{ click: "button" }], says: "Paid." }, { id: "week", name: "A week passes", in: { was: "out", now: "log" }, types: "term", run: `touch -a -d '7 days ago' $HOME/out/a.txt; echo '{"all":[{"id":1,"t":"one"},{"id":2,"t":"two"}]}' > $HOME/log.json`, says: "Nobody reads it." }] }));
  { const r = rp("record", cd, "--case", "later"); ok(r.status === 0 && /A week on/.test(r.out) && !/One sale/.test(r.out), "one case is recorded on its own", r.out); }
  const later = JSON.parse(readFileSync(join(cd, "run-later.json"), "utf8")).now, a = later.steps[1].panes.out.files.find((f) => f[0] === "a.txt");
  ok(/paid/.test(later.steps[0].text) && later.steps[1].panes.log.total === 2 && later.steps[1].panes.log.rows.at(-1)[1] === "two" && a?.[3] === 7 && later.steps[1].panes.out.files.some((f) => f[0] === "old.txt"), "a button is pressed, a list read, a file's days unread counted, and the older code is at $OLD", JSON.stringify(later.steps).slice(0, 1500));
  await p.setViewportSize({ width: 1280, height: 800 }); await p.reload(); await p.click('[data-case="1"]'); ok(/The first try/.test(await p.textContent('[data-side="was"]')) && await p.locator("#desk .pane").count() === 4, "a second case is chosen on the page, its sides named as it names them");
  await p.click(".do"); ok(/unread for 7 days/.test(await p.textContent('[data-pane="out"]')) && await p.locator('[data-pane="out"].on').count() === 1 && /two/.test(await p.textContent('[data-pane="log"]')), "and says what each part shows"); await p.click('[data-side="now"]'); ok(await p.locator('[data-pane="log"].on').count() === 1, "a step can act on another part on each side"); ok(!errs.length, "with no errors", errs.join("\n"));
  // a case the reader decides in: each answer is run on its own, and the page shows what theirs led to
  const U = "file://$HOME/ask.html";
  writeFileSync(join(cd, "flow-ask.json"), JSON.stringify({ title: "A question", same: true, tag: { is: "broken", says: "Still broken" }, ask: { who: "You asked", says: "Let me choose." }, setup: [`echo '<button id=a onclick="document.title=1;this.textContent=\`red it is\`">Red</button><button id=b>Blue</button><iframe srcdoc="not found"></iframe>' > $HOME/ask.html; echo '{"all":[{"id":"D-1","q":"Old","c":"Green","ends":[]}]}' > $HOME/log.json`],
    panes: [{ id: "web", kind: "page", name: "Browser" }, { id: "log", kind: "list", name: "Log", path: "$HOME/log.json", at: "all", show: ["id", "q", "c"], ends: "ends" }],
    steps: [{ id: "q", name: "You choose", in: "web", open: U, near: "#b", within: true, desk: { areas: ["web"], rows: [1] }, says: "Pick.", picks: [{ id: "colour", ask: "Which colour?", real: "a", options: [{ id: "a", name: "Red", says: "Warm.", open: U, do: [{ click: "#a" }] }, { id: "b", name: "Blue", says: "Cold.", open: U, film: { for: 1 }, at: 0.2 }] }] },
      { id: "kept", name: "It is kept", in: "log", press: "Keep it", run: "$KEEP", each: { of: "q", run: "$KEEP" }, says: "Kept." }, { id: "see", name: "You look", in: "web", press: "Look", open: U, spot: "#b", says: "There." }, { id: "end", name: "Pressed", in: "web", press: "Press it", open: "same", do: [{ click: "#a" }], says: "Done." }] }).replaceAll("$KEEP", "node -e 'const f=process.env.HOME+`/log.json`,j=JSON.parse(fs.readFileSync(f));console.log(`kept `+(process.env.PICKS||`real`));j.all.push({id:`D-2`,q:`Which colour?`,c:(process.env.PICKS||``)===`colour=b`?`Blue`:`Red`,ends:[`D-1`]});fs.writeFileSync(f,JSON.stringify(j))'"));
  { const r = rp("record", cd, "--case", "ask"); ok(r.status === 0, "a case with answers to pick is recorded", r.out); }
  const ask = JSON.parse(readFileSync(join(cd, "run-ask.json"), "utf8")), row = (o) => ask.now.steps[1].each[o].added.log.at(-1);
  ok(ask.was === null && row("b")[2] === "Blue" && row("a")[2] === "Red" && row("b")[3] === "D-1: Green" && ask.now.steps[1].panes.log.total === 2, "each answer is run on a copy, the case goes on with the real one, and a side that is the same is run once", JSON.stringify(ask.now.steps[1]).slice(0, 900));
  ok(ask.now.steps[0].picks["colour/b"].film.startsWith("data:image/webp") && ask.now.steps[0].picks["colour/a"].shot.startsWith("data:image/jpeg") && ask.now.steps[0].near.length === 4 && /not found/.test(ask.now.steps[0].within) && ask.now.steps[2].spot.length === 4 && /red it is/.test(ask.now.steps[3].text), "with a picture of each, the part that matters, and a page gone on with as it was left");
  await p.reload(); await p.locator("[data-case]", { hasText: "A question" }).click(); ok(/Let me choose/.test(await p.textContent("#asked")) && /Still broken/.test(await p.textContent(".cases")) && await p.locator("#top [data-side]").count() === 0 && await p.locator("#desk .pane").count() === 1, "what was asked is in view, a case says what it comes to, and one with nothing between its sides offers none");
  await p.click('[data-pick="b"]'); ok(await p.locator(".led img").count() === 1 && /The real answer/.test(await p.textContent('[data-pick="a"]')), "an answer picked shows where it leads, and which one was real"); await p.click(".ask [data-step]"); ok(/Blue/.test(await p.textContent('[data-pane="log"] .added')) && /D-1: Green/.test(await p.textContent('[data-pane="log"] s')), "and the list holds their answer, and what it ends");
  ok(ask.now.steps[1].each.b.out[0] === "kept colour=b", "each run is told the whole set of answers"); await p.click(".do"); ok(/You picked "Blue"\. From here you see what the real answer led to: "Red"/.test(await p.textContent("#run p")), "and where the case goes back to the real answer is said"); { const s = await p.locator(".do.spot").boundingBox(), i = await p.locator('[data-pane="web"] .in').boundingBox(); ok(s.x >= i.x && s.y >= i.y && s.width > 10 && s.width < i.width / 2, "the next step is pressed on the thing itself", JSON.stringify([s, i])); } await p.click(".do.spot"); ok((await p.textContent("#run p")) === "Done." && !errs.length, "and goes on", errs.join("\n"));
  await p.setViewportSize({ width: 380, height: 760 }); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "on a phone too");
  rmSync(join(cd, "flow-ask.json")); rmSync(join(cd, "run-ask.json"));
  for (const f of ["flow.json", "run.json", "flow-later.json", "run-later.json"]) rmSync(join(cd, f));

  // ── a file of its own ──
  ok(rp("map", cd, "--out", join(tmp, "one.html")).status === 0, "a map is written as one file"); put("src/pay.js", "gone\n"); await p.goto(`file://${join(tmp, "one.html")}`); await p.click('.n[data-p="pay"]'); await p.click('.n[data-p="pay/charge"]'); ok((await p.textContent("#words")).includes("return bank(card, fee)") && await p.locator("#finish").isVisible(), "and holds all it shows");
  console.log(`\n✓ ${n} checks`);
} finally { await browser?.close(); if (server) try { process.kill(server); } catch {} rmSync(tmp, { recursive: true, force: true }); }
