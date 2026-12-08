// שעון המשחק: מקדם את זמן המשחק ומפעיל אירועים מתוזמנים. נעצר בהשהיה, שורד ריסטרט
// (הזמן נשמר במצב, וזמן שבו השרת היה כבוי לא נספר).
import { tick } from './engine.js';

export function startScheduler({ getGame, onChange, onIdleSave, timeScale = 1, intervalMs = 1000 }) {
  let last = Date.now();
  let sinceSave = 0;
  const timer = setInterval(() => {
    const now = Date.now();
    const dt = (now - last) * timeScale;
    last = now;
    const g = getGame();
    const before = g.state.clock;
    const changed = tick(g.c, g.state, dt);
    if (changed) return onChange();
    if (g.state.clock !== before) {
      sinceSave += intervalMs;
      if (sinceSave >= 20000) {
        sinceSave = 0;
        onIdleSave();
      }
    }
  }, intervalMs);
  return () => clearInterval(timer);
}
