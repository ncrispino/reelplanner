// ── a real run ── what was recorded on each side of the change, step by step (lib/align-run.mjs). Nothing here is drawn by
// hand: a file comes or goes because it did, and a line is typed because it was.
S.case = 0; if (D.runs?.[0]?.was) S.side = "was";   // a change is seen from what was wrong
const live = () => !!D.runs?.length && !S.at && S.live !== false, R = () => D.runs[Math.min(S.case, D.runs.length - 1)], rside = () => (S.side === "was" && R().was ? "was" : "now"), pick2 = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v[rside()] : v);
const inOf = (s) => pick2(s?.in), sideName = (side) => R().flow.sides?.[side] || (side === "was" ? "Before" : "After");
S.i = 0; S.told = false; let rt = [], typed = 0;
const pic = (s) => (/^data:image\/(?:jpeg|webp);base64,[\w+/=]+$/.test(s || "") ? s : ""), kb = (n) => (n < 1000 ? `${n} B` : n < 1e6 ? `${Math.round(n / 1000)} KB` : `${(n / 1e6).toFixed(1)} MB`), shotAt = (side, i) => { for (let k = i; k >= 0; k--) if (R()[side].steps[k].url) return R()[side].steps[k]; return null; };
const stateAt = (side, i) => (i < 0 ? R()[side].start : R()[side].steps[i].panes), plainKey = (v) => JSON.stringify(v ?? null).replace(/-[0-9a-f]{8}\b/g, "");
/** What a pane held on the other side at this step, in a few words. */
function otherly(p, i) {
  const side = rside() === "was" ? "now" : "was", s = R()[side].steps[i], v = stateAt(side, i)[p.id], cut = (t) => (t.length > 34 ? `${t.slice(0, 32).trim()}…` : t);
  if (p.kind === "page") { const x = shotAt(side, i); return !x ? "not opened" : x.status === 200 ? "the page" : `"${cut(x.text.split("\n")[0])}"`; }
  if (p.kind === "files") return v?.files.length ? plural(v.files.length + v.more, "file") : "nothing in it"; if (p.kind === "list") return `${v?.total || 0} in it`; if (p.kind === "facts") { const lost = v?.rows.some(([, x]) => { const to = leads(x, i, side); return to && !to.there; }); return !v ? "not running" : lost ? "nothing to send" : cut(v.rows.at(-1)?.[1] || ""); }
  return `${plural(s.out?.length || 0, "line")} printed`;
}
/** Whether a pane is not the same before the change as after it, at this step. */
function differs(p, i) {
  if (!R().was) return false; const a = "was", b = "now";
  if (p.kind === "terminal") { const f = (s) => plainKey([R()[s].steps[i].out?.map((l) => l.replace(/pid \d+/g, ""))]); return f(a) !== f(b); }
  if (p.kind === "page") { const x = shotAt(a, i), y = shotAt(b, i); return !!x !== !!y || (x && (x.status !== y.status || x.text !== y.text)); }
  return plainKey(stateAt(a, i)[p.id]) !== plainKey(stateAt(b, i)[p.id]);
}
const ICON = { d: '<svg viewBox="0 0 16 16"><path d="M1.500 13V3h5l1.500 2h6.500v8z"/></svg>', f: '<svg viewBox="0 0 16 16"><path d="M3 1.500h6.500L13 5v9.500H3zM9.500 1.500V5H13"/></svg>' };
/** A folder's first rows: one level, below what every file shares. */
function level(files, at = "") {
  const rows = new Map(); for (const [p, size, t, age] of files) { if (at && !p.startsWith(`${at}/`)) continue; const rest = at ? p.slice(at.length + 1) : p, k = rest.split("/")[0], dir = rest.includes("/"), r = rows.get(k) || { name: k, path: at ? `${at}/${k}` : k, dir, n: 0, size: 0, t, age: 0 }; r.n++; r.age = Math.max(r.age, age || 0); r.size += size; rows.set(k, r); }
  return [...rows.values()].sort((a, b) => b.dir - a.dir || a.name.localeCompare(b.name));
}
const shared = (files) => { let at = ""; for (;;) { const l = level(files, at); if (l.length !== 1 || !l[0].dir) return at; at = l[0].path; } };
const folder = (v) => v || { there: false, files: [], more: 0 }, S_open = {};
function filesHtml(p, i, moved) {
  const a = folder(moved ? stateAt(rside(), i - 1)[p.id] : null), b = folder(stateAt(rside(), i)[p.id]), src = b.files.length ? b.files : moved ? a.files : [], at = S_open[p.id] && src.some((f) => f[0].startsWith(`${S_open[p.id]}/`)) ? S_open[p.id] : shared(src);
  const now_ = level(b.files, at), had = new Set(level(a.files, at).map((r) => r.name)), gone = moved ? level(a.files, at).filter((r) => !now_.some((x) => x.name === r.name)) : [], root = shared(src);
  const row = (r, k, c) => `<button type="button" class="${c}" style="animation-delay:${k * 60}ms" data-file="${esc(p.id)}" data-path="${esc(r.path)}" ${r.dir ? "data-dir" : ""}>${ICON[r.dir ? "d" : "f"]}<span>${esc(r.name)}${r.dir ? "/" : ""}</span><small>${p.ages ? `<em class="${r.age > p.ages ? "old" : ""}">${r.age ? `unread for ${plural(r.age, "day")}` : "read today"}</em>` : `${r.dir ? `${plural(r.n, "file")}, ` : ""}${kb(r.size)}`}</small></button>`;
  return `<div class="fl">${at ? `<p class="path">${at !== root ? `<button type="button" class="t" data-file="${esc(p.id)}" data-path="${esc(at.split("/").slice(0, -1).join("/"))}" data-dir>← </button>` : ""}${esc(at)}/</p>` : ""}${now_.map((r, k) => row(r, k, moved && !had.has(r.name) ? "come" : "")).join("")}${gone.map((r, k) => row(r, k, "leave")).join("")}${b.files.length ? "" : `<p class="nothing">${gone.length ? `${plural(a.files.length, "file")} gone.` : b.there ? "Empty." : "This folder isn't there."}</p>`}</div>`;
}
/** Which pane's folder a path is in, and whether what it names is still there. */
function leads(path, i, side = rside()) { for (const p of R().flow.panes) if (p.kind === "files") { const root = p.path.replace("$HOME", "~"); if (path === root || path.startsWith(`${root}/`)) { const rest = path.slice(root.length + 1); return { p, there: folder(stateAt(side, i)[p.id]).files.some((f) => f[0].startsWith(rest)) }; } } return null; }
function paneHtml(p, i, moved) {
  const side = rside(), s = R()[side].steps[i], st = R().flow.steps[i], next = R().flow.steps[i + 1], on = inOf(st) === p.id, v = stateAt(side, i)[p.id]; let body = "", head = "", say = p.says ? `<span class="q">${esc(p.says)}</span>` : "";
  if (p.kind === "terminal") {
    const lines = []; for (let k = 0; k <= i; k++) { const x = R()[side].steps[k], f = R().flow.steps[k]; if (!x.cmd || (f.types || inOf(f)) !== p.id) continue; const other = R()[side === "was" ? "now" : "was"]?.steps[k].out || [], bare = (l) => l.replace(/pid \d+/, "").replace(/(~|\$TMPDIR)\/\S+/g, ""); lines.push(`<div class="tl c ${k < i ? "past" : ""}" ${k === i ? "data-typed" : ""}>${esc(x.cmd)}</div>`, ...(x.out.length ? x.out.map((l) => `<div class="tl o ${k < i ? "past" : ""} ${k === i && R().was && !other.some((o) => bare(o) === bare(l)) ? "x" : ""}">${esc(l)}</div>`) : ['<div class="tl nil">prints nothing</div>'])); if (x.code) lines.push(`<div class="tl nil">ended with ${esc(x.code)}</div>`); if (x.cut) lines.push(`<div class="tl nil">and ${x.cut} more lines</div>`); }
    body = lines.join("");
  } else if (p.kind === "page") {
    const x = shotAt(side, i), fresh = on; body = !x ? '<div class="none">Not opened yet</div>' : `<button type="button" data-shot="${i}" aria-label="Make it bigger"><img src="${pic(fresh && x.film && !still() ? x.film : x.shot)}" alt="${esc(x.text.slice(0, 300))}"></button>`;
    head = x ? `<div class="url"><b>${esc(x.url.replace(/^https?:\/\//, ""))}</b>${x.status === 200 ? "" : `<i>${x.status || "no answer"}</i>`}</div>` : "";
  } else if (p.kind === "files") { body = filesHtml(p, i, moved); const f = folder(v); say = `<span class="q">${f.files.length ? `${plural(f.files.length + f.more, "file")}<i>, ${kb(f.files.reduce((n, x) => n + x[1], 0))}</i>` : "0 files"}</span>`; }
  else body = v ? `<dl class="fx" style="margin:0">${v.rows.map(([k, x]) => { const to = leads(x, i); return `<div><dt>${esc(k)}</dt><code class="${to ? `to ${to.there ? "" : "lost"}` : ""}">${esc(x)}</code></div>${to && !to.there ? '<div><span class="why">Nothing is there any more</span></div>' : ""}`; }).join("")}</dl>` : '<div class="fx"><span class="q">Not running yet</span></div>';
  if (p.kind === "list") { const was_ = new Set(((i ? stateAt(side, i - 1) : R()[side].start)[p.id]?.rows || []).map((r) => r.join("\n"))), first = new Set((R()[side].start[p.id]?.rows || []).map((r) => r.join("\n"))), rows = (v?.rows || []).slice().reverse(); body = rows.length ? `<ol class="ls">${rows.map((r, k) => { const id = r.join("\n"); return `<li><button type="button" data-row="${esc(p.id)}" data-k="${k}" class="${first.has(id) ? "" : "added"} ${moved && !was_.has(id) ? "come" : ""}" style="animation-delay:${(rows.length - k) % 5 * 160}ms"><small>${esc(r[0])}</small>${r[1] && r[1].slice(0, 60) !== (r[2] || "").slice(0, 60) ? `<span>${esc(r[1])}</span>` : ""}<b>${esc(r[2] || r[1] || "")}</b></button></li>`; }).join("")}</ol>` : '<div class="fx"><span class="q">Nothing in it yet</span></div>'; say = `<span class="q">${v?.total || 0} in it</span>`; }
  if (p.kind === "facts" && v && v.up !== undefined) say = `<span class="up ${v.up ? "" : "off"}">${v.up ? "Running" : "Stopped"}</span>`;
  if (p.kind === "page") { const x = shotAt(side, i); if (x && x.status !== 200 && x.text) body = body.replace("</button>", "</button>") + `<p class="itsays">It says: ${esc(x.text.replace(/\s*\n+\s*/g, " "))}</p>`; }
  const d = p.choice && D.decisions.find((c) => c.id === p.choice), e = st.choice && inOf(st) === p.id && D.decisions.find((c) => c.id === st.choice), tag = [d, e].filter(Boolean).map((c) => `<button type="button" class="call ${open(c) ? "" : "ok"}" data-call="${esc(c.id)}" aria-label="A choice the agent made: ${esc(c.id)}">${esc(c.id)}</button>`).join("");
  const alive = on || st.types === p.id || inOf(next) === p.id || (moved && plainKey(stateAt(side, i - 1)[p.id]) !== plainKey(v));
  return `<section class="pane ${p.kind} ${on ? "on" : ""} ${alive ? "" : "shut"}" data-pane="${esc(p.id)}" style="grid-area:${esc(p.id)}"><h3><span>${esc(p.name)}</span>${p.kind !== "terminal" && differs(p, i) ? `<em class="diffs" style="font-style:normal">${esc(sideName(side === "now" ? "was" : "now").toLowerCase())}: ${esc(otherly(p, i))}</em>` : ""}${say}${tag}</h3>${head}<div class="in">${body}</div>${inOf(next) === p.id ? `<button type="button" class="do" data-step="${i + 1}">${esc(pick2(next.press) || next.name)}</button>` : ""}</section>`;
}
/** The desk at a step. `moved`: it was just taken, so what it changed is seen to change. */
function desk(moved = false) {
  rt.forEach(clearTimeout); rt = []; const f = R().flow, i = (S.i = Math.min(S.i, f.steps.length - 1)), d = $("desk"), a = f.desk?.areas || f.panes.map((p) => p.id), fast = still() || !moved;
  d.style.gridTemplateAreas = a.map((r) => `"${r}"`).join(" "); d.style.gridTemplateColumns = `repeat(${a[0].split(/\s+/).length},minmax(0,1fr))`; d.style.gridTemplateRows = a.map((_, k) => `minmax(0,${f.desk?.rows?.[k] || 1}fr)`).join(" ");
  d.innerHTML = f.panes.map((p) => paneHtml(p, i, moved)).join("");
  inkOnDesk(); d.querySelectorAll(".pane.terminal .in").forEach((e) => (e.scrollTop = 1e6));
  const cmd = d.querySelector("[data-typed]"), press = d.querySelector(".do");
  if (!fast && cmd) {   // typed as it was, then what it printed
    const t = cmd.textContent, out = []; for (let e = cmd.nextElementSibling; e; e = e.nextElementSibling) { out.push(e); e.style.visibility = "hidden"; } cmd.textContent = ""; const n = Math.max(1, Math.ceil(t.length / 28)); if (press) press.hidden = true;
    for (let k = 1; k * n < t.length + n; k++) rt.push(setTimeout(() => { cmd.textContent = t.slice(0, k * n); }, k * 26)); out.forEach((e, k) => rt.push(setTimeout(() => { e.style.visibility = ""; }, 900 + k * 260))); rt.push(setTimeout(() => { if (press) press.hidden = false; }, 1100 + out.length * 260));
  }
  if (moved && narrow()) { const e = d.querySelector(".pane.on"); if (e) { const r = e.getBoundingClientRect(), hi = 64; if (r.top < hi || r.bottom > innerHeight - $("run").offsetHeight) scrollTo({ top: scrollY + r.top - hi, behavior: still() ? "auto" : "smooth" }); } }
}
function toStep(i, auto = false) { const n = R().flow.steps.length; i = Math.max(0, Math.min(n - 1, i)); const on = i === S.i + 1; S.i = i; S.told = true; S.sel = null; S.page = null; S.target = null; S.auto = auto; desk(on); steps(); words(); $("words").scrollTop = 0; foot(); clearTimeout(clock); clock = null;
  if (auto) { if (i < n - 1) clock = setTimeout(() => toStep(i + 1, true), 3600 + pick2(R().flow.steps[i].says).split(/\s+/).length * 230 + (R()[rside()].steps[i].film ? 2500 : 0)); else S.auto = false; steps(); } }
