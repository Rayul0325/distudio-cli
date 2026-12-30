/** What arrives as an order to change a server: refused as a whole, or cleaned so that the steps of core/apply.mjs can trust its shape. */
import { permissionList } from './discord-values.mjs';
import { areNames } from './permission-bits.mjs';

const refused = (code, message) => ({ refused: { status: 400, code, message } });
const badChannels = () => refused('guilds.channelsInvalid', '채널 배열 오류 (최대 500)');
const badRoles = () => refused('guilds.rolesInvalid', '역할 배열 오류 (최대 250)');

/** @param {Record<string, any>} body @param {string} guildId @returns {{ refused: { status: number, code: string, message: string } } | { order: import('./apply.d.mts').Order }} */
export function readOrder(body, guildId) {
  const { channels, roles, skipUnchanged, deleteChannelIds = [], deleteRoleIds = [], relative, seen, remake, yes } = body;

  if (!channels || !roles) return refused('guilds.channelsRolesRequired', 'channels와 roles 데이터가 필요합니다');
  // 입력 크기/권한 제한
  if (!Array.isArray(channels) || channels.length > 500) return badChannels();
  if (!Array.isArray(roles) || roles.length > 250) return badRoles();
  // Only what is named here is deleted. A channel that is merely missing from the list may be somebody else's new one.
  const ids = (v) => Array.isArray(v) && v.length <= 500 && v.every((x) => typeof x === 'string' && x);
  if (!ids(deleteChannelIds)) return badChannels();
  if (!ids(deleteRoleIds)) return badRoles();
  if (roles.some((r) => !r || typeof r !== 'object')) return badRoles();
  // SECURITY: a text such as "8" instead of a list used to pass the check below and still be applied. And what cannot be
  // read is not dropped: a role would lose what it may do, a channel would lose its lock.
  const readable = (v) => v == null || areNames(v) || (!Array.isArray(v) && permissionList(v) !== undefined);
  // SECURITY: @everyone is the role with the id of the server ("everyone" from the editor), whatever a role is called.
  const byOneName = (x) => (x.id === guildId ? { ...x, id: 'everyone' } : x);
  // A list with a name nobody knows is refused; what is no list of texts at all leaves the permissions of the role alone.
  const texts = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');
  if (roles.some((r) => texts(r.permissions) && !areNames(r.permissions))) return badRoles();
  // Left alone is not the same as not said: beside a `was` the permissions of now would be written again.
  const unread = roles.flatMap((r, n) => (r.permissions != null && (Array.isArray(r.permissions) ? !texts(r.permissions) : permissionList(r.permissions) === undefined) ? [n] : []));
  const cleanRoles = roles.map((r) => ({ ...byOneName(r), ...(r.permissions != null && { permissions: Array.isArray(r.permissions) && !texts(r.permissions) ? undefined : permissionList(r.permissions) }) }));
  const cleanChannels = [];
  for (const c of channels) {
    if (!c || typeof c !== 'object' || typeof c.id !== 'string') return badChannels();
    if (!Array.isArray(c.permissionOverwrites)) { cleanChannels.push(c); continue; }
    const rows = c.permissionOverwrites.filter((o) => typeof o?.id === 'string').map(byOneName);
    // Two rows for one role: which of them counts would be anybody's guess.
    if (rows.some((o) => !readable(o.allow) || !readable(o.deny)) || new Set(rows.map((o) => o.id)).size !== rows.length) return badChannels();
    cleanChannels.push({ ...c, permissionOverwrites: rows.map((o) => ({ ...o, allow: permissionList(o.allow), deny: permissionList(o.deny) })) });
  }

  // The second of two with the same id would undo the first, or make a channel twice.
  const twice = (list) => new Set(list.map((x) => x.id)).size !== list.length;
  if (twice(cleanChannels) || twice(cleanRoles.filter((r) => r.id != null))) return refused('guilds.sameTwice', '같은 채널이나 역할이 두 번 들어 있어 적용하지 않았습니다. 새로고침한 뒤 다시 해 주세요.');
  return { order: { channels: cleanChannels, roles: cleanRoles, unread, skipUnchanged, deleteChannelIds, deleteRoleIds, relative, seen, remake, yes } };
}
