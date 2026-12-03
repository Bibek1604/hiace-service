'use client';
import Link from 'next/link';
import { BusFront, ArrowRight, ShieldCheck, Ticket, Search, House, LogOut, ChevronLeft, Menu, BarChart3, BookOpen, CalendarClock, CalendarDays, CarFront, CreditCard, MapPin, FileText, LayoutDashboard, Map, Settings, UserRound, Users, WalletCards, History, Gift } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Button } from './ui/button';
import { InstallApp } from './pwa';
import { prepareImage } from '@/lib/image-client';
import type { SiteContent } from '@/lib/site-content';
import { useSite } from './site-context';
/** A refused or failed API call. `reference` matches the requestId in the server logs. */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reference?: string,
  ) {
    super(message);
  }
}
/** Vercel refuses request bodies over 4.5 MB before they reach the app, so larger files are stopped here. */
const MAX_UPLOAD_BYTES = 4.4 * 1024 * 1024;
const TOO_LARGE = 'This image is too large. Please choose one under 4 MB.';
function messageForStatus(status: number) {
  if (status === 401) return 'Your session has ended. Please sign in again.';
  if (status === 403) return 'You don’t have permission to do that.';
  if (status === 404) return 'We couldn’t find that. It may have been removed.';
  if (status === 408 || status === 504) return 'That took too long. Please try again.';
  if (status === 409) return 'This was changed a moment ago. Refresh and try again.';
  if (status === 413) return TOO_LARGE;
  if (status === 429) return 'Too many attempts. Please wait a moment and try again.';
  if (status >= 500) return 'The service is temporarily unavailable. Please try again in a moment.';
  return 'Something went wrong. Please try again.';
}
export async function api<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  if (init?.body instanceof FormData) {
    // Phone photos (HEIC, large camera shots, files without a type) are converted before they are sent.
    const form = new FormData();
    for (const [key, value] of init.body.entries())
      form.append(key, value instanceof File && value.size ? await prepareImage(value) : value);
    init = { ...init, body: form };
  }
  if (init?.body instanceof FormData)
    for (const value of init.body.values())
      if (value instanceof File && value.size > MAX_UPLOAD_BYTES) throw new ApiRequestError(TOO_LARGE, 413);
  let r: Response;
  try {
    r = await fetch(url, {
      ...init,
      headers: {
        ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...init?.headers,
      },
    });
  } catch {
    throw new Error('Unable to reach the server. Check your connection and try again.');
  }
  let data;
  try {
    data = await r.json();
  } catch {
    throw new ApiRequestError(
      r.ok ? 'We got an unexpected reply from the server. Please refresh and try again.' : messageForStatus(r.status),
      r.status,
    );
  }
  if (!r.ok)
    throw new ApiRequestError(
      data?.error || messageForStatus(r.status),
      r.status,
      r.status >= 500 && typeof data?.requestId === 'string' ? data.requestId.slice(0, 8) : undefined,
    );
  return data;
}
/**
 * Submit handler for a form. Unlike `<form action>`, which in React 19 clears every field once the action
 * returns (even when the server refused it), this keeps what the person typed. Reset explicitly on success.
 */
export const onForm =
  (fn: (data: FormData, form: HTMLFormElement) => unknown) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void fn(new FormData(e.currentTarget), e.currentTarget);
  };
