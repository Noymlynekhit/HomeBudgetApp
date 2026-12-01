// מצב כהה, PWA וניווט
// חלק מהאפליקציה: נטען כסקריפט רגיל, במשותף עם שאר הקבצים ב-js/app (אותו scope גלובלי), לפי הסדר ב-index.html.
// ---------- Theme (dark mode) ----------
function isDark() { return document.documentElement.classList.contains('dark'); }
function applyTheme(dark, persist) {
  document.documentElement.classList.toggle('dark', dark);
  if (persist) { try { localStorage.setItem('budget_theme', dark ? 'dark' : 'light'); } catch (e) {} }
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = dark ? '#0f172a' : '#CFECF3';
  if ($('themeToggleLabel')) $('themeToggleLabel').textContent = dark ? 'מצב בהיר' : 'מצב כהה';
  if ($('themeToggleIcon')) $('themeToggleIcon').className = `fa-solid ${dark ? 'fa-sun text-amber-400' : 'fa-moon text-indigo-400'} w-4`;
  if (window.Chart && Chart.defaults) {
    Chart.defaults.color = dark ? '#cbd5e1' : '#64748b';
    Chart.defaults.borderColor = dark ? '#334155' : 'rgba(0,0,0,.1)';
    if (persist && activeHouseCode) { loadCurrentMonthData(); if (currentTab === 'reports') { renderPeriodReport(); if (!$('reportViewTrend').classList.contains('hidden')) renderTrendChart(); } }
  }
}
function toggleTheme() { applyTheme(!isDark(), true); }

// ---------- PWA ----------
let deferredInstallPrompt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstallPrompt = e; });
window.addEventListener('appinstalled', () => { deferredInstallPrompt = null; $('installAppBtn')?.classList.add('hidden'); toast('האפליקציה הותקנה'); });
async function installApp() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt(); await deferredInstallPrompt.userChoice; deferredInstallPrompt = null; return;
  }
  // באייפון (ובדפדפנים אחרים) אין חלון התקנה אוטומטי, מסבירים את הדרך הידנית
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  alert(ios
    ? 'באייפון: פתחו את האתר ב-Safari, לחצו על כפתור השיתוף (ריבוע עם חץ למעלה), ואז "הוסף למסך הבית".'
    : 'באנדרואיד: בתפריט הדפדפן (שלוש נקודות) בחרו "התקנת אפליקציה" או "הוסף למסך הבית". אם האפשרות לא מופיעה, פתחו את האתר ב-Chrome.');
}
window.addEventListener('DOMContentLoaded', () => { if (isStandalone()) $('installAppBtn')?.classList.add('hidden'); });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// ---------- Navigation ----------
function toggleSidebar() {
  const drawer = $('sidebarDrawer');
  const isOpen = !drawer.classList.contains('translate-x-full');
  drawer.classList.toggle('translate-x-full', isOpen);
  drawer.setAttribute('aria-hidden', String(isOpen));
  $('sidebarOverlay').classList.toggle('hidden', isOpen);
}
function toggleAiChatModal() {
  const m = $('aiChatModal'), opening = m.classList.contains('hidden');
  m.classList.toggle('hidden');
  if (opening) {
    // זוכרים אם בחרתם מסך מלא בפעם הקודמת
    let full = false; try { full = localStorage.getItem('budget_ai_full') === '1'; } catch (e) {}
    m.classList.toggle('ai-full', full);
    $('aiFullscreenBtn').innerHTML = `<i class="fa-solid ${full ? 'fa-compress' : 'fa-expand'}"></i>`;
  }
}

function updateNavActive() {
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.nav === currentTab));
}

function switchMainTab(tab) {
  if (currentTab === 'add' && tab !== 'add' && editingTxId) resetTransactionForm();
  currentTab = tab;
  if (tab === 'add' && !editingTxId && !dateTouched) { $('transactionDate').value = defaultFormDate(); updateRecurringLabel(); }
  $('tabContentOverview').classList.toggle('hidden', tab !== 'overview');
  $('tabContentAdd').classList.toggle('hidden', tab !== 'add');
  $('tabContentDetails').classList.toggle('hidden', tab !== 'details');
  $('tabContentReports').classList.toggle('hidden', tab !== 'reports');
  updateNavActive();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (tab === 'reports') { reportAnchor = null; if (!$('reportViewPeriod').classList.contains('hidden')) renderPeriodReport(); renderCategoryChart(computeTotals().catTotals); if (!$('reportViewTrend').classList.contains('hidden')) renderTrendChart(); }
}

function switchReportSubTab(subTab) {
  $('reportViewPeriod').classList.toggle('hidden', subTab !== 'period');
  $('reportViewCategory').classList.toggle('hidden', subTab !== 'category');
  $('reportViewTrend').classList.toggle('hidden', subTab !== 'trend');
  $('reportViewTypes').classList.toggle('hidden', subTab !== 'types');
  const on = 'flex-1 py-2.5 rounded-2xl bg-slate-800 text-white transition text-center whitespace-nowrap';
  const off = 'flex-1 py-2.5 rounded-2xl text-slate-600 hover:bg-slate-50 transition text-center whitespace-nowrap';
  $('reportTabPeriodBtn').className = subTab === 'period' ? on : off;
  $('reportTabCategoryBtn').className = subTab === 'category' ? on : off;
  $('reportTabTrendBtn').className = subTab === 'trend' ? on : off;
  $('reportTabTypesBtn').className = subTab === 'types' ? on : off;
  if (subTab === 'period') renderPeriodReport();
  if (subTab === 'trend') renderTrendChart();
  if (subTab === 'category') renderCategoryChart(computeTotals().catTotals);
}
