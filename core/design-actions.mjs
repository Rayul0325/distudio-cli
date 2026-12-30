/**
 * What an AI does to a design, one list of acts at a time: the acts of the web's editor, done by the same functions. All
 * of a list is done or none of it. What the editor does not let a person do is refused here with the reason.
 *
 * Nothing leaves a design by the way: only channel.delete, role.delete and `deletes` take something out for good, and a
 * plan counts what is missing as something to delete.
 */
import { isArchiveName } from './archive-name.mjs';
import { MAX_NAME, cut, discordChannelName } from './channel-name.mjs';
import { aroundNames, plainNames, rename, separatorChannel, treeNames } from './decoration.mjs';
import { CHANNEL_FIELDS, ROLE_FIELDS } from './design-rules.mjs';
import { BITRATE_BPS_BY_TIER, USER_LIMIT_MAX } from './discord-limits.mjs';
import {
  EVERYONE, LIMITS, archiveChannels, arrange, cannotGive, changeChannels, cleanDesign, fromTemplate, isEveryone, isPrivate, moveChannels, noRoom, rebase, removeChannels, renumberRoles, restoreChannels,
  roleLocks, roleOrder, rolesInOrder, sameOverwrites, withPrivacy,
} from './editor-model.mjs';
import { refusal } from './errors.mjs';
import { CHANNEL_SETTINGS, ROLE_SETTINGS, TYPES } from './features/shapes.mjs';
import { newId as usualId } from './new-id.mjs';
import { REFUSALS } from './refusals.mjs';
import { putTemplate, readTemplate, takeWishes } from './template-fit.mjs';
import { readValue } from './values.mjs';

/**
 * What is known of the server the design is for.
 * @typedef {object} Around
 * @property {string | null} [archive]  DIStudio's own category for removed channels
 * @property {string[]} [hidden]  channels the bot cannot see: they are in no design
 * @property {string[] | null} [features]  Discord's names of what the server can; null when that is not known
 * @property {number | null} [level]  how far it is boosted, 0 to 3
 * @property {{ bot: import('./standing.mjs').Standing, me: import('./standing.mjs').Standing | null, ownerId?: string } | null} [may]  `me` null: the bot is his own, so what it may do he may
 * @property {(kind: string) => string} [newId]
 */

/** The bot's own record in the archive; the editor leaves it alone too. */
const LOG = 'distudio-log';
const ROLES_MAX = 250; // as RoleEditorModal.tsx
const NO_COLOR = '#99aab5';
/** The only three colours a holographic role can have (utils/role-style.ts): Discord takes no others. */
const HOLOGRAPHIC = { color: '#a9c9ff', secondaryColor: '#ffbbec', tertiaryColor: '#ffc3a0' };
/** What a channel can say about a role or a member: the list of the web's PermissionsTab.tsx. The rest belongs to the whole server. */
export const IN_CHANNELS = new Set([
  'VIEW_CHANNEL', 'MANAGE_CHANNELS', 'MANAGE_ROLES', 'MANAGE_WEBHOOKS', 'CREATE_INSTANT_INVITE', 'SEND_MESSAGES', 'SEND_MESSAGES_IN_THREADS', 'CREATE_PUBLIC_THREADS', 'CREATE_PRIVATE_THREADS', 'EMBED_LINKS', 'ATTACH_FILES',
  'ADD_REACTIONS', 'USE_EXTERNAL_EMOJIS', 'USE_EXTERNAL_STICKERS', 'MENTION_EVERYONE', 'MANAGE_MESSAGES', 'MANAGE_THREADS', 'READ_MESSAGE_HISTORY', 'SEND_TTS_MESSAGES', 'USE_APPLICATION_COMMANDS', 'SEND_VOICE_MESSAGES', 'PIN_MESSAGES',
  'BYPASS_SLOWMODE', 'SEND_POLLS', 'USE_EXTERNAL_APPS', 'CONNECT', 'SPEAK', 'STREAM', 'USE_SOUNDBOARD', 'USE_EXTERNAL_SOUNDS', 'USE_VAD', 'PRIORITY_SPEAKER', 'MUTE_MEMBERS', 'DEAFEN_MEMBERS', 'MOVE_MEMBERS', 'USE_EMBEDDED_ACTIVITIES',
  'SET_VOICE_CHANNEL_STATUS', 'CREATE_EVENTS', 'MANAGE_EVENTS', 'REQUEST_TO_SPEAK',
]);

const isCategory = (c) => c.type === 'category';
const copy = (v) => JSON.parse(JSON.stringify(v));
const isDiscords = (id) => /^\d+$/.test(id);
const TEXTS = ['text', 'announcement', 'forum', 'media'], VOICES = ['voice', 'stage'], BOARDS = ['forum', 'media'], SWITCH = ['text', 'announcement'];
/** Kinds of channel that only a community server has (CreateChannelModal.tsx). */
const COMMUNITY = ['announcement', 'stage', 'forum', 'media'];
/** Which setting which kind of channel has: what GeneralTab.tsx shows. */
const FITS = {
  topic: TEXTS, nsfw: [...TEXTS, 'voice'], rateLimitPerUser: TEXTS, bitrate: VOICES, userLimit: VOICES, rtcRegion: VOICES, videoQualityMode: ['voice'], defaultAutoArchiveDuration: BOARDS, defaultThreadRateLimitPerUser: BOARDS,
  defaultSortOrder: BOARDS, defaultForumLayout: ['forum'], defaultReactionEmoji: BOARDS, availableTags: BOARDS,
};

