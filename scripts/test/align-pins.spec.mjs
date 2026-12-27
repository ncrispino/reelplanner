// `reelplanner align pin` and `check` (issue #57): what a record says of the code keeps its place when the code moves,
// and fails when it cannot be told that it does. On a scratch repo, for each of the three ways a record names lines (a
// statement's data-at, an <rp-code>, an `at:` in align.md): unchanged code moved by lines put in or taken out above
// it is followed, on the page too, and `pin` writes the new numbers; code edited or taken out fails, `--done`
// included, and `pin` does not accept it, but shows it and the --accept that does, one place at a time; the same lines
// in two places, or alone among other code, are never guessed at; a damaged pin, or one for other numbers, is no
// clean start; an edit under the page's mask is seen; and a record with nothing pinned cannot be finished.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync, execFileSync } from "node:child_process";
import { ROOT } from "../lib/env.mjs";
import { loadAlign, mainHtml, checkAlign } from "../lib/align.mjs";

const repo = mkdtempSync(join(tmpdir(), "rp-align-pins-")), ALIGN = join(ROOT, "scripts", "align.mjs");
const run = (...a) => { const r = spawnSync(process.execPath, [ALIGN, ...a], { cwd: repo, encoding: "utf8" }); return { status: r.status, out: r.stdout + r.stderr }; };
// `check` by what it is made of, in this process: a line here asks it two or three times (align.spec runs the command)
const rp = (...a) => {
  if (a[0] !== "check") return run(...a);
  const done = a.includes("--done"), found = checkAlign(loadAlign(a[1], repo), { done }), bad = found.some((p) => p.level === "✗");
  return { status: bad ? 1 : 0, out: found.map((p) => `${p.level} ${p.where}: ${p.msg}\n`).join("") + (bad ? "✗" : `✓${done ? " · done" : ""}`) };
};
let failed = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "✓" : "✗"} ${m}${!c && x ? ` — ${x}` : ""}`); if (!c) failed++; };

const SRC = `import { save } from "./store.js";

export function send(part) {
  save(part);
  return true;
}

export function retry(part) {
  if (part.tries > 3) return null;
  wait(30);
  return send(part);
}

