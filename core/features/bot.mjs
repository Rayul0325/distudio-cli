import { doing, mustBeJudged, nowFor } from '../acting.mjs';
import { changeOf, offOf } from '../bot-change.mjs';
import { MAX_BUTTONS, MAX_ROLES_PER_BUTTON, MAX_TICKET_ROLES } from '../bot-rules.mjs';
import { LOG_TYPES, NEEDS_DEPLOY, WHOLE_SERVER } from '../bot-settings.mjs';
import { refusal } from '../errors.mjs';
import { NUMBER } from '../values.mjs';
import { botList } from '../reads-kept.mjs';
import { group } from './declare.mjs';
import { DONE, channel, color, count, data, either, flag, id, int, list, obj, one, opt, orNull, own, partly, role, said, server, some, text, when } from './shapes.mjs';

const roles = (max, about) => list(role, max, about, { unique: true });
const channels = (about) => list(channel, 500, about, { unique: true });
const accentColor = color('띠의 색');
const NAMED = { pattern: '\\S', like: '빈칸만은 아닌 글', example: '이름' };
const counter = { format: text(100, '채널 이름으로 쓸 글. {total} 모두, {members} 사람, {bots} 봇, {online} 접속, {boosts} 부스트, {count}와 {role} 고른 역할의 사람 수와 이름', { example: '멤버 {total}명' }), targetRoleId: { ...role, about: '셀 역할' } };
/** What the settings of each feature may hold: the same as FIELDS in core/bot-settings.mjs, which has the last word (a test holds them together). */
export const SETTINGS = {
  stats_total: counter, stats_user: counter, stats_bot: counter,
  log: {
    logTypes: list(one(Object.values(LOG_TYPES)), 7, '적을 일', { min: 1, unique: true }), monitorAllText: flag('글 채널을 모두 볼지'), monitorAllVoice: flag('음성 채널을 모두 볼지'),
    targetTextChannels: channels('볼 글 채널'), targetVoiceChannels: channels('볼 음성 채널'),
  },
  voice_gen: { channelNameFormat: text(80, '새 음성 채널의 이름. {user} 자리에 이름이 들어간다', { example: '{user}의 방' }), bitrate: int(8000, 384_000, '음질, bps'), userLimit: int(0, 99, '인원. 0이면 제한 없음'), targetCategoryId: id('만들 카테고리') },
  level: { expItems: obj({ msg: obj({ value: int(1, 1000, '글 하나의 경험치') }, '글을 쓸 때') }, '경험치'), targetChannels: channels('경험치를 주는 채널. 비우면 모두') },
  verify: { verifyRoleId: { ...role, about: '인증한 사람에게 줄 역할' }, messageBody: text(2000, '안내 글'), buttonLabel: text(80, '단추의 글'), accentColor },
  attendance: { title: text(100, '제목'), rewardPoints: int(1, 1000, '출석 보상'), streakBonus: int(0, 100, '이어서 출석한 날마다 더'), timezone: text(60, '날이 바뀌는 시간대', { example: 'Asia/Seoul' }) },
  filter: {
    filterProfanity: flag('욕설 거르기'), profanityWords: text(4000, '거를 말. 쉼표로 나눈다', { min: 0 }), filterSpam: flag('도배 거르기'), spamPeriod: int(1, 60, '도배를 보는 시간, 초'), spamCount: int(2, 50, '그 시간에 쓴 글의 수'),
    filterMention: flag('부르기 도배 거르기'), mentionPeriod: int(1, 60, '부르기를 보는 시간, 초'), mentionCount: int(2, 50, '그 시간에 부른 수'), filterLinks: flag('링크 거르기'), filterInvites: flag('초대 거르기'), filterFiles: flag('파일 거르기'), filterImages: flag('그림 거르기'),
    targetChannels: channels('거를 채널. 비우면 모두'),
    customFilters: list(obj({ keyword: text(200, '거를 말', NAMED), matchType: opt(one(['contains', 'starts', 'ends'], '들어 있으면, 시작하면, 끝나면')), action: opt(one(['block', 'warn'], '지울지, 알릴지')) }), 100, '내 규칙. 같은 말이 있으면 고치고 없으면 더한다'),
  },
  autorole: { autoRoles: roles(250, '들어온 사람에게 줄 역할') },
  ticket: { panelTitle: text(100, '제목'), welcomeMessage: text(2000, '티켓이 열리면 보일 글'), buttonText: text(80, '단추의 글'), accentColor, targetCategoryId: id('티켓을 만들 카테고리'), adminRoles: roles(MAX_TICKET_ROLES, '담당 역할') },
  reaction_role: {
    title: text(100, '제목'), messageBody: text(2000, '안내 글'), accentColor,
    buttons: list(obj({
      label: opt(text(80, '단추의 글', { min: 0, example: '소식 받기' })), emoji: opt(text(100, '단추의 이모지', { min: 0 })), style: opt(one(['primary', 'secondary', 'success', 'danger'], '단추의 색')),
      addRoleIds: opt(roles(MAX_ROLES_PER_BUTTON, '누르면 줄 역할')), removeRoleIds: opt(roles(MAX_ROLES_PER_BUTTON, '누르면 뺄 역할')),
    }), MAX_BUTTONS, '단추 전체. 있던 것을 대신한다. 저마다 글이나 이모지, 그리고 역할이 있어야 한다', { min: 1 }),
  },
  economy: {
    title: text(100, '제목'), description: text(1000, '설명', { min: 0 }), dailyReward: int(1, 100_000, '날마다 받는 코인'), gambleBet: int(1, 100_000, '한 번에 거는 코인'),
    shopItems: list(obj({ name: text(100, '물건 이름', NAMED), desc: opt(text(500, '설명', { min: 0 })), price: opt(int(1, 999_999_999, '값')), roleId: opt({ ...role, about: '사면 받는 역할' }), stock: opt(int(-1, 999_999, '남은 수. -1이면 끝없이')) }), 100, '상점 물건. 이름이 같은 것이 있으면 고치고 없으면 더한다'),
  },
  youtube: {
    title: text(100, '제목'), description: text(1000, '설명', { min: 0 }),
    youtubeChannels: list(obj({ name: opt(text(100, '채널 이름', { min: 0 })), channelId: text(24, 'UC로 시작하는 유튜브 채널 번호', { pattern: '^UC[A-Za-z0-9_-]{22}$', like: 'UC로 시작하는 24자', example: 'UCabcdefghijklmnopqrstuv' }) }), 50, '알릴 유튜브 채널. 있던 것에 더한다'),
  },
  custom_commands: { commands: list(obj({ name: text(32, '「!」 뒤에 치는 이름'), description: opt(text(200, '설명', { min: 0 })), response: text(2000, '봇이 할 말'), ephemeral: opt(flag('친 사람에게만 보일지')) }), 100, '명령어. 이름이 같은 것이 있으면 고치고 없으면 더한다') },
  tts: {},
};
/** `music` can only be switched off: nothing plays yet. */
export const BOTS = [...Object.keys(SETTINGS), 'music'];
const FEATURES = one(BOTS, '봇 기능');
const forEach = (more, about) => either('feature', Object.fromEntries(Object.entries({ ...SETTINGS, ...more }).map(([k, f]) => [k, partly(f)])), about);
/** Rows an earlier version saved without a channel carry this instead of a number (core/bot-settings.mjs). */
const place = (about) => text(20, about, { pattern: `^(${NUMBER}|${WHOLE_SERVER})$`, like: `디스코드 번호, 또는 ${WHOLE_SERVER}`, example: '123456789012345678' });

