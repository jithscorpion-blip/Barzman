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

/** First open slot from tomorrow on, so the test never depends on today's cut-off. */
async function openSlot(token: string, addressId: number, items: { productId: string; qty: number }[] = []) {
  const r = await call('POST', '/api/slots', { addressId, items }, token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  for (const d of r.body.days.slice(1)) for (const s of d.slots) if (s.status === 'open' || s.status === 'few') return { date: d.date as string, slot: s.id as string };
  throw new Error('no open slot');
}

test('customer journey: login, order with swap, admin delivers, balances update', async () => {
  const otp = await call('POST', '/api/auth/otp', { phone: '9000 0001' });
  assert.equal(otp.body.phone, DEMO_PHONE);
  const v = await call('POST', '/api/auth/verify', { phone: DEMO_PHONE, code: '1234' });
  assert.equal(v.status, 200);
  const token = v.body.token;
  const me = v.body.customer;
  assert.equal(me.bottlesHeld, 6);
  assert.equal(me.walletBaisa, 5000);

  const { date, slot } = await openSlot(token, me.addresses[0].id);

  // 8 returnable with 6 empties held -> 2 new bottles with deposit. Pay by test card.
  const ord = await call('POST', '/api/orders', {
    items: [{ productId: 'r189', qty: 8 }, { productId: 'p05', qty: 1 }], addressId: me.addresses[0].id,
    deliveryDate: date, slot, paymentMethod: 'card', card: { number: '4242 4242 4242 4242' },
  }, token);
  assert.equal(ord.status, 200, JSON.stringify(ord.body));
  assert.equal(ord.body.empties_expected, 6);
  assert.equal(ord.body.deposit_baisa, 2000);
  assert.equal(ord.body.delivery_fee_baisa, 1000); // OMR 9.000 of goods is under the OMR 10.000 free-delivery threshold
  assert.equal(ord.body.total_baisa, 12000);
  assert.equal(ord.body.payment_status, 'paid');

  const declined = await call('POST', '/api/orders', {
    items: [{ productId: 'p05', qty: 1 }], addressId: me.addresses[0].id, deliveryDate: date, slot,
    paymentMethod: 'card', card: { number: '4000 0000 0000 0002' },
  }, token);
  assert.equal(declined.status, 402);

  const tooMuch = await call('POST', '/api/orders', {
    items: [{ productId: 'p05', qty: 9 }], addressId: me.addresses[0].id, deliveryDate: date, slot, paymentMethod: 'wallet',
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
  const noReason = await call('POST', `/api/admin/orders/${ord.body.id}/status`, { status: 'failed' }, admin);
  assert.equal(noReason.body.error, 'reason_required');
  const del = await call('POST', `/api/admin/orders/${ord.body.id}/status`, { status: 'delivered', emptiesCollected: 6 }, admin);
  assert.equal(del.body.status, 'delivered');

  const after = (await call('GET', '/api/me', undefined, token)).body;
  assert.equal(after.bottlesHeld, 8);
  assert.equal(after.depositBaisa, 8000);
  assert.equal(after.walletBaisa, 5000); // card paid, wallet untouched
});

test('subscription books first delivery; wallet order cancel refunds', async () => {
  const token = (await call('POST', '/api/auth/verify', { phone: '+968 9123 4567', code: '1234', name: 'Test' })).body.token;
  let me = (await call('POST', '/api/me/addresses', { label: 'Home', areaId: 'barka', building: 'Villa 1' }, token)).body.me;
  const sub = await call('POST', '/api/subscriptions', {
    productId: 'r189', qty: 2, frequency: 'weekly', addressId: me.addresses[0].id, deliveryDay: 0, slot: 's1', paymentMethod: 'cod',
  }, token);
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  assert.ok(sub.body.firstOrder.number.startsWith('BZ-'));
  assert.equal(sub.body.me.nextDelivery.units, 2);

  await call('POST', '/api/wallet/topup', { amountBaisa: 3000, card: { number: '4242424242424242' } }, token);
  me = (await call('GET', '/api/me', undefined, token)).body;
  assert.equal(me.walletBaisa, 3000);
  const pick = await openSlot(token, me.addresses[0].id);
  const o = await call('POST', '/api/orders', {
    items: [{ productId: 'd189', qty: 2 }], addressId: me.addresses[0].id, deliveryDate: pick.date, slot: pick.slot, paymentMethod: 'wallet',
  }, token);
  assert.equal(o.status, 200, JSON.stringify(o.body));
  assert.equal((await call('GET', '/api/me', undefined, token)).body.walletBaisa, 0); // OMR 2.000 goods + OMR 1.000 delivery
  const c = await call('POST', `/api/orders/${o.body.id}/cancel`, {}, token);
  assert.equal(c.body.status, 'cancelled');
  assert.equal((await call('GET', '/api/me', undefined, token)).body.walletBaisa, 3000);
});

test('customers cannot use admin endpoints', async () => {
  const token = (await call('POST', '/api/auth/verify', { phone: DEMO_PHONE, code: '1234' })).body.token;
  assert.equal((await call('GET', '/api/admin/orders', undefined, token)).status, 401);
});

test('map addresses: pin picks the area, outside pins are refused, in-use addresses cannot be removed', async () => {
  const token = (await call('POST', '/api/auth/verify', { phone: '+968 9555 0000', code: '1234' })).body.token;
  const near = await call('GET', '/api/areas/nearest?lat=23.6135&lng=58.4790');
  assert.equal(near.body.area.id, 'qurum');
  assert.equal(near.body.covered, true);

  const office = await call('POST', '/api/me/addresses', { label: 'Office', lat: 23.6135, lng: 58.4790, building: 'Tower 2', geoText: 'Qurum' }, token);
  assert.equal(office.status, 200, JSON.stringify(office.body));
  const sohar = await call('POST', '/api/me/addresses', { label: 'Sohar', lat: 24.3500, lng: 56.7100 }, token);
  assert.equal(sohar.body.error, 'outside_area'); // Sohar is not served
  const home = await call('POST', '/api/me/addresses', { label: 'Home', lat: 23.6800, lng: 57.8810, makeDefault: false }, token);
  assert.equal(home.status, 200, JSON.stringify(home.body));
  let me = home.body.me;
  assert.equal(me.addresses.length, 2);
  assert.equal(me.addresses[0].label, 'Office'); // still the default
  assert.equal(me.addresses.find((a: any) => a.label === 'Home').area_id, 'barka');

  const far = await call('POST', '/api/me/addresses', { label: 'Desert', lat: 19.5, lng: 55.0 }, token);
  assert.equal(far.body.error, 'outside_area');

  // Move the office pin to Ruwi: area follows the pin
  me = (await call('PATCH', `/api/me/addresses/${office.body.addressId}`, { lat: 23.5990, lng: 58.5440 }, token)).body;
  assert.equal(me.addresses.find((a: any) => a.id === office.body.addressId).area_id, 'ruwi');

  const pick = await openSlot(token, office.body.addressId);
  await call('POST', '/api/orders', { items: [{ productId: 'p05', qty: 1 }], addressId: office.body.addressId, deliveryDate: pick.date, slot: pick.slot, paymentMethod: 'cod' }, token);
  assert.equal((await call('DELETE', `/api/me/addresses/${office.body.addressId}`, undefined, token)).body.error, 'address_in_use');
  me = (await call('DELETE', `/api/me/addresses/${home.body.addressId}`, undefined, token)).body;
  assert.equal(me.addresses.length, 1);
});

test('stock: out-of-stock items cannot be booked; loading takes stock out, failure brings it back', async () => {
  const token = (await call('POST', '/api/auth/verify', { phone: DEMO_PHONE, code: '1234' })).body.token;
  const me = (await call('GET', '/api/me', undefined, token)).body;
  const cat = (await call('GET', '/api/catalog')).body;
  assert.equal(cat.products.find((p: any) => p.id === 'p025').available, 0);
  assert.equal(cat.slots.length, 3);
  const pick = await openSlot(token, me.addresses[0].id);
  const out = await call('POST', '/api/orders', { items: [{ productId: 'p025', qty: 1 }], addressId: me.addresses[0].id, deliveryDate: pick.date, slot: pick.slot, paymentMethod: 'cod' }, token);
  assert.equal(out.status, 409);
  assert.equal(out.body.error, 'out_of_stock');

  // 12L opens with 6 on hand: 5 reserve fine, the next 2 do not fit.
  const a = await call('POST', '/api/orders', { items: [{ productId: 'b12', qty: 5 }], addressId: me.addresses[0].id, deliveryDate: pick.date, slot: pick.slot, paymentMethod: 'cod' }, token);
  assert.equal(a.status, 200, JSON.stringify(a.body));
  const b = await call('POST', '/api/orders', { items: [{ productId: 'b12', qty: 2 }], addressId: me.addresses[0].id, deliveryDate: pick.date, slot: pick.slot, paymentMethod: 'cod' }, token);
  assert.equal(b.body.error, 'out_of_stock');

  const admin = (await call('POST', '/api/admin/login', { password: 'barzman-demo' })).body.token;
  const row = async () => (await call('GET', '/api/admin/stock', undefined, admin)).body.rows.find((r: any) => r.product_id === 'b12');
  assert.deepEqual([(await row()).on_hand, (await row()).reserved, (await row()).available], [6, 5, 1]);
  for (const st of ['confirmed', 'loaded']) await call('POST', `/api/admin/orders/${a.body.id}/status`, { status: st }, admin);
  assert.deepEqual([(await row()).on_hand, (await row()).reserved], [1, 0]);
  await call('POST', `/api/admin/orders/${a.body.id}/status`, { status: 'out_for_delivery' }, admin);
  await call('POST', `/api/admin/orders/${a.body.id}/status`, { status: 'failed', reason: 'not_home' }, admin);
  assert.equal((await row()).on_hand, 6);

  const adj = await call('POST', '/api/admin/stock/adjust', { warehouseId: 'rumais', productId: 'p025', qty: 50, reason: 'production_receipt' }, admin);
  assert.equal(adj.body.onHand, 50);
  assert.equal((await call('POST', '/api/admin/stock/adjust', { warehouseId: 'rumais', productId: 'p025', qty: 5, reason: 'damage' }, admin)).status, 400);
});

test('slots: fill up and auto-close, re-plan and roster', async () => {
  const admin = (await call('POST', '/api/admin/login', { password: 'barzman-demo' })).body.token;
  // Only VAN-01 on duty for 12-4 that day, with a 1-pallet load, makes the slot easy to fill.
  const roster = (await call('GET', '/api/admin/roster', undefined, admin)).body;
  const day = roster.days[4]; // a day no earlier test books
  for (const d of roster.drivers.slice(1)) await call('POST', '/api/admin/roster', { day, driverId: d.id, slotId: 's2', off: true }, admin);
  await call('PATCH', `/api/admin/drivers/${roster.drivers[0].id}`, { pallets: 1 }, admin);

  const token = (await call('POST', '/api/auth/verify', { phone: '+968 9777 0000', code: '1234' })).body.token;
  const addr = (await call('POST', '/api/me/addresses', { label: 'Office', lat: 23.6135, lng: 58.4790 }, token)).body.addressId;
  const status = async () => (await call('POST', '/api/slots', { addressId: addr, items: [{ productId: 'd189', qty: 10 }] }, token))
    .body.days.find((d: any) => d.date === day).slots.find((s: any) => s.id === 's2').status;
  assert.notEqual(await status(), 'full');
  let booked = 0;
  for (let i = 0; i < 20; i++) {
    const r = await call('POST', '/api/orders', { items: [{ productId: 'd189', qty: 10 }], addressId: addr, deliveryDate: day, slot: 's2', paymentMethod: 'cod' }, token);
    if (r.status !== 200) { assert.equal(r.body.error, 'slot_full'); break; }
    booked++;
  }
  assert.equal(booked, 3); // 3 x 51.6 EF fit in 165, the 4th does not
  assert.equal(await status(), 'full');

  // Put a second van back on duty: the slot opens again and a re-plan spreads the stops.
  await call('POST', '/api/admin/roster', { day, driverId: roster.drivers[1].id, slotId: 's2', off: false }, admin);
  assert.notEqual(await status(), 'full');
  const plan = await call('POST', '/api/admin/plan/replan', { date: day, warehouseId: 'rumais' }, admin);
  assert.equal(plan.status, 200, JSON.stringify(plan.body));
  const stops = plan.body.runs.flatMap((r: any) => r.stops);
  assert.equal(stops.length, booked);
  assert.ok(stops.every((s: any) => s.etaMin >= 12 * 60 && s.etaMin <= 16 * 60));

  const frozen = await call('POST', '/api/admin/plan/freeze', { date: day, warehouseId: 'rumais', frozen: true }, admin);
  assert.equal(frozen.body.frozen, true);
  assert.ok(frozen.body.loadSheet.length >= 1);
  assert.equal(await status(), 'closed');
  await call('PATCH', `/api/admin/drivers/${roster.drivers[0].id}`, { pallets: 8 }, admin);
});

test('territories: a van never mixes areas; a pinned van keeps its territory', async () => {
  const admin = (await call('POST', '/api/admin/login', { password: 'barzman-demo' })).body.token;
  const roster = (await call('GET', '/api/admin/roster', undefined, admin)).body;
  const day = roster.days[5];
  const [v1, v2] = roster.drivers;
  for (const d of roster.drivers.slice(2)) await call('POST', '/api/admin/roster', { day, driverId: d.id, slotId: 's1', off: true }, admin);
  const pin = await call('PATCH', `/api/admin/drivers/${v1.id}`, { territoryId: 'east' }, admin);
  assert.equal(pin.body.territory_id, 'east');
  const terr = (await call('GET', '/api/admin/territories', undefined, admin)).body;
  assert.equal(terr.areas.find((a: any) => a.id === 'qurum').territory_id, 'east');

  const token = (await call('POST', '/api/auth/verify', { phone: '+968 9777 1111', code: '1234' })).body.token;
  const addr = async (label: string, lat: number, lng: number) => (await call('POST', '/api/me/addresses', { label, lat, lng }, token)).body.addressId;
  const qurum = await addr('Qurum', 23.6135, 58.479);
  const seeb = await addr('Seeb', 23.6700, 58.190);
  const ghubra = await addr('Ghubra', 23.5940, 58.395);
  const book = (addressId: number) => call('POST', '/api/orders', { items: [{ productId: 'd189', qty: 2 }], addressId, deliveryDate: day, slot: 's1', paymentMethod: 'cod' }, token);

  const a = await book(qurum);
  const b = await book(seeb);
  assert.equal(a.status, 200, JSON.stringify(a.body));
  assert.equal(b.status, 200, JSON.stringify(b.body));
  // VAN-01 is pinned to Qurum and Ruwi; the free van took Seeb. Nothing is left for Al Ghubra in that slot.
  const c = await book(ghubra);
  assert.equal(c.status, 409);
  assert.equal(c.body.error, 'slot_full');

  const plan = (await call('GET', `/api/admin/plan?date=${day}&warehouseId=rumais`, undefined, admin)).body;
  const run1 = plan.runs.find((r: any) => r.driverId === v1.id);
  const run2 = plan.runs.find((r: any) => r.driverId === v2.id);
  assert.equal(run1.territoryId, 'east');
  assert.equal(run2.territoryId, 'seeb');
  assert.ok(plan.runs.every((r: any) => r.mixed === 0));
  const seebOrder = run2.stops[0].id;
  const move = await call('POST', '/api/admin/plan/move', { orderId: seebOrder, driverId: v1.id }, admin);
  assert.equal(move.status, 409);
  assert.equal(move.body.error, 'territory_mismatch');

  await call('PATCH', `/api/admin/drivers/${v1.id}`, { territoryId: null }, admin);
});

test('offers: 10+1 promotion adds a free bottle, 10-pack bundle ships 11 bottles, free delivery from OMR 10', async () => {
  const admin = (await call('POST', '/api/admin/login', { password: 'barzman-demo' })).body.token;
  const offers = (await call('GET', '/api/admin/offers', undefined, admin)).body;
  assert.equal(offers.bundles[0].id, 'r189x10');
  assert.equal(offers.promotions.length, 2);
  const token = (await call('POST', '/api/auth/verify', { phone: '+968 9777 2222', code: '1234' })).body.token;
  const addr = (await call('POST', '/api/me/addresses', { label: 'Home', lat: 23.6135, lng: 58.4790 }, token)).body.addressId;

  const q1 = (await call('POST', '/api/quote', { items: [{ productId: 'r189', qty: 10 }] }, token)).body;
  assert.equal(q1.goods_baisa, 10000);
  assert.equal(q1.delivery_fee_baisa, 0);
  assert.deepEqual(q1.lines.filter((l: any) => l.free).map((l: any) => [l.productId, l.qty]), [['r189', 1]]);
  const q2 = (await call('POST', '/api/quote', { items: [{ productId: 'p05', qty: 3 }] }, token)).body;
  assert.equal(q2.delivery_fee_baisa, 1000);
  assert.equal(q2.to_free_delivery_baisa, 7000);

  // Edit the bundle price in the back office: OMR 9.500 is under the threshold, so delivery is charged.
  const ed = await call('PATCH', '/api/admin/bundles/r189x10', { priceBaisa: 9500 }, admin);
  assert.equal(ed.body.price_baisa, 9500);
  const stockBefore = (await call('GET', '/api/admin/stock', undefined, admin)).body.rows.find((r: any) => r.product_id === 'r189').available;
  const { date, slot } = await openSlot(token, addr, [{ productId: 'r189x10', qty: 1 }]);
  const o = await call('POST', '/api/orders', { items: [{ productId: 'r189x10', qty: 1 }], addressId: addr, deliveryDate: date, slot, paymentMethod: 'cod' }, token);
  assert.equal(o.status, 200, JSON.stringify(o.body));
  assert.equal(o.body.goods_baisa, 9500);
  assert.equal(o.body.delivery_fee_baisa, 1000);
  assert.equal(o.body.new_bottles, 11); // 10 in the pack + 1 free, no empties held
  assert.equal(o.body.deposit_baisa, 11000);
  assert.equal(o.body.total_baisa, 9500 + 1000 + 11000);
  assert.ok(o.body.items.some((i: any) => i.is_free && i.promo_en));
  const stockAfter = (await call('GET', '/api/admin/stock', undefined, admin)).body.rows.find((r: any) => r.product_id === 'r189').available;
  assert.equal(stockBefore - stockAfter, 11);

  // A new promotion from the back office, switched off again.
  const p = await call('POST', '/api/admin/promotions', { nameEn: 'Buy 5 get 1', nameAr: 'اشترِ ٥ واحصل على ١', productId: 'p05', buyQty: 5, freeQty: 1 }, admin);
  assert.equal(p.status, 200, JSON.stringify(p.body));
  const q3 = (await call('POST', '/api/quote', { items: [{ productId: 'p05', qty: 5 }] }, token)).body;
  assert.equal(q3.lines.find((l: any) => l.free)?.qty, 1);
  await call('PUT', `/api/admin/promotions/${p.body.id}`, { nameEn: 'Buy 5 get 1', nameAr: 'اشترِ ٥ واحصل على ١', productId: 'p05', buyQty: 5, freeQty: 1, active: false }, admin);
  const q4 = (await call('POST', '/api/quote', { items: [{ productId: 'p05', qty: 5 }] }, token)).body;
  assert.equal(q4.lines.some((l: any) => l.free), false);
  await call('PATCH', '/api/admin/bundles/r189x10', { priceBaisa: 10000 }, admin);
});

test('help: customer reports a problem on an order, back office resolves it', async () => {
  const token = (await call('POST', '/api/auth/verify', { phone: DEMO_PHONE, code: '1234' })).body.token;
  const orders = (await call('GET', '/api/orders', undefined, token)).body;
  const bad = await call('POST', '/api/support', { topic: 'other', note: '' }, token);
  assert.equal(bad.body.error, 'note_required');
  const r = await call('POST', '/api/support', { orderId: orders[0].id, topic: 'damaged_bottle', note: 'Cap was cracked' }, token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.number, /^HLP-\d{5}$/);
  const mine = (await call('GET', '/api/support', undefined, token)).body;
  assert.equal(mine[0].order_number, orders[0].number);

  const admin = (await call('POST', '/api/admin/login', { password: 'barzman-demo' })).body.token;
  assert.ok((await call('GET', '/api/admin/summary', undefined, admin)).body.openTickets >= 1);
  const list = (await call('GET', '/api/admin/support?status=open', undefined, admin)).body;
  assert.ok(list.some((x: any) => x.id === r.body.id));
  assert.equal((await call('PATCH', `/api/admin/support/${r.body.id}`, { status: 'resolved' }, admin)).body.error, 'note_required');
  const done = await call('PATCH', `/api/admin/support/${r.body.id}`, { status: 'resolved', resolutionNote: 'Replacement bottle on next delivery' }, admin);
  assert.equal(done.body.status, 'resolved');
  // Customers cannot read the back office list.
  assert.equal((await call('GET', '/api/admin/support', undefined, token)).status, 401);
});

test('help chat bot answers from the customer\'s own data', async () => {
  const token = (await call('POST', '/api/auth/verify', { phone: DEMO_PHONE, code: '1234' })).body.token;
  const menu = (await call('POST', '/api/help/chat', {}, token)).body;
  assert.equal(menu.intent, 'menu');
  assert.ok(menu.quick.includes('order_status'));
  const st = (await call('POST', '/api/help/chat', { text: 'where is my order', lang: 'en' }, token)).body;
  assert.equal(st.intent, 'order_status');
  assert.match(st.text, /BZ-\d{6}-\d{4}/);
  const bal = (await call('POST', '/api/help/chat', { intent: 'balances', lang: 'ar' }, token)).body;
  assert.match(bal.text, /رصيد المحفظة/);
  const slot = (await call('POST', '/api/help/chat', { intent: 'next_slot' }, token)).body;
  assert.match(slot.text, /\d{4}-\d{2}-\d{2}/);
  const fee = (await call('POST', '/api/help/chat', { text: 'delivery fee?' }, token)).body;
  assert.match(fee.text, /OMR 1\.000/);
  const off = (await call('POST', '/api/help/chat', { intent: 'offers' }, token)).body;
  assert.match(off.text, /Buy 10 get 1 free/);
  assert.equal((await call('POST', '/api/help/chat', { intent: 'talk_person' }, token)).body.handover, true);
});

test('driver app: PIN login, load check, GPS tracking, delivered / partial / failed stops, blind cash close', async () => {
  const admin = (await call('POST', '/api/admin/login', { password: 'barzman-demo' })).body.token;
  const roster = (await call('GET', '/api/admin/roster', undefined, admin)).body;
  const date = roster.days[6];
  const demo = await call('POST', '/api/admin/demo/orders', { date, slotId: 's1', count: 8 }, admin);
  assert.ok(demo.body.created.length >= 3, JSON.stringify(demo.body));
  const plan = (await call('GET', `/api/admin/plan?date=${date}&warehouseId=rumais`, undefined, admin)).body;
  const run = plan.runs.filter((r: any) => r.stops.length >= 3)[0] ?? plan.runs.sort((a: any, b: any) => b.stops.length - a.stops.length)[0];
  assert.ok(run.stops.length >= 3, 'a van with 3 stops');

  assert.equal((await call('POST', '/api/driver/login', { vanNo: run.vanNo, pin: '0000' })).status, 401);
  const drv = (await call('POST', '/api/driver/login', { vanNo: run.vanNo.toLowerCase(), pin: '1234' })).body.token;
  let day = (await call('GET', `/api/driver/day?date=${date}`, undefined, drv)).body;
  assert.equal(day.stops.length, run.stops.length);
  assert.ok(day.stops.every((s: any) => s.dueBaisa > 0)); // demo orders are cash on delivery
  // Customers and the back office cannot use driver endpoints, and vice versa.
  assert.equal((await call('GET', `/api/driver/day?date=${date}`, undefined, admin)).status, 401);

  const counts = day.loadSheet.map((l: any) => ({ productId: l.product_id, counted: l.qty }));
  assert.equal((await call('POST', '/api/driver/load', { date, counts }, drv)).body.error, 'plan_not_frozen');
  await call('POST', '/api/admin/plan/freeze', { date, warehouseId: 'rumais', frozen: true }, admin);
  assert.equal((await call('POST', '/api/driver/start', { date }, drv)).body.error, 'load_check_first');
  day = (await call('POST', '/api/driver/load', { date, counts }, drv)).body;
  assert.equal(day.loadChecked, true);
  assert.ok(day.stops.every((s: any) => s.status === 'loaded'));
  day = (await call('POST', '/api/driver/start', { date }, drv)).body;
  assert.ok(day.stops.every((s: any) => s.status === 'out_for_delivery'));

  // The phone's GPS drives the back office map and the customer's tracking.
  assert.equal((await call('POST', '/api/driver/ping', { lat: 23.62, lng: 58.30, speed: 12 }, drv)).status, 200);
  const live = (await call('GET', `/api/admin/plan?date=${date}&warehouseId=rumais`, undefined, admin)).body.runs.find((r: any) => r.driverId === run.driverId);
  assert.equal(live.live.lat, 23.62);
  const [s1, s2, s3] = day.stops;
  const tr1 = (await call('GET', `/api/admin/orders/${s1.id}`, undefined, admin)).body.tracking;
  const tr3 = (await call('GET', `/api/admin/orders/${s3.id}`, undefined, admin)).body.tracking;
  assert.equal(tr1.live, true);
  assert.equal(tr1.next, true);
  assert.equal(tr3.stopsBefore, 2);
  assert.ok(new Date(tr3.eta) > new Date(tr1.eta));

  // Stop 1 delivered with a signature and the cash due.
  const d1 = await call('POST', `/api/driver/stops/${s1.id}`, { outcome: 'delivered', emptiesCollected: 0, podKind: 'signature', podData: 'M10 10 L 40 40', cashCollectedBaisa: s1.dueBaisa }, drv);
  assert.equal(d1.status, 200, JSON.stringify(d1.body));
  // Stop 2 partial: needs a reason; one unit short goes back to stock and comes off the bill.
  const it = s2.items.find((i: any) => !i.is_free);
  assert.equal((await call('POST', `/api/driver/stops/${s2.id}`, { outcome: 'partial', lines: [{ itemId: it.id, deliveredQty: it.qty - 1 }] }, drv)).body.error, 'reason_required');
  const d2 = await call('POST', `/api/driver/stops/${s2.id}`, { outcome: 'partial', reason: 'refused', lines: [{ itemId: it.id, deliveredQty: it.qty - 1 }], podKind: 'photo', podData: 'data:image/jpeg;base64,AAAA', cashCollectedBaisa: s2.dueBaisa - 1000 }, drv);
  assert.equal(d2.status, 200, JSON.stringify(d2.body));
  // Finished stops leave the run but stay on the driver's done list.
  assert.deepEqual(d2.body.done.map((x: any) => x.id).sort(), [s1.id, s2.id].sort());
  assert.ok(!d2.body.stops.some((x: any) => x.id === s1.id));
  const o2 = (await call('GET', `/api/admin/orders/${s2.id}`, undefined, admin)).body;
  assert.equal(o2.partial, true);
  assert.equal(o2.goods_baisa, s2.dueBaisa - 1000 - o2.delivery_fee_baisa - o2.deposit_baisa);
  // Stop 3 failed with a reason code.
  assert.equal((await call('POST', `/api/driver/stops/${s3.id}`, { outcome: 'failed' }, drv)).body.error, 'reason_required');
  for (const s of day.stops.slice(2)) {
    const r = await call('POST', `/api/driver/stops/${s.id}`, { outcome: 'failed', reason: 'not_home' }, drv);
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }

  // Blind cash close: the driver gets no expected total back; the back office sees the variance.
  const close = await call('POST', '/api/driver/close', { date, cashDeclaredBaisa: s1.dueBaisa + s2.dueBaisa - 1000 - 500, emptiesReturned: 0 }, drv);
  assert.equal(close.status, 200, JSON.stringify(close.body));
  assert.equal(close.body.cash_expected_baisa, undefined);
  assert.equal((await call('POST', '/api/driver/close', { date, cashDeclaredBaisa: 0, emptiesReturned: 0 }, drv)).body.error, 'day_closed');
  const dd = (await call('GET', `/api/admin/driver-days?date=${date}`, undefined, admin)).body.find((x: any) => x.driver_id === run.driverId);
  assert.equal(dd.cash_variance_baisa, -500);
  await call('POST', '/api/admin/plan/freeze', { date, warehouseId: 'rumais', frozen: false }, admin);
});
