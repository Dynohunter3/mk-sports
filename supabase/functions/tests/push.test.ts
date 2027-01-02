/** Web Push and FCM: the encryption is readable by the reference implementation, the tokens are signed right. */
import assert from 'node:assert/strict';
import { createECDH, createVerify, generateKeyPairSync } from 'node:crypto';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { b64url, fromB64url } from '../_shared/b64.ts';
import { accessToken, fcmBody, parseServiceAccount, resetTokenCacheForTests, sendFcm, signedAssertion } from '../_shared/fcm.ts';
import { encrypt, newVapidKeys, sendWebPush, vapidAuth } from '../_shared/webpush.ts';

const ece = createRequire(import.meta.url)('http_ece');

function browser() {
  // what a browser makes when it subscribes: a P-256 key pair and a 16-byte auth secret
  const ua = createECDH('prime256v1');
  ua.generateKeys();
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { ua, sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc123', keys: { p256dh: b64url(ua.getPublicKey()), auth: b64url(auth) } }, auth };
}

test('a message encrypted here is read by http_ece (the RFC 8188 reference implementation)', async () => {
  const { ua, sub, auth } = browser();
  const msg = JSON.stringify({ title: 'Kick-off in 30 min ⏱️', body: 'Arsenal v Chelsea · your pick: Arsenal', url: '/match/1' });
  const body = await encrypt(sub, new TextEncoder().encode(msg));
  const plain = ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: ua, authSecret: b64url(auth) });
  assert.equal(plain.toString('utf8'), msg);
  // header: 16-byte salt, record size 4096, 65-byte server key
  assert.equal(new DataView(body.buffer, body.byteOffset).getUint32(16), 4096);
  assert.equal(body[20], 65);
});

test('every message uses a fresh key and salt', async () => {
  const { sub } = browser();
  const a = await encrypt(sub, new TextEncoder().encode('same'));
  const b = await encrypt(sub, new TextEncoder().encode('same'));
  assert.notDeepEqual(a.slice(0, 16), b.slice(0, 16));
  assert.notDeepEqual(a.slice(21, 86), b.slice(21, 86));
});

test('the VAPID header is an ES256 JWT for the push service origin, verifiable with the public key', async () => {
  const v = { ...(await newVapidKeys()), subject: 'https://dynohunter3.github.io/mk-sports/' };
  assert.equal(fromB64url(v.publicKey).length, 65);
  assert.equal(fromB64url(v.privateKey).length, 32);
  const now = Date.UTC(2026, 11, 3, 12);
  const h = await vapidAuth('https://web.push.apple.com/QGu7abc', v, now);
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h)!;
  assert.ok(m, h);
  assert.equal(m[4], v.publicKey);
  const claims = JSON.parse(new TextDecoder().decode(fromB64url(m[2])));
  assert.deepEqual(claims, { aud: 'https://web.push.apple.com', exp: now / 1000 + 12 * 3600, sub: v.subject });
  const pub = fromB64url(v.publicKey);
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64url(pub.slice(1, 33)), y: b64url(pub.slice(33)) }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, fromB64url(m[3]), new TextEncoder().encode(`${m[1]}.${m[2]}`));
  assert.ok(ok, 'signature verifies');
});

test('sending: headers, and 404/410 mean the subscription is gone', async () => {
  const { sub } = browser();
  const v = { ...(await newVapidKeys()), subject: 'https://example.org/' };
  const seen: { url: string; init: RequestInit }[] = [];
  const fake = (status: number) => (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    return new Response(status === 201 ? null : 'gone', { status });
  }) as unknown as typeof fetch;
  const ok = await sendWebPush(sub, { title: 't' }, v, { ttl: 1800, urgency: 'high', topic: 'ko:740001' }, fake(201));
  assert.deepEqual(ok, { ok: true, gone: false, status: 201, detail: undefined });
  const h = seen[0].init.headers as Record<string, string>;
  assert.equal(seen[0].url, sub.endpoint);
  assert.equal(h['Content-Encoding'], 'aes128gcm');
  assert.equal(h.TTL, '1800');
  assert.equal(h.Urgency, 'high');
  assert.equal(h.Topic, 'ko740001');
  assert.match(h.Authorization, /^vapid t=/);
  assert.equal((await sendWebPush(sub, { title: 't' }, v, {}, fake(410))).gone, true);
  assert.equal((await sendWebPush(sub, { title: 't' }, v, {}, fake(404))).gone, true);
  assert.equal((await sendWebPush(sub, { title: 't' }, v, {}, fake(500))).gone, false);
});

