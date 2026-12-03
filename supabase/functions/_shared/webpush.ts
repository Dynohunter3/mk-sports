// Web Push for browsers and iPhone home-screen web apps, with WebCrypto only:
//  - VAPID (RFC 8292): an ES256-signed JWT that identifies us to the push service
//  - message encryption (RFC 8291, "aes128gcm" from RFC 8188), so only the subscribed browser can read it
import { b64url, concat, fromB64url, utf8 } from './b64.ts';

export type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } };
export type Vapid = { publicKey: string; privateKey: string; subject: string };

const buf = (u: Uint8Array): ArrayBuffer => u.slice().buffer as ArrayBuffer;

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', buf(ikm), 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: buf(salt), info: buf(info) }, key, bytes * 8));
}

/** The VAPID private key as a CryptoKey: `privateKey` is the raw 32-byte scalar (base64url), `publicKey` the 65-byte point. */
async function vapidKey(v: Vapid): Promise<CryptoKey> {
  const pub = fromB64url(v.publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID public key must be an uncompressed P-256 point');
  const jwk = { kty: 'EC', crv: 'P-256', d: v.privateKey, x: b64url(pub.slice(1, 33)), y: b64url(pub.slice(33, 65)), ext: true };
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

/** The Authorization header value for one push service origin (valid 12 hours). */
export async function vapidAuth(endpoint: string, v: Vapid, now = Date.now()): Promise<string> {
  const aud = new URL(endpoint).origin;
  const header = b64url(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64url(utf8(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: v.subject })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await vapidKey(v), buf(utf8(`${header}.${claims}`)));
  return `vapid t=${header}.${claims}.${b64url(sig)}, k=${v.publicKey}`;
}

/**
 * Encrypt one message for one subscription (a single aes128gcm record). `testing` fixes the server key pair and
 * salt, for comparing with other implementations; leave it out in real use.
 */
export async function encrypt(sub: Subscription, payload: Uint8Array, testing?: { serverKeys: CryptoKeyPair; salt: Uint8Array }): Promise<Uint8Array> {
  const uaPublic = fromB64url(sub.keys.p256dh);
  const authSecret = fromB64url(sub.keys.auth);
  if (uaPublic.length !== 65 || authSecret.length < 16) throw new Error('bad subscription keys');
  const server = testing?.serverKeys ?? ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', server.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', buf(uaPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, server.privateKey, 256));
  const ikm = await hkdf(authSecret, ecdh, concat(utf8('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = testing?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', buf(cek), 'AES-GCM', false, ['encrypt']);
  const padded = concat(payload, new Uint8Array([2])); // 0x02: the last (only) record, no padding
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buf(nonce) }, key, buf(padded)));
  const rs = 4096;
  const header = concat(salt, new Uint8Array([(rs >>> 24) & 255, (rs >>> 16) & 255, (rs >>> 8) & 255, rs & 255, asPublic.length]), asPublic);
  return concat(header, ct);
}

export type PushResult = { ok: boolean; gone: boolean; status: number; detail?: string };

/** Send one message. `gone` means the subscription no longer exists (404/410): forget it. */
export async function sendWebPush(sub: Subscription, message: object, v: Vapid, opts: { ttl?: number; urgency?: 'normal' | 'high'; topic?: string } = {}, f: typeof fetch = fetch): Promise<PushResult> {
  const body = await encrypt(sub, utf8(JSON.stringify(message)));
  const headers: Record<string, string> = {
    Authorization: await vapidAuth(sub.endpoint, v),
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(opts.ttl ?? 3600),
    Urgency: opts.urgency ?? 'normal',
  };
  // a Topic replaces an undelivered message with the same topic (max 32 base64url characters)
  if (opts.topic) headers.Topic = opts.topic.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  const r = await f(sub.endpoint, { method: 'POST', headers, body: buf(body) });
  const detail = r.ok ? undefined : (await r.text().catch(() => '')).slice(0, 200);
  return { ok: r.ok, gone: r.status === 404 || r.status === 410, status: r.status, detail };
}

/** A new VAPID key pair (made once by the deploy workflow). */
export async function newVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return { publicKey: b64url(await crypto.subtle.exportKey('raw', kp.publicKey)), privateKey: jwk.d as string };
}
