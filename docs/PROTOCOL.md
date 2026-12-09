# פרוטוקול שרת-לקוח (v2)

WebSocket יחיד. הלקוח שולח `{t:'hello', role}` ואז `{t:'act', a:{a:'<action>', ...}}`.
השרת שולח `{t:'state', view}` (רק כשהתצוגה של התפקיד השתנתה), `{t:'toast', text}`, `{t:'error', text}`.

## פעולות (טלפונים בלבד)

| פעולה | שדות | הערות |
|---|---|---|
| `seen` | `ids: [key]` | אצווה אחת. `key` הוא השדה `key` של הפריט בתצוגה (להודעה ששוחזרה: `id~r`). מסמן כנקרא וקובע דגל `open:` |
| `pin` / `unpin` | `ev` | `ev` = `pin.id` של הפריט. כל פריט תוכן ניתן לסימון. לכל טלפון `view.boardSlots` מקומות |
| `link` | `ev, suspect\|null` | |
| `focus` | `ev` או `suspect` | "הצג בטלוויזיה": ראיה מהלוח, או תיק חשוד |
| `unlock` | `id, code` | קוד שגוי מחזיר toast. 3 שגויים = חסימה לדקת משחק (`lock.until`) |
| `ask` | `q` | משטרה בלבד. עולה שאלה מ-`budgetLeft` |
| `confront` | `suspect, claim, ev` | משטרה בלבד. `claim` מתוך `file.suspects[].claims` (הגרסה הנוכחית). תוצאה בתמליל: `break` / `react` / `early` (חינם) / `miss` (עולה שאלה; כשהתקציב ריק: השתקה עד `cooldownUntil`) |
| `hint` | `suspect?` | בלי `suspect`: הרמז הבא בתור |
| `vote` | `on` | התחלה / מעבר מערכה. שני הטלפונים |
| `propose` | `culprit, motive, method, proof:{culprit:[ev], motive:[ev], method:[ev]}` | 1 או 2 ראיות מהלוח לכל טענה |
| `approve` / `reject` | | |
| `pause` | `on` | |

## התצוגה

משותף לכולם: `gameId, title, subtitle, intro, dayLabels, joinUrl, lanUrl, phase (lobby|play|ended), act, acts[], actIntro, actReady, isLastAct, paused, clock, present, votes, budgetLeft, boardSlots, suspects[{id,name,short,gender,role,desc,emoji,color,breaks}], pinned[{id,title,short,owner,src,link}], focus, focusSuspect, focusSeq, proposal{by,culprit,motive,method,proof}, accusation{motives,methods}, hints[{id,suspect,levels,done}], hintCount, feed[{id,text,kind,by}], result`.

`suspects[].gender` הוא `"m"`, `"f"` או `null`. מקורו בשדה רשות `gender` ב-`suspects.json`. כשהוא קיים, הממשק מנסח לפי מגדר ("עוד לא נחקרה", "דנה מסרבת לדבר כרגע"); כשהוא חסר, הנוסח ניטרלי. טקסטי האפשרויות בהאשמה (`accusation.motives/methods`) חייבים להישאר ניטרליים כדי לא להסגיר את האשם.
מונחים וסגנון כתיבה: [`GLOSSARY.md`](GLOSSARY.md), [`STYLE.md`](STYLE.md).

`result` (אחרי הסיום): `correct{}, proofOk{}, score, proofScore, ending{title,text}, guess{}, truth{culprit,motive,method,proof{k:[titles]}}, reveal, secrets[], stats{}`.

טלפון הקורבן: `notifs[]`, `phone{owner, chats[{id,name,emoji,type,sub,unread,lock?,messages[{id,key,isNew,me,name,color,day,time,kind,text,recovered,transcript,duration,image,pin{id,pinned}}]}], gallery[{id,key,day,time,deleted?,lock?|gone?|title,svg,emoji,bg,caption,pin,isNew}], notes[{id,key,title,time,lock?|body,pin,isNew}]}`.

