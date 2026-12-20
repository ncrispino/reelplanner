---
workflow: faceless-explainer
flow: automation
storyboard: no
message: "reelplanner align finds where you and your coding agent picture the code differently: you talk it through with a voice partner, the agent keeps a page of each difference, and you settle each one until nothing is open."
destination: embed
aspect: 1920x1080
language: en
audience: someone who uses a coding agent and has not seen align; they know what a repo and a coding agent are
length: about two minutes, one chapter
depth: low
angle: how-to-process
narration: yes
style_preset: .reelplanner/theme/frame.md (the project theme)
music: none
---

## Intent

An explainer of `reelplanner align` (issue #57, docs/align.md): what it is for, who takes part, and one session
followed from the first thing said to nothing left open. The session shown is an example, made up for the video
(retrying a failed upload); the page in it is drawn in the align page's own look.

## Customizations

- Ask: "Can you make a quick video explaining this feature and what it would look like ideally getting user to know what is going on and explain and clearly work together until we are fully aligned"
- Medium: screen: the align page, growing a section at a time, beside the three who take part
- Layouts: three lanes (you, the voice partner, the coding agent); the page with one section in play; a row of three ways to settle
- Main transition: push-slide LEFT for the next scene; crossfade for the same page later
- Real things: scenes 4 to 7 show the align page as it looks; its example content is made up and says so in scene 3
- Every frame's root carries `data-band="bottom"` and keeps its lowest eighth empty.
- `music: none`. Kokoro `am_michael` at speed 1.25, one line at a time. No MP4: the review player plays
  the HTML project.

## Notes

Quick: no record, no guide, no fresh eyes. The example session is illustrative: no session with a real voice
partner has been run yet, and the last scene says so.
