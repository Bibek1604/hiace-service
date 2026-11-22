import { db } from './db';
import { ApiError } from './security';
import { seatStateFor, type TripStop } from './inventory';

/** Who is on a seat, for the staff seat map. */
export type SeatOccupant = {
  name: string;
  reference: string;
  /** PAID: confirmed. REVIEW: proof sent, waiting for the driver. HOLD: seat held while the passenger pays. */
  status: 'PAID' | 'REVIEW' | 'HOLD';
  from: string;
  to: string;
};
export type BoardSeat = {
  id: string;
  label: string;
  row: number;
  column: number;
  deck: number;
  /** For the whole trip: BOOKED if any part is paid, HELD if any part is on hold. */
  state: 'AVAILABLE' | 'HELD' | 'BOOKED' | 'BLOCKED';
  occupants: SeatOccupant[];
};
export type SeatBoard = { stops: string[]; seats: BoardSeat[] };

const LIVE = ['HELD', 'PAYMENT_REVIEW', 'CONFIRMED', 'PAYMENT_RECONCILIATION_REQUIRED'] as const;

/**
 * Every seat of one trip with the passenger on it, for drivers and admins. `scope` limits the trip to one
 * operator (null = any operator, platform admin). The caller must already have checked access to the trip.
 */
export async function tripSeatBoard(tripId: string, scope: string | null, now = Date.now()): Promise<SeatBoard> {
  const trip = await db.trip.findFirst({
    where: { id: tripId, ...(scope ? { operatorId: scope } : {}) },
    include: {
      seats: {
        include: {
          vehicleSeat: true,
          bookings: {
            where: { active: true, booking: { status: { in: [...LIVE] } } },
            include: {
              booking: {
                select: {
                  status: true,
                  expiresAt: true,
                  reference: true,
                  customer: { select: { name: true } },
                  passengers: { select: { name: true, seatLabel: true } },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!trip) throw new ApiError(404, 'Trip not found.');
  const stops = (trip.stopSnapshot as unknown as TripStop[]).map((s) => s.name);
  const seats = trip.seats.map((seat): BoardSeat => {
    const label = seat.vehicleSeat.label;
    const claims = seat.bookings.map((b) => ({ ...b.booking, fromIdx: b.fromIdx, toIdx: b.toIdx }));
    const state = seatStateFor(seat.blocked, claims, { from: 0, to: stops.length - 1 }, now);
    const occupants = seat.bookings
      // An unpaid hold that has run out no longer holds the seat.
      .filter((b) => b.booking.status === 'CONFIRMED' || new Date(b.booking.expiresAt).getTime() > now)
      .map((b) => ({
        name: b.booking.passengers.find((p) => p.seatLabel === label)?.name ?? b.booking.customer.name,
        reference: b.booking.reference,
        status: b.booking.status === 'CONFIRMED' ? ('PAID' as const) : b.booking.status === 'HELD' ? ('HOLD' as const) : ('REVIEW' as const),
        from: stops[b.fromIdx] ?? '',
        to: stops[b.toIdx] ?? '',
      }))
      .sort((a, b) => stops.indexOf(a.from) - stops.indexOf(b.from));
    return {
      id: seat.id,
      label,
      row: seat.vehicleSeat.row,
      column: seat.vehicleSeat.column,
      deck: seat.vehicleSeat.deck,
      state,
      occupants,
    };
  });
  return { stops, seats };
}