export const adminApi = (p: string) => `/api/admin/${p}`;
export const StaffLink = Link;
export function ErrorBox({ error }: { error: unknown }) {
  return error ? (
    <div role="alert" className="error">
      {error instanceof Error ? error.message : String(error)}
      {error instanceof ApiRequestError && error.reference && (
        <small style={{ display: 'block', marginTop: 4, opacity: 0.8 }}>Reference: {error.reference}</small>
      )}
    </div>
  ) : null;
}
export function Skeleton() {
  return (
    <div className="skeleton" aria-label="Loading">
      <div />
      <div />
      <div />
    </div>
  );
}
export function Badge({ status }: { status: string }) {
  // One class from the status, so free text such as an amenity can never pick up layout classes (sheet, card, row).
  return <span className={'badge ' + status.toLowerCase().replace(/[^a-z0-9_]+/g, '-')}>{status.replaceAll('_', ' ')}</span>;
}
export function Sheet({
  open,
  onOpenChange,
  title,
  description = 'Complete the details below to continue.',
  children,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="sheet">
          <div className="sheet-handle" />
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.Description className="muted">{description}</Dialog.Description>
          {children}
          <Dialog.Close asChild>
            <Button variant="outline">Close</Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export type AskField = {
  name: string;
  label: string;
  type?: 'text' | 'textarea' | 'number' | 'date' | 'checkbox';
  required?: boolean;
  min?: number | string;
  minLength?: number;
  maxLength?: number;
  defaultValue?: string;
  placeholder?: string;
};
type Ask = { title: string; description?: string; confirm: string; destructive?: boolean; fields: AskField[] };
/**
 * In-page replacement for window.prompt: labelled fields, native validation, and a promise of the answers
 * (null when dismissed). Render `dialog` once in the component that calls `ask`.
 */
export function useAsk() {
  const [asked, setAsked] = useState<(Ask & { resolve: (answers: Record<string, string> | null) => void }) | null>(null);
  const ask = (a: Ask) => new Promise<Record<string, string> | null>((resolve) => setAsked({ ...a, resolve }));
  const close = (answers: Record<string, string> | null) => {
    asked?.resolve(answers);
    setAsked(null);
  };
  const dialog = (
    <Sheet open={!!asked} onOpenChange={(o) => !o && close(null)} title={asked?.title ?? ''} description={asked?.description}>
      {asked && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            close(Object.fromEntries([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v)])));
          }}
        >
          {asked.fields.map((f) =>
            f.type === 'checkbox' ? (
              <label className="row" key={f.name}>
                <input type="checkbox" name={f.name} required={f.required} />
                {f.label}
              </label>
            ) : f.type === 'textarea' ? (
              <label key={f.name}>
                {f.label}
                <textarea name={f.name} required={f.required} minLength={f.minLength} maxLength={f.maxLength} defaultValue={f.defaultValue} placeholder={f.placeholder} />
              </label>
            ) : (
              <label key={f.name}>
                {f.label}
                <input name={f.name} type={f.type ?? 'text'} required={f.required} min={f.min} minLength={f.minLength} maxLength={f.maxLength} defaultValue={f.defaultValue} placeholder={f.placeholder} />
              </label>
            ),
          )}
          <Button variant={asked.destructive ? 'destructive' : 'default'}>{asked.confirm}</Button>
        </form>
      )}
    </Sheet>
  );
  return { ask, dialog };
}
const hidden = (p: string) => ['/admin', '/driver', '/staff'].some((x) => p.startsWith(x));
/**
 * The browser pathname can differ from the server pathname when a deployment or service worker
 * rewrites a navigation. Defer pathname-only presentation until after hydration to keep the HTML stable.
 */
