---
title: "align: talk a part of the code through until you and it agree"
format: 1920x1080
duration: 127s
message: "reelplanner align finds where you and your coding agent picture the code differently, and you settle each difference by talking, until nothing is open"
arc: how-to-process, one example followed through
audience: someone who uses a coding agent and has not seen align
mode: autonomous
music: none
before: none
plain: miss, step, agent
terms: voice partner = a model that hears you and sees your screen, and talks with you; repo = the folder of code a project keeps in git; coding agent = a model that reads and changes the code in your repo, such as Claude Code
---

## Video direction

- palette system (from `frame.md`): cream ground, ink voice, coral as the single signal per frame (the lane in play, the section that just changed, the way of settling that was chosen). Never two corals at once.
- the stage: from frame 2 on, three lanes across the top third, left to right: **You**, **Voice partner**, **Coding agent**, each a plain labelled box. Under them, from frame 4 on, **the page**: drawn in the align page's own look (its cream paper, hairline rules, a numbered section title with a status chip on the right, "You said" and "The code" side by side, a code excerpt with line numbers). The page grows one section at a time and is never redrawn.
- on-screen words: the lane names, the page's own words, and at most 5 new words a frame beyond them. The narration is never on screen.
- motion grammar: long-tail `power3`; each thing appears on the word that names it; what passes between lanes travels as one short line along an arrow; a held read at the end of every frame; the last frame holds still 4 s.
- negative list: no gradients, glows, tilt or music; nothing below y 945 (the lowest eighth stays empty); no second coral.

## Frame 1 — Two pictures of the same code

- scene: One block of code in the centre; on its left a simple sketch of how a person pictures it, on its right a different sketch of how the agent pictures it; the two sketches do not match, and the mismatch is marked
- voiceover: "You and your coding agent can picture the same code differently. You find out late: a plan that misses the point, or a change that surprises you. `reelplanner align` finds those differences early, by talking."
- duration: 12.832s
- transition_in: cut
- status: outline
- src: compositions/frames/01-two-pictures.html
- chapter_start: What align is, and one session
- type: hook
- beat: Recognition
- blueprint: kinetic-type-beats
- focal: the mismatch between the two sketches
- roles: code block = centre subject · your sketch = left · the agent's sketch = right · coral mark on the step where they differ = the one signal · `reelplanner align` in code type = lands last, under the code
- layout: diagram
- sfx: none

narrativeRole: Names the problem with a picture of it, then the tool.
keyMessage: You and the agent can picture one piece of code two ways, and find out late.

Scene 1 (0.0–4.5s): the code block (six grey lines, no readable text) settles in the centre. On "you" a three-box flow sketch draws on its left; on "coding agent" a three-box sketch draws on its right, its middle box in a different place.
Scene 2 (4.5–9.0s): on "differently" a coral ring lands on the two middle boxes. On "plan that misses" and "change that surprises" two short ink labels appear under the sketches: "a plan that misses", "a change that surprises".
Scene 3 (9.0–13.0s): the labels dim; on "`reelplanner align`" the name lands in code type under the code block. Hold.

## Frame 2 — Three take part

- scene: Three lanes appear one at a time, each a labelled box with one line under it saying what it can do
- voiceover: "Three take part. You say how you think the code works. A voice partner, a model that hears you and sees your screen, talks with you. And your coding agent, the only one that can read the whole repo, keeps one page of what you find."
- duration: 13.472s
- transition_in: push-slide LEFT
- status: outline
- src: compositions/frames/02-three-take-part.html
- type: concept
- beat: Orientation
- defines: voice partner
- blueprint: compose
- focal: the three lanes
- roles: You = left lane · Voice partner = middle lane, with "hears you · sees your screen" · Coding agent = right lane, with "reads the repo · keeps the page" · a small page icon under the right lane = supporting
- layout: lanes
- sfx: none

narrativeRole: The cast, and what only each can do.
keyMessage: The voice partner talks with you; only the coding agent can read the repo, so it keeps the page.

