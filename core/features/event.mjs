import { acting, doing, handsFor, sureOf } from '../acting.mjs';
import { refusal } from '../errors.mjs';
import { changeEvent, makeEvent, removeEvent } from '../manage.mjs';
import { eventList } from '../reads.mjs';
import { group } from './declare.mjs';
import { DONE, channel, count, either, id, obj, one, opt, orNull, said, server, some, text, when } from './shapes.mjs';

const event = id('이벤트 번호');
const PLACE = { voice: { channel: { ...channel, about: '음성 채널' } }, stage: { channel: { ...channel, about: '스테이지 채널' } }, elsewhere: { location: said(100, '곳이나 주소', { min: 1 }) } };
const TYPE = { stage: 1, voice: 2, elsewhere: 3 }, FITS = { voice: 2, stage: 13 };
const bad = (path, message) => refusal('E_BAD_PARAMS', { details: { problems: [{ path, message }] } });
/** Where it is, in Discord's words. One that moves out of the server has no channel any more. */
const placeOf = (place) => (place.kind === 'elsewhere' ? { entity_type: TYPE.elsewhere, channel_id: null, entity_metadata: { location: place.location } } : { entity_type: TYPE[place.kind], channel_id: place.channel });
const set = doing(async (p, handed) => {
  const hands = await handsFor(p, handed), { place } = p, now = p.event === undefined ? null : await handed.ports.things.read(p.server, 'event', p.event);
  if (p.event !== undefined && !now) throw refusal('E_NOT_FOUND', { message: '그런 이벤트가 없습니다.', next: 'event.list에서 번호를 확인하세요.' });
  if (!now) for (const k of ['name', 'startsAt', 'place']) if (p[k] === undefined) throw bad(k, '새 이벤트에는 꼭 있어야 합니다.');
  if (now && !['name', 'description', 'startsAt', 'endsAt', 'place'].some((k) => p[k] !== undefined)) throw bad('(전체)', '바꿀 것을 하나는 적어야 합니다.');
  const starts = p.startsAt ?? now?.startsAt, ends = p.endsAt === undefined ? now?.endsAt ?? null : p.endsAt, outside = place ? place.kind === 'elsewhere' : now?.channel === null;
  if (p.startsAt !== undefined && !(Date.parse(p.startsAt) > hands.now())) throw bad('startsAt', '시작은 지금보다 뒤여야 합니다.');
  if (ends !== null && !(Date.parse(ends) > Date.parse(starts))) throw bad('endsAt', '끝은 시작보다 뒤여야 합니다.');
  if (outside && ends === null) throw bad('endsAt', '서버 밖에서 열리는 이벤트에는 끝이 꼭 있어야 합니다.');
  if (place && place.kind !== 'elsewhere') {
    const there = hands.channel(place.channel);
    if (!there) throw refusal('E_NOT_FOUND', { message: '이 서버에 그런 채널이 없습니다.', next: 'design.show에서 채널 번호를 확인하세요.' });
    if (there.type !== FITS[place.kind]) throw bad('place.channel', place.kind === 'voice' ? '음성 채널이 아닙니다.' : '스테이지 채널이 아닙니다.');
    // To a channel it moves to he has to be able to go as well: the web asks this for a new one.
    if (now) await hands.may.permission('CREATE_EVENTS', { channel: there });
  }
  const values = { ...(p.name !== undefined && { name: p.name }), ...(p.description !== undefined && { description: p.description }), ...(p.startsAt !== undefined && { scheduled_start_time: p.startsAt }), ...(p.endsAt !== undefined && { scheduled_end_time: p.endsAt }), ...(place && placeOf(place)) };
  return now ? changeEvent(hands, { event: p.event, values }) : makeEvent(hands, values);
}, (made) => ({ event: sureOf(made).id, startsAt: sureOf(made, 'scheduled_start_time').scheduled_start_time }));

export default group('event', '이벤트', [
  {
    name: 'event.list', about: '이벤트 목록', kind: 'read', alone: true, params: { server }, web: ['GET /api/guilds/:guildId/scheduled-events'], run: eventList,
    gives: some('events', obj({ event, name: said(100, '이름'), description: orNull(said(1000, '설명')), startsAt: when('시작'), endsAt: orNull(when('끝')), status: one(['scheduled', 'active', 'completed', 'canceled'], '상태'), place: orNull(either('kind', PLACE, '열리는 곳. 모르면 null')), creator: orNull(id('만든 사람')), people: count('관심 있다고 한 사람 수') }), 200, '이벤트'),
  },
  {
    name: 'event.set', about: '이벤트 만들고 고치기', example: { name: '게임하는 밤', startsAt: '2027-01-01T20:00:00+09:00', endsAt: '2027-01-01T22:00:00+09:00', place: { kind: 'elsewhere', location: '학교 앞' } }, kind: 'write', alone: true, errors: ['E_NOT_FOUND'], web: ['POST /api/guilds/:guildId/scheduled-events', 'PATCH /api/guilds/:guildId/scheduled-events/:eventId'],
    params: {
      server, event: opt({ ...event, about: '고칠 이벤트. 빼면 새로 만든다. 새 이벤트에는 name, startsAt, place가 꼭 있어야 한다' }), name: opt(text(100, '이름')), description: opt(orNull(text(1000, '설명. null이면 없앤다'))),
      startsAt: opt(when('시작. 시간대까지')), endsAt: opt(orNull(when('끝. 서버 밖에서 열리면 꼭 준다'))), place: opt(either('kind', PLACE, '열리는 곳')),
    },
    gives: { event, startsAt: when('시작') }, ...set,
  },
  { name: 'event.remove', about: '이벤트 지우기', kind: 'risky', alone: true, params: { server, event }, errors: ['E_NOT_FOUND'], gives: DONE, web: ['DELETE /api/guilds/:guildId/scheduled-events/:eventId'], ...acting(removeEvent) },
]);
