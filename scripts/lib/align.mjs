// An alignment session's record and its page (issue #57): `align.md` is what the coding agent writes while a person
// talks a part of the code through with a voice partner (a model that hears them and sees their screen), and the
// page is that file shown large and plain, with the code it points at pulled from the repo.
//
//   # How a review reaches a session            the topic
//   - commit: 26631ac                           written by `align new`
//   - started: 2026-12-17
//
//   ## Where Send goes first                    one section per thing shown, asked or disagreed on
//   - ask: Where does a review go when you press Send?     a question for the person, asked before the answer is shown
//   - said: It starts a headless run every time.           what they said, in their words
//   - code: A waiting session gets it first.               what the code does
//   - at: scripts/review.mjs:120-128                        the lines that show it (any number of these); `align pin`
//                                                           adds {pin …}, which finds them again when they move
//   - flow: Send -> review server -> *inbox* -> session     a row of boxes; *…* marks where the gap is
//   - show: retry.svg                                       a drawing in the session's folder (any number): .svg, an
//                                                           image, or .html (shown in a frame; a height may follow)
//   - want: Stop after three tries.                         a change the person asked for, in their words
//   - build: building                                       planned | building | built: where that change is
//   - status: got-it                            open | matched | got-it | plan-changes | code-wrong
//   - settled: The headless run is the fallback.            how the two of them settled it
//   Any other line is a note, shown as a paragraph.
//
//   ## Summary                                  written when nothing is open
//
// The code is never typed into the file: an `at:` names lines, and the page reads them from the repo, so an excerpt
// cannot differ from its source. A section with `said:` is a gap; one with `ask:` and no `said:` waits for an answer;
// one with `want:` is a change being built; any other is a picture of how something works. A drawing is not read from
// the repo as an excerpt is, so the page says what it stands on: the section's `at:` lines, or nothing ("a sketch").
// A file in the folder's `sketches/` that no `show:` names is shown last, as a sketch: anyone can put one there.
//
// A session can be one free page instead: `page.html` in the folder, written by the agent as any HTML it likes
// (drawings, tables, scripts), with two things kept exact. Code is still shown by naming it, never by typing it:
// `<rp-code at="src/upload.js:41-44" mark="42"></rp-code>` is replaced by those lines read from the repo. And where
// things stand is still marked, on any element: data-status (a gap's status, or "waiting" for a question not yet
// answered), data-build, and id="summary". When page.html is there it is the page, and align.md is not read.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, appendFileSync, rmSync } from "node:fs";
import { join, resolve, sep, normalize, isAbsolute, extname } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { masked, pinOf, renumbered, hides, codeOf, matchPins, locate } from "./align-pins.mjs";
import { realPath } from "./env.mjs";
import { answered, changesFile, coverage, decisionsFile, filesIn, markOf, readChanges, readDecisions, sourceOf, textAt } from "./align-change.mjs";
import { cleanMark } from "./align-review.mjs";

export const STATUSES = { open: "Open", matched: "Matched", "got-it": "Got it", "plan-changes": "The plan changes", "code-wrong": "The code is wrong" };
/** The statuses that say the person and the code differed, and how that ended: each needs a `settled:`. */
export const SETTLED = ["got-it", "plan-changes", "code-wrong"];
/** The most lines one `at:` shows: the page is read by a person, and by a model through a picture of the screen. */
export const MAX_LINES = 40;
/** The most lines of a file named whole (an at: with no line numbers): shown in a box that scrolls. */
export const MAX_WHOLE = 1500;
/** Where a change the person asked for is. */
export const BUILDS = { planned: "Planned", building: "Being built", built: "Built" };
/** What a `show:` can be, and how each is served. An .html is shown in a frame with no access to the page. */
export const SHOWN = { ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".html": "text/html; charset=utf-8", ".mp4": "video/mp4", ".webm": "video/webm" };
export const MAX_SHOWN = 2 * 1024 * 1024, MAX_VIDEO = 300 * 1024 * 1024;
const KEYS = ["ask", "said", "code", "at", "flow", "show", "want", "build", "status", "settled"];
const PINNED = /\s*\{pin ([^\s{}]*)\}$/;
const FIELD = new RegExp(`^- (${KEYS.join("|")}):\\s*(.*)$`);

