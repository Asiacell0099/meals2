'use strict';
/* =====================================================================
   مشروع إدارة وجبات المستشفى - النواة: ثوابت وأدوات
   ===================================================================== */
const CFG = window.HM_FIREBASE || null;
const DEMO = !CFG || !CFG.apiKey;
const TZ = 'Asia/Baghdad';
const LOC = 'ar-IQ-u-nu-latn';
const C = { users: 'hm_users', floors: 'hm_floors', rooms: 'hm_rooms', keys: 'hm_roomKeys', meta: 'hm_meta', fday: 'hm_floorDay', rm: 'hm_rm', log: 'hm_log' };
const MEALS = ['breakfast', 'lunch', 'dinner'];
const MEAL_AR = { breakfast: 'الفطور', lunch: 'الغداء', dinner: 'العشاء' };
const ROLE_AR = { manager: 'مدير', kitchen: 'موظف مطبخ', distributor: 'عامل توزيع' };
const STATUS = {
  pending: { label: 'بانتظار التسليم', cls: 'plain' },
  full: { label: 'تم الاستلام بالكامل', cls: 'ok' },
  partial: { label: 'استلام جزئي', cls: 'warn' },
  none: { label: 'لم يتم الاستلام', cls: 'bad' },
  refused: { label: 'رفضت الغرفة استلام الطعام', cls: 'bad' },
  notwant: { label: 'الغرفة لا تريد الطعام', cls: 'plain' },
  unreachable: { label: 'لم يتم الوصول إلى الغرفة', cls: 'bad' },
  empty: { label: 'الغرفة فارغة', cls: 'plain' }
};
const MAX_QTY = 9999;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const fTime = new Intl.DateTimeFormat(LOC, { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: true });
const fDate = new Intl.DateTimeFormat(LOC, { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtTime = (ts) => (ts ? fTime.format(new Date(ts)) : '');
const fmtDate = (ts) => (ts ? fDate.format(new Date(ts)) : '');
const fmtDT = (ts) => (ts ? fmtDate(ts) + ' · ' + fmtTime(ts) : '');
function iraqHour() {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }).format(new Date())) % 24;
}
function defaultMeal() {
  const h = iraqHour();
  return h < 10 ? 'breakfast' : h < 16 ? 'lunch' : 'dinner';
}
const normDigits = (s) => String(s).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
function toInt(v) {
  const s = normDigits(String(v == null ? '' : v).trim());
  return /^\d{1,5}$/.test(s) ? parseInt(s, 10) : NaN;
}
const rand8 = () => Math.random().toString(36).slice(2, 10);
const newId = (p) => p + Date.now().toString(36) + rand8();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class AppError extends Error {
  constructor(code, msg) { super(msg || code); this.code = code; }
}
const ERR = {
  'dup-room': 'رقم الغرفة موجود من قبل بنفس الطابق',
  'floor-has-rooms': 'الطابق فيه غرف. احذف الغرف أو انقلها أول عشان ما تضيع بياناتها',
  'room-has-data': 'الغرفة عليها عمليات اليوم (تجهيز أو تسليم أو إرجاع). عالجها أول أو أنهِ اليوم',
  'empty-name': 'اكتب الاسم',
  'bad-number': 'اكتب رقم صحيح (صفر أو أكثر)',
  'leaving-over': 'عدد المغادرين أكثر من عدد الراقدين',
  'qty-locked': 'تم تسجيل تسليم لهذه الغرفة. ما تقدر تغيّر الكمية، عدّل حالة التسليم أول',
  'has-delivery': 'الغرفة استلمت وجبات. ما تقدر تستبعدها',
  'excluded': 'الغرفة مستبعدة من هذه الوجبة',
  'noreq': 'ما انحددت كمية مطلوبة لهذه الغرفة',
  'badnum': 'اكتب أرقام صحيحة',
  'over-delivery': 'الكمية المسلّمة أكثر من المطلوبة',
  'partial-range': 'للاستلام الجزئي لازم الكمية أكثر من صفر وأقل من المطلوب',
  'badstatus': 'حالة غير معروفة',
  'has-returns': 'سُجل إرجاع صواني لهذه الغرفة. ما تقدر تقلل الكمية المسلّمة عن الراجع',
  'duplicate': 'هذي الحالة مسجلة من قبل بنفس الأرقام، ما تغيّر شي',
  'over-return': 'الراجع أكثر من الصواني السفري اللي ما رجعت',
  'over-prep': 'الكمية المجهزة أكثر من المطلوبة',
  'missing': 'السجل غير موجود. حدّث الصفحة',
  'username-taken': 'اسم المستخدم هذا مستخدم من قبل',
  'bad-login': 'اسم المستخدم أو كلمة المرور غلط',
  'inactive': 'هذا الحساب موقوف. راجع المدير',
  'offline': 'ماكو اتصال بالانترنت. ما انحفظ شي، جرب لما يرجع الاتصال',
  'weak-password': 'كلمة المرور لازم تكون ٦ حروف أو أرقام على الأقل',
  'bad-password': 'كلمة المرور غلط',
  'self': 'ما تقدر تسوي هذا على حسابك'
};
function friendly(e) {
  const c = (e && (e.code || e.message)) || '';
  if (ERR[c]) return ERR[c];
  if (/invalid-credential|user-not-found|wrong-password/.test(c)) return ERR['bad-login'];
  if (/email-already-in-use/.test(c)) return ERR['username-taken'];
  if (/weak-password/.test(c)) return ERR['weak-password'];
  if (/network|unavailable|offline|client is offline/.test(c)) return ERR.offline;
  if (/permission-denied/.test(c)) return 'ما عندك صلاحية لهذي العملية، أو القواعد ما انتشرت. تأكد من firestore.rules';
  if (/too-many-requests/.test(c)) return 'محاولات كثيرة، انتظر شوية وجرب';
  if (/invalid-email/.test(c)) return 'اسم المستخدم لازم حروف إنجليزية وأرقام بس';
  if (/failed-precondition/.test(c)) return 'المطلوب يحتاج فهرس بقاعدة البيانات. راجع الدليل';
  return 'صار خطأ: ' + (e && e.message ? e.message : c);
}

/* ---------- واجهة: إشعارات ونوافذ ---------- */
let toastT;
function toast(msg, kind) {
  const t = $('toast');
  t.textContent = msg; t.className = 'toast' + (kind ? ' ' + kind : ''); t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, kind === 'bad' ? 5200 : 2800);
}
function openSheet(html, onClose) {
  $('sheetBody').innerHTML = html; $('sheet').hidden = false; document.body.classList.add('noscroll');
  openSheet.onClose = onClose || null; $('sheet').scrollTop = 0;
}
function closeSheet() {
  $('sheet').hidden = true; document.body.classList.remove('noscroll'); $('sheetBody').innerHTML = '';
  const f = openSheet.onClose; openSheet.onClose = null; if (f) f();
}
function sheetHead(title) {
  return '<div class="row"><h2 class="grow">' + esc(title) + '</h2><button class="btn" type="button" data-close>إغلاق</button></div>';
}
function wireSheet() {
  Array.prototype.forEach.call($('sheetBody').querySelectorAll('[data-close]'), (b) => b.addEventListener('click', closeSheet));
}
function confirmBox({ title, text, ok, danger, extra }) {
  return new Promise((resolve) => {
    $('cfBody').innerHTML = '<h3>' + esc(title) + '</h3><div class="cfText">' + (text || '') + '</div>' + (extra || '') +
      '<div class="row"><button class="btn ' + (danger ? 'danger fill' : 'primary') + ' grow" type="button" id="cfOk">' + esc(ok || 'تأكيد') + '</button><button class="btn grow" type="button" id="cfNo">إلغاء</button></div>';
    $('confirm').hidden = false;
    const done = (v) => { $('confirm').hidden = true; $('cfBody').innerHTML = ''; resolve(v); };
    $('cfOk').addEventListener('click', () => done(true));
    $('cfNo').addEventListener('click', () => done(false));
  });
}
/* تشغيل عملية: يقفل الزر، ما يعلن النجاح إلا بعد الحفظ الفعلي */
async function run(btn, fn, okMsg) {
  const label = btn ? btn.textContent : '';
  if (btn) { if (btn.disabled) return false; btn.disabled = true; btn.textContent = 'جاري الحفظ...'; }
  try {
    const r = await fn();
    if (okMsg) toast(okMsg, 'ok');
    return r === undefined ? true : r;
  } catch (e) {
    if (e && e.code === 'already-applied') { if (okMsg) toast(okMsg, 'ok'); return true; }
    toast(friendly(e), 'bad');
    return false;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = label; }
  }
}
const online = () => navigator.onLine !== false;
/* =====================================================================
   الحسابات والتحقق (دوال صافية). كميات الوجبات كلها تُدخل يدوياً،
   ولا يُحسب شي منها من أعداد المرضى.
   ===================================================================== */
const rmKey = (dayId, roomId, meal) => dayId + '_' + roomId + '_' + meal;
const fdKey = (dayId, floorId) => dayId + '_' + floorId;

function view(rm) {
  rm = rm || {};
  const n = (x) => (Number.isInteger(x) && x > 0 ? x : 0);
  const reqT = n(rm.reqT), reqN = n(rm.reqN), prepT = n(rm.prepT), prepN = n(rm.prepN);
  const delT = n(rm.delT), delN = n(rm.delN), retT = n(rm.retT);
  const req = reqT + reqN, del = delT + delN;
  const status = STATUS[rm.status] ? rm.status : 'pending';
  return {
    reqT, reqN, req, prepT, prepN, prep: prepT + prepN, delT, delN, del, retT,
    outT: Math.max(0, delT - retT),            // سفري ما رجع = المسلّم - الراجع
    rem: Math.max(0, req - del),               // المتبقي = المطلوب - المسلّم
    recv: status === 'full' || status === 'partial' ? del : 0,
    status, excluded: !!rm.excluded, reason: rm.reason || '', note: rm.note || ''
  };
}
/* هل تُحسب الغرفة ضمن مطلوب الوجبة؟ المستبعدة لا تُحسب */
const counted = (rm) => !!rm && !rm.excluded;
function sum(list) {
  const t = { rooms: 0, reqT: 0, reqN: 0, req: 0, prepT: 0, prepN: 0, prep: 0, delT: 0, delN: 0, del: 0, retT: 0, outT: 0, rem: 0, recv: 0 };
  list.forEach((rm) => {
    if (!counted(rm)) return;
    const v = view(rm);
    if (v.req > 0) t.rooms++;
    ['reqT', 'reqN', 'req', 'prepT', 'prepN', 'prep', 'delT', 'delN', 'del', 'retT', 'outT', 'rem', 'recv'].forEach((k) => { t[k] += v[k]; });
  });
  return t;
}
const NOT_RECEIVED = ['pending', 'none', 'refused', 'unreachable'];

