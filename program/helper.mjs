/**
 * Other programs that this one starts: those of the system, and on Windows a small one of our own for what Node cannot
 * do there. Each is started by its whole path, never by its name: whoever puts something with that name into the current
 * folder would be asked for the key.
 */
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SAY } from './say.mjs';

/** Longer than that somebody is being asked for a password, and there is nobody to answer. */
const PATIENCE = 30_000;
const MOST = 64 * 1024;

/** @returns {Promise<{ code: number | null, out: string, err: string }>}  `code` null: it did not end by itself, or never began */
export function ask(program, args, { input = '', env = {}, cwd = dirname(program) } = {}) {
  return new Promise((done) => {
    if (!isAbsolute(program)) throw new TypeError('a program is started by its whole path');
    const child = spawn(program, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env, cwd }), parts = { out: [], err: [] }; let size = 0;
    const clock = setTimeout(() => child.kill('SIGKILL'), PATIENCE), text = (k) => Buffer.concat(parts[k]).toString('utf8');
    for (const [k, stream] of [['out', child.stdout], ['err', child.stderr]]) stream.on('data', (c) => { if ((size += c.length) <= MOST) parts[k].push(c); else child.kill('SIGKILL'); });
    const end = (code) => { clearTimeout(clock); done({ code, out: text('out'), err: text('err') }); };
    child.on('error', () => end(null)); child.on('close', end);
    child.stdin.on('error', () => {}); child.stdin.end(input);
  });
}

const SOURCE = fileURLToPath(new URL('./windows-vault.cs', import.meta.url));
/** How our helper ends, beside 0 for done: there is no such thing in the vault; others can open this folder. */
export const MISSING = 3, OTHERS = 4;

/**
 * The helper of Windows (windows-vault.cs). It is made once for each content of its source, in the folder that Windows
 * keeps for the programs of this person and that nobody else can write to; never in the work folder, which may be anywhere.
 * @param {Record<string, string | undefined>} env @returns {(args: string[], input?: string) => ReturnType<typeof ask>}
 */
export function helperOf(env) {
  const system = env.SystemRoot || 'C:\\Windows', local = env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), dir = join(local, 'distudio', 'bin');
  const around = { SystemRoot: system, windir: system, TEMP: env.TEMP, TMP: env.TMP, USERPROFILE: env.USERPROFILE, APPDATA: env.APPDATA, LOCALAPPDATA: env.LOCALAPPDATA };
  let made;
  const helper = () => (made ??= (async () => {
    const source = await readFile(SOURCE), file = join(dir, `vault-${createHash('sha256').update(source).digest('hex').slice(0, 16)}.exe`);
    if (existsSync(file)) return file;
    const compiler = ['Framework64', 'FrameworkArm64', 'Framework'].map((f) => join(system, 'Microsoft.NET', f, 'v4.0.30319', 'csc.exe')).find((f) => existsSync(f)), name = `making-${randomBytes(6).toString('hex')}`;
    if (!compiler) throw SAY.noVault();
    try {
      await mkdir(dir, { recursive: true }); await copyFile(SOURCE, join(dir, `${name}.cs`));
      const { code } = await ask(compiler, ['/nologo', '/target:exe', '/optimize', `/out:${name}.exe`, `${name}.cs`], { cwd: dir, env: around });
      if (code !== 0) throw SAY.noVault();
      // Another one of us may have been quicker, and its helper may be running.
      await rename(join(dir, `${name}.exe`), file).catch((e) => { if (!existsSync(file)) throw e; });
    } catch (e) { if (e?.name === 'Refusal') throw e; throw SAY.noVault(); } finally { for (const f of ['cs', 'exe']) await rm(join(dir, `${name}.${f}`), { force: true }).catch(() => {}); }
    return file;
  })().catch((e) => { made = undefined; throw e; }));
  return async (args, input) => ask(await helper(), args, { input, env: around });
}
