import { acting, doing, handsFor, sureOf } from '../acting.mjs';
import { refusal } from '../errors.mjs';
import { makeInvite, removeInvite } from '../manage.mjs';
import { inviteList } from '../reads.mjs';
import { group } from './declare.mjs';
import { DONE, channel, count, flag, id, int, link, obj, orNull, said, server, some, text, when, who } from './shapes.mjs';

const code = text(32, '초대 코드', { pattern: '^[A-Za-z0-9_-]+$', like: '초대 주소의 마지막 글자들', example: 'abcDEF12' });
const INVITE = { code, url: link('초대 주소'), channel: orNull(obj({ id: id('채널 번호'), name: said(100, '이름') }, '들어오면 보이는 채널')), maxUses: count('쓸 수 있는 수. 0이면 끝없이'), maxAge: count('살아 있는 초. 0이면 끝없이'), temporary: flag('역할을 받지 않으면 나갈 때 빠지는지'), expiresAt: orNull(when('끝나는 때. 끝없으면 null')) };
const create = doing(async (p, handed) => {
  const hands = await handsFor(p, handed), there = hands.channel(p.channel);
  if (!there) throw refusal('E_NOT_FOUND', { message: '이 서버에 그런 채널이 없습니다.', next: 'design.show에서 채널 번호를 확인하세요.' });
  return makeInvite(hands, { channel: there, channelId: p.channel, max_age: p.maxAge, max_uses: p.maxUses, temporary: p.temporary, unique: p.unique });
}, (made) => { const i = sureOf(made, 'code'); return { code: i.code, url: `https://discord.gg/${i.code}`, channel: i.channel ? { id: i.channel.id, name: i.channel.name ?? '' } : null, maxUses: i.max_uses ?? 0, maxAge: i.max_age ?? 0, temporary: !!i.temporary, expiresAt: i.expires_at ?? null }; });

export default group('invite', '초대', [
  { name: 'invite.list', about: '초대 목록', run: inviteList, kind: 'read', alone: true, params: { server }, gives: some('invites', obj({ ...INVITE, by: who('만든 사람'), uses: count('쓴 수'), createdAt: orNull(when('만든 때')) }), 1000, '초대'), web: ['GET /api/guilds/:guildId/invites'] },
  {
    name: 'invite.create', about: '초대 만들기', kind: 'write', alone: true, errors: ['E_NOT_FOUND'], web: ['POST /api/channels/:channelId/invites'],
    params: { server, channel, maxAge: int(0, 604_800, '살아 있는 초. 0이면 끝없이', { default: 86_400 }), maxUses: int(0, 100, '쓸 수 있는 수. 0이면 끝없이', { default: 0 }), temporary: flag('역할을 받지 않으면 나갈 때 빠지게', { default: false }), unique: flag('같은 초대가 있어도 새로', { default: true }) },
    gives: INVITE, ...create,
  },
  { name: 'invite.remove', about: '초대 지우기', kind: 'risky', alone: true, params: { server, code }, errors: ['E_NOT_FOUND'], gives: DONE, web: ['DELETE /api/guilds/:guildId/invites/:code', 'DELETE /api/invites/:code'], ...acting(removeInvite) },
]);
