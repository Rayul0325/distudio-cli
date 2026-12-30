/**
 * Requests to Discord with the token of one's own bot, by Node alone. They go to one address and nowhere else, follow no
 * redirect, and wait when Discord asks for it: for one route (a bucket), or for all of them. Never more than a few at once.
 *
 * What came back is the body, or an error in the shape that core/acting.mjs knows: with `response` when Discord said no,
 * with `isRateLimit` when it takes nothing for longer than somebody can wait, and without either when nobody knows
 * whether it was done. A request that may have been done is never sent a second time.
 */
import http from 'node:http';
import https from 'node:https';
import { setTimeout as sleep } from 'node:timers/promises';
import { isRefusal } from '../../core/errors.mjs';
import { NUMBER } from '../../core/values.mjs';
import { readJson } from '../read-json.mjs';
import { VERSION } from '../version.mjs';
import { SAY } from './say.mjs';

export const API = 'https://discord.com/api/v10';
export const LIMITS = {
  /** Milliseconds for one request with its whole answer, and what a call waits because Discord asks for it. */
  answer: 15_000, patience: 10_000,
  /** Bytes of an answer; requests at the same time; how often one is sent again that was surely not done. */
  body: 32 * 1024 * 1024, atOnce: 3, again: 5,
};
export const YES = '%E2%9C%85', NO = '%E2%9D%8C';

const WORDS = new Set(['@me', 'channels', 'roles', 'members', 'bans', 'messages', 'reactions', 'pins', 'webhooks', 'threads', 'active', 'archived', 'private', 'emojis', 'stickers', 'soundboard-sounds', 'scheduled-events', 'auto-moderation', 'rules', 'welcome-screen', 'onboarding', 'widget', 'audit-logs', 'guilds', 'thread-members', 'invites']);
const FIRST = new Set(['users', 'guilds', 'channels', 'webhooks', 'invites', 'applications']), ID = new RegExp(`^${NUMBER}$`);
/** The parts of an address that is one: words we know, and ids. Whatever else stands in it was put there by somebody. */
function partsOf(path) {
  const [, plain, query] = /^\/([^?]*)(?:\?(.*))?$/s.exec(path) ?? [], parts = plain?.split('/') ?? [];
  const fits = parts.length > 1 && parts.every((p, i) => (i === 0 ? FIRST.has(p) : WORDS.has(p) || ID.test(p) || (parts[i - 1] === 'invites' && /^[A-Za-z0-9_-]{1,100}$/.test(p)) || (parts[i - 1] === 'reactions' && (p === YES || p === NO))));
  if (!fits || (query !== undefined && !/^[a-z_]+=[\w%.:-]*(&[a-z_]+=[\w%.:-]*)*$/.test(query))) throw new TypeError('no address of Discord');
  return parts;
}
/** What Discord counts together: the way without its ids, but for the server, channel or webhook it is about. */
const routeOf = (method, parts) => `${method} ${parts.map((p, i) => (i > 1 && ID.test(p) ? ':id' : parts[i - 1] === 'invites' ? ':code' : parts[i - 1] === 'reactions' ? ':sign' : p)).join('/')}`;

/** Discord said no. */
export class Said extends Error {
  /** @param {number} status @param {any} data */
  constructor(status, data) {
    super(typeof data?.message === 'string' ? data.message.slice(0, 300) : `Discord said ${status}`);
    this.name = 'DiscordAPIError'; this.status = status; this.code = Number.isSafeInteger(data?.code) ? data.code : status; this.response = { status, data: { message: this.message, code: this.code } };
  }
}
/** It takes nothing more for so many seconds. Surely not done. */
class Later extends Error { constructor(ms) { super('Discord asks for patience'); this.name = 'RateLimitError'; this.isRateLimit = true; this.retryAfter = Math.max(1, Math.ceil(ms / 1000)); this.code = 429; this.httpStatus = 429; } }

const GET = new Map();
/** Reading may use a line again. What changes something gets a new one: on an old one nobody could tell whether it arrived. */
const agentFor = (secure, method) => { if (method !== 'GET') return false; if (!GET.has(secure)) GET.set(secure, new (secure ? https : http).Agent({ keepAlive: true, maxSockets: 8, timeout: 60_000 })); return GET.get(secure); };

/** One request. @returns {Promise<{ status: number, headers: Record<string, any>, bytes: Buffer }>} rejects with { sent }: may it have arrived? */
function send(base, token, { method, path, body, form, reason }, limits) {
  return new Promise((yes, no) => {
    const url = new URL(base + path), secure = url.protocol === 'https:', data = form ? form.bytes : body === undefined ? null : Buffer.from(JSON.stringify(body)); let sent = false, over = false;
    const end = (why, value) => { if (over) return; over = true; clearTimeout(clock); if (why) { req.destroy(); no(Object.assign(new Error(`Discord did not answer: ${why}`), { sent, code: 'ECONNRESET' })); } else yes(value); };
    const req = (secure ? https : http).request(url, {
      method, agent: agentFor(secure, method), ...(secure && { rejectUnauthorized: true, minVersion: 'TLSv1.2' }),
      headers: { authorization: `Bot ${token}`, 'user-agent': `DiscordBot (https://distudio.xyz, ${VERSION})`, accept: 'application/json', 'accept-encoding': 'identity', ...(data && { 'content-type': form ? form.type : 'application/json' }), ...((data || method !== 'GET') && { 'content-length': data?.length ?? 0 }), ...(reason && { 'x-audit-log-reason': encodeURIComponent(reason.toWellFormed()) }) },
    }, (res) => {
      const parts = []; let size = 0;
      res.on('data', (c) => { if ((size += c.length) > limits.body) end('too much'); else parts.push(c); });
      res.on('end', () => end(res.complete ? null : 'cut off', { status: res.statusCode ?? 0, headers: res.headers, bytes: Buffer.concat(parts) })); res.on('error', () => end('cut off')); res.on('aborted', () => end('cut off'));
    });
    const clock = setTimeout(() => end('too late'), limits.answer);
    req.on('socket', (s) => { if (!s.connecting && !(secure && !s.authorized)) sent = true; else s.once(secure ? 'secureConnect' : 'connect', () => { sent = true; }); });
    req.on('error', () => end('broken')); req.on('upgrade', (_r, s) => { s.destroy(); end('something else'); });
    req.end(data ?? undefined);
  });
}
/** Whatever an answer says, after so long Discord is asked again: a wrong one would shut a program that runs for days. */
const LONGEST = 15 * 60_000;
const seconds = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(n * 1000, LONGEST) : null; };

