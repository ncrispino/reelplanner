// A real run, shown (docs/align.md, "A real run"). The agent says what to run and what to watch; `align record` runs it on
// the code before a change and after it, and keeps what each side really did: what was printed, which files were there,
// what the browser showed. The page moves only by what differs from one step to the next, so nothing on it is made up.
//
//   <session>/flow.json   written by the agent: what is watched, how it is laid out, and the steps
//   <session>/run.json    written by `align record`, never by hand
//
// flow.json: { title, note, sides: { was, now } (what the two are called), was, now, old (commits), links: ["node_modules"], bin: { name: "command" }, setup: ["shell"], end: ["shell"],
//   panes: [{ id, kind: "terminal"|"files"|"page"|"facts"|"list", ages (files: days unread that matter), name, says, path, facts, choice }],
//   (a list: { path, at: "the key it is under", show: ["key"], last: 12 })
//   desk: { areas: ["web web term", …], rows: [3, 2] },
//   steps: [{ id, name, when, in: "<pane it acts on>", types: "<terminal that shows its command>", press, run | open, do, film, says, code: ["path#name"], choice }] }
// A step the person decides in has `picks`: [{ id, real: "<the option the case went on with>", ask, options: [{ id, name, says, open, do, film, at }] }], each option
// opened on its own so the page can show where it leads. `each: { of: "<step>", run }`, on that step or a later one, runs a
// command once for every set of answers ($PICKS: "q1=a q2=c") on a copy of the machine as it was before the step.
// `near` is the part of the page that matters (a selector, or [x, y, width] as shares), shown close up on a phone; `spot` is a
// selector: what the person presses to take the next step.
// `then` is done after what is shown. `because: { "path#name": ["<step>", "<pick>"] }` ties code to an answer. A case can carry `tag: { is: "fixed" |
// "later" | "broken", says }`, `ask: { who, says, about }` (kept in view), and `same: true` when both sides do the same: only one is run.
// `says`, `code`, `press` and `name` may be { was, now }. In a command: $HOME, $TMPDIR, $WORK (an empty folder to work
// in), $CODE (this side's code) and $OLD (the code at `old`); each side has its own of each, away from the person's.
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { launchOpts } from "./env.mjs";

export const PANES = { terminal: "commands and what they print", files: "a folder, as it is on disk", page: "what the browser shows", facts: "what a file says, such as a running server's record", list: "the newest entries of a list kept in a JSON file" };
const TEXT = /\.(?:json|js|mjs|cjs|ts|tsx|jsx|css|html?|md|txt|ya?ml|toml|csv|svg|py|rb|go|rs|sh|log|sql|env\.example)$/i, SECRET = /(^|\/)\.env($|\.)|\.pem$|id_rsa|credentials/i;
const MAX_FILES = 400, MAX_TEXT = 6000, MAX_OUT = 60, LIMIT = 120_000;
const tried = (f) => { try { return f(); } catch { return null; } };
// one case is flow.json and run.json; others beside it are flow-<name>.json and run-<name>.json
export const flowFile = (dir, name = "") => join(dir, `flow${name ? `-${name}` : ""}.json`), runFile = (dir, name = "") => join(dir, `run${name ? `-${name}` : ""}.json`);
/** The cases of a session, the main one first: [""," old-server"…]. */
export const casesIn = (dir) => (tried(() => readdirSync(dir)) || []).map((f) => /^flow(?:-([a-z0-9-]+))?\.json$/.exec(f)).filter(Boolean).map((m) => m[1] || "").sort();
export const readFlow = (dir, name) => { const f = flowFile(dir, name); return existsSync(f) ? tried(() => JSON.parse(readFileSync(f, "utf8"))) || { error: `${basename(f)} is not JSON` } : null; };
export const readRun = (dir, name) => (existsSync(runFile(dir, name)) ? tried(() => JSON.parse(readFileSync(runFile(dir, name), "utf8"))) : null);
const of = (v, side) => (v && typeof v === "object" && !Array.isArray(v) ? v[side] : v);
/** The part of a flow a recording depends on: words can be changed without running it again. */
export const flowMark = (f) => createHash("sha1").update(JSON.stringify([f.was, f.now, f.old, f.window, f.links, f.bin, f.setup, (f.panes || []).map((p) => [p.id, p.kind, p.path, p.facts, p.alive, p.at, p.show, p.last, ...(p.ends || p.more ? [p.ends, p.more] : [])]), (f.steps || []).map((s) => [s.id, s.run, s.open, s.do, s.film, ...(s.picks || s.each || s.near || s.spot || s.then || s.within ? [(s.picks || []).map((q) => [q.id, q.options.map((o) => [o.id, o.open, o.do, o.film, o.at])]), s.each, s.near, s.spot, s.then, s.within] : [])])])).digest("hex").slice(0, 10);

