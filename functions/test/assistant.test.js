'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { runTool, resolveCycle } = require('../lib/tools');
const { runAssistant } = require('../lib/assistant');

const house = {
  cycleStartDay: 10,
  monthlyPlans: { '2026-11': { expectedIncome: 12000, categoryBudgets: { אוכל: 1000, תחבורה: 300 } } },
  savingsGoals: [{ name: 'טיול', target: 6000, saved: 1000, deadline: '2027-04' }]
};
// מחזור 2026-11 = 10.11 עד 9.12
const tx = [
  { date: '2026-11-12', type: 'expense', amount: 400, mainCategory: 'אוכל', subCategory: 'סופר', description: 'שופרסל' },
  { date: '2026-11-20', type: 'expense', amount: 700, mainCategory: 'אוכל', subCategory: 'מסעדות', description: 'פיצה' },
  { date: '2026-11-21', type: 'expense', amount: 120, mainCategory: 'תחבורה', subCategory: 'דלק', description: '' },
  { date: '2026-11-15', type: 'income', amount: 9000, mainCategory: 'משכורת', subCategory: '', description: '' },
  { date: '2026-10-15', type: 'expense', amount: 500, mainCategory: 'אוכל', subCategory: 'סופר', description: '' }
];
const ctx = { house, transactions: tx, today: '2026-12-01' };

test('הגרסה של budget-logic בשרת זהה לזו של האתר', () => {
  const site = path.join(__dirname, '../../js/budget-logic.js');
  if (!fs.existsSync(site)) return;
  assert.equal(fs.readFileSync(path.join(__dirname, '../lib/budget-logic.js'), 'utf8'), fs.readFileSync(site, 'utf8'));
});

test('resolveCycle: current / previous / מפתח', () => {
  assert.equal(resolveCycle('current', '2026-12-01', 10), '2026-11');
  assert.equal(resolveCycle('previous', '2026-12-01', 10), '2026-10');
  assert.equal(resolveCycle('2026-09', '2026-12-01', 10), '2026-09');
  assert.equal(resolveCycle('בטעות', '2026-12-01', 10), null);
});

test('get_cycle_summary מחשב סכומים ותקציב בקוד', () => {
  const r = runTool('get_cycle_summary', { cycle: 'current' }, ctx);
  assert.equal(r.expenses, 1220);
  assert.equal(r.income, 9000);
  assert.equal(r.net, 7780);
  assert.deepEqual(r.expensesByCategory[0], { category: 'אוכל', total: 1100 });
  assert.equal(r.budget.totalPlanned, 1300);
  assert.equal(r.budget.categories.find(c => c.category === 'אוכל').over, true);
});

test('list_transactions: סינון, סכום כולל וחיפוש טקסט', () => {
  const r = runTool('list_transactions', { cycle: 'current', category: 'אוכל', sort: 'amount' }, ctx);
  assert.equal(r.matchCount, 2);
  assert.equal(r.matchTotal, 1100);
  assert.equal(r.transactions[0].amount, 700);
  assert.equal(runTool('list_transactions', { text: 'שופר' }, ctx).matchCount, 1);
});

test('compare_cycles ו-spending_trend', () => {
  const r = runTool('compare_cycles', { cycleA: 'current', cycleB: 'previous' }, ctx);
  assert.equal(r.diff, 720);
  assert.equal(r.biggestIncreases[0].category, 'אוכל');
  const t = runTool('spending_trend', { cycles: 2 }, ctx);
  assert.deepEqual(t.cycles.map(c => c.expenses), [500, 1220]);
});

test('savings_goals וכלי לא מוכר', () => {
  const g = runTool('savings_goals', {}, ctx).goals[0];
  assert.equal(g.remaining, 5000);
  assert.equal(g.plan.perMonth, 1000);
  assert.ok(runTool('nope', {}, ctx).error);
});

test('runAssistant: מפעיל כלי, מחזיר את התוצאה ל-AI ומחזיר תשובה סופית', async () => {
  const seen = [];
  const generate = async ({ contents }) => {
    seen.push(contents.length);
    if (seen.length === 1) return { parts: [{ functionCall: { name: 'get_cycle_summary', args: { cycle: 'current' } } }], text: '', model: 'm' };
    const last = contents[contents.length - 1].parts[0].functionResponse;
    assert.equal(last.response.result.expenses, 1220);
    return { parts: [{ text: 'הוצאתם 1,220 ₪' }], text: 'הוצאתם 1,220 ₪', model: 'm' };
  };
  const r = await runAssistant({ question: 'כמה הוצאנו?', house, transactions: tx, today: '2026-12-01', generate });
  assert.equal(r.text, 'הוצאתם 1,220 ₪');
  assert.deepEqual(r.toolsUsed, ['get_cycle_summary']);
});

test('runAssistant: לולאה אינסופית נעצרת', async () => {
  const generate = async () => ({ parts: [{ functionCall: { name: 'savings_goals', args: {} } }], text: '', model: 'm' });
  await assert.rejects(runAssistant({ question: 'x', house, transactions: tx, today: '2026-12-01', generate, maxSteps: 3 }), e => e.code === 'too-many-steps');
});
