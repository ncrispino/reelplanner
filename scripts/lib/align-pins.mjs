// Where the lines a record names are now (issue #57). A record says `src/a.js:9-10`; the file is edited, and those
// numbers are other code. `align pin` writes beside each name what it was pinned to, and from that a later look can
// say one of: the same lines are where they were; they are somewhere else in the file (their numbers can follow
// them); they are not there; or it cannot be told, which is said and never guessed.
//
// A pin is text that holds hashes and never the code:
//   src/a.js:9-10.<the lines>.<k + k lines before>.<k + k lines after>.<the file>.<copies>.<twins>.<B>.<A>.<sum>
// The lines before and after are the nearest three with a word in them (k: how many there were; a line of braces
// says nothing of where it is). copies: how many places in the file held the pinned lines; twins: how many of those
// had the same lines around them; B and A: how many places had those lines before, and after. sum: of the pin itself,
// so a damaged one is not read. A whole file's is src/a.js:all.<the file>.<sum>.
//
// What a pin shows is that the named lines are the same, and that enough of the three lines on each side is to tell
// which they are. It does not show that the function they are in, or anything further off, is as it was.
import { createHash } from "node:crypto";
import { privateIn, maskOf, SECRETS } from "./explainer.mjs";

/** Text with what must not be put on a screen someone else's model watches masked: keys, passwords, email addresses. */
export function masked(text) {
  let out = text;
  for (let i = 0; i < 20; i++) {
    const hit = privateIn(out).find((p) => !p.what.startsWith("a path") && out.includes(p.found));
    if (!hit) break;
    out = out.split(hit.found).join(maskOf(hit.found));
  }
  return out;
}

const sha = (s, n = 12) => createHash("sha1").update(s).digest("hex").slice(0, n), NEAR = 3, HIDDEN = "\u0000";
const RANGE = /^(.+):(\d+)-(\d+)\.([0-9a-f]{12})\.([0-3])([0-9a-f]{12})\.([0-3])([0-9a-f]{12})\.([0-9a-f]{12})\.(\d+)\.(\d+)\.(\d+)\.(\d+)$/, WHOLE = /^(.+):all\.([0-9a-f]{12})$/;

/**
 * Whether a line holds a key or a password itself. A pin is committed, and a hash of a short secret can be guessed
 * back, so such a line is never hashed, and lines that hold one cannot be pinned. The page's mask is wider than this:
 * it also covers `token = readCookie(req)`, where what follows the = is code. In a source file a password is in
 * quotes (or in a comment), so there an unquoted one is code: it is hashed as it is, and an edit to it is seen.
 */
