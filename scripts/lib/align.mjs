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
//   - at: scripts/review.mjs:120-128                        the lines that show it (any number of these)
//   - flow: Send -> review server -> *inbox* -> session     a row of boxes; *…* marks where the gap is
//   - status: got-it                            open | matched | got-it | plan-changes | code-wrong
//   - settled: The headless run is the fallback.            how the two of them settled it
//   Any other line is a note, shown as a paragraph.
//
//   ## Summary                                  written when nothing is open
//
// The code is never typed into the file: an `at:` names lines, and the page reads them from the repo, so an excerpt
// cannot differ from its source. A section with `said:` is a gap; one with `ask:` and no `said:` waits for an answer;
// any other is a picture of how something works.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve, sep, normalize, isAbsolute } from "node:path";
import { createHash } from "node:crypto";
import { privateIn, maskOf } from "./explainer.mjs";

export const STATUSES = { open: "Open", matched: "Matched", "got-it": "Got it", "plan-changes": "The plan changes", "code-wrong": "The code is wrong" };
/** The statuses that say the person and the code differed, and how that ended: each needs a `settled:`. */
export const SETTLED = ["got-it", "plan-changes", "code-wrong"];
/** The most lines one `at:` shows: the page is read by a person, and by a model through a picture of the screen. */
export const MAX_LINES = 40;
const KEYS = ["ask", "said", "code", "at", "flow", "status", "settled"];
const FIELD = new RegExp(`^- (${KEYS.join("|")}):\\s*(.*)$`);

/** align.md as { topic, meta: { commit, started }, sections: [{ title, line, ask, said, code, at: [], flow, status, settled, notes: [] }] }. */
export function parseAlign(md) {
  const model = { topic: "", meta: {}, sections: [] };
  const lines = String(md).replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, "")).split("\n");
  let sec = null, last = null, para = null;
  lines.forEach((raw, i) => {
    const line = raw.replace(/\s+$/, "");
    if (/^# /.test(line) && !model.topic && !sec) { model.topic = line.slice(2).trim(); return; }
    if (/^## /.test(line)) { sec = { title: line.slice(3).trim(), line: i + 1, at: [], notes: [] }; model.sections.push(sec); last = para = null; return; }
    if (!line.trim()) { last = para = null; return; }
    if (!sec) { const m = /^- (commit|started):\s*(.*)$/.exec(line); if (m) model.meta[m[1]] = m[2].trim(); return; }
    const f = FIELD.exec(line);
    if (f) {
      const [, key, value] = f; para = null;
      if (key === "at") { sec.at.push({ ref: value.trim(), line: i + 1 }); last = null; }
      else { sec[key] = sec[key] ? `${sec[key]} ${value.trim()}` : value.trim(); last = key; }
      return;
    }
    // a line indented under a field goes on with it; anything else is a note
    if (last && /^\s{2,}\S/.test(raw)) { sec[last] = `${sec[last]} ${line.trim()}`; return; }
    last = null;
    if (para === null) { sec.notes.push(line.trim()); para = sec.notes.length - 1; } else sec.notes[para] += ` ${line.trim()}`;
  });
  for (const s of model.sections) s.kind = /^summary$/i.test(s.title) ? "summary" : s.said ? "gap" : s.ask ? "ask" : "picture";
  return model;
}

/** Text with what must not be put on a screen someone else's model watches masked: keys, passwords, email addresses. */
function masked(text) {
  let out = text;
  for (let i = 0; i < 20; i++) {
    const hit = privateIn(out).find((p) => !p.what.startsWith("a path") && out.includes(p.found));
    if (!hit) break;
    out = out.split(hit.found).join(maskOf(hit.found));
  }
  return out;
}

/** One `at:` read from the repo: { ref, path, from, to, lines } or { ref, error }. */
export function readRef(repo, ref) {
  const m = /^(.+?):(\d+)(?:-(\d+))?$/.exec(ref);
  if (!m) return { ref, error: "an at: is <path>:<line> or <path>:<from>-<to>" };
  const [, path, a, b] = m, from = Number(a), to = Number(b || a);
  const base = resolve(repo), file = join(base, normalize(path));
  if (isAbsolute(path) || !file.startsWith(base + sep)) return { ref, error: "a path inside the repo, written from its top folder" };
  if (!existsSync(file) || !statSync(file).isFile()) return { ref, error: `no file ${path} in the repo` };
  if (from < 1 || to < from) return { ref, error: "lines count from 1, and the range runs forward" };
  if (to - from + 1 > MAX_LINES) return { ref, error: `${to - from + 1} lines: at most ${MAX_LINES} in one at: (show the lines that matter, or use two)` };
  const text = readFileSync(file, "utf8");
  if (text.includes("\u0000")) return { ref, error: `${path} is not a text file` };
  const all = text.split("\n"); if (all.at(-1) === "") all.pop();
  if (to > all.length) return { ref, error: `${path} has ${all.length} lines` };
  return { ref, path, from, to, lines: masked(all.slice(from - 1, to).join("\n")).split("\n") };
}

/** The steps of a `flow:`: [{ text, mark }], split on -> or →; *…* marks the step the gap is at. */
export function flowSteps(flow) {
  return String(flow || "").split(/\s*(?:->|→)\s*/).map((t) => t.trim()).filter(Boolean)
    .map((t) => { const m = /^\*(.+)\*$/.exec(t); return { text: m ? m[1] : t, mark: !!m }; });
}

/** The model of a session folder, each `at:` read: parseAlign's, with `refs` on each section and `files` (what to watch). */
export function loadAlign(dir, repo) {
  const file = join(dir, "align.md");
  const model = parseAlign(readFileSync(file, "utf8"));
  for (const s of model.sections) s.refs = s.at.map((a) => ({ ...readRef(repo, a.ref), line: a.line }));
  model.files = [file, ...new Set(model.sections.flatMap((s) => s.refs.filter((r) => r.path).map((r) => join(resolve(repo), r.path))))];
  return model;
}

/** How many sections are in each state: { open, waiting, settled, matched, pictures }. */
export function tally(model) {
  const t = { open: 0, waiting: 0, settled: 0, matched: 0, pictures: 0 };
  for (const s of model.sections) {
    if (s.kind === "ask") t.waiting++;
    else if (s.kind === "picture") t.pictures++;
    else if (s.kind === "gap") { if (s.status === "matched") t.matched++; else if (SETTLED.includes(s.status)) t.settled++; else t.open++; }
  }
  return t;
}

/**
 * What is wrong with a session's record: [{ level: "✗" | "△", where, msg }]. `done` adds what must hold before the
 * session is finished: nothing open, no question waiting, and a Summary.
 */
export function checkAlign(model, { done = false } = {}) {
  const out = [], bad = (where, msg) => out.push({ level: "✗", where, msg });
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
    for (const r of s.refs || []) if (r.error) bad(`${where}, at: ${r.ref}`, r.error);
    if (s.kind === "summary" && !s.notes.length) bad(where, "an empty Summary");
  }
  if (done) {
    const t = tally(model);
    if (t.open) bad("align.md", `${t.open} gap${t.open === 1 ? " is" : "s are"} still open`);
    if (t.waiting) bad("align.md", `${t.waiting} question${t.waiting === 1 ? "" : "s"} asked and not answered (take the section out if it was dropped)`);
    if (!model.sections.some((s) => s.kind === "summary")) bad("align.md", "no `## Summary`: a few lines on what the person now knows, what changes in the plan, and what is wrong in the code");
    if (!model.sections.some((s) => s.kind === "gap")) out.push({ level: "△", where: "align.md", msg: "nothing the person said is recorded" });
  }
  return out;
}