export function drop(part) {
  log(part);
  return true;
}
`;
const src = join(repo, "src/a.js"), put = (s) => writeFileSync(src, s), edit = (a, b) => { const s = readFileSync(src, "utf8"); if (!s.includes(a)) throw new Error(`no ${a}`); put(s.replace(a, () => b)); };
/** The --accept for each place `pin` showed. */
const accepts = (r) => [...r.out.matchAll(/--accept '([^']+)'/g)].map((m) => `--accept=${m[1]}`);
const ABOVE = "// one more line\n// and another\n";

try {
  mkdirSync(join(repo, "src")); put(SRC);
  execFileSync("git", ["init", "-q"], { cwd: repo });
  execFileSync("git", ["add", "-A"], { cwd: repo });
  execFileSync("git", ["-c", "user.email=a@example.com", "-c", "user.name=a", "commit", "-qm", "init"], { cwd: repo });

  // the three records, each about retry's two lines (9-10), as an agent writes them
  rp("canon"); rp("new", "Notes", "--html", "--date", "2026-12-18", "--slug", "free"); rp("new", "Retries", "--date", "2026-12-18", "--slug", "md");
  const fileOf = { canon: ".reelplanner/canon/page.html", free: ".reelplanner/align/2026-12-18-free/page.html", md: ".reelplanner/align/2026-12-18-md/align.md" };
  const heads = Object.fromEntries(Object.entries(fileOf).map(([k, f]) => [k, readFileSync(join(repo, f), "utf8")]));
  const dirOf = (k) => join(repo, fileOf[k], ".."), text = (k) => readFileSync(join(repo, fileOf[k]), "utf8").slice(heads[k].length), html = (k) => mainHtml(loadAlign(dirOf(k), repo));
  const body = {
    canon: (at) => `<p data-at="src/a.js:${at}">It waits, then tries again.</p>\n<p id="summary">Done.</p>\n`,
    free: (at) => `<section data-status="got-it"><h2>Wait</h2><rp-code at="src/a.js:${at}" mark="10"></rp-code></section>\n<p id="summary">Done.</p>\n`,
    md: (at) => `\n## Wait\n- said: It gives up at once.\n- code: It waits.\n- at: src/a.js:${at}\n- status: got-it\n- settled: It waits first.\n\n## Summary\nIt waits.\n`,
  };
  const set = (k, at = "9-10") => writeFileSync(join(repo, fileOf[k]), heads[k] + body[k](at));
  const KINDS = [["canon", "a statement (data-at)"], ["free", "an <rp-code>"], ["md", "an at: in align.md"]];

  for (const [k, what] of KINDS) {
    const dir = dirOf(k), fresh = (at) => { put(SRC); set(k, at); return rp("pin", dir); }, done = () => rp("check", dir, "--done");
    // nothing pinned: there is nothing to tell a move by, so it cannot be finished
    put(SRC); set(k);
    const none = done();
    ok(none.status === 1 && /not pinned/.test(none.out), `${what}: --done fails while it is not pinned`, none.out);
    const p = fresh();
    ok(p.status === 0 && rp("check", dir).status === 0 && done().status === 0, `${what}: pinned, it passes check and --done`, p.out + done().out);
    const once = text(k); rp("pin", dir);
    ok(text(k) === once, `${what}: pinning again with nothing changed writes nothing new`);

    // unchanged, moved down by an insertion
    put(ABOVE + SRC);
    const mv = done(), page = html(k);
    ok(mv.status === 0 && /△ .*src\/a\.js:9-10.*now at src\/a\.js:11-12/.test(mv.out), `${what}: lines put in above it: it is followed, and --done passes, saying where it is now`, mv.out);
    ok(k === "canon" ? /data-claim="true"[^>]*src\/a\.js:11-12/.test(page) : page.includes("lines 11–12") && page.includes('<td class="n">12</td><td class="l">  wait(30);') && !page.includes("// and another"), `${what}: the page shows the code it was about, not what is at the old numbers`, page);
    if (k === "free") ok(/<tr class="hit"><td class="n">12<\/td>/.test(page) && (page.match(/class="hit"/g) || []).length === 1, `${what}: the coloured line moves with it`, page);
    const up = rp("pin", dir);
    ok(up.status === 0 && /src\/a\.js:9-10 is now src\/a\.js:11-12/.test(up.out) && text(k).includes("src/a.js:11-12") && !/a\.js:9-10/.test(text(k)) && (k !== "free" || text(k).includes('mark="12"')) && !/△|✗/.test(done().out), `${what}: pin writes the new numbers, and check has nothing left to say`, up.out + text(k));
    // moved up, past where the file now ends
    fresh(); put(SRC.slice(SRC.indexOf("export function retry"), SRC.indexOf("  return true;\n}\n", SRC.indexOf("  log(part)"))));
    ok(done().status === 0 && /now at src\/a\.js:2-3/.test(done().out), `${what}: lines taken out above it: it is followed up, though the file is shorter than its numbers`, done().out);

    // changed
    for (const [how, change] of [["edited in place", () => edit("wait(30)", "wait(60)")], ["edited, and moved", () => put(ABOVE + SRC.replace("wait(30)", "wait(60)"))], ["a line put inside it", () => edit("  wait(30);", "  log(part);\n  wait(30);")], ["taken out", () => edit("  if (part.tries > 3) return null;\n  wait(30);\n", "")]]) {
      fresh(); change();
      const c = done(), before = text(k), again = rp("pin", dir), page2 = html(k);
      ok(c.status === 1 && /✗ .*src\/a\.js:9-10/.test(c.out) && rp("check", dir).status === 1, `${what}: ${how}: check fails, with --done and without`, c.out);
      ok(again.status === 1 && text(k) === before && done().status === 1, `${what}: ${how}: a plain pin does not accept it`, again.out);
      ok(/data-claim="stale"/.test(page2) || /class="drift"/.test(page2), `${what}: ${how}: the page says so`, page2);
    }
    fresh(); edit("wait(30)", "wait(60)");
    const look = rp("pin", dir), was = text(k);
    ok(/There now:\n +9    if \(part\.tries > 3\) return null;\n +10    wait\(60\);/.test(look.out) && look.out.includes(k === "canon" ? '"It waits, then tries again."' : k === "md" ? '"Wait"' : "code shown") && accepts(look).length === 1, `${what}: pin shows what is there now, what is said of it, and how to accept it`, look.out);
    ok(rp("pin", dir, "--changed").status === 1 && rp("pin", dir, "--accept", "src/a.js:9-10=000000").status === 1 && rp("pin", dir, "--accept", "src/a.js:1=000000").status === 1 && text(k) === was, `${what}: accepting everything, other lines than those there, or a place not named, writes nothing`);
    edit("wait(60)", "wait(90)");
    ok(rp("pin", dir, ...accepts(look)).status === 1 && text(k) === was, `${what}: lines edited again after they were shown are not accepted`);
    const taken = rp("pin", dir, ...accepts(rp("pin", dir)));
    ok(taken.status === 0 && /! accepted: src\/a\.js:9-10[\s\S]*wait\(90\)/.test(taken.out) && done().status === 0, `${what}: accepted by its code, it passes, and pin says what was accepted`, taken.out);
    fresh(); put(ABOVE + SRC.replace("wait(30)", "wait(60)"));
    writeFileSync(join(repo, fileOf[k]), heads[k] + text(k).replace("src/a.js:9-10", "src/a.js:11-12"));
    const hand = rp("pin", dir);
    ok(done().status === 1 && /was pinned to src\/a\.js:9-10/.test(done().out) && hand.status === 1 && done().status === 1, `${what}: with its numbers corrected by hand, its pin is for other lines: it fails, and a plain pin does not take it`, done().out + hand.out);
    ok(rp("pin", dir, ...accepts(hand)).status === 0 && done().status === 0 && !/9-10/.test(text(k)), `${what}: and accepted, the old pin is gone`, text(k));
    for (const [how, hurt] of [["one character of it changed", (s) => s.replace(/(9-10\.)(.)/, (_, a, c) => a + (c === "0" ? "1" : "0"))], ["cut short", (s) => s.replace(/(src\/a\.js:9-10\.[0-9a-f]{6})[^"}]*/, "$1")], ["emptied", (s) => s.replace(/(data-seen="|\{pin )[^"}]+/, "$1")], ["from an earlier version", (s) => s.replace(/(data-seen="|\{pin )[^"}]+/, "$1abcdef012345")]]) {
      fresh(); edit("wait(30)", "wait(60)"); writeFileSync(join(repo, fileOf[k]), heads[k] + hurt(text(k)));
      const h = text(k), pin1 = rp("pin", dir);
      ok(done().status === 1 && pin1.status === 1 && text(k) === h && done().status === 1, `${what}: a pin with ${how}: it fails, and a plain pin does not start afresh`, done().out + pin1.out);
    }
    fresh(); rmSync(src);
    ok(done().status === 1 && /no file src\/a\.js/.test(done().out), `${what}: its file gone: check fails`, done().out);

    // ambiguous: "return true;" is at 5 (in send) and at 16 (in drop)
    fresh("16");
    ok(done().status === 0, `${what}: lines that are in the file twice pass while the file is as it was pinned`, done().out);
    put(ABOVE + SRC);
    ok(done().status === 0 && /now at src\/a\.js:18/.test(done().out), `${what}: moved, the copy with the same code around it is the one`, done().out);
    fresh("16"); edit("  log(part);\n  return true;", "  log(part);\n  return false;");
    ok(done().status === 1 && /src\/a\.js:5\b/.test(done().out), `${what}: the one it named edited, the other copy is not taken for it`, done().out);
    fresh("9"); edit("export function drop(part) {", "export function late(part) {\n  if (part.tries > 3) return null;\n}\n\nexport function drop(part) {"); edit("export function retry(part) {\n", "export function retry(part) {\n  note(part);\n"); edit("  wait(30);\n", "  pause();\n");
    ok(done().status === 1 && /src\/a\.js:10 and src\/a\.js:16/.test(done().out), `${what}: copied, with the code around both different: check fails and names both places`, done().out);
    fresh(); put(SRC.replace("  if (part.tries > 3) return null;\n  wait(30);\n", "") + "\nexport function other(x) {\n  begin(x);\n  if (part.tries > 3) return null;\n  wait(30);\n  finish(x);\n}\n");
    ok(done().status === 1 && /too little of the code around them/.test(done().out), `${what}: the same lines in another function are not taken for it`, done().out);
    // twins: the same lines with the same code around them, one of them edited
    const twin = "  a();\n  b();\n  c();\n  step();\n  d();\n  e();\n  f();\n".repeat(2); put(twin); set(k, "11"); rp("pin", dir);
    ok(done().status === 0, `${what}: twins pass while the file is as it was pinned`, done().out);
    put(ABOVE + twin);
    ok(done().status === 1, `${what}: twins, once the file changes: not guessed at`, done().out);
  }

  // a whole file has no place to lose: any change to it is a change
  put(SRC); writeFileSync(join(repo, fileOf.md), heads.md + "\n## All\n- at: src/a.js\n\n## Summary\nx\n"); rp("pin", dirOf("md"));
  ok(rp("check", dirOf("md"), "--done").status === 0, "a whole file, pinned, passes");
  put(ABOVE + SRC); ok(rp("check", dirOf("md"), "--done").status === 1, "and fails when anything in it changes");
  // two places in one statement: one moved is followed, one changed fails the statement
  put(SRC); writeFileSync(join(repo, fileOf.canon), heads.canon + '<p data-at="src/a.js:4 src/a.js:10">x</p><p id="summary">y</p>\n'); rp("pin", dirOf("canon"));
  put(ABOVE + SRC); const two = rp("check", dirOf("canon"), "--done"); rp("pin", dirOf("canon"));
  ok(two.status === 0 && text("canon").includes('data-at="src/a.js:6 src/a.js:12"'), "a statement on two places: both are followed", two.out + text("canon"));
  edit("wait(30)", "wait(1)"); ok(rp("check", dirOf("canon")).status === 1, "and one of them changed fails it");
  // the names in one statement are told apart by what they name, not by their order
  const twoRefs = (a, seen) => `<p data-at="${a}" data-seen="${seen}">x</p><p id="summary">y</p>\n`, canonSet = (b) => writeFileSync(join(repo, fileOf.canon), heads.canon + b), C = dirOf("canon"), seenOf = () => /data-seen="([^"]*)"/.exec(text("canon"))[1];
  for (const [how, refs] of [["in front", "src/a.js:4 src/a.js:10"], ["at the end", "src/a.js:10 src/a.js:4"]]) {
    put(SRC); set("canon", "10"); rp("pin", C); const s = seenOf(); edit("wait(30)", "wait(60)"); canonSet(twoRefs(refs, s));
    const c1 = rp("pin", C);
    ok(c1.status === 1 && rp("check", C, "--done").status === 1 && accepts(c1).length === 1 && accepts(c1)[0].includes("src/a.js:10="), `another place added ${how} of one that changed: the change is still not accepted`, c1.out);
    ok(rp("pin", C, ...accepts(c1)).status === 0 && rp("check", C, "--done").status === 0, "and accepting it is enough");
  }
  // several changed: each is accepted by its own name, and the others stay
  put(SRC); canonSet('<p data-at="src/a.js:4">one</p><p data-at="src/a.js:10">two</p><p id="summary">y</p>\n'); rp("pin", C); edit("  save(part);", "  keep(part);"); edit("wait(30)", "wait(60)");
  const both = rp("pin", C), first = rp("pin", C, accepts(both)[0]);
  ok(accepts(both).length === 2 && first.status === 1 && /1 accepted, 1 left/.test(first.out) && /✗ .*src\/a\.js:10/.test(rp("check", C).out) && !/src\/a\.js:4/.test(rp("check", C).out), "of two that changed, one accepted leaves the other failing", first.out);
  // an unrelated line at the old number is what is shown, and is accepted only as that
  put(SRC); set("canon", "10"); rp("pin", C); put("// top\n" + SRC.replace("wait(30)", "wait(60)"));
  const un = rp("pin", C); ok(un.status === 1 && /There now:\n +10    if \(part\.tries > 3\) return null;/.test(un.out), "a changed line with another at its number now: pin shows the other", un.out);

  // ── from the independent review: copies, short files, the mask ──
  const says = (s, at, then, re, m, state = 1) => { put(s); set("canon", at); rp("pin", C); put(then); const c = rp("check", C, "--done"), b = text("canon"), p = rp("pin", C); ok(c.status === state && re.test(c.out) && (state === 0 || (p.status === 1 && text("canon") === b)), m, c.out + p.out); };
  const SEND = "import x from 'x';\nexport function send(p) {\n  save(p);\n  return p.id;\n}\n\nexport function other(q) {\n  return q.name;\n}\n", COPY = "\nexport function send(p) {\n  save(p);\n  return p.id;\n}\n";
  says(SEND, "3", SEND.replace("send(p)", "sendOld(p)") + COPY, /more than one place/, "a copy pasted below and the original renamed: the pin does not go to the copy");
  says(SEND, "3", SEND.replace("return p.id", "return p.key") + COPY, /more than one place/, "nor when a line beside the original was edited");
  says(SEND, "3", SEND + COPY, /· done/, "a copy below an original nobody touched: the original is the one with its own code on both sides", 0);
  says(SEND, "3", SEND.replace("save(p)", "store(p)") + COPY, /cannot tell/, "the original edited, and a copy with the same code around it as it was: not taken for it");
  const LAST = "export function a(p) {\n  return p.one;\n}\n\nexport function b(p) {\n  if (p.two) go(p);\n  return null;\n}\n";
  says(LAST, "7", LAST.replace("return null", "return 0") + "\nexport function c(q) {\n  stop(q);\n  return null;\n}\n", /cannot tell/, "at the end of a file, one shared line after is not enough");
  const TOP = "// licence\nstart();\nconst one = 1;\nconst two = 2;\nconst three = 3;\n";
  says(TOP, "2", "// licence\nbegin();\nconst uno = 1;\nconst dos = 2;\nconst tres = 3;\n// licence\nstart();\nrun();\n", /cannot tell/, "nor, at the start, one shared line before");
  says(TOP, "2", "// new\n" + TOP, /now at src\/a\.js:3/, "though near the start of a file a plain move is followed", 0);
  says(SRC, "9", SRC.replace("function retry(part) {", "function parse(text) {").replace("  return true;\n}\n\nexport function parse", "  return text;\n}\n\nexport function parse").replace("  wait(30);\n  return send(part);", "  read(text);\n  return split(text);"), /same numbers, among different code/, "the same line at the same number in a function that was replaced: it fails");
  says(SRC, "9-10", SRC.replace("  return send(part);", "  return drop(part);"), /△ .*the code beside it changed/, "the code on one side changed: it passes, and says so", 0);
  ok(accepts(rp("pin", C)).length === 1 && /△/.test(rp("check", C).out) && rp("pin", C, ...accepts(rp("pin", C))).status === 0 && !/△/.test(rp("check", C).out), "pin does not take that in by itself; accepted, there is nothing left to say");
  // (what it does not see, so that nobody takes it for more: further off than three lines)
  const FAR = "function f(x) {\n  if (x.ok) {\n" + [1, 2, 3, 4, 5, 6, 7].map((n) => `    step${n}(x);\n`).join("") + "  }\n}\n";
  says(FAR, "6", FAR.replace("if (x.ok)", "if (!x.ok)"), /· done/, "a change further off is not seen: a limit, kept here so that it is known", 0);

  const COOKIE = "export function who(req) {\n  const token = readCookie(req);\n  const at = req.time;\n  return find(token, at);\n}\n";
  for (const [k, what] of KINDS) {
    put(COOKIE); set(k, "2"); rp("pin", dirOf(k)); const p0 = rp("check", dirOf(k), "--done"); edit("readCookie", "readHeader");
    ok(p0.status === 0 && rp("check", dirOf(k), "--done").status === 1 && rp("pin", dirOf(k)).status === 1, `${what}: an edit the page's mask covers (token = …) is seen`, p0.out);
  }
  ok(/masked here: read the file itself/.test(rp("pin", C).out), "and pin says when what it shows is partly masked");
  says("// mail\nnotify('ann@corp.test');\ndone();\nend();\n", "2", "// mail\nnotify('bob@corp.test');\ndone();\nend();\n", /these lines changed/, "a changed email address is seen");
  put(COOKIE); canonSet('<p data-at="src/a.js">x</p><p id="summary">y</p>\n'); rp("pin", C); edit("readCookie", "readHeader"); ok(rp("check", C, "--done").status === 1, "in a whole file too");
  // a line that holds a password or a key itself: no hash of it is kept, so nothing is said to be verified
  for (const [name, line] of [["a.js", 'const password = "hunter22";'], ["a.js", 'const k = "sk-ant-abcdefghijklmnop123456";'], [".env", "PASSWORD=hunter22"]]) {
    writeFileSync(join(repo, "src", name), `first();\n${line}\nlast();\n`);
    for (const at of [`src/${name}:2`, `src/${name}`]) {
      canonSet(`<p data-at="${at}">x</p><p id="summary">y</p>\n`); const p = rp("pin", C), c = rp("check", C, "--done");
      ok(p.status === 1 && /hold a password or a key/.test(p.out) && c.status === 1 && !/data-seen/.test(text("canon")) && !/hunter22|abcdefghijkl/.test(p.out + c.out), `${at} with ${line.slice(0, 12)}…: it cannot be pinned, and --done fails`, p.out + c.out);
    }
  }
  put(SRC);
  // a pin from before pins kept their place (twelve characters, the numbers in the hash) is not read: it hashed what
  // the mask had covered
  canonSet(twoRefs("src/a.js:9-10", "0123456789ab"));
  ok(/from an earlier version/.test(rp("check", C, "--done").out) && rp("pin", C).status === 1 && rp("pin", C, ...accepts(rp("pin", C))).status === 0 && rp("check", C, "--done").status === 0, "an older pin fails until its lines are read again and accepted");
  // a pin holds hashes, never the code: a key in the lines is not in it, masked or not
  put('const token = "sk-ant-abcdefghijklmnop123456";\n'); set("md", "1"); rp("pin", dirOf("md"));
  ok(!/sk-ant|REDACTED/.test(text("md")), "a pin holds no code");
  ok(!JSON.stringify(loadAlign(dirOf("md"), repo)).includes("abcdefghijklmnop"), "nor is a key in the file in what the page's server gives out");
} finally { rmSync(repo, { recursive: true, force: true }); }
console.log(failed ? `\n${failed} failing` : "\nall passed");
process.exit(failed ? 1 : 0);
