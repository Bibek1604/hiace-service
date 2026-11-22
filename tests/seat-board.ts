import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { save } from '../src/lib/admin';
import { reserve } from '../src/lib/bookings';
import { tripSeatBoard } from '../src/lib/seat-board';
import { makeDriver } from './helpers';

const enabled = process.env.RUN_DB_TESTS === '1';

// Requires an isolated, disposable database.
test('seat board shows who is on each seat, their payment status and their leg', { skip: !enabled }, async () => {
  const db = new PrismaClient();
  const id = randomUUID().slice(0, 8);
  try {
    const admin = await db.adminUser.create({ data: { email: id + '@board.test', name: 'P', passwordHash: 'x' } });
    const driver = await makeDriver(db, admin.id, 'board');
    const op = driver.operatorId;
    const [ktm, mug, pkr] = await Promise.all(['Kathmandu', 'Mugling', 'Pokhara'].map((n) => db.location.create({ data: { name: `${n}-${id}` } })));
    const route = await save('routes', {
      originId: ktm.id, destinationId: pkr.id, distanceKm: 200, durationMinutes: 400, baseFare: 1000,
      stops: [{ locationId: mug.id, offsetMinutes: 150, kmFromOrigin: 80, allowBoarding: true, allowDropoff: true }],
    }, admin.id, false, op);
    const vehicle = await save('vehicles', {
      name: 'Van', registration: 'B-' + id, type: 'Hiace', operator: 'B', operatorContact: '9800000000',
      emergencyContact: '9800000000', seatLabels: ['A1', 'A2', 'A3', 'A4'],
    }, admin.id, false, op);
    const qr = await db.paymentQR.create({ data: { operatorId: op, label: 'q', imageKey: 'k', accountName: 'n', instructions: 'i' } });
    const dep = new Date(Date.now() + 864e5);
    const trip = await save('trips', {
      vehicleId: vehicle.id, routeId: route.id, driverId: driver.id, paymentQRId: qr.id,
      departure: dep.toISOString(), arrival: new Date(dep.getTime() + 8 * 36e5).toISOString(),
      boardingPoint: 'Kathmandu', dropPoint: 'Pokhara', fare: 1000,
    }, admin.id, false, op);
    const seats = await db.tripSeat.findMany({ where: { tripId: trip.id }, include: { vehicleSeat: true } });
    const seat = (label: string) => seats.find((s) => s.vehicleSeat.label === label)!.id;
    const go = (label: string, name: string, from = ktm.id, to = pkr.id) =>
      reserve({ tripId: trip.id, seats: [seat(label)], name, phone: '+9779800000001', idempotencyKey: randomUUID(), fromLocationId: from, toLocationId: to });

    const paid = await go('A1', 'Sita Ram Sharma');
    await db.booking.update({ where: { id: paid.booking.id }, data: { status: 'CONFIRMED' } });
    await go('A2', 'Hari Bahadur', ktm.id, mug.id);
    await go('A2', 'Gita Thapa', mug.id, pkr.id);
    await db.tripSeat.update({ where: { id: seat('A3') }, data: { blocked: true } });
    const lapsed = await go('A4', 'Late Payer');
    await db.booking.update({ where: { id: lapsed.booking.id }, data: { expiresAt: new Date(Date.now() - 1000) } });

    const board = await tripSeatBoard(trip.id, null);
    const at = (label: string) => board.seats.find((s) => s.label === label)!;
    assert.deepEqual(board.stops.map((s) => s.split('-')[0]), ['Kathmandu', 'Mugling', 'Pokhara']);

    assert.equal(at('A1').state, 'BOOKED');
    assert.deepEqual(at('A1').occupants.map((o) => [o.name, o.status]), [['Sita Ram Sharma', 'PAID']]);
    assert.equal(at('A1').occupants[0].reference, paid.booking.reference);

    // Two passengers share A2 on back-to-back legs, listed in travel order.
    assert.equal(at('A2').state, 'HELD');
    assert.deepEqual(at('A2').occupants.map((o) => [o.name, o.status, o.from.split('-')[0], o.to.split('-')[0]]), [
      ['Hari Bahadur', 'HOLD', 'Kathmandu', 'Mugling'],
      ['Gita Thapa', 'HOLD', 'Mugling', 'Pokhara'],
    ]);

    assert.equal(at('A3').state, 'BLOCKED');
    assert.equal(at('A3').occupants.length, 0);
    // An unpaid hold that ran out frees the seat again.
    assert.equal(at('A4').state, 'AVAILABLE');
    assert.equal(at('A4').occupants.length, 0);

    // An operator scope that is not the trip's own cannot read it.
    await assert.rejects(tripSeatBoard(trip.id, 'someone-else'), (e: unknown) => (e as { status?: number }).status === 404);
  } finally {
    await db.$disconnect();
  }
});
