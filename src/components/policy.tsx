import Link from 'next/link';
import type { SiteContent } from '@/lib/site-content';

/** Shared frame for the policy pages: title, last-updated line, body, and how to reach the operator. */
export function PolicyPage({ site, title, updated, children }: { site: SiteContent; title: string; updated: string; children: React.ReactNode }) {
  const f = site.footer;
  const contact = f.phone || f.email;
  return (
    <main className="container narrow policy-page">
      <p className="eyebrow">{site.brand.name.toUpperCase()}</p>
      <h1 className="display">{title}</h1>
      <p className="muted">Last updated {updated}</p>
      {children}
      <h2>Questions</h2>
      <p>
        {contact ? (
          <>
            Contact us
            {f.phone && (
              <>
                {' '}on <a href={'tel:' + f.phone}>{f.phone}</a>
              </>
            )}
            {f.phone && f.email && ' or'}
            {f.email && (
              <>
                {' '}at <a href={'mailto:' + f.email}>{f.email}</a>
              </>
            )}
            . Have your booking reference ready.
          </>
        ) : (
          <>
            Contact your driver or operator using the details on your ticket, or find your booking on{' '}
            <Link href="/track-booking">My booking</Link>.
          </>
        )}
      </p>
    </main>
  );
}
