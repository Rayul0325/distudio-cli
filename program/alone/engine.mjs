/**
 * Carries an apply out over the addresses of Discord: core/apply.mjs says what comes next, this sends it and keeps in mind
 * what it has changed. As server-utils/shared/apply-run.mjs does with discord.js, whose requests these are to the letter.
 *
 * Nobody tells this program what others change meanwhile. So between two tasks the server is read again when that is some
 * seconds ago; what somebody has changed since the plan is then left alone by the engine.
 */
import { setTimeout as sleep } from 'node:timers/promises';
import { begin, next } from '../../core/apply.mjs';
import { archivedRow } from '../../core/archive-memory.mjs';
import { countOrder } from '../../core/apply-risks.mjs';
import { isHigher } from '../../core/standing.mjs';
import { pictureOf } from './raw.mjs';

/** So old may be what is known of the server when the next task begins. */
const OLD_MS = 5_000;
/** Discord itself may let a new name of a channel wait for ten minutes. */
const PATIENCE = 15 * 60_000;

const tagOut = (t) => ({ id: t.id, name: t.name, moderated: t.moderated, emoji_id: t.emoji?.id ?? null, emoji_name: t.emoji?.name ?? null });
const channelBody = (o) => ({
  name: o.name, type: o.type, topic: o.topic, nsfw: o.nsfw, bitrate: o.bitrate, user_limit: o.userLimit, rtc_region: o.rtcRegion, video_quality_mode: o.videoQualityMode, parent_id: o.parent, lock_permissions: o.lockPermissions, rate_limit_per_user: o.rateLimitPerUser,
  default_auto_archive_duration: o.defaultAutoArchiveDuration, permission_overwrites: o.permissionOverwrites?.map((r) => ({ id: r.id, type: Number(r.type), allow: String(r.allow), deny: String(r.deny) })), available_tags: o.availableTags?.map(tagOut),
  default_reaction_emoji: o.defaultReactionEmoji && { emoji_id: o.defaultReactionEmoji.id, emoji_name: o.defaultReactionEmoji.name }, default_thread_rate_limit_per_user: o.defaultThreadRateLimitPerUser, default_sort_order: o.defaultSortOrder, default_forum_layout: o.defaultForumLayout,
});
const roleBody = (o) => ({ name: o.name, colors: o.colors && { primary_color: o.colors.primaryColor, secondary_color: o.colors.secondaryColor, tertiary_color: o.colors.tertiaryColor }, hoist: o.hoist, permissions: o.permissions === undefined ? undefined : String(o.permissions), mentionable: o.mentionable, unicode_emoji: o.unicodeEmoji });

/** A request of the engine as Discord takes it. @param {import('./raw.mjs').Raw} raw @param {import('../../core/apply.d.mts').Request} r @returns {import('./discord.mjs').Call} */
export function requestOf({ guild }, r) {
  const here = `/guilds/${guild.id}`;
  switch (r.call) {
    case 'channels.create': return { method: 'POST', path: `${here}/channels`, body: channelBody(r.options) };
    case 'channel.edit': return { method: 'PATCH', path: `/channels/${r.id}`, body: channelBody(r.options) };
    case 'channel.delete': return { method: 'DELETE', path: `/channels/${r.id}` };
    case 'channels.setPositions': return { method: 'PATCH', path: `${here}/channels`, body: r.places.map((p) => ({ id: p.channel, position: p.position, lock_permissions: p.lockPermissions, parent_id: p.parent })) };
    case 'roles.create': return { method: 'POST', path: `${here}/roles`, body: roleBody(r.options) };
    case 'role.edit': return { method: 'PATCH', path: `${here}/roles/${r.id}`, body: roleBody(r.options) };
    case 'role.delete': return { method: 'DELETE', path: `${here}/roles/${r.id}` };
    case 'roles.setPositions': return { method: 'PATCH', path: `${here}/roles`, body: r.places.map((p) => ({ id: p.role, position: p.position })) };
    case 'roles.renumber': return { method: 'PATCH', path: `${here}/roles`, body: [{ id: r.id, position: guild.roles.find((x) => x.id === r.id).position }] };
    case 'role.setPosition': { const all = [...guild.roles].sort((a, b) => (isHigher(a, b) ? 1 : -1)).map((x) => x.id).filter((id) => id !== r.id); all.splice(r.position, 0, r.id); return { method: 'PATCH', path: `${here}/roles`, body: all.map((id, position) => ({ id, position })) }; }
    default: throw new Error('no such request');
  }
}

