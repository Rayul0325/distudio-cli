/** What a person does with a bot of his own on the command line: puts its token in, says how far it may be used on which server, and sees how it stands. */
import { LEVELS } from '../../core/access.mjs';
import { isId } from '../../core/discord-values.mjs';
import { permissionNames } from '../../core/discord-values.mjs';
import { isRefusal, plainError } from '../../core/errors.mjs';
import { askHidden, askShown } from '../ask-key.mjs';
import { jsonOf } from '../out.mjs';
import { SAY as OURS } from '../say.mjs';
import { readValue } from '../../core/values.mjs';
import { discordOf } from './discord.mjs';
import { isToken } from './own-bot.mjs';
import { NOTICE, SAY } from './say.mjs';

const TOLD = `봇 토큰은 이 컴퓨터의 암호 보관함에 넣고, 디스코드에만 보냅니다.\n${NOTICE}\n`;
/** What the features ask of the bot in Discord. Without one of them some of it is refused. */
const WANTED = ['VIEW_CHANNEL', 'MANAGE_CHANNELS', 'MANAGE_ROLES', 'MANAGE_GUILD', 'KICK_MEMBERS', 'BAN_MEMBERS', 'MODERATE_MEMBERS', 'MANAGE_NICKNAMES', 'MANAGE_WEBHOOKS', 'CREATE_INSTANT_INVITE', 'CREATE_EVENTS', 'MANAGE_EVENTS', 'CREATE_GUILD_EXPRESSIONS', 'MANAGE_GUILD_EXPRESSIONS', 'VIEW_AUDIT_LOG', 'SEND_MESSAGES'];
const SERVER = { kind: 'id' };
const MEMBERS = (1 << 14) | (1 << 15);
const GONE = '연결된 내 봇이 없습니다. 여기 적힌 서버는 내 봇으로 쓰던 곳이라 distudio.xyz로도 보내지 않습니다. 맡기려면 사람이 터미널에서 distudio allow --server 번호 --site 를 실행합니다.';
const UNSEEN = '관리자 권한이 없어서, 이 봇이 볼 수 없는 채널이 있는지는 알 수 없습니다. 그래서 역할을 주고 빼는 일은 서버 주인에게 물을 때가 많습니다.', NO_LIST = '「Server Members Intent」가 꺼져 있어서 멤버 목록과 역할을 가진 사람 수를 알 수 없습니다. 디스코드 개발자 포털의 내 앱 → Bot에서 켭니다.';

/** Servers of one's own bot, by what stands in the work folder alone. */
const offOnes = (servers) => Object.entries(servers).map(([id, s]) => ({ id, level: s.level, place: 'own-bot' }));

/** Where the bot is, and what it lacks there. @param {ReturnType<typeof discordOf>} discord */
async function whereItIs(discord, switched) {
  const [all, app] = await Promise.all([discord.ask({ method: 'GET', path: '/users/@me/guilds?limit=200' }), discord.ask({ method: 'GET', path: '/applications/@me' }).catch((e) => { if (isRefusal(e)) throw e; return null; })]);
  if (!Array.isArray(all)) throw OURS.strange('discord.com', 200);
  const members = app === null ? null : (Number(app.flags ?? 0) & MEMBERS) !== 0;
  const here = new Set(all.map((g) => String(g?.id)));
  return {
    servers: [...all.filter((g) => isId(g?.id)).map((g) => {
      const has = permissionNames(String(g.permissions ?? 0)), boss = g.owner === true || has.includes('ADMINISTRATOR'), lacks = boss ? [] : WANTED.filter((p) => !has.includes(p)), is = Object.hasOwn(switched, g.id) ? switched[g.id] : null;
      return { id: String(g.id), name: String(g.name ?? '').slice(0, 100), level: is?.level ?? 'off', ...(is && { place: 'own-bot' }), lacks, ...(!boss && { note: UNSEEN }) };
    }), ...offOnes(Object.fromEntries(Object.entries(switched).filter(([id]) => !here.has(id))))],
    ...(members === false && { note: NO_LIST }),
  };
}

