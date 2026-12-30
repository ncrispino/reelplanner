// A review server started before the pages left the system's temporary folder (PR 62): it still serves from there, so
// putting a page back in its folder would lose it again. `review --detach` starts this repo's own server again on the
// folder pages are kept in now, at the address it had. A folder given with --out, and a server whose agent is working on
// a review, are left as they are. On scratch copies of two of this repo's videos.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ROOT } from "../lib/env.mjs";
import { repoKey } from "../lib/inbox.mjs";

let n = 0; const ok = (c, m, x = "") => { assert.ok(c, `${m}\n${x}`); n++; console.log(`✓ ${m}`); };
const tmp = realpathSync(mkdtempSync(join(tmpdir(), "rp-review-moved-"))), repo = join(tmp, "app"), home = join(tmp, "home"), old = join(tmp, "T", "reelplanner-review", repoKey(repo));
for (const v of ["l1-upload-resume", "l2-upload-resume"]) cpSync(join(ROOT, "videos", v), join(repo, "videos", v), { recursive: true });
execFileSync("git", ["init", "-q"], { cwd: repo }); mkdirSync(home);
const env = { ...process.env, HOME: home, REELPLANNER_HOME: join(home, ".reelplanner") }; for (const k of ["CODEX_THREAD_ID", "CLAUDE_CODE_SESSION_ID", "CLAUDECODE", "REELPLANNER_REVIEW", "REELPLANNER_REVIEW_DETACHED"]) delete env[k];
const cli = (...a) => execFileSync(process.execPath, [join(ROOT, "scripts/review.mjs"), ...a], { cwd: repo, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 90000 }), open = (v, ...a) => cli(`videos/${v}`, "--detach", "--no-open", "--no-notify", ...a);
const inbox = join(home, ".reelplanner", "inbox", repoKey(repo)), server = () => JSON.parse(readFileSync(join(inbox, ".server.json"), "utf8")), alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const status = async (s, v) => (await fetch(`${s.base}${v}/index.html`, { headers: { connection: "close" } })).status, kept = join(home, ".reelplanner", "review", repoKey(repo));
try {
  open("l1-upload-resume", "--port", "8941", "--out", old); const a = server(); ok(realpathSync(a.out) === old && await status(a, "l1-upload-resume") === 200, "a server serves from the system's temporary folder, as one from before the update does");

  // an agent it started is at work: stopping the server would lose what it says when that ends
  writeFileSync(join(inbox, "r1.json"), "{}"); writeFileSync(join(inbox, "r1.claim"), JSON.stringify({ by: "server", runPid: process.pid, host: (await import("node:os")).hostname() }));
  const busy = open("l1-upload-resume"); ok(server().pid === a.pid && /left as it is/.test(busy), "while an agent it started works on a review, it is left, and that is said", busy); unlinkSync(join(inbox, "r1.json")); unlinkSync(join(inbox, "r1.claim"));

  const out = open("l2-upload-resume"), b = server(); ok(b.pid !== a.pid && !alive(a.pid) && b.out === kept && /started again, with the page in/.test(out), "the next --detach starts it again on the folder pages are kept in", out);
  ok(b.port === a.port && b.base === a.base, "at the same address, so an open tab still works"); ok(await status(b, "l1-upload-resume") === 200 && await status(b, "l2-upload-resume") === 200 && b.projects.length === 2, "with the video it had, and the new one", JSON.stringify(b.projects));
  rmSync(join(tmp, "T"), { recursive: true }); ok(await status(b, "l1-upload-resume") === 200, "and the system clearing its temporary folder takes nothing"); const again = open("l2-upload-resume"); ok(server().pid === b.pid && /already running/.test(again) && !/started again/.test(again), "once there, it is only used again", again); cli("--stop");

  open("l1-upload-resume", "--port", "8941", "--out", old); const c = server(); rmSync(old, { recursive: true }); rmSync(kept, { recursive: true }); const back = open("l1-upload-resume"), d = server(); ok(d.pid !== c.pid && d.out === kept && await status(d, "l1-upload-resume") === 200 && !existsSync(old), "one whose page has gone already gets it back in the kept folder, not the old one", back); cli("--stop");

  const mine = join(tmp, "mine"); open("l1-upload-resume", "--port", "8941", "--out", mine); const e = server(); open("l1-upload-resume"); ok(server().pid === e.pid && server().out === mine, "a folder the person gave with --out is never moved");
  console.log(`\n✓ ${n} checks`);
} finally { try { cli("--stop"); } catch {} rmSync(tmp, { recursive: true, force: true }); }
