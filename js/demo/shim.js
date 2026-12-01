// מצב הדגמה: אחסון בזיכרון בלבד. האתר האמיתי והדמו חולקים את אותו דומיין, ולכן אסור שהדמו ייגע ב-localStorage האמיתי
// (למשל יחליף את קוד הבית של המשתמש).
(function () {
  const mem = new Map([['budget_house_code', 'demo-home']]);
  const fake = {
    getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: k => { mem.delete(k); }, clear: () => mem.clear(), key: i => [...mem.keys()][i] || null,
    get length() { return mem.size; }
  };
  try { Object.defineProperty(window, 'localStorage', { value: fake, configurable: true }); } catch (e) { /* דפדפן שלא מאפשר: הדמו לא יפעל כאן */ }
  window.__DEMO__ = true;
})();
