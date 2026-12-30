/** Short ways to write descriptions (core/values.mjs), and the shapes that several features share. */
import { PERMISSION_FLAGS } from '../permission-bits.mjs';
import { NUMBER } from '../values.mjs';

const make = (kind, about, rest, more) => ({ kind, ...rest, ...(about && { about }), ...more });
// ── kinds ──
export const text = (max, about, more) => make('text', about, { min: 1, max }, more);
export const id = (about, more) => make('id', about, {}, more);
export const int = (min, max, about, more) => make('int', about, { min, max }, more);
export const number = (min, max, about, more) => make('number', about, { min, max }, more);
export const flag = (about, more) => make('flag', about, {}, more);
export const one = (of, about, more) => make('one', about, { of }, more);
export const list = (of, max, about, more) => make('list', about, { of, max }, more);
export const obj = (fields, about, more) => make('object', about, { fields }, more);
export const map = (key, of, max, about, more) => make('map', about, { key, of, max }, more);
export const either = (by, of, about, more) => make('either', about, { by, of }, more);
export const data = (max, about, more) => make('data', about, { max }, more);
// ── how they are given ──
export const opt = (d) => ({ ...d, optional: true });
export const orNull = (d) => ({ ...d, orNull: true });
const each = (fields, f) => Object.fromEntries(Object.entries(fields).map(([k, d]) => [k, f(d)]));
/** The same in what a caller sends: his own words are not words from outside. */
export const mine = ({ outside: _, ...d }) => ({ ...d, ...(d.kind === 'object' && { fields: each(d.fields, mine) }), ...(d.kind === 'either' && { of: each(d.of, (f) => each(f, mine)) }), ...((d.kind === 'list' || d.kind === 'map') && { of: mine(d.of) }) });
/** The fields of one shape, none of them needed. */
export const partly = (fields) => each(fields, opt);

// ── in answers ──
/** Words of somebody in Discord or on the web. May be empty. */
export const said = (max, about, more) => make('text', about, { max }, { outside: true, ...more });
export const count = (about, more) => int(0, Number.MAX_SAFE_INTEGER, about, more);
/** A list that may have been cut, and the word that says so. */
export const some = (name, of, max, about) => ({ [name]: list(of, max, about), more: flag('더 있는데 여기서 잘랐으면 true') });
/** A list that is never cut. */
export const all = (of, max, about) => list(of, max, about, { all: true });
export const DONE = { done: flag('했으면 true') };

