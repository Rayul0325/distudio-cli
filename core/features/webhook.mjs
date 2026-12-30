import { doing, handsFor, sureOf } from '../acting.mjs';
import { refusal } from '../errors.mjs';
import { botCannot } from '../manage-words.mjs';
import { makeWebhook, readWebhook, removeWebhook } from '../manage.mjs';
import { webhookList } from '../reads.mjs';
import { group } from './declare.mjs';
import { DONE, channel, id, link, obj, orNull, said, server, some, text } from './shapes.mjs';

/** The address of a webhook lets anybody who has it write into the channel. It is in no answer; people see it in Discord. */
const webhook = id('웹후크 번호'), WEBHOOK = { webhook, name: orNull(said(100, '이름')), channel: orNull({ ...channel, about: '글을 쓰는 채널' }) };
const create = doing(async (p, handed) => {
  const hands = await handsFor(p, handed), there = hands.channel(p.channel);
  if (!there) throw refusal('E_NOT_FOUND', { message: '이 서버에 그런 채널이 없습니다.', next: 'design.show에서 채널 번호를 확인하세요.' });
  return makeWebhook(hands, { channel: there, channelId: p.channel, name: p.name });
  // Discord sends the secret with it. Three things are taken out of that by name, and the rest is dropped here.
}, (made) => { const { id: number, name, channel_id: at } = sureOf(made); return { webhook: number, name: name ?? null, channel: at ?? null, note: '글을 올리는 비밀 주소는 여기에 나오지 않습니다. 사람이 디스코드의 서버 설정 → 연동 → 웹후크에서 보고 복사합니다.' }; });
const remove = doing(async (p, handed) => {
  const hands = await handsFor(p, handed), found = await readWebhook(hands, p);
  if (found?.guild_id !== p.server) throw refusal('E_NOT_FOUND', { message: '이 서버에 그런 웹후크가 없습니다.', next: 'webhook.list에서 번호를 확인하세요.' });
  // Who may touch it hangs on the rows of its channel, and those of one that the bot cannot see are not known.
  if (!hands.channel(found.channel_id)) throw botCannot('cannotSee');
  return removeWebhook(hands, { webhook: p.webhook, found });
});

export default group('webhook', '웹후크', [
  { name: 'webhook.list', about: '웹후크 목록. 비밀 주소는 빼고 준다', run: webhookList, kind: 'read', alone: true, params: { server }, gives: some('webhooks', obj({ ...WEBHOOK, avatar: orNull(link('그림')) }), 1000, '웹후크'), web: ['GET /api/guilds/:guildId/webhooks'] },
  { name: 'webhook.create', about: '웹후크 만들기. 비밀 주소는 디스코드에서 사람이 본다', kind: 'risky', alone: true, params: { server, channel, name: text(80, '이름', { example: '소식' }) }, errors: ['E_NOT_FOUND'], gives: { ...WEBHOOK, note: text(400, '알아둘 것') }, web: ['POST /api/channels/:channelId/webhooks'], ...create },
  { name: 'webhook.remove', about: '웹후크 지우기', kind: 'risky', alone: true, params: { server, webhook }, errors: ['E_NOT_FOUND'], gives: DONE, web: ['DELETE /api/webhooks/:webhookId'], ...remove },
]);