const sides_ = () => ["was", "now"].map((x) => `<button type="button" data-side="${x}" aria-pressed="${rside() === x}">${esc(sideName(x))}</button>`).join("");
function steps() {
  const f = R().flow, s = f.steps[S.i], r = $("run"), end = S.i === f.steps.length - 1; r.hidden = false; document.body.classList.remove("playing");
  r.innerHTML = `<div class="steps">${f.steps.map((x, k) => `<button type="button" data-step="${k}" class="${k < S.i ? "did" : ""}" ${k === S.i ? 'aria-current="step"' : ""} aria-label="${k + 1}. ${esc(x.name)}"><small>${esc(x.when || "")}</small>${esc(x.name)}</button>`).join("")}</div><p aria-live="polite">${esc(pick2(s.says))}</p>${R().was ? `<div class="seg mini">${sides_()}</div>` : ""}<div class="row"><button type="button" class="b" data-step="${S.i - 1}" ${S.i ? "" : "disabled"} aria-label="The step before">←</button><button type="button" class="b go" data-auto>${S.auto ? "Pause" : end ? "Again" : "Play"}</button><button type="button" class="b" data-step="${S.i + 1}" ${end ? "disabled" : ""} aria-label="The next step">→</button></div>`;
}
function stepHtml() {
  const f = R().flow, s = f.steps[S.i], side = rside(), other = side === "now" ? "was" : "now", o = s.says?.[other], code = R().code[s.id]?.[side] || [], ds = [s.choice, f.panes.find((p) => p.id === inOf(s))?.choice].map((c) => c && D.decisions.find((d) => d.id === c)).filter(Boolean);
  const src = code.map((c) => (c.error ? "" : `<div class="src"><p>${esc(c.file)}</p>${c.lines.map(([n, t, h]) => `<div class="${h ? "new" : ""}"><i>${n}</i><pre>${esc(t) || " "}</pre></div>`).join("")}${c.more ? `<p>and ${c.more} more lines</p>` : ""}</div>`)).join("");
  return `<p class="q">${S.i + 1} of ${f.steps.length}${s.when ? `, ${esc(s.when.toLowerCase())}` : ""}</p><h2>${esc(s.name)}</h2>${o && R().was ? `<div class="ofside"><h4>${R().flow.sides ? esc(sideName(other)) : other === "was" ? "Before the change" : "After the change"}</h4><p>${md(o)}</p><button type="button" class="t" data-side="${other}">Show me that</button></div>` : ""}${ds.map(decHtml).join("")}${src ? `<h3>The code that did it</h3>${src}${code.some((c) => c.lines?.some((l) => l[2])) ? `<p class="q" style="margin-top:6px">Lines this change ${side === "now" ? "wrote" : "took out"} are marked.</p>` : ""}` : ""}<h3>${D.change ? "The whole change" : "All of it"}</h3><ul class="plain">${D.change ? "<li><button type=\"button\" data-whole>What it changes, and every line of it</button></li>" : ""}<li><button type="button" data-map>${D.change ? "Where this sits in the code" : "The parts, drawn, down to the code"}</button></li></ul><p class="q" style="margin-top:14px">This is a recording. ${R().was ? (R().flow.sides ? `"${esc(sideName("was"))}" and "${esc(sideName("now"))}" were` : "The code before the change and the code after it were") : "The code was"} ${R().was ? "each " : ""}run from an empty home folder, and this is what happened.${f.note ? ` ${esc(f.note)}` : ""}</p>`;
}
function sheet(title, html) { document.getElementById("sheet")?.remove(); const e = document.createElement("div"); e.id = "sheet"; e.innerHTML = `<div role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3><span>${esc(title)}</span><button type="button" class="b" data-shut>Close</button></h3><div class="body">${html}</div></div>`; document.body.append(e); e.querySelector("[data-shut]").focus(); }
/** A press on the desk; true when it was one. */
function onDesk(t, d) {
  if (d.shut !== undefined) { $("sheet").remove(); return true; } if (!D.runs?.length) return false;
  if (d.step !== undefined) { toStep(Number(d.step)); return true; }
  if (d.case !== undefined) { S.case = Number(d.case); S.i = 0; S.told = true; S.page = null; S.auto = false; clearTimeout(clock); if (R().was) S.side = "was"; render(); return true; }
  if (d.auto !== undefined) { if (S.auto) { S.auto = false; clearTimeout(clock); clock = null; steps(); } else toStep(S.i === R().flow.steps.length - 1 ? 0 : S.i + 1, true); return true; }
  if (d.call) { const c = D.decisions.find((x) => x.id === d.call); S.page = "call"; S.called = c.id; words(); foot(); if (narrow()) $("words").scrollIntoView({ behavior: "smooth" }); return true; }
  if (d.back !== undefined) { S.page = null; words(); foot(); return true; }
  if (d.whole !== undefined) { S.told = false; words(); $("words").scrollTop = 0; return true; }
  if (d.map !== undefined) { S.live = false; S.auto = false; clearTimeout(clock); render(); scrollTo(0, 0); return true; } if (d.desk !== undefined) { S.live = true; hush(); S.at = ""; S.sel = null; render(); return true; }
  if (d.shot !== undefined) { const x = shotAt(rside(), Number(d.shot)); sheet(x.url, `<img src="${pic(x.shot)}" alt="${esc(x.text)}">`); about(`the page at "${R().flow.steps[S.i].name}"`); return true; }
  if (d.row) { const v = stateAt(rside(), S.i)[d.row], r = v.rows.slice().reverse()[d.k], p = R().flow.panes.find((x) => x.id === d.row); sheet(`${p.name}: ${r[0]}`, `<div style="padding:16px 18px">${r.slice(1).map((x, k) => `<p class="${k ? "lead" : "q"}" style="margin-bottom:8px">${esc(x)}</p>`).join("")}</div>`); about(`${r[0]} in ${p.name.toLowerCase()}`); return true; }
  if (d.file) { const p = R().flow.panes.find((x) => x.id === d.file), v = folder(stateAt(rside(), S.i)[p.id]); if (t.classList.contains("leave") && d.dir !== undefined) return true; if (d.dir !== undefined) { S_open[p.id] = d.path; const e = document.querySelector(`[data-pane="${CSS.escape(p.id)}"] .in`); e.innerHTML = filesHtml(p, S.i, false); return true; } const f = v.files.find((x) => x[0] === d.path) || (S.i && folder(stateAt(rside(), S.i - 1)[p.id]).files.find((x) => x[0] === d.path)); if (!f) return true; sheet(f[0], f[2] ? `<pre>${esc(R().texts[f[2]])}</pre>` : `<p class="none">${kb(f[1])}. Not text, so its contents weren't kept.</p>`); about(f[0]); return true; }
  return false;
}
function about(label) { S.target = { p: null, label: `${label}${sideSaid()}` }; foot(); $("acts").hidden = true; }
const sideSaid = () => (!R().was ? "" : R().flow.sides ? `, "${sideName(rside())}"` : `, ${rside() === "was" ? "before" : "after"} the change`), stepName = () => `"${R().flow.steps[S.i].name}"${sideSaid()}`;
function callHtml() { const d = D.decisions.find((x) => x.id === S.called); return `<button type="button" class="t" data-back>← Back</button>${d ? decHtml(d) : ""}`; }
/** The person's ink on the desk: kept as shares of its width and height, with the step it was drawn at. */
function inkOnDesk() {
  const d = $("desk"), r = d.getBoundingClientRect(), W = r.width, H = d.scrollHeight, here = stepKey(), path = (ps) => `M${ps.map(([x, y]) => [x * W, y * H]).join("L")}`; $("dink")?.remove();
  const e = document.createElementNS("http://www.w3.org/2000/svg", "svg"); e.id = "dink"; e.setAttribute("viewBox", `0 0 ${W} ${H}`); e.innerHTML = [...N.filter((x) => x.ink && x.step === here).map((x) => x.ink), ...(S.ink ? [S.ink] : [])].map((ps) => `<path class="ink" d="${path(ps)}"/>`).join("") + '<path class="ink" id="dwet"/>'; d.append(e); d.classList.toggle("pen", S.tool === "pen");
}
async function deskPhoto(x) {
  const d = $("desk"), r = d.getBoundingClientRect(), c = document.createElement("canvas"), g = c.getContext("2d"), H = d.scrollHeight; c.width = r.width; c.height = H; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, H); g.font = "600 14px sans-serif";
  for (const e of d.querySelectorAll(".pane")) { const q = e.getBoundingClientRect(), X = q.left - r.left, Y = q.top - r.top, im = e.querySelector("img"); g.strokeStyle = g.fillStyle = "#141412"; g.lineWidth = 1.5; if (im) { const b = im.getBoundingClientRect(); try { await im.decode(); g.drawImage(im, 0, 0, im.naturalWidth, Math.min(im.naturalHeight, im.naturalWidth * b.height / b.width), b.left - r.left, b.top - r.top, b.width, b.height); } catch {} } g.strokeRect(X, Y, q.width, q.height); g.fillText(e.querySelector("h3 span").textContent, X + 12, Y + 24); g.font = "12px monospace"; e.querySelectorAll(".tl,.fl button,.fx div").forEach((l) => { const b = l.getBoundingClientRect(); if (b.bottom < q.bottom && b.top > q.top) g.fillText(l.textContent, b.left - r.left, b.top - r.top + 14, b.width); }); g.font = "600 14px sans-serif"; }
  g.strokeStyle = "#1a5cff"; g.lineWidth = 4; g.lineCap = "round"; g.stroke(new Path2D(`M${x.ink.map(([a, b]) => [a * c.width, b * H]).join("L")}`)); return c.toDataURL("image/png");
}
{ const d = $("desk"); let ps = null, id = 0; const at = (e) => { const r = d.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / d.scrollHeight]; };
  d.addEventListener("pointerdown", (e) => { if (S.tool !== "pen" || e.button) return; e.preventDefault(); ps = [at(e)]; id = e.pointerId; });
  addEventListener("pointermove", (e) => { if (!ps || e.pointerId !== id) return; ps.push(at(e)); const r = d.getBoundingClientRect(); $("dwet")?.setAttribute("d", `M${ps.map(([x, y]) => [x * r.width, y * d.scrollHeight]).join("L")}`); });
  addEventListener("pointercancel", () => { ps = null; });
  addEventListener("pointerup", (e) => { if (!ps || e.pointerId !== id) return; const all = ps; ps = null; if (all.length < 4) return; const r = d.getBoundingClientRect(), every = Math.ceil(all.length / 400), xs = all.map((p) => p[0] * r.width + r.left), ys = all.map((p) => p[1] * d.scrollHeight + r.top), inside = (q) => xs.some((x, i) => x > q.left && x < q.right && ys[i] > q.top && ys[i] < q.bottom), mid = (q) => { const x = (q.left + q.right) / 2, y = (q.top + q.bottom) / 2; return x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys); };
    // what is under it: the lines it goes round or through, else the panes
    const rows = [...d.querySelectorAll(".tl,.fl button,.fx div")].filter((l) => { const q = l.getBoundingClientRect(); return q.height && (mid(q) || inside(q)); }).map((l) => (l.querySelector(".fl span") || l).innerText.replace(/\s+/g, " ").trim().slice(0, 60)), panes = [...d.querySelectorAll(".pane")].filter((q) => inside(q.getBoundingClientRect())).map((q) => q.querySelector("h3 span").textContent);
    S.ink = all.filter((_, i) => i % every === 0 || i === all.length - 1); S.target = { p: null, label: `your mark on ${rows.length && rows.length < 4 ? rows.join(", ") : panes.join(" and ") || "the desk"}, at ${stepName()}` }; S.tool = null; S.told = true; top(); inkOnDesk(); foot(); $("state").textContent = "What about it?"; $("say").focus({ preventScroll: true }); });
}
/** The code a step stands on, for a note made at it. */
const stepKey = () => `${R().name}|${R().flow.steps[S.i].id}/${rside()}`, atStep = (k) => { const [c, id, side] = k.split(/[|/]/), n = Math.max(0, D.runs.findIndex((r) => r.name === c)); return { case: n, side, i: Math.max(0, D.runs[n].flow.steps.findIndex((s) => s.id === id)) }; };
function codeAt(step) { if (!step || !D.runs?.length) return ""; const { case: n, side, i } = atStep(step), c = D.runs[n].flow.steps[i]?.code; return ((Array.isArray(c) ? c : c?.[side]) || []).join(" ").slice(0, 900); }
