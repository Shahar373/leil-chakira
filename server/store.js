// שמירת מצב לדיסק: כתיבה אטומית (קובץ זמני + fsync + rename) עם השהיה קצרה כדי לחסוך בלאי ל-SD.
// הגרסה הקודמת נשמרת כ-<file>.bak. בטעינה: קובץ פגום מועבר הצידה (<file>.bad-<זמן>) ונופלים לגיבוי.
import fs from 'node:fs';
import path from 'node:path';

export function createStore(file, { log = console.error } = {}) {
  const bak = file + '.bak';
  let timer = null;
  let pending = null;

  function writeDurable(target, data) {
    const tmp = target + '.tmp';
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeSync(fd, data);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    // הקובץ הנוכחי (שנכתב תקין על ידינו) הופך לגיבוי. אם נופלים בין שני ה-rename, הגיבוי עדיין שם
    if (fs.existsSync(target)) fs.renameSync(target, bak);
    fs.renameSync(tmp, target);
    try {
      const dfd = fs.openSync(path.dirname(target), 'r');
      fs.fsyncSync(dfd);
      fs.closeSync(dfd);
    } catch {}
  }

  function flush() {
    clearTimeout(timer);
    timer = null;
    if (!pending) return;
    const data = JSON.stringify(pending);
    pending = null;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeDurable(file, data);
  }

  function readOne(f) {
    let raw;
    try {
      raw = fs.readFileSync(f, 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') return { missing: true };
      return { bad: e.message };
    }
    try {
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object' || !obj.state || typeof obj.state !== 'object') return { bad: 'מבנה לא תקין' };
      return { obj };
    } catch (e) {
      return { bad: e.message };
    }
  }

  function moveAside(f, why) {
    const to = `${f}.bad-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    try {
      fs.renameSync(f, to);
      log(`קובץ מצב פגום (${why}) הועבר ל-${to}`);
    } catch (e) {
      log(`קובץ מצב פגום (${why}), ולא ניתן להעביר אותו: ${e.message}`);
    }
  }

  return {
    load() {
      const main = readOne(file);
      if (main.obj) return main.obj;
      if (main.bad) moveAside(file, main.bad);
      const b = readOne(bak);
      if (b.obj) {
        log(`משחזרים מהגיבוי ${bak}`);
        return b.obj;
      }
      if (b.bad) moveAside(bak, b.bad);
      return null;
    },
    save(obj, delayMs = 400) {
      pending = obj;
      if (!timer) timer = setTimeout(flush, delayMs);
    },
    flush,
  };
}
