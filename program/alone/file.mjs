/**
 * The file at an address that somebody gave (emojis, stickers, sounds): only https, only from the public internet, also
 * behind each redirect. This program stands inside of somebody's network, and an AI must not look around there by it.
 * Whatever goes wrong, only that it could not be fetched is told. As server-utils/shared/remote-file.mjs has it.
 */
import dns from 'node:dns';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';

const MOST = 8 * 1024 * 1024, REDIRECTS = 3;
/** One for each kind: Node also holds an IPv4 address against the rules for ::ffff:0:0/96. */
const PRIVATE = { ipv4: new BlockList(), ipv6: new BlockList() };
// By the special-purpose registries of IANA (iana.org/assignments/iana-ipv4-special-registry and -ipv6-, 2026-12): what is not to be reached from everywhere, and what is out of use.
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) PRIVATE.ipv4.addSubnet(net, bits, 'ipv4');
// Only 2000::/3 is given to anybody. Of the rest some hold an IPv4 address inside, which may be one of ours (::ffff:0:0/96, 64:ff9b::/96, 64:ff9b:1::/48); in 2000::/3 that is Teredo (2001::/32) and 6to4 (2002::/16).
for (const [net, bits] of [['::', 3], ['4000::', 2], ['8000::', 1], ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) PRIVATE.ipv6.addSubnet(net, bits, 'ipv6');
export const isPrivate = (address) => { const v = isIP(address), kind = v === 6 ? 'ipv6' : 'ipv4'; return v !== 0 && PRIVATE[kind].check(address, kind); };

/** A public name may point at an address inside, so the one that is really dialled is judged too. */
export function publicLookup(host, options, done) {
  dns.lookup(host, options, (error, address, family) => {
    if (error) return done(error);
    if ((Array.isArray(address) ? address.map((a) => a.address) : [address]).some(isPrivate)) return done(new Error('an address inside'));
    return done(null, address, family);
  });
}
/** @param {string} text @returns {URL} */
export function publicAddress(text) {
  const url = new URL(text), host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (url.protocol !== 'https:' || url.username || url.password || host === 'localhost' || /\.(localhost|internal|local)$/.test(host) || isPrivate(host)) throw new Error('no public address');
  return url;
}
const once = (url, ms, get) => new Promise((yes, no) => {
  const req = get(url, { agent: false, lookup: publicLookup, headers: { 'user-agent': 'distudio', 'accept-encoding': 'identity' } }, (res) => {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); req.destroy(); yes({ to: res.headers.location }); return; }
    if (res.statusCode !== 200) { req.destroy(); no(new Error('not there')); return; }
    const parts = []; let size = 0; res.on('data', (c) => { if ((size += c.length) > MOST) req.destroy(new Error('too large')); else parts.push(c); });
    res.on('end', () => (res.complete ? yes({ body: Buffer.concat(parts), type: String(res.headers['content-type'] ?? '').split(';')[0].trim() }) : no(new Error('cut off')))); res.on('error', no);
  });
  const clock = setTimeout(() => req.destroy(new Error('too late')), ms); req.on('error', no); req.on('close', () => clearTimeout(clock));
});

/** @param {string} address @param {{ timeout?: number, kind?: string, fallbackType?: string }} [how] @returns {Promise<{ body: Buffer, type: string }>} */
export async function fetchFile(address, { timeout = 10_000, kind = 'image', fallbackType = 'image/png' } = {}, get = https.get) {
  try {
    let url = publicAddress(address);
    for (let i = 0; i <= REDIRECTS; i += 1) {
      const got = await once(url, timeout, get); if (!got.to) return { body: got.body, type: new RegExp(`^${kind}/[\\w.+-]+$`).test(got.type) ? got.type : fallbackType };
      url = publicAddress(new URL(got.to, url).href);
    }
    throw new Error('sent on and on');
  } catch { throw new Error('파일을 가져오지 못했습니다.'); }
}
