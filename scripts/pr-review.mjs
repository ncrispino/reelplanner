#!/usr/bin/env node
// Review a GitHub pull request by looking at what it does: a page of drawings your agent makes of the change (before and
// after, how the parts connect, steps to play), where you click a part to see its code, draw on the picture, ask, and
// get an answer or a new drawing while you look. The files are behind it, riskiest first, and what you kept becomes
// the review, sent to the agent or posted on GitHub.
//
// usage: reelplanner pr-review [<number> | <pull request URL>] [--repo <owner>/<name>] [--page <file.html>]
//                              [--port <n>] [--no-browser]
//        reelplanner pr-review [<number> | <URL>] --list
//        reelplanner pr-review <number> | <URL> --check [--page <file.html>]
//        reelplanner pr-review <number> | <URL> --wait [<seconds>]
//        reelplanner pr-review <number> | <URL> --answer <n> "<text>"
//   With no number: the open pull request of the branch checked out here, or, if it has none, the open ones to
//   choose from. The repo is this checkout's `upstream` remote, else its `origin`.
//   --page    the walkthrough: HTML the agent writes (skills/pr-review/SKILL.md says how). The page follows the file, so
//             it can be written or redrawn while the person looks. Without it: page.html in the review's own folder.
//   --list    the files in order with the reasons, and where the walkthrough goes: what an agent reads first
//   --check   what is wrong with the walkthrough, and which changed files it leaves out
//   --wait    for the agent: wait (600 s unless told) for the next thing the person asks, or the review; print it and
//             end. The page says whether anyone is waiting.
//   --answer  answer ask <n>, beside where it was asked
//   The page's own command stays running until the review is sent, then prints it and exits 0. Ctrl+C stops it;
//   nothing is lost.
// It needs the GitHub CLI signed in (`gh auth login`) and nothing else: no video, no `reel init`, no clone of the repo
// when you give a URL. The page is on this machine only (127.0.0.1). Nothing goes to GitHub until you press Post to
// GitHub. What you marked is kept in ~/.reelplanner/pr-reviews/, so the page picks up where you left it; after a push,
// a file whose change is the same stays looked at, and one that changed comes back.
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { ROOT, machineDir, rpDirOf } from "./lib/env.mjs";
import { repoTop } from "./lib/explainer.mjs";
import { DEFAULT_RISKY, TIERS, VERDICTS, aboutMark, checkWalk, cleanMark, cleanState, codeAt, fillWalk, placeComments, reviewBody, reviewFiles, reviewMd } from "./lib/pr-review.mjs";
import { addAnswer, addAsk, endWait, markRead, putAway, readTalk, startWait } from "./lib/pr-talk.mjs";

const args = process.argv.slice(2);
const die = (m) => { console.error(`✗ pr-review: ${m}`); process.exit(1); };
const opts = {}, targets = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i], name = a.slice(2), next = () => { const v = args[++i]; if (v == null || v.startsWith("--")) die(`${a} needs a value`); return v; };
  if (!a.startsWith("--")) targets.push(a);
  else if (["repo", "page", "port"].includes(name)) opts[name] = next();
  else if (["list", "check", "no-browser"].includes(name)) opts[name] = true;
  else if (name === "wait") opts.wait = /^\d+$/.test(args[i + 1] || "") ? +args[++i] : 600;
  else if (name === "answer") { opts.answer = +next(); opts.text = next().trim(); if (!(opts.answer > 0) || !opts.text) die('--answer <n> "<text>"'); }
  else die(`no such option: ${a} (reelplanner pr-review --help)`);
}
if ((opts.wait != null || opts.answer) && !targets.length) die("name the pull request: its number or its address");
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
  const slug = opts.repo || (here && slugFrom(git("remote", "get-url", "upstream"))) || own;
  if (!slug || !/^[\w.-]+\/[\w.-]+$/.test(slug)) die("which repo? Run this in a checkout, or give --repo <owner>/<name> or the pull request's address");
  if (t) return { slug, number: +t.replace("#", "") };
  const branch = !opts.repo && here && git("branch", "--show-current");
  const mine = branch ? await gh(`repos/${slug}/pulls?state=open&head=${encodeURIComponent(`${(own || slug).split("/")[0]}:${branch}`)}`) : [];
  if (mine.length) return { slug, number: mine[0].number };
  const open = await gh(`repos/${slug}/pulls?state=open&per_page=30`);
  if (!open.length) die(`${slug} has no open pull request`);
  console.log(`Open in ${slug}:\n${open.map((p) => `  ${String(p.number).padStart(5)}  ${p.title}  (${p.user?.login})`).join("\n")}\nreelplanner pr-review <number>`);
  process.exit(1);
}

const { slug, number } = await target().catch((e) => die(e.message));
const dir = join(machineDir(), "pr-reviews", `${slug.replace("/", "__")}__${number}`);
// the page's own command leaves the walkthrough's place for the others (--wait, --check) to find
const walkNote = join(dir, "walk-path"), noted = () => { try { return readFileSync(walkNote, "utf8"); } catch { return null; } };
const walkFile = resolve(opts.page || (opts.wait != null || opts.check ? noted() : null) || join(dir, "page.html"));

