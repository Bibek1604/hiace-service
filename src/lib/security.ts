import { createHash, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';
import { cookies } from 'next/headers';
import { db } from './db';
export const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export const token = () => randomBytes(32).toString('base64url');
import { ApiError } from './errors';
export { ApiError } from './errors';

export function same(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function capability(key: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32)
    throw new ApiError(503, 'Secure sign-in and booking links aren’t available right now. Please try again shortly.');
  return createHmac('sha256', secret).update(key).digest('base64url');
}
export type StaffRole = 'ADMIN' | 'DRIVER';
export async function staff(role?: StaffRole) {
  const c = (await cookies()).get('staff_session')?.value;
  const s = c
    ? await db.session.findUnique({
        where: { id: hash(c) },
        include: { admin: true, driver: true },
      })
    : null;
  const live = !!s?.admin?.active || !!(s?.driver?.active && s.driver.status === 'ACTIVE');
  if (!s || s.expiresAt <= new Date() || !live) throw new ApiError(401, 'Your session has ended. Please sign in again.');
  const actual: StaffRole = s.admin ? 'ADMIN' : 'DRIVER';
  if (role && role !== actual) throw new ApiError(403, 'Access denied.');
  return { id: (s.adminId || s.driverId)!, role: actual, name: s.admin?.name || s.driver!.name };
}
export async function guest(id: string) {
  const access = (await cookies()).get('booking_' + id)?.value;
  const b = await db.booking.findUnique({
    where: { id },
    include: {
      customer: true,
      trip: { include: { vehicle: true, route: { include: { origin: true, destination: true } } } },
      seats: { include: { tripSeat: { include: { vehicleSeat: true } } } },
      passengers: true,
      payment: { include: { proofs: true } },
    },
  });
  if (!b || !access || !same(hash(access), b.accessHash))
    throw new ApiError(404, 'Use booking tracking to access this booking.');
  return b;
}
export async function guestCookie(id: string, access: string) {
  (await cookies()).set('booking_' + id, access, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 86400 * 90,
  });
}
/**
 * Blocks cross-site form posts and scripts (CSRF). A write is allowed when the browser says it came from
 * APP_ORIGIN, or from the same address it was sent to: the site also answers on Vercel deployment links and
 * on a computer's network address, and those pages must work too. Another website cannot pass this check,
 * because browsers set Origin themselves and the Host is always this site's own address.
 */
export function originGuard(request: Request) {
  const origin = request.headers.get('origin');
  let from: URL | null = null;
  try {
    from = origin ? new URL(origin) : null;
  } catch {}
  const expected = process.env.APP_ORIGIN;
  const host = request.headers.get('host');
  const ok =
    !!from &&
    ((!!expected && from.origin === new URL(expected).origin) || (!!host && from.host === host.toLowerCase()));
  if (!ok) throw new ApiError(403, 'This page is out of date or was opened from another site. Please refresh the page and try again.');
}
/** Request throttling is opt-in (RATE_LIMITS=on). By default repeated attempts are never blocked. */
export const rateLimitsEnabled = () => process.env.RATE_LIMITS === "on";
export async function limit(key: string, maximum = 10) {
  if (!rateLimitsEnabled()) return;
  const now = new Date(),
    reset = new Date(Date.now() + 900000);
  const rows = await db.$queryRaw<
    { count: number }[]
  >`INSERT INTO "RateLimit" ("key","count","resetAt") VALUES (${key},1,${reset}) ON CONFLICT ("key") DO UPDATE SET "count"=CASE WHEN "RateLimit"."resetAt"<${now} THEN 1 ELSE "RateLimit"."count"+1 END,"resetAt"=CASE WHEN "RateLimit"."resetAt"<${now} THEN ${reset} ELSE "RateLimit"."resetAt" END RETURNING "count"`;
  if (rows[0].count > maximum)
    throw new ApiError(429, 'Too many attempts. Try again in 15 minutes.');
}
/** The caller's IP. Vercel sets x-real-ip itself (clients cannot forge it); elsewhere it needs TRUST_PROXY=true. */
export function clientKey(req: Request) {
  const trusted = process.env.TRUST_PROXY === 'true' || process.env.VERCEL === '1';
  return trusted ? req.headers.get('x-real-ip') || 'shared' : 'shared';
}

/*
 * Sign-in brute-force protection. Always on, unlike the opt-in RATE_LIMITS throttling above.
 * Every attempt reserves a slot before the password is checked, so parallel guesses cannot slip past;
 * a successful sign-in gives the slots back. Over the limit, the password is not checked at all.
 */
export const SIGN_IN_WINDOW_MS = 15 * 60000;
export const SIGN_IN_LIMITS = { account: 10, network: 20 } as const;
type Slot = { key: string; maximum: number };
async function bump(key: string, by: 1 | -1) {
  const now = new Date(),
    reset = new Date(Date.now() + SIGN_IN_WINDOW_MS);
  const rows = await db.$queryRaw<{ count: number; resetAt: Date }[]>`
    INSERT INTO "RateLimit" ("key","count","resetAt") VALUES (${key}, ${by > 0 ? 1 : 0}, ${reset})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."resetAt" < ${now} THEN ${by > 0 ? 1 : 0} ELSE GREATEST("RateLimit"."count" + ${by}, 0) END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" < ${now} THEN ${reset} ELSE "RateLimit"."resetAt" END
    RETURNING "count", "resetAt"`;
  return rows[0];
}
export function signInSlots(role: string, email: string, network?: string): Slot[] {
  const slots: Slot[] = [{ key: 'signin:account:' + role + ':' + hash(email), maximum: SIGN_IN_LIMITS.account }];
  if (network && network !== 'shared') slots.push({ key: 'signin:network:' + hash(network), maximum: SIGN_IN_LIMITS.network });
  return slots;
}
/** Reserves one attempt on every slot, or throws 429 (with the wait time) when any slot is used up. */
export async function reserveSignIn(slots: Slot[]) {
  const results = await Promise.all(slots.map(async (s) => ({ ...s, ...(await bump(s.key, 1)) })));
  const over = results.filter((r) => r.count > r.maximum);
  if (over.length) {
    const until = Math.max(...over.map((r) => new Date(r.resetAt).getTime()));
    const minutes = Math.max(1, Math.ceil((until - Date.now()) / 60000));
    throw new ApiError(
      429,
      `Too many sign-in attempts. For your security, sign-in is paused for ${minutes} minute${minutes === 1 ? '' : 's'}. Please try again after that.`,
    );
  }
}
/** After a successful sign-in: the account starts fresh and the network gets its attempt back. */
export async function releaseSignIn(slots: Slot[]) {
  const [account, ...rest] = slots;
  await db.rateLimit.deleteMany({ where: { key: account.key } });
  await Promise.all(rest.map((s) => bump(s.key, -1)));
}
