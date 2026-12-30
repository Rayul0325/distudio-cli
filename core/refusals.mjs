/**
 * What the server says no with: the words for each answer of core/standing.mjs, and what is asked before somebody acts.
 * People and channels come in as plain values, permissions of a bitfield as a number in text ("1024").
 */
import { permissionNames } from './discord-values.mjs';
import { NEEDS, holds, inChannel, isHigher, judgeChannel, refuseAct } from './standing.mjs';

/** @typedef {import('./standing.mjs').Standing} Standing */
/** @typedef {import('./standing.mjs').Row} Row */

/** Refusal → code and Korean sentence (errors.json has the same in three languages). */
export const REFUSALS = {
  KICK_MEMBERS: ['guilds.needKick', '디스코드에서 「멤버 추방하기」 권한이 있어야 할 수 있습니다.'],
  BAN_MEMBERS: ['guilds.needBan', '디스코드에서 「멤버 차단하기」 권한이 있어야 할 수 있습니다.'],
  MODERATE_MEMBERS: ['guilds.needTimeout', '디스코드에서 「멤버 타임아웃」 권한이 있어야 할 수 있습니다.'],
  MANAGE_NICKNAMES: ['guilds.needNick', '디스코드에서 「별명 관리하기」 권한이 있어야 할 수 있습니다.'],
  MANAGE_ROLES: ['guilds.needRoles', '디스코드에서 「역할 관리하기」 권한이 있어야 할 수 있습니다.'],
  MANAGE_GUILD: ['guilds.needServer', '디스코드에서 「서버 관리하기」 권한이 있어야 할 수 있습니다.'],
  MANAGE_WEBHOOKS: ['guilds.needWebhooks', '디스코드에서 「웹후크 관리하기」 권한이 있어야 할 수 있습니다.'],
  CREATE_INSTANT_INVITE: ['guilds.needInvite', '디스코드에서 「초대 코드 만들기」 권한이 있어야 할 수 있습니다.'],
  CREATE_EVENTS: ['guilds.needCreateEvents', '디스코드에서 「이벤트 만들기」 권한이 있어야 할 수 있습니다.'],
  MANAGE_EVENTS: ['guilds.needEvents', '디스코드에서 「이벤트 관리하기」 권한이 있어야 할 수 있습니다.'],
  CREATE_GUILD_EXPRESSIONS: ['guilds.needCreateExpressions', '디스코드에서 「표현 생성하기」 권한이 있어야 할 수 있습니다.'],
  MANAGE_GUILD_EXPRESSIONS: ['guilds.needExpressions', '디스코드에서 「표현 관리하기」 권한이 있어야 할 수 있습니다.'],
  needChannels: ['guilds.needChannels', '디스코드에서 「채널 관리하기」 권한이 있어야 할 수 있습니다.'],
  rowsNeedRoles: ['guilds.rowsNeedRoles', '채널 권한을 바꾸려면 디스코드에서 「역할 관리하기」 권한이 있어야 합니다.'],
  rowsBeyondYou: ['guilds.rowsBeyondYou', '내게 없는 권한은 채널에서도 켜거나 끌 수 없습니다.'],
  targetIsOwner: ['guilds.targetIsOwner', '서버 주인에게는 할 수 없습니다.'],
  targetIsYou: ['guilds.targetIsYou', '나 자신에게는 할 수 없습니다.'],
  targetNotBelow: ['guilds.targetNotBelow', '내 가장 높은 역할보다 아래에 있는 멤버에게만 할 수 있습니다.'],
  roleManaged: ['guilds.roleManaged', '봇이나 연동이 관리하는 역할이라 바꿀 수 없습니다.'],
  roleNotBelow: ['guilds.roleNotBelow', '내 가장 높은 역할보다 아래에 있는 역할만 다룰 수 있습니다.'],
  roleBeyondYou: ['guilds.roleBeyondYou', '내게 없는 권한은 다른 사람에게 줄 수 없습니다.'],
  notInServer: ['guilds.notInServer', '이 서버의 멤버만 할 수 있습니다.'],
  targetGone: ['guilds.targetGone', '이 멤버는 이미 서버에 없습니다.'],
  roleGone: ['guilds.roleGone', '이 역할은 이미 없습니다.'],
  notHere: ['guilds.notOfThisServer', '이 서버에 없는 채널이나 역할, 멤버가 들어 있습니다. 새로고침한 뒤 다시 해 주세요.'],
  unknown: ['guilds.standingUnknown', '누가 누구보다 위인지 확인하지 못해서 하지 않았습니다. 잠시 뒤에 다시 시도해 주세요.'],
};

