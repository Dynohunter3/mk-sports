#!/usr/bin/env python3
"""Check a release APK before it's published (used by .github/workflows/release.yml; no Android SDK needed).

  check_apk.py check NEW.apk --expected mobile/apk-manifest.json [--previous OLD.apk] [--cert SHA256] [--dry-run]
      Fails (exit 1) when the APK's signature doesn't verify, it isn't signed with --cert, its permissions,
      components, SDK levels or home-screen widgets differ from mobile/apk-manifest.json, a widget can't be resized,
      or (with --previous, the last release) its versionCode isn't higher or the package or certificate changed.
      A change that's intended is made by updating mobile/apk-manifest.json in the same commit, so it shows in review.
  check_apk.py expected APP.apk
      Prints the manifest file for an APK (to start mobile/apk-manifest.json, or to see what changed).
  check_apk.py show A.apk [B.apk]
      Prints the details of one APK, or the differences between two.

Why: in 2.14.0 the widget couldn't be resized (no minResizeWidth/minResizeHeight in its provider XML), and that was
only found on a phone. A permission or component added by a library update would also go unnoticed otherwise.
Needs the `cryptography` package (signature checks).
"""
import argparse
import hashlib
import json
import os
import struct
import sys
import zipfile

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, padding


def u16(b, o):
    return struct.unpack_from('<H', b, o)[0]


def u32(b, o):
    return struct.unpack_from('<I', b, o)[0]


def u64(b, o):
    return struct.unpack_from('<Q', b, o)[0]


def lp(b, o):
    """The u32-length-prefixed bytes at o, and the offset after them."""
    n = u32(b, o)
    if o + 4 + n > len(b):
        raise ValueError('length prefix runs past the end')
    return b[o + 4:o + 4 + n], o + 4 + n


def seq(b):
    out, o = [], 0
    while o < len(b):
        item, o = lp(b, o)
        out.append(item)
    return out


# ---- APK Signature Scheme v2 / v3 ----

V2, V3, V31 = 0x7109871A, 0xF05368C0, 0x1B93AD61
SHA256_ALGOS = {0x0101, 0x0103, 0x0201, 0x0301}
SHA512_ALGOS = {0x0102, 0x0104, 0x0202}


def signing_block(data):
    eocd = data.rfind(b'PK\x05\x06', max(0, len(data) - 65557))
    if eocd < 0:
        raise ValueError('no end of central directory')
    cd_off = u32(data, eocd + 16)
    if data[cd_off - 16:cd_off] != b'APK Sig Block 42':
        raise ValueError('no APK Signing Block')
    size = u64(data, cd_off - 24)
    start = cd_off - size - 8
    if u64(data, start) != size:
        raise ValueError('signing block sizes disagree')
    pairs, o = {}, start + 8
    while o < cd_off - 24:
        n = u64(data, o)
        pairs[u32(data, o + 8)] = data[o + 12:o + 8 + n]
        o += 8 + n
    return pairs, start, cd_off, eocd


def content_digest(data, start, cd_off, eocd, algo):
    """The chunked digest the v2/v3 schemes sign: entries, central directory, and the EOCD pointing at the block."""
    end = bytearray(data[eocd:])
    struct.pack_into('<I', end, 16, start)
    view = memoryview(data)
    chunks = []
    for section in (view[0:start], view[cd_off:eocd], memoryview(bytes(end))):
        for i in range(0, len(section), 1 << 20):
            c = section[i:i + (1 << 20)]
            h = hashlib.new(algo)
            h.update(b'\xa5' + struct.pack('<I', len(c)))
            h.update(c)
            chunks.append(h.digest())
    h = hashlib.new(algo)
    h.update(b'\x5a' + struct.pack('<I', len(chunks)))
    h.update(b''.join(chunks))
    return h.digest()


def signers(block, v3):
    out = []
    for signer in seq(lp(block, 0)[0]):
        signed, o = lp(signer, 0)
        if v3:
            o += 8  # min and max SDK
        sigs, o = lp(signer, o)
        pub, o = lp(signer, o)
        digests_b, p = lp(signed, 0)
        certs_b, p = lp(signed, p)
        digests = {u32(d, 0): lp(d, 4)[0] for d in seq(digests_b)}
        signatures = {u32(s, 0): lp(s, 4)[0] for s in seq(sigs)}
        out.append({'signed': signed, 'digests': digests, 'certs': seq(certs_b), 'sigs': signatures, 'pub': pub})
    return out