/** What it would do, worked out from what is there now; when it runs, that has to be what was judged before. */
async function changed(name, params, handed, running) {
  const now = await nowFor(name, params, handed), change = changeOf(params, now, { deploy: name === 'bot.deploy' });
  if (running) await mustBeJudged(name, params, handed, now, change.risky);
  return { now, change };
}
const NOTES = { loose: '상점에서 뺐습니다. 이 서버에는 코인과 상점의 설정이 없습니다.', off: '저장했습니다. 이 기능은 꺼져 있어서 움직이지 않습니다.', posted: '저장했습니다. 이 기능은 꺼져 있습니다. 채널에 이미 올린 단추는 그 글을 지울 때까지 움직일 수 있습니다.', deploy: '저장했습니다. 채널의 글이나 숫자는 bot.deploy를 불러야 새 설정으로 바뀝니다.', on: '저장했습니다. 바로 움직입니다.' };
const setBot = doing(async (p, handed, { running }) => {
  const { now, change } = await changed('bot.set', p, handed, running), go = await handed.ports.site.saveBot(p.server, handed.who, change, now.saved);
  return async () => { await go(); return change; };
}, ({ channel: at, feature, on, save }) => {
  const needsDeploy = on && NEEDS_DEPLOY.has(feature);
  return { channel: at, feature, on, needsDeploy, note: NOTES[!save ? 'loose' : !on ? (NEEDS_DEPLOY.has(feature) ? 'posted' : 'off') : needsDeploy ? 'deploy' : 'on'] };
});
const removeBot = doing(async (p, handed) => {
  const now = await nowFor('bot.off', p, handed), { saved } = now;
  if (!saved?.bots.some((b) => b.channel === p.channel)) throw refusal('E_NOT_FOUND', { message: '그 자리에는 이 기능의 설정이 없습니다.', next: 'bot.list로 어디에 있는지 확인하세요.' });
  return handed.ports.site.removeBot(p.server, handed.who, p, offOf(p, now).easier, saved);
});
const deployBot = doing(async (p, handed, { running }) => {
  const { now, change } = await changed('bot.deploy', p, handed, running), go = await handed.ports.site.deployBot(p.server, handed.who, change, now.saved);
  return async () => {
    const made = await go(), partly = (message, used) => { handed.grant.settle(used); return refusal('E_FAILED', { message, next: 'bot.list로 지금 설정을 보고 다시 하세요.', details: { why: 'partly' } }); };
    if (!made.saved) throw partly('채널에는 올렸지만 설정을 저장하지 못했습니다.', { message: 1, delete: 0 });
    // The list of commands works without its message, so the web takes this for done.
    if (change.feature === 'custom_commands' && !made.messageId) throw partly('명령어는 저장했고 바로 쓸 수 있지만, 채널에 안내 글이 올라갔는지는 확인하지 못했습니다.', {});
    return made;
  };
}, ({ messageId, updated, name }) => ({ done: true, message: messageId ?? null, updated: !!updated, ...(name !== undefined && { name }) }), { several: ({ bot: { feature } }) => !feature.startsWith('stats_') }); // a message that cannot be changed is sent anew, and by another way; a number in a name is one request

