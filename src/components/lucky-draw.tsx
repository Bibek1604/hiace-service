'use client';
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Gift, Shuffle, Trophy } from 'lucide-react';
import { api, Badge, Empty, ErrorBox, Sheet, Skeleton, useAsk } from './common';
import { Button } from './ui/button';
import { money } from '@/lib/utils';

type Place = { name: string };
type RouteRow = { id: string; origin: Place; destination: Place };
type TripRow = {
  id: string; departure: string; status: string; routeId: string; vehicleId: string;
  vehicle: { name: string; registration: string }; route: { origin: Place; destination: Place };
  confirmedPassengers: number; draws: number;
};
type Entrant = {
  passengerId: string; name: string; phone: string; seatLabel: string; bookingId: string;
  bookingReference: string; bookingAmount: number; bookedBy: string; wonBefore: boolean;
};
type Winner = {
  id: string; position: number; name: string; phone: string; seatLabel: string; bookingReference: string;
  discountPercent: number; status: string; originalAmount: number | null; discountAmount: number | null;
  payoutReference: string | null; note: string;
  appliedBooking: { id: string; reference: string; amount: number; status: string; trip: { departure: string; route: { origin: Place; destination: Place } } } | null;
};
type Draw = {
  id: string; title: string; note: string; status: string; discountPercent: number; winnerCount: number;
  entrants: unknown[]; createdAt: string; confirmedAt: string | null; discardReason: string | null;
  trip: { id: string; departure: string; vehicle: { name: string; registration: string }; route: { origin: Place; destination: Place } };
  winners: Winner[];
};
type Target = {
  id: string; reference: string; status: string; amount: number; winning: boolean; mode: 'discount' | 'cashback'; discountAmount: number;
  customer: { name: string; phone: string }; payment: { status: string } | null;
  trip: { departure: string; route: { origin: Place; destination: Place } };
};

const base = '/api/admin/lucky-draws';
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Kathmandu', dateStyle: 'medium', timeStyle: 'short' });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kathmandu' });
const routeName = (r: { origin: Place; destination: Place }) => r.origin.name + ' → ' + r.destination.name;
const seatOrder = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });
const WINNER_LABEL: Record<string, string> = {
  AWARDED: 'Won, not used yet',
  DISCOUNT_APPLIED: 'Discount applied',
  CASHBACK_DUE: 'Cash-back to pay',
  CASHBACK_PAID: 'Cash-back paid',
  REVOKED: 'Revoked',
};

