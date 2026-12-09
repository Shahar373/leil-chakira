# פרוטוקול שרת-לקוח (v2)

WebSocket יחיד (עם `permessage-deflate` להודעות מעל 1KB). הלקוח שולח `{t:'hello', role, cid}` ואז `{t:'act', a:{a:'<action>', ...}, seq}`.
השרת שולח `{t:'state', view}` (רק כשהתצוגה של התפקיד השתנתה), `{t:'toast', text}`, `{t:'error', text}`.

### תעבורה: חיבור חי, אישורים ושליחה חוזרת

| הודעה | כיוון | משמעות |
|---|---|---|
| `{t:'hello', role, cid}` | לקוח → שרת | `cid` = מזהה אקראי של הלשונית (נשמר כל עוד הדף פתוח, גם בין חיבורים) |
| `{t:'act', a, seq}` | לקוח → שרת | `seq` = מספר רץ של הלשונית. בלי `seq` הפעולה מוחלת בלי אישור (תאימות לאחור) |
| `{t:'ack', seq, dup?}` | שרת → לקוח | נשלח אחרי הטיפול בפעולה (גם כשהתשובה היא `error`). `dup: true` = ה-`seq` כבר טופל, ולא הוחל שוב |
| `{t:'ping'}` / `{t:'pong', clock}` | לקוח ↔ שרת | בדיקת חיים יזומה |
| `{t:'beat', clock}` | שרת → לקוח | כל ~10 שניות (`BEAT_MS`). `clock` = שעון המשחק כרגע (מ"ש), לסנכרון השעון המקומי |
| `{t:'vis', hidden}` | לקוח → שרת | הדף עבר לרקע / חזר למסך. נשלח גם מיד אחרי `hello` |

- השרת זוכר את 64 ה-`seq` האחרונים לכל `role:cid` (ועד 32 לשוניות). פעולה שמגיעה שוב עם `seq` מוכר מקבלת `ack` עם `dup` ולא מוחלת. כך שליחה חוזרת אחרי ניתוק בטוחה גם אם הפעולה כבר הוחלה וה-`ack` אבד. הזיכרון לא שורד ריסטרט של השרת.
- הלקוח שומר כל פעולה שנשלחה עד שמגיע `ack`. אחרי התחברות מחדש הוא שולח שוב, לפי הסדר, את כל מה שלא אושר (פעולות בנות יותר מ-10 דקות נזרקות).
- פעולה בלי `ack` אחרי 5 שניות: טוסט "לא נשלח, מנסים שוב" (לא לפעולות רקע כמו `seen`), ו-`ping`.
- `ping` בלי שום תשובה תוך 3 שניות, או 25 שניות בלי שום הודעה מהשרת: הלקוח סוגר את החיבור ופותח חדש. גם חזרה למסך (`visibilitychange`), `online` ו-`pageshow` שולחים `ping`.
- בזמן ניתוק מוצג באנר "אין חיבור". פעולה שנלחצה כשהחיבור ידוע כסגור לא נשמרת בתור: הלקוח מציג "אין חיבור כרגע" והפעולה מחזירה `false`.
- השהיה אוטומטית: אם אף טלפון (`victim`/`police`) לא מחובר ומוצג במשך 3 דקות (`AUTO_PAUSE_MS`) באמצע משחק, השרת מפעיל את פעולת `pause` הרגילה. אין חידוש אוטומטי.

## פעולות (טלפונים בלבד)

| פעולה | שדות | הערות |
|---|---|---|
| `seen` | `ids: [key]` | אצווה אחת. `key` הוא השדה `key` של הפריט בתצוגה (להודעה ששוחזרה: `id~r`). מסמן כנקרא וקובע דגל `open:` |
| `pin` / `unpin` | `ev` | `ev` = `pin.id` של הפריט. כל פריט תוכן ניתן לסימון. לכל טלפון `view.boardSlots` מקומות (`case.json` → `boardSlots`, ברירת מחדל 10). כשהלוח מלא, הלקוח מציע בטוסט להסיר את הראיה הוותיקה של הטלפון הזה ולסמן (`unpin` ואז `pin`) |
| `link` | `ev, suspect\|null` | |
| `focus` | `ev` או `suspect` | "הצג בטלוויזיה": ראיה מהלוח, או תיק חשוד |
| `unlock` | `id, code` | קוד שגוי מחזיר toast. 3 שגויים = חסימה לדקת משחק (`lock.until`) |
| `ask` | `q` | משטרה בלבד. עולה שאלה מ-`budgetLeft` |
| `confront` | `suspect, claim, ev` | משטרה בלבד. `claim` מתוך `file.suspects[].claims` (הגרסה הנוכחית). תוצאה בתמליל: `break` / `react` / `early` / `close` (שלושתם חינם) / `miss` (עולה שאלה; כשהתקציב ריק: השתקה עד `cooldownUntil`). פירוט בסעיף "הטחה" |
| `hint` | `suspect?` | בלי `suspect`: הרמז הבא בתור. נושא שהרמה הבאה שלו עוד לא זמינה (ראו "רמזים") מדולג |
| `vote` | `on` | התחלה / מעבר מערכה. שני הטלפונים |
| `propose` | `culprit, motive, method, proof:{culprit:[ev], motive:[ev], method:[ev]}` | 1 או 2 ראיות מהלוח לכל טענה |
| `approve` / `reject` | | |
| `pause` | `on` | |

## התצוגה

משותף לכולם: `gameId, title, subtitle, intro, dayLabels, joinUrl, lanUrl, phase (lobby|play|ended), act, acts[], actIntro, actReady, unreadNew{victim,police} (פריטים שהגיעו באמצע המשחק ועוד לא נפתחו, לאזהרה לפני מעבר מערכה), isLastAct, paused, clock, present, votes, budgetLeft, boardSlots, suspects[{id,name,short,gender,role,desc,emoji,color,breaks}], pinned[{id,title,short,owner,src,link}], focus, focusSuspect, focusSeq, proposal{by,culprit,motive,method,proof}, accusation{motives,methods}, hints[{id,suspect,levels,done}], hintCount, feed[{id,text,kind,by}], result`.

`suspects[].gender` הוא `"m"`, `"f"` או `null`. מקורו בשדה רשות `gender` ב-`suspects.json`. כשהוא קיים, הממשק מנסח לפי מגדר ("עוד לא נחקרה", "דנה מסרבת לדבר כרגע"); כשהוא חסר, הנוסח ניטרלי. טקסטי האפשרויות בהאשמה (`accusation.motives/methods`) חייבים להישאר ניטרליים כדי לא להסגיר את האשם.
מונחים וסגנון כתיבה: [`GLOSSARY.md`](GLOSSARY.md), [`STYLE.md`](STYLE.md).

מזהי ראיות בתצוגות הם ציבוריים ואטומים (`p` ועוד 10 תווי hex, נגזרים מ-hash של מזהה התיק ומזהה הפריט). זה המזהה ב-`pin.id`, ב-`pinned[].id`, ב-`focus` וב-`proposal.proof`, וזה מה שהלקוח שולח ב-`ev` וב-`proof`. השרת ממפה אותו בחזרה למזהה הפנימי. אין בתצוגה שום הבדל בין פריט שהוגדר ב-`evidence.json` לבין פריט רגיל: הכותרת והשורה הקצרה נבנות באותה שיטה מהפריט המקורי (טקסט ההודעה, כיתוב התמונה, כותרת הפתק או המסמך). `title`/`short`/`detail` שב-`evidence.json` הם לכתיבה בלבד ולא מוצגים לשחקנים. `truth.proof` בסיום מציג רק ראיות שהופיעו במשחק בפועל.

`result` (אחרי הסיום): `correct{}, proofOk{}, score, proofScore, ending{title,text}, guess{}, truth{culprit,motive,method,proof{k:[titles]}}, reveal, secrets[], stats{}`.

טלפון הקורבן: `notifs[]`, `phone{owner, chats[{id,name,emoji,type,sub,unread,lock?,messages[{id,key,isNew,me,name,color,day,time,kind,text,recovered,transcript,duration,image,pin{id,pinned}}]}], gallery[{id,key,day,time,deleted?,lock?|gone?|title,svg,emoji,bg,caption,pin,isNew}], notes[{id,key,title,time,lock?|body,pin,isNew}]}`.

תיק המשטרה: `notifs[]`, `file{documents[{id,key,title,kind,meta,lock?|body,svg,pin,isNew}], suspects[{id, claims[{id,text}], questions[{id,text}], cooldownUntil, isNew, versionKey, transcript[...]}]}`.
רשומות התמליל: `{k:'s', current, claims[{id,text,pin}]}`, `{k:'q', text, answer, pin}`, `{k:'c', ev, claim, r, text}`.
`suspects[].isNew` נכבה כששולחים `seen` עם `versionKey`.

טלוויזיה: `pinned[].sub` (שורת מקור קטנה, כשיש), `pinned[].kind` (סוג הפריט המקורי: `message|gallery|note|doc|answer|claim`), `pinned[].art` (`{svg,emoji,bg}` לפריט מצולם, כשיש), `timeline[{id,day,time,text,suspect,place,claim?,disproved?}]`, `map{title,svg}`, `statements{suspectId: [text]}` (הגרסה הנוכחית של כל חשוד),
`interro{suspectId: {n, silentUntil, q, c}}`: הרגע האחרון בחקירה של כל חשוד, כדי שגם מי שמחזיק את הטלפון של הקורבן יעקוב מהטלוויזיה.
`n` = מספר הרשומות בתמליל (גדל בכל שאלה או הטחה), `silentUntil` = `cooldownUntil` של החשוד, `q` = `{at, text, answer}` (השאלה האחרונה) או `null`,
`c` = `{at, r, ev, evId, claim, claimId, text}` (ההטחה האחרונה: כותרת הראיה, המשפט, התוצאה `break|react|early|close|miss` והתגובה) או `null`. `at` = המיקום בתמליל, לסדר בין השניים.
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

## הטחה: סדר ההכרעה

המנוע בודק את הראיה שהוטחה מול המשפט שנבחר, לפי הסדר:

1. `break`: הראיה מופיעה ב-`breaks` של המשפט. הגרסה נשברת לגרסה הבאה. לשקר יכולות להיות כמה ראיות שוברות (כל אחת עם `reaction` משלה, ואותו `to`).
2. `react`: תגובה אנושית, חינם. קודם `reactions` של המשפט עצמו (`claims[].reactions: [{evidence, text}]`), ואחר כך `reactions` הכלליות של החשוד. קובע דגל `react:<suspect>:<ev>`.
3. `early`: הראיה שוברת משפט בגרסה מאוחרת יותר של אותו חשוד. חינם. הטקסט: `early` של החשוד (משפט אחד, בלי מידע).
4. `close`: הראיה מאותו מקור כמו ראיה שסותרת את המשפט הזה (`breaks` או `refutedBy`): אותו צ׳אט להודעות, אותו פריט למסמך, לתמונה או לפתק, ואותו חשוד למשפטים ולתשובות בחקירה. חינם. הטקסט: `close` של החשוד, או שורת ברירת מחדל.
5. `miss`: כל השאר. עולה שאלה.

`refutedBy` (משפט שקרי שלא נשבר, בדרך כלל בגרסה האחרונה) חייב תגובה לכל ראיה שבו, למשפט או כללית, כדי שהטחה נכונה לא תעלה שאלה. הוולידטור בודק את זה.

## אירועים: טריגרים חלופיים

`events.json[].when` הוא טריגר אחד: `{act, after}` (שניות מתחילת מערכה), `{flag, after}` (שניות מרגע שהדגל נקבע) או `{idle}` (שניות בלי התקדמות).
`when.any: [טריגר, ...]` = כמה טריגרים חלופיים, והאירוע יורה לפי המוקדם שבהם. כך תוכן מגיע מהתקדמות השחקנים (`pin:`, `open:`, `ver:`, `broke:`, `asked:`), עם גיבוי מתוזמן קצר למשחק תקוע.
`requires` של אירוע נבדק לפני הכול (למשל כדי שמוצג יגיע רק אחרי מוצג קודם).
בדיקת הפתירות מוודאת גם שכל ראיה בהוכחה זמינה מיד בתחילת המערכה האחרונה (סימולציה שבה השעון לא מתקדם במערכה הזו), כי מאותו רגע אפשר להאשים.
בדיקת הפתירות מריצה משחק "תקוע" (בלי פעולות חוץ ממעבר מערכה) ונכשלת אם תוכן שמגיע באירוע מחכה יותר מרבע שעה.

## רמזים

`hints.json[].levels[]` היא מחרוזת, או `{text, requires?, refs?}`:
- `requires`: תנאי (בפורמט של `requires`) שבלעדיו הרמה הזאת לא ניתנת. הרמות הקודמות של אותו נושא כבר ניתנו.
- `refs`: מזהי פריטים (הודעה, צ׳אט, מסמך, תמונה, פתק, משפט, שאלה) או ראיות שהרמה מזכירה. המנוע לא נותן את הרמה לפני שכולם מופיעים בטלפון (פריט נעול נחשב מופיע גם לפני הפתיחה).
  בדיקת הפתירות מוודאת סטטית שהתנאים של הרמז ושל הרמות עד אליה מבטיחים את כל ה-`refs`, כך שרמז לא מפנה לתוכן שעוד לא הגיע.
