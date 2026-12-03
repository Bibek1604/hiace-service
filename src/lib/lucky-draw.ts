import { randomInt } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { db } from './db';
import { ApiError } from './security';
import { serial } from './bookings';
import { DAY_MS, NEPAL_OFFSET_MS } from './nepal-time';

/**
 * Lucky draws. The admin picks a trip, chooses which of its confirmed passengers take part, sets the discount
 * and the number of winners, and the server draws them at random. A draw is only a preview (DRAWN) until the
 * admin confirms it; a confirmed winner's discount is then applied to their booking or a later one, such as
 * the return journey.
 */

type Entry = { passengerId: string; bookingId: string; phone: string };

/** Last ten digits, so +9779812345678, 9779812345678 and 9812345678 count as one person. */
export const phoneKey = (phone: string) => phone.replace(/\D/g, '').slice(-10);

/**
 * Picks `count` winners uniformly at random (Fisher–Yates with a cryptographic source). Each seat is one ticket
 * in the draw, but no booking and no phone number can win twice: a later pick that repeats either is skipped.
 */
export function pickWinners<T extends Entry>(entries: T[], count: number, random: (max: number) => number = randomInt): T[] {
  const pool = [...entries];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const bookings = new Set<string>(), phones = new Set<string>(), out: T[] = [];
  for (const e of pool) {
    if (out.length === count) break;
    const key = phoneKey(e.phone);
    if (bookings.has(e.bookingId) || (key && phones.has(key))) continue;
    bookings.add(e.bookingId);
    if (key) phones.add(key);
    out.push(e);
  }
  return out;
}

/** How many different winners a set of entrants can produce. */
export function distinctWinners(entries: Entry[]) {
  return pickWinners(entries, entries.length, () => 0).length;
}

const winnerInclude = {
  appliedBooking: { select: { id: true, reference: true, amount: true, status: true, trip: { select: { departure: true, route: { select: { origin: { select: { name: true } }, destination: { select: { name: true } } } } } } } },
} satisfies Prisma.LuckyDrawWinnerInclude;
const drawInclude = {
  trip: { select: { id: true, departure: true, status: true, vehicle: { select: { name: true, registration: true } }, route: { select: { origin: { select: { name: true } }, destination: { select: { name: true } } } } } },
  winners: { orderBy: { position: 'asc' }, include: winnerInclude },
} satisfies Prisma.LuckyDrawInclude;

const audit = (tx: Prisma.TransactionClient, actorId: string, operatorId: string, action: string, targetId: string, details: Prisma.InputJsonObject) =>
  tx.auditLog.create({ data: { actorId, operatorId, action, targetId, details } });

/** Trips departing on one Nepal calendar day, optionally on one route, with how many confirmed passengers each has. */
export async function drawTrips(dateRaw: unknown, routeRaw: unknown) {
  const date = z.string().date('Choose a travel date.').parse(dateRaw);
  const routeId = z.string().max(100).optional().parse(routeRaw || undefined);
  const start = new Date(Date.parse(date + 'T00:00:00Z') - NEPAL_OFFSET_MS);
  const trips = await db.trip.findMany({
    where: { departure: { gte: start, lt: new Date(start.getTime() + DAY_MS) }, ...(routeId ? { routeId } : {}) },
    select: {
      id: true, departure: true, status: true, routeId: true, vehicleId: true,
      vehicle: { select: { name: true, registration: true } },
      route: { select: { origin: { select: { name: true } }, destination: { select: { name: true } } } },
      bookings: { where: { status: 'CONFIRMED' }, select: { _count: { select: { passengers: true } } } },
      _count: { select: { luckyDraws: true } },
    },
    orderBy: { departure: 'asc' },
    take: 200,
  });
  return trips.map(({ bookings, _count, ...t }) => ({
    ...t,
    confirmedPassengers: bookings.reduce((n, b) => n + b._count.passengers, 0),
    draws: _count.luckyDraws,
  }));
}