Scene 1 (0.0–4.0s): on "You" the left lane appears, lit coral; under it "says how it works".
Scene 2 (4.0–10.5s): the left lane goes to ink; on "voice partner" the middle lane appears lit; on "hears you" and "sees your screen" its two short lines land.
Scene 3 (10.5–17.0s): the middle lane goes to ink; on "coding agent" the right lane appears lit; on "read the whole repo" its line lands; on "one page" a small page outline draws under it. Hold.

## Frame 3 — You speak first

- scene: The three lanes; a speech line leaves You, reaches the Voice partner, and is passed on, word for word, to the Coding agent
- voiceover: "Here is a made-up session. You're about to change how uploads retry, so you speak first: when a part fails, the client tries three more times, then gives up. The voice partner passes that to the agent in your words. A wrong guess is what we're looking for."
- duration: 14.475s
- transition_in: push-slide LEFT
- status: outline
- src: compositions/frames/03-you-speak-first.html
- type: step
- beat: Follow the example
- blueprint: compose
- focal: the sentence as it travels
- roles: kicker "AN EXAMPLE" top-left · the sentence "3 more tries, then it gives up" = the thing that moves · arrows You → Voice partner → Coding agent = path · the lanes = stage
- layout: lanes
- sfx: none

narrativeRole: Starts the example; the person's words go first and go unchanged.
keyMessage: You say your picture first, and it reaches the agent as you said it.

Scene 1 (0.0–4.0s): the lanes from frame 2, all ink; kicker "AN EXAMPLE" and under it "how uploads retry".
Scene 2 (4.0–10.5s): You lights coral; on "tries three more times" the sentence "3 more tries, then it gives up" appears under You as a quote.
Scene 3 (10.5–17.0s): on "passes that" the quote travels along the arrow to the Voice partner and on to the Coding agent, unchanged; the coral follows it. On "wrong guess" nothing new appears: held read.

## Frame 4 — The agent checks it

- scene: The page appears under the lanes with its first section: what you said beside what the code does, and the lines under them
- voiceover: "The agent checks that against the code and adds a section to the page: what you said, beside what the code does. Here, it retries without end, every thirty seconds. Under it are the lines that show it, read straight from the repo, so they match the code."
- duration: 14.368s
- transition_in: crossfade
- status: outline
- src: compositions/frames/04-the-agent-checks.html
- type: step
- beat: The difference shows
- blueprint: compose
- focal: the page's first section
- roles: the page (data-artifact) = subject: title "1 When a part fails", chip "Open", "You said: 3 more tries, then it gives up", "The code: it retries without end, every 30 s", excerpt `src/upload.js · lines 41–44` · the lanes, small, above = context
- layout: page
- sfx: none

narrativeRole: Shows what a difference looks like on the page.
keyMessage: Each difference is one section: your words, the code, and the lines that show it.

Scene 1 (0.0–4.5s): the lanes shrink to a strip at the top, Coding agent lit; on "adds a section" the page slides up with the section title "1 When a part fails" and the chip "Open".
Scene 2 (4.5–10.5s): on "what you said" the left column fills; on "what the code does" the right column fills; on "without end" the words "without end" in the right column take the coral.
Scene 3 (10.5–16.0s): on "the lines" the excerpt draws in line by line, with its file name and line numbers. Hold.

## Frame 5 — Settle it

- scene: The same section; three ways to settle it appear in a row, and the third is chosen; the chip changes
- voiceover: "Now you talk it through until you settle it, one of three ways. Got it: the code is right, and now you know. The plan changes: what you pictured is what you want. Or, as here, the code is wrong: nobody meant it to retry forever, so it becomes a fix."
- duration: 14.389s
- transition_in: crossfade
- status: outline
- src: compositions/frames/05-settle-it.html
- type: step
- beat: Resolution of the first difference
- blueprint: compose
- focal: the three ways, then the chosen one
- roles: three plain tiles in a row: "Got it" · "The plan changes" · "The code is wrong", each with a 3-word line under it ("now you know", "becomes a choice", "becomes a fix") · the page section above them, small · the chip on the section = changes last
- layout: page with a row
- sfx: none

narrativeRole: The three ends a difference can have, and this one's.
keyMessage: Every difference ends as: got it, the plan changes, or the code is wrong.

