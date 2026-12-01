'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { isHouseMember, validateRequest, usageDocId, withinLimit } = require('../lib/guard');
const { generateWithFallback, generateSmart, orderModels, pickModels, resetModelCache, describeGeminiError } = require('../lib/gemini');

test('isHouseMember: רשימת חברים, אותיות גדולות וקטנות, ובית ישן', () => {
  assert.equal(isHouseMember({ memberEmails: ['a@x.com', 'B@x.com'] }, 'b@X.com'), true);
  assert.equal(isHouseMember({ memberEmails: ['a@x.com'] }, 'c@x.com'), false);
  assert.equal(isHouseMember({ email: 'Old@x.com' }, 'old@x.com'), true); // בית ישן בלי memberEmails
  assert.equal(isHouseMember(null, 'a@x.com'), false);
  assert.equal(isHouseMember({ memberEmails: ['a@x.com'] }, ''), false);
});

test('validateRequest: קלט תקין ולא תקין', () => {
  assert.equal(validateRequest({ houseCode: 'home1', parts: [{ text: 'שלום' }] }), null);
  assert.equal(validateRequest({ houseCode: 'home1', parts: [{ inline_data: { mime_type: 'application/pdf', data: 'AAA' } }, { text: 'x' }] }), null);
  assert.ok(validateRequest(null));
  assert.ok(validateRequest({ houseCode: 'a/b', parts: [{ text: 'x' }] }));      // תו אסור בנתיב
  assert.ok(validateRequest({ houseCode: '', parts: [{ text: 'x' }] }));
  assert.ok(validateRequest({ houseCode: 'h', parts: [] }));
  assert.ok(validateRequest({ houseCode: 'h', parts: [{ foo: 1 }] }));
  assert.ok(validateRequest({ houseCode: 'h', parts: [{ text: 'x'.repeat(8 * 1024 * 1024) }] })); // גדול מדי
});

test('usageDocId ו-withinLimit', () => {
  assert.equal(usageDocId('u1', new Date('2026-11-22T10:00:00Z')), 'u1_20261122');
  assert.equal(withinLimit(59), true);
  assert.equal(withinLimit(60), false);
});

test('generateWithFallback: עובר למודל הבא כשהראשון לא נמצא, ושולח את המפתח בכותרת', async () => {
  const calls = [];
  const fetchFn = async (url, opts) => {
    calls.push({ url, key: opts.headers['x-goog-api-key'] });
    if (calls.length === 1) return { json: async () => ({ error: { code: 404, message: 'model not found' } }) };
    return { json: async () => ({ candidates: [{ content: { parts: [{ text: 'שלום' }, { text: '!' }] } }] }) };
  };
  const r = await generateWithFallback({ apiKey: 'SECRET', parts: [{ text: 'x' }], fetchFn, models: ['m1', 'm2'] });
  assert.equal(r.text, 'שלום!'); assert.equal(r.model, 'm2');
  assert.ok(calls.every(c => c.key === 'SECRET' && !c.url.includes('SECRET')));
});

test('generateWithFallback: שגיאת מפתח או בקשה לא מנסה מודל נוסף', async () => {
  let n = 0;
  const fetchFn = async () => { n++; return { json: async () => ({ error: { code: 400, message: 'API key not valid' } }) }; };
  await assert.rejects(generateWithFallback({ apiKey: 'k', parts: [], fetchFn, models: ['a', 'b'] }), /API key/);
  assert.equal(n, 1);
});

test('generateWithFallback: תשובה ריקה נכשלת', async () => {
  const fetchFn = async () => ({ json: async () => ({ candidates: [] }) });
  await assert.rejects(generateWithFallback({ apiKey: 'k', parts: [], fetchFn, models: ['a'] }), /EMPTY_RESPONSE/);
});

test('describeGeminiError: הודעה ברורה לפי סוג השגיאה', () => {
  assert.equal(describeGeminiError({ code: 402, message: 'Your prepayment credits are depleted' }).status, 'billing');
  assert.equal(describeGeminiError({ code: 429, message: 'quota' }).status, 'quota');
  assert.equal(describeGeminiError({ code: 400, message: 'API key not valid' }).status, 'key');
  assert.equal(describeGeminiError({ code: 403, message: 'denied' }).status, 'key');
  assert.equal(describeGeminiError({ code: 404, message: 'x' }).status, 'model');
  assert.equal(describeGeminiError({ code: 503, message: 'x' }).status, 'overloaded');
  assert.equal(describeGeminiError(new Error('EMPTY_RESPONSE')).status, 'empty');
  assert.equal(describeGeminiError(new TypeError('fetch failed')).status, 'network');
  assert.match(describeGeminiError({ code: 418, message: 'x' }).text, /418/);
  assert.equal(describeGeminiError(null).status, 'unknown');
});

