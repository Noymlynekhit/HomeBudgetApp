'use strict';
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const { isHouseMember, validateRequest, usageDocId, withinLimit, DAILY_LIMIT, HOUSE_CODE_RE } = require('./lib/guard');
const { generateSmart, describeGeminiError } = require('./lib/gemini');
const { diagnose, formatDiagnosis } = require('./lib/diagnose');

admin.initializeApp();
const db = admin.firestore();
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

const OPTIONS = { region: 'europe-west1', secrets: [GEMINI_API_KEY], maxInstances: 3, timeoutSeconds: 70, memory: '256MiB' };

// מי מורשה: משתמש מחובר עם מייל מאומת שחבר בבית. זורק HttpsError אחרת.
async function authorize(request) {
  const { auth, data } = request;
  if (!auth || !auth.token.email || auth.token.email_verified !== true) throw new HttpsError('unauthenticated', 'יש להתחבר עם מייל מאומת.');
  const houseCode = data && data.houseCode;
  if (typeof houseCode !== 'string' || !HOUSE_CODE_RE.test(houseCode)) throw new HttpsError('invalid-argument', 'קוד בית לא תקין');
  const snap = await db.doc(`registered_houses/${houseCode}`).get();
  if (!snap.exists || !isHouseMember(snap.data(), auth.token.email)) throw new HttpsError('permission-denied', 'אין הרשאה לבית הזה.');
  return auth;
}

// מונה שימוש יומי למשתמש לפי סוג, כדי להגן מפני לולאות או שימוש לרעה
async function countUsage(uid, kind, limit) {
  const ref = db.doc(`ai_usage/${usageDocId(uid)}${kind ? '_' + kind : ''}`);
  await db.runTransaction(async tx => {
    const u = await tx.get(ref);
    const count = u.exists ? (u.data().count || 0) : 0;
    if (!withinLimit(count, limit)) throw new HttpsError('resource-exhausted', `הגעתם למגבלה היומית (${limit} בקשות). אפשר לנסות שוב מחר.`);
    tx.set(ref, { count: count + 1, uid, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  });
}

// פרוקסי מאובטח ל-Gemini: המפתח נשאר בשרת, ורק חברי בית מחוברים עם מייל מאומת יכולים להשתמש בו.
exports.askGemini = onCall(OPTIONS, async (request) => {
  const problem = validateRequest(request.data);
  if (problem) throw new HttpsError('invalid-argument', problem);
  const auth = await authorize(request);
  await countUsage(auth.uid, '', DAILY_LIMIT);
  try {
    const { text, model } = await generateSmart({ apiKey: GEMINI_API_KEY.value(), parts: request.data.parts, log: (...a) => console.log('gemini:', ...a) });
    return { text, model };
  } catch (e) {
    const d = describeGeminiError(e);
    console.error('Gemini failed', d.status, e.code, e.message); // בלי תוכן הבקשה, כדי לא לשמור נתונים פיננסיים בלוגים
    throw new HttpsError('failed-precondition', d.text, { reason: d.status });
  }
});

// בדיקת בריאות ל-AI: מה המפתח, אילו מודלים זמינים ואיך כל אחד עונה. אותן הרשאות, מוגבל ל-20 ביום.
exports.aiHealth = onCall(OPTIONS, async (request) => {
  const auth = await authorize(request);
  await countUsage(auth.uid, 'health', 20);
  const d = await diagnose({ apiKey: GEMINI_API_KEY.value() });
  console.log('aiHealth', JSON.stringify(d));
  return { report: formatDiagnosis(d), ok: d.tests.some(t => t.ok) };
});