/** Admin → Lucky draw: choose a trip, choose the entrants, draw winners, then confirm and give out the discounts. */
export function LuckyDrawAdmin() {
  const client = useQueryClient();
  const [routeId, setRouteId] = useState(''),
    [date, setDate] = useState(today),
    [vehicleId, setVehicleId] = useState(''),
    [tripId, setTripId] = useState(''),
    [chosen, setChosen] = useState<Set<string>>(new Set()),
    [seatText, setSeatText] = useState(''),
    [percent, setPercent] = useState('50'),
    [count, setCount] = useState('1'),
    [title, setTitle] = useState(''),
    [note, setNote] = useState(''),
    [result, setResult] = useState<Draw | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(null);
  const catalog = useQuery({ queryKey: ['catalog'], queryFn: () => api<{ routes: RouteRow[] }>('/api/admin/catalog') });
  const trips = useQuery({
    queryKey: ['lucky-trips', date, routeId],
    enabled: !!date,
    queryFn: () => api<{ items: TripRow[] }>(base + '/trips?' + new URLSearchParams({ date, ...(routeId ? { routeId } : {}) })),
  });
  const entrants = useQuery({
    queryKey: ['lucky-entrants', tripId],
    enabled: !!tripId,
    queryFn: () => api<{ items: Entrant[] }>(base + '/entrants?tripId=' + encodeURIComponent(tripId)),
  });
  // Everyone is in the draw when a trip is first opened; a background refresh keeps the admin's choice.
  const [chosenFor, setChosenFor] = useState('');
  useEffect(() => {
    if (entrants.data && chosenFor !== tripId) {
      setChosen(new Set(entrants.data.items.map((e) => e.passengerId)));
      setChosenFor(tripId);
    }
  }, [entrants.data, tripId, chosenFor]);
  const vehicles = useMemo(() => {
    const seen = new Map<string, TripRow['vehicle']>();
    for (const t of trips.data?.items ?? []) seen.set(t.vehicleId, t.vehicle);
    return [...seen.entries()];
  }, [trips.data]);
  const shownTrips = (trips.data?.items ?? []).filter((t) => !vehicleId || t.vehicleId === vehicleId);
  const list = entrants.data?.items ?? [];
  const chosenList = list.filter((e) => chosen.has(e.passengerId));
  const bookingsChosen = new Set(chosenList.map((e) => e.bookingId)).size;

  const pickTrip = (id: string) => { setTripId(id); setResult(null); setError(null); };
  const toggle = (id: string) => setChosen((old) => { const next = new Set(old); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const onlySeats = () => {
    const wanted = new Set(seatText.split(/[\s,]+/).map((s) => s.trim().toUpperCase()).filter(Boolean));
    setChosen(new Set(list.filter((e) => wanted.has(e.seatLabel.toUpperCase())).map((e) => e.passengerId)));
  };
  async function draw() {
    setBusy(true); setError(null);
    try {
      const d = await api<Draw>(base, { method: 'POST', body: JSON.stringify({ tripId, passengerIds: [...chosen], discountPercent: Number(percent), winners: Number(count), title, note }) });
      setResult(d);
      await client.invalidateQueries({ queryKey: ['lucky-draws'] });
    } catch (e) { setError(e); } finally { setBusy(false); }
  }

  return (
    <>
      <h1>Lucky draw</h1>
      <p className="muted">Pick a trip, choose which confirmed passengers take part, set the prize, and draw winners at random. Nothing is final until you confirm the result.</p>

      <section className="card stack">
        <h2><span className="blue">1.</span> Choose the trip</h2>
        <div className="grid-2">
          <label>Route
            <select value={routeId} onChange={(e) => { setRouteId(e.target.value); setVehicleId(''); pickTrip(''); }}>
              <option value="">All routes</option>
              {catalog.data?.routes.map((r) => <option key={r.id} value={r.id}>{routeName(r)}</option>)}
            </select>
          </label>
          <label>Travel date *
            <input type="date" required value={date} onChange={(e) => { setDate(e.target.value); setVehicleId(''); pickTrip(''); }} />
          </label>
          <label>Vehicle
            <select value={vehicleId} onChange={(e) => { setVehicleId(e.target.value); pickTrip(''); }}>
              <option value="">All vehicles</option>
              {vehicles.map(([id, v]) => <option key={id} value={id}>{v.name} · {v.registration}</option>)}
            </select>
          </label>
          <label>Trip *
            <select value={tripId} onChange={(e) => pickTrip(e.target.value)}>
              <option value="">{trips.isLoading ? 'Loading trips…' : shownTrips.length ? 'Choose a trip' : 'No trips on this day'}</option>
              {shownTrips.map((t) => (
                <option key={t.id} value={t.id}>
                  {when(t.departure)} · {routeName(t.route)} · {t.vehicle.registration} · {t.confirmedPassengers} confirmed{t.draws ? ` · ${t.draws} draw${t.draws === 1 ? '' : 's'} so far` : ''}
                </option>
              ))}
            </select>
          </label>
        </div>
        <ErrorBox error={catalog.error || trips.error} />
      </section>

      {tripId && (
        <section className="card stack">
          <div className="spread">
            <h2><span className="blue">2.</span> Choose who takes part</h2>
            <span className="muted">{chosenList.length} of {list.length} seats chosen · {bookingsChosen} booking{bookingsChosen === 1 ? '' : 's'}</span>
          </div>
          <p className="muted" style={{ margin: 0 }}>Only passengers on confirmed, paid bookings are listed. Each seat is one entry, but a booking or phone number can win only once per draw.</p>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <Button type="button" variant="outline" onClick={() => setChosen(new Set(list.map((e) => e.passengerId)))}>All seats</Button>
            <Button type="button" variant="outline" onClick={() => setChosen(new Set())}>Clear</Button>
            <Button type="button" variant="outline" onClick={() => setChosen(new Set(list.filter((e) => !e.wonBefore).map((e) => e.passengerId)))}>Leave out earlier winners</Button>
            <label className="row" style={{ alignItems: 'center', gap: 8 }}>
              <input aria-label="Only these seats" placeholder="Only seats, e.g. A1, B2, C3" value={seatText} onChange={(e) => setSeatText(e.target.value)} style={{ minWidth: 220 }} />
              <Button type="button" variant="outline" disabled={!seatText.trim()} onClick={onlySeats}>Use these seats</Button>
            </label>
          </div>
          <ErrorBox error={entrants.error} />
          {entrants.isLoading ? <Skeleton /> : list.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th scope="col">In draw</th><th scope="col">Seat</th><th scope="col">Passenger</th><th scope="col">Phone</th><th scope="col">Booking</th><th scope="col">Fare paid</th></tr></thead>
                <tbody>
                  {[...list].sort((a, b) => seatOrder(a.seatLabel, b.seatLabel)).map((e) => (
                    <tr key={e.passengerId}>
                      <td><input type="checkbox" aria-label={'Include seat ' + e.seatLabel} checked={chosen.has(e.passengerId)} onChange={() => toggle(e.passengerId)} /></td>
                      <td><strong>{e.seatLabel}</strong></td>
                      <td>{e.name}{e.wonBefore && <> <span className="badge awarded">won before</span></>}</td>
                      <td><a href={'tel:' + e.phone}>{e.phone}</a></td>
                      <td style={{ whiteSpace: 'nowrap' }}>{e.bookingReference}</td>
                      <td>{money(e.bookingAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : !entrants.isLoading && <Empty text="No confirmed passengers on this trip" detail="Only paid, confirmed bookings can take part." />}
        </section>
      )}

      {tripId && list.length > 0 && (
        <section className="card stack">
          <h2><span className="blue">3.</span> Set the prize and draw</h2>
          <div className="grid-2">
            <label>Discount (%) *
              <input type="number" min={1} max={100} required value={percent} onChange={(e) => setPercent(e.target.value)} />
            </label>
            <label>Number of winners *
              <input type="number" min={1} max={Math.max(1, bookingsChosen)} required value={count} onChange={(e) => setCount(e.target.value)} />
            </label>
            <label>Title
              <input maxLength={120} placeholder="e.g. Dashain lucky draw" value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label>Note
              <input maxLength={1000} placeholder="Optional" value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {[10, 20, 30, 50, 100].map((p) => <Button key={p} type="button" variant={String(p) === percent ? 'default' : 'outline'} onClick={() => setPercent(String(p))}>{p}%</Button>)}
          </div>
          <Button disabled={busy || !chosenList.length || !(Number(count) >= 1) || !(Number(percent) >= 1 && Number(percent) <= 100)} onClick={draw}>
            <Shuffle size={17} /> {busy ? 'Drawing…' : `Draw ${Number(count) || ''} winner${Number(count) === 1 ? '' : 's'} from ${chosenList.length} seat${chosenList.length === 1 ? '' : 's'}`}
          </Button>
          <ErrorBox error={error} />
        </section>
      )}

      {result && (
        <section className="stack">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Trophy size={20} className="blue" /> Result</h2>
          <DrawCard draw={result} onChange={setResult} />
        </section>
      )}

      <DrawHistory />
    </>
  );
}

function DrawHistory() {
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['lucky-draws', page], queryFn: () => api<{ items: Draw[]; nextPage: number | null }>(base + '?page=' + page) });
  return (
    <section className="stack">
      <h2>Past draws</h2>
      <ErrorBox error={q.error} />
      {q.isLoading ? <Skeleton /> : q.data?.items.length ? q.data.items.map((d) => <DrawCard key={d.id} draw={d} />) : <Empty text="No lucky draws yet" detail="Draws you run appear here, with their winners." />}
      <div className="row">
        {page > 1 && <Button variant="outline" onClick={() => setPage(page - 1)}>Newer</Button>}
        {q.data?.nextPage && <Button variant="outline" onClick={() => setPage(q.data!.nextPage!)}>Older</Button>}
      </div>
    </section>
  );
}

function DrawCard({ draw, onChange }: { draw: Draw; onChange?: (d: Draw) => void }) {
  const client = useQueryClient();
  const { ask, dialog } = useAsk();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(null),
    [notice, setNotice] = useState(''),
    [applying, setApplying] = useState<Winner | null>(null);
  async function act(path: string, body: unknown, done: string) {
    setBusy(true); setError(null); setNotice('');
    try {
      const d = await api<Draw>(path, { method: 'POST', body: JSON.stringify(body) });
      onChange?.(d);
      setNotice(done);
      await client.invalidateQueries({ queryKey: ['lucky-draws'] });
      await client.invalidateQueries({ queryKey: ['lucky-entrants'] });
      await client.invalidateQueries({ queryKey: ['lucky-trips'] });
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  const discard = async () => {
    const a = await ask({ title: 'Discard this draw', description: 'It stays in the history as discarded. You can run the draw again.', confirm: 'Discard draw', destructive: true, fields: [{ name: 'reason', label: 'Why?', type: 'textarea', required: true, minLength: 3, maxLength: 500 }] });
    if (a) await act(`${base}/${draw.id}/discard`, { reason: a.reason }, 'Draw discarded.');
  };
  const payout = async (w: Winner) => {
    const a = await ask({ title: 'Cash-back paid', description: `Record that ${money(w.discountAmount ?? 0)} was paid back to ${w.name}.`, confirm: 'Save payment', fields: [{ name: 'reference', label: 'Payment reference (wallet or bank transaction ID, or “cash”)', required: true, minLength: 2, maxLength: 200 }, { name: 'note', label: 'Note', type: 'textarea', maxLength: 1000 }] });
    if (a) await act(`/api/admin/lucky-winners/${w.id}/payout`, a, 'Cash-back recorded as paid.');
  };
  const revoke = async (w: Winner) => {
    const a = await ask({ title: 'Revoke this prize', description: 'A price cut is undone if the booking is still unpaid. A paid cash-back or a confirmed discounted booking cannot be revoked.', confirm: 'Revoke prize', destructive: true, fields: [{ name: 'reason', label: 'Why?', type: 'textarea', required: true, minLength: 3, maxLength: 500 }] });
    if (a) await act(`/api/admin/lucky-winners/${w.id}/revoke`, { reason: a.reason }, 'Prize revoked.');
  };
  return (
    <article className="card stack">
      <div className="spread">
        <div>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}><Gift size={18} className="blue" /> {draw.title || 'Lucky draw'} · {draw.discountPercent}% off</h3>
          <p className="muted" style={{ margin: 0 }}>
            {routeName(draw.trip.route)} · {when(draw.trip.departure)} · {draw.trip.vehicle.name} ({draw.trip.vehicle.registration})
            <br />Drawn {when(draw.createdAt)} from {draw.entrants.length} seat{draw.entrants.length === 1 ? '' : 's'} · {draw.winners.length} winner{draw.winners.length === 1 ? '' : 's'}
            {draw.note && <><br />{draw.note}</>}
            {draw.discardReason && <><br />Discarded: {draw.discardReason}</>}
          </p>
        </div>
        <Badge status={draw.status} />
      </div>
      {notice && <p className="notice success" role="status">{notice}</p>}
      <ErrorBox error={error} />
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th scope="col">#</th><th scope="col">Winner</th><th scope="col">Seat</th><th scope="col">Booking</th><th scope="col">Prize</th><th scope="col">Status</th>{draw.status === 'CONFIRMED' && <th scope="col">Actions</th>}</tr></thead>
          <tbody>
            {draw.winners.map((w) => (
              <tr key={w.id}>
                <td>{w.position}</td>
                <td><strong>{w.name}</strong><br /><a href={'tel:' + w.phone}>{w.phone}</a></td>
                <td>{w.seatLabel}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{w.bookingReference}</td>
                <td>{w.discountPercent}% off{w.discountAmount != null && <><br /><small className="muted">{money(w.discountAmount)} of {money(w.originalAmount ?? 0)}</small></>}</td>
                <td>
                  {draw.status === 'DRAWN' ? 'Waiting for confirmation' : draw.status === 'DISCARDED' ? 'Draw discarded' : WINNER_LABEL[w.status] ?? w.status}
                  {w.appliedBooking && <><br /><small className="muted">on {w.appliedBooking.reference} · {routeName(w.appliedBooking.trip.route)}, {when(w.appliedBooking.trip.departure)}</small></>}
                  {w.payoutReference && <><br /><small className="muted">Ref: {w.payoutReference}</small></>}
                </td>
                {draw.status === 'CONFIRMED' && (
                  <td>
                    <div className="row" style={{ flexWrap: 'wrap' }}>
                      {w.status === 'AWARDED' && <Button variant="outline" disabled={busy} onClick={() => setApplying(w)}>Apply discount</Button>}
                      {w.status === 'CASHBACK_DUE' && <Button variant="outline" disabled={busy} onClick={() => payout(w)}>Mark paid</Button>}
                      {['AWARDED', 'DISCOUNT_APPLIED', 'CASHBACK_DUE'].includes(w.status) && <Button variant="destructive" disabled={busy} onClick={() => revoke(w)}>Revoke</Button>}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {draw.status === 'DRAWN' && (
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <Button disabled={busy} onClick={() => act(`${base}/${draw.id}/confirm`, {}, 'Winners confirmed and saved. You can now apply their discounts.')}>Confirm and save winners</Button>
          <Button variant="outline" disabled={busy} onClick={discard}>Discard</Button>
        </div>
      )}
      {applying && <ApplySheet winner={applying} onClose={() => setApplying(null)} onDone={(d) => { setApplying(null); onChange?.(d); setNotice('Discount saved.'); void client.invalidateQueries({ queryKey: ['lucky-draws'] }); }} />}
      {dialog}
    </article>
  );
}

/** Choose where a winner's discount goes: the winning booking, or another live booking with the same phone (e.g. the return trip). */
function ApplySheet({ winner, onClose, onDone }: { winner: Winner; onClose: () => void; onDone: (d: Draw) => void }) {
  const q = useQuery({ queryKey: ['lucky-targets', winner.id], queryFn: () => api<{ items: Target[] }>(`/api/admin/lucky-winners/${winner.id}/targets`) });
  const [bookingId, setBookingId] = useState(''),
    [note, setNote] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(null);
  const chosen = q.data?.items.find((t) => t.id === bookingId);
  async function save() {
    setBusy(true); setError(null);
    try { onDone(await api<Draw>(`/api/admin/lucky-winners/${winner.id}/apply`, { method: 'POST', body: JSON.stringify({ bookingId, note }) })); }
    catch (e) { setError(e); } finally { setBusy(false); }
  }
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={`Apply ${winner.discountPercent}% off for ${winner.name}`} description="Choose the booking that gets the discount. Bookings made with the winner’s phone number are listed, so the discount can go to their return journey.">
      <ErrorBox error={q.error || error} />
      {q.isLoading ? <Skeleton /> : q.data?.items.length ? (
        <div className="stack">
          {q.data.items.map((t) => (
            <label key={t.id} className="card row" style={{ alignItems: 'flex-start', gap: 12, cursor: 'pointer' }}>
              <input type="radio" name="target" checked={bookingId === t.id} onChange={() => setBookingId(t.id)} />
              <span>
                <strong>{t.reference}</strong> {t.winning && <span className="badge confirmed">winning booking</span>}<br />
                {routeName(t.trip.route)} · {when(t.trip.departure)}<br />
                <small className="muted">
                  {t.mode === 'discount'
                    ? `Not paid yet: the price drops from ${money(t.amount)} to ${money(t.amount - t.discountAmount)}.`
                    : !t.payment || t.payment.status === 'UNPAID'
                      ? `The prize covers the whole fare: the passenger pays ${money(t.amount)} as usual and gets ${money(t.discountAmount)} back.`
                      : `Already paid: ${money(t.discountAmount)} is paid back to the passenger.`}
                </small>
              </span>
            </label>
          ))}
          <label>Note<textarea maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></label>
          <Button disabled={busy || !chosen} onClick={save}>{busy ? 'Saving…' : chosen ? (chosen.mode === 'discount' ? `Lower the price by ${money(chosen.discountAmount)}` : `Record ${money(chosen.discountAmount)} cash-back`) : 'Choose a booking'}</Button>
        </div>
      ) : (
        <Empty text="No booking can take this discount" detail="The winning booking and every booking with this phone number is cancelled, finished or already discounted." />
      )}
    </Sheet>
  );
}
