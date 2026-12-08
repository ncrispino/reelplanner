// Light mode on the review page (page mode amends D-264: the guide is the page): a plan reviewed on its page, with no video built, is served as its guide.
// Beside the videos, under <out>/<plan>/: guide/index.html (its Finish review bar sends to the review server like the
// player's Finish) and plan-map.json, the frameless map that bar reads ("../plan-map.json" from the guide). The guide is
// built here first when missing or older than its plan.md, walkthrough.md or the code that draws it.
import { existsSync, readdirSync, statSync, readFileSync, writeFileSync, mkdirSync, cpSync } from "node:fs";
import { join, basename } from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT } from "./env.mjs";
import { reviewMode } from "./light.mjs";
import { isTour } from "./tour.mjs";

const DRAWN_BY = ["templates/guide/guide.js", "templates/guide/guide.css", "packages/player/guide-review.js", "scripts/lib/guide/page.mjs", "scripts/lib/guide/model.mjs", "scripts/lib/guide/risk.mjs", "scripts/lib/light.mjs", "scripts/lib/tour.mjs"];

/** The plans in a .reelplanner/ reviewed on their page that have no video built (plan or walkthrough). */
export function pagePlans(rp) {
  const dir = join(rp, "plans"); if (!existsSync(dir)) return [];
  return readdirSync(dir).sort().reverse().map((p) => join(dir, p)).filter((d) => existsSync(join(d, "plan.md")) && reviewMode(d) === "page"
    && !existsSync(join(d, "video", "index.html")) && !existsSync(join(d, "walkthrough-video", "index.html")));
}

/** The codebase tours in a .reelplanner/ (explainers read on their page, lib/tour.mjs): each is packed as a plan on its page is. */
export function pageTours(rp) {
  const dir = join(rp, "explainers"); if (!existsSync(dir)) return [];
  return readdirSync(dir).sort().reverse().map((e) => join(dir, e)).filter((d) => isTour(d) && !existsSync(join(d, "video", "index.html")));
}

/**
 * Packs one page-reviewed plan (or tour) into dst (<out>/<slug>/): its frameless plan map and its guide, the faces pointed at the
 * bundle's fonts/ and the page named for its repo. Returns null when it is packed, else why not.
 */
export function bundlePage(planDir, dst, { withRepo = (h) => h, pointFaces = (h) => h } = {}) {
  const node = (script, ...a) => spawnSync(process.execPath, [join(ROOT, "scripts", script), ...a], { encoding: "utf8" });
  const last = (r) => (r.stderr || r.stdout || "").trim().split("\n").at(-1);
  const pm = node("plan-map.mjs", planDir);
  if (pm.status !== 0 || !existsSync(join(planDir, "plan-map.json"))) return `its plan map could not be made (${last(pm)})`;
  const own = join(planDir, "guide", "index.html");
  const sources = [join(planDir, "plan.md"), join(planDir, "walkthrough.md"), join(planDir, "explain.md"), join(planDir, "sources.json"), join(planDir, "plan-map.json"), ...DRAWN_BY.map((f) => join(ROOT, f))].filter((f) => existsSync(f));
  if (!existsSync(own) || sources.some((f) => statSync(f).mtimeMs > statSync(own).mtimeMs)) {
    const g = node("guide.mjs", planDir, "--quiet");
    if (!existsSync(own)) return `its guide could not be built (${last(g)})`;
  }
  mkdirSync(join(dst, "guide"), { recursive: true });
  writeFileSync(join(dst, "guide", "index.html"), withRepo(pointFaces(readFileSync(own, "utf8"), "../../fonts/")));
  if (existsSync(join(planDir, "guide", "pics"))) cpSync(join(planDir, "guide", "pics"), join(dst, "guide", "pics"), { recursive: true });
  cpSync(join(planDir, "plan-map.json"), join(dst, "plan-map.json"));
  return null;
}
export const slugForPage = (planDir, taken) => { const base = basename(planDir); let s = base; for (let i = 2; taken.includes(s); i++) s = `${base}-${i}`; return s; };
