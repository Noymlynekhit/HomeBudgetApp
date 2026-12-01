// התחברות מדומה: משתמש דמו מאומת, בלי שרת
const user = { email: 'dana@example.com', emailVerified: true, reload: async () => {}, getIdToken: async () => 'demo' };
export const getAuth = () => ({});
export const onAuthStateChanged = (a, cb) => { setTimeout(() => cb(user), 0); return () => {}; };
export const signInWithEmailAndPassword = async () => {};
export const createUserWithEmailAndPassword = async () => ({ user });
export const sendEmailVerification = async () => {};
export const sendPasswordResetEmail = async () => {};
export class GoogleAuthProvider {}
export const signInWithPopup = async () => {};
export const signOut = async () => { location.reload(); };
