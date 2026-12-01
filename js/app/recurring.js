// מי הזין ותנועות קבועות
// חלק מהאפליקציה: נטען כסקריפט רגיל, במשותף עם שאר הקבצים ב-js/app (אותו scope גלובלי), לפי הסדר ב-index.html.
// ---------- Who entered ----------
const myEmail = () => (currentUser && currentUser.email ? currentUser.email.toLowerCase() : '');
function personName(email) {
  if (!email) return 'לא ידוע';
  const e = String(email).toLowerCase();
  const p = (houseConfig.memberProfiles || []).find(x => (x.email || '').toLowerCase() === e);
  return (p && p.name) || e.split('@')[0];
}

// ---------- Recurring transactions ----------
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// יוצרת תנועות קבועות שהגיע זמנן. מזהה קבוע לכל תנועה (rec_<id>_<מחזור>) מבטיח שגם אם שני מכשירים
// מריצים את זה באותו זמן, לא ייווצרו כפילויות.
async function runRecurringGenerator(lookback = 2) {
  if (!configLoaded || !txLoaded || recurringRunning) return;
  const list = houseConfig.recurring || [];
  if (!list.length) return;
  const plan = planRecurringGenerations({
    recurring: list, existingIds: transactions.map(t => t.id),
    today: localDateStr(), cycleDay: houseConfig.cycleStartDay || 10, lookback
  });
  if (!plan.length) return;
  recurringRunning = true;
  try {
    await Promise.all(plan.map(p => window.setDoc(window.doc(window.db, "house_transactions", p.id), { houseCode: activeHouseCode, ...p.data })));
    toast(plan.length === 1 ? "נוספה תנועה קבועה" : `נוספו ${plan.length} תנועות קבועות`);
  } catch (e) { console.error(e); toast("יצירת התנועות הקבועות נכשלה.", 'error'); }
  finally { recurringRunning = false; }
}

function updateRecurringLabel() {
  const d = $('transactionDate').value;
  $('recurringDayLabel').textContent = d ? String(parseInt(d.slice(8, 10), 10)) : '';
}

// "קבועה" בסוג ההוצאה ותיבת "תנועה קבועה" הן אותו דבר: מסמנים אחת והשנייה מתעדכנת
function onExpenseTypeChange() {
  if ($('expenseType').value === 'קבועות' && !$('isRecurring').checked && !$('recurringFieldWrapper').classList.contains('hidden')) {
    $('isRecurring').checked = true; onRecurringToggle();
  }
}
function onRecurringToggle() {
  const on = $('isRecurring').checked;
  if (on && currentTransactionType === 'expense' && $('expenseType').value !== 'קבועות') $('expenseType').value = 'קבועות';
  $('recurringOptions').classList.toggle('hidden', !on);
  const mode = $('recurringMode').value;
  $('recurringEndMonth').classList.toggle('hidden', !(on && mode === 'until'));
  $('recurringCount').classList.toggle('hidden', !(on && mode === 'count'));
}

// בונה הגדרה קבועה מהטופס. בעריכה של תנועה קיימת, התנועה הקיימת היא התשלום הראשון והקבועה מתחילה מהמחזור הבא.
function buildRecurringFromForm(payload, monthKey, isEdit) {
  const mode = $('recurringMode').value;
  const endMonth = $('recurringEndMonth').value;
  const count = parseInt($('recurringCount').value, 10);
  if (mode === 'until' && !(endMonth && endMonth >= monthKey)) { toast("חודש הסיום חייב להיות החודש הזה או מאוחר יותר.", 'error'); return null; }
  if (mode === 'count' && !(count >= 2)) { toast("נא להזין מספר תשלומים (2 ומעלה).", 'error'); return null; }
  const rec = {
    id: newId(), type: payload.type, amount: payload.amount,
    mainCategory: payload.mainCategory, subCategory: payload.subCategory,
    dayOfMonth: parseInt(payload.date.slice(8, 10), 10),
    description: payload.description === '-' ? '' : payload.description,
    startCycle: isEdit ? shiftMonth(monthKey, 1) : monthKey, skip: [], active: true, createdBy: myEmail()
  };
  const endCycle = recurringEndCycle({ mode, endMonth, count, firstCycle: monthKey });
  if (endCycle) rec.endCycle = endCycle;
  if (payload.type === 'expense') { rec.paymentMethod = payload.paymentMethod; rec.expenseType = payload.expenseType; }
  return rec;
}

