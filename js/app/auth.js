// התחברות ובתים
// חלק מהאפליקציה: נטען כסקריפט רגיל, במשותף עם שאר הקבצים ב-js/app (אותו scope גלובלי), לפי הסדר ב-index.html.
// ---------- Auth ----------
let currentUser = null;
let authMode = 'login';

function initAuth() {
  if (!window.fbAuth) { setTimeout(initAuth, 200); return; }
  window.fbAuth.onAuthStateChanged(window.fbAuth.auth, user => { currentUser = user; routeAuth(); });
}

function showAuthStep(step) {
  ['Loading', 'Signin', 'Verify', 'House'].forEach(n => $(`authStep${n}`).classList.toggle('hidden', n !== step));
  show('loginOverlay');
}

function stopSync() {
  configLoaded = false; txLoaded = false;
  if (unsubscribeFirestore) { unsubscribeFirestore(); unsubscribeFirestore = null; }
  if (unsubscribeConfig) { unsubscribeConfig(); unsubscribeConfig = null; }
}

function forgetHouse() { activeHouseCode = ''; localStorage.removeItem('budget_house_code'); }

async function routeAuth() {
  if (!currentUser) { stopSync(); showAuthStep('Signin'); return; }
  if (!currentUser.emailVerified) { $('verifyEmailAddress').textContent = currentUser.email; showAuthStep('Verify'); return; }
  $('houseStepUser').textContent = currentUser.email;
  if (activeHouseCode) {
    showAuthStep('Loading');
    if (await enterHouse(activeHouseCode, { silent: true })) return;
  }
  showAuthStep('House');
}

function authErrorMessage(err) {
  const map = {
    'auth/invalid-credential': 'מייל או סיסמה שגויים.',
    'auth/wrong-password': 'מייל או סיסמה שגויים.',
    'auth/user-not-found': 'מייל או סיסמה שגויים.',
    'auth/email-already-in-use': 'כבר קיים חשבון עם המייל הזה. עברו ללשונית התחברות.',
    'auth/weak-password': 'הסיסמה חלשה מדי (לפחות 6 תווים).',
    'auth/invalid-email': 'כתובת המייל אינה תקינה.',
    'auth/too-many-requests': 'יותר מדי ניסיונות. נסו שוב מאוחר יותר.',
    'auth/network-request-failed': 'בעיית רשת. בדקו את החיבור.',
    'auth/operation-not-allowed': 'שיטת ההתחברות עדיין לא הופעלה ב-Firebase.',
    'auth/unauthorized-domain': 'הדומיין של האתר לא מורשה ב-Firebase (Authorized domains).',
    'auth/popup-closed-by-user': '',
    'auth/cancelled-popup-request': ''
  };
  return (err && err.code in map) ? map[err.code] : 'ההתחברות נכשלה. נסו שוב.';
}

function setAuthMode(mode) {
  authMode = mode;
  const on = 'flex-1 py-2 rounded-lg bg-white shadow-sm text-slate-800';
  const off = 'flex-1 py-2 rounded-lg text-slate-500';
  $('authModeLoginBtn').className = mode === 'login' ? on : off;
  $('authModeSignupBtn').className = mode === 'signup' ? on : off;
  $('authSubmitBtn').textContent = mode === 'login' ? 'התחבר' : 'צור חשבון';
  $('authPasswordInput').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
}

async function handleEmailAuth(e) {
  e.preventDefault();
  const f = window.fbAuth;
  const email = $('authEmailInput').value.trim();
  const pw = $('authPasswordInput').value;
  const btn = $('authSubmitBtn'); btn.disabled = true;
  try {
    if (authMode === 'signup') {
      const cred = await f.createUserWithEmailAndPassword(f.auth, email, pw);
      try { await f.sendEmailVerification(cred.user); } catch (_) {}
    } else {
      await f.signInWithEmailAndPassword(f.auth, email, pw);
    }
  } catch (err) {
    console.error(err);
    const m = authErrorMessage(err); if (m) toast(m, 'error');
  } finally { btn.disabled = false; }
}

async function googleSignIn() {
  const f = window.fbAuth;
  try { await f.signInWithPopup(f.auth, new f.GoogleAuthProvider()); }
  catch (err) { console.error(err); const m = authErrorMessage(err); if (m) toast(m, 'error'); }
}

async function forgotPassword() {
  const email = $('authEmailInput').value.trim();
  if (!isEmail(email)) { toast("הקלידו את כתובת המייל בשדה למעלה ואז לחצו שוב.", 'error'); return; }
  try { await window.fbAuth.sendPasswordResetEmail(window.fbAuth.auth, email); toast("שלחנו מייל לאיפוס סיסמה."); }
  catch (err) { console.error(err); toast(authErrorMessage(err) || 'השליחה נכשלה.', 'error'); }
}

async function checkEmailVerified() {
  if (!currentUser) return;
  try {
    await currentUser.reload();
    await currentUser.getIdToken(true); // מרענן את הטוקן כדי שכללי האבטחה יזהו את האימות
    if (currentUser.emailVerified) routeAuth();
    else toast("המייל עדיין לא אומת. לחצו על הקישור שנשלח אליכם.", 'error');
  } catch (err) { console.error(err); toast("הבדיקה נכשלה. נסו שוב.", 'error'); }
}