function serviceAccount() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const sa = { project_id: 'mk-sports-test', client_email: 'alerts@mk-sports-test.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), token_uri: 'https://oauth2.googleapis.com/token' };
  return { sa, publicKey };
}

test('the service-account assertion is an RS256 JWT Google can verify', async () => {
  const { sa, publicKey } = serviceAccount();
  const jwt = await signedAssertion(sa, Date.UTC(2026, 11, 3, 12));
  const [h, c, s] = jwt.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url').toString()), { alg: 'RS256', typ: 'JWT' });
  const claims = JSON.parse(Buffer.from(c, 'base64url').toString());
  assert.equal(claims.iss, sa.client_email);
  assert.equal(claims.scope, 'https://www.googleapis.com/auth/firebase.messaging');
  assert.equal(claims.aud, sa.token_uri);
  assert.equal(claims.exp - claims.iat, 3600);
  const v = createVerify('RSA-SHA256');
  v.update(`${h}.${c}`);
  assert.ok(v.verify(publicKey, Buffer.from(s, 'base64url')));
  // private keys pasted into a secret often keep their "\n" escapes
  const escaped = { ...sa, private_key: sa.private_key.replace(/\n/g, '\\n') };
  assert.ok(await signedAssertion(escaped));
});

test('FCM: one token request, cached; uninstalled apps are reported as gone', async () => {
  resetTokenCacheForTests();
  const { sa } = serviceAccount();
  assert.equal(parseServiceAccount(JSON.stringify(sa))?.project_id, 'mk-sports-test');
  assert.equal(parseServiceAccount('{"project_id":"x"}'), null);
  assert.equal(parseServiceAccount('not json'), null);
  const calls: string[] = [];
  let sendStatus = 200;
  let sendText = '{}';
  const fake = (async (url: string, init: RequestInit) => {
    calls.push(url);
    if (url.includes('oauth2')) {
      assert.match(String(init.body), /grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=/);
      return Response.json({ access_token: 'ya29.test', expires_in: 3599 });
    }
    assert.equal((init.headers as Record<string, string>).Authorization, 'Bearer ya29.test');
    return new Response(sendText, { status: sendStatus });
  }) as unknown as typeof fetch;
  const m = { title: 'Bob overtook you', body: 'Office League', url: '/private-leagues', tag: 'ot:ABC123:1', channel: 'league' as const, ttl: 43200 };
  assert.equal((await sendFcm(sa, 'tok1', m, fake)).ok, true);
  assert.equal((await sendFcm(sa, 'tok2', m, fake)).ok, true);
  assert.equal(calls.filter((u) => u.includes('oauth2')).length, 1, 'the access token is reused');
  assert.equal(calls[1], 'https://fcm.googleapis.com/v1/projects/mk-sports-test/messages:send');
  sendStatus = 404;
  sendText = '{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}';
  assert.equal((await sendFcm(sa, 'tok3', m, fake)).gone, true);
  sendStatus = 400;
  sendText = '{"error":{"status":"INVALID_ARGUMENT","message":"The registration token is not a valid FCM registration token"}}';
  assert.equal((await sendFcm(sa, 'tok4', m, fake)).gone, true);
  sendStatus = 503;
  sendText = 'unavailable';
  assert.equal((await sendFcm(sa, 'tok5', m, fake)).gone, false);
  assert.deepEqual(fcmBody('t', m).message.android.notification, { channel_id: 'league', tag: 'ot:ABC123:1', color: '#2CF59A' });
  assert.equal(fcmBody('t', m).message.android.ttl, '43200s', 'a phone that is off gets it when it is back on');
  assert.deepEqual(fcmBody('t', m).message.data, { url: '/private-leagues', key: 'ot:ABC123:1' });
  await assert.rejects(accessToken({ ...sa, client_email: 'other@x' }, (async () => new Response('no', { status: 401 })) as unknown as typeof fetch));
});
