import type { MetadataRoute } from 'next';
import { siteOrigin } from '@/lib/site-origin';

export default function robots(): MetadataRoute.Robots {
  return {
    // Staff portals, the API and personal booking pages have nothing for search engines.
    rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/driver', '/staff', '/api', '/booking'] },
    sitemap: new URL('/sitemap.xml', siteOrigin()).toString(),
  };
}
