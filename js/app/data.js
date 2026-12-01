// סנכרון, טפסים, תנועות ורינדור
// חלק מהאפליקציה: נטען כסקריפט רגיל, במשותף עם שאר הקבצים ב-js/app (אותו scope גלובלי), לפי הסדר ב-index.html.
// ---------- Realtime sync ----------
function initRealtimeSync() {
  if (!window.db) { setTimeout(initRealtimeSync, 300); return; }
  if (unsubscribeFirestore) unsubscribeFirestore();
  if (unsubscribeConfig) unsubscribeConfig();

  unsubscribeConfig = window.onSnapshot(window.doc(window.db, "registered_houses", activeHouseCode), snap => {
    if (!snap.exists()) return;
    houseConfig = snap.data();
    houseConfig.caps = houseConfig.caps || {};
    houseConfig.savingsGoals = houseConfig.savingsGoals || [];
    houseConfig.monthlyPlans = houseConfig.monthlyPlans || {};
    houseConfig.paymentMethods = houseConfig.paymentMethods || DEFAULT_PAYMENT_METHODS;
    houseConfig.categories = houseConfig.categories || DEFAULT_CATEGORIES;
    houseConfig.incomeCategories = houseConfig.incomeCategories || DEFAULT_INCOME_CATEGORIES;
    houseConfig.recurring = houseConfig.recurring || [];
    configLoaded = true;
    updateGreeting();

    setDefaultCycleMonth();
    populatePaymentMethodSelect();
    if (!editingTxId) populateMainCategorySelect();
    updateFilterDropdowns();
    loadCurrentMonthData();
    checkAndPromptMonthlyPlan();
    if (!$('recurringModal').classList.contains('hidden')) renderRecurringList();
    runRecurringGenerator();
  }, err => { console.error(err); toast("שגיאת טעינת הנתונים. ייתכן שאין הרשאה.", 'error'); });

  unsubscribeFirestore = window.onSnapshot(
    window.query(window.collection(window.db, "house_transactions"), window.where("houseCode", "==", activeHouseCode)),
    snapshot => {
      transactions = [];
      snapshot.forEach(d => transactions.push({ id: d.id, ...d.data() }));
      txLoaded = true;
      loadCurrentMonthData();
      runRecurringGenerator();
    },
    err => { console.error(err); toast("שגיאת טעינת התנועות.", 'error'); }
  );
}

// ---------- Selects ----------
function populatePaymentMethodSelect() {
  const select = $('paymentMethod');
  const prev = select.value;
  select.innerHTML = '';
  (houseConfig.paymentMethods || []).forEach(m => {
    const opt = document.createElement('option'); opt.value = m; opt.textContent = m; select.appendChild(opt);
  });
  if (prev) select.value = prev;
}

function updateFilterDropdowns() {
  const sel = $('filterCategory');
  const prev = sel.value;
  sel.innerHTML = '<option value="ALL">כל הקטגוריות</option>';
  const all = { ...(houseConfig.incomeCategories || {}), ...catsNow() };
  Object.keys(all).forEach(c => {
    const opt = document.createElement('option'); opt.value = c; opt.textContent = `${CATEGORY_ICONS[c] || '📁'} ${c}`; sel.appendChild(opt);
  });
  sel.value = [...sel.options].some(o => o.value === prev) ? prev : 'ALL';

  const ps = $('filterPerson'); const prevP = ps.value;
  ps.innerHTML = '<option value="ALL">כולם</option>';
  getMembers().forEach(m => { const o = document.createElement('option'); o.value = m.toLowerCase(); o.textContent = personName(m); ps.appendChild(o); });
  const unk = document.createElement('option'); unk.value = 'UNKNOWN'; unk.textContent = 'לא ידוע'; ps.appendChild(unk);
  ps.value = [...ps.options].some(o => o.value === prevP) ? prevP : 'ALL';
}

function renderPaymentMethodsManager() {
  const listDiv = $('paymentMethodsList'); listDiv.innerHTML = '';
  (houseConfig.paymentMethods || []).forEach((m, idx) => {
    const item = document.createElement('div');
    item.className = "flex justify-between items-center bg-slate-50 p-2.5 rounded-xl border text-xs";
    item.innerHTML = `<span class="font-bold text-slate-700">${esc(m)}</span><button onclick="removePaymentMethod(${idx})" aria-label="מחק" class="text-rose-500 font-bold px-1.5"><i class="fa-regular fa-trash-can"></i></button>`;
    listDiv.appendChild(item);
  });
}

async function addCustomPaymentMethod() {
  const input = $('newPaymentMethodInput'); const val = input.value.trim(); if (!val) return;
  const current = houseConfig.paymentMethods || [];
  if (current.includes(val)) { toast("אמצעי תשלום זה כבר קיים.", 'error'); return; }
  const next = [...current, val];
  if (await updateHouse({ paymentMethods: next })) { input.value = ''; houseConfig.paymentMethods = next; renderPaymentMethodsManager(); }
}

