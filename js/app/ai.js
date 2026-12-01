// יועץ AI, קבלות והשוואת אשראי
// חלק מהאפליקציה: נטען כסקריפט רגיל, במשותף עם שאר הקבצים ב-js/app (אותו scope גלובלי), לפי הסדר ב-index.html.
// ---------- Gemini AI ----------
// קודם פונים לשרת (המפתח שמור שם ולא בדפדפן). אם השרת עוד לא פרוס, נופלים חזרה למפתח האישי שהוזן באזור האישי.
async function callGemini(parts) {
  if (window.fbFunctions) {
    try {
      const res = await window.fbFunctions.askGemini({ houseCode: activeHouseCode, parts });
      if (res.data && res.data.text) return res.data.text;
      throw new Error('לא התקבלה תשובה תקינה ממודל ה-AI.');
    } catch (e) {
      const code = String(e.code || '');
      const serverMissing = code.endsWith('not-found') || code.endsWith('unavailable') || code.endsWith('internal') && /not.?found|failed to fetch/i.test(e.message || '');
      if (!serverMissing) {
        const friendly = { 'functions/deadline-exceeded': 'השרת לא הגיב בזמן. נסו שוב בעוד רגע.', 'functions/unauthenticated': 'צריך להתחבר מחדש כדי להשתמש ביועץ.', 'functions/resource-exhausted': e.message };
        throw new Error(friendly[code] || e.message || 'שגיאה בתקשורת מול ה-AI.');
      }
      // השרת לא זמין: ממשיכים למפתח האישי אם יש
    }
  }
  return callGeminiWithOwnKey(parts);
}

async function callGeminiWithOwnKey(parts) {
  const key = (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  if (!key) throw new Error('NO_KEY');
  // מפתחות חדשים (שמתחילים ב-AQ) וישנים (AIza) נשלחים באותה דרך שעבדה באתר המקורי: key בכתובת.
  // אם מודל כבר לא זמין, מנסים את הבא ברשימה וזוכרים את זה שעבד.
  let preferred = '';
  try { preferred = localStorage.getItem('budget_gemini_model') || ''; } catch (_) {}
  const models = [...new Set([preferred, GEMINI_MODEL, ...GEMINI_FALLBACK_MODELS].filter(Boolean))];
  let lastError = null;
  for (const model of models) {
    let data;
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts }] })
      });
      data = await res.json();
    } catch (e) { throw new Error('בעיית רשת בתקשורת עם שרתי ה-AI.'); }

    if (data.error) {
      lastError = new Error(data.error.message || 'שגיאת שרת');
      const modelGone = data.error.code === 404 || /not found|not supported|deprecated/i.test(data.error.message || '');
      if (modelGone) continue; // מנסים מודל אחר
      throw lastError;
    }
    const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
    if (!text) throw new Error('לא התקבלה תשובה תקינה ממודל ה-AI.');
    try { localStorage.setItem('budget_gemini_model', model); } catch (_) {}
    return text;
  }
  throw lastError || new Error('לא נמצא מודל זמין.');
}

function aiErrorMessage(e) {
  if (e.message === 'NO_KEY') return 'כדי להשתמש ביועץ ה-AI יש להזין מפתח Gemini באזור האישי (תפריט ← אזור אישי).';
  return `שגיאה: ${e.message || 'תקשורת מול שרתי ה-AI נכשלה.'}`;
}

