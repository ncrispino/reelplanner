#!/usr/bin/env node
// Light mode in the browser: a plan reviewed on its page (no video) is reviewed on its guide, packed by lib/page-bundle.mjs.
//   the plan page  — an open question answered on the page counts in the Finish bar's tally; Send is off until a
//                    verdict is picked; off the review server, Send downloads annotations.json with the answer, the
//                    verdict and reviewKind "plan", and the bar gives the `reel record` command
//   the built page — Accept and Flag on the choices worth a look (Flag takes words); a quick check answered wrong says
//                    the right answer and never stops Send; Ask for changes sends the verdicts, the check and the note
// usage: node packages/player/test/page-review.spec.mjs
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { launchOpts, testPort, staticServer, ROOT } from "../../../scripts/lib/env.mjs";
import { bundlePage } from "../../../scripts/lib/page-bundle.mjs";
import { until } from "./wait.mjs";

const tmp = mkdtempSync(join(tmpdir(), "reel-page-review-"));
const repo = join(tmp, "repo"), rp = join(repo, ".reelplanner"), pd = join(rp, "plans", "2026-12-06-rename-flag"), out = join(tmp, "out");
const git = (...a) => execFileSync("git", a, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const write = (p, text) => { mkdirSync(join(p, ".."), { recursive: true }); writeFileSync(p, text); };
const commit = (msg) => { git("add", "-A"); git("commit", "-q", "-m", msg); return git("rev-parse", "--short", "HEAD").trim(); };

const PLAN = `# Rename the flag: --out becomes --to

**Review:** page

## The problem

The flag says where, not what.

## Steps

### Step 1 — Rename the flag

The command's \`--out\` becomes \`--to\`; \`--out\` still works, with a warning.

#### Cases

| Case | Example | What happens |
|---|---|---|
| The new flag | \`build --to a.html\` | writes a.html |

#### Interface

\`\`\`
src/build.mjs   # the flag
\`\`\`

### Step 2 — Ask the model for the help text

The help text is written by a model call.

#### Interface

\`\`\`
src/help.mjs    # the help text
\`\`\`

## Components touched

- **The CLI** — the flag (steps 1, 2)

## Open questions for the reviewer

1. **Keep --out working?** (step 1)
Say a script of yours runs \`build --out a.html\`.
- **A · Keep it, with a warning.** Your script still runs, and prints one warning line.
- **B · Drop it.** It stops.
I recommend A: nothing breaks.

## Decisions in force

None yet: this is the first plan.
`;

const WALK = (c1, c2, c3) => `# Rename the flag: what was built

**Started from:** \`${c1}\`
**Commits:** ${c2} ${c3}

### Step 1 — Rename the flag ✅

\`--to\` works; \`--out\` warns.

### Step 2 — Ask the model for the help text ✅

The help comes from the model.

## Categories of change

- **The flag** {flag} (\`src/build.mjs\`) (step 1): the new name.
- **The help** {help} (\`src/help.mjs\`, \`src/prompts/\`) (step 2): asked of the model.

## Autonomy

| Id | Step | Chose | Instead of | Why | Where to check |
|---|---|---|---|---|---|
| A1 | 1 | The warning goes to stderr [hard-to-undo] | stdout | scripts read stdout | \`src/build.mjs\` |
| A2 | 2 | One model call per help [close] | a cached help | simpler | \`src/help.mjs\` |

## Quick checks

1. **What does \`build --out a.html\` do now?** (category flag)
   - **A · It writes a.html and warns.** On stderr.
   - **B · It stops.** With an error.
   Answer: A. --out still works, with one warning.
2. **Where does the help text come from?** (category help)
   - **A · A file.** Committed.
   - **B · A model call.** Each time.
   Answer: B. Step 2 asks the model.

## Code check

**✓ 2 of 2 steps** — \`src/build.mjs\` matches step 1.
`;

let srv = null, b = null;
const fails = []; const ok = (c, m, detail = "") => { console.log(`${c ? "✓" : "✗"} ${m}${!c && detail ? `\n  ${String(detail).slice(0, 1500)}` : ""}`); if (!c) fails.push(m); };
try {
  mkdirSync(repo, { recursive: true });
  git("init", "-q"); git("config", "user.email", "t@example.com"); git("config", "user.name", "t");
  write(join(rp, "decisions.json"), JSON.stringify({ decisions: [] }, null, 2) + "\n");
  write(join(rp, "system.json"), JSON.stringify({ components: [{ id: "cli", name: "The CLI" }] }, null, 2) + "\n");
  write(join(rp, "decisions.md"), "# Decisions\n");
  write(join(pd, "plan.md"), PLAN);
  write(join(repo, "src", "build.mjs"), "export const build = (out) => out;\n");
  const c1 = commit("start");

  const why1 = bundlePage(pd, join(out, "plan"));
  ok(!why1, "the plan page is packed", why1);

  const port = testPort(8893);
  srv = staticServer(port, { dir: out });
  for (let i = 0; i < 300; i++) { try { await fetch(`http://127.0.0.1:${port}/`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  b = await chromium.launch(launchOpts());
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const open = async (dir) => {
    const p = await ctx.newPage(); p.on("pageerror", (e) => fails.push(`page error (${dir}): ${String(e).slice(0, 160)}`));
    await p.goto(`http://127.0.0.1:${port}/${dir}/guide/index.html`);
    await until(p, () => !!document.querySelector(".rpn-finish"), null, 30000);
    return p;
  };
  const bar = (p) => p.evaluate(() => { const f = document.querySelector(".rpn-finish");
    return { tally: f.querySelector(".tl").textContent, send: f.querySelector("[data-fsend]"), sendOff: f.querySelector("[data-fsend]").disabled, sendText: f.querySelector("[data-fsend]").textContent,
      verdicts: [...f.querySelectorAll("[data-fv]")].map((x) => x.textContent), fine: f.querySelector(".fine")?.textContent || "" }; });
  const sendAndRead = async (p) => {
    const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 10000 }), p.locator("[data-fsend]").click()]);
    const file = join(tmp, `dl-${Date.now()}.json`); await dl.saveAs(file);
    const row = JSON.parse(readFileSync(file, "utf8"));
    return { name: dl.suggestedFilename(), row, review: row.review, status: await p.locator(".rpn-finish .st").textContent() };
  };

  // ── the plan page ──
  {
    const p = await open("plan");
    let s = await bar(p);
    ok(/0 of 1 question answered/.test(s.tally) && /Nothing has to be answered to send it/.test(s.tally), `the bar counts the open question — "${s.tally}"`);
    ok(s.verdicts.join() === "Approve the plan,Ask for changes", `the plan's two verdicts — ${s.verdicts.join(", ")}`);
    ok(s.sendOff, "Send waits for a verdict");
    ok(/reel record \.reelplanner\/plans\/2026-12-06-rename-flag ~\/Downloads\/annotations\.json/.test(s.fine), `off the review server, the bar gives the record command — "${s.fine}"`);

    await p.evaluate(() => document.querySelector('.qq[data-q="1"] .opt[data-l="A"]').click());
    await until(p, () => !!document.querySelector('.qq[data-q="1"] [data-answer="A"]'));
    await p.evaluate(() => document.querySelector('.qq[data-q="1"] [data-answer="A"]').click());
    await until(p, () => /1 of 1 question answered/.test(document.querySelector(".rpn-finish .tl").textContent));
    ok(true, "answering the question on the page moves the tally to 1 of 1");

    await p.locator('.rpn-finish [data-fv="approve"]').click();
    await p.locator(".rpn-finish [data-fnote]").fill("ship it");
    s = await bar(p);
    ok(!s.sendOff && s.sendText === "Send your approval", `a verdict turns Send on — "${s.sendText}"`);
    const r = await sendAndRead(p);
    const d = r.review.decisions?.find((x) => x.id === "q1");
    ok(r.name === "annotations.json" && r.review.reviewKind === "plan" && r.review.verdict === "approve" && r.review.from === "guide", "Send downloads annotations.json: a plan review, approved, from the page", JSON.stringify(r.review).slice(0, 600));
    ok(d?.option === "a" && d.recommended === true && d.planStep === 1, "the answer goes with it, marked as the recommended one", JSON.stringify(r.review.decisions));
    ok(r.row.note === "ship it" && r.row.verdict === "approve" && r.row.planDir === ".reelplanner/plans/2026-12-06-rename-flag", "the file is the whole row, so your note goes with it", JSON.stringify({ ...r.row, review: undefined }));
    ok(/Downloaded annotations\.json/.test(r.status), `the bar says what happened — "${r.status}"`);
    // the command the bar gives records the file as downloaded
    const file = join(tmp, "annotations.json"); writeFileSync(file, JSON.stringify(r.row));
    const env = { ...process.env, HOME: join(tmp, "home"), REELPLANNER_HOME: join(tmp, "home", ".reelplanner") };
    let rec = ""; try { rec = execFileSync("node", [join(ROOT, "scripts", "reel.mjs"), "record", pd, file], { cwd: repo, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { rec = `failed: ${e.stdout}${e.stderr}`; }
    const L = JSON.parse(readFileSync(join(rp, "decisions.json"), "utf8")).decisions;
    const filed = readdirSync(join(pd, "reviews")).filter((x) => x.endsWith(".json")).map((x) => JSON.parse(readFileSync(join(pd, "reviews", x), "utf8")));
    ok(L.length === 1 && L[0].questionId === "q1" && L[0].chosenId === "a" && filed.some((x) => x.note === "ship it"), "reel record takes the download: the answer in the ledger, your note with the review", rec + JSON.stringify(filed).slice(0, 400));
    await p.close();
  }

  // ── the built page ──
  {
    write(join(repo, "src", "build.mjs"), "const FLAG = '--to';\nexport const build = (to) => { if (process.argv.includes('--out')) console.error('--out is --to now'); return to; };\n");
    const c2 = commit("Rename the flag: --to");
    write(join(repo, "src", "help.mjs"), "import Anthropic from '@anthropic-ai/sdk';\nexport const help = async (c) => (await c.messages.create({ model: 'm', messages: [] })).content;\n");
    write(join(repo, "src", "prompts", "help.txt"), "Say what --to does.\n");
    const c3 = commit("Rename the flag: the help");
    write(join(pd, "walkthrough.md"), WALK(c1, c2, c3));
    const why2 = bundlePage(pd, join(out, "built"));
    ok(!why2, "the built page is packed", why2);

    const p = await open("built");
    let s = await bar(p);
    ok(/0 of 1 choice judged/.test(s.tally) && /0 of 2 quick checks/.test(s.tally), `the bar counts the choice worth a look and the quick checks — "${s.tally}"`);
    ok(s.verdicts.join() === "Approve what was built,Ask for changes", `the built side's verdicts — ${s.verdicts.join(", ")}`);
    const pv = await p.evaluate(() => [...document.querySelectorAll(".pv")].map((x) => `${x.dataset.call}:${[...x.querySelectorAll(".pvb")].map((y) => y.dataset.v).join("+")}`));
    ok(pv.includes("a1:accept+flag") && pv.includes("a2:flag"), `A1 takes Accept or Flag, A2 only Flag — ${pv.join(" ")}`);

    // Flag A1 with words, then Accept wins over it
    await p.evaluate(() => document.querySelector('.pv[data-call="a1"] .pvb[data-v="flag"]').click());
    const shown = await p.evaluate(() => !document.querySelector('.pv[data-call="a1"] .pvn').hidden);
    ok(shown, "Flag opens a box for what you would change");
    await p.evaluate(() => { const t = document.querySelector('.pv[data-call="a1"] textarea'); t.value = "stdout, behind a flag"; t.dispatchEvent(new Event("input", { bubbles: true })); });
    await until(p, () => /1 of 1 choice judged/.test(document.querySelector(".rpn-finish .tl").textContent));
    ok(true, "a flag counts as judged");

    // a quick check answered wrong: the right answer, and a mark on the part to reread
    await p.evaluate(() => document.querySelector('.qk[data-k="k2"] .opt[data-ko="a"]').click());
    const wrong = await p.evaluate(() => ({ text: document.querySelector('.qk[data-k="k2"] .world').textContent, reread: !!document.getElementById("help")?.classList.contains("reread") }));
    ok(/Not quite: the answer is B/.test(wrong.text) && wrong.reread, `a wrong check says the answer and marks the part to read again — "${wrong.text.slice(0, 120)}"`);
    await p.evaluate(() => document.querySelector('.qk[data-k="k1"] .opt[data-ko="a"]').click());
    await until(p, () => /2 of 2 quick checks/.test(document.querySelector(".rpn-finish .tl").textContent));
    ok(/Right\./.test(await p.locator('.qk[data-k="k1"] .world').textContent()), "a right one says so, and both count");

    await p.locator('.rpn-finish [data-fv="changes"]').click();
    s = await bar(p);
    ok(!s.sendOff && s.sendText === "Send your changes", "a wrong check never stops Send");
    const r = await sendAndRead(p);
    const a1 = r.review.autonomy.find((x) => x.id === "a1"), q = Object.fromEntries(r.review.quizzes.map((x) => [x.id, x]));
    ok(r.review.reviewKind === "walkthrough" && r.review.verdict === "changes", "a walkthrough review, asking for changes", JSON.stringify(r.review).slice(0, 600));
    ok(a1?.verdict === "own" && a1.own === "stdout, behind a flag", "the flag goes with your words", JSON.stringify(r.review.autonomy));
    ok(q.k1?.correct === true && q.k2?.correct === false && q.k2.answer === "a", "both checks go with it, the miss as a miss", JSON.stringify(r.review.quizzes));
    ok(!r.review.autonomy.some((x) => x.id === "list-page"), "asking for changes does not take the list as accepted");

    // Approve takes the list as listed, never as each judged
    await p.evaluate(() => document.querySelector('.pv[data-call="a1"] .pvb[data-v="accept"]').click());
    await p.locator('.rpn-finish [data-fv="approve"]').click();
    const r2 = await sendAndRead(p);
    ok(r2.review.verdict === "approve" && r2.review.autonomy.find((x) => x.id === "a1")?.verdict === "accept", "Accept replaces the flag");
    ok(r2.review.autonomy.some((x) => x.id === "list-page" && x.verdict === "accept") && !r2.review.autonomy.some((x) => x.id === "a2"), "Approve takes the rest as the list, not A2 judged one by one", JSON.stringify(r2.review.autonomy));
    await p.close();
  }
} catch (e) { fails.push(String(e?.stack || e).slice(0, 600)); console.log("✗", e); }
finally { await b?.close(); srv?.kill(); rmSync(tmp, { recursive: true, force: true }); }
console.log(fails.length ? `\n${fails.length} failed:\n- ${fails.join("\n- ")}` : "\nall passed");
process.exit(fails.length ? 1 : 0);
