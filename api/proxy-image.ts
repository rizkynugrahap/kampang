/**
 * Vercel Edge Function: GET /api/proxy-image?url=https://...
 *
 * Same job as the /api/proxy-image route in server.ts (which only exists on the
 * Express dev/server build): fetch a remote image server-side so that
 *  - sites that block hotlinking still show up, and
 *  - the image is same-origin, so Season Wrapped can draw it into the share video.
 * Only image responses up to 8 MB are passed through.
 */
export const config = { runtime: 'edge' };

const MAX_BYTES = 8 * 1024 * 1024;
const PRIVATE_HOST = /^(localhost|0\.0\.0\.0|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:)/i;

export default async function handler(request: Request): Promise<Response> {
  const target = new URL(request.url).searchParams.get('url') || '';
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return new Response('Missing or invalid url', { status: 400 });
  }
  if (!/^https?:$/.test(url.protocol) || PRIVATE_HOST.test(url.hostname)) {
    return new Response('URL not allowed', { status: 400 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(url.toString(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return new Response('Upstream fetch failed', { status: 502 });
  }
  const type = upstream.headers.get('content-type') || '';
  if (!upstream.ok || !type.startsWith('image/')) {
    return new Response('Not an image', { status: 502 });
  }
  const len = Number(upstream.headers.get('content-length') || 0);
  if (len > MAX_BYTES) return new Response('Image too large', { status: 413 });
  const body = await upstream.arrayBuffer();
  if (body.byteLength > MAX_BYTES) return new Response('Image too large', { status: 413 });

  return new Response(body, {
    headers: {
      'Content-Type': type,
      'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
      'Access-Control-Allow-Origin': '*',
      // svg from strangers: never let it run script if opened directly
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
