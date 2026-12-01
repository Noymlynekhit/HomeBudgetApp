'use strict';
// ברירת מחדל כשאי אפשר לגלות מה זמין. הכינויים latest תמיד מצביעים על המודל העדכני.
const MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];

// מודלים שגוגל סגרה למפתחות חדשים (404 "no longer available"): זוכרים אותם כדי לא לבזבז עליהם זמן
const deadModels = new Set();
const isDeadMessage = m => /no longer available|not found|deprecated|not supported/i.test(m || '');
const defaultSleep = ms => new Promise(r => setTimeout(r, ms));

// קורא ל-Gemini עם גיבוי למודלים אחרים אם המודל לא זמין. fetchFn מוזרק כדי שאפשר יהיה לבדוק.
async function generateWithFallback({ apiKey, parts, contents, extra, fetchFn = fetch, models = MODELS, perCallMs = 15000, totalMs = 55000, retryDelayMs = 1500, sleep = defaultSleep, log = () => {} }) {
  const started = Date.now();
  let lastError = null, bestError = null;
  let candidates = models.filter(m => !deadModels.has(m));
  if (!candidates.length) candidates = models; // הכל סומן כסגור: מנסים שוב מההתחלה
  // עד שני סבבים: עומס ב-Gemini הוא בדרך כלל רגעי, אז אחרי סבב שנכשל בגלל עומס מחכים רגע ומנסים שוב
  for (let round = 1; round <= 2; round++) {
    const retryable = [];
    for (const model of candidates) {
      if (Date.now() - started > totalMs - 5000) break; // לא מתחילים ניסיון חדש כשהזמן הכולל כמעט נגמר
      const t0 = Date.now();
      let data;
      try {
        const res = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          // המפתח נשלח בכותרת ולא בכתובת, כדי שלא יישמר בלוגים
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({ contents: contents || [{ parts }], ...(extra || {}) }),
          signal: AbortSignal.timeout(perCallMs)
        });
        data = await res.json();
      } catch (e) {
        // טיימאאוט או שגיאת רשת באחד המודלים: מנסים את הבא
        const timeout = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
        lastError = new Error(timeout ? 'TIMEOUT' : (e && e.message) || 'network error');
        lastError.code = timeout ? 'timeout' : undefined;
        if (!bestError) bestError = lastError;
        log('round', round, 'model', model, timeout ? 'timeout' : 'network error', Date.now() - t0, 'ms');
        retryable.push(model);
        continue;
      }
      if (data.error) {
        const code = data.error.code, msg = data.error.message || '';
        log('round', round, 'model', model, 'error', code, Date.now() - t0, 'ms');
        lastError = new Error(msg || 'Gemini error');
        lastError.code = code;
        // אם כל המודלים נכשלו, מחזירים את השגיאה המשמעותית (עומס, מכסה) ולא את ה-404
        if (code !== 404 && !bestError) bestError = lastError;
        if (code === 404 && isDeadMessage(msg)) { deadModels.add(model); continue; }
        if ([429, 500, 503].includes(code) || /overloaded|unavailable|high demand/i.test(msg)) { retryable.push(model); continue; }
        if (code === 404) continue;
        throw lastError;
      }
      const outParts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
      const text = outParts.map(p => p.text || '').join('');
      if (!text && !outParts.some(p => p.functionCall)) throw new Error('EMPTY_RESPONSE');
      log('round', round, 'model', model, 'ok', Date.now() - t0, 'ms');
      return { text, model, parts: outParts };
    }
    if (round === 2 || !retryable.length || Date.now() - started > totalMs - 12000) break;
    candidates = retryable;
    log('all busy, retrying in', retryDelayMs, 'ms');
    await sleep(retryDelayMs);
  }
  throw bestError || lastError || new Error('NO_MODEL');
}

// ---------- בחירת מודלים דינמית: שמות המודלים משתנים עם הזמן, אז שואלים את Gemini מה זמין למפתח ----------
const STABLE_FLASH = /^gemini-(\d+(?:\.\d+)?)-flash(-lite)?$/;

