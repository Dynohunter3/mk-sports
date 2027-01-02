// Firebase Cloud Messaging (HTTP v1) for the Android app, free. Google wants an OAuth token made from a
// service account: we sign a JWT with its private key (RS256, WebCrypto) and swap it for an access token.
import { b64url, pemToDer, utf8 } from './b64.ts';

export type ServiceAccount = { project_id: string; client_email: string; private_key: string; token_uri?: string };
export type FcmMessage = { title: string; body: string; url: string; tag: string; channel: 'league' | 'match' | 'reminders'; /** seconds to keep trying a phone that is off or offline */ ttl: number };
export type FcmResult = { ok: boolean; gone: boolean; status: number; detail?: string };

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const buf = (u: Uint8Array): ArrayBuffer => u.slice().buffer as ArrayBuffer;
let cached: { email: string; token: string; until: number } | null = null;

export function parseServiceAccount(json: string | undefined): ServiceAccount | null {
  if (!json) return null;
  try {
    const sa = JSON.parse(json);
    return sa && sa.project_id && sa.client_email && sa.private_key ? sa : null;
  } catch {
    return null;
  }
}

/** The signed assertion Google's token endpoint expects. */
export async function signedAssertion(sa: ServiceAccount, now = Date.now()): Promise<string> {
  const iat = Math.floor(now / 1000);
  const header = b64url(utf8(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = b64url(utf8(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: sa.token_uri ?? 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 })));
  const key = await crypto.subtle.importKey('pkcs8', buf(pemToDer(sa.private_key)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, buf(utf8(`${header}.${claims}`)));
  return `${header}.${claims}.${b64url(sig)}`;
}

export async function accessToken(sa: ServiceAccount, f: typeof fetch = fetch, now = Date.now()): Promise<string> {
  if (cached && cached.email === sa.client_email && cached.until > now + 60_000) return cached.token;
  const r = await f(sa.token_uri ?? 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await signedAssertion(sa, now) }).toString(),
  });
  if (!r.ok) throw new Error(`Google token request failed: ${r.status}`);
  const j = (await r.json()) as { access_token: string; expires_in?: number };
  cached = { email: sa.client_email, token: j.access_token, until: now + (j.expires_in ?? 3600) * 1000 };
  return j.access_token;
}

export function resetTokenCacheForTests() {
  cached = null;
}

export function fcmBody(token: string, m: FcmMessage) {
  return {
    message: {
      token,
      notification: { title: m.title, body: m.body },
      // the app opens `url` when the alert is tapped
      data: { url: m.url, key: m.tag },
      android: { priority: 'HIGH', ttl: `${m.ttl}s`, notification: { channel_id: m.channel, tag: m.tag.slice(0, 60), color: '#2CF59A' } },
    },
  };
}

/** Send one alert. `gone` means the app was uninstalled or the token is no longer valid: forget it. */
export async function sendFcm(sa: ServiceAccount, token: string, m: FcmMessage, f: typeof fetch = fetch): Promise<FcmResult> {
  const r = await f(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await accessToken(sa, f)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(fcmBody(token, m)),
  });
  if (r.ok) return { ok: true, gone: false, status: r.status };
  const text = await r.text().catch(() => '');
  // UNREGISTERED (404) is an uninstalled app; INVALID_ARGUMENT about the token is a token that never worked
  const gone = r.status === 404 || /UNREGISTERED/.test(text) || (r.status === 400 && /registration token/i.test(text));
  return { ok: false, gone, status: r.status, detail: text.slice(0, 200) };
}
