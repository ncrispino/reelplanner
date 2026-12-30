// A box's drawing on the map (docs/align.md, "A drawing for every step"): `look`, SVG on a 200 by 130 ground, made from
// what that step takes in, does and gives out, so that no other step could wear it. The agent writes it, so what reaches
// the page is only what is read here: shapes and words from a list, colours by name, and movement said in words (`do`)
// that the page's own script plays. No script, link, style or picture from elsewhere can be in one.
//
//   <rect x='10' y='20' width='40' height='50' rx='4' fill='teal' do='in -40 0 0-.3; turn 20 .5-.7' pivot='30 90'/>
//   <thing name='plan' x='20' y='30' size='46'/>     one of the map's `things`: what travels, drawn once (40 by 40)
//
// Verbs, each with when it happens as parts of the whole (0-1): in x y · out x y · from x y · to x y · show · hide ·
// draw · grow [x|y] · shrink · turn degrees · spin turns · shake · blink. At rest a drawing is as it is at the end.

const TAGS = { g: [], path: ["d"], rect: ["x", "y", "width", "height", "rx"], circle: ["cx", "cy", "r"], ellipse: ["cx", "cy", "rx", "ry"], line: ["x1", "y1", "x2", "y2"], polyline: ["points"], polygon: ["points"], text: ["x", "y", "size", "anchor", "mono"], thing: ["name", "x", "y", "size"] };
const ANY = ["fill", "stroke", "sw", "dash", "opacity", "transform", "do", "pivot"];
/** The colours a drawing may use. Red, blue and yellow are the page's own: a change, the person's ink, the agent's choice. */
export const COLOURS = ["none", "ink", "ink2", "line", "soft", "paper", "teal", "teal2", "plum", "plum2", "moss", "moss2", "clay", "clay2", "slate", "slate2", "rose", "sand"];
const VERBS = { in: 2, out: 2, from: 2, to: 2, show: 0, hide: 0, draw: 0, grow: -1, shrink: 0, turn: 1, spin: 1, shake: 0, blink: 0 };
export const MAX_LOOK = 6000;
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]), plain = (s) => s.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, n) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" })[n]);
const colour = (c) => (c === "none" ? "none" : `var(--${c === "paper" ? "bg" : c})`);

