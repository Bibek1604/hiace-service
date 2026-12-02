import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyPage } from '@/components/policy';
import { getSiteContent } from '@/lib/site-content-db';

export const metadata: Metadata = { title: 'Terms of use', description: 'The terms for booking seats on this site.' };

export default async function Page() {
  const site = await getSiteContent();
  const name = site.brand.name;
  return (
    <PolicyPage site={site} title="Terms of use" updated="2 December 2026">
      <h2>What {name} does</h2>
      <p>
        {name} lets you reserve seats on vehicles run by independent operators and drivers. The operator of your trip provides the
        journey and is responsible for the vehicle, the driver and the departure.
      </p>
      <h2>Your booking</h2>
      <ul>
        <li>Give your real name and a phone number you can be reached on. The phone number protects your booking.</li>
        <li>A booking is confirmed only after the operator verifies your payment. Until then the seat is held, not sold.</li>
        <li>Be at the boarding point before the departure time shown on your ticket, and carry the ticket or booking reference.</li>
        <li>Times can change because of road, weather or traffic conditions. The operator will try to tell you about changes.</li>
      </ul>
      <h2>Payments</h2>
      <p>
        You pay the operator directly by QR. Upload a clear proof of payment; a false or reused proof cancels the booking.
        Cancellations and refunds follow our <Link href="/refund-policy">cancellation &amp; refund policy</Link>.
      </p>
      <h2>Fair use</h2>
      <p>Do not hold seats you do not intend to buy, or try to access other people&apos;s bookings or the staff areas of the site.</p>
    </PolicyPage>
  );
}
