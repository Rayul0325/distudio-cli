/**
 * Which bot is one's own, and what a person has switched on for it. The token is in the vault of this computer or, where
 * there is none, in DISTUDIO_BOT_TOKEN; in the work folder stands only whose it is. Every server is off until somebody
 * has said how far it may be used, and off again with another owner, or when the bot was thrown out and came back.
 *
 * One that was switched on once stays a server of one's own bot, also when it is off, when the token is gone, or when
 * another bot is connected: what is refused here must not go to distudio.xyz instead. A person hands it over (`release`).
 */
import { createHash, randomUUID } from 'node:crypto';
import { isId } from '../../core/discord-values.mjs';
import { id, int, map, obj, one } from '../../core/features/shapes.mjs';
import { readValue } from '../../core/values.mjs';
import { SAY as OURS } from '../say.mjs';
import { SAY } from './say.mjs';

const FILE = 'settings.json', SERVERS = 'servers.json', ACCOUNT = 'discord-bot';
/** On so many servers at the same time, and so many that are known. */
const MOST = 100, KNOWN = 1000;
const SETTING = obj({ level: one(['off', 'read', 'draft', 'apply', 'risky']), owner: id(), at: int(0, Number.MAX_SAFE_INTEGER) }), KEPT = obj({ bot: id(), servers: map(id(), SETTING, KNOWN) }), off = (servers) => Object.fromEntries(Object.entries(servers).map(([server, s]) => [server, { ...s, level: 'off' }]));

/** The number of the bot, which is the first part of its token. */
const numberIn = (token) => { const n = Buffer.from(token.split('.')[0], 'base64url').toString('latin1'); return isId(n) ? n : null; };
export const isToken = (v) => typeof v === 'string' && /^[\w-]{18,40}\.[\w-]{5,12}\.[\w-]{25,100}$/.test(v) && numberIn(v) !== null;
/** Does a token of a bot stand in this text, whatever is around it? */
export const holdsToken = (text) => /(?:M[TjzgD]|N[DTjz]|O[DT])[\w-]{16,38}\.[\w-]{5,12}\.[\w-]{25,}/.test(text);

