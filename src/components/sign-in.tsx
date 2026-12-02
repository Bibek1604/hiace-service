'use client';
import { useState } from 'react';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { api, ErrorBox, Logo, onForm } from './common';
import { useSite } from './site-context';
import { Button } from './ui/button';
import { PasswordInput } from './ui/password-input';
export function SignIn() {
  const [error, setError] = useState<unknown>(null),
    [pending, setPending] = useState(false);
  const site = useSite();
  const asked = useSearchParams().get('role')?.toUpperCase();
  // Workspace and email are controlled so a wrong password never clears them (React resets form fields after an action).
  const fixed = ['ADMIN', 'DRIVER'].includes(asked ?? '');
  const [role, setRole] = useState(fixed ? asked! : 'DRIVER'),
    [email, setEmail] = useState('');
  return (
    <main className="auth-page">
      <Link href="/" className="brand">
        <Logo site={site} size={36} />
        {site.brand.name}
      </Link>
      <h1 className="display" style={{ marginTop: 30 }}>{role === 'ADMIN' ? 'Admin sign in' : 'Driver sign in'}</h1>
      <p className="muted">{role === 'ADMIN' ? 'Manage routes, drivers, payments and bookings.' : 'See your trips, passengers and payments.'}</p>
      <form
        className="card stack"
        onSubmit={onForm(async (form) => {
          setPending(true);
          setError(null);
          try {
            const r = await api<{ role: string }>('/api/auth/login', {
              method: 'POST',
              body: JSON.stringify(Object.fromEntries(form)),
            });
            location.href = r.role === 'ADMIN' ? '/admin/dashboard' : '/driver/trips';
          } catch (e) {
            setError(e);
            setPending(false);
          }
        })}
      >
        {/* A link that already names the role skips the picker; the plain sign-in page still offers it. */}
        {fixed ? (
          <input type="hidden" name="role" value={role} />
        ) : (
          <label>
            Workspace
            <select name="role" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="ADMIN">Admin</option>
              <option value="DRIVER">Driver</option>
            </select>
          </label>
        )}
        <label>
          Email
          <input
            name="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <PasswordInput name="password" autoComplete="current-password" required />
        </label>
        <ErrorBox error={error} />
        <Button disabled={pending}>
          <ShieldCheck size={16} />
          {pending ? 'Signing in…' : 'Sign in securely'}
        </Button>
      </form>
      <p className="muted">
        {role === 'ADMIN' ? (
          <><Link className="blue" href="/staff/sign-in?role=DRIVER">Driver? Sign in here</Link>.</>
        ) : (
          <>Drivers receive access from the admin.</>
        )}{' '}
        Passengers don&apos;t need an account: <Link className="blue" href="/search">book a ride</Link>.
      </p>
    </main>
  );
}
