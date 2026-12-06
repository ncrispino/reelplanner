// A scratch repo with a codebase tour in it, shared by scripts/test/tour.spec.mjs (the model, the map, the record) and
// packages/player/test/tour-page.spec.mjs (the page in a browser). Not a spec itself: run.mjs runs only *.spec.mjs.
//
// The repo: a scorer (a metric, a cache with a silent fallback a finding names), an agent loop (a model call, a key in
// it), a helper both import, a helper with no header, a file whose only "retries" is a comment, tests and docs; a
// system map with three components (one naming a file that is not there), an edge, and one pipeline of three steps
// (one with components, one only words that name a component, one that names none); a saved run with a secret in it.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ROOT } from "../lib/env.mjs";

export const TOKEN = `ghp_${"a1B2c3D4e5".repeat(4).slice(0, 36)}`;   // a made-up key, for the masking

export const EXPLAIN = (title) => `# ${title}

**You asked:** "how does the eval work"

## What it will cover

How an answer becomes a score.

## What it leaves out

- The chart.

## Open threads

- Make the cache fail loudly.

## Stops

- \`src/util.py\`: Small helpers the scorer and the agent share.

## Findings

1. **Silent fallback** \`src/cache.py:3-4\`: when the file is missing it returns [], so a run with no data scores 0.
2. **Magic constant** \`src/score.py:4\`: the pass mark 0.7 is set here and nowhere else.
3. **Odd thing** \`src/nowhere.py\`: a file the tour does not have.

## Quick checks

1. **What does load() return when the cache file is missing?** (chapter 1)
   - **A · An empty list.** And the score is 0.
   - **B · It raises.** The run stops.
   Answer: A. cache.py returns [] when the file is missing.
2. **Who imports util.py?** (chapter 2)
   - **A · Nobody.** It is dead code.
   - **B · The scorer and the agent.** Both.
   Answer: B. score.py and agent.py import it.

## Sources

- .reelplanner/system.json
`;

const SYSTEM = {
  components: [
    { id: "scoring", name: "The scorer", files: ["src/score.py", "src/cache.py", "src/util.py"] },
    { id: "agent-loop", name: "The agent loop", files: ["src/agent.py"] },
    { id: "misc", name: "Helpers", files: ["src/format.py", "src/notes.py", "tests/", "docs/", "src/gone.py"] },
  ],
  edges: [{ from: "agent-loop", to: "scoring" }],
  pipelines: [{ id: "eval", name: "The eval", steps: [{ say: "The agent answers each question", components: ["agent-loop"] }, "the scorer grades the answers", "Someone looks at the chart"] }],
};

export const RUN = {
  pipeline: "eval", at: "2026-12-06T09:00:00Z", from: "log", command: "python -m src.agent --n 50",
  stages: [
    { stage: 1, seconds: 12, cost: 0.42, input: { shape: "question", count: 50, sample: "What is 2+2?" }, output: { shape: "answer", count: 50, sample: "4" },
      agent: { prompt: `Answer briefly. (key ${TOKEN})`, reply: "4", tools: [{ name: "calc", input: "2+2", output: "4" }] } },
    { stage: 2, seconds: 1, input: { shape: "answer", count: 50, sample: "4" }, output: { shape: "score", count: 1, sample: 0.92 } },
  ],
};

/** Makes the repo, runs `explain --tour` in it, fills in explain.md and the saved run, and commits once more after. */
export function makeTourRepo({ tmp = mkdtempSync(join(tmpdir(), "reel-tour-")) } = {}) {
  const home = join(tmp, "home"); mkdirSync(home, { recursive: true });
  const repo = join(tmp, "repo"), rp = join(repo, ".reelplanner");
  const env = { ...process.env, HOME: home, REELPLANNER_HOME: join(home, ".reelplanner") };
  const git = (...a) => execFileSync("git", a, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const run = (script, ...a) => { try { return { code: 0, out: execFileSync("node", [join(ROOT, "scripts", script), ...a], { encoding: "utf8", cwd: repo, env, stdio: ["ignore", "pipe", "pipe"] }) }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
  const write = (p, text) => { mkdirSync(join(p, ".."), { recursive: true }); writeFileSync(p, text); };
  const commit = (msg) => { git("add", "-A"); git("commit", "-q", "-m", msg); return git("rev-parse", "--short=12", "HEAD").trim(); };

  mkdirSync(repo, { recursive: true });
  git("init", "-q"); git("config", "user.email", "t@example.com"); git("config", "user.name", "t");
  write(join(rp, "decisions.json"), JSON.stringify({ decisions: [] }, null, 2) + "\n");
  write(join(rp, "decisions.md"), "# Decisions\n");
  write(join(repo, "src", "score.py"), "# Scores a run's answers against the key.\n# One number per run.\nfrom .util import mean\nPASS = 0.7\ndef score(answers, key):\n    accuracy = mean([a == k for a, k in zip(answers, key)])\n    return accuracy >= PASS\n");
  write(join(repo, "src", "cache.py"), "# Reads the cached answers.\ndef load(p):\n    if not exists(p):\n        return []\n    return read(p)\n");
  write(join(repo, "src", "util.py"), "def mean(xs):\n    return sum(xs) / max(1, len(xs))\n");
  write(join(repo, "src", "agent.py"), `# Asks the model each question.\nimport anthropic\nfrom .util import mean\nKEY = "${TOKEN}"\ndef ask(c, q):\n    return c.messages.create(model="m", messages=[{"role": "user", "content": q}])\n`);
  write(join(repo, "src", "format.py"), "def fmt(x):\n    return f'{x:.2f}'\n");
  write(join(repo, "src", "notes.py"), "# We used to retry here; we don't now.\ndef noop():\n    return None\n");
  write(join(repo, "tests", "test_score.py"), "from src.score import score\ndef test_pass():\n    assert score(['4'], ['4'])\n");
  write(join(repo, "docs", "eval.md"), "# The eval\n\nIt calls messages.create and retries on a 529.\n");
  commit("start");

  const before = run("explain.mjs", "--tour", "how does the eval work", "--date", "2026-12-06");   // no system map yet: refused
  write(join(rp, "system.json"), JSON.stringify(SYSTEM, null, 2) + "\n");
  commit("the system map");
  const made = run("explain.mjs", "--tour", "how does the eval work", "--date", "2026-12-06");
  const name = readdirSync(join(rp, "explainers"))[0], dir = join(rp, "explainers", name);
  write(join(dir, "explain.md"), EXPLAIN("How does the eval work"));
  write(join(dir, "runs", "eval-2026-12-06.json"), JSON.stringify(RUN, null, 2) + "\n");
  write(join(repo, "README.md"), "# A later commit\n");
  commit("after the tour");
  return { tmp, home, repo, rp, dir, name, env, run, git, write, before, made };
}