/** Every set of answers to a step's questions, one option each: [["a", "b"], …]. */
export const setsOf = (qs) => qs.reduce((all, q) => all.flatMap((s) => q.options.map((o) => [...s, o.id])), [[]]);

/** What is wrong with a flow: ["…"]. */
export function checkFlow(f) {
  const out = []; if (f.error) return [f.error]; const ids = new Set((f.panes || []).map((p) => p.id));
  if (!f.title) out.push("a flow has a title: the case it follows"); if (!ids.size) out.push("panes: say what is watched");
  for (const p of f.panes || []) { if (!/^[a-z][a-z0-9]*$/.test(p.id || "")) out.push(`pane "${p.id}": an id is small letters and digits`); if (!(p.kind in PANES)) out.push(`${p.id}: kind "${p.kind}": one of ${Object.keys(PANES).join(", ")}`); if (["files", "facts", "list"].includes(p.kind) && !p.path) out.push(`${p.id}: path: what it reads`); if (!p.name) out.push(`${p.id}: a name a newcomer knows it by`); }
  const areas = (f.desk?.areas || []).map((r) => r.split(/\s+/)); if (areas.length) { if (new Set(areas.map((r) => r.length)).size > 1) out.push("desk.areas: each row has as many places as the next"); for (const a of new Set(areas.flat())) if (!ids.has(a)) out.push(`desk.areas: no pane "${a}"`); for (const i of ids) if (!areas.flat().includes(i)) out.push(`desk.areas: ${i} has no place`); }
  if (!(f.steps?.length > 1)) out.push("steps: two or more"); const seen = new Set();
  for (const s of f.steps || []) { if (!s.id || seen.has(s.id)) out.push(`step "${s.id}": an id of its own`); seen.add(s.id); for (const x of new Set([of(s.in, "was"), of(s.in, "now")])) if (!ids.has(x)) out.push(`${s.id}: in "${x}": no such pane`); if (s.types && !ids.has(s.types)) out.push(`${s.id}: types "${s.types}": no such pane`); if (!s.run === !s.open) out.push(`${s.id}: either run (a command) or open (an address)`); for (const side of ["was", "now"]) if (!of(s.says, side)) out.push(`${s.id}: says: what happened${typeof s.says === "object" ? `, ${side} too` : ""}`); if (!s.name) out.push(`${s.id}: a name of two to four words`);
    for (const q of s.picks || []) { if (!q.id || !q.ask || !(q.options?.length > 1)) out.push(`${s.id}: a pick has an id, what is asked, and two options or more`); else if (!q.options.some((o) => o.id === q.real)) out.push(`${s.id}, ${q.id}: real: which option the case went on with`); }
    if (s.each && setsOf(f.steps.find((x) => x.id === s.each.of)?.picks || []).length > 81) out.push(`${s.id}: each: more than 81 sets of answers to run: ask fewer questions, or give them fewer options`);
    if (s.each && !(s.each.run && f.steps.some((x) => x.id === s.each.of && x.picks))) out.push(`${s.id}: each: { of: "<a step with picks>", run: "<command>" }`); }
  return out;
}

