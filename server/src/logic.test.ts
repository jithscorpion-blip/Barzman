import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canMove, distanceKm, nearestArea, luhn, nextDeliveryDates, quote, settleBottles, testCharge } from './logic.ts';

const cat = new Map([
  ['r189', { id: 'r189', price_baisa: 1000, deposit_baisa: 1000, kind: 'returnable' }],
  ['d189', { id: 'd189', price_baisa: 1000, deposit_baisa: 0, kind: 'disposable' }],
  ['p05', { id: 'p05', price_baisa: 1000, deposit_baisa: 0, kind: 'standard' }],
]);

test('returnable bottles swap against empties held, the rest carry deposit', () => {
  const q = quote([{ productId: 'r189', qty: 4 }, { productId: 'p05', qty: 1 }], cat, 2);
  assert.equal(q.goods_baisa, 5000);
  assert.equal(q.empties_expected, 2);
  assert.equal(q.new_bottles, 2);
  assert.equal(q.deposit_baisa, 2000);
  assert.equal(q.total_baisa, 7000);
});

test('disposable and packs never carry deposit', () => {
  const q = quote([{ productId: 'd189', qty: 3 }], cat, 0);
  assert.equal(q.deposit_baisa, 0);
  assert.equal(q.total_baisa, 3000);
});

test('duplicate lines merge', () => {
  const q = quote([{ productId: 'r189', qty: 1 }, { productId: 'r189', qty: 2 }], cat, 10);
  assert.equal(q.lines.length, 1);
  assert.equal(q.empties_expected, 3);
});

test('short empties at the door charge the missing deposit', () => {
  // holds 6 (deposit 6.000), orders 4 swap, driver only gets 2 empties
  const s = settleBottles({ bottlesHeld: 6, depositHeld: 6000, returnable: 4, collected: 2, depositPaidOnOrder: 0, depositUnit: 1000 });
  assert.equal(s.bottlesAfter, 8);
  assert.equal(s.extraDeposit, 2000);
  assert.equal(s.depositAfter, 8000);
});

test('full swap keeps balance and deposit', () => {
  const s = settleBottles({ bottlesHeld: 6, depositHeld: 6000, returnable: 4, collected: 4, depositPaidOnOrder: 0, depositUnit: 1000 });
  assert.deepEqual(s, { bottlesAfter: 6, depositAfter: 6000, extraDeposit: 0 });
});

test('test cards', () => {
  assert.ok(luhn('4242 4242 4242 4242'));
  assert.equal(testCharge('4242424242424242').ok, true);
  assert.equal(testCharge('4000000000000002').ok, false);
  assert.equal(testCharge('1234').ok, false);
});

test('delivery dates follow route days', () => {
  // 2026-12-17 is a Thursday. Route days Sun (0) and Wed (3).
  assert.deepEqual(nextDeliveryDates([0, 3], '2026-12-17', 3), ['2026-12-20', '2026-12-23', '2026-12-27']);
});

test('status flow', () => {
  assert.ok(canMove('placed', 'confirmed'));
  assert.ok(!canMove('placed', 'delivered'));
  assert.ok(canMove('out_for_delivery', 'delivered'));
  assert.ok(!canMove('loaded', 'cancelled'));
  assert.ok(!canMove('delivered', 'cancelled'));
});

test('distance and nearest area', () => {
  const km = distanceKm({ lat: 23.588, lng: 58.428 }, { lat: 24.347, lng: 56.709 });
  assert.ok(km > 190 && km < 200, String(km)); // Al Khuwair to Sohar, about 195 km
  const areas = [{ id: 'a', lat: 23.588, lng: 58.428 }, { id: 'b', lat: 24.347, lng: 56.709 }, { id: 'c', lat: null, lng: null }];
  assert.equal(nearestArea(areas, { lat: 24.3, lng: 56.7 })!.area.id, 'b');
  assert.equal(nearestArea(areas, { lat: 20, lng: 57 })!.covered, false);
});
