// שעון המשחק: מקדם את זמן המשחק ומפעיל אירועים מתוזמנים. נעצר בהשהיה, שורד ריסטרט
// (הזמן נשמר במצב, וזמן שבו השרת היה כבוי לא נספר).
// שעון מונוטוני (performance.now) ולא Date.now: תיקון NTP של שעות לא מריץ את המשחק קדימה.
// כל צעד מוגבל ל-0..MAX_STEP_MS, כך שגם עצירה ארוכה של התהליך לא "בולעת" דקות משחק.
import { performance } from 'node:perf_hooks';
import { tick } from './engine.js';

export const MAX_STEP_MS = 5000;
export const IDLE_SAVE_MS = 60000;

/** צעד אחד של השעון (נפרד מה-setInterval כדי שאפשר יהיה לבדוק אותו) */
export function createTicker({ getGame, onChange, onIdleSave, timeScale = 1, now = () => performance.now() }) {
  let last = now();
  let lastSave = last;
  return {
    step() {
      const t = now();
      const real = Math.min(MAX_STEP_MS, Math.max(0, t - last));
      last = t;
      const g = getGame();
      const before = g.state.clock;
      const changed = tick(g.c, g.state, real * timeScale);
      if (changed) {
        lastSave = t;
        return onChange();
      }
      // רק השעון זז: שמירה לכל היותר פעם בדקה
      if (g.state.clock !== before && t - lastSave >= IDLE_SAVE_MS) {
        lastSave = t;
        onIdleSave();
      }
    },
    /** זמן המשחק המשוער כרגע, כולל מה שעבר מאז הצעד האחרון (לסנכרון שעון בלקוחות) */
    clockNow() {
      const s = getGame().state;
      if (s.phase !== 'play' || s.paused) return s.clock;
      return s.clock + Math.min(MAX_STEP_MS, Math.max(0, now() - last)) * timeScale;
    },
  };
}

export function startScheduler({ intervalMs = 1000, ...opts }) {
  const ticker = createTicker(opts);
  const timer = setInterval(ticker.step, intervalMs);
  return { stop: () => clearInterval(timer), clockNow: ticker.clockNow };
}