function sh(cmd, { cwd, env }) {
  return new Promise((done) => {
    const c = spawn("bash", ["-c", cmd], { cwd, env, stdio: ["ignore", "pipe", "pipe"], detached: true }); let out = "", over = false; const t0 = Date.now();
    const t = setTimeout(() => { over = true; try { process.kill(-c.pid, "SIGKILL"); } catch {} }, LIMIT); c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d));
    // a server it leaves running keeps the pipe: what is waited for is the command
    c.on("exit", (code) => setTimeout(() => { clearTimeout(t); c.stdout.destroy(); c.stderr.destroy(); done({ out, code: over ? "stopped after two minutes" : code, ms: Date.now() - t0 }); }, 150));
  });
}
/** One path with at most one `*` in each part, or null. */
function found(path) {
  let at = ["/"]; for (const part of path.split("/").filter(Boolean)) { const re = new RegExp(`^${part.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`); at = at.flatMap((d) => (part.includes("*") ? (tried(() => readdirSync(d)) || []).filter((n) => re.test(n)).sort().map((n) => join(d, n)) : [join(d, part)])); }
  return at.find((p) => existsSync(p)) || null;
}
/** What a file says, without counting as a reading of it: a case may turn on when it was last read. */
const kept = (p, s) => { const t = readFileSync(p, "utf8"); try { utimesSync(p, s.atimeMs / 1000, s.mtimeMs / 1000); } catch {} return t; };
function tree(root, texts, clean) {
  const files = []; let more = 0;
  const go = (d, at) => { for (const n of (tried(() => readdirSync(d)) || []).sort()) { const p = join(d, n), s = tried(() => lstatSync(p)), q = at ? `${at}/${n}` : n; if (!s) continue; if (s.isDirectory()) { go(p, q); continue; } if (!s.isFile()) continue; if (files.length >= MAX_FILES) { more++; continue; }
    let t = null; if (TEXT.test(n) && !SECRET.test(q) && s.size < 4e6) { const body = clean(kept(p, s)).split("\n").map((l) => (l.length > 220 ? `${l.slice(0, 220)}…` : l)).join("\n"), short = body.length > MAX_TEXT ? `${body.slice(0, MAX_TEXT)}\n…` : body; t = createHash("sha1").update(short).digest("hex").slice(0, 8); texts[t] = short; }
    files.push([clean(q), s.size, t, Math.floor((Date.now() - s.atimeMs) / 864e5)]); } };
  if (existsSync(root)) go(root, ""); return { there: existsSync(root), files, more };
}

