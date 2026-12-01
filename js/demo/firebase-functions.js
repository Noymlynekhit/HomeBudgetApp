// יועץ ה-AI בדמו: אין שרת ואין מפתח. התשובות מחושבות כאן מהנתונים המדומים, באותה שיטה שהשרת האמיתי משתמש בה (בקוד, לא ב-AI).
const BL = () => window.BudgetLogic;
const money = n => '₪' + Math.round(n).toLocaleString('he-IL');
const txs = () => [...window.__fake.docs].filter(([k]) => k.startsWith('house_transactions/')).map(([, v]) => v);
const house = () => window.__fake.docs.get('registered_houses/demo-home');

function answer(q) {
  const cd = house().cycleStartDay, t = new Date();
  const today = `${t.getFullYear()}-${BL().pad(t.getMonth() + 1)}-${BL().pad(t.getDate())}`;
  const cur = BL().cycleKeyForDate(today, cd), prev = BL().shiftMonth(cur, -1);
  const agg = k => BL().aggregateTransactions(txs(), [k], cd);
  const a = agg(cur), b = agg(prev);
  if (/גדול/.test(q)) {
    const top = txs().filter(x => x.type === 'expense' && BL().cycleKeyForDate(x.date, cd) === cur).sort((x, y) => y.amount - x.amount).slice(0, 5);
    return 'ההוצאות הגדולות ביותר במחזור הנוכחי:\n' + top.map((x, i) => `${i + 1}. ${x.description} (${x.mainCategory}): ${money(x.amount)}`).join('\n');
  }
  if (/חודש שעבר|קודם|השווא|לעומת/.test(q)) {
    const rows = BL().compareCategories(a.byCategory, b.byCategory).slice(0, 4);
    return `סך ההוצאות החודש: ${money(a.expense)}, לעומת ${money(b.expense)} במחזור הקודם.\n` + rows.map(r => `• ${r.cat}: ${money(r.cur)} (קודם ${money(r.prev)})`).join('\n');
  }
  const cats = Object.entries(a.byCategory).sort((x, y) => y[1] - x[1]).slice(0, 4);
  return `במחזור הנוכחי הכנסתם ${money(a.income)} והוצאתם ${money(a.expense)}.\nהקטגוריות הגדולות:\n` + cats.map(([c, v]) => `• ${c}: ${money(v)}`).join('\n') + '\n\n(זו הדגמה: בגרסה האמיתית התשובות מגיעות מ-Gemini, כשהשרת מחשב את המספרים.)';
}

export const getFunctions = () => ({});
export const httpsCallable = (f, name) => async (data) => {
  if (name === 'aiHealth') return { data: { ok: true, report: 'מצב הדגמה: אין חיבור ל-AI אמיתי.' } };
  if (name === 'askAssistant') { await new Promise(r => setTimeout(r, 600)); return { data: { text: answer(String(data.question || '')) } }; }
  return { data: { text: 'זהו מצב הדגמה, ולכן סריקת קבלות והשוואת אשראי לא זמינות כאן.' } };
};