def verify_signature(pub_der, algo_id, sig, msg):
    key = serialization.load_der_public_key(pub_der)
    h = hashes.SHA256() if algo_id in SHA256_ALGOS else hashes.SHA512()
    if algo_id in (0x0101, 0x0102):
        key.verify(sig, msg, padding.PSS(mgf=padding.MGF1(h), salt_length=h.digest_size), h)
    elif algo_id in (0x0103, 0x0104):
        key.verify(sig, msg, padding.PKCS1v15(), h)
    elif algo_id in (0x0201, 0x0202):
        key.verify(sig, msg, ec.ECDSA(h))
    else:
        raise ValueError('unsupported signature algorithm %#06x' % algo_id)


def check_signing(data):
    pairs, start, cd_off, eocd = signing_block(data)
    found = []
    digest_cache = {}
    for scheme, pid in (('v2', V2), ('v3', V3), ('v3.1', V31)):
        if pid not in pairs:
            continue
        for s in signers(pairs[pid], v3=scheme != 'v2'):
            cert = x509.load_der_x509_certificate(s['certs'][0])
            cert_pub = cert.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
            ok_digests, ok_sigs = [], []
            for algo_id, want in s['digests'].items():
                algo = 'sha256' if algo_id in SHA256_ALGOS else 'sha512' if algo_id in SHA512_ALGOS else None
                if algo is None:
                    continue  # verity digests: not recomputed here
                if algo not in digest_cache:
                    digest_cache[algo] = content_digest(data, start, cd_off, eocd, algo)
                ok_digests.append((hex(algo_id), digest_cache[algo] == want))
            for algo_id, sig in s['sigs'].items():
                if algo_id not in SHA256_ALGOS | SHA512_ALGOS:
                    continue
                try:
                    verify_signature(s['pub'], algo_id, sig, s['signed'])
                    ok_sigs.append((hex(algo_id), True))
                except Exception as e:  # noqa: BLE001 - report, don't stop
                    ok_sigs.append((hex(algo_id), 'FAILED: %s' % type(e).__name__))
            found.append({
                'scheme': scheme,
                'cert_sha256': hashlib.sha256(s['certs'][0]).hexdigest(),
                'subject': cert.subject.rfc4514_string(),
                'key_matches_cert': cert_pub == s['pub'],
                'digests': ok_digests,
                'signatures': ok_sigs,
            })
    return found


# ---- binary AndroidManifest.xml ----

ATTR_IDS = {0x01010003: 'name', 0x0101021B: 'versionCode', 0x0101021C: 'versionName',
            0x0101020C: 'minSdkVersion', 0x01010270: 'targetSdkVersion', 0x01010271: 'maxSdkVersion'}


def read_string(b, p, utf8):
    if utf8:
        p += 2 if b[p] & 0x80 else 1  # UTF-16 length, unused
        n = b[p]
        p += 1
        if n & 0x80:
            n = ((n & 0x7F) << 8) | b[p]
            p += 1
        return b[p:p + n].decode('utf-8', 'replace')
    n = u16(b, p)
    p += 2
    if n & 0x8000:
        n = ((n & 0x7FFF) << 16) | u16(b, p)
        p += 2
    return b[p:p + 2 * n].decode('utf-16le', 'replace')