// ── what they are about ──
export const server = id('서버 번호');
export const member = id('멤버의 사용자 번호');
export const channel = id('채널 번호');
export const role = id('역할 번호');
const ISO = '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}([.][0-9]{1,6})?)?(Z|[+-][0-9]{2}:[0-9]{2})$';
export const when = (about, more) => text(40, about, { pattern: ISO, like: '시간대까지 적은 때, 2027-01-01T20:00:00+09:00처럼', example: '2027-01-01T20:00:00+09:00', ...more });
export const day = (about, more) => text(10, about, { pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$', like: '날, 2027-01-01처럼', example: '2027-01-01', ...more });
/** A number of DIStudio's own: a draft, a plan, an apply, a rule in our tables. */
export const own = (about, more) => text(80, about, { pattern: '^[A-Za-z0-9_-]+$', like: 'DIStudio가 준 번호(글로)', example: 'a1b2c3', ...more });
export const limit = (max, usual) => int(1, max, '몇 개까지 받을지', { default: usual });
export const offset = int(0, 1_000_000, '앞에서 몇 개를 건너뛸지', { default: 0 });
export const link = (about, more) => text(2048, about, { pattern: '^https://', like: 'https:// 주소', ...more });
export const search = opt(text(100, '찾을 말'));
export const reason = opt(text(400, '디스코드 감사 기록에 남길 까닭'));

// ── the design, with the names the editor has for everything (core/types.d.ts) ──
/** What is not in Discord yet has an id of the draft's own, like c-…, role-… or new-rules. */
const LOCAL = '[a-z]{1,8}-[A-Za-z0-9_-]{1,100}';
export const anyId = (about, more) => text(120, about, { pattern: `^(${NUMBER}|${LOCAL})$`, like: '디스코드 번호, 또는 초안에서 새로 만든 것의 번호(new-…, c-…, role-…)', example: '123456789012345678', ...more });
export const roleId = (about, more) => text(120, about, { pattern: `^(everyone|${NUMBER}|${LOCAL})$`, like: 'everyone, 디스코드 번호, 또는 초안에서 새로 만든 것의 번호', example: 'everyone', ...more });
export const freshId = (about) => opt(text(44, about, { pattern: '^new-[a-z0-9_-]{1,40}$', like: 'new- 뒤에 영문 소문자와 숫자', example: 'new-rules' }));
export const TYPES = ['text', 'voice', 'announcement', 'category', 'forum', 'stage', 'media'];
const NAMES = Object.keys(PERMISSION_FLAGS);
export const permission = one(NAMES, '디스코드 권한 이름', { shape: '권한 이름' });
export const permissions = (about, more) => list(one(NAMES, undefined, { shape: '권한 이름' }), 60, about, { unique: true, ...more });
export const color = (about) => text(7, about, { pattern: '^#[0-9a-fA-F]{6}$', like: '#5865f2 같은 색', example: '#5865f2' });
const emoji = { emoji_id: opt(orNull(id('서버 이모지 번호'))), emoji_name: opt(orNull(said(100, '이모지 글자나 이름'))) };

export const overwrite = obj({
  id: roleId('역할이나 멤버의 번호. 모든 사람은 everyone'), type: one(['role', 'member'], '역할인지 멤버인지'),
  allow: permissions('켠 권한'), deny: permissions('끈 권한'),
}, undefined, { shape: '채널 권한 한 줄' });

/** What can be set on a channel besides its name and place. */
export const CHANNEL_SETTINGS = {
  topic: said(4096, '주제'), nsfw: flag('연령 제한'), rateLimitPerUser: int(0, 21_600, '슬로우 모드, 초'),
  bitrate: int(8000, 384_000, '음성 음질, bps'), userLimit: int(0, 10_000, '음성 인원. 0이면 제한 없음'), rtcRegion: orNull(text(40, '음성 지역. null이면 자동')), videoQualityMode: one(['auto', 'full'], '화면 화질'),
  defaultAutoArchiveDuration: one([60, 1440, 4320, 10_080], '스레드를 닫기까지의 분'), defaultThreadRateLimitPerUser: int(0, 21_600, '새 글타래의 슬로우 모드, 초'),
  defaultSortOrder: orNull(one([0, 1], '포럼 정렬. 0 최근 활동, 1 만든 날')), defaultForumLayout: one([0, 1, 2], '포럼 모양. 0 정하지 않음, 1 목록, 2 갤러리'),
  defaultReactionEmoji: orNull(obj(emoji, '포럼 글의 기본 반응')),
  availableTags: list(obj({ id: opt(text(120, '태그 번호. 새것이면 뺀다')), name: said(50, '태그 이름', { min: 1 }), moderated: opt(flag('관리자만 붙일 수 있는지')), ...emoji }), 20, '포럼 태그'),
};
export const channelName = said(100, '채널 이름', { min: 1 });
export const aChannel = obj({
  id: anyId('채널 번호'), name: channelName, type: one(TYPES, '채널 종류'), parentId: opt(orNull(anyId('들어 있는 카테고리. null이면 카테고리 밖'))), position: int(0, 100_000, '순서'),
  ...partly(CHANNEL_SETTINGS), permissionOverwrites: opt(list(overwrite, 1000, '채널 권한')), isSynced: opt(flag('카테고리와 권한이 같은지')),
  archived: opt(obj({
    parentId: opt(orNull(anyId('있던 카테고리'))), parentName: opt(orNull(said(100, '있던 카테고리의 이름'))), afterId: opt(orNull(anyId('바로 위에 있던 채널. null이면 맨 위'))),
    permissionOverwrites: opt(list(overwrite, 1000, '있던 권한')), parentOverwrites: opt(list(overwrite, 1000, '있던 카테고리의 권한')),
  }, '보관함에 넣기 전의 자리와 권한')),
}, undefined, { shape: '설계의 채널' });

export const ROLE_SETTINGS = {
  color: color('색'), secondaryColor: orNull(color('그라데이션의 둘째 색')), tertiaryColor: orNull(color('홀로그램의 셋째 색')),
  hoist: flag('멤버 목록에서 따로 보이기'), mentionable: flag('누구나 부를 수 있는지'), unicodeEmoji: orNull(said(100, '역할 이모지')),
};
export const roleName = said(100, '역할 이름', { min: 1 });
export const aRole = obj({
  id: roleId('역할 번호. 모든 사람은 everyone'), name: roleName, position: int(0, 100_000, '높이. 클수록 위'), permissions: permissions('서버 전체에서 켠 권한'),
  ...partly(ROLE_SETTINGS), people: opt(orNull(count('가진 사람 수. 서버 주인과 봇은 세지 않는다. 모르면 null'))), managed: opt(flag('봇이나 연동이 관리해서 바꿀 수 없는지')), iconUrl: opt(orNull(link('역할 그림'))),
}, undefined, { shape: '설계의 역할' });
export const DESIGN = { channels: all(aChannel, 500, '채널 모두'), roles: all(aRole, 251, '역할 모두. everyone이 들어 있다') };

/** Something a change is about, as plans, results and refusals name it. */
export const thing = { what: one(['channel', 'role', 'channelOrder', 'roleOrder'], '무엇인지'), id: opt(roleId('번호')), name: opt(said(100, '이름')) };
export const why = { code: text(60, '까닭의 이름'), why: text(400, '까닭') };
export const risk = obj({
  key: text(300, '이 위험의 이름'), kind: one(['role', 'channel'], '역할인지 채널인지'), id: roleId('번호'), name: said(100, '이름'), people: orNull(count('영향을 받는 사람 수. 모르면 null')),
  gains: list(text(60), 60, '새로 생기는 위험한 권한'), everyone: flag('모든 사람에게인지'), roles: list(said(100), 251, '새로 보게 되는 역할의 이름'), join: opt(flag('음성에 누구나 들어올 수 있게 되는지')),
  bot: opt(one(['level', 'coins', 'button', 'filter', 'log', 'logLess', 'room'], '채널이 바뀌어서 봇 기능이 하게 되는 일: 레벨로 받는 역할, 코인으로 사는 역할, 단추로 받는 역할, 필터, 기록, 멈추는 기록, 새로 만드는 방')), where: opt(said(100, '그 일이 생기는 채널')),
}, undefined, { shape: '위험한 것' });
export const who = (about) => orNull(obj({ id: id('사용자 번호'), name: opt(said(100, '이름')) }, about));
