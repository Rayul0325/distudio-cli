/**
 * The work folder: what the program keeps between two calls, for this person only. The format is written down in
 * 작업-폴더.md, for whoever reads it with another program.
 *
 * A file is written whole beside its place and then moved into it, so whoever reads sees the old one or the new one,
 * also when this computer stops in the middle. Who changes something holds a lock of the operating system, which is gone
 * with the process that held it: nobody ever has to judge whether another one is still alive.
 */
import { createHash, randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { chmod, lstat, mkdir, open, readdir, realpath, rename, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { helperOf } from './helper.mjs';
import { SAY } from './say.mjs';

export const VERSION = 1;
const MARK = 'folder.json', NAME = /^[a-z][a-z0-9-]*(\/[A-Za-z0-9_-]{1,100})?\.json$/, LOCK = /^[a-z][a-z0-9-]*$/;
/** The largest file that is read. A draft may have 24 MB. */
const MOST = 64 * 1024 * 1024;
const PATIENCE = 5_000;
/**
 * What a bot of one's own goes by (program/alone) says of itself what it was written as: `{"version":1,"sum":"…","kept":…}`,
 * where `sum` is the SHA-256 of the bytes behind `"kept":` up to the last `}`. So a file that was cut off, or that somebody
 * has changed by hand, is not taken for ours. It is no protection from somebody who reckons the sum anew.
 */
const SEALED = /^((servers|shares|archive)\.json|(drafts|plans|approvals|applies|log)\/.+)$/, HEAD = /^\{"version":1,"sum":"([0-9a-f]{64})","kept":/;
const sumOf = (text) => createHash('sha256').update(text).digest('hex'), PART = /^([A-Za-z0-9_-]{1,100})\.json$/;

/** Where it is when nobody says otherwise. @param {Record<string, string | undefined>} env @param {NodeJS.Platform} [platform] */
export function usualPlace(env, platform = process.platform) {
  if (platform === 'win32') return join(env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'distudio');
  if (platform === 'darwin') return join(homedir(), 'Library', 'Application Support', 'distudio');
  return join(env.XDG_DATA_HOME && isAbsolute(env.XDG_DATA_HOME) ? env.XDG_DATA_HOME : join(homedir(), '.local', 'share'), 'distudio');
}

let sqlite;
/** SQLite is part of Node and brings its locks. Nothing is written into the file. Its note that it is new is not for standard error, where our errors are read. */
async function databases() {
  if (sqlite) return sqlite;
  const { emitWarning } = process;
  process.emitWarning = (...a) => { if (!/SQLite/.test(String(a[0]))) emitWarning.apply(process, /** @type {any} */ (a)); };
  try { sqlite = (await import('node:sqlite')).DatabaseSync; } finally { process.emitWarning = emitWarning; }
  return sqlite;
}
const BUSY = 5;

/** @param {{ env: Record<string, string | undefined>, platform?: NodeJS.Platform }} from */
export function folderOf({ env, platform = process.platform }) {
  const usual = usualPlace(env, platform), root = env.DISTUDIO_HOME ? resolve(env.DISTUDIO_HOME) : usual, windows = platform === 'win32';
  const at = (name) => join(root, ...name.split('/'));
  const problem = (why, path, message, next) => SAY.folder(why, path, message, next);
  const there = async (path) => { try { return await lstat(path); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
  /** What stands here is ours, or nothing does: a link to somewhere else is not followed, for a file, a folder or a lock. */
  const ours = async (path) => { if ((await there(path))?.isSymbolicLink()) throw problem('not_read', path, '작업 폴더 안에 다른 곳으로 이어지는 링크가 있어서 쓰지 않습니다.', '적힌 링크를 지운 뒤 다시 하세요.'); };
  /** The same for a file and the folder that it is in. */
  const oursAt = async (name) => { const path = at(name), dir = dirname(path); if (dir !== root) await ours(dir); await ours(path); return path; };
  /** On Windows the folder of a person is closed to others already. Of one somewhere else our helper says whether it is, and it makes it so. */
  const helper = windows ? helperOf(env) : null, within = (path, dir) => (path + sep).toLowerCase().startsWith((dir + sep).toLowerCase());
  const notClosed = (path) => problem('not_closed', path, '다른 사람도 쓸 수 있는 폴더이거나, 나만 쓰는 폴더인지 알 수 없어서 작업 폴더로 쓰지 않습니다.', 'DISTUDIO_HOME을 아직 없는 이름으로 정하세요. 나만 여는 폴더로 만듭니다.');
  const helped = async (act, path) => { let code; try { ({ code } = await helper([act, path])); } catch { code = null; } if (code !== 0) throw notClosed(path); };
  let opened, closed = false;

  /** Is it there, and ours alone? Changes nothing. */
  async function look() {
    let s; try { s = await stat(root); } catch (e) { if (e.code === 'ENOENT') return false; throw problem('folder', root, '작업 폴더를 열 수 없습니다.'); }
    if (!s.isDirectory()) throw problem('folder', root, '작업 폴더의 자리에 폴더가 아닌 것이 있습니다.');
    if (windows) { if (!closed) { const real = await realpath(root); if (!within(real, await realpath(homedir()))) await helped('mine', real); closed = true; } return true; }
    if (s.uid !== process.getuid?.()) throw problem('not_mine', root, '작업 폴더의 주인이 다른 사람이라 쓰지 않습니다.');
    if (s.mode & 0o022) throw notClosed(root);
    return true;
  }
  /** Closed from its first moment on, so that nobody puts anything into it before. */
  async function make() {
    if (windows && !within(root, homedir())) { if (!(await there(root))) await helped('make', root); } else await mkdir(root, { recursive: true, mode: 0o700 });
  }
  /** Makes it when it is not there. A folder with something else in it is not taken over. */
  const ready = (patience = PATIENCE) => (opened ??= (async () => {
    try {
      await make(); await look();
      const mark = await readFrom(MARK);
      if (!mark) {
        // What others of us make at the same moment has these names.
        const other = (await readdir(root)).filter((n) => !/^(\.|desktop\.ini$|thumbs\.db$)/i.test(n) && !/^([a-z0-9-]+\.lock(-journal)?|folder\.json|settings\.json|run|bin)$/.test(n));
        if (other.length) throw problem('not_ours', root, '작업 폴더로 정한 곳에 다른 것이 들어 있어서 쓰지 않습니다.', 'DISTUDIO_HOME을 비어 있거나 없는 폴더로 정하세요.');
      }
      if (!windows) await chmod(root, 0o700);
      if (!mark) { const free = await lock('folder', patience); try { if (!(await readFrom(MARK))) await writeTo(MARK, { program: 'distudio' }); } finally { free(); } }
    } catch (e) { opened = undefined; throw e?.name === 'Refusal' ? e : problem('folder', root, `작업 폴더를 만들지 못했습니다(${e?.code ?? '모름'}).`); }
  })());

  async function readFrom(name) {
    let file; const path = await oursAt(name);
    try { file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0)); } catch (e) { if (e.code === 'ENOENT') return null; throw problem('not_read', path, `작업 폴더의 파일을 읽지 못했습니다(${e.code ?? '모름'}).`); }
    let value, text;
    try {
      const { size } = await file.stat(); if (size > MOST) throw new Error('too large');
      text = new TextDecoder('utf-8', { fatal: true }).decode(await file.readFile()); value = JSON.parse(text);
    } catch { value = null; } finally { await file.close(); }
    if (!value || typeof value !== 'object' || !Number.isSafeInteger(value.version) || value.version < 1) throw problem('damaged', path, '작업 폴더의 파일이 상했습니다. 그대로 두었습니다.', '적힌 파일을 다른 곳으로 옮긴 뒤 다시 하세요.');
    if (value.version > VERSION) throw problem('newer', path, '더 새로운 distudio 프로그램이 쓴 작업 폴더입니다. 그대로 두었습니다.', '프로그램을 새 판으로 바꾸세요.');
    if (SEALED.test(name)) {
      const [head, sum] = HEAD.exec(text) ?? [], kept = value.kept;
      if (!head || sumOf(text.slice(head.length, text.lastIndexOf('}'))) !== sum || !kept || typeof kept !== 'object') throw problem('changed', path, '작업 폴더의 파일이 상했거나, 이 프로그램이 아닌 것이 고쳤습니다. 쓰지 않고 그대로 두었습니다.', '적힌 파일을 다른 곳으로 옮긴 뒤 다시 하세요. 그 파일에 든 것은 없는 것이 됩니다.');
      return kept;
    }
    const { version: _, ...rest } = value;
    return rest;
  }

  async function writeTo(name, value) {
    const path = await oursAt(name), dir = dirname(path), beside = join(dir, `.${randomBytes(9).toString('hex')}.tmp`);
    if (dir !== root) await mkdir(dir, { recursive: true, mode: 0o700 });
    try {
      const file = await open(beside, 'wx', 0o600);
      try { const kept = SEALED.test(name) && JSON.stringify(value); await file.writeFile(kept ? `{"version":${VERSION},"sum":"${sumOf(kept)}","kept":${kept}}\n` : `${JSON.stringify({ version: VERSION, ...value })}\n`); await file.sync(); } finally { await file.close(); }
      await moved(beside, path);
      if (!windows) { const d = await open(dir, 'r'); try { await d.sync(); } finally { await d.close(); } }
    } catch (e) { await rm(beside, { force: true }).catch(() => {}); throw problem('not_written', path, `작업 폴더에 쓰지 못했습니다(${e.code ?? '모름'}). 있던 것은 그대로입니다.`, '디스크에 자리가 있는지 확인하세요.'); }
  }
  /** Windows does not let a file be replaced in the moment somebody reads it. */
  async function moved(from, to) {
    for (let i = 0; ; i += 1) try { return await rename(from, to); } catch (e) { if (!windows || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code) || i >= 60) throw e; await wait(5 + i); }
  }
  /** Pieces that somebody left who was stopped while he wrote. Only who holds the lock takes them away: then nobody writes. */
  async function sweep() {
    for (const dir of [root, ...(await readdir(root, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => join(root, d.name))]) {
      for (const n of await readdir(dir)) if (/^\.[0-9a-f]{18}\.tmp$/.test(n)) await rm(join(dir, n), { force: true }).catch(() => {});
    }
  }
  const named = (name, form = NAME) => { if (!form.test(name)) throw new TypeError('no name for a file of the work folder'); };

  async function lock(name, patience) {
    const Database = await databases(), end = performance.now() + patience; await ours(join(root, `${name}.lock`));
    for (;;) {
      let db;
      try {
        db = new Database(join(root, `${name}.lock`), { timeout: 0 });
        db.exec('PRAGMA journal_mode = MEMORY'); db.exec('BEGIN IMMEDIATE');
        return () => { try { db.close(); } catch { /* let go already */ } };
      } catch (e) {
        try { db?.close(); } catch { /* it never opened */ }
        if ((e.errcode & 0xff) !== BUSY) throw problem('lock', join(root, `${name}.lock`), '작업 폴더를 잠그지 못했습니다.');
        if (performance.now() >= end) throw SAY.folderBusy();
        await wait(5 + Math.random() * 30);
      }
    }
  }
  /** @param {string} name @param {number} patience  milliseconds @returns {Promise<() => void>}  what lets it go */
  async function take(name, patience = PATIENCE) { named(name, LOCK); await ready(patience); return lock(name, patience); }
  /** The names in one of the folders inside, and how large what they name is. */
  const list = async (dir) => { named(dir, LOCK); await ours(at(dir)); let all; try { all = await readdir(at(dir)); } catch (e) { if (e.code === 'ENOENT') return []; throw problem('not_read', at(dir), `작업 폴더의 파일을 읽지 못했습니다(${e.code ?? '모름'}).`); } return all.flatMap((n) => PART.exec(n)?.[1] ?? []); };
  const size = async (name) => { named(name); return (await there(await oursAt(name)))?.size ?? null; };
  /** Everything inside is one piece of work for the others: nobody else changes anything meanwhile. What stops in the middle leaves what was written so far. */
  async function hold(work, { patience } = {}) {
    const free = await take('folder', patience), checked = (f) => async (name, ...more) => { named(name); return f(name, ...more); };
    try {
      await sweep();
      return await work({ list, size, read: checked(readFrom), write: checked(writeTo), remove: checked(async (name) => { const path = await oursAt(name); if (await there(path)) await rm(path); }) });
    } finally { free(); }
  }
  return {
    root, usual: root === usual, at, take, ready, hold,
    /** What is in a file, or null when it is not there. Needs no lock, and makes nothing. @param {string} name */
    async read(name) { named(name); return (await look()) ? readFrom(name) : null; },
    /** @param {string} dir @returns {Promise<string[]>} */
    list: async (dir) => ((await look()) ? list(dir) : []), /** In bytes, null when it is not there. @param {string} name */ size,
    /** Reads a file, lets `work` say what shall be in it, and writes that; undefined leaves it as it is, null takes it away. */
    change: (name, work, how) => hold(async (it) => {
      const next = await work(await it.read(name));
      if (next === null) await it.remove(name); else if (next !== undefined) await it.write(name, next);
      return next;
    }, how),
    /** A folder inside for what belongs to a running program. @param {string} name */
    async inside(name) { named(name, LOCK); await ready(); const path = join(root, name); await ours(path); await mkdir(path, { mode: 0o700, recursive: true }); if (!windows) await chmod(path, 0o700); return path; },
  };
}