function planReq(rm, reqT, reqN) {
  if (!Number.isInteger(reqT) || !Number.isInteger(reqN) || reqT < 0 || reqN < 0 || reqT > MAX_QTY || reqN > MAX_QTY) throw new AppError('bad-number');
  const v = view(rm);
  if (rm && v.status !== 'pending') throw new AppError('qty-locked');
  const patch = { reqT, reqN };
  if (v.prepT > reqT) patch.prepT = reqT;
  if (v.prepN > reqN) patch.prepN = reqN;
  return patch;
}
function planPrep(rm, prepT, prepN) {
  if (!rm) throw new AppError('missing');
  const v = view(rm);
  if (v.excluded) throw new AppError('excluded');
  if (!Number.isInteger(prepT) || !Number.isInteger(prepN) || prepT < 0 || prepN < 0) throw new AppError('bad-number');
  if (prepT > v.reqT || prepN > v.reqN) throw new AppError('over-prep');
  return { prepT, prepN };
}
function planDelivery(rm, status, delTIn, delNIn) {
  if (!rm) throw new AppError('missing');
  const v = view(rm);
  if (v.excluded) throw new AppError('excluded');
  if (v.req <= 0) throw new AppError('noreq');
  let delT = 0, delN = 0;
  if (status === 'reset') {
    if (v.retT > 0) throw new AppError('has-returns');
    if (v.status === 'pending') throw new AppError('duplicate');
    return { status: 'pending', delT: 0, delN: 0 };
  }
  if (status === 'full') { delT = v.reqT; delN = v.reqN; }
  else if (status === 'partial') {
    delT = delTIn; delN = delNIn;
    if (!Number.isInteger(delT) || !Number.isInteger(delN) || delT < 0 || delN < 0) throw new AppError('badnum');
    if (delT > v.reqT || delN > v.reqN) throw new AppError('over-delivery');
    const tot = delT + delN;
    if (tot <= 0 || tot >= v.req) throw new AppError('partial-range');
  } else if (STATUS[status] && status !== 'pending') { delT = 0; delN = 0; }
  else throw new AppError('badstatus');
  if (delT < v.retT) throw new AppError('has-returns');
  if (status === v.status && delT === v.delT && delN === v.delN) throw new AppError('duplicate');
  return { status, delT, delN };
}
function planReturn(rm, qty) {
  if (!rm) throw new AppError('missing');
  if (!Number.isInteger(qty) || qty < 1) throw new AppError('bad-number');
  const v = view(rm);
  if (qty > v.outT) throw new AppError('over-return');
  return { retT: v.retT + qty };
}
function planFloorDay(inpatients, leaving) {
  if (!Number.isInteger(inpatients) || !Number.isInteger(leaving) || inpatients < 0 || leaving < 0 || inpatients > MAX_QTY || leaving > MAX_QTY) throw new AppError('bad-number');
  if (leaving > inpatients) throw new AppError('leaving-over');
  return { inpatients, leaving };
}
const roomKeyOf = (num) => encodeURIComponent(normDigits(String(num)).replace(/\s+/g, '').toLowerCase()).replace(/%/g, '~');
/* =====================================================================
   التخزين: وضع تجريبي (على الجهاز) أو Firebase (قاعدة بيانات فعلية مشتركة)
   كلا الطبقتين لهما نفس الواجهة، والعمليات (04-ops.js) مكتوبة مرة وحدة.
   ===================================================================== */
const clone = (o) => JSON.parse(JSON.stringify(o));

function DemoStore() {
  const KEY = 'hm-demo-v1';
  let ls = [];
  const read = () => { let d; try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { d = null; } d = d || {}; d.c = d.c || {}; return d; };
  const match = (o, w) => (w || []).every((x) => o[x[0]] === x[2]);
  const list = (d, name, w) => Object.keys(d.c[name] || {}).map((id) => Object.assign({ id }, d.c[name][id])).filter((o) => match(o, w));
  const fire = () => ls.slice().forEach((l) => l.run());
  const write = (d) => { localStorage.setItem(KEY, JSON.stringify(d)); fire(); };
  window.addEventListener('storage', (e) => { if (e.key === KEY) fire(); });
  return {
    mode: 'demo',
    async tx(fn) {
      const d = read();
      const t = {
        async get(c, id) { const o = (d.c[c] || {})[id]; return o ? clone(o) : null; },
        set(c, id, data) { (d.c[c] = d.c[c] || {})[id] = clone(data); },
        update(c, id, p) { const o = (d.c[c] || {})[id]; if (!o) throw new AppError('missing'); Object.assign(o, clone(p)); },
        delete(c, id) { if (d.c[c]) delete d.c[c][id]; }
      };
      const r = await fn(t);
      write(d);
      return r;
    },
    listen(name, where, cb) {
      const l = { run() { cb(list(read(), name, where)); } };
      ls.push(l); l.run();
      return () => { ls = ls.filter((x) => x !== l); };
    },
    async query(name, where) { return list(read(), name, where); },
    async deleteWhere(name, where) {
      const d = read(); let n = 0;
      list(d, name, where).forEach((o) => { delete d.c[name][o.id]; n++; });
      write(d); return n;
    }
  };
}

function FirebaseStore(db) {
  const onErr = (e) => toast(friendly(e), 'bad');
  return {
    mode: 'firebase',
    tx(fn) {
      return db.runTransaction(async (tx) => {
        const t = {
          async get(c, id) { const s = await tx.get(db.collection(c).doc(id)); return s.exists ? s.data() : null; },
          set(c, id, data) { tx.set(db.collection(c).doc(id), data); },
          update(c, id, p) { tx.update(db.collection(c).doc(id), p); },
          delete(c, id) { tx.delete(db.collection(c).doc(id)); }
        };
        return fn(t);
      });
    },
    listen(name, where, cb) {
      let q = db.collection(name);
      (where || []).forEach((w) => { q = q.where(w[0], w[1], w[2]); });
      return q.onSnapshot((s) => cb(s.docs.map((d) => Object.assign({ id: d.id }, d.data()))), onErr);
    },
    async query(name, where) {
      let q = db.collection(name);
      (where || []).forEach((w) => { q = q.where(w[0], w[1], w[2]); });
      const s = await q.get();
      return s.docs.map((d) => Object.assign({ id: d.id }, d.data()));
    },
    async deleteWhere(name, where) {
      let q = db.collection(name);
      (where || []).forEach((w) => { q = q.where(w[0], w[1], w[2]); });
      const s = await q.get();
      for (let i = 0; i < s.docs.length; i += 400) {
        const b = db.batch();
        s.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
        await b.commit();
      }
      return s.docs.length;
    }
  };
}

/* ---------- المصادقة ---------- */
async function hashPass(u, p) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('hm:' + u + ':' + p));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch (e) { return 'p:' + u + ':' + p; }
}
const pubUser = (u) => { if (!u) return null; const o = Object.assign({}, u); delete o.hash; if (o.uid == null && o.id) o.uid = o.id; return o; };

function DemoAuth(store) {
  const SES = 'hm-demo-session';
  let authCb = null, last = null;
  const emit = (u) => { last = u; if (authCb) authCb(u); };
  return {
    async init() {
      let uid; try { uid = sessionStorage.getItem(SES); } catch (e) {}
      if (uid) {
        const u = (await store.query(C.users, [])).filter((x) => x.id === uid && x.active !== false)[0];
        last = pubUser(u) || null;
      }
    },
    onAuth(cb) { authCb = cb; cb(last); },
    async needsSetup() { return !(await store.query(C.meta, [])).some((m) => m.id === 'setup'); },
    async setupManager(name, username, pass) {
      const uname = username.toLowerCase(), hash = await hashPass(uname, pass);
      const uid = 'm' + Date.now().toString(36);
      await store.tx(async (t) => {
        if (await t.get(C.meta, 'setup')) throw new AppError('already-setup');
        t.set(C.users, uid, { username: uname, name, role: 'manager', active: true, hash, createdAt: Date.now() });
        t.set(C.meta, 'setup', { createdAt: Date.now() });
        t.set(C.meta, 'day', { dayId: newId('d'), startedAt: Date.now(), by: name });
      });
      try { sessionStorage.setItem(SES, uid); } catch (e) {}
      const p = pubUser(Object.assign({ id: uid, uid }, (await store.query(C.users, [])).filter((x) => x.id === uid)[0]));
      emit(p); return p;
    },
    async login(username, pass) {
      const uname = username.toLowerCase();
      const u = (await store.query(C.users, [['username', '==', uname]]))[0];
      if (!u || u.hash !== (await hashPass(uname, pass))) throw new AppError('bad-login');
      if (u.active === false) throw new AppError('inactive');
      try { sessionStorage.setItem(SES, u.id); } catch (e) {}
      const p = pubUser(Object.assign({ uid: u.id }, u)); emit(p); return p;
    },
    async logout() { try { sessionStorage.removeItem(SES); } catch (e) {} emit(null); },
    async createUser(name, username, pass, role, extra) {
      const uname = username.toLowerCase();
      if (pass.length < 6) throw new AppError('weak-password');
      if ((await store.query(C.users, [['username', '==', uname]])).length) throw new AppError('username-taken');
      const hash = await hashPass(uname, pass), uid = 'u' + Date.now().toString(36) + rand8();
      await store.tx(async (t) => { t.set(C.users, uid, Object.assign({ username: uname, name, role, active: true, hash, createdAt: Date.now() }, extra || {})); });
    },
    async verifyPassword(pass) {
      const u = (await store.query(C.users, [])).filter((x) => x.id === (last && last.uid))[0];
      if (!u || u.hash !== (await hashPass(u.username, pass))) throw new AppError('bad-password');
    }
  };
}

function FirebaseAuth(cfg) {
  const BASE = 'https://www.gstatic.com/firebasejs/10.12.2/';
  let auth, db, store, authCb = null, last, settingUp = false;
  const emailOf = (u) => String(u).toLowerCase() + '@meals.app';
  const emit = (u) => { last = u; if (authCb) authCb(u); };
  const loadScript = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); });
  const profile = async (uid) => { const d = await db.collection(C.users).doc(uid).get(); return d.exists ? Object.assign({ uid }, d.data()) : null; };
  return {
    get store() { return store; },
    async init() {
      for (const f of ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js']) await loadScript(BASE + f);
      firebase.initializeApp(cfg);
      auth = firebase.auth(); db = firebase.firestore(); store = FirebaseStore(db);
      await new Promise((resolve) => {
        let first = true;
        auth.onAuthStateChanged(async (fu) => {
          if (settingUp) return;
          const done = (u) => { emit(u); if (first) { first = false; resolve(); } };
          if (!fu) { done(null); return; }
          try {
            const p = await profile(fu.uid);
            if (!p || p.active === false) { await auth.signOut(); return; }
            done(p);
          } catch (e) { done(null); }
        });
      });
    },
    onAuth(cb) { authCb = cb; if (last !== undefined) cb(last); },
    async needsSetup() { return !(await db.collection(C.meta).doc('setup').get()).exists; },
    async setupManager(name, username, pass) {
      settingUp = true;
      try {
        const cred = await auth.createUserWithEmailAndPassword(emailOf(username), pass);
        const b = db.batch();
        b.set(db.collection(C.users).doc(cred.user.uid), { username: username.toLowerCase(), name, role: 'manager', active: true, createdAt: Date.now() });
        b.set(db.collection(C.meta).doc('setup'), { createdAt: Date.now() });
        b.set(db.collection(C.meta).doc('day'), { dayId: newId('d'), startedAt: Date.now(), by: name });
        await b.commit();
        const p = { uid: cred.user.uid, username: username.toLowerCase(), name, role: 'manager', active: true };
        settingUp = false; emit(p); return p;
      } catch (e) { settingUp = false; throw e; }
    },
    async login(username, pass) {
      const cred = await auth.signInWithEmailAndPassword(emailOf(username), pass);
      const p = await profile(cred.user.uid);
      if (!p) { await auth.signOut(); throw new AppError('bad-login'); }
      if (p.active === false) { await auth.signOut(); throw new AppError('inactive'); }
      return p;
    },
    logout() { return auth.signOut(); },
    async createUser(name, username, pass, role, extra) {
      const sec = firebase.initializeApp(cfg, 'sec' + Date.now());
      try {
        const cred = await sec.auth().createUserWithEmailAndPassword(emailOf(username), pass);
        await db.collection(C.users).doc(cred.user.uid).set(Object.assign({ username: username.toLowerCase(), name, role, active: true, createdAt: Date.now() }, extra || {}));
      } finally {
        try { await sec.auth().signOut(); } catch (e) {}
        try { await sec.delete(); } catch (e) {}
      }
    },
    async verifyPassword(pass) {
      const u = auth.currentUser;
      try { await auth.signInWithEmailAndPassword(u.email, pass); } catch (e) { throw new AppError('bad-password'); }
    }
  };
}
/* =====================================================================
   العمليات: كل عملية داخل معاملة (transaction) وتسجّل في سجل اليوم
   (المستخدم + الوقت). النجاح يظهر فقط بعد الحفظ الفعلي.
   ===================================================================== */