/** The passengers who can take part: every seat of the trip's confirmed (paid and verified) bookings. */
export async function drawEntrants(tripIdRaw: unknown) {
  const tripId = z.string().min(1, 'Choose a trip.').max(100).parse(tripIdRaw);
  const trip = await db.trip.findUnique({
    where: { id: tripId },
    select: { id: true, departure: true, status: true, vehicle: { select: { name: true, registration: true } }, route: { select: { origin: { select: { name: true } }, destination: { select: { name: true } } } } },
  });
  if (!trip) throw new ApiError(404, 'Trip not found.');
  const [passengers, wins] = await Promise.all([
    db.passenger.findMany({
      where: { booking: { tripId, status: 'CONFIRMED' } },
      select: { id: true, name: true, phone: true, seatLabel: true, bookingId: true, booking: { select: { reference: true, amount: true, customer: { select: { name: true, phone: true } } } } },
    }),
    db.luckyDrawWinner.findMany({ where: { draw: { tripId, status: 'CONFIRMED' }, status: { not: 'REVOKED' } }, select: { passengerId: true } }),
  ]);
  const won = new Set(wins.map((w) => w.passengerId));
  const items = passengers
    .map((p) => ({
      passengerId: p.id,
      name: p.name,
      phone: p.phone || p.booking.customer.phone,
      seatLabel: p.seatLabel,
      bookingId: p.bookingId,
      bookingReference: p.booking.reference,
      bookingAmount: p.booking.amount,
      bookedBy: p.booking.customer.name,
      wonBefore: won.has(p.id),
    }))
    .sort((a, b) => a.seatLabel.localeCompare(b.seatLabel, 'en', { numeric: true }));
  return { trip, items };
}

const drawInput = z.object({
  tripId: z.string().min(1).max(100),
  passengerIds: z.array(z.string().min(1).max(100)).min(1, 'Choose at least one passenger.').max(1000),
  discountPercent: z.coerce.number().int().min(1, 'The discount must be 1–100%.').max(100, 'The discount must be 1–100%.'),
  winners: z.coerce.number().int().min(1, 'Choose at least one winner.').max(500),
  title: z.string().trim().max(120).default(''),
  note: z.string().trim().max(1000).default(''),
});

/** Runs a draw. The result is saved as DRAWN so the admin can look at it before confirming or discarding it. */
export async function runDraw(adminId: string, raw: unknown) {
  const input = drawInput.parse(raw);
  const ids = [...new Set(input.passengerIds)];
  const id = await serial(async (tx) => {
    const trip = await tx.trip.findUnique({ where: { id: input.tripId }, select: { id: true, operatorId: true } });
    if (!trip) throw new ApiError(404, 'Trip not found.');
    const passengers = await tx.passenger.findMany({
      where: { id: { in: ids }, booking: { tripId: trip.id, status: 'CONFIRMED' } },
      select: { id: true, name: true, phone: true, seatLabel: true, bookingId: true, booking: { select: { reference: true, customer: { select: { phone: true } } } } },
    });
    if (passengers.length !== ids.length)
      throw new ApiError(409, 'Some chosen passengers are no longer on a confirmed booking of this trip. Reload the list and try again.');
    const entries = passengers.map((p) => ({
      passengerId: p.id, bookingId: p.bookingId, name: p.name, phone: p.phone || p.booking.customer.phone, seatLabel: p.seatLabel, bookingReference: p.booking.reference,
    }));
    const possible = distinctWinners(entries);
    if (input.winners > possible)
      throw new ApiError(400, `Only ${possible} different booking${possible === 1 ? '' : 's'} can win among the chosen passengers. Choose fewer winners or more passengers.`);
    const winners = pickWinners(entries, input.winners);
    const draw = await tx.luckyDraw.create({
      data: {
        operatorId: trip.operatorId,
        tripId: trip.id,
        title: input.title,
        note: input.note,
        discountPercent: input.discountPercent,
        winnerCount: input.winners,
        entrants: entries as unknown as Prisma.InputJsonValue,
        createdById: adminId,
        winners: {
          create: winners.map((w, i) => ({
            position: i + 1, bookingId: w.bookingId, passengerId: w.passengerId, name: w.name, phone: w.phone,
            seatLabel: w.seatLabel, bookingReference: w.bookingReference, discountPercent: input.discountPercent,
          })),
        },
      },
    });
    await audit(tx, adminId, trip.operatorId, 'LUCKY_DRAW_RUN', draw.id, { tripId: trip.id, entrants: entries.length, winners: winners.map((w) => w.bookingReference + ' ' + w.seatLabel), discountPercent: input.discountPercent });
    return draw.id;
  });
  return getDraw(id);
}

export async function getDraw(id: string) {
  const draw = await db.luckyDraw.findUnique({ where: { id }, include: drawInclude });
  if (!draw) throw new ApiError(404, 'Lucky draw not found.');
  return draw;
}

export async function listDraws(page: number) {
  const rows = await db.luckyDraw.findMany({ include: drawInclude, orderBy: { createdAt: 'desc' }, skip: (page - 1) * 20, take: 21 });
  return { items: rows.slice(0, 20), nextPage: rows.length > 20 ? page + 1 : null };
}

