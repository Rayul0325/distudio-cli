/**
 * The local API: JSON-RPC 2.0, one message on each line, over a socket that only this person can open. On Windows it is
 * a named pipe. What Node makes there others on this computer may open to read, though not to write, and nobody can be
 * kept from it with Node alone; so whoever comes first says a greeting that stands in a file only this person can read,
 * and until then nothing is answered. run/api.json in the work folder says where it is and what to greet with.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { chmod, lstat, rm } from 'node:fs/promises';
import net from 'node:net';
import { join } from 'node:path';
import { plainError } from '../core/errors.mjs';
import { NO_CALL, NO_JSON, WRONG, errorOf, notACall, numberOf } from './json-rpc.mjs';
import { readLines } from './lines.mjs';
import { jsonOf } from './out.mjs';
import { readJson } from './read-json.mjs';
import { SAY } from './say.mjs';

const MB = 1024 * 1024;
export const LIMITS = {
  /** Bytes: one line (the server takes 32 MB), and all that is arriving or under way on all connections. */
  line: 33 * MB, together: 128 * MB,
  /** How many: connections, and calls of one connection that are under way. More wait, and no more is read, until one of them is answered. */
  open: 16, calls: 8,
  /** Milliseconds: to greet, for a line that has begun, and without anything. */
  greet: 10_000, whole: 60_000, idle: 10 * 60_000,
};
/** What the system can take as the name of a socket, in bytes with a 0 at the end: 104 on a Mac, 108 on Linux. */
const LONGEST = 103;
const FILE = 'run/api.json';
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** Is somebody there? */
const answers = (path) => new Promise((yes) => { const s = net.connect(path); s.once('connect', () => { s.destroy(); yes(true); }); s.once('error', (e) => yes(!['ECONNREFUSED', 'ENOENT'].includes(e.code))); });

/** @param {{ folder: any, ask: import('./way.mjs').Ask, platform?: NodeJS.Platform, limits?: Partial<typeof LIMITS> }} from @returns {Promise<{ address: string, close: () => Promise<void> }>} */
export async function serve({ folder, ask, platform = process.platform, limits: given }) {
  const limits = { ...LIMITS, ...given }, windows = platform === 'win32', room = { held: 0, most: limits.together }, open = new Set();
  const dir = await folder.inside('run'), secret = windows ? randomBytes(32).toString('base64url') : null;
  const address = windows ? `\\\\.\\pipe\\distudio-${randomBytes(16).toString('hex')}` : join(dir, 'api.sock');
  if (!windows && Buffer.byteLength(address) > LONGEST) throw SAY.folder('path_too_long', address, '작업 폴더의 이름이 너무 길어서 로컬 API를 열 수 없습니다.', 'DISTUDIO_HOME을 더 짧은 곳으로 정하세요.');
  // Held as long as this runs, and let go by the system when it ends in whatever way.
  let free; try { free = await folder.take('api', 200); } catch (e) { throw e?.code === 'E_BUSY' ? SAY.servedAlready() : e; }

  function greets(socket) {
    if (open.size >= limits.open) { socket.on('error', () => {}); socket.end(`${jsonOf(errorOf(null, plainError(SAY.manyCalls())))}\n`); setTimeout(() => socket.destroy(), 1_000).unref(); return; }
    open.add(socket);
    const gone = new AbortController(); const waiting = []; let known = !secret, under = 0, blocked = false, ended = false, stop = () => {};
    const pace = () => { if (waiting.length || blocked) socket.pause(); else socket.resume(); };
    const say = (message) => { if (socket.writable && !socket.write(`${jsonOf(message)}\n`)) { blocked = true; pace(); } };
    /** The last word: what came before it is still sent. */
    const last = (message) => { stop(); if (message) say(message); socket.end(); setTimeout(() => socket.destroy(), 5_000).unref(); };
    const greet = setTimeout(() => { if (!known) socket.destroy(); }, limits.greet);
    async function one(bytes) {
      let sent; try { sent = readJson(bytes); } catch { sent = undefined; }
      if (!known) { if (sent?.method !== 'hello' || !same(sent.params?.secret, secret)) socket.destroy(); else { known = true; clearTimeout(greet); } return; }
      if (sent === undefined) return say(errorOf(null, WRONG.json, NO_JSON));
      const wrong = notACall(sent); if (wrong) return say(wrong);
      const { id, method, params, meta } = sent, answer = await ask({ feature: method, ...(params !== undefined && { params }), ...(meta !== undefined && { meta }) }, { via: 'api', signal: gone.signal });
      if (id !== undefined) say(answer.ok ? { jsonrpc: '2.0', id, result: answer.result } : errorOf(id, answer.error, numberOf(method, answer.error)));
    }
    /** In turn, so many at a time. A single piece that arrives may hold many hundred calls. */
    function next() {
      while (waiting.length && under < limits.calls) { const bytes = waiting.shift(); under += 1; void one(bytes).finally(() => { under -= 1; room.held -= bytes.length; next(); }); }
      // Whoever has said all he wants to say still gets his answers.
      if (ended && !under && !waiting.length) socket.end();
      pace();
    }
    stop = readLines(socket, { most: limits.line, room, whole: limits.whole, line: (bytes) => { room.held += bytes.length; waiting.push(bytes); next(); }, long: (byItself) => (known ? last(byItself ? errorOf(null, WRONG.large, NO_CALL) : errorOf(null, plainError(SAY.manyCalls()))) : socket.destroy()), late: () => socket.destroy() });
    socket.on('end', () => { ended = true; next(); });
    socket.on('drain', () => { blocked = false; pace(); });
    // While a call is under way it is distudio.xyz that takes its time, unless whoever called does not read what is there for him.
    socket.setTimeout(limits.idle, () => { if (!under || blocked) socket.destroy(); });
    socket.on('error', () => {}); socket.on('close', () => { open.delete(socket); clearTimeout(greet); stop(); for (const bytes of waiting.splice(0)) room.held -= bytes.length; gone.abort(); });
  }

  const server = net.createServer({ allowHalfOpen: true }, greets);
  try {
    if (!windows) {
      const was = await lstat(address).catch(() => null);
      if (was && !was.isSocket()) throw SAY.folder('in_the_way', address, '로컬 API의 자리에 다른 것이 있습니다.');
      if (was) { if (await answers(address)) throw SAY.servedAlready(); await rm(address, { force: true }); }
    }
    await new Promise((yes, no) => { server.once('error', no); server.listen(address, () => { server.off('error', no); yes(undefined); }); }).catch((e) => { throw SAY.folder('not_opened', address, `로컬 API를 열지 못했습니다(${e.code ?? '모름'}).`); });
    server.on('error', () => {});
    if (!windows) await chmod(address, 0o600);
    await folder.change(FILE, () => ({ address, pid: process.pid, ...(secret && { hello: { jsonrpc: '2.0', method: 'hello', params: { secret } } }) }));
  } catch (e) { if (server.listening) await new Promise((ok) => { server.close(ok); }); free(); throw e; }
  return {
    address,
    async close() {
      const shut = new Promise((ok) => { server.close(ok); });
      for (const s of open) s.destroy();
      await shut; await folder.change(FILE, () => null).catch(() => {}); free();
    },
  };
}