def manifest_elements(b):
    if u16(b, 0) != 0x0003:
        raise ValueError('not a binary XML file')
    strings, resmap, elems = [], [], []
    o = u16(b, 2)
    while o < len(b):
        ctype, hsize, csize = struct.unpack_from('<HHI', b, o)
        if ctype == 0x0001:  # string pool
            count, _styles, flags, sstart, _ = struct.unpack_from('<IIIII', b, o + 8)
            offs = struct.unpack_from('<%dI' % count, b, o + hsize)
            strings = [read_string(b, o + sstart + off, flags & 0x100) for off in offs]
        elif ctype == 0x0180:  # resource IDs of attribute names
            resmap = list(struct.unpack_from('<%dI' % ((csize - hsize) // 4), b, o + hsize))
        elif ctype == 0x0102:  # start element
            _ns, name, astart, asize, acount = struct.unpack_from('<IIHHH', b, o + 16)
            attrs = {}
            for i in range(acount):
                _ans, aname, raw, _vsize, _res0, vtype, vdata = struct.unpack_from('<IIIHBBI', b, o + 16 + astart + i * asize)
                key = ATTR_IDS.get(resmap[aname]) if aname < len(resmap) else None
                key = key or (strings[aname] if aname < len(strings) else str(aname))
                if vtype == 0x03:
                    val = strings[vdata]
                elif vtype in (0x10, 0x11):
                    val = vdata
                elif vtype == 0x12:
                    val = bool(vdata)
                elif raw != 0xFFFFFFFF:
                    val = strings[raw]
                else:
                    val = '(type %#04x: %#x)' % (vtype, vdata)
                attrs[key] = val
            elems.append((strings[name], attrs))
        o += csize
    return elems


# android:attr resource IDs for the widget provider attributes (the names are also in the file's string pool)
ATTR_IDS.update({0x0101013f: 'minWidth', 0x01010140: 'minHeight', 0x01010395: 'minResizeWidth', 0x01010396: 'minResizeHeight',
                 0x01010363: 'resizeMode', 0x01010250: 'updatePeriodMillis'})
WIDGET_KEYS = ('minWidth', 'minHeight', 'minResizeWidth', 'minResizeHeight', 'targetCellWidth', 'targetCellHeight',
               'maxResizeWidth', 'maxResizeHeight', 'resizeMode', 'widgetFeatures', 'widgetCategory', 'updatePeriodMillis')
UNITS = {0: 'px', 1: 'dp', 2: 'sp', 3: 'pt', 4: 'in', 5: 'mm'}
RADIX = [1.0, 1.0 / (1 << 7), 1.0 / (1 << 15), 1.0 / (1 << 23)]
BINARY_XML = b'\x03\x00'


def dim(v):
    """A dimension value ("(type 0x05: ...)" from the parser) as "110dp"."""
    if isinstance(v, str) and v.startswith('(type 0x05: '):
        d = int(v.split(': ')[1].rstrip(')'), 16)
        m = d >> 8
        if m & 0x800000:
            m -= 1 << 24
        return '%g%s' % (m * RADIX[(d >> 4) & 3], UNITS.get(d & 0xF, '?'))
    return v


def widgets(z):
    """Every <appwidget-provider> in res/ (file names are shortened by the build, so they're matched by content)."""
    out = []
    for n in sorted(z.namelist()):
        if not (n.startswith('res/') and n.endswith('.xml')):
            continue
        b = z.read(n)
        if b[:2] != BINARY_XML or (b'appwidget-provider' not in b and 'appwidget-provider'.encode('utf-16le') not in b):
            continue
        for tag, attrs in manifest_elements(b):
            if tag == 'appwidget-provider':
                out.append({k: dim(attrs[k]) for k in WIDGET_KEYS if k in attrs})
    return sorted(out, key=lambda w: json.dumps(w, sort_keys=True))


def summarise(path):
    data = open(path, 'rb').read()
    with zipfile.ZipFile(path) as z:
        elems = manifest_elements(z.read('AndroidManifest.xml'))
        wids = widgets(z)
    first = lambda tag: next((a for t, a in elems if t == tag), {})  # noqa: E731
    man, sdk = first('manifest'), first('uses-sdk')
    perms = sorted(
        a.get('name', '?') + (' (up to SDK %s)' % a['maxSdkVersion'] if 'maxSdkVersion' in a else '')
        for t, a in elems if t in ('uses-permission', 'uses-permission-sdk-23')
    )
    comps = sorted('%s %s' % (t, a.get('name', '?')) for t, a in elems if t in ('activity', 'activity-alias', 'service', 'provider', 'receiver'))
    return {
        'path': path, 'sha256': hashlib.sha256(data).hexdigest(), 'size': len(data),
        'package': man.get('package'), 'versionCode': man.get('versionCode'), 'versionName': man.get('versionName'),
        'minSdk': sdk.get('minSdkVersion'), 'targetSdk': sdk.get('targetSdkVersion'),
        'permissions': perms, 'components': comps, 'widgets': wids, 'signing': check_signing(data),
    }


def expected_of(info):
    return {
        '_about': 'What the release APK must contain: the release stops if the built APK differs. To change it on '
                  'purpose, update this file in the same commit: python3 .github/scripts/check_apk.py expected '
                  'app-release.apk > mobile/apk-manifest.json',
        'package': info['package'], 'minSdk': info['minSdk'], 'targetSdk': info['targetSdk'],
        'permissions': info['permissions'], 'components': info['components'], 'widgets': info['widgets'],
    }


def diff(label, want, got):
    added, removed = sorted(set(got) - set(want)), sorted(set(want) - set(got))
    return ['%s added: %s' % (label, x) for x in added] + ['%s removed: %s' % (label, x) for x in removed]


def check(apk, expected_path, previous=None, cert=None, dry_run=False):
    info = summarise(apk)
    errors, warnings, notes = [], [], []
    signing = info['signing']
    if not signing:
        errors.append('No v2/v3 signature: Android 11 and later refuse to install it')
    for s in signing:
        if not s['key_matches_cert'] or not all(ok is True for _, ok in s['digests'] + s['signatures']):
            errors.append('The %s signature does not verify (%s; %s)' % (s['scheme'], s['digests'], s['signatures']))
    certs = sorted({s['cert_sha256'] for s in signing})
    if cert and certs != [cert]:
        errors.append('Signed with %s, not the release key %s: phones would refuse it as an update' % (', '.join(certs), cert))
    want = json.load(open(expected_path))
    for k in ('package', 'minSdk', 'targetSdk'):
        if str(want.get(k)) != str(info[k]):
            errors.append('%s is %s, %s expects %s' % (k, info[k], expected_path, want.get(k)))
    errors += diff('Permission', want['permissions'], info['permissions'])
    errors += diff('Component', want['components'], info['components'])
    w_want = sorted(json.dumps(w, sort_keys=True) for w in want['widgets'])
    w_got = sorted(json.dumps(w, sort_keys=True) for w in info['widgets'])
    if w_want != w_got:
        errors += diff('Widget', w_want, w_got) or ['Widgets differ in number: expected %d, found %d' % (len(w_want), len(w_got))]
    for w in info['widgets']:
        # the 2.14.0 bug: without these the widget can't be made smaller than its starting size
        if w.get('resizeMode') != 3 or 'minResizeWidth' not in w or 'minResizeHeight' not in w:
            errors.append('A widget cannot be resized (resizeMode %s, minResizeWidth %s, minResizeHeight %s)'
                          % (w.get('resizeMode'), w.get('minResizeWidth'), w.get('minResizeHeight')))
    if previous:
        old = summarise(previous)
        if old['package'] != info['package']:
            errors.append('Package changed from %s to %s' % (old['package'], info['package']))
        if int(info['versionCode'] or 0) <= int(old['versionCode'] or 0):
            (warnings if dry_run else errors).append(
                'versionCode %s is not higher than the last release (%s, %s): phones would not offer it as an update'
                % (info['versionCode'], old['versionCode'], old['versionName']))
        old_certs = sorted({s['cert_sha256'] for s in old['signing']})
        if cert and old_certs != certs:
            errors.append('The last release was signed with %s, this APK with %s' % (', '.join(old_certs), ', '.join(certs)))
        changes = diff('permission', old['permissions'], info['permissions']) + diff('component', old['components'], info['components'])
        notes.append('Compared with %s: %s' % (old['versionName'], '; '.join(changes) or 'same permissions and components'))
    resize = sorted({'%s x %s' % (w.get('minResizeWidth'), w.get('minResizeHeight')) for w in info['widgets']})
    report = ['### APK check: %s (versionCode %s)' % (info['versionName'], info['versionCode']), '',
              '- SHA-256 `%s`, %.1f MB' % (info['sha256'], info['size'] / 1e6),
              '- Certificate %s' % ', '.join(certs),
              '- %d permissions, %d components, %d widgets (smallest size: %s)'
              % (len(info['permissions']), len(info['components']), len(info['widgets']), ', '.join(resize) or 'none')]
    report += ['- ' + n for n in notes]
    report += ['- **Error:** ' + e for e in errors] + ['- Warning: ' + w for w in warnings]
    if not errors:
        report.append('- **All checks passed.**')
    text = '\n'.join(report) + '\n'
    print(text)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as f:
            f.write(text)
    for e in errors:
        print('::error::' + e)
    for w in warnings:
        print('::warning::' + w)
    if any(e.startswith(('Permission', 'Component', 'Widget', 'minSdk', 'targetSdk')) for e in errors):
        print('::notice::If the change is intended, update %s in the same commit (check_apk.py expected <apk>).' % expected_path)
    return 1 if errors else 0


def show(paths):
    infos = [summarise(p) for p in paths]
    for i in infos:
        print(json.dumps({k: v for k, v in i.items() if k != 'path'}, indent=1))
    if len(infos) == 2:
        for line in diff('permission', infos[0]['permissions'], infos[1]['permissions']) + diff('component', infos[0]['components'], infos[1]['components']):
            print(line)


def main(argv):
    p = argparse.ArgumentParser(description='Check a release APK before it is published.')
    sub = p.add_subparsers(dest='cmd', required=True)
    c = sub.add_parser('check')
    c.add_argument('apk')
    c.add_argument('--expected', required=True)
    c.add_argument('--previous')
    c.add_argument('--cert')
    c.add_argument('--dry-run', action='store_true')
    e = sub.add_parser('expected')
    e.add_argument('apk')
    s = sub.add_parser('show')
    s.add_argument('apks', nargs='+')
    a = p.parse_args(argv)
    if a.cmd == 'check':
        return check(a.apk, a.expected, a.previous, a.cert, a.dry_run)
    if a.cmd == 'expected':
        print(json.dumps(expected_of(summarise(a.apk)), indent=2))
        return 0
    show(a.apks)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
