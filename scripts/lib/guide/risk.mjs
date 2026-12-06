// The Built side, riskiest first (light mode, step 2): each kind of change gets a tier, and the reasons for it.
//
//   1  Needs your eyes   a mistake here would be silent (prompts, agent environments, data, eval, metrics) or costly
//                        (a model or API call, a job launch, a retry loop, checkpoint and resume, a delete or a write
//                        outside the repo). Shown open, its whole diff, its calls inline with Accept and Flag. Each
//                        reason names its half: "silent: …" or "costly: …".
//   2  Planned logic     the change the plan asked for, nothing above in it. Shown open, its diff folded past 40 lines.
//   3  Glue              tests, docs, config wiring, generated files, renames, the plan's own record. Folded, a line each.
//
// The paths are only where to look first (config's review.risky, else lib/light.mjs DEFAULT_RISKY); what the added
// lines do counts as much, so a model call in a file nobody listed is still tier 1. The calls the agent tagged off the
// plan or hard to undo, and the files an open finding of the code check names, lift their kind to tier 1 too.
//
// "Not in the plan" (a tier 1 card of its own): the files no category claims and no step's Interface names, and the
// code check's findings still open. They are what nobody planned.
import { globRe, pathIn } from "./built.mjs";

export const TIERS = { 1: "Needs your eyes", 2: "Planned logic", 3: "Glue" };
/** Where the diff folds in tier 2: past this many changed lines. */
export const FOLD_AT = 40;