const SOURCE = /\.(?:[cm]?[jt]sx?|py|rb|go|rs|java|kts?|swift|c|h|cc|cpp|hpp|cs|php|scala|lua|dart|exs?|clj|vue|svelte)$/i;
export function holdsSecret(line, path) {
  return SECRETS.some(([what, re]) => {
    if (what !== "a password" || !SOURCE.test(path)) return re.test(line);
    return [...line.matchAll(new RegExp(re.source, "gi"))].some((m) => /[=:]\s*["']/.test(m[0]) || /(?:^|\s)(?:\/\/|#|\*|--)\s/.test(line.slice(0, m.index + 1)));
  });
}

// A file is looked at twice a second while its page is served, so what was worked out for the last few is kept, by
// path and text.
const files = new Map();
function fileOf(path, text) {
  const key = `${path}\n${sha(text, 40)}`; let f = files.get(key);
  if (!f) {
    const lines = text.split("\n"); if (lines.at(-1) === "") lines.pop();
    f = { lines: lines.map((l) => holdsSecret(l, path) ? HIDDEN : l), at: new Map(), said: new Map(), telling: [], upTo: [0] };
    // telling: the lines with a word in them; upTo[i]: how many of them there are in the first i lines
    f.lines.forEach((l, i) => { if (l === HIDDEN || /[\p{L}\p{N}_]/u.test(l)) f.telling.push(l); f.upTo[i + 1] = f.telling.length; });
    f.hash = sha(f.lines.join("\n"));
    if (files.size > 60) files.clear();
    files.set(key, f);
  }
  return f;
}
/** The first line of each place in the file that holds `n` lines hashing to `hash`. */
function places(f, n, hash) {
  if (!f.at.has(n)) {
    const m = new Map();
    for (let i = 0; i + n <= f.lines.length; i++) { const h = sha(f.lines.slice(i, i + n).join("\n")); m.has(h) ? m.get(h).push(i + 1) : m.set(h, [i + 1]); }
    f.at.set(n, m);
  }
  return f.at.get(n).get(hash) || [];
}
/** Up to `k` telling lines before line `from`, and after line `to`: { k, hash }. */
const before = (f, from, k = NEAR) => { const e = f.upTo[from - 1], t = f.telling.slice(Math.max(0, e - k), e); return { k: t.length, hash: sha(t.join("\n")) }; };
const after = (f, to, k = NEAR) => { const s = f.upTo[to], t = f.telling.slice(s, s + k); return { k: t.length, hash: sha(t.join("\n")) }; };
/** How many places in the file have those `k` telling lines, one after another. */
function held(f, { k, hash }) { let n = 0; if (k) for (let i = 0; i + k <= f.telling.length; i++) if (sha(f.telling.slice(i, i + k).join("\n")) === hash) n++; return n; }

const nameOf = (path, { from, to, whole }) => `${encodeURIComponent(path).replace(/%2F/g, "/").replace(/'/g, "%27")}:${whole ? "all" : `${from}-${to}`}`;
const sealed = (body) => `${body}.${sha(body, 6)}`;
/** A pin read: { name, body, … } or null when it is damaged, or not one of these. */
function readPin(pin) {
  const s = /^(.+)\.([0-9a-f]{6})$/.exec(pin || ""); if (!s || sha(s[1], 6) !== s[2]) return null;
  const w = WHOLE.exec(s[1]); if (w) return { name: `${w[1]}:all`, whole: true, hash: w[2] };
  const m = RANGE.exec(s[1]); if (!m) return null;
  const [copies, twins, B, A] = m.slice(10).map(Number);
  return { name: `${m[1]}:${m[2]}-${m[3]}`, rest: s[1].slice(`${m[1]}:${m[2]}-${m[3]}`.length), hash: m[4], b: { k: Number(m[5]), hash: m[6] }, a: { k: Number(m[7]), hash: m[8] }, file: m[9], copies, twins, B, A };
}

/** The pin for lines `from`-`to` of a file's text as it is now, or for the whole of it; null when they hold a secret. */
export function pinOf(path, text, at) {
  const f = fileOf(path, text), { from, to, whole } = at;
  if (hides(path, text, at)) return null;
  if (whole) return sealed(`${nameOf(path, at)}.${f.hash}`);
  const n = to - from + 1, hash = sha(f.lines.slice(from - 1, to).join("\n")), b = before(f, from), a = after(f, to), all = places(f, n, hash);
  const twins = all.filter((p) => before(f, p, b.k).hash === b.hash && after(f, p + n - 1, a.k).hash === a.hash).length;
  return sealed(`${nameOf(path, at)}.${hash}.${b.k}${b.hash}.${a.k}${a.hash}.${f.hash}.${all.length}.${twins}.${held(f, b)}.${held(f, a)}`);
}
/** The same pin for the lines' new numbers. What it knows of the code stays as it was when the code was read. */
export function renumbered(pin, path, at) { return sealed(nameOf(path, at) + readPin(pin).rest); }
/** Whether those lines hold a key or a password. */
export function hides(path, text, { from, to, whole }) { const f = fileOf(path, text); return (whole ? f.lines : f.lines.slice(from - 1, to)).includes(HIDDEN); }
/** Six characters for what those lines are now: what `pin --accept` is given, so that it accepts what was looked at. */
export const codeOf = (lines) => sha(lines.join("\n"), 6);

/**
 * Which pin is for each of the places one statement names, by path and numbers and not by order. `refs`: [{ path,
 * from, to, whole }]; `seen`: the pins written there, or null for none. For each: undefined (never pinned), the pin,
 * or { why } when pins are there that are for no place named: numbers edited by hand, a place taken out, or damage.
 */
export function matchPins(refs, seen) {
  if (seen === null || seen === undefined) return refs.map(() => undefined);
  const left = new Set(seen.split(/\s+/).filter(Boolean)), out = refs.map((r) => { const p = r.path && [...left].find((x) => readPin(x)?.name === nameOf(r.path, r)); if (p) left.delete(p); return p || undefined; });
  if (seen.trim() && !left.size) return out;
  const why = [...left].some((x) => readPin(x)) ? `it was pinned to ${[...left].map(readPin).filter(Boolean).map((p) => decodeURIComponent(p.name).replace(/:all$/, "").replace(/:(\d+)-\1$/, ":$1")).join(" and ")}, which it does not name now` : "its pin cannot be read (damaged, or from an earlier version)";
  const none = out.some((p) => !p);
  return out.map((p) => none ? p || { why } : { why });
}

/**
 * Where what was pinned is in the text now: { state, from, to, at, why, note }. `from`-`to` as the record names them.
 *   none       never pinned
 *   true       the same lines, at the same numbers
 *   moved      the same lines, at `from`-`to`
 *   changed    those lines are not in the file
 *   ambiguous  they are, at each of `at`, and that one of them is the one meant cannot be told
 *   unmatched  a pin is there, but not for these numbers, or not readable
 * `note`: true or moved, and the code beside them on one side is not what it was.
 */
export function locate(path, text, { from, to, whole }, pin) {
  if (pin === undefined) return { state: "none", from, to };
  if (pin.why) return { state: "unmatched", from, to, why: pin.why };
  const f = fileOf(path, text), key = `${from}-${to} ${pin}`;
  if (!f.said.has(key)) f.said.set(key, find(f, { from, to, whole }, readPin(pin)));
  return f.said.get(key);
}
function find(f, { from, to, whole }, p) {
  const here = { state: "true", from, to }, gone = { state: "changed", from, to };
  if (whole) return f.hash === p.hash ? here : gone;
  if (f.hash === p.file) return here;
  const n = to - from + 1, all = places(f, n, p.hash), lost = (why) => ({ state: "ambiguous", from, to, at: all, why });
  if (!all.length) return gone;
  const B = held(f, p.b), A = held(f, p.a);
  const look = all.map((at) => {
    const b = before(f, at, p.b.k).hash === p.b.hash, a = after(f, at + n - 1, p.a.k).hash === p.a.hash;
    // lines around it tell where it is only while they are in one place: a copy of a function has them too
    return { at, b, a, tells: (b && B === 1 ? p.b.k : 0) + (a && A === 1 ? p.a.k : 0) };
  });
  const found = (c) => ({ ...(c.at === from ? here : { state: "moved", from: c.at, to: c.at + n - 1 }), ...(c.b && c.a ? {} : { note: "the code beside it changed" }) });
  if (all.length === 1 && p.copies === 1) {
    const [c] = look;
    if (c.at !== from) return c.tells >= NEAR ? found(c) : lost("too little of the code around them is what it was to say they are the same ones");
    const b = c.b && B <= p.B, a = c.a && A <= p.A;
    return (b && a) || (b && p.b.k) || (a && p.a.k) ? found({ ...c, b, a }) : lost("they are at the same numbers, among different code");
  }
  // more than one, then or now: it is the one with the same code on both sides, if that told them apart when it was
  // pinned and still does, and no copy is at the old numbers
  const full = p.twins === 1 ? look.filter((c) => c.b && c.a && c.tells >= NEAR) : [];
  if (full.length === 1 && (full[0].at === from || !all.includes(from))) return found(full[0]);
  return lost(all.length > 1 ? "the same lines are in more than one place" : "there were more copies of these lines when it was pinned, and the one left may be another");
}