function useHydratedPathname() {
  const pathname = usePathname();
  const [path, setPath] = useState<string | null>(null);
  useEffect(() => setPath(pathname), [pathname]);
  return path;
}
/** The admin-uploaded logo, or the built-in Yatru Booking mark. Decorative (alt=""): the brand name always sits next to it, so naming it again would make screen readers say it twice. */
export function Logo({ site, size }: { site: SiteContent; size?: number }) {
  return <img src={site.brand.logo || '/logo.svg'} alt="" className="brand-logo" width={size ?? 44} height={size ?? 44} style={size ? { width: size, height: size } : undefined} />;
}
export function Header({ site }: { site: SiteContent }) {
  const path = useHydratedPathname();
  if (path && hidden(path)) return null;
  return (
    <>
      <header className={'header' + (path === '/' ? ' home-header' : '')}>
        <Link href="/" className="brand">
          <Logo site={site} />
          <span>
            {site.brand.name}
            <small>{site.brand.tagline.toUpperCase()}</small>
          </span>
        </Link>
        <nav>
          <Link href="/search">{site.copy.nav.findRide}</Link>
          <Link href="/track-booking" className="track-link">
            <Ticket size={17} />
            {site.copy.nav.myBooking}
          </Link>
          <InstallApp />
        </nav>
      </header>
      <nav className="mobile-nav" aria-label="Main navigation">
        <Link href="/" aria-current={path === '/' ? 'page' : undefined}>
          <House size={20} />
          {site.copy.nav.home}
        </Link>
        <Link href="/search" aria-current={path?.startsWith('/search') ? 'page' : undefined}>
          <Search size={20} />
          {site.copy.nav.findRide}
        </Link>
        <Link href="/track-booking" aria-current={path?.startsWith('/track-booking') ? 'page' : undefined}>
          <Ticket size={20} />
          {site.copy.nav.myBooking}
        </Link>
        <InstallApp />
      </nav>
    </>
  );
}
export function Footer({ site }: { site: SiteContent }) {
  const path = useHydratedPathname();
  if (path && (path.startsWith('/admin') || path.startsWith('/driver'))) return null;
  const f = site.footer,
    t = site.copy.nav;
  return (
    <>
    {path && path !== '/' && !path.startsWith('/staff') && <BookingSteps />}
    <footer className="site-footer">
      <div className={'site-footer-grid' + (f.phone || f.email || f.address ? '' : ' no-contact')}>
        <div>
          <Link href="/" className="brand">
            <Logo site={site} />
            <span>{site.brand.name}</span>
          </Link>
          <p>{f.about}</p>
        </div>
        <div>
          <h4>{t.footerTravel}</h4>
          <Link href="/search">{t.findRide}</Link>
          <Link href="/track-booking">{t.myBooking}</Link>
          {f.links.map((l) => (
            <a key={l.label + l.href} href={l.href}>
              {l.label}
            </a>
          ))}
        </div>
        {(f.phone || f.email || f.address) && (
          <div>
            <h4>{t.footerContact}</h4>
            {f.phone && <a href={'tel:' + f.phone}>{f.phone}</a>}
            {f.email && <a href={'mailto:' + f.email}>{f.email}</a>}
            {f.address && <span>{f.address}</span>}
          </div>
        )}
        <div>
          <h4>{t.footerHelp}</h4>
          <Link href="/refund-policy">Cancellation &amp; refunds</Link>
          <Link href="/terms">Terms of use</Link>
          <Link href="/privacy">Privacy</Link>
          <InstallApp heading={t.footerApp} />
          {t.footerStaff && (
            <Link className="footer-staff" href="/staff/sign-in">
              {t.footerStaff}
            </Link>
          )}
        </div>
      </div>
      <p className="copyright">
        &copy; {new Date().getFullYear()} {f.copyright}
      </p>
    </footer>
    </>
  );
}
/** How booking works, shown above the footer on every public page except the home page. */
function BookingSteps() {
  return (
    <section className="container journey-steps" aria-labelledby="journey-steps-title">
      <div className="section-title">
        <div>
          <p className="eyebrow">SIMPLE BOOKING</p>
          <h2 className="display" id="journey-steps-title">Book your seat in three clear steps</h2>
        </div>
      </div>
      <div className="journey-step-grid">
        <div className="journey-step"><span className="step-number">1</span><MapPin size={22} /><h3>Choose your route</h3><p>Search your departure, destination, and travel date.</p></div>
        <div className="journey-step"><span className="step-number">2</span><CalendarDays size={22} /><h3>Select a departure</h3><p>Compare available trips, timings, and seats before you continue.</p></div>
        <div className="journey-step"><span className="step-number">3</span><CreditCard size={22} /><h3>Pay and travel</h3><p>Pay by QR, upload the proof, and keep your ticket ready.</p></div>
      </div>
    </section>
  );
}
/** Operator permissions for showing or hiding actions; null means every permission (platform admin). */
export function StaffShell({
  role,
  name,
  children,
}: {
  role: 'admin' | 'driver';
  name: string;
  children: React.ReactNode;
}) {
  const pathname = useHydratedPathname();
  const site = useSite();
  const [collapsed, setCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const groups = role === 'admin'
    ? [
        { label: 'Overview', links: ['dashboard'] },
        // Daily work first; the setup pages change rarely, so they sit below.
        { label: 'Daily work', links: ['trips', 'driver-tools', 'bookings', 'payments', 'lucky-draw', 'vehicles', 'driver-requests'] },
        { label: 'Fleet & routes', links: ['drivers', 'seat-layouts', 'routes', 'locations', 'fares', 'payment-qr'] },
        { label: 'Reports & settings', links: ['reports', 'audit', 'tickets', 'website', 'settings'] },
      ]
    : [
        { label: 'My workspace', links: ['profile', 'vehicles', 'routes', 'payment'] },
        { label: 'Trip management', links: ['schedule', 'trips', 'bookings', 'passengers'] },
        { label: 'Records', links: ['history'] },
      ];
  const labels: Record<string, string> = { 'seat-layouts': 'seat layouts', 'payment-qr': 'payment accounts', schedule: 'publish route', 'driver-requests': 'driver changes', 'driver-tools': 'driver tools', audit: 'audit log', ...(role === 'admin' ? { vehicles: 'vehicles & shifts' } : {}) };
  const icons: Record<string, React.ComponentType<{ size?: number }>> = {
    dashboard: LayoutDashboard, drivers: Users, 'driver-tools': CalendarClock, 'lucky-draw': Gift, 'driver-requests': FileText, locations: Map, audit: History, vehicles: CarFront, 'seat-layouts': LayoutDashboard, routes: Map, fares: WalletCards,
    trips: CalendarClock, bookings: BookOpen, payments: CreditCard, 'payment-qr': CreditCard, reports: BarChart3, tickets: Ticket,
    website: FileText, settings: Settings, profile: UserRound, payment: CreditCard, schedule: CalendarClock, passengers: Users, history: History,
  };
  const labelOf = (l: string) => labels[l] ?? l.replaceAll('-', ' ');
  const hrefOf = (l: string) => '/' + role + '/' + l;
  const isActive = (l: string) => pathname === hrefOf(l) || !!pathname?.startsWith(hrefOf(l) + '/');
  // The four sections people use most on a phone; everything else is one tap away under More.
  const tabs = role === 'admin' ? ['dashboard', 'bookings', 'payments', 'trips'] : ['trips', 'bookings', 'schedule', 'passengers'];
  const tabLabels: Record<string, string> = { schedule: 'Publish' };
  const signOut = async () => {
    await api('/api/auth/logout', { method: 'POST', body: '{}' });
    location.href = '/staff/sign-in';
  };
  return (
    <div className={'staff-shell' + (collapsed ? ' sidebar-collapsed' : '')}>
      <header className="staff-topbar">
        <Link className="brand" href={'/' + role} aria-label={site.brand.name + ' home'}>
          <Logo site={site} size={30} />
          <span>{site.brand.name}<small>{role} portal</small></span>
        </Link>
        <span className="staff-topbar-user">{name}</span>
      </header>
      <aside>
        <div className="sidebar-top">
        <Link className="brand" href={'/' + role} aria-label={site.brand.name + ' home'}>
          <Logo site={site} size={32} />
          {!collapsed && <span>{site.brand.name}<small>{role} portal</small></span>}
        </Link>
        <button className="sidebar-collapse" type="button" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed((value) => !value)}><ChevronLeft size={17} /></button>
        </div>
        <nav>
          {groups.map((group) => <section className="sidebar-group" key={group.label}>
            {!collapsed && <p>{group.label}</p>}
            {group.links.map((l, index) => {
              const href = '/' + role + '/' + l;
              const active = pathname === href || !!pathname?.startsWith(href + '/');
              const Icon = icons[l] ?? FileText;
              return <Link key={l} href={href} title={labelOf(l)} aria-label={labelOf(l)} className={active ? 'nav-active' : undefined} aria-current={active ? 'page' : undefined}>
                <span className={'sidebar-icon tone-' + (index % 5)}><Icon size={17} /></span>
                {!collapsed && <span>{labelOf(l)}</span>}
              </Link>;
            })}
          </section>)}
        </nav>
        {!collapsed && <small className="sidebar-user">{name}<span>{role}</span></small>}
        <Button variant="outline" aria-label="Sign out" onClick={signOut}>
          <LogOut size={16} />
          {!collapsed && <span className="sign-out-label">Sign out</span>}
        </Button>
      </aside>
      <div className="staff-content">
        {children}
      </div>
      <nav className="staff-tabs" aria-label="Main navigation">
        {tabs.map((l) => {
          const Icon = icons[l] ?? FileText;
          return (
            <Link key={l} href={hrefOf(l)} aria-current={isActive(l) ? 'page' : undefined}>
              <Icon size={21} />
              {tabLabels[l] ?? labelOf(l)}
            </Link>
          );
        })}
        <button type="button" className={tabs.some(isActive) ? undefined : 'tab-active'} aria-haspopup="dialog" onClick={() => setMoreOpen(true)}>
          <Menu size={21} />
          More
        </button>
      </nav>
      <Sheet open={moreOpen} onOpenChange={setMoreOpen} title="All sections" description={name}>
        {groups.map((group) => (
          <section className="more-group" key={group.label}>
            <h3>{group.label}</h3>
            <div className="more-links">
              {group.links.map((l) => {
                const Icon = icons[l] ?? FileText;
                return (
                  <Link key={l} href={hrefOf(l)} aria-current={isActive(l) ? 'page' : undefined} onClick={() => setMoreOpen(false)}>
                    <Icon size={18} />
                    {labelOf(l)}
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
        <div className="more-actions">
          <InstallApp />
          <Button variant="outline" onClick={signOut}>
            <LogOut size={16} />
            Sign out
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
export function Empty({
  text = 'No records yet.',
  detail,
  children,
}: {
  text?: string;
  detail?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-art" aria-hidden="true">
        <BusFront size={34} strokeWidth={1.5} />
        <i />
      </span>
      <h3>{text}</h3>
      {detail && <p>{detail}</p>}
      {children && <div className="empty-actions">{children}</div>}
    </div>
  );
}
/** Friendly "nothing here right now" state. A genuine connection failure gets a retry, not a dead end. */
export function Unavailable({
  error,
  retry,
  text = 'Not available currently',
  detail = 'This ride is not available right now. It may be sold out, closed or no longer running.',
}: {
  error?: unknown;
  retry?: () => void;
  text?: string;
  detail?: string;
}) {
  const offline = error instanceof Error && /unable to reach/i.test(error.message);
  if (offline)
    return (
      <Empty text="Can’t connect right now" detail="Check your internet connection and try again.">
        {retry && <Button onClick={retry}>Try again</Button>}
      </Empty>
    );
  // A server fault says nothing about the ride itself, so it must not read as "sold out".
  if (error instanceof ApiRequestError && error.status >= 500)
    return (
      <Empty text="We can’t load this right now" detail={error.message}>
        {retry && <Button onClick={retry}>Try again</Button>}
        <Link href="/" className="button outline">
          Back home
        </Link>
      </Empty>
    );
  return (
    <Empty text={text} detail={detail}>
      <Link href="/search" className="button">
        Find another ride
      </Link>
      <Link href="/" className="button outline">
        Back home
      </Link>
    </Empty>
  );
}
export { ArrowRight, ShieldCheck };
