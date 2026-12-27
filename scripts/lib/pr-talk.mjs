// What the person and the agent say to each other while a pull request's page is open (scripts/pr-review.mjs). Three
// processes write here (the page's server, `--wait` and `--answer`), so each has a file of its own that only it adds to:
//   asks.jsonl      the server: a question about a part or a mark, a choice clicked, and last the review itself
//   answers.jsonl   --answer: { n, text } for ask number n
//   asks.read       --wait: how many asks it has printed for the agent
//   waiting.json    --wait: who is waiting, and until when, so the page can say whether anyone is listening
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const lines = (p) => { try { return readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
const FILES = ["asks.jsonl", "answers.jsonl", "asks.read"];
const add = (dir, name, x) => { mkdirSync(dir, { recursive: true, mode: 0o700 }); appendFileSync(join(dir, name), JSON.stringify(x) + "\n", { mode: 0o600 }); };

export function readTalk(dir) {
  const asks = lines(join(dir, "asks.jsonl")), answers = lines(join(dir, "answers.jsonl"));
  let read = 0; try { read = Number(readFileSync(join(dir, "asks.read"), "utf8")) || 0; } catch { /* none read */ }
  let w = null; try { w = JSON.parse(readFileSync(join(dir, "waiting.json"), "utf8")); } catch { /* nobody has waited */ }
  return { asks: asks.map((a) => ({ ...a, read: a.n <= read, answers: answers.filter((x) => x.n === a.n).map((x) => x.text) })), read, listening: !!w && w.until > Date.now() && alive(w.pid) };
}
export function addAsk(dir, ask) { const n = readTalk(dir).asks.length + 1; add(dir, "asks.jsonl", { ...ask, n, when: new Date().toISOString() }); return n; }
export const addAnswer = (dir, n, text) => add(dir, "answers.jsonl", { n, text });
export const markRead = (dir, n) => writeFileSync(join(dir, "asks.read"), String(n), { mode: 0o600 });
export const startWait = (dir, until) => { mkdirSync(dir, { recursive: true, mode: 0o700 }); writeFileSync(join(dir, "waiting.json"), JSON.stringify({ pid: process.pid, until }), { mode: 0o600 }); };
export const endWait = (dir) => { try { if (JSON.parse(readFileSync(join(dir, "waiting.json"), "utf8")).pid === process.pid) rmSync(join(dir, "waiting.json")); } catch { /* another's, or gone */ } };
/** A talk that ended in a review is put away when the page is opened again: the next one starts empty. */
export function putAway(dir) {
  if (readTalk(dir).asks.at(-1)?.kind !== "review") return;
  const old = join(dir, `talk-${new Date().toISOString().replace(/[:.]/g, "-")}`); mkdirSync(old, { mode: 0o700 });
  for (const f of FILES) if (existsSync(join(dir, f))) renameSync(join(dir, f), join(old, f));
}
