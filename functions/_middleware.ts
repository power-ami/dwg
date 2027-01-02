import { SECURITY_HEADERS } from '../src/access/headers';
import { isSignedIn } from '../src/access/session';

/** Cloudflare Pages runs this before it serves any file. See docs/deploy.md. */

export const HOST = 'dwg.powerami.org';
const SIGN_IN = 'https://page.powerami.org/sign-in';
/** The library ignores a return address longer than this. */
const LONGEST_RETURN = 512;

interface Context {
  request: Request;
  env: { PA_SESSION_SECRET?: string };
  next: () => Promise<Response>;
}

/** `private, no-cache`: a browser may keep a file, but asks here again before each use. */
function answer(body: BodyInit | null, init: { status: number; statusText?: string; headers?: HeadersInit }): Response {
  const headers = new Headers(init.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
  headers.set('Cache-Control', init.status === 200 || init.status === 304 ? 'private, no-cache' : 'no-store');
  return new Response(body, { ...init, headers });
}

export async function onRequest({ request, env, next }: Context): Promise<Response> {
  const url = new URL(request.url);
  // Previews and pages.dev have no sign-in of their own, so they only point to the live address.
  if (url.host !== HOST || url.protocol !== 'https:')
    return answer(null, { status: 301, headers: { Location: `https://${HOST}${url.pathname}${url.search}` } });
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return answer('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  if (!env.PA_SESSION_SECRET) return answer('This page is being set up.', { status: 503 });

  if (!(await isSignedIn(request.headers.get('Cookie'), env.PA_SESSION_SECRET))) {
    // After signing in, people come back to the page they opened, never to a script or style of it.
    const dest = request.headers.get('Sec-Fetch-Dest');
    const isPage = !dest || dest === 'document';
    const back = isPage && url.href.length <= LONGEST_RETURN ? url.href : `https://${HOST}/`;
    return answer(null, { status: 302, headers: { Location: `${SIGN_IN}?next=${encodeURIComponent(back)}` } });
  }

  const file = await next();
  return answer(file.body, { status: file.status, statusText: file.statusText, headers: file.headers });
}
