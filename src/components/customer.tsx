'use client';
import { DownloadTicket, SignedTicket, Clarification } from './booking-tools';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { matchPlaces, type Place } from '@/lib/place-match';
import {
  BusFront,
  ArrowRight,
  ArrowLeft,
  ArrowLeftRight,
  Clock3,
  Armchair,
  CircleGauge,
  Download,
  Upload,
  CheckCircle2,
  Phone,
  Ticket,
  MapPin,
} from 'lucide-react';
import { api, ErrorBox, Skeleton, Badge, Sheet, Empty, Unavailable, onForm } from './common';
import { NEPAL_MOBILE_PATTERN } from '@/lib/phone';
import { useSite } from './site-context';
import { Button } from './ui/button';
import { money, nepalTime, travelHours } from '@/lib/utils';
import type { BookingView, TripView } from '@/lib/types';
import { PUBLIC_SEAT_WORD, seatTracks } from './seat-board';
import { saveImage } from '@/lib/image-client';
import { CopyTripLink } from './share-link';
const dateLabel = (d: string) =>
  new Date(d).toLocaleDateString('en-GB', {
    timeZone: 'Asia/Kathmandu',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
export function SearchForm({ initial = {} }: { initial?: Record<string, string> }) {
  const copy = useSite().copy;
  const [origin, setOrigin] = useState(initial.origin || ''),
    [destination, setDestination] = useState(initial.destination || ''),
    [date, setDate] = useState(initial.date || '');
  const router = useRouter();
  const locations = useQuery({
    queryKey: ['locations'],
    queryFn: () => api<Place[]>('/api/locations'),
    staleTime: 5 * 60000,
  });
  return (
    <>
      <form
        className="search-form"
        onSubmit={(e) => {
          e.preventDefault();
          const q = new URLSearchParams({ origin, destination, date });
          router.push('/search?' + q);
        }}
      >
        <label className="search-from">
          FROM
          <PlaceInput label="From" value={origin} onChange={setOrigin} placeholder={copy.search.from} places={locations.data ?? []} exclude={destination} />
        </label>
        <label className="search-to">
          TO
          <PlaceInput label="To" value={destination} onChange={setDestination} placeholder={copy.search.to} places={locations.data ?? []} exclude={origin} />
        </label>
        <label>
          TRAVEL DATE
          <input
            aria-label="Travel date"
            type="date"
            value={date}
            min={new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kathmandu' })}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <Button type="submit">
          {copy.search.button} <ArrowRight size={17} />
        </Button>
      </form>
      <div className="search-quick">
        <button
          type="button"
          className="chip"
          disabled={!origin && !destination}
          onClick={() => {
            setOrigin(destination);
            setDestination(origin);
          }}
        >
          <ArrowLeftRight size={14} /> Swap from and to
        </button>
        {[
          ['Today', 0],
          ['Tomorrow', 1],
        ].map(([label, add]) => {
          const value = new Date(Date.now() + Number(add) * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kathmandu' });
          return (
            <button key={label} type="button" className={'chip' + (date === value ? ' active' : '')} aria-pressed={date === value} onClick={() => setDate(date === value ? '' : value)}>
              {label}
            </button>
          );
        })}
      </div>
      <ErrorBox error={locations.error} />
    </>
  );
}
/**
 * A place field with its own suggestion list: matching cities appear as you type (start of the name,
 * any word, a pickup point in the city, or a near misspelling). Arrow keys move, Enter picks, Escape
 * closes. Free text is still allowed, so a stop that is not a listed city can be searched too.
 */
function PlaceInput({ label, value, onChange, placeholder, places, exclude }: { label: string; value: string; onChange: (v: string) => void; placeholder: string; places: Place[]; exclude: string }) {
  const [open, setOpen] = useState(false),
    [active, setActive] = useState(0);
  const id = useId(),
    input = useRef<HTMLInputElement>(null);
  const hits = matchPlaces(places, value, exclude);
  // Nothing to offer when the text already is the only match.
  const shown = open && hits.length > 0 && !(hits.length === 1 && hits[0].name === value && !hits[0].via);
  const pick = (name: string) => {
    onChange(name);
    setOpen(false);
  };
  return (
    <span className="place-field">
      <input
        ref={input}
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={id}
        aria-activedescendant={shown ? id + '-' + active : undefined}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!shown) return setOpen(true);
            setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length);
          } else if (e.key === 'Enter' && shown) {
            e.preventDefault();
            pick(hits[Math.min(active, hits.length - 1)].name);
          } else if (e.key === 'Escape') setOpen(false);
        }}
      />
      {shown && (
        <ul className="place-list" role="listbox" id={id} aria-label={label + ' suggestions'}>
          {hits.map((h, i) => (
            <li
              key={h.name}
              id={id + '-' + i}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'active' : undefined}
              // Picking happens before the input loses focus, so the list does not close first.
              onMouseDown={(e) => {
                e.preventDefault();
                pick(h.name);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <MapPin size={15} aria-hidden />
              <span>
                <strong>{h.name}</strong>
                {h.via && <small>via {h.via}</small>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}
/** Short amenities read as acronyms (AC, TV, USB); longer ones get a capital first letter. */
const amenityLabel = (a: string) => (a.length <= 3 ? a.toUpperCase() : a.charAt(0).toUpperCase() + a.slice(1));
/** The vehicle photo, or a small bus placeholder when there is none or it fails to load. */
function TripPhoto({ images, name, type }: { images: string[]; name: string; type: string }) {
  // Tries each uploaded photo in turn, so one missing file does not hide the others.
  const [index, setIndex] = useState(0);
  const image = images[index];
  return (
    <div className={'trip-media' + (image ? '' : ' no-photo')}>
      {image ? (
        <img className="trip-photo" src={'/api/images/' + image} alt={name} loading="lazy" onError={() => setIndex((i) => i + 1)} />
      ) : (
        <BusFront size={30} strokeWidth={1.5} aria-hidden="true" />
      )}
      <span className="trip-type">{type}</span>
    </div>
  );
}
export function TripCard({ trip: t }: { trip: TripView }) {
  const copy = useSite().copy;
  // The seat page opens on the journey that was searched, with the same fare this card shows.
  const from = t.stops[t.journey.from],
    to = t.stops[t.journey.to],
    partial = t.journey.from !== 0 || t.journey.to !== t.stops.length - 1;
  const journey = partial ? '?' + new URLSearchParams({ from: from.locationId, to: to.locationId }) : '';
  const seats = t.available ?? 0,
    soldOut = seats === 0;
  return (
    <article className={'trip-card' + (soldOut ? ' sold-out' : '')}>
      <TripPhoto images={t.vehicle.images.map((i) => i.key)} name={t.vehicle.name} type={t.vehicle.type} />
      <div className="trip-body">
        <div className="trip-top">
          <h3 className="trip-route">
            {from.name} → {to.name}
          </h3>
          <span className={'seat-pill' + (soldOut ? ' none' : seats <= 5 ? ' few' : '')}>{soldOut ? 'Sold out' : seats + (seats === 1 ? ' seat left' : ' seats left')}</span>
        </div>
        {partial && (
          <p className="trip-note">
            Part of {t.route.origin.name} → {t.route.destination.name}
          </p>
        )}
        <div className="trip-times">
          <div>
            <strong>{nepalTime(t.boardsAt)}</strong>
            <span>{from.name}</span>
          </div>
          <div className="trip-duration">
            <span>
              <Clock3 size={13} /> {travelHours(to.offsetMinutes - from.offsetMinutes)}
            </span>
          </div>
          <div className="end">
            <strong>{nepalTime(t.dropsAt)}</strong>
            <span>{to.name}</span>
          </div>
        </div>
        <p className="trip-vehicle">
          {dateLabel(t.boardsAt)} · {t.vehicle.name} · {t.vehicle.operator}
        </p>
        {t.vehicle.amenities.length > 0 && (
          <ul className="trip-tags" aria-label="Amenities">
            {t.vehicle.amenities.map((a) => (
              <li key={a}>{amenityLabel(a)}</li>
            ))}
          </ul>
        )}
        <div className="trip-footer">
          <span className="price">
            {money(t.fare)} <small>{copy.search.perSeat}</small>
          </span>
          {soldOut ? (
            <span className="button disabled" aria-disabled="true">
              Sold out
            </span>
          ) : (
            <Link href={'/trips/' + t.id + journey} className="button">
              Choose seats <ArrowRight size={15} />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
export function TripResults({ filters = '', home = false, emptyText }: { filters?: string; home?: boolean; emptyText?: string }) {
  const copy = useSite().copy;
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['trips', filters, page],
    queryFn: () =>
      api<{ items: TripView[]; nextPage: number | null }>(
        '/api/trips?' + filters + '&page=' + page,
      ),
  });
  return (
    <>
      <div className="trip-grid">
        {q.isLoading ? (
          <>
            <Skeleton />
            <Skeleton />
          </>
        ) : q.data?.items.length ? (
          q.data.items.map((t) => (
            <TripCard key={t.id} trip={t} />
          ))
        ) : q.error ? (
          <Unavailable error={q.error} retry={() => q.refetch()} text={copy.search.errorTitle} detail={copy.search.errorText} />
        ) : (
          <Empty
            text={copy.search.emptyTitle}
            detail={emptyText ?? (home ? copy.search.emptyHome : copy.search.emptySearch)}
          >
            <Link href="/search" className="button">
              {home ? 'See upcoming rides' : 'Clear search'}
            </Link>
            <Link href="/track-booking" className="button outline">
              Track a booking
            </Link>
          </Empty>
        )}
      </div>
      {!home && !q.isLoading && (page > 1 || q.data?.nextPage) && (
        <div className="pagination">
          <Button variant="outline" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span>Page {page}</span>
          <Button
            variant="outline"
            disabled={!q.data?.nextPage}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </>
  );
}
/** One deck of the seat map, laid out from the seats' real rows and columns. Taken seats say why under the number. */
function SeatDeck({ seats, chosen, disabled, onToggle }: { seats: TripView['seats']; chosen: string[]; disabled: boolean; onToggle: (id: string) => void }) {
  const { columns, place } = seatTracks(seats);
  return (
    <div className="seat-grid" style={{ gridTemplateColumns: columns }}>
      {[...seats]
        .sort((a, b) => a.row - b.row || a.column - b.column)
        .map((s) => {
          const picked = chosen.includes(s.id),
            word = PUBLIC_SEAT_WORD[s.state];
          return (
            <button
              key={s.id}
              type="button"
              aria-label={'Seat ' + s.label + ', ' + (picked ? 'selected' : word?.toLowerCase() ?? 'available')}
              aria-pressed={picked}
              className={'seat ' + (picked ? 'selected' : s.state.toLowerCase())}
              style={place(s)}
              disabled={s.state !== 'AVAILABLE' || disabled}
              onClick={() => onToggle(s.id)}
            >
              <span className="seat-number">{s.label}</span>
              {word && <small className="seat-word">{word}</small>}
            </button>
          );
        })}
    </div>
  );
}
export function TripDetail({ id, from: firstFrom = '', to: firstTo = '' }: { id: string; from?: string; to?: string }) {
  const copy = useSite().copy;
  const [journey, setJourney] = useState({ from: firstFrom, to: firstTo }),
    [boardingPointId, setBoardingPointId] = useState(''),
    [dropPointId, setDropPointId] = useState('');
  const params = new URLSearchParams(journey.from && journey.to ? journey : {});
  const q = useQuery({
    queryKey: ['trip', id, journey.from, journey.to],
    queryFn: () => api<TripView>('/api/trips/' + id + (params.size ? '?' + params : '')),
    refetchInterval: 5000,
    placeholderData: (old) => old,
    retry: false,
  });
  const [selected, setSelected] = useState<string[]>([]),
    [open, setOpen] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState<unknown>(null);
  const router = useRouter();
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('seats_' + id) || '[]');
      if (Array.isArray(saved)) setSelected(saved.filter((x) => typeof x === 'string'));
    } catch {}
  }, [id]);
  const t = q.data,
    valid = selected.filter((s) => t?.seats.some((x) => x.id === s && x.state === 'AVAILABLE'));
  const here = t ? t.stops[t.journey.from] : undefined,
    there = t ? t.stops[t.journey.to] : undefined;
  const fare = t?.fare ?? null,
    closed = !t || !t.bookingOpen || t.status !== 'SCHEDULED' || fare === null;
  function chooseJourney(from: string, to: string) {
    setJourney({ from, to });
    setBoardingPointId('');
    setDropPointId('');
    setError(null);
  }
  async function book(form: FormData) {
    setPending(true);
    setError(null);
    try {
      let key = sessionStorage.getItem('reserve_' + id);
      const trip = {
        fromLocationId: here!.locationId,
        toLocationId: there!.locationId,
        ...(boardingPointId ? { boardingPointId } : {}),
        ...(dropPointId ? { dropPointId } : {}),
      };
      const fingerprint = JSON.stringify({
        seats: valid,
        name: form.get('name'),
        phone: form.get('phone'),
        email: form.get('email'),
        ...trip,
      });
      if (sessionStorage.getItem('reserve_data_' + id) !== fingerprint || !key) {
        key = crypto.randomUUID();
        sessionStorage.setItem('reserve_' + id, key);
        sessionStorage.setItem('reserve_data_' + id, fingerprint);
      }
      const b = await api<{ id: string }>('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          tripId: id,
          seats: valid,
          name: form.get('name'),
          phone: form.get('phone'),
          email: form.get('email'),
          idempotencyKey: key,
          ...trip,
        }),
      });
      localStorage.removeItem('seats_' + id);
      // A finished reservation must not be replayed: picking these seats again later is a new booking.
      sessionStorage.removeItem('reserve_' + id);
      sessionStorage.removeItem('reserve_data_' + id);
      router.push('/booking/' + b.id);
    } catch (e) {
      setError(e);
      await q.refetch();
    } finally {
      setPending(false);
    }
  }
  if (q.isLoading)
    return (
      <main className="container narrow">
        <Skeleton />
      </main>
    );
  if (!t)
    return (
      <main className="container narrow">
        <Unavailable error={q.error} retry={() => q.refetch()} />
      </main>
    );
  const labels = valid.map((s) => t.seats.find((x) => x.id === s)!.label);
  const boardable = t.stops.slice(0, -1).filter((s) => s.allowBoarding),
    droppable = t.stops.slice(t.journey.from + 1).filter((s) => s.allowDropoff),
    pickups = t.points?.filter((p) => p.kind === 'BOARDING' && p.locationId === here!.locationId) ?? [],
    drops = t.points?.filter((p) => p.kind === 'DROPOFF' && p.locationId === there!.locationId) ?? [],
    decks = [...new Set(t.seats.map((s) => s.deck))].sort((a, b) => a - b);
  const toggle = (seat: string) => {
    const next = valid.includes(seat) ? valid.filter((v) => v !== seat) : valid.length < 8 ? [...valid, seat] : valid;
    setSelected(next);
    localStorage.setItem('seats_' + id, JSON.stringify(next));
  };
  return (
    <main className="container narrow">
      <Link href="/search" className="muted row">
        <ArrowLeft size={16} /> Back to rides
      </Link>
      <p className="eyebrow" style={{ marginTop: 25 }}>
        CHOOSE YOUR JOURNEY
      </p>
      <h1>
        {t.route.origin.name} <span className="blue">→</span> {t.route.destination.name}
      </h1>
      <div className="row">
        <Badge status={t.vehicle.type} />
        <span className="muted">
          {dateLabel(t.departure)} · {nepalTime(t.departure)}
        </span>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <CopyTripLink
          tripId={t.id}
          journey={journey.from && journey.to ? journey : undefined}
          title={here!.name + ' → ' + there!.name + ' · ' + dateLabel(t.boardsAt) + ', ' + nepalTime(t.boardsAt)}
          label="Copy link to this ride"
        />
      </div>
      <div className="card">
        <h2>{t.vehicle.name}</h2>
        {t.vehicle.images.length > 0 && (
          <div className="row" style={{ overflowX: 'auto', flexWrap: 'nowrap' }}>
            {t.vehicle.images.map((i) => (
              <img
                key={i.key}
                alt={t.vehicle.name}
                src={'/api/images/' + i.key}
                style={{ width: 240, height: 150, objectFit: 'cover', borderRadius: 12 }}
              />
            ))}
          </div>
        )}
        <dl className="definition">
          <div>
            <dt>Vehicle number</dt>
            <dd>{t.vehicle.registration}</dd>
          </div>
          <div>
            <dt>Driver</dt>
            <dd>{t.assignments[0]?.driver.name || copy.trip.driverPending}</dd>
          </div>
          <div>
            <dt>Pickup</dt>
            <dd>{t.boardingPoint}</dd>
          </div>
          <div>
            <dt>Drop-off</dt>
            <dd>{t.dropPoint}</dd>
          </div>
          <div>
            <dt>Estimated arrival</dt>
            <dd>
              {dateLabel(t.arrival)} · {nepalTime(t.arrival)}
            </dd>
          </div>
          <div>
            <dt>Driver contact</dt>
            <dd>
              <a href={'tel:' + t.vehicle.operatorContact}>{t.vehicle.operatorContact}</a>
            </dd>
          </div>
        </dl>
        <p className="muted">{t.vehicle.description}</p>
        {t.vehicle.amenities.length > 0 && (
          <ul className="trip-tags" aria-label="Amenities" style={{ marginTop: 14 }}>
            {t.vehicle.amenities.map((a) => (
              <li key={a}>{amenityLabel(a)}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="card stack">
        <h2>Your journey</h2>
        {t.stops.length > 2 && (
          <ol className="stop-line" aria-label="Stops on this trip">
            {t.stops.map((s, i) => (
              <li key={s.locationId} className={i >= t.journey.from && i <= t.journey.to ? 'on-journey' : undefined}>
                <strong>{s.name}</strong>
                <small className="muted">{nepalTime(new Date(new Date(t.departure).getTime() + s.offsetMinutes * 60000))}</small>
              </li>
            ))}
          </ol>
        )}
        <div className="grid-2">
          <label>
            Boarding stop
            <select
              value={here!.locationId}
              onChange={(e) => {
                const at = t.stops.findIndex((s) => s.locationId === e.target.value);
                // The drop-off stays if it is still ahead of the new boarding stop.
                chooseJourney(e.target.value, at < t.journey.to ? there!.locationId : t.stops[t.stops.length - 1].locationId);
              }}
            >
              {boardable.map((s) => (
                <option key={s.locationId} value={s.locationId}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Drop-off stop
            <select value={there!.locationId} onChange={(e) => chooseJourney(here!.locationId, e.target.value)}>
              {droppable.map((s) => (
                <option key={s.locationId} value={s.locationId}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          {pickups.length > 0 && (
            <label>
              Pickup point
              <select value={boardingPointId} onChange={(e) => setBoardingPointId(e.target.value)}>
                <option value="">{t.journey.from === 0 ? t.boardingPoint : here!.name}</option>
                {pickups.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.landmark ? ' · ' + p.landmark : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          {drops.length > 0 && (
            <label>
              Drop-off point
              <select value={dropPointId} onChange={(e) => setDropPointId(e.target.value)}>
                <option value="">{t.journey.to === t.stops.length - 1 ? t.dropPoint : there!.name}</option>
                {drops.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.landmark ? ' · ' + p.landmark : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <dl className="definition">
          <div>
            <dt>Boards at</dt>
            <dd>
              {dateLabel(t.boardsAt)} · {nepalTime(t.boardsAt)}
            </dd>
          </div>
          <div>
            <dt>Reaches</dt>
            <dd>
              {dateLabel(t.dropsAt)} · {nepalTime(t.dropsAt)}
            </dd>
          </div>
          <div>
            <dt>Fare per seat</dt>
            <dd className="price">{fare === null ? 'Not sold' : money(fare)}</dd>
          </div>
        </dl>
        {fare === null && <p className="notice">This journey is not sold on this trip. Choose other stops.</p>}
        {!t.bookingOpen && <p className="notice">Booking is closed for this departure.</p>}
      </div>
      <div className="card">
        <div className="spread">
          <div>
            <h2>{copy.trip.seatHeading}</h2>
            <p className="muted">Live availability · Up to 8 seats</p>
          </div>
          <Armchair className="blue" />
        </div>
        <div className="legend">
          {[
            ['Available', '#6bbf92'],
            ['Selected', '#2563eb'],
            ['On hold', '#e5c65b'],
            ['Booked', '#de7f76'],
            ['Blocked', '#bcc5d0'],
          ].map(([name, color]) => (
            <span key={name}>
              <i style={{ background: color }} />
              {name}
            </span>
          ))}
        </div>
        <div className="seat-map">
          <div className="seat-front">
            <span>{copy.trip.front}</span>
            <CircleGauge size={27} />
          </div>
          {decks.map((deck) => (
            <div key={deck} className="seat-deck">
              {decks.length > 1 && <h3>{deck === 0 ? 'Lower deck' : 'Upper deck'}</h3>}
              <SeatDeck seats={t.seats.filter((s) => s.deck === deck)} chosen={valid} disabled={closed} onToggle={toggle} />
            </div>
          ))}
        </div>
        <p className="muted" style={{ textAlign: 'center', fontSize: 'var(--text-caption)' }}>
          Seats are held only after you submit contact details.
        </p>
      </div>
      <ErrorBox error={q.error} />
      <div className="sticky-action">
        <div>
          <small className="muted">
            {labels.length ? 'Seats ' + labels.join(', ') : copy.trip.selectSeats}
          </small>
          <div className="price">{money(valid.length * (fare ?? 0))}</div>
        </div>
        <Button disabled={!valid.length || closed} onClick={() => setOpen(true)}>
          Continue <ArrowRight size={17} />
        </Button>
      </div>
      <Sheet open={open} onOpenChange={setOpen} title={copy.trip.travellerSheet}>
        <p className="notice">
          {here!.name} → {there!.name}
          <br />
          Seats {labels.join(', ')} · {money(valid.length * (fare ?? 0))}
          <br />
          No account needed. Your seats will be held while you pay.
        </p>
        <form onSubmit={onForm(book)} className="stack">
          <label>
            Passenger name
            <input
              name="name"
              required
              minLength={2}
              maxLength={100}
              autoComplete="name"
              placeholder="Full name"
            />
          </label>
          <label>
            Mobile number
            <input
              name="phone"
              required
              type="tel"
              autoComplete="tel"
              pattern={NEPAL_MOBILE_PATTERN}
              title="A Nepali mobile number such as 98XXXXXXXX"
              placeholder="98XXXXXXXX"
            />
          </label>
          <label>
            Email (optional)
            <input
              name="email"
              type="email"
              maxLength={254}
              autoComplete="email"
              placeholder="you@example.com"
            />
          </label>
          <p className="muted" style={{ fontSize: 'var(--text-caption)' }}>
            This contact will be used for all selected seats. Add an email to receive your booking
            number, seats, route and time once payment is confirmed, and to recover your booking later.
          </p>
          <ErrorBox error={error} />
          <Button type="submit" disabled={pending || !valid.length}>
            {pending ? copy.trip.holding : copy.trip.holdButton}
          </Button>
        </form>
      </Sheet>
    </main>
  );
}
function Deadline({ value }: { value: string }) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const run = () => setLeft(Math.max(0, new Date(value).getTime() - Date.now()));
    run();
    const timer = setInterval(run, 1000);
    return () => clearInterval(timer);
  }, [value]);
  return (
    <strong>
      {Math.floor(left / 60000)}:{String(Math.floor(left / 1000) % 60).padStart(2, '0')}
    </strong>
  );
}
export function BookingPage({ id, statusPage = false }: { id: string; statusPage?: boolean }) {
  const copy = useSite().copy;
  const q = useQuery({
    queryKey: ['booking', id],
    queryFn: () => api<BookingView>('/api/bookings/' + id),
    refetchInterval: 8000,
  });
  const history = useQuery({
    queryKey: ['booking-history', id],
    queryFn: () => api<{ items: { action: string; createdAt: string }[] }>('/api/bookings/' + id + '/history'),
    enabled: !!q.data,
  });
  const [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState(''),
    [pending, setPending] = useState(false),
    [error, setError] = useState<unknown>(null);
  const router = useRouter();
  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  async function submit(form: FormData) {
    if (!file) return;
    setPending(true);
    setError(null);
    form.set('image', file);
    try {
      await api('/api/bookings/' + id + '/proof', { method: 'POST', body: form });
      await q.refetch();
      router.push('/booking/' + id + '/status');
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  }
  const b = q.data;
  if (q.isLoading)
    return (
      <main className="container narrow">
        <Skeleton />
      </main>
    );
  if (!b)
    return (
      <main className="container narrow">
        <h1>{copy.booking.accessTitle}</h1>
        <ErrorBox error={q.error} />
        <Link className="button" href="/track-booking">
          {copy.booking.accessButton}
        </Link>
      </main>
    );
  const held = b.status === 'HELD' && new Date(b.expiresAt) > new Date(),
    confirmed = b.status === 'CONFIRMED' && b.payment?.status === 'VERIFIED';
  return (
    <main className="container narrow">
      <p className="eyebrow">{copy.booking.eyebrow}</p>
      <h1>
        {confirmed
          ? copy.booking.readyTitle
          : statusPage
            ? copy.booking.statusTitle
            : copy.booking.completeTitle}
      </h1>
      <div className="row">
        <Badge status={b.status} />
        <Badge status={b.payment?.status || 'UNPAID'} />
      </div>
      <div className="card">
        <div className="spread">
          <div>
            <small className="muted">Booking reference</small>
            <h2 style={{ letterSpacing: 1, margin: '6px 0' }}>{b.reference}</h2>
          </div>
          <Ticket className="blue" size={30} />
        </div>
        <h3>
          {b.journey.from} → {b.journey.to}
        </h3>
        <dl className="definition">
          <div>
            <dt>Passenger</dt>
            <dd>{b.customer.name}</dd>
          </div>
          <div>
            <dt>Contact</dt>
            <dd>{b.customer.phone}</dd>
          </div>
          <div>
            <dt>Boards at</dt>
            <dd>
              {dateLabel(b.journey.boardsAt)}
              <br />
              {nepalTime(b.journey.boardsAt)}
            </dd>
          </div>
          <div>
            <dt>Reaches</dt>
            <dd>
              {dateLabel(b.journey.dropsAt)}
              <br />
              {nepalTime(b.journey.dropsAt)}
            </dd>
          </div>
          <div>
            <dt>Vehicle</dt>
            <dd>
              {b.trip.vehicle.name}
              <br />
              {b.trip.vehicle.registration}
            </dd>
          </div>
          <div>
            <dt>Your seats</dt>
            <dd>{b.seats.map((s) => s.tripSeat.vehicleSeat.label).join(', ')}</dd>
          </div>
          <div>
            <dt>Total payable</dt>
            <dd className="price">{money(b.amount)}</dd>
          </div>
          <div>
            <dt>Boarding point</dt>
            <dd>{b.journey.boardingPoint}</dd>
          </div>
          <div>
            <dt>Drop-off point</dt>
            <dd>{b.journey.dropPoint}</dd>
          </div>
          <div>
            <dt>Driver contact</dt>
            <dd>
              <a href={'tel:' + b.trip.vehicle.operatorContact}>{b.trip.vehicle.operatorContact}</a>
            </dd>
          </div>
        </dl>
      </div>
      {b.status === 'PAYMENT_REVIEW' && (
        <div className="notice">
          <strong>{copy.booking.proofSubmitted}</strong>
          <p>
            The driver will check the actual bank or wallet transaction. Seat review window:{' '}
            <Deadline value={b.expiresAt} />. Uploading a screenshot does not confirm payment.
          </p>
        </div>
      )}
      {b.status === 'PAYMENT_RECONCILIATION_REQUIRED' && (
        <div className="notice">
          <strong>Seats are no longer guaranteed.</strong>
          <p>
            {b.payment?.status === 'VERIFIED'
              ? 'Your payment is verified, but the original seats are unavailable.'
              : 'Your proof is preserved and verification is pending.'}{' '}
            Contact the driver to arrange an alternative seat, trip, or refund.
          </p>
          <a href={'tel:' + b.trip.vehicle.operatorContact} className="button outline">
            <Phone size={16} />
            Contact driver
          </a>
        </div>
      )}
      {b.status === 'EXPIRED' && (
        <div className="notice">
          Your payment deadline passed and seats have been released. If you already paid, contact
          the driver before booking again.
        </div>
      )}
      {b.status === 'CANCELLED' && (
        <div className="notice">
          This booking was cancelled and its seats were released. If you already paid, the driver will contact you about
          your refund.
        </div>
      )}
      {b.status === 'REJECTED' && (
        <div className="error">
          Payment proof was rejected and seats were released. {b.payment?.note} Contact the driver
          if you paid.
        </div>
      )}
      {confirmed && (
        <div className="ticket">
          <CheckCircle2 className="blue" size={36} />
          <h2>{copy.booking.ticketHeading}</h2>
          <p className="ticket-code">{b.reference}</p>
          <p>
            Seats {b.seats.map((s) => s.tripSeat.vehicleSeat.label).join(', ')} · VERIFIED / PAID
          </p>
          <p className="muted">
            Show this ticket to your driver. Please arrive 20 minutes before departure.
          </p>
          <DownloadTicket booking={b} />
          <SignedTicket id={id} />
        </div>
      )}
      {held && (
        <>
          <div className="card">
            <div className="spread">
              <h2>{copy.booking.payHeading}</h2>
              <Badge status="AWAITING PAYMENT" />
            </div>
            <div className="notice">
              Payment deadline <Deadline value={b.expiresAt} />
              <br />
              <small>
                {new Date(b.expiresAt).toLocaleString('en-GB', { timeZone: 'Asia/Kathmandu' })}{' '}
                Nepal time
              </small>
            </div>
            <p className="muted">
              Save this QR to your phone, then open your banking or wallet app and select it from
              your gallery. On a phone you can also press and hold the QR and choose Save image.
            </p>
            <img
              src={'/api/images/' + b.qrSnapshot.imageKey}
              className="qr-image"
              alt={'Payment QR for ' + b.qrSnapshot.label}
            />
            <div style={{ textAlign: 'center' }}>
              <strong>{b.qrSnapshot.label}</strong>
              <p>
                {b.qrSnapshot.accountName}
                {b.qrSnapshot.accountNumber && (
                  <>
                    <br />
                    {b.qrSnapshot.accountNumber}
                  </>
                )}
              </p>
              <SaveQrButton imageKey={b.qrSnapshot.imageKey} reference={b.reference} />
            </div>
            <p className="notice">{b.qrSnapshot.instructions}</p>
            <p>
              Pay exactly <strong>{money(b.amount)}</strong>. Use <strong>{b.reference}</strong> as
              your remarks when possible.
            </p>
          </div>
          <div className="card">
            <h2>{copy.booking.proofHeading}</h2>
            <p className="muted">
              Pay first, then upload a clear screenshot with transaction details. The driver
              confirms your seat after checking the payment.
            </p>
            <form onSubmit={onForm(submit)} className="stack">
              <label>
                Payment screenshot or photo
                <input
                  type="file"
                  name="image"
                  accept="image/*"
                  required
                  onChange={(e) => {
                    setFile(e.target.files?.[0] || null);
                    setError(null);
                  }}
                />
              </label>
              {preview && (
                <img className="proof-preview" src={preview} alt="Payment screenshot preview" />
              )}
              <div className="grid-2">
                <label>
                  Amount paid (NPR)
                  <input
                    name="claimedAmount"
                    type="number"
                    min="1"
                    step="1"
                    required
                    defaultValue={b.amount}
                  />
                </label>
                <label>
                  Bank / wallet used
                  <input name="method" required maxLength={80} placeholder="Bank or wallet name" />
                </label>
              </div>
              <label>
                Transaction reference (if available)
                <input name="transactionRef" maxLength={100} autoComplete="off" />
              </label>
              <label>
                Remarks (optional)
                <textarea name="remarks" maxLength={1000} />
              </label>
              <ErrorBox error={error} />
              <Button type="submit" disabled={pending || !file}>
                <Upload size={17} />
                {pending ? 'Uploading payment proof…' : copy.booking.proofButton}
              </Button>
            </form>
          </div>
        </>
      )}
      {['PAYMENT_REVIEW', 'PAYMENT_RECONCILIATION_REQUIRED'].includes(b.status) && (
        <Clarification id={id} />
      )}
      {b.payment?.note && b.status !== 'REJECTED' && (
        <div className="notice">
          <strong>Message from the driver</strong>
          <p>{b.payment.note}</p>
        </div>
      )}
      <div className="card">
        <h2>Booking history</h2>
        {history.isLoading ? (
          <p className="muted">Loading history…</p>
        ) : history.data?.items.length ? (
          <ol className="history">
            {history.data.items.map((item, index) => (
              <li key={item.createdAt + index}>
                <strong>{item.action.replaceAll('_', ' ').toLowerCase()}</strong>
                <small className="muted"> · {new Date(item.createdAt).toLocaleString('en-GB', { timeZone: 'Asia/Kathmandu' })}</small>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">Your booking updates will appear here.</p>
        )}
      </div>
      <p className="muted">
        Keep your booking reference. On another device, use{' '}
        <Link href="/track-booking" className="blue">
          booking tracking
        </Link>{' '}
        with phone verification.
      </p>
      <ErrorBox error={q.error} />
    </main>
  );
}
export function TrackBooking() {
  const copy = useSite().copy;
  const [challenge, setChallenge] = useState(''),
    [pending, setPending] = useState(false),
    [error, setError] = useState<unknown>(null);
  const router = useRouter();
  async function submit(form: FormData) {
    setPending(true);
    setError(null);
    try {
      if (!challenge) {
        const r = await api<{ challengeId: string }>('/api/track/request', {
          method: 'POST',
          body: JSON.stringify(Object.fromEntries(form)),
        });
        setChallenge(r.challengeId);
      } else {
        const r = await api<{ id: string }>('/api/track/verify', {
          method: 'POST',
          body: JSON.stringify({ challengeId: challenge, code: form.get('code') }),
        });
        router.push('/booking/' + r.id + '/status');
      }
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  }
  return (
    <main className="container narrow">
      <p className="eyebrow">{copy.track.eyebrow}</p>
      <h1>{copy.track.title}</h1>
      <p className="muted">{copy.track.intro}</p>
      <div className="card">
        <form onSubmit={onForm(submit)} className="stack">
          {!challenge ? (
            <>
              <label>
                Booking reference
                <input
                  name="reference"
                  required
                  placeholder="SY-XXXXXXXXXXXX"
                  maxLength={40}
                  autoCapitalize="characters"
                />
              </label>
              <label>
                Booking phone number
                <input
                  type="tel"
                  name="phone"
                  required
                  autoComplete="tel"
                  pattern={NEPAL_MOBILE_PATTERN}
                  title="The Nepali mobile number used for the booking, such as 98XXXXXXXX"
                  placeholder="98XXXXXXXX"
                />
              </label>
            </>
          ) : (
            <>
              <div className="notice">
                If these details match a booking, a six-digit code has been sent to your booking email or phone.
              </div>
              <label>
                Verification code
                <input
                  name="code"
                  required
                  pattern="[0-9]{6}"
                  maxLength={6}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                />
              </label>
            </>
          )}
          <ErrorBox error={error} />
          <Button disabled={pending}>
            {pending
              ? 'Please wait…'
              : challenge
                ? copy.track.verify
                : copy.track.sendCode}
          </Button>
          {challenge && (
            <Button type="button" variant="outline" onClick={() => setChallenge('')}>
              Use different booking details
            </Button>
          )}
        </form>
      </div>
    </main>
  );
}

/** Saves the payment QR as a PNG: the share sheet on iPhone (Save Image → Photos), a download elsewhere. */
function SaveQrButton({ imageKey, reference }: { imageKey: string; reference: string }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(null);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await saveImage(imageKey, 'payment-qr-' + reference + '.png');
          } catch (e) {
            setError(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Download size={16} />
        {busy ? 'Saving…' : 'Save QR image'}
      </Button>
      {!!error && <ErrorBox error={error} />}
    </>
  );
}
