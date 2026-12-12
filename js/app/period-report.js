// דוח תקופתי
// חלק מהאפליקציה: נטען כסקריפט רגיל, במשותף עם שאר הקבצים ב-js/app (אותו scope גלובלי), לפי הסדר ב-index.html.
// ---------- Period report ----------
let reportPeriod = 'month', reportAnchor = null, periodChartInstance = null;
const PERIOD_KINDS = [['month', 'חודש'], ['quarter', 'רבעון'], ['half', 'מחצית'], ['year', 'שנה']];
const HE_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

function periodTitle(cycles, kind) {
  const [y, m] = cycles[0].split('-').map(Number);
  if (kind === 'month') return `${HE_MONTHS[m - 1]} ${y}`;
  if (kind === 'quarter') return `רבעון ${Math.floor((m - 1) / 3) + 1} · ${y}`;
  if (kind === 'half') return `מחצית ${m === 1 ? 'א׳' : 'ב׳'} · ${y}`;
  return `שנת ${y}`;
}
function stepReportPeriod(d) {
  reportAnchor = shiftPeriod(reportAnchor || $('selectedMonth').value, reportPeriod, d);
  renderPeriodReport();
}
function setReportPeriod(kind) { reportPeriod = kind; renderPeriodReport(); }

// שינוי באחוזים מול התקופה הקודמת. כלפי מעלה בהוצאות נצבע באדום, בהכנסות ובחיסכון בירוק, והחץ והטקסט נושאים את המשמעות גם בלי צבע.
function deltaHtml(cur, prev, upIsGood) {
  if (!(prev > 0)) return `<span class="text-[11px] text-slate-400">אין נתוני השוואה</span>`;
  const diff = cur - prev, pct = Math.round(Math.abs(diff) / prev * 100);
  if (pct === 0) return `<span class="text-[11px] text-slate-500">ללא שינוי לעומת התקופה הקודמת</span>`;
  const good = (diff > 0) === upIsGood;
  return `<span class="text-[11px] font-bold ${good ? 'text-emerald-600' : 'text-rose-600'}">${diff > 0 ? '▲' : '▼'} ${pct}% ${diff > 0 ? 'יותר' : 'פחות'} מהתקופה הקודמת</span>`;
}

