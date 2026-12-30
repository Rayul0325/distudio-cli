import { statsGet } from '../reads-kept.mjs';
import { group } from './declare.mjs';
import { all, channel, count, day, either, flag, id, int, link, list, map, number, obj, one, opt, orNull, role, said, server, text, when } from './shapes.mjs';

const days = (max, about) => all(obj({ date: day('날'), count: count('수') }), max, about), DAYS = 366;
const minutes = (about) => all(obj({ date: day('날'), minutes: count('분') }), DAYS, about);
const hours = all(obj({ hour: int(0, 23, '시'), count: count('수') }), 24, '시간마다 쓴 글');
const somebody = { id: id('사용자 번호'), name: said(100, '이름') }, coins = (about) => int(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, about);
const ranks = (about, more = {}) => list(obj({ ...somebody, value: count('값'), ...more }), 10, about);
const come = { joins: count('들어온 수'), leaves: count('나간 수') };
/** One for each address of the web. The lists end where Discord's or the page's own limits end. */
const STATS = {
  server: { name: said(100, '이름'), icon: orNull(link('그림')), members: count('사람 수'), online: count('접속한 사람 수'), boostLevel: int(0, 3, '부스트 단계'), boosts: count('부스트 수') },
  activity: {
    start: day('첫날'), end: day('마지막 날'), firstDay: orNull(day('세기 시작한 날. 아직 없으면 null')),
    messages: obj({ total: count('모두'), byDay: days(DAYS, '날마다'), byChannel: list(obj({ channel, count: count('쓴 글') }), 1000, '채널마다. 많은 것부터'), byHour: hours }, '글'),
    voice: obj({ totalMinutes: count('모두, 분'), byDay: minutes('날마다'), byChannel: list(obj({ channel, minutes: count('분') }), 1000, '채널마다. 많은 것부터') }, '음성'),
    members: obj({ ...come, active: count('글을 쓴 사람 수'), byDay: list(obj({ date: day('날'), ...come }), DAYS, '날마다') }, '사람'),
    before: obj({ messages: count('글'), minutes: count('음성, 분'), ...come, complete: flag('그때도 내내 세고 있었는지') }, '바로 앞의 같은 길이'),
  },
  economy: {
    totalCoins: coins('서버의 코인 모두'), transactions: count('주고받은 수'), top: ranks('많이 번 사람', { coins: coins('가진 코인') }), shop: list(obj({ name: said(200, '물건'), price: count('값'), sold: count('팔린 수') }), 200, '상점'),
    transactionsByDay: days(DAYS, '날마다 주고받은 수'), attendanceByDay: days(DAYS, '날마다 출석한 수'), checkins: count('출석 모두'), attendees: count('출석한 사람 수'), averageStreak: number(0, 1_000_000, '이어서 출석한 날의 평균'),
    types: list(obj({ type: text(60, '종류'), count: count('수'), amount: coins('코인') }), 100, '종류마다'),
  },
  levels: { people: count('레벨이 있는 사람 수'), xp: count('경험치 모두'), average: number(0, 1_000_000, '평균 레벨'), byLevel: list(obj({ level: count('레벨'), count: count('사람 수') }), 1000, '레벨마다'), top: ranks('경험치가 많은 사람', { level: count('레벨') }), byDay: days(DAYS, '날마다 쓴 글') },
  rankings: { messages: ranks('글'), voice: ranks('음성, 분'), xp: ranks('경험치', { level: count('레벨') }) },
  presence: { total: count('사람 수'), online: count('접속'), idle: count('자리 비움'), dnd: count('방해 금지'), offline: count('접속 안 함'), at: when('센 때') },
  presence_history: { history: list(obj({ date: day('날'), hour: opt(int(0, 23, '시')), online: count('접속'), idle: count('자리 비움'), dnd: count('방해 금지'), offline: count('접속 안 함'), total: count('사람 수') }), 9000, '오래된 것부터') },
  realtime: { minutes: list(count(), 60, '지난 60분, 1분마다 쓴 글'), hours: list(count(), 48, '지난 48시간, 한 시간마다 쓴 글'), at: when('센 때') },
  channels: { channels: map(channel, obj({ at: orNull(when('마지막 활동. 모르면 null')) }), 1000, '채널마다 마지막 활동. 누가 썼는지는 주지 않는다') },
  hours: { byHour: hours, byWeekday: list(obj({ day: int(0, 6, '0 일요일 ~ 6 토요일'), count: count('쓴 글') }), 7, '요일마다'), heatmap: list(obj({ day: int(0, 6, '요일'), hour: int(0, 23, '시'), count: count('쓴 글') }), 168, '요일과 시간마다') },
  roles: { roles: list(obj({ role, name: said(100, '이름'), messages: count('쓴 글'), people: count('쓴 사람 수') }), 10, '많이 쓴 역할부터'), byDay: days(DAYS, '날마다 쓴 글') },
  channel: { channel, messages: count('글'), minutes: count('음성, 분'), people: count('글을 쓰거나 들어온 사람 수'), byDay: opt(days(DAYS, '날마다 쓴 글')), voiceByDay: opt(minutes('날마다 음성')), byHour: opt(hours), withheld: opt(text(300, '날마다·시간마다의 수를 뺀 까닭. 그 기간에 다섯 명보다 적으면 뺀다')) },
};
const period = int(1, 365, '며칠 치. 한국 시간으로 오늘까지', { default: 7 }),
  // Where members or their roles are named, or a channel in which perhaps one person writes, any two lengths would tell what somebody did on a single day, and that is shut (member.activity).
  whole = one([7, 30, 90, 365], '며칠 치. 한국 시간으로 오늘까지. 한 사람의 하루를 가려낼 수 없게 정해진 길이만 됩니다', { default: 7 }), NAMING = ['rankings', 'roles', 'channel'], WITHOUT = ['server', 'presence', 'realtime', 'channels'];

export default group('stats', '통계', [{
  name: 'stats.get', about: '활동·출석·경제·레벨 숫자', example: { stats: { what: 'activity', days: 30 } }, kind: 'read', alone: false, errors: ['E_NOT_FOUND'], run: statsGet,
  params: { server, stats: either('what', Object.fromEntries(Object.keys(STATS).map((k) => [k, { ...(!WITHOUT.includes(k) && { days: NAMING.includes(k) ? whole : period }), ...(k === 'channel' && { channel }), ...(k === 'presence_history' && { every: one(['day', 'hour'], '날마다 하나, 또는 잰 것 모두', { default: 'day' }) }) }])), '어떤 숫자를 볼지') },
  gives: { stats: either('what', STATS, '부탁한 숫자') },
  web: [
    'GET /api/guilds/:guildId/bot-stats', 'GET /api/guilds/:guildId/economy-stats', 'GET /api/guilds/:guildId/level-stats', 'GET /api/guilds/:guildId/user-rankings', 'GET /api/guilds/:guildId/presence', 'GET /api/guilds/:guildId/presence-history',
    'GET /api/guilds/:guildId/realtime-activity', 'GET /api/guilds/:guildId/channel-activity', 'GET /api/guilds/:guildId/hourly-activity', 'GET /api/guilds/:guildId/role-activity', 'GET /api/guilds/:guildId/channels/:channelId/stats', 'GET /api/guilds/:guildId/stats',
  ],
}]);
