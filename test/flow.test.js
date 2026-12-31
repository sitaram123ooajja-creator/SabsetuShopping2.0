const test = require('node:test'), assert = require('node:assert'), crypto = require('node:crypto'), os = require('node:os'), fs = require('node:fs'), path = require('node:path');
Object.assign(process.env, { SESSION_SECRET: 'x'.repeat(40), DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'ss-')), ADMIN_PHONE: '+910000000001', TWILIO_ACCOUNT_SID: 'a', TWILIO_AUTH_TOKEN: 'b', TWILIO_VERIFY_SID: 'c', RAZORPAY_KEY_ID: 'k', RAZORPAY_KEY_SECRET: 'sec', COMMISSION_PERCENT: '5' });
// Twilio aur Razorpay sirf test ke andar nakli hain
const real = global.fetch; let sent;
global.fetch = async (url, o) => {
  if (url.includes('VerificationCheck')) return Response.json({ status: new URLSearchParams(o.body).get('Code') === '123456' ? 'approved' : 'pending' });
  if (url.includes('twilio')) return Response.json({ status: 'pending' });
  if (url.includes('razorpay')) { sent = JSON.parse(o.body); return Response.json({ id: 'order_T1' }); }
  return real(url, o);
};
const { app } = require('../server');
test('login, business, approval, payment', async () => {
  const srv = app.listen(0), base = `http://127.0.0.1:${srv.address().port}/api/`;
  const req = async (url, body, cookie = '', method) => { const r = await real(base + url, body === undefined ? { headers: { cookie } } : { method: method || 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { s: r.status, d: await r.json(), c: r.headers.get('set-cookie')?.split(';')[0] }; };
  const login = async phone => { assert.equal((await req('otp/send', { phone })).s, 200); assert.equal((await req('otp/verify', { phone, code: '000000' })).s, 400); return (await req('otp/verify', { phone, code: '123456' })).c; };
  const admin = await login('+910000000001'), seller = await login('+910000000002'), buyer = await login('+910000000003');
  const id = (await req('biz', { name: 'T', svc: 'food', city: 'C', country: 'IN', color: '#000000' }, seller)).d.id;
  assert.equal((await req(`biz/${id}/items`, { name: 'X', price: 5 }, buyer)).s, 404);
  await req(`biz/${id}/items`, { name: 'Thali', price: 200 }, seller);
  const item = (await req('biz/' + id)).d.items[0].id, order = { biz: id, address: 'a', method: 'online', lines: [{ id: item, n: 2, price: 1 }] };
  assert.equal((await req('orders', order, buyer)).s, 400);
  assert.equal((await req('admin/biz/' + id, { status: 'approved' }, seller)).s, 403);
  await req('admin/biz/' + id, { status: 'approved', rzp_account: 'acc_T' }, admin);
  const o = (await req('orders', order, buyer)).d;
  assert.equal(sent.amount, 40000); assert.equal(sent.transfers[0].amount, 38000);
  assert.equal((await req(`orders/${o.id}/verify`, { razorpay_payment_id: 'pay_1', razorpay_signature: 'bad' }, buyer)).s, 400);
  const sig = crypto.createHmac('sha256', 'sec').update('order_T1|pay_1').digest('hex');
  assert.equal((await req(`orders/${o.id}/verify`, { razorpay_payment_id: 'pay_1', razorpay_signature: sig }, buyer)).s, 200);
  assert.equal((await req('orders', undefined, buyer)).d.bought[0].status, 'paid');
  assert.equal((await req('me', undefined, buyer)).d.coins, 104);
  srv.close();
});
