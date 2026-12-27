#!/usr/bin/env node
// Review a GitHub pull request on one page: the files where a mistake would be silent or costly first, each with the
// reason, tests, docs and generated files folded at the end. Click a line to comment on it, mark files as looked at,
// then send the review to the agent that is waiting or post it on GitHub.
//
// usage: reelplanner pr-review [<number> | <pull request URL>] [--repo <owner>/<name>] [--notes <file.md>]
//                              [--port <n>] [--no-browser]
//        reelplanner pr-review [<number> | <URL>] --list
//   With no number: the open pull request of the branch checked out here, or, if it has none, the open ones to
//   choose from. The repo is this checkout's `upstream` remote, else its `origin`.
//   --list   print the files in the order the page shows them, with the reasons, and stop: what an agent reads
//            before it writes notes.
//   --notes  what an agent has to say about the change, shown on the page as the agent's:
//              <an overview: anything before the first ##>
//              ## path/to/file.js          a note on the file
//              ## path/to/file.js:42       a note on that line of the new file (a line the diff shows)
//   It stays running until the review is sent, then prints the review and exits 0: an agent runs it in the
//   background and reads what it printed. Ctrl+C stops it; nothing is lost.
// It needs the GitHub CLI signed in (`gh auth login`) and nothing else: no video, no `reel init`, no clone of the repo
// when you give a URL. The page is on this machine only (127.0.0.1). Nothing goes to GitHub until you press Post to
// GitHub. Files looked at and unsent comments are kept in ~/.reelplanner/pr-reviews/, so the page picks up where you
// left it; after a push, a file whose change is the same stays looked at, and one that changed comes back.
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ROOT, machineDir, rpDirOf } from "./lib/env.mjs";
import { repoTop } from "./lib/explainer.mjs";
import { DEFAULT_RISKY, TIERS, VERDICTS, cleanState, parseNotes, placeComments, reviewBody, reviewFiles, reviewMd } from "./lib/pr-review.mjs";

const args = process.argv.slice(2), VALUED = new Set(["--repo", "--notes", "--port"]), BARE = new Set(["--list", "--no-browser"]);
const die = (m) => { console.error(`✗ pr-review: ${m}`); process.exit(1); };
const flag = (n) => { const i = args.indexOf(`--${n}`); if (i < 0) return null; if (!args[i + 1] || args[i + 1].startsWith("--")) die(`--${n} needs a value`); return args[i + 1]; };
for (const a of args) if (a.startsWith("--") && !VALUED.has(a) && !BARE.has(a)) die(`no such option: ${a} (reelplanner pr-review --help)`);
const targets = args.filter((a, i) => !a.startsWith("--") && !VALUED.has(args[i - 1]));
if (targets.length > 1) die("one pull request at a time");
const DEFAULT_PORT = 4760;

