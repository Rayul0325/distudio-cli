import { doing, handsFor } from '../acting.mjs';
import { refusal } from '../errors.mjs';
import { changeSettings } from '../manage.mjs';
import { settingsGet } from '../reads.mjs';
import { group } from './declare.mjs';
import { DONE, all, channel, count, flag, int, link, one, opt, orNull, partly, said, server, text } from './shapes.mjs';

const AFK = [60, 300, 900, 1800, 3600];
const place = (about) => orNull({ ...channel, about });
/** What can be read and set alike. The numbers are Discord's own. */
const BOTH = {
  description: orNull(said(300, '소개')), verificationLevel: int(0, 4, '인증 단계. 0 없음 ~ 4 전화번호'), explicitContentFilter: int(0, 2, '유해 그림 거르기. 0 안 함, 1 역할 없는 사람만, 2 모두'),
  defaultMessageNotifications: int(0, 1, '알림. 0 모든 글, 1 부를 때만'), systemChannelId: place('시스템 글이 올라가는 채널'), systemChannelFlags: int(0, 65_535, '시스템 글 가운데 끈 것(비트)'),
  afkChannelId: place('잠수 채널'), afkTimeout: one(AFK, '잠수로 보기까지의 초'), rulesChannelId: place('규칙 채널'), publicUpdatesChannelId: place('커뮤니티 소식 채널'), preferredLocale: text(10, '서버의 언어, ko처럼'),
};
const picture = (about) => orNull(text(14_000_000, about, { pattern: '^data:image/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$', like: 'data:image/png;base64,… 글. 원래 그림으로 10MB까지', example: 'data:image/png;base64,iVBORw0KGgo=' }));

const WORDS = {
  name: 'name', description: 'description', verificationLevel: 'verification_level', explicitContentFilter: 'explicit_content_filter', defaultMessageNotifications: 'default_message_notifications', systemChannelId: 'system_channel_id',
  systemChannelFlags: 'system_channel_flags', afkChannelId: 'afk_channel_id', afkTimeout: 'afk_timeout', rulesChannelId: 'rules_channel_id', publicUpdatesChannelId: 'public_updates_channel_id', preferredLocale: 'preferred_locale',
  icon: 'icon', banner: 'banner', splash: 'splash', discoverySplash: 'discovery_splash',
};
const MOST_PICTURE = 10 * 1024 * 1024;
/** As large as the web takes one, and whole: Discord answers a broken one with a riddle. */
const isPicture = (v) => { if (v === null) return true; const data = v.slice(v.indexOf(',') + 1), size = data.length / 4 * 3 - (/=*$/.exec(data)[0].length); return data.length % 4 === 0 && size > 0 && size <= MOST_PICTURE; };
const change = doing(async ({ server: at, ...sent }, handed) => {
  const bad = (path, message) => refusal('E_BAD_PARAMS', { details: { problems: [{ path, message }] } });
  if (!Object.keys(sent).length) throw bad('(전체)', '바꿀 것을 하나는 적어야 합니다.');
  for (const k of ['icon', 'banner', 'splash', 'discoverySplash']) if (sent[k] !== undefined && !isPicture(sent[k])) throw bad(k, '그림을 읽을 수 없거나 10MB보다 큽니다.');
  return changeSettings(await handsFor({ server: at }, handed), Object.fromEntries(Object.entries(sent).map(([k, v]) => [WORDS[k], v])), { picture: () => true });
});

export default group('settings', '서버 설정', [
  {
    name: 'settings.get', about: '서버 설정', kind: 'read', alone: true, params: { server }, web: ['GET /api/guilds/:guildId/settings'], run: settingsGet,
    gives: {
      name: said(100, '이름'), ...BOTH, icon: orNull(link('아이콘')), banner: orNull(link('배너')), splash: orNull(link('초대 배경')), mfaLevel: int(0, 1, '관리자에게 2단계 인증을 요구하는지'),
      premiumTier: int(0, 3, '부스트 단계'), premiumSubscriptionCount: count('부스트 수'), features: all(text(60), 200, '디스코드가 켜 준 기능'), vanityURLCode: orNull(text(100, '꾸민 초대 주소')),
    },
  },
  {
    name: 'settings.set', about: '서버 설정·그림 바꾸기', example: { name: '우리 서버', verificationLevel: 1 }, kind: 'risky', alone: true, web: ['PATCH /api/guilds/:guildId/settings', 'PUT /api/guilds/:guildId/images/:kind'],
    params: { server, name: opt(text(100, '새 이름', { min: 2 })), ...partly(BOTH), ...partly({ icon: picture('아이콘. null이면 없앤다'), banner: picture('배너'), splash: picture('초대 배경'), discoverySplash: picture('서버 찾기 배경') }) },
    gives: DONE, ...change,
  },
]);