/** What is wrong with a movement, or null. */
export function badDo(text) {
  for (const one of text.split(";").map((x) => x.trim()).filter(Boolean)) {
    const [verb, ...rest] = one.split(/\s+/), when = /^(?:0|1|0?\.\d+)-(?:0|1|0?\.\d+)$/.test(rest.at(-1) || "") ? rest.pop() : null;
    if (!(verb in VERBS)) return `"${verb}": a movement is one of ${Object.keys(VERBS).join(", ")}`;
    if (verb === "grow" ? rest.length > 1 || (rest[0] && !/^[xy]$/.test(rest[0])) : rest.length !== VERBS[verb] || rest.some((x) => !/^-?\d+(\.\d+)?$/.test(x))) return `"${one}": ${verb} takes ${verb === "grow" ? "x, y or nothing" : `${VERBS[verb]} number${VERBS[verb] === 1 ? "" : "s"}`}, then when (0-.4)`;
    if (when) { const [a, b] = when.split("-").map(Number); if (!(a < b)) return `"${one}": it ends before it starts`; }
  }
  return null;
}
/** A drawing read: { parts: [html], shapes: [what each is, for telling two apart], words, moves, errors }. */
export function readLook(text, things = {}, inThing = false) {
  const out = { parts: [], shapes: [], words: 0, moves: 0, errors: [] }, stack = []; let html = "", at = 0;
  const bad = (m) => { if (!out.errors.includes(m)) out.errors.push(m); };
  if (typeof text !== "string") { bad("a drawing is SVG, as text"); return out; } if (text.length > MAX_LOOK) bad(`${text.length} characters: at most ${MAX_LOOK}`);
  const flush = () => { if (!stack.length && html) { out.parts.push(html); html = ""; } };
  const re = /<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z0-9-]+\s*=\s*(?:'[^'<]*'|"[^"<]*"))*)\s*(\/?)>/g;
  const between = (s) => { const t = plain(s); if (!t.trim()) return; if (stack.at(-1)?.tag === "text") { html += esc(t); out.words += t.trim().split(/\s+/).length; out.shapes.push(`"${t.trim().toLowerCase()}"`); } else bad(`"${t.trim().slice(0, 40)}": only shapes and <text> go in a drawing`); };
  for (let m; (m = re.exec(text)); ) {
    between(text.slice(at, m.index)); at = re.lastIndex; const [, close, tag, attrs, self] = m;
    if (close) { const o = stack.pop(); if (o?.tag !== tag) { bad(`</${tag}> closes nothing`); return out; } html += o.end; flush(); continue; }
    if (!(tag in TAGS) || (inThing && tag === "thing")) { bad(`<${tag}> is not something a drawing holds (${Object.keys(TAGS).join(", ")})`); return out; }
    const a = {}; for (const [, k, q] of attrs.matchAll(/([a-zA-Z0-9-]+)\s*=\s*('[^']*'|"[^"]*")/g)) { const v = plain(q.slice(1, -1)); if (!TAGS[tag].includes(k) && !ANY.includes(k)) bad(`<${tag} ${k}>: not known here`); else a[k] = v; }
    let s = "", style = "";
    for (const [k, v] of Object.entries(a)) {
      if (k === "fill" || k === "stroke") { if (!COLOURS.includes(v)) bad(`${k} "${v}": a colour is one of ${COLOURS.join(", ")}`); else style += `${k}:${colour(v)};`; }
      else if (k === "d" || k === "points" || k === "transform") { if (!/^[a-zA-Z0-9\s,.()-]*$/.test(v)) bad(`${k} holds something that is not a shape`); else s += ` ${k}="${v}"`; }
      else if (k === "do") { const e = badDo(v); if (e) bad(e); }
      else if (k === "anchor") { if (!/^(start|middle|end)$/.test(v)) bad(`anchor "${v}": start, middle or end`); else s += ` text-anchor="${v}"`; }
      else if (k === "mono" || k === "name" || k === "pivot") continue;
      else if (k === "dash") { if (!/^[\d. ]+$/.test(v)) bad(`dash "${v}"`); else s += ` stroke-dasharray="${v}"`; }
      else if (!/^-?\d*\.?\d+$/.test(v)) bad(`${k} "${v}" is not a number`);
      else if (k === "sw") s += ` stroke-width="${v}"`; else if (k === "size") { if (tag === "text") style += `font-size:${v}px;`; } else s += ` ${k}="${v}"`;
    }
    if (a.pivot && !/^-?[\d.]+ -?[\d.]+$/.test(a.pivot)) bad(`pivot "${a.pivot}": x y`);
    if (tag === "text" && a.size && Number(a.size) < 11) bad(`text of size ${a.size}: under 11 nobody can read it on a phone`);
    const moves = a.do && !badDo(a.do); if (moves) out.moves++;
    const open = moves ? `<g data-do="${esc(a.do)}"${a.pivot ? ` style="transform-box:view-box;transform-origin:${a.pivot.split(" ").map((x) => `${x}px`).join(" ")}"` : ""}>` : "", shut = moves ? "</g>" : "";
    if (tag !== "g") out.shapes.push(tag === "thing" ? `thing ${a.name}` : `${tag} ${TAGS[tag].filter((k) => k in a).map((k) => a[k].replace(/-?\d*\.?\d+/g, (x) => String(Math.round(x / 6)))).join(" ")}`);
    if (tag === "thing") {
      const t = Object.hasOwn(things, a.name || "") ? things[a.name] : null; if (!t) bad(`thing "${a.name}": the map's things are ${Object.keys(things).join(", ") || "none yet"}`);
      html += `${open}<svg x="${Number(a.x) || 0}" y="${Number(a.y) || 0}" width="${Number(a.size) || 40}" height="${Number(a.size) || 40}" viewBox="0 0 40 40">${t ? readLook(t, {}, true).parts.join("") : ""}</svg>${shut}`; if (!self) bad("<thing/> holds nothing"); flush(); continue;
    }
    html += `${open}<${tag}${tag === "text" ? ` class="${"mono" in a ? "mono" : ""}"` : ""}${/\bdraw\b/.test(a.do || "") ? ' pathLength="1"' : ""}${s}${style ? ` style="${style}"` : ""}>`;
    if (self) { html += `</${tag}>${shut}`; flush(); } else stack.push({ tag, end: `</${tag}>${shut}` });
  }
  between(text.slice(at)); if (stack.length) bad(`<${stack.at(-1).tag}> is not closed`); return out;
}
/** How alike two drawings are, 0 to 1: the share of their shapes, words and things, by kind and place, that are the same. */
export function alike(a, b) {
  const left = [...b.shapes]; let n = 0; for (const s of a.shapes) { const i = left.indexOf(s); if (i >= 0) { left.splice(i, 1); n++; } }
  return n / Math.max(a.shapes.length, b.shapes.length, 1);
}