ERR['stale-day'] = 'تم بدء يوم جديد من جهاز ثاني. حدّث الصفحة';
ERR['already-setup'] = 'النظام مهيأ من قبل. سجل الدخول';
ERR['forbidden'] = 'ما عندك صلاحية لهذي العملية';
ERR['unreturned'] = 'توجد صواني سفري ما رجعت. أكد بكلمة مرور المدير للمتابعة';

function Ops(S, A, getMe) {
  const need = (...roles) => { const m = getMe(); if (!m || roles.indexOf(m.role) < 0) throw new AppError('forbidden'); return m; };
  const guard = async (t, dayId) => { const d = await t.get(C.meta, 'day'); if (!d || d.dayId !== dayId) throw new AppError('stale-day'); };
  const lg = (t, dayId, me, action, text, x) => t.set(C.log, (x && x.opId) || newId('l'), Object.assign({ dayId, ts: Date.now(), uid: me.uid, name: me.name, action, text }, x && x.f ? x.f : {}));
  const nm = (s) => { s = String(s || '').trim().replace(/\s+/g, ' '); if (!s) throw new AppError('empty-name'); return s.slice(0, 40); };
  const rmBase = (dayId, floorId, roomId, meal) => ({ dayId, floorId, roomId, meal, reqT: 0, reqN: 0, prepT: 0, prepN: 0, delT: 0, delN: 0, retT: 0, status: 'pending', excluded: false, reason: '', note: '' });
  const stamp = (me) => ({ by: me.uid, byName: me.name, ts: Date.now() });

  return {
    /* ---- هيكل المستشفى (المدير) ---- */
    async addFloor(name) {
      const me = need('manager'); name = nm(name);
      await S.tx(async (t) => { const id = newId('f'); t.set(C.floors, id, { name, order: Date.now() }); });
    },
    async renameFloor(id, name) { need('manager'); name = nm(name); await S.tx(async (t) => { t.update(C.floors, id, { name }); }); },
    async deleteFloor(id) {
      need('manager');
      if ((await S.query(C.rooms, [['floorId', '==', id]])).length) throw new AppError('floor-has-rooms');
      await S.tx(async (t) => { t.delete(C.floors, id); });
    },
    async addRoom(floorId, number) {
      need('manager'); number = nm(number); const key = floorId + '_' + roomKeyOf(number);
      await S.tx(async (t) => {
        if (await t.get(C.keys, key)) throw new AppError('dup-room');
        const id = newId('r');
        t.set(C.rooms, id, { floorId, number, key });
        t.set(C.keys, key, { roomId: id });
      });
    },
    async addRooms(floorId, from, to, prefix) {
      need('manager');
      const a = toInt(from), b = toInt(to);
      if (isNaN(a) || isNaN(b) || b < a || b - a > 200) throw new AppError('bad-number');
      let added = 0, skipped = 0;
      for (let n = a; n <= b; n++) {
        try { await this.addRoom(floorId, (prefix || '') + n); added++; } catch (e) { if (e.code === 'dup-room') skipped++; else throw e; }
      }
      return { added, skipped };
    },
    async renameRoom(roomId, number) {
      need('manager'); number = nm(number);
      await S.tx(async (t) => {
        const r = await t.get(C.rooms, roomId); if (!r) throw new AppError('missing');
        const key = r.floorId + '_' + roomKeyOf(number);
        if (key !== r.key) {
          if (await t.get(C.keys, key)) throw new AppError('dup-room');
          t.delete(C.keys, r.key); t.set(C.keys, key, { roomId });
        }
        t.update(C.rooms, roomId, { number, key });
      });
    },
    async deleteRoom(roomId, dayId) {
      need('manager');
      const rms = await S.query(C.rm, [['roomId', '==', roomId]]);
      if (rms.some((x) => x.dayId === dayId && (x.status !== 'pending' || x.prepT || x.prepN || x.delT || x.delN || x.retT))) throw new AppError('room-has-data');
      await S.tx(async (t) => {
        const r = await t.get(C.rooms, roomId); if (!r) return;
        t.delete(C.rooms, roomId); t.delete(C.keys, r.key);
        rms.forEach((x) => t.delete(C.rm, x.id));
      });
    },

    /* ---- المستخدمون ---- */
    async createUser(name, username, pass, role, extra) {
      need('manager'); name = nm(name);
      if (!/^[A-Za-z0-9_.]{3,20}$/.test(username)) throw new AppError('invalid-email');
      if (['manager', 'kitchen', 'distributor'].indexOf(role) < 0) throw new AppError('forbidden');
      await A.createUser(name, username, pass, role, extra);
    },
    async updateUser(uid, patch) {
      const me = need('manager');
      if (uid === me.uid && (patch.active === false || (patch.role && patch.role !== 'manager'))) throw new AppError('self');
      await S.tx(async (t) => { t.update(C.users, uid, patch); });
    },

    /* ---- اليوم ---- */
    async setFloorDay(dayId, floorId, inpatients, leaving) {
      const me = need('manager'); const p = planFloorDay(inpatients, leaving);
      await S.tx(async (t) => {
        await guard(t, dayId);
        t.set(C.fday, fdKey(dayId, floorId), Object.assign({ dayId, floorId }, p, stamp(me)));
        lg(t, dayId, me, 'floorday', 'راقدين ' + p.inpatients + ' / مغادرين ' + p.leaving, { f: { floorId } });
      });
    },
    async setReq(dayId, floorId, roomId, meal, reqT, reqN) {
      const me = need('manager');
      await S.tx(async (t) => {
        await guard(t, dayId);
        const id = rmKey(dayId, roomId, meal), rm = (await t.get(C.rm, id)) || rmBase(dayId, floorId, roomId, meal);
        const p = planReq(rm, reqT, reqN);
        t.set(C.rm, id, Object.assign(rm, p, stamp(me)));
        lg(t, dayId, me, 'req', MEAL_AR[meal] + ': مطلوب سفري ' + reqT + ' / غير سفري ' + reqN, { f: { floorId, roomId, meal } });
      });
    },
    async setExcluded(dayId, floorId, roomId, meal, excluded, reason) {
      const me = need('manager');
      await S.tx(async (t) => {
        await guard(t, dayId);
        const id = rmKey(dayId, roomId, meal), rm = (await t.get(C.rm, id)) || rmBase(dayId, floorId, roomId, meal);
        const v = view(rm);
        if (excluded && (v.status !== 'pending' || v.del > 0)) throw new AppError('has-delivery');
        t.set(C.rm, id, Object.assign(rm, { excluded: !!excluded, reason: excluded ? String(reason || '').slice(0, 80) : '' }, stamp(me)));
        lg(t, dayId, me, excluded ? 'exclude' : 'include', MEAL_AR[meal] + (excluded ? ': استبعاد' + (reason ? ' (' + reason + ')' : '') : ': إرجاع للحساب'), { f: { floorId, roomId, meal } });
      });
    },
    async setPrep(dayId, floorId, roomId, meal, prepT, prepN) {
      const me = need('manager', 'kitchen');
      if (me.role === 'kitchen' && !me.canPrepare) throw new AppError('forbidden');
      await S.tx(async (t) => {
        await guard(t, dayId);
        const id = rmKey(dayId, roomId, meal), rm = await t.get(C.rm, id);
        const p = planPrep(rm, prepT, prepN);
        t.update(C.rm, id, Object.assign(p, stamp(me)));
        lg(t, dayId, me, 'prep', MEAL_AR[meal] + ': جُهّز سفري ' + prepT + ' / غير سفري ' + prepN, { f: { floorId, roomId, meal } });
      });
    },
    async deliver(dayId, floorId, roomId, meal, status, delT, delN, note) {
      const me = need('manager', 'distributor');
      if (me.role === 'distributor' && me.floors && me.floors.length && me.floors.indexOf(floorId) < 0) throw new AppError('forbidden');
      await S.tx(async (t) => {
        await guard(t, dayId);
        const id = rmKey(dayId, roomId, meal), rm = await t.get(C.rm, id);
        const p = planDelivery(rm, status, delT, delN);
        t.update(C.rm, id, Object.assign(p, { note: String(note || '').slice(0, 120) }, stamp(me)));
        lg(t, dayId, me, 'deliver', MEAL_AR[meal] + ': ' + (p.status === 'pending' ? 'تراجع عن الحالة' : STATUS[p.status].label) + (p.delT + p.delN ? ' (سفري ' + p.delT + ' / غير سفري ' + p.delN + ')' : ''), { f: { floorId, roomId, meal } });
      });
    },
    async returnTrays(dayId, floorId, roomId, meal, qty, opId) {
      const me = need('manager', 'distributor');
      opId = opId || newId('l');
      return S.tx(async (t) => {
        await guard(t, dayId);
        if (await t.get(C.log, opId)) return true;            // نفس العملية انحفظت من قبل
        const id = rmKey(dayId, roomId, meal), rm = await t.get(C.rm, id);
        const p = planReturn(rm, qty);
        t.update(C.rm, id, Object.assign(p, stamp(me)));
        lg(t, dayId, me, 'return', MEAL_AR[meal] + ': رجع ' + qty + ' صينية سفري', { opId, f: { floorId, roomId, meal, qty } });
        return true;
      });
    },
    async unreturned(dayId) {
      return (await S.query(C.rm, [['dayId', '==', dayId]])).filter((x) => !x.excluded && view(x).outT > 0);
    },
    async endDay(dayId, hadUnreturned) {
      const me = need('manager');
      const left = await this.unreturned(dayId);
      if (left.length && !hadUnreturned) throw new AppError('unreturned');
      const nd = { dayId: newId('d'), startedAt: Date.now(), by: me.name };
      await S.tx(async (t) => { await guard(t, dayId); t.set(C.meta, 'day', nd); });
      for (const c of [C.rm, C.fday, C.log]) { try { await S.deleteWhere(c, [['dayId', '==', dayId]]); } catch (e) {} }
      return nd;
    }
  };
}
/* =====================================================================
   حالة التطبيق + الاستماع للبيانات + الواجهة العامة
   ===================================================================== */