async function removePaymentMethod(idx) {
  const current = [...(houseConfig.paymentMethods || [])];
  if (current.length <= 1) { toast("חייב להישאר לפחות אמצעי תשלום אחד.", 'error'); return; }
  current.splice(idx, 1);
  if (await updateHouse({ paymentMethods: current })) { houseConfig.paymentMethods = current; renderPaymentMethodsManager(); }
}

function setTransactionType(type) {
  currentTransactionType = type;
  const on = 'py-2.5 rounded-xl transition text-slate-700 bg-white shadow-sm text-center font-bold';
  const off = 'py-2.5 rounded-xl transition text-slate-500 text-center';
  $('typeExpenseBtn').className = type === 'expense' ? on : off;
  $('typeIncomeBtn').className = type === 'income' ? on : off;
  $('paymentMethodFieldWrapper').classList.toggle('hidden', type === 'income');
  $('expenseTypeFieldWrapper').classList.toggle('hidden', type === 'income');
  $('manageCategoriesLink').classList.toggle('hidden', type === 'income');
  populateMainCategorySelect();
}

function currentCategoryGroup() {
  return currentTransactionType === 'expense' ? catsNow() : (houseConfig.incomeCategories || DEFAULT_INCOME_CATEGORIES);
}

function populateMainCategorySelect() {
  const mainSelect = $('mainCategory');
  const prev = mainSelect.value;
  mainSelect.innerHTML = '';
  const group = currentCategoryGroup();
  Object.keys(group).forEach(cat => {
    const opt = document.createElement('option'); opt.value = cat; opt.textContent = `${CATEGORY_ICONS[cat] || '📁'} ${cat}`; mainSelect.appendChild(opt);
  });
  if (prev && group[prev]) mainSelect.value = prev;
  handleMainCategoryChange();
}

function handleMainCategoryChange() {
  const mainCat = $('mainCategory').value;
  const subSelect = $('subCategory');
  const prev = subSelect.value;
  subSelect.innerHTML = '';
  (currentCategoryGroup()[mainCat] || []).forEach(sub => {
    const opt = document.createElement('option'); opt.value = sub; opt.textContent = sub; subSelect.appendChild(opt);
  });
  if (prev && [...subSelect.options].some(o => o.value === prev)) subSelect.value = prev;
}

function ensureOption(select, value) {
  if (value && ![...select.options].some(o => o.value === value)) {
    const opt = document.createElement('option'); opt.value = value; opt.textContent = value; select.appendChild(opt);
  }
  select.value = value;
}

// ---------- Transactions CRUD ----------
let dateTouched = false;
// כשצופים במחזור אחר, ברירת המחדל לתאריך היא תחילת אותו מחזור ולא היום
function defaultFormDate() {
  const day = houseConfig.cycleStartDay || 10, sel = $('selectedMonth').value, today = localDateStr();
  if (!sel || sel === cycleKeyForDate(today, day)) return today;
  return localDateStr(cycleRange(sel, day).start);
}
function resetTransactionForm() {
  editingTxId = null; dateTouched = false;
  $('transactionForm').reset();
  $('transactionDate').value = defaultFormDate();
  $('transactionFormTitle').querySelector('span').textContent = 'הזנת תנועה חדשה למאזן';
  $('transactionSubmitBtn').textContent = 'הוסף תנועה למאזן';
  $('transactionCancelBtn').classList.add('hidden');
  $('recurringFieldWrapper').classList.remove('hidden');
  onRecurringToggle();
  updateRecurringLabel();
  setTransactionType('expense');
}

function cancelEditTransaction() { resetTransactionForm(); switchMainTab('details'); }

function editTransaction(id) {
  const t = transactions.find(x => x.id === id);
  if (!t) return;
  switchMainTab('add');
  editingTxId = id;
  setTransactionType(t.type);
  $('amount').value = t.amount;
  $('transactionDate').value = t.date;
  $('description').value = t.description === '-' ? '' : (t.description || '');
  ensureOption($('mainCategory'), t.mainCategory);
  handleMainCategoryChange();
  ensureOption($('subCategory'), t.subCategory);
  if (t.type === 'expense') {
    if (t.paymentMethod) ensureOption($('paymentMethod'), t.paymentMethod);
    $('expenseType').value = t.expenseType || 'משתנות';
  }
  $('transactionFormTitle').querySelector('span').textContent = 'עריכת תנועה';
  $('transactionSubmitBtn').textContent = 'שמור שינויים';
  $('transactionCancelBtn').classList.remove('hidden');
  // תנועה שנוצרה אוטומטית כבר קבועה. תנועה רגילה אפשר להפוך לקבועה מכאן.
  $('recurringFieldWrapper').classList.toggle('hidden', !!t.recurringId);
  $('isRecurring').checked = false;
  onRecurringToggle();
}

