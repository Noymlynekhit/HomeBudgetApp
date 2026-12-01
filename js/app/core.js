// קבועים, מצב האפליקציה, עזרים וטופס כללי
// חלק מהאפליקציה: נטען כסקריפט רגיל, במשותף עם שאר הקבצים ב-js/app (אותו scope גלובלי), לפי הסדר ב-index.html.
const APP_VERSION = "2.2.1";
const GEMINI_MODEL = "gemini-2.5-flash"; // המודל המועדף
const GEMINI_FALLBACK_MODELS = ["gemini-2.5-flash-lite", "gemini-flash-latest", "gemini-2.0-flash"]; // גיבוי אם המועדף לא זמין
const GEMINI_KEY_STORAGE = "budget_gemini_key";
const LRM = "\u200E";

let activeHouseCode = localStorage.getItem('budget_house_code') || '';

const CATEGORY_ICONS = {
  "הוצאות בית": "🏡", "ביטוחים ואחריות": "🛡️", "בריאות": "💊", "תחבורה": "🚗", "תקשורת": "📱",
  "אוכל וקניות": "🛒", "פנאי ושונות": "🎉", "הכנסות מעבודה": "💰", "קצבאות ומענקים": "🎁", "חיסכון": "🌱"
};
const SAVINGS_CATEGORY = "חיסכון";
const SAVINGS_SUBCATEGORY = "הפקדה לקופה";

const DEFAULT_CATEGORIES = {
  "הוצאות בית": ["דיור - שכר דירה / משכנתא", "ארנונה", "ועד בית", "מים", "גז", "חשמל", "תחזוקה לבית", "אחר"],
  "ביטוחים ואחריות": ["רכב - חובה", "רכב - מקיף", "בריאות פרטי", "ביטוח דירה - נכס", "אחר"],
  "בריאות": ["קופ\"ח - תשלום חודשי", "תרופות", "משקפיים / מדרסים", "אחר"],
  "תחבורה": ["דלק", "חניה", "תחבורה ציבורית", "תיקונים", "אחר"],
  "תקשורת": ["טלפון נייד", "אינטרנט", "שירותי טלוויזיה / סטרימינג", "אחר"],
  "אוכל וקניות": ["סופרמרקט", "ירקן / מאפייה / קצב", "מסעדות ובתי קפה", "הזמנת אוכל", "אחר"],
  "פנאי ושונות": ["אטרקציות ובילויים", "מתנות", "בגדים", "בעלי חיים", "אחר"]
};
const DEFAULT_INCOME_CATEGORIES = {
  "הכנסות מעבודה": ["משכורת 1", "משכורת 2", "בונוס / עבודה נוספת"],
  "קצבאות ומענקים": ["קצבת ביטוח לאומי", "מענק חד פעמי", "אחר"]
};
const DEFAULT_PAYMENT_METHODS = ["אשראי", "מזומן / העברה", "הוראת קבע"];
const CHART_COLORS = ['#8fb3bf', '#F9B2D7', '#f59e0b', '#10b981', '#8b5cf6', '#f43f5e', '#06b6d4', '#84cc16', '#ec4899', '#64748b', '#14b8a6', '#eab308'];

let houseConfig = {
  cycleStartDay: 10, email: "", caps: {}, savingsGoals: [], monthlyPlans: {},
  paymentMethods: DEFAULT_PAYMENT_METHODS, categories: DEFAULT_CATEGORIES, incomeCategories: DEFAULT_INCOME_CATEGORIES
};
let transactions = [];
let currentTransactionType = 'expense';
let editingTxId = null;
let categoryChartInstance = null;
let trendChartInstance = null;
let unsubscribeFirestore = null;
let unsubscribeConfig = null;
let currentTab = 'overview';
let configLoaded = false, txLoaded = false, recurringRunning = false;