let S, A, OPS;
const ST = { me: null, day: null, floors: [], rooms: [], users: [], fday: [], rm: [], log: [], rmMap: {}, fdMap: {}, tab: 'dash', meal: defaultMeal(), floor: null, ready: false };
const DRAFT = {};
let unsubs = [], unsubDay = [], pendingRender = false, ctxDay = null;

const natural = (a, b) => normDigits(a).localeCompare(normDigits(b), 'ar', { numeric: true });
const dayId = () => (ST.day ? ST.day.id : null);
const floorName = (id) => { const f = ST.floors.find((x) => x.id === id); return f ? f.name : '—'; };
const roomOf = (id) => ST.rooms.find((x) => x.id === id);
const roomsOf = (fid) => ST.rooms.filter((r) => r.floorId === fid).sort((a, b) => natural(a.number, b.number));
const rmOf = (roomId, meal) => ST.rmMap[rmKey(dayId(), roomId, meal)] || null;
const fdOf = (fid) => ST.fdMap[fdKey(dayId(), fid)] || { inpatients: 0, leaving: 0 };
const mealList = (meal, fid) => ST.rm.filter((x) => x.meal === meal && (!fid || x.floorId === fid) && roomOf(x.roomId));
const myFloors = () => {
  const all = ST.floors;
  if (ST.me && ST.me.role === 'distributor' && ST.me.floors && ST.me.floors.length) return all.filter((f) => ST.me.floors.indexOf(f.id) >= 0);
  return all;
};
const dv = (key, v) => (DRAFT[key] !== undefined ? DRAFT[key] : v);
const numIn = (key, v, extra) => '<input class="num" inputmode="numeric" data-d="' + key + '" value="' + esc(dv(key, v)) + '" ' + (extra || '') + ' autocomplete="off">';

function stopAll() { unsubs.forEach((f) => f()); unsubs = []; unsubDay.forEach((f) => f()); unsubDay = []; }
function listenDay() {
  unsubDay.forEach((f) => f()); unsubDay = [];
  const d = dayId(); if (!d) return;
  unsubDay.push(S.listen(C.rm, [['dayId', '==', d]], (l) => { ST.rm = l; ST.rmMap = {}; l.forEach((x) => { ST.rmMap[x.id] = x; }); safeRender(); }));
  unsubDay.push(S.listen(C.fday, [['dayId', '==', d]], (l) => { ST.fday = l; ST.fdMap = {}; l.forEach((x) => { ST.fdMap[x.id] = x; }); safeRender(); }));
  unsubDay.push(S.listen(C.log, [['dayId', '==', d]], (l) => { ST.log = l.sort((a, b) => b.ts - a.ts); safeRender(); }));
}
function startListeners() {
  stopAll();
  unsubs.push(S.listen(C.floors, [], (l) => { ST.floors = l.sort((a, b) => a.order - b.order); if (!ST.floor || !ST.floors.some((f) => f.id === ST.floor)) ST.floor = ST.floors[0] ? ST.floors[0].id : null; safeRender(); }));
  unsubs.push(S.listen(C.rooms, [], (l) => { ST.rooms = l; safeRender(); }));
  unsubs.push(S.listen(C.meta, [], (l) => {
    const m = l.find((x) => x.id === 'day'), d = m ? { id: m.dayId, startedAt: m.startedAt, by: m.by } : null;
    const changed = (d && d.id) !== (ST.day && ST.day.id);
    ST.day = d || null;
    if (changed) { Object.keys(DRAFT).forEach((k) => delete DRAFT[k]); ST.rm = []; ST.rmMap = {}; ST.fday = []; ST.fdMap = {}; ST.log = []; listenDay(); }
    safeRender();
  }));
  if (ST.me.role === 'manager') unsubs.push(S.listen(C.users, [], (l) => { ST.users = l; safeRender(); }));
}

function safeRender() {
  const a = document.activeElement;
  if (a && a.matches && a.matches('input,textarea,select') && $('app').contains(a) && !$('sheet').contains(a)) { pendingRender = true; return; }
  pendingRender = false; render();
}
const TABS = {
  manager: [['dash', 'اللوحة'], ['today', 'اليوم'], ['setup', 'الطوابق والغرف'], ['reports', 'التقارير'], ['users', 'المستخدمون'], ['log', 'السجل']],
  kitchen: [['kitchen', 'التحضير'], ['reports', 'التقارير'], ['log', 'السجل']],
  distributor: [['dist', 'التوزيع'], ['unret', 'سفري لم يرجع']]
};
function render() {
  const app = $('app');
  if (!ST.ready) { app.innerHTML = '<div class="center muted">جاري التحميل...</div>'; return; }
  if (!ST.me) { renderLogin(); return; }
  const tabs = TABS[ST.me.role];
  if (!tabs.some((t) => t[0] === ST.tab)) ST.tab = tabs[0][0];
  let h = '<header class="top"><div class="grow"><b>وجبات المستشفى</b><div class="muted sm">' + esc(ST.me.name) + ' · ' + ROLE_AR[ST.me.role] + '</div></div>' +
    '<div class="clock sm muted" id="clock"></div><button class="btn" type="button" id="logout">خروج</button></header>';
  h += '<nav class="tabs" id="tabs">' + tabs.map((t) => '<button type="button" class="tab' + (ST.tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>').join('') + '</nav>';
  if (!DEMO) h += '';
  else h += '<div class="demo">وضع تجريبي: البيانات على هذا الجهاز فقط. اربط Firebase من config.js</div>';
  h += '<main id="main">' + (VIEWS[ST.tab] ? VIEWS[ST.tab]() : '') + '</main>';
  app.innerHTML = h;
  tickClock();
}
const VIEWS = {};
function tickClock() { const c = $('clock'); if (c) c.textContent = fmtTime(Date.now()); }
setInterval(tickClock, 20000);

/* ---------- تسجيل الدخول ---------- */
let loginMode = null;
async function renderLogin() {
  const setup = loginMode === null ? await A.needsSetup().catch(() => false) : loginMode === 'setup';
  loginMode = setup ? 'setup' : 'login';
  $('app').innerHTML = '<div class="login"><div class="logo">🍽️</div><h1>إدارة وجبات المستشفى</h1>' +
    (setup ? '<p class="muted">أول مرة: سوّ حساب المدير</p><label>الاسم<input id="lName" autocomplete="off"></label>' : '') +
    '<label>اسم المستخدم<input id="lUser" autocapitalize="none" autocomplete="username" dir="ltr"></label>' +
    '<label>كلمة المرور<input id="lPass" type="password" autocomplete="current-password" dir="ltr"></label>' +
    '<button class="btn primary big" type="button" id="lGo">' + (setup ? 'إنشاء حساب المدير' : 'دخول') + '</button>' +
    (DEMO ? '<p class="demo">وضع تجريبي: البيانات على هذا الجهاز فقط</p>' : '') + '</div>';
  const go = async () => {
    const u = $('lUser').value.trim(), p = $('lPass').value;
    if (!/^[A-Za-z0-9_.]{3,20}$/.test(u)) return toast('اسم المستخدم حروف إنجليزية وأرقام (٣ إلى ٢٠)', 'bad');
    if (setup) {
      const n = $('lName').value.trim(); if (!n) return toast('اكتب الاسم', 'bad');
      if (p.length < 6) return toast(ERR['weak-password'], 'bad');
      await run($('lGo'), () => A.setupManager(n, u, p), 'تم إنشاء الحساب');
    } else await run($('lGo'), () => A.login(u, p));
  };
  $('lGo').addEventListener('click', go);
  $('lPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
}

/* ---------- أحداث عامة ---------- */
document.addEventListener('input', (e) => { const t = e.target; if (t.dataset && t.dataset.d) DRAFT[t.dataset.d] = t.value; });
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-tab]');
  if (t) { ST.tab = t.dataset.tab; render(); window.scrollTo(0, 0); return; }
  if (e.target.id === 'logout') { stopAll(); A.logout(); }
  const m = e.target.closest('[data-meal]'); if (m) { ST.meal = m.dataset.meal; render(); return; }
  const f = e.target.closest('[data-floor]'); if (f) { ST.floor = f.dataset.floor; render(); return; }
});
document.addEventListener('focusout', () => { setTimeout(() => { const a = document.activeElement; if (pendingRender && !(a && a.matches && a.matches('input,textarea,select'))) { /* يتحدث عند أول تحديث/ضغطة */ } }, 0); });
window.addEventListener('online', () => toast('رجع الاتصال', 'ok'));
window.addEventListener('offline', () => toast(ERR.offline, 'bad'));

/* ---------- مكونات صغيرة ---------- */
const mealTabs = () => '<div class="chips">' + MEALS.map((m) => '<button type="button" class="chip' + (ST.meal === m ? ' on' : '') + '" data-meal="' + m + '">' + MEAL_AR[m] + '</button>').join('') + '</div>';
const floorChips = (list) => '<div class="chips">' + list.map((f) => '<button type="button" class="chip' + (ST.floor === f.id ? ' on' : '') + '" data-floor="' + f.id + '">' + esc(f.name) + '</button>').join('') + '</div>';
const badge = (st) => '<span class="badge ' + STATUS[st].cls + '">' + STATUS[st].label + '</span>';
const stat = (l, v, c) => '<div class="stat ' + (c || '') + '"><div class="sv">' + v + '</div><div class="sl">' + l + '</div></div>';
function totalsCards(t) {
  return '<div class="stats">' + stat('المطلوب', t.req) + stat('المجهز', t.prep) + stat('الموزع', t.del) + stat('المستلم', t.recv, 'okc') + stat('المتبقي', t.rem, t.rem ? 'warnc' : '') + stat('سفري لم يرجع', t.outT, t.outT ? 'badc' : '') + '</div>';
}
/* =====================================================================
   واجهة المدير: اللوحة، اليوم، الطوابق والغرف، المستخدمون، السجل
   ===================================================================== */
const allCounted = (meal, fid) => sum(mealList(meal, fid));

function unreturnedList() {
  return ST.rm.filter((x) => !x.excluded && roomOf(x.roomId) && view(x).outT > 0)
    .sort((a, b) => natural(floorName(a.floorId) + roomOf(a.roomId).number, floorName(b.floorId) + roomOf(b.roomId).number));
}
const outAlert = () => {
  const l = unreturnedList(); if (!l.length) return '';
  const n = l.reduce((s, x) => s + view(x).outT, 0);
  return '<div class="alert">⚠ يوجد ' + n + ' صينية سفري ما رجعت (' + l.length + ' سجل)</div>';
};

