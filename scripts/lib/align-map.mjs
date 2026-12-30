// The map: the repo's canonical page (docs/align.md, "The map"). One drawing of what the code does, a layer above it,
// that a person opens box by box, watches run, draws on and edits, and that a change is shown on as before and after.
//
//   .reelplanner/canon/map.json   the drawing, committed with the code it draws
//   <session>/map.json            the drawing as a change would leave it, when the change brings none of its own
//   <session>/before.json         the drawing before a change, when the repo had no map at the change's base
//   <session>/walk.json           how to go through a change: { title, says, stops: [{ node, says }] }
//   <session>/talk.jsonl          what the agent said on the page (`align say`)
//
// A map is { title, says, things, nodes, links, stories, beside }. A node is { id, kind, cell: [column, row], name, says, at,
// look, rules, example, show, inside: { nodes, links, stories } }; `look` is what the step looks like (lib/align-look.mjs)
// and `inside` the drawing it opens into. A place in `at` is
// `path`, `path:3-9`, `path#name` (a function, a class or a heading) or `path#some text in it` (the block that starts
// there), so a place outlives the lines above it moving.
//
// Two things are worked out and never claimed by whoever draws: which box each changed line of a change belongs to
// (the ones in no box are said), and which boxes' code changed since the box was last read (`seen`).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, appendFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { rpDirOf } from "./env.mjs";
import { filesIn, readChanges, textAt } from "./align-change.mjs";
import { hides, masked } from "./align-pins.mjs";
import { alike, readLook } from "./align-look.mjs";
import { casesIn, readFlow, readRun, checkFlow, flowMark } from "./align-run.mjs";
import { MAX_SHOWN, checkChange, loadChange, readShown } from "./align.mjs";

export const KINDS = { person: "someone", action: "something the code does", question: "a choice the code makes", store: "something kept: a file, a table, a queue", screen: "something a person sees", agent: "a coding agent", outside: "not this repo's: a service, a tool" };
const NODE_KEYS = ["id", "kind", "cell", "name", "short", "says", "at", "rules", "example", "look", "show", "inside", "seen"], MAX_SAYS = 240, MAX_BOXES = 9, MAX_CODE = 80;
const tried = (f) => { try { return f(); } catch { return null; } };
const json = (text) => { try { return JSON.parse(text); } catch (e) { return { error: e.message }; } };
const sha = (s) => createHash("sha1").update(s).digest("hex").slice(0, 10);

export const canonMap = (repo) => join(rpDirOf(repo), "canon", "map.json");
const CANON = ".reelplanner/canon/map.json";
/** Whether a folder's page is a map: it holds one, or it is about a change and has no other page. */
export const isMap = (dir) => existsSync(join(dir, "map.json")) || (existsSync(join(dir, "change.json")) && !existsSync(join(dir, "page.html")) && !existsSync(join(dir, "align.md")));

/** Every box of a map, the outer ones first: [{ path: "review/serve", in: "review", node }]. */
export function boxesOf(map) {
  const out = [], go = (s, at) => { for (const n of s?.nodes || []) { const path = at ? `${at}/${n.id}` : n.id; out.push({ path, in: at, node: n }); if (n.inside) go(n.inside, path); } };
  go(map, ""); return out;
}
const scenesOf = (map) => [{ path: "", scene: map }, ...boxesOf(map).filter((b) => b.node.inside).map((b) => ({ path: b.path, scene: b.node.inside }))];