if (opts.answer) {
  if (!readTalk(dir).asks.some((a) => a.n === opts.answer)) die(`nothing asked has the number ${opts.answer}`);
  addAnswer(dir, opts.answer, opts.text); console.log(`✓ answered #${opts.answer}, on the page`); process.exit(0);
}
if (opts.wait != null) {
  const waitFor = opts.wait;
  if (!(waitFor > 0 && waitFor <= 3600)) die("--wait <seconds>: from 1 to 3600");
  const until = Date.now() + waitFor * 1000, parent = process.ppid;
  startWait(dir, until); process.on("exit", () => endWait(dir));
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => process.exit(130));
  // an ask counts as read only once it is written out, and not at all when whoever ran this has gone
  let fresh = [];
  while (!(fresh = readTalk(dir).asks.filter((a) => !a.read)).length && Date.now() < until) { await new Promise((r) => setTimeout(r, 300)); if (process.ppid !== parent) process.exit(1); }
  const said = fresh.map((a) => a.kind === "review" ? `The review was sent. It is in ${a.file}\n\n${readFileSync(a.file, "utf8")}`
    : a.kind === "choice" ? `#${a.n} chose ${JSON.stringify(a.body)}${a.title ? ` for "${a.title}"` : ""}`
    : `#${a.n} asks about ${aboutMark(a)}: ${JSON.stringify(a.body)}${a.picture ? `\n   the drawing with the mark on it: ${join(dir, a.picture)}` : ""}`).join("\n");
  const open = fresh.length && fresh.at(-1).kind !== "review";
  process.stdout.write(fresh.length ? `${said}\n${open ? `Answer with --answer <n> "…", redraw ${walkFile} if a picture says it better, then --wait again.\n` : ""}` : `· nothing asked in ${waitFor} s: --wait again while the page is open\n`, () => { if (fresh.length) markRead(dir, fresh.at(-1).n); process.exit(0); });
  await new Promise(() => {});
}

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
    base: pr.base.ref, branch: pr.head.ref, head: pr.head.sha, headRepo: pr.head.repo?.full_name || slug, add: pr.additions, del: pr.deletions, own: !!me && me === pr.user?.login,
    checks: { total: runs.length, running: runs.filter((r) => r.status !== "completed").length, failed: bad.map((r) => r.name) },
    files: reviewFiles(raw, { risky }), missing: Math.max(0, pr.changed_files - raw.length),
  };
}

let model = await load().catch((e) => die(`${slug}#${number}: ${e.message}`));
if (opts.list) {
  console.log(`${slug}#${number} ${model.title}\n${model.files.length} files, +${model.add} -${model.del}, at ${model.head.slice(0, 12)}`);
  for (const t of [1, 2, 3]) {
    const fs = model.files.filter((f) => f.tier === t);
    if (fs.length) console.log(`\n${TIERS[t]}\n${fs.map((f) => `  +${f.add} -${f.del}\t${f.path}${f.why.length ? `   (${f.why.map((w) => `${w.half}: ${w.says}`).join("; ")})` : ""}`).join("\n")}`);
  }
  console.log(`\nThe walkthrough goes in ${walkFile}`);
  process.exit(0);
}

/** A file as the pull request leaves it, asked of GitHub once: null when it has none, or none that is text. */
const texts = new Map();
function fileText(path) {
  const key = `${model.head}:${path}`;
  if (!texts.has(key)) texts.set(key, gh(`repos/${model.headRepo}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${model.head}`).then((f) => { const t = f.encoding === "base64" ? Buffer.from(f.content, "base64").toString("utf8") : null; return t?.includes("\0") ? null : t; }, () => null));
  return texts.get(key);
}
const code = (at) => codeAt(at, model.files, fileText);
const walk = () => { try { return readFileSync(walkFile, "utf8"); } catch { return null; } };
if (opts.check || opts.page) {
  const html = walk(); if (html == null) die(`${walkFile}: no such file`);
  const { problems, uncovered } = await checkWalk(html, model.files, code);
  for (const p of problems) console.log(`✗ ${p}`);
  if (uncovered.length) console.log(`△ not in the walkthrough, and the page says so: ${uncovered.join(", ")}`);
  if (problems.length) die(`${problems.length} to fix in ${walkFile}`);
  if (opts.check) { console.log(`✓ ${walkFile}`); process.exit(0); }
}

const stateFile = join(dir, "state.json");
const readState = () => { try { return cleanState(JSON.parse(readFileSync(stateFile, "utf8"))); } catch { return cleanState(null); } };
const writeState = (s) => { mkdirSync(dir, { recursive: true, mode: 0o700 }); writeFileSync(`${stateFile}.tmp`, JSON.stringify(s, null, 1), { mode: 0o600 }); renameSync(`${stateFile}.tmp`, stateFile); };

