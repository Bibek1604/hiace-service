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