// ── what Discord does not take ──
const can = (around, feature) => !around.features || around.features.includes(feature);
/** @param {string} type @param {Around} around */
export const kindFault = (type, around) => (COMMUNITY.includes(type) && !can(around, 'COMMUNITY') ? '이 종류의 채널은 커뮤니티 서버에서만 만들 수 있습니다.' : null);
/** Why a channel of this kind cannot have this setting, or null. @param {string} field @param {any} value @param {string} type @param {Around} around */
export function settingFault(field, value, type, around) {
  if (!FITS[field].includes(type)) return `${field}: 이 종류의 채널에는 없는 설정입니다.`;
  if (field === 'topic' && !BOARDS.includes(type) && [...value].length > 1024) return 'topic: 이 종류의 채널에는 1024자까지 쓸 수 있습니다.';
  if (field === 'userLimit' && value > USER_LIMIT_MAX[type]) return `userLimit: 이 종류의 채널에는 ${USER_LIMIT_MAX[type]}명까지 정할 수 있습니다.`;
  const most = field === 'bitrate' && around.level != null ? BITRATE_BPS_BY_TIER[around.level]?.at(-1) : undefined;
  return value > most ? `bitrate: 지금 부스트 단계에서는 ${most}까지입니다.` : null;
}
const oneEmoji = (v) => [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(v)].length === 1 && /\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3/u.test(v);
/** The same for how a role looks; `role` is as it shall be. @param {string} field @param {any} role @param {Around} around */
export function lookFault(field, role, around) {
  const value = role[field];
  if (value == null) return null;
  if ((field === 'secondaryColor' || field === 'tertiaryColor') && !can(around, 'ENHANCED_ROLE_COLORS')) return `${field}: 이 서버에서는 역할에 색을 하나만 쓸 수 있습니다.`;
  if (field === 'tertiaryColor' && Object.entries(HOLOGRAPHIC).some(([k, v]) => role[k]?.toLowerCase() !== v)) return `tertiaryColor: 홀로그램 역할의 색은 ${Object.values(HOLOGRAPHIC).join(', ')}로 정해져 있습니다.`;
  if (field === 'unicodeEmoji' && !can(around, 'ROLE_ICONS')) return 'unicodeEmoji: 역할 이모지는 부스트 2단계부터 쓸 수 있습니다.';
  return field === 'unicodeEmoji' && !oneEmoji(value) ? 'unicodeEmoji: 이모지 하나만 쓸 수 있습니다.' : null;
}
const CONTROL = /\p{Cc}/u;
/** The name as it is kept, or why it cannot be one. @returns {{ name: string } | { why: string }} */
function channelNameOf(raw, type) {
  const name = discordChannelName(raw, type);
  if (!name) return { why: '디스코드가 받지 않는 글자를 빼면 이름이 남지 않습니다.' };
  if (CONTROL.test(name)) return { why: '이름에 줄바꿈이나 보이지 않는 제어 글자를 쓸 수 없습니다.' };
  return type === 'category' && isArchiveName(name) ? { why: 'DIStudio 보관함의 이름은 다른 카테고리에 쓸 수 없습니다.' } : { name };
}
function roleNameOf(raw) {
  const name = raw.trim();
  if (!name || name.length > MAX_NAME) return { why: `역할 이름은 1자에서 ${MAX_NAME}자까지입니다.` };
  return CONTROL.test(name) ? { why: '이름에 줄바꿈이나 보이지 않는 제어 글자를 쓸 수 없습니다.' } : name === '@everyone' ? { why: '@everyone은 디스코드가 쓰는 이름입니다.' } : { name };
}

// ── who may touch a role ──
const NEED_ROLES = REFUSALS.MANAGE_ROLES[1];
const LOCKED = {
  managed: REFUSALS.roleManaged[1], aboveMe: REFUSALS.roleNotBelow[1], aboveBot: '봇보다 위에 있는 역할이라 바꿀 수 없습니다. 디스코드의 역할 목록에서 DIStudio를 더 위로 올려야 합니다.',
  iMayNot: NEED_ROLES, botMayNot: '봇에게 「역할 관리하기」 권한이 없어 역할을 바꿀 수 없습니다.',
};
/** Of two in one person: with a bot of his own nobody but the bot can lack anything. */
const HIMSELF = { id: '', isOwner: true, permissions: [], top: null };
/** @param {Around['may']} may */
export const bothOf = (may) => (may ? { ...may, ownerId: may.ownerId ?? '', me: may.me ?? HIMSELF } : null);
const locksOf = (roles, around) => roleLocks(rolesInOrder(roles), bothOf(around.may));
/** Why these cannot be given, or null. */
function giveFault(permissions, around) {
  const may = bothOf(around.may), mine = permissions.filter((p) => cannotGive(p, may) === 'me'), its = permissions.filter((p) => cannotGive(p, may) === 'bot');
  return mine.length ? `${REFUSALS.roleBeyondYou[1]} (${mine.join(', ')})` : its.length ? `봇에게 없는 권한은 역할에 켤 수 없습니다. (${its.join(', ')})` : null;
}
/** Everything above the bot or the person stays where it is, so nothing can be put among it (RoleEditorModal.tsx, `order`). */
const stands = (before, after, locks) => {
  const ids = after.filter((r) => !isEveryone(r)).map((r) => r.id);
  return before.filter((r) => !isEveryone(r) && locks.has(r.id) && locks.get(r.id) !== 'managed').every((r, i) => ids[i] === r.id);
};

// ── a list of acts ──
/** Ends the list: this act cannot be done. */
class Stop { constructor(why, at, code = 'E_BAD_PARAMS') { Object.assign(this, { why, at, code }); } }
const stop = (why, at = '', code = undefined) => { throw new Stop(why, at, code); };
const orStop = (why, at) => { if (why) stop(why, at); };

/** The design while a list is worked off. Places are numbered through, each once, at any moment. */
class Work {
  constructor(design, around) {
    this.channels = design.channels; this.roles = design.roles; this.around = around;
    this.areas = new Set(design.channels.filter((c) => isCategory(c) && (c.id === around.archive || isArchiveName(c.name))).map((c) => c.id));
    this.made = []; this.notes = []; this.marks = { pre: [], suf: [] };
    const makeId = around.newId ?? usualId, given = new Set();
    this.newId = (kind) => { for (let i = 0; i < 1000; i += 1) { const id = makeId(kind); if (!this.isTaken(id) && !given.has(id)) { given.add(id); return id; } } throw new Error('newId gives no new id'); };
  }
  isTaken(id) { return this.channels.some((c) => c.id === id) || this.roles.some((r) => r.id === id); }
  note(text) { this.notes.push(text); }