async function handleAddTransaction(e) {
  e.preventDefault();
  const amount = parseFloat($('amount').value);
  const date = $('transactionDate').value;
  const mainCat = $('mainCategory').value;
  const subCat = $('subCategory').value;
  if (!(amount > 0) || !date) return;
  const cycleDay = houseConfig.cycleStartDay || 10;
  const monthKey = cycleKeyForDate(date, cycleDay);
  const isExpense = currentTransactionType === 'expense';

  if (isExpense && !editingTxId) showBudgetWarningIfNeeded(mainCat, subCat, amount, monthKey);

  const payload = {
    type: currentTransactionType, amount,
    paymentMethod: isExpense ? $('paymentMethod').value : 'העברה בנקאית',
    mainCategory: mainCat, subCategory: subCat, date,
    description: $('description').value.trim() || '-', monthKey
  };
  if (isExpense) payload.expenseType = $('expenseType').value;

  let newRec = null;
  if ($('isRecurring').checked) {
    newRec = buildRecurringFromForm(payload, monthKey, !!editingTxId);
    if (!newRec) return; // הוודאות נכשלה, ההודעה כבר הוצגה
    if (!editingTxId) { await saveRecurring(newRec); return; }
    payload.recurringId = newRec.id; // תנועה קיימת שהפכה לקבועה
  }

  const btn = $('transactionSubmitBtn'); btn.disabled = true;
  try {
    if (editingTxId) {
      await window.updateDoc(window.doc(window.db, "house_transactions", editingTxId), payload);
      if (newRec) {
        const next = [...(houseConfig.recurring || []), newRec];
        if (await updateHouse({ recurring: next })) { houseConfig.recurring = next; runRecurringGenerator(); }
        toast("התנועה עודכנה, והיא תיווצר אוטומטית מהמחזור הבא");
      } else toast("התנועה עודכנה");
    } else {
      if (isExpense) payload.budgetClassification = "צרכים";
      payload.createdBy = myEmail();
      await window.addDoc(window.collection(window.db, "house_transactions"), { houseCode: activeHouseCode, ...payload });
      toast("התנועה נוספה");
    }
    const goDetails = !!editingTxId;
    resetTransactionForm();
    // אם התנועה שייכת למחזור אחר, מעבירים את התצוגה אליו כדי שהמשתמש יראה אותה
    if ($('selectedMonth').value !== monthKey) { $('selectedMonth').value = monthKey; }
    loadCurrentMonthData();
    switchMainTab(goDetails ? 'details' : 'overview');
  } catch (err) {
    console.error(err);
    toast("שמירת התנועה נכשלה. נסו שוב.", 'error');
  } finally { btn.disabled = false; }
}

function showBudgetWarningIfNeeded(mainCat, subCat, amount, monthKey) {
  const cycleDay = houseConfig.cycleStartDay || 10;
  const inCycle = transactions.filter(t => t.type === 'expense' && (t.monthKey || cycleKeyForDate(t.date, cycleDay)) === monthKey);
  const mainSpent = inCycle.filter(t => t.mainCategory === mainCat).reduce((a, t) => a + t.amount, 0);
  const subSpent = inCycle.filter(t => t.mainCategory === mainCat && t.subCategory === subCat).reduce((a, t) => a + t.amount, 0);
  const plan = (houseConfig.monthlyPlans || {})[monthKey] || {};
  const allCaps = getSubCaps(houseConfig, monthKey);
  const mainBudget = effectiveBudgets(plan, allCaps)[mainCat];
  const subCap = allCaps[`${mainCat} > ${subCat}`];
  const m = budgetAlert({ spent: mainSpent, amount, limit: mainBudget });
  const sc = budgetAlert({ spent: subSpent, amount, limit: subCap });
  let msg = "";
  if (m.level === 'over') msg = `שימו לב! הוצאה זו תגרום לחריגה מיעד הצפי לקטגוריה ${mainCat} (צפי: ${money(mainBudget)})`;
  else if (sc.level === 'over') msg = `שימו לב! הוצאה זו תעבור את תקרת התקציב לתת-הקטגוריה ${subCat} (תקרה: ${money(subCap)})`;
  else if (m.level === 'warn') msg = `הוצאה זו תביא אתכם ל-${m.pct}% מהצפי לקטגוריה ${mainCat} (צפי: ${money(mainBudget)})`;
  else if (sc.level === 'warn') msg = `הוצאה זו תביא אתכם ל-${sc.pct}% מהתקרה של ${subCat} (תקרה: ${money(subCap)})`;
  if (msg) { $('budgetAlertMessage').textContent = msg; show('budgetAlertModal'); }
}

