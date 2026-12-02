import { db } from './db';
import { ApiError } from './security';
import { nepalDateString } from './nepal-time';

/** Quotes a CSV cell and defuses spreadsheet formulas (a leading =, +, -, @, tab or CR would execute). */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
export const csvRow = (cells: unknown[]) => cells.map(csvCell).join(',');

/** Natural seat order: A2 before A10. */
export const seatOrder = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

const kathmandu = (d: Date) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', dateStyle: 'medium', timeStyle: 'short' }).format(d);

export const MANIFEST_HEADER = [
  'Trip ID', 'Vehicle', 'Registration', 'Route', 'Departure (NPT)', 'Driver', 'Driver mobile',
  'Seat', 'Passenger', 'Contact', 'Boarding point', 'Drop-off point', 'Booking reference', 'Check-in status',
];

/**
 * Passenger manifest for one trip. Same rule as the driver's on-screen manifest: confirmed bookings only.
 * Contains no payment evidence, tokens or data about other trips.
 */
export async function tripManifest(tripId: string, scope: string | null) {
  const trip = await db.trip.findFirst({
    where: { id: tripId, ...(scope ? { operatorId: scope } : {}) },
    include: {
      vehicle: { select: { name: true, registration: true } },
      route: { include: { origin: true, destination: true } },
      assignments: { where: { endedAt: null }, select: { driver: { select: { name: true, mobile: true } } } },
    },
  });
  if (!trip) throw new ApiError(404, 'Trip not found.');
  const passengers = await db.passenger.findMany({
    where: { booking: { tripId, status: 'CONFIRMED' } },
    select: { name: true, phone: true, seatLabel: true, boardingPoint: true, destination: true, checkIn: { select: { status: true } }, booking: { select: { reference: true } } },
  });
  passengers.sort((a, b) => seatOrder(a.seatLabel, b.seatLabel));
  const driver = trip.assignments[0]?.driver;
  const fixed = [
    trip.id, trip.vehicle.name, trip.vehicle.registration, trip.route.origin.name + ' → ' + trip.route.destination.name,
    kathmandu(trip.departure), driver?.name ?? 'Unassigned', driver?.mobile ?? '',
  ];
  const lines = [csvRow(MANIFEST_HEADER)];
  for (const p of passengers)
    lines.push(csvRow([...fixed, p.seatLabel, p.name, p.phone, p.boardingPoint, p.destination, p.booking.reference, p.checkIn?.status ?? 'PENDING']));
  if (!passengers.length) lines.push(csvRow([...fixed, '', 'No confirmed passengers', '', '', '', '', '']));
  const date = nepalDateString(trip.departure);
  // A UTF-8 byte-order mark lets Excel read Nepali names correctly.
  return {
    body: '﻿' + lines.join('\r\n') + '\r\n',
    filename: 'manifest-' + trip.vehicle.registration.replace(/[^\w-]+/g, '') + '-' + date + '.csv',
    count: passengers.length,
  };
}

/** Bookings that still claim their seats. Cancelled, rejected and lapsed holds are only exported on request. */
const ACTIVE_BOOKINGS = ['HELD', 'PAYMENT_REVIEW', 'CONFIRMED', 'PAYMENT_RECONCILIATION_REQUIRED'] as const;
const MAX_EXPORT_DAYS = 93;

export const VEHICLE_EXPORT_HEADER = [
  'Date', 'Shift (departure NPT)', 'Arrival (NPT)', 'Trip status', 'Route', 'Driver', 'Driver mobile', 'Seats booked on shift', 'Seats in vehicle',
  'Seat', 'Passenger', 'Contact', 'Boarding point', 'Drop-off point', 'Booking reference', 'Booking status', 'Payment status',
  'Booking amount (Rs)', 'Seats in booking', 'Booked at (NPT)', 'Check-in status', 'Trip ID',
];

const npTime = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', hour: '2-digit', minute: '2-digit', hour12: true }).format(d);

/**
 * Every shift (departure) of one vehicle between two Nepal calendar dates, one row per booked seat, so the
 * admin can see who sat where on each run. A shift with no booked seats still gets one row.
 */
