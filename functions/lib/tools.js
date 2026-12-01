'use strict';
// כלים שהיועץ יכול להפעיל. כל החישובים נעשים כאן בקוד, על הנתונים האמיתיים של הבית.
// ה-AI רק בוחר איזה כלי להפעיל ומנסח את התשובה, ולא מחשב בעצמו.
const BL = require('./budget-logic');

const CYCLE_DESC = 'מחזור חיוב: "current" (הנוכחי), "previous" (הקודם) או מפתח כמו 2026-11';

const DECLARATIONS = [{
  functionDeclarations: [
    {
      name: 'get_cycle_summary',
      description: 'סיכום מחזור חיוב: סך הכנסות והוצאות, הוצאות לפי קטגוריה, ומצב מול התקציב שתוכנן (כמה נשאר, כמה ימים נותרו, חריגות).',
      parameters: { type: 'OBJECT', properties: { cycle: { type: 'STRING', description: CYCLE_DESC } }, required: ['cycle'] }
    },
    {
      name: 'list_transactions',
      description: 'רשימת תנועות לפי סינון. מחזיר גם את מספר התנועות והסכום הכולל של כל מה שתאם לסינון (לא רק של הרשימה שהוחזרה).',
      parameters: {
        type: 'OBJECT',
        properties: {
          cycle: { type: 'STRING', description: CYCLE_DESC + '. אם לא מצוין, מחפשים בכל התקופה.' },
          type: { type: 'STRING', description: 'expense (הוצאה) או income (הכנסה)' },
          category: { type: 'STRING', description: 'שם קטגוריה ראשית בדיוק' },
          subCategory: { type: 'STRING', description: 'שם תת-קטגוריה' },
          text: { type: 'STRING', description: 'חיפוש חלקי בהערה (למשל שם בית עסק)' },
          minAmount: { type: 'NUMBER', description: 'סכום מינימלי' },
          sort: { type: 'STRING', description: 'amount (מהגדול לקטן) או date (מהחדש לישן, ברירת מחדל)' },
          limit: { type: 'NUMBER', description: 'כמה תנועות להחזיר, עד 25' }
        }
      }
    },
    {
      name: 'compare_cycles',
      description: 'השוואת הוצאות לפי קטגוריה בין שני מחזורים, כולל העליות והירידות הגדולות.',
      parameters: { type: 'OBJECT', properties: { cycleA: { type: 'STRING', description: 'המחזור החדש. ' + CYCLE_DESC }, cycleB: { type: 'STRING', description: 'המחזור להשוואה. ' + CYCLE_DESC } }, required: ['cycleA', 'cycleB'] }
    },
    {
      name: 'spending_trend',
      description: 'הכנסות והוצאות בכל אחד מהמחזורים האחרונים, כדי לראות מגמה.',
      parameters: { type: 'OBJECT', properties: { cycles: { type: 'NUMBER', description: 'כמה מחזורים אחורה, עד 12 (ברירת מחדל 6)' } } }
    },
    {
      name: 'savings_goals',
      description: 'יעדי החיסכון: כמה נחסך, כמה חסר, ואם יש תאריך יעד כמה להפקיד בכל חודש.',
      parameters: { type: 'OBJECT', properties: {} }
    }
  ]
}];

const round = n => Math.round((Number(n) || 0) * 100) / 100;

function resolveCycle(spec, today, cycleDay) {
  const cur = BL.cycleKeyForDate(today, cycleDay);
  if (!spec || spec === 'current') return cur;
  if (spec === 'previous') return BL.shiftMonth(cur, -1);
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(spec)) return spec;
  return null;
}

function sortedMap(map) {
  return Object.entries(map).map(([category, total]) => ({ category, total: round(total) })).sort((a, b) => b.total - a.total);
}

