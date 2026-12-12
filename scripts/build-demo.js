'use strict';
// מייצר את demo.html מתוך index.html: אותה אפליקציה בדיוק, אבל מחוברת למודולי Firebase מדומים עם נתונים מומצאים.
// הרצה: node scripts/build-demo.js   (הבדיקות מוודאות ש-demo.html מעודכן)
const fs = require('fs');
const path = require('path');

const IMPORT_RE = /https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-(app|auth|firestore|functions)\.js/g;

// js/firebase-init.js עם מודולי Firebase מדומים במקום האמיתיים. הנתיבים יחסיים לתיקיית js/demo.
function buildDemoInit(initJs) {
  const out = initJs.replace(IMPORT_RE, './firebase-$1.js');
  if (out.includes('gstatic.com/firebasejs')) throw new Error('נשארה טעינה של Firebase אמיתי');
  return out;
}

function buildDemo(html) {
  let out = html.replace('src="js/firebase-init.js"', 'src="js/demo/firebase-init.js"');
  if (out === html) throw new Error('לא נמצא js/firebase-init.js ב-index.html');
  out = out.replace('<link rel="manifest" href="manifest.webmanifest">', '');
  out = out.replace('<head>', '<head>\n  <script src="js/demo/shim.js"></script>');
  out = out.replace(/<title>(.*?)<\/title>/, '<title>$1 (הדגמה)</title>');
  out = out.replace(/(<body[^>]*>)/, '$1\n  <div class="bg-amber-100 text-amber-900 text-xs font-semibold text-center py-1.5 px-3">מצב הדגמה: נתונים מומצאים, שום דבר לא נשמר. <a href="./" class="underline">לאפליקציה האמיתית</a></div>');
  if (out.includes('gstatic.com/firebasejs')) throw new Error('נשארה טעינה של Firebase אמיתי');
  return out;
}

if (require.main === module) {
  const root = path.join(__dirname, '..');
  fs.writeFileSync(path.join(root, 'demo.html'), buildDemo(fs.readFileSync(path.join(root, 'index.html'), 'utf8')));
  fs.writeFileSync(path.join(root, 'js/demo/firebase-init.js'), buildDemoInit(fs.readFileSync(path.join(root, 'js/firebase-init.js'), 'utf8')));
  console.log('demo.html ו-js/demo/firebase-init.js נוצרו');
}
module.exports = { buildDemo, buildDemoInit };