/** align.md as { topic, meta: { commit, started }, sections: [{ title, line, ask, said, code, at: [], flow, status, settled, notes: [] }] }. */
export function parseAlign(md) {
  const model = { topic: "", meta: {}, sections: [] };
  const lines = String(md).replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, "")).split("\n");
  let sec = null, last = null, para = null;
  lines.forEach((raw, i) => {
    const line = raw.replace(/\s+$/, "");
    if (/^# /.test(line) && !model.topic && !sec) { model.topic = line.slice(2).trim(); return; }
    if (/^## /.test(line)) { sec = { title: line.slice(3).trim(), line: i + 1, at: [], show: [], notes: [] }; model.sections.push(sec); last = para = null; return; }
    if (!line.trim()) { last = para = null; return; }
    if (!sec) { const m = /^- (commit|started):\s*(.*)$/.exec(line); if (m) model.meta[m[1]] = m[2].trim(); return; }
    const f = FIELD.exec(line);
    if (f) {
      const [, key, value] = f; para = null;
      if (key === "at") { sec.at.push({ ref: value.replace(PINNED, "").trim(), pin: PINNED.exec(value)?.[1], line: i + 1 }); last = null; }
      else if (key === "show") { sec.show.push({ ref: value.trim(), line: i + 1 }); last = null; }
      else { sec[key] = sec[key] ? `${sec[key]} ${value.trim()}` : value.trim(); last = key; }
      return;
    }
    // a line indented under a field goes on with it; anything else is a note
    if (last && /^\s{2,}\S/.test(raw)) { sec[last] = `${sec[last]} ${line.trim()}`; return; }
    last = null;
    if (para === null) { sec.notes.push(line.trim()); para = sec.notes.length - 1; } else sec.notes[para] += ` ${line.trim()}`;
  });
  for (const s of model.sections) s.kind = /^summary$/i.test(s.title) ? "summary" : s.said ? "gap" : s.ask ? "ask" : s.want || s.build ? "change" : "picture";
  return model;
}

/**
 * One `at:` read from the repo: { ref, path, from, to, lines } or { ref, error }. With what it was pinned to
 * (align-pins.mjs), `pin` says whether that code is still there, and `from`-`to` and the lines are where it is now;
 * `moved` is how far that is from the numbers in `ref`. Lines that changed, or cannot be told apart, are not
 * followed: what is at the numbers in `ref` is given, with `pin.state` saying so. `pin` is matchPins' answer for it.
 */
export function readRef(repo, ref, pin) {
  const m = /^(.+?)(?::(\d+)(?:-(\d+))?)?$/.exec(String(ref).trim());
  if (!m || !m[1]) return { ref, error: "an at: is <path>, <path>:<line> or <path>:<from>-<to>" };
  const [, path, a, b] = m, whole = a === undefined;
  let from = Number(a || 1), to = Number(b || a || 1);
  const text = textOf(repo, path); if (text.error) return { ref, ...text };
  const written = from;
  if (from < 1 || to < from) return { ref, error: "lines count from 1, and the range runs forward" };
  if (!whole && to - from + 1 > MAX_LINES) return { ref, error: `${to - from + 1} lines: at most ${MAX_LINES} in one at: (show the lines that matter, or use two)` };
  if (text.includes("\u0000")) return { ref, error: `${path} is not a text file` };
  const all = text.split("\n"); if (all.at(-1) === "") all.pop();
  const was = locate(path, text, { from, to, whole }, pin);
  if (was.state === "moved") ({ from, to } = was);
  if (whole) { to = Math.max(all.length, 1); if (to > MAX_WHOLE) return { ref, pin: was, error: `${path} has ${to} lines: a whole file is at most ${MAX_WHOLE} (name the lines that matter)` }; }
  if (to > all.length) return { ref, pin: was, path, error: `${path} has ${all.length} lines` };
  const raw = all.slice(from - 1, to), shown = masked(raw.join("\n"));
  return { ref, path, from, to, whole, pin: was, moved: from - written, lines: shown.split("\n"), covered: shown !== raw.join("\n"), ...(hides(path, text, { from, to, whole }) ? { hides: true, code: "" } : { hides: false, code: codeOf(raw) }) };
}
/** The text a place's path names: a file of this checkout, or `@<rev>:<path>`, one at a commit (align-change.mjs). Or { error }. */
function textOf(repo, path) {
  const at = sourceOf(path), base = resolve(repo), file = join(base, normalize(at.path));
  if (isAbsolute(at.path) || !file.startsWith(base + sep)) return { error: "a path inside the repo, written from its top folder" };
  if (at.rev) return textAt(repo, path) ?? { error: `no file ${at.path} at ${at.rev}${/^pr\//.test(at.rev) ? " (`align change --pr` fetches a pull request)" : ""}` };
  return existsSync(file) && statSync(file).isFile() ? readFileSync(file, "utf8") : { error: `no file ${path} in the repo` };
}
/** The places one statement names, each read with the pin that is for it: `seen` is what is written as its pins. */
function readRefs(repo, refs, seen) {
  const parts = refs.map((x) => { const m = /^(.+?)(?::(\d+)(?:-(\d+))?)?$/.exec(x.trim()); return m ? { path: m[1], from: Number(m[2] || 1), to: Number(m[3] || m[2] || 1), whole: m[2] === undefined } : {}; });
  const pins = matchPins(parts, seen);
  return refs.map((x, i) => ({ ...readRef(repo, x, pins[i]), was: pins[i] }));
}

/** One `show:` found in the session's folder: { ref, file, path, type, height, v } or { ref, error }. */
export function readShown(dir, ref) {
  const m = /^(\S+)(?:\s+(\d+))?$/.exec(ref);
  if (!m) return { ref, error: "a show: is <file in the session's folder>, and for an .html a height in pixels may follow" };
  const file = m[1], base = resolve(dir), path = join(base, normalize(file)), type = SHOWN[extname(file).toLowerCase()];
  if (isAbsolute(file) || !path.startsWith(base + sep)) return { ref, error: "a file inside the session's folder" };
  if (!type) return { ref, error: `a show: is one of ${Object.keys(SHOWN).join(", ")}` };
  if (!existsSync(path) || !statSync(path).isFile()) return { ref, error: `no file ${file} in the session's folder` };
  const st = statSync(path);
  if (st.size > (type.startsWith("video/") ? MAX_VIDEO : MAX_SHOWN)) return { ref, error: `${file} is over ${type.startsWith("video/") ? "300" : "2"} MB` };
  return { ref, file: file.split(sep).join("/"), path, type, size: st.size, height: Math.min(Number(m[2]) || 420, 1200), v: Math.round(st.mtimeMs).toString(36) };
}

/** The steps of a `flow:`: [{ text, mark }], split on -> or →; *…* marks the step the gap is at. */
export function flowSteps(flow) {
  return String(flow || "").split(/\s*(?:->|→)\s*/).map((t) => t.trim()).filter(Boolean)
    .map((t) => { const m = /^\*(.+)\*$/.exec(t); return { text: m ? m[1] : t, mark: !!m }; });
}

/** A place as an `at:` names it: path:4, path:4-9, or the path alone for a whole file. */
const placeOf = (r) => r.whole ? r.path : `${r.path}:${r.from}${r.to > r.from ? `-${r.to}` : ""}`;
/** Whether what a name was pinned to is lost: changed, not to be told apart, or pinned by a pin that is not for it. */
const lost = (r) => ["changed", "ambiguous", "unmatched"].includes(r.pin?.state);
const HIDES = "these lines hold a password or a key, and no hash of one is kept: name lines without it";
/** What is wrong with a name whose code is lost, and what to do. */
function lostSays(r) {
  const path = r.path || String(r.ref).replace(/:[\d-]+$/, "");
  return `${r.pin.state === "changed" ? "these lines changed since it was pinned to them" : r.pin.state === "unmatched" ? r.pin.why
    : `cannot tell where these lines are now (${path}:${r.pin.at.join(` and ${path}:`)}: ${r.pin.why})`}: read the code, correct what the record says and its line numbers, then \`align pin\` shows how to accept each`;
}

/**
 * Pin what a session's record says of the code to the lines it names: the data-at statements and <rp-code>s of a free
 * page, the at: lines of align.md. The agent runs this after reading those lines and finding what is said of them
 * true. A name never pinned is pinned to its lines as they are; one whose lines moved gets its new numbers and keeps
 * the rest of its pin; one whose lines are lost is left as it is. `accept` ([{ ref, code }]) is the way to pin those,
 * each by its name and by the code of what is there now, which this gives: it was read again, as it is.
 * Returns { pinned, moved: ["a is now b"], held: [{ r, owner }], accepted: [{ r, owner }], bad: ["why"] }. With a
 * wrong `accept` nothing is written.
 */
export function pinSession(dir, repo, { accept = [] } = {}) {
  const free = existsSync(join(dir, "page.html")), file = join(dir, free ? "page.html" : "align.md"), src = readFileSync(file, "utf8");
  const out = { pinned: 0, moved: [], held: [], accepted: [], bad: [] }, asked = (r) => accept.find((a) => a.ref === r.ref);
  const pin = (r) => pinOf(r.path, textOf(repo, r.path), r), used = new Set();
  // the names in one statement, which its pins are for together: { refs, seen } as they are to be written
  const pinAll = (refs, seen, owner) => {
    const read = readRefs(repo, refs, seen);
    const to = read.map((r) => {
      const keep = { ref: r.ref, pin: typeof r.was === "string" ? r.was : null }, a = asked(r), open = lost(r) || r.pin?.note;
      if (a && open) {
        used.add(a);
        if (r.error || r.hides) { out.bad.push(`${r.ref}: ${r.error || HIDES}`); return keep; }
        if (a.code !== r.code) { out.bad.push(`--accept ${a.ref}=${a.code}: what is there now is ${r.code}, not what was accepted: look at it again (\`align pin\` shows it)`); return keep; }
        out.accepted.push({ r, owner });
        return { ref: placeOf(r), pin: pin(r), moved: r.moved };
      }
      if (open) out.held.push({ r, owner });
      if (lost(r)) return { ...keep, lost: true };
      if (r.error || (r.pin.state === "none" && r.hides)) { out.bad.push(`${r.ref}: ${r.error || HIDES}`); return keep; }
      if (r.pin.state === "none") { out.pinned++; return { ref: r.ref, pin: pin(r) }; }
      if (!r.moved) return keep;
      out.moved.push(`${r.ref} is now ${placeOf(r)}`);
      return { ref: placeOf(r), pin: renumbered(r.was, r.path, r), moved: r.moved };
    });
    // a pin for no place named now stays for as long as something in the statement has still to be accepted
    const mine = new Set(read.map((r) => r.was)), stray = to.some((x) => x.lost) ? String(seen ?? "").split(/\s+/).filter((x) => x && !mine.has(x)) : [];
    const pins = [...to.map((x) => x.pin).filter(Boolean), ...stray];
    return { refs: to.map((x) => x.ref), seen: pins.length ? [...new Set(pins)].join(" ") : seen, moved: to[0]?.moved || 0 };
  };
  let made;
  if (free) made = src.replace(/<!--[\s\S]*?-->|<rp-code\b[^>]*>|<[a-zA-Z][\w-]*\b[^>]*\bdata-at\s*=[^>]*>/g, (tag, i) => {
    if (tag.startsWith("<!--")) return tag;
    const code = /^<rp-code\b/.test(tag), name = code ? "at" : "data-at", seen = attr(tag, "data-seen"), refs = code ? [attr(tag, name) || ""] : namesIn(attr(tag, name));
    if (!refs.length) { out.bad.push("a data-at with no lines"); return tag; }
    const words = src.slice(i + tag.length, i + tag.length + 400).split(/<\//)[0].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    const to = pinAll(refs, seen, code ? "code shown on the page" : `"${words.slice(0, 80)}${words.length > 80 ? "…" : ""}"`);
    let next = tag;
    if (to.refs.join(" ") !== refs.join(" ")) next = setAttr(next, name, to.refs.join(" "));
    if (to.seen !== null && to.seen !== seen) next = setAttr(next, "data-seen", to.seen);
    if (code && to.moved && attr(tag, "mark")) next = setAttr(next, "mark", attr(tag, "mark").replace(/\d+/g, (n) => Number(n) + to.moved));
    return next;
  });
  else {
    const lines = src.split("\n");
    for (const s of parseAlign(src).sections) for (const a of s.at) {
      const to = pinAll([a.ref], a.pin, `"${s.title}"`);
      if (to.refs[0] !== a.ref || (to.seen ?? undefined) !== a.pin) lines[a.line - 1] = lines[a.line - 1].replace(/^- at:.*?(\r?)$/, (_, end) => `- at: ${to.refs[0]} {pin ${to.seen}}${end}`);
    }
    made = lines.join("\n");
  }
  for (const a of accept) if (!used.has(a)) out.bad.push(`--accept ${a.ref}: nothing named so has a change to accept`);
  if (accept.length && out.bad.length) return { ...out, pinned: 0, moved: [], accepted: [], refused: true };
  if (made !== src) writeFileSync(file, made);
  return out;
}

const attr = (tag, name) => { const m = new RegExp(`(?<![\\w-])${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag); return m ? (m[1] ?? m[2]) : null; };
/** The tag with that attribute set, in the quotes it has, or added at its end. */
function setAttr(tag, name, value) {
  const re = new RegExp(`(?<![\\w-])(${name}\\s*=\\s*)(?:"[^"]*"|'[^']*')`);
  return re.test(tag) ? tag.replace(re, (_, eq) => `${eq}"${value}"`) : tag.replace(/\s*\/?>$/, (end) => ` ${name}="${value}"${end}`);
}
/** The places in a data-at, or the pins in a data-seen, in order. */
const namesIn = (v) => String(v || "").split(/[\s,]+/).filter(Boolean);
/** How a statement stands, from the places it names: bad, stale, unpinned or true (its lines may have moved). */
const claimState = (read) => read.some((r) => r.error && !lost(r)) ? "bad" : read.some(lost) ? "stale" : !read.length || read.some((r) => r.pin.state === "none") ? "unpinned" : "true";

/** The files a session's change is written in: looked at as the page's own are. */
const changeFiles = (dir) => [changesFile(dir), decisionsFile(dir)];
/**
 * The change a session is about, read: { changes: [{ …, files, cover }], record, calls, at: "what the diffs are now",
 * error }, or null when it is about none. Each call has the code its places name, and what the person said of it.
 */
export function loadChange(dir, repo) {
  const changes = readChanges(dir), record = readDecisions(dir); if (!changes.length && !record) return null;
  const out = { changes: [], record, calls: [], error: "" };
  try { out.changes = changes.map((c) => { const files = filesIn(repo, c); return { ...c, files, cover: coverage(repo, c, files, record) }; }); }
  catch (e) { out.error = String(e.stderr || e.message).trim().split("\n")[0]; }
  const calls = (record?.calls || []).map((c) => { const refs = c.places.map((p) => readRef(repo, p.ref)); return { ...c, refs, mark: markOf(c, refs.map((r) => r.code || r.ref)) }; });
  out.calls = answered(calls, readInbox(dir).replies);
  out.at = createHash("sha1").update(JSON.stringify(out.changes.map((c) => c.files.map((f) => f.hash)))).digest("hex");
  return out;
}
/** The rows of a diff that show a place: the change's lines and what they replaced; null when no change has them all. */
function diffIn(change, r) {
  if (r.error || !change) return null;
  const at = sourceOf(r.path), base = at.rev?.endsWith("/base");
  for (const c of change.changes) if (c.head ? at.rev === c.id || at.rev === `${c.id}/base` : at.rev === null) {
    const f = c.files.find((x) => x.path === at.path || (base && x.from === at.path)); if (!f) continue;
    const rows = f.hunks.flatMap((h) => h.lines), num = (l) => (base ? l.o : l.n), hit = rows.map((l) => num(l) !== null && num(l) >= r.from && num(l) <= r.to), n = hit.filter(Boolean).length;
    if (n !== r.to - r.from + 1) return { added: new Set(rows.filter((l) => l.t === (base ? "-" : "+")).map(num)), old: base };
    // the lines of the other side that stand between them, or right before them, are the change itself
    let i = hit.indexOf(true); const j = hit.lastIndexOf(true); while (i > 0 && num(rows[i - 1]) === null) i--;
    return { rows: rows.slice(i, j + 1) };
  }
  return null;
}
/** The code of places, as the page shows it when a part, a decision or an unexplained line is clicked. */
export function codeHtml(dir, repo, refs) {
  const change = loadChange(dir, repo);
  return refs.slice(0, 8).map((x) => { const r = readRef(repo, x); return excerpt(r, new Set(), diffIn(change, r)); }).join("\n");
}

/** A free page's model: { free: its HTML with each <rp-code> filled in, topic, refs, marks: { status: [], build: [], summary }, files }. */
export function loadFree(dir, repo) {
  const file = join(dir, "page.html"), src = readFileSync(file, "utf8"), refs = [];
  const body = src.replace(/<!--[\s\S]*?-->/g, ""), change = loadChange(dir, repo);
  const free = body.replace(/<rp-code\b([^>]*?)\/?>(?:\s*<\/rp-code>)?/g, (_, tag) => {
    const [r] = readRefs(repo, [attr(tag, "at") || ""], attr(tag, "data-seen")); refs.push({ ...r, excerpt: true });
    return excerpt(r, new Set(String(attr(tag, "mark") || "").split(/[\s,]+/).filter(Boolean).map(Number)), diffIn(change, r));
  });
  // a claim: any element with data-at="<lines it stands on>"; data-seen is what those lines were when last checked
  const claims = [];
  const marked = free.replace(/<(?!rp-code\b)[a-zA-Z][\w-]*\b[^>]*\bdata-at\s*=[^>]*>/g, (tag) => {
    const at = attr(tag, "data-at") || "", seen = attr(tag, "data-seen"), read = readRefs(repo, namesIn(at), seen);
    const state = claimState(read), wrong = read.find((r) => r.error), now = read.filter((r) => !r.error).map(placeOf).join(" ");
    const c = { at, read, state, seen, error: state === "bad" ? `${wrong.ref}: ${wrong.error}` : "" };
    claims.push(c); refs.push(...read.filter((r) => !r.error));
    // (the title names where the code is now; the numbers in the page's file are the agent's to write, with pin)
    return tag.replace(/\/?>$/, (end) => ` data-claim="${c.state}" title="${esc(c.state === "stale" ? (read.find(lost).pin.why ? `Not known to be what this was checked against: ${read.find(lost).pin.why}` : `These lines changed since this was checked: ${at}`) : c.state === "true" ? `Checked against ${now}` : c.state === "unpinned" ? `Not yet checked against ${at}` : c.error)}"${end}`);
  });
  const all = (name) => [...body.matchAll(new RegExp(`<[a-zA-Z][^>]*\\bdata-${name}\\s*=\\s*["']([^"']*)["']`, "g"))].map((m) => m[1]);
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(body);
  const shown = [...body.matchAll(/\b(?:src|href)\s*=\s*["']files\/([^"'?#]+)/g)].map((m) => readShown(dir, decodeURIComponent(m[1])));
  const drawn = [...body.matchAll(/\bdata-decision\s*=\s*["']([^"']*)["']/g)].flatMap((m) => namesIn(m[1].toUpperCase()));
  // (what the agent decided is shown whether or not the page has a place for it)
  const tag = /<rp-decisions\b[^>]*?\/?>(?:\s*<\/rp-decisions>)?/, put = () => (change ? changeHtml(change) : "");
  const views = [...body.matchAll(/\bdata-view\s*=\s*["']([^"']*)["']/g)].map((m) => m[1]);
  return { views, free: tag.test(marked) ? marked.replace(tag, put) : `${marked}\n${put()}`, claims, change, drawn, scripts: /<script\b/i.test(body), topic: h1 ? h1[1].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim() : "", meta: {}, sections: [], sketches: [], refs, shown,
    marks: { status: all("status"), build: all("build"), summary: /\bid\s*=\s*["']summary["']/.test(body) },
    files: [file, ...changeFiles(dir), ...new Set([...refs.filter((r) => r.path).map((r) => join(resolve(repo), r.path)), ...shown.filter((x) => x.path).map((x) => x.path)])] };
}

/** The model of a session folder, each `at:` read: parseAlign's, with `refs` on each section and `files` (what to watch). */
export function loadAlign(dir, repo) {
  if (existsSync(join(dir, "page.html"))) return loadFree(dir, repo);
  const file = join(dir, "align.md");
  const model = parseAlign(readFileSync(file, "utf8"));
  model.change = loadChange(dir, repo);
  for (const s of model.sections) {
    s.refs = s.at.map((a) => ({ ...readRefs(repo, [a.ref], a.pin)[0], line: a.line }));
    s.shown = s.show.map((a) => ({ ...readShown(dir, a.ref), line: a.line }));
  }
  // what was put in sketches/ and is in no section yet: shown last, as it is
  const named = new Set(model.sections.flatMap((s) => s.shown.filter((x) => x.file).map((x) => x.file)));
  const loose = join(dir, "sketches");
  model.sketches = !existsSync(loose) ? [] : readdirSync(loose).sort().filter((f) => SHOWN[extname(f).toLowerCase()] && !named.has(`sketches/${f}`))
    .map((f) => readShown(dir, `sketches/${f}`)).filter((x) => !x.error);
  model.files = [file, loose, ...changeFiles(dir), ...new Set([...model.sections.flatMap((s) => [...s.refs.filter((r) => r.path).map((r) => join(resolve(repo), r.path)), ...s.shown.filter((x) => x.path).map((x) => x.path)]), ...model.sketches.map((x) => x.path)])];
  return model;
}

/** How many sections are in each state: { open, waiting, settled, matched, pictures, planned, building, built }. */
export function tally(model) {
  const t = { open: 0, waiting: 0, settled: 0, matched: 0, pictures: 0, planned: 0, building: 0, built: 0 };
  if (model.free !== undefined) {
    for (const s of model.marks.status) { if (s === "open" || s === "waiting" || s === "matched") t[s]++; else if (SETTLED.includes(s)) t.settled++; }
    for (const b of model.marks.build) if (b in BUILDS) t[b]++;
    return t;
  }
  for (const s of model.sections) {
    if (s.kind === "ask") t.waiting++;
    else if (s.kind === "picture") t.pictures++;
    else if (s.kind === "change") { if (s.build in BUILDS) t[s.build]++; }
    else if (s.kind === "gap") { if (s.status === "matched") t.matched++; else if (SETTLED.includes(s.status)) t.settled++; else t.open++; }
  }
  return t;
}

/** What is wrong with what a change stands on: decisions.md, and what of the change comes under nothing in it. */
export function checkChange({ change, drawn = [], views = [], free, scripts }, { done, out, bad }) {
  const note = (where, msg, hard = done) => out.push({ level: hard ? "✗" : "△", where, msg });
  if (change.error) bad("change.json", change.error);
  const seen = new Set();
  for (const c of change.calls) {
    const where = `decisions.md, ${c.id}`;
    if (seen.has(c.id)) bad(where, "two decisions with this number: an answer to one would be taken for the other"); seen.add(c.id);
    if (!c.chose || !c.insteadOf || !c.why) bad(where, "a decision says what was chosen, instead of what, and why");
    if (!c.places.length) bad(where, "no place: name the lines it is in");
    for (const r of c.refs) if (r.error) bad(`${where}, ${r.ref}`, r.error);
    if (c.unknown.length) note(where, `no such tag: ${c.unknown.join(", ")} (visible, hard-to-undo, deviation, close)`, false);
    if (c.stops && free !== undefined && !drawn.includes(c.id)) note(where, `not marked on a drawing: data-decision="${c.id}" on the part it is about`, false);
    if (c.state === "adjust") note(where, `to change, as the person asked: ${JSON.stringify(c.words)}`);
    else if (c.stops && !["keep"].includes(c.state)) note(where, c.state === "again" ? "changed since they answered: they are asked again" : "they have not answered", done);
  }
  for (const id of new Set(drawn)) if (!seen.has(id)) bad(`page.html, data-decision="${id}"`, "decisions.md has no such decision");
  for (const v of new Set(views)) if (!change.calls.some((c) => c.stops && (v === c.id || v === `${c.id}-not`))) bad(`page.html, data-view="${v}"`, "no decision that waits for them has this number, so the picture is not shown (A1 for what was done, A1-not for what was not)");
  for (const c of change.changes) {
    const name = c.number ? `pull request ${c.number}` : "the change", g = c.cover.gaps;
    if (g.length) note(name, `${plural(c.cover.none, "changed line")} in ${plural(g.length, "place")} under nothing in decisions.md: ${g.slice(0, 12).map((x) => x.ref).join(", ")}${g.length > 12 ? `, and ${g.length - 12} more` : ""}`);
    for (const w of c.cover.wide) note(name, `${w.path} (${w.n} new lines) is under ${JSON.stringify(w.says)} as a whole: a decision in it is easy to miss, so name the lines`, false);
  }
  if (scripts && change.changes.some((c) => c.number)) note("page.html", 'a <script> does not run on a page about a pull request, since it was written after reading someone else\'s code: put it in an .html file in this folder and show that with <iframe src="files/<name>.html">', false);
}

/**
 * What is wrong with a session's record: [{ level: "✗" | "△", where, msg }]. `done` adds what must hold before the
 * session is finished: nothing open, no question waiting, and a Summary.
 */
export function checkAlign(model, { done = false } = {}) {
  const out = [], bad = (where, msg) => out.push({ level: "✗", where, msg });
  // code shown on the page: lost, or moved, or with no pin to tell by. A record with no pin can be worked on; it is
  // not finished, since the next edit above those lines would leave it showing other code and nothing would say so.
  const notes = (r, where) => {
    if (r.moved) out.push({ level: "△", where, msg: `the same lines are now at ${placeOf(r)}: \`align pin\` writes the new numbers (correct any typed in the page's own words)` });
    if (r.pin?.note) out.push({ level: "△", where, msg: `${r.pin.note}: see that what is said of it still holds, then \`align pin\` shows how to accept it` });
  };
  const checkCode = (refs, where, file) => {
    for (const r of refs) {
      if (lost(r)) bad(where(r), lostSays(r));
      else if (r.error) bad(where(r), r.error);
      else notes(r, where(r));
      if (done && !r.error && r.pin.state === "none" && r.hides) bad(where(r), HIDES);
    }
    const loose = refs.filter((r) => !r.error && r.pin.state === "none" && !r.hides);
    if (done && loose.length) bad(file, `${loose.map((r) => r.ref).join(", ")}: not pinned, so nothing would tell when ${loose.length === 1 ? "that code moves or changes" : "those move or change"}: see that each is the code meant, then \`align pin\``);
  };
  if (model.change) checkChange(model, { done, out, bad });
  if (model.free !== undefined) {
    if (!model.topic) bad("page.html", "no topic: an <h1> says what this session is about");
    checkCode(model.refs.filter((r) => r.excerpt), (r) => `page.html, <rp-code at="${r.ref}">`, "page.html");
    for (const x of model.shown) if (x.error) bad(`page.html, files/${x.ref}`, x.error);
    for (const s of model.marks.status) if (!(s in STATUSES) && s !== "waiting") bad("page.html", `data-status="${s}": one of ${Object.keys(STATUSES).join(", ")}, or waiting for a question not yet answered`);
    for (const b of model.marks.build) if (!(b in BUILDS)) bad("page.html", `data-build="${b}": one of ${Object.keys(BUILDS).join(", ")}`);
    if (/<(?:pre|code)\b[^>]*>[^<]*\n[^<]*\n[^<]*\n/.test(model.free.replace(/<figure class="ex[\s\S]*?<\/figure>/g, ""))) bad("page.html", "lines of code typed into the page: show them with <rp-code at=\"path:from-to\">, which reads them from the repo");
    for (const c of model.claims) {
      if (c.state === "bad") bad(`page.html, data-at="${c.at}"`, c.error);
      else if (c.state === "stale") bad(`page.html, data-at="${c.at}"`, c.read.filter(lost).map(lostSays).join("; "));
      else if (c.state === "unpinned") out.push({ level: done ? "✗" : "△", where: `page.html, data-at="${c.at}"`, msg: "not pinned: read the lines, see that what the page says of them is true, then `align pin`" });
      for (const r of c.read) { notes(r, `page.html, data-at="${r.ref}"`); if (done && r.pin?.state === "none" && r.hides) bad(`page.html, data-at="${r.ref}"`, HIDES); }
    }
    if (done) {
      const t = tally(model);
      if (t.open) bad("page.html", `${t.open} gap${t.open === 1 ? " is" : "s are"} still open`);
      if (t.waiting) bad("page.html", `${plural(t.waiting, "question")} asked and not answered`);
      if (t.building) bad("page.html", `${plural(t.building, "change")} still being built`);
      if (!model.marks.summary) bad("page.html", 'no summary: an element with id="summary" holding what the person now knows, what changes in the plan, and what is wrong in the code');
    }
    return out;
  }
  if (!model.topic) bad("align.md", "no topic: the first line is `# <what this session is about>`");
  const seen = new Set();
  for (const s of model.sections) {
    const where = `"${s.title}" (line ${s.line})`;
    if (!s.title) bad(where, "a section needs a title");
    if (seen.has(s.title.toLowerCase())) bad(where, "two sections with this title: each is named for its own thing");
    seen.add(s.title.toLowerCase());
    if (s.status && !(s.status in STATUSES)) bad(where, `status "${s.status}": one of ${Object.keys(STATUSES).join(", ")}`);
    if (s.kind === "gap") {
      if (!s.status) bad(where, "what they said is here, with no status: open until it is settled");
      if (s.status && s.status !== "open" && !s.code) bad(where, `${s.status}, with no code: line saying what the code does`);
      if (SETTLED.includes(s.status) && !s.settled) bad(where, `${s.status}, with no settled: line saying how the two of you left it`);
    } else if (s.status) bad(where, "a status with no said: line: only what the person said can be settled");
    if (s.code && !s.at.length) bad(where, "a code: claim with no at: line: every claim about the code points at the lines that show it");
    if (s.flow !== undefined && flowSteps(s.flow).length < 2) bad(where, "a flow: is two or more steps with -> between them");
    for (const x of s.shown || []) if (x.error) bad(`${where}, show: ${x.ref}`, x.error);
    if (s.kind === "change") {
      if (!s.want) bad(where, "a build: with no want: line saying what the person asked for, in their words");
      if (!s.build) bad(where, `a want: with no build: line (${Object.keys(BUILDS).join(", ")})`);
      else if (!(s.build in BUILDS)) bad(where, `build "${s.build}": one of ${Object.keys(BUILDS).join(", ")}`);
      if (s.build === "built" && !s.at.length) bad(where, "built, with no at: line: show the lines that were written");
    } else if (s.want || s.build) bad(where, "want: and build: are for a change of its own: put what they said about it in another section");
    if (s.kind === "summary" && !s.notes.length) bad(where, "an empty Summary");
  }
  const titles = new Map(model.sections.flatMap((s) => (s.refs || []).map((r) => [r, s])));
  checkCode([...titles.keys()], (r) => `"${titles.get(r).title}" (line ${r.line}), at: ${r.ref}`, "align.md");
  if (done) {
    const t = tally(model);
    if (t.open) bad("align.md", `${t.open} gap${t.open === 1 ? " is" : "s are"} still open`);
    if (t.building) bad("align.md", `${plural(t.building, "change")} still being built`);
    const loose = (model.sketches || []).length + model.sections.reduce((n, s) => n + (s.shown?.length && !s.at.length ? s.shown.length : 0), 0);
    if (loose) out.push({ level: "△", where: "align.md", msg: `${plural(loose, "drawing")} not checked against the code: give its section the at: lines it is drawn from, or take it out` });
    if (t.waiting) bad("align.md", `${t.waiting} question${t.waiting === 1 ? "" : "s"} asked and not answered (take the section out if it was dropped)`);
    if (!model.sections.some((s) => s.kind === "summary")) bad("align.md", "no `## Summary`: a few lines on what the person now knows, what changes in the plan, and what is wrong in the code");
    if (!model.sections.some((s) => s.kind === "gap" || s.kind === "change")) out.push({ level: "△", where: "align.md", msg: "nothing the person said is recorded" });
  }
  return out;
}

// ── replies from the page ──
// A click on an option or a typed direction on the page is appended to inbox.jsonl in the session's folder; the agent
// reads it with `align inbox`, which records how far it has read in inbox.read, so the page can show each reply as
// delivered and then as read. A reply is the person's direction as given on the page; it is never run as a command.
export const MAX_REPLY = 2000, MAX_ABOUT = 200;
const inboxOf = (dir) => join(dir, "inbox.jsonl"), readMarkOf = (dir) => join(dir, "inbox.read");

/** The replies given on the page, oldest first, and how many of them the agent has read: { replies: [{ n, at, kind, about, value }], read }. */
export function readInbox(dir) {
  const replies = !existsSync(inboxOf(dir)) ? [] : readFileSync(inboxOf(dir), "utf8").split("\n").filter(Boolean)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  let read = 0; try { read = Number(readFileSync(readMarkOf(dir), "utf8")) || 0; } catch { /* nothing read yet */ }
  return { replies, read: Math.min(read, replies.length) };
}

/** Add one reply: { kind: "choice" | "text", about, value }. Returns { reply } or { error, status }. */
export function addReply(dir, body) {
  const clean = (v) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim();
  const kind = body?.kind === "choice" ? "choice" : body?.kind === "text" ? "text" : null, value = clean(body?.value), about = clean(body?.about);
  if (!kind) return { status: 400, error: "a reply is a choice or text" };
  if (!value) return { status: 400, error: "nothing to send" };
  if (value.length > MAX_REPLY) return { status: 413, error: `too long: ${value.length} characters, at most ${MAX_REPLY}` };
  if (about.length > MAX_ABOUT) return { status: 413, error: `what it is about is too long: at most ${MAX_ABOUT} characters` };
  // what else a reply can be: an answer to a decision, or a remark on a part of a drawing or a mark made on it
  const d = body.decision && /^[ADM]\d+$/.test(body.decision.id) && /^[0-9a-f]{10}$/.test(body.decision.mark) ? { id: body.decision.id, mark: body.decision.mark, ...(["keep", "adjust"].includes(body.decision.answer) ? { answer: body.decision.answer } : {}) } : null;
  if (body.decision && !d) return { status: 400, error: "no such decision" };
  const reply = { n: readInbox(dir).replies.length + 1, at: new Date().toISOString(), kind, about, value, ...(d ? { decision: d } : {}), ...(body.mark ? { mark: { ...cleanMark(body.mark), body: undefined } } : {}) };
  appendFileSync(inboxOf(dir), JSON.stringify(reply) + "\n");
  return { reply };
}

/** The replies the agent has not read, marked read from now: what `align inbox` prints. */
export function takeInbox(dir, { keep = false } = {}) {
  const { replies, read } = readInbox(dir), fresh = replies.slice(read);
  if (fresh.length && !keep) markRead(dir, replies.length);
  return fresh;
}
/** Replies up to number `n` have been printed for the agent. It never goes back: a later reader cannot unread one. */
export function markRead(dir, n) { if (n > readInbox(dir).read) writeFileSync(readMarkOf(dir), String(n)); }

// ── whether anything is reading the inbox ──
// `align inbox --wait` says so in inbox.watch while it waits, so the page can tell the person which way to answer:
// on the page while a reader is waiting, in the agent's chat when none is. It is a fact about delivery only: a
// reader waiting says a reply will be printed at once, not that the agent will see it.
const watchOf = (dir) => join(dir, "inbox.watch");
/** How long after a reader ends the inbox still counts as watched: a watch that starts again leaves no gap. */
export const WATCH_GRACE_MS = 5000;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

/** A reader starts waiting until `until` (ms). */
export function startWatch(dir, until, pid = process.pid) { try { writeFileSync(watchOf(dir), JSON.stringify({ pid, until, ended: 0 })); } catch { /* the page then says no reader is waiting */ } }
/**
 * That reader stopped. Another reader's mark is left. `again`: it ended as a watch that is kept going ends (it
 * printed a reply, or its time ran out), so one may start again at once; false when it was stopped from outside
 * (a signal, or the command that ran it has gone), and the inbox is unwatched from now.
 */
export function endWatch(dir, { pid = process.pid, again = true } = {}) {
  try { const w = JSON.parse(readFileSync(watchOf(dir), "utf8")); if (w.pid === pid) writeFileSync(watchOf(dir), JSON.stringify({ ...w, ended: Date.now() - (again ? 0 : WATCH_GRACE_MS) })); } catch { /* no mark to end */ }
}
/** Whether a reader is waiting on this inbox now: { live, until } (until: when it stops by itself, ms; 0 when none). */
export function readWatch(dir, now = Date.now()) {
  let w = null; try { w = JSON.parse(readFileSync(watchOf(dir), "utf8")); } catch { return { live: false, until: 0 }; }
  if (w.ended) return { live: now - w.ended < WATCH_GRACE_MS, until: 0 };
  const live = Number(w.until) > now && alive(Number(w.pid));
  return { live, until: live ? Number(w.until) : 0 };
}

// ── where a session's page is being served ──
// `align serve` leaves serving.json in the session's folder while it runs, so `align open` finds a page that is
// already up and does not start a second server for it.
const servingOf = (dir) => join(dir, "serving.json");
export function markServing(dir, port, pid = process.pid) { try { writeFileSync(servingOf(dir), JSON.stringify({ port, pid })); } catch { /* open then starts a server of its own */ } }
export function endServing(dir, pid = process.pid) { try { if (JSON.parse(readFileSync(servingOf(dir), "utf8")).pid === pid) rmSync(servingOf(dir), { force: true }); } catch { /* nothing to take away */ } }
/** The port this session's page is served on by a process that is still running, or 0. */
export function servingPort(dir) {
  try { const s = JSON.parse(readFileSync(servingOf(dir), "utf8")); return alive(Number(s.pid)) ? Number(s.port) || 0 : 0; } catch { return 0; }
}

/**
 * Which session a page is of. A port is used again by whichever session is served next; a tab left open there compares
 * this before it follows the page or sends a reply, and the server takes no reply without it. It is made from what is
 * written in session.id when the folder is first served, so a folder deleted and made again is another session, and
 * from where the folder is, so a copy or another clone of it is another too (and so is a renamed one: its tab has to
 * be loaded again). "" when there is no session.id.
 */
export function sessionId(dir, { make = false } = {}) {
  const file = join(dir, "session.id"), read = () => { try { return readFileSync(file, "utf8").trim(); } catch { return ""; } };
  if (make && !read()) { rmSync(file, { force: true }); try { writeFileSync(file, `${randomBytes(12).toString("hex")}\n`, { flag: "wx" }); } catch (e) { if (e.code !== "EEXIST") throw e; /* another server starting on it wrote one */ } }
  const own = read();
  return own ? createHash("sha1").update(`${own}\n${realPath(dir)}`).digest("hex").slice(0, 16) : "";
}

// ── a blank surface ──
/** The board's size, in its own units: what the page's grid numbers count, and what a relayed sketch is given in. */
export const BOARD = { w: 1200, h: 600 };
/**
 * What a new surface's page.html shows: a title, and one empty board to draw over and rebuild on. `hand` is the
 * line that gives the session to a coding agent: it is the next thing to do, so it sits above the board, where the
 * bar at the bottom of a small window does not cover it.
 */
export function surfaceHtml({ topic, meta, hand }) {
  return `<header><p class="eye">A surface · scratch</p><h1>${esc(topic)}</h1><p class="meta">${esc(meta)}</p>
<p class="hand" id="hand">To start, give your coding agent this line in its message box: <code>${esc(hand)}</code></p></header>
<section id="surface">
<h2>Board</h2>
<svg class="dg board" data-board viewBox="0 0 ${BOARD.w} ${BOARD.h}" role="img" aria-label="The board"></svg>
<p class="note">Blank. Draw over the board or say what belongs on it; the agent rebuilds it here as shapes it can edit. The numbers along the edges say where a thing is.</p>
</section>
`;
}

// ── the page ────────────────────────────────────────────────────────────────────────────────────────────────
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** A line of the record as HTML: escaped, with `code` in backticks. */
const inline = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What the page says over lines that are not known to be the ones meant. */
const driftHtml = (r) => !lost(r) ? "" : `<p class="drift">${r.pin.state === "changed" ? "This code changed since this was written." : `Not known to be the code this was written about: ${esc(r.pin.why)}.`}${r.error ? "" : " Below is what is at those line numbers today."}</p>`;

/** Lines read from the repo, as the page shows them. `marks`: the lines to colour, by the numbers in the record. */
function excerpt(r, marks = new Set(), diff = null) {
  const at = sourceOf(r.path || ""), pr = /^pr\/(\d+)(\/base)?$/.exec(at.rev || "");
  const from = pr ? ` · pull request ${pr[1]}${pr[2] ? ", before" : ""}` : at.rev ? ` · at ${at.rev.slice(0, 12)}` : "";
  if (r.error) return `<figure class="ex bad"><figcaption>${esc(r.ref)}</figcaption>${driftHtml(r)}<p>This cannot be shown: ${esc(r.error)}.</p></figure>`;
  const row = (n, t, l) => `<tr class="${[t === "+" && "add", t === "-" && "del", n !== null && marks.has(n - r.moved) && "hit"].filter(Boolean).join(" ")}"><td class="n">${n ?? ""}</td><td class="l">${t === "" ? "" : `${t} `}${esc(l) || " "}</td></tr>`;
  const rows = diff?.rows ? diff.rows.map((l) => row(l.n ?? (pr?.[2] ? l.o : null), l.t, l.s)).join("") : r.lines.map((l, i) => row(r.from + i, diff?.added ? (diff.added.has(r.from + i) ? (diff.old ? "-" : "+") : " ") : "", l)).join("");
  return `<figure class="ex${r.whole ? " whole" : ""}"><figcaption>${esc(at.path)}<span> · ${r.whole ? `the whole file, ${plural(r.lines.length, "line")}` : r.from === r.to ? `line ${r.from}` : `lines ${r.from}–${r.to}`}${from}</span></figcaption>${driftHtml(r)}<table>${rows}</table></figure>`;
}

/** What the agent decided, for the person to keep, adjust or ask about, and what of the change is under nothing. */
function changeHtml({ calls, changes, record, error }) {
  const place = (ref) => `<button type="button" class="d-at" data-peek="${esc(ref)}">${esc(ref.replace(/^@pr\/\d+:/, "").replace(/^@[^:]+:/, "before: "))}</button>`;
  const says = { "": "Your call", keep: "✓ Kept", adjust: "✎ Change asked for", again: "Changed: look again" };
  const act = (c, all) => `<p class="d-do">${all ? '<button type="button" data-do="keep">Keep</button>' : ""}<button type="button" data-do="adjust">Adjust</button><button type="button" data-do="ask">Ask</button></p>`;
  // one decision fills the space at a time: what was done beside what was not, then why, with its catch on a line of its own
  const card = (c, i) => {
    const [, why, risk] = /^([\s\S]*?)\s*(?:\b(?:The )?catch:\s*([\s\S]+))?$/i.exec(c.why);
    return `<article class="d-card${i ? "" : " on"}" data-d="${c.id}" data-mark="${c.mark}" data-state="${c.state}"><p class="d-top"><span class="d-pin">${c.id}</span><span>${[c.about && inline(c.about[0].toUpperCase() + c.about.slice(1)), c.because].filter(Boolean).join(" · ")}</span><span class="d-st">${says[c.state]}</span></p>
<div class="d-ways"><div class="d-did"><h4>What I did</h4><div class="d-view" data-for="${c.id}"></div><h3 class="d-t">${inline(c.chose)}</h3></div><div class="d-not"><h4>Instead of</h4><div class="d-view" data-for="${c.id}-not"></div><p>${inline(c.insteadOf)}</p></div></div>
${why ? `<p class="d-why">${inline(why)}</p>` : ""}${risk ? `<p class="d-risk"><b>The catch:</b> ${inline(risk)}</p>` : ""}${c.words ? `<p class="d-risk"><b>You said:</b> ${esc(c.words)}</p>` : ""}
${act(c, true)}<p class="d-code">${c.places.map((p) => place(p.ref)).join(" ")}</p></article>`;
  };
  const list = (cs) => `<nav class="d-list" aria-label="Decisions">${cs.map((c, i) => `<button type="button" data-go="${c.id}" data-state="${c.state}" aria-current="${!i}"><b>${c.id}</b><span>${inline(c.chose)}</span></button>`).join("")}</nav>`;
  const row = (c) => `<li data-d="${c.id}" data-mark="${c.mark}" data-state="${c.state}"><b>${c.id}</b> ${inline(c.chose)} <span class="d-of">instead of ${inline(c.insteadOf)}</span>${c.state ? ` <span class="d-st">${says[c.state]}</span>` : ""} ${c.places.map((p) => place(p.ref)).join(" ")}${act(c, false)}</li>`;
  const stops = calls.filter((c) => c.stops), rest = calls.filter((c) => !c.stops), left = stops.filter((c) => !["keep", "adjust"].includes(c.state)).length;
  const cover = changes.map((c) => {
    const v = c.cover, name = c.number ? `Pull request ${c.number}` : "This change", part = (n, t) => `${n} ${t}`;
    const parts = [["asked", v.asked, "you asked for"], ["decided", v.decided, "under a decision"], ["routine", v.routine, "routine"], ["none", v.none, "with no reason given"]].filter((x) => x[1]);
    return `<p class="d-sum">${name}: ${plural(v.total, "changed line")}</p>${parts.length ? `<div class="d-bar" aria-hidden="true">${parts.map(([k, n]) => `<i class="${k}" style="flex-grow:${n}"></i>`).join("")}</div><ul class="d-key">${parts.map(([k, n, t]) => `<li><i class="${k}"></i>${part(n, t)}</li>`).join("")}</ul>` : ""}${v.gaps.length ? `<details class="d-gaps"><summary>${plural(v.gaps.length, "place")} with no reason given</summary>${[...new Set(v.gaps.map((g) => g.path))].map((f) => { const g = v.gaps.filter((x) => x.path === f); return `<details><summary>${esc(f)} · ${plural(g.reduce((n, x) => n + x.n, 0), "line")}</summary><p>${g.map((x) => place(x.ref)).join(" ")}</p></details>`; }).join("")}</details>` : ""}`;
  }).join("");
  return `<section id="decisions" class="d-all"><h2>What the agent decided</h2>
${error ? `<p class="note">The change cannot be read: ${esc(error)}</p>` : ""}<p class="note">${!record || !calls.length ? "No decision is written down yet. There are always some." : stops.length ? `<b>${stops.length - left} of ${stops.length} settled.</b> I chose these without asking you, and you would notice them or could not easily undo them.` : "None you would notice or could not easily undo."}</p>
${stops.length ? `<div class="d-one">${stops.length > 1 ? list(stops) : ""}<div class="d-stage">${stops.map(card).join("\n")}</div></div>` : ""}
${rest.length ? `<details class="d-rest"${stops.length ? "" : " open"}><summary>${plural(rest.length, "smaller one")}</summary><ul>${rest.map(row).join("")}</ul></details>` : ""}
${cover}${changes.length ? '<p class="note d-limit">This shows which lines have a reason, not that the reason is right, and something left out of the change has no lines to show.</p>' : ""}</section>`;
}

function flowHtml(flow) {
  const steps = flowSteps(flow);
  if (steps.length < 2) return "";
  return `<ol class="flow">${steps.map((s) => `<li${s.mark ? ' class="mark"' : ""}>${inline(s.text)}</li>`).join("")}</ol>`;
}

/** A drawing, with what it stands on: the lines its section points at, or nothing. */
function shownHtml(x, refs) {
  if (x.error) return `<figure class="ex bad"><figcaption>${esc(x.ref)}</figcaption><p>This cannot be shown: ${esc(x.error)}.</p></figure>`;
  const src = `files/${x.file.split("/").map(encodeURIComponent).join("/")}?v=${x.v}`;
  const from = (refs || []).filter((r) => !r.error).map((r) => `${esc(r.path)}:${r.from}${r.to > r.from ? `–${r.to}` : ""}${lost(r) ? " (changed since)" : ""}`);
  const basis = from.length ? `Drawn from ${from.join(", ")}` : "A sketch: not checked against the code";
  const body = x.type.startsWith("text/html") ? `<iframe src="${src}" sandbox="allow-scripts" loading="lazy" style="height:${x.height}px" title="${esc(x.file)}"></iframe>` : `<img src="${src}" alt="${esc(x.file)}">`;
  return `<figure class="draw${from.length ? "" : " loose"}">${body}<figcaption>${basis}</figcaption></figure>`;
}

function sectionHtml(s, n) {
  const state = s.kind === "ask" ? "waiting" : s.kind === "gap" ? (s.status in STATUSES ? s.status : "open") : s.kind === "change" ? (s.build in BUILDS ? s.build : "planned") : s.kind;
  const chip = s.kind === "ask" ? "Your turn" : s.kind === "gap" ? STATUSES[state] : s.kind === "change" ? BUILDS[state] : "";
  const parts = [];
  if (s.ask) parts.push(`<p class="ask">${inline(s.ask)}</p>`);
  if (s.want) parts.push(`<div class="pair"><div><h3>You asked for</h3><p>${inline(s.want)}</p></div></div>`);
  if (s.said || s.code) parts.push(`<div class="pair">${s.said ? `<div><h3>You said</h3><p>${inline(s.said)}</p></div>` : ""}${s.code ? `<div><h3>The code</h3><p>${inline(s.code)}</p></div>` : ""}</div>`);
  if (s.flow) parts.push(flowHtml(s.flow));
  for (const x of s.shown || []) parts.push(shownHtml(x, s.refs));
  for (const r of s.refs || []) parts.push(excerpt(r));
  for (const p of s.notes) parts.push(`<p class="note">${inline(p)}</p>`);
  if (s.settled) parts.push(`<p class="settled"><b>Settled:</b> ${inline(s.settled)}</p>`);
  const body = parts.join("\n");
  const hash = createHash("sha1").update(`${s.title}\n${state}\n${body}`).digest("hex").slice(0, 12);
  const head = s.kind === "summary" ? `<h2>${esc(s.title)}</h2>` : `<h2><span class="num">${n}</span>${inline(s.title)}${chip ? `<span class="chip">${esc(chip)}</span>` : ""}</h2>`;
  return `<section id="s-${s.kind === "summary" ? "summary" : n}" class="k-${s.kind}" data-state="${state}" data-hash="${hash}">\n${head}\n${body}\n</section>`;
}

/** The page's content (what sits in <main>), from a loaded model. The Summary, once written, is shown first. */
export function mainHtml(model) {
  if (model.free !== undefined) return model.free;
  const t = tally(model), counts = [];
  if (t.waiting) counts.push(`<span class="c waiting">${plural(t.waiting, "question")} for you</span>`);
  if (t.open) counts.push(`<span class="c open">${t.open} open</span>`);
  if (t.settled) counts.push(`<span class="c">${t.settled} settled</span>`);
  if (t.matched) counts.push(`<span class="c">${t.matched} matched</span>`);
  if (t.building) counts.push(`<span class="c open">${t.building} being built</span>`);
  if (t.built) counts.push(`<span class="c">${t.built} built</span>`);
  const meta = [model.meta.started, model.meta.commit ? `at commit ${model.meta.commit}` : ""].filter(Boolean).map(esc).join(" · ");
  let n = 0;
  const numbered = model.sections.map((s) => ({ s, n: s.kind === "summary" ? 0 : ++n }));
  const ordered = [...numbered.filter((x) => x.s.kind === "summary"), ...numbered.filter((x) => x.s.kind !== "summary")];
  const empty = `<p class="empty">Nothing here yet. Say how you think this part works, or ask where to start; each thing you and the code differ on gets a section here.</p>`;
  const sk = model.sketches || [];
  const loose = !sk.length ? "" : `\n<section id="s-sketches" class="k-sketches" data-state="sketches" data-hash="${createHash("sha1").update(sk.map((x) => x.file + x.v).join()).digest("hex").slice(0, 12)}">\n<h2>Sketches</h2>\n${sk.map((x) => shownHtml(x, [])).join("\n")}\n</section>`;
  return `<header><h1>${inline(model.topic || "An alignment session")}</h1><p class="meta">${meta}</p><p class="tally">${counts.join("")}</p></header>
${ordered.length || sk.length ? ordered.map((x) => sectionHtml(x.s, x.n)).join("\n") + loose : empty}${model.change ? `\n${changeHtml(model.change)}` : ""}`;
}

/** The whole page: templates/align/page.html with its title and content filled in. */
export function pageHtml(template, model) {
  if (model.free !== undefined) template = template.replace('<main id="main">', '<main id="main" data-free>');
  const prs = (model.change?.changes || []).filter((c) => c.number), nav = [...(model.nav ? [model.nav] : []), ...(model.canon ? [] : prs.map((c) => ({ href: `review/${c.number}/`, text: `Files and review of #${c.number} →` })))];
  template = template.replace("<!--NAV-->", () => nav.length ? `<div class="navs">${nav.map((n) => `<a class="nav" href="${esc(n.href)}">${esc(n.text)}</a>`).join("")}</div>` : "");
  // which session this is, for what the page keeps in the browser between loads (a draft, where it was scrolled to):
  // one address can show one session today and another tomorrow
  template = template.replace("<body>", () => `<body data-session="${esc(model.name || "")}" data-served="${esc(model.served || "")}" data-saved="${model.saved || 0}" data-prs="${prs.map((c) => c.number).join(" ")}">`);
  return template.replace("<!--TITLE-->", () => esc(model.topic || "align")).replace("<!--MAIN-->", () => mainHtml(model));
}
