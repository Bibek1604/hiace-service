import test from 'node:test';
import assert from 'node:assert/strict';
import { originGuard } from '../src/lib/security';

const post = (headers: Record<string, string>) => new Request('https://hiace-service.vercel.app/api/x', { method: 'POST', headers });
const blocked = (headers: Record<string, string>) =>
  assert.throws(() => originGuard(post(headers)), (e: unknown) => (e as { status?: number }).status === 403);

test('origin guard accepts the configured site and the address the page was opened on', () => {
  process.env.APP_ORIGIN = 'https://hiace-service.vercel.app';
  originGuard(post({ origin: 'https://hiace-service.vercel.app', host: 'hiace-service.vercel.app' }));
  // A Vercel deployment link, or a phone opening the dev server by network address.
  originGuard(post({ origin: 'https://hiace-service-5hepsx3dc-team.vercel.app', host: 'hiace-service-5hepsx3dc-team.vercel.app' }));
  originGuard(post({ origin: 'http://172.22.32.1:3001', host: '172.22.32.1:3001' }));
});

test('origin guard blocks other websites and requests without an origin', () => {
  process.env.APP_ORIGIN = 'https://hiace-service.vercel.app';
  blocked({ origin: 'https://evil.example', host: 'hiace-service.vercel.app' });
  blocked({ origin: 'https://hiace-service.vercel.app.evil.example', host: 'hiace-service.vercel.app' });
  blocked({ host: 'hiace-service.vercel.app' });
  blocked({ origin: 'null', host: 'hiace-service.vercel.app' });
});
