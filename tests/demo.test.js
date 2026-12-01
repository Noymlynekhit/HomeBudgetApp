'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const BL = require('../js/budget-logic.js');
const { buildDemo } = require('../scripts/build-demo.js');

test('demo.html מעודכן ביחס ל-index.html (הריצו npm run build:demo)', () => {
  const root = path.join(__dirname, '..');
  assert.equal(fs.readFileSync(path.join(root, 'demo.html'), 'utf8'), buildDemo(fs.readFileSync(path.join(root, 'index.html'), 'utf8')));
});

test('demo.html לא מתחבר ל-Firebase אמיתי ולא נוגע ב-localStorage האמיתי', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'demo.html'), 'utf8');
  assert.ok(!html.includes('gstatic.com/firebasejs'));
  assert.ok(html.indexOf('js/demo/shim.js') < html.indexOf('<script type="module">'));
});

test('נתוני הדמו: ארבעה מחזורים, שתי משכורות בכל אחד, בלי תנועות עתידיות', async () => {
  const { buildSeed } = await import('../js/demo/seed-data.js');
  const now = new Date(2026, 11, 1, 12);
  const s = buildSeed(BL, now);
  assert.equal(s.keys.length, 4);
  const tx = s.docs.map(([, v]) => v);
  assert.ok(tx.every(t => t.date <= '2026-12-01'));
  for (const k of s.keys) assert.equal(tx.filter(t => t.monthKey === k && t.type === 'income' && t.subCategory.startsWith('משכורת')).length, 2);
  assert.ok(tx.every(t => BL.cycleKeyForDate(t.date, 10) === t.monthKey));
  const ids = s.docs.map(([k]) => k);
  assert.equal(new Set(ids).size, ids.length);
});
