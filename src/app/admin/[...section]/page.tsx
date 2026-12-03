import { notFound } from 'next/navigation';
import { AdminDashboard, AdminResource, VehicleProfile } from '@/components/admin';
import { Payments } from '@/components/payments';
import { AuditLogPage, TicketCheckPage } from '@/components/admin';
import { LayoutEditor, LayoutsAdmin } from '@/components/layouts';
import { RouteStops } from '@/components/route-stops';
import { DriverRequests } from '@/components/driver-requests';
import { SiteContentAdmin } from '@/components/site-admin';
import { LuckyDrawAdmin } from '@/components/lucky-draw';
import { AdminDriverPortal, DriverToolsPicker } from '@/components/admin-driver-portal';
const DRIVER_SECTIONS = ['schedule', 'trips', 'bookings', 'passengers', 'vehicles', 'routes', 'payment', 'profile', 'history'];
export default async function Page({ params }: { params: Promise<{ section: string[] }> }) {
  const { section } = await params,
    resource = section[0];
  if (resource === 'dashboard' || resource === 'reports')
    return <AdminDashboard reports={resource === 'reports'} />;
  if (resource === 'driver-requests') return <DriverRequests />;
  if (resource === 'driver-tools' && !section[1]) return <DriverToolsPicker />;
  // /admin/drivers/<id>/portal/<section>[/<tripId>]: the driver portal, used by an admin for that driver.
  if (resource === 'drivers' && section[1] && section[2] === 'portal') {
    const part = section[3] ?? 'schedule';
    if (!DRIVER_SECTIONS.includes(part) || section.length > (part === 'trips' ? 5 : 4)) notFound();
    return <AdminDriverPortal key={section.join('/')} driverId={section[1]} section={part} tripId={section[4]} />;
  }
  if (resource === 'website') return <SiteContentAdmin />;
  if (resource === 'lucky-draw' && !section[1]) return <LuckyDrawAdmin />;
  if (resource === 'payments') return <Payments />;
  if (resource === 'tickets') return <TicketCheckPage />;
  if (resource === 'audit') return <AuditLogPage />;
  if (resource === 'seat-layouts') return section[1] ? <LayoutEditor id={section[1]} /> : <LayoutsAdmin />;
  if (resource === 'routes' && section[1] && section[1] !== 'new') return <RouteStops id={section[1]} />;
  if (resource === 'vehicles' && section[1] && section[1] !== 'new')
    return <VehicleProfile id={section[1]} />;
  if (
    ![
      'vehicles',
      'drivers',
      'locations',
      'routes',
      'fares',
      'trips',
      'bookings',
      'payment-qr',
      'settings',
    ].includes(resource)
  )
    notFound();
  return (
    <AdminResource key={section.join('/')} resource={resource} create={section[1] === 'new'} />
  );
}
