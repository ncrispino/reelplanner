# What this change stands on

<!-- Every changed line comes under one of these three; the page says which come under none. Places are in backticks, one in each pair:
`src/a.js:3-9`, `src/a.js` for a whole file, `@pr/12:src/a.js:3-9` in a pull request, `@pr/12/base:src/a.js:3` for a
line it took out.

Decided: what you chose that nobody asked for in so many words, one row each, written when you choose it. The tag says
whether it stops the person: visible (they would notice it), hard-to-undo (stored data, permissions, what others rely
on), deviation (not what was agreed), close (a reasonable person could pick the other way: listed, does not stop).
Why includes the catch. Write "worked out afterwards" when the reason is a guess at someone else's.
Change a row when the choice changes: the person is asked again. -->

## Asked for
- a review page that stops working (#59), and a refused key that may have expired · `@pr/62:scripts/review.mjs` `@pr/62:scripts/lib/tts-api.mjs` `@pr/62:scripts/narration-check.mjs` `@pr/62:docs/reference.md` `@pr/62:scripts/test/narration-check.spec.mjs`
<!-- - <their words> · `<place>` `<place>` -->

## Decided
| # | About | Chose | Instead of | Why | Where |
|---|---|---|---|---|---|
| A1 | a page that has gone | You run a command to get the page back [visible] | the server repairs itself | A server that repaired itself could hide a cleanup that keeps happening. The catch: you have to go to a terminal. | `@pr/62:scripts/review.mjs:548-556` |
| A2 | where the page is kept | Nothing clears old pages away [hard-to-undo] | deleting pages nobody has opened for a while | Worked out afterwards: the temporary folder used to be cleaned by the system, and the new one never is, so old pages take up space until someone deletes them. | `@pr/62:scripts/review.mjs:334` |
| A3 | where the page is kept | Your home folder | the repo's own folder [close] | A repo that is not set up gets nothing added to it. | `@pr/62:scripts/review.mjs:57-58` |

## Routine
<!-- - <tests for the above, a version bump, …> · `<place>` -->