// ctx: { house, transactions, today }
function runTool(name, args, ctx) {
  args = args || {};
  const { house = {}, transactions = [], today } = ctx;
  const cycleDay = Number(house.cycleStartDay) || 10;
  const cycleOf = t => BL.cycleKeyForDate(t.date, cycleDay);

  if (name === 'get_cycle_summary') {
    const key = resolveCycle(args.cycle, today, cycleDay);
    if (!key) return { error: 'מחזור לא תקין' };
    const agg = BL.aggregateTransactions(transactions, [key], cycleDay);
    const plan = (house.monthlyPlans || {})[key];
    const out = { cycle: key, range: BL.cycleRange(key, cycleDay), income: round(agg.income), expenses: round(agg.expense), net: round(agg.income - agg.expense), transactionCount: agg.count, expensesByCategory: sortedMap(agg.byCategory) };
    if (plan) {
      const budgets = BL.effectiveBudgets(plan, BL.getSubCaps(house, key));
      const st = BL.monthStatus({ today, cycleKey: key, cycleDay, plan: { ...plan, categoryBudgets: budgets }, catTotals: agg.byCategory, totalExpenses: agg.expense });
      out.expectedIncome = round(plan.expectedIncome || 0);
      out.budget = {
        totalPlanned: round(st.totalBudget), spentOnPlanned: round(st.budgetedSpent), remaining: round(st.remaining),
        daysLeft: st.state === 'current' ? st.daysLeft : null, perDayAllowance: st.perDay === null ? null : round(st.perDay),
        categories: Object.keys(budgets).map(c => ({ category: c, planned: round(budgets[c]), spent: round(agg.byCategory[c] || 0), over: (agg.byCategory[c] || 0) > budgets[c] }))
      };
    } else out.budget = null;
    return out;
  }

  if (name === 'list_transactions') {
    const key = args.cycle ? resolveCycle(args.cycle, today, cycleDay) : null;
    if (args.cycle && !key) return { error: 'מחזור לא תקין' };
    const text = (args.text || '').trim().toLowerCase();
    let rows = transactions.filter(t => t && t.date &&
      (!key || cycleOf(t) === key) &&
      (!args.type || t.type === args.type) &&
      (!args.category || t.mainCategory === args.category) &&
      (!args.subCategory || t.subCategory === args.subCategory) &&
      (!text || String(t.description || '').toLowerCase().includes(text)) &&
      (!args.minAmount || (Number(t.amount) || 0) >= args.minAmount));
    const total = rows.reduce((s, t) => s + (Number(t.amount) || 0), 0);
    rows = rows.sort(args.sort === 'amount' ? (a, b) => b.amount - a.amount : (a, b) => String(b.date).localeCompare(String(a.date)));
    const limit = Math.min(25, Math.max(1, Number(args.limit) || 10));
    return { matchCount: rows.length, matchTotal: round(total), shown: Math.min(limit, rows.length), transactions: rows.slice(0, limit).map(t => ({ date: t.date, type: t.type, amount: round(t.amount), category: t.mainCategory, subCategory: t.subCategory, note: t.description || '' })) };
  }

  if (name === 'compare_cycles') {
    const a = resolveCycle(args.cycleA, today, cycleDay), b = resolveCycle(args.cycleB, today, cycleDay);
    if (!a || !b) return { error: 'מחזור לא תקין' };
    const aa = BL.aggregateTransactions(transactions, [a], cycleDay), bb = BL.aggregateTransactions(transactions, [b], cycleDay);
    const rows = BL.compareCategories(aa.byCategory, bb.byCategory);
    const tc = BL.topChanges(rows, { n: 3, minDiff: 1 });
    const fmt = r => ({ category: r.cat, now: round(r.cur), before: round(r.prev), diff: round(r.diff), pct: r.pct, isNew: r.isNew });
    return { cycleA: a, cycleB: b, expensesA: round(aa.expense), expensesB: round(bb.expense), diff: round(aa.expense - bb.expense), byCategory: rows.map(fmt), biggestIncreases: tc.up.map(fmt), biggestDecreases: tc.down.map(fmt) };
  }

  if (name === 'spending_trend') {
    const n = Math.min(12, Math.max(1, Number(args.cycles) || 6));
    const cur = BL.cycleKeyForDate(today, cycleDay);
    const keys = Array.from({ length: n }, (_, i) => BL.shiftMonth(cur, -(n - 1 - i)));
    const agg = BL.aggregateTransactions(transactions, keys, cycleDay);
    return { cycles: keys.map(k => ({ cycle: k, income: round(agg.byCycle[k].income), expenses: round(agg.byCycle[k].expense) })) };
  }

  if (name === 'savings_goals') {
    return { goals: (house.savingsGoals || []).map(g => ({ name: g.name, target: round(g.target), saved: round(g.saved), remaining: round(Math.max(0, (g.target || 0) - (g.saved || 0))), deadline: g.deadline || null, plan: BL.savingsPlan({ target: g.target, saved: g.saved, deadline: g.deadline, today }) })) };
  }

  return { error: 'כלי לא מוכר: ' + name };
}

module.exports = { DECLARATIONS, runTool, resolveCycle };
