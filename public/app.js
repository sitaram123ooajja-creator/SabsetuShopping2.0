const S=[['shop','🛍️','Shopping',265],['food','🍽️','Restaurant',18],['grocery','🥦','Groceries',110],['recharge','📱','Mobile Recharge',200],['bills','💡','Bill Payment',45],['travel','✈️','Travel Tickets',220],['hotel','🏨','Hotels',320],['ride','🛺','Cab & Auto',55],['health','🩺','Doctor & Medicine',170],['home','🔧','Home Services',30],['beauty','💇','Salon & Beauty',340],['edu','📚','Education',240],['fun','🎬','Movies & Events',285],['courier','📦','Courier',35],['jobs','💼','Jobs & Freelance',190],['property','🏠','Property',140],['auto','🚗','Vehicle Service',0],['other','✨','Other Services',300]];
const PARTNER = { recharge: 1, bills: 1 };
const sv = id => S.find(s => s[0] === id) || S[S.length - 1];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const money = p => '₹' + (p / 100).toLocaleString('en-IN');
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
let me = { user: null }, cart = store.get('cart', []), edit = false, otpPhone = '', list = [], orders = { bought: [], sold: [] };
const defaults = () => ({ order: S.map(s => s[0]), theme: '' });
let ui = Object.assign(defaults(), store.get('ui', {}));
ui.order = [...new Set([...ui.order, ...S.map(s => s[0])])].filter(i => S.some(s => s[0] === i));

async function api(url, body, method) {
  const r = await fetch('/api/' + url, body === undefined && !method ? {} : { method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Request fail hui');
  return d;
}
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; ($('#dlg').open ? $('#dlg') : document.body).append(t); clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 3500); }
window.addEventListener('unhandledrejection', e => toast(e.reason?.message || 'Kuch galat hua'));
function close_() { document.body.append($('#toast')); if ($('#dlg').open) $('#dlg').close(); }
function open_(h) { document.body.append($('#toast')); const d = $('#dlg'); d.innerHTML = '<div class="row" style="justify-content:flex-end"><button class="alt" data-a="close">Close</button></div>' + h; if (!d.open) d.showModal(); }
const field = (n, l, v = '', extra = '') => `<label>${l}<input name="${n}" id="f_${n}" value="${esc(v)}" ${extra}></label>`;
const options = (a, v) => a.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
const btn = (label, a, id = '', cls = '') => `<button class="${cls}" data-a="${a}" data-id="${esc(id)}">${label}</button>`;
function go(h) { close_(); edit = false; if (location.hash === '#' + h) render(); else location.hash = h; }

function login() {
  return `<div class="hero" style="margin-top:12px"><h1>Ek app. Har zarurat.</h1><p>Shopping, food, services aur aapka apna business.</p></div>
  <div class="card" style="max-width:460px;margin:18px auto"><h3>Mobile number se login</h3>${otpPhone ? `<p>OTP SMS se bheja gaya: <b>${esc(otpPhone)}</b></p><form data-f="verify" class="row">${field('code', 'OTP', '', 'inputmode="numeric" autocomplete="one-time-code" required')}<button>Verify karein</button></form><div class="row">${btn('OTP dobara bhejein', 'resend', '', 'alt')}${btn('Number badlein', 'renum', '', 'alt')}</div>`
    : `<form data-f="send" style="display:grid;gap:10px">${field('phone', 'Mobile number (country code ke saath)', '+91', 'type="tel" autocomplete="tel" required')}<button>OTP bhejein</button></form>`}</div>`;
}
const bizCard = b => `<div class="card"><div class="banner" style="background:${esc(b.color)}"><div class="ava">${b.logo ? `<img src="${esc(b.logo)}" alt="">` : esc(b.name[0])}</div></div><h3>${esc(b.name)}</h3><span class="mut">${esc(sv(b.svc)[2])} · ${esc(b.city)}, ${esc(b.country)}</span><span class="${b.status === 'approved' ? 'ok' : 'mut'}">${b.status === 'approved' ? 'Verified' : b.status === 'rejected' ? 'Verification reject hua' : 'Verification pending'}</span>${btn('Profile dekhein', 'go', 'biz-' + b.id)}</div>`;
const results = () => list.length ? `<div class="grid">${list.map(bizCard).join('')}</div>` : '<div class="card">Abhi yahan koi business nahi hai. Pehla business aap add karein.</div>';
const tiles = () => `<div class="tiles">${ui.order.map(id => { const s = sv(id); return `<div class="tile mv" role="button" tabindex="0" data-a="svc" data-id="${id}" style="--h:${s[3]}"><i>${s[1]}</i><b>${s[2]}</b>${PARTNER[id] ? '<small>Jald aa raha hai</small>' : ''}<span class="nudge"><span data-a="left" data-id="${id}">←</span><span data-a="right" data-id="${id}">→</span></span></div>`; }).join('')}</div>`;

