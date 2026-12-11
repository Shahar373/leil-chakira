# Playtest F: case1 (blind, text client, after the "lighter" pass)

Played both phones with `tools/playclient.js` on a fresh server (`CASE=case1`, port 8731, fresh data dir). No case JSON or council files were opened. Hints were used only after getting stuck.

## Act 1
- Actions: 25 reads (all victim-phone chats, photos and notes, 3 police documents, 4 suspect files), 17 pins, 6 confronts, 4 questions asked, then a vote.
- Confronts: break 1 (Riki, "no contact" claim, using the "Moti the plumber" message with "the sweater"), react 3 (Riki + persons memo; Ido + his own voice note; Dean + the ש.פ. message), miss 2 (Ido + Pnina's 22:26 noise complaint; Shmulik's 23:10 sighting + Riki's "always answered within a minute"). close 0, early 0.
- Questions: q22 (Ido, hand), q14 (Riki, replied fast?), q41 (Shmulik, slide 14), q61 (Dean). The 2 misses took the rest of the budget (6 → 0).
- Hints: 0. Locks: none.
- Stuck stretches: 0.
- Estimated human minutes: about 30-35. The group chat is long (23 messages) and the docs are dense, but they read naturally.
- Hard to follow: the hidden-contact twist works well. To get it you have to cross-reference the work phone number in the police memo, or notice the feminine verb. Spotting the feminine verb is the more natural route, and that route is the one that breaks the claim; the memo by itself only gets a react. That is fine. The "ש.פ." abbreviation stays opaque until act 2, which is intended.

## Act 2
- Actions: 16 reads (new chat history, backup photo, 2 notes, elevator log, versions memo), 11 pins, 6 confronts, 3 questions, 1 hint, then vote and resume.
- Confronts: break 3 (Ido + versions memo; Dean + elevator log; Shmulik's 23:10 sighting + Dean's new claim), react 1 (Shmulik "didn't leave home" + elevator log), miss 2 (Shmulik's v1 "went home to type" + Ido's answer that he saw him leave the elevator with the binder; Shmulik's v2 "didn't leave home" + the knee/elevator message). close 0, early 0.
- Questions: q24 (Ido, who did you see in the lobby), q65 (Dean, who knew), q44 (Shmulik, elevator). Budget 5 → 0.
- Hints: 1 (h25, Shmulik): "missing something that ties him physically to the trash room". It was clear and told us to wait for act 3.
- Stuck stretch: 1 short one (about 3 actions on Shmulik's v2 alibi before the hint).
- Estimated human minutes: about 25.
- Hard to follow: the elevator log needs careful timeline work (9 rows, no names). Couples who don't sketch a timeline may struggle. The versions memo makes Ido and Dean easy.

## Act 3
- Actions: 11 reads, 7 pins + 2 unpins (the victim phone hit its 20-pin cap), 1 unlock, 6 confronts, 2 questions, 3 hint requests (1 delivered, 2 returned "no new hint"), then propose and approve.
- Lock: the private chat opened on the first try with the agreement number from the police appendix. The cross-phone handoff worked as designed.
- Confronts: break 1 (Shmulik "didn't leave home" + lab report on the brass corner), react 3 (Shmulik's "slipped on cardboard" + scene report; same claim + lab report; same claim + forensic report), miss 2 (same claim + the draft note cut off at 22:25; "came to show the 1986 protocol" + the private-chat line about the garden, which made him SILENT). close 0, early 0.
- Questions: q45, q46 (Shmulik). Budget 3 → 0 (1 miss).
- Hints: 1 delivered (h23, pointing to the forensic report's description of the weapon's shape). The forensic report only appears after Shmulik's v2 break. Before that, the "slipped" claim had no clear target.
- Stuck stretch: 1. About 8 actions trying to break "slipped on cardboard". Nothing broke it: forensic, lab and scene reports all gave react. The result screen showed versions missed = 0, so v3 may simply be meant to be final. A player can't know that and keeps trying, which costs budget and then a silence.
- Estimated human minutes: about 25-30, accusation included.

## Ending
- Accusation: culprit Shmulik, motive m6 (secret sale of the garden), method h2 (blow with the committee binder). All 3 correct.
- Proof: motive OK, method OK, culprit NOT OK. I proved the culprit with (a) Ido's eyewitness answer that he saw Shmulik leave the elevator with the binder and (b) the elevator log. The accepted culprit proofs were the lab report, Shmulik's v3 admission and the meeting photo.
- Tier: "צדקתם, אבל ההוכחות רעועות". **2 stars.** Score 3/3, proofScore 2/3.
- Missed: items 0, versions 0.
- Totals: 9 questions, 2 hints, 5 breaks, 31 pins, 1 unlock.
- Total estimated human time: about 80-90 minutes.

## Mechanical bugs
- None confirmed. Notes:
  - The victim phone hit the 20-pin cap in act 3. The error message was clear, and unpinning fixed it.
  - Game clock: in text-client play the clock barely advances (227 s for the whole game), because a client is only connected briefly per command. This is not a bug for real phones, but time-triggered events could not be tested this way.

## Content / design inconsistencies (1, soft)
- Ido's eyewitness answer (Shmulik leaving the elevator in the lobby with the binder, around the murder window) is the most intuitive "he left home" evidence. Against both of Shmulik's alibi claims it gives **miss**, with a generic "I'm an old man, explain slowly", and it costs a question. It is also not accepted as culprit proof. A real couple will very likely use exactly this evidence for both. Suggestion: make it at least a react on "didn't leave home"/"went home to type" (or close), and/or accept it as culprit proof.
- Minor potential confusion, not an error: the victim's own binder is blue, while Shmulik's meeting binder is black with yellow metal corners. It reads fine on a careful read.
- Unexplained threads that never matter, fine as red herrings: the parking-block log with a plate number and "don't report", and the size-44 sneaker prints.

## Ratings
- Easy to follow for a non-gamer: **7/10**. Acts 1-2 are clear, and the act intros summarize well. The elevator log and the free-form confront targeting in act 3 are the hard parts.
- Still challenging / satisfying: **7/10**. The hidden contact, the man in the vest and the brass corner all land well. It drops a point for the unbreakable "slipped" claim, which looks breakable, and for the strict culprit proof list.
