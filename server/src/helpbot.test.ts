import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectIntent, reply } from './helpbot.ts';

test('help bot understands English and Arabic keywords', () => {
  assert.equal(detectIntent({ text: 'where is my order?' }), 'order_status');
  assert.equal(detectIntent({ text: 'وين طلبي' }), 'order_status');
  assert.equal(detectIntent({ text: 'I want to cancel my order' }), 'cancel_change');
  assert.equal(detectIntent({ text: 'is delivery free?' }), 'delivery_fee');
  assert.equal(detectIntent({ text: 'كم رسوم التوصيل' }), 'delivery_fee');
  assert.equal(detectIntent({ text: 'any offers' }), 'offers');
  assert.equal(detectIntent({ text: 'رصيد المحفظة' }), 'balances');
  assert.equal(detectIntent({ text: 'next available slot' }), 'next_slot');
  assert.equal(detectIntent({ text: 'talk to a person' }), 'talk_person');
  assert.equal(detectIntent({ text: 'asdfgh' }), 'unknown');
  assert.equal(detectIntent({ intent: 'offers', text: 'ignored' }), 'offers');
});

test('balances reply keeps wallet, empties and deposit on separate lines', () => {
  const r = reply('balances', 'en', { balances: { walletBaisa: 5000, bottlesHeld: 6, depositBaisa: 6000 } });
  const lines = r.text.split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines[0], /Wallet balance: OMR 5\.000/);
  assert.match(lines[1], /6 bottles/);
  assert.match(lines[2], /OMR 6\.000/);
  assert.equal(reply('talk_person', 'ar').handover, true);
});
