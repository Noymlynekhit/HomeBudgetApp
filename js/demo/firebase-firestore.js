// Firestore מדומה בזיכרון, עם נתוני דמו. שום דבר לא נשלח לשרת ולא נשמר אחרי רענון.
import { buildSeed } from './seed-data.js';

const S = (window.__fake = { docs: new Map(), listeners: [], seq: 0 });
const seed = buildSeed(window.BudgetLogic, new Date());
S.docs.set('registered_houses/' + seed.houseCode, seed.house);
seed.docs.forEach(([k, v]) => S.docs.set(k, v));

const notify = () => S.listeners.forEach(l => l());
const key = r => r.col + '/' + r.id;
export const getFirestore = () => ({});
export const collection = (db, col) => ({ col });
export const doc = (db, col, id) => ({ col, id });
export const query = (c, w) => ({ col: c.col, w });
export const where = (field, op, val) => ({ field, val });
export const getDoc = async r => { const d = S.docs.get(key(r)); return { exists: () => !!d, data: () => d && structuredClone(d) }; };
export const setDoc = async (r, data) => { S.docs.set(key(r), structuredClone(data)); notify(); };
export const updateDoc = async (r, patch) => { const k = key(r); if (!S.docs.has(k)) throw new Error('no doc'); S.docs.set(k, { ...S.docs.get(k), ...structuredClone(patch) }); notify(); };
export const addDoc = async (c, data) => { const id = 'auto' + (++S.seq); S.docs.set(c.col + '/' + id, structuredClone(data)); notify(); return { id }; };
export const deleteDoc = async r => { S.docs.delete(key(r)); notify(); };
export const onSnapshot = (ref, cb) => {
  const run = () => {
    if (ref.id) { const d = S.docs.get(key(ref)); cb({ exists: () => !!d, data: () => d && structuredClone(d) }); }
    else {
      const rows = [...S.docs].filter(([k, v]) => k.startsWith(ref.col + '/') && (!ref.w || v[ref.w.field] === ref.w.val));
      cb({ forEach: f => rows.forEach(([k, v]) => f({ id: k.split('/')[1], data: () => structuredClone(v) })) });
    }
  };
  const l = () => setTimeout(run, 0); S.listeners.push(l); run();
  return () => { S.listeners = S.listeners.filter(x => x !== l); };
};