תיק המשטרה: `notifs[]`, `file{documents[{id,key,title,kind,meta,lock?|body,svg,pin,isNew}], suspects[{id, claims[{id,text}], questions[{id,text}], cooldownUntil, isNew, versionKey, transcript[...]}]}`.
רשומות התמליל: `{k:'s', current, claims[{id,text,pin}]}`, `{k:'q', text, answer, pin}`, `{k:'c', ev, claim, r, text}`.
`suspects[].isNew` נכבה כששולחים `seen` עם `versionKey`.

טלוויזיה: `pinned[].detail`, `pinned[].sub` (שורת מקור קטנה, כשיש), `pinned[].kind` (סוג הפריט המקורי: `message|gallery|note|doc|answer|claim`), `pinned[].art` (`{svg,emoji,bg}` לפריט מצולם, כשיש), `timeline[{id,day,time,text,suspect,place,claim?,disproved?}]`, `map{title,svg}`, `statements{suspectId: [text]}` (הגרסה הנוכחית של כל חשוד),
`interro{suspectId: {n, silentUntil, q, c}}`: הרגע האחרון בחקירה של כל חשוד, כדי שגם מי שמחזיק את הטלפון של הקורבן יעקוב מהטלוויזיה.
`n` = מספר הרשומות בתמליל (גדל בכל שאלה או הטחה), `silentUntil` = `cooldownUntil` של החשוד, `q` = `{at, text, answer}` (השאלה האחרונה) או `null`,
`c` = `{at, r, ev, evId, claim, claimId, text}` (ההטחה האחרונה: כותרת הראיה, המשפט, התוצאה `break|react|early|miss` והתגובה) או `null`. `at` = המיקום בתמליל, לסדר בין השניים.
נשלח רק מה שכבר נאמר בחדר החקירות (אותו תוכן שבתמליל של תיק המשטרה). גרסאות שעוד לא נחשפו והפתרון לא נשלחים.

### ימים ותוויות יום

`dayLabels` (ב-`case.json`) הוא מערך תוויות, והשדה `day` של פריט הוא אינדקס לתוכו: `timeline.json[].day`, `victim-phone.json` ב-`chats[].messages[].day` (נדבק להודעות שאחריו עד ה-`day` הבא) וב-`gallery[].day`. ברירת המחדל 0.
המיון הוא תמיד לפי `day` ואז לפי `time`, כך שלילה שחוצה חצות נכתב כשני אינדקסים רצופים (23:50 ב-`day: 0`, 00:20 ב-`day: 1`).
שני אינדקסים רצופים יכולים לחלוק תווית: כשהמחרוזת ב-`dayLabels[day]` של הפריט הבא זהה לזו של הפריט הנוכחי (למשל `["הלילה", "הלילה", "הבוקר"]`), ציר הזמן בטלוויזיה לא מדפיס מפריד יום שני, והרשומות ממשיכות תחת אותה כותרת.
מפריד מודפס רק כשהתווית עצמה מתחלפת (ובראש כל עמוד של ציר הזמן, עם ״· המשך״ כשהעמוד ממשיך את אותה תווית).

`lock` = `{prompt, until}`. פריט נעול מגיע בלי התוכן שלו.
התראות: `{id, title, body, icon, open:{app: chat|gallery|note|doc|suspect|panel, id?, tab?}}`.

### ציר הזמן: טענה, אימות והפרכה

ב-`timeline.json` לכל רשומה שדות רשות: `kind: "claim"` (לפי דברי מישהו; מוצגת כטענה עד ש-`confirmedBy` מתקיים)
ו-`disprovedBy` (תנאי בפורמט של `requires`). כשהתנאי מתקיים, הרשומה נשלחת עם `disproved: true` (ובלי `claim`),
והטלוויזיה מציגה אותה מחוקה בקו עם הסימון ״הופרך״. הרשומה לא נעלמת, כדי שאפשר יהיה לראות מה חשבו קודם.