  channel(id, at) {
    const c = this.channels.find((x) => x.id === id);
    if (!c) stop(this.around.hidden?.includes(id) ? `봇이 볼 수 없는 채널이라 건드리지 않습니다: ${id}` : `설계에 없는 채널입니다: ${id}`, at, 'E_NOT_FOUND');
    return c;
  }
  /** Channels that may be worked on: nothing of the archive. */
  open(ids, at = 'channels') {
    const all = new Map(this.channels.map((c) => [c.id, c]));
    return ids.map((id) => {
      const c = all.get(id) ?? this.channel(id, at);
      if (this.areas.has(id)) stop('DIStudio 보관함은 바꾸거나 옮길 수 없습니다.', at);
      if (this.areas.has(c.parentId)) stop(`보관함에 든 채널은 channel.restore로 되살린 뒤에 바꿀 수 있습니다: ${id}`, at);
      return c;
    });
  }
  /** The category something new goes into; null: into none. */
  parent(id) {
    if (id == null) return null;
    const [c] = this.open([id], 'parentId');
    if (!isCategory(c)) stop('카테고리가 아닌 채널 안에는 넣을 수 없습니다.', 'parentId');
    return c;
  }
  room(type, parentId, more = 1) {
    const full = noRoom(this.channels, type, parentId, more);
    if (full) stop({ channels: `한 서버에는 채널을 ${LIMITS.channels}개까지 만들 수 있습니다.`, categories: `한 서버에는 카테고리를 ${LIMITS.categories}개까지 만들 수 있습니다.`, perCategory: `한 카테고리에는 채널을 ${LIMITS.perCategory}개까지 넣을 수 있습니다.` }[full]);
  }
  /** As the editor makes one (`add` in Editor.tsx): with the permissions of its category, or it would stand open in a private one. */
  add({ parent = null, permissionOverwrites, ...channel }) {
    this.room(channel.type, parent?.id);
    const rows = copy(parent?.permissionOverwrites ?? []);
    for (const o of permissionOverwrites ?? []) {
      const row = rows.find((x) => x.id === o.id);
      if (row) { row.deny = [...new Set([...row.deny, ...o.deny])]; row.allow = [...new Set([...row.allow, ...o.allow])].filter((p) => !row.deny.includes(p)); } else rows.push(copy(o));
    }
    this.channels = arrange([...this.channels, { ...channel, position: this.channels.length, parentId: parent?.id, permissionOverwrites: rows }]);
    this.made.push(channel.id);
  }
  /** Rows given for a channel, or to one: only for whom there is, and only what a channel can say. */
  row(o, at) {
    if (o.type === 'role' ? !this.roles.some((r) => r.id === o.id) : !isDiscords(o.id)) stop(`설계에 없는 ${o.type === 'role' ? '역할' : '멤버'}입니다: ${o.id}`, at, 'E_NOT_FOUND');
    this.says(o.allow, o.deny, at);
  }
  says(allow, deny, at) {
    const wide = [...allow, ...deny].filter((p) => !IN_CHANNELS.has(p)), both = allow.filter((p) => deny.includes(p));
    if (wide.length) stop(`채널에서는 정할 수 없는, 서버 전체의 권한입니다: ${wide.join(', ')}`, at);
    if (both.length) stop(`같은 권한을 두 번 적었습니다: ${both.join(', ')}`, at);
  }
  /** Changes the rows of channels, @everyone first as in the panel (overwrites.ts). */
  rows(ids, change) {
    const before = this.channels;
    this.channels = changeChannels(before, ids, (c) => {
      return { permissionOverwrites: change(everyoneFirst(c.permissionOverwrites ?? []), c) };
    });
    const asked = new Set(ids), n = this.channels.filter((c, i) => c !== before[i] && !asked.has(c.id)).length;
    if (n) this.note(`카테고리와 권한이 같던 채널 ${n}개도 함께 바뀌었습니다.`);
  }

  /** How the roles stood when the list began: what may not be touched stays so while it is worked off. */
  get locks() { return (this.locked ??= locksOf(this.roles, this.around)); }
  barred() { const no = [...this.locks.values()].find((l) => l === 'iMayNot' || l === 'botMayNot'); if (no) stop(LOCKED[no]); }
  role(id, at) {
    const r = this.roles.find((x) => x.id === id);
    if (!r) stop(`설계에 없는 역할입니다: ${id}`, at, 'E_NOT_FOUND');
    return r;
  }
  freeRole(id, at) {
    const r = this.role(id, at);
    if (this.locks.has(id)) stop(LOCKED[this.locks.get(id)], at);
    return r;
  }
  /** Puts the roles in this order, highest first. */
  order(list, at) {
    const next = renumberRoles([...list.filter((r) => !isEveryone(r)), ...list.filter(isEveryone)]);
    if (!stands(rolesInOrder(this.roles), next, this.locks)) stop('봇이나 나보다 위에 있는 역할 사이로는 옮길 수 없습니다.', at);
    this.roles = next;
  }
}
const everyoneFirst = (rows) => (rows[0]?.id === EVERYONE ? rows : [rows.find((o) => o.id === EVERYONE) ?? { id: EVERYONE, type: 'role', allow: [], deny: [] }, ...rows.filter((o) => o.id !== EVERYONE)]);
const without = (names, gone) => names.filter((p) => !gone.includes(p));

