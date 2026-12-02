import { rewrite } from '@vercel/edge';

// The platform runs this only for API traffic, before static-file/SPA routing.
export default function middleware(request) {
  const unavailable = () =>
    new Response(null, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  const origin = process.env.RENDER_API_ORIGIN;
  const secret = process.env.ORIGIN_PROXY_SECRET;
  const ip = request.headers.get('x-vercel-forwarded-for');
  if (
    process.env.VERCEL_ENV !== 'production' ||
    !/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin || '') ||
    !secret ||
    secret.length < 32 ||
    !ip ||
    ip.includes(',')
  )
    return unavailable();
  const destination = new URL(request.url);
  const target = new URL(origin);
  target.pathname = destination.pathname;
  target.search = destination.search;
  const headers = new Headers(request.headers);
  headers.set('x-recipe-proxy', secret);
  headers.set('x-recipe-client-ip', ip);
  return rewrite(target, { request: { headers } });
}