function aiTextToHtml(text) {
  return esc(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
}

function addChatBubble(className, innerHtml, id) {
  const box = $('aiChatMessages');
  const div = document.createElement('div');
  div.className = className;
  if (id) div.id = id;
  div.innerHTML = innerHtml;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
  return div;
}

function compactTransactions() {
  return getTransactionsForCurrentCycle().map(t => ({
    date: t.date, type: t.type, amount: t.amount, category: t.mainCategory, sub: t.subCategory, note: t.description
  }));
}

document.addEventListener('input', e => { if (e.target.closest && e.target.closest('#monthlyPlanningModal')) updatePlanSummary(); });
// מסתירים את הניווט והכפתור הצף בזמן הקלדה, כדי שהדף לא יקפוץ מעל המקלדת
document.addEventListener('focusin', e => { if (e.target.matches && e.target.matches('input, select, textarea')) document.body.classList.add('kb-open'); });
document.addEventListener('focusout', () => { setTimeout(() => { const a = document.activeElement; if (!(a && a.matches && a.matches('input, select, textarea'))) document.body.classList.remove('kb-open'); }, 50); });
function toggleAiFullscreen() {
  const full = $('aiChatModal').classList.toggle('ai-full');
  $('aiFullscreenBtn').innerHTML = `<i class="fa-solid ${full ? 'fa-compress' : 'fa-expand'}"></i>`;
  $('aiFullscreenBtn').setAttribute('aria-label', full ? 'הקטן את היועץ' : 'הגדל את היועץ למסך מלא');
  try { localStorage.setItem('budget_ai_full', full ? '1' : '0'); } catch (e) {}
  $('aiChatMessages').scrollTop = $('aiChatMessages').scrollHeight;
}

// בדיקת חיבור: מציגה בצ'אט מה השרת רואה מול Gemini (מפתח, מודלים זמינים וזמני תגובה)
async function runAiHealth() {
  const bubble = addChatBubble('bg-white p-3 rounded-2xl border shadow-sm text-slate-500', '<b>בדיקת חיבור:</b> בודק מול השרת ו-Gemini (עד חצי דקה)...');
  $('aiHealthBtn').disabled = true;
  try {
    if (!window.fbFunctions || !window.fbFunctions.aiHealth) throw new Error('השרת לא זמין.');
    const res = await window.fbFunctions.aiHealth({ houseCode: activeHouseCode });
    bubble.className = `p-3 rounded-2xl border shadow-sm text-slate-700 ${res.data.ok ? 'bg-emerald-50 border-emerald-100' : 'bg-rose-50 border-rose-100'}`;
    bubble.innerHTML = `<b>בדיקת חיבור:</b><br><span dir="auto" class="whitespace-pre-line">${esc(res.data.report)}</span>`;
  } catch (e) {
    bubble.className = 'bg-rose-50 p-3 rounded-2xl border border-rose-100 text-rose-700';
    const code = String(e.code || '');
    bubble.innerHTML = `<b>בדיקת חיבור:</b> ${esc(code.endsWith('not-found') ? 'הפונקציה עוד לא פרוסה בשרת (צריך firebase deploy).' : e.message || 'שגיאה')}`;
  }
  $('aiHealthBtn').disabled = false;
  $('aiChatMessages').scrollTop = $('aiChatMessages').scrollHeight;
}

let aiHistory = [];
// יועץ עם כלים: השרת מחשב מהנתונים האמיתיים. אם הפונקציה עוד לא פרוסה, נופלים חזרה לשיטה הישנה (שליחת תנועות המחזור).
async function askAssistant(question) {
  if (window.fbFunctions && window.fbFunctions.askAssistant) {
    try {
      const res = await window.fbFunctions.askAssistant({ houseCode: activeHouseCode, question, history: aiHistory });
      if (res.data && res.data.text) return res.data.text;
      throw new Error('לא התקבלה תשובה תקינה ממודל ה-AI.');
    } catch (e) {
      const code = String(e.code || '');
      if (!(code.endsWith('not-found') || code.endsWith('unavailable'))) {
        const friendly = { 'functions/deadline-exceeded': 'השרת לא הגיב בזמן. נסו שוב בעוד רגע.', 'functions/unauthenticated': 'צריך להתחבר מחדש כדי להשתמש ביועץ.', 'functions/permission-denied': 'אין הרשאה להשתמש ביועץ בבית הזה.' };
        throw new Error(friendly[code] || e.message || 'שגיאה בתקשורת מול ה-AI.');
      }
    }
  }
  const prompt = `אתה יועץ פיננסי חכם למשפחה. להלן נתוני התנועות של המחזור הנוכחי בפורמט JSON: ${JSON.stringify(compactTransactions())}.\nענה על השאלה הבאה בעברית, בצורה מקצועית, קצרה ונעימה: ${question}`;
  return callGemini([{ text: prompt }]);
}

async function sendAiMessage() {
  const input = $('aiChatInput');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  addChatBubble('bg-indigo-50 p-3 rounded-2xl border text-slate-800 font-bold', `<b>אתם:</b> ${esc(text)}`);
  const loading = addChatBubble('bg-white p-3 rounded-2xl border shadow-sm text-slate-400', '<b>יועץ AI:</b> מעבד את הנתונים...');
  $('aiSendBtn').disabled = true;
  try {
    const reply = await askAssistant(text);
    aiHistory.push({ role: 'user', text }, { role: 'model', text: reply });
    aiHistory = aiHistory.slice(-8);
    loading.className = 'bg-white p-3 rounded-2xl border shadow-sm text-slate-700';
    loading.innerHTML = `<b>יועץ AI:</b> ${aiTextToHtml(reply)}`;
  } catch (e) {
    loading.className = 'bg-rose-50 p-3 rounded-2xl border border-rose-100 text-rose-700';
    loading.innerHTML = `<b>יועץ AI:</b> ${esc(aiErrorMessage(e))}`;
  }
  $('aiSendBtn').disabled = false;
  $('aiChatMessages').scrollTop = $('aiChatMessages').scrollHeight;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

async function processReceiptFile() {
  const file = $('receiptFileInput').files[0];
  if (!file) { toast("נא לבחור קובץ קבלה להעלאה.", 'error'); return; }
  if (file.size > 5 * 1024 * 1024) { toast("הקובץ גדול מדי (עד 5MB). אפשר לצלם שוב באיכות נמוכה יותר.", 'error'); return; }
  const cats = houseConfig.categories || DEFAULT_CATEGORIES;
  const catList = Object.entries(cats).map(([c, s]) => `${c}: ${s.join(', ')}`).join('\n');
  const bubble = addChatBubble('bg-slate-100 p-3 rounded-2xl border text-slate-800', `<b>סריקת קבלה:</b> קורא את ${esc(file.name)}...`);
  $('receiptBtn').disabled = true;
  try {
    const data = await fileToBase64(file);
    const prompt = `זוהי קבלה. חלץ ממנה הוצאה והחזר JSON בלבד, בלי הסברים ובלי גדרות קוד, במבנה:\n{"amount": מספר סכום כולל, "date": "YYYY-MM-DD", "description": "שם בית העסק", "mainCategory": "...", "subCategory": "..."}\nבחר mainCategory ו-subCategory מתוך הרשימה הבאה בלבד (פורמט "קטגוריה: תתי-קטגוריות"):\n${catList}\nאם תאריך לא ברור השתמש ב-${localDateStr()}.`;
    const reply = await callGemini([{ inline_data: { mime_type: file.type || 'application/pdf', data } }, { text: prompt }]);
    const m = reply.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('לא הצלחתי לזהות נתונים בקבלה.');
    const d = JSON.parse(m[0]);
    bubble.innerHTML = `<b>סריקת קבלה:</b> זוהתה הוצאה של ${esc(money(d.amount))} (${esc(d.description || '')}). הטופס מולא, בדקו ושמרו.`;
    prefillTransaction(d);
    hide('aiChatModal');
  } catch (e) {
    bubble.className = 'bg-rose-50 p-3 rounded-2xl border border-rose-100 text-rose-700';
    bubble.innerHTML = `<b>סריקת קבלה:</b> ${esc(aiErrorMessage(e))}`;
  }
  $('receiptBtn').disabled = false;
}

function prefillTransaction(d) {
  switchMainTab('add');
  setTransactionType('expense');
  const amount = parseFloat(d.amount);
  if (amount > 0) $('amount').value = amount;
  if (/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) $('transactionDate').value = d.date;
  $('description').value = d.description || '';
  const cats = houseConfig.categories || DEFAULT_CATEGORIES;
  if (cats[d.mainCategory]) {
    $('mainCategory').value = d.mainCategory;
    handleMainCategoryChange();
    if (cats[d.mainCategory].includes(d.subCategory)) $('subCategory').value = d.subCategory;
  }
}

function processCreditCardFile() {
  const file = $('creditCardFileInput').files[0];
  if (!file) { toast("נא לבחור קובץ פירוט אשראי תחילה.", 'error'); return; }
  const reader = new FileReader();
  reader.onload = async e => {
    const content = String(e.target.result).slice(0, 150000);
    const bubble = addChatBubble('bg-indigo-50 p-3 rounded-2xl border text-indigo-900 text-xs', `<b>סקירת אשראי:</b> הקובץ ${esc(file.name)} נקרא, שולח לניתוח AI...`);
    $('creditBtn').disabled = true;
    try {
      const prompt = `יש לי רשימת תנועות שהזנתי למערכת: ${JSON.stringify(compactTransactions())}.\nולהלן קובץ פירוט אשראי גולמי: ${content}.\nנתח את הקובץ, מצא חיובים באשראי שלא מופיעים ברשימת התנועות שהזנתי, והצג דוח התאמה קצר וברור בעברית שמציין אילו חיובים כנראה פספסתי או לא עודכנו.`;
      const reply = await callGemini([{ text: prompt }]);
      bubble.className = 'bg-amber-50 p-3 rounded-2xl border border-amber-200 text-amber-900 text-xs';
      bubble.innerHTML = `<b>דוח התאמת אשראי (AI):</b><br>${aiTextToHtml(reply)}`;
    } catch (err) {
      bubble.className = 'bg-rose-50 p-3 rounded-2xl border border-rose-100 text-rose-700 text-xs';
      bubble.innerHTML = `<b>סקירת אשראי:</b> ${esc(aiErrorMessage(err))}`;
    }
    $('creditBtn').disabled = false;
    $('aiChatMessages').scrollTop = $('aiChatMessages').scrollHeight;
  };
  reader.readAsText(file);
}
