// כלי פיתוח: מייצר את scripts/windows/leil-chakira.ico (זכוכית מגדלת על ירח, כמו סמל מסך הכניסה).
// מצלם SVG ב-Playwright בכמה גדלים ואורז אותם כ-ICO עם תמונות PNG. הרצה: node scripts/windows/make-icon.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'leil-chakira.ico');
const SIZES = [16, 24, 32, 48, 64, 128, 256];
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <rect x="2" y="2" width="116" height="116" rx="26" fill="#1a2438"/>
  <rect x="4" y="4" width="112" height="112" rx="24" fill="none" stroke="#f2cf52" stroke-width="3"/>
  <path d="M80 20a36 36 0 1 0 22 56A32 32 0 0 1 80 20z" fill="#f2cf52"/>
  <circle cx="50" cy="56" r="22" fill="#2b3d5e" stroke="#fff" stroke-width="8"/>
  <path d="M67 73l22 22" stroke="#fff" stroke-width="11" stroke-linecap="round"/>
  <path d="M39 50a12 12 0 0 1 10-8" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".75"/>
</svg>`;

const browser = await chromium.launch();
const pngs = [];
for (const size of SIZES) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${SVG}`);
  pngs.push(await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } }));
  await page.close();
}
await browser.close();

// ICONDIR (6 בתים) + ICONDIRENTRY (16 בתים לכל תמונה) + קובצי ה-PNG ברצף
const header = Buffer.alloc(6 + 16 * SIZES.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(SIZES.length, 4);
let offset = header.length;
SIZES.forEach((size, i) => {
  const e = 6 + 16 * i;
  header.writeUInt8(size === 256 ? 0 : size, e);
  header.writeUInt8(size === 256 ? 0 : size, e + 1);
  header.writeUInt8(0, e + 2);
  header.writeUInt8(0, e + 3);
  header.writeUInt16LE(1, e + 4);
  header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(pngs[i].length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += pngs[i].length;
});
fs.writeFileSync(OUT, Buffer.concat([header, ...pngs]));
console.log(`${OUT}: ${SIZES.join(', ')} px, ${offset} bytes`);