export default group('bot', '봇 기능', [
  {
    name: 'bot.list', about: '봇 기능과 설정', kind: 'read', alone: false, errors: ['E_NOT_FOUND'], run: botList, params: { server, feature: opt({ ...FEATURES, about: '이 기능만' }), channel: opt(place('이 채널에 둔 것만')) },
    gives: {
      ...some('bots', obj({
        channel: place(`둔 채널. ${WHOLE_SERVER}이면 채널 없이 저장된 예전 설정`), channelName: orNull(said(100, '채널 이름. 없어진 채널이면 null')), feature: FEATURES, on: flag('켜져 있는지'),
        settings: data(200_000, '설정', { outside: true }), unused: opt(list(text(100), 200, '저장되어 있지만 봇이 쓰지 않는 설정')), updatedAt: orNull(when('마지막으로 고친 때')),
      }), 1000, '기능마다, 채널마다 하나'),
      shop: opt(list(obj({ id: own('번호'), name: said(200, '물건 이름'), desc: said(1000, '설명'), price: count('값'), roleId: orNull({ ...role, about: '사면 받는 역할' }), stock: int(-1, Number.MAX_SAFE_INTEGER, '남은 수. -1이면 끝없이') }), 200, '상점 물건. feature로 다른 기능만 물었으면 없다')),
      commands: opt(list(obj({ id: own('번호'), name: said(100, '이름'), description: said(1000, '설명'), response: said(4000, '봇이 하는 말'), ephemeral: flag('친 사람에게만 보이는지') }), 1000, '「!」 명령어. feature로 다른 기능만 물었으면 없다')),
      youtube: opt(list(obj({ id: own('번호'), channel: { ...channel, about: '알리는 채널' }, youtubeChannel: text(100, '유튜브 채널 번호'), name: said(200, '유튜브 채널 이름') }), 1000, '유튜브 알림. feature로 다른 기능만 물었으면 없다')),
    },
    web: ['GET /api/guilds/:guildId/bot-config/:channelId/:featureType', 'GET /api/guilds/:guildId/bot-configs', 'GET /api/guilds/:guildId/economy/shop', 'GET /api/guilds/:guildId/custom-commands', 'GET /api/guilds/:guildId/youtube-subs'],
  },
  {
    name: 'bot.set', about: '봇 기능 설정과 켜고 끄기', example: { channel: '123456789012345678', bot: { feature: 'level', expItems: { msg: { value: 10 } } }, on: true }, kind: 'write', riskyWhen: 'botHandsOutOrRemoves', alone: false, errors: ['E_NOT_FOUND', 'E_CONFLICT'],
    params: {
      server, channel: opt(place('둘 채널. 이 기능이 한 곳에만 있으면 뺄 수 있다')), bot: forEach({ music: {} }, '어느 기능을 어떻게. 적지 않은 설정은 그대로 남는다'),
      remove: opt(list(text(200), 100, '목록에서 뺄 것: 상점 물건 이름, 명령어 이름, 유튜브 채널 번호, 거를 말', { min: 1, unique: true })), on: opt(flag('켜고 끄기. 빼면 그대로, 새것은 켠다')),
    },
    gives: { channel: place('둔 채널'), feature: FEATURES, on: flag('켜져 있는지'), needsDeploy: flag('채널에 보이려면 bot.deploy가 필요한지'), note: text(400, '알아둘 것', { min: 0 }) }, ...setBot,
    web: ['POST /api/guilds/:guildId/bot-config', 'POST /api/guilds/:guildId/economy/shop', 'DELETE /api/guilds/:guildId/economy/shop/:itemId', 'POST /api/guilds/:guildId/custom-commands', 'DELETE /api/guilds/:guildId/custom-commands/:cmdId', 'DELETE /api/guilds/:guildId/youtube-subs/:subId'],
  },
  { name: 'bot.off', about: '봇 기능 설정 지우기', kind: 'risky', alone: false, params: { server, channel: place('둔 채널'), feature: FEATURES }, errors: ['E_NOT_FOUND'], gives: DONE, web: ['DELETE /api/guilds/:guildId/bot-config/:channelId/:featureType'], ...removeBot },
  {
    name: 'bot.deploy', about: '채널에 봇 메시지 올리기', example: { channel: '123456789012345678', bot: { feature: 'attendance', title: '출석' } }, kind: 'write', riskyWhen: 'botHandsOutOrRemoves', alone: false, errors: ['E_NOT_FOUND', 'E_BUSY'],
    params: { server, channel, bot: forEach({}, '올릴 기능. 설정을 함께 적으면 저장하고 올린다') },
    gives: { ...DONE, message: orNull(id('올린 글의 번호. 글이 없는 기능이면 null')), updated: flag('있던 글을 고쳤는지'), name: opt(said(100, '숫자 채널의 새 이름')) }, ...deployBot,
    web: [
      'POST /api/channels/:channelId/bot/reaction-role', 'POST /api/channels/:channelId/bot/verify', 'POST /api/channels/:channelId/bot/ticket', 'POST /api/channels/:channelId/bot/attendance', 'POST /api/channels/:channelId/bot/level',
      'PATCH /api/channels/:channelId/bot/stats', 'POST /api/channels/:channelId/bot/deploy',
    ],
  },
]);
