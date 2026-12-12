const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
// בודק את demo.html בדפדפן אמיתי: שרת סטטי קטן (מודולים לא נטענים מ-file://), וספריות CDN מוחלפות בדמה
const root = path.join(__dirname, '..', '..');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.webmanifest': 'application/json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/demo.html'));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'text/plain' }); fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  const page = await (await browser.newContext()).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.route('**/*', route => {
    const u = route.request().url();
    if (u.startsWith(base)) return route.continue();
    if (u.includes('chart')) return route.fulfill({ contentType: 'application/javascript', body: 'window.Chart=function(){return{destroy(){}}};' });
    if (u.includes('tailwind')) return route.fulfill({ contentType: 'application/javascript', body: '' });
    return route.fulfill({ contentType: 'text/css', body: '' });
  });
  const check = (name, cond, extra = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!cond) process.exitCode = 1; };

  await page.goto(base + '/demo.html');
  await page.waitForTimeout(1200);
  const txCount = await page.evaluate(() => [...window.__fake.docs.keys()].filter(k => k.startsWith('house_transactions/')).length);
  check('נטענו תנועות דמו', txCount > 50, String(txCount));
  check('האפליקציה עלתה בלי מסך התחברות', await page.evaluate(() => document.getElementById('loginOverlay') ? document.getElementById('loginOverlay').classList.contains('hidden') : true));
  check('יש תנועות אחרונות בדף הבית', await page.evaluate(() => document.getElementById('recentTransactionsContainer').children.length > 0));
  check('המאזן מחושב', await page.evaluate(() => /\d/.test(document.getElementById('netBalanceDisplay').textContent) && document.getElementById('totalIncomeDisplay').textContent !== '₪0'));
  check('אין כפילויות מתנועות קבועות', await page.evaluate(() => { const ids = [...window.__fake.docs.keys()].filter(k => k.includes('rec_')); return new Set(ids).size === ids.length; }));
  check('אחסון הדפדפן בדמו מבודד', await page.evaluate(() => window.__DEMO__ === true && localStorage.getItem('budget_house_code') === 'demo-home'));
  check('כותרת הדמו ידידותית', await page.evaluate(() => document.getElementById('greetingTitle').textContent.includes('דנה ויובל')));
  const sel = await page.evaluate(() => document.getElementById('selectedMonth').value);
  const age = await page.evaluate(() => { const BL = window.BudgetLogic, t = new Date(); return (t - BL.cycleRange(BL.cycleKeyForDate(`${t.getFullYear()}-${BL.pad(t.getMonth() + 1)}-${BL.pad(t.getDate())}`, 10), 10).start) / 86400000; });
  const cur = await page.evaluate(() => { const BL = window.BudgetLogic, t = new Date(); return BL.cycleKeyForDate(`${t.getFullYear()}-${BL.pad(t.getMonth() + 1)}-${BL.pad(t.getDate())}`, 10); });
  check('הדמו נפתח על מחזור עם נתונים מלאים', age < 14 ? sel !== cur : sel === cur, `selected=${sel} current=${cur} age=${Math.round(age)}d`);
  const ans = await page.evaluate(async () => askAssistant('מה 5 ההוצאות הגדולות במחזור?'));
  check('יועץ הדמו עונה מהנתונים', /1\./.test(ans) && /₪/.test(ans), ans.split('\n')[1]);
  await page.evaluate(() => { document.getElementById('amount').value = '77'; });
  check('אין שגיאות JS', errors.length === 0, errors.join(' | '));
  await browser.close(); server.close();
})();
