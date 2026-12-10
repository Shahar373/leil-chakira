# Review 2: second-pass story edit of "הרצל 14" and "החתונה של השנה"

> **FULL SPOILERS.** Solutions, lies, twists and evidence chains for both cases. Anyone who intends to play stops reading here.

Reviewer: story editor, second council. Input: `notes.md` (first council), `README.md`, `docs/PROTOCOL.md`, `cases/demo/*`, `tools/lib/solvable.js`, `tools/lib/validate.js`, `server/engine.js`, `server/caseLoader.js`.

Conventions
- **[A]** = victim's phone. **[B]** = police file. **A→B** = the holder of A must say something aloud to the holder of B.
- "v1, v2…" = interrogation versions. "break" = a successful confront. "reaction" = `reactions[]` entry (no version change).
- Times are 24h. In case 2, **K** = summer clock (before the shift), **H** = winter clock (after). 02:00 K = 01:00 H.
- Where I overrule `notes.md` the line starts with **CHANGE**.

Engine facts that constrain the writing (verified in code, they drive many fixes below)
1. A confront takes **one** pinned item. `breaks[]` on a claim are alternatives (OR), never AND.
2. A break must lead to **the next version in the list** (validator). So a version can hold only **one breakable lie**, otherwise the next version cannot know which lie fell. Other lies in the same version carry `refutedBy` only, or are handled as `reactions`.
3. A break has no `requires`. To gate a break, gate the **evidence** (item `requires`, deleted-message `recover.requires`, lock, or use another suspect's claim as the evidence: claims and answers are pinnable evidence).
4. The culprit's **last version must still contain a lie** (checker: "האשם מתוודה"). The real confession belongs in the epilogue.
5. Every lie needs a refuter that is obtainable **without asking questions** and no later than **one act after** the lie is first reachable.
6. The checker wants the culprit at `crime.place` during the crime window and every other suspect covered elsewhere for the whole window.
7. Chat messages must be chronological by `day*1440 + time`. A change of `day` prints a day separator.
8. The motive/method lists are shown **only in the last act** (`views.js`). So the list itself cannot leak a twist earlier.
9. Locks work on both phones (chat, gallery, note, police document). The code must appear as text in a visible item of the other phone (`normCode` strips spaces and `- _ . : /`).
10. Events can be `when.act + after`, `when.flag + after` (conditional), or `when.idle`. Messages can have `requires` (so "a new message arrives" = message gated on `event:<id>`).
11. Proof scoring: a component's proof is OK if **at least one** attached item is in `solution.proof[k]`. List every legitimate item there, and nothing weak.
12. `kind: "system"` chat lines exist (not pinnable). Chat header shows `sub` (use it for the contact's phone number).

---

# CASE 1: "הרצל 14"

## 1(a) Verdict

1. The core (treasurer, the binder, betrayal over the garden, the man in the vest was not the victim) is good and stays. **No core solution element changes.**
2. As written it is **not uniquely provable**: after the twist the time of death is only a 50-minute window, the lift log is used as an exclusion although the basement has stairs and an open car park, and three innocents have gaps inside the real window. A careful player can build a case against the roof tenant.
3. It is also **solvable too early**: the scene report and one gallery photo, both act 1, already name weapon and owner across the two phones.
4. The interrogation plan breaks three engine rules (several breakable lies per version, a gated break, a culprit who fully confesses).
5. With the fixes below (a minute-exact time of death from four independent traces, hard alibis at that minute, staged release of the weapon, a last lie for the culprit) the case is fair, redundant, and act 3 gets a real turn.

## 1(b) Problems and fixes

**P1**

1. **Lift log used as proof of exclusion.** "Exactly one ride to −1 in the window" proves nothing: there are stairs, the car park under the pilotis is open to the street, and the log does not name riders. *Fix:* the log is demoted to corroboration (it breaks the roof tenant's v1, supports Riki, and shows a ground↔−1 round trip). Exclusion is done by pinning the death to one minute (fix 2) and giving every innocent a hard alibi **at that minute** (fix 3). Identification of the culprit is done by the binder chain (photo with four corners at the meeting → brass corner at the scene → binder with three corners seized in flat 1).
2. **No hard time of death after the twist.** Window 22:18–23:10 leaves Din alone with the victim 23:05–23:12 and uncleared. *Fix:* four independent pins, two per phone, all pointing at 22:25–22:26:
   - [A] last photo in the gallery, 22:23: an unflattened pizza carton in the wrong bin (arrives in act 2 as "cloud backup finished").
   - [A] a draft note, edited 22:25, cut in the middle of a word, with no signature (Tzvika signs everything). Locked note, act 2.
   - [A] Pnina in the building group at **22:26**: "מי זורק רהיטים בחדר האשפה בשעה כזאת? יש אנשים שמדברים בטלפון. בינתיים." Visible from act 1, buried in the parking fight. It only becomes "the boom" when Pnina v2 [B] mentions it.
   - [A] the WhatsApp divider "3 הודעות שלא נקראו" above Riki's messages from 22:31, in a chat where he always answered within a minute.
   - [B] scene report: found holding an unflattened pizza carton (same brand as in the 22:23 photo). A→B cross-check.
3. **Alibi leaks inside the real window.** Ido: three snapshots with 12-minute gaps while he walks the stairwell. Noa: a 22:33 receipt only. Riki: a lift row that does not name her, and 22:18–22:24 uncovered. *Fix:* see the alibi table in 1(c). Short version: dumpster camera gives a continuous 22:19–22:29 for Ido; the pharmacy gives door camera 22:24 and till 22:38 for Noa; Riki is audible at 22:27 on Din's live stream, with a viewer comment.
4. **Weapon and owner solvable in act 1.** `notes.md` puts the brass corner in the scene report and the binder photo in the gallery from the start. *Fix:* staged release. Act 1 scene report: "blunt head injury" and a comic floor inventory containing "חלק מתכת קטן, נשלח למעבדה". Act 2 pathology: "flat, heavy object with a metal-reinforced corner" (three candidates now compete: parking sign, the committee's biscuit-tin cash box, the binder). Act 3 lab report + seizure list close it.
5. **Culprit's final version is a full confession.** Fails the checker and makes the accusation a formality. *Fix:* the last version admits presence and lies about the act ("he slipped on a pizza carton"). That lie is exactly method distractor h1, so the players still have to prove the method.
6. **Ido and Noa cannot suspect each other.** Under the police window (23:10–01:00) they were at home together from 22:58, so neither has a reason to think the other did it, and the false confession has no motive. *Fix:* each has a second, private absence inside the police window. Ido goes back to the neighbours' dumpster 23:21–00:04 to look for his **wedding ring** (it came off when he fell in). Noa is locked in the bathroom with the test 23:15–23:50, comes out to an empty flat, and walks round the block looking for him 23:53–00:16. Each returns to find the other "asleep".

**P2**

7. **Several breakable lies in one version** (Shmulik v1: deposits + the wave; Pnina v1: sight + letters; Noa). Impossible with the linear chain. *Fix:* one breakable lie per version. Side lies move to `reactions` (bank statements → Shmulik admits he tops up the kitty; anonymous letter → Pnina's denial becomes the single breakable lie of her v2).
8. **"Opens only after Din v3"** cannot be put on a break. *Fix:* Shmulik's "he waved at me" is broken by **Din's v3 claim itself** pinned as evidence ("ב-23:10 אני הוצאתי את הירוק, עם האפוד של צביקה"). It does not exist before Din breaks, so the gating is free and the scene plays as one suspect's words thrown at another.
9. **Fake cross-phone dependency on "ש.פ."** Tzvika's message already says "with the vest", so [A] alone breaks Din v2. *Fix:* the message reads "ש.פ. הלילה, 23:00. כרגיל, עם הציוד. ואל תדבר עם אף אחד." Only the treasurer's ledger [B] explains both words: "זיכוי ש.פ. (שירותי פחים), גג, 300" and "ציוד ועד: אפוד זוהר ×1, מושאל לש.פ.".
10. **The "Moti" chat.** (i) Tzvika writes "תביא סוודר" to a woman: keep it, but make it a rule: Tzvika always addresses "Moti" in the masculine as cover; Riki avoids gendered first person until she loses her temper. (ii) **CHANGE:** the timed "new message from Moti" the next day is dropped (she knows he is dead). The feminine slip is her third unread message, 22:50: "אני עומדת פה כמו מטומטמת עם הסוודר שלך." (iii) v1 needs a single break item: Tzvika's 22:18 message to "Moti".
11. **Motive list.** "Stop the signing" is arguably true of the real culprit; no developer-specific distractor. *Fix:* the culprit is shown to be **for** the project (he signed first, and wants the new lift for his knee); add "the victim reneged on a side deal". Full list in 1(f).
12. **False confession refuted by "no drag marks".** Weak. *Fix:* two clean refuters: the dumpster camera's second clip (he is inside the dumpster with a torch at the minute he "pushed" the victim) [B], and the developer's 23:34 "אני למטה בחניה" [A] (the developer stood in that car park 23:30–23:50 and saw nobody).
13. **Pnina's break must not be possible in act 1,** or the twist leaks before the alibi hunt has been played. *Fix:* her cataract message is old history; all old history arrives at the start of act 2 through one device, "הגיבוי המלא שוחזר" (also brings the full Din chat and nineteen years of the protocol ritual).
14. **Pacing holes.** Act 3 has no turn and almost nothing new on [A]; act 1 gives [B] little to do before documents arrive. *Fix:* see beat sheet. Act 3 gets a lock on [A], the culprit's last lie, and the cut-off draft as the final "aha".
15. **Who rode the lift at 22:21/22:34** rests on habit only. *Fix:* add a question-gated witness as a second path: Ido v3, asked "ראית מישהו בלובי?", answers that at about 22:35 the treasurer stepped out of the lift with the binder, "אמר ערב טוב ואפילו לא העיר לי על השקים". (Question-gated, so it is redundancy, never the only path.)

**P3**

16. Din "found him cold" 46 minutes after death: change to "לא זז, והיד שלו הייתה קרה כמו הפח". It is colour, not proof.
17. Make deliberate: the lift log has **no ride from −1 to 4** after the meeting. The chairman never went home. Nobody remarks on it.
18. The nine silent minutes 22:26–22:34: he flattened the remaining cartons. Scene report: "כל הקרטונים בכלוב שוטחו למשעי, פרט לאחד, בידי המנוח."
19. **CHANGE:** the garden permission year 1987 → **1986** (the demo case already uses 1987 as a lock code, and I use the year as a code here).
20. Document count had drifted past 20. Merge to 17 (list in 1(e)).
21. The legal fact that clears the developer (powers of attorney lapse on death) must be printed in a document clause, not asserted.

## 1(c) Master timeline (truth)

Places: shelter, garbage room and open car park on −1; lobby and flat 1 (Shmulik) on G; flat 2 Pnina (kitchen directly above the garbage room); flat 4 Ido+Noa; flat 6 Riki; flat 8 Tzvika; roof room Din. One lift, one stairwell.

| Time | Event | Who can know |
|---|---|---|
| 19:00 | Ido drags the first rubble sacks through the −1 corridor | 19:10 Tzvika complains in the group (explains tile dust and footprints) |
| 20:00–22:00 | Meeting in the shelter. Developer's pizzas. Slide 14 (ramp where the garden is) about 21:40. Riki shouts about parking. Tzvika: inspector at 08:00 for flat 4; signing at 09:00; "מי שלא חותם, אני פותח את התיק". Noa: "אני ארצח אותו" (the treasurer minutes it) | everyone |
| 21:31 | lift −1→roof: Din leaves early | log |
| 22:01–22:06 | lift: Pnina →1, Ido+Noa →2, Shmulik →G (with binder), Riki →3. **Tzvika stays on −1** | log |
| 22:02–22:15 | developer sits in his car in the street, then drives off | – |
| 22:07 | group: Shmulik asks about the ramp in slide 14. Tzvika: "שמוליק, לא עכשיו." | [A] |
| 22:09–22:17 | parking fight in the group (their private theatre) | [A] |
| 22:10–22:57 | Pnina on the corded kitchen phone with her sister in Haifa | printout [B] |
| 22:12 | missed call Shmulik→Tzvika | system line [A] |
| 22:16 | Noa in the group: until when is the pharmacy on Bialik open | [A] |
| 22:18 | Tzvika → "Moti": "10 דקות. מסדר את המקלט. תביא סוודר, קר למעלה." Last sent message | [A] |
| 22:19–22:29 | Ido at the neighbours' dumpster, continuous on their camera. 22:22–22:28 fights the lid, falls in, climbs out (scratch, dust, ring lost) | [B] |
| 22:20 | lift 2→G: Noa leaves. Pharmacy door camera 22:24, till 22:38 | [B] |
| 22:21 | lift G→−1: Shmulik, binder open at the 1986 tab ("רציתי שיקרא") | log |
| 22:23 | Tzvika photographs the carton. Shmulik is already talking to him | [A] act 2 |
| 22:24 | lift 3→roof: Riki (door held 40 s on 3) | log |
| 22:25 | Tzvika, not looking up, types the tenants' notice about cartons. "שמוליק, לא עכשיו." Draft stops mid-word | [A] act 2 |
| 22:26 | the blow. Pnina hears it through the floor, tells her sister, posts in the group | [A], Pnina v2 |
| 22:26 | developer fuels on Jabotinsky (pump transponder record + receipt) | [B] |
| 22:27 | Din's live stream: a crash on the roof, Din: "רגע, יש לי שכנה על הגג", viewer: "מי זאת מקללת ברקע??" | [B] |
| 22:26–22:34 | Shmulik stands there. Flattens the cartons. The phone buzzes at 22:31 | – |
| 22:31, 22:40, 22:50 | Riki's three messages. Never read | [A] |
| 22:34 | lift −1→G: Shmulik. One brass corner stays under the orange bin | log, [B] |
| ~22:35 | Ido crosses the lobby with sack 2, sees him leave the lift | Ido v3 answer |
| 22:36–22:41, 22:46–22:50 | Ido, runs 2 and 3 | [B] |
| 22:47 | lift G→2: Noa home, flat empty | log |
| 22:52 | lift roof→3: Riki gives up | log |
| 22:55 | Ido home, dusty and scratched | – |
| 22:58 | Shmulik posts the minutes. First time in 19 years without "מאשר. צ." | [A] |
| 23:00 | Din ends the stream | [B] |
| 23:01 | lift G→1: Shmulik to Pnina, weekly rummikub | log |
| 23:05 | lift roof→−1: Din | log |
| 23:08–23:10 | Din, in the chairman's vest, wheels the green bin (pre-staged in the corridor) to the kerb. Pnina at the window: "הנה צביקה." Shmulik: "כמו שעון. אפילו הרים לי יד." | Pnina, Shmulik |
| 23:12 | Din goes in for the orange bin, finds him, hangs the vest on its hook, runs up the stairs (no lift row) | Din v3 |
| 23:14–23:17 | lift 3→4→3: Riki knocks on his door | log |
| 23:15–23:50 | Noa in the bathroom | – |
| 23:21 | lift 2→G: Ido. Camera 23:24–00:02: inside the dumpster with a phone torch | [B] supplement |
| 23:30–23:50 | developer in the car park with the envelope; 23:34 "אני למטה בחניה. יורד?" (later deleted) | [A] recovered |
| 23:53–00:16 | Noa walks round the block looking for Ido | lift rows |
| 00:04 | lift G→2: Ido | log |
| 00:31 | lift 1→G: Shmulik | log |
| 05:58 | Shmulik waters the lemons | Pnina hears |
| 06:45 | the cleaner finds the body. Only the green bin is out | – |

Police starting position: death 23:10–01:00 (pathologist's range 22:00–01:00, cut by "seen alive at 23:10").

**Alibis at the real minute (22:25–22:26)**

| Suspect | Where | Proof | Phone | Act |
|---|---|---|---|---|
| Riki | roof | her voice + viewer comment on the stream 22:27; lift 3→roof 22:24 | B | 2 |
| Din | roof room, live | stream transcript with timestamps to 23:00 | B | 2 |
| Pnina | kitchen, corded phone | printout 22:10–22:57 + her own 22:26 post | B + A | 2 / 1 |
| Ido | neighbours' dumpster | continuous clip 22:19–22:29 | B | 2 |
| Noa | pharmacy | door camera 22:24, till 22:38 | B | 2 |
| Developer | petrol station | transponder record 22:26 | B | 2 |
| **Shmulik** | "typing at home" | nothing | – | – |

**Can an innocent be "proved" guilty?** Checked each: only Din had a route (alone with the body), closed by fix 2 plus the fact that the binder went back to flat 1. Nobody else can be placed in the room. **Can the culprit be proved uniquely?** Yes, two independent paths: (i) physical: meeting photo, lab report, seizure list; (ii) behavioural: the knowingly false "he waved", the minutes sent with nobody left to approve them, the lift round trip, Ido's lobby sighting.

## 1(d) Suspect table

One breakable lie per version. "R:" = reaction (no version change).

| Suspect | Version: lie | Broken by | Phone | Act | Next version says | Finally cleared by |
|---|---|---|---|---|---|---|
| **Riki** | v1: "Six years I haven't exchanged a word with him outside the group. I went to bed." | Tzvika's 22:18 message to "Moti" (after matching the number in the chat header [A] with her statement form [B]) | A | 1 | v2: "He has my number because of a leak. I went up to check the boiler." | stream 22:27; no access to the binder |
| | v2: "It's plumbing." | her 22:50 message (feminine form, his sweater) **or** a photo from the hidden album (lock L1) | A | 1 | v3 truth: six years. Waited 22:24–22:52, knocked 23:15. "הוא תמיד ענה לי תוך דקה." | |
| | R: parking sign and chain found in the garbage room | – | B | 1 | "זה המשחק שלנו." Closed by gallery photo (he cut the chain three days earlier, grinning) | |
| **Developer** | v1: "Left 22:05, drove home." | his recovered 23:34 message | A | 1 | v2: "I came back to give him a reading copy. He didn't come down." | transponder 22:26; the POA clause: he needed him alive at 09:00 |
| | v2: "A reading copy." | side letter found in his car (flat 8 gets roof flat + store) | B | 1 | v3 truth. Also a pinnable claim: "I stood in that car park 23:30–23:50. Nobody came." | |
| **Din** | v1: "On the roof all night, headphones." | lift log, roof→−1 23:05 | B | 2 | v2: "Took my rubbish down, left it by the door." | stream to 23:00; the four time pins; binder chain |
| | v2: "Just my rubbish." | Tzvika's "ש.פ. … עם הציוד" message **or** the ledger line | A / B | 2 | v3 truth, two pinnable claims: "I took the green bin out at 23:10 in his vest" and "at 23:12 he was lying there" | |
| **Pnina** | v1: "I saw Tzvika at 23:10. I see everything." | her old message about the postponed cataract operation | A | 2 | v2: "I saw a vest." Adds the bang "באמצע זהבה". Denies the letters | corded-phone printout + her 22:26 post |
| | v2: "Anonymous letters? I sign what I write." | the anonymous letter (ends "בינתיים.") | B | 2 | v3: letters and serial 106 reports admitted | |
| **Ido** | v1: "On the sofa together from ten." | inspection report (clip 22:19–22:50, fine) | B | 2 | v2 **false confession**: car park, about 23:30, "Noa was asleep" | first clip 22:19–22:29 |
| | v2: the confession | supplement clip 23:24–00:02 [B, conditional] **or** developer's 23:34 message [A] **or** developer's car-park claim [B] | B / A | 2 | v3 truth: rubble, the ring, he thought it was Noa. Gated question: the lobby sighting | |
| **Noa** | v1: same sofa | pharmacy confirmation [B] **or** her own 22:16 group message [A] | B / A | 1–2 | v2: "Paracetamol. Ido was home the whole time." | pharmacy door camera 22:24 |
| | v2: "Ido was home." | inspection report | B | 2 | v3 truth: the test; the 23:53 walk; she thought it was Ido | |
| **Shmulik** | v1: true: "typed the minutes, posted 22:58, at Pnina's from 23:00". Lie: "At 23:10 we saw Tzvika from the window. He waved at me." | **Din's v3 claim** (pinned) | B | 2 | v2: "Then I was mistaken. A vest is a vest. Pnina said 'there he is'." | **not cleared** |
| | v2: "An honest mistake." | ledger in his own hand ("ש.פ.") [B] **or** Tzvika's "תרשום לילד זיכוי על הפחים ואל תכניס לפרוטוקול" [A] | B / A | 2 | v3: "I knew it was the boy. He has no lease, I didn't want to drag him in. From the meeting until eleven I was at home." | |
| | v3: "I was at home." | lab report (brass binder corner) **or** seizure list (binder, three corners, flat 1) | B | 3 | v4 (last): "I went down to show him the 1986 minutes. He slipped on a pizza carton and hit the bin. The binder fell out of my hands." | |
| | v4: "He slipped." (`refutedBy`, no break) | pathology report; scene report (carton in his hand, not under his foot) | B | 2/1 | – | confession only in the epilogue |
| | R: cash deposits = "collection" | books of the committee (deposits equal, to the shekel, the debts in Tzvika's "לא משלמים" note [A]) | B | 2 | "אני משלים. שלא יריבו. אל תספרו להם." | |

Checker notes: every lie above has a refuter reachable without questions within one act; nobody's last version has a break; all seven lie at least once.

## 1(e) Beat sheet and content counts

**Act 1, starter: "מי שנא את צביקה".** Question: who wanted him dead between 23:10 and 01:00?
- Opening state: everyone hated him, the treasurer and the old lady have the best alibi in the building (each other).
- Mid-act turn (minute 24–32): the developer came back at night, and the side letter shows the defender of the tenants sold the building for a penthouse.
- Laughs: the signature on every message, the bag-offender photos, 106 confirmations arriving for a dead man, the developer's brochure language, the "Moti" double entendres.
- End-of-act reveal: "Moti the plumber" is the arch-enemy from floor 3. Enemy = lover.
- Cliffhanger (minute 40): lab note, tile dust and a shoe print in the garbage-room corridor match flat 4.
- Ready condition: `ver:` Riki v2 or developer v2.

**Act 2, main: "מה באמת קרה בלילה".** Question: whose alibi for 23:10–01:00 is false?
- Opens with the full backup (old history on [A]) and the lift log on [B].
- First third: flat 4 falls apart. Sofa lie breaks, Ido **confesses**. TV banner "הודאה!".
- Mid-act turn: the confession is nonsense (he was inside a dumpster looking for his wedding ring). Reaction shot: the treasurer has been paying other people's dues for years. He is now the nicest man in the building.
- Soft moment (minute 28): Noa posts to the building group by mistake, deletes.
- End-of-act reveal: Din took the bin out. The chairman had been outsourcing "his" nightly duty for two years, and at 23:12 he was already on the floor. Official update: time of death moved. Every alibi collected so far is worthless.
- Cliffhanger: the treasurer said "he waved at me". At whom?
- Ready condition: `ver:` Din v3.

**Act 3, dessert: "הגינה".** Question: who was in the garbage room at 22:25, and what was taken from them?
- Opens with the lab report: the metal part is the brass corner of an office binder not made since 1998.
- Mid-act turn (minute 14): seizure list. A binder with three corners, open at the 1986 tab, "מריח מטישו לח". The treasurer's last version: "he slipped."
- Motive assembly: lock L4 (deleted chat with the developer) + annex ז.
- Final "aha", earned by the players themselves: the unlocked draft from act 2 ends mid-word at 22:25. He was typing about cartons while a man begged him for his garden.
- No further twist. Accusation.

**Counts**

| | [A] messages | [A] gallery | [A] notes | [B] documents | [B] versions opened |
|---|---|---|---|---|---|
| Act 1 | 96 (group 46, five private chats 44, municipality SMS 6) | 10 + 3 behind L1 | 4 | 7 | 7 × v1, up to 4 breaks |
| Act 2 | +38 (backup 26, live 12) | +5 (bag series, 22:23 photo) | +3 (passwords, non-payers, locked drafts) | +7 | up to 11 breaks |
| Act 3 | +14 (L4 chat 8, live 6) | +1 | +0 | +3 | 2 breaks + last lie |
| Total | ~148 | 19 | 7 | 17 | 23 versions |

[B] documents (17). Act 1: opening report; scene report I; statement forms (with phone numbers); tenants' file part 1 + floor plan (with car plates); old minutes excerpt; Pnina's statement (event); side letter (event); anonymous letter. That is 8: fold the old minutes into the tenants' file → 7. Act 2: lift log; alibi checks (pharmacy, landline printout, petrol transponder in one document); inspection report; supplement clip (conditional); pathology; books of the committee (locked, L2); stream transcript. Act 3: lab report; seizure list; annex ז with the 1986 minutes and the signature sheet/POA clause.

**Timed events** (minutes of play inside the act)
- Act 1: 4' [A] neighbour: why is only the green bin out, and where is "בוקר טוב דיירים יקרים"; 10' [B] Pnina's statement; 16' [A] municipality SMS: inspector on his way / inspector arrived, no answer; 24' [A] developer's 23:34 message recovered; 32' [B] side letter; 40' [B] lab note on tile dust.
- Act 2: 0' [A] full backup restored; 3' [B] lift log; 10' [A] Pnina's grandson shares Din's sketch: "זה השכן שלכם??"; 16' [B] inspection report; `ver:` Ido v2 + 60 s [B] supplement clip; 22' [A] cloud backup: one new photo (22:23); 28' [A] Noa's misdirected message; 34' [B] pathology; `ver:` Din v3 + 15 s [both] time-of-death update, TV banner.
- Act 3: 2' [B] lab report; 8' [A] Shmulik in the group: "עד למינוי יו"ר חדש אני ממלא מקום. הגבייה כרגיל."; 14' [B] seizure list; 20' [A] Pnina: someone watered lemons at six; 26' [A] developer in the group: "מישהו יודע מי מיופה כוח עכשיו? שואל בשביל חבר."

**Locks**

| Lock | On | Act | Prompt | Code hides in |
|---|---|---|---|---|
| L1 hidden album | A | 1 | "המספר שחוסם אותי כל בוקר (4 ספרות)" | [B] tenants' file: last four digits of Riki's plate in his parking-offence log |
| L2 books of the committee | B | 2 | "קובץ מוגן. סיסמה:" | [A] Tzvika's note "סיסמאות של אחרים": "שמוליק: הכול אצלו 1986. שנת הלימון." |
| L3 drafts note | A | 2 | "קוד הוועד" | [B] inside the books (so L2 first): "קוד ארון הוועד: 3814 (ל"ח, י"ד. רעיון של היו"ר)" |
| L4 deleted chat with the developer | A | 3 | "מספר ההסכם" | [B] annex ז header |

L2→L3 is a deliberate ping-pong: A gives B a password, and what B opens gives A a code.

**Cross-phone moments**
- Act 1 (7): Moti's number ↔ statement form; plate → L1; developer's 23:34 message → confront; side letter ↔ "הפנטהאוז שלי שחור על גבי לבן?"; Noa's 22:16 post → confront; "only the green bin out" ↔ scene report (vest on its hook, clean); Tzvika's 19:10 complaint ↔ tile dust.
- Act 2 (10): password → L2; ledger → L3; "ש.פ." message ↔ ledger; cataract message → confront Pnina; Pnina v2's bang ↔ her 22:26 post; lift 22:24 ↔ "קר למעלה"; deposits ↔ non-payers note; 22:23 photo ↔ carton in his hand; Din v3 ↔ unread divider and the missing nightly photo; "תרשום לילד זיכוי" → confront Shmulik.
- Act 3 (5): agreement number → L4; slide 14 ↔ annex ז; lab report ↔ meeting photo and the note about the corners; seizure "open at 1986" ↔ "שנת הלימון"; pathology ↔ draft time.
Neither phone goes more than about six minutes without something only it can do: in act 1 [B] has seven first interviews plus two event documents; in act 3 [A] has L4 and the assembly of motive.

## 1(f) Accusation options

**Motive** (shuffle). Correct: m6.

| # | Option | Why it tempts | Refuted by |
|---|---|---|---|
| m1 | To hide embezzlement from the committee kitty | odd cash deposits | books + non-payers note: he pays in, not out |
| m2 | Opposed the project and wanted to stop the 09:00 signing | anonymous letters | signature sheet (flat 1 signed first); his messages about the new lift |
| m3 | Years of parking war | the group chat | the romance |
| m4 | To stop the inspector and the renovation report | 106 report on flat 4 | municipality SMS: the report was already filed, the inspector came anyway |
| m5 | To stop him opening the "tenants' file" | his threat at the meeting | the file itself: petty notes; Riki's page is blank |
| **m6** | **Found out that evening that Tzvika had quietly signed away something the killer had tended for decades. An outburst, not a plan.** | | **proof:** annex ז [B]; slide 14 [A]; recovered "הגינה של ש' סגורה. הוא יחתום לפני שיבין." [A, L4] |
| m7 | A romance gone wrong | hidden album | unread messages, the sweater |
| m8 | He was about to evict the roof tenant | no lease | the "ש.פ." arrangement; his thumbs-up on the sketch |
| m9 | He went back on a side deal | side letter | POA clause: his death cancels the deal |

**Method** (shuffle). Correct: h2.

| # | Option | Refuted by |
|---|---|---|
| h1 | Pushed in an argument, head struck the bin | pathology: blow from above by a flat heavy object with a metal corner; bin contact is secondary |
| **h2** | **A blow with the committee's minutes binder** | **proof:** pathology [B]; lab report [B]; meeting photo, four corners [A]; note "הפינות מתפרקות" [A] |
| h3 | Parking sign and chain | lab: brass, not galvanised steel; sign binned three days earlier (photo) |
| h4 | A rubble sack | dust dates from 19:00 (group complaint); no rubble in the room |
| h5 | The committee cash box | seizure list: "קופסת עוגיות דניות, 340 ש"ח, 0 עוגיות, שלמה" |
| h6 | Something in the meeting refreshments | everyone ate the pizza; pathology |

**Culprit proof list:** seizure list; lab report; his v4 claim "ירדתי עם הקלסר". Deliberately **not** on the list: the lift log (it does not name a rider) and Ido's lobby answer (question-gated: the checker requires every item in `solution.proof` to be obtainable without questions).

## 1(g) Moments worth writing

1. The cut-off draft: "דיירים יקרים, שוב נמצא קרטון פיצה שלא שוטח בפח הכת". No signature. The only unsigned text on the phone.
2. Pnina, 22:26, in the middle of the parking fight, and nobody answers her.
3. Scene report, one dry line: all cartons flattened to perfection, except the one in the deceased's hand.
4. Nineteen years of the same private chat: draft, comma corrections, "דיירים" changed to "בעלי דירות", "מאשר. צ." And then 22:58, straight to the group. Typos in it.
5. Tzvika's note: "לקנות לשמוליק קלסר חדש? הפינות מתפרקות. לא. שיחזיק עוד שנה."
6. The tenants' file page on the treasurer: uses the lift between ground and basement, "בזבוז חשמל: 4.20 ש"ח לחודש". Riki's page: "אין הערות."
7. Riki's third message: "אני עומדת פה כמו מטומטמת עם הסוודר שלך."
8. Ido's supplement clip, in inspector's prose: "22:24: החשוד נכנס למכולה בשלמותו. 23:24: החשוד שב ונכנס למכולה, הפעם מרצונו."
9. Shmulik's reaction to the bank statements: "אל תספרו להם. הם יתחילו לשלם ואז מה יהיה לי לעשות."
10. Din's sketch transcript in which he plays Pnina, read before the players interview Pnina. She ends with "בינתיים." So does the anonymous letter.
11. The developer at 09:00 in the lobby with a box of pens, in the group: "ערך. קהילה. מעלית. מי חותם?"
12. Shmulik v4: "19 שנה אני סוחב את הקלסר הזה. פעם ראשונה שמישהו הסתכל עליו." (cut "שימושי" from the earlier draft: too hard for the tone.)
13. Noa's deleted group message, and Pnina two minutes later: "ראיתי. לא אגיד כלום. בינתיים."
14. Password note: "שמוליק: הכול אצלו 1986. שנת הלימון." Funny in act 2, the motive in act 3.
15. A 106 confirmation arriving in act 3 for a complaint he filed at 22:10 that night: "פנייתך בנושא: רכב חוסם, חניה 7, התקבלה."

## 1(h) Engine needs

None is blocking. Everything above is expressible today. Nice-to-have, in order of value:
1. A way to mark a TV timeline entry as **superseded** once a flag is set (the 23:10 sighting should be visibly struck out after the turn). Workaround: author it as `kind: "claim"` that is never confirmed, and add a new factual entry on `ver:` Din v3.
2. Pinnable **system lines** (missed call, "3 unread messages"). Workaround: they stay unpinnable and the adjacent real message carries the evidence.
3. When a confronted item is a legitimate refuter of the chosen claim but the version is not yet the one that breaks on it, the reply is the generic "early" line. Authors should write the per-suspect `early` text so that it does not sound like a miss.

---

# CASE 2: "החתונה של השנה"

## 2(a) Verdict

1. The core (the DJ, a pre-timed stage effect, aimed at the guest singer, hitting the producer because the clock went back and there were two 01:30s) is original and stays. **No core solution element changes.**
2. The clock device is under-specified exactly where it matters: every auto-updating source inside the repeated hour is ambiguous as written, so the fall time and four alibis are not well-defined.
3. Culprit uniqueness leans on "only he could" and on what the others did **not** know. Innocents need positive clearing.
4. Both twists are dumped at the end of act 2, the culprit confesses in full, and act 3 is bookkeeping. The motive list has no wrong motive that fits the culprit, so picking him picks the motive.
5. Fixed below: a strict clock protocol, a presence test at the minute the trap was written, reveals re-ordered across three acts (alone → trap → two clocks → wrong target), and near-miss distractors. The second twist is of a different kind from case 1 (identity of the **target**, not of a witness's sighting) and bigger.

## 2(b) Problems and fixes

**P1**

1. **Ambiguous stamps in the repeated hour.** The fitness log "01:40", Shiran's call "01:32–01:52", Tzipi's selfie "01:41", the drone log, the toll charge: all from auto-updating devices, all inside 01:00–02:00, so each could be K or H. *Fix, the clock protocol:*
   - Exactly three sources never update and are internally unambiguous: **gate system, time-lapse camera, DJ laptop + effects controller.** Nothing in the game ever says so.
   - Chat messages are disambiguated by **order** only (the suppliers' group reads 01:52, 01:58, 01:03, 01:11).
   - Exactly two police exports from auto-updating devices carry a UTC offset, as real exports do: the fitness log ("01:40:02 +03:00") and the bride's call log ("+03:00"). The singer's taxi invoice in act 3 carries "+02:00". Nobody comments on it.
   - Everything else that would fall inside the repeated hour is moved out of it or anchored to a time-lapse frame (Tzipi's selfie shows the white flash behind her; the drone log is replaced by drone **video** in which the flash is visible).
2. **Uniqueness of the culprit.** "Only he can embed a cue" plus "the others did not know about the slot" is absence of evidence. *Fix:* the cue was written at **22:14** on the booth laptop (show-file metadata [B]). The gate log [B] shows that at 22:14 only the producer, the DJ and the gardener were on the grounds: the photographer left at 21:35, the chef arrived 23:40, the best man 23:55, the groom's mother 00:05, the bride 00:10. Time-lapse frame 22:14 [A]: one man at the booth, laptop open. Every innocent is cleared positively by being elsewhere at the minute that matters.
3. **Reveals and confession.** `notes.md` ends act 2 with "the trap fired at the wrong hour and she was not the target" and gives the culprit a truthful v4. *Fix:* four reveals over three acts (see 2(e)); the culprit's last version admits a cue and lies about its purpose ("an entrance effect she ordered; I tested it when she said the stage was hers"). The players must prove the real target.
4. **Checker model.** The culprit is not at the scene at 01:40, and messages with non-monotonic displayed times fail the chronology check. *Fix:* (i) author `solution.crime` as the **writing of the cue**: Saturday 22:10–22:20, place "booth". Culprit there, everyone else covered elsewhere (which is fix 2 anyway). (ii) Use three `day` indices: 0 = Saturday until midnight, 1 = Sunday 00:00–01:59 K, 2 = Sunday from 01:00 H. See 2(h) for the one small engine change this needs.
5. **Motive list leaks.** All wrong motives belong to other suspects. *Fix:* two wrong motives that fit the DJ: "she was about to expose that his sets are bought playback" and "revenge on her for taking him off stage at 23:00". The second is the near miss; it is refuted by the content of the cue and by his 01:45 message.
6. **The act-2 turn hangs on one item** (the photographer's phone photo, which exists only after his v3). *Fix:* three more independent routes to "two 01:35s": gate exit 02:15 [B] against her taxi receipt 01:20 [A]; the message order in the suppliers' group [A]; the singer's manager's statement [B] ("sound check 01:30 to 01:50, your producer never showed") against frames 01:30–01:40 [A] that show only the producer on a ladder.

**P2**

7. **Voice notes at 21:50 and 22:05 state the motive outright,** and `notes.md` opens them in act 2. *Fix:* the producer answered the DJ's question by **phone** (a system line "שיחה יוצאת, 3 דקות"). What is visible from act 1 is only her text at 22:06: "ושלא אראה אותך ליד הבמה ב-01:30." Reads as: he knew she would be there. The two voice notes are "restored" in act 3.
8. **The groom's day.** He wakes in Eilat at dawn and first writes in the evening; "near Sapir" then "jam at Mitzpe Ramon" is not one road. *Fix:* night bus leaves Tel Aviv 01:45 H, he wakes at the Eilat terminal at 07:10, tries his own number all day (the best man has his phone on silent: 31 missed calls, a gag for the epilogue), falls asleep on a beach chair until 15:00 (sunburnt on exactly one half of his face), finds the save-the-date magnet with the producer's number in his jacket at about 20:30. Route: Ketura junction, road 40, Mitzpe Ramon.
9. **Dry-ice residue** does not survive five hours and CO2 jets leave none. *Fix:* the cue also fires the confetti cannon. Scene report: white confetti on the ladder rungs and in her hair, although the cannons were loaded for the next evening.
10. **"Cue 18"** in the perfect ending turns a fool into a repeat offender. **CHANGE:** dropped. Stakes in act 3 are social (he volunteers to "take the evening to the end") and comic (the groom), not a second attack.
11. **Photographer v2 is circular** (broken by a photo he hands over only in v3). *Fix:* v2 is broken by the gap in his own frames or by the producer's instruction to him; the photo is a document gated on his v3.
12. **Bride v3 leaks "after the clock change" in act 1.** *Fix:* her v2 breaks only on the deposit receipt, a [B] document of act 2.
13. **Why is this a murder inquiry, and why is there a wedding?** State both in the opening documents: the ladder was found standing neatly four metres from the body; and "חוק 1 של מיקי: האירוע מתקיים. תמיד." All six suspects are at the reception, which is why they can be questioned between courses.
14. **The 01:50 frame** (the DJ picking up the ladder) would put him in the spotlight in act 1. *Fix:* it arrives in act 2, after the controller log, and plays as a `reaction`.
15. **Smartwatch with fall detection would have called for help.** *Fix:* a cheap fitness band: step count stops at 01:40 (14,203 steps that night).
16. **How the gate log names people.** *Fix:* personal gate codes ("חוק 3: כל אחד והקוד שלו"); the full export shows code and owner.

**P3**

17. Staging: the body lies upstage, behind an opaque flower wall, which is why a sound check can happen on the same stage. Say it once, drily, on the map.
18. Nobody reacted to the effect at 01:40 because the automatic test set had been flashing since 00:30. The chef in the group at 01:52: "מי משחק עם האורות? המשגיח התעורר."
19. The DJ learns of the death from the venue manager's 07:20 message; he deletes the cue at 07:50.
20. Table 23 ("חברים של מיקי מהעבודה הקודמת" are her parents): keep it out of the investigation and pay it off in the epilogue only.
21. Documents: cap at 16 (list in 2(e)).
22. Spelling: use "טראס" consistently for the lighting truss, and show it on the map.

## 2(c) Master timeline (truth)

Columns: real order top to bottom; "shown as" is what the source prints.

| Real time | Shown as | Event | Source, phone |
|---|---|---|---|
| Sat 19:02 | 19:02 | producer sends seating plan v8 | chat [A] |
| 20:31 | 20:31 | producer enters | gate [B] |
| 21:05–21:35 | same | photographer in, sets time-lapse (first frame 21:15), out | gate [B] |
| 21:20 | 21:20 | DJ enters | gate [B] |
| 21:50 | 21:50 | DJ voice note: what is "א"א" in tomorrow's running order? | [A] act 3 |
| 21:58 | – | producer phones him, 3 min | system line [A] |
| 22:06 | 22:06 | producer text: "ושלא אראה אותך ליד הבמה ב-01:30." DJ: "אסי מבין. אסי תמיד מבין. 🙌" | [A] act 1 |
| 22:12 | 22:12 | bride to producer: surprise for the groom closed? bringing the cash tonight | [A] |
| **22:14** | 22:14 | **cue 17 added to the show file.** Frame 22:14: one man at the booth | metadata [B], frame [A] |
| 22:10–22:20 | – | bride at her parents'; groom's mother at home (22:15 message about table 2); chef at the factory dock (delivery note 22:10); photographer on the road; best man and groom at the groom's flat (22:18 group selfie to the producer) | chats [A], delivery note [B] |
| 23:00 | 23:00 | producer to suppliers: clocks change tonight, whoever is late tomorrow never works with her again | [A] |
| 23:40 | 23:40 | chef in, with truck | gate |
| 23:55 | 23:55 | best man, groom, two friends in | gate |
| Sun 00:05 / 00:10 | same | groom's mother in / bride in (taxi) | gate |
| 00:20 | 00:20 | frame: chef unloading frozen cartons | [A] |
| 00:30 | 00:30 | DJ starts the automatic "test set" | controller [B] |
| 00:50 | 00:50 | bride in a white robe eats standing by the smoker | chef v3 |
| 01:13 | 01:13 | frame: three men carry a figure with a sack over its head | [A] |
| 01:15 | 01:15 | best man's car out | gate [B] |
| 01:20 | – | DJ walks to the smoker | chef v2 |
| 01:22 | 01:22 | photographer in; flies the drone from the car park to about 01:47 | gate; drone video |
| 01:30 K | 01:30 | producer up the ladder at the left truss, as her running order says | frame [A] |
| 01:32–01:52 K | 01:32 +03:00 | bride on a video call with her sister, bridal suite | call log [B] |
| 01:36 K | 01:36 | frame: a figure in white passes the stage (groom's mother, trying on her suit, on her way to the seating board) | [A] |
| 01:38 K | 01:38 | chef's voice note to the group; behind him the DJ asks for another cut, and the music changes by itself | [A] |
| 01:39:30 K | 01:39 | frame: producer alone on the ladder | [A] |
| **01:40:00 K** | 01:40 | **cue 17 fires:** CO2 jets, strobe, monitor feedback, confetti, 20 s blackout, LED text. Frames: white, black, then a ladder on the floor | controller [B], frames [A] |
| 01:40 K | 01:40:02 +03:00 | steps stop | fitness log [B] |
| 01:41 K | 01:41 | groom's mother's selfie with the corrected board; white flash far behind her | [B] |
| 01:45 K | 01:45 | DJ to producer: "נו? איפה האמן האורח שלך? במה ריקה. הבריז?" | [A] |
| 01:50 K | 01:50 | frame: DJ lifts the fallen ladder and stands it at the side. He cannot see behind the flower wall | [A] act 2 |
| 01:52, 01:58 K | same | suppliers' group chatter | [A] |
| 02:00 K = 01:00 H | | **clock goes back** | |
| 01:03, 01:11 H | 01:03, 01:11 | suppliers' group chatter (appears after 01:58) | [A] |
| 01:04 H | 02:04 | groom's mother out | gate |
| 01:05 H | 02:05 | singer's van in | gate |
| 01:10 H | – | bride pays the manager cash in the car park (receipt) | [B] act 2 |
| 01:15 H | 02:15 | bride out | gate |
| 01:20 H | 01:20 | her taxi pickup; she forwards the receipt to the producer | [A] |
| 01:25 H | frames stop at 02:25 | photographer switches the time-lapse off, as instructed | frames [A] |
| 01:30–01:50 H | – | sound check. DJ at the booth, sulking. Manager: "the producer never showed" | manager's statement [B] |
| 01:35 H | 01:35 | photographer's phone photo through the hedge: singer at the mic, same spot, no ladder | [B] after his v3 |
| 01:45 H | – | night bus leaves Tel Aviv with the groom asleep | – |
| 01:55 H | frames resume 02:55 | time-lapse on again | frames [A] |
| 01:58 H / 02:10 H / 02:20 H | 02:58 / 03:10 / 03:20 | singer out / DJ out / photographer out | gate |
| 06:30 | 06:30 | the gardener finds her | – |
| 07:10 | – | groom wakes in Eilat | – |
| 07:20 | 07:20 | venue manager tells the suppliers' group | [A] |
| 07:50 | 07:50 | cue 17 deleted from the show file; the controller keeps its own log | metadata [B] |
| Sun evening | live | reception; play time. Act 1 ≈ 19:30–20:30, act 2 ≈ 20:30–21:45, act 3 ≈ 21:45–22:50; singer due 23:00 | events |

**Who knew what about the 01:30 slot.** Producer: both. Bride: the real one ("after they move the clock, that's what she said"). Photographer: the real one (told to switch off "ב-01:25 החדשה"). DJ: one "01:30", no idea there were two. Chef, groom's mother, best man: nothing.

**Can an innocent be "proved" guilty?** The photographer is the dangerous one (controls time stamps, switched the camera off, was threatened by the victim). Closed by: off the grounds 21:35–01:22 (gate), so not at the laptop at 22:14; his gap is at the instructed time; he knew the correct hour. **Unique proof of the culprit:** (i) metadata 22:14 + gate presence + frame 22:14; (ii) his 01:45 message, which only someone waiting for the singer at the first 01:30 would send; (iii) deletion at 07:50, half an hour after the news; (iv) controller log: source "timecode, DJ line".

## 2(d) Suspect table

| Suspect | Version: lie | Broken by | Phone | Act | Next version says | Finally cleared by |
|---|---|---|---|---|---|---|
| **Bride** | v1: "Asleep at my parents' from eleven." | gate log, in 00:10 | B | 1 | v2: "Came to check the chuppah flowers, fifteen minutes." | gate: off the grounds at 22:14; call log; knew the real slot |
| | v2: "Fifteen minutes." | deposit receipt of the singer's company | B | 2 | v3 truth: the surprise singer, the cash, the kubbeh. "אחרי שמזיזים את השעון, ככה מיקי אמרה." | |
| **Groom's mother** | v1: "At home. Who goes out the night before her son's wedding?" | gate log, in 00:05 | B | 1 | v2: "I brought the last cheque." | gate at 22:14; selfie with the flash behind her |
| | v2: "Only the cheque." | the printed seating board with her handwriting (against plan v8 [A]) | B | 2 | v3 truth: re-seating, the white suit, the loan from aunt Bracha (now at table 31) | |
| | R: bounced cheque | producer's note: instalments already agreed | B / A | 2 | "היא הסכימה. היא רק רצתה שאבקש יפה." | |
| **Chef** | v1: "Alone at the smoker all night. Saw nobody." | his own 01:38 voice note | A | 1 | v2: "The DJ was with me from 01:20. He asked me not to say he left the booth." Still: "everything is hand-made." | gate: arrived 23:40; voice note |
| | v2: "Hand-made." | factory delivery note (against the 00:20 frame [A]) | B | 2 | v3 truth: frozen starters; the bride ate at his station. Gated question: "ב-01:39 הוא אמר לי: בוא תראה משהו יפה." | |
| **Photographer** | v1: "Set the time-lapse at nine and went home. It runs by itself." | gate log, in 01:22 (or the drone video) | B | 1–2 | v2: "A drone reel for my portfolio. I never touched the time-lapse." | gate: out 21:35–01:22 |
| | v2: "Never touched it." | the gap in the frames (02:25–02:55) **or** the producer's instruction in their chat | A | 2 | v3 truth: switched it off "ב-01:25 החדשה, כמו שביקשה"; sells pictures to a gossip site; hands over the 01:35 photo | |
| | R: producer's threat "תמונה אחת באתר הזה ואתה גמור" | – | A | 2 | "היא איימה על כולם. זה היה סימן שהיא סופרת אותך." | |
| **Best man** | v1: "With the groom at his place. Football, sleep." | gate log 01:15 **or** frame 01:13 | B / A | 1 | v2: "A small stag do at the bar. We took him home. He's getting dressed." | gate at 22:14; toll charge |
| | v2: "He's getting dressed." | the groom's message from Eilat (event, act 2) | A | 2 | v3 truth: the prank; the phone and wallet "for safekeeping"; six bottles | |
| **DJ** | v1: "At home. Asi needs eight hours before an event." | gate log, in 21:20 | B | 1 | v2: "At the booth all night. Live lighting check, hands on the mixer. Saw nothing." | **not cleared** |
| | v2: "Hands on the mixer." | chef's 01:38 voice note **or** chef's v2 claim | A / B | 1–2 | v3: "The set is pre-recorded. All of Asi's sets are. Don't tell. I ate at the smoker. Whatever happened on stage, I touched nothing and nothing was programmed." | |
| | v3: "Nothing was programmed." | effects-controller log (lock L3) **or** show-file metadata | B | 2 | v4 (last): "There was a cue. An entrance effect she asked for. I tested it at the hour she said the stage was hers, so she could see it. I didn't know she'd be on a ladder." | |
| | v4: "She ordered it; it was for her to see." (`refutedBy`) | reconstructed content of cue 17 [B, act 3]; his 01:45 message [A]; restored voice notes [A, act 3] | B / A | 3 | – | confession only in the epilogue |
| | R: frame 01:50 | – | A | 2 | "הרמתי סולם שנפל. מה, להשאיר סולם באמצע במה? חוק 4." | |
| | R: receipt for purchased sets | – | B | 2 | "כולם קונים. אסי לפחות קונה טוב." | |

## 2(e) Beat sheet and content counts

**Act 1, starter (reception): "כולם ישנו בבית".** Question: who was in the garden last night, and why does every one of them say they were not?
- Texture: phone A is running a wedding. Suppliers who do not know keep asking her things.
- Mid-act turn (minute 9): the gate log. All six were there.
- Red herrings land: a figure in white near the stage (01:36); three men carrying a body-shaped thing with a sack on its head (01:13); the bride "left half an hour after".
- End-of-act reveal (minute 44): fitness log and frames arrive together. At 01:39:30 she is alone on the ladder. At 01:40 she falls. Nobody is within eighty metres. An impossible murder.
- Cliffhanger: and the groom is not answering his phone.
- Ready condition: any two v2 reached.

**Act 2, main: "הכול הפקה".** Question: how do you knock a woman off a ladder from the other side of the garden?
- Minute 3: an unknown number: the groom is in Eilat. Phone A now knows something phone B's best man is lying about.
- Mid-act turn: lock L3 opens the controller log. 01:40:00, cue 17, source: timecode from the DJ line. It was a machine. And the booth was empty (chef's voice note).
- Counter-beat (minute 20): the venue manager's statement: without her the DJ does not go on; she was the only one who wanted him. Why would he hurt his patron?
- The culprit retreats twice: playback confession (his "secret", a decoy), then "a cue she ordered".
- End-of-act reveal: the photographer's photo. Same spot, same "01:35", a singer at a microphone and no ladder. Two frames of one place at one time that cannot both be true. There were two 01:35s last night.
- Cliffhanger: so who was supposed to be standing there?
- Ready condition: `ver:` DJ v4 **and** (`pin:` the 01:35 photo **or** `ver:` bride v3).

**Act 3, dessert: "למי זה היה מיועד".** Question: who was the target?
- Minute 2: cue 17 reconstructed. Jets aimed at the microphone position, feedback in the vocalist's monitor, LED text: "הבמה הזאת תפוסה".
- Minute 8: voice notes restored: 21:50 and the producer's answer he never forgave: "מחר אתה עד אחת עשרה ואז יורד. תתמודד."
- Lock L4: the producer's chat with the singer's manager: "01:30, אחרי הזזת השעון. במה סגורה. בלי ספקים, בלי מצלמות."
- Final "aha", earned: the running order was in front of them from the first minute. Two lines say 01:30. He aimed at the first one.
- Live pressure: the manager asks who replaces the producer at 23:00; the DJ offers to "take the evening to the end"; the groom reaches the gate.

**Counts**

| | [A] messages | [A] gallery | [A] notes | [B] documents | [B] versions opened |
|---|---|---|---|---|---|
| Act 1 | 92 (suppliers' group 40, six suspect chats 40, live 12) | 12 (set-up photos 6, frames 6) | 4 (running order, rules, seating v8, locked commissions) | 6 | 6 × v1, up to 6 breaks |
| Act 2 | +36 (groom 8, bride 4, live 14, venue manager chat 6, photographer chat 4) | +8 frames (01:50, the gap, 22:14) | +2 (private running order behind L1, instalments) | +7 | up to 8 breaks |
| Act 3 | +20 (voice notes 4, L4 chat 8, live 8) | +1 | +0 | +3 | last lie only |
| Total | ~148 | 21 | 6 | 16 | 20 versions |

[B] documents (16). Act 1: opening report (with rule 1 and the ladder); scene report I; official event sheet (with order number); gate log (event); scene report II (ladder moved, confetti) (event); fitness log (event). Act 2: full gate export with codes; controller log (locked, L3); show-file metadata; printed seating board; factory delivery note; deposit receipt; venue manager's and singer's manager's statements (one document); bride's call log; the 01:35 photo (conditional). That is 9: merge call log into the deposit-receipt bundle and the two statements stay one → 7. Act 3: cue 17 reconstruction; singer's contract and rider (with taxi invoice "+02:00"); pathology.

**Timed events**
- Act 1: 3' [A] the rabbi: where do I park, and what time is the chuppah; 9' [B] gate log; 16' [A] an aunt who arrived an hour early: "אין פה אף אחד. זה בגלל השעון?"; 22' [A] shared album syncs: frames 00:20, 01:13, 01:36; 30' [A] venue manager: who confirms 550 portions; 36' [B] scene report II; 44' [both] fitness log [B] and frames 01:39–01:41 [A].
- Act 2: 3' [A] the groom; 8' [B] full gate export; 12' [A] bride: why isn't he answering, the best man says he has been in the shower for two hours; 20' [B] the two statements; 26' [A] groom: a cucumber lorry, near Ketura; 32' [A] rabbi: twenty more minutes; chef: fifth round of mini-burgers; 38' [A] frames 01:50 and the gap; `ver:` photographer v3 + 10 s [B] the 01:35 photo.
- Act 3: 2' [B] cue 17 reconstructed; 8' [A] voice notes restored; 14' [A] groom: jam at Mitzpe Ramon, the driver asks if there is room for one more; 20' [A] singer's manager: in the car park, on at 23:00, who replaces her; 26' [A] DJ in the group: "אסי מוכן לקחת את הערב עד הסוף אם האורח לא מסתדר. רק אומר."; 34' [A] groom: at the gate.

**Locks**

| Lock | On | Act | Prompt | Code hides in |
|---|---|---|---|---|
| L1 note "עמלות" | A | 1 | "מספר ההזמנה בגן" | [B] official event sheet |
| L2 note "לו"ז פרטי, מיקי בלבד" | A | 2 | "כמו הקוד שלי לשער" | [B] full gate export (code column) |
| L3 effects-controller log | B | 2 | "קוד ארון הבקרה" | [A] venue manager to the producer: "הקוד של הארון 2580. אל תיתני לדי-ג'יי." |
| L4 chat with the singer's manager | A | 3 | "מספר הקבלה" | [B] deposit receipt |

L2 holds "23:00: א"א עולה. אסי יורד. (להגיד לו בעדינות. או לא.)" It reads as a motive against her, which is what the near-miss distractor needs.

**Cross-phone moments**
- Act 1 (7): gate log ↔ six "I was at home" chats; order number → L1; taxi receipt 01:20 ↔ gate exit 02:15; frame 01:13 ↔ gate 01:15; chef's voice note → confront chef, then DJ; ladder "standing four metres away" ↔ frames of her on it; fitness log ↔ frame 01:39:30.
- Act 2 (10): cabinet code → L3; controller 01:40:00 ↔ white frame; gate code → L2; groom's message → confront best man; plan v8 ↔ printed board; 00:20 frame ↔ delivery note; frame gap ↔ photographer; venue manager's statement ↔ DJ chat; metadata 22:14 ↔ 22:06 text and frame 22:14; the 01:35 photo ↔ frame 01:35.
- Act 3 (5): receipt number → L4; cue content ↔ 01:45 message; rider ↔ running order's second 01:30; restored voice notes → `refutedBy` of the last lie; manager's live question ↔ contract.

## 2(f) Accusation options

**Motive** (shuffle). Correct: m5.

| # | Option | Fits | Refuted by |
|---|---|---|---|
| m1 | She took secret commissions and threatened to expose a supplier | chef | commissions note (L1): she earns from the secret |
| m2 | She was about to tell the bride what happened to the groom | best man | she never knew: his first message arrives after her death |
| m3 | She padded the invoices and the paying family found out | groom's mother | instalments note: the family owes her |
| m4 | She threatened to end the career of whoever leaked pictures | photographer | true threat; he was off the grounds at 22:14 |
| **m5** | **The sabotage was meant for someone else who was due to stand on that spot at that "hour". She was hit by mistake.** | DJ | **proof:** cue 17 content [B]; 01:45 message [A]; restored voice note [A]; L4 chat [A] |
| m6 | She was about to reveal that his sets are bought playback | DJ | her rule 12; her chat: "אני יודעת שזה פלייבק, מאמי. בגלל זה אתה אף פעם לא מפספס מעבר." |
| m7 | Revenge on her for taking him off stage at 23:00 | DJ (near miss) | cue aimed at a microphone and a vocalist's monitor, text addressed to a performer; at 01:45 he asks where the artist is |
| m8 | To get the wedding called off | groom's mother, bride | their v3 |
| m9 | She caught a theft from the event stock | best man | her message: "תחזיר שלושה ואני לא ראיתי." |

**Method** (shuffle). Correct: h3.

| # | Option | Refuted by |
|---|---|---|
| h1 | Pushed off the ladder | frame 01:39:30 |
| h2 | Ladder tampered with in advance | scene report II: ladder intact, locks engaged |
| **h3** | **A stage effect timed in advance, embedded in the set's timecode** | **proof:** controller log [B]; frames 01:40 white/black [A]; scene report II (confetti) [B] |
| h4 | A stage effect fired by hand from the booth | chef's voice note (booth empty); log source "timecode" |
| h5 | A blow with a champagne magnum | pathology: fall |
| h6 | A frozen cut of meat, later smoked and served | the mashgiach's count: forty cuts in, forty out |
| h7 | Something in the midnight tasting | pathology |

**Culprit proof list:** show-file metadata; frame 22:14; controller log; his v4 claim.

## 2(g) Moments worth writing

1. The running order note, long and funny, with the three lines sitting in it from minute one: "01:30 · מיקי: פרחים, טראס שמאל (סולם!)", "02:00 = 01:00 ⏰ להזיז שעון", "01:30 · 🤫 סאונד-צ'ק א"א, במה שמאל. לכבות טיימלפס."
2. "חוקי מיקי", numbered, quoted with awe by suppliers. Rule 1: "האירוע מתקיים. תמיד." Rule 7: "כלה לא רואה בעיות. כלה רואה פתרונות." Rule 12: "די-ג'יי לא צריך לנגן. הוא צריך להרים ידיים."
3. The DJ at 01:45, which reads as sulking the first time and as the whole case the second.
4. The suppliers' group in the small hours: 01:52, 01:58, 01:03, 01:11. Nobody in the group notices.
5. The chef's voice note transcript: "[ברקע: 'בני, עוד נתח אחד לאסי'] [המוזיקה מתחלפת]".
6. The aunt who arrived an hour early and has been sitting alone at table 31 since.
7. The mashgiach, asleep in every frame of the time-lapse but one (01:40, bolt upright).
8. Groom's mother: "זה שמנת." Producer: "זה לבן, ציפי."
9. The groom, borrowed phone: "מיקי זה עומר. אל תגידי לשירן. אני יודע רק שהמספר שלה נגמר ב-7."
10. Best man's speech draft sent for approval; she returns it with 80 per cent struck out and one comment: "את החלק על אילת להוריד." (Written two weeks earlier. About a different trip.)
11. Fitness log, last line: "14,203 צעדים. יעד יומי הושג."
12. Cue 17, reconstructed, line by line like a recipe, ending: "מסך לד: הבמה הזאת תפוסה."
13. The DJ's last version, third person dropping for the first time: "אני לא ידעתי שהיא על סולם."
14. Venue manager, three times through the evening, each more desperate: "מי מאשר לי 550 מנות?"
15. The wall clock in the venue office, in a set-up photo from act 1: an hour ahead of every phone in the picture.

## 2(h) Engine needs

1. **Needed (small): a repeated clock hour inside one chat.** The story requires messages displayed as 01:52, 01:58, 01:03 in that order. With the current schema this is done by raising `day` (index 2 after the shift), which satisfies the chronology check and sorts the TV timeline correctly, but the phone then prints a day separator in the middle of the night, which announces the trick. Request: do not print the separator when the new day's label is identical to the previous one (or is empty). Two day indices can then share one label. No schema change; one condition in the chat renderer and the same in the TV timeline header.
2. Nice-to-have: a day label that can change after a flag (so the TV timeline can head the second block "after the clock change" once the players have found it).
3. Nice-to-have: an ending condition on a specific wrong component (right culprit and method, wrong motive), so the near-miss gets its own text. Today endings select by counts only.
4. Not needed, documented instead: the culprit-absent crime is modelled by authoring `solution.crime` as the preparation window (2(b) fix 4).

---

# CROSS-CASE CHECKS

**Twist kinds.** Case 1: a witness's identification is wrong (who was the man in the vest), so the death moves earlier and the best alibi in the building evaporates. Case 2: nothing moves and every alibi is real; what falls is the assumption that the killer had to be present, and then the assumption about who the victim was meant to be. A pair who played case 1 will look for a shifted time of death in case 2 and will find the clock change, which is a trap for exactly that reflex: it does not move the death, it moves the target.

**Shared mechanics to keep apart.** Case 1 uses a habit broken once (nightly photo, the approval ritual) and a private abbreviation split across phones. Case 2 uses device clocks and message order. Do not use a fitness tracker, a device log with UTC offsets, or a "who was on the premises at minute X" test in case 1; do not use a "habit broken once" clue or an abbreviation that needs the other phone in case 2 (the guest's initials are decoded by a receipt, which is a name, not a habit).

**Foreshadowing audit (at least three, invisible first time).**
- Case 1, the vest: the old lady greeting a courier as the chairman; the roof tenant's rent "credit"; only one bin out and a clean vest on its hook; no lift ride home; no nightly photo. The culprit: the knee and the one-floor lift ride; "לא עכשיו"; minutes posted unapproved; lemons watered at six.
- Case 2, two clocks: the running order; her 23:00 warning; the early aunt; group message order; gate against taxi; the office wall clock; "+03:00". Wrong target: "א"א" in tomorrow's order; "אסי לא מחמם לאף אחד"; LED test slides "הבמה של אסי"; the 01:45 message.

**Characters: voice, want, flaw, unrelated secret** (one line each; authors expand)

Case 1
- Tzvika (victim): signs every message "בברכה, צביקה, יו"ר הוועד", including "כן". Wants order. Petty, never cruel. Likeable through the album and the sweater.
- Shmulik: short, warm, slightly dull, apologises for long messages of two lines. Wants quiet. Secret: pays the non-payers' dues.
- Riki: capitals and exclamation marks in the group, lower case and dry in private. Wants to be chosen in daylight. Flaw: cannot lose an argument.
- Pnina: ends everything with "בינתיים." Wants to be asked. Secret: she cannot see, she hears.
- Ido: voice notes, out of breath, starts with "תקשיבו". Wants to finish the renovation before anyone notices the wall. Secret: the ring.
- Noa: precise, lists, one emoji. Wants to tell him properly. Secret: the test.
- Din: lower case, no punctuation, says "סבבה" to the chairman. Wants a lease. Secret: 40 thousand followers watching sketches about all of them.
- The developer: brochure nouns. "ערך. קהילה. מעלית." Wants a first project. Secret: the "office" is his mother's flat.

Case 2
- Miki (victim): numbered rules, "מאמי", no question marks. Wants the event to happen. Takes a cut from everyone and remembers every child's allergy. Soft spot: table 23.
- Bride: three messages where one would do, then "סליחה". Wants one surprise that is hers. Secret: half a tray of kubbeh.
- Groom's mother: "אני לא מתערבת" before intervening. Wants table 2. Secret: the loan.
- Chef: every dish is "עבודת יד, סבתא שלי". Wants the season to end. Secret: the factory.
- Photographer: sends only pictures and "?" Wants out of weddings. Secret: the gossip site.
- Best man: "אחי" to everyone, including the rabbi. Wants to be legendary. Secret: he has lost the groom.
- DJ: third person, "ידיים למעלה!" in text. Wants one night as the main act. Secret: he has never mixed a set.

**Endings and final images**

Case 1
- Perfect: he is not led away. He is found in the garden, watering, the binder on the bench. He says it himself, including "לא עכשיו". The project is postponed, the garden stays, flat 4 gets a retroactive permit and a ring back from the municipal lost property, Riki is elected chair and signs her first message "בברכה, ריקי, יו"ר הוועד". Final image for the TV: "הפרוטוקול של האסיפה הבאה נכתב, בפעם הראשונה מזה 19 שנה, בכתב יד אחר. מישהו תיקן בו פסיק. אף אחד לא מודה."
- Right on all three, weak proof: the same, but his lawyer (a nephew) says "he slipped" in court for a year.
- Right culprit only: he corrects the players gently on the rest, in the tone of a man reading minutes.
- Wrong: the signing goes ahead at 09:00. The ramp is poured in spring. In the group: "מישהו ראה את שמוליק? הלימונים יבשים. בינתיים."

Case 2
- Perfect: he is walked away from the booth in the middle of a song. **The set keeps playing. Nobody on the dance floor notices the DJ is gone.** The groom walks in wearing the lorry driver's shirt, sunburnt on one half of his face; chuppah at 23:40; the singer sings; aunt Bracha is back at table 2; at table 23 an elderly couple nobody knows cry through the whole thing. Final image: "בשתיים בלילה מישהו שם לב שהשעון במשרד של הגן עדיין מראה שעון קיץ. אף אחד לא תיקן אותו. מיקי הייתה מתקנת."
- Right on all three, weak proof: the same arrest, but he is back at a bar mitzvah in Hadera within a month.
- Right culprit only: "נגד מיקי?! מיקי זה אמא שלי בתעשייה!" He explains the rest himself, offended.
- Wrong: the wedding happens. The DJ plays until morning. Best set of his life. He did not touch a thing.

---

# DECISIONS (follow these when writing the JSON)

**Both cases**
1. One breakable lie per version. Side lies are `reactions` or carry `refutedBy` only.
2. The culprit's last version contains one lie with `refutedBy` and no `breaks`. The confession text lives in `epilogue.reveal` and the perfect ending.
3. Never gate a break; gate its evidence (event, lock, `recover.requires`, or another suspect's claim used as evidence).
4. `solution.proof` lists only items obtainable without questions. Question-gated answers are redundancy, never proof.
5. Every combination inference gets its break keyed on the item from **phone A** where possible, so the police holder has to ask for a pin.
6. Each act: at least five cross-phone moments, at least one lock, and a ready condition tied to that act's reveal.
7. Suggested `interrogations.budget`: case 1 [8, 8, 4]; case 2 [7, 8, 4]. `boardSlots`: 10.
8. Hints: one topic per suspect chain, one per lock, one each for culprit, motive, method (required by the checker), plus in case 1 "what time did he really die" and in case 2 "which 01:30".
9. Write a per-suspect `early` line that sounds like stalling, not like a miss.

**Case 1**
10. Culprit, motive, method, twist: as in `notes.md` alternative A. Unchanged.
11. Death at 22:26, pinned by: 22:23 photo (event, act 2), cut-off draft note 22:25 (lock L3, act 2), Pnina's 22:26 group post (act 1, unremarked), unread divider from 22:31 (act 1), carton in his hand (scene report, act 1).
12. `solution.crime`: day 0, 22:22–22:34, garbage room. Truth rows for the six others must cover that window elsewhere (table in 1(c)).
13. Lift log: about 20 rows from 21:31 to 06:41 as in 1(c). Passenger trips only. No −1→4 row. Not in `solution.proof`.
14. Weapon release: act 1 "small metal part, sent to the lab"; act 2 pathology; act 3 lab report and seizure list.
15. Flat 4: second absences (ring 23:21–00:04; bathroom, then the walk 23:53–00:16). False confession refuted by the supplement clip or the developer's 23:34 message.
16. Versions: Riki 3, developer 3, Din 3, Pnina 3, Ido 3, Noa 3, Shmulik 4 (table 1(d)). Shmulik v1's lie is broken by Din's v3 claim.
17. "Moti" chat: he writes to her in the masculine throughout; she is gender-neutral until 22:50. Chat `sub` = phone number; the same number on her statement form. No message after his death.
18. Old history (cataract message, full Din chat, the approval ritual, "תרשום לילד זיכוי") is gated on the act-2 event "הגיבוי המלא שוחזר".
19. "ש.פ." message says "עם הציוד", not "עם האפוד". The ledger explains both.
20. Garden year 1986 everywhere. Locks L1–L4 as in 1(e).
21. Motives m1–m9 and methods h1–h6 as in 1(f). The culprit signed the agreement first.
22. Documents: 17. Messages: about 148. Events as listed.

**Case 2**
23. Culprit, motive, method, both twists: as in `notes.md` alternative A. Unchanged. Removed: "cue 18", dry ice. Added: confetti, the 22:14 presence test, the last lie.
24. Clock protocol (2(b) fix 1) is law. Three non-updating sources only. Offsets on exactly three documents. No text anywhere says a device was not updated.
25. `day` indices: 0 Saturday, 1 Sunday before the shift, 2 Sunday after. Labels for 1 and 2 identical (needs engine request 2(h).1; until then, expect a visible separator).
26. `solution.crime`: day 0, 22:10–22:20, place "booth". Truth rows for the five others at 22:10–22:20 as in 2(c).
27. Reveal order: act 1 alone on the ladder; act 2 mid the controller log; act 2 end two 01:35s; act 3 the target.
28. Visible from act 1: the running order with both 01:30 lines; her 22:06 text; his 01:45 message; the group order. Act 2: L2, the 01:50 frame, the statements. Act 3: voice notes, cue content, L4.
29. Versions: bride 3, groom's mother 3, chef 3, photographer 3, best man 3, DJ 4 (table 2(d)).
30. Bride v2 breaks only on the deposit receipt (act 2). Photographer v2 breaks on the frame gap or the instruction; the 01:35 photo is a document gated on his v3.
31. Motives m1–m9 (with m6 and m7 fitting the culprit) and methods h1–h7 (with h4 as the near miss) as in 2(f).
32. Groom: Eilat terminal 07:10, beach chair until 15:00, magnet at about 20:30, Ketura, road 40, Mitzpe Ramon, gate in act 3.
33. Fitness band, not a smartwatch. Personal gate codes. Body upstage behind an opaque flower wall.
34. Documents: 16. Messages: about 148. Events and locks L1–L4 as in 2(e).