/** What the server is after a request that Discord has taken. @param {import('./raw.mjs').Raw} raw @param {import('../../core/apply.d.mts').Request} r @param {any} said  the body of the answer @returns {import('./raw.mjs').Raw} */
export function after(raw, r, said) {
  const { guild, channels, me, members } = raw, roles = (list) => ({ ...raw, guild: { ...guild, roles: list } }), swap = (list, it) => list.map((x) => (x.id === it.id ? it : x)), lose = (m) => ({ ...m, roles: m.roles.filter((id) => id !== r.id) });
  switch (r.call) {
    case 'channels.create': return { ...raw, channels: [...channels, said] };
    case 'channel.edit': return { ...raw, channels: swap(channels, said) };
    case 'channel.delete': return { ...raw, channels: channels.filter((c) => c.id !== r.id).map((c) => (c.parent_id === r.id ? { ...c, parent_id: null } : c)) };
    case 'channels.setPositions': { const to = new Map(r.places.map((p) => [p.channel, p])); return { ...raw, channels: channels.map((c) => { const p = to.get(c.id); return p ? { ...c, ...(p.position !== undefined && { position: p.position }), ...(p.parent !== undefined && { parent_id: p.parent }) } : c; }) }; }
    case 'roles.create': return roles([...guild.roles, said]);
    case 'role.edit': return roles(swap(guild.roles, said));
    case 'role.delete': return { ...roles(guild.roles.filter((x) => x.id !== r.id)), me: lose(me), members: members && members.map(lose), channels: channels.map((c) => ({ ...c, permission_overwrites: (c.permission_overwrites ?? []).filter((o) => o.id !== r.id) })) };
    default: return Array.isArray(said) ? roles(said) : raw;
  }
}
/** What is made has to say its number, and what is changed has to be it. */
const fits = (r, said) => (/create$/.test(r.call) ? /^\d{15,20}$/.test(said?.id ?? '') : /edit$/.test(r.call) ? said?.id === r.id : true);
const plainError = (e) => ({ message: String(e?.message ?? e), code: e?.code, status: e?.status ?? e?.httpStatus, httpStatus: e?.httpStatus, name: e?.name, text: String(e?.message ?? e) });

/**
 * @param {{ ask: (call: import('./discord.mjs').Call, patience?: number) => Promise<any>, read: () => Promise<import('./raw.mjs').Raw | null>, everybody: () => Promise<any[] | null>, raw: import('./raw.mjs').Raw, archive: import('./raw.mjs').Archive, keepArchive: (what: { remember: any[], forget: string[] }) => Promise<any> | undefined, now: () => number, reason: string }} from
 *   `read`: the server anew; `archive`: what is remembered of it, which is changed by this and written down at once
 */
export function mirrorOf({ ask, read, everybody, raw: first, archive, keepArchive, now, reason }) {
  let raw = first, at = performance.now(), gone = false;
  const it = {
    get raw() { return raw; }, /** The bot is not in the server any more. */ get gone() { return gone; },
    picture: () => pictureOf(raw, { archive, now: now() }),
    async look() { const is = await read(); if (!is) { gone = true; throw new Error('the bot is not in this server any more'); } raw = { ...is, members: raw.members }; at = performance.now(); },
    /** @param {import('../../core/apply.d.mts').Request} r @returns {Promise<import('../../core/apply.d.mts').Answer>} */
    async send(r) {
      try {
        const said = await ask({ ...requestOf(raw, r), reason }, PATIENCE); if (!fits(r, said)) throw new Error('Discord did not say what it has done');
        raw = after(raw, r, said); return { id: said?.id, name: said?.name };
      } catch (e) { if (e?.status === 404 && e.code === 10004) gone = true; return { error: plainError(e) }; }
    },
    /** Before the channel goes: without this it could never come back as it was. */
    async keep({ remember, forget }) {
      if (remember) { const row = archivedRow(remember.channel, remember.parent); archive.rows[row.channel_id] = row; await keepArchive({ remember: [row], forget: [] }); } else { delete archive.rows[forget]; await keepArchive({ remember: [], forget: [forget] }); }
    },
    async refresh() { if (performance.now() - at > OLD_MS) await it.look().catch(() => {}); },
    async people() { const members = await everybody(); if (!members) throw new Error('not everybody is known'); raw = { ...raw, members }; },
  };
  return it;
}

/**
 * Goes on until the end and gives what core/apply.mjs ends with; null when `job` was given up meanwhile.
 * @param {import('../../core/apply.d.mts').Order} order
 * @param {{ mirror: ReturnType<typeof mirrorOf>, job: Record<string, any>, notes: { asking: (progress: any, requests: any[], picture: any) => void, answered: (requests: any[], answers: any[], picture: any) => void }, mayNot?: (r: any) => Promise<any>, onStep: (progress: any) => void }} how  `mayNot`: a last word before a request goes out
 */
export async function runOrder(order, { mirror, job, notes, mayNot, onStep }) {
  const send = async (r) => { const no = await mayNot?.(r); return no ? { error: no } : mirror.send(r); };
  const quietly = async (work) => { try { return await work() ?? {}; } catch (e) { return { error: plainError(e) }; } };
  let shown = {}, step = begin(order, mirror.picture()), uncounted = false;
  for (;;) {
    const { progress, do: what } = step;
    for (const k of Object.keys(progress.job)) if (progress.job[k] !== shown[k]) job[k] = progress.job[k];
    shown = progress.job; onStep(progress);
    if (what.end) return uncounted && what.end.error !== undefined && !what.end.code ? { ...what.end, code: 'guilds.notCounted' } : what.end;
    let answer;
    if (what.ask) { notes.asking(progress, what.ask, mirror.picture()); answer = []; for (const r of what.ask) answer.push(await send(r)); notes.answered(what.ask, answer, mirror.picture()); }
    else if (what.look) answer = await quietly(async () => { if (what.look === 'members') { await mirror.people(); return {}; } await mirror.look(); return what.look === 'channels' ? { ids: mirror.raw.channels.map((c) => c.id) } : {}; });
    else if (what.count) answer = await quietly(async () => ({ counted: countOrder(what.count) }));
    else if (what.keep) await mirror.keep(what.keep);
    else if (what.wait) await sleep(what.wait);
    uncounted = !!(what.count && answer.error);
    if (what.between) { if (job.status !== 'running') return null; await mirror.refresh(); }
    step = next(progress, mirror.picture(), answer);
  }
}
