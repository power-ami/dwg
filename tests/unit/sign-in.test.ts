import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { onRequest } from '../../functions/_middleware';

const SECRET = 'made-up-secret-for-tests';
const ACCOUNT = 'a'.repeat(43);
const soon = () => Math.floor(Date.now() / 1000) + 3600;
const sign = (text: string, secret = SECRET) => createHmac('sha256', secret).update(text).digest('base64url');
const session = (expiry = soon(), account = ACCOUNT, secret = SECRET) => `${expiry}.${account}.${sign(`v2.${expiry}.${account}`, secret)}`;

async function open(path: string, cookie?: string, options: { secret?: string; host?: string; method?: string; dest?: string } = {}) {
  const next = vi.fn(async () => new Response('the file', { headers: { 'Content-Type': 'text/html', ETag: '"1"' } }));
  const headers: Record<string, string> = {};
  if (cookie) headers.Cookie = cookie;
  if (options.dest) headers['Sec-Fetch-Dest'] = options.dest;
  const request = new Request(`https://${options.host ?? 'dwg.powerami.org'}${path}`, { method: options.method ?? 'GET', headers });
  const response = await onRequest({ request, env: { PA_SESSION_SECRET: 'secret' in options ? options.secret : SECRET }, next });
  return { response, served: next.mock.calls.length > 0, to: response.headers.get('Location') };
}

const FILES = ['/', '/format', '/assets/page.js', '/libredwg.wasm.gz', '/missing'];
const expiry = soon();
const good = session(expiry);
const CLOSED: Record<string, string | undefined> = {
  'no cookie': undefined,
  'another cookie': `other=${good}; x_pa_session=${good}`,
  'an empty one': 'pa_session=',
  'one signed with another secret': `pa_session=${session(soon(), ACCOUNT, 'another')}`,
  'one with a later expiry than was signed': `pa_session=${good.replace(String(expiry), String(expiry + 999))}`,
  'one with another account than was signed': `pa_session=${good.replace(ACCOUNT, 'b'.repeat(43))}`,
  'one that has ended': `pa_session=${session(Math.floor(Date.now() / 1000) - 1)}`,
  'one without an account ID': `pa_session=${expiry}.${sign(`v1.${expiry}`)}`,
  'one with an empty account ID': `pa_session=${session(expiry, '')}`,
  'one with more text after it': `pa_session=${good}x`,
};

describe.each(Object.entries(CLOSED))('with %s', (_, cookie) => {
  it.each(FILES)('sends %s to the library', async (path) => {
    const { response, served, to } = await open(path, cookie);
    expect(served).toBe(false);
    expect(response.status).toBe(302);
    expect(to).toBe(`https://page.powerami.org/sign-in?next=${encodeURIComponent(`https://dwg.powerami.org${path}`)}`);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
});

describe('signed in', () => {
  it.each(FILES)('opens %s', async (path) => {
    const { response, served } = await open(path, `theme=dark; pa_session=${good}`);
    expect(served).toBe(true);
    expect(await response.text()).toBe('the file');
    expect(response.headers.get('Content-Type')).toBe('text/html');
    expect(response.headers.get('Cache-Control')).toBe('private, no-cache');
    expect(response.headers.get('Content-Security-Policy')).toContain("connect-src 'self'");
  });
  it('stores nothing', async () => {
    expect((await open('/', `pa_session=${good}`)).response.headers.get('Set-Cookie')).toBeNull();
  });
  it('looks past an old cookie', async () => {
    expect((await open('/', `pa_session=old; pa_session=${good}`)).served).toBe(true);
  });
});

describe('always closed', () => {
  it.each([undefined, ''])('without the secret (%j), even for a session signed with it', async (secret) => {
    const { response, served } = await open('/', `pa_session=${session(soon(), ACCOUNT, secret || 'x')}`, { secret });
    expect(served).toBe(false);
    expect(response.status).toBe(503);
  });
  it.each(['powerami-dwg.pages.dev', 'abc123.powerami-dwg.pages.dev', 'localhost:8788'])('sends %s to the live address', async (host) => {
    const { served, to } = await open('/format?a=1', `pa_session=${good}`, { host });
    expect(served).toBe(false);
    expect(to).toBe('https://dwg.powerami.org/format?a=1');
  });
  it('refuses anything but opening a file', async () => {
    const { response, served } = await open('/', `pa_session=${good}`, { method: 'POST' });
    expect(served).toBe(false);
    expect(response.status).toBe(405);
  });
});

describe('the way back', () => {
  const home = `https://page.powerami.org/sign-in?next=${encodeURIComponent('https://dwg.powerami.org/')}`;
  it('is the page, not a script of it', async () => expect((await open('/assets/a.js', undefined, { dest: 'script' })).to).toBe(home));
  it('is the front page for an address that the library would drop', async () => expect((await open(`/?${'a'.repeat(600)}`)).to).toBe(home));
  it('stays on this site', async () => expect((await open('//evil.example/x')).to).toContain(encodeURIComponent('https://dwg.powerami.org//evil.example/x')));
});
