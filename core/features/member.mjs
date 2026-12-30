import { acting, doing, handsFor, mustBeJudged, notThere, nowFor } from '../acting.mjs';
import { allThatComes, comesByRole } from '../bot-places.mjs';
import * as acts from '../manage.mjs';
import { isRisky, reachOf } from '../reach.mjs';
import { refusal } from '../errors.mjs';
import { memberGet, memberList } from '../reads.mjs';
import { group, shut } from './declare.mjs';
import { DONE, all, count, flag, id, int, limit, link, list, member, obj, offset, one, opt, orNull, reason, role, said, search, server, some, text, when } from './shapes.mjs';

const person = { id: id('사용자 번호'), username: said(100, '사용자 이름'), name: said(100, '서버에서 보이는 이름'), bot: flag('봇인지') };
const at = { server, member }, gone = ['E_NOT_FOUND'];
/** Which roles open what is looked at again: between the rule, the yes and now a role may have got another permission. */
const changeRole = doing(async (p, handed, { running }) => {
  if (p.role === p.server) throw refusal('E_BAD_PARAMS', { details: { problems: [{ path: 'role', message: '모든 사람이 가진 역할은 주거나 뺄 수 없습니다.' }] } });
  const hands = await handsFor(p, handed), go = await (p.do === 'give' ? acts.giveRole : acts.takeRole)(hands, p);
  const now = await nowFor('member.role', p, handed), comes = allThatComes(comesByRole(p, now));
  if (comes.length) await hands.may.brings(comes);
  if (running) await mustBeJudged('member.role', p, handed, now, comes.length > 0 || isRisky(reachOf(p, now)));
  return go;
});

/**
 * Who is banned no AI is told. It hears the same of somebody who was not banned: he is free to come, which is what was asked for.
 * The question to the owner holds to it as well (`owner` in core/confirm.mjs); he himself reads what is so.
 */
const unban = doing(async (p, handed) => {
  const go = await acts.unban(await handsFor(p, handed), p);
  return async () => { try { await go(); } catch (e) { if (!notThere(e)) throw e; } };
});
/** Somebody who is not in the server can be banned too, but not a number that is nobody's: Discord is asked before the owner is. */
const ban = doing(async (p, handed) => {
  const hands = await handsFor(p, handed), go = await acts.ban(hands, p);
  if (!(await handed.ports.things.read(p.server, 'member', p.member))) await hands.ask({ method: 'GET', path: `/users/${p.member}` });
  return go;
});

export default group('member', '멤버', [
  {
    name: 'member.list', about: '멤버 목록. 봇은 빼고', kind: 'read', alone: true, errors: gone, run: memberList, web: ['GET /api/guilds/:guildId/members-details', 'GET /api/guilds/:guildId/members'],
    params: { server, search, role: opt({ ...role, about: '이 역할을 가진 멤버만' }), sort: one(['joined', 'messages', 'voice', 'level', 'coins'], '차례. joined 말고는 distudio.xyz에 연결했을 때만', { default: 'joined' }), order: one(['desc', 'asc'], 'desc 큰 것부터, asc 작은 것부터', { default: 'desc' }), limit: limit(200, 50), offset },
    gives: {
      total: count('찾은 멤버 모두의 수'),
      ...some('members', obj({
        id: person.id, username: person.username, name: person.name, avatar: orNull(link('얼굴 그림')), roles: list(role, 250, '가진 역할'), joinedAt: orNull(when('들어온 때. 차례는 한국 날짜로 세우고, 같은 날이면 이름 순이다')),
        stats: opt(obj({ messages: count('쓴 글'), voiceMinutes: count('음성에 있던 분'), level: count('레벨'), xp: count('경험치'), coins: int(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, '코인'), streak: count('이어서 출석한 날') }, '활동 숫자. 혼자 쓸 때는 없다')),
      }), 200, '멤버'),
    },
  },
  { name: 'member.get', about: '멤버 한 명', kind: 'read', alone: true, params: at, errors: gone, web: ['GET /api/guilds/:guildId/members/:userId'], run: memberGet, gives: { ...person, nick: orNull(said(100, '별명')), roles: all(role, 250, '가진 역할'), timeoutUntil: orNull(when('막힌 것이 풀리는 때. 막히지 않았으면 null')) } },
  shut('member.activity', '한 사람의 자세한 활동 보기', ['GET /api/guilds/:guildId/members/:userId/activity']),
  {
    name: 'member.role', about: '역할 주고 빼기', kind: 'write', riskyWhen: 'roleIsRisky', alone: true, params: { ...at, role, do: one(['give', 'take'], '줄지 뺄지') }, errors: gone, gives: DONE, ...changeRole,
    web: ['PUT /api/guilds/:guildId/members/:userId/roles/:roleId', 'DELETE /api/guilds/:guildId/members/:userId/roles/:roleId'],
  },
  { name: 'member.nick', about: '별명 바꾸기', example: { member: '123456789012345678', nick: '새 별명' }, kind: 'write', alone: true, params: { ...at, nick: orNull(text(32, '새 별명. null이면 별명을 없앤다')) }, errors: gone, gives: DONE, web: ['PATCH /api/guilds/:guildId/members/:userId/nick'], ...acting(acts.nick) },
  { name: 'member.timeout', about: '멤버를 잠시 막기', example: { member: '123456789012345678', seconds: 600 }, kind: 'risky', alone: true, params: { ...at, seconds: int(1, 2_419_200, '막을 시간, 초. 28일까지') }, errors: gone, gives: { until: when('풀리는 때') }, web: ['PUT /api/guilds/:guildId/members/:userId/timeout'], ...acting(acts.timeout, undefined, (until) => ({ until })) },
  { name: 'member.untimeout', about: '막은 것 풀기', kind: 'write', alone: true, params: at, errors: gone, gives: DONE, web: ['DELETE /api/guilds/:guildId/members/:userId/timeout'], ...acting(acts.untimeout) },
  { name: 'member.kick', about: '멤버 추방하기', example: { member: '123456789012345678', reason: '광고를 되풀이함' }, kind: 'risky', alone: true, params: { ...at, reason }, errors: gone, gives: DONE, web: ['DELETE /api/guilds/:guildId/members/:userId'], ...acting(acts.kick) },
  { name: 'member.ban', about: '멤버 차단하기', kind: 'risky', alone: true, params: { ...at, reason, deleteSeconds: int(0, 604_800, '이 시간 안에 쓴 글도 지운다, 초. 7일까지', { default: 0 }) }, errors: gone, gives: DONE, web: ['PUT /api/guilds/:guildId/bans/:userId'], ...ban },
  { name: 'member.unban', about: '차단 풀기', kind: 'risky', alone: true, params: at, errors: gone, gives: { done: flag('했으면 true. 처음부터 차단되어 있지 않던 사람이어도 true다') }, web: ['DELETE /api/guilds/:guildId/bans/:userId'], ...unban },
  shut('member.bans', '차단 목록과 까닭 보기', ['GET /api/guilds/:guildId/bans']),
  shut('member.note', '관리 메모 읽기', ['GET /api/guilds/:guildId/member-notes/:userId']),
  // It replaces a note whole: whoever may not read it would wipe what stands there without knowing.
  shut('member.note_set', '관리 메모 쓰기', ['PUT /api/guilds/:guildId/member-notes/:userId']),
]);
