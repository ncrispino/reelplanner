// The case the map's page follows (flow.json): this repo's own plan "Details in the frame", put back to the moment before
// it was asked for. `node flow-setup.mjs start` makes that repo in the current folder; `node flow-setup.mjs <part>` puts
// back what the agent wrote next, as it is kept in this repo.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const FROM = join(dirname(fileURLToPath(import.meta.url)), ".."), TO = ".reelplanner", PLAN = "plans/2026-09-27-details-in-the-frame", BEFORE = "plans/2026-09-26-better-visuals", what = process.argv[2];
const put = (p) => { if (!existsSync(join(FROM, p))) throw new Error(`no ${p}`); mkdirSync(dirname(join(TO, p)), { recursive: true }); cpSync(join(FROM, p), join(TO, p), { recursive: true }); };
if (what === "start") {
  for (const p of ["theme", "system.json", "spec.md", "glossary.md", "decisions.json", "decisions.md", `${BEFORE}/plan.md`, `${BEFORE}/walkthrough.md`, `${BEFORE}/walkthrough-video`]) put(p);
  writeFileSync(join(TO, "config.json"), "{}\n"); // no headless agent: nothing is to start by itself
  // the decision log as it stood: 193 entries, none of them ended by a later one
  const f = join(TO, "decisions.json"), all = JSON.parse(readFileSync(f, "utf8")), n = (id) => Number(String(id).slice(2)); all.decisions = all.decisions.filter((d) => n(d.id) < 194);
  for (const d of all.decisions) if (d.supersededBy && n(d.supersededBy) >= 194) { d.status = "active"; delete d.supersededBy; delete d.supersededOn; } writeFileSync(f, `${JSON.stringify(all, null, 2)}\n`);
} else if (what === "pick") {   // the review as it was sent, with these answers: pick <question>=<option> …
  const dir = join(TO, "inbox"), f = readdirSync(dir).filter((n) => /^[^.].*\.json$/.test(n)).map((n) => join(dir, n)).sort((x, y) => statSync(y).mtimeMs - statSync(x).mtimeMs)[0], r = JSON.parse(readFileSync(f, "utf8"));
  const asked = JSON.parse(readFileSync(join(TO, PLAN, "video/plan-map.json"), "utf8")).decisions; for (const [q, o] of process.argv.slice(3).map((x) => x.split("="))) { const opt = asked.find((d) => d.id === q).options.find((x) => x.id === o); Object.assign((r.review || r).decisions.find((x) => x.id === q), { option: o, label: opt.label, recommended: !!opt.recommended }); } writeFileSync(f, JSON.stringify(r, null, 2));
} else if (what === "verdict") {   // the review of what was built, as it was sent in September, with these verdicts: verdict <choice>=accept|flag …
  const dir = join(FROM, PLAN, "reviews"), r = JSON.parse(readFileSync(join(dir, readdirSync(dir).find((n) => /^walkthrough.*\.json$/.test(n))), "utf8"));
  for (const [a, v] of process.argv.slice(3).map((x) => x.split("="))) r.autonomy.find((x) => x.id === a).verdict = v; mkdirSync(join(TO, "inbox"), { recursive: true }); writeFileSync(join(TO, "inbox/verdict.json"), JSON.stringify(r, null, 2));
} else if (what === "built") for (const p of ["walkthrough.md", "code-check", "walkthrough-video"]) put(`${PLAN}/${p}`);
else put(`${PLAN}/${what}`);
