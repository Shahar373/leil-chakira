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
