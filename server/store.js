// שמירת מצב לדיסק: כתיבה אטומית (קובץ זמני + rename) עם השהיה קצרה כדי לחסוך בלאי ל-SD.
import fs from 'node:fs';
import path from 'node:path';

export function createStore(file) {
  let timer = null;
  let pending = null;

  function flush() {
    clearTimeout(timer);
    timer = null;
    if (!pending) return;
    const data = JSON.stringify(pending);
    pending = null;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, file);
  }

  return {
    load() {
      try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch {
        return null;
      }
    },
    save(obj, delayMs = 400) {
      pending = obj;
      if (!timer) timer = setTimeout(flush, delayMs);
    },
    flush,
  };
}
