// חיבור ל-Firebase: אתחול, Firestore, Auth ו-Functions, וחשיפתם לשאר האפליקציה דרך window.
// מודול ES, ולכן נטען מ-http בלבד. בדמו הקובץ הזה מוחלף בגרסה עם מודולים מדומים (js/demo/firebase-init.js, נוצר ב-build:demo).
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getFirestore, collection, addDoc, deleteDoc, doc, getDoc, setDoc, updateDoc, onSnapshot, query, where } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-functions.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, GoogleAuthProvider, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

// הערה: הגדרות Firebase בצד לקוח הן ציבוריות מטבען. האבטחה האמיתית נקבעת ב-Firestore Security Rules.
const firebaseConfig = {
  apiKey: "AIzaSyDepkiZnVn0Qk_6Nk_BeYOVbQwBKh3inN0",
  authDomain: "homebudgetapp-654f4.firebaseapp.com",
  projectId: "homebudgetapp-654f4",
  storageBucket: "homebudgetapp-654f4.firebasestorage.app",
  messagingSenderId: "298230071500",
  appId: "1:298230071500:web:160f6195012a64e373c269",
  measurementId: "G-FJ8NS7YMHL"
};

const app = initializeApp(firebaseConfig);
window.db = getFirestore(app);
Object.assign(window, { collection, addDoc, deleteDoc, doc, getDoc, setDoc, updateDoc, onSnapshot, query, where });
{ const fns = getFunctions(app, 'europe-west1'); window.fbFunctions = { askGemini: httpsCallable(fns, 'askGemini', { timeout: 80000 }), aiHealth: httpsCallable(fns, 'aiHealth', { timeout: 60000 }), askAssistant: httpsCallable(fns, 'askAssistant', { timeout: 110000 }) }; }
window.fbAuth = { auth: getAuth(app), onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, GoogleAuthProvider, signInWithPopup, signOut };
