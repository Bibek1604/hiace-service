/**
 * The public address of the site, for links that leave the page (sitemap, social previews). SITE_URL sets it;
 * APP_ORIGIN is not used because it can name a deployment address (such as *.vercel.app) rather than the domain.
 */
export function siteOrigin(): URL {
  try {
    if (process.env.SITE_URL) return new URL(process.env.SITE_URL);
  } catch {}
  return new URL('https://www.yatrubooking.com');
}
