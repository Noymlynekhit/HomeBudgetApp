'use strict';
const { DECLARATIONS, runTool } = require('./tools');

function systemPrompt(today, cycleKey) {
  return `אתה יועץ פיננסי חכם למשק בית ישראלי. התאריך היום הוא ${today} והמחזור הנוכחי הוא ${cycleKey}.
כללים:
- כל מספר שאתה מציג חייב להגיע מתוצאה של כלי. לעולם אל תנחש, אל תעריך ואל תחשב סכומים בעצמך. מותר רק לציין סכום שהכלי החזיר, או הפרש פשוט בין שני מספרים שהכלי החזיר.
- אם חסר מידע כדי לענות, קרא לכלי המתאים. אם הנתונים לא קיימים, אמור זאת בפשטות.
- ענה בעברית, בקצרה ובנעימות, בסכומים בשקלים (₪). אפשר להשתמש ברשימה קצרה כשיש כמה פריטים.
- אל תציג שמות של כלים או פרטים טכניים.`;
}

// history: [{ role: 'user'|'model', text }]. generate מוזרק כדי שאפשר יהיה לבדוק בלי רשת.
async function runAssistant({ question, history = [], house, transactions, today, generate, maxSteps = 5, log = () => {} }) {
  const cycleDay = Number(house && house.cycleStartDay) || 10;
  const cycleKey = require('./budget-logic').cycleKeyForDate(today, cycleDay);
  const contents = [
    ...history.slice(-6).map(h => ({ role: h.role === 'model' ? 'model' : 'user', parts: [{ text: String(h.text || '').slice(0, 2000) }] })),
    { role: 'user', parts: [{ text: question }] }
  ];
  const extra = { systemInstruction: { parts: [{ text: systemPrompt(today, cycleKey) }] }, tools: DECLARATIONS };
  const used = [];
  for (let step = 0; step < maxSteps; step++) {
    const r = await generate({ contents, extra });
    const calls = (r.parts || []).filter(p => p.functionCall);
    if (!calls.length) return { text: r.text, model: r.model, toolsUsed: used };
    contents.push({ role: 'model', parts: r.parts });
    const responses = calls.map(({ functionCall: fc }) => {
      used.push(fc.name);
      let result;
      try { result = runTool(fc.name, fc.args, { house, transactions, today }); } catch (e) { result = { error: 'שגיאה בחישוב' }; log('tool failed', fc.name, e.message); }
      return { functionResponse: { name: fc.name, response: { result } } };
    });
    contents.push({ role: 'user', parts: responses });
  }
  const e = new Error('TOO_MANY_STEPS'); e.code = 'too-many-steps'; throw e;
}

module.exports = { runAssistant, systemPrompt };
