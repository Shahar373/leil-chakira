// שמירת מצב: גיבוי .bak, שחזור מקובץ פגום, והעברת הקובץ הפגום הצידה.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../../server/store.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lc-store-'));
const quiet = { log: () => {} };

test('שמירה שנייה משאירה את הקודמת כ-.bak', () => {
  const dir = tmp();
  const f = path.join(dir, 'state.json');
  const st = createStore(f, quiet);
  st.save({ state: { n: 1 } });
  st.flush();
  st.save({ state: { n: 2 } });
  st.flush();
  assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).state.n, 2);
  assert.equal(JSON.parse(fs.readFileSync(f + '.bak', 'utf8')).state.n, 1);
  assert.ok(!fs.existsSync(f + '.tmp'));
  assert.equal(createStore(f, quiet).load().state.n, 2);
  fs.rmSync(dir, { recursive: true });
});

test('קובץ פגום: נופלים לגיבוי, והפגום מועבר הצידה', () => {
  const dir = tmp();
  const f = path.join(dir, 'state.json');
  const st = createStore(f, quiet);
  st.save({ state: { n: 1 } });
  st.flush();
  st.save({ state: { n: 2 } });
  st.flush();
  fs.writeFileSync(f, '{"state": {"n": 3'); // נחתך באמצע הכתיבה
  const logs = [];
  const got = createStore(f, { log: (m) => logs.push(m) }).load();
  assert.equal(got.state.n, 1);
  assert.ok(!fs.existsSync(f));
  assert.equal(fs.readdirSync(dir).filter((x) => x.startsWith('state.json.bad-')).length, 1);
  assert.ok(logs.length >= 2);
  fs.rmSync(dir, { recursive: true });
});

test('JSON תקין בלי מצב נחשב פגום', () => {
  const dir = tmp();
  const f = path.join(dir, 'state.json');
  fs.writeFileSync(f, 'null');
  fs.writeFileSync(f + '.bak', JSON.stringify({ state: { n: 7 } }));
  assert.equal(createStore(f, quiet).load().state.n, 7);
  fs.rmSync(dir, { recursive: true });
});

test('נפילה בין שני ה-rename (אין state.json): טוענים מהגיבוי', () => {
  const dir = tmp();
  const f = path.join(dir, 'state.json');
  fs.writeFileSync(f + '.bak', JSON.stringify({ state: { n: 4 } }));
  assert.equal(createStore(f, quiet).load().state.n, 4);
  fs.rmSync(dir, { recursive: true });
});

test('גם הגיבוי פגום: null, ושני הקבצים מועברים הצידה', () => {
  const dir = tmp();
  const f = path.join(dir, 'state.json');
  fs.writeFileSync(f, 'xx');
  fs.writeFileSync(f + '.bak', '');
  assert.equal(createStore(f, quiet).load(), null);
  assert.deepEqual(fs.readdirSync(dir).filter((x) => !x.includes('.bad-')), []);
  fs.rmSync(dir, { recursive: true });
});

test('אין קבצים בכלל: null, בלי רעש', () => {
  const dir = tmp();
  const logs = [];
  assert.equal(createStore(path.join(dir, 'state.json'), { log: (m) => logs.push(m) }).load(), null);
  assert.equal(logs.length, 0);
  fs.rmSync(dir, { recursive: true });
});