/** @type {Record<string, (w: Work, a: any) => void>} */
const DO = {
  'channel.add'(w, { do: _, id, name: raw, type, parentId, permissionOverwrites, ...settings }) {
    if (id && w.isTaken(id)) stop('설계에서 이미 쓰고 있는 번호입니다.', 'id');
    orStop(kindFault(type, w.around), 'type');
    if (type === 'category' && parentId) stop('카테고리는 다른 카테고리 안에 넣을 수 없습니다.', 'parentId');
    const { name, why } = channelNameOf(raw, type), parent = w.parent(parentId);
    orStop(why, 'name');
    for (const [k, v] of Object.entries(settings)) orStop(settingFault(k, v, type, w.around), k);
    for (const [i, o] of (permissionOverwrites ?? []).entries()) w.row(o, `permissionOverwrites[${i}]`);
    if (settings.topic !== undefined) settings.topic = settings.topic.trim();
    w.add({ ...Object.fromEntries(Object.entries(settings).filter(([k, v]) => v || !['topic', 'nsfw', 'rateLimitPerUser', 'userLimit'].includes(k))), id: id ?? w.newId('c'), name, type, parent, permissionOverwrites });
  },
  'channel.set'(w, { do: _, channels, name: raw, type, ...settings }) {
    if (raw === undefined && type === undefined && !Object.keys(settings).length) stop('바꿀 값을 하나는 적어야 합니다.');
    if (raw !== undefined && channels.length > 1) stop('이름은 채널 하나에만 정할 수 있습니다.', 'name');
    const updates = new Map(w.open(channels).map((c) => {
      const kind = type ?? c.type, patch = { ...settings };
      if (type !== undefined && type !== c.type) {
        if (!SWITCH.includes(c.type)) stop(`글 채널과 공지 채널만 서로 바꿀 수 있습니다: ${c.id}`, 'type');
        orStop(kindFault(type, w.around), 'type');
        patch.type = type;
      }
      for (const [k, v] of Object.entries(settings)) if (!CHANNEL_FIELDS[k](c[k], v) || !FITS[k].includes(kind)) orStop(settingFault(k, v, kind, w.around), k);
      if (raw !== undefined) { const { name, why } = channelNameOf(raw, kind); orStop(why, 'name'); patch.name = name; }
      return [c.id, patch];
    }));
    w.channels = changeChannels(w.channels, channels, (c) => updates.get(c.id));
  },
  'channel.move'(w, { channels, target: to, where }) {
    const moving = w.open(channels), [target] = w.open([to], 'target'), categories = moving.filter(isCategory).length;
    if (channels.includes(to)) stop('옮길 것과 기준이 같습니다.', 'target');
    if (categories && categories < moving.length) stop('카테고리와 채널은 따로 옮겨야 합니다.', 'channels');
    if (where === 'inside' && (categories || !isCategory(target))) stop(categories ? '카테고리는 다른 카테고리 안에 넣을 수 없습니다.' : '카테고리 안에만 넣을 수 있습니다.', 'where');
    const next = moveChannels(w.channels, channels, to, where), count = (list) => { const n = new Map(); for (const c of list) if (c.parentId) n.set(c.parentId, (n.get(c.parentId) ?? 0) + 1); return n; };
    if (next === w.channels) { w.note('이미 그 자리에 있습니다. 음성 채널은 늘 글 채널보다 아래에 있습니다.'); return; }
    const was = count(w.channels);
    for (const [id, n] of count(next)) if (n > LIMITS.perCategory && n > (was.get(id) ?? 0)) stop(`한 카테고리에는 채널을 ${LIMITS.perCategory}개까지 넣을 수 있습니다.`, 'target');
    // "Before a category" is the end of the one above it, and that may be the archive.
    const ids = new Set(channels);
    if (next.some((c) => ids.has(c.id) && w.areas.has(c.parentId))) stop('그 자리는 DIStudio 보관함 안입니다. 다른 기준을 적어 주세요.', 'target');
    w.channels = next;
  },
  'channel.archive'(w, { channels }) {
    const area = w.around.archive;
    if (!area || !w.areas.has(area)) stop('이 서버에는 DIStudio 보관함이 없습니다. archive.setup으로 만들 수 있습니다.');
    const going = w.open(channels);
    if (going.some(isCategory)) stop('카테고리는 보관할 수 없습니다. 안의 채널만 보관하고, 카테고리를 없애려면 channel.delete를 씁니다.', 'channels');
    if (going.some((c) => c.name === LOG)) stop('DIStudio가 기록을 적는 채널은 옮길 수 없습니다.', 'channels');
    const { channels: next, left } = archiveChannels(w.channels, channels, area);
    // The editor takes these out of the design. Here that would mean deleting them.
    if (left.length) stop(`보관함에는 채널이 ${LIMITS.perCategory}개까지 들어갑니다. ${left.length}개가 들어갈 자리가 없습니다.`, 'channels');
    w.channels = next;
  },
  'channel.restore'(w, { channels }) {
    for (const id of channels) {
      const c = w.channel(id, 'channels');
      if (!w.areas.has(c.parentId)) stop(`보관함에 든 채널이 아닙니다: ${id}`, 'channels');
      if (c.name === LOG) stop('DIStudio가 기록을 적는 채널은 옮길 수 없습니다.', 'channels');
    }
    const categories = w.channels.filter(isCategory), made = [];
    const { channels: next, unknown, full } = restoreChannels(w.channels, channels, '복구된 카테고리', (kind) => { const id = w.newId(kind); made.push(id); return id; });
    if (full) stop(`있던 카테고리가 가득 차 ${full}개를 되살릴 수 없습니다.`, 'channels');
    if (made.length && categories.length + made.length > LIMITS.categories) stop(`한 서버에는 카테고리를 ${LIMITS.categories}개까지 만들 수 있습니다.`);
    if (next.length > LIMITS.channels) stop(`한 서버에는 채널을 ${LIMITS.channels}개까지 만들 수 있습니다.`);
    w.channels = next; w.made.push(...made);
    if (made.length) w.note(`있던 카테고리가 없어서 ${made.length}개를 다시 만들었습니다.`);
    if (unknown) w.note(`${unknown}개는 있던 자리와 권한을 몰라 카테고리 밖에 감춘 채로 두었습니다.`);
  },
  'channel.delete'(w, { channels }) {
    const going = w.open(channels), gone = new Set(channels);
    if (going.some((c) => c.name === LOG)) stop('DIStudio가 기록을 적는 채널은 지울 수 없습니다.', 'channels');
    const left = w.channels.filter((c) => c.parentId && gone.has(c.parentId) && !gone.has(c.id)).length;
    w.channels = removeChannels(w.channels, channels);
    if (left) w.note(`없어지는 카테고리에 있던 채널 ${left}개는 남아서 카테고리 밖으로 나옵니다.`);
  },
  'permission.set'(w, { channels, who, type, allow, deny, clear }) {
    const rowsFor = w.open(channels).map((c) => c.permissionOverwrites?.find((o) => o.id === who)), named = [...allow, ...deny, ...clear];
    if (!named.length) stop('켜거나 끄거나 되돌릴 권한을 하나는 적어야 합니다.');
    w.says(allow, deny, 'allow');
    const twice = clear.filter((p) => allow.includes(p) || deny.includes(p));
    if (twice.length) stop(`같은 권한을 두 번 적었습니다: ${twice.join(', ')}`, 'clear');
    // Whoever is in a row already is what it says there. A row of somebody who is gone may be changed, but is given to no other channel.
    const kind = rowsFor.find(Boolean)?.type ?? (who === EVERYONE ? 'role' : type);
    if (!rowsFor.every(Boolean)) w.row({ id: who, type: kind, allow, deny }, 'who');
    w.rows(channels, (rows) => {
      const said = (o) => ({ ...o, allow: [...without(o.allow, named), ...allow], deny: [...without(o.deny, named), ...deny] });
      return rows.some((o) => o.id === who) ? rows.map((o) => (o.id === who ? said(o) : o)) : [...rows, said({ id: who, type: kind, allow: [], deny: [] })];
    });
  },
  'permission.remove'(w, { channels, who }) {
    if (who === EVERYONE) stop('@everyone의 줄은 늘 있습니다. permission.set의 clear로 되돌립니다.', 'who');
    const n = w.open(channels).filter((c) => c.permissionOverwrites?.some((o) => o.id === who)).length;
    if (!n) stop(`이 채널들에는 그 권한 줄이 없습니다: ${who}`, 'who', 'E_NOT_FOUND');
    w.rows(channels, (rows) => rows.filter((o) => o.id !== who));
  },
  'permission.private'(w, { channels, on }) { w.open(channels); w.rows(channels, (rows) => withPrivacy(rows, on)); },
  'permission.follow'(w, { channels }) {
    for (const c of w.open(channels)) if (!c.parentId) stop(`카테고리 안에 있는 채널이 아닙니다: ${c.id}`, 'channels');
    const above = new Map(w.channels.filter(isCategory).map((c) => [c.id, c.permissionOverwrites ?? []]));
    w.rows(channels, (_, c) => copy(everyoneFirst(above.get(c.parentId))));
  },
  'role.add'(w, { do: _, id, name: raw, above, permissions, ...look }) {
    w.barred();
    if (id && w.isTaken(id)) stop('설계에서 이미 쓰고 있는 번호입니다.', 'id');
    if (w.roles.length >= ROLES_MAX) stop(`한 서버에는 역할을 ${ROLES_MAX}개까지 만들 수 있습니다.`);
    const { name, why } = roleNameOf(raw);
    orStop(why, 'name'); orStop(giveFault(permissions, w.around), 'permissions');
    const fresh = { id: id ?? w.newId('r'), name, color: NO_COLOR, hoist: false, mentionable: false, permissions, position: 1, ...inLowerCase(look) };
    for (const k of Object.keys(look)) orStop(lookFault(k, fresh, w.around), k);
    const all = rolesInOrder(w.roles), at = above === undefined ? -1 : all.indexOf(w.role(above, 'above'));
    // At the bottom, where Discord makes it too.
    w.order(at < 0 ? [...all, fresh] : [...all.slice(0, at), fresh, ...all.slice(at)], 'above');
    w.made.push(fresh.id);
  },
  'role.set'(w, { do: _, role: id, name: raw, allow, deny, ...look }) {
    if (raw === undefined && !allow.length && !deny.length && !Object.keys(look).length) stop('바꿀 값을 하나는 적어야 합니다.');
    const r = w.freeRole(id, 'role'), both = allow.filter((p) => deny.includes(p)), next = { ...r, ...inLowerCase(look) };
    if (id === EVERYONE && (raw !== undefined || Object.keys(look).length)) stop('@everyone은 권한만 바꿀 수 있습니다.', 'role');
    if (both.length) stop(`같은 권한을 두 번 적었습니다: ${both.join(', ')}`, 'allow');
    if (raw !== undefined) { const { name, why } = roleNameOf(raw); orStop(why, 'name'); next.name = name; }
    // A holographic role has fixed colours: another one makes it a plain one (DisplayTab.tsx, `setColor`).
    if (look.color && r.tertiaryColor && look.secondaryColor === undefined && look.tertiaryColor === undefined) Object.assign(next, { secondaryColor: null, tertiaryColor: null });
    for (const k of Object.keys(look)) if (!ROLE_FIELDS[k](r[k], next[k])) orStop(lookFault(k, next, w.around), k);
    const fresh = allow.filter((p) => !r.permissions.includes(p));
    orStop(giveFault(fresh, w.around), 'allow');
    next.permissions = [...without(r.permissions, deny), ...fresh];
    w.roles = rolesInOrder(w.roles).map((x) => (x.id === id ? next : x));
  },
  'role.move'(w, { role: id, target: to, where }) {
    if (id === EVERYONE) stop('@everyone은 늘 맨 아래에 있습니다.', 'role');
    const r = w.freeRole(id, 'role'), target = w.role(to, 'target');
    if (id === to) stop('옮길 것과 기준이 같습니다.', 'target');
    if (to === EVERYONE && where === 'below') stop('@everyone은 늘 맨 아래에 있습니다.', 'where');
    const rest = rolesInOrder(w.roles).filter((x) => x.id !== id), at = rest.indexOf(target) + (where === 'below' ? 1 : 0);
    w.order([...rest.slice(0, at), r, ...rest.slice(at)], 'target');
  },
  'role.delete'(w, { roles }) {
    for (const id of roles) { w.freeRole(id, 'roles'); if (id === EVERYONE) stop('@everyone은 지울 수 없습니다.', 'roles'); }
    w.roles = rolesInOrder(w.roles).filter((r) => !roles.includes(r.id));
  },
  'look.around'(w, { channels, before: pre, after: suf }) {
    if (w.open(channels).some((c) => !isCategory(c))) stop('이름을 두르는 꾸미기는 카테고리에만 합니다.', 'channels');
    dressed(w, aroundNames(w.channels, new Set(channels), { pre, suf }, w.marks), [pre], [suf]);
  },
  'look.tree'(w, { channels, top, middle: mid, bottom: bot }) {
    if (w.open(channels).some((c) => !isCategory(c))) stop('안의 채널을 가지로 꾸밀 카테고리를 적어야 합니다.', 'channels');
    dressed(w, treeNames(w.channels, new Set(channels), { top, mid, bot }, w.marks), [top, mid, bot]);
  },
  'look.plain'(w, { channels }) { const ids = new Set(channels); w.open(channels); dressed(w, plainNames(w.channels, (c) => ids.has(c.id), w.marks)); },
  'look.line'(w, { symbol, times, parentId }) {
    const { position: _, ...line } = separatorChannel(symbol, times, []);
    if (!line.name || CONTROL.test(line.name)) stop('디스코드가 채널 이름으로 받지 않는 글자입니다.', 'symbol');
    w.add({ ...line, id: w.newId('c'), parent: w.parent(parentId) });
  },
};
const inLowerCase = (look) => Object.fromEntries(Object.entries(look).map(([k, v]) => [k, /color$/i.test(k) && v ? v.toLowerCase() : v]));
/** Writes the names, and remembers the symbols as utils/decoration.ts does: a second round in this list tells them from the name. */
function dressed(w, names, pre = [], suf = []) {
  if ([...pre, ...suf].some((m) => CONTROL.test(m))) stop('이름에 줄바꿈이나 보이지 않는 제어 글자를 쓸 수 없습니다.');
  if ([...names.values()].some(isArchiveName)) stop('DIStudio 보관함의 이름은 다른 카테고리에 쓸 수 없습니다.', 'channels');
  if (!names.size) w.note('이름이 이미 그렇습니다.');
  w.channels = rename(w.channels, names);
  const marks = (list) => list.map((m) => m.trim()).filter((s) => s && !/[\p{L}\p{N}]/u.test(s.replaceAll('ㆍ', '')));
  w.marks = { pre: [...marks(pre), ...w.marks.pre], suf: [...marks(suf), ...w.marks.suf] };
}