/** @typedef {{ level: string, owner: string, at: number }} Setting  `owner`: who owned the server when it was switched on */
/** @param {{ env: Record<string, string | undefined>, folder: any, vault: any }} from */
export function ownBotOf({ env, folder, vault }) {
  const account = folder.usual ? ACCOUNT : `${ACCOUNT}#${createHash('sha256').update(folder.root).digest('hex').slice(0, 16)}`;
  let kept = null;
  const fromEnvironment = () => { const token = env.DISTUDIO_BOT_TOKEN; if (!token) return null; if (!isToken(token)) throw SAY.notAToken('환경 변수 DISTUDIO_BOT_TOKEN에 든 것이'); return token; };

  /** Whose token there is, without the token. @returns {Promise<null | { id: string, name: string | null, by: string, made: string }>} */
  async function where() {
    const token = fromEnvironment(); if (token) return { id: /** @type {string} */ (numberIn(token)), name: null, by: 'environment', made: 'environment' };
    const { bot } = await folder.read(FILE) ?? {};
    return isId(bot?.id) && typeof bot.made === 'string' ? { id: String(bot.id), name: typeof bot.name === 'string' ? bot.name : null, by: String(bot.by), made: bot.made } : null;
  }
  const fitting = (now, bot) => { if (!now) return {}; const { value, problems } = readValue(KEPT, now); if (problems.length) throw OURS.folder('changed', folder.at(SERVERS), '작업 폴더의 파일이 모양에 맞지 않습니다. 쓰지 않고 그대로 두었습니다.', '적힌 파일을 다른 곳으로 옮긴 뒤 서버를 다시 켜세요.'); return value.bot === bot ? value.servers : off(value.servers); };
  return {
    where,
    /** With the token. Asked for each call anew, so that `distudio disconnect --bot` ends it in every program that runs. */
    async open() {
      const token = fromEnvironment(), bot = await where(); if (!bot) throw SAY.noBot();
      if (token) return { ...bot, token };
      if (kept?.made !== bot.made) {
        if (!vault) throw SAY.noVault();
        const it = await vault.get(account); if (it === null) throw SAY.noBot();
        if (!isToken(it) || numberIn(it) !== bot.id) throw SAY.notAToken('보관함에 든 것이');
        kept = { made: bot.made, token: it };
      }
      return { ...bot, token: kept.token };
    },
    /** Puts the token into the vault, then writes down whose it is. When that cannot be done the vault is as it was. @param {{ id: string, name: string }} bot @param {string} token */
    async connect({ id: number, name }, token) {
      if (!vault) throw SAY.noVault();
      let had, put = false;
      try {
        await folder.change(FILE, async (now) => {
          had = await vault.get(account); put = true;
          await vault.put(account, token);
          return { ...now, bot: { id: number, name, by: vault.kind, made: randomUUID() } };
        }, { patience: 20_000 });
      } catch (error) {
        // Unless somebody else has put his there by now.
        if (put) try { if (await vault.get(account) === token) await (isToken(had) ? vault.put(account, had) : vault.drop(account)); } catch { throw SAY.tokenStays(); }
        throw error;
      }
      return { by: vault.kind };
    },
    /** Also a token that nothing speaks of any more goes: the files that named it may be damaged or gone. Its servers are off, and stay its own. @returns {Promise<boolean>}  was there anything? */
    async disconnect() {
      let gone = false, dropped = false, unread = null; const drop = async () => { dropped = true; if (vault && await vault.drop(account)) gone = true; }, unfit = (error) => ['damaged', 'changed', 'newer', 'not_read'].includes(error?.details?.why);
      kept = null;
      try {
        let there = null; try { there = (await folder.read(FILE))?.bot ?? null; } catch (error) { unread = error; }
        if (there || await folder.size(SERVERS) !== null) await folder.hold(async (it) => {
          await drop(); // first: a token that nobody knows of any more would stay for good
          if (there) { const { bot: _, ...rest } = await it.read(FILE) ?? {}; await it.write(FILE, rest); gone = true; }
          const now = await it.read(SERVERS), servers = fitting(now, now?.bot);
          if (Object.values(servers).some((s) => s.level !== 'off')) { await it.write(SERVERS, { ...now, servers: off(servers) }); gone = true; }
        }, { patience: 20_000 });
      } catch (error) { if (!unfit(error)) throw error; unread = error; }
      if (unread && !unfit(unread)) throw unread;
      if (!dropped) await drop();
      if (unread && !gone) throw unread;
      return gone;
    },
    /** What is, or was once, switched on for one's own bot, by server; what another bot had is off. @param {string | null} bot @returns {Promise<Record<string, Setting>>} */
    servers: async (bot) => fitting(await folder.read(SERVERS), bot),
    /** @param {string} bot @param {string} server @param {Setting | null} setting  null: off */
    async allow(bot, server, setting) {
      await folder.change(SERVERS, (now) => {
        const had = fitting(now, bot); if (!setting && !Object.hasOwn(had, server)) return undefined;
        const servers = { ...had, [server]: setting ?? { ...had[server], level: 'off' } }, all = Object.values(servers);
        if (setting && (all.length > KNOWN || all.filter((s) => s.level !== 'off').length > MOST)) throw OURS.problem('server', `내 봇으로는 서버를 ${MOST}개까지 켤 수 있습니다.`); return { bot, servers };
      });
    },
    /** From now on it is asked of distudio.xyz. Only for a person. @param {string} server @returns {Promise<boolean>} */
    async release(server) {
      let had = false; await folder.change(SERVERS, (now) => { if (now) fitting(now, now.bot); if (!now || !Object.hasOwn(now.servers, server)) return undefined; had = true; const { [server]: _, ...servers } = now.servers; return { ...now, servers }; }); return had;
    },
  };
}