async function deleteTransaction(id) {
  const t = transactions.find(x => x.id === id);
  const label = t ? `${t.mainCategory} ${money(t.amount)}` : 'התנועה';
  const extra = t && t.recurringId ? '\nזו תנועה קבועה: היא לא תיווצר שוב במחזור הזה.' : (t && t.savingsGoal ? `\nהסכום יוסר גם מהקופה "${t.savingsGoal}".` : '');
  if (!confirm(`למחוק את ${label}?${extra}`)) return;
  try {
    await window.deleteDoc(window.doc(window.db, "house_transactions", id));
    toast("התנועה נמחקה");
  } catch (e) { console.error(e); toast("המחיקה נכשלה.", 'error'); return; }
  if (!t) return;
  if (t.recurringId) {
    const next = (houseConfig.recurring || []).map(r => r.id === t.recurringId ? { ...r, skip: [...new Set([...(r.skip || []), t.monthKey])] } : r);
    if (await updateHouse({ recurring: next })) houseConfig.recurring = next;
  } else if (t.savingsGoal) {
    const goals = (houseConfig.savingsGoals || []).map(g => g.name === t.savingsGoal ? { ...g, saved: Math.max(0, (g.saved || 0) - t.amount) } : g);
    if (await updateHouse({ savingsGoals: goals })) houseConfig.savingsGoals = goals;
  }
}

// ---------- Data & rendering ----------
function getTransactionsForCurrentCycle() {
  const key = $('selectedMonth').value || cycleKeyForDate(localDateStr(), houseConfig.cycleStartDay || 10);
  const { start, end } = cycleRange(key, houseConfig.cycleStartDay || 10);
  return transactions.filter(t => {
    if (!t.date) return false;
    const [y, m, d] = t.date.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt >= start && dt <= end;
  });
}

function computeTotals() {
  const monthTx = getTransactionsForCurrentCycle();
  const r = { monthTx, totalIncome: 0, totalExpenses: 0, fixedTotal: 0, variableTotal: 0, unplannedTotal: 0, catTotals: {}, subCatTotals: {} };
  monthTx.forEach(t => {
    if (t.type === 'income') { r.totalIncome += t.amount; return; }
    r.totalExpenses += t.amount;
    if (t.expenseType === 'קבועות') r.fixedTotal += t.amount;
    else if (t.expenseType === 'בלתי מתוכננות') r.unplannedTotal += t.amount;
    else r.variableTotal += t.amount;
    r.catTotals[t.mainCategory] = (r.catTotals[t.mainCategory] || 0) + t.amount;
    const subKey = `${t.mainCategory} > ${t.subCategory}`;
    r.subCatTotals[subKey] = (r.subCatTotals[subKey] || 0) + t.amount;
  });
  return r;
}

function updateCycleLabel() {
  const key = $('selectedMonth').value;
  if (!key) return;
  const { start, end } = cycleRange(key, houseConfig.cycleStartDay || 10);
  const f = d => `${d.getDate()}/${d.getMonth() + 1}`;
  $('cycleRangeLabel').textContent = `מחזור: ${f(start)} – ${f(end)}`;
}

function loadCurrentMonthData() {
  if (!$('selectedMonth').value) setDefaultCycleMonth();
  updateCycleLabel();
  const r = computeTotals();
  const net = r.totalIncome - r.totalExpenses;

  $('totalIncomeDisplay').textContent = money(r.totalIncome);
  $('totalExpensesDisplay').textContent = r.totalExpenses > 0 ? money(-r.totalExpenses) : money(0);
  const netEl = $('netBalanceDisplay');
  netEl.textContent = money(net);
  netEl.className = `text-3xl font-bold ${net < 0 ? 'text-rose-600' : net > 0 ? 'text-emerald-600' : 'text-slate-800'}`;

  $('fixedExpensesTotal').textContent = money(r.fixedTotal);
  $('variableExpensesTotal').textContent = money(r.variableTotal);
  $('unplannedExpensesTotal').textContent = money(r.unplannedTotal);

  renderStatusCard(r);
  renderMonthlyPlanOverview(r.catTotals, r.subCatTotals, r.totalIncome);
  renderPersonSummary(r.monthTx);
  renderSavingsGoals();
  renderRecentTransactions(r.monthTx);
  renderCategorySummaryList(r.catTotals);
  renderTransactionsTable(r.monthTx);
  if (currentTab === 'reports') {
    if (!$('reportViewPeriod').classList.contains('hidden')) renderPeriodReport();
    renderCategoryChart(r.catTotals);
    if (!$('reportViewTrend').classList.contains('hidden')) renderTrendChart();
  }
}