const pages = {
  async home() {
    list = await api('biz');
    return `<div class="hero"><h1>Ek app. Har zarurat.</h1><input id="q" placeholder="Business, item ya city search karein" aria-label="Search"></div><div class="row" style="margin-top:14px">${btn(edit ? 'Layout move band karein' : 'Layout move karein', 'edit', '', 'alt')}</div><h2>Services</h2>${tiles()}<h2>Businesses</h2><div id="results">${results()}</div>`;
  },
  async svc(id) {
    const s = sv(id);
    if (PARTNER[s[0]]) return `<h2>${s[1]} ${s[2]}</h2><div class="card">Ye service licensed partner judne ke baad shuru hogi.</div>`;
    list = await api('biz?svc=' + s[0]);
    return `<h2>${s[1]} ${s[2]}</h2>${results()}`;
  },
  async biz(id) {
    const b = await api('biz/' + Number(id)); pages.current = b;
    const info = [['About', b.about], ['Address', [b.address, b.city, b.country].filter(Boolean).join(', ')], ['Timing', b.hours], ['Phone', b.phone], ['Email', b.email], ['Website', b.web], ['GST / registration ID', b.tax]];
    return `<div class="banner" style="background:${esc(b.color)};margin-top:12px"><div class="ava">${b.logo ? `<img src="${esc(b.logo)}" alt="">` : esc(b.name[0])}</div><div><h1>${esc(b.name)}</h1><div>${esc(b.tag)}</div></div></div>
    <div class="card" style="margin-top:12px">${info.filter(x => x[1]).map(x => `<div><span class="mut">${x[0]}</span><br>${esc(x[1])}</div>`).join('')}${b.status !== 'approved' ? '<span class="mut">Verification poora hone ke baad orders shuru honge.</span>' : ''}<div class="row">${b.mine ? btn('Item add karein', 'newitem', b.id) + btn('Profile edit', 'editbiz', b.id, 'alt') : ''}${btn('Link share karein', 'share', '', 'alt')}</div></div>
    <h2>Items aur services</h2><div class="grid">${b.items.map(i => `<div class="card"><div class="pic">${i.img ? `<img src="${esc(i.img)}" alt="${esc(i.name)}">` : sv(b.svc)[1]}</div><h3>${esc(i.name)}</h3><span class="mut">${esc(i.descr)}</span><div class="row" style="justify-content:space-between;margin-top:auto"><b>${money(i.price)}</b>${b.mine ? btn('Hatayein', 'delitem', i.id, 'alt') : b.status === 'approved' ? btn('Add to cart', 'add', i.id) : ''}</div></div>`).join('') || '<p>Abhi koi item nahi hai.</p>'}</div>`;
  },
  cart() {
    const g = {}; cart.forEach(c => (g[c.biz] ||= []).push(c));
    return `<h2>Cart</h2>${cart.length ? '' : '<p>Cart khali hai.</p>'}<div class="grid">${Object.entries(g).map(([k, a]) => `<div class="card"><h3>${esc(a[0].seller)}</h3>${a.map(c => `<div class="row" style="justify-content:space-between"><span>${esc(c.name)}<br><b>${money(c.price * c.n)}</b></span><span class="row">${btn('−', 'less', c.id, 'alt')}${c.n}${btn('+', 'more', c.id, 'alt')}</span></div>`).join('')}${btn('Checkout ' + money(a.reduce((x, c) => x + c.price * c.n, 0)), 'checkout', k)}</div>`).join('')}</div>`;
  },
  async orders() {
    orders = await api('orders');
    const label = { pending: 'Payment pending', paid: 'Paid', cod: 'Cash on delivery', completed: 'Complete' };
    const card = (o, sold) => `<div class="card"><h3>${esc(sold ? o.customer : o.seller)}</h3><span class="mut">Order #${o.id} · ${new Date(o.created).toLocaleString()}</span><span>${o.lines.map(l => esc(l.name) + ' × ' + l.n).join(', ')}</span>${sold ? `<span class="mut">${esc(o.address)}</span>` : ''}<b>${money(o.total)} · ${label[o.status]}</b>${sold ? (o.status !== 'completed' ? btn('Complete mark karein', 'complete', o.id) : '') : o.status !== 'pending' ? btn('Bill kholein', 'bill', o.id) : ''}</div>`;
    return `<h2>Mere orders</h2><div class="grid">${orders.bought.map(o => card(o)).join('') || '<p>Abhi koi order nahi.</p>'}</div><h2>Mere business ke orders</h2><div class="grid">${orders.sold.map(o => card(o, true)).join('') || '<p>Abhi koi order nahi.</p>'}</div>`;
  },
  async mine() { list = await api('biz?mine=1'); return `<h2>Mera business</h2><div class="row">${btn('Naya business add karein', 'newbiz')}</div><div style="margin-top:14px">${results()}</div>`; },
  profile() {
    const u = me.user;
    return `<h2>Meri profile</h2><div class="card"><span class="mut">Verified mobile</span><b>${esc(u.phone)}</b><form data-f="me" class="form">${field('name', 'Naam', u.name)}${field('email', 'Email', u.email, 'type="email"')}${field('city', 'City', u.city)}${field('country', 'Country', u.country)}<button>Save</button></form></div><h2>Coins: ${me.coins}</h2><div class="card">${me.ledger.map(r => `<div class="row" style="justify-content:space-between"><span>${esc(r.reason)}</span><b>+${r.amount}</b></div>`).join('')}</div><h2>Settings</h2><div class="card"><div class="row">${btn('Clear cache', 'clear', '', 'alt')}${btn('Logout', 'logout', '', 'alt')}</div></div>`;
  },
  async admin() {
    const a = await api('admin/biz');
    return `<h2>Business verification</h2><p class="mut">KYC documents check karke Razorpay Route me linked account banayein, phir uski ID yahan daalein.</p><div class="grid">${a.map(b => `<form class="card" data-f="admin" data-id="${b.id}"><h3>${esc(b.name)}</h3><span class="mut">${esc(b.owner_phone)} · ${esc(b.city)}, ${esc(b.country)} · ${esc(b.tax)}</span><label>Razorpay account ID<input name="rzp_account" value="${esc(b.rzp_account)}" placeholder="acc_..."></label><label>Status<select name="status">${options([['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected']], b.status)}</select></label><button>Save</button></form>`).join('') || '<p>Koi business nahi.</p>'}</div>`;
  }
};
let seq = 0;
async function render() {
  const n = ++seq, a = $('#app');
  if (ui.theme) document.documentElement.dataset.theme = ui.theme;
  a.className = 'wrap' + (edit ? ' editing' : '');
  if (!me.user) { a.innerHTML = login(); return; }
  const [p, id] = (location.hash.slice(1) || 'home').split('-');
  const page = Object.hasOwn(pages, p) && p !== 'current' ? p : 'home';
  const nav = [['home', 'Home'], ['cart', `Cart (${cart.reduce((x, c) => x + c.n, 0)})`], ['orders', 'Orders'], ['mine', 'Mera Business'], ['profile', 'Profile']].concat(me.admin ? [['admin', 'Admin']] : []);
  let body;
  try { body = await pages[page](id); } catch (e) { body = `<div class="card">${esc(e.message)}</div>`; }
  if (n !== seq) return;
  a.innerHTML = `<header><button class="logo" data-a="go" data-id="home">Sab<span>Setu</span></button>${btn('🪙 ' + me.coins, 'go', 'profile', 'coin')}${btn('◐', 'theme', '', 'alt')}<div class="row" style="width:100%">${nav.map(x => btn(x[1], 'go', x[0], page === x[0] ? '' : 'alt')).join('')}</div></header><main>${body}</main>`;
}
async function refresh() { me = await api('me'); await render(); }
const saveCart = () => { store.set('cart', cart); render(); };
const saveUi = () => { store.set('ui', ui); render(); };
function shift(id, to) { const i = ui.order.indexOf(id); if (i < 0 || to < 0 || to >= ui.order.length) return; ui.order.splice(i, 1); ui.order.splice(to, 0, id); saveUi(); }
function shrink(file) {
  return new Promise((ok, no) => {
    if (!file || !file.size) return ok('');
    const url = URL.createObjectURL(file), i = new Image();
    i.onload = () => { const k = Math.min(1, 600 / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = i.width * k; c.height = i.height * k; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', .75)); };
    i.onerror = () => no(new Error('Photo padhi nahi gayi'));
    i.src = url;
  });
}
function bizForm(b = { svc: 'shop', color: '#4b2fe0' }) {
  open_(`<h2>Business profile</h2><form class="form" data-f="biz" data-id="${b.id || ''}">${field('name', 'Business name', b.name, 'required')}<label>Service type<select name="svc">${options(S.filter(s => !PARTNER[s[0]]).map(s => [s[0], s[2]]), b.svc)}</select></label>${field('tag', 'Tagline', b.tag)}${field('about', 'About', b.about)}${field('address', 'Address', b.address)}${field('city', 'City', b.city, 'required')}${field('country', 'Country', b.country, 'required')}${field('hours', 'Timing', b.hours)}${field('phone', 'Business phone', b.phone)}${field('email', 'Email', b.email, 'type="email"')}${field('web', 'Website', b.web)}${field('tax', 'GST / registration ID', b.tax)}${field('color', 'Brand colour', b.color, 'type="color"')}<label>Logo<input type="file" name="file" accept="image/*"></label><button>Save</button></form>`);
}
const billHtml = o => `<div class="bill ${esc(o.style.look)}" style="--c:${esc(o.style.color)}"><header><h2 style="margin:0">${esc(o.style.title)}</h2><div>Order receipt #${o.id}</div></header><p>${esc(o.seller)}<br>${esc(o.seller_address)}${o.seller_tax ? '<br>ID: ' + esc(o.seller_tax) : ''}</p><p>${new Date(o.created).toLocaleString()}<br>Customer: ${esc(o.customer)}<br>${o.method === 'cod' ? 'Cash on delivery' : 'Online payment ' + esc(o.rzp_payment)}</p><table><tr><th>Item</th><th>Qty</th><th>Amount</th></tr>${o.lines.map(l => `<tr><td>${esc(l.name)}</td><td>${l.n}</td><td>${money(l.price * l.n)}</td></tr>`).join('')}<tr><th>Total</th><th></th><th>${money(o.total)}</th></tr></table><p style="text-align:center">${esc(o.style.note)}</p></div>`;
const billText = o => [o.style.title, 'Order receipt #' + o.id, ...o.lines.map(l => `${l.name} x${l.n} = ${money(l.price * l.n)}`), 'Total ' + money(o.total), o.style.note].join('\n');
function bill(id) {
  const o = orders.bought.find(x => x.id === Number(id)); if (!o) return;
  const s = o.style;
  open_(`${billHtml(o)}<h3 style="margin:14px 0 8px">Customize</h3><form class="form" data-f="bill" data-id="${o.id}">${field('title', 'Bill par naam', s.title)}${field('note', 'Footer message', s.note)}${field('color', 'Colour', s.color, 'type="color"')}<label>Style<select name="look">${options([['bold', 'Bold'], ['minimal', 'Minimal'], ['mono', 'Receipt']], s.look)}</select></label><button>Save</button></form><div class="row" style="margin-top:12px">${btn('Bill copy karein', 'copybill', o.id)}<a class="btn alt" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(billText(o))}">WhatsApp par share</a></div><div class="row" style="margin-top:12px"><span>Rating:</span>${[1, 2, 3, 4, 5].map(n => btn(n + '★', 'rate', o.id + ':' + n, o.rating === n ? '' : 'alt')).join('')}</div>`);
}
const copy = t => navigator.clipboard.writeText(t).then(() => toast('Copy ho gaya'), () => open_(`<textarea rows="8" readonly>${esc(t)}</textarea>`));

const actions = {
  close: close_, go,
  svc: id => { if (!edit) go('svc-' + id); },
  edit: () => { edit = !edit; render(); },
  left: id => shift(id, ui.order.indexOf(id) - 1), right: id => shift(id, ui.order.indexOf(id) + 1),
  theme: () => { const dark = ui.theme ? ui.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches; ui.theme = dark ? 'light' : 'dark'; saveUi(); },
  resend: async () => { await api('otp/send', { phone: otpPhone }); toast('OTP dobara bheja'); },
  renum: () => { otpPhone = ''; render(); },
  newbiz: () => bizForm(), editbiz: () => bizForm(pages.current),
  newitem: id => open_(`<h2>Item add karein</h2><form class="form" data-f="item" data-id="${id}">${field('name', 'Naam', '', 'required')}${field('price', 'Price (₹)', '', 'type="number" min="1" step="0.01" required')}${field('descr', 'Description')}<label>Photo<input type="file" name="file" accept="image/*"></label><button>Upload karein</button></form>`),
  delitem: async id => { await api(`biz/${pages.current.id}/items/${id}`, {}, 'DELETE'); render(); },
  add: id => { const b = pages.current, i = b.items.find(x => x.id === Number(id)), c = cart.find(x => x.id === i.id); if (c) c.n = Math.min(99, c.n + 1); else cart.push({ id: i.id, biz: b.id, seller: b.name, name: i.name, price: i.price, n: 1 }); toast('Cart me add ho gaya'); saveCart(); },
  more: id => { const c = cart.find(x => x.id === Number(id)); c.n = Math.min(99, c.n + 1); saveCart(); },
  less: id => { const c = cart.find(x => x.id === Number(id)); if (--c.n < 1) cart = cart.filter(x => x !== c); saveCart(); },
  checkout: id => open_(`<h2>Checkout</h2><form data-f="order" data-id="${id}" style="display:grid;gap:12px">${field('address', 'Delivery address ya booking detail', '', 'required')}<label>Payment<select name="method">${options((me.online ? [['online', 'UPI / QR / Debit / Credit card']] : []).concat([['cod', 'Cash on delivery']]), '')}</select></label><button>Order confirm karein</button></form>`),
  share: () => copy(location.href),
  complete: async id => { await api(`orders/${id}/complete`, {}); render(); },
  bill, copybill: id => copy(billText(orders.bought.find(x => x.id === Number(id)))),
  rate: async v => { const [id, n] = v.split(':').map(Number); await api('orders/' + id, { rating: n }, 'PUT'); orders = await api('orders'); bill(id); },
  clear: async () => { try { localStorage.removeItem('cart'); localStorage.removeItem('ui'); if (window.caches) for (const k of await caches.keys()) await caches.delete(k); } catch {} location.reload(); },
  logout: async () => { await api('logout', {}); cart = []; store.set('cart', cart); location.hash = ''; await refresh(); }
};
const forms = {
  send: async v => { await api('otp/send', { phone: v.phone.replace(/[\s-]/g, '') }); otpPhone = v.phone.replace(/[\s-]/g, ''); render(); },
  verify: async v => { await api('otp/verify', { phone: otpPhone, code: v.code }); otpPhone = ''; await refresh(); },
  me: async v => { await api('me', v, 'PUT'); await refresh(); toast('Save ho gaya'); },
  biz: async (v, id) => { v.logo = await shrink(v.file); delete v.file; const r = await api(id ? 'biz/' + id : 'biz', v, id ? 'PUT' : 'POST'); me = await api('me'); go('biz-' + r.id); },
  item: async (v, id) => { v.img = await shrink(v.file); delete v.file; await api(`biz/${id}/items`, v); close_(); render(); },
  admin: async (v, id) => { await api('admin/biz/' + id, v); toast('Save ho gaya'); },
  bill: async (v, id) => { await api('orders/' + id, { style: v }, 'PUT'); orders = await api('orders'); bill(id); },
  order: async (v, id) => {
    if (v.method === 'online' && !window.Razorpay) throw new Error('Payment page load nahi hua. Internet check karein.');
    const r = await api('orders', { biz: Number(id), address: v.address, method: v.method, lines: cart.filter(c => c.biz === Number(id)).map(c => ({ id: c.id, n: c.n })) });
    const done = async () => { cart = cart.filter(c => c.biz !== Number(id)); store.set('cart', cart); me = await api('me'); go('orders'); };
    if (!r.checkout) return done();
    close_();
    const rz = new Razorpay({ ...r.checkout, handler: async p => { await api(`orders/${r.id}/verify`, p); await done(); toast('Payment ho gaya'); } });
    rz.on('payment.failed', () => toast('Payment fail hua'));
    rz.open();
  }
};
document.addEventListener('click', async e => { const t = e.target.closest('[data-a]'); if (t) await actions[t.dataset.a](t.dataset.id); });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.a === 'svc') actions.svc(e.target.dataset.id); });
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, b = f.querySelector('button'); if (b.disabled) return; b.disabled = true;
  try { await forms[f.dataset.f](Object.fromEntries(new FormData(f)), f.dataset.id); }
  catch (x) { toast(x.message); } finally { b.disabled = false; }
});
let st;
document.addEventListener('input', e => { if (e.target.id !== 'q') return; const v = e.target.value; clearTimeout(st); st = setTimeout(async () => { list = await api('biz?q=' + encodeURIComponent(v)); const r = $('#results'); if (r) r.innerHTML = results(); }, 300); });
let drag = '';
document.addEventListener('pointerdown', e => { const t = e.target.closest('.tile'); if (edit && t && !e.target.closest('.nudge')) { drag = t.dataset.id; e.preventDefault(); if (t.hasPointerCapture(e.pointerId)) t.releasePointerCapture(e.pointerId); } });
document.addEventListener('pointerup', e => { if (!drag) return; const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('.tile'); if (t) shift(drag, ui.order.indexOf(t.dataset.id)); drag = ''; });
window.addEventListener('hashchange', render);
refresh();
