'use client';
import { useQuery } from '@tanstack/react-query';
import { CircleGauge } from 'lucide-react';
import { api, ErrorBox, Skeleton } from './common';
import { MAX_ROWS } from '@/lib/seat-layout';
import type { BoardSeat, SeatBoard, SeatOccupant } from '@/lib/seat-board';

type Placed = { row: number; column: number };
/**
 * Grid columns for one deck, from the seats' real columns: an unused column is an aisle. Plain four-across
 * vehicles have no aisle column of their own, so it goes down the middle.
 */
export function seatTracks(seats: Placed[]) {
  const used = new Set(seats.map((s) => s.column)),
    last = Math.max(0, ...used);
  const aisle = last === 3 && used.size === 4;
  const tracks = aisle
    ? ['minmax(0, 1fr)', 'minmax(0, 1fr)', '22px', 'minmax(0, 1fr)', 'minmax(0, 1fr)']
    : Array.from({ length: last + 1 }, (_, c) => (used.has(c) ? 'minmax(0, 1fr)' : '22px'));
  const place = (s: Placed) => ({ gridColumn: aisle && s.column >= 2 ? s.column + 2 : s.column + 1, gridRow: (s.row % MAX_ROWS) + 1 });
  return { columns: tracks.join(' '), place };
}

/** What a passenger sees under an unavailable seat number. */
export const PUBLIC_SEAT_WORD: Record<string, string> = { BOOKED: 'Booked', HELD: 'On hold', BLOCKED: 'Blocked' };

const STATUS_WORD: Record<SeatOccupant['status'], string> = { PAID: 'Paid', REVIEW: 'Checking payment', HOLD: 'On hold' };
const shortName = (name: string) => {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? first + ' ' + rest[rest.length - 1][0].toUpperCase() + '.' : first;
};

function StaffSeat({ seat, stops, style }: { seat: BoardSeat; stops: string[]; style: React.CSSProperties }) {
  const whole = (o: SeatOccupant) => o.from === stops[0] && o.to === stops[stops.length - 1];
  const detail = seat.occupants.length
    ? seat.occupants.map((o) => `${o.name} · ${STATUS_WORD[o.status]} · ${o.from} → ${o.to} · ${o.reference}`).join('\n')
    : seat.state === 'BLOCKED'
      ? 'Blocked'
      : 'Free';
  return (
    <div className={'board-seat ' + seat.state.toLowerCase()} style={style} title={'Seat ' + seat.label + '\n' + detail} aria-label={'Seat ' + seat.label + ': ' + detail.replaceAll('\n', '; ')}>
      <strong>{seat.label}</strong>
      {seat.occupants.length ? (
        seat.occupants.map((o) => (
          <span key={o.reference + o.from} className="board-person">
            <span className="board-name">{shortName(o.name)}</span>
            <small>{STATUS_WORD[o.status]}</small>
            {!whole(o) && <small className="board-leg">{o.from + ' → ' + o.to}</small>}
          </span>
        ))
      ) : (
        <small>{seat.state === 'BLOCKED' ? 'Blocked' : 'Free'}</small>
      )}
    </div>
  );
}

/** Seat map for drivers and admins: every seat number with the passenger on it and their payment status. */
export function StaffSeatMap({ url }: { url: string }) {
  const q = useQuery({ queryKey: ['seat-board', url], queryFn: () => api<SeatBoard>(url), refetchInterval: 10000 });
  if (q.isLoading) return <Skeleton />;
  if (!q.data) return <ErrorBox error={q.error} />;
  const { seats, stops } = q.data;
  const count = (state: BoardSeat['state']) => seats.filter((s) => s.state === state).length;
  const decks = [...new Set(seats.map((s) => s.deck))].sort();
  return (
    <div className="staff-seat-map">
      <p className="board-summary">
        <span className="dot available" /> Free {count('AVAILABLE')}
        <span className="dot held" /> On hold {count('HELD')}
        <span className="dot booked" /> Booked {count('BOOKED')}
        <span className="dot blocked" /> Blocked {count('BLOCKED')}
      </p>
      <div className="seat-map board">
        <div className="seat-front">
          <span>Front</span>
          <CircleGauge size={24} />
        </div>
        {decks.map((deck) => {
          const deckSeats = seats.filter((s) => s.deck === deck).sort((a, b) => a.row - b.row || a.column - b.column);
          const { columns, place } = seatTracks(deckSeats);
          return (
            <div key={deck} className="seat-deck">
              {decks.length > 1 && <h3>{deck === 0 ? 'Lower deck' : 'Upper deck'}</h3>}
              <div className="seat-grid" style={{ gridTemplateColumns: columns }}>
                {deckSeats.map((s) => (
                  <StaffSeat key={s.id} seat={s} stops={stops} style={place(s)} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