export async function confirmDraw(adminId: string, id: string) {
  await serial(async (tx) => {
    const draw = await tx.luckyDraw.findUnique({ where: { id }, include: { winners: { include: { booking: { select: { status: true } } } } } });
    if (!draw) throw new ApiError(404, 'Lucky draw not found.');
    if (draw.status !== 'DRAWN') throw new ApiError(409, 'Only a new draw can be confirmed.');
    if (draw.winners.some((w) => w.booking.status !== 'CONFIRMED'))
      throw new ApiError(409, 'A winning booking was cancelled after the draw. Discard this draw and run it again.');
    await tx.luckyDraw.update({ where: { id }, data: { status: 'CONFIRMED', confirmedById: adminId, confirmedAt: new Date() } });
    await audit(tx, adminId, draw.operatorId, 'LUCKY_DRAW_CONFIRMED', id, { winners: draw.winners.length });
  });
  return getDraw(id);
}

export async function discardDraw(adminId: string, id: string, raw: unknown) {
  const { reason } = z.object({ reason: z.string().trim().min(3, 'Say why the draw is discarded.').max(500) }).parse(raw);
  await serial(async (tx) => {
    const draw = await tx.luckyDraw.findUnique({ where: { id } });
    if (!draw) throw new ApiError(404, 'Lucky draw not found.');
    if (draw.status !== 'DRAWN') throw new ApiError(409, 'A confirmed draw is kept. Revoke a single winner instead.');
    await tx.luckyDraw.update({ where: { id }, data: { status: 'DISCARDED', discardedById: adminId, discardedAt: new Date(), discardReason: reason } });
    await audit(tx, adminId, draw.operatorId, 'LUCKY_DRAW_DISCARDED', id, { reason });
  });
  return getDraw(id);
}

const LIVE = ['HELD', 'PAYMENT_REVIEW', 'CONFIRMED'] as const;
/**
 * How a discount reaches a booking: lower the price of an unpaid one, or pay back part of a paid one. A prize
 * that would cover the whole fare is always cash-back, because the database keeps every booking's price above
 * zero and every confirmed booking backed by money received.
 */
const modeFor = (b: { status: string; amount: number; expiresAt: Date; payment: { status: string } | null }, discount: number) =>
  b.status === 'HELD' && b.expiresAt > new Date() && (!b.payment || b.payment.status === 'UNPAID') && discount < b.amount ? ('discount' as const) : ('cashback' as const);

