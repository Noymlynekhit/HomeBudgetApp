// תכנון חודשי
// חלק מהאפליקציה: נטען כסקריפט רגיל, במשותף עם שאר הקבצים ב-js/app (אותו scope גלובלי), לפי הסדר ב-index.html.
// ---------- Monthly planning ----------
function openMonthlyPlanningModal() {
  const monthKey = $('selectedMonth').value;
  const container = $('monthlyPlanningInputsContainer');
  const currentPlans = (houseConfig.monthlyPlans || {})[monthKey] || {};
  const catBudgets = currentPlans.categoryBudgets || {};
  const caps = getSubCaps(houseConfig, monthKey);
  const manualCats = new Set(currentPlans.manualCats || []);
  const prevPlan = (houseConfig.monthlyPlans || {})[shiftMonth(monthKey, -1)];
  $('copyPreviousMonthBanner').classList.toggle('hidden', !prevPlan);

  $('planModalCycle').textContent = `מחזור ${monthKey}`;
  let html = `<div>
    <label for="planIncomeInput" class="block text-xs font-semibold text-slate-600 mb-1">צפי הכנסות למחזור</label>
    <div class="relative"><input type="number" step="0.01" min="0" inputmode="decimal" id="planIncomeInput" value="${esc(currentPlans.expectedIncome || '')}" placeholder="12000" class="w-full bg-slate-50 border rounded-xl py-2.5 pr-3 pl-8 font-semibold text-sm focus:outline-none"><span class="absolute left-3 top-2.5 text-slate-400 font-semibold">₪</span></div>
  </div>
  <div class="pt-1">
    <p class="text-xs font-semibold text-slate-600">תקציב לפי קטגוריה</p>
    <p class="text-[11px] text-slate-400">אפשר להזין סכום לקטגוריה, או לפתוח אותה ולהגדיר תקרה לכל תת-קטגוריה (הסכום יחושב לבד).</p>
  </div>`;

  const cats = catsNow();
  Object.keys(cats).forEach((cat, i) => {
    const subs = cats[cat] || [];
    const subSum = subs.reduce((s, sub) => s + (parseFloat(caps[`${cat} > ${sub}`]) || 0), 0);
    let savedCatVal = '';
    if (catBudgets[cat] !== undefined && catBudgets[cat] !== '') savedCatVal = catBudgets[cat]; // כולל 0
    else if (subSum > 0) savedCatVal = subSum;

    html += `
      <div class="bg-slate-50/60 rounded-2xl border overflow-hidden">
        <div onclick="this.nextElementSibling.classList.toggle('hidden')" class="px-3.5 py-3 flex justify-between items-center cursor-pointer hover:bg-slate-100/80">
          <div class="flex items-center gap-2 font-semibold text-slate-800 text-sm"><span>${CATEGORY_ICONS[cat] || '📁'}</span><span>${esc(cat)}</span></div>
          <div class="flex items-center gap-2" onclick="event.stopPropagation()">
            <input type="number" step="0.01" min="0" inputmode="decimal" data-cat="${esc(cat)}" id="main_input_${i}" ${manualCats.has(cat) ? 'data-manual-override="true"' : ''} oninput="markCategoryAsManual(${i})" class="plan-cat-input w-28 bg-white border rounded-lg p-2 text-center font-semibold text-sm" placeholder="₪" value="${esc(savedCatVal)}" placeholder="סכום ראשי" aria-label="צפי ל${esc(cat)}">
            <i class="fa-solid fa-chevron-down text-slate-400 text-xs mr-1"></i>
          </div>
        </div>
        <div class="hidden bg-white p-3 border-t space-y-2">
          <p class="text-[11px] font-semibold text-slate-400 mb-1">תקרה לכל תת-קטגוריה</p>`;
    subs.forEach(sub => {
      html += `
          <div class="flex items-center justify-between bg-slate-50 p-2 rounded-xl border">
            <span class="text-slate-700 font-medium text-xs">${esc(sub)}</span>
            <input type="number" step="0.01" min="0" inputmode="decimal" data-main="${esc(cat)}" data-sub="${esc(sub)}" oninput="recalculateMainCategory(${i})" class="plan-sub-input w-24 bg-white border rounded-lg p-1.5 text-center font-semibold text-sm" value="${esc(caps[`${cat} > ${sub}`] !== undefined ? caps[`${cat} > ${sub}`] : '')}" placeholder="תקרה" aria-label="תקרה ל${esc(sub)}">
          </div>`;
    });
    html += `</div></div>`;
  });
  container.innerHTML = html;
  updatePlanSummary();
  show('monthlyPlanningModal');
}

