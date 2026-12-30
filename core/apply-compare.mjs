/**
 * What an order asks for, held against what stands in the server. The server comes as core/apply.mjs is given it (the
 * `Picture` of core/apply.d.mts): plain values, permissions as numbers in text without a leading zero.
 */
import { buildRoleColors, convertPermissions, permissionsToString, unknownPermissionBits } from './discord-values.mjs';

export const CATEGORY = 4;

/** The known names only: bits this app has no name for are never changed here, so nobody has to answer for them. */
export const plainRole = (r) => ({ id: r.id, position: r.position, managed: !!r.managed, permissions: convertPermissions(r.permissions) });
export const plainRows = (channel) => (channel?.rows ?? []).map((o) => ({ id: o.id, allow: convertPermissions(o.allow), deny: convertPermissions(o.deny) }));

/** Forum tags and the default reaction as discord.js wants them. An emoji the editor was never told about is kept. */
export const toForumTags = (tags, live) => tags.map((t) => {
  const known = (live ?? []).find((x) => x.id === t.id);
  const emoji = t.emoji_id || t.emoji_name ? { id: t.emoji_id ?? null, name: t.emoji_name ?? null } : known?.emoji ?? null;
  return { ...(known && { id: t.id }), name: t.name, moderated: !!t.moderated, emoji: emoji && { ...emoji } };
});
export const toReaction = (e) => (e?.emoji_id || e?.emoji_name ? { id: e.emoji_id ?? null, name: e.emoji_name ?? null } : null);

/**
 * The rows of permissions with real ids; bits this app does not know stay as they are on the server. `unknown` is a row
 * for somebody who is not there. Such a row used to be left out in silence, and with it went the lock of a private
 * channel: a channel with one is not touched at all. `hasRole`: is this role there; `current`: the rows the channel has.
 */
export function resolveOverwrites(rows, { guildId, hasRole, roleIdMap, current }) {
  const keep = (names, bits) => (BigInt(permissionsToString(names)) | (bits ? unknownPermissionBits(bits) : 0n)).toString();
  const has = new Map((current ?? []).map((o) => [o.id, o]));
  let unknown = null;
  const out = rows.map((po) => {
    const id = po.id === 'everyone' ? guildId : roleIdMap[po.id] || po.id;
    const live = has.get(id), isRole = po.type === 'role' || po.type === 0 || hasRole(id);
    if (!live && id !== guildId && !(po.id in roleIdMap) && (isRole ? !hasRole(id) : !/^\d{17,20}$/.test(id)) && (po.allow?.length || po.deny?.length)) unknown ??= po;
    return { id, type: isRole ? 0 : 1, allow: keep(po.allow, live?.allow), deny: keep(po.deny, live?.deny) };
  });
  // A row that says nothing is not written: it would only stand there empty.
  return { rows: out.filter((o) => o.allow !== '0' || o.deny !== '0'), unknown };
}

/** The first thing that is no longer as the editor had read it, with what it is now; null when all still is. */
export function changedSince(was, live, fields, wanted) {
  if (!was || typeof was !== 'object') return null;
  for (const f of Object.keys(was)) {
    const same = f === 'parentId' ? (a, b) => (a ?? null) === (b ?? null) : fields[f];
    // Somebody has already made it what is wanted here: nothing is lost by writing it.
    if (same && !same(live[f], was[f]) && !same(live[f], wanted[f])) return { field: f, now: live[f] ?? null };
  }
  return null;
}
/** In a design that says what was read (`was`), only what stands there is to be changed; the rest came along for the order. */
export const askedOf = (item) => (item.was && typeof item.was === 'object' ? { ...Object.fromEntries(Object.entries(item).filter(([k]) => k in item.was)), id: item.id } : item);

/** The same rows by names, for the rule. */
export const wantedRows = (rows, guildId, roleIdMap) => (rows ?? [])
  .map((po) => ({ id: po.id === 'everyone' ? guildId : roleIdMap[po.id] || po.id, allow: po.allow, deny: po.deny }))
  .filter((po) => po.id && !po.id.startsWith('role-'));

/** What an edit would really change. discord.js names are the same on both sides, except for the parent and the permissions. */
export function changedOptions(channel, options) {
  const plain = (v) => (v === undefined || v === null || v === '' || v === false || v === 0 ? null : v);
  return Object.keys(options).filter((key) => {
    const next = options[key];
    if (key === 'reason' || next === undefined) return false;
    if (key === 'parent') return (channel.parentId ?? null) !== (next ?? null);
    if (key === 'permissionOverwrites') {
      const says = (o) => o.allow !== '0' || o.deny !== '0';
      const live = channel.rows.filter(says);
      const want = next.filter(says);
      return want.length !== live.length || want.some((o) => {
        const l = live.find((x) => x.id === o.id);
        return !l || l.allow !== o.allow || l.deny !== o.deny;
      });
    }
    // Default values Discord leaves out: 1 is "automatic" video quality.
    if (key === 'videoQualityMode') return (channel.videoQualityMode ?? 1) !== next;
    return JSON.stringify(plain(channel[key])) !== JSON.stringify(plain(next));
  });
}

/** Is this role as it is asked for? `enhanced` and `icons`: whether the server has colours of more than one part, and icons. */
export function sameRole(live, role, { enhanced, icons }) {
  const next = buildRoleColors(role, live.colors, enhanced);
  const sorted = (names) => JSON.stringify([...(names || [])].sort());
  return live.name === role.name && !!live.hoist === !!role.hoist && !!live.mentionable === !!role.mentionable &&
    live.colors.primaryColor === next.primaryColor &&
    (!enhanced || ((live.colors.secondaryColor ?? null) === next.secondaryColor && (live.colors.tertiaryColor ?? null) === next.tertiaryColor)) &&
    (role.permissions === undefined || sorted(convertPermissions(live.permissions)) === sorted(role.permissions)) &&
    (role.unicodeEmoji === undefined || !icons || (live.unicodeEmoji ?? null) === (role.unicodeEmoji || null));
}
