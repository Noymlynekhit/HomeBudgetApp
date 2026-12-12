// יוצר בית דמו ותנועות לארבעה מחזורים. פונקציה טהורה: מקבלת BudgetLogic ותאריך של היום.
function rng(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function buildSeed(BL, now = new Date()) {
  const CD = 10, HOUSE = 'demo-home';
  const pad = BL.pad;
  const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const cur = BL.cycleKeyForDate(todayStr, CD);
  const keys = [-3, -2, -1, 0].map(d => BL.shiftMonth(cur, d));
  const rand = rng(20261201);
  const dana = 'dana@example.com', yuval = 'yuval@example.com';
  const docs = [];
  const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const add = (id, o) => docs.push(['house_transactions/' + id, { houseCode: HOUSE, paymentMethod: 'אשראי', description: '-', ...o }]);
  let n = 0;

  keys.forEach((key, ci) => {
    const start = BL.cycleRange(key, CD).start;
    const dayStr = off => { const d = new Date(start); d.setDate(d.getDate() + off); return fmt(d); };
    const isCur = key === cur;
    const ok = date => date <= todayStr;
    const mk = (off, o) => { const date = dayStr(off); if (!ok(date)) return; add('demo' + (++n), { date, monthKey: key, budgetClassification: 'צרכים', createdBy: rand() < 0.55 ? dana : yuval, ...o }); };
    const ex = (off, main, sub, amount, desc, type = 'משתנות', pay = 'אשראי') => mk(off, { type: 'expense', mainCategory: main, subCategory: sub, amount: Math.round(amount), description: desc, expenseType: type, paymentMethod: pay });

    mk(0, { type: 'income', mainCategory: 'הכנסות מעבודה', subCategory: 'משכורת 1', amount: 11500, description: 'משכורת דנה', paymentMethod: 'העברה בנקאית', createdBy: dana });
    mk(0, { type: 'income', mainCategory: 'הכנסות מעבודה', subCategory: 'משכורת 2', amount: 9200, description: 'משכורת יובל', paymentMethod: 'העברה בנקאית', createdBy: yuval });
    if (ci === 1) mk(12, { type: 'income', mainCategory: 'הכנסות מעבודה', subCategory: 'בונוס / עבודה נוספת', amount: 1800, description: 'בונוס', paymentMethod: 'העברה בנקאית', createdBy: dana });

    // תנועות קבועות: אותו מזהה שהאפליקציה עצמה מייצרת, כך שהמחולל לא יוצר כפילויות
    const rentDate = BL.dueDateForCycle(key, CD, 10);
    if (ok(rentDate)) add(BL.recurringTxId('rent', key), { type: 'expense', mainCategory: 'הוצאות בית', subCategory: 'דיור - שכר דירה / משכנתא', amount: 5200, date: rentDate, monthKey: key, description: 'שכר דירה', expenseType: 'קבועות', budgetClassification: 'צרכים', recurringId: 'rent', paymentMethod: 'הוראת קבע', createdBy: dana });
    const netDate = BL.dueDateForCycle(key, CD, 15);
    if (ok(netDate)) add(BL.recurringTxId('net', key), { type: 'expense', mainCategory: 'תקשורת', subCategory: 'אינטרנט', amount: 100, date: netDate, monthKey: key, description: 'אינטרנט', expenseType: 'קבועות', budgetClassification: 'צרכים', recurringId: 'net', paymentMethod: 'הוראת קבע', createdBy: yuval });

    ex(3, 'הוצאות בית', 'ארנונה', 410, 'ארנונה', 'קבועות', 'הוראת קבע');
    ex(8, 'הוצאות בית', 'חשמל', 260 + rand() * 120, 'חברת חשמל', 'קבועות', 'הוראת קבע');
    ex(9, 'הוצאות בית', 'מים', 90 + rand() * 40, 'תאגיד מים', 'קבועות', 'הוראת קבע');
    ex(14, 'תקשורת', 'טלפון נייד', 119, 'חבילת סלולר', 'קבועות', 'הוראת קבע');
    ex(6, 'ביטוחים ואחריות', 'רכב - מקיף', 330, 'ביטוח רכב', 'קבועות', 'הוראת קבע');
    ex(5, 'בריאות', 'קופ"ח - תשלום חודשי', 140, 'קופת חולים', 'קבועות', 'הוראת קבע');

    for (let i = 0; i < 9; i++) ex(1 + Math.floor(i * 3.2 + rand() * 2), 'אוכל וקניות', 'סופרמרקט', 140 + rand() * 260, ['שופרסל', 'רמי לוי', 'יינות ביתן', 'מגה'][i % 4]);
    for (let i = 0; i < 3; i++) ex(4 + i * 9 + Math.floor(rand() * 3), 'אוכל וקניות', 'ירקן / מאפייה / קצב', 45 + rand() * 85, 'ירקן ומאפייה');
    for (let i = 0; i < 4; i++) ex(2 + i * 7 + Math.floor(rand() * 4), 'אוכל וקניות', 'מסעדות ובתי קפה', 90 + rand() * 210, ['פיצה', 'קפה', 'ארוחת ערב', 'סושי'][i]);
    for (let i = 0; i < 3; i++) ex(3 + i * 9, 'תחבורה', 'דלק', 230 + rand() * 90, 'תדלוק');
    if (ci === 2) ex(18, 'תחבורה', 'תיקונים', 780, 'טיפול שנתי לרכב');
    ex(11 + Math.floor(rand() * 4), 'פנאי ושונות', 'אטרקציות ובילויים', 120 + rand() * 280, ['קולנוע', 'הופעה', 'באולינג'][ci % 3]);
    if (ci % 2 === 0) ex(16, 'פנאי ושונות', 'בגדים', 200 + rand() * 300, 'בגדים');
    if (isCur) ex(5, 'פנאי ושונות', 'מתנות', 260, 'מתנת יום הולדת');
    if (ci === 3) ex(20, 'אוכל וקניות', 'הזמנת אוכל', 160, 'וולט');
  });

  const mkPlan = key => ({ expectedIncome: 20700, categoryBudgets: { 'אוכל וקניות': 3300, 'תחבורה': 1000, 'פנאי ושונות': 900, 'הוצאות בית': 6300, 'תקשורת': 250, 'בריאות': 200, 'ביטוחים ואחריות': 400 }, subCaps: { 'אוכל וקניות > סופרמרקט': 2300, 'אוכל וקניות > מסעדות ובתי קפה': 600, 'תחבורה > דלק': 750 }, manualCats: ['הוצאות בית', 'תקשורת', 'בריאות', 'ביטוחים ואחריות', 'פנאי ושונות'] });
  const house = {
    houseCode: HOUSE, displayName: 'הבית של דנה ויובל', memberEmails: [dana, yuval], cycleStartDay: CD, caps: {},
    paymentMethods: ['אשראי', 'מזומן / העברה', 'הוראת קבע'],
    memberProfiles: [{ email: dana, name: 'דנה' }, { email: yuval, name: 'יובל' }],
    monthlyPlans: Object.fromEntries(keys.slice(1).map(k => [k, mkPlan(k)])),
    savingsGoals: [{ name: 'טיול ליפן', target: 20000, saved: 8200, deadline: BL.shiftMonth(cur, 9) }, { name: 'קרן חירום', target: 30000, saved: 12000 }],
    recurring: [
      { id: 'rent', type: 'expense', amount: 5200, mainCategory: 'הוצאות בית', subCategory: 'דיור - שכר דירה / משכנתא', dayOfMonth: 10, startCycle: keys[0], description: 'שכר דירה', skip: [], active: true, paymentMethod: 'הוראת קבע', expenseType: 'קבועות', createdBy: dana },
      { id: 'net', type: 'expense', amount: 100, mainCategory: 'תקשורת', subCategory: 'אינטרנט', dayOfMonth: 15, startCycle: keys[0], description: 'אינטרנט', skip: [], active: true, paymentMethod: 'הוראת קבע', expenseType: 'קבועות', createdBy: yuval }
    ]
  };
  return { house, docs, cur, keys, houseCode: HOUSE };
}
