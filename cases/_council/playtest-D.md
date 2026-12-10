# Playtest D: case1, blind, text client (couple-at-dinner persona)

Wall clock: act 1 20:10:14 to 20:11:46, act 2 to 20:13:42, act 3 to 20:14:27 (agent speed; game clock 250s total).
Result: perfect ending ("התיק נסגר עד הפסיק האחרון"). שמוליק / m6 גינה / h2 קלסר. score 3, proofScore 3. 0 hints, 11 questions.
Proof submitted: culprit [ev_31 lab brass corner, ev_12 assembly photo with binder], motive [ev_17 locked Nati chat "הגינה של ש׳ סגורה", ev_33 annex ז׳], method [ev_28 forensic, ev_31].

## Act 1 (22 actions)
Read all 5 docs, 7 suspects, all 8 chats, notes, gallery.
- Spotted "מוטי אינסטלטור" number = Riki work phone (doc_03). Confronting with the memo itself = react; with the 22:50 sweater message = break. Nice cross-phone moment.
- Lock p07: hint "4 last digits of the car blocking me" -> blocker log in police binder, 318-52-604 -> 2604. Solved on first try. Good cross-phone puzzle.
- Secure folder (Tiberias etc.) broke Riki v2.
- Reacts: Ido with his own 19:14 voice note; Noa with Super-Pharm question; Dean with "ש.פ. at 23:00" = early.
- Asked Dean q61, Ido q22, Shmulik q41, Pnina q51. Hunch on Shmulik already (binder with yellow metal corners in assembly photo + slide 14 ramp on his garden + 22:12 call/22:13 msg about slide 14). Also suspected the 23:10 "Zvika with bin" sighting was someone else in the vest.
- Pnina's anonymous letters: the "שישים שנה ... בינתיים" phrase in her group msg matches the letter; nice tell, I noticed it immediately.

## Act 2 (41 actions)
- Elevator log, alibi memo (Super-Pharm/Pnina phone/Nati fuel), municipal camera on Ido, Dean live stream: these cleared Ido, Noa, Pnina, Nati, Dean, Riki quickly. Very satisfying table-reading doc.
- Shmulik password "1986" from notes -> doc_13 books; books give cabinet code 3814 -> locked note "טיוטות" cut mid-word at 22:25. Strong time-of-death clue; loved it.
- Dean broke twice (elevator, then books ש.פ.) -> "I took the green bin out in Zvika's vest at 23:10, found him cold".
- Dean's statement broke Shmulik's 23:10 sighting; Pnina's cataract msg broke hers; then her letters.
- Ido false confession (parking 23:30): note 22:25 = react; Nati's "no one in parking 23:30-23:50" = break. Good.
- Noa: memo broke her twice (Acamol -> pregnancy test).
- Nati: recovered 23:34 msg, then side-letter msg.
- q24 to Ido -> saw Shmulik exit elevator with binder. q65 to Dean -> Shmulik knew about bins -> broke Shmulik v2 ("knew it was Dean").
- Shmulik v3b "didn't leave home": Ido's lobby sighting and elevator log both = react. Felt like they *should* break it (a witness saw him exiting the elevator with the binder). Couple would likely feel the game was being stubborn here. Gate is the lab report in act 3.
- MISSED: doc_05 (Pnina testimony), doc_06 (Nati envelope), doc_12 (forensic) arrived mid-act 2 after my last index check; advancing gave no warning. I only read them in act 3.

## Act 3 (14 actions)
- Lab: brass binder corner, pre-1998, black cloth fibers matching wound. Broke Shmulik v3b -> v4 (slipped on cardboard).
- v4b: forensic = react ("I was there, the doctor wasn't"), scene report = react with "אחר כך שיטחתי אותם. אמרתי לכם" BEFORE I had asked q46 (where he says he flattened them). Ordering glitch: he refers to something he hasn't said yet.
- Locked chat "נתי פרטי", code = agreement number 7741 from annex. Contains "he'll sign before he understands". Great motive clincher.
- Truth proof list includes "החיפוש בדירה 1" and "שמוליק על הקלסר" — I never saw a "search of apt 1" item (not in my doc list by act 3 start); maybe arrives later by event. Did not affect result.

## Text / realism notes
- Generally very realistic: group chat (forwarded 2023 bike-gang warning, Shabbat Shalom roses, "אפשר את זה מחר? 😴"), protocol style with Zvika correcting "בעלי דירות" — excellent characterization.
- "מוטי אינסטלטור" contact name for a secret lover: great.
- Riki's chat: "אני עומדת פה כמו מטומטמת" - feminine verb under a male contact name is a nice tell; maybe too strong / immediate.
- Pnina's 22:26 msg "יש אנשים שמדברים בטלפון" read slightly odd (who is she addressing?) but fine.
- Shmulik's 23:10 "הוא עוד הרים לי יד" vs testimony "נופף לו" - consistent.

## Mechanical
- Text client prints pin ids: ev_* vs x_* prefix leaks which items are proof-relevant. I tried not to rely on it but it is visible. (Client/view artifact; real UI hides ids, but the view JSON exposes them too.)
- No "loose ends" warning when voting with 3 unread new docs in act 2.
- Victim board hit 16/16 at end of act 2; needed an unpin in act 3.
- Victim phone nearly idle in act 3 (~144 new words) and partly idle during the long police confront run in act 2.
