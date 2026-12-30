/** Channels and roles in the words of the editor: what GET /details answers, and what an apply compares with. */
import { convertPermissions, decimalToHex, roleColorsToHex } from './discord-values.mjs';

const TYPES = { 0: 'text', 2: 'voice', 4: 'category', 5: 'announcement', 13: 'stage', 15: 'forum', 16: 'media' };

/** @typedef {{ id: string, type: number, allow: string, deny: string }} DiscordRow  what a channel says about a role (type 0) or a member, the permissions as numbers in text */

/** "Same permissions as its category", as Discord means it: the same rows, whatever their order. A row that says nothing is none. @param {DiscordRow[]} rows @param {DiscordRow[]} parentRows */
export function followsParent(rows, parentRows) {
  const said = (list) => list.filter((o) => o.allow !== '0' || o.deny !== '0').map((o) => `${o.id}|${o.allow}|${o.deny}`).sort().join();
  return said(rows) === said(parentRows);
}

/** @param {DiscordRow[]} rows */
export const describeRows = (rows) => rows.map((o) => ({
  id: o.id, type: o.type === 0 ? 'role' : 'member',
  allow: convertPermissions(o.allow), deny: convertPermissions(o.deny),
}));

/** A channel with the names discord.js has for its settings, its rows, and those of the category it stands in (null: in none). @param {Record<string, any> & { rows: DiscordRow[], parentRows?: DiscordRow[] | null }} c */
export function describeChannel(c) {
  const isBoard = c.type === 15 || c.type === 16;
  return {
    id: c.id,
    name: c.name,
    type: TYPES[c.type] ?? 'text',
    parentId: c.parentId || null,
    position: c.position,
    topic: c.topic || '',
    nsfw: c.nsfw || false,
    bitrate: c.bitrate || 64000,
    userLimit: c.userLimit || 0,
    rateLimitPerUser: c.rateLimitPerUser || 0,
    rtcRegion: c.rtcRegion ?? null,
    videoQualityMode: c.videoQualityMode === 2 ? 'full' : c.videoQualityMode === 1 ? 'auto' : undefined,
    ...(isBoard && {
      defaultAutoArchiveDuration: c.defaultAutoArchiveDuration ?? undefined,
      defaultThreadRateLimitPerUser: c.defaultThreadRateLimitPerUser ?? 0,
      defaultSortOrder: c.defaultSortOrder ?? null,
      defaultForumLayout: c.defaultForumLayout ?? 0,
      defaultReactionEmoji: c.defaultReactionEmoji ? { emoji_id: c.defaultReactionEmoji.id ?? null, emoji_name: c.defaultReactionEmoji.name ?? null } : null,
      availableTags: Array.isArray(c.availableTags) ? c.availableTags.map((t) => ({ id: t.id, name: t.name, moderated: t.moderated, emoji_id: t.emoji?.id ?? null, emoji_name: t.emoji?.name ?? null })) : [],
    }),
    ...(c.parentRows && { isSynced: followsParent(c.rows, c.parentRows) }),
    permissionOverwrites: describeRows(c.rows),
  };
}

/**
 * Who is in a server, by the roles they hold together: bots and the owner are not counted. `known` is false when
 * `members` are only a part of them.
 * @param {{ id: string, ownerId: string, botId?: string, memberCount: number, members: { id: string, bot: boolean, roles: string[] }[] }} server
 */
export function groupPeople({ id: everyone, ownerId, botId, memberCount, members }) {
  const groups = new Map();
  for (const m of members) {
    if (m.bot || m.id === ownerId || m.id === botId) continue;
    const ids = m.roles.filter((id) => id !== everyone).sort(), key = ids.join();
    const g = groups.get(key);
    if (g) g.n += 1; else groups.set(key, { roles: ids, n: 1 });
  }
  return { known: members.length > 0 && members.length >= memberCount, groups: [...groups.values()] };
}
/** How many hold each role that somebody holds; null when that is not known. @param {ReturnType<typeof groupPeople>} people @returns {Record<string, number> | null} */
export function countHolders({ known, groups }) {
  const n = {};
  for (const g of groups) for (const id of g.roles) n[id] = (n[id] ?? 0) + g.n;
  return known ? n : null;
}

/** @param {{ id: string, name: string, color: number, colors?: any, hoist: boolean, mentionable: boolean, permissions: string, position: number, managed: boolean, tags?: any, unicodeEmoji?: string | null, iconUrl: string | null }} r */
export const describeRole = (r) => ({
  id: r.id,
  name: r.name,
  color: decimalToHex(r.color),
  ...roleColorsToHex(r),
  hoist: r.hoist,
  mentionable: r.mentionable,
  permissions: convertPermissions(r.permissions),
  position: r.position,
  managed: r.managed,
  tags: r.tags ?? undefined,
  unicodeEmoji: r.unicodeEmoji ?? null,
  iconUrl: r.iconUrl,
});
