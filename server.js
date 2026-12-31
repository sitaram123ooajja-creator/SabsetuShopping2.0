'use strict';
const express = require('express');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const E = process.env;
const PROD = E.NODE_ENV === 'production';
const COMMISSION = Math.min(50, Math.max(0, Number(E.COMMISSION_PERCENT || 0)));
if (!E.SESSION_SECRET || E.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET (32+ characters) .env me set karein');
const has = (...k) => k.every(x => E[x]);

const dir = E.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(path.join(dir, 'sabsetu.db'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, phone TEXT UNIQUE NOT NULL, name TEXT DEFAULT '', email TEXT DEFAULT '', city TEXT DEFAULT '', country TEXT DEFAULT '', created INTEGER);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS otp_log(phone TEXT, ip TEXT, kind TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS biz(id INTEGER PRIMARY KEY, owner INTEGER NOT NULL, name TEXT, svc TEXT, tag TEXT, about TEXT, address TEXT, city TEXT, country TEXT, hours TEXT, phone TEXT, email TEXT, web TEXT, tax TEXT, color TEXT, logo TEXT, status TEXT DEFAULT 'pending', rzp_account TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY, biz_id INTEGER NOT NULL REFERENCES biz(id), name TEXT, price INTEGER, descr TEXT, img TEXT, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, user_id INTEGER, biz_id INTEGER, lines TEXT, total INTEGER, method TEXT, status TEXT, address TEXT, rzp_order TEXT UNIQUE, rzp_payment TEXT, rating INTEGER, style TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS coins(user_id INTEGER, reason TEXT, amount INTEGER, at INTEGER, UNIQUE(user_id, reason));
`);
const one = (s, ...a) => db.prepare(s).get(...a);
const all = (s, ...a) => db.prepare(s).all(...a);
const run = (s, ...a) => db.prepare(s).run(...a);

const reward = (uid, reason, n) => run('INSERT OR IGNORE INTO coins VALUES(?,?,?,?)', uid, reason, n, Date.now());
const hash = t => crypto.createHmac('sha256', E.SESSION_SECRET).update(t).digest('hex');
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const sign = (data, key) => crypto.createHmac('sha256', key).update(data).digest('hex');
const fail = (status, msg) => Object.assign(new Error(msg), { status, expose: true });
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const image = v => {
  if (!v) return '';
  if (typeof v !== 'string' || v.length > 400000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) throw fail(400, 'Photo JPG, PNG ya WebP honi chahiye (chhoti size)');
  return v;
};

async function call(url, auth, body, json) {
  const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { Authorization: 'Basic ' + Buffer.from(auth).toString('base64'), 'Content-Type': json ? 'application/json' : 'application/x-www-form-urlencoded' }, body: json ? JSON.stringify(body) : new URLSearchParams(body).toString() });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, data };
}
const twilio = (p, body) => {
  if (!has('TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_VERIFY_SID')) throw fail(503, 'OTP service abhi configure nahi hai');
  return call(`https://verify.twilio.com/v2/Services/${E.TWILIO_VERIFY_SID}/${p}`, `${E.TWILIO_ACCOUNT_SID}:${E.TWILIO_AUTH_TOKEN}`, body);
};

const app = express();
app.set('trust proxy', Number(E.TRUST_PROXY || 0));
app.disable('x-powered-by');
app.use((q, s, next) => { s.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin' }); if (PROD) s.set('Strict-Transport-Security', 'max-age=31536000'); next(); });

// Razorpay webhook needs the raw body, so it comes before the JSON parser
app.post('/api/webhook/razorpay', express.raw({ type: '*/*', limit: '1mb' }), (q, s) => {
  if (!E.RAZORPAY_WEBHOOK_SECRET || !Buffer.isBuffer(q.body) || !safeEq(sign(q.body, E.RAZORPAY_WEBHOOK_SECRET), q.get('x-razorpay-signature') || '')) return s.status(400).json({ error: 'bad signature' });
  const ev = JSON.parse(q.body.toString());
  if (ev.event === 'order.paid') markPaid(ev.payload.order.entity.id, ev.payload.payment?.entity?.id || '');
  s.json({ ok: true });
});

app.use('/api', (q, s, next) => { if (q.method !== 'GET' && !q.is('application/json')) return s.status(415).json({ error: 'JSON request chahiye' }); next(); });
app.use(express.json({ limit: '600kb' }));
app.use('/api', (q, s, next) => {
  const t = /(?:^|; )sid=([a-f0-9]{64})/.exec(q.headers.cookie || '')?.[1];
  q.token = t ? hash(t) : '';
  q.user = t ? one('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?', q.token, Date.now()) : null;
  next();
});
const auth = (q, s, next) => q.user ? next() : next(fail(401, 'Pehle login karein'));
const isAdmin = u => !!u && !!E.ADMIN_PHONE && u.phone === E.ADMIN_PHONE;
const admin = (q, s, next) => isAdmin(q.user) ? next() : next(fail(403, 'Sirf admin ke liye'));
const wrap = f => (q, s, next) => Promise.resolve(f(q, s, next)).catch(next);
const phoneOf = v => { const p = str(v, 20); if (!/^\+[1-9]\d{7,14}$/.test(p)) throw fail(400, 'Number country code ke saath likhein'); return p; };

function limit(phone, ip, kind, perPhone, perIp) {
  const since = Date.now() - 3600000;
  run('DELETE FROM otp_log WHERE at<?', Date.now() - 86400000);
  if (one('SELECT COUNT(*) n FROM otp_log WHERE kind=? AND phone=? AND at>?', kind, phone, since).n >= perPhone || one('SELECT COUNT(*) n FROM otp_log WHERE kind=? AND ip=? AND at>?', kind, ip, since).n >= perIp) throw fail(429, 'Bahut zyada try. Ek ghante baad dobara karein.');
  run('INSERT INTO otp_log VALUES(?,?,?,?)', phone, ip, kind, Date.now());
}
app.post('/api/otp/send', wrap(async (q, s) => {
  const phone = phoneOf(q.body.phone);
  limit(phone, q.ip, 'send', 5, 20);
  const r = await twilio('Verifications', { To: phone, Channel: 'sms' });
  if (!r.ok) { console.error('Twilio send', r.status, r.data.code, r.data.message); throw fail(502, 'OTP nahi bheja ja saka. Number check karein.'); }
  s.json({ ok: true });
}));
app.post('/api/otp/verify', wrap(async (q, s) => {
  const phone = phoneOf(q.body.phone), code = str(q.body.code, 10);
  if (!/^\d{4,10}$/.test(code)) throw fail(400, 'OTP sahi likhein');
  limit(phone, q.ip, 'check', 10, 40);
  const r = await twilio('VerificationCheck', { To: phone, Code: code });
  if (!r.ok || r.data.status !== 'approved') throw fail(400, 'Galat ya expired OTP');
  run('INSERT OR IGNORE INTO users(phone,created) VALUES(?,?)', phone, Date.now());
  const u = one('SELECT * FROM users WHERE phone=?', phone);
  reward(u.id, 'Account banaya', 100);
  const token = crypto.randomBytes(32).toString('hex');
  run('INSERT INTO sessions VALUES(?,?,?)', hash(token), u.id, Date.now() + 30 * 86400000);
  s.cookie('sid', token, { httpOnly: true, sameSite: 'lax', secure: PROD, maxAge: 30 * 86400000 });
  s.json({ ok: true });
}));
app.post('/api/logout', (q, s) => { run('DELETE FROM sessions WHERE token=?', q.token); s.clearCookie('sid'); s.json({ ok: true }); });

app.get('/api/me', (q, s) => {
  if (!q.user) return s.json({ user: null });
  const ledger = all('SELECT reason, amount FROM coins WHERE user_id=? ORDER BY at DESC', q.user.id);
  s.json({ user: q.user, admin: isAdmin(q.user), ledger, coins: ledger.reduce((a, c) => a + c.amount, 0), online: has('RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET') });
});
app.put('/api/me', auth, (q, s) => {
  const v = ['name', 'email', 'city', 'country'].map(k => str(q.body[k], 100));
  run('UPDATE users SET name=?,email=?,city=?,country=? WHERE id=?', ...v, q.user.id);
  if (v[0] && v[2] && v[3]) reward(q.user.id, 'Profile poori ki', 50);
  s.json({ ok: true });
});

const PUB = 'id,owner,name,svc,tag,about,address,city,country,hours,phone,email,web,tax,color,logo,status';
const view = (b, u) => { const { owner, ...r } = b; return { ...r, mine: !!u && u.id === owner, items: all('SELECT id,name,price,descr,img FROM items WHERE biz_id=? AND active=1', b.id) }; };
app.get('/api/biz', (q, s) => {
  const uid = q.user?.id || 0, term = '%' + str(q.query.q, 50) + '%', svc = str(q.query.svc, 20), mine = q.query.mine === '1';
  const rows = all(`SELECT ${PUB} FROM biz b WHERE (status!='rejected' OR owner=?) AND (?='' OR svc=?) AND (?=0 OR owner=?) AND (name LIKE ? OR city LIKE ? OR EXISTS(SELECT 1 FROM items i WHERE i.biz_id=b.id AND i.active=1 AND i.name LIKE ?)) ORDER BY id DESC LIMIT 60`, uid, svc, svc, mine ? 1 : 0, uid, term, term, term);
  s.json(rows.map(b => view(b, q.user)));
});
app.get('/api/biz/:id', (q, s) => { const b = one(`SELECT ${PUB} FROM biz WHERE id=?`, Number(q.params.id)); if (!b) throw fail(404, 'Business nahi mila'); s.json(view(b, q.user)); });
const FIELDS = ['name', 'svc', 'tag', 'about', 'address', 'city', 'country', 'hours', 'phone', 'email', 'web', 'tax', 'color', 'logo'];
function bizInput(b, old) {
  const v = FIELDS.map(k => k === 'logo' ? (b.logo ? image(b.logo) : old?.logo || '') : str(b[k], k === 'about' ? 1000 : 150));
  if (!v[0] || !v[5] || !v[6] || !/^[a-z]{2,20}$/.test(v[1])) throw fail(400, 'Name, service, city aur country zaruri hain');
  if (!/^#[0-9a-f]{6}$/i.test(v[12])) v[12] = '#4b2fe0';
  return v;
}
const owned = q => { const b = one('SELECT * FROM biz WHERE id=? AND owner=?', Number(q.params.id), q.user.id); if (!b) throw fail(404, 'Ye business aapka nahi hai'); return b; };
app.post('/api/biz', auth, (q, s) => {
  if (one('SELECT COUNT(*) n FROM biz WHERE owner=?', q.user.id).n >= 10) throw fail(400, '10 business ki limit poori ho gayi');
  const r = run(`INSERT INTO biz(owner,${FIELDS}) VALUES(${Array(FIELDS.length + 1).fill('?')})`, q.user.id, ...bizInput(q.body));
  reward(q.user.id, 'Business add kiya', 200);
  s.json({ id: Number(r.lastInsertRowid) });
});
app.put('/api/biz/:id', auth, (q, s) => { const old = owned(q); run(`UPDATE biz SET ${FIELDS.map(f => f + '=?')} WHERE id=?`, ...bizInput(q.body, old), old.id); s.json({ id: old.id }); });
app.post('/api/biz/:id/items', auth, (q, s) => {
  const b = owned(q), name = str(q.body.name, 80), price = Math.round(Number(q.body.price) * 100);
  if (!name || !Number.isInteger(price) || price < 100 || price > 50000000) throw fail(400, 'Naam aur price (₹1 se ₹5,00,000) sahi likhein');
  if (one('SELECT COUNT(*) n FROM items WHERE biz_id=? AND active=1', b.id).n >= 100) throw fail(400, '100 items ki limit poori ho gayi');
  run('INSERT INTO items(biz_id,name,price,descr,img) VALUES(?,?,?,?,?)', b.id, name, price, str(q.body.descr, 300), image(q.body.img));
  s.json({ ok: true });
});
app.delete('/api/biz/:id/items/:item', auth, (q, s) => { run('UPDATE items SET active=0 WHERE id=? AND biz_id=?', Number(q.params.item), owned(q).id); s.json({ ok: true }); });

function markPaid(rzpOrder, payment) {
  const o = one('SELECT * FROM orders WHERE rzp_order=?', rzpOrder);
  if (!o || o.status !== 'pending') return;
  run("UPDATE orders SET status='paid', rzp_payment=? WHERE id=?", payment, o.id);
  const n = Math.floor(o.total / 10000);
  if (n) reward(o.user_id, 'Order #' + o.id, n);
}
app.post('/api/orders', auth, wrap(async (q, s) => {
  const b = one('SELECT * FROM biz WHERE id=?', Number(q.body.biz));
  if (!b || b.status !== 'approved') throw fail(400, 'Ye business abhi order nahi le sakta');
  const method = q.body.method === 'cod' ? 'cod' : 'online', address = str(q.body.address, 300);
  if (!address) throw fail(400, 'Address ya booking detail likhein');
  if (!Array.isArray(q.body.lines) || !q.body.lines.length || q.body.lines.length > 50) throw fail(400, 'Cart khali hai');
  const lines = q.body.lines.map(l => {
    const i = one('SELECT * FROM items WHERE id=? AND biz_id=? AND active=1', Number(l.id), b.id), n = Number(l.n);
    if (!i || !Number.isInteger(n) || n < 1 || n > 99) throw fail(400, 'Cart ka koi item ab available nahi hai');
    return { name: i.name, price: i.price, n };
  });
  const total = lines.reduce((a, l) => a + l.price * l.n, 0);
  const style = JSON.stringify({ title: b.name, note: 'Dhanyavaad! Phir aaiye.', color: b.color, look: 'bold' });
  const insert = rzp => Number(run('INSERT INTO orders(user_id,biz_id,lines,total,method,status,address,rzp_order,style,created) VALUES(?,?,?,?,?,?,?,?,?,?)', q.user.id, b.id, JSON.stringify(lines), total, method, method === 'cod' ? 'cod' : 'pending', address, rzp, style, Date.now()).lastInsertRowid);
  if (method === 'cod') return s.json({ id: insert(null) });
  if (!has('RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET') || !b.rzp_account) throw fail(503, 'Is business ke liye online payment abhi chalu nahi hai');
  const share = total - Math.round(total * COMMISSION / 100);
  const r = await call('https://api.razorpay.com/v1/orders', `${E.RAZORPAY_KEY_ID}:${E.RAZORPAY_KEY_SECRET}`, { amount: total, currency: 'INR', receipt: 'ss_' + crypto.randomUUID().slice(0, 30), transfers: [{ account: b.rzp_account, amount: share, currency: 'INR' }] }, true);
  if (!r.ok) { console.error('Razorpay', r.status, r.data.error?.description); throw fail(502, 'Payment shuru nahi ho saka. Thodi der baad try karein.'); }
  s.json({ id: insert(r.data.id), checkout: { key: E.RAZORPAY_KEY_ID, order_id: r.data.id, amount: total, currency: 'INR', name: b.name, prefill: { contact: q.user.phone, email: q.user.email } } });
}));
const mineOrder = q => { const o = one('SELECT * FROM orders WHERE id=? AND user_id=?', Number(q.params.id), q.user.id); if (!o) throw fail(404, 'Order nahi mila'); return o; };
app.post('/api/orders/:id/verify', auth, (q, s) => {
  const o = mineOrder(q), pay = str(q.body.razorpay_payment_id, 60);
  if (!o.rzp_order || !E.RAZORPAY_KEY_SECRET || !safeEq(sign(o.rzp_order + '|' + pay, E.RAZORPAY_KEY_SECRET), q.body.razorpay_signature || '')) throw fail(400, 'Payment verify nahi hua');
  markPaid(o.rzp_order, pay);
  s.json({ ok: true });
});
const shape = o => ({ ...o, lines: JSON.parse(o.lines), style: JSON.parse(o.style) });
const OQ = 'SELECT o.*, b.name seller, b.tax seller_tax, b.address seller_address, u.phone customer FROM orders o JOIN biz b ON b.id=o.biz_id JOIN users u ON u.id=o.user_id';
app.get('/api/orders', auth, (q, s) => s.json({
  bought: all(OQ + ' WHERE o.user_id=? ORDER BY o.id DESC LIMIT 100', q.user.id).map(shape),
  sold: all(OQ + " WHERE b.owner=? AND o.status!='pending' ORDER BY o.id DESC LIMIT 100", q.user.id).map(shape)
}));
app.post('/api/orders/:id/complete', auth, (q, s) => {
  const o = one('SELECT o.* FROM orders o JOIN biz b ON b.id=o.biz_id WHERE o.id=? AND b.owner=?', Number(q.params.id), q.user.id);
  if (!o || !['paid', 'cod'].includes(o.status)) throw fail(400, 'Ye order complete nahi ho sakta');
  run("UPDATE orders SET status='completed' WHERE id=?", o.id);
  s.json({ ok: true });
});
app.put('/api/orders/:id', auth, (q, s) => {
  const o = mineOrder(q), st = JSON.parse(o.style), b = q.body;
  if (b.style) Object.assign(st, { title: str(b.style.title, 60) || st.title, note: str(b.style.note, 150), color: /^#[0-9a-f]{6}$/i.test(b.style.color) ? b.style.color : st.color, look: ['bold', 'minimal', 'mono'].includes(b.style.look) ? b.style.look : st.look });
  const rating = Number.isInteger(b.rating) && b.rating >= 1 && b.rating <= 5 && o.status !== 'pending' ? b.rating : o.rating;
  run('UPDATE orders SET style=?, rating=? WHERE id=?', JSON.stringify(st), rating, o.id);
  s.json({ ok: true });
});

app.get('/api/admin/biz', auth, admin, (q, s) => s.json(all('SELECT b.id,b.name,b.city,b.country,b.tax,b.status,b.rzp_account,u.phone owner_phone FROM biz b JOIN users u ON u.id=b.owner ORDER BY b.id DESC LIMIT 200')));
app.post('/api/admin/biz/:id', auth, admin, (q, s) => {
  const status = ['approved', 'rejected', 'pending'].includes(q.body.status) ? q.body.status : 'pending', acc = str(q.body.rzp_account, 40);
  if (acc && !/^acc_[A-Za-z0-9]+$/.test(acc)) throw fail(400, 'Razorpay linked account ID acc_ se shuru hoti hai');
  run('UPDATE biz SET status=?, rzp_account=? WHERE id=?', status, acc, Number(q.params.id));
  s.json({ ok: true });
});

app.use('/api', (q, s) => s.status(404).json({ error: 'Not found' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use((err, q, s, next) => { if (!err.expose) console.error(err); s.status(err.status || 500).json({ error: err.expose ? err.message : 'Server me dikkat aayi' }); });

if (require.main === module) app.listen(Number(E.PORT || 3000), () => console.log('SabSetu chal raha hai: http://localhost:' + (E.PORT || 3000)));
module.exports = { app, db };