/** `distudio connect --bot`. @returns {Promise<any>} what is answered */
export async function connectBot({ env, io, vault, ownBot, write, discord: base }) {
  if (env.DISTUDIO_BOT_TOKEN) throw SAY.tokenInEnvironment();
  if (!vault) throw SAY.noVault(); if (!io.stdin.isTTY) throw SAY.onlyAPerson();
  await write(io.stderr, TOLD); const token = await askHidden(io.stdin, io.stderr, '봇 토큰(글자가 보이지 않습니다): '); if (!isToken(token)) throw SAY.typedNoToken();
  const discord = discordOf({ token, ...(base && { base }) }), me = await discord.ask({ method: 'GET', path: '/users/@me' }).catch((e) => { throw isRefusal(e) ? e : OURS.noAnswer('discord.com'); }); if (!isId(me?.id) || me.bot !== true) throw SAY.notABot();
  const bot = { id: String(me.id), name: String(me.username ?? '').slice(0, 100) }, { by } = await ownBot.connect(bot, token), more = await whereItIs(discord, await ownBot.servers(bot.id)).catch((e) => ({ problem: plainError(isRefusal(e) ? e : OURS.noAnswer('discord.com')) }));
  return { bot, connected: true, key: by, ...more, next: '서버마다 distudio allow --server 번호 --level read 처럼 켜야 씁니다. 켜지 않은 서버는 꺼져 있습니다.', notice: NOTICE };
}

/** The part of `distudio status` about the bot, or null when there is none. */
export async function botStatus({ ownBot, discord: base }) {
  const bot = await ownBot.where(); if (!bot) { const servers = offOnes(await ownBot.servers(null)); return servers.length ? { id: null, servers, note: GONE } : null; } const shown = { id: bot.id, ...(bot.name && { name: bot.name }), key: bot.by };
  try { const { token } = await ownBot.open(); return { ...shown, ...await whereItIs(discordOf({ token, ...(base && { base }) }), await ownBot.servers(bot.id)), notice: NOTICE }; } catch (e) {
    const servers = await ownBot.servers(bot.id).then(offOnes, () => []);
    return { ...shown, servers, problem: plainError(isRefusal(e) ? e : OURS.noAnswer('discord.com')), notice: NOTICE };
  }
}

/** `distudio allow --server … --site`: from now on distudio.xyz is asked about this server. That may be more than one's own bot was allowed, so only a person says it, at a terminal. */
async function handOver(server, { io, ownBot, write }) {
  if (!io.stdin.isTTY) throw SAY.handsOver();
  await write(io.stderr, `서버 ${server}를 이제 내 봇이 아니라 distudio.xyz로 씁니다. 무엇을 할 수 있는지는 distudio.xyz에서 정한 단계를 따릅니다.\n`);
  if ((await askShown(io.stdin, io.stderr, '맡기려면 「예」라고 치세요: ')) !== '예') throw SAY.notMeant();
  await ownBot.release(server); return { server, place: 'distudio.xyz' };
}
/** `distudio allow --server … --level …`. More than before only a person can give, at a terminal. */
export async function allow({ given: { server, level, site = false }, io, ownBot, place, write }) {
  const { problem } = OURS, rank = (l) => LEVELS.indexOf(l);
  if (readValue(SERVER, server).problems.length) throw problem('server', '서버 번호를 적으세요. 번호는 distudio status에 나옵니다.'); if (site ? level !== undefined : !LEVELS.includes(level)) throw problem('level', site ? '--site와 함께 쓰지 않습니다.' : `쓸 수 있는 단계: ${LEVELS.join(', ')}`);
  if (site) return handOver(server, { io, ownBot, write });
  const bot = await ownBot.open(), kept = await ownBot.servers(bot.id), had = Object.hasOwn(kept, server) ? kept[server] : null, { view, confirm, whole } = place.context(bot, server);
  if (level === 'off') { await ownBot.allow(bot.id, server, null); await confirm.endAll(server); return { server, level }; }
  const guild = await view.facts(server); if (!guild.known) throw OURS.noAnswer('discord.com'); if (!guild.there) throw SAY.notThere();
  // What was switched on for another owner, or before the bot came back, counts for nothing.
  const was = had && had.owner === guild.owner && guild.botSince <= had.at ? had.level : 'off';
  if (rank(level) > rank(was)) {
    if (!io.stdin.isTTY) throw SAY.person();
    await write(io.stderr, `서버 ${jsonOf(guild.name.slice(0, 100))}에서 이 컴퓨터의 프로그램과 AI가 내 봇으로 할 수 있는 단계: ${level}\n${NOTICE}\n`);
    if ((await askShown(io.stdin, io.stderr, '켜려면 「예」라고 치세요: ')) !== '예') throw SAY.notMeant();
  }
  // By Discord's own clock, which also says when the bot came. It is told in whole seconds, so the bot may have come within this one.
  const { date } = await whole({ method: 'GET', path: '/users/@me' }); if (date === null) throw OURS.noAnswer('discord.com');
  // A yes from before must not count again: none is left when this server becomes risky, or is no longer.
  if (was !== 'risky') await confirm.endAll(server);
  await ownBot.allow(bot.id, server, { level, owner: guild.owner, at: Math.max(date, guild.botSince) });
  if (level !== 'risky') await confirm.endAll(server);
  return { server, level };
}