// ---------- Helpers ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const { pad, shiftMonth, cycleKeyForDate, cycleRange, planRecurringGenerations, recurringTxId, recurringEndCycle, getSubCaps, budgetAlert, monthStatus, effectiveBudgets, periodCycles, shiftPeriod, aggregateTransactions, compareCategories, topChanges, savingsPlan } = window.BudgetLogic;
const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

function money(n) {
  const v = Number(n) || 0;
  const neg = v < 0 && Math.abs(v) >= 0.005;
  return `${LRM}${neg ? '-' : ''}₪${Math.abs(v).toLocaleString('he-IL', { maximumFractionDigits: 2 })}${LRM}`;
}

function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toast(msg, type = 'ok') {
  const el = document.createElement('div');
  const color = type === 'error' ? 'bg-rose-600' : 'bg-slate-800';
  el.className = `toast-in ${color} text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-lg max-w-sm text-center`;
  el.textContent = msg;
  $('toastContainer').appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function show(id) { $(id).classList.remove('hidden'); }
function hide(id) { $(id).classList.add('hidden'); }

async function updateHouse(patch) {
  try {
    await window.updateDoc(window.doc(window.db, "registered_houses", activeHouseCode), patch);
    return true;
  } catch (e) {
    console.error(e);
    toast('השמירה נכשלה. בדקו את החיבור ונסו שוב.', 'error');
    return false;
  }
}

// ---------- Generic form modal (replaces prompt) ----------
let formModalResolver = null;
function askForm({ title, fields, submitLabel = 'אישור' }) {
  $('formModalTitle').textContent = title;
  $('formModalSubmit').textContent = submitLabel;
  $('formModalFields').innerHTML = fields.map(f => `
    <div>
      <label for="fm_${esc(f.id)}" class="block font-semibold text-slate-600 mb-1">${esc(f.label)}${f.optional ? ' <span class="font-normal text-slate-400">(לא חובה)</span>' : ''}</label>
      <input id="fm_${esc(f.id)}" type="${f.type || 'text'}" ${f.type === 'number' ? 'step="0.01" min="0" inputmode="decimal"' : ''} value="${esc(f.value ?? '')}" placeholder="${esc(f.placeholder || '')}" ${f.optional ? '' : 'required'} class="w-full text-sm bg-slate-50 border rounded-xl p-2.5 font-bold focus:outline-none">
    </div>`).join('');
  show('formModal');
  setTimeout(() => { const first = $('formModalFields').querySelector('input'); if (first) first.focus(); }, 50);
  return new Promise(resolve => { formModalResolver = { resolve, fields }; });
}
function resolveFormModal(values) {
  hide('formModal');
  if (formModalResolver) { formModalResolver.resolve(values); formModalResolver = null; }
}
document.addEventListener('DOMContentLoaded', () => {
  $('formModalForm').addEventListener('submit', e => {
    e.preventDefault();
    if (!formModalResolver) return;
    const out = {};
    formModalResolver.fields.forEach(f => { out[f.id] = $('fm_' + f.id).value.trim(); });
    resolveFormModal(out);
  });
});

// ---------- Init ----------
window.addEventListener('DOMContentLoaded', () => {
  applyTheme(isDark(), false);
  $('appVersionLabel').textContent = `גרסה ${APP_VERSION}`;
  $('transactionDate').value = localDateStr();
  $('transactionDate').addEventListener('change', () => { dateTouched = true; updateRecurringLabel(); });
  updateRecurringLabel();

  initAuth();
  populateMainCategorySelect();
  updateNavActive();

  $('aiChatInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendAiMessage(); } });

  // Escape סוגר את החלון הפתוח העליון
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!$('sidebarDrawer').classList.contains('translate-x-full')) { toggleSidebar(); return; }
    const open = [...document.querySelectorAll('.fixed.inset-0:not(.hidden)')].filter(el => el.querySelector('[data-close]'));
    const top = open[open.length - 1];
    if (top) top.querySelector('[data-close]').click();
  });
});
