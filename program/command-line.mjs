/**
 * The command line. An answer goes to standard output and an error to standard error, both as JSON; how it ends says
 * which it was: 0 done, 1 failed, 2 called wrongly, 3 needs a yes, 4 not connected, 5 blocked (core/errors.mjs).
 */
import { exitOf, isRefusal, plainError } from '../core/errors.mjs';
import { withoutOpeners } from '../core/hide.mjs';
import { allow, botStatus, connectBot } from './alone/commands.mjs';
import { holdsToken, ownBotOf } from './alone/own-bot.mjs';
import { ownBotPlace } from './alone/place.mjs';
import { SAY as ALONE } from './alone/say.mjs';
import { readArguments } from './arguments.mjs';
import { askHidden } from './ask-key.mjs';
import { connectionOf } from './connection.mjs';
import { folderOf } from './folder.mjs';
import { OWN, help } from './help.mjs';
import { CLIENT, learnLevel } from './level.mjs';
import { serve } from './local-api.mjs';
import { serveMcp } from './mcp.mjs';
import { jsonOf } from './out.mjs';
import { placesOf } from './places.mjs';
import { SITE, isKey, remotePlace, siteOf } from './remote.mjs';
import { SAY } from './say.mjs';
import { vaultOf } from './vault.mjs';
import { VERSION } from './version.mjs';
import { wayTo } from './way.mjs';

const KEY = /dsk_[A-Za-z0-9_-]{6}/;
const TOLD = `연결 키는 이 컴퓨터의 암호 보관함에 넣고, 아래 주소에만 보냅니다.
이 컴퓨터에서 명령을 실행할 수 있는 프로그램은, AI도, 보관함에서 이 키를 꺼내 쓸 수 있습니다.
`;

/** `--name value` of what the program does itself. @returns {Record<string, string | true>} */
function options(args, allowed) {
  const out = {};
  for (let i = 0; i < args.length; i += 1) {
    const [, name, exact] = /^--([a-z]+)(?:=(.*))?$/s.exec(args[i]) ?? [];
    if (!name || !Object.hasOwn(allowed, name) || Object.hasOwn(out, name)) throw SAY.problem('(전체)', `${i + 1}번째로 적은 것을 모릅니다. 쓸 수 있는 것: ${Object.keys(allowed).map((n) => `--${n}`).join(', ') || '없음'}`);
    if (allowed[name] === 'flag') { if (exact !== undefined) throw SAY.problem(`--${name}`, '값을 받지 않습니다.'); out[name] = true; } else { out[name] = exact ?? args[i += 1]; if (out[name] === undefined) throw SAY.problem(`--${name}`, '값이 없습니다.'); }
  }
  return out;
}
/** What another program puts in: one line. */
async function piped(stdin) { let text = ''; for await (const part of stdin.setEncoding('utf8')) if ((text += part).length > 1000) break; return text.trim(); }

/**
 * @param {{ args: string[], env: Record<string, string | undefined>, platform?: NodeJS.Platform, io: { stdin: any, stdout: any, stderr: any }, limits?: any, vault?: ReturnType<typeof vaultOf>, alone?: { discord?: string, [more: string]: any }, until?: (stop: () => void) => void }} from
 *   `vault`: another one than that of this computer, and `alone`: another Discord for one's own bot, both only for tests (tests/lib/alone-child.mjs); nothing that a person can set reaches them; `until`: calls `stop` when the program shall end (signals)
 * @returns {Promise<number>}  how to end
 */