export async function vehicleBookingsExport(vehicleId: string, fromDate: string, toDate: string, includeClosed: boolean) {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(fromDate) || !day.test(toDate)) throw new ApiError(400, 'Choose a start and end date.');
  // Nepal midnight of each date (UTC+05:45, no daylight saving).
  const start = new Date(Date.parse(fromDate + 'T00:00:00+05:45')),
    end = new Date(Date.parse(toDate + 'T00:00:00+05:45') + 86400000);
  if (!(end > start)) throw new ApiError(400, 'The end date must be on or after the start date.');
  if (end.getTime() - start.getTime() > MAX_EXPORT_DAYS * 86400000) throw new ApiError(400, `Export at most ${MAX_EXPORT_DAYS} days at a time.`);
  const vehicle = await db.vehicle.findUnique({
    where: { id: vehicleId },
    select: { name: true, registration: true, _count: { select: { seats: true } } },
  });
  if (!vehicle) throw new ApiError(404, 'Vehicle not found.');
  const trips = await db.trip.findMany({
    where: { vehicleId, departure: { gte: start, lt: end } },
    orderBy: { departure: 'asc' },
    include: {
      route: { include: { origin: true, destination: true } },
      assignments: { where: { endedAt: null }, select: { driver: { select: { name: true, mobile: true } } } },
      bookings: {
        where: includeClosed ? {} : { status: { in: [...ACTIVE_BOOKINGS] } },
        select: {
          reference: true, status: true, amount: true, createdAt: true,
          payment: { select: { status: true } },
          passengers: { select: { name: true, phone: true, seatLabel: true, boardingPoint: true, destination: true, checkIn: { select: { status: true } } } },
        },
      },
    },
  });
  const lines = [csvRow(VEHICLE_EXPORT_HEADER)];
  let seats = 0;
  for (const t of trips) {
    const driver = t.assignments[0]?.driver;
    const active = t.bookings.filter((b) => (ACTIVE_BOOKINGS as readonly string[]).includes(b.status));
    const fixed = [
      nepalDateString(t.departure), npTime(t.departure), npTime(t.arrival), t.status,
      t.route.origin.name + ' → ' + t.route.destination.name, driver?.name ?? 'Unassigned', driver?.mobile ?? '',
      active.reduce((n, b) => n + b.passengers.length, 0), vehicle._count.seats,
    ];
    const rows = t.bookings.flatMap((b) => b.passengers.map((p) => ({ b, p })));
    rows.sort((x, y) => seatOrder(x.p.seatLabel, y.p.seatLabel));
    for (const { b, p } of rows) {
      seats++;
      lines.push(csvRow([
        ...fixed, p.seatLabel, p.name, p.phone, p.boardingPoint, p.destination, b.reference, b.status, b.payment?.status ?? 'UNPAID',
        b.amount, b.passengers.length, kathmandu(b.createdAt), p.checkIn?.status ?? 'PENDING', t.id,
      ]));
    }
    if (!rows.length) lines.push(csvRow([...fixed, '', 'No booked seats', '', '', '', '', '', '', '', '', '', '', t.id]));
  }
  if (!trips.length) lines.push(csvRow(['', 'No shifts for this vehicle in these dates']));
  return {
    body: '﻿' + lines.join('\r\n') + '\r\n',
    filename: 'vehicle-' + vehicle.registration.replace(/[^\w-]+/g, '') + '-bookings-' + fromDate + '-to-' + toDate + '.csv',
    trips: trips.length,
    seats,
  };
}

const SEAT_CLAIMING = ['HELD', 'PAYMENT_REVIEW', 'CONFIRMED', 'PAYMENT_RECONCILIATION_REQUIRED'];

/**
 * One vehicle's shifts on one Nepal calendar day, each with its seat counts and bookings, plus how many
 * shifts the vehicle has on each of the surrounding days so the admin can jump straight to a busy day.
 */
export async function vehicleShifts(vehicleId: string, date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ApiError(400, 'Choose a date.');
  const start = new Date(Date.parse(date + 'T00:00:00+05:45'));
  if (Number.isNaN(start.getTime())) throw new ApiError(400, 'Choose a valid date.');
  const end = new Date(start.getTime() + 86400000);
  const vehicle = await db.vehicle.findUnique({
    where: { id: vehicleId },
    select: { id: true, name: true, registration: true, type: true, active: true, _count: { select: { seats: true } } },
  });
  if (!vehicle) throw new ApiError(404, 'Vehicle not found.');
  const trips = await db.trip.findMany({
    where: { vehicleId, departure: { gte: start, lt: end } },
    orderBy: { departure: 'asc' },
    include: {
      route: { include: { origin: true, destination: true } },
      assignments: { where: { endedAt: null }, select: { driver: { select: { name: true, mobile: true } } } },
      bookings: {
        orderBy: { createdAt: 'asc' },
        select: {
          id: true, reference: true, status: true, amount: true,
          payment: { select: { status: true } },
          passengers: { select: { name: true, phone: true, seatLabel: true, boardingPoint: true, destination: true } },
        },
      },
    },
  });
  // Shift counts for a week either side, in Nepal days.
  const windowStart = new Date(start.getTime() - 7 * 86400000),
    windowEnd = new Date(start.getTime() + 8 * 86400000);
  const nearby = await db.trip.findMany({
    where: { vehicleId, departure: { gte: windowStart, lt: windowEnd } },
    select: { departure: true },
  });
  const perDay: Record<string, number> = {};
  for (const t of nearby) perDay[nepalDateString(t.departure)] = (perDay[nepalDateString(t.departure)] ?? 0) + 1;
  return {
    date,
    vehicle: { ...vehicle, seats: vehicle._count.seats },
    perDay,
    shifts: trips.map((t) => {
      const claiming = t.bookings.filter((b) => SEAT_CLAIMING.includes(b.status));
      const seatsOf = (states: string[]) => claiming.filter((b) => states.includes(b.status)).reduce((n, b) => n + b.passengers.length, 0);
      const driver = t.assignments[0]?.driver ?? null;
      return {
        id: t.id,
        departure: t.departure,
        arrival: t.arrival,
        status: t.status,
        fare: t.fare,
        route: t.route.origin.name + ' → ' + t.route.destination.name,
        driver,
        booked: seatsOf(['CONFIRMED']),
        pending: seatsOf(['HELD', 'PAYMENT_REVIEW', 'PAYMENT_RECONCILIATION_REQUIRED']),
        bookings: t.bookings.map((b) => ({
          id: b.id,
          reference: b.reference,
          status: b.status,
          paymentStatus: b.payment?.status ?? 'UNPAID',
          amount: b.amount,
          name: b.passengers[0]?.name ?? '',
          phone: b.passengers[0]?.phone ?? '',
          from: b.passengers[0]?.boardingPoint ?? '',
          to: b.passengers[0]?.destination ?? '',
          seats: b.passengers.map((p) => p.seatLabel).sort(seatOrder),
        })),
      };
    }),
  };
}