function renderMonthlyPlanOverview(catTotals, subCatTotals, totalIncome) {
  const container = $('monthlyPlanOverviewContainer');
  const monthKey = $('selectedMonth').value;
  const plans = (houseConfig.monthlyPlans || {})[monthKey];

  if (!plans) {
    container.innerHTML = `<div class="text-center py-4 text-slate-400 text-xs border border-dashed rounded-xl">טרם הוגדר צפי חודשי למחזור זה. <button onclick="openMonthlyPlanningModal()" class="text-indigo-600 underline font-bold">הגדירו עכשיו</button></div>`;
    return;
  }

  const catsData = catsNow();
  const caps = getSubCaps(houseConfig, monthKey);
  const catBudgets = effectiveBudgets(plans, caps);
  // קטגוריות עם הוצאות אבל בלי צפי מוצגות בסוף, כדי שלא יוסתרו
  const unplanned = Object.keys(catTotals || {}).filter(c => catBudgets[c] === undefined && catTotals[c] > 0);
  const rows = [...Object.keys(catBudgets), ...unplanned].map(cat => {
    const noPlan = catBudgets[cat] === undefined;
    const expected = catBudgets[cat] || 0;
    const actual = catTotals[cat] || 0;
    const over = !noPlan && actual > expected;
    const pct = noPlan ? 100 : expected > 0 ? Math.min(100, Math.round((actual / expected) * 100)) : 0;
    return { cat, noPlan, expected, actual, over, pct };
  });
  // חריגות קודם, אחר כך הכי קרובות לתקרה, ובסוף קטגוריות בלי צפי
  rows.sort((a, b) => (b.over - a.over) || (a.noPlan - b.noPlan) || (b.pct - a.pct));

  const planned = rows.reduce((s, r) => s + (r.noPlan ? 0 : r.expected), 0);
  let html = `<div class="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-slate-500 px-1">
    <span>צפי הכנסות <b class="text-slate-700">${money(plans.expectedIncome || 0)}</b></span>
    <span>בפועל <b class="text-slate-700">${money(totalIncome)}</b></span>
    <span>מתוכנן להוצאות <b class="text-slate-700">${money(planned)}</b></span>
  </div>`;

  if (rows.length === 0) {
    html += `<div class="text-center py-2 text-slate-400 text-xs">לא הוגדרו יעדי הוצאה לקטגוריות.</div>`;
  } else {
    html += `<div class="space-y-2">`;
    rows.forEach(({ cat, noPlan, expected, actual, over, pct }) => {
      let barColor = 'bg-indigo-400';
      if (noPlan) barColor = 'bg-slate-300';
      else if (over) barColor = 'bg-rose-400';
      else if (pct >= 85) barColor = 'bg-amber-400';

      const subs = catsData[cat] || [];
      const priority = (spent, cap) => {
        if (cap > 0 && spent > cap) return 1;
        const subPct = cap > 0 ? (spent / cap) * 100 : (spent > 0 ? 100 : 0);
        if (subPct >= 75 && spent < cap) return 2;
        if (spent > 0 || cap > 0) return 3;
        return 4;
      };
      const sortedSubs = [...subs].sort((a, b) =>
        priority(subCatTotals[`${cat} > ${a}`] || 0, caps[`${cat} > ${a}`] || 0) -
        priority(subCatTotals[`${cat} > ${b}`] || 0, caps[`${cat} > ${b}`] || 0));

      const chip = over ? `<span class="shrink-0 text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 rounded-full px-2 py-0.5">חריגה ${money(actual - expected)}</span>` : '';
      html += `
        <div class="rounded-2xl border bg-slate-50/60 overflow-hidden">
          <div onclick="this.nextElementSibling.classList.toggle('hidden')" class="px-3.5 py-3 cursor-pointer hover:bg-slate-100/70">
            <div class="flex justify-between items-center gap-2">
              <div class="flex items-center gap-2 text-sm font-semibold text-slate-800 min-w-0"><span>${CATEGORY_ICONS[cat] || '📁'}</span><span class="truncate">${esc(cat)}</span>${chip}</div>
              <div class="flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
                <span><b class="text-slate-800 font-semibold">${money(actual)}</b> ${noPlan ? '· ללא צפי' : '/ ' + money(expected)}</span>
                <i class="fa-solid fa-chevron-down text-slate-300 text-[10px]"></i>
              </div>
            </div>
            <div class="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden mt-2"><div class="${barColor} h-full rounded-full" style="width: ${pct}%"></div></div>
          </div>
          <div class="hidden bg-white px-3.5 py-2 border-t divide-y">`;
      sortedSubs.forEach(sub => {
        const capKey = `${cat} > ${sub}`;
        const hasCap = caps[capKey] !== undefined;
        const subCap = hasCap ? caps[capKey] : 0;
        const subSpent = subCatTotals[capKey] || 0;
        const subOver = hasCap && subSpent > subCap;
        html += `
          <div class="flex justify-between items-center py-2 text-xs">
            <span class="text-slate-700">${esc(sub)}</span>
            <span class="${subOver ? 'text-rose-600 font-semibold' : 'text-slate-500'}">${money(subSpent)}${hasCap ? ` / ${money(subCap)}` : ''}</span>
          </div>`;
      });
      html += `</div></div>`;
    });
    html += `</div>`;
  }
  container.innerHTML = html;
}

