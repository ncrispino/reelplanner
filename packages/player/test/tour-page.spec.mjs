#!/usr/bin/env node
// A codebase tour's page in the browser (light mode, step 4), packed by lib/page-bundle.mjs from the scratch repo in
// scripts/test/tour-fixture.mjs:
//   what needs you — each finding takes That's a bug or That's intended, with words; the Finish bar counts them
//   the tour       — Mark as read moves the chapter's count and the whole tour's, and the bar's
//   the pipeline   — "Risky stages only" hides the stage that needs nothing, and the arrows
//   a quick check  — under the chapter it names
//   Finish         — Done, Explain more and Plan this; Send (off the review server) downloads the row: an explainer's
//                    review, its end, the findings judged, the stops read, the note
// usage: node packages/player/test/tour-page.spec.mjs
import { chromium } from "playwright-core";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { launchOpts, testPort, staticServer } from "../../../scripts/lib/env.mjs";
import { bundlePage } from "../../../scripts/lib/page-bundle.mjs";
import { makeTourRepo, TOKEN } from "../../../scripts/test/tour-fixture.mjs";
import { until } from "./wait.mjs";

const f = makeTourRepo();
const out = join(f.tmp, "out");
let srv = null, b = null;
const fails = []; const ok = (c, m, detail = "") => { console.log(`${c ? "✓" : "✗"} ${m}${!c && detail ? `\n  ${String(detail).slice(0, 1500)}` : ""}`); if (!c) fails.push(m); };
try {
  const why = bundlePage(f.dir, join(out, "tour"));
  ok(!why, "the tour's page is packed", why);
  const port = testPort(8895);
  srv = staticServer(port, { dir: out });
  for (let i = 0; i < 300; i++) { try { await fetch(`http://127.0.0.1:${port}/`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  b = await chromium.launch(launchOpts());
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage(); p.on("pageerror", (e) => fails.push(`page error: ${String(e.stack || e).slice(0, 600)}`));
  await p.goto(`http://127.0.0.1:${port}/tour/guide/index.html`);
  await until(p, () => !!document.querySelector(".rpn-finish"), null, 30000);
  const tally = () => p.evaluate(() => document.querySelector(".rpn-finish .tl").textContent);

  // what the page shows first
  const top = await p.evaluate(() => ({ toc: [...document.querySelectorAll("section[data-flow] > h2")].map((h) => h.textContent), findings: document.querySelectorAll(".finding").length,
    stops: document.querySelectorAll(".stop").length, chapters: [...document.querySelectorAll("[data-chapter]")].map((c) => c.dataset.chapter), text: document.body.textContent }));
  ok(top.toc.indexOf("What needs you") >= 0 && top.toc.indexOf("What needs you") < top.toc.indexOf("The tour, riskiest first") && top.toc.includes("The pipelines, stage by stage"), `what needs you first, then the tour, then the pipelines — ${top.toc.join(" / ")}`);
  ok(top.findings === 3 && top.stops === 8 && top.chapters.join() === "ch1,ch2,ch3", `three findings, eight stops, three chapters — ${top.findings} ${top.stops} ${top.chapters.join()}`);
  ok(!top.text.includes(TOKEN), "the key in the repo and in the saved run is not on the page");
  ok(/0 of 3 findings judged · 0 of 8 stops read · 0 of 2 quick checks/.test(await tally()), `the bar counts what the tour asks — "${await tally()}"`);
  const glueFolded = await p.evaluate(() => { const g = document.querySelector('[data-chapter="ch3"] details'); return !!g && !g.open; });
  ok(glueFolded, "the glue chapter is folded");

  // the findings
  await p.evaluate(() => document.querySelector('.fv[data-finding="f1"] .fvb[data-fv="bug"]').click());
  await p.evaluate(() => { const t = document.querySelector('.fv[data-finding="f1"] textarea'); t.value = "fail loudly"; t.dispatchEvent(new Event("input", { bubbles: true })); });
  await p.evaluate(() => document.querySelector('.fv[data-finding="f2"] .fvb[data-fv="intended"]').click());
  const fv = await p.evaluate(() => ({ f1: document.querySelector('.fv[data-finding="f1"] [aria-pressed="true"]')?.dataset.fv, f2: document.querySelector('.fv[data-finding="f2"] [aria-pressed="true"]')?.dataset.fv,
    label: document.querySelector('.fv[data-finding="f2"] .pvn .q3').textContent }));
  ok(fv.f1 === "bug" && fv.f2 === "intended" && /Why it is meant/.test(fv.label), `a finding takes bug or intended, and asks why for intended — ${JSON.stringify(fv)}`);
  await until(p, () => /2 of 3 findings judged/.test(document.querySelector(".rpn-finish .tl").textContent));
  ok(/2 of 3 findings judged/.test(await tally()), "the bar counts them");

  // reading
  const first = await p.evaluate(() => document.querySelector('[data-chapter="ch1"] .stop').id);
  await p.evaluate((id) => document.querySelector(`[data-read="${id}"]`).click(), first);
  const prog = await p.evaluate((id) => ({ ch: document.querySelector('[data-progress="ch1"]').textContent, all: document.querySelector('[data-progress="all"]').textContent, btn: document.querySelector(`[data-read="${id}"]`).textContent, read: document.getElementById(id).classList.contains("read") }), first);
  ok(prog.ch === "1 of 3 stops read" && prog.all === "1 of 8 read" && prog.btn === "Read" && prog.read, `Mark as read moves the chapter and the tour — ${JSON.stringify(prog)}`);
  await until(p, () => /1 of 8 stops read/.test(document.querySelector(".rpn-finish .tl").textContent));
  ok(/1 of 8 stops read/.test(await tally()), "and the bar");

  // the pipeline's risky switch
  const vis = () => p.evaluate(() => [...document.querySelectorAll("#pipelines .stg")].map((x) => getComputedStyle(x).display !== "none"));
  ok((await vis()).join() === "true,true,true", "all three stages show at first");
  await p.locator("[data-risky-only]").check();
  ok((await vis()).join() === "true,true,false" && (await p.evaluate(() => [...document.querySelectorAll("#pipelines .arr")].every((x) => getComputedStyle(x).display === "none"))), "Risky stages only hides the stage that needs nothing, and the arrows");
  const arrow = await p.evaluate(() => document.querySelector("#pipelines .arr span")?.textContent);
  ok(arrow === "answer × 50", `the arrow says what flowed — "${arrow}"`);

  // a quick check under its chapter
  const where = await p.evaluate(() => document.querySelector('.qk[data-k="k2"]')?.closest("[data-chapter]")?.dataset.chapter);
  ok(where === "ch2", `the quick check sits under the chapter it names — ${where}`);
  await p.evaluate(() => document.querySelector('.qk[data-k="k1"] .opt[data-ko="b"]').click());
  ok(/Not quite: the answer is A/.test(await p.locator('.qk[data-k="k1"] .world').textContent()), "a wrong answer says the right one");

  // Finish
  const ends = await p.evaluate(() => [...document.querySelectorAll(".rpn-finish [data-fv]")].map((x) => x.textContent));
  ok(ends.join() === "Done,Explain more,Plan this" && /Done, Explain more, or Plan this/.test(await p.locator(".rpn-finish h2").textContent()), `three ends — ${ends.join(", ")}`);
  await p.locator('.rpn-finish [data-fv="plan"]').click();
  await p.locator(".rpn-finish [data-fnote]").fill("start with the cache");
  ok((await p.locator(".rpn-finish [data-fsend]").textContent()) === "Send: plan this", "Send says the end");
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 10000 }), p.locator(".rpn-finish [data-fsend]").click()]);
  const row = JSON.parse(readFileSync(await dl.path(), "utf8")), r = row.review;
  ok(row.verdict === "plan" && row.note === "start with the cache" && r.kind === "explainer" && r.end === "plan" && r.reviewKind === "explainer", "the row: an explainer's review, Plan this, your note", JSON.stringify({ ...row, review: { kind: r.kind, end: r.end, reviewKind: r.reviewKind } }));
  const fd = Object.fromEntries(r.findings.map((x) => [x.id, x]));
  ok(fd.f1?.verdict === "bug" && fd.f1.note === "fail loudly" && fd.f2?.verdict === "intended" && !fd.f3, "the findings judged go with it", JSON.stringify(r.findings));
  ok(r.read.join() === first && r.quizzes.some((q) => q.id === "k1" && q.correct === false), "the stops read and the quick check too", JSON.stringify({ read: r.read, q: r.quizzes }));
  await p.close();
} catch (e) { fails.push(String(e?.stack || e).slice(0, 600)); console.log("✗", e); }
finally { await b?.close(); srv?.kill(); rmSync(f.tmp, { recursive: true, force: true }); }
console.log(fails.length ? `\n${fails.length} failed:\n- ${fails.join("\n- ")}` : "\nall passed");
process.exit(fails.length ? 1 : 0);
