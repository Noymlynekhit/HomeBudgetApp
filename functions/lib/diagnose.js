'use strict';
const { listModels, pickModels, MODELS } = require('./gemini');

// בדיקת בריאות מלאה: מה המפתח, אילו מודלים זמינים לו, ואיך כל מודל עונה לבקשה קטנה. לא מחזיר את המפתח עצמו.
async function diagnose({ apiKey, fetchFn = fetch }) {
  const out = {
    key: { length: (apiKey || '').length, format: !apiKey ? 'missing' : apiKey.startsWith('AIza') ? 'AIza (רגיל)' : apiKey.startsWith('AQ.') ? 'AQ. (פורמט חדש)' : 'אחר' },
    list: { ok: false, count: 0, picked: [], ms: 0 },
    tests: []
  };
  if (!apiKey) return out;
  const t0 = Date.now();
  let available = [];
  try {
    available = await listModels({ apiKey, fetchFn });
    out.list = { ok: true, count: available.length, picked: pickModels(available), ms: Date.now() - t0 };
  } catch (e) {
    out.list = { ok: false, count: 0, picked: [], ms: Date.now() - t0, error: `${e.code || e.name || ''} ${String(e.message || '').slice(0, 200)}`.trim() };
  }
  const models = out.list.picked.length ? out.list.picked : MODELS;
  out.tests = await Promise.all(models.map(async model => {
    const s = Date.now();
    try {
      const res = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({ contents: [{ parts: [{ text: 'ענה במילה אחת: שלום' }] }] }),
        signal: AbortSignal.timeout(20000)
      });
      const data = await res.json();
      if (data.error) return { model, ok: false, code: data.error.code, message: String(data.error.message || '').slice(0, 200), ms: Date.now() - s };
      return { model, ok: true, ms: Date.now() - s };
    } catch (e) {
      return { model, ok: false, code: e.name === 'TimeoutError' ? 'timeout' : 'network', message: String(e.message || '').slice(0, 120), ms: Date.now() - s };
    }
  }));
  return out;
}

// טקסט קריא בעברית מתוצאת הבדיקה
function formatDiagnosis(d) {
  const lines = [`מפתח: ${d.key.format}, אורך ${d.key.length}`];
  lines.push(d.list.ok ? `רשימת מודלים: ${d.list.count} זמינים (${d.list.ms}ms). נבחרו: ${d.list.picked.join(', ') || 'אין'}` : `רשימת מודלים נכשלה: ${d.list.error || 'לא ידוע'}`);
  d.tests.forEach(t => lines.push(t.ok ? `✅ ${t.model}: עובד (${t.ms}ms)` : `❌ ${t.model}: ${t.code} ${t.message} (${t.ms}ms)`));
  if (!d.tests.length) lines.push('לא נבדק אף מודל (אין מפתח).');
  return lines.join('\n');
}

module.exports = { diagnose, formatDiagnosis };