/**
 * @typedef {{ method: string, path: string, body?: any, form?: { bytes: Buffer, type: string }, reason?: string }} Call
 * @typedef {{ mayAsk?: () => void | Promise<void>, refused?: (status: number) => void, patience?: number }} Whose  `mayAsk` throws while no more may be asked; `refused` hears of every 401, 403 and 429
 * @param {{ token: string, base?: string, limits?: Partial<typeof LIMITS> }} from  `base`: another address, for tests; only one on this computer is taken
 */
export function discordOf({ token, base = API, limits: given }) {
  if (base !== API && !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(base)) throw new TypeError('no address for the token of a bot');
  const limits = { ...LIMITS, ...given }, lanes = new Map(), buckets = new Map(), room = { free: limits.atOnce, wait: [] }; let quiet = 0, dead = false;
  const enter = () => (room.free > 0 ? void (room.free -= 1) : new Promise((ok) => { room.wait.push(ok); })), leave = () => { const next = room.wait.shift(); if (next) next(undefined); else room.free += 1; };
  /** Those of one route go one after the other: only an answer says how many more may go. */
  async function inLane(route, work) {
    const lane = lanes.get(route) ?? { tail: Promise.resolve(), users: 0, bucket: { left: Infinity, until: 0 } }, before = lane.tail; let free;
    lanes.set(route, lane); lane.users += 1; lane.tail = new Promise((ok) => { free = ok; }); await before;
    try { return await work(lane); } finally { free(); if ((lane.users -= 1) === 0 && lane.bucket.until <= performance.now()) lanes.delete(route); }
  }
  function heed(lane, route, headers) {
    const name = headers['x-ratelimit-bucket'], left = Number(headers['x-ratelimit-remaining']), rest = seconds(headers['x-ratelimit-reset-after']);
    if (typeof name === 'string') { const key = `${name} ${route.split(' ')[1].split('/').slice(0, 2).join('/')}`, t = performance.now(); if (!buckets.has(key)) { for (const [k, b] of buckets) if (b.until < t) buckets.delete(k); buckets.set(key, { left: Infinity, until: 0 }); } lane.bucket = buckets.get(key); }
    if (Number.isFinite(left) && headers['x-ratelimit-remaining'] !== undefined && rest !== null) Object.assign(lane.bucket, { left, until: performance.now() + rest });
  }

  /** @param {Call} call @param {Whose} [whose] @returns {Promise<{ body: any, date: number | null }>}  `date`: Discord's own time of the answer */
  async function whole(call, { mayAsk, refused, patience = limits.patience } = {}) {
    const route = routeOf(call.method, partsOf(call.path)), reads = call.method === 'GET';
    return inLane(route, async (lane) => {
      let waited = 0;
      for (let times = 1; ; times += 1) {
        if (dead) throw SAY.badToken();
        const t = performance.now(), wait = Math.max(quiet - t, lane.bucket.left <= 0 ? lane.bucket.until - t : 0);
        if (wait > 0) { if (waited + wait > patience) throw new Later(wait); waited += wait; await sleep(wait + 5); times -= 1; continue; }
        await mayAsk?.();
        await enter(); let got;
        try { if (dead) throw SAY.badToken(); lane.bucket.left -= 1; got = await send(base, token, call, limits); } catch (e) {
          if (isRefusal(e)) throw e;
          if (reads && times < 3) { await sleep(200 * 2 ** times); continue; }
          if (!e.sent) throw SAY.notReached();
          throw e;
        } finally { leave(); }
        const { status, headers } = got; heed(lane, route, headers);
        const said = () => { try { return readJson(got.bytes); } catch { return undefined; } };
        if (status === 401) { dead = true; refused?.(status); throw SAY.badToken(); }
        if (status === 429) {
          refused?.(status); const body = said(), ms = seconds(headers['retry-after']) ?? seconds(body?.retry_after) ?? 5_000, until = performance.now() + ms;
          if (headers['x-ratelimit-global'] || headers['x-ratelimit-scope'] === 'global' || body?.global === true) quiet = Math.max(quiet, until); else Object.assign(lane.bucket, { left: 0, until });
          if (times >= limits.again) throw new Later(ms); continue;
        }
        if (status >= 200 && status < 300) {
          if (status === 204 || (!got.bytes.length && !reads)) return { body: undefined, date: Date.parse(headers.date ?? '') || null };
          const body = said(); if (body === undefined || body === null || typeof body !== 'object') throw new Error('Discord answered with something that is no answer');
          return { body, date: Date.parse(headers.date ?? '') || null };
        }
        if (status === 403) refused?.(status);
        if (status >= 500 && reads && times < 3) { await sleep(300 * 2 ** times); continue; }
        if (status >= 300 && status < 400) throw new Error('Discord answered with another address');
        throw new Said(status, said());
      }
    });
  }
  return { whole, /** @param {Call} call @param {Whose} [whose] */ ask: async (call, whose) => (await whole(call, whose)).body };
}