VIEWS.dash = () => {
  if (!ST.floors.length) return '<div class="empty">ابدأ بإضافة الطوابق والغرف من تبويب «الطوابق والغرف»</div>';
  let h = outAlert();
  h += '<h3>كل الوجبات</h3><div class="scroll"><table><thead><tr><th>الوجبة</th><th>المطلوب</th><th>المجهز</th><th>الموزع</th><th>المستلم</th><th>المتبقي</th><th>سفري لم يرجع</th></tr></thead><tbody>';
  MEALS.forEach((m) => { const t = allCounted(m); h += '<tr><td><b>' + MEAL_AR[m] + '</b></td><td>' + t.req + '</td><td>' + t.prep + '</td><td>' + t.del + '</td><td>' + t.recv + '</td><td>' + t.rem + '</td><td>' + t.outT + '</td></tr>'; });
  h += '</tbody></table></div>';
  h += '<h3>تفاصيل وجبة</h3>' + mealTabs();
  const t = allCounted(ST.meal);
  h += totalsCards(t);
  h += '<div class="stats">' + stat('سفري مطلوب', t.reqT) + stat('سفري موزع', t.delT) + stat('سفري راجع', t.retT) + stat('غير سفري مطلوب', t.reqN) + stat('غير سفري موزع', t.delN) + '</div>';
  h += '<div class="scroll"><table><thead><tr><th>الطابق</th><th>راقدين</th><th>مغادرين</th><th>المطلوب</th><th>المجهز</th><th>الموزع</th><th>المتبقي</th><th>التقدم</th></tr></thead><tbody>';
  ST.floors.forEach((f) => {
    const d = fdOf(f.id), s = allCounted(ST.meal, f.id), p = s.req ? Math.round((s.del / s.req) * 100) : 0;
    h += '<tr><td><b>' + esc(f.name) + '</b></td><td>' + d.inpatients + '</td><td>' + d.leaving + '</td><td>' + s.req + '</td><td>' + s.prep + '</td><td>' + s.del + '</td><td>' + s.rem + '</td><td><div class="bar"><i style="width:' + p + '%"></i></div><span class="sm muted">' + p + '%</span></td></tr>';
  });
  h += '</tbody></table></div>';
  const list = mealList(ST.meal).filter((x) => !x.excluded && view(x).req > 0);
  const room = (x) => floorName(x.floorId) + ' / ' + roomOf(x.roomId).number;
  const nr = list.filter((x) => ['full', 'partial'].indexOf(x.status) < 0), pa = list.filter((x) => x.status === 'partial');
  h += '<h3>غرف لم تستلم (' + nr.length + ')</h3><div class="pills">' + (nr.map((x) => '<span class="pill">' + esc(room(x)) + ' · ' + STATUS[view(x).status].label + '</span>').join('') || '<span class="muted">ماكو</span>') + '</div>';
  h += '<h3>استلام جزئي (' + pa.length + ')</h3><div class="pills">' + (pa.map((x) => '<span class="pill">' + esc(room(x)) + ' · ' + view(x).del + ' من ' + view(x).req + '</span>').join('') || '<span class="muted">ماكو</span>') + '</div>';
  h += '<div class="endday"><button class="btn danger fill big" type="button" id="endDay">إنهاء العمل وبدء يوم جديد</button><div class="muted sm">بداية اليوم الحالي: ' + (ST.day ? fmtDT(ST.day.startedAt) : '') + '</div></div>';
  return h;
};

VIEWS.today = () => {
  if (!ST.floors.length) return '<div class="empty">أضف الطوابق والغرف أول</div>';
  const fid = ST.floor, rooms = roomsOf(fid), d = fdOf(fid);
  let h = floorChips(ST.floors);
  h += '<div class="card"><h3>بيانات الطابق اليوم (معلومات إدارية فقط)</h3><div class="grid2"><label>الراقدين حالياً' + numIn('inp' + fid, d.inpatients) + '</label><label>المغادرين قبل الغداء' + numIn('lv' + fid, d.leaving) + '</label></div><button class="btn primary" type="button" id="saveFd">حفظ</button>' +
    (d.byName ? '<div class="muted sm">آخر تعديل: ' + esc(d.byName) + ' · ' + fmtTime(d.ts) + '</div>' : '') + '</div>';
  h += '<h3>كميات الوجبات (تُدخل يدوياً)</h3>' + mealTabs();
  h += '<div class="card"><b>تطبيق كمية على كل غرف الطابق</b><div class="grid2"><label>سفري' + numIn('bT', '0') + '</label><label>غير سفري' + numIn('bN', '0') + '</label></div><button class="btn" type="button" id="bulkReq">تطبيق على الغرف غير المستبعدة</button></div>';
  h += '<input class="search" id="roomSearch" placeholder="بحث عن غرفة" data-d="rs" value="' + esc(dv('rs', '')) + '">';
  const q = normDigits(dv('rs', '')).trim();
  const t = allCounted(ST.meal, fid);
  h += '<div class="muted sm">مجموع ' + MEAL_AR[ST.meal] + ' لهذا الطابق: ' + t.req + ' (سفري ' + t.reqT + ' / غير سفري ' + t.reqN + ')</div>';
  h += '<div class="rooms">';
  rooms.filter((r) => !q || normDigits(r.number).indexOf(q) >= 0).forEach((r) => {
    const rm = rmOf(r.id, ST.meal), v = view(rm), locked = v.status !== 'pending', k = r.id + ST.meal;
    h += '<div class="room' + (v.excluded ? ' ex' : '') + '"><div class="rh"><b>غرفة ' + esc(r.number) + '</b>' + (v.excluded ? '<span class="badge plain">مستبعدة' + (v.reason ? ': ' + esc(v.reason) : '') + '</span>' : badge(v.status)) + '</div>';
    if (!v.excluded) h += '<div class="grid2"><label>سفري' + numIn('T' + k, v.reqT, locked ? 'disabled' : '') + '</label><label>غير سفري' + numIn('N' + k, v.reqN, locked ? 'disabled' : '') + '</label></div>';
    h += '<div class="row">' + (!v.excluded && !locked ? '<button class="btn primary grow" type="button" data-save="' + r.id + '">حفظ</button>' : '') +
      '<button class="btn grow" type="button" data-ex="' + r.id + '">' + (v.excluded ? 'إعادة التفعيل' : 'الغرفة لا تريد ' + MEAL_AR[ST.meal]) + '</button></div></div>';
  });
  h += '</div>';
  if (!rooms.length) h += '<div class="empty">ماكو غرف بهذا الطابق</div>';
  return h;
};

VIEWS.setup = () => {
  let h = '<div class="card"><h3>إضافة طابق</h3><div class="row"><input class="grow" data-d="nf" id="nf" value="' + esc(dv('nf', '')) + '" placeholder="اسم الطابق"><button class="btn primary" type="button" id="addFloor">إضافة</button></div></div>';
  ST.floors.forEach((f) => {
    const rooms = roomsOf(f.id);
    h += '<div class="card"><div class="row"><h3 class="grow">' + esc(f.name) + ' <span class="muted sm">(' + rooms.length + ' غرفة)</span></h3><button class="btn" type="button" data-rf="' + f.id + '">تعديل</button><button class="btn danger" type="button" data-df="' + f.id + '">حذف</button></div>' +
      '<div class="pills">' + rooms.map((r) => '<button type="button" class="pill btnp" data-room="' + r.id + '">' + esc(r.number) + '</button>').join('') + '</div>' +
      '<div class="row"><input class="grow" id="nr' + f.id + '" data-d="nr' + f.id + '" value="' + esc(dv('nr' + f.id, '')) + '" placeholder="رقم الغرفة"><button class="btn primary" type="button" data-ar="' + f.id + '">إضافة غرفة</button></div>' +
      '<details><summary>إضافة عدة غرف دفعة وحدة</summary><div class="grid3"><label>من' + numIn('rf' + f.id, '') + '</label><label>إلى' + numIn('rt' + f.id, '') + '</label><label>بادئة (اختياري)<input data-d="rp' + f.id + '" value="' + esc(dv('rp' + f.id, '')) + '"></label></div><button class="btn" type="button" data-arr="' + f.id + '">إضافة المدى</button></details></div>';
  });
  if (!ST.floors.length) h += '<div class="empty">ماكو طوابق. اكتب اسم أول طابق وأضفه</div>';
  return h;
};

VIEWS.users = () => {
  let h = '<button class="btn primary big" type="button" id="newUser">+ مستخدم جديد</button>';
  h += '<div class="rooms">' + ST.users.sort((a, b) => a.createdAt - b.createdAt).map((u) =>
    '<div class="room' + (u.active === false ? ' ex' : '') + '"><div class="rh"><b>' + esc(u.name) + '</b><span class="badge plain">' + ROLE_AR[u.role] + '</span></div><div class="muted sm" dir="ltr">' + esc(u.username) + '</div>' +
    (u.role === 'distributor' ? '<div class="sm">الطوابق: ' + (u.floors && u.floors.length ? u.floors.map(floorName).map(esc).join('، ') : 'كل الطوابق') + '</div>' : '') +
    (u.role === 'kitchen' ? '<div class="sm">تحديث التجهيز: ' + (u.canPrepare ? 'مسموح' : 'غير مسموح') + '</div>' : '') +
    '<button class="btn" type="button" data-eu="' + u.id + '">تعديل / ' + (u.active === false ? 'تفعيل' : 'إيقاف') + '</button></div>').join('') + '</div>';
  return h;
};

VIEWS.log = () => {
  if (!ST.log.length) return '<div class="empty">ماكو عمليات بعد</div>';
  return '<div class="muted sm">سجل عمليات اليوم الحالي</div><div class="logs">' + ST.log.slice(0, 300).map((l) => {
    const r = l.roomId ? roomOf(l.roomId) : null;
    return '<div class="lg"><div><b>' + esc(l.name) + '</b> · ' + fmtTime(l.ts) + '</div><div>' + (l.floorId ? esc(floorName(l.floorId)) : '') + (r ? ' / غرفة ' + esc(r.number) : '') + ' — ' + esc(l.text) + '</div></div>';
  }).join('') + '</div>';
};

/* ---------- أحداث المدير ---------- */
const ask = (title, label, val) => new Promise((res) => {
  $('cfBody').innerHTML = '<h3>' + esc(title) + '</h3><label>' + esc(label) + '<input id="askIn" value="' + esc(val || '') + '"></label><div class="row"><button class="btn primary grow" id="askOk" type="button">حفظ</button><button class="btn grow" id="askNo" type="button">إلغاء</button></div>';
  $('confirm').hidden = false;
  const d = (v) => { $('confirm').hidden = true; $('cfBody').innerHTML = ''; res(v); };
  $('askOk').onclick = () => d($('askIn').value); $('askNo').onclick = () => d(null);
});