// what an added line does that would be costly or silent if it were wrong
export const SIGNALS = [
  { half: "costly", says: "calls a model or an API", re: /\b(?:anthropic|openai|messages\.create|completions?\.create|generate_content|generateContent|chat\.complete|\.invoke\(|requests\.(?:get|post|put|patch|delete)\(|httpx\.|axios\.|urlopen\(|\bfetch\(\s*[`"'h])/i },
  { half: "costly", says: "launches a job", re: /\b(?:sbatch|srun|--gres|num_gpus|n_gpus|gpus_per_node|torchrun|accelerate launch|deepspeed|kubectl|ray\.init|modal\.(?:App|Function))\b/i },
  { half: "costly", says: "retries", re: /\b(?:retry|retries|max_retries|maxRetries|backoff|max_attempts|maxAttempts)\b/i },
  { half: "costly", says: "saves or resumes from a checkpoint", re: /\b(?:checkpoint|resume_from|resumeFrom|load_state_dict|save_pretrained|from_pretrained)\b/i },
  { half: "costly", says: "deletes or writes outside the repo", re: /\b(?:rmSync|rmdirSync|unlinkSync|fs\.rm\b|rm -rf|rm -r\b|shutil\.rmtree|os\.remove|os\.unlink|DROP TABLE|DELETE FROM|TRUNCATE)\b|(?:writeFileSync|open)\(\s*["'`](?:\/|~)/i },
  { half: "silent", says: "changes a prompt", re: /\b(?:system_prompt|systemPrompt|SYSTEM_PROMPT|prompt_template|promptTemplate|user_prompt)\b|\bprompt\s*[:=]\s*[`"'f]/ },
  { half: "silent", says: "changes what is measured", re: /\b(?:accuracy|f1_score|f1score|reward_fn|compute_metrics|metric_fn|score_fn|pass@k|exact_match)\b/i },
];
// what a path holds when the risky globs name it (the half it is, said plainly)
const PATH_SAYS = [[/prompt/i, "silent", "a prompt"], [/(?:^|\/)env[^/]*\//i, "silent", "an agent's environment"], [/(?:^|\/)data\//i, "silent", "data"], [/(?:^|\/)eval[^/]*\//i, "silent", "evaluation"],
  [/metric/i, "silent", "a metric"], [/launch|\.slurm$/i, "costly", "a job launch"]];
const pathSays = (p) => { const x = PATH_SAYS.find(([re]) => re.test(p)); return x ? { half: x[1], says: x[2] } : { half: "silent", says: "a risky path" }; };

// glue: tests, docs, config wiring
const GLUE = /(?:^|\/)\.reelplann(?:er|ing)\/|(?:^|\/)(?:tests?|__tests__|specs?|fixtures|docs?)\/|\.(?:spec|test)\.[a-z]+$|_test\.[a-z]+$|(?:^|\/)test_[^/]+$|\.(?:md|txt|rst)$|(?:^|\/)(?:package(?:-lock)?\.json|\.gitignore|\.github\/.*|tsconfig[^/]*\.json|pyproject\.toml|setup\.cfg|requirements[^/]*\.txt|CHANGELOG[^/]*)$/i;
export const isGlue = (p) => GLUE.test(p);
/** Whether a path is one the risky globs name. */
export const isRisky = (p, globs) => globs.some((g) => globRe(g.replace(/^\.\//, "")).test(p) || (g.startsWith("**/") && globRe(g.slice(3)).test(p)));

/** The paths an Interface block names: a token with a slash, or a file name with an extension. */
export function interfacePaths(steps = []) {
  const out = new Set();
  for (const s of steps) for (const part of s.interface?.parts || []) for (const m of String(part.line).matchAll(/[\w.@-]+(?:\/[\w.@*-]+)+\/?|[\w-]+\.(?:mjs|cjs|js|ts|tsx|jsx|py|sh|json|ya?ml|toml|md|html|css|go|rs|rb|java|slurm)\b/g)) out.add(m[0].replace(/^\.\//, ""));
  return [...out];
}
const named = (path, ipaths) => ipaths.some((x) => path === x || path.endsWith(`/${x}`) || path.startsWith(x.replace(/\/?$/, "/")) || (/[*?]/.test(x) && globRe(x).test(path)));

/**
 * Each kind of change's tier and reasons, set on the categories themselves (cat.tier, cat.why: [{ half, says, where }]),
 * the categories sorted by tier (the record last), and the "Not in the plan" card: { files: [{ path, add, del }],
 * open: [text] } or null.
 *   calls      the walkthrough's calls ({ id, step, tags })
 *   codeCheck  walkthrough.md's Code check text
 *   steps      the plan's steps, each with its interface (plan-md stepBlocks)
 *   risky      the risky globs
 */
export function tierCategories(cats, { calls = [], codeCheck = "", steps = [], risky = [] } = {}) {
  const ipaths = interfacePaths(steps), cc = String(codeCheck || "");
  // the code check's findings still open (its ✗ lines not marked fixed), and the files they name
  const open = [...cc.matchAll(/^\s*[-*] \*\*✗([^*]*)\*\*([^\n]*)/gm)].map((m) => `${m[1].trim()}${m[2]}`.replace(/\s+/g, " ").trim()).filter((x) => !/(?:^|[:)]\s*)fixed\b/i.test(x));
  const ccFiles = [...new Set(open.flatMap((x) => [...x.matchAll(/`([^`\s]+\.[a-z0-9]{1,5}|[^`\s]+\/[^`\s]*)`/gi)].map((m) => m[1].replace(/:\d+(?:-\d+)?$/, ""))))];
  let notInPlan = null;
  for (const c of cats) {
    const code = c.files.filter((f) => !f.generated), why = [], push = (w) => { if (!why.some((x) => x.half === w.half && x.says === w.says)) why.push(w); };
    if (c.record) { c.tier = 3; c.why = [{ half: "glue", says: "the plan's own record" }]; continue; }
    for (const f of code) {
      if (risky.length && isRisky(f.path, risky)) push({ ...pathSays(f.path), where: f.path });
      for (const x of f.commits || []) for (const h of x.hunks || []) for (const l of h.l) {
        if (l[0] !== "+") continue;
        for (const s of SIGNALS) if (s.re.test(l)) push({ half: s.half, says: s.says, where: f.path });
      }
      if (ccFiles.some((p) => f.path === p || f.path.endsWith(`/${p}`))) push({ half: "silent", says: "the code check found something here", where: f.path });
    }
    // the agent's own calls on this kind's steps that pause a video: off the plan, hard to undo, or seen
    for (const k of calls.filter((k) => (c.steps || []).includes(k.step))) {
      if ((k.tags || []).includes("deviation")) push({ half: "silent", says: `off the plan (${k.id})` });
      else if ((k.tags || []).includes("hard-to-undo")) push({ half: "costly", says: `hard to undo (${k.id})` });
    }
    if (c.id === "everything-else") {
      const off = code.filter((f) => !named(f.path, ipaths) && !isGlue(f.path));
      if (off.length || open.length) notInPlan = { files: off.map(({ path, add, del }) => ({ path, add, del })), open };
      if (off.length) push({ half: "silent", says: `${off.length} file${off.length === 1 ? "" : "s"} no category or step names` });
    }
    const allGlue = code.every((f) => isGlue(f.path)) || (code.length && code.every((f) => f.add + f.del === 0));
    c.tier = why.length ? 1 : !code.length || allGlue ? 3 : 2;
    if (c.tier === 3) why.push({ half: "glue", says: !code.length ? "generated files only" : code.every((f) => f.add + f.del === 0) ? "renames only" : "tests, docs and config" });
    c.why = why;
    c.fold = c.tier === 2 && (c.counts?.add || 0) + (c.counts?.del || 0) > FOLD_AT;
  }
  if (!notInPlan && open.length) notInPlan = { files: [], open };
  const at = (c) => (c.record ? 9 : c.tier), idx = new Map(cats.map((c, i) => [c, i]));
  cats.sort((a, b) => at(a) - at(b) || idx.get(a) - idx.get(b));
  return { notInPlan, ipaths };
}
export { pathIn };