/** Run a flow on one side. `put(dir)` writes that side's code into dir. */
async function side(flow, name, put, browser, say, root, alt) {
  const at = { HOME: join(root, "home"), TMPDIR: join(root, "T"), WORK: join(root, "home", flow.work || "my-app"), CODE: join(root, "code"), OLD: join(root, "old"), BIN: join(root, "bin") }, texts = {}, steps = [];
  for (const d of Object.values(at)) mkdirSync(d, { recursive: true }); await put.code(at.CODE); if (put.old) await put.old(at.OLD);
  const env = { ...at, PATH: `${at.BIN}:${dirname(process.execPath)}:/usr/local/bin:/usr/bin:/bin`, LANG: "C.UTF-8", TERM: "dumb", NO_COLOR: "1", GIT_AUTHOR_NAME: "you", GIT_AUTHOR_EMAIL: "you@example.com", GIT_COMMITTER_NAME: "you", GIT_COMMITTER_EMAIL: "you@example.com" }; delete env.BIN; if (!put.old) delete env.OLD;
  const fill = (s) => s.replace(/\$(HOME|TMPDIR|WORK|CODE|OLD)\b/g, (_, k) => at[k]);
  for (const [n, c] of Object.entries(flow.bin || {})) writeFileSync(join(at.BIN, n), `#!/bin/bash\nexec ${c} "$@"\n`, { mode: 0o755 });
  // what is shown never names this machine's folders
  const clean = (s) => String(s).replaceAll(at.WORK, `~/${basename(at.WORK)}`).replaceAll(at.CODE, "$CODE").replaceAll(at.OLD, "$OLD").replaceAll(at.HOME, "~").replaceAll(at.TMPDIR, "$TMPDIR").replaceAll(root, "").replaceAll(process.execPath, "node").replace(/\u001b\[[0-9;]*m/g, "");
  const page = await browser.newPage({ viewport: flow.window || { width: 820, height: 500 }, deviceScaleFactor: 1.5 });
  // the list's own words for an entry this one ends: "D-021: Side panel"
  const word = (p, all, e, k) => { const v = e[k]; if (k !== p.ends) return clean(Array.isArray(v) ? v.map((x) => x?.label || x).join(" · ") : v ?? ""); return [v].flat().filter(Boolean).map((id) => { const x = all.find((q) => q[p.show[0]] === id); return x ? `${id}: ${x[p.show.at(-1)]}` : id; }).join(", "); };
  const look = () => Object.fromEntries(flow.panes.filter((p) => p.path).map((p) => {
    if (p.kind === "files") return [p.id, tree(fill(p.path), texts, clean)];
    const f = found(fill(p.path)), v = f && tried(() => JSON.parse(readFileSync(f, "utf8"))); if (!v) return [p.id, null];
    if (p.kind === "list") { const all = (p.at ? v[p.at] : v) || [], keep = p.last || 12; return [p.id, { total: all.length, rows: all.slice(-keep).map((e) => [...(p.show || Object.keys(e).slice(0, 3)), ...(p.ends ? [p.ends] : []), ...(p.more || [])].map((k) => word(p, all, e, k).slice(0, 400))) }]; }
    const up = p.alive && v[p.alive] ? tried(() => process.kill(v[p.alive], 0)) === true : undefined;
    return [p.id, { up, rows: Object.entries(p.facts || {}).map(([k, label]) => [label, clean(v[k] ?? "")]) }]; }));
  try {
    for (const c of flow.setup || []) { const r = await sh(c, { cwd: at.WORK, env }); if (r.code !== 0) throw new Error(`setup, ${name}: \`${c}\` ended with ${r.code}\n${clean(r.out).slice(-900)}`); }
    let start = look();
    for (const s of flow.steps) {
      const step = { id: s.id };
      if (s.each) {   // what each set of answers would have led to, on a copy: the run itself goes on with the real ones
        step.each = {}; const home = join(alt, "home"), work = join(home, basename(at.WORK)), said = (t) => clean(String(t).replaceAll(alt, root)), lists = flow.panes.filter((p) => p.kind === "list"), had = (steps.at(-1)?.panes || start), qs = flow.steps.find((x) => x.id === s.each.of).picks;
        for (const set of setsOf(qs)) {
          rmSync(alt, { recursive: true, force: true }); mkdirSync(alt, { recursive: true }); execFileSync("cp", ["-a", at.HOME, home]);
          const r = await sh(s.each.run, { cwd: work, env: { ...env, HOME: home, WORK: work, PICKS: set.map((o, n) => `${qs[n].id}=${o}`).join(" ") } }), was = { ...at }; Object.assign(at, { HOME: home, WORK: work });
          const seen = look(), v = Object.fromEntries(lists.map((p) => { const old = new Set((had[p.id]?.rows || []).map((x) => x[0])); return [p.id, (seen[p.id]?.rows || []).filter((x) => !old.has(x[0]))]; })); Object.assign(at, was);
          step.each[set.join("/")] = { out: said(r.out).split("\n").filter(Boolean).slice(0, 14), code: r.code, added: v }; if (r.code) say(`  ${set.join("/")}: ended with ${r.code}: ${said(r.out).slice(-300)}`);
        } rmSync(alt, { recursive: true, force: true });
      }
      if (s.run) { const cmd = of(s.run, name), r = await sh(cmd, { cwd: at.WORK, env }), lines = clean(r.out).split("\n"); if (lines.at(-1) === "") lines.pop(); Object.assign(step, { cmd: clean(s.shown || cmd), out: lines.slice(0, MAX_OUT), cut: Math.max(0, lines.length - MAX_OUT), code: r.code, ms: r.ms }); }
      else {
        // (a step that opens "same" goes on with the page as it was left)
        const same = of(s.open, name) === "same", url = same ? page.url() : fill(of(s.open, name)), res = same ? { status: () => 200 } : await page.goto(url, { waitUntil: "load", timeout: 20000 }).catch((e) => ({ err: e.message.split("\n")[0] })); if (!same) await page.waitForTimeout(s.wait ?? 1200); if (!res?.err && s.do) await acted(page, s.do, fill);
        const text = res?.err ? "" : await page.evaluate(() => document.body?.innerText || ""), jpg = async (q = 72) => `data:image/jpeg;base64,${(await page.screenshot({ type: "jpeg", quality: q })).toString("base64")}`;
        Object.assign(step, { url: clean(url), status: res?.err ? 0 : res.status(), err: res?.err ? clean(res.err) : undefined, title: await page.title().catch(() => ""), text: clean(text).slice(0, 700) });
        if (!res?.err) step.shot = await jpg();
        const film = s.film?.for ? s.film : of(s.film, name); if (!res?.err && film) { step.film = await filmed(page, film, root, fill); step.shot = await jpg(); }
        const box = async (q) => { const b = await page.locator(q).first().boundingBox().catch(() => null), w = page.viewportSize(); return b && [b.x / w.width, b.y / w.height, b.width / w.width, b.height / w.height].map((n) => +n.toFixed(4)); };
        if (s.near) step.near = Array.isArray(s.near) ? s.near : await box(s.near); if (s.spot) { step.spot = await box(s.spot); if (!step.spot) throw new Error(`${s.id}: spot: nothing at ${s.spot}`); }
        if (s.then) await acted(page, s.then, fill); // done, and not shown: what the reader does on the page instead
        // the words of a page held inside this one, when it says something is wrong
        if (s.within) step.within = clean((await Promise.all(page.frames().slice(1).map((f) => f.evaluate(() => document.body?.innerText || "").catch(() => "")))).join(" ").trim()).slice(0, 300);
      }
      if (s.picks?.some((q) => q.options.some((o) => o.open))) {
        step.picks = {}; const other = await browser.newContext({ viewport: flow.window || { width: 820, height: 500 }, deviceScaleFactor: 1.5 });
        for (const q of s.picks) for (const o of q.options) { if (!o.open) continue; const p2 = await other.newPage(); await p2.goto(fill(o.open), { waitUntil: "load" }); await p2.waitForTimeout(800); await acted(p2, o.do || [], fill); const clip = q.crop ? await p2.locator(q.crop).first().boundingBox() : undefined, still = async () => `data:image/jpeg;base64,${(await p2.screenshot({ type: "jpeg", quality: 66, clip })).toString("base64")}`; let film; if (o.film) { film = await filmed(p2, { ...o.film, clip, again: true }, root, fill); if (o.at) { await p2.goto(fill(o.open), { waitUntil: "load" }); await p2.waitForTimeout(800); await acted(p2, [...(o.do || []), { wait: o.at }], fill); } } step.picks[`${q.id}/${o.id}`] = { shot: await still(), film }; await p2.close(); }
        await other.close();
      }
      step.panes = look(); steps.push(step); say(`  ${name === "was" ? "before" : "after"}  ${s.id.padEnd(12)} ${s.run ? `exit ${step.code}, ${step.ms} ms` : step.err || `HTTP ${step.status}`}`);
    }
    return { start, steps, texts };
  } finally { for (const c of flow.end || []) await sh(c, { cwd: at.WORK, env }); await page.close(); for (const n of readdirSync(root)) rmSync(join(root, n), { recursive: true, force: true }); }
}
/** What a person does on a page: [{ click: "selector" } | { key: "a" } | { type: "words", in: "selector" } | { go: "address" } | { wait: seconds }]. */
async function acted(page, list, fill) {
  for (const a of list) {
    if (a.click) await page.click(a.click, { timeout: 8000 }); else if (a.key) await page.keyboard.press(a.key); else if (a.type !== undefined) await page.locator(a.in).pressSequentially(a.type, { delay: a.delay ?? 28 }); else if (a.go) await page.goto(fill(a.go), { waitUntil: "load" }); else if (a.wait) await page.waitForTimeout(a.wait * 1000);
  }
}
/** Some seconds of a page as they really went: { press: "selector or key", for: seconds }, one moving picture. */
async function filmed(page, f, root, fill) {
  const dir = join(root, "film"), fps = 5; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); if (f.press) { if (/^[A-Z]\w*$/.test(f.press)) await page.keyboard.press(f.press); else await page.click(f.press, { timeout: 5000 }); } if (f.after) await page.waitForTimeout(f.after * 1000);
  const n = Math.min(75, (f.for || 5) * fps), t0 = Date.now(), doing = f.do ? acted(page, f.do, fill) : null; doing?.catch(() => {}); for (let i = 0; i < n; i++) { await page.screenshot({ clip: f.clip, path: join(dir, `${String(i).padStart(3, "0")}.png`) }); const left = t0 + (i + 1) * (1000 / fps) - Date.now(); if (left > 0) await page.waitForTimeout(left); }
  await doing; const real = Math.max(1, n / ((Date.now() - t0) / 1000)), out = join(dir, "film.webp");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", real.toFixed(2), "-i", join(dir, "%03d.png"), "-vf", "scale=820:-1", "-c:v", "libwebp_anim", "-quality", "62", "-compression_level", "6", "-loop", f.again ? "0" : "1", out]);
  return `data:image/webp;base64,${readFileSync(out).toString("base64")}`;
}