/**
 * @param {import('./editor-model.mjs').Design} design  with its places in order, as cleanDesign gives it
 * @param {any[]} actions  as core/features/design.mjs describes them
 * @param {Around} [around]
 * @returns {{ design: any, made: { id: string, what: 'channel' | 'role', name: string }[], notes: string[] }}
 * @throws {import('./errors.mjs').Refusal}  the first act that cannot be done: `details.action` is its number in the list, from 0
 */
export function applyActions(design, actions, around = {}) {
  const w = new Work(design, around), notes = [];
  actions.forEach((a, i) => {
    w.notes = [];
    try { DO[a.do](w, a); } catch (e) {
      if (!(e instanceof Stop)) throw e;
      const where = `actions[${i}]${e.at && `.${e.at}`}`;
      throw refusal(e.code, { message: `${i + 1}번째 할 일(${a.do})을 할 수 없어서 아무것도 바꾸지 않았습니다. ${e.why}`, next: `고칠 곳은 ${where}입니다. 고친 뒤 할 일을 모두 다시 보내세요.`, details: { action: i, problems: [{ path: where, message: e.why }] } });
    }
    if (w.notes.length) notes.push(`${i + 1}번째 할 일(${a.do}): ${w.notes.join(' ')}`);
  });
  const next = { channels: arrange(w.channels), roles: w.roles }, named = new Map([...next.channels.map((c) => [c.id, ['channel', c.name]]), ...next.roles.map((r) => [r.id, ['role', r.name]])]);
  return { design: next, made: w.made.filter((id) => named.has(id)).map((id) => ({ id, what: named.get(id)[0], name: named.get(id)[1] })), notes };
}