// ── the page ────────────────────────────────────────────────────────────────────────────────────────────────
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** A line of the record as HTML: escaped, with `code` in backticks. */
const inline = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function excerpt(r) {
  if (r.error) return `<figure class="ex bad"><figcaption>${esc(r.ref)}</figcaption><p>This cannot be shown: ${esc(r.error)}.</p></figure>`;
  const rows = r.lines.map((l, i) => `<tr><td class="n">${r.from + i}</td><td class="l">${esc(l) || " "}</td></tr>`).join("");
  return `<figure class="ex"><figcaption>${esc(r.path)}<span> · ${r.from === r.to ? `line ${r.from}` : `lines ${r.from}–${r.to}`}</span></figcaption><table>${rows}</table></figure>`;
}

function flowHtml(flow) {
  const steps = flowSteps(flow);
  if (steps.length < 2) return "";
  return `<ol class="flow">${steps.map((s) => `<li${s.mark ? ' class="mark"' : ""}>${inline(s.text)}</li>`).join("")}</ol>`;
}

function sectionHtml(s, n) {
  const state = s.kind === "ask" ? "waiting" : s.kind === "gap" ? (s.status in STATUSES ? s.status : "open") : s.kind;
  const chip = s.kind === "ask" ? "Your turn" : s.kind === "gap" ? STATUSES[state] : "";
  const parts = [];
  if (s.ask) parts.push(`<p class="ask">${inline(s.ask)}</p>`);
  if (s.said || s.code) parts.push(`<div class="pair">${s.said ? `<div><h3>You said</h3><p>${inline(s.said)}</p></div>` : ""}${s.code ? `<div><h3>The code</h3><p>${inline(s.code)}</p></div>` : ""}</div>`);
  if (s.flow) parts.push(flowHtml(s.flow));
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
  const t = tally(model), counts = [];
  if (t.waiting) counts.push(`<span class="c waiting">${plural(t.waiting, "question")} for you</span>`);
  if (t.open) counts.push(`<span class="c open">${t.open} open</span>`);
  if (t.settled) counts.push(`<span class="c">${t.settled} settled</span>`);
  if (t.matched) counts.push(`<span class="c">${t.matched} matched</span>`);
  const meta = [model.meta.started, model.meta.commit ? `at commit ${model.meta.commit}` : ""].filter(Boolean).map(esc).join(" · ");
  let n = 0;
  const numbered = model.sections.map((s) => ({ s, n: s.kind === "summary" ? 0 : ++n }));
  const ordered = [...numbered.filter((x) => x.s.kind === "summary"), ...numbered.filter((x) => x.s.kind !== "summary")];
  const empty = `<p class="empty">Nothing here yet. Say how you think this part works, or ask where to start; each thing you and the code differ on gets a section here.</p>`;
  return `<header><h1>${inline(model.topic || "An alignment session")}</h1><p class="meta">${meta}</p><p class="tally">${counts.join("")}</p></header>
${ordered.length ? ordered.map((x) => sectionHtml(x.s, x.n)).join("\n") : empty}`;
}

/** The whole page: templates/align/page.html with its title and content filled in. */
export function pageHtml(template, model) {
  return template.replace("<!--TITLE-->", () => esc(model.topic || "align")).replace("<!--MAIN-->", () => mainHtml(model));
}