/** GitHub's REST API through the person's own `gh`. */
function gh(path, { method = "GET", body = null } = {}) {
  return new Promise((done, fail) => {
    const c = spawn("gh", ["api", path, "-X", method, ...(body ? ["--input", "-"] : [])], { stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    c.stdout.setEncoding("utf8").on("data", (d) => (out += d)); c.stderr.setEncoding("utf8").on("data", (d) => (err += d));
    c.on("error", (e) => fail(new Error(e.code === "ENOENT" ? "the GitHub CLI is not installed: https://cli.github.com, then `gh auth login`" : e.message)));
    c.on("close", (code) => {
      let json = null; try { json = JSON.parse(out); } catch { /* an error page, or nothing */ }
      if (code === 0 && json) return done(json);
      const more = (json?.errors || []).map((x) => (typeof x === "string" ? x : x.message)).filter(Boolean).join("; ");
      fail(new Error([json?.message || err.trim() || `gh stopped with ${code}`, more].filter(Boolean).join(": ")));
    });
    c.stdin.on("error", () => {}); c.stdin.end(body ? JSON.stringify(body) : "");
  });
}
async function pages(path, key = null, most = 30) {
  const all = [];
  for (let p = 1; p <= most; p++) { const r = await gh(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${p}`), got = key ? r[key] : r; all.push(...got); if (got.length < 100) break; }
  return all;
}

const here = repoTop(process.cwd());
const git = (...a) => { try { return execFileSync("git", ["-C", here, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };
const slugFrom = (url) => /[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url)?.[1] || null;
async function target() {
  const t = targets[0] || "", url = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)(?:[/?#].*)?$/.exec(t);
  if (url) return { slug: url[1], number: +url[2] };
  if (t && !/^#?[1-9]\d*$/.test(t)) die(`${t}: a pull request's number, or its https://github.com/<owner>/<name>/pull/<number> address`);
  const own = here && slugFrom(git("remote", "get-url", "origin"));
  const slug = flag("repo") || (here && slugFrom(git("remote", "get-url", "upstream"))) || own;
  if (!slug || !/^[\w.-]+\/[\w.-]+$/.test(slug)) die("which repo? Run this in a checkout, or give --repo <owner>/<name> or the pull request's address");
  if (t) return { slug, number: +t.replace("#", "") };
  const branch = !flag("repo") && here && git("branch", "--show-current");
  const mine = branch ? await gh(`repos/${slug}/pulls?state=open&head=${encodeURIComponent(`${(own || slug).split("/")[0]}:${branch}`)}`) : [];
  if (mine.length) return { slug, number: mine[0].number };
  const open = await gh(`repos/${slug}/pulls?state=open&per_page=30`);
  if (!open.length) die(`${slug} has no open pull request`);
  console.log(`Open in ${slug}:\n${open.map((p) => `  ${String(p.number).padStart(5)}  ${p.title}  (${p.user?.login})`).join("\n")}\nreelplanner pr-review <number>`);
  process.exit(1);
}

const { slug, number } = await target().catch((e) => die(e.message));
const api = `repos/${slug}/pulls/${number}`;
const viewer = gh("user").then((u) => u.login, () => null);
const risky = (() => {
  // the checkout's own setting, only when the pull request is this repo's
  if (!here || ![slugFrom(git("remote", "get-url", "upstream")), slugFrom(git("remote", "get-url", "origin"))].includes(slug)) return DEFAULT_RISKY;
  try { const r = JSON.parse(readFileSync(join(rpDirOf(here), "config.json"), "utf8")).review?.risky; return Array.isArray(r) && r.length ? r.map(String) : DEFAULT_RISKY; } catch { return DEFAULT_RISKY; }
})();

/** The pull request as it is on GitHub now. */
async function load() {
  const [pr, raw, me] = await Promise.all([gh(api), pages(`${api}/files`), viewer]);
  const runs = await pages(`repos/${slug}/commits/${pr.head.sha}/check-runs`, "check_runs", 3).catch(() => []);
  const bad = runs.filter((r) => ["failure", "timed_out", "cancelled", "action_required", "startup_failure"].includes(r.conclusion));
  return {
    slug, number, title: pr.title, url: pr.html_url, author: pr.user?.login || "?", state: pr.merged_at ? "merged" : pr.state, draft: !!pr.draft, body: pr.body || "",
    base: pr.base.ref, branch: pr.head.ref, head: pr.head.sha, add: pr.additions, del: pr.deletions, own: !!me && me === pr.user?.login,
    checks: { total: runs.length, running: runs.filter((r) => r.status !== "completed").length, failed: bad.map((r) => r.name) },
    files: reviewFiles(raw, { risky }), missing: Math.max(0, pr.changed_files - raw.length),
  };
}

let model = await load().catch((e) => die(`${slug}#${number}: ${e.message}`));
if (args.includes("--list")) {
  console.log(`${slug}#${number} ${model.title}\n${model.files.length} files, +${model.add} -${model.del}, at ${model.head.slice(0, 12)}`);
  for (const t of [1, 2, 3]) {
    const fs = model.files.filter((f) => f.tier === t);
    if (fs.length) console.log(`\n${TIERS[t]}\n${fs.map((f) => `  +${f.add} -${f.del}\t${f.path}${f.why.length ? `   (${f.why.map((w) => `${w.half}: ${w.says}`).join("; ")})` : ""}`).join("\n")}`);
  }
  process.exit(0);
}

const notesFile = flag("notes"), notesHead = model.head;
let notesMd = "";
if (notesFile) {
  if (!existsSync(notesFile)) die(`${notesFile}: no such file`);
  notesMd = readFileSync(resolve(notesFile), "utf8");
  const { problems } = parseNotes(notesMd, model.files);
  if (problems.length) die(`${notesFile} does not fit the pull request:\n${problems.map((p) => `  ${p}`).join("\n")}`);
}

const dir = join(machineDir(), "pr-reviews", `${slug.replace("/", "__")}__${number}`), stateFile = join(dir, "state.json");
const readState = () => { try { return cleanState(JSON.parse(readFileSync(stateFile, "utf8"))); } catch { return cleanState(null); } };
const writeState = (s) => { mkdirSync(dir, { recursive: true, mode: 0o700 }); writeFileSync(`${stateFile}.tmp`, JSON.stringify(s, null, 1), { mode: 0o600 }); renameSync(`${stateFile}.tmp`, stateFile); };

const page = readFileSync(join(ROOT, "templates", "pr-review", "page.html"), "utf8");
const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
let sending = false;
const bodyOf = (req) => new Promise((done, fail) => { let raw = ""; req.setEncoding("utf8").on("data", (c) => { raw += c; if (raw.length > 4e6) { fail(new Error("too long")); req.destroy(); } }).on("end", () => { try { done(JSON.parse(raw)); } catch { fail(new Error("not JSON")); } }).on("error", fail); });

const server = createServer(async (req, res) => {
  const json = (status, x) => res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(x));
  try {
    // this page only: a private repo's code is here, and Post to GitHub acts as the person. Another site's page
    // carries its own Origin, and one that points its name at this address its own Host.
    const host = req.headers.host || "", origin = req.headers.origin, path = new URL(req.url, "http://x").pathname;
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host) || (origin && origin !== `http://${host}`)) return json(403, { error: "only this page may ask" });
    if (req.method === "GET" && path === "/") return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": CSP, "referrer-policy": "no-referrer" }).end(page);
    if (req.method === "GET" && path === "/data") {
      model = await load();   // each load of the page is the pull request as it is now
      const { overview, notes } = parseNotes(notesMd, model.files), state = readState();
      return json(200, { pr: model, tiers: TIERS, verdicts: VERDICTS, notes: { overview, notes, old: !!notesMd && notesHead !== model.head }, state: { ...state, comments: placeComments(state.comments, model.files) } });
    }
    if (req.method !== "POST" || !["/state", "/send"].includes(path)) return json(404, { error: "no such page" });
    if (!/^application\/json\b/.test(req.headers["content-type"] || "")) return json(415, { error: "sent as JSON only" });
    const got = await bodyOf(req), state = cleanState(got.state);
    if (sending) return json(409, { error: "the review is already being sent" });
    if (path === "/state") { writeState(state); return json(200, { ok: true }); }
    if (!state.verdict) return json(400, { error: "choose a verdict first" });
    if (!["agent", "github"].includes(got.to)) return json(400, { error: "sent to whom?" });
    if (got.head !== model.head) return json(409, { error: "the pull request has changed since this page loaded: reload it, your comments are kept" });
    sending = true;
    writeState(state);   // kept if anything below fails
    state.comments = placeComments(state.comments, model.files);
    let posted = null;
    if (got.to === "github") {
      try { posted = (await gh(`${api}/reviews`, { method: "POST", body: reviewBody(state, model) })).html_url || model.url; }
      catch (e) { sending = false; return json(502, { error: `GitHub did not take it: ${e.message}` }); }
    }
    const md = reviewMd(state, { ...model, posted }), file = join(dir, `review-${new Date().toISOString().replace(/[:.]/g, "-")}.md`);
    writeFileSync(file, md, { mode: 0o600 });
    writeState({ ...cleanState(null), looked: state.looked });
    res.on("close", () => process.stdout.write(`\n${md}\n✓ the review is in ${file}\n`, () => process.exit(0)));
    return json(200, { ok: true, posted });
  } catch (e) { if (!res.headersSent) json(502, { error: e.message }); else res.end(); }
});

const asked = flag("port");
if (asked && !(+asked > 0 && +asked < 65536)) die(`--port ${asked}: a port number`);
let port = asked ? +asked : DEFAULT_PORT;
server.on("error", (e) => { if (e.code === "EADDRINUSE" && !asked && port < DEFAULT_PORT + 20) server.listen(++port, "127.0.0.1"); else die(e.code === "EADDRINUSE" ? `port ${port} is in use: name another with --port` : e.message); });
server.on("listening", () => {
  const url = `http://127.0.0.1:${port}/`;
  console.log(`✓ ${slug}#${number} ${model.title}\n  ${url}\n  waiting for the review (Ctrl+C stops it; what you marked is kept)`);
  if (args.includes("--no-browser") || process.env.RP_NO_BROWSER === "1") return;
  const [bin, a] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  const c = spawn(bin, a, { detached: true, stdio: "ignore" }); c.on("error", () => {}); c.unref();
});
server.listen(port, "127.0.0.1");
