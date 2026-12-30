/**
 * A server as the addresses of Discord send it, put into the plain values of core. What discord.js does for distudio.xyz
 * (server-utils/shared: describe.mjs, standing.mjs, apply-run.mjs) is done here from the raw answers; tests/alone-same.test.mjs
 * holds both side by side.
 * @typedef {{ guild: any, channels: any[], me: any, members: any[] | null }} Raw  `guild` with its roles, `me`: the bot as a member, `members`: null while not all are known
 */
import { archiveCategory, archivedWords } from '../../core/archive-memory.mjs';
import { countHolders, describeChannel, describeRole, groupPeople } from '../../core/describe.mjs';
import { readServer } from '../../core/design-views.mjs';
import { isHigher } from '../../core/standing.mjs';
import { namedRows, standingFrom } from '../../core/refusals.mjs';

const OBFUSCATED = 1 << 17;
/** A channel the bot cannot see, of which Discord says only that there is one. */
export const isHidden = (c) => c.name === '___hidden___' || (Number(c.flags ?? 0) & OBFUSCATED) !== 0;
export const rowsOf = (c) => (c?.permission_overwrites ?? []).map((o) => ({ id: String(o.id), type: Number(o.type), allow: String(o.allow ?? 0), deny: String(o.deny ?? 0) }));
/** The same by names, for core/standing.mjs. */
export const saidIn = (c) => namedRows(rowsOf(c));
const emojiOf = (id, name) => (id || name ? { id: id ?? null, name: name ?? null } : null);

/** @returns {import('../../core/apply.d.mts').PictureChannel} */
export const channelOf = (c) => ({
  id: c.id, name: c.name, type: c.type, parentId: c.parent_id ?? null, rank: c.position ?? 0, rows: rowsOf(c), thread: false, hidden: isHidden(c), topic: c.topic, nsfw: c.nsfw, bitrate: c.bitrate, userLimit: c.user_limit, rateLimitPerUser: c.rate_limit_per_user,
  rtcRegion: c.rtc_region, videoQualityMode: c.video_quality_mode, defaultAutoArchiveDuration: c.default_auto_archive_duration, defaultThreadRateLimitPerUser: c.default_thread_rate_limit_per_user, defaultSortOrder: c.default_sort_order, defaultForumLayout: c.default_forum_layout,
  defaultReactionEmoji: c.default_reaction_emoji ? { id: c.default_reaction_emoji.emoji_id ?? null, name: c.default_reaction_emoji.emoji_name ?? null } : null,
  ...(Array.isArray(c.available_tags) && { availableTags: c.available_tags.map((t) => ({ id: t.id, name: t.name, moderated: !!t.moderated, emoji: emojiOf(t.emoji_id, t.emoji_name) })) }),
});
/** Counted from the bottom, for two may have the same number. @param {any[]} roles @returns {import('../../core/apply.d.mts').PictureRole[]} */
export function rolesOf(roles) {
  const place = new Map([...roles].sort((a, b) => (isHigher(a, b) ? 1 : -1)).map((r, i) => [r.id, i]));
  return roles.map((r) => {
    const colors = { primaryColor: r.colors?.primary_color ?? r.color ?? 0, secondaryColor: r.colors?.secondary_color ?? null, tertiaryColor: r.colors?.tertiary_color ?? null };
    return { id: r.id, name: r.name, color: colors.primaryColor, colors, hoist: !!r.hoist, mentionable: !!r.mentionable, permissions: String(r.permissions), position: place.get(r.id), rawPosition: r.position, managed: !!r.managed, tags: tagsOf(r.tags), unicodeEmoji: r.unicode_emoji ?? null, iconUrl: r.icon ? `https://cdn.discordapp.com/role-icons/${r.id}/${r.icon}.webp` : null };
  });
}
/** By the names of discord.js; Discord says "yes" to two of them by naming them with nothing in it. */
const tagsOf = (t) => (t ? { ...(t.bot_id && { botId: t.bot_id }), ...(t.integration_id && { integrationId: t.integration_id }), ...('premium_subscriber' in t && { premiumSubscriberRole: true }), ...(t.subscription_listing_id && { subscriptionListingId: t.subscription_listing_id }), ...('available_for_purchase' in t && { availableForPurchase: true }), ...('guild_connections' in t && { guildConnections: true }) } : null);