document.addEventListener('click', async (e) => {
  if (!ST.me || ST.me.role !== 'manager') return;
  const el = e.target.closest('button'); if (!el) return;
  const fid = ST.floor, d = dayId();
  if (el.id === 'saveFd') {
    const ok = await run(el, () => OPS.setFloorDay(d, fid, toInt(dv('inp' + fid, fdOf(fid).inpatients)), toInt(dv('lv' + fid, fdOf(fid).leaving))), 'تم الحفظ');
    if (ok) { delete DRAFT['inp' + fid]; delete DRAFT['lv' + fid]; render(); }
  } else if (el.dataset.save) {
    const rid = el.dataset.save, k = rid + ST.meal, rm = rmOf(rid, ST.meal), v = view(rm);
    const ok = await run(el, () => OPS.setReq(d, fid, rid, ST.meal, toInt(dv('T' + k, v.reqT)), toInt(dv('N' + k, v.reqN))), 'تم حفظ الكمية');
    if (ok) { delete DRAFT['T' + k]; delete DRAFT['N' + k]; render(); }
  } else if (el.id === 'bulkReq') {
    const T = toInt(dv('bT', 0)), N = toInt(dv('bN', 0));
    if (isNaN(T) || isNaN(N)) return toast(ERR['bad-number'], 'bad');
    if (!(await confirmBox({ title: 'تطبيق على كل الغرف', text: 'سفري ' + T + ' وغير سفري ' + N + ' لكل غرفة غير مستبعدة ولم يُسجل لها تسليم، بطابق ' + esc(floorName(fid)) + ' (' + MEAL_AR[ST.meal] + ').', ok: 'تطبيق' }))) return;
    await run(el, async () => {
      let n = 0;
      for (const r of roomsOf(fid)) { const v = view(rmOf(r.id, ST.meal)); if (v.excluded || v.status !== 'pending') continue; await OPS.setReq(d, fid, r.id, ST.meal, T, N); n++; }
      toast('تم تطبيق الكمية على ' + n + ' غرفة', 'ok');
    });
  } else if (el.dataset.ex) {
    const rid = el.dataset.ex, v = view(rmOf(rid, ST.meal));
    if (v.excluded) { await run(el, () => OPS.setExcluded(d, fid, rid, ST.meal, false, ''), 'أُعيدت الغرفة للحساب'); return; }
    const r = await ask('استبعاد غرفة ' + roomOf(rid).number + ' من ' + MEAL_AR[ST.meal], 'السبب (اختياري)', '');
    if (r !== null) await run(el, () => OPS.setExcluded(d, fid, rid, ST.meal, true, r.trim()), 'تم الاستبعاد');
  } else if (el.id === 'addFloor') {
    const ok = await run(el, () => OPS.addFloor(dv('nf', '')), 'تمت إضافة الطابق'); if (ok) { delete DRAFT.nf; render(); }
  } else if (el.dataset.rf) {
    const n = await ask('تعديل اسم الطابق', 'الاسم', floorName(el.dataset.rf)); if (n !== null) await run(el, () => OPS.renameFloor(el.dataset.rf, n), 'تم التعديل');
  } else if (el.dataset.df) {
    if (await confirmBox({ title: 'حذف طابق', text: 'حذف «' + esc(floorName(el.dataset.df)) + '»؟ لا يُحذف إذا فيه غرف.', ok: 'حذف', danger: true })) await run(el, () => OPS.deleteFloor(el.dataset.df), 'تم الحذف');
  } else if (el.dataset.ar) {
    const f = el.dataset.ar, ok = await run(el, () => OPS.addRoom(f, dv('nr' + f, '')), 'تمت إضافة الغرفة'); if (ok) { delete DRAFT['nr' + f]; render(); }
  } else if (el.dataset.arr) {
    const f = el.dataset.arr;
    const r = await run(el, () => OPS.addRooms(f, dv('rf' + f, ''), dv('rt' + f, ''), dv('rp' + f, '')));
    if (r && r.added !== undefined) { toast('أُضيفت ' + r.added + ' غرفة' + (r.skipped ? ' (تخطي ' + r.skipped + ' مكررة)' : ''), 'ok'); ['rf', 'rt', 'rp'].forEach((p) => delete DRAFT[p + f]); render(); }
  } else if (el.dataset.room) {
    const r = roomOf(el.dataset.room); if (!r) return;
    openSheet(sheetHead('غرفة ' + r.number) + '<div class="row"><button class="btn grow" id="rrn" type="button">تغيير الرقم</button><button class="btn danger grow" id="rrd" type="button">حذف الغرفة</button></div>'); wireSheet();
    $('rrn').onclick = async () => { const n = await ask('رقم الغرفة', 'الرقم', r.number); if (n !== null && (await run($('rrn'), () => OPS.renameRoom(r.id, n), 'تم التعديل'))) closeSheet(); };
    $('rrd').onclick = async () => { if (await confirmBox({ title: 'حذف الغرفة ' + r.number, text: 'تنحذف الغرفة نهائياً.', ok: 'حذف', danger: true }) && (await run($('rrd'), () => OPS.deleteRoom(r.id, d), 'تم الحذف'))) closeSheet(); };
  } else if (el.id === 'newUser' || el.dataset.eu) userSheet(el.dataset.eu);
  else if (el.id === 'endDay') endDaySheet();
});

function userSheet(uid) {
  const u = uid ? ST.users.find((x) => x.id === uid) : null;
  const fl = (u && u.floors) || [];
  openSheet(sheetHead(u ? 'تعديل مستخدم' : 'مستخدم جديد') +
    '<label>الاسم<input id="uN" value="' + esc(u ? u.name : '') + '"></label>' +
    (u ? '<div class="muted sm" dir="ltr">' + esc(u.username) + '</div>' : '<label>اسم المستخدم (إنجليزي)<input id="uU" dir="ltr" autocapitalize="none"></label><label>كلمة المرور<input id="uP" dir="ltr"></label>') +
    '<label>الدور<select id="uR"' + (u ? ' disabled' : '') + '>' + Object.keys(ROLE_AR).map((r) => '<option value="' + r + '"' + (u && u.role === r ? ' selected' : '') + '>' + ROLE_AR[r] + '</option>').join('') + '</select></label>' +
    '<label class="chk"><input type="checkbox" id="uC"' + (u && u.canPrepare ? ' checked' : '') + '> يسمح لموظف المطبخ بتحديث التجهيز</label>' +
    '<div class="muted sm">طوابق عامل التوزيع (بدون اختيار = كل الطوابق)</div><div class="pills">' + ST.floors.map((f) => '<label class="pill"><input type="checkbox" class="uF" value="' + f.id + '"' + (fl.indexOf(f.id) >= 0 ? ' checked' : '') + '> ' + esc(f.name) + '</label>').join('') + '</div>' +
    '<button class="btn primary big" id="uSave" type="button">حفظ</button>' + (u ? '<button class="btn ' + (u.active === false ? '' : 'danger') + ' big" id="uAct" type="button">' + (u.active === false ? 'تفعيل الحساب' : 'إيقاف الحساب') + '</button>' : '')); wireSheet();
  const floors = () => Array.prototype.filter.call(document.querySelectorAll('.uF'), (c) => c.checked).map((c) => c.value);
  $('uSave').onclick = async () => {
    const name = $('uN').value, extra = { floors: floors(), canPrepare: $('uC').checked };
    const ok = await run($('uSave'), () => (u ? OPS.updateUser(u.id, Object.assign({ name: name.trim() }, extra)) : OPS.createUser(name, $('uU').value.trim(), $('uP').value, $('uR').value, extra)), u ? 'تم الحفظ' : 'تم إنشاء الحساب');
    if (ok) closeSheet();
  };
  if (u) $('uAct').onclick = async () => { if (await run($('uAct'), () => OPS.updateUser(u.id, { active: u.active === false }), 'تم')) closeSheet(); };
}

function endDaySheet() {
  const l = unreturnedList(), n = l.reduce((s, x) => s + view(x).outT, 0);
  openSheet(sheetHead('إنهاء العمل وبدء يوم جديد') +
    '<div class="alert">سيتم مسح بيانات اليوم: أعداد المرضى، الكميات، التوزيع، الاستلام، الإرجاع، الاستبعادات والسجل. الطوابق والغرف والمستخدمين تبقى.</div>' +
    (n ? '<div class="alert bad">⚠ ' + n + ' صينية سفري لم ترجع:<br>' + l.slice(0, 15).map((x) => esc(floorName(x.floorId)) + ' / ' + esc(roomOf(x.roomId).number) + ' (' + MEAL_AR[x.meal] + '): ' + view(x).outT).join('<br>') + (l.length > 15 ? '<br>...' : '') + '</div>' +
      '<label>اكتب كلمة مرورك لتأكيد المتابعة رغم ذلك<input type="password" id="edP" dir="ltr"></label>' : '') +
    '<button class="btn danger fill big" id="edGo" type="button">تأكيد إنهاء اليوم</button>'); wireSheet();
  $('edGo').onclick = async () => {
    const ok = await run($('edGo'), async () => {
      if (n) await A.verifyPassword($('edP').value);
      await OPS.endDay(dayId(), !!n);
    }, 'بدأ يوم جديد');
    if (ok) { closeSheet(); ST.tab = 'dash'; render(); }
  };
}
/* =====================================================================
   واجهة المطبخ وواجهة عامل التوزيع
   ===================================================================== */
const canPrep = () => ST.me && (ST.me.role === 'manager' || (ST.me.role === 'kitchen' && ST.me.canPrepare));

VIEWS.kitchen = () => {
  if (!ST.floors.length) return '<div class="empty">ماكو طوابق بعد</div>';
  let h = mealTabs() + totalsCards(allCounted(ST.meal)) + floorChips(ST.floors);
  const fid = ST.floor, t = allCounted(ST.meal, fid);
  h += '<div class="card"><div class="row"><h3 class="grow">' + esc(floorName(fid)) + ' · ' + MEAL_AR[ST.meal] + '</h3></div>' +
    '<div class="stats">' + stat('سفري', t.reqT) + stat('غير سفري', t.reqN) + stat('المجموع', t.req) + stat('جُهّز', t.prep) + '</div>' +
    '<div class="row"><button class="btn" type="button" id="prFloor">طباعة كشف الطابق</button><button class="btn" type="button" id="prSlips">طباعة قسائم الغرف</button></div></div>';
  h += '<input class="search" data-d="rs" placeholder="بحث عن غرفة" value="' + esc(dv('rs', '')) + '">';
  const q = normDigits(dv('rs', '')).trim();
  h += '<div class="rooms">';
  roomsOf(fid).filter((r) => !q || normDigits(r.number).indexOf(q) >= 0).forEach((r) => {
    const v = view(rmOf(r.id, ST.meal)), k = 'p' + r.id + ST.meal;
    if (v.excluded) { h += '<div class="room ex"><div class="rh"><b>غرفة ' + esc(r.number) + '</b><span class="badge plain">مستبعدة' + (v.reason ? ': ' + esc(v.reason) : '') + '</span></div></div>'; return; }
    h += '<div class="room"><div class="rh"><b>غرفة ' + esc(r.number) + '</b><span class="sm">مطلوب ' + v.req + ' (سفري ' + v.reqT + ' / غير سفري ' + v.reqN + ')</span></div>';
    if (v.req > 0 && canPrep()) h += '<div class="grid2"><label>جُهّز سفري' + numIn('T' + k, v.prepT) + '</label><label>جُهّز غير سفري' + numIn('N' + k, v.prepN) + '</label></div><div class="row"><button class="btn primary grow" type="button" data-prep="' + r.id + '">حفظ التجهيز</button><button class="btn grow" type="button" data-prepall="' + r.id + '">جُهّز الكل</button></div>';
    else h += '<div class="sm muted">جُهّز: سفري ' + v.prepT + ' / غير سفري ' + v.prepN + '</div>';
    h += '</div>';
  });
  return h + '</div>';
};

document.addEventListener('click', async (e) => {
  if (!ST.me || ['kitchen', 'manager'].indexOf(ST.me.role) < 0) return;
  const el = e.target.closest('button'); if (!el) return;
  const fid = ST.floor, d = dayId();
  if (el.dataset.prep || el.dataset.prepall) {
    const rid = el.dataset.prep || el.dataset.prepall, v = view(rmOf(rid, ST.meal)), k = 'p' + rid + ST.meal;
    const T = el.dataset.prepall ? v.reqT : toInt(dv('T' + k, v.prepT)), N = el.dataset.prepall ? v.reqN : toInt(dv('N' + k, v.prepN));
    const ok = await run(el, () => OPS.setPrep(d, fid, rid, ST.meal, T, N), 'تم حفظ التجهيز');
    if (ok) { delete DRAFT['T' + k]; delete DRAFT['N' + k]; render(); }
  } else if (el.id === 'prFloor') printFloorSheet(fid, ST.meal);
  else if (el.id === 'prSlips') printSlips(fid, ST.meal);
});

