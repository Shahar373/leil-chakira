// שעון המשחק: מונוטוני, וכל צעד מוגבל ל-0..5 שניות (תיקון NTP של שעות לא מריץ את המשחק).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCase, buildIndex } from '../../server/caseLoader.js';
import { newState, applyAction } from '../../server/engine.js';
import { createTicker, MAX_STEP_MS, IDLE_SAVE_MS } from '../../server/scheduler.js';

const c = loadCase(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../cases/demo'));
const idx = buildIndex(c);

function setup(timeScale = 1) {
  const state = newState(c);
  applyAction(c, idx, state, 'victim', { a: 'vote', on: true });
  applyAction(c, idx, state, 'police', { a: 'vote', on: true });
  assert.equal(state.phase, 'play');
  const g = { c, idx, state };
  let t = 1000;
  const counts = { change: 0, idle: 0 };
  const ticker = createTicker({ getGame: () => g, onChange: () => counts.change++, onIdleSave: () => counts.idle++, timeScale, now: () => t });
  return { g, ticker, counts, advance: (ms) => (t += ms) };
}

test('קפיצה של 3 שעות קדימה מקדמת את המשחק לכל היותר 5 שניות', () => {
  const { g, ticker, advance } = setup();
  const before = g.state.clock;
  advance(3 * 3600 * 1000);
  ticker.step();
  assert.equal(g.state.clock - before, MAX_STEP_MS);
});

test('זמן שזז אחורה לא מחזיר את השעון', () => {
  const { g, ticker, advance } = setup();
  advance(1000);
  ticker.step();
  const before = g.state.clock;
  advance(-60000);
  ticker.step();
  assert.equal(g.state.clock, before);
});

test('צעד רגיל מקודם לפי האצת השעון', () => {
  const { g, ticker, advance } = setup(20);
  const before = g.state.clock;
  advance(1000);
  ticker.step();
  assert.equal(g.state.clock - before, 20000);
  advance(100);
  assert.equal(ticker.clockNow(), g.state.clock + 2000);
});

test('בהשהיה השעון לא זז', () => {
  const { g, ticker, advance } = setup();
  g.state.paused = true;
  const before = g.state.clock;
  advance(1000);
  ticker.step();
  assert.equal(g.state.clock, before);
  assert.equal(ticker.clockNow(), before);
});

test('כשרק השעון זז, שומרים לכל היותר פעם בדקה', () => {
  const state = newState(c);
  applyAction(c, idx, state, 'victim', { a: 'vote', on: true });
  applyAction(c, idx, state, 'police', { a: 'vote', on: true });
  const g = { c, idx, state };
  let t = 0;
  const saves = []; // [זמן, סוג]
  const ticker = createTicker({ getGame: () => g, onChange: () => saves.push([t, 'change']), onIdleSave: () => saves.push([t, 'idle']), now: () => t });
  for (let i = 0; i < 600; i++) {
    t += 1000;
    ticker.step();
  }
  const idle = saves.filter((x) => x[1] === 'idle');
  assert.ok(idle.length >= 5 && idle.length <= 10, `idle saves: ${idle.length}`);
  for (let i = 1; i < saves.length; i++) if (saves[i][1] === 'idle') assert.ok(saves[i][0] - saves[i - 1][0] >= IDLE_SAVE_MS);
});