/**
 * Somebody as the server knows him. `roles` are all he has, @everyone too when it is among them; `silencedUntil` is the end of a timeout.
 * @param {{ id: string, ownerId: string, everyoneId: string, everyone: string, roles: { id: string, position: number, permissions: string }[], silencedUntil?: number | null }} member
 * @param {number} now @returns {Standing & { roles: string[] }}
 */
export function standingFrom({ id, ownerId, everyoneId, everyone, roles, silencedUntil }, now) {
  const permissions = permissionNames([everyone, ...roles.map((r) => r.permissions)].reduce((all, p) => all | BigInt(p), 0n));
  // During a timeout Discord takes everything but looking away.
  const silenced = !permissions.includes('ADMINISTRATOR') && Number(silencedUntil ?? 0) > now;
  const top = roles.filter((r) => r.id !== everyoneId).reduce((best, r) => (!best || isHigher(r, best) ? r : best), null);
  return { id, isOwner: ownerId === id, permissions: silenced ? [] : permissions, top: top && { id: top.id, position: top.position }, roles: roles.map((r) => r.id) };
}

/** What a channel says about roles and members, by names. @param {{ id: unknown, allow?: any, deny?: any }[]} rows @returns {Row[]} */
export const namedRows = (rows) => rows.map((o) => ({ id: String(o.id), allow: permissionNames(o.allow), deny: permissionNames(o.deny) }));

/** The key in REFUSALS for an answer of core/standing.mjs: a missing permission is named after itself. @param {import('./standing.mjs').Act} act @param {string | null} no */
export const keyOf = (act, no) => (no === 'lacksPermission' ? NEEDS[act] : no);

/**
 * Why `who` may not do this to `target` (null: not in the server), as a key in REFUSALS, or null when he may.
 * @param {import('./standing.mjs').Act} act @param {Standing} who @param {Standing | null} target @returns {{ status: number, key: string } | null}
 */
export function refuseMember(act, who, target) {
  const no = refuseAct(act, who, target);
  if (no) return { status: 403, key: keyOf(act, no) };
  return !target && act !== 'ban' && act !== 'unban' ? { status: 404, key: 'targetGone' } : null;
}

/**
 * Does he have this permission: in the server, or in the channel these `rows` are of? With `inPlace` the first is asked
 * of the server, and this other one will do in the channel.
 * @param {Standing} who @param {string} permission @param {{ rows?: Row[] | null, everyone?: string, inPlace?: string }} [at]
 */
export function mayDo(who, permission, { rows = null, everyone, inPlace } = {}) {
  const here = rows ? inChannel(who, rows, everyone) : who;
  return inPlace ? holds(who, permission) || (!!rows && holds(here, inPlace)) : holds(here, permission);
}

/** Why he may not make, change or delete this channel, as a key in REFUSALS. @param {Standing} who @param {Parameters<typeof judgeChannel>[1]} channel */
export function refuseChannel(who, channel) {
  const { no, rows: kept } = judgeChannel(who, channel);
  return no === 'newNeedsRoles' ? 'rowsNeedRoles' : no === 'newBeyondYou' ? 'rowsBeyondYou' : no ?? kept;
}

const given = (ids) => [ids].flat(Infinity).filter((id) => id !== undefined && id !== null && id !== '').map(String);
/** Every id that must be one of this server, with what it is of. @param {{ channels?: any, roles?: any, members?: any }} ids @returns {['channels' | 'roles' | 'members', string][]} */
export const idsToCheck = ({ channels, roles, members }) => [...given(channels).map((id) => ['channels', id]), ...given(roles).map((id) => ['roles', id]), ...given(members).map((id) => ['members', id])];
/** Were all that are missing in it already? One deleted since must not stop another change. @param {string[]} missing @param {any} already */
export const allHeld = (missing, already) => { const held = new Set(given(already)); return missing.every((id) => held.has(id)); };
