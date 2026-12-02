import type { Metadata } from 'next';
import { PolicyPage } from '@/components/policy';
import { getSiteContent } from '@/lib/site-content-db';

export const metadata: Metadata = { title: 'Privacy', description: 'What we collect when you book and how it is used.' };

export default async function Page() {
  const site = await getSiteContent();
  return (
    <PolicyPage site={site} title="Privacy" updated="2 December 2026">
      <h2>What we collect</h2>
      <ul>
        <li>Your name and phone number, and your email if you give one.</li>
        <li>Your trip, seats and boarding and drop-off points.</li>
        <li>The payment proof image you upload, and the payment status.</li>
      </ul>
      <h2>How it is used</h2>
      <ul>
        <li>To hold and confirm your seats, check your payment and issue your ticket.</li>
        <li>The operator and driver of your trip see your name, phone, seats and stops so they can board you and contact you.</li>
        <li>Before anyone can view your booking, they must enter its reference, its phone number and a one-time verification code.</li>
      </ul>
      <p>We do not sell your details or use them for advertising.</p>
      <h2>Keeping it safe</h2>
      <p>
        Booking details are shown only after phone verification. Staff areas need a password. Records are kept so bookings,
        payments and refunds can be checked later; ask us if you want your details removed once your trip and any refund are complete.
      </p>
    </PolicyPage>
  );
}