/** Bookings a winner's discount can go to: the winning booking, and any live booking made with the same phone number. */
export async function winnerTargets(winnerId: string) {
  const w = await db.luckyDrawWinner.findUnique({ where: { id: winnerId }, include: { draw: { select: { discountPercent: true } } } });
  if (!w) throw new ApiError(404, 'Winner not found.');
  const key = phoneKey(w.phone);
  const bookings = await db.booking.findMany({
    where: {
      status: { in: [...LIVE] },
      luckyDiscount: null,
      OR: [{ id: w.bookingId }, ...(key ? [{ customer: { phone: { endsWith: key } } }, { passengers: { some: { phone: { endsWith: key } } } }] : [])],
    },
    select: {
      id: true, reference: true, status: true, amount: true, expiresAt: true,
      payment: { select: { status: true } },
      customer: { select: { name: true, phone: true } },
      trip: { select: { departure: true, route: { select: { origin: { select: { name: true } }, destination: { select: { name: true } } } } } },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return {
    items: bookings.map((b) => {
      const discountAmount = Math.round((b.amount * w.discountPercent) / 100);
      return { ...b, winning: b.id === w.bookingId, mode: modeFor(b, discountAmount), discountAmount };
    }),
  };
}

/** Gives a confirmed winner their discount on one booking. */
export async function applyWinner(adminId: string, winnerId: string, raw: unknown) {
  const input = z.object({ bookingId: z.string().min(1).max(100), note: z.string().trim().max(1000).default('') }).parse(raw);
  const allowed = (await winnerTargets(winnerId)).items.find((b) => b.id === input.bookingId);
  if (!allowed) throw new ApiError(400, 'Choose the winning booking or another live booking made with the winner’s phone number.');
  await serial(async (tx) => {
    const w = await tx.luckyDrawWinner.findUnique({ where: { id: winnerId }, include: { draw: true } });
    if (!w) throw new ApiError(404, 'Winner not found.');
    if (w.draw.status !== 'CONFIRMED') throw new ApiError(409, 'Confirm the draw before giving out discounts.');
    if (w.status !== 'AWARDED') throw new ApiError(409, 'This winner’s discount has already been used or revoked.');
    const b = await tx.booking.findUnique({ where: { id: input.bookingId }, include: { payment: true, luckyDiscount: { select: { id: true } } } });
    if (!b || !(LIVE as readonly string[]).includes(b.status) || b.luckyDiscount)
      throw new ApiError(409, 'That booking can no longer take a discount. Choose another.');
    const discountAmount = Math.round((b.amount * w.discountPercent) / 100);
    const mode = modeFor(b, discountAmount);
    if (mode === 'discount') await tx.booking.update({ where: { id: b.id }, data: { amount: b.amount - discountAmount } });
    await tx.luckyDrawWinner.update({
      where: { id: w.id },
      data: {
        status: mode === 'discount' ? 'DISCOUNT_APPLIED' : 'CASHBACK_DUE',
        appliedBookingId: b.id, originalAmount: b.amount, discountAmount,
        appliedById: adminId, appliedAt: new Date(), ...(input.note ? { note: input.note } : {}),
      },
    });
    await audit(tx, adminId, w.draw.operatorId, mode === 'discount' ? 'LUCKY_DISCOUNT_APPLIED' : 'LUCKY_CASHBACK_DUE', b.id, {
      winnerId: w.id, drawId: w.drawId, reference: b.reference, originalAmount: b.amount, discountAmount, discountPercent: w.discountPercent,
    });
  });
  return getDraw((await db.luckyDrawWinner.findUniqueOrThrow({ where: { id: winnerId } })).drawId);
}

/** Records that a cash-back owed to a winner was paid. */
export async function payWinner(adminId: string, winnerId: string, raw: unknown) {
  const input = z.object({ reference: z.string().trim().min(2, 'Enter the payment reference.').max(200), note: z.string().trim().max(1000).default('') }).parse(raw);
  const drawId = await serial(async (tx) => {
    const w = await tx.luckyDrawWinner.findUnique({ where: { id: winnerId }, include: { draw: true } });
    if (!w) throw new ApiError(404, 'Winner not found.');
    if (w.status !== 'CASHBACK_DUE') throw new ApiError(409, 'There is no cash-back waiting for this winner.');
    await tx.luckyDrawWinner.update({ where: { id: w.id }, data: { status: 'CASHBACK_PAID', payoutReference: input.reference, ...(input.note ? { note: input.note } : {}) } });
    await audit(tx, adminId, w.draw.operatorId, 'LUCKY_CASHBACK_PAID', w.appliedBookingId ?? w.bookingId, { winnerId: w.id, reference: input.reference, amount: w.discountAmount });
    return w.drawId;
  });
  return getDraw(drawId);
}

/**
 * Takes a prize back. A price cut is undone only while that booking is still unpaid; once a winner has been
 * paid, or their discounted booking confirmed, the prize stays.
 */
export async function revokeWinner(adminId: string, winnerId: string, raw: unknown) {
  const { reason } = z.object({ reason: z.string().trim().min(3, 'Say why the prize is revoked.').max(500) }).parse(raw);
  const drawId = await serial(async (tx) => {
    const w = await tx.luckyDrawWinner.findUnique({ where: { id: winnerId }, include: { draw: true, appliedBooking: { include: { payment: true } } } });
    if (!w) throw new ApiError(404, 'Winner not found.');
    if (w.draw.status !== 'CONFIRMED') throw new ApiError(409, 'Only winners of a confirmed draw can be revoked. Discard a new draw instead.');
    if (w.status === 'REVOKED') throw new ApiError(409, 'This prize is already revoked.');
    if (w.status === 'CASHBACK_PAID') throw new ApiError(409, 'The cash-back was already paid, so the prize stays.');
    const b = w.appliedBooking;
    if (w.status === 'DISCOUNT_APPLIED' && b) {
      if (b.status === 'CONFIRMED' || (b.payment && !['UNPAID', 'REJECTED'].includes(b.payment.status)))
        throw new ApiError(409, 'The discounted booking has already been paid or confirmed, so the discount stays.');
      await tx.booking.update({ where: { id: b.id }, data: { amount: b.amount + (w.discountAmount ?? 0) } });
    }
    await tx.luckyDrawWinner.update({
      where: { id: w.id },
      data: { status: 'REVOKED', appliedBookingId: null, note: (w.note ? w.note + '\n' : '') + 'Revoked: ' + reason + (b ? ` (was applied to ${b.reference})` : '') },
    });
    await audit(tx, adminId, w.draw.operatorId, 'LUCKY_PRIZE_REVOKED', w.id, { drawId: w.drawId, reason, bookingId: b?.id ?? null });
    return w.drawId;
  });
  return getDraw(drawId);
}