export async function main({ args, env, platform = process.platform, io, limits, vault: given, alone, until = () => {} }) {
  /** Whoever read may have gone; what was done is done. */
  const write = (stream, text) => new Promise((done) => { stream.write(text, () => done(undefined)); });
  const answer = (result) => write(io.stdout, `${jsonOf(result, io.stdout.isTTY ? 2 : undefined)}\n`);
  try {
    if (args.some((a) => KEY.test(a))) throw SAY.keyInArguments(); if (args.some(holdsToken)) throw ALONE.tokenInArguments();
    const [first, second, ...rest] = args, windows = platform === 'win32';
    if (first === '--version') { await answer({ version: VERSION }); return 0; }
    const asked = first === undefined || first === 'help' || /^--help$/.test(args.slice(0, 3).find((a) => a.startsWith('-')) ?? '') || (second === undefined && !Object.hasOwn(OWN, first));
    if (asked) {
      const about = args.filter((a) => a !== 'help' && !a.startsWith('-')), text = help(about[0], about[1], windows);
      if (text) { await write(io.stdout, text); return 0; }
    }
    const folder = folderOf({ env, platform }), vault = given !== undefined ? given : vaultOf({ env, platform, folder }), connection = connectionOf({ env, folder, vault });
    const ownBot = ownBotOf({ env, folder, vault }), own = ownBotPlace({ folder, ownBot, ...alone }), place = placesOf({ site: remotePlace({ connection: connection.open, limits }), own, connection, ownBot }), ask = wayTo(place), { discord } = alone ?? {};

    if (first === 'connect') {
      const { site: named, stdin, bot } = options(args.slice(1), { site: 'text', stdin: 'flag', bot: 'flag' });
      if (bot) { if (named !== undefined || stdin) throw SAY.problem(stdin ? '--stdin' : '--site', '--bot과 함께 쓰지 않습니다. 봇 토큰은 사람이 직접 넣습니다.'); await answer(await connectBot({ env, io, vault, ownBot, write, discord })); return 0; }
      if (env.DISTUDIO_KEY) throw SAY.keyInEnvironment();
      const site = siteOf(named ?? env.DISTUDIO_SITE ?? SITE); if (!site) throw SAY.badSite();
      if (!vault) throw SAY.noVault();
      const terminal = !!io.stdin.isTTY; if (stdin && terminal) throw SAY.notFromTerminal(); if (!stdin && !terminal) throw SAY.onlyAPerson();
      if (terminal) await write(io.stderr, `${TOLD}주소: ${site}\n`);
      const key = terminal ? await askHidden(io.stdin, io.stderr, '연결 키(글자가 보이지 않습니다): ') : await piped(io.stdin);
      if (!isKey(key)) throw SAY.typedNoKey();
      // One that opens nothing is not kept. While the door is shut the server does not say whether it knows the key.
      const tried = await wayTo(remotePlace({ connection: async () => ({ site, key }), limits }))({ feature: 'server.list', meta: { client: CLIENT } }, { via: 'cli' });
      if (!tried.ok && tried.error.code === 'E_NOT_CONNECTED') { await write(io.stderr, `${jsonOf(tried.error)}\n`); return exitOf(tried.error.code); }
      const { by } = await connection.connect(site, key);
      await answer({ site, connected: true, key: by, ...(!tried.ok && { problem: tried.error }) }); return 0;
    }
    if (first === 'disconnect' && options(args.slice(1), { bot: 'flag' }).bot) { await answer({ disconnected: await ownBot.disconnect(), ...(env.DISTUDIO_BOT_TOKEN && { token: 'environment' }) }); return 0; }
    if (first === 'allow') { const said = await allow({ given: options(args.slice(1), { server: 'text', level: 'text', site: 'flag' }), io, ownBot, place: own, write }); await answer(said); await own.settled(); return 0; }
    if (first === 'disconnect') { await answer({ disconnected: await connection.disconnect(), ...(env.DISTUDIO_KEY && { key: 'environment' }) }); return 0; }
    if (first === 'status') {
      options(args.slice(1), {}); const { site, by } = await connection.where();
      const bot = await botStatus({ ownBot, discord }), more = bot && { bot };
      if (!by) { await answer({ site, connected: false, key: null, ...more }); return 0; }
      const { level, error } = await learnLevel((feature, params) => wayTo(remotePlace({ connection: connection.open, limits }))({ feature, params, meta: { client: CLIENT } }, { via: 'cli' }));
      await answer({ site, connected: error?.code !== 'E_NOT_CONNECTED', key: by, level, ...(error && { problem: error }), ...more }); return 0;
    }
    if (first === 'serve') {
      options(args.slice(1), {}); const api = await serve({ folder, ask, platform });
      await answer({ listening: api.address });
      await new Promise((stop) => { until(() => stop(undefined)); }); await api.close(); own.stop(); await own.settled(); return 0;
    }
    if (first === 'mcp') { options(args.slice(1), {}); until(own.stop); await serveMcp({ ask, alone: place.alone, input: io.stdin, output: io.stdout, until }); await own.settled(); return 0; }

    const got = asked ? { feature: `${args[0]}.${second ?? ''}` } : await readArguments([first, second, ...rest], io), said = await ask(got, { via: 'cli' });
    if (said.ok) await answer(said.result); else await write(io.stderr, `${jsonOf(said.error)}\n`);
    // An apply with one's own bot runs in this very program, which ends when that does; told to stop, it stops between two steps.
    if (own.busy()) { until(own.stop); await own.settled(); }
    return said.ok ? 0 : exitOf(said.error.code);
  } catch (e) {
    // What nobody foresaw is said without a word of it: it could name anything.
    const error = withoutOpeners(plainError(e)); await write(io.stderr, `${jsonOf(isRefusal(e) ? error : { ...error, details: { why: 'inside' } })}\n`); return exitOf(error.code);
  }
}
