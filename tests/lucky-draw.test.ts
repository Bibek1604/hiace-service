import test from 'node:test';
import assert from 'node:assert/strict';
import { distinctWinners, phoneKey, pickWinners } from '../src/lib/lucky-draw';

const entry = (passengerId: string, bookingId: string, phone: string) => ({ passengerId, bookingId, phone });

test('phone numbers written with or without +977 count as one person', () => {
  assert.equal(phoneKey('+9779812345678'), '9812345678');
  assert.equal(phoneKey('9779812345678'), '9812345678');
  assert.equal(phoneKey('98123 45678'), '9812345678');
});

test('a booking or a phone number never wins twice in one draw', () => {
  const entries = [
    entry('p1', 'b1', '9800000001'),
    entry('p2', 'b1', '9800000001'), // second seat of the same booking
    entry('p3', 'b2', '+9779800000001'), // another booking by the same person
    entry('p4', 'b3', '9800000003'),
    entry('p5', 'b4', '9800000004'),
  ];
  assert.equal(distinctWinners(entries), 3);
  for (let run = 0; run < 200; run++) {
    const winners = pickWinners(entries, 3);
    assert.equal(winners.length, 3);
    assert.equal(new Set(winners.map((w) => w.bookingId)).size, 3);
    assert.equal(new Set(winners.map((w) => phoneKey(w.phone))).size, 3);
  }
});

test('returns fewer winners only when there are not enough different bookings', () => {
  const entries = [entry('p1', 'b1', '9800000001'), entry('p2', 'b1', '9800000001')];
  assert.equal(pickWinners(entries, 5).length, 1);
});

test('every entrant can win: the shuffle is not biased to the list order', () => {
  const entries = Array.from({ length: 6 }, (_, i) => entry('p' + i, 'b' + i, '98000000' + String(i).padStart(2, '0')));
  const seen = new Map<string, number>();
  for (let run = 0; run < 3000; run++) {
    const [w] = pickWinners(entries, 1);
    seen.set(w.passengerId, (seen.get(w.passengerId) ?? 0) + 1);
  }
  assert.equal(seen.size, 6);
  // Each should win about 500 times out of 3000.
  for (const n of seen.values()) assert.ok(n > 380 && n < 620, 'winner counts look uniform: ' + [...seen.values()].join(', '));
});
