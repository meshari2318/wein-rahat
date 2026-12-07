// Data layer. Two backends share one interface:
//  - Firebase (Anonymous auth + Firestore), used when js/config.js is filled in
//  - Local demo, kept in this browser's localStorage, used when it is empty
//
// Firestore layout
//   users/{uid}                 { name, budgetId }
//   budgets/{bid}               { name, monthlyLimit, currency, inviteCode, ownerUid, createdAt, cats: [{ id, name, icon, hue, archived }],
//                                 fixed: [{ id, amount, cat, day, note, forWho, forName, byUid, byName, archived }], fixedLog: { fixedId: "YYYY-MM" } }
//   budgets/{bid}/members/{uid} { name, code, joinedAt }
//   budgets/{bid}/tx/{tid}      { amount, cat, note, date: "YYYY-MM-DD", byUid, byName, createdAt,
//                                 forWho, forName, fixedId, setByUid, editedByUid, editedByName, editedAt }

import { firebaseConfig } from "./config.js";

export const isLive = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

function randomCode(len = 10) {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => abc[b % abc.length]).join("");
}

export function cleanAmount(v) {
  const n = Math.round(Number(v) * 100) / 100;
  return Number.isFinite(n) && n > 0 && n < 10_000_000 ? n : null;
}

/* ---------------------------------------------------------------- Firebase */

async function firebaseStore() {
  const V = "11.0.2";
  const [{ initializeApp }, auth, fs] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
  ]);
  const app = initializeApp(firebaseConfig);
  const a = auth.getAuth(app);
  const db = fs.initializeFirestore(app, {
    localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
  });

  // Keep the same anonymous account on this device: only sign in when none is restored.
  await a.authStateReady();
  const user = a.currentUser || (await auth.signInAnonymously(a)).user;
  const uid = user.uid;
  const d = (...p) => fs.doc(db, ...p);

  return {
    uid,
    async getProfile() {
      const s = await fs.getDoc(d("users", uid));
      return s.exists() ? s.data() : null;
    },
    async saveProfile(patch) {
      await fs.setDoc(d("users", uid), patch, { merge: true });
    },
    async createBudget({ name, monthlyLimit, myName }) {
      const ref = fs.doc(fs.collection(db, "budgets"));
      const inviteCode = randomCode();
      await fs.setDoc(ref, {
        name, monthlyLimit, currency: "SAR", inviteCode, ownerUid: uid,
        createdAt: fs.serverTimestamp(),
      });
      await fs.setDoc(d("budgets", ref.id, "members", uid), {
        name: myName, code: inviteCode, joinedAt: fs.serverTimestamp(),
      });
      await this.saveProfile({ name: myName, budgetId: ref.id });
      return ref.id;
    },
    async joinBudget(bid, code, myName) {
      await fs.setDoc(d("budgets", bid, "members", uid), {
        name: myName, code, joinedAt: fs.serverTimestamp(),
      });
      await this.saveProfile({ name: myName, budgetId: bid });
    },
    async renameMe(bid, name) {
      await fs.updateDoc(d("budgets", bid, "members", uid), { name });
      await this.saveProfile({ name });
    },
    async leaveBudget(bid) {
      await fs.deleteDoc(d("budgets", bid, "members", uid));
      await this.saveProfile({ budgetId: null });
    },
    async updateBudget(bid, patch) {
      await fs.updateDoc(d("budgets", bid), patch);
    },
    async addCat(bid, cat) {
      await fs.updateDoc(d("budgets", bid), { cats: fs.arrayUnion(cat) });
    },
    async setCats(bid, cats) {
      await fs.updateDoc(d("budgets", bid), { cats });
    },
    async addFixed(bid, item, month) {
      await fs.updateDoc(d("budgets", bid), { fixed: fs.arrayUnion(item), [`fixedLog.${item.id}`]: month });
    },
    async setFixed(bid, fixed) {
      await fs.updateDoc(d("budgets", bid), { fixed });
    },
    async addFixedTx(bid, id, tx, fixedId, month) {
      await fs.setDoc(d("budgets", bid, "tx", id), { ...tx, byUid: uid, createdAt: fs.serverTimestamp() });
      await fs.updateDoc(d("budgets", bid), { [`fixedLog.${fixedId}`]: month });
    },
    async updateTx(bid, id, patch) {
      await fs.updateDoc(d("budgets", bid, "tx", id), { ...patch, editedAt: fs.serverTimestamp() });
    },
    watchBudget(bid, cb, onErr) {
      return fs.onSnapshot(d("budgets", bid), (s) => cb(s.exists() ? { id: s.id, ...s.data() } : null), onErr);
    },
    watchMembers(bid, cb, onErr) {
      return fs.onSnapshot(fs.collection(db, "budgets", bid, "members"),
        (s) => cb(s.docs.map((x) => ({ id: x.id, name: x.data().name }))), onErr);
    },
    watchTx(bid, fromDate, cb, onErr) {
      const q = fs.query(fs.collection(db, "budgets", bid, "tx"), fs.where("date", ">=", fromDate));
      return fs.onSnapshot(q, (s) => cb(s.docs.map((x) => ({ id: x.id, ...x.data() }))), onErr);
    },
    async addTx(bid, tx) {
      const ref = fs.doc(fs.collection(db, "budgets", bid, "tx"));
      await fs.setDoc(ref, { ...tx, byUid: uid, createdAt: fs.serverTimestamp() });
      return ref.id;
    },
    async restoreTx(bid, tx) {
      const { id, ...rest } = tx;
      await fs.setDoc(d("budgets", bid, "tx", id), { ...rest, createdAt: fs.serverTimestamp() });
    },
    async deleteTx(bid, id) {
      await fs.deleteDoc(d("budgets", bid, "tx", id));
    },
  };
}

