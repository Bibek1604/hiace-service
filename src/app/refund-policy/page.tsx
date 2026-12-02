import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyPage } from '@/components/policy';
import { getSiteContent } from '@/lib/site-content-db';

export const metadata: Metadata = { title: 'Cancellation & refunds', description: 'How to cancel a seat booking and how refunds are handled.' };

export default async function Page() {
  const site = await getSiteContent();
  return (
    <PolicyPage site={site} title="Cancellation & refunds" updated="2 December 2026">
      <h2>Unpaid seats</h2>
      <p>
        When you choose seats they are held for you for a short time while you pay. If no payment proof is uploaded before the
        hold ends, the seats are released automatically and nothing is owed.
      </p>
      <h2>Cancelling a paid booking</h2>
      <p>
        To cancel, find your booking on <Link href="/track-booking">My booking</Link> and contact the operator with your booking
        reference, or ask the driver. Please cancel as early as you can so the seat can go to someone else.
      </p>
      <h2>Refunds</h2>
      <ul>
        <li>A refund is only due for a payment the operator has verified. If your proof was still being checked, the operator first confirms the money arrived.</li>
        <li>The operator confirms the refund amount before sending it. It is never more than you paid.</li>
        <li>Refunds go back to the account or wallet you paid from, and the operator records a transaction reference you can ask for.</li>
        <li>If the operator cancels the trip, every verified payment on it is refunded.</li>
      </ul>
      <h2>No-shows</h2>
      <p>If you miss the departure without cancelling, the operator may decline a refund.</p>
    </PolicyPage>
  );
}