// ── a whole design ──
/**
 * A design that somebody drew by himself, in the place of `prior`: what the draft is on the server of now. It is laid
 * over the server field by field (`base`: what the draft was made from), so that nobody else's work goes. What it leaves
 * out goes to the archive when it is a channel and there is one; anything else has to be named in `deletes`.
 * @param {{ base: any, live: any, prior: any }} from @param {any} given @param {string[]} deletes @param {Around} around @param {string} [guildId]
 * @returns {{ design: any, archived: number }} @throws {import('./errors.mjs').Refusal}
 */
export function takeDesign({ base, live, prior }, given, deletes, around, guildId) {
  const problems = [], say = (path, message) => { if (problems.length < 20) problems.push({ path, message }); };
  const done = () => { if (problems.length) throw refusal('E_BAD_PARAMS', { details: { problems } }); };
  const own = (id) => (id === guildId ? EVERYONE : id), seen = new Set(), known = new Map([...base.channels, ...base.roles, ...live.channels, ...live.roles, ...prior.channels, ...prior.roles].map((x) => [x.id, x]));
  const mine = new Map([...prior.channels, ...prior.roles].map((x) => [x.id, x]));
  const areas = new Set(prior.channels.filter((c) => isCategory(c) && (c.id === around.archive || isArchiveName(c.name))).map((c) => c.id));
  const once = (id, path) => { if (seen.has(id)) say(path, `같은 번호가 두 번 들어 있습니다: ${id}`); seen.add(id); if (isDiscords(id) && !known.has(id)) say(path, `이 서버에 없는 번호입니다: ${id}`); };
  const categories = new Set(given.channels.filter(isCategory).map((c) => c.id)), people = new Set([...given.roles.map((r) => own(r.id)), ...live.roles.map((r) => r.id), ...base.roles.map((r) => r.id)]);

  const channels = given.channels.map((c, i) => {
    const path = `design.channels[${i}]`, was = mine.get(c.id) ?? known.get(c.id), next = { ...c };
    once(c.id, `${path}.id`);
    if (was && !was.type) say(`${path}.id`, `채널이 아닌 것의 번호입니다: ${c.id}`);
    if (c.parentId && !isCategory(c) && !categories.has(c.parentId) && c.parentId !== was?.parentId) say(`${path}.parentId`, '설계에 없는 카테고리입니다.');
    if (was?.type && was.type !== c.type && !(SWITCH.includes(was.type) && SWITCH.includes(c.type))) say(`${path}.type`, '글 채널과 공지 채널만 서로 바꿀 수 있습니다.');
    if (was?.type !== c.type) { const why = kindFault(c.type, around); if (why) say(`${path}.type`, why); }
    if (c.name !== was?.name) { const { name, why } = channelNameOf(c.name, c.type); if (why) say(`${path}.name`, why); else next.name = name; }
    for (const k of Object.keys(CHANNEL_SETTINGS)) if (c[k] !== undefined && !CHANNEL_FIELDS[k](was?.[k], c[k])) { const why = settingFault(k, c[k], c.type, around); if (why) say(`${path}.${k}`, why); }
    if (c.permissionOverwrites && !sameOverwrites(was?.permissionOverwrites, c.permissionOverwrites)) for (const [k, o] of c.permissionOverwrites.entries()) {
      const had = was?.permissionOverwrites?.find((x) => x.id === own(o.id)), wide = [...o.allow, ...o.deny].filter((p) => !IN_CHANNELS.has(p) && !had?.allow.includes(p) && !had?.deny.includes(p));
      if (wide.length) say(`${path}.permissionOverwrites[${k}]`, `채널에서는 정할 수 없는, 서버 전체의 권한입니다: ${wide.join(', ')}`);
      if (!had && (o.type === 'role' ? !people.has(own(o.id)) : !isDiscords(o.id))) say(`${path}.permissionOverwrites[${k}].id`, `설계에 없는 ${o.type === 'role' ? '역할' : '멤버'}입니다: ${o.id}`);
    }
    const there = areas.has(c.parentId), wasThere = areas.has(was?.parentId);
    if (wasThere && !there && was.name === LOG) say(`${path}.parentId`, 'DIStudio가 기록을 적는 채널은 옮길 수 없습니다.');
    if (areas.has(c.id) || (there && wasThere)) { if (Object.keys(CHANNEL_FIELDS).some((f) => c[f] !== undefined && !CHANNEL_FIELDS[f](was[f], f === 'permissionOverwrites' ? c[f].map((o) => ({ ...o, id: own(o.id) })) : c[f]))) say(path, '보관함과 그 안의 채널은 바꿀 수 없습니다. 되살리기만 됩니다.'); }
    else if (there && (!c.archived || !isPrivate(c))) say(`${path}.parentId`, '채널을 보관하려면 설계에서 빼거나 channel.archive를 씁니다.');
    // cleanDesign puts the rows a channel had under their names, but not those of the category it was in.
    if (c.archived?.parentOverwrites) next.archived = { ...c.archived, parentOverwrites: c.archived.parentOverwrites.map((o) => ({ ...o, id: own(o.id) })) };
    return next;
  });
  const roles = given.roles.map((r, i) => {
    const path = `design.roles[${i}]`, was = known.get(own(r.id)), { managed: _m, people: _p, iconUrl: _i, ...rest } = r;
    once(own(r.id), `${path}.id`);
    if (was?.type) say(`${path}.id`, `역할이 아닌 것의 번호입니다: ${r.id}`);
    if (own(r.id) !== EVERYONE && r.name !== was?.name) { const { name, why } = roleNameOf(r.name); if (why) say(`${path}.name`, why); else rest.name = name; }
    return { ...rest, ...inLowerCase(Object.fromEntries(Object.entries(rest).filter(([k]) => /color$/i.test(k)))), ...(was?.managed && { managed: true }) };
  });
  done(); // what follows takes each id for one thing

  // Laid over the server: what came there since stays, what went there is gone here too.
  const next = rebase(base, cleanDesign({ channels, roles }, guildId), live), gone = new Set(deletes);
  const sent = new Set([...channels, ...roles].map((x) => own(x.id)));
  for (const [i, id] of deletes.entries()) {
    const it = mine.get(id), path = `deletes[${i}]`;
    if (!it) say(path, `초안에 없는 번호입니다: ${id}`);
    else if (sent.has(id)) say(path, `설계에도 들어 있습니다: ${id}`);
    else if (id === EVERYONE || (it.type && (areas.has(id) || areas.has(it.parentId) || it.name === LOG))) say(path, `보관함과 그 안의 채널, everyone은 지울 수 없습니다: ${id}`);
  }
  next.channels = next.channels.filter((c) => !gone.has(c.id)); next.roles = next.roles.filter((r) => !gone.has(r.id));
  const has = new Set([...next.channels, ...next.roles].map((x) => x.id)), missing = [...prior.channels, ...prior.roles].filter((x) => !has.has(x.id) && !gone.has(x.id));
  const kept = around.archive && areas.has(around.archive) ? missing.filter((x) => x.type && !isCategory(x) && !areas.has(x.parentId) && x.name !== LOG) : [];
  for (const x of missing.filter((m) => !kept.includes(m)).slice(0, 20)) say('design', x.id === EVERYONE ? 'everyone 역할은 꼭 들어 있어야 합니다.' : `설계에서 빠졌습니다: ${x.id}. ${x.type && (areas.has(x.id) || areas.has(x.parentId)) ? '보관함과 그 안의 것은 뺄 수 없습니다.' : '지우려는 것이면 deletes에도 적습니다.'}`);
  if (kept.length) {
    const { channels: all, left } = archiveChannels(prior.channels, kept.map((c) => c.id), around.archive), ids = new Set(kept.map((c) => c.id));
    if (left.length || next.channels.filter((c) => c.parentId === around.archive).length + kept.length > LIMITS.perCategory) say('design', `설계에서 빠진 채널 ${kept.length}개가 들어갈 자리가 보관함에 없습니다. 지우려는 것이면 deletes에 적습니다.`);
    next.channels = [...next.channels, ...all.filter((c) => ids.has(c.id)).map((c, i) => ({ ...c, position: 10_000 + i }))];
  }

  const locks = locksOf(prior.roles, around), before = rolesInOrder(prior.roles);
  if (next.channels.length > LIMITS.channels) say('design.channels', `한 서버에는 채널을 ${LIMITS.channels}개까지 만들 수 있습니다.`);
  if (next.roles.length > Math.max(ROLES_MAX, prior.roles.length)) say('design.roles', `한 서버에는 역할을 ${ROLES_MAX}개까지 만들 수 있습니다.`);
  for (const r of next.roles) {
    const was = mine.get(r.id), path = `design.roles[${given.roles.findIndex((x) => own(x.id) === r.id)}]`;
    const changed = Object.keys(ROLE_FIELDS).filter((f) => r[f] !== undefined && !ROLE_FIELDS[f](was?.[f], r[f])), bar = [...locks.values()].find((l) => l === 'iMayNot' || l === 'botMayNot');
    if (was ? changed.length && locks.has(r.id) : bar) { say(path, LOCKED[was ? locks.get(r.id) : bar]); continue; }
    if (r.id === EVERYONE && changed.some((f) => f !== 'permissions')) say(path, '@everyone은 권한만 바꿀 수 있습니다.');
    const why = giveFault((r.permissions ?? []).filter((p) => !was?.permissions.includes(p)), around);
    if (why) say(`${path}.permissions`, why);
    for (const f of changed.filter((k) => Object.hasOwn(ROLE_SETTINGS, k))) { const no = lookFault(f, r, around); if (no) say(`${path}.${f}`, no); }
  }
  for (const r of prior.roles) if (gone.has(r.id) && locks.has(r.id)) say('deletes', LOCKED[locks.get(r.id)]);
  if (!stands(before, rolesInOrder(next.roles), locks)) say('design.roles', '봇이나 나보다 위에 있는 역할은 그 차례 그대로 있어야 합니다.');
  done();
  return { design: { channels: arrange(next.channels), roles: next.roles }, archived: kept.length };
}

