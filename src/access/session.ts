/**
 * The PowerAMI library signs people in and sets one cookie for all of powerami.org. Its value is
 * `<expiry>.<account id>.<signature>`: the expiry in Unix seconds, and an HMAC-SHA256 of
 * `v2.<expiry>.<account id>`, both parts after the expiry in base64url. This page only checks it.
 */
const COOKIE = 'pa_session';
const SHAPE = /^(\d{1,12})\.([\w-]{43})\.([\w-]{43})$/;

const encoder = new TextEncoder();
const fromBase64url = (text: string) =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

async function isValid(value: string, key: CryptoKey, now: number): Promise<boolean> {
  const [, expiry, account, signature] = SHAPE.exec(value) ?? [];
  if (!expiry || !account || !signature || Number(expiry) * 1000 <= now) return false;
  return crypto.subtle.verify('HMAC', key, fromBase64url(signature), encoder.encode(`v2.${expiry}.${account}`));
}

/** Whether a Cookie header holds a session with an account ID that the library signed and that has not ended. */
export async function isSignedIn(cookies: string | null, secret: string, now = Date.now()): Promise<boolean> {
  const values = (cookies ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${COOKIE}=`))
    .map((part) => part.slice(COOKIE.length + 1))
    // An old cookie for one address can come before the shared one, so look at a few.
    .slice(0, 5);
  if (!values.length) return false;
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const value of values) if (await isValid(value, key, now)) return true;
  return false;
}
