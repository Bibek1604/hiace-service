import Link from 'next/link';
import { BusFront, ShieldCheck, Armchair, ArrowRight, MapPin, Route, QrCode } from 'lucide-react';
import { SearchForm } from '@/components/customer';
import { HomeDepartures } from '@/components/home-departures';
import { getSiteContent } from '@/lib/site-content-db';
import { nepalDateString } from '@/lib/nepal-time';
export const dynamic = 'force-dynamic';
const icons = [Armchair, QrCode, BusFront, Route];
export default async function Home() {
  const { hero, search, benefits, track, copy } = await getSiteContent();
  const photos = hero.photos.filter((p) => p.src);
  const perks = benefits.filter((b) => b.title);
  const now = new Date(),
    today = nepalDateString(now),
    todayLabel = now.toLocaleDateString('en-GB', { timeZone: 'Asia/Kathmandu', weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <>
      <section className="hero hero-compact">
        <div className="hero-inner">
          <div className="hero-copy">
            <span className="hero-tag">
              <MapPin size={12} /> {hero.tag.toUpperCase()}
            </span>
            <h1>
              {hero.title} <span className="blue">{hero.highlight}</span>
            </h1>
            <p>{hero.subtitle}</p>
            {perks.length > 0 && (
              <ul className="hero-perks">
                {perks.map((b, i) => {
                  const Icon = icons[i % icons.length];
                  return (
                    <li key={b.title} title={b.text || undefined}>
                      <Icon size={15} aria-hidden /> {b.title}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div className="search-card hero-search" id="find-trip">
            <p className="eyebrow">PLAN YOUR JOURNEY</p>
            <h2 className="display">{search.heading}</h2>
            <SearchForm />
          </div>
        </div>
        <svg className="hero-hills" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden focusable="false">
          <path d="M0 120V78l120-34 95 26 140-58 120 44 110-30 150 52 130-62 115 40 135-36 120 30 205-22v92z" fill="#ffffff14" />
          <path d="M0 120V96l160-24 140 20 170-36 150 30 190-26 160 28 170-30 140 22 160-14v74z" fill="#ffffff22" />
        </svg>
      </section>
      <main className="container">
        {photos.length > 0 && (
          <div className="hero-photos" aria-label="Featured places">
            {photos.map((p, i) => (
              <figure key={p.src + i}>
                <img src={p.src} alt={p.caption || 'Featured destination'} loading="lazy" />
                {p.caption && <figcaption>{p.caption}</figcaption>}
              </figure>
            ))}
          </div>
        )}
        <section>
          <div className="section-title">
            <div>
              <p className="eyebrow">TODAY · {todayLabel.toUpperCase()}</p>
              <h2 className="display">Hiace available today</h2>
              <p className="muted">Pick a day and a route, then tap a ride to choose your seats. No account needed.</p>
            </div>
            <Link href="/search" className="blue row">
              {copy.home.allRides} <ArrowRight size={16} />
            </Link>
          </div>
          <HomeDepartures today={today} />
        </section>
        <div className="notice" style={{ marginTop: 40, padding: 25 }}>
          <div className="row">
            <ShieldCheck size={26} />
            <div>
              <strong>{track.title}</strong>
              <p style={{ margin: '4px 0' }}>{track.text}</p>
              <Link className="blue" href="/track-booking">
                {copy.home.trackLink}
              </Link>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}