function renderStatusCard(r) {
  const box = $('statusCard');
  const key = $('selectedMonth').value;
  const rawPlan = (houseConfig.monthlyPlans || {})[key];
  const plan = rawPlan ? { ...rawPlan, categoryBudgets: effectiveBudgets(rawPlan, getSubCaps(houseConfig, key)) } : rawPlan;
  const st = monthStatus({ today: localDateStr(), cycleKey: key, cycleDay: houseConfig.cycleStartDay || 10, plan, catTotals: r.catTotals, totalExpenses: r.totalExpenses });
  const sub = st.state === 'current' ? `נותרו ${st.daysLeft} ימים מתוך ${st.totalDays}` : st.state === 'past' ? 'המחזור הסתיים' : 'המחזור עוד לא התחיל';
  const head = `<div class="flex justify-between items-baseline"><h2 class="text-base font-bold text-slate-800 flex items-center gap-2"><i class="fa-solid fa-gauge-high text-indigo-500"></i> איפה אני עומד</h2><span class="text-[11px] text-slate-400 font-medium">${sub}</span></div>`;
  if (!st.hasBudget) {
    box.innerHTML = head + `<div class="text-center py-3 text-slate-400 text-xs border border-dashed rounded-xl">כדי לראות כמה נשאר לכם, <button onclick="openMonthlyPlanningModal()" class="text-indigo-600 underline font-bold">הגדירו צפי ותקרות</button></div>`;
    return;
  }
  const pct = Math.min(100, Math.round(st.budgetedSpent / st.totalBudget * 100));
  const elapsed = st.state === 'current' ? Math.round((st.totalDays - st.daysLeft) / st.totalDays * 100) : (st.state === 'past' ? 100 : 0);
  const over = st.remaining < 0;
  const faster = st.state === 'current' && !over && pct > elapsed + 10;
  const bar = over ? 'bg-rose-500' : (faster ? 'bg-amber-400' : 'bg-indigo-500');
  const chips = st.near.map(n => {
    const c = n.pct >= 100 ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-amber-50 text-amber-800 border-amber-200';
    return `<span class="inline-flex items-center gap-1 text-[11px] font-bold border rounded-full px-2.5 py-1 ${c}">${CATEGORY_ICONS[n.cat] || '📁'} ${esc(n.cat)} ${n.pct > 300 ? '300%+' : n.pct + '%'}</span>`;
  }).join('');
  box.innerHTML = head + `
    <div class="grid grid-cols-3 gap-2 text-center">
      <div class="bg-slate-50 rounded-2xl p-3 border"><div class="text-[11px] text-slate-500 font-semibold">${over ? 'חריגה מהתקציב' : 'נותר לתקציב'}</div><div class="text-base font-bold ${over ? 'text-rose-600' : 'text-slate-800'}">${money(Math.abs(st.remaining))}</div></div>
      <div class="bg-slate-50 rounded-2xl p-3 border"><div class="text-[11px] text-slate-500 font-semibold">ממוצע ליום</div><div class="text-base font-bold text-slate-800">${st.perDay === null || over ? '—' : money(st.perDay)}</div></div>
      <div class="bg-slate-50 rounded-2xl p-3 border"><div class="text-[11px] text-slate-500 font-semibold">נוצל מהתקציב</div><div class="text-base font-bold text-slate-800">${Math.round(st.budgetedSpent / st.totalBudget * 100)}%</div></div>
    </div>
    <div class="relative h-2.5 w-full bg-slate-100 rounded-full overflow-hidden" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
      <div class="${bar} h-full rounded-full" style="width:${pct}%"></div>
      ${st.state === 'current' ? `<div class="absolute top-0 bottom-0 w-0.5 bg-slate-500/70" style="right:${elapsed}%" title="איפה אמורים להיות לפי הזמן"></div>` : ''}
    </div>
    ${faster ? '<p class="text-[11px] text-amber-700 font-semibold">קצב ההוצאה מהיר מהקצב של המחזור.</p>' : ''}
    ${chips ? `<div class="flex flex-wrap gap-1.5">${chips}</div>` : ''}
    ${st.unbudgetedSpent > 0 ? `<p class="text-[11px] text-slate-400">הוצאות מחוץ לתקציב שהוגדר: ${money(st.unbudgetedSpent)}</p>` : ''}`;
}