test('generateWithFallback: מודל עמוס (503) עובר למודל הבא', async () => {
  const seen = [];
  const fetchFn = async (url) => {
    seen.push(url);
    if (seen.length === 1) return { json: async () => ({ error: { code: 503, message: 'The model is overloaded' } }) };
    return { json: async () => ({ candidates: [{ content: { parts: [{ text: 'בסדר' }] } }] }) };
  };
  const r = await generateWithFallback({ apiKey: 'k', parts: [], fetchFn, models: ['a', 'b'] });
  assert.equal(r.text, 'בסדר'); assert.equal(r.model, 'b');
});

test('generateWithFallback: אם כל המודלים עמוסים מחזירים את השגיאה האחרונה', async () => {
  const fetchFn = async () => ({ json: async () => ({ error: { code: 503, message: 'overloaded' } }) });
  await assert.rejects(generateWithFallback({ apiKey: 'k', parts: [], fetchFn, models: ['a', 'b'] }), e => e.code === 503);
});

test('pickModels: flash יציבים בגרסה יורדת, המלא לפני ה-lite, בלי preview/pro/embedding', () => {
  resetModelCache();
  const avail = ['gemini-3-flash', 'gemini-3-flash-preview', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest', 'embedding-001'];
  const picked = pickModels(avail);
  assert.deepEqual(picked.slice(0, 3), ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3-flash']);
  assert.ok(picked.includes('gemini-flash-latest'));
  assert.ok(!picked.some(m => /preview|pro|embedding/.test(m)));
  assert.ok(picked.length <= 6);
  assert.deepEqual(pickModels(['gemini-1.5-pro']), []); // אין flash: הקורא נופל לברירת מחדל
});

test('מודל שנסגר למפתחות חדשים (404) נזכר ולא מנוסה שוב', async () => {
  resetModelCache();
  const called = [];
  const fetchFn = async (url) => {
    const m = url.match(/models\/([^:]+):/)[1]; called.push(m);
    if (m === 'old-flash') return { json: async () => ({ error: { code: 404, message: 'This model is no longer available to new users' } }) };
    return { json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) };
  };
  await generateWithFallback({ apiKey: 'k', parts: [], fetchFn, models: ['old-flash', 'new-flash'] });
  await generateWithFallback({ apiKey: 'k', parts: [], fetchFn, models: ['old-flash', 'new-flash'] });
  assert.deepEqual(called, ['old-flash', 'new-flash', 'new-flash']);
  assert.deepEqual(pickModels(['old-flash', 'gemini-3-flash']), ['gemini-3-flash']); // לא נבחר שוב
});

test('עומס רגעי: אחרי סבב שנכשל מחכים ומנסים שוב, ומצליחים', async () => {
  resetModelCache();
  let n = 0, slept = 0;
  const fetchFn = async () => (++n <= 2)
    ? { json: async () => ({ error: { code: 503, message: 'This model is currently experiencing high demand' } }) }
    : { json: async () => ({ candidates: [{ content: { parts: [{ text: 'סוף סוף' }] } }] }) };
  const r = await generateWithFallback({ apiKey: 'k', parts: [], fetchFn, models: ['a', 'b'], sleep: async () => { slept++; } });
  assert.equal(r.text, 'סוף סוף'); assert.equal(slept, 1); assert.equal(n, 3);
});

test('עומס מתמשך: אחרי שני סבבים מחזירים שגיאת עומס', async () => {
  resetModelCache();
  let n = 0;
  const fetchFn = async () => { n++; return { json: async () => ({ error: { code: 503, message: 'high demand' } }) }; };
  await assert.rejects(generateWithFallback({ apiKey: 'k', parts: [], fetchFn, models: ['a', 'b'], sleep: async () => {} }), e => e.code === 503);
  assert.equal(n, 4);
});

test('generateSmart: שואל מה זמין, מנסה רק מודלים קיימים, ומשתמש במטמון', async () => {
  resetModelCache();
  const urls = [];
  const fetchFn = async (url) => {
    urls.push(url);
    if (url.includes('/models?')) return { json: async () => ({ models: [
      { name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/text-embedding', supportedGenerationMethods: ['embedContent'] }] }) };
    return { json: async () => ({ candidates: [{ content: { parts: [{ text: 'עובד' }] } }] }) };
  };
  const r = await generateSmart({ apiKey: 'k', parts: [{ text: 'x' }], fetchFn, now: 1000 });
  assert.equal(r.text, 'עובד'); assert.equal(r.model, 'gemini-3-flash');
  await generateSmart({ apiKey: 'k', parts: [{ text: 'x' }], fetchFn, now: 2000 });
  assert.equal(urls.filter(u => u.includes('/models?')).length, 1); // הרשימה נשמרה במטמון
});

test('generateSmart: מפתח לא תקין ב-ListModels נעצר מיד', async () => {
  resetModelCache();
  const fetchFn = async () => ({ json: async () => ({ error: { code: 400, message: 'API key not valid' } }) });
  await assert.rejects(generateSmart({ apiKey: 'bad', parts: [], fetchFn }), e => e.code === 400);
});

test('generateSmart: אם ListModels נכשל נופלים לרשימת ברירת המחדל', async () => {
  resetModelCache();
  const fetchFn = async (url) => url.includes('/models?') ? { json: async () => ({ error: { code: 500, message: 'oops' } }) }
    : { json: async () => ({ candidates: [{ content: { parts: [{ text: 'בכל זאת' }] } }] }) };
  assert.equal((await generateSmart({ apiKey: 'k', parts: [], fetchFn })).text, 'בכל זאת');
});

test('generateWithFallback: כשכולם נכשלים מחזירים שגיאת עומס ולא את ה-404 האחרון', async () => {
  let n = 0;
  const fetchFn = async () => ({ json: async () => ({ error: n++ === 0 ? { code: 503, message: 'overloaded' } : { code: 404, message: 'not found' } }) });
  await assert.rejects(generateWithFallback({ apiKey: 'k', parts: [], fetchFn, models: ['a', 'b', 'c'] }), e => e.code === 503);
});

test('generateWithFallback: טיימאאוט במודל אחד עובר למודל הבא', async () => {
  let n = 0;
  const fetchFn = async () => { if (n++ === 0) { const e = new Error('timed out'); e.name = 'TimeoutError'; throw e; } return { json: async () => ({ candidates: [{ content: { parts: [{ text: 'ענה' }] } }] }) }; };
  const r = await generateWithFallback({ apiKey: 'k', parts: [], fetchFn, models: ['slow', 'fast'] });
  assert.equal(r.text, 'ענה'); assert.equal(r.model, 'fast');
});

test('generateWithFallback: אם כולם נתקעים מחזירים TIMEOUT עם הודעה ברורה', async () => {
  const fetchFn = async () => { const e = new Error('t'); e.name = 'TimeoutError'; throw e; };
  await assert.rejects(generateWithFallback({ apiKey: 'k', parts: [], fetchFn, models: ['a', 'b'] }), e => e.code === 'timeout' && describeGeminiError(e).status === 'timeout');
});

const { diagnose, formatDiagnosis } = require('../lib/diagnose');

test('diagnose: מדווח על מפתח, מודלים וכל מודל בנפרד, בלי לחשוף את המפתח', async () => {
  const fetchFn = async (url) => {
    if (url.includes('/models?')) return { json: async () => ({ models: [
      { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'] }] }) };
    if (url.includes('gemini-2.5-flash:')) return { json: async () => ({ error: { code: 503, message: 'overloaded' } }) };
    return { json: async () => ({ candidates: [{ content: { parts: [{ text: 'שלום' }] } }] }) };
  };
  const d = await diagnose({ apiKey: 'AQ.secretvalue123', fetchFn });
  assert.equal(d.key.format, 'AQ. (פורמט חדש)'); assert.equal(d.key.length, 17);
  assert.equal(d.list.count, 2);
  assert.equal(d.tests.length, 2);
  assert.equal(d.tests.find(x => x.model === 'gemini-2.5-flash').ok, false);
  assert.equal(d.tests.find(x => x.model === 'gemini-3-flash').ok, true);
  const text = formatDiagnosis(d);
  assert.ok(text.includes('❌ gemini-2.5-flash') && text.includes('✅ gemini-3-flash'));
  assert.ok(!JSON.stringify(d).includes('secretvalue') && !text.includes('secretvalue'));
});

test('diagnose: בלי מפתח ובלי חיבור', async () => {
  assert.equal((await diagnose({ apiKey: '' })).key.format, 'missing');
  const d = await diagnose({ apiKey: 'AIzaX', fetchFn: async () => { throw new Error('offline'); } });
  assert.equal(d.list.ok, false); assert.ok(d.tests.every(x => !x.ok));
});

test('orderModels: טקסט מתחיל ב-lite, קובץ מתחיל במלא, והמודל שהצליח אחרון קודם', async () => {
  resetModelCache();
  const m = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
  assert.deepEqual(orderModels(m, [{ text: 'שאלה' }]).slice(0, 2), ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
  assert.equal(orderModels(m, [{ inline_data: { mime_type: 'image/png', data: 'x' } }, { text: 'קבלה' }])[0], 'gemini-3.8-flash');
  // אחרי שמודל הצליח, הוא מקבל עדיפות
  const fetchFn = async (url) => url.includes('/models?')
    ? { json: async () => ({ models: m.map(n => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) }) }
    : { json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) };
  const first = await generateSmart({ apiKey: 'k', parts: [{ text: 'x' }], fetchFn });
  assert.equal(first.model, 'gemini-3.5-flash-lite');
  assert.equal(orderModels(m, [{ text: 'x' }])[0], 'gemini-3.5-flash-lite');
});