function updatePlanSummary() {
  const inc = parseFloat(($('planIncomeInput') || {}).value) || 0;
  let planned = 0;
  document.querySelectorAll('.plan-cat-input').forEach(inp => { planned += parseFloat(inp.value) || 0; });
  const left = inc - planned;
  const cell = (label, val, cls) => `<div class="bg-slate-50 rounded-xl border py-2"><div class="text-[11px] text-slate-400">${label}</div><div class="text-sm font-semibold ${cls}">${money(val)}</div></div>`;
  $('planSummary').innerHTML = cell('צפי הכנסות', inc, 'text-slate-800') + cell('מתוכנן', planned, 'text-slate-800') +
    cell(left < 0 ? 'מעל ההכנסה' : 'לא מתוכנן', Math.abs(left), left < 0 ? 'text-rose-600' : 'text-emerald-600');
}
function recalculateMainCategory(i) {
  const cat = Object.keys(catsNow())[i];
  let sum = 0;
  document.querySelectorAll('.plan-sub-input').forEach(inp => { if (inp.dataset.main === cat) sum += parseFloat(inp.value) || 0; });
  const mainInput = $(`main_input_${i}`);
  if (mainInput && !mainInput.dataset.manualOverride) mainInput.value = sum > 0 ? sum : '';
}
function markCategoryAsManual(i) {
  const el = $(`main_input_${i}`); if (!el) return;
  if (el.value.trim() === '') { delete el.dataset.manualOverride; recalculateMainCategory(i); } // ריק = חוזרים לחישוב אוטומטי
  else el.dataset.manualOverride = "true";
}

function copyDataFromPreviousMonth() {
  const monthKey = $('selectedMonth').value;
  const prevKey = shiftMonth(monthKey, -1);
  const prevPlan = (houseConfig.monthlyPlans || {})[prevKey];
  if (!prevPlan) return;
  const prevCaps = getSubCaps(houseConfig, prevKey);
  const prevManual = new Set(prevPlan.manualCats || []);
  $('planIncomeInput').value = prevPlan.expectedIncome ?? '';
  document.querySelectorAll('.plan-sub-input').forEach(inp => {
    const k = `${inp.dataset.main} > ${inp.dataset.sub}`;
    inp.value = prevCaps[k] !== undefined ? prevCaps[k] : '';
  });
  document.querySelectorAll('.plan-cat-input').forEach(input => {
    const v = prevPlan.categoryBudgets && prevPlan.categoryBudgets[input.dataset.cat];
    input.value = v !== undefined ? v : '';
    if (prevManual.has(input.dataset.cat)) input.dataset.manualOverride = "true"; else delete input.dataset.manualOverride;
    const idx = input.id.replace('main_input_', '');
    if (v === undefined) recalculateMainCategory(Number(idx));
  });
  toast("הצפי והתקרות הועתקו מהחודש הקודם. שמרו כדי לאשר.");
}

function closeMonthlyPlanningModal() { hide('monthlyPlanningModal'); }

async function saveMonthlyPlanning() {
  const monthKey = $('selectedMonth').value;
  const expectedIncome = parseFloat($('planIncomeInput').value) || 0;
  const categoryBudgets = {}, manualCats = [], subCaps = {};
  document.querySelectorAll('.plan-cat-input').forEach(input => {
    const raw = input.value.trim(); if (raw === '') return;
    const val = parseFloat(raw); if (isNaN(val) || val < 0) return;
    categoryBudgets[input.dataset.cat] = val; // 0 הוא ערך תקין ("לא מתכננים להוציא")
    if (input.dataset.manualOverride) manualCats.push(input.dataset.cat);
  });
  document.querySelectorAll('.plan-sub-input').forEach(input => {
    const raw = input.value.trim(); if (raw === '') return;
    const val = parseFloat(raw); if (isNaN(val) || val < 0) return;
    subCaps[`${input.dataset.main} > ${input.dataset.sub}`] = val;
  });
  const updatedPlans = { ...(houseConfig.monthlyPlans || {}), [monthKey]: { expectedIncome, categoryBudgets, subCaps, manualCats } };
  if (!(await updateHouse({ monthlyPlans: updatedPlans }))) return;
  closeMonthlyPlanningModal();
  toast("הצפי והתקרות נשמרו למחזור הזה");
}

function checkAndPromptMonthlyPlan() {
  const monthKey = $('selectedMonth').value;
  if (!monthKey || (houseConfig.monthlyPlans || {})[monthKey]) return;
  const flag = `plan_prompted_${activeHouseCode}_${monthKey}`;
  if (localStorage.getItem(flag)) return; // מציגים אוטומטית פעם אחת בלבד לכל מחזור
  localStorage.setItem(flag, '1');
  openMonthlyPlanningModal();
}