/* ---------- واجهة عامل التوزيع ---------- */
VIEWS.dist = () => {
  const fl = myFloors();
  if (!fl.length) return '<div class="empty">ماكو طوابق مخصصة لك</div>';
  if (!fl.some((f) => f.id === ST.floor)) ST.floor = fl[0].id;
  let h = mealTabs() + floorChips(fl) + outAlert();
  h += '<input class="search" data-d="rs" placeholder="بحث عن غرفة" value="' + esc(dv('rs', '')) + '">';
  const q = normDigits(dv('rs', '')).trim(), t = allCounted(ST.meal, ST.floor);
  h += '<div class="muted sm">المطلوب ' + t.req + ' · الموزع ' + t.del + ' · المتبقي ' + t.rem + '</div><div class="rooms">';
  roomsOf(ST.floor).filter((r) => !q || normDigits(r.number).indexOf(q) >= 0).forEach((r) => {
    const v = view(rmOf(r.id, ST.meal)), rm = rmOf(r.id, ST.meal);
    h += '<div class="room big' + (v.excluded ? ' ex' : '') + '"><div class="rh"><b class="rn">غرفة ' + esc(r.number) + '</b>' + (v.excluded ? '<span class="badge plain">مستبعدة</span>' : badge(v.status)) + '</div>';
    if (v.excluded) h += '<div class="sm muted">الغرفة لا تريد هذه الوجبة' + (v.reason ? ': ' + esc(v.reason) : '') + '</div>';
    else if (v.req <= 0) h += '<div class="sm muted">ما انحددت كمية لهذي الغرفة</div>';
    else {
      h += '<div class="qty"><span>مطلوب <b>' + v.req + '</b></span><span>سفري <b>' + v.reqT + '</b></span><span>غير سفري <b>' + v.reqN + '</b></span><span>مسلّم <b>' + v.del + '</b></span><span>متبقي <b>' + v.rem + '</b></span></div>';
      if (v.status === 'pending') h += '<div class="row"><button class="btn ok big grow" type="button" data-full="' + r.id + '">استلام كامل</button><button class="btn big grow" type="button" data-dl="' + r.id + '">حالة أخرى</button></div>';
      else h += '<div class="sm muted">' + esc(rm.byName || '') + ' · ' + fmtTime(rm.ts) + (v.note ? ' · ' + esc(v.note) : '') + '</div><button class="btn big" type="button" data-dl="' + r.id + '">تعديل الحالة</button>';
      if (v.delT > 0) h += '<div class="trays' + (v.outT ? ' warn' : '') + '">سفري: مسلّم ' + v.delT + ' · راجع ' + v.retT + ' · لم يرجع <b>' + v.outT + '</b>' + (v.outT ? ' <button class="btn" type="button" data-ret="' + r.id + '">تسجيل إرجاع</button>' : ' ✓') + '</div>';
    }
    h += '</div>';
  });
  return h + '</div>';
};

VIEWS.unret = () => {
  const l = unreturnedList().filter((x) => myFloors().some((f) => f.id === x.floorId));
  if (!l.length) return '<div class="empty">✓ كل الصواني السفري رجعت</div>';
  return '<div class="rooms">' + l.map((x) => { const v = view(x); return '<div class="room big"><div class="rh"><b>' + esc(floorName(x.floorId)) + ' / غرفة ' + esc(roomOf(x.roomId).number) + '</b><span class="badge warn">' + MEAL_AR[x.meal] + '</span></div><div class="trays warn">لم يرجع <b>' + v.outT + '</b> من ' + v.delT + ' <button class="btn" type="button" data-ret="' + x.id + '" data-u="1">تسجيل إرجاع</button></div></div>'; }).join('') + '</div>';
};

document.addEventListener('click', async (e) => {
  if (!ST.me || ['distributor', 'manager'].indexOf(ST.me.role) < 0) return;
  const el = e.target.closest('button'); if (!el) return;
  if (el.dataset.full) await run(el, () => OPS.deliver(dayId(), ST.floor, el.dataset.full, ST.meal, 'full', 0, 0, ''), 'تم تسجيل الاستلام الكامل');
  else if (el.dataset.dl) deliverSheet(ST.floor, el.dataset.dl, ST.meal);
  else if (el.dataset.ret) {
    let rm = ST.rmMap[el.dataset.ret];                       // من قائمة غير المرجعة (معرّف السجل)
    if (rm) returnSheet(rm.floorId, rm.roomId, rm.meal); else returnSheet(ST.floor, el.dataset.ret, ST.meal);
  }
});

function deliverSheet(fid, rid, meal) {
  const r = roomOf(rid), rm = rmOf(rid, meal), v = view(rm);
  const sb = (st, lab) => '<button class="btn big' + (v.status === st ? ' primary' : '') + '" type="button" data-st="' + st + '">' + lab + '</button>';
  openSheet(sheetHead('غرفة ' + r.number + ' · ' + MEAL_AR[meal]) +
    '<div class="qty"><span>مطلوب <b>' + v.req + '</b></span><span>سفري <b>' + v.reqT + '</b></span><span>غير سفري <b>' + v.reqN + '</b></span></div><div>الحالة الحالية: ' + badge(v.status) + '</div>' +
    '<div class="stack">' + sb('full', 'تم الاستلام بالكامل') + sb('none', 'لم يتم الاستلام') + sb('refused', 'رفضت الغرفة استلام الطعام') + sb('notwant', 'الغرفة لا تريد الطعام') + sb('unreachable', 'لم يتم الوصول إلى الغرفة') + sb('empty', 'الغرفة فارغة') + '</div>' +
    '<div class="card"><b>استلام جزئي</b><div class="grid2"><label>سفري مسلّم<input class="num" id="pT" inputmode="numeric" value="' + v.delT + '"></label><label>غير سفري مسلّم<input class="num" id="pN" inputmode="numeric" value="' + v.delN + '"></label></div><button class="btn warn big" type="button" data-st="partial">تسجيل استلام جزئي</button></div>' +
    '<label>ملاحظات<input id="dNote" value="' + esc(v.note) + '"></label>' +
    (v.status !== 'pending' ? '<button class="btn danger big" type="button" data-st="reset">تراجع (إرجاع لبانتظار التسليم)</button>' : '')); wireSheet();
  Array.prototype.forEach.call($('sheetBody').querySelectorAll('[data-st]'), (b) => b.addEventListener('click', async () => {
    const st = b.dataset.st;
    if (st !== 'full' && st !== 'partial' && st !== 'reset' && v.del > 0 && !(await confirmBox({ title: 'تأكيد', text: 'سيتم تصفير الكمية المسلّمة سابقاً.', ok: 'متابعة' }))) return;
    const ok = await run(b, () => OPS.deliver(dayId(), fid, rid, meal, st, toInt($('pT').value), toInt($('pN').value), $('dNote').value), 'تم الحفظ');
    if (ok) closeSheet();
  }));
}

function returnSheet(fid, rid, meal) {
  const r = roomOf(rid), v = view(rmOf(rid, meal));
  let opId = newId('l'), qty = 1;
  const hist = () => ST.log.filter((l) => l.action === 'return' && l.roomId === rid && l.meal === meal).sort((a, b) => a.ts - b.ts);
  const body = () => {
    const vv = view(rmOf(rid, meal));
    return sheetHead('إرجاع صواني · غرفة ' + r.number + ' · ' + MEAL_AR[meal]) +
      '<div class="qty"><span>مسلّم سفري <b>' + vv.delT + '</b></span><span>راجع <b>' + vv.retT + '</b></span><span>لم يرجع <b>' + vv.outT + '</b></span></div>' +
      (vv.outT > 0 ? '<div class="stepper"><button class="btn big" type="button" id="qm">−</button><b id="qv">' + qty + '</b><button class="btn big" type="button" id="qp">+</button></div><button class="btn primary big" id="qGo" type="button">تسجيل الإرجاع</button>' : '<div class="alert ok">✓ رجعت كل الصواني</div>') +
      '<h4>سجل الإرجاع</h4>' + (hist().map((l) => '<div class="lg">' + l.qty + ' صينية · ' + esc(l.name) + ' · ' + fmtTime(l.ts) + '</div>').join('') || '<div class="muted">ماكو</div>');
  };
  const draw = () => {
    openSheet(body()); wireSheet();
    const vv = view(rmOf(rid, meal)); if (qty > vv.outT) qty = Math.max(1, vv.outT);
    if ($('qm')) {
      $('qm').onclick = () => { if (qty > 1) { qty--; $('qv').textContent = qty; } };
      $('qp').onclick = () => { if (qty < view(rmOf(rid, meal)).outT) { qty++; $('qv').textContent = qty; } };
      $('qGo').onclick = async () => {
        const ok = await run($('qGo'), () => OPS.returnTrays(dayId(), fid, rid, meal, qty, opId), 'تم تسجيل الإرجاع');
        if (ok) { opId = newId('l'); qty = 1; setTimeout(draw, 300); }   // نفس المعرف يُعاد استخدامه فقط عند فشل الحفظ
      };
    }
  };
  draw();
}
/* =====================================================================
   التقارير (يوم العمل الحالي فقط) + طباعة + تصدير Excel (xlsx حقيقي)
   ===================================================================== */
const REPORTS = [
  ['breakfast', 'تقرير الفطور'], ['lunch', 'تقرير الغداء'], ['dinner', 'تقرير العشاء'],
  ['byfloor', 'حسب الطابق'], ['byroom', 'حسب الغرفة'], ['notrecv', 'الغرف التي لم تستلم'],
  ['partial', 'الاستلام الجزئي'], ['outT', 'سفري لم يرجع'], ['retT', 'سفري رجع'], ['nonT', 'غير سفري']
];
let repType = 'lunch';
const roomName = (x) => { const r = roomOf(x.roomId); return r ? r.number : '—'; };
const sortRm = (l) => l.slice().sort((a, b) => natural(floorName(a.floorId) + ' ' + roomName(a), floorName(b.floorId) + ' ' + roomName(b)));
const lab = (x) => STATUS[view(x).status].label;