function renderPeriodReport() {
  if (!$('reportViewPeriod')) return;
  const day = houseConfig.cycleStartDay || 10;
  const anchor = reportAnchor || $('selectedMonth').value;
  if (!anchor) return;
  const cycles = periodCycles(anchor, reportPeriod);
  const prevCycles = periodCycles(shiftPeriod(anchor, reportPeriod, -1), reportPeriod);

  $('periodKindBar').innerHTML = PERIOD_KINDS.map(([k, label]) =>
    `<button role="tab" aria-selected="${k === reportPeriod}" onclick="setReportPeriod('${k}')" class="flex-1 py-2 rounded-xl border transition ${k === reportPeriod ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 hover:bg-slate-50'}">${label}</button>`).join('');
  $('periodTitle').textContent = periodTitle(cycles, reportPeriod);
  const first = cycleRange(cycles[0], day).start, last = cycleRange(cycles[cycles.length - 1], day).end;
  const f = d => `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)}`;
  $('periodSub').textContent = `${f(first)} – ${f(last)}`;

  const cur = aggregateTransactions(transactions, cycles, day);
  const prev = aggregateTransactions(transactions, prevCycles, day);
  // הפקדות לחיסכון נספרות בנפרד: זה כסף שנשאר שלכם ולא "הוצאה" במובן של צריכה
  const saved = cur.byCategory[SAVINGS_CATEGORY] || 0, prevSaved = prev.byCategory[SAVINGS_CATEGORY] || 0;
  const spend = cur.expense - saved, prevSpend = prev.expense - prevSaved;
  const kept = cur.income - spend, prevKept = prev.income - prevSpend;
  const rate = cur.income > 0 ? Math.round(kept / cur.income * 100) : null;

  if (cur.count === 0) {
    $('periodKpis').innerHTML = `<div class="sm:col-span-3 bg-white rounded-3xl p-6 border border-dashed text-center text-slate-400 text-sm">אין תנועות בתקופה הזו.</div>`;
    ['periodChangesCard', 'periodCyclesCard'].forEach(id => $(id).classList.add('hidden'));
    $('periodCategories').innerHTML = '';
    return;
  }

  const kpi = (label, value, cls, extra, delta) => `
    <div class="bg-white rounded-3xl p-4 shadow-sm border space-y-1">
      <div class="text-[11px] font-bold text-slate-400">${label}</div>
      <div class="text-2xl font-bold ${cls}">${value}</div>
      ${extra ? `<div class="text-[11px] text-slate-500">${extra}</div>` : ''}
      <div>${delta}</div>
    </div>`;
  // תקופה שעוד לא הסתיימה מושווית לתקופה קודמת שלמה, ולכן ההשוואה נראית טובה ממה שהיא באמת
  const todayStr = localDateStr();
  const partialNote = todayStr < localDateStr(last) && todayStr >= localDateStr(first)
    ? (() => { const done = Math.round((new Date(todayStr) - first) / 86400000) + 1, total = Math.round((last - first) / 86400000) + 1;
        return `<div class="sm:col-span-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-2xl px-4 py-2 text-xs font-semibold">התקופה עוד לא הסתיימה (עברו ${done} מתוך ${total} ימים), ולכן ההשוואה לתקופה הקודמת חלקית.</div>`; })()
    : '';
  $('periodKpis').innerHTML = partialNote +
    kpi('הכנסות', money(cur.income), 'text-slate-800', '', deltaHtml(cur.income, prev.income, true)) +
    kpi('הוצאות', money(spend), 'text-slate-800', saved > 0 ? `ועוד ${money(saved)} שהופקדו לחיסכון` : '', deltaHtml(spend, prevSpend, false)) +
    kpi('נשאר בצד', money(kept), kept < 0 ? 'text-rose-600' : 'text-emerald-600', rate === null ? '' : `${rate}% מההכנסות`, deltaHtml(kept, prevKept, true));

  // לאן הכסף נעלם: ההפקדות לחיסכון לא נחשבות
  const curCats = { ...cur.byCategory }, prevCats = { ...prev.byCategory };
  delete curCats[SAVINGS_CATEGORY]; delete prevCats[SAVINGS_CATEGORY];
  const rows = compareCategories(curCats, prevCats);
  const { up, down } = topChanges(rows);
  const hasPrev = prev.count > 0;
  const changeList = (title, list, cls, arrow) => `
    <div class="rounded-2xl border p-3 space-y-2">
      <div class="text-xs font-bold ${cls}">${arrow} ${title}</div>
      ${list.length ? list.map(r => `<div class="flex justify-between items-center gap-2"><span class="font-semibold text-slate-700 truncate">${CATEGORY_ICONS[r.cat] || '📁'} ${esc(r.cat)}</span><span class="font-bold ${cls} shrink-0">${r.diff > 0 ? '+' : '−'}${money(Math.abs(r.diff))}${r.isNew ? ' <span class="text-[10px] font-bold">(חדש)</span>' : ''}</span></div>`).join('') : `<div class="text-xs text-slate-400">אין שינוי משמעותי</div>`}
    </div>`;
  $('periodChangesCard').classList.toggle('hidden', !hasPrev);
  if (hasPrev) $('periodChanges').innerHTML = changeList('עלו הכי הרבה', up, 'text-rose-600', '▲') + changeList('ירדו הכי הרבה', down, 'text-emerald-600', '▼');

  // גרף לפי חודש, רק בתקופה של יותר מחודש אחד
  const multi = cycles.length > 1;
  $('periodCyclesCard').classList.toggle('hidden', !multi);
  if (periodChartInstance) { periodChartInstance.destroy(); periodChartInstance = null; }
  if (multi) {
    periodChartInstance = new Chart($('periodChart').getContext('2d'), {
      type: 'bar',
      data: {
        labels: cycles.map(k => HE_MONTHS[Number(k.split('-')[1]) - 1]),
        datasets: [
          { label: 'הכנסות', data: cycles.map(k => cur.byCycle[k].income), backgroundColor: '#10b981', borderRadius: 6 },
          { label: 'הוצאות', data: cycles.map(k => cur.byCycle[k].expense), backgroundColor: '#f43f5e', borderRadius: 6 }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { rtl: true, labels: { font: { family: 'Rubik' } } }, tooltip: { rtl: true, callbacks: { label: c => ` ${c.dataset.label}: ${money(c.parsed.y)}` } } },
        scales: { y: { beginAtZero: true, ticks: { callback: v => money(v) } } }
      }
    });
  }

  const total = rows.reduce((a, r) => a + r.cur, 0);
  $('periodCategories').innerHTML = rows.filter(r => r.cur > 0).map(r => {
    const share = total > 0 ? Math.round(r.cur / total * 100) : 0;
    const ch = r.isNew ? '<span class="text-slate-500">חדש</span>' : r.pct === null || !hasPrev ? '' : r.pct === 0 ? '<span class="text-slate-400">ללא שינוי</span>' : `<span class="font-bold ${r.diff > 0 ? 'text-rose-600' : 'text-emerald-600'}">${r.diff > 0 ? '▲' : '▼'} ${Math.abs(r.pct)}%</span>`;
    return `<div class="space-y-1">
      <div class="flex justify-between items-center gap-2"><span class="font-semibold text-slate-700 truncate">${CATEGORY_ICONS[r.cat] || '📁'} ${esc(r.cat)}</span><span class="shrink-0"><span class="font-bold text-slate-800">${money(r.cur)}</span> <span class="text-[11px] text-slate-400">· ${share}%</span></span></div>
      <div class="h-2 bg-slate-100 rounded-full overflow-hidden" role="img" aria-label="${esc(r.cat)} ${share}% מההוצאות"><div class="h-full bg-[#8fb3bf]" style="width:${share}%"></div></div>
      <div class="text-[11px] h-4">${ch}</div>
    </div>`;
  }).join('') || `<div class="text-center text-slate-400 text-xs">אין הוצאות בתקופה הזו.</div>`;
}

function changeMonth(delta) {
  const input = $('selectedMonth');
  if (!input.value) return;
  input.value = shiftMonth(input.value, delta);
  loadCurrentMonthData();
}

function openTutorialModal() { show('tutorialModal'); }
function closeTutorialModal() { hide('tutorialModal'); }
function openPaymentMethodsModal() { renderPaymentMethodsManager(); show('paymentMethodsModal'); }
function closePaymentMethodsModal() { hide('paymentMethodsModal'); }
function openCategoriesModal() { renderCategoriesManager(); show('categoriesModal'); }
function closeCategoriesModal() { hide('categoriesModal'); populateMainCategorySelect(); }
function closeBudgetAlert() { hide('budgetAlertModal'); }
