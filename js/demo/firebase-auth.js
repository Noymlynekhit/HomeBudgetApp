// התחברות מדומה: משתמש דמו מאומת, בלי שרת
const user = { email: 'dana@example.com', emailVerified: true, reload: async () => {}, getIdToken: async () => 'demo' };
export const getAuth = () => ({});
// בתחילת מחזור יש מעט תנועות, והדמו נראה דל. לכן בשבועיים הראשונים הוא נפתח על המחזור השלם האחרון.
function openOnFullCycle() {
  const BL = window.BudgetLogic, t = new Date(), pad = BL.pad;
  const today = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
  const cur = BL.cycleKeyForDate(today, 10);
  if ((t - BL.cycleRange(cur, 10).start) / 86400000 < 14) { const el = document.getElementById('selectedMonth'); if (el) el.value = BL.shiftMonth(cur, -1); }
}
export const onAuthStateChanged = (a, cb) => { setTimeout(() => { openOnFullCycle(); cb(user); }, 0); return () => {}; };
export const signInWithEmailAndPassword = async () => {};
export const createUserWithEmailAndPassword = async () => ({ user });
export const sendEmailVerification = async () => {};
export const sendPasswordResetEmail = async () => {};
export class GoogleAuthProvider {}
export const signInWithPopup = async () => {};
export const signOut = async () => { location.reload(); };