function renderPersonSummary(monthTx) {
  const box = $('personSummary');
  const totals = {};
  monthTx.filter(t => t.type === 'expense').forEach(t => { const k = (t.createdBy || '').toLowerCase() || 'UNKNOWN'; totals[k] = (totals[k] || 0) + t.amount; });
  const keys = Object.keys(totals);
  if (keys.filter(k => k !== 'UNKNOWN').length === 0) { box.classList.add('hidden'); return; } // אין מידע על מי הזין
  const sum = keys.reduce((a, k) => a + totals[k], 0);
  box.classList.remove('hidden');
  box.innerHTML = `<h3 class="text-xs font-bold text-slate-400 uppercase">הוצאות לפי אדם</h3>` + keys.sort((a, b) => totals[b] - totals[a]).map(k => `
    <div class="flex justify-between items-center bg-slate-50 p-3 rounded-xl border text-sm">
      <span class="font-bold text-slate-700">${esc(k === 'UNKNOWN' ? 'לא ידוע' : personName(k))} <span class="text-[11px] font-medium text-slate-400">${Math.round(totals[k] / sum * 100)}%</span></span>
      <span class="font-bold text-slate-900">${money(totals[k])}</span>
    </div>`).join('');
}

function goalPlanLine(goal) {
  if (!goal.deadline) return '';
  const p = savingsPlan({ target: goal.target, saved: goal.saved || 0, deadline: goal.deadline, today: localDateStr().slice(0, 7) });
  const [y, m] = goal.deadline.split('-').map(Number);
  const when = `${HE_MONTHS[m - 1]} ${y}`;
  if (p.status === 'done') return `<div class="text-[11px] font-bold text-emerald-700">🎉 היעד הושג</div>`;
  if (p.status === 'overdue') return `<div class="text-[11px] font-bold text-amber-700">עבר המועד (${when}). חסרים ${money(p.remaining)}</div>`;
  return `<div class="text-[11px] text-slate-600">עד ${when}: כדאי להפקיד <b class="text-emerald-700">${money(p.perMonth)}</b> בחודש (${p.monthsLeft} חודשים)</div>`;
}

function renderSavingsGoals() {
  const container = $('savingsGoalsContainer'); container.innerHTML = '';
  const goals = houseConfig.savingsGoals || [];
  if (goals.length === 0) {
    container.innerHTML = `<div class="md:col-span-2 text-center py-4 text-slate-400 text-xs border border-dashed rounded-xl">טרם הוגדרו קופות חיסכון.</div>`;
    return;
  }
  goals.forEach((goal, idx) => {
    const saved = goal.saved || 0;
    const pct = goal.target > 0 ? Math.min(100, Math.round((saved / goal.target) * 100)) : 0;
    const div = document.createElement('div');
    div.className = "p-3.5 bg-emerald-50/40 rounded-2xl border border-emerald-100 space-y-2 text-xs";
    div.innerHTML = `
      <div class="flex justify-between items-center font-bold text-slate-800">
        <span>🌱 ${esc(goal.name)}</span>
        <span class="flex items-center gap-2"><span class="text-emerald-700">${pct}%</span>
          <button onclick="deleteSavingsGoal(${idx})" aria-label="מחק קופה" class="text-slate-300 hover:text-rose-500"><i class="fa-regular fa-trash-can"></i></button></span>
      </div>
      <div class="h-2 w-full bg-emerald-100 rounded-full overflow-hidden"><div class="bg-emerald-500 h-full" style="width: ${pct}%"></div></div>
      ${goalPlanLine(goal)}
      <div class="flex justify-between text-[11px] text-slate-600 font-semibold">
        <span>נצבר: ${money(saved)} / ${money(goal.target)}</span>
        <button onclick="promptDepositToGoal(${idx})" class="text-emerald-600 underline font-bold">+ הפקד</button>
      </div>`;
    container.appendChild(div);
  });
}

function renderRecentTransactions(monthTx) {
  const container = $('recentTransactionsContainer'); container.innerHTML = '';
  const sorted = [...monthTx].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  if (sorted.length === 0) {
    container.innerHTML = `<div class="text-center py-4 text-slate-400 text-xs">אין תנועות במחזור זה.</div>`;
    return;
  }
  sorted.forEach(t => {
    const isExpense = t.type === 'expense';
    const div = document.createElement('div');
    div.className = "flex justify-between items-center bg-slate-50 p-3 rounded-2xl border text-xs gap-2";
    div.innerHTML = `
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-10 h-10 shrink-0 bg-white rounded-xl flex items-center justify-center text-lg shadow-sm border">${CATEGORY_ICONS[t.mainCategory] || '📁'}</div>
        <div class="min-w-0">
          <div class="font-bold text-slate-800 truncate">${esc(t.mainCategory)} (${esc(t.subCategory)})</div>
          <div class="text-[11px] text-slate-400 truncate">${esc(t.date)} • ${esc(t.paymentMethod || '-')}${t.createdBy ? ' • ' + esc(personName(t.createdBy)) : ''}${t.description && t.description !== '-' ? ' • ' + esc(t.description) : ''}</div>
        </div>
      </div>
      <div class="font-bold shrink-0 ${isExpense ? 'text-rose-600' : 'text-emerald-600'}">${money(isExpense ? -t.amount : t.amount)}</div>`;
    container.appendChild(div);
  });
}

