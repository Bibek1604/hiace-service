'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, Empty, ErrorBox, Skeleton } from './common';
import { AdminDriverScope } from './driver-scope';
import { DriverPayment, DriverProfile, DriverRoutes, DriverSchedule, DriverVehicles } from './driver-portal';
import { DriverBookings, DriverHistory, DriverManifest, DriverTrips } from './driver';

/** The driver portal's sections, in the order the driver's own sidebar shows them. */
const SECTIONS = [
  ['schedule', 'Publish route'],
  ['trips', 'Trips'],
  ['bookings', 'Bookings'],
  ['passengers', 'Passengers'],
  ['vehicles', 'Vehicles'],
  ['routes', 'Routes'],
  ['payment', 'Payment accounts'],
  ['profile', 'Profile'],
  ['history', 'History'],
] as const;

type DriverRow = { id: string; name: string; email?: string; mobile?: string; active?: boolean; status?: string };

/** Admin → Driver tools: pick a driver, then work in that driver's portal. */
export function DriverToolsPicker() {
  const [search, setSearch] = useState('');
  const q = useQuery({
    queryKey: ['admin', 'drivers', 'picker', search],
    queryFn: () => api<{ items: DriverRow[] }>('/api/admin/drivers?' + new URLSearchParams(search ? { q: search } : {})),
  });
  return (
    <>
      <h1>Driver tools</h1>
      <p className="muted">
        Everything a driver can do in their own portal, done for them: publish a trip for every day of a week or a month,
        pause or extend those schedules, add walk-in bookings, check passengers in, and manage their vehicles, routes and payment accounts.
      </p>
      <label>
        Find a driver
        <input type="search" value={search} maxLength={100} placeholder="Name, email, mobile or licence" onChange={(e) => setSearch(e.target.value)} />
      </label>
      <ErrorBox error={q.error} />
      {q.isLoading ? (
        <Skeleton />
      ) : (
        <div className="stack">
          {q.data?.items.map((d) => (
            <article className="card spread" key={d.id}>
              <div>
                <h2 style={{ margin: 0 }}>{d.name}</h2>
                <p className="muted" style={{ margin: 0 }}>
                  {[d.mobile, d.email].filter(Boolean).join(' · ')}
                  {d.active === false ? ' · inactive' : ''}
                </p>
              </div>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <Link className="button" href={'/admin/drivers/' + d.id + '/portal/schedule'}>Publish route</Link>
                <Link className="button outline" href={'/admin/drivers/' + d.id + '/portal/trips'}>Trips</Link>
                <Link className="button outline" href={'/admin/drivers/' + d.id + '/portal/bookings'}>Bookings</Link>
              </div>
            </article>
          ))}
          {!q.data?.items.length && <Empty text="No drivers found" detail="Add drivers under Fleet & routes → Drivers." />}
        </div>
      )}
    </>
  );
}

/** One driver's portal, inside the admin portal. Requests go through the admin-only /api/admin/as-driver route. */
export function AdminDriverPortal({ driverId, section, tripId }: { driverId: string; section: string; tripId?: string }) {
  const profile = useQuery({
    queryKey: ['admin', 'driver-portal', driverId],
    queryFn: () => api<{ name: string; email: string; mobile: string }>('/api/admin/as-driver/' + encodeURIComponent(driverId) + '/profile'),
  });
  const base = '/admin/drivers/' + encodeURIComponent(driverId) + '/portal';
  return (
    <>
      <nav className="card stack" aria-label="Driver portal sections">
        <div className="spread">
          <div>
            <small className="muted">Working as driver</small>
            <h2 style={{ margin: 0 }}>{profile.data?.name ?? (profile.isLoading ? '…' : 'Driver')}</h2>
            {profile.data && <p className="muted" style={{ margin: 0 }}>{[profile.data.mobile, profile.data.email].filter(Boolean).join(' · ')}</p>}
          </div>
          <Link className="blue" href="/admin/driver-tools">Choose another driver →</Link>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {SECTIONS.map(([key, label]) => (
            <Link key={key} className={'button' + (key === section ? '' : ' outline')} aria-current={key === section ? 'page' : undefined} href={base + '/' + key}>
              {label}
            </Link>
          ))}
        </div>
        <p className="muted" style={{ margin: 0 }}>Changes made here are saved for this driver and recorded under your admin account in the audit log.</p>
      </nav>
      <ErrorBox error={profile.error} />
      {profile.data && (
        <AdminDriverScope key={driverId} driverId={driverId}>
          <Section section={section} tripId={tripId} />
        </AdminDriverScope>
      )}
    </>
  );
}

function Section({ section, tripId }: { section: string; tripId?: string }) {
  switch (section) {
    case 'schedule': return <DriverSchedule />;
    case 'trips': return tripId ? <DriverManifest tripId={tripId} /> : <DriverTrips />;
    case 'bookings': return <DriverBookings />;
    case 'passengers': return <DriverManifest />;
    case 'vehicles': return <DriverVehicles />;
    case 'routes': return <DriverRoutes />;
    case 'payment': return <DriverPayment />;
    case 'profile': return <DriverProfile />;
    case 'history': return <DriverHistory />;
    default: return null;
  }
}
