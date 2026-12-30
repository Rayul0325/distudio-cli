/**
 * What the settings of the bot's features may hold, how a change goes into what is saved, and where a setting belongs.
 *
 * A setting belongs to a channel. Earlier versions of these tools saved it under a channel that does not exist
 * ("_global") and replaced whatever was there. Such rows still act, so they can be shown, changed and switched off
 * here, and they move to a real channel as soon as one is named. New ones are never made.
 */
import { WINDOW_VERSION, YOUTUBE_ID, commandName, savedByNewWindow, youtubeChannelId } from './bot-rules.mjs';

export const WHOLE_SERVER = '_global';
/** The bot follows these without looking at the channel they are saved under. */
const WITHOUT_CHANNEL = new Set(['level', 'filter', 'autorole', 'custom_commands']);
/** Nothing is seen of these until deploy_bot has put their message or number into the channel. */
export const NEEDS_DEPLOY = new Set(['stats_total', 'stats_user', 'stats_bot', 'verify', 'ticket', 'attendance', 'reaction_role', 'economy']);
/** Switched on without settings they would do nothing, or be a button that answers with an error. */
const NEEDS_SETTINGS = new Set(['verify', 'reaction_role', 'autorole', 'youtube', 'custom_commands']);
const VOICE = new Set(['voice_gen', 'stats_total', 'stats_user', 'stats_bot']);

/** Something is missing or wrong in the call. The model reads it and asks or corrects; nothing was changed. */
export class AskFirst extends Error {}