// ── a template ──
/** What strangers have stored, as far as it can be a design: a setting that is none is left out. @param {any} template */
export function sound({ channels, roles }) {
  const named = (list) => list.map((x, i) => ({ ...x, name: cut(x.name.toWellFormed().replace(/\p{Cc}/gu, '')).trim(), position: Number.isFinite(x.position) ? x.position : i })).filter((x) => x.name);
  const fitting = (x, fields) => Object.fromEntries(Object.entries(x).filter(([k, v]) => !Object.hasOwn(fields, k) || !readValue(fields[k], v).problems.length));
  return {
    channels: named(channels).map((c) => ({ ...fitting(c, CHANNEL_SETTINGS), type: TYPES.includes(c.type) ? c.type : 'text', permissionOverwrites: c.permissionOverwrites?.map((o) => ({ ...o, allow: o.allow.filter((p) => IN_CHANNELS.has(p)), deny: o.deny.filter((p) => IN_CHANNELS.has(p)) })) })),
    roles: named(roles).map((r) => ({ hoist: false, mentionable: false, color: NO_COLOR, ...fitting(r, ROLE_SETTINGS) })),
  };
}
/**
 * A template in the design, as the web puts one there (`takeTemplate` in Editor.tsx). The web leaves what the template
 * does not know out of the design and does not delete it either, unless that is switched on when applying. Here a design
 * without a thing means that it goes, so everything the archive does not take stays in the design as it was.
 * @param {any} design @param {any} data  what is stored of the template @param {string[]} wanted  keys of wishes @param {Around} around
 * @returns {{ design: any, added: number, kept: number, left: number, closed: number, wishes: any[] }}
 */