async function resendVerification() {
  if (!currentUser) return;
  try { await window.fbAuth.sendEmailVerification(currentUser); toast("נשלח מייל אימות חדש."); }
  catch (err) { console.error(err); toast(authErrorMessage(err), 'error'); }
}

async function signOutAll(skipConfirm = false) {
  if (!skipConfirm && !confirm('להתנתק מהחשבון?')) return;
  forgetHouse();
  stopSync();
  try { await window.fbAuth.signOut(window.fbAuth.auth); } catch (e) { console.error(e); }
  location.reload();
}

function switchAuthTab(tab) {
  const isLogin = tab === 'login';
  $('loginForm').classList.toggle('hidden', !isLogin);
  $('registerForm').classList.toggle('hidden', isLogin);
  $('tabLoginBtn').className = isLogin ? "flex-1 py-2 rounded-lg bg-white shadow-sm text-slate-800" : "flex-1 py-2 rounded-lg text-slate-500";
  $('tabRegisterBtn').className = !isLogin ? "flex-1 py-2 rounded-lg bg-white shadow-sm text-slate-800" : "flex-1 py-2 rounded-lg text-slate-500";
}

async function enterHouse(code, { isNew = false, silent = false } = {}) {
  try {
    const ref = window.doc(window.db, "registered_houses", code);
    const snap = await window.getDoc(ref);
    if (!snap.exists()) {
      if (silent) forgetHouse(); else toast("שם הבית לא נמצא.", 'error');
      return false;
    }
    if (!Array.isArray(snap.data().memberEmails)) {
      // בית ישן: מעבירים את הגישה למבנה החדש (רשימת מיילים)
      await window.updateDoc(ref, { memberEmails: [currentUser.email.toLowerCase()] });
    }
    loginToHouse(code, isNew);
    return true;
  } catch (err) {
    console.error(err);
    if (silent) forgetHouse();
    toast(err.code === 'permission-denied'
      ? "אין לחשבון הזה גישה לבית זה. בקשו מבעל הבית להוסיף את המייל שלכם."
      : "שגיאת חיבור. נסו שוב.", 'error');
    return false;
  }
}

async function handleHouseLogin(e) {
  e.preventDefault();
  const code = $('houseCodeInput').value.trim().toLowerCase();
  if (!code) return;
  const btn = $('loginSubmitBtn'); btn.disabled = true;
  await enterHouse(code);
  btn.disabled = false;
}

async function handleHouseRegister(e) {
  e.preventDefault();
  const code = $('newHouseCodeInput').value.trim().toLowerCase();
  const cycleStartDay = parseInt($('cycleStartDayInput').value) || 10;
  if (code.length < 3) { toast("שם הבית חייב להכיל לפחות 3 תווים.", 'error'); return; }
  if (/[\/\s]/.test(code)) { toast("שם הבית לא יכול להכיל רווחים או סלאשים.", 'error'); return; }
  const me = currentUser.email.toLowerCase();
  const btn = $('registerSubmitBtn'); btn.disabled = true;
  try {
    const ref = window.doc(window.db, "registered_houses", code);
    let exists = false;
    try { exists = (await window.getDoc(ref)).exists(); }
    catch (err) { if (err.code === 'permission-denied') exists = true; else throw err; }
    if (exists) { toast("שם הבית תפוס.", 'error'); return; }
    await window.setDoc(ref, {
      createdAt: new Date().toISOString(), houseCode: code, email: me, memberEmails: [me],
      cycleStartDay, caps: {}, savingsGoals: [], monthlyPlans: {}, paymentMethods: DEFAULT_PAYMENT_METHODS,
      categories: DEFAULT_CATEGORIES, incomeCategories: DEFAULT_INCOME_CATEGORIES
    });
    loginToHouse(code, true);
  } catch (err) { console.error(err); toast("יצירת הבית נכשלה. נסו שוב.", 'error'); }
  finally { btn.disabled = false; }
}

function updateGreeting() {
  const name = (houseConfig.displayName || '').trim() || activeHouseCode.toUpperCase();
  $('greetingTitle').textContent = `שלום ${name}`;
}

function loginToHouse(code, isNewUser = false) {
  activeHouseCode = code;
  localStorage.setItem('budget_house_code', code);
  $('sidebarHouseDisplay').textContent = code;
  $('greetingTitle').textContent = `שלום ${code.toUpperCase()}`;
  hide('loginOverlay');
  if (isNewUser) openTutorialModal();
  initRealtimeSync();
}

function switchHouseCode() {
  if (!confirm('לעבור לבית אחר?')) return;
  forgetHouse();
  stopSync();
  transactions = [];
  $('selectedMonth').value = '';
  toggleSidebar();
  showAuthStep('House');
}

function setDefaultCycleMonth(force = false) {
  const input = $('selectedMonth');
  if (!input || (input.value && !force)) return;
  input.value = cycleKeyForDate(localDateStr(), houseConfig.cycleStartDay || 10);
}