function buildReport(type) {
  const title = (REPORTS.find((r) => r[0] === type) || [0, ''])[1];
  let cols = [], rows = [], foot = null;
  const live = ST.rm.filter((x) => roomOf(x.roomId));
  const act = live.filter((x) => !x.excluded && view(x).req > 0);
  if (MEALS.indexOf(type) >= 0) {
    cols = ['الطابق', 'الغرفة', 'سفري مطلوب', 'غير سفري مطلوب', 'المطلوب', 'المجهز', 'المسلّم', 'المتبقي', 'الحالة', 'العامل', 'الوقت'];
    sortRm(live.filter((x) => x.meal === type && (view(x).req > 0 || x.excluded))).forEach((x) => {
      const v = view(x);
      rows.push([floorName(x.floorId), roomName(x), x.excluded ? 0 : v.reqT, x.excluded ? 0 : v.reqN, x.excluded ? 0 : v.req, v.prep, v.del, x.excluded ? 0 : v.rem, x.excluded ? 'مستبعدة' + (v.reason ? ': ' + v.reason : '') : lab(x), x.byName || '', fmtTime(x.ts)]);
    });
    const t = sum(live.filter((x) => x.meal === type));
    foot = ['الإجمالي', '', t.reqT, t.reqN, t.req, t.prep, t.del, t.rem, '', '', ''];
  } else if (type === 'byfloor') {
    cols = ['الطابق', 'الوجبة', 'الراقدين', 'المغادرين', 'المطلوب', 'المجهز', 'الموزع', 'المستلم', 'المتبقي', 'سفري لم يرجع', 'غير سفري موزع'];
    ST.floors.forEach((f) => MEALS.forEach((m) => { const t = allCounted(m, f.id), d = fdOf(f.id); rows.push([f.name, MEAL_AR[m], d.inpatients, d.leaving, t.req, t.prep, t.del, t.recv, t.rem, t.outT, t.delN]); }));
  } else if (type === 'byroom') {
    cols = ['الطابق', 'الغرفة', 'الوجبة', 'سفري', 'غير سفري', 'المطلوب', 'المسلّم', 'المتبقي', 'الحالة'];
    sortRm(live.filter((x) => view(x).req > 0 || x.excluded)).forEach((x) => { const v = view(x); rows.push([floorName(x.floorId), roomName(x), MEAL_AR[x.meal], v.reqT, v.reqN, v.req, v.del, v.rem, x.excluded ? 'مستبعدة' : lab(x)]); });
  } else if (type === 'notrecv') {
    cols = ['الطابق', 'الغرفة', 'الوجبة', 'المطلوب', 'الحالة', 'العامل', 'الوقت', 'ملاحظات'];
    sortRm(act.filter((x) => ['full', 'partial'].indexOf(view(x).status) < 0)).forEach((x) => rows.push([floorName(x.floorId), roomName(x), MEAL_AR[x.meal], view(x).req, lab(x), x.byName || '', fmtTime(x.ts), x.note || '']));
  } else if (type === 'partial') {
    cols = ['الطابق', 'الغرفة', 'الوجبة', 'المطلوب', 'المسلّم', 'المتبقي', 'سفري مسلّم', 'غير سفري مسلّم', 'العامل', 'الوقت', 'ملاحظات'];
    sortRm(act.filter((x) => x.status === 'partial')).forEach((x) => { const v = view(x); rows.push([floorName(x.floorId), roomName(x), MEAL_AR[x.meal], v.req, v.del, v.rem, v.delT, v.delN, x.byName || '', fmtTime(x.ts), x.note || '']); });
  } else if (type === 'outT') {
    cols = ['الطابق', 'الغرفة', 'الوجبة', 'سفري مسلّم', 'راجع', 'لم يرجع', 'العامل', 'وقت التسليم'];
    sortRm(act.filter((x) => view(x).outT > 0)).forEach((x) => { const v = view(x); rows.push([floorName(x.floorId), roomName(x), MEAL_AR[x.meal], v.delT, v.retT, v.outT, x.byName || '', fmtTime(x.ts)]); });
    foot = ['الإجمالي', '', '', rows.reduce((s, r) => s + r[3], 0), rows.reduce((s, r) => s + r[4], 0), rows.reduce((s, r) => s + r[5], 0), '', ''];
  } else if (type === 'retT') {
    cols = ['الطابق', 'الغرفة', 'الوجبة', 'عدد الراجع', 'المسجّل', 'وقت الإرجاع'];
    ST.log.filter((l) => l.action === 'return').sort((a, b) => a.ts - b.ts).forEach((l) => rows.push([floorName(l.floorId), (roomOf(l.roomId) || {}).number || '—', MEAL_AR[l.meal] || '', l.qty, l.name, fmtTime(l.ts)]));
    foot = ['الإجمالي', '', '', rows.reduce((s, r) => s + r[3], 0), '', ''];
  } else if (type === 'nonT') {
    cols = ['الطابق', 'الغرفة', 'الوجبة', 'غير سفري مطلوب', 'غير سفري مسلّم', 'الحالة'];
    sortRm(act.filter((x) => view(x).reqN > 0)).forEach((x) => { const v = view(x); rows.push([floorName(x.floorId), roomName(x), MEAL_AR[x.meal], v.reqN, v.delN, lab(x)]); });
    foot = ['الإجمالي', '', '', rows.reduce((s, r) => s + r[3], 0), rows.reduce((s, r) => s + r[4], 0), ''];
  }
  return { title, cols, rows, foot };
}
const reportMeta = () => 'يوم العمل: ' + (ST.day ? fmtDT(ST.day.startedAt) : '') + ' | طُبع: ' + fmtDT(Date.now()) + ' | بواسطة: ' + (ST.me ? ST.me.name : '');
function tableHtml(r) {
  if (!r.rows.length) return '<div class="empty">ماكو بيانات لهذا التقرير</div>';
  return '<div class="scroll"><table><thead><tr>' + r.cols.map((c) => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>' +
    r.rows.map((row) => '<tr>' + row.map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') +
    (r.foot ? '<tr class="tot">' + r.foot.map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>' : '') + '</tbody></table></div>';
}
VIEWS.reports = () => {
  const r = buildReport(repType);
  return '<div class="chips">' + REPORTS.map((x) => '<button type="button" class="chip' + (repType === x[0] ? ' on' : '') + '" data-rep="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
    '<div class="row"><button class="btn primary grow" type="button" id="repPrint">طباعة / حفظ PDF</button><button class="btn grow" type="button" id="repXlsx">تصدير Excel</button></div>' +
    '<div class="muted sm">' + esc(reportMeta()) + '</div><h3>' + esc(r.title) + '</h3>' + tableHtml(r);
};
document.addEventListener('click', (e) => {
  const el = e.target.closest('button'); if (!el) return;
  if (el.dataset.rep) { repType = el.dataset.rep; render(); }
  else if (el.id === 'repPrint') { const r = buildReport(repType); printHtml('<h1>' + esc(r.title) + '</h1><div class="pm">' + esc(reportMeta()) + '</div>' + tableHtml(r)); }
  else if (el.id === 'repXlsx') { const r = buildReport(repType); downloadXlsx(r); }
});

/* ---------- الطباعة ---------- */
function printHtml(html) {
  let p = $('printArea'); p.innerHTML = html;
  setTimeout(() => window.print(), 50);
}
function printFloorSheet(fid, meal) {
  const rows = roomsOf(fid).map((r) => ({ r, v: view(rmOf(r.id, meal)) }));
  const t = allCounted(meal, fid);
  printHtml('<h1>كشف تجهيز ' + esc(MEAL_AR[meal]) + ' — ' + esc(floorName(fid)) + '</h1><div class="pm">' + esc(reportMeta()) + '</div>' +
    '<table><thead><tr><th>الغرفة</th><th>سفري</th><th>غير سفري</th><th>المجموع</th><th>ملاحظة</th></tr></thead><tbody>' +
    rows.filter((x) => x.v.excluded || x.v.req > 0).map((x) => '<tr><td>' + esc(x.r.number) + '</td><td>' + (x.v.excluded ? '—' : x.v.reqT) + '</td><td>' + (x.v.excluded ? '—' : x.v.reqN) + '</td><td>' + (x.v.excluded ? 0 : x.v.req) + '</td><td>' + (x.v.excluded ? 'مستبعدة' + (x.v.reason ? ': ' + esc(x.v.reason) : '') : '') + '</td></tr>').join('') +
    '<tr class="tot"><td>الإجمالي</td><td>' + t.reqT + '</td><td>' + t.reqN + '</td><td>' + t.req + '</td><td></td></tr></tbody></table>');
}
function printSlips(fid, meal) {
  const l = roomsOf(fid).map((r) => ({ r, v: view(rmOf(r.id, meal)) })).filter((x) => !x.v.excluded && x.v.req > 0);
  printHtml('<div class="slips">' + (l.map((x) => '<div class="slip"><b>' + esc(floorName(fid)) + ' — غرفة ' + esc(x.r.number) + '</b><div>' + esc(MEAL_AR[meal]) + '</div><div>سفري: ' + x.v.reqT + '</div><div>غير سفري: ' + x.v.reqN + '</div><div>المجموع: ' + x.v.req + '</div></div>').join('') || '<div class="empty">ماكو قسائم</div>') + '</div>');
}

/* ---------- Excel: ملف xlsx حقيقي بدون مكتبات (ZIP بدون ضغط) ---------- */
const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipStore(files) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  const u16 = (n) => [n & 255, (n >> 8) & 255], u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  files.forEach((f) => {
    const name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
    const lh = Uint8Array.from([0x50, 0x4b, 3, 4, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), 0, 0]);
    parts.push(lh, name, data);
    cen.push(Uint8Array.from([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(off)]), name);
    off += lh.length + name.length + data.length;
  });
  let cs = 0; cen.forEach((c) => { cs += c.length; });
  const end = Uint8Array.from([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cs), ...u32(off), 0, 0]);
  return new Blob(parts.concat(cen, [end]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const xe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const colL = (i) => String.fromCharCode(65 + i);
function xlsxBlob(rep) {
  const all = [rep.cols].concat(rep.rows, rep.foot ? [rep.foot] : []);
  const rowsXml = all.map((row, ri) => '<row r="' + (ri + 1) + '">' + row.map((c, ci) => {
    const ref = colL(ci) + (ri + 1), bold = ri === 0 || (rep.foot && ri === all.length - 1) ? ' s="1"' : '';
    return typeof c === 'number' ? '<c r="' + ref + '"' + bold + '><v>' + c + '</v></c>' : '<c r="' + ref + '"' + bold + ' t="inlineStr"><is><t xml:space="preserve">' + xe(c) + '</t></is></c>';
  }).join('') + '</row>').join('');
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const sheetName = xe(rep.title).slice(0, 30);
  return zipStore([
    { name: '[Content_Types].xml', data: H + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { name: '_rels/.rels', data: H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: H + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + sheetName + '" sheetId="1" r:id="rId1"/></sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', data: H + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>' },
    { name: 'xl/worksheets/sheet1.xml', data: H + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews><cols><col min="1" max="' + rep.cols.length + '" width="18" customWidth="1"/></cols><sheetData>' + rowsXml + '</sheetData></worksheet>' }
  ]);
}
function downloadXlsx(rep) {
  if (!rep.rows.length) return toast('ماكو بيانات للتصدير', 'bad');
  const url = URL.createObjectURL(xlsxBlob(rep)), a = document.createElement('a');
  a.href = url; a.download = rep.title.replace(/\s+/g, '-') + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
/* ---------- التشغيل ---------- */
(async function boot() {
  try {
    if (DEMO) { S = DemoStore(); A = DemoAuth(S); await A.init(); }
    else { A = FirebaseAuth(CFG); await A.init(); S = A.store; }
    OPS = Ops(S, A, () => ST.me);
    A.onAuth((u) => {
      const was = ST.me; ST.me = u || null; ST.ready = true;
      if (u) { if (!was || was.uid !== u.uid) { ST.tab = TABS[u.role][0]; startListeners(); } else { ST.me = u; } }
      else { stopAll(); ST.day = null; ST.floors = []; ST.rooms = []; ST.rm = []; ST.rmMap = {}; loginMode = null; }
      render();
    });
  } catch (e) {
    $('app').innerHTML = '<div class="center"><p>تعذّر الاتصال بقاعدة البيانات.</p><p class="muted sm">' + esc(e.message || e) + '</p><button class="btn" onclick="location.reload()">إعادة المحاولة</button></div>';
  }
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