Scene 1 (0.0–4.0s): the section from frame 4, smaller, at the top; You and Voice partner lit together on "talk it through".
Scene 2 (4.0–13.0s): the three tiles appear one at a time, each on its name, each with its short line.
Scene 3 (13.0–19.0s): on "the code is wrong" the third tile takes the coral and the other two dim; on "becomes a fix" the section's chip changes from "Open" to "The code is wrong" and a line "Settled: it should stop after 3" appears under the excerpt. Hold.

## Frame 6 — Your turn

- scene: A second section appears on the page with only a question, marked "Your turn"; your answer fills in, then the code's, then the chip
- voiceover: "It goes the other way too. The agent puts a question on the page with no answer under it: what happens to the parts already sent when you cancel? You answer first: they're deleted. Only then does the page show the code: they're kept for a day. This time you say, got it."
- duration: 15.477s
- transition_in: push-slide LEFT
- status: outline
- src: compositions/frames/06-your-turn.html
- type: step
- beat: The other direction
- blueprint: compose
- focal: the question with nothing under it
- roles: the page (data-artifact): section "2 When you cancel", chip "Your turn", the question in the page's question band · then "You said: they're deleted" · then "The code: kept for 24 hours" with `src/upload.js · line 67` · chip → "Got it"
- layout: page
- sfx: none

narrativeRole: The agent asks too, and holds the answer back until you have given yours.
keyMessage: A question goes on the page before its answer, so your guess is your own.

Scene 1 (0.0–8.0s): on "puts a question" section 2 appears with the chip "Your turn" in coral and the question; the space under it stays empty through "when you cancel".
Scene 2 (8.0–13.5s): on "they're deleted" the left column fills; a beat; on "only then" the right column fills with the one-line excerpt.
Scene 3 (13.5–19.0s): on "got it" the chip changes to "Got it" and loses its coral. Hold.

## Frame 7 — Until nothing is open

- scene: The page pulled back: several sections, their chips turning from Open to settled one by one; then a Summary lands at the top
- voiceover: "You keep going, your questions and its questions, until nothing on the page is open. The page then leads with a summary: what you now know, what changes in the plan, and what is wrong in the code."
- duration: 11.403s
- transition_in: crossfade
- status: outline
- src: compositions/frames/07-nothing-open.html
- type: step
- beat: Completion
- blueprint: compose
- focal: the count of open sections reaching 0, then the Summary
- roles: the page, zoomed out: five section rows, each a title and a chip · a counter "2 open" → "0 open" top-right of the page · the Summary box at the top with three short lines: "Now you know: parts are kept a day" · "Plan: nothing changes" · "Fix: stop after 3 tries"
- layout: page
- sfx: none

narrativeRole: What "fully aligned" means here: nothing open, and a summary.
keyMessage: The session ends when nothing is open; the summary is what you take away.

Scene 1 (0.0–7.0s): five section rows; on "your questions and its questions" the two "Open" chips turn settled one after the other; on "nothing on the page is open" the counter reads "0 open".
Scene 2 (7.0–14.0s): on "a summary" the Summary box draws at the top; its three lines land on "what you now know", "what changes in the plan" and "what is wrong in the code". Hold.

## Frame 8 — Where it stands

- scene: Two plain lines: what works today, and what has not been tried yet
- voiceover: "The page and its checks work today. A whole session with a real voice partner, such as OpenAI's Skydive, has not been run yet. That is the next step."
- duration: 15s
- transition_in: push-slide LEFT
- status: outline
- src: compositions/frames/08-where-it-stands.html
- type: closer
- beat: Honest status
- blueprint: kinetic-type-beats
- focal: the two lines
- roles: line 1 "Works today: the page, its checks" with an ink tick · line 2 "Not yet run: a real session" with a coral open ring · `docs/align.md` in code type at the bottom of the content area
- layout: type
- sfx: none

narrativeRole: Says plainly what is tested and what is not.
keyMessage: The page works; a real session is the next step.

Scene 1 (0.0–4.0s): on "work today" line 1 lands with its tick.
Scene 2 (4.0–9.5s): on "has not been run yet" line 2 lands with its coral ring.
Scene 3 (9.5–12.0s): on "next step" `docs/align.md` appears under them. Hold still 4 s.