/** Run a case on both sides of a change (or on the code as it is) and keep what happened. A flow can name its own sides
 *  (`was`, `now`: commits), and an `old` commit, whose code is $OLD on both. */
export async function record(dir, repo, change, { say = () => {}, name: which = "" } = {}) {
  const flow = readFlow(dir, which), wrong = checkFlow(flow || { error: "no flow.json here: say what to run and what to watch" }); if (wrong.length) throw new Error(wrong.join("\n"));
  const git = (...a) => execFileSync("git", ["-C", repo, ...a], { maxBuffer: 1 << 30 }), links = (to) => { for (const l of flow.links || []) if (existsSync(join(repo, l)) && !existsSync(join(to, l))) symlinkSync(join(repo, l), join(to, l)); };
  const from = (rev) => async (to) => { execFileSync("tar", ["x", "-C", to], { input: git("archive", rev), maxBuffer: 1 << 30 }); links(to); };
  const here = async (to) => { const list = git("ls-files", "-co", "--exclude-standard", "-z").toString().split("\0").filter((f) => f && existsSync(join(repo, f)) && statSync(join(repo, f)).isFile()); execFileSync("tar", ["x", "-C", to], { input: execFileSync("tar", ["c", "-C", repo, "--null", "-T", "-"], { input: list.join("\0"), maxBuffer: 1 << 30 }), maxBuffer: 1 << 30 }); links(to); };
  const { chromium } = await import("playwright-core"); // only a recording needs a browser, and it is slow to load
  const browser = await chromium.launch(launchOpts()), out = { mark: flowMark(flow), when: new Date().toISOString(), texts: {}, was: null, now: null };
  const was = flow.same ? null : flow.was || change?.base, head = flow.now || change?.head, old = flow.old && from(flow.old), root = realpathSync(mkdtempSync(join(tmpdir(), "rp-run-"))), alt = `${root}-each`; // the same place for both, so a name made from a path is the same too
  try {
    for (const [name, code] of [...(was ? [["was", from(was)]] : []), ["now", head ? from(head) : here]]) { const { texts, ...r } = await side(flow, name, { code, old }, browser, say, root, alt); Object.assign(out.texts, texts); out[name] = r; }
  } finally { await browser.close(); for (const d of [root, alt]) rmSync(d, { recursive: true, force: true }); }
  writeFileSync(runFile(dir, which), `${JSON.stringify(out)}\n`); return out;
}
