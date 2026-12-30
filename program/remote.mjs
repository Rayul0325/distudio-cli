/**
 * distudio.xyz as a place: one POST /api/ai/rpc for each call, with the key of the connection. The key goes to the one
 * address it was made for and nowhere else: no redirect is followed, no proxy asked, no certificate waved through.
 * What comes back is the answer as it is, or, when it is no answer of DIStudio's, a refusal of our own: never a piece of it.
 */
import http from 'node:http';
import https from 'node:https';
import { SAY as CORE } from '../core/access.mjs';
import { ERRORS, refusal } from '../core/errors.mjs';
import { isObject, readJson } from './read-json.mjs';
import { SAY } from './say.mjs';

export const SITE = 'https://distudio.xyz';
export const LIMITS = {
  /** Milliseconds until there is a connection, and for all of it. Cloudflare gives up after 100 seconds. */
  reach: 10_000, whole: 120_000,
  /** Bytes of an answer. The largest is a backup of 10 million letters. */
  answer: 64 * 1024 * 1024,
};
const WORDS = 4_000;

/** The address as it is used, or null: https, or this computer; without a path, a name or a password in it. @param {unknown} text */
export function siteOf(text) {
  let url; try { url = new URL(String(text)); } catch { return null; }
  const here = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return (url.protocol === 'https:' || (url.protocol === 'http:' && here)) && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash ? url.origin : null;
}
/** The key of a connection (server-utils/ai/secret.mjs). */
export const isKey = (v) => typeof v === 'string' && /^dsk_[A-Za-z0-9_-]{43}$/.test(v);

/** @returns {Promise<{ status: number, type: string, bytes: Buffer }>}  rejects with { why: 'reach' | 'trust' | 'lost' | 'large' }; only after `reach` and `trust` it is sure that nothing was sent */
function send(site, key, body, { signal, limits }) {
  return new Promise((yes, no) => {
    const url = new URL('/api/ai/rpc', site), secure = url.protocol === 'https:'; let sent = false, over = false;
    const end = (why, value) => { if (over) return; over = true; clearTimeout(reach); clearTimeout(whole); signal?.removeEventListener('abort', stop); if (why) { req.destroy(); no(Object.assign(new Error(`no answer: ${why}`), { why })); } else yes(value); };
    const stop = () => end('lost'), fell = (e) => end(sent ? 'lost' : /CERT|SELF_SIGNED|UNABLE_TO|ERR_TLS/.test(e?.code ?? '') ? 'trust' : 'reach');
    const req = (secure ? https : http).request(url, {
      method: 'POST', agent: false, ...(secure && { rejectUnauthorized: true, minVersion: 'TLSv1.2' }),
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'content-length': body.length, accept: 'application/json', 'accept-encoding': 'identity', 'user-agent': 'distudio' },
    }, (res) => {
      const parts = []; let size = 0;
      const all = () => end(null, { status: res.statusCode ?? 0, type: res.headers['content-encoding'] ? '' : String(res.headers['content-type'] ?? ''), bytes: Buffer.concat(parts) });
      if (res.statusCode >= 300 && res.statusCode < 400) { end(null, { status: res.statusCode, type: '', bytes: Buffer.alloc(0) }); req.destroy(); return; }
      res.on('data', (c) => { if ((size += c.length) > limits.answer) end('large'); else parts.push(c); });
      res.on('end', all); res.on('error', () => end('lost')); res.on('aborted', () => end('lost'));
    });
    const reach = setTimeout(() => { if (!sent) end('reach'); }, limits.reach), whole = setTimeout(() => end(sent ? 'lost' : 'reach'), limits.whole);
    req.on('socket', (s) => s.once(secure ? 'secureConnect' : 'connect', () => { sent = true; }));
    req.on('error', fell); req.on('upgrade', (_r, s) => { s.destroy(); end('lost'); });
    if (signal?.aborted) return end('reach');
    signal?.addEventListener('abort', stop, { once: true });
    req.end(body);
  });
}

/** An answer of DIStudio's to the call with this id, or null when it is something else. */
function answerOf({ type, bytes }, id) {
  if (!/^application\/json\s*(;|$)/i.test(type)) return null;
  let a; try { a = readJson(bytes); } catch { return null; }
  if (!isObject(a) || a.jsonrpc !== '2.0') return null;
  const own = (k) => Object.hasOwn(a, k);
  if (own('result')) return !own('error') && a.id === id && isObject(a.result) ? { result: a.result } : null;
  const e = own('error') && (a.id === id || a.id === null) ? a.error : null, d = e?.data, text = (v) => typeof v === 'string' && v.length > 0 && v.length <= WORDS;
  if (!isObject(e) || !Number.isSafeInteger(e.code) || !text(e.message) || !isObject(d) || typeof d.code !== 'string' || !Object.hasOwn(ERRORS, d.code) || !text(d.next) || (d.details !== undefined && !isObject(d.details))) return null;
  return { error: refusal(d.code, { message: e.message, next: d.next, details: d.details }) };
}

/** @param {{ connection: () => Promise<{ site: string, key: string }>, limits?: typeof LIMITS }} from  `connection` throws a refusal when there is none @returns {import('./way.mjs').Place} */
export function remotePlace({ connection, limits = LIMITS }) {
  let last = 0;
  return {
    async run(feature, params, { meta, signal }) {
      const { site, key } = await connection(), { host } = new URL(site), id = (last += 1), changes = feature.kind !== 'read';
      const body = Buffer.from(JSON.stringify({ jsonrpc: '2.0', id, method: feature.name, params, meta }));
      if (body.includes(key)) throw SAY.keyInValues();
      let got;
      try { got = await send(site, key, body, { signal, limits }); } catch ({ why }) {
        if (why === 'trust') throw SAY.notTrusted(host);
        if (why === 'reach') throw SAY.notReached(host);
        throw changes ? CORE.lost() : SAY.noAnswer(host);
      }
      const { status } = got, answer = answerOf(got, id);
      if (answer?.error) throw answer.error;
      if (answer) return answer.result;
      if (status >= 300 && status < 400) throw SAY.moved(host, status);
      // Something before DIStudio may have given up waiting while it still works.
      throw changes && !(status >= 400 && status < 500) ? CORE.lost() : SAY.strange(host, status);
    },
  };
}