function renderCategorySummaryList(catTotals) {
  const listDiv = $('categorySummaryList'); listDiv.innerHTML = '';
  const entries = Object.entries(catTotals).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  if (!entries.length) { listDiv.innerHTML = `<div class="text-center text-slate-400 text-xs py-6">אין הוצאות להצגה</div>`; return; }
  entries.forEach(([cat, val]) => {
    const row = document.createElement('div');
    row.className = "flex justify-between items-center bg-slate-50 p-3.5 rounded-xl border text-sm";
    row.innerHTML = `<div class="flex items-center gap-2 font-bold text-slate-700"><span>${CATEGORY_ICONS[cat] || '📁'}</span><span>${esc(cat)}</span><span class="text-[11px] font-medium text-slate-400">${Math.round(val / total * 100)}%</span></div><span class="font-bold text-slate-900">${money(val)}</span>`;
    listDiv.appendChild(row);
  });
}

function renderTransactionsTable(monthTx) {
  const tbody = $('transactionsTableBody'); tbody.innerHTML = '';
  const filterCat = $('filterCategory').value;
  const q = $('searchTransactions').value.trim().toLowerCase();
  const person = $('filterPerson').value;
  const filtered = monthTx
    .filter(t => filterCat === 'ALL' || t.mainCategory === filterCat)
    .filter(t => person === 'ALL' || (person === 'UNKNOWN' ? !t.createdBy : (t.createdBy || '').toLowerCase() === person))
    .filter(t => !q || [t.description, t.mainCategory, t.subCategory, t.paymentMethod, personName(t.createdBy)].some(v => String(v || '').toLowerCase().includes(q)))
    .sort((a, b) => b.date.localeCompare(a.date));

  $('emptyTableMessage').classList.toggle('hidden', filtered.length > 0);
  let inc = 0, exp = 0;

  filtered.forEach(t => {
    const isExpense = t.type === 'expense';
    if (isExpense) exp += t.amount; else inc += t.amount;
    const tr = document.createElement('tr');
    tr.className = "hover:bg-slate-50 border-b";
    tr.innerHTML = `
      <td class="p-4 font-mono text-sm">${esc(t.date)}</td>
      <td class="p-4">${esc(t.paymentMethod || '-')}</td>
      <td class="p-4 font-semibold">${isExpense ? 'הוצאה' : 'הכנסה'}</td>
      <td class="p-4 font-bold text-slate-800"><span class="inline-flex items-center gap-1.5"><span>${CATEGORY_ICONS[t.mainCategory] || '📁'}</span><span>${esc(t.mainCategory)}</span></span></td>
      <td class="p-4">${esc(t.subCategory)}</td>
      <td class="p-4 font-medium">${t.recurringId ? '<span title="תנועה קבועה">🔁</span> ' : ''}${esc(t.description)}</td>
      <td class="p-4 text-xs text-slate-500">${esc(personName(t.createdBy))}</td>
      <td class="p-4 font-bold ${isExpense ? 'text-rose-600' : 'text-emerald-600'}">${money(isExpense ? -t.amount : t.amount)}</td>
      <td class="p-4 text-center">
        <button onclick="editTransaction('${esc(t.id)}')" aria-label="ערוך" class="text-indigo-500 p-1"><i class="fa-solid fa-pen"></i></button>
        <button onclick="deleteTransaction('${esc(t.id)}')" aria-label="מחק" class="text-rose-500 p-1"><i class="fa-regular fa-trash-can"></i></button>
      </td>`;
    tbody.appendChild(tr);
  });

  $('tableTotalsBar').innerHTML = filtered.length
    ? `<span>${filtered.length} תנועות</span><span class="text-emerald-700">הכנסות: ${money(inc)}</span><span class="text-rose-600">הוצאות: ${money(-exp)}</span>`
    : '';
}

function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // הגנה מפני הזרקת נוסחאות באקסל
  return `"${s.replace(/"/g, '""')}"`;
}

function exportTableToCSV() {
  const rows = ["\uFEFF" + ["תאריך", "אמצעי תשלום", "סוג", "קטגוריה", "תת-קטגוריה", "הערה", "הוזן ע\"י", "סכום"].map(csvCell).join(",")];
  getTransactionsForCurrentCycle().sort((a, b) => a.date.localeCompare(b.date)).forEach(t => {
    rows.push([t.date, t.paymentMethod || '', t.type === 'expense' ? 'הוצאה' : 'הכנסה', t.mainCategory, t.subCategory, t.description, personName(t.createdBy), t.type === 'expense' ? -t.amount : t.amount].map(csvCell).join(","));
  });
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob([rows.join("\n")], { type: 'text/csv;charset=utf-8;' }));
  link.href = url;
  link.download = `budget_${$('selectedMonth').value}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
