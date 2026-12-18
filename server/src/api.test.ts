// End-to-end API test against a real PostgreSQL. It resets the database: use a throwaway DATABASE_URL.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from './app.ts';
import { pool } from './db.ts';
import { DEMO_PHONE, seed } from './seed.ts';

await seed(true);
const app = await buildApp();
after(async () => { await app.close(); await pool.end(); });

const call = async (method: string, url: string, body?: unknown, token?: string) => {
  const r = await app.inject({ method: method as any, url, payload: body as any, headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: r.statusCode, body: r.json() };
};

test('customer journey: login, order with swap, admin delivers, balances update', async () => {
  const otp = await call('POST', '/api/auth/otp', { phone: '9000 0001' });
  assert.equal(otp.body.phone, DEMO_PHONE);
  const v = await call('POST', '/api/auth/verify', { phone: DEMO_PHONE, code: '1234' });
  assert.equal(v.status, 200);
  const token = v.body.token;
  const me = v.body.customer;
  assert.equal(me.bottlesHeld, 6);
  assert.equal(me.walletBaisa, 5000);

  const slots = await call('GET', '/api/areas/khuwair/slots');
  const date = slots.body.dates[0];

  // 8 returnable with 6 empties held -> 2 new bottles with deposit. Pay by test card.
  const ord = await call('POST', '/api/orders', {
    items: [{ productId: 'r189', qty: 8 }, { productId: 'p05', qty: 1 }], addressId: me.addresses[0].id,
    deliveryDate: date, slot: '09:00-12:00', paymentMethod: 'card', card: { number: '4242 4242 4242 4242' },
  }, token);
  assert.equal(ord.status, 200, JSON.stringify(ord.body));
  assert.equal(ord.body.empties_expected, 6);
  assert.equal(ord.body.deposit_baisa, 2000);
  assert.equal(ord.body.total_baisa, 11000);
  assert.equal(ord.body.payment_status, 'paid');

  const declined = await call('POST', '/api/orders', {
    items: [{ productId: 'p05', qty: 1 }], addressId: me.addresses[0].id, deliveryDate: date, slot: '09:00-12:00',
    paymentMethod: 'card', card: { number: '4000 0000 0000 0002' },
  }, token);
  assert.equal(declined.status, 402);

  const tooMuch = await call('POST', '/api/orders', {
    items: [{ productId: 'p05', qty: 9 }], addressId: me.addresses[0].id, deliveryDate: date, slot: '09:00-12:00', paymentMethod: 'wallet',
  }, token);
  assert.equal(tooMuch.body.error, 'insufficient_wallet');

  const admin = (await call('POST', '/api/admin/login', { password: 'barzman-demo' })).body.token;
  for (const s of ['confirmed', 'loaded', 'out_for_delivery']) {
    const r = await call('POST', `/api/admin/orders/${ord.body.id}/status`, { status: s }, admin);
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }
  const tr = await call('GET', `/api/orders/${ord.body.id}`, undefined, token);
  assert.ok(tr.body.tracking.eta);
  const bad = await call('POST', `/api/admin/orders/${ord.body.id}/status`, { status: 'cancelled' }, admin);
  assert.equal(bad.status, 409);
  const del = await call('POST', `/api/admin/orders/${ord.body.id}/status`, { status: 'delivered', emptiesCollected: 6 }, admin);
  assert.equal(del.body.status, 'delivered');

  const after = (await call('GET', '/api/me', undefined, token)).body;
  assert.equal(after.bottlesHeld, 8);
  assert.equal(after.depositBaisa, 8000);
  assert.equal(after.walletBaisa, 5000); // card paid, wallet untouched
});

test('subscription books first delivery; wallet order cancel refunds', async () => {
  const token = (await call('POST', '/api/auth/verify', { phone: '+968 9123 4567', code: '1234', name: 'Test' })).body.token;
  let me = (await call('POST', '/api/me/addresses', { label: 'Home', areaId: 'sohar', building: 'Villa 1' }, token)).body;
  const sub = await call('POST', '/api/subscriptions', {
    productId: 'r189', qty: 2, frequency: 'weekly', addressId: me.addresses[0].id, deliveryDay: 0, slot: '09:00-13:00', paymentMethod: 'cod',
  }, token);
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  assert.ok(sub.body.firstOrder.number.startsWith('BZ-'));
  assert.equal(sub.body.me.nextDelivery.units, 2);

  await call('POST', '/api/wallet/topup', { amountBaisa: 3000, card: { number: '4242424242424242' } }, token);
  me = (await call('GET', '/api/me', undefined, token)).body;
  assert.equal(me.walletBaisa, 3000);
  const slots = (await call('GET', '/api/areas/sohar/slots')).body;
  const o = await call('POST', '/api/orders', {
    items: [{ productId: 'd189', qty: 2 }], addressId: me.addresses[0].id, deliveryDate: slots.dates[1], slot: '16:00-19:00', paymentMethod: 'wallet',
  }, token);
  assert.equal(o.status, 200, JSON.stringify(o.body));
  assert.equal((await call('GET', '/api/me', undefined, token)).body.walletBaisa, 1000);
  const c = await call('POST', `/api/orders/${o.body.id}/cancel`, {}, token);
  assert.equal(c.body.status, 'cancelled');
  assert.equal((await call('GET', '/api/me', undefined, token)).body.walletBaisa, 3000);
});

test('customers cannot use admin endpoints', async () => {
  const token = (await call('POST', '/api/auth/verify', { phone: DEMO_PHONE, code: '1234' })).body.token;
  assert.equal((await call('GET', '/api/admin/orders', undefined, token)).status, 401);
});