// ── what the bot reads, per feature ──
const num = (min, max) => [(v) => Number.isInteger(v) && v >= min && v <= max, `${min}~${max}의 정수`];
const text = (max) => [(v) => typeof v === 'string' && v.length <= max, `${max}자까지의 글`];
const flag = [(v) => typeof v === 'boolean', 'true 또는 false'];
const id = [(v) => typeof v === 'string', 'ID 하나'];
const ids = [(v) => Array.isArray(v) && v.every((x) => typeof x === 'string'), 'ID 목록'];
const color = [(v) => /^#[0-9a-f]{6}$/i.test(v), '#5865f2 같은 색'];
const rows = (max, about, ok = () => true) => [(v) => Array.isArray(v) && v.length <= max && v.every((x) => x && typeof x === 'object' && ok(x)), `${about} 목록, ${max}개까지`];
/** The bot's own words for the kinds of log entries. */
export const LOG_TYPES = { join: '출입', message: '메시지', role: '역할', punishment: '처벌', nickname: '닉네임', channel: '채널수정', voice: '통화방' };
const NEW_LOG_TYPES = ['처벌', '채널수정', '통화방'];
const stats = { format: text(100), targetRoleId: id };
export const FIELDS = {
  stats_total: stats, stats_user: stats, stats_bot: stats,
  log: { logTypes: [(v) => Array.isArray(v) && v.length > 0 && v.every((x) => Object.values(LOG_TYPES).includes(x)), Object.values(LOG_TYPES).join('·') + ' 중에서 고른 목록'], monitorAllText: flag, monitorAllVoice: flag, targetTextChannels: ids, targetVoiceChannels: ids },
  voice_gen: { channelNameFormat: text(80), bitrate: num(8000, 384000), userLimit: num(0, 99), targetCategoryId: id },
  level: { expItems: [(v) => num(1, 1000)[0](v?.msg?.value), '{msg:{value: 메시지 하나의 XP 1~1000}}'], targetChannels: ids },
  verify: { verifyRoleId: id, messageBody: text(2000), buttonLabel: text(80), accentColor: color },
  attendance: { title: text(100), rewardPoints: num(1, 1000), streakBonus: num(0, 100), timezone: text(60) },
  filter: {
    filterProfanity: flag, profanityWords: text(4000), filterSpam: flag, spamPeriod: num(1, 60), spamCount: num(2, 50), filterMention: flag, mentionPeriod: num(1, 60), mentionCount: num(2, 50),
    filterLinks: flag, filterInvites: flag, filterFiles: flag, filterImages: flag, targetChannels: ids,
    customFilters: rows(100, '{keyword, matchType: contains|starts|ends, action: block|warn}', (r) => typeof r.keyword === 'string' && r.keyword.trim() !== ''),
  },
  autorole: { autoRoles: ids },
  ticket: { panelTitle: text(100), welcomeMessage: text(2000), buttonText: text(80), accentColor: color, targetCategoryId: id, adminRoles: [(v) => ids[0](v) && v.length <= 3, '역할 ID 목록, 3개까지'] },
  reaction_role: { title: text(100), messageBody: text(2000), accentColor: color, buttons: rows(25, '{label, emoji, style, addRoleIds, removeRoleIds}', (b) => (b.label || b.emoji) && (b.addRoleIds?.length || 0) + (b.removeRoleIds?.length || 0) > 0) },
  economy: { title: text(100), description: text(1000), dailyReward: num(1, 100000), gambleBet: num(1, 100000), shopItems: rows(100, '{name, desc, price, roleId, stock}', (i) => typeof i.name === 'string' && i.name.trim() !== '') },
  youtube: { title: text(100), description: text(1000), youtubeChannels: rows(50, '{name, channelId: UC로 시작하는 유튜브 채널 ID}', (y) => YOUTUBE_ID.test(y.channelId)) },
  custom_commands: { commands: rows(100, '{name, description, response, ephemeral}', (c) => c.name && c.response) },
  tts: {},
};
/** In these lists a call adds or changes entries. Entries it does not name stay: the card would not show that they go. */
const trimmed = (v) => String(v ?? '').trim();
/** What names an entry, and when two names are the same: as the bot takes them when it saves its own copy (core/bot-feature-sync.mjs). @type {Record<string, [string, (v: unknown) => string]>} */
export const ENTRY = { customFilters: ['keyword', trimmed], shopItems: ['name', trimmed], youtubeChannels: ['channelId', youtubeChannelId], commands: ['name', commandName] };
/** The bot follows these only in settings that carry the window's version. */
const ONLY_NEW = {
  log: ['logTypes', 'monitorAllText', 'monitorAllVoice', 'targetTextChannels', 'targetVoiceChannels'], voice_gen: ['targetCategoryId'], level: ['targetChannels'],
  filter: ['targetChannels', 'customFilters'], attendance: ['streakBonus', 'timezone'], economy: ['dailyReward', 'shopItems'],
};
const filled = (v) => Array.isArray(v) && v.length > 0;
/** Would old settings that never did anything begin to act with that version? The settings window warns about it, a card here could not. */
const wakes = (feature, c) => ({
  filter: filled(c.customFilters) || filled(c.targetChannels), level: filled(c.targetChannels), attendance: !!c.timezone && c.timezone !== 'Asia/Seoul',
  economy: filled(c.shopItems) || (!!c.dailyReward && Number(c.dailyReward) !== 100), voice_gen: !!c.targetCategoryId,
  log: c.monitorAllText === false || c.monitorAllVoice === false || (filled(c.logTypes) && c.logTypes.some((x) => NEW_LOG_TYPES.includes(x))),
}[feature] ?? false);

/** What each setting may hold, for the model. */
export const describeFields = (feature) => Object.fromEntries(Object.entries(FIELDS[feature] ?? {}).map(([k, [, about]]) => [k, about]));

/** The saved settings with the changes in them. Anything the bot would not follow is refused instead of saved and called done. */
export function mergeConfig(feature, saved, changes = {}) {
  const fields = FIELDS[feature];
  if (!fields) throw new AskFirst(`없는 봇 기능입니다: ${feature}. 있는 기능: ${Object.keys(FIELDS).join(', ')}`);
  const wrong = Object.entries(changes).filter(([, v]) => v !== undefined).flatMap(([k, v]) => (!fields[k] ? [`${k}: 이 기능에 없는 설정`] : fields[k][0](v) ? [] : [`${k}: ${fields[k][1]}`]));
  if (wrong.length) throw new AskFirst(`설정이 맞지 않습니다 (${wrong.join(' / ')}). 쓸 수 있는 설정: ${JSON.stringify(describeFields(feature))}`);
  const old = saved && typeof saved === 'object' ? saved : {};
  const fresh = Object.keys(old).length === 0;
  const next = { ...old };
  const given = Object.entries(changes).filter(([, v]) => v !== undefined);
  for (const [k, v] of given) {
    const [by, same] = ENTRY[k] ?? [], alike = (a, b) => same(a?.[by]) === same(b?.[by]);
    next[k] = by && Array.isArray(old[k]) ? [...old[k].map((o) => ({ ...o, ...v.find((n) => alike(n, o)) })), ...v.filter((n) => !old[k].some((o) => alike(o, n)))] : v;
  }
  if (changes.expItems) next.expItems = { ...old.expItems, ...changes.expItems, msg: { ...old.expItems?.msg, ...changes.expItems.msg } };
  // Older names of the same setting are read first by the bot.
  if (changes.autoRoles) delete next.roleIds;
  if (changes.targetCategoryId) delete next.categoryId;
  if (changes.adminRoles) delete next.supportRoleIds;
  if (changes.buttons) next.interactionType = 'button';
  if (fresh) next.windowVersion = WINDOW_VERSION;
  else if (!savedByNewWindow(old) && given.some(([k]) => ONLY_NEW[feature]?.includes(k))) {
    if (wakes(feature, old)) throw new AskFirst('예전 방식으로 저장된 설정이라 여기서 바꾸면 지금까지 움직이지 않던 것까지 함께 움직입니다. 편집기에서 그 채널의 봇 설정을 열어 한 번 저장해 달라고 안내하세요.');
    next.windowVersion = WINDOW_VERSION;
  }
  return next;
}

// ── where a setting is ──
/** A channel of the server, as far as a setting needs to know it. @typedef {{ id: string, name: string, type: number }} Channel */

/** @param {string} channelId @param {Channel | null | undefined} channel */
export const placeName = (channelId, channel) => (channelId === WHOLE_SERVER ? '서버 전체(채널 없이 저장된 예전 설정)' : channel ? `#${channel.name}` : '디스코드에서 없어진 채널');

/** For the model: where it is, whether it is on, and only the settings the bot really follows. @param {any} row @param {string} channelName */
export function showBot(row, channelName) {
  const known = FIELDS[row.featureType] ?? {};
  const config = Object.fromEntries(Object.entries(row.config ?? {}).filter(([k]) => known[k]));
  const ignored = Object.keys(row.config ?? {}).filter((k) => !known[k] && k !== 'windowVersion');
  return { ...row, channelName, config, ...(ignored.length ? { notUsedByTheBot: ignored } : {}) };
}

/**
 * The channel a call is about, and what is saved there. Without a channel: the only place where the feature is saved.
 * `from` is the row without a channel whose settings move along to the channel that was named.
 * @param {string} feature @param {string | undefined} channelId @param {any[]} all where the feature is saved @param {Channel[]} channels those of these places that are in the server
 * @param {{ off?: boolean }} [how]
 */
export function choosePlace(feature, channelId, all, channels, { off = false } = {}) {
  const at = (id) => channels.find((c) => c.id === id);
  const list = (some) => some.map((r) => `${placeName(r.channelId, at(r.channelId))} (${r.channelId})`).join(', ');
  const ask = '어느 채널에 둘지 정해지지 않았습니다. 사용자에게 채널을 묻고 channelId를 넣으세요.';
  if (channelId) {
    if (channelId === WHOLE_SERVER && !off && !WITHOUT_CHANNEL.has(feature)) throw new AskFirst(ask);
    const row = all.find((r) => r.channelId === channelId);
    if (row) return { channelId, row };
    if (off || channelId === WHOLE_SERVER) throw new AskFirst(all.length ? `그 자리에는 이 기능이 없습니다. 있는 곳: ${list(all)}` : '이 서버에는 이 기능의 설정이 없습니다. 끌 것이 없습니다.');
    const old = all.find((r) => r.channelId === WHOLE_SERVER);
    return { channelId, row: old, from: old && WHOLE_SERVER };
  }
  const some = off ? all.filter((r) => r.isEnabled) : all.filter((r) => at(r.channelId) || (r.channelId === WHOLE_SERVER && WITHOUT_CHANNEL.has(feature)));
  if (some.length === 1) return { channelId: some[0].channelId, row: some[0] };
  if (some.length > 1) throw new AskFirst(`이 기능이 여러 곳에 있습니다. 어느 것인지 사용자에게 묻고 channelId를 넣으세요: ${list(some)}`);
  throw new AskFirst(off ? '켜져 있는 이 기능이 없습니다. 끌 것이 없습니다.' : ask);
}

/**
 * Before the approval: it is a fitting kind of channel, and the settings are ones the bot follows. Gives the place with the settings as they will be.
 * @param {string} feature @param {ReturnType<typeof choosePlace>} place @param {Channel | null | undefined} channel @param {any} changes @param {{ off?: boolean, on?: boolean, deploy?: boolean }} [how]
 */
export function settleBot(feature, place, channel, changes, how = {}) {
  if (how.off) return place;
  const type = channel?.type;
  if (type !== undefined) {
    const fits = VOICE.has(feature) ? type === 2 : feature === 'tts' ? [0, 2].includes(type) : [0, 5].includes(type);
    if (!fits) throw new AskFirst(`이 기능은 ${VOICE.has(feature) ? '음성' : '텍스트'} 채널에 둡니다. ${placeName(place.channelId, channel)}에는 둘 수 없습니다.`);
  }
  const config = mergeConfig(feature, place.row?.config, changes);
  const bare = Object.values(changes ?? {}).every((v) => v === undefined);
  if (bare && !how.on && !how.deploy) throw new AskFirst('바꿀 설정이 없습니다.');
  if (bare && !place.row && NEEDS_SETTINGS.has(feature)) throw new AskFirst('아직 설정이 없어 켜도 아무 일도 하지 않습니다. 무엇을 할지 사용자에게 묻고 먼저 설정하세요.');
  return { ...place, config };
}

/** What is saved. `on` switches it; without it, it stays as it was. @param {string} feature @param {{ channelId: string, row?: any, config?: any }} place @param {{ off?: boolean, on?: boolean }} [how] */
export const toSave = (feature, { channelId, row, config }, how = {}) => ({
  channelId, featureType: feature, config: how.off ? row.config ?? {} : config, isEnabled: how.off ? false : how.on || (row?.isEnabled ?? true),
});

export const nextSteps = (feature, on, how = {}) => (how.off ? '껐습니다. 설정은 그대로 남아 있습니다.' : !on ? '저장했습니다. 이 기능은 꺼져 있어 아직 움직이지 않습니다. 켜려면 enable_bot.' : NEEDS_DEPLOY.has(feature) ? '저장했습니다. 채널에 보이게 하려면 deploy_bot(channelId, featureType)을 하세요.' : '저장했습니다. 바로 움직입니다. deploy_bot은 필요 없습니다.');