/* ------------------------------------------------------------- Local demo */

function localStore() {
  const KEY = "weinrahat.demo";
  let state;
  try { state = JSON.parse(localStorage.getItem(KEY)) || null; } catch { state = null; }
  if (!state) state = { uid: "me-" + randomCode(6), profile: null, budgets: {} };
  const listeners = new Set();
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private window: keep in memory */ }
    listeners.forEach((fn) => fn());
  };
  const watch = (fn) => { listeners.add(fn); fn(); return () => listeners.delete(fn); };
  const b = (bid) => state.budgets[bid];
  const uid = state.uid;

  return {
    uid,
    async getProfile() { return state.profile; },
    async saveProfile(patch) { state.profile = { ...(state.profile || {}), ...patch }; save(); },
    async createBudget({ name, monthlyLimit, myName }) {
      const id = "demo-" + randomCode(6);
      state.budgets[id] = {
        info: { name, monthlyLimit, currency: "SAR", inviteCode: randomCode(), ownerUid: uid },
        members: { [uid]: { name: myName } },
        tx: {},
      };
      state.profile = { ...(state.profile || {}), name: myName, budgetId: id };
      seedDemo(state.budgets[id], uid, myName, monthlyLimit);
      save();
      return id;
    },
    async joinBudget() { throw new Error("demo-join"); },
    async renameMe(bid, name) { b(bid).members[uid].name = name; state.profile.name = name; save(); },
    async leaveBudget(bid) { delete state.budgets[bid]; state.profile.budgetId = null; save(); },
    async updateBudget(bid, patch) { Object.assign(b(bid).info, patch); save(); },
    async addCat(bid, cat) { b(bid).info = { ...b(bid).info, cats: [...(b(bid).info.cats || []), cat] }; save(); },
    async setCats(bid, cats) { b(bid).info = { ...b(bid).info, cats }; save(); },
    async addFixed(bid, item, month) {
      const i = b(bid).info;
      b(bid).info = { ...i, fixed: [...(i.fixed || []), item], fixedLog: { ...(i.fixedLog || {}), [item.id]: month } }; save();
    },
    async setFixed(bid, fixed) { b(bid).info = { ...b(bid).info, fixed }; save(); },
    async addFixedTx(bid, id, tx, fixedId, month) {
      const i = b(bid).info;
      if (!b(bid).tx[id]) b(bid).tx[id] = { ...tx, byUid: uid, createdAt: Date.now() };
      b(bid).info = { ...i, fixedLog: { ...(i.fixedLog || {}), [fixedId]: month } }; save();
    },
    async updateTx(bid, id, patch) { b(bid).tx[id] = { ...b(bid).tx[id], ...patch, editedAt: Date.now() }; save(); },
    watchBudget(bid, cb) { return watch(() => cb(b(bid) ? { id: bid, ...b(bid).info } : null)); },
    watchMembers(bid, cb) {
      return watch(() => cb(b(bid) ? Object.entries(b(bid).members).map(([id, m]) => ({ id, name: m.name })) : []));
    },
    watchTx(bid, fromDate, cb) {
      return watch(() => cb(b(bid) ? Object.entries(b(bid).tx)
        .map(([id, t]) => ({ id, ...t })).filter((t) => t.date >= fromDate) : []));
    },
    async addTx(bid, tx) {
      const id = "t" + Date.now().toString(36) + randomCode(3);
      b(bid).tx[id] = { ...tx, byUid: uid, createdAt: Date.now() };
      save();
      return id;
    },
    async restoreTx(bid, tx) { const { id, ...rest } = tx; b(bid).tx[id] = rest; save(); },
    async deleteTx(bid, id) { delete b(bid).tx[id]; save(); },
  };
}

// Example entries so the demo opens with something to look at.
// Marked demo: true; the UI labels them as examples.
function seedDemo(budget, uid, myName, limit) {
  const others = [["m-um", "أم فهد"], ["m-fahad", "فهد"]];
  others.forEach(([id, name]) => { budget.members[id] = { name, demo: true }; });
  const people = [[uid, myName], ...others];
  const plan = [
    ["delivery", [38, 92], "هنقرستيشن"], ["food", [45, 160], "كافيه"], ["grocery", [60, 420], "بندة"],
    ["fuel", [60, 110], "بنزين"], ["shopping", [80, 380], "ملابس"], ["kids", [20, 150], "مدرسة"],
    ["bills", [120, 340], "فاتورة"], ["fun", [40, 200], "سينما"], ["health", [30, 180], "صيدلية"],
  ];
  const now = new Date();
  const days = now.getDate();
  let seed = 7;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const pad = (n) => String(n).padStart(2, "0");
  const ym = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}`;
  const addDay = (dt, label) => {
    const count = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < count; i++) {
      const [cat, [lo, hi], note] = plan[Math.floor(rnd() * (rnd() < 0.5 ? 3 : plan.length))];
      const [byUid, byName] = people[Math.floor(rnd() * people.length)];
      const id = "seed" + label + i;
      budget.tx[id] = {
        amount: Math.round(lo + rnd() * (hi - lo)), cat, note, date: label,
        byUid, byName, demo: true, createdAt: dt.getTime() + i,
      };
    }
  };
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevDays = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  for (let d = 1; d <= prevDays; d++) addDay(new Date(prev.getFullYear(), prev.getMonth(), d), `${ym(prev)}-${pad(d)}`);
  for (let d = 1; d <= days; d++) addDay(new Date(now.getFullYear(), now.getMonth(), d), `${ym(now)}-${pad(d)}`);
  void limit;
}

export async function openStore() {
  return isLive ? firebaseStore() : localStore();
}