/** Somebody in this server, as core/standing.mjs judges him. @param {any} guild @param {any} member @param {number} now */
export function standingIn(guild, member, now) {
  const { id } = member.user, everyone = guild.roles.find((r) => r.id === guild.id), until = Date.parse(member.communication_disabled_until ?? ''), place = new Map(rolesOf(guild.roles).map((r) => [r.id, r.position]));
  if (!everyone) throw new Error('a server without @everyone was read');
  return standingFrom({ id, ownerId: guild.owner_id, everyoneId: guild.id, everyone: String(everyone.permissions), roles: guild.roles.filter((r) => r.id === guild.id || member.roles.includes(r.id)).map((r) => ({ id: r.id, position: place.get(r.id), permissions: String(r.permissions) })), silencedUntil: Number.isFinite(until) ? until : null }, now);
}

/** @param {Raw} raw */
export const peopleIn = ({ guild, me, members }) => groupPeople({ id: guild.id, ownerId: guild.owner_id, botId: me.user.id, memberCount: members ? members.length : 1, members: (members ?? []).map((m) => ({ id: m.user.id, bot: !!m.user.bot, roles: m.roles })) });

/** What is remembered of the archive (archive.json). @typedef {{ category?: string, log?: string | null, rows: Record<string, any> }} Archive */
/** @param {Raw} raw @param {Archive} archive */
const areaOf = (raw, archive) => archiveCategory(archive.category, raw.channels);

/** For the engine of core/apply.mjs. @param {Raw} raw @param {{ archive: Archive, now: number }} how @returns {import('../../core/apply.d.mts').Picture} */
export function pictureOf(raw, { archive, now }) {
  let people;
  const roles = rolesOf(raw.guild.roles), mine = roles.filter((r) => raw.me.roles.includes(r.id));
  return {
    id: raw.guild.id, name: raw.guild.name, features: raw.guild.features ?? [], channels: raw.channels.map(channelOf), roles, person: standingIn(raw.guild, raw.me, now), botTop: Math.max(0, ...mine.map((r) => r.position)),
    get people() { return (people ??= peopleIn(raw)); }, archive: { categoryId: areaOf(raw, archive), kept: archivedWords(Object.values(archive.rows)) },
  };
}

/** `servers.read` of core/ports.d.ts. The bot is one's own, so nobody else has to be allowed: `me` is null. @param {Raw} raw @param {{ archive: Archive, now: number }} how @returns {import('../../core/ports.d.ts').ServerNow} */
export function serverOf(raw, { archive, now }) {
  const { guild } = raw, seen = raw.channels.filter((c) => !isHidden(c)), by = new Map(raw.channels.map((c) => [c.id, c])), people = peopleIn(raw), holders = countHolders(people), area = areaOf(raw, archive);
  const channels = seen.map((c) => { const { rank: position, ...rest } = channelOf(c), parent = by.get(c.parent_id); return describeChannel({ ...rest, position, parentRows: parent ? rowsOf(parent) : null }); }).sort((a, b) => a.position - b.position);
  return {
    design: readServer({
      id: guild.id, archive: area, kept: area ? archivedWords(Object.values(archive.rows)) : [], channels,
      roles: rolesOf(guild.roles).map((r) => ({ ...describeRole(r), people: r.id === guild.id || !holders ? null : holders[r.id] ?? 0 })).sort((a, b) => b.position - a.position),
    }),
    archive: area, hidden: raw.channels.filter(isHidden).map((c) => c.id), needed: guild.features?.includes('COMMUNITY') ? [guild.rules_channel_id, guild.public_updates_channel_id].filter(Boolean) : [],
    level: Number(guild.premium_tier ?? 0), features: Array.isArray(guild.features) ? [...guild.features] : [], people, may: { bot: standingIn(guild, raw.me, now), me: null, ownerId: guild.owner_id },
  };
}
