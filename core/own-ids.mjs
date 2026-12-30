/**
 * Channels and roles named in a stored bot setting: which of them are of another server, and which roles it hands out.
 * `here` is what the server has of the ids that are asked about: { channels: ids, roles: ids }.
 */
const CHANNEL_KEYS = new Set(['targetCategoryId', 'categoryId', 'targetChannels', 'targetTextChannels', 'targetVoiceChannels']);
const ROLE_KEYS = new Set(['verifyRoleId', 'targetRoleId', 'roleId', 'role_id', 'addRoleIds', 'removeRoleIds', 'autoRoles', 'roleIds', 'supportRoleIds', 'adminRoles']);

/** Those of them that a feature gives to people, and that a button takes from them. The rest only counts or lets in. */
const GIVEN = new Set(['verifyRoleId', 'roleId', 'role_id', 'addRoleIds', 'autoRoles', 'roleIds']);
const TAKEN = new Set(['removeRoleIds']);

/** @param {any} config @returns {{ give: Set<string>, take: Set<string> }} */
export function rolesHanded(config) {
  const give = new Set(), take = new Set();
  const look = (value, into) => {
    if (Array.isArray(value)) return value.forEach((v) => look(v, into));
    if (value && typeof value === 'object') return Object.entries(value).forEach(([k, v]) => look(v, GIVEN.has(k) ? give : TAKEN.has(k) ? take : null));
    if (into && value != null && value !== '') into.add(String(value));
  };
  look(config, null);
  return { give, take };
}

/** The same config without these roles where it hands out or takes away. @param {any} config @param {(id: string, giving: boolean) => boolean} may */
export function withoutRoles(config, may) {
  const clean = (value, giving) => {
    if (Array.isArray(value)) return value.map((v) => clean(v, giving)).filter((v) => v !== undefined);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v, GIVEN.has(k) ? true : TAKEN.has(k) ? false : null) ?? (v == null ? v : '')]));
    return giving === null || value == null || value === '' || may(String(value), giving) ? value : undefined;
  };
  return clean(config, null);
}

/** The roles that are handed out or taken in it and were not before. @param {any} config @param {any} before @returns {{ give: string[], take: string[] }} */
export function newlyHanded(config, before) {
  const now = rolesHanded(config), had = rolesHanded(before);
  return { give: [...now.give].filter((id) => !had.give.has(id)), take: [...now.take].filter((id) => !had.take.has(id)) };
}

/** Every channel and role a config names, in the order it names them. @param {any} config @param {(kind: 'channels' | 'roles', id: unknown) => void} see */
function eachNamed(config, see) {
  const look = (value, kind) => {
    if (Array.isArray(value)) return value.forEach((v) => look(v, kind));
    if (value && typeof value === 'object') return Object.entries(value).forEach(([k, v]) => look(v, CHANNEL_KEYS.has(k) ? 'channels' : ROLE_KEYS.has(k) ? 'roles' : null));
    if (kind && value != null && value !== '') see(kind, value);
  };
  look(config, null);
}

/** What has to be looked for in the server before the two below can be asked. @param {any} config @returns {{ channels: unknown[], roles: unknown[] }} */
export function idsInSetting(config) {
  const ids = { channels: [], roles: [] };
  eachNamed(config, (kind, id) => ids[kind].push(id));
  return ids;
}

/** Every channel or role id in a config that is not this server's. @param {any} config @param {{ channels: string[], roles: string[] }} here @returns {string[]} */
export function foreignIds(config, here) {
  const found = new Set(), known = { channels: new Set(here.channels), roles: new Set(here.roles) }; // a backup may name one id a hundred thousand times
  eachNamed(config, (kind, id) => { if (!known[kind].has(id)) found.add(String(id)); });
  return [...found];
}

/**
 * Why this setting may not be saved, or null. Ids that were already stored are let through: a role deleted in
 * Discord must not keep somebody from switching the feature off, and the bot does not act on it any more.
 * `stored`: this very row exists. The assistant used to save rows without a channel ("_global"), and channels get deleted;
 * the bot goes on following both, so the first may be changed and either switched off. New ones are refused.
 * @param {{ channels: string[], roles: string[] } | null} here  null: the bot is not connected to the server
 * @param {string} channelId @param {any} config @param {any} [before] @param {{ stored?: boolean, on?: boolean }} [row]
 * @returns {[number, string, string] | null}
 */
export function notOurs(here, channelId, config, before, { stored = false, on = true } = {}) {
  if (!here) return [503, 'bot.serverNotReady', '봇이 이 서버에 연결되어 있지 않아 저장하지 못했습니다. 잠시 뒤 다시 해 주세요.'];
  if (!here.channels.includes(channelId) && !(stored && (!on || channelId === '_global'))) return [404, 'bot.channelGone', '디스코드에 이 채널이 없습니다. 새로고침해 주세요.'];
  const known = new Set(foreignIds(before, here));
  return foreignIds(config, here).some((id) => !known.has(id)) ? [400, 'bot.notInServer', '이 서버에 없는 채널이나 역할이 들어 있습니다. 설정에서 다시 골라 주세요.'] : null;
}
