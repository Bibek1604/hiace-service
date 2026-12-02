import type { MetadataRoute } from 'next';
import { siteOrigin } from '@/lib/site-origin';

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteOrigin();
  const page = (path: string, priority: number, changeFrequency: 'hourly' | 'monthly') => ({ url: new URL(path, origin).toString(), priority, changeFrequency });
  return [
    page('/', 1, 'hourly'),
    page('/search', 0.9, 'hourly'),
    page('/track-booking', 0.5, 'monthly'),
    page('/refund-policy', 0.3, 'monthly'),
    page('/terms', 0.2, 'monthly'),
    page('/privacy', 0.2, 'monthly'),
  ];
}