const [page, walkPage] = ["page.html", "walk.html"].map((f) => readFileSync(join(ROOT, "templates", "pr-review", f), "utf8"));
// The walkthrough is HTML an agent wrote after reading a stranger's code, so it is boxed: a frame of its own, with no
// way to the network, to this server or to the page around it but the messages the page chooses to act on.
const WALK_CSP = "sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
const CSP = "default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
let sending = false;
const views = new Set();
const talk = () => { const { asks, listening } = readTalk(dir); return { asks: asks.filter((a) => a.kind !== "review"), listening }; };
const stamp = () => { try { return `${statSync(walkFile).mtimeMs}`; } catch { return ""; } };
let was = { walk: stamp(), talk: "" };
setInterval(() => {
  if (!views.size) return;
  const now = { walk: stamp(), talk: JSON.stringify(talk()) };
  for (const k of ["walk", "talk"]) if (now[k] !== was[k]) for (const v of views) v.write(`event: ${k}\ndata: ${k === "talk" ? now.talk : "1"}\n\n`);
  was = now;
}, 400).unref();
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
      const state = readState();
      return json(200, { pr: model, tiers: TIERS, talk: talk(), walkFile, state: { ...state, comments: placeComments(state.comments, model.files) } });
    }
    if (req.method === "GET" && path === "/walk") {
      const html = walk(), body = html == null ? "" : await fillWalk(html, code);
      return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": WALK_CSP }).end(walkPage.replace("<!--WALK-->", () => body));
    }
    if (req.method === "GET" && path === "/walk-info") {
      const html = walk(); return json(200, html == null ? { there: false } : { there: true, ...(await checkWalk(html, model.files, code)) });
    }
    if (req.method === "GET" && path === "/code") return json(200, await code(new URL(req.url, "http://x").searchParams.get("at") || ""));
    if (req.method === "GET" && path === "/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" }).write(`event: talk\ndata: ${JSON.stringify(talk())}\n\n`);
      views.add(res); req.on("close", () => views.delete(res)); return;
    }
    if (req.method !== "POST" || !["/state", "/send", "/ask", "/picture"].includes(path)) return json(404, { error: "no such page" });
    if (!/^application\/json\b/.test(req.headers["content-type"] || "")) return json(415, { error: "sent as JSON only" });
    const got = await bodyOf(req);
    if (sending) return json(409, { error: "the review is already being sent" });
    if (path === "/picture") {
      const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(got.png || ""), bytes = m && Buffer.from(m[1], "base64");
      if (!bytes || bytes.readUInt32BE(0) !== 0x89504e47) return json(400, { error: "not a picture" });
      const name = `mark-${randomUUID().replaceAll("-", "")}.png`; mkdirSync(dir, { recursive: true, mode: 0o700 }); writeFileSync(join(dir, name), bytes, { mode: 0o600 });
      return json(200, { picture: name });
    }
    if (path === "/ask") {
      const m = cleanMark(got); if (!m.body) return json(400, { error: "nothing asked" });
      return json(200, { n: addAsk(dir, { ...m, kind: got.kind === "choice" ? "choice" : "ask" }) });
    }
    const state = cleanState(got.state);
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
    const md = reviewMd(state, { ...model, posted, dir }), file = join(dir, `review-${new Date().toISOString().replace(/[:.]/g, "-")}.md`);
    writeFileSync(file, md, { mode: 0o600 });
    writeState({ ...cleanState(null), looked: state.looked });
    addAsk(dir, { kind: "review", file });
    res.on("close", () => process.stdout.write(`\n${md}\n✓ the review is in ${file}\n`, () => process.exit(0)));
    return json(200, { ok: true, posted });
  } catch (e) { if (!res.headersSent) json(502, { error: e.message }); else res.end(); }
});

putAway(dir); mkdirSync(dir, { recursive: true, mode: 0o700 }); writeFileSync(walkNote, walkFile, { mode: 0o600 });
const asked = opts.port;
if (asked && !(+asked > 0 && +asked < 65536)) die(`--port ${asked}: a port number`);
let port = asked ? +asked : DEFAULT_PORT;
server.on("error", (e) => { if (e.code === "EADDRINUSE" && !asked && port < DEFAULT_PORT + 20) server.listen(++port, "127.0.0.1"); else die(e.code === "EADDRINUSE" ? `port ${port} is in use: name another with --port` : e.message); });
server.on("listening", () => {
  const url = `http://127.0.0.1:${port}/`;
  console.log(`✓ ${slug}#${number} ${model.title}\n  ${url}\n  waiting for the review (Ctrl+C stops it; what you marked is kept)`);
  if (opts["no-browser"] || process.env.RP_NO_BROWSER === "1") return;
  const [bin, a] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  const c = spawn(bin, a, { detached: true, stdio: "ignore" }); c.on("error", () => {}); c.unref();
});
server.listen(port, "127.0.0.1");
