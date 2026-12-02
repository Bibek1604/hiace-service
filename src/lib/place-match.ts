/** A place passengers can search for: a city or town, and the named pickup / drop-off points in it. */
export type Place = { id: string; name: string; points?: string[] };
export type PlaceHit = { name: string; via?: string };

/** Lower case, no accents, letters and digits only, so "Kathmandu," and "kathmāndu" compare equal. */
export const normalise = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Edit distance, stopping early once it passes `max` (only short words are compared). */
function distance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, row[j]);
    }
    if (best > max) return max + 1;
    prev = row;
  }
  return prev[b.length];
}

/** How well a typed query fits a name: lower is better, null means no match. */
function score(name: string, q: string): number | null {
  const n = normalise(name);
  if (!q) return 5;
  if (n.startsWith(q)) return 0;
  const words = n.split(' ');
  if (words.some((w) => w.startsWith(q))) return 1;
  if (n.includes(q)) return 2;
  // Typos: compare with the start of each word, allowing 1 slip from 3 letters and 2 from 6.
  if (q.length >= 3) {
    const max = q.length >= 6 ? 2 : 1;
    for (const w of [n, ...words]) if (distance(w.slice(0, q.length), q, max) <= max || distance(w, q, max) <= max) return 4;
  }
  return null;
}

/**
 * Places that fit what was typed, best first: names that start with it, then any word that does,
 * then names containing it, then places whose pickup point matches, then near misspellings.
 * With nothing typed, every place is offered in alphabetical order.
 */
export function matchPlaces(places: Place[], typed: string, exclude = '', limit = 8): PlaceHit[] {
  const q = normalise(typed),
    skip = normalise(exclude);
  const hits: { hit: PlaceHit; rank: number }[] = [];
  for (const p of places) {
    if (skip && normalise(p.name) === skip) continue;
    const own = score(p.name, q);
    if (own !== null) {
      hits.push({ hit: { name: p.name }, rank: own });
      continue;
    }
    // A pickup point such as "New Bus Park" leads to its city.
    for (const point of p.points ?? []) {
      const s = score(point, q);
      if (s !== null && s <= 2) {
        hits.push({ hit: { name: p.name, via: point }, rank: 3 });
        break;
      }
    }
  }
  hits.sort((a, b) => a.rank - b.rank || a.hit.name.localeCompare(b.hit.name));
  return hits.slice(0, limit).map((h) => h.hit);
}