async function saveRecurring(rec) {
  const btn = $('transactionSubmitBtn'); btn.disabled = true;
  try {
    const next = [...(houseConfig.recurring || []), rec];
    if (!(await updateHouse({ recurring: next }))) return;
    houseConfig.recurring = next;
    resetTransactionForm();
    // עוברים למחזור שבו התנועה מתחילה, כדי שתראו אותה מיד (גם כשהתחלתם בחודש קודם)
    $('selectedMonth').value = rec.startCycle;
    loadCurrentMonthData();
    switchMainTab('overview');
    toast(`נשמרה תנועה קבועה: כל חודש ביום ${rec.dayOfMonth}${rec.endCycle ? ' עד ' + rec.endCycle : ''}`);
    // מילוי חודשים אחורה עד תחילת התנועה (עד שנתיים), למי שמגדיר תנועה קבועה שהתחילה בעבר
    const cur = cycleKeyForDate(localDateStr(), houseConfig.cycleStartDay || 10);
    const [cy, cm] = cur.split('-').map(Number), [sy, sm] = rec.startCycle.split('-').map(Number);
    runRecurringGenerator(Math.min(24, Math.max(2, (cy * 12 + cm) - (sy * 12 + sm))));
  } finally { btn.disabled = false; }
}

function openRecurringModal() { renderRecurringList(); show('recurringModal'); }
function closeRecurringModal() { hide('recurringModal'); }

function renderRecurringList() {
  const box = $('recurringList');
  const list = houseConfig.recurring || [];
  if (!list.length) { box.innerHTML = '<div class="text-center py-6 text-slate-400 text-xs border border-dashed rounded-xl">אין תנועות קבועות. סמנו "תנועה קבועה" בטופס הזנת תנועה.</div>'; return; }
  box.innerHTML = list.map((r, i) => `
    <div class="flex items-center justify-between gap-2 bg-slate-50 border rounded-2xl p-3 text-xs">
      <div class="min-w-0">
        <div class="font-bold text-slate-800 truncate">${CATEGORY_ICONS[r.mainCategory] || '📁'} ${esc(r.description || r.subCategory)}</div>
        <div class="text-[11px] text-slate-500 truncate">${esc(r.mainCategory)} · ${esc(r.subCategory)} · כל ${esc(r.dayOfMonth)} בחודש${r.endCycle ? (r.endCycle < cycleKeyForDate(localDateStr(), houseConfig.cycleStartDay || 10) ? ' · הסתיימה' : ' · עד ' + esc(r.endCycle)) : ''}</div>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <span class="font-bold ${r.type === 'expense' ? 'text-rose-600' : 'text-emerald-600'}">${money(r.type === 'expense' ? -r.amount : r.amount)}</span>
        <button onclick="editRecurringAmount(${i})" aria-label="ערוך סכום" class="text-indigo-500 px-1.5"><i class="fa-solid fa-pen"></i></button>
        <button onclick="deleteRecurring(${i})" aria-label="עצור" class="text-rose-500 px-1.5"><i class="fa-regular fa-trash-can"></i></button>
      </div>
    </div>`).join('');
}

async function editRecurringAmount(i) {
  const r = (houseConfig.recurring || [])[i]; if (!r) return;
  const res = await askForm({ title: 'עדכון סכום', submitLabel: 'שמור', fields: [{ id: 'amount', label: 'סכום חדש (₪). ישפיע על תנועות עתידיות', type: 'number', value: r.amount }] });
  if (!res) return;
  const amount = parseFloat(res.amount);
  if (!(amount > 0)) { toast("נא להזין סכום חיובי.", 'error'); return; }
  const next = houseConfig.recurring.map((x, j) => j === i ? { ...x, amount } : x);
  if (await updateHouse({ recurring: next })) { houseConfig.recurring = next; renderRecurringList(); }
}

async function deleteRecurring(i) {
  const r = (houseConfig.recurring || [])[i]; if (!r) return;
  if (!confirm("לעצור את התנועה הקבועה? תנועות שכבר נוצרו יישארו.")) return;
  const next = houseConfig.recurring.filter((_, j) => j !== i);
  if (await updateHouse({ recurring: next })) { houseConfig.recurring = next; renderRecurringList(); }
}
