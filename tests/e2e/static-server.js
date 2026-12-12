const http = require('http');
const fs = require('fs');
const path = require('path');
// שרת סטטי קטן לבדיקות: מודולי ES לא נטענים מ-file://, ולכן הדף נפתח דרך http
const root = path.join(__dirname, '..', '..');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.webmanifest': 'application/json', '.png': 'image/png' };
function start() {
  const server = http.createServer((req, res) => {
    const f = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'text/plain' }); fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => server.listen(0, () => r({ base: 'http://127.0.0.1:' + server.address().port, close: () => server.close() })));
}
module.exports = { start };