// ── places ──
const indent = (l) => /^\s*/.exec(l)[0].length;
const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Where a place is in its file's text: { from, to } or { error }. */
export function spanOf(text, sel) {
  const lines = text.split("\n"); if (lines.at(-1) === "") lines.pop();
  if (!sel) return { from: 1, to: Math.max(lines.length, 1) };
  if (sel.from) return sel.to > lines.length ? { error: `it has ${lines.length} lines` } : { from: sel.from, to: sel.to };
  const n = quoted(sel.name), word = /^[\w$]+$/.test(sel.name);
  const defs = word ? [new RegExp(`^\\s*(?:export\\s+)?(?:default\\s+)?(?:pub\\s+)?(?:async\\s+)?(?:function\\*?|class|const|let|var|def|interface|type|enum|struct|fn|func)\\s+${n}(?![\\w$])`), new RegExp(`^\\s*(?:async\\s+|static\\s+|get\\s+|set\\s+)*[#]?${n}\\s*\\([^)]*\\)\\s*\\{`), new RegExp(`^${n}\\s*\\(\\)\\s*\\{`)] : [];
  let at = -1;
  for (const re of [...defs, new RegExp(`^#+\\s+${n}\\s*$`)]) { const hit = lines.flatMap((l, i) => (re.test(l) ? [i] : [])); if (hit.length > 1) return { error: `"${sel.name}" is defined at lines ${hit.map((i) => i + 1).join(", ")}: name lines, or some text only one of them has` }; if (hit.length) { at = hit[0]; break; } }
  if (at < 0) { const hit = lines.flatMap((l, i) => (l.includes(sel.name) ? [i] : [])); if (hit.length !== 1) return { error: hit.length ? `"${sel.name}" is on ${hit.length} lines: use text that is on one` : `nothing called "${sel.name}" in it` }; at = hit[0]; }
  let to = at;
  if (/^#+\s/.test(lines[at])) { const deep = /^#+/.exec(lines[at])[0].length; while (to + 1 < lines.length && !(/^#+\s/.test(lines[to + 1]) && /^#+/.exec(lines[to + 1])[0].length <= deep)) to++; }
  else {
    // a block: what is indented under its first line, and the line that closes it
    const deep = indent(lines[at]);
    for (let i = at + 1; i < lines.length; i++) { if (!lines[i].trim()) continue; if (indent(lines[i]) > deep) { to = i; continue; } if (indent(lines[i]) === deep && /^\s*(?:[)\]}]|"""|'''|end\b|fi\b|done\b)/.test(lines[i])) { to = i; if (/[{([:]\s*$/.test(lines[i])) continue; } break; }
    while (at > 0 && /^\s*(?:\/\/|\/?\*|#(?!!)|@\w)/.test(lines[at - 1]) && indent(lines[at - 1]) >= deep) at--;   // its comment goes with it
  }
  while (to > at && !lines[to].trim()) to--;
  return { from: at + 1, to: to + 1 };
}
export function placeOf(ref) {
  const h = String(ref).indexOf("#"); if (h > 0) return { ref, path: ref.slice(0, h), sel: { name: ref.slice(h + 1) } };
  const m = /^(.+?):(\d+)(?:-(\d+))?$/.exec(ref); return m ? { ref, path: m[1], sel: { from: +m[2], to: +(m[3] || m[2]) } } : { ref, path: String(ref), sel: null };
}
const globOf = (g) => new RegExp(`^${g.split(/(\*\*\/|\*\*|\*)/).map((x) => (x === "**/" ? "(?:.*/)?" : x === "**" ? ".*" : x === "*" ? "[^/]*" : quoted(x))).join("")}$`);
/** A reader of one side's files: `prefix` is "" for this checkout, or `@<rev>:`. */
const reader = (repo, prefix) => { const had = new Map(); return (path) => { if (!had.has(path)) had.set(path, /^\/|(?:^|\/)\.\.(?:\/|$)/.test(path) ? null : prefix ? textAt(repo, prefix + path) : tried(() => (statSync(join(repo, path)).isFile() ? readFileSync(join(repo, path), "utf8") : null))); return had.get(path); }; };
/** Each box's places found in one side's files: Map path → [{ ref, path, from, to } | { ref, error }]. */
function placed(map, read) {
  return new Map(boxesOf(map).map(({ path, node }) => [path, (node.at || []).map((ref) => { const p = placeOf(ref), text = read(p.path); if (text === null) return { ref, path: p.path, error: "no such file" }; const s = spanOf(text, p.sel); return { ref, path: p.path, whole: !p.sel, ...s }; })]));
}
/** The smallest place that holds a line, as its box; a line in a box and in one inside it is the inner one's. */
function boxAt(places, file, line) {
  let best = null, size = Infinity;
  for (const [box, ps] of places) for (const p of ps) if (!p.error && p.path === file && line >= p.from && line <= p.to) { const n = p.to - p.from; if (n < size || (n === size && box.length > best.length)) { best = box; size = n; } }
  return best;
}

// ── a map as it is, and as a change leaves it ──
function readMap(file) { return existsSync(file) ? json(readFileSync(file, "utf8")) : null; }
/** What a folder's page shows: { map, before, change, walk, errors: [] }, where the maps are as they are written. */
export function loadMap(dir, repo) {
  const errors = [], own = readMap(join(dir, "map.json")), change = readChanges(dir)[0] || null, ok = (m, name) => { if (m?.error) { errors.push(`${name} is not JSON: ${m.error}`); return null; } return m; };
  if (!change) return { map: ok(own, "map.json"), before: null, change: null, walk: null, errors };
  const head = change.head ? `@${change.id}:` : "", base = change.head ? `@${change.id}/base:` : `@${change.base}:`;
  const at = (p) => { const t = p ? textAt(repo, p + CANON) : tried(() => readFileSync(canonMap(repo), "utf8")); return t ? json(t) : null; };
  const before = ok(at(base), "the map at the change's base") || ok(readMap(join(dir, "before.json")), "before.json");
  // a change that brings its own map is shown by that one; else by the one the agent drew for it
  const map = ok(own, "map.json") || ok(at(head), "the change's map") || before;
  return { map, before, change: { ...change, head: change.head || null, prefix: { now: head, was: base } }, walk: ok(readMap(join(dir, "walk.json")), "walk.json"), errors };
}

/** A map with its drawings read into what the page may hold. `old`: the parts of a drawing that one has not are marked. */
function drawn(map, old = null) {
  const m = structuredClone(map), had = new Map(boxesOf(old).map((b) => [b.path, b.node.look])), things = m.things || {};
  for (const { path, node } of boxesOf(m)) if (node.look) {
    const now = readLook(node.look, things).parts, was = had.get(path) ? new Set(readLook(had.get(path), old.things || {}).parts) : null;
    node.look = now.map((x) => (was && was.size && !was.has(x) ? `<g class="fresh">${x}</g>` : x)).join("");
  } else delete node.look;
  m.things = Object.fromEntries(Object.entries(things).map(([k, v]) => [k, readLook(v, {}, true).parts.join("")])); return m;
}
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** What the page draws, all of it: no box's code, no change's line, is asked for later. */
export function mapData(dir, repo) {
  const { map, before, change, walk, errors } = loadMap(dir, repo), out = { errors, map, before: null, change: null, code: {}, was: {}, walk: null, decisions: [], drawn: 0, beside: [], loose: [], files: [], stale: [] };
  if (!map) { if (!errors.length) errors.push("there is no map to show: draw it in map.json"); out.map = { title: "Nothing drawn yet", nodes: [] }; return out; }
  out.map = drawn(map, before);
  const now = reader(repo, change?.prefix.now || ""), places = placed(map, now);
  out.code = codeOfBoxes(places, now);
  out.files = [...new Set([...places.values()].flat().map((p) => p.path))];
  for (const { path, node } of boxesOf(map)) for (const p of places.get(path)) if (!change && node.seen && !p.error && p.ref in node.seen && node.seen[p.ref] !== seenOf(now(p.path), p)) out.stale.push(path);
  out.stale = [...new Set(out.stale)];
  out.runs = casesIn(dir).map((n) => runData(dir, repo, change, n)).filter(Boolean);
  if (!change) return out;

  const was = reader(repo, change.prefix.was), old = before || map, oldPlaces = placed(old, was), files = filesIn(repo, change);
  // a box's place, looked for on the other side too: a line taken out of a function that is still there is that box's
  const nowHere = placed(old, now), wasHere = placed(map, was);
  const { prefix, body, base, ...said } = change;
  out.before = before && drawn(before); out.was = before ? codeOfBoxes(oldPlaces, was) : {}; out.walk = walk;
  out.change = { ...said, diffs: {}, total: 0, counts: {}, add: files.reduce((n, f) => n + f.add, 0), del: files.reduce((n, f) => n + f.del, 0), files: files.length };
  const beside = [...(map.beside || []).map((b) => ({ name: b.name, says: b.says || "", res: (b.at || []).map(globOf), lines: 0, diffs: [] })), { name: "Generated", says: "Made by a tool", res: [], lines: 0, diffs: [] }], loose = { lines: 0, diffs: [] };
  const names = new Set([...boxesOf(map), ...boxesOf(old)].map((b) => b.path));
  for (const f of files) {
    if (f.path === CANON) continue;   // the drawing itself is what the page shows
    // a file that is in a box is that box's even where a pattern beside the drawing has it too
    const side = f.generated ? beside.at(-1) : beside.find((b) => b.res.some((re) => re.test(f.path)));
    let any = false;
    for (const h of f.hunks) {
      const owner = h.lines.map((l) => (l.t === "+" ? boxAt(places, f.path, l.n) || boxAt(nowHere, f.path, l.n) : l.t === "-" ? boxAt(oldPlaces, f.from || f.path, l.o) || boxAt(wasHere, f.from || f.path, l.o) : undefined));
      // lines taken out go with what was put in their place, and lines around a change with the change
      h.lines.forEach((l, i) => { if (l.t === "-" && !owner[i]) { let j = i; while (h.lines[j]?.t === "-") j++; if (h.lines[j]?.t === "+") owner[i] = owner[j]; } });
      for (let i = 1; i < owner.length; i++) if (owner[i] === undefined) owner[i] = owner[i - 1];
      for (let i = owner.length - 2; i >= 0; i--) if (owner[i] === undefined) owner[i] = owner[i + 1];
      for (let i = 0, j; i < h.lines.length; i = j) {
        for (j = i + 1; j < h.lines.length && owner[j] === owner[i];) j++;
        const rows = h.lines.slice(i, j), n = rows.filter((l) => l.t !== " " && l.s.trim()).length; if (!rows.some((l) => l.t !== " ")) continue;
        const to = owner[i] ? null : side || loose, diff = { file: f.path, from: f.from, rows: rows.map(({ t, o, n: m, s }) => ({ t, o, n: m, s })) };
        any = true; out.change.total += n;
        if (to) { to.lines += n; to.diffs.push(diff); } else { (out.change.diffs[owner[i]] ||= []).push(diff); out.change.counts[owner[i]] = (out.change.counts[owner[i]] || 0) + n; out.drawn += n; }
      }
    }
    if (!any) (side || loose).diffs.push({ file: f.path, from: f.from, rows: [], why: f.hidden ? "not shown as text" : f.status });
  }
  out.beside = beside.filter((b) => b.diffs.length).map(({ res, ...b }) => b); out.loose = loose; out.names = names.size;
  // what the agent decided, on the box its lines are in
  const read = tried(() => loadChange(dir, repo));
  out.decisions = (read?.calls || []).map((c) => {
    const box = c.places.map((p) => { const line = p.whole ? 1 : p.from; return /\/base$/.test(p.rev || "") ? boxAt(oldPlaces, p.path, line) : boxAt(places, p.path, line); }).find(Boolean) || null;
    return { id: c.id, box, about: c.about, chose: c.chose, insteadOf: c.insteadOf, why: c.why, because: c.because, stops: c.stops, state: c.state, words: c.words, mark: c.mark };
  });
  return out;
}
/** What a real run did (lib/align-run.mjs), with the lines each step stands on and which of them the change made. */
function runData(dir, repo, change, name) {
  const flow = readFlow(dir, name), run = flow && readRun(dir, name), rev = (side) => flow[side] ? `@${flow[side]}:` : change?.prefix[side] || ""; if (!run || flow.error || checkFlow(flow).length) return null;
  const seen = flow.was && flow.now ? { id: `case/${name}`, base: flow.was, head: flow.now } : change, files = seen ? filesIn(repo, seen) : [], code = {};
  for (const side of run.was ? ["was", "now"] : ["now"]) {
    const read = reader(repo, rev(side)), hit = new Map(files.map((f) => [side === "now" ? f.path : f.from || f.path, new Set(f.hunks.flatMap((h) => h.lines.filter((l) => l.t === (side === "now" ? "+" : "-")).map((l) => (side === "now" ? l.n : l.o))))]));
    for (const s of flow.steps) (code[s.id] ||= {})[side] = ((Array.isArray(s.code) ? s.code : s.code?.[side]) || []).map((ref) => { const p = placeOf(ref), text = read(p.path), at = text === null ? { error: "no such file" } : spanOf(text, p.sel); if (at.error) return { ref, error: at.error }; const lines = masked(text).split("\n").slice(at.from - 1, at.to).map((t, i) => [at.from + i, t, hit.get(p.path)?.has(at.from + i) ? 1 : 0]); return { ref, file: p.path, lines: lines.slice(0, 24), more: Math.max(0, lines.length - 24) }; });
  }
  const { links, bin, setup, end, ...said } = flow;
  return { name, flow: { ...said, steps: flow.steps.map(({ run: a, open: b, shown, film, wait, then, each, picks, ...s }) => ({ ...s, ...(each ? { each: { of: each.of } } : {}), ...(picks ? { picks: picks.map(({ crop, options, ...q }) => ({ ...q, options: options.map(({ id, name: n, says }) => ({ id, name: n, says })) })) } : {}) })) }, was: run.was, now: run.now, texts: run.texts, when: run.when, old: run.mark !== flowMark(flow), code };
}
function codeOfBoxes(places, read) {
  const out = {};
  for (const [box, ps] of places) if (ps.length) out[box] = ps.map((p) => {
    if (p.error) return { ref: p.ref, error: p.error };
    const lines = masked(read(p.path)).split("\n").slice(p.from - 1, p.to), whole = p.whole && lines.length > MAX_CODE;
    return { file: p.path, from: p.from, to: p.to, lines: lines.slice(0, whole ? 12 : MAX_CODE), more: Math.max(0, lines.length - (whole ? 12 : MAX_CODE)) };
  });
  return out;
}

// ── whether the drawing still says what the code does ──
const seenOf = (text, p) => sha(text.split("\n").slice(p.from - 1, p.to).join("\n"));
/** Say that every box was read against its code: `only`, just that one and those in it. Returns { seen, cannot: ["why"] }. */
export function pinMap(dir, repo, { only = null } = {}) {
  const file = join(dir, "map.json"), map = json(readFileSync(file, "utf8")), read = reader(repo, ""), out = { seen: 0, cannot: [] }; if (map.error) return { seen: 0, cannot: [`map.json is not JSON: ${map.error}`] };
  const places = placed(map, read);
  for (const { path, node } of boxesOf(map)) {
    if (only && path !== only && !path.startsWith(`${only}/`)) continue;
    const seen = {};
    for (const p of places.get(path)) {
      if (p.error) { out.cannot.push(`${path}, ${p.ref}: ${p.error}`); continue; }
      if (hides(p.path, read(p.path), { from: p.from, to: p.to })) { out.cannot.push(`${path}, ${p.ref}: holds a password or a key, so no hash of it is kept and a change to it is not noticed`); continue; }
      seen[p.ref] = seenOf(read(p.path), p); out.seen++;
    }
    if (Object.keys(seen).length) node.seen = seen; else delete node.seen;
  }
  writeFileSync(file, writeMap(map)); return out;
}
/** A map as text: a box or a link a line where it is short, so that a change to one is a change to a few lines. */
export function writeMap(map) {
  const put = (v, pad) => { const flat = JSON.stringify(v); if (flat === undefined) return "null"; if (typeof v !== "object" || v === null || flat.length + pad.length < 118) return flat.replace(/^\{(.*)\}$/s, "{ $1 }").replace(/^\{ {2}\}$/, "{}"); const inner = `${pad}  `; return Array.isArray(v) ? `[\n${v.map((x) => inner + put(x, inner)).join(",\n")}\n${pad}]` : `{\n${Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${inner}${JSON.stringify(k)}: ${put(x, inner)}`).join(",\n")}\n${pad}}`; };
  return `${put(map, "")}\n`;
}

/** What is wrong with a map, or with what it shows of a change: [{ level: "✗" | "△", where, msg }]. */
export function checkMap(dir, repo, { done = false } = {}) {
  const out = [], bad = (where, msg) => out.push({ level: "✗", where, msg }), note = (where, msg, hard = false) => out.push({ level: hard ? "✗" : "△", where, msg });
  const { map, before, change, walk, errors } = loadMap(dir, repo), read = reader(repo, change?.prefix.now || "");
  for (const e of errors) bad("map.json", e); if (!map) { if (!errors.length) bad("map.json", "nothing is drawn"); return out; }
  if (!map.title) bad("map.json", "a map has a title"); if (!map.nodes?.length) bad("map.json", "nothing is drawn: nodes is empty");
  for (const { path, scene } of scenesOf(map)) {
    const where = path || "the whole picture", ids = new Set(), cells = new Map();
    for (const n of scene.nodes || []) {
      const w = path ? `${path}/${n.id}` : String(n.id);
      if (!/^[a-z0-9][a-z0-9-]*$/.test(n.id || "")) bad(w, "an id is small letters, digits and dashes"); if (ids.has(n.id)) bad(w, "two boxes with this id"); ids.add(n.id);
      if (!(n.kind in KINDS)) bad(w, `kind "${n.kind}": one of ${Object.keys(KINDS).join(", ")}`);
      if (!Array.isArray(n.cell) || n.cell.length !== 2 || !n.cell.every((x) => Number.isInteger(x) && x >= 0 && x < 12)) bad(w, "cell is [column, row], each from 0"); else { const c = n.cell.join(); if (cells.has(c)) bad(w, `in the same cell as ${cells.get(c)}`); cells.set(c, n.id); }
      if (!n.name || !n.says) bad(w, "a box has a name, and says what it does"); if (String(n.says).length > MAX_SAYS) note(w, `says takes ${n.says.length} characters: over ${MAX_SAYS} is read past, so open it into smaller boxes`);
      for (const k of Object.keys(n)) if (!NODE_KEYS.includes(k)) note(w, `"${k}" is not something a box has (${NODE_KEYS.join(", ")})`);
      if (n.show) { const x = readShown(dir, n.show); if (x.error) bad(`${w}, show`, x.error); }
      if (["action", "question", "store"].includes(n.kind) && !n.at?.length && !n.inside) note(w, "names no code: say where it is, or that it is not this repo's (kind outside)", done);
    }
    if ((scene.nodes || []).length > MAX_BOXES) note(where, `${scene.nodes.length} boxes in one picture: past ${MAX_BOXES}, put some inside another`);
    for (const l of scene.links || []) if (!ids.has(l.from) || !ids.has(l.to)) bad(where, `an arrow from ${l.from} to ${l.to}: no such box in this picture`);
    for (const s of scene.stories || []) { if (!s.id || !s.name || !(s.steps?.length > 1)) bad(where, "a story has an id, a name and two or more steps"); for (const t of s.steps || []) if (!ids.has(t.at)) bad(`${where}, story ${s.id}`, `a step at ${t.at}: no such box in this picture`); }
  }
  // a drawing for every box, and none that another box could wear
  for (const [k, v] of Object.entries(map.things || {})) for (const e of readLook(v, {}, true).errors) bad(`things, ${k}`, e);
  const looks = boxesOf(map).map(({ path, node }) => ({ path, name: node.name, look: node.look ? readLook(node.look, map.things) : null })), have = looks.filter((x) => x.look);
  for (const x of have) { for (const e of x.look.errors) bad(`${x.path}, look`, e); if (!x.look.moves) note(x.path, "its drawing doesn't move: show what goes in, what happens to it and what comes out"); if (x.look.words > 14) note(x.path, `${x.look.words} words in its drawing: draw it, and leave the saying to its sentence`); }
  have.forEach((x, i) => have.slice(i + 1).forEach((y) => { const n = alike(x.look, y.look); if (n > .5) bad(`${x.path}, look`, `drawn like ${y.path} (${Math.round(n * 100)}% the same shapes): change the two round and nobody would see it. Draw what only this one does`); }));
  if (have.length < looks.length) note("map.json", `${looks.length - have.length} boxes with no drawing of their own (${looks.filter((x) => !x.look).slice(0, 6).map((x) => x.path).join(", ")}${looks.length - have.length > 6 ? ", …" : ""}): give each a \`look\``, done && !change);
  for (const { path, scene } of scenesOf(map)) for (const t of [...(scene.links || []), ...(scene.stories || []).flatMap((s) => s.steps || [])]) if (t.thing && !Object.hasOwn(map.things || {}, t.thing)) bad(path || "the whole picture", `thing "${t.thing}" is not one of the map's things`);
  for (const [box, ps] of placed(map, read)) for (const p of ps) if (p.error) bad(`${box}, at ${p.ref}`, p.error);
  const data = mapData(dir, repo);
  if (!change) {
    for (const b of data.stale) bad(b, "its code changed since it was read: read it, correct the box if it is no longer so, then `align pin <dir> --box " + b + "`");
    const unread = boxesOf(map).filter(({ node }) => node.at?.length && !node.seen).map((b) => b.path); if (unread.length) note("map.json", `${unread.length} boxes not yet read against their code (${unread.slice(0, 6).join(", ")}${unread.length > 6 ? ", …" : ""}): read each, then \`align pin\``, done);
    const res = (map.beside || []).flatMap((b) => (b.at || []).map(globOf)), out2 = (tried(() => execFileSync("git", ["-C", repo, "ls-files", "-z"], { encoding: "utf8", maxBuffer: 1 << 26 })) || "").split("\0").filter((f) => f && !data.files.includes(f) && !res.some((re) => re.test(f)));
    if (out2.length) note("map.json", `${out2.length} files in no box, and not beside the drawing: ${out2.slice(0, 10).join(", ")}${out2.length > 10 ? ", …" : ""}`);
    return out;
  }
  // a change: every line of it in the picture, and every box it touches explained
  if (!before) note("before.json", "no map at this change's base, so nothing can be shown as it was: draw the parts it touches as they were in before.json", done);
  if (data.loose.diffs.length) note("the change", `${data.loose.lines} changed lines in no box: ${[...new Set(data.loose.diffs.map((d) => d.rows.length ? `${d.file}:${d.rows.find((r) => r.t !== " ")?.n ?? d.rows.find((r) => r.t !== " ")?.o}` : d.file))].slice(0, 12).join(", ")}`, done);
  const old = new Map(boxesOf(before).map((b) => [b.path, b.node])), stops = new Map((walk?.stops || []).map((s) => [s.node, s])), all = new Set(boxesOf(map).map((b) => b.path));
  for (const s of walk?.stops || []) if (!all.has(s.node) && !old.has(s.node)) bad("walk.json", `a stop at ${s.node}: no such box`);
  const drawnNow = (n) => ["kind", "name", "short", "says", "rules", "example", "look", "show"].map((k) => n?.[k]);
  for (const p of new Set([...all, ...old.keys()])) {
    const n = boxesOf(map).find((b) => b.path === p)?.node, lines = data.change.counts[p] || 0, moved = before && !same(drawnNow(n), drawnNow(old.get(p)));
    if ((lines || moved) && !stops.get(p)?.says) note(p, `${lines ? `${lines} changed lines` : "it changed"}, and walk.json does not say what that means`, done);
    if (lines && before && !moved && n) note(p, "its code changed and its words did not: say in the walk that it does the same as before, or correct the box");
  }
  for (const n of casesIn(dir)) {
    const flow = readFlow(dir, n), f = n ? `flow-${n}.json` : "flow.json", again = `\`align record <dir>${n ? ` --case ${n}` : ""}\``, d = data.runs.find((r) => r.name === n); for (const e of checkFlow(flow)) bad(f, e);
    if (!readRun(dir, n)) note(f, `nothing recorded yet: ${again} runs it`, done); else if (d?.old) note(f, `what it runs has changed since it was recorded: ${again}`, done);
    for (const [id, c] of Object.entries(d?.code || {})) for (const side of ["was", "now"]) for (const x of c[side] || []) if (x.error) bad(`${f}, ${id}, code (${side})`, `${x.ref}: ${x.error}`);
  }
  const seen = loadChange(dir, repo); if (seen) checkChange({ change: seen }, { done, out, bad });
  return out;
}

// ── what the agent says on the page ──
const talkFile = (dir) => join(dir, "talk.jsonl");
export const readTalk = (dir) => (existsSync(talkFile(dir)) ? readFileSync(talkFile(dir), "utf8").split("\n").filter(Boolean).map((l) => tried(() => JSON.parse(l))).filter(Boolean) : []);
/** Say something on the page: `to` the number of the note it answers, `at` the box to bring the person to. */
export function sayOn(dir, { says, to = null, at = null }) { const t = { n: readTalk(dir).length + 1, when: new Date().toISOString(), says, ...(to ? { to } : {}), ...(at ? { at } : {}) }; appendFileSync(talkFile(dir), `${JSON.stringify(t)}\n`); return t; }

/** The files a map's page is made from, to look at for changes. */
export function mapFiles(dir, repo) {
  const { map, change } = tried(() => loadMap(dir, repo)) || {};
  return [...["map.json", "before.json", "walk.json", ...casesIn(dir).flatMap((n) => [n ? `flow-${n}.json` : "flow.json", n ? `run-${n}.json` : "run.json"]), "talk.jsonl", "change.json", "decisions.md"].map((f) => join(dir, f)), canonMap(repo), ...(map && !change?.head ? [...new Set(boxesOf(map).flatMap((b) => (b.node.at || []).map((r) => join(repo, placeOf(r).path))))] : []), ...(map ? boxesOf(map).filter((b) => b.node.show).map((b) => join(dir, b.node.show)) : [])];
}
/** The files of the folder a map shows, by the names it shows them by. */
export const shownBy = (dir, repo) => new Set(boxesOf(loadMap(dir, repo).map).concat(boxesOf(loadMap(dir, repo).before)).map((b) => b.node.show).filter(Boolean));

const inPage = (data) => JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const part = (f) => readFileSync(new URL(`../../templates/align/${f}`, import.meta.url), "utf8");
/** The page: templates/align/map.html with its data in it. `alone`: a file to open anywhere, with no server behind it. */
export function mapPage(template, dir, repo, { served = "", alone = false, nav = null } = {}) {
  const data = { ...mapData(dir, repo), served, alone, nav, talk: readTalk(dir) };
  if (alone) data.media = Object.fromEntries([...shownBy(dir, repo)].map((f) => [f, readShown(dir, f)]).filter(([, x]) => !x.error && x.size <= MAX_SHOWN && !x.type.startsWith("text/html")).map(([f, x]) => [f, `data:${x.type.split(";")[0]};base64,${readFileSync(x.path).toString("base64")}`]));
  const name = data.change ? data.walk?.title || data.change.title || data.change.branch || "What changed" : data.map.title;
  const fonts = alone ? '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap">' : "";
  return template.replace("<!--TITLE-->", () => esc(name)).replace("<!--FONTS-->", () => fonts).replace("/*RUN_CSS*/", () => part("run.css")).replace("/*RUN_JS*/", () => part("run.js")).replace("/*DATA*/", () => inPage(data));
}
/** What `align map` starts a repo's map from. */
export const NEW_MAP = (title) => writeMap({ title, says: "What this is for, in one sentence.", nodes: [], links: [], stories: [], beside: [{ name: "Tests", at: ["test/**", "tests/**", "**/*.test.*", "**/*.spec.*"] }, { name: "Docs", at: ["**/*.md"] }] });

/** The swap test: a map's drawings without their names, in another order, beside the names in an order of their own,
 *  so a reader who has seen neither can match them. A drawing they put with another step is one that step could have
 *  had. { count, html, key: { A: name } }. `at`: only the steps inside that box ("" is the outermost picture). */
export function quiz(template, dir, repo, { at = null } = {}) {
  const { map, errors } = loadMap(dir, repo); if (!map) return { count: 0, errors };
  const all = boxesOf(drawn(map)).filter((b) => b.node.look && (at === null || b.in === at)), order = (salt) => [...all].sort((a, b) => sha(salt + a.path).localeCompare(sha(salt + b.path)));
  const pics = order("pictures"), id = (i) => (i < 26 ? "" : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26)), text = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const style = template.match(/<style>[\s\S]*?<\/style>/)?.[0] || "", motion = template.split("// <motion>")[1]?.split("// </motion>")[0] || "";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Which drawing is which step?</title>${style}
<style>html,body{height:auto;overflow:auto;display:block}body{max-width:1180px;margin:0 auto;padding:24px}.pics{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:22px;margin:24px 0}.pics button{border:1px solid var(--line);background:none;padding:12px;text-align:left;font:700 18px var(--sans);color:var(--ink)}ol{columns:260px;padding-left:28px}li{margin:0 0 8px}</style></head><body>
<h1>Which drawing is which step?</h1><p>Each drawing belongs to one of the steps below. Tap a drawing to see it move.</p>
<div class="pics">${pics.map((b, i) => `<button type="button"><svg class="lk" viewBox="0 0 200 130">${b.node.look}</svg>${id(i)}</button>`).join("")}</div>
<ol>${order("names").map((b) => `<li>${text(b.node.name)}</li>`).join("")}</ol>
<script>const still = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
//${motion}
for (const b of document.querySelectorAll(".pics button")) { const l = b.querySelector(".lk"); rest(l); b.addEventListener("click", () => act(l, 0)); }</script></body></html>`;
  return { count: all.length, html, key: Object.fromEntries(pics.map((b, i) => [id(i), b.node.name])), errors };
}
