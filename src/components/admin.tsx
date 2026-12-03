'use client';
import { SeatControls } from './seat-controls';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, CheckCircle2, Download, Search, X, Armchair, ChevronLeft, ChevronRight } from 'lucide-react';
import { StaffSeatMap } from './seat-board';
import { adminApi, api, Badge, ErrorBox, Sheet, Skeleton, StaffLink as Link, onForm } from './common';
import { BookingDetail, TicketCheck, TripCancel } from './bookings';
import { Button } from './ui/button';
import { CopyTripLink } from './share-link';
import { PasswordInput } from './ui/password-input';
import { fields } from '@/lib/form-fields';
import { money, travelHours } from '@/lib/utils';
import { NEPAL_MOBILE_PATTERN } from '@/lib/phone';
import type { TripView } from '@/lib/types';
type Row = Record<string, unknown> & { id: string };
type Choice = {
  id: string;
  name?: string;
  label?: string;
  registration?: string;
  type?: string;
  operatorId?: string;
  baseFare?: number;
  fares?: { vehicleType: string; fare: number }[];
  origin?: { name: string };
  destination?: { name: string };
};
const str = (v: unknown) =>
  v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
const nepalInput = (s: string) => {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(s));
  return parts.replace(' ', 'T');
};
/** Each figure opens the list behind it, already filtered. */
const METRICS: [string, string, string][] = [
  ['vehicles', 'Vehicles', '/admin/vehicles'],
  ['drivers', 'Drivers', '/admin/drivers'],
  ['routes', 'Routes', '/admin/routes'],
  ['scheduledTrips', 'Scheduled trips', '/admin/trips?status=SCHEDULED'],
  ['completedTrips', 'Completed trips', '/admin/trips?status=COMPLETED'],
  ['cancelledTrips', 'Cancelled trips', '/admin/trips?status=CANCELLED'],
  ['bookings', 'Total bookings', '/admin/bookings'],
  ['confirmed', 'Confirmed bookings', '/admin/bookings?status=CONFIRMED'],
  ['cancelledBookings', 'Cancelled bookings', '/admin/bookings?status=CANCELLED'],
  ['pending', 'Payments awaiting review', '/admin/payments'],
  ['reconciliation', 'Reconciliation cases', '/admin/bookings?status=PAYMENT_RECONCILIATION_REQUIRED'],
  ['openRefunds', 'Open refunds', '/admin/bookings?status=REFUND_OPEN'],
  ['revenue', 'Verified revenue', '/admin/bookings?status=CONFIRMED'],
  ['refunded', 'Refunds paid', '/admin/bookings?status=REFUND_PAID'],
];
export function AdminDashboard({ reports = false }: { reports?: boolean }) {
  const [days, setDays] = useState(1);
  const q = useQuery({
    queryKey: ['reports', days],
    queryFn: () => api<Record<string, number>>(adminApi('reports?days=' + days)),
    refetchInterval: 15000,
  });
  function csv() {
    const rows = METRICS.map(([k, label]) => '"' + label + '",' + (q.data?.[k] ?? 0));
    const b = new Blob(['﻿metric,value\r\n' + rows.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(b),
      a = document.createElement('a');
    a.href = url;
    a.download = 'sajilo-yatra-report-' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <>
      <p className="eyebrow">OPERATIONS OVERVIEW</p>
      <div className="spread">
        <div>
          <h1>{reports ? 'Reports' : 'Dashboard'}</h1>
          <p className="muted" style={{ margin: 0 }}>Live figures from your records. Periods are Nepal calendar days ending today; work still waiting (scheduled trips, payments, refunds) is always counted in full.</p>
        </div>
        {q.data && (
          <Button variant="outline" onClick={csv}>
            <Download size={16} />
            Export CSV
          </Button>
        )}
      </div>
      <div className="row">{[1, 7, 30].map(value => <Button key={value} variant={days === value ? 'default' : 'outline'} onClick={() => setDays(value)}>{value === 1 ? 'Today' : value + ' days'}</Button>)}</div>
      <ErrorBox error={q.error} />
      {q.isLoading ? (
        <Skeleton />
      ) : q.data ? (
        <div className="stats">
          {METRICS.map(([k, label, href]) => (
            <Link className="stat stat-link" key={k} href={href} aria-label={label + ': open the list'}>
              <span>{label}</span>
              <strong>{k === 'revenue' || k === 'refunded' ? money(q.data[k] ?? 0) : (q.data[k] ?? 0)}</strong>
              <small className="stat-open">View →</small>
            </Link>
          ))}
        </div>
      ) : null}
      <div className="grid-2">
        {(
          <Link href="/admin/payments" className="card">
            <CheckCircle2 className="blue" />
            <h2>Review payment proofs</h2>
            <p className="muted">Verify against actual bank or wallet evidence.</p>
            <span className="blue">Open payment queue →</span>
          </Link>
        )}
        {(
          <Link href="/admin/trips/new" className="card">
            <Plus className="blue" />
            <h2>Schedule a departure</h2>
            <p className="muted">Assign a vehicle, route, and available driver.</p>
            <span className="blue">Create a trip →</span>
          </Link>
        )}
      </div>
      {!!(q.data?.reconciliation || q.data?.openRefunds) && (
        <div className="notice">
          {q.data.reconciliation ? q.data.reconciliation + ' booking(s) need reconciliation (paid, but seats could not be confirmed). ' : ''}
          {q.data.openRefunds ? q.data.openRefunds + ' refund(s) are waiting for a decision or payout. ' : ''}
          Open the booking under Bookings to resolve it.
        </div>
      )}
    </>
  );
}
export function ResourceForm({
  resource,
  record,
  onDone,
}: {
  resource: string;
  record?: Row;
  onDone: (saved?: boolean) => void;
}) {
  const [values, setValues] = useState<Record<string, unknown>>(() => {
    const v = { ...record };
    if (resource === 'vehicles' && record) {
      v.seatLabels = (record.seats as { label: string }[])?.map((s) => s.label) || [];
      v.imageKeys = (record.images as { key: string }[])?.map((i) => i.key) || [];
    }
    if (resource === 'routes' && record)
      v.stopIds = (record.stops as { locationId: string }[])?.map((s) => s.locationId) || [];
    if (resource === 'routes' && v.durationMinutes !== undefined)
      v.durationMinutes = Number(v.durationMinutes) / 60;
    if (resource === 'trips' && record)
      v.driverId = (record.assignments as { driverId: string }[])?.[0]?.driverId;
    for (const f of fields[resource] || []) {
      if (v[f.key] === undefined) v[f.key] = f.default ?? (f.type === 'checkbox' ? false : '');
      if (f.type === 'datetime-local' && v[f.key]) v[f.key] = nepalInput(String(v[f.key]));
      if (f.type === 'list' && Array.isArray(v[f.key])) v[f.key] = (v[f.key] as string[]).join(',');
    }
    return v;
  });
  const [pending, setPending] = useState(false),
    [uploading, setUploading] = useState(false),
    [error, setError] = useState<unknown>(null);
  const tenantOwned = ['vehicles', 'routes', 'payment-qr', 'trips'].includes(resource);
  const [operatorId, setOperatorId] = useState('');
  const operators = useQuery({
    queryKey: ['owners'],
    enabled: tenantOwned && !record,
    queryFn: () => api<{ items: { id: string; name: string }[] }>(adminApi('owners')),
  });
  const catalog = useQuery({
    queryKey: ['catalog'],
    queryFn: () => api<Record<string, Choice[]>>(adminApi('catalog')),
  });
  function change(k: string, v: unknown) {
    setValues((old) => {
      const next = { ...old, [k]: v };
      if (resource === 'trips' && !record && ['vehicleId', 'routeId'].includes(k)) {
        const route = catalog.data?.routes.find((r) => r.id === next.routeId),
          vehicle = catalog.data?.vehicles.find((v) => v.id === next.vehicleId);
        if (route)
          next.fare =
            route.fares?.find((f) => f.vehicleType === vehicle?.type)?.fare ||
            route.baseFare ||
            next.fare;
      }
      return next;
    });
  }
  async function image(key: string, files: FileList | null, multiple: boolean) {
    if (!files?.length) return;
    setUploading(true);
    setError(null);
    try {
      const ids: string[] = [];
      for (const f of Array.from(files)) {
        const form = new FormData();
        form.set('image', f);
        form.set(
          'purpose',
          resource === 'payment-qr' ? 'qr' : resource === 'vehicles' ? 'vehicle' : 'driver',
        );
        const obj = await api<{ id: string }>(adminApi('uploads'), { method: 'POST', body: form });
        ids.push(obj.id);
      }
      change(
        key,
        multiple
          ? [...(Array.isArray(values[key]) ? (values[key] as string[]) : []), ...ids]
          : ids[0],
      );
    } catch (e) {
      setError(e);
    } finally {
      setUploading(false);
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const data: Record<string, unknown> = {};
      for (const f of fields[resource]) {
        let value = values[f.key];
        if (f.type === 'list')
          value = String(value || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        if (f.type === 'images') value = Array.isArray(value) ? value : [];
        if (f.type === 'datetime-local' && value)
          value = new Date(String(value) + ':00+05:45').toISOString();
        if (f.type === 'number') value = Number(value);
        if (resource === 'routes' && f.key === 'durationMinutes') value = Math.round(Number(value) * 60);
        // Empty optional fields arrive as null from the server; they are simply left out, not sent back.
        if ((value === '' || value === null || value === undefined) && !f.required) continue;
        data[f.key] = value;
      }
      if (record?.id) data.id = record.id;
      else if (tenantOwned) {
        if (!operatorId) throw new Error('Choose the driver this belongs to.');
        data.operatorId = operatorId;
      }
      await api(adminApi('') + resource, {
        method: record ? 'PATCH' : 'POST',
        body: JSON.stringify(data),
      });
      onDone(true);
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  }
  return (
    <form className="admin-form stack" onSubmit={submit}>
      <h2>
        {record ? 'Edit' : 'Add'} {resource.replaceAll('-', ' ')}
      </h2>
      {resource === 'trips' && (
        <p className="notice">
          Times use Nepal time. Vehicle, route, departure, and arrival cannot be changed after
          creation. Trip fares can override the route’s configured fare.
        </p>
      )}
      {tenantOwned && !record && (
        <label>
          Driver *
          <select required value={operatorId} onChange={(e) => setOperatorId(e.target.value)}>
            <option value="">Select driver</option>
            {operators.data?.items.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
          </select>
        </label>
      )}
      <div className="grid-2">
        {fields[resource]?.map((f) => (
          <label
            key={f.key}
            style={
              ['textarea', 'images', 'list'].includes(f.type || '')
                ? { gridColumn: '1/-1' }
                : undefined
            }
          >
            {f.label}
            {f.required ? ' *' : ''}
            {f.type === 'checkbox' ? (
              <input
                type="checkbox"
                checked={!!values[f.key]}
                onChange={(e) => change(f.key, e.target.checked)}
              />
            ) : f.type === 'textarea' ? (
              <textarea
                required={f.required}
                value={str(values[f.key])}
                onChange={(e) => change(f.key, e.target.value)}
              />
            ) : f.type === 'select' ? (
              <select
                required={f.required}
                value={str(values[f.key])}
                onChange={(e) => change(f.key, e.target.value)}
              >
                <option value="">Select {f.label.toLowerCase()}</option>
                {f.options?.map((o) => (
                  <option key={o}>{o}</option>
                ))}
                {f.source &&
                  catalog.data?.[f.source]
                    ?.filter((o) => f.source !== 'layouts' || !operatorId || o.operatorId === operatorId)
                    .map((o) => (
                    <option value={o.id} key={o.id}>
                      {o.origin ? o.origin.name + ' → ' + o.destination?.name : o.name || o.label}
                      {o.registration ? ' · ' + o.registration : ''}
                    </option>
                  ))}
              </select>
            ) : f.type === 'image' || f.type === 'images' ? (
              <>
                <input
                  type="file"
                  accept="image/*"
                  multiple={f.type === 'images'}
                  onChange={(e) => image(f.key, e.target.files, f.type === 'images')}
                />
                <div className="row">
                  {(Array.isArray(values[f.key])
                    ? (values[f.key] as string[])
                    : values[f.key]
                      ? [String(values[f.key])]
                      : []
                  ).map((id) => (
                    <div key={id}>
                      <img
                        src={'/api/images/' + id}
                        alt="Uploaded image"
                        style={{ width: 90, height: 90, objectFit: 'contain' }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          change(
                            f.key,
                            f.type === 'images'
                              ? (values[f.key] as string[]).filter((v) => v !== id)
                              : '',
                          )
                        }
                      >
                        Remove
                      </Button>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              f.type === 'password' ? (
                <PasswordInput
                  required={f.required}
                  value={str(values[f.key])}
                  autoComplete="new-password"
                  onChange={(e) => change(f.key, e.target.value)}
                />
              ) : (
                <input
                  type={f.type === 'list' ? 'text' : f.type || 'text'}
                  required={f.required}
                  min={f.type === 'number' ? f.key === 'durationMinutes' ? 0.01 : 1 : undefined}
                  step={f.key === 'durationMinutes' ? 0.01 : undefined}
                  value={str(values[f.key])}
                  onChange={(e) => change(f.key, e.target.value)}
                />
              )
            )}
          </label>
        ))}
      </div>
      <ErrorBox error={error || catalog.error} />
      <div className="row">
        <Button disabled={pending || uploading}>
          {uploading ? 'Uploading…' : pending ? 'Saving…' : record ? 'Save changes' : 'Create'}
        </Button>
        <Button type="button" variant="outline" onClick={() => onDone()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
const DESCRIPTIONS: Record<string, string> = {
  vehicles: 'Buses, microbuses and jeeps, with photos, amenities and seat layout.',
  drivers: 'Driver accounts and licences. Deactivate a driver to keep their trip history.',
  locations: 'Cities and stops shared by every driver.',
  routes: 'Origin, destination and the stops in between.',
  fares: 'Fare per vehicle type for each route.',
  trips: 'Scheduled departures. Download the passenger manifest, or cancel a trip together with its bookings. To repeat a trip every day for a week or a month, use Driver tools → Publish route.',
  bookings: 'Online and walk-in bookings. Open one to see its history, print its ticket, cancel it or settle a refund.',
  'payment-qr': 'Bank and wallet accounts customers pay into.',
  settings: 'Seat hold and payment review times.',
};
const SEARCHABLE = ['vehicles', 'drivers', 'locations', 'routes', 'trips', 'bookings'];
const SEARCH_HINT: Record<string, string> = {
  bookings: 'Reference, name or phone',
  trips: 'Vehicle, registration or place',
  vehicles: 'Name, registration or type',
  drivers: 'Name, email, mobile or licence',
  routes: 'Origin or destination',
  locations: 'Place name',
};
/** Vehicle names in the vehicle, trip and booking lists open that vehicle's hub, on the trip's day. */
function vehicleLink(resource: string, column: string, row: Row): string | null {
  const day = (iso: unknown) => (typeof iso === 'string' ? '?date=' + new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kathmandu' }) : '');
  if (resource === 'vehicles' && column === 'name') return '/admin/vehicles/' + row.id;
  if (resource === 'trips' && column === 'vehicle' && row.vehicleId) return '/admin/vehicles/' + str(row.vehicleId) + day(row.departure);
  const trip = row.trip as { vehicleId?: string; departure?: string } | undefined;
  if (resource === 'bookings' && column === 'trip' && trip?.vehicleId) return '/admin/vehicles/' + trip.vehicleId + day(trip.departure);
  return null;
}
const STATUS_FILTERS: Record<string, string[]> = {
  bookings: ['HELD', 'PAYMENT_REVIEW', 'CONFIRMED', 'PAYMENT_RECONCILIATION_REQUIRED', 'CANCELLED', 'REJECTED', 'EXPIRED', 'REFUND_OPEN', 'REFUND_PAID'],
  trips: ['SCHEDULED', 'BOARDING', 'DEPARTED', 'COMPLETED', 'CANCELLED'],
};
export function AdminResource({
  resource,
  create = false,
}: {
  resource: string;
  create?: boolean;
}) {
  // Links such as the dashboard tiles open a list already filtered (?status=, ?q=).
  const params = useSearchParams();
  const [page, setPage] = useState(1),
    [editing, setEditing] = useState<Row | undefined>(),
    [show, setShow] = useState(create),
    [manual, setManual] = useState(false),
    [opened, setOpened] = useState<string | null>(null),
    [cancelling, setCancelling] = useState<{ id: string; label: string } | null>(null),
    [seatsFor, setSeatsFor] = useState<{ id: string; title: string } | null>(null),
    [search, setSearch] = useState(() => params.get('q')?.slice(0, 100) ?? ''),
    [status, setStatus] = useState(() => params.get('status') ?? ''),
    [notice, setNotice] = useState(''),
    [error, setError] = useState<unknown>(null);
  const client = useQueryClient();
  const deletable = !['bookings', 'settings'].includes(resource);
  const writable = true;
  const refreshAll = () => {
    client.invalidateQueries({ queryKey: ['admin', resource] });
    client.invalidateQueries({ queryKey: ['catalog'] });
    client.invalidateQueries({ queryKey: ['reports'] });
  };
  async function remove(row: Row) {
    const what = resource.replaceAll('-', ' ').replace(/s$/, '');
    if (!window.confirm(`Delete this ${what}? Records still used by trips or bookings are refused — deactivate those instead.`)) return;
    setError(null);
    setNotice('');
    try {
      await api(adminApi('') + resource + '/' + row.id, { method: 'DELETE' });
      if (editing?.id === row.id) setShow(false);
      setNotice('Deleted.');
      refreshAll();
    } catch (e) {
      setError(e);
    }
  }
  const filters = new URLSearchParams({ page: String(page), ...(search ? { q: search } : {}), ...(status ? { status } : {}) });
  const q = useQuery({
    queryKey: ['admin', resource, page, search, status],
    queryFn: () => api<{ items: Row[]; nextPage: number | null }>(adminApi('') + resource + '?' + filters),
    refetchInterval: 20000,
  });
  const title = ({ 'payment-qr': 'Payment QR codes', 'seat-layouts': 'Seat layouts' } as Record<string, string>)[resource] ?? resource.replaceAll('-', ' ');
  const searchable = SEARCHABLE.includes(resource),
    statuses = STATUS_FILTERS[resource];
  const columns: Record<string, string[]> = {
    vehicles: ['name', 'registration', 'type', 'operator', 'active'],
    drivers: ['name', 'email', 'mobile', 'licenseExpiry', 'status'],
    locations: ['name', 'id'],
    routes: ['origin', 'destination', 'distanceKm', 'durationMinutes', 'baseFare', 'active'],
    fares: ['route', 'vehicleType', 'fare'],
    trips: ['vehicle', 'route', 'departure', 'fare', 'status', 'bookingOpen'],
    bookings: ['reference', 'customer', 'trip', 'amount', 'status', 'createdAt'],
    settings: ['holdMinutes', 'reviewMinutes'],
    'payment-qr': ['label', 'accountName', 'operator', 'active'],
  };
  const display = (value: unknown) => {
    if (value && typeof value === 'object') {
      const v = value as Record<string, unknown>;
      if (v.origin)
        return (
          str((v.origin as { name: string }).name) +
          ' → ' +
          str((v.destination as { name: string }).name)
        );
      if (v.route) return display(v.route);
      return str(v.name || v.registration || v.label || '');
    }
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    return str(value);
  };
  return (
    <>
      <p className="eyebrow">ADMINISTRATION</p>
      <div className="spread">
        <div>
          <h1>{title.charAt(0).toUpperCase() + title.slice(1)}</h1>
          {DESCRIPTIONS[resource] && <p className="muted" style={{ margin: 0 }}>{DESCRIPTIONS[resource]}</p>}
        </div>
        <div className="row">
          {resource === 'routes' && (
            <Link href="/admin/locations" className="button outline">
              Locations
            </Link>
          )}
          {!writable ? null : resource === 'bookings' ? (
            <Button onClick={() => setManual(true)}>
              <Plus size={16} />
              Walk-in booking
            </Button>
          ) : (
            <Button
              onClick={() => {
                setEditing(undefined);
                setShow(true);
              }}
            >
              <Plus size={16} />
              {resource === 'settings' ? 'Configure' : 'Add new'}
            </Button>
          )}
        </div>
      </div>
      {(searchable || statuses) && (
        <form
          className="toolbar"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearch(String(new FormData(e.currentTarget).get('q') || '').trim());
          }}
        >
          {searchable && (
            <label className="toolbar-search">
              <Search size={16} aria-hidden="true" />
              <input name="q" key={search} defaultValue={search} placeholder={SEARCH_HINT[resource] || 'Search'} aria-label={'Search ' + title} />
            </label>
          )}
          {statuses && (
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => {
                setPage(1);
                setStatus(e.target.value);
              }}
            >
              <option value="">All statuses</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {s.replaceAll('_', ' ').toLowerCase()}
                </option>
              ))}
            </select>
          )}
          {searchable && <Button variant="outline">Search</Button>}
          {(search || status) && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSearch('');
                setStatus('');
                setPage(1);
              }}
            >
              <X size={15} /> Clear
            </Button>
          )}
        </form>
      )}
      {notice && (
        <p className="notice success" role="status">
          {notice}
        </p>
      )}
      <ErrorBox error={error || q.error} />
      {show && (
        <ResourceForm
          key={editing?.id || 'new'}
          resource={resource}
          record={editing}
          onDone={(saved) => {
            setShow(false);
            if (saved) setNotice(editing ? 'Changes saved.' : 'Created.');
            refreshAll();
          }}
        />
      )}
      {resource === 'trips' && editing && show && <SeatControls tripId={editing.id} />}
      {manual && (
        <ManualBooking
          onClose={(reference) => {
            setManual(false);
            if (reference) setNotice('Walk-in booking ' + reference + ' created.');
            refreshAll();
          }}
        />
      )}
      <Sheet open={!!opened} onOpenChange={(o) => !o && setOpened(null)} title="Booking details" description="Customer, seats, payment and everything that happened to this booking.">
        {opened && <BookingDetail id={opened} onChanged={refreshAll} />}
      </Sheet>
      <Sheet open={!!seatsFor} onOpenChange={(o) => !o && setSeatsFor(null)} title="Seats on this trip" description={seatsFor?.title}>
        {seatsFor && <StaffSeatMap url={adminApi('trips/' + seatsFor.id + '/seats')} />}
      </Sheet>
      <Sheet open={!!cancelling} onOpenChange={(o) => !o && setCancelling(null)} title="Cancel trip">
        {cancelling && (
          <TripCancel
            trip={cancelling}
            onDone={(message) => {
              setCancelling(null);
              setNotice(message);
              refreshAll();
            }}
          />
        )}
      </Sheet>
      {q.isLoading ? (
        <Skeleton />
      ) : (
        <div className="table-wrap">
          <table className="data-table responsive">
            <thead>
              <tr>
                {(columns[resource] || []).map((c) => (
                  <th key={c}>{c.replace(/([A-Z])/g, ' $1')}</th>
                ))}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {q.data?.items.map((row) => (
                <tr key={row.id}>
                  {(columns[resource] || []).map((c) => (
                    <td key={c} data-label={c.replace(/([A-Z])/g, ' $1')}>
                      {c === 'status' ? (
                        <>
                          <Badge status={str(row[c])} />
                          {refundOf(row) && <Badge status={'REFUND_' + refundOf(row)} />}
                        </>
                      ) : ['departure', 'licenseExpiry', 'expiresAt', 'createdAt'].includes(c) ? (
                        new Date(str(row[c])).toLocaleString('en-GB', {
                          timeZone: 'Asia/Kathmandu',
                        })
                      ) : resource === 'routes' && c === 'durationMinutes' ? (
                        travelHours(Number(row[c]))
                      ) : vehicleLink(resource, c, row) ? (
                        <Link className="blue" href={vehicleLink(resource, c, row)!}>
                          {display(row[c])}
                        </Link>
                      ) : (
                        display(row[c])
                      )}
                    </td>
                  ))}
                  <td className="row-actions" data-label="Actions">
                    {resource === 'bookings' ? (
                      <Button variant="outline" onClick={() => setOpened(row.id)}>
                        Open
                      </Button>
                    ) : !writable ? null : (
                      <>
                        <Button
                          variant="outline"
                          onClick={() => {
                            setEditing(row);
                            setShow(true);
                          }}
                        >
                          Edit
                        </Button>
                        {deletable && (
                          <Button
                            variant="destructive"
                            aria-label={'Delete ' + display(row.name ?? row.label ?? row.registration ?? row.id)}
                            onClick={() => remove(row)}
                          >
                            Delete
                          </Button>
                        )}
                      </>
                    )}
                    {resource === 'vehicles' && (
                      <Link className="blue" href={'/admin/vehicles/' + row.id}>
                        {' '}
                        Shifts &amp; bookings →
                      </Link>
                    )}
                    {resource === 'drivers' && (
                      <Link className="blue" href={'/admin/drivers/' + row.id + '/portal/schedule'}>
                        {' '}
                        Driver portal →
                      </Link>
                    )}
                    {resource === 'routes' && (
                      <Link className="blue" href={'/admin/routes/' + row.id}>
                        {' '}
                        Stops →
                      </Link>
                    )}
                    {resource === 'trips' && (
                      <Button variant="outline" onClick={() => setSeatsFor({ id: row.id, title: display(row.route) + ' · ' + new Date(str(row.departure)).toLocaleString('en-GB', { timeZone: 'Asia/Kathmandu', dateStyle: 'medium', timeStyle: 'short' }) })}>
                        <Armchair size={15} /> Seats
                      </Button>
                    )}
                    {resource === 'trips' && (
                      <a className="button outline" href={adminApi('trips/' + row.id + '/manifest')} download>
                        <Download size={15} /> Manifest
                      </a>
                    )}
                    {resource === 'trips' && str(row.status) === 'SCHEDULED' && (
                      <CopyTripLink
                        tripId={row.id}
                        title={display(row.route) + ' · ' + new Date(str(row.departure)).toLocaleString('en-GB', { timeZone: 'Asia/Kathmandu' })}
                      />
                    )}
                    {resource === 'trips' && writable && ['SCHEDULED', 'BOARDING'].includes(str(row.status)) && (
                      <Button
                        variant="destructive"
                        onClick={() =>
                          setCancelling({
                            id: row.id,
                            label: display(row.route) + ' · ' + new Date(str(row.departure)).toLocaleString('en-GB', { timeZone: 'Asia/Kathmandu' }),
                          })
                        }
                      >
                        Cancel trip
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {!q.data?.items.length && (
                <tr>
                  <td colSpan={(columns[resource]?.length || 1) + 1}>
                    {search || status
                      ? 'Nothing matches these filters.'
                      : writable && resource !== 'bookings'
                        ? `No ${title} yet. Use “Add new” to create the first one.`
                        : `No ${title} yet.`}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {(page > 1 || !!q.data?.nextPage) && <div className="pagination">
        <Button variant="outline" onClick={() => setPage((p) => p - 1)} disabled={page === 1}>
          Previous
        </Button>
        <span>{page}</span>
        <Button
          variant="outline"
          onClick={() => setPage((p) => p + 1)}
          disabled={!q.data?.nextPage}
        >
          Next
        </Button>
      </div>}
    </>
  );
}
const refundOf = (row: Row) => {
  const r = (row.cancellation as { refundStatus?: string } | null | undefined)?.refundStatus;
  return r && r !== 'NOT_REQUIRED' ? r : '';
};
function ManualBooking({ onClose }: { onClose: (reference?: string) => void }) {
  const [tripId, setTripId] = useState(''),
    [selected, setSelected] = useState<string[]>([]),
    [pending, setPending] = useState(false),
    [error, setError] = useState<unknown>(null),
    [key] = useState(() => crypto.randomUUID());
  const catalog = useQuery({
    queryKey: ['manual-trips'],
    queryFn: () => api<{ items: Row[] }>(adminApi('trips?status=SCHEDULED&upcoming=1')),
  });
  const trip = useQuery({
    queryKey: ['trip', tripId],
    enabled: !!tripId,
    queryFn: () => api<TripView>('/api/trips/' + tripId),
  });
  async function submit(form: FormData) {
    setPending(true);
    setError(null);
    try {
      const data = {
        ...Object.fromEntries(form),
        tripId,
        seats: selected,
        idempotencyKey: key,
        confirm: form.get('confirm') === 'on',
      };
      const r = await api<{ reference: string }>(adminApi('manual-bookings'), {
        method: 'POST',
        body: JSON.stringify(data),
      });
      onClose(r.reference);
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={onForm(submit)} className="admin-form stack">
      <h2>Walk-in booking</h2>
      <label>
        Trip
        <select
          required
          value={tripId}
          onChange={(e) => {
            setTripId(e.target.value);
            setSelected([]);
          }}
        >
          <option value="">Choose trip</option>
          {catalog.data?.items.map((t) => (
            <option key={t.id} value={t.id}>
              {str((t.vehicle as Row).name)} ·{' '}
              {new Date(str(t.departure)).toLocaleString('en-GB', { timeZone: 'Asia/Kathmandu' })}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        {trip.data?.seats
          .filter((s) => s.state === 'AVAILABLE')
          .map((s) => (
            <label key={s.id}>
              <input
                type="checkbox"
                checked={selected.includes(s.id)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked ? [...selected, s.id] : selected.filter((v) => v !== s.id),
                  )
                }
              />
              {s.label}
            </label>
          ))}
      </div>
      <label>
        Passenger name
        <input name="name" required />
      </label>
      <label>
        Phone
        <input name="phone" type="tel" required pattern={NEPAL_MOBILE_PATTERN} title="A Nepali mobile number such as 98XXXXXXXX" placeholder="98XXXXXXXX" />
      </label>
      <label>
        Email (optional)
        <input name="email" type="email" maxLength={254} />
      </label>
      <label>
        Payment method
        <select name="method">
          <option value="UNPAID">Awaiting payment (expires normally)</option>
          <option value="CASH">Cash received</option>
          <option value="QR">QR payment independently verified</option>
        </select>
      </label>
      <label>
        Receipt / bank evidence
        <input name="bankEvidence" />
      </label>
      <label>
        Reservation notes
        <textarea name="note" required minLength={3} />
      </label>
      <label className="row">
        <input type="checkbox" name="confirm" />I confirm actual receipt for a paid booking.
      </label>
      <ErrorBox error={error || trip.error} />
      <div className="row">
        <Button disabled={pending || !selected.length}>
          {pending ? 'Saving…' : 'Create booking'}
        </Button>
        <Button type="button" variant="outline" onClick={() => onClose()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
type AuditRow = { id: string; action: string; actor: string; targetId: string; createdAt: string; details: unknown };
/** Everything staff and the system did, newest first. Entries can be read here but never changed or removed. */
export function AuditLogPage() {
  const [page, setPage] = useState(1),
    [search, setSearch] = useState('');
  const q = useQuery({
    queryKey: ['audit-log', page, search],
    queryFn: () => api<{ items: AuditRow[]; nextPage: number | null }>(adminApi('audit-log?') + new URLSearchParams({ page: String(page), ...(search ? { q: search } : {}) })),
    refetchInterval: 20000,
  });
  return (
    <>
      <p className="eyebrow">ACCOUNTABILITY</p>
      <h1>Audit log</h1>
      <p className="muted">Every sensitive action on the platform. Entries are permanent and cannot be edited.</p>
      <form
        className="toolbar"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setSearch(String(new FormData(e.currentTarget).get('q') || '').trim());
        }}
      >
        <label className="toolbar-search">
          <Search size={16} aria-hidden="true" />
          <input name="q" key={search} defaultValue={search} placeholder="Action, record id or actor id" aria-label="Search the audit log" />
        </label>
        <Button variant="outline">Search</Button>
        {search && (
          <Button type="button" variant="outline" onClick={() => { setSearch(''); setPage(1); }}>
            <X size={15} /> Clear
          </Button>
        )}
      </form>
      <ErrorBox error={q.error} />
      {q.isLoading ? (
        <Skeleton />
      ) : (
        <div className="table-wrap">
          <table className="data-table responsive">
            <thead>
              <tr>
                <th>When (Nepal time)</th>
                <th>Who</th>
                <th>Action</th>
                <th>Record</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {q.data?.items.map((row) => (
                <tr key={row.id}>
                  <td data-label="When">{new Date(row.createdAt).toLocaleString('en-GB', { timeZone: 'Asia/Kathmandu' })}</td>
                  <td data-label="Who">{row.actor}</td>
                  <td data-label="Action">{row.action.replaceAll('_', ' ').toLowerCase()}</td>
                  <td data-label="Record" className="mono">{row.targetId}</td>
                  <td data-label="Details">
                    <details>
                      <summary>View</summary>
                      <pre style={{ whiteSpace: 'pre-wrap', fontSize: 'var(--text-caption)', margin: 0 }}>{JSON.stringify(row.details, null, 2)}</pre>
                    </details>
                  </td>
                </tr>
              ))}
              {!q.data?.items.length && (
                <tr>
                  <td colSpan={5}>{search ? 'Nothing matches this search.' : 'No activity yet.'}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {(page > 1 || !!q.data?.nextPage) && <div className="pagination">
        <Button variant="outline" onClick={() => setPage((p) => p - 1)} disabled={page === 1}>
          Previous
        </Button>
        <span>{page}</span>
        <Button variant="outline" onClick={() => setPage((p) => p + 1)} disabled={!q.data?.nextPage}>
          Next
        </Button>
      </div>}
    </>
  );
}
export function TicketCheckPage() {
  return (
    <>
      <p className="eyebrow">BOARDING</p>
      <h1>Check tickets</h1>
      <p className="muted">
        Paste the verification code from a passenger’s ticket. Only confirmed, paid tickets for your own trips pass.
      </p>
      <div className="card" style={{ maxWidth: 640 }}>
        <TicketCheck endpoint={adminApi('validate-ticket')} />
      </div>
    </>
  );
}
type Shift = {
  id: string;
  departure: string;
  arrival: string;
  status: string;
  fare: number;
  route: string;
  driver: { name: string; mobile: string } | null;
  booked: number;
  pending: number;
  bookings: { id: string; reference: string; status: string; paymentStatus: string; amount: number; name: string; phone: string; from: string; to: string; seats: string[] }[];
};
type ShiftDay = {
  date: string;
  vehicle: { id: string; name: string; registration: string; type: string; active: boolean; seats: number };
  perDay: Record<string, number>;
  shifts: Shift[];
};
const nepalToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kathmandu' });
const shiftDays = (date: string, n: number) => new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const npClock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kathmandu', hour: '2-digit', minute: '2-digit', hour12: true });

/**
 * One place for everything about a vehicle: pick a day, see its shifts, open the seat sheet and the
 * bookings of any shift, download the manifest, or export a date range. The date lives in the URL
 * (?date=) so a link or a refresh lands on the same day.
 */
export function VehicleProfile({ id }: { id: string }) {
  const router = useRouter(),
    params = useSearchParams();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : nepalToday();
  const setDate = (d: string) => router.replace('/admin/vehicles/' + id + '?date=' + d, { scroll: false });
  const [opened, setOpened] = useState<string | null>(null),
    [sheetFor, setSheetFor] = useState<string | null>(null);
  const client = useQueryClient();
  const q = useQuery({ queryKey: ['vehicle-shifts', id, date], queryFn: () => api<ShiftDay>(adminApi('vehicle-shifts/' + id) + '?date=' + date), refetchInterval: 20000 });
  const d = q.data;
  const days = Array.from({ length: 11 }, (_, i) => shiftDays(date, i - 3));
  const today = nepalToday();
  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/admin/vehicles" className="blue">
          Vehicles
        </Link>{' '}
        <span aria-hidden>›</span> <span>{d ? d.vehicle.name : '…'}</span>
      </nav>
      <div className="vehicle-hub-head">
        <div>
          <h1>{d?.vehicle.name ?? 'Vehicle'}</h1>
          {d && (
            <p className="muted">
              {d.vehicle.registration} · {d.vehicle.type} · {d.vehicle.seats} seats · {d.vehicle.active ? 'Operational' : 'Unavailable'}
            </p>
          )}
        </div>
        <div className="row">
          <a className="button outline" href="#vehicle-export">
            <Download size={15} /> Export
          </a>
          {d && (
            <Link className="button outline" href={'/admin/trips?q=' + encodeURIComponent(d.vehicle.registration)}>
              All trips
            </Link>
          )}
        </div>
      </div>

      <div className="card day-picker">
        <div className="spread">
          <div className="row" style={{ gap: 8 }}>
            <Button variant="outline" aria-label="Previous day" onClick={() => setDate(shiftDays(date, -1))}>
              <ChevronLeft size={16} />
            </Button>
            <input type="date" aria-label="Day" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
            <Button variant="outline" aria-label="Next day" onClick={() => setDate(shiftDays(date, 1))}>
              <ChevronRight size={16} />
            </Button>
            {date !== today && (
              <Button variant="outline" onClick={() => setDate(today)}>
                Today
              </Button>
            )}
          </div>
          <strong>{new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })}</strong>
        </div>
        <div className="day-strip" role="tablist" aria-label="Days with shifts">
          {days.map((x) => (
            <button
              key={x}
              type="button"
              role="tab"
              aria-selected={x === date}
              className={'day-chip' + (x === date ? ' active' : '') + (x === today ? ' today' : '')}
              onClick={() => setDate(x)}
            >
              <span>{new Date(x + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short' })}</span>
              <strong>{Number(x.slice(8))}</strong>
              <small>{d?.perDay[x] ? d.perDay[x] + (d.perDay[x] === 1 ? ' shift' : ' shifts') : '—'}</small>
            </button>
          ))}
        </div>
      </div>

      <ErrorBox error={q.error} />
      {q.isLoading && <Skeleton />}
      {d && !d.shifts.length && (
        <div className="card muted">
          No shifts for this vehicle on this day. Pick another day above, or{' '}
          <Link className="blue" href="/admin/trips/new">
            add a trip
          </Link>
          .
        </div>
      )}
      {d?.shifts.map((t) => {
        const free = Math.max(0, d.vehicle.seats - t.booked - t.pending);
        const open = sheetFor === t.id;
        return (
          <section className="card shift-card" key={t.id}>
            <div className="spread">
              <div>
                <h2 style={{ margin: 0 }}>
                  {npClock(t.departure)} · {t.route}
                </h2>
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  Arrives {npClock(t.arrival)} · Driver {t.driver ? t.driver.name + (t.driver.mobile ? ' (' + t.driver.mobile + ')' : '') : 'not assigned'} · {money(t.fare)} / seat
                </p>
              </div>
              <Badge status={t.status} />
            </div>
            <div className="shift-stats">
              <span>
                <strong>{t.booked}</strong> booked
              </span>
              <span>
                <strong>{t.pending}</strong> awaiting payment
              </span>
              <span>
                <strong>{free}</strong> free
              </span>
              <span className="shift-bar" aria-hidden>
                <i style={{ width: (100 * t.booked) / Math.max(1, d.vehicle.seats) + '%' }} />
                <i className="pending" style={{ width: (100 * t.pending) / Math.max(1, d.vehicle.seats) + '%' }} />
              </span>
            </div>
            <div className="row">
              <Button variant={open ? 'default' : 'outline'} aria-expanded={open} onClick={() => setSheetFor(open ? null : t.id)}>
                <Armchair size={15} /> {open ? 'Hide seat sheet' : 'Seat sheet'}
              </Button>
              <a className="button outline" href={adminApi('trips/' + t.id + '/manifest')} download>
                <Download size={15} /> Manifest
              </a>
            </div>
            {open && <StaffSeatMap url={adminApi('trips/' + t.id + '/seats')} />}
            {t.bookings.length ? (
              <div className="table-wrap">
                <table className="data-table responsive">
                  <thead>
                    <tr>
                      <th>Seats</th>
                      <th>Passenger</th>
                      <th>Contact</th>
                      <th>From → To</th>
                      <th>Booking</th>
                      <th>Payment</th>
                      <th>Amount</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.bookings.map((b) => (
                      <tr key={b.id} className={['CANCELLED', 'REJECTED', 'EXPIRED'].includes(b.status) ? 'row-closed' : undefined}>
                        <td data-label="Seats">
                          <strong>{b.seats.join(', ')}</strong>
                        </td>
                        <td data-label="Passenger">{b.name}</td>
                        <td data-label="Contact">
                          <a className="blue" href={'tel:' + b.phone}>
                            {b.phone}
                          </a>
                        </td>
                        <td data-label="From → To">
                          {b.from} → {b.to}
                        </td>
                        <td data-label="Booking">
                          {b.reference} <Badge status={b.status} />
                        </td>
                        <td data-label="Payment">
                          <Badge status={b.paymentStatus} />
                        </td>
                        <td data-label="Amount">{money(b.amount)}</td>
                        <td className="row-actions" data-label="Actions">
                          <Button variant="outline" onClick={() => setOpened(b.id)}>
                            Open
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted">No bookings on this shift yet.</p>
            )}
          </section>
        );
      })}

      <div id="vehicle-export">
        <VehicleExport key={date} id={id} defaultFrom={date.slice(0, 8) + '01'} defaultTo={date} />
      </div>
      <VehicleDetails id={id} />
      <Sheet open={!!opened} onOpenChange={(o) => !o && setOpened(null)} title="Booking details" description="Customer, seats, payment and everything that happened to this booking.">
        {opened && <BookingDetail id={opened} onChanged={() => void client.invalidateQueries({ queryKey: ['vehicle-shifts', id] })} />}
      </Sheet>
    </>
  );
}

/** The vehicle's photos, amenities and seat labels, folded away below the shifts. */
function VehicleDetails({ id }: { id: string }) {
  type Profile = { name: string; description: string; maintenanceNote: string; amenities: string[]; images: { key: string }[]; seats: { label: string }[] };
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ['vehicle', id], queryFn: () => api<Profile>(adminApi('vehicle-profile/') + id), enabled: open });
  return (
    <details className="card" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>
        <strong>Vehicle details</strong> <span className="muted">photos, amenities, seats and maintenance</span>
      </summary>
      {q.isLoading && <Skeleton />}
      <ErrorBox error={q.error} />
      {q.data && (
        <>
          <div className="row">
            {q.data.images.map((i) => (
              <img alt={q.data.name} key={i.key} src={'/api/images/' + i.key} style={{ width: 220, height: 145, objectFit: 'cover', borderRadius: 12 }} />
            ))}
          </div>
          {q.data.description && <p>{q.data.description}</p>}
          <p>Amenities: {q.data.amenities.join(', ') || 'None listed'}</p>
          <p>Maintenance: {q.data.maintenanceNote || 'No maintenance notes'}</p>
          <div className="row">
            {q.data.seats.map((s) => (
              <Badge key={s.label} status={s.label} />
            ))}
          </div>
        </>
      )}
    </details>
  );
}

/** Download every shift of a vehicle in a date range, with each booked seat, passenger and payment state. */
function VehicleExport({ id, defaultFrom, defaultTo }: { id: string; defaultFrom: string; defaultTo: string }) {
  const [from, setFrom] = useState(defaultFrom),
    [to, setTo] = useState(defaultTo),
    [closed, setClosed] = useState(false);
  const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  const problem = !from || !to ? 'Choose both dates.' : days < 1 ? 'The end date must be on or after the start date.' : days > 93 ? 'Choose at most 93 days.' : '';
  const href = adminApi('vehicle-export/' + id) + '?' + new URLSearchParams({ from, to, ...(closed ? { closed: '1' } : {}) });
  return (
    <div className="card">
      <h2>Export booked seats by shift</h2>
      <p className="muted">One row per booked seat on every departure of this vehicle: date, shift time, route, driver, seat, passenger, contact, stops, booking and payment status.</p>
      <div className="row" style={{ alignItems: 'end', flexWrap: 'wrap', gap: 12 }}>
        <label>
          From
          <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          To
          <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="check-label">
          <input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} /> Include cancelled, rejected and expired
        </label>
        {problem ? (
          <Button disabled>
            <Download size={15} /> Export CSV
          </Button>
        ) : (
          <a className="button" href={href} download>
            <Download size={15} /> Export CSV
          </a>
        )}
      </div>
      {problem && <p className="muted">{problem}</p>}
    </div>
  );
}