export function takeTemplate(design, data, wanted, around) {
  const { closed: unclear, ...raw } = fromTemplate(data, around.newId ?? usualId), template = sound(cleanDesign(raw)), usable = readTemplate(template);
  if (!usable) throw refusal('E_BAD_PARAMS', { message: '쓸 수 있는 채널이 없는 템플릿입니다.', next: '다른 템플릿을 고르세요.', details: { problems: [{ path: 'template', message: '쓸 수 있는 채널이 없는 템플릿입니다.' }] } });
  const { left: _left, closed, wishes, ...put } = putTemplate(design, template, around.archive ?? null, new Set(locksOf(design.roles, around).keys()));
  const strange = wanted.filter((k) => !wishes.some((w) => w.key === k));
  if (strange.length) throw refusal('E_BAD_PARAMS', { details: { problems: strange.slice(0, 20).map((k) => ({ path: 'wishes', message: `이 템플릿에 없는 이름입니다: ${k.slice(0, 80)}` })) } });

  const had = new Set([...design.channels, ...design.roles].map((x) => x.id)), next = takeWishes(put, wishes, new Set(wanted)), has = new Set([...next.channels, ...next.roles].map((x) => x.id));
  const area = (c) => c.id === around.archive || c.parentId === around.archive, stay = design.channels.filter((c) => !has.has(c.id)), n = LIMITS.channels * 2;
  const channels = arrange([...next.channels.map((c) => (area(c) ? { ...c, position: c.position + 2 * n } : c)), ...stay.map((c) => ({ ...c, position: c.position + n }))]);
  // Those that are here keep their order; what is new comes below them.
  const now = new Map(next.roles.map((r) => [r.id, r])), here = roleOrder(design.roles).map((id) => now.get(id) ?? design.roles.find((r) => r.id === id));
  const others = design.roles.filter((r) => !has.has(r.id)).length, roles = renumberRoles([...here, ...rolesInOrder(next.roles).filter((r) => !had.has(r.id) && !isEveryone(r)), ...next.roles.filter(isEveryone)]);
  for (const [what, list, most] of [['채널', channels, LIMITS.channels], ['역할', roles, ROLES_MAX]]) if (list.length > most && list.length > design[what === '채널' ? 'channels' : 'roles'].length) throw refusal('E_BAD_PARAMS', { message: `템플릿을 넣으면 ${what}이 ${most}개를 넘습니다.`, next: '쓰지 않는 것을 먼저 정리하거나 다른 템플릿을 고르세요.', details: { problems: [{ path: 'template', message: `${what} ${list.length}개` }] } });
  const added = [...channels, ...roles].filter((x) => !had.has(x.id)).length;
  return {
    design: { channels, roles }, added, kept: usable.channels.length + usable.roles.filter((r) => !isEveryone(r) && !r.managed).length - added,
    left: stay.length + others, closed: closed + unclear, wishes: wishes.filter((w) => !wanted.includes(w.key)),
  };
}
