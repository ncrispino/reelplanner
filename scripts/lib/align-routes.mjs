// What an align page's server answers about a change (docs/align.md, "A change"): the code behind a part, a mark's
// picture, a remark kept for the review, and the review page of a pull request, which posts to GitHub when the person
// presses the button and never otherwise.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./env.mjs";
import { gh, lineOf, prOf } from "./align-change.mjs";
import { TIERS, cleanMark, cleanState, placeComments, reviewBody, reviewMd } from "./align-review.mjs";
import { addReply, codeHtml, loadChange } from "./align.mjs";

/**
 * A page about a pull request holds what an agent wrote after reading someone else's code, and its server can post as
 * the person. So no script of the page's own runs there but reelplanner's (`nonce`), nothing loads from the network,
 * and an .html file shown on it is in a frame with no way out (align.mjs).
 */
export const cspOf = (nonce) => `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self'; frame-src 'self'; font-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;

const reviewFile = (dir, n) => join(dir, `review-${n}.json`);
/** The review being written of pull request `n`: what was looked at, commented on and kept. */
export function readReview(dir, n) { try { return cleanState(JSON.parse(readFileSync(reviewFile(dir, n), "utf8"))); } catch { return cleanState(null); } }
function writeReview(dir, n, state) { const f = reviewFile(dir, n); writeFileSync(`${f}.tmp`, JSON.stringify(state, null, 1)); renameSync(`${f}.tmp`, f); }

/** The routes: ask `get(path, query)` or `post(path, body)`; each gives { status, json | html } or null for a path not its own. */
export function changeRoutes(dir, repo) {
  const page = readFileSync(join(ROOT, "templates", "align", "review.html"), "utf8");
  let sending = false;
  const bad = (status, error) => ({ status, json: { error } });
  /** A pull request as this session has it: { pr, files, calls }. */
  const load = (n) => { const c = loadChange(dir, repo), pr = c?.changes.find((x) => x.number === n); return pr ? { pr, files: pr.files, calls: c.calls } : null; };
  return {
    get(path, query) {
      if (path === "/code") return { html: codeHtml(dir, repo, String(query.get("at") || "").split(/\s+/).filter(Boolean)) };
      if (path === "/kept") return { json: Object.fromEntries((query.get("prs") || "").split(" ").filter((n) => prOf(dir, n)).map((n) => [n, readReview(dir, n).marks])) };
      const m = /^\/review\/(\d+)\/(data)?$/.exec(path); if (!m) return null;
      if (!prOf(dir, m[1])) return bad(404, "that pull request is not on this page");
      if (!m[2]) return { html: page, csp: true };
      const got = load(Number(m[1])); if (!got) return bad(502, "the pull request cannot be read from this repo: ask the agent to fetch it again");
      const state = readReview(dir, m[1]), { body, files, cover, ...pr } = got.pr;
      return { json: { pr: { ...pr, body, files, add: files.reduce((n, f) => n + f.add, 0), del: files.reduce((n, f) => n + f.del, 0) }, tiers: TIERS, state: { ...state, comments: placeComments(state.comments, files) },
        decisions: { open: got.calls.filter((c) => c.stops && !["keep", "adjust"].includes(c.state)).map((c) => c.id), adjust: got.calls.filter((c) => c.state === "adjust").length, keep: got.calls.filter((c) => c.state === "keep").length }, gaps: cover.none } };
    },
    async post(path, body) {
      if (path === "/picture") {
        const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(body?.png || ""), bytes = m && Buffer.from(m[1], "base64");
        if (!bytes || bytes.length < 8 || bytes.readUInt32BE(0) !== 0x89504e47) return bad(400, "not a picture");
        const name = `mark-${randomUUID().replaceAll("-", "")}.png`; mkdirSync(join(dir, "marks"), { recursive: true }); writeFileSync(join(dir, "marks", name), bytes);
        return { json: { picture: name } };
      }
      if (path === "/keep") {
        const n = Number(body?.pr), mark = cleanMark(body?.mark || {}); if (!prOf(dir, n)) return bad(404, "that pull request is not on this page");
        if (!mark.body) return bad(400, "nothing to keep");
        const s = readReview(dir, n); s.marks.push(mark); writeReview(dir, n, s); return { json: { kept: s.marks.length } };
      }
      const m = /^\/review\/(\d+)\/(state|send)$/.exec(path); if (!m) return null;
      const n = Number(m[1]), known = prOf(dir, n); if (!known) return bad(404, "that pull request is not on this page");
      if (sending) return bad(409, "the review is already being sent");
      const had = readReview(dir, n), gone = new Set(Array.isArray(body?.drop) ? body.drop.map(String) : []), state = { ...cleanState(body?.state), marks: had.marks.filter((x) => !gone.has(JSON.stringify(x))) };
      if (m[2] === "state") { writeReview(dir, n, state); return { json: { ok: true } }; }
      if (!state.verdict) return bad(400, "choose a verdict first");
      if (!["agent", "github"].includes(body.to)) return bad(400, "sent to whom?");
      if (body.head !== known.head) return bad(409, "the pull request has changed since this page loaded: reload it, your comments are kept");
      sending = true;
      try {
        writeReview(dir, n, state);   // kept if anything below fails
        const got = load(n); if (!got) return bad(502, "the pull request cannot be read from this repo");
        state.comments = placeComments(state.comments, got.files);
        let posted = null;
        if (body.to === "github") {
          try {
            const now = await gh(`repos/${known.slug}/pulls/${n}`);
            if (now.head.sha !== known.head) return bad(409, "the pull request has a newer commit than this page shows: ask the agent to bring it up to date, your comments are kept");
            posted = (await gh(`repos/${known.slug}/pulls/${n}/reviews`, { method: "POST", body: reviewBody(state, { head: known.head, own: known.own, decisions: got.calls, spotOf: (ref) => lineOf(repo, got.pr, got.files, ref) }) })).html_url || known.url;
          } catch (e) { return bad(502, `GitHub did not take it: ${e.message}`); }
        }
        const file = join(dir, `review-${n}-${new Date().toISOString().replace(/[:.]/g, "-")}.md`);
        writeFileSync(file, reviewMd(state, { ...known, files: got.files, posted, dir: join(dir, "marks"), decisions: got.calls }));
        writeReview(dir, n, { ...cleanState(null), looked: state.looked });
        addReply(dir, { kind: "text", about: `the review of pull request ${n}`, value: `Review sent${posted ? " and posted to GitHub" : ""}: ${file}` });
        return { json: { ok: true, posted } };
      } finally { sending = false; }
    },
  };
}
/** The review a reply says was sent, to print for the agent; "" for any other reply. */
export function sentReview(dir, reply) {
  const f = /^Review sent(?: and posted to GitHub)?: (.+)$/.exec(reply.value)?.[1];
  return f && f.startsWith(join(dir, "review-")) && existsSync(f) ? `\n${readFileSync(f, "utf8")}` : "";
}
