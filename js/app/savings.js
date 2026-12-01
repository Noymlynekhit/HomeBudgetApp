// יעדי חיסכון
// חלק מהאפליקציה: נטען כסקריפט רגיל, במשותף עם שאר הקבצים ב-js/app (אותו scope גלובלי), לפי הסדר ב-index.html.
// ---------- Savings goals ----------
async function promptCreateSavingsGoal() {
  const res = await askForm({
    title: 'יעד חיסכון חדש', submitLabel: 'צור יעד',
    fields: [{ id: 'name', label: 'שם הקופה', placeholder: 'לדוגמה: חופשה' }, { id: 'target', label: 'סכום היעד (₪)', type: 'number' }, { id: 'deadline', label: 'להגיע ליעד עד חודש', type: 'month', optional: true }]
  });
  if (!res) return;
  const target = parseFloat(res.target);
  if (!res.name || !(target > 0)) { toast("נא להזין שם וסכום יעד חיובי.", 'error'); return; }
  await updateHouse({ savingsGoals: [...(houseConfig.savingsGoals || []), { name: res.name, target, saved: 0, ...(/^\d{4}-\d{2}$/.test(res.deadline || '') ? { deadline: res.deadline } : {}) }] });
}

async function ensureSavingsCategory() {
  const cats = catsNow();
  if (cats[SAVINGS_CATEGORY] && cats[SAVINGS_CATEGORY].includes(SAVINGS_SUBCATEGORY)) return true;
  const next = cloneCats();
  next[SAVINGS_CATEGORY] = [...new Set([...(next[SAVINGS_CATEGORY] || []), SAVINGS_SUBCATEGORY])];
  if (!(await updateHouse({ categories: next }))) return false;
  houseConfig.categories = next;
  return true;
}

// הפקדה לקופה נרשמת גם כהוצאה, כדי שהמאזן החודשי ישקף את הכסף שיצא מהתזרים
async function promptDepositToGoal(idx) {
  const goal = houseConfig.savingsGoals[idx];
  const res = await askForm({
    title: `הפקדה ל${goal.name}`, submitLabel: 'הפקד',
    fields: [{ id: 'amount', label: 'סכום להפקדה (₪)', type: 'number' }, { id: 'date', label: 'תאריך', type: 'date', value: localDateStr() }]
  });
  if (!res) return;
  const amount = parseFloat(res.amount);
  if (!(amount > 0)) { toast("נא להזין סכום חיובי.", 'error'); return; }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(res.date) ? res.date : localDateStr();
  if (!(await ensureSavingsCategory())) return;
  const methods = houseConfig.paymentMethods || [];
  try {
    await window.addDoc(window.collection(window.db, "house_transactions"), {
      houseCode: activeHouseCode, type: 'expense', amount,
      paymentMethod: methods.find(m => m.includes('העברה')) || methods[0] || 'העברה בנקאית',
      mainCategory: SAVINGS_CATEGORY, subCategory: SAVINGS_SUBCATEGORY, date,
      description: `הפקדה ל${goal.name}`, monthKey: cycleKeyForDate(date, houseConfig.cycleStartDay || 10),
      expenseType: 'משתנות', budgetClassification: 'צרכים', savingsGoal: goal.name, createdBy: myEmail()
    });
  } catch (e) { console.error(e); toast("רישום ההפקדה נכשל.", 'error'); return; }
  const goals = houseConfig.savingsGoals.map((g, i) => i === idx ? { ...g, saved: (g.saved || 0) + amount } : g);
  if (await updateHouse({ savingsGoals: goals })) toast("ההפקדה נרשמה גם כהוצאה במאזן");
}

async function deleteSavingsGoal(idx) {
  const goal = houseConfig.savingsGoals[idx];
  if (!confirm(`למחוק את הקופה "${goal.name}"?`)) return;
  await updateHouse({ savingsGoals: houseConfig.savingsGoals.filter((_, i) => i !== idx) });
}