async function listModels({ apiKey, fetchFn = fetch }) {
  const res = await fetchFn('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(8000) });
  const data = await res.json();
  if (data.error) { const e = new Error(data.error.message || 'ListModels error'); e.code = data.error.code; throw e; }
  return (data.models || [])
    .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map(m => String(m.name || '').replace(/^models\//, ''));
}

// מודלי flash יציבים בגרסה יורדת (המלא לפני ה-lite), ואחריהם כינויי latest. בלי preview/exp ובלי מודלים שנסגרו. עד max מודלים.
function pickModels(available, preferred = MODELS, max = 6) {
  const alive = available.filter(n => !deadModels.has(n));
  const stable = alive
    .filter(n => STABLE_FLASH.test(n))
    .sort((a, b) => parseFloat(b.match(STABLE_FLASH)[1]) - parseFloat(a.match(STABLE_FLASH)[1]) || (a.includes('lite') ? 1 : -1));
  const aliases = preferred.filter(m => alive.includes(m));
  return [...stable, ...aliases.filter(a => !stable.includes(a))].slice(0, max);
}

let modelCache = { at: 0, models: null };
let lastGood = null; // המודל האחרון שהצליח: מנסים אותו ראשון בפעם הבאה

// בקשות טקסט (שאלות על התקציב) עובדות מצוין ומהר עם lite, ולכן הוא ראשון. בקשות עם קובץ (קבלה, PDF) מתחילות במודל המלא.
function orderModels(models, parts) {
  const hasFile = (parts || []).some(p => p && p.inline_data);
  const rank = m => (m === lastGood ? -1 : 0) + (m.includes('lite') === !hasFile ? 0 : 1);
  return [...models].sort((a, b) => rank(a) - rank(b));
}
const CACHE_MS = 60 * 60 * 1000;

async function generateSmart({ apiKey, parts, contents, extra, totalMs, fetchFn = fetch, now = Date.now(), log = () => {} }) {
  let models = null;
  if (modelCache.models && now - modelCache.at < CACHE_MS) models = modelCache.models;
  else {
    try {
      const available = await listModels({ apiKey, fetchFn });
      const picked = pickModels(available);
      log('available models', available.length, 'picked', picked.join(','));
      if (picked.length) { models = picked; modelCache = { at: now, models }; }
    } catch (e) {
      if ([400, 401, 403].includes(e.code)) throw e; // מפתח לא תקין: אין טעם להמשיך
      log('listModels failed', e.code, e.message);
    }
  }
  try {
    const r = await generateWithFallback({ apiKey, parts, contents, extra, fetchFn, ...(totalMs ? { totalMs } : {}), models: orderModels(models || MODELS, parts), log });
    lastGood = r.model;
    return r;
  } catch (e) {
    if (e.code === 404) modelCache = { at: 0, models: null }; // הרשימה כנראה התיישנה (מודלים שנסגרו כבר מסומנים)
    throw e;
  }
}

function resetModelCache() { modelCache = { at: 0, models: null }; deadModels.clear(); lastGood = null; }

// הודעה ברורה בעברית לפי סוג השגיאה מ-Gemini, כדי שיהיה אפשר להבין מה קרה בלי לקרוא לוגים
function describeGeminiError(e) {
  const code = Number(e && e.code) || 0;
  const msg = String((e && e.message) || '');
  if (code === 402 || /prepayment|credits are depleted|billing/i.test(msg)) return { status: 'billing', text: 'לפרויקט של מפתח ה-Gemini נגמרה היתרה (שגיאה 402). צריך מפתח מפרויקט בשכבה החינמית, או להוסיף יתרה ב-AI Studio.' };
  if (code === 429 || /quota|rate.?limit|exhausted/i.test(msg)) return { status: 'quota', text: 'עברתם את מגבלת השימוש של Gemini (שגיאה 429). נסו שוב בעוד דקה.' };
  if (code === 401 || code === 403 || (code === 400 && /api key/i.test(msg))) return { status: 'key', text: 'מפתח ה-Gemini לא תקין או חסרה לו הרשאה (שגיאה ' + (code || 400) + '). צריך ליצור מפתח חדש ולשמור אותו בשרת.' };
  if (e && e.code === 'timeout') return { status: 'timeout', text: 'Gemini לא ענה בזמן. נסו שוב בעוד רגע.' };
  if (code === 404) return { status: 'model', text: 'מודל ה-AI לא זמין כרגע (שגיאה 404).' };
  if (code === 503 || code === 500) return { status: 'overloaded', text: 'שרתי Gemini עמוסים כרגע (שגיאה ' + code + '). נסו שוב בעוד רגע.' };
  if (msg === 'EMPTY_RESPONSE') return { status: 'empty', text: 'Gemini לא החזיר תשובה (ייתכן שהתוכן נחסם). נסו לנסח אחרת.' };
  if (/fetch failed|ENOTFOUND|ETIMEDOUT|ECONNRESET/i.test(msg)) return { status: 'network', text: 'הייתה בעיית רשת בין השרת ל-Gemini. נסו שוב.' };
  return { status: 'unknown', text: 'שגיאה בתקשורת מול ה-AI' + (code ? ' (קוד ' + code + ')' : '') + '. נסו שוב.' };
}

module.exports = { generateWithFallback, generateSmart, orderModels, listModels, pickModels, resetModelCache, describeGeminiError, MODELS };
