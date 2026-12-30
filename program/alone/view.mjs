/**
 * What Discord says of a server when it is asked, for one call: each thing is asked for once and then used again, until
 * `renew`. Nothing is kept between two calls, for nobody tells this program what changes meanwhile; only the list of all
 * members, which takes many requests, may be some seconds old.
 *
 * What the addresses do not tell is said to be not known: who is in a role without the members intent, who sits in a voice
 * channel, and whether there are channels that the bot cannot see (Discord leaves them out since 2026-11-16).
 */
import { AT } from '../../core/discord-says.mjs';
import { isId, permissionNames } from '../../core/discord-values.mjs';
import { personFrom } from '../../core/reads.mjs';
import { holds } from '../../core/standing.mjs';
import { undoShown } from '../../core/undo.mjs';
import { isRefusal } from '../../core/errors.mjs';
import { Said } from './discord.mjs';
import { isHidden, saidIn, serverOf, standingIn } from './raw.mjs';
import { SAY } from './say.mjs';

/** GATEWAY_GUILD_MEMBERS and the same for a small bot: without one of them Discord does not list members. */
const MEMBERS = (1 << 14) | (1 << 15);
/** All members of a server are read a thousand at a time, so many times at most, and used for so long by calls that only read. */
const PAGES = 25, KNOWN_MS = 10_000;
/** One request more tells how many hold each role: that is asked for in passing. */
const SMALL = 1000;
/** Unknown server, and one the bot may not see: it is not in it. Unknown member, unknown user. */
const NO_SERVER = [10004, 50001], NO_MEMBER = [10007, 10013, ...NO_SERVER];
const NOT_THERE = { known: true, there: false };
const isServer = (g, id) => g?.id === id && isId(g.owner_id) && Array.isArray(g.roles) && g.roles.every((r) => isId(r?.id)) && g.roles.some((r) => r.id === id), isMember = (m) => isId(m?.user?.id) && Array.isArray(m.roles);
const without = (codes) => (e) => { if (e instanceof Said && codes.includes(e.code)) return null; throw e; };
const icon = (id, hash) => (hash ? `https://cdn.discordapp.com/icons/${id}/${hash}.png` : null);

/**
 * @typedef {{ intent?: Promise<{ id: string, members: boolean }>, all: Map<string, { at: number, members: any[] }> }} Shared  what is the same for every call of this program
 * @param {{ ask: (call: import('./discord.mjs').Call) => Promise<any>, bot: string, shared: Shared, now: () => number, archive: (server: string) => Promise<import('./raw.mjs').Archive> }} from
 */
export function viewOf({ ask, bot, shared, now, archive }) {
  const kept = new Map(), get = (path) => ask({ method: 'GET', path });
  const once = (key, work) => { if (!kept.has(key)) { const it = work(); kept.set(key, it); it.catch(() => { if (kept.get(key) === it) kept.delete(key); }); } return kept.get(key); };
  const guild = (id) => once(`guild/${id}`, async () => { const g = await get(AT.serverCounted(id)).catch(without(NO_SERVER)); if (g && !isServer(g, id)) throw new Error('this is no server'); return g; });
  const member = (server, id) => once(`member/${server}/${id}`, async () => { if (!isId(id)) return null; const m = await get(AT.member(server, id)).catch(without(NO_MEMBER)); if (m && !isMember(m)) throw new Error('this is no member'); return m; });
  const channels = (id) => once(`channels/${id}`, async () => { const all = await get(AT.channels(id)); if (!Array.isArray(all) || !all.every((c) => isId(c?.id) && typeof c.name === 'string')) throw new Error('these are no channels'); return all; });

  /** This bot's application: its number, and whether it may ask for all members. */
  const application = () => (shared.intent ??= get('/applications/@me').then((a) => { if (!isId(a?.id)) throw new Error('this is no application'); return { id: a.id, members: (Number(a.flags ?? 0) & MEMBERS) !== 0 }; }).catch((e) => { shared.intent = undefined; throw e; }));
  /** Everybody, or why not. It is not asked for what would surely be refused: every refusal counts against the bot. @returns {Promise<{ members: any[] } | { why: 'intent' | 'many' }>} */
  async function everybody(server) {
    const had = shared.all.get(server); if (had && Math.abs(now() - had.at) < KNOWN_MS) return { members: had.members };
    if (!(await application()).members) return { why: 'intent' };
    if (((await guild(server))?.approximate_member_count ?? 0) > PAGES * 1000) return { why: 'many' };
    const at = now(), all = [];
    for (let after = '0', page; ; after = page.at(-1).user.id) {
      page = await get(`/guilds/${server}/members?limit=1000&after=${after}`); if (!Array.isArray(page) || !page.every(isMember)) throw new Error('these are no members');
      all.push(...page); if (page.length < 1000) break; if (all.length >= PAGES * 1000) return { why: 'many' };
    }
    shared.all.set(server, { at, members: all }); return { members: all };
  }
  const inside = async (server) => { const g = await guild(server); if (!g) throw new Error('the bot is not in this server'); return g; };
  /** All of it at once. @returns {Promise<import('./raw.mjs').Raw | null>} null: the bot is not in it */
  async function raw(server, { everybody: all = false } = {}) {
    const [g, me] = await Promise.all([guild(server), member(server, bot)]); if (!g || !me) return null;
    const [list, people] = await Promise.all([channels(server), all ? everybody(server).catch((e) => { if (isRefusal(e)) throw e; return null; }) : null]);
    return { guild: g, channels: list, me, members: people && 'members' in people ? people.members : null };
  }
  const bans = async (server, id) => { const b = await get(`/guilds/${server}/bans/${id}`).catch(gone); return b && { username: b.user.username, reason: b.reason ?? null }; };
  const gone = (e) => { if (e instanceof Said && e.status === 404) return null; throw e; };

  /** One thing of a server each, as `Things` in core/ports.d.ts has them. */
  const things = {
    async member(server, id) {
      const [g, m] = await Promise.all([inside(server), member(server, id)]), until = Date.parse(m?.communication_disabled_until ?? '');
      return m && { name: m.nick ?? m.user.global_name ?? m.user.username, username: m.user.username, bot: !!m.user.bot, owner: id === g.owner_id, roles: m.roles.filter((r) => r !== server), timeoutUntil: Number.isFinite(until) ? until : null };
    },
    ban: bans,
    roles: async (server) => Object.fromEntries((await inside(server)).roles.map((r) => [r.id, { name: r.name, permissions: permissionNames(String(r.permissions)), managed: !!r.managed }])),
    channels: async (server) => Object.fromEntries((await channels(server)).filter((c) => !isHidden(c)).map((c) => [c.id, { name: c.name, type: c.type, parent: c.parent_id ?? null }])),
    /** Only somebody who sees all of them can say that there are no others. */
    async rows(server) {
      const [g, all, me] = await Promise.all([inside(server), channels(server), member(server, bot)]), hidden = all.filter(isHidden).length;
      return { unseen: hidden || (me && holds(standingIn(g, me, now()), 'ADMINISTRATOR') ? 0 : 1), channels: Object.fromEntries(all.filter((c) => !isHidden(c)).map((c) => [c.id, { name: c.name, type: c.type, rows: saidIn(c) }])) };
    },
    async webhook(server, id) { const w = await get(`/webhooks/${id}`).catch(gone), at = w?.guild_id === server ? (await channels(server)).find((c) => c.id === w.channel_id && !isHidden(c)) : null; return w?.guild_id === server ? { name: w.name ?? null, channel: w.channel_id, channelName: at?.name ?? null } : null; },
    async invite(server, code) { const all = await get(AT.invites(server)), i = Array.isArray(all) ? all.find((x) => x.code === code) : undefined; return i && { channel: i.channel?.id ?? null, channelName: i.channel?.name ?? null, by: i.inviter?.username ?? null, maxUses: i.max_uses ?? 0, expiresAt: i.expires_at ?? null }; },
    async event(server, id) { const e = await get(`/guilds/${server}/scheduled-events/${id}`).catch(gone); return e && { name: e.name, description: e.description ?? null, startsAt: e.scheduled_start_time, endsAt: e.scheduled_end_time ?? null, status: e.status, channel: e.channel_id ?? null, place: e.entity_metadata?.location ?? null }; },
    async emoji(server, id) { const e = await get(`/guilds/${server}/emojis/${id}`).catch(gone); return e && { name: e.name, animated: !!e.animated }; },
    async rule(server, id) { const r = await get(`/guilds/${server}/auto-moderation/rules/${id}`).catch(gone); return r && { name: r.name, on: !!r.enabled, trigger: r.trigger_type, watches: r.trigger_metadata ?? null, actions: r.actions, exemptRoles: r.exempt_roles, exemptChannels: r.exempt_channels }; },
    async settings(server) {
      const g = await inside(server);
      return {
        name: g.name, description: g.description ?? null, verificationLevel: g.verification_level, explicitContentFilter: g.explicit_content_filter, defaultMessageNotifications: g.default_message_notifications, systemChannelId: g.system_channel_id ?? null, systemChannelFlags: Number(g.system_channel_flags ?? 0),
        afkChannelId: g.afk_channel_id ?? null, afkTimeout: g.afk_timeout, rulesChannelId: g.rules_channel_id ?? null, publicUpdatesChannelId: g.public_updates_channel_id ?? null, preferredLocale: g.preferred_locale, icon: g.icon ?? null, banner: g.banner ?? null, splash: g.splash ?? null, discoverySplash: g.discovery_splash ?? null,
      };
    },
    async onboarding(server) {
      const g = await inside(server); if (!Array.isArray(g.features)) throw new Error('whether this server is a community is not known'); if (!g.features.includes('COMMUNITY')) return null; // no other server has one
      const o = await get(AT.onboarding(server)); if (typeof o?.enabled !== 'boolean' || !Array.isArray(o.prompts)) throw new Error('this is no onboarding');
      return { on: o.enabled, mode: o.mode ?? null, defaultChannels: o.default_channel_ids, questions: o.prompts.map((p) => ({ id: p.id, title: p.title, answers: p.options.map((a) => ({ id: a.id ?? null, title: a.title, roles: a.role_ids ?? [], channels: a.channel_ids ?? [] })) })) };
    },
    /** There are no tickets of DIStudio's without DIStudio. */
    staff: async () => [],
    /** Nor anything of its bot that pays, sells or gives a role. */
    whole: async () => null,
    async undo(server, id, ports, who) { const it = await ports.undoing(server, id, who); if (it.refused) return null; const m = it.record.userId && await member(server, it.record.userId); return undoShown(it.record, it.work, it.server, m ? m.nick ?? m.user.global_name ?? m.user.username : null); },
  };

  return {
    raw, guild, member, channels, application, everybody, get, /** What was read so far is old now. */ renew: () => kept.clear(), /** Also the list of members: we have changed something ourselves. @param {string} server */ changed: (server) => { kept.clear(); shared.all.delete(server); },
    /** What `judge` of core/access.mjs has to know of the server. The person in it is the bot itself. */
    async facts(server) {
      try {
        const [g, me] = await Promise.all([guild(server), member(server, bot)]); if (!g || !me) return NOT_THERE;
        const is = standingIn(g, me, now()); return { known: true, there: true, owner: String(g.owner_id), botSince: Date.parse(me.joined_at), person: is, bot: is, name: String(g.name) };
      } catch (e) { if (isRefusal(e)) throw e; return { known: false }; }
    },
    /** `things`, `servers` and `reads` of core/ports.d.ts. @param {() => any} ports  all of them together, for what an undo would do */
    ports: (ports) => ({
      things: { read: async (server, kind, id, _asked, who) => { if (!Object.hasOwn(things, kind)) throw new Error(`alone: no such thing: ${kind}`); return (await things[kind](server, id, ports(), who)) ?? null; } },
      servers: {
        async read(server, { everybody: all = false } = {}) { const it = await raw(server, { everybody: all || ((await guild(server))?.approximate_member_count ?? Infinity) <= SMALL }); return it && serverOf(it, { archive: await archive(server), now: now() }); },
        /** What hands out roles by itself: here only the onboarding is known. */
        async handedOut(server) { try { const o = await things.onboarding(server); return o?.on ? [...new Set(o.questions.flatMap((q) => q.answers.flatMap((a) => a.roles)).map(String))].sort() : []; } catch (e) { if (isRefusal(e)) throw e; return null; } },
      },
      reads: {
        now, archive, clientId: async () => (await application()).id,
        async ask(path) { try { return { ok: true, status: 200, body: await get(path) }; } catch (e) { if (e instanceof Said && e.status >= 400 && e.status < 500) return { ok: false, status: e.status, code: e.code }; throw e; } },
        async server(id) { const g = await guild(id); return g && { name: g.name, icon: icon(id, g.icon), description: g.description ?? null, ownerId: g.owner_id, members: g.approximate_member_count ?? null, boostLevel: g.premium_tier ?? 0, boosts: g.premium_subscription_count ?? 0, features: Array.isArray(g.features) ? [...g.features] : [] }; },
        async members(server) {
          const got = await everybody(server); if ('why' in got) throw got.why === 'intent' ? SAY.noMembers() : SAY.manyMembers();
          const high = new Map((await inside(server)).roles.map((r) => [r.id, r.position])), inOrder = (ids) => ids.filter((id) => id !== server && high.has(id)).sort((a, b) => high.get(b) - high.get(a));
          return got.members.filter((m) => !m.user.bot).map((m) => personFrom(m, inOrder));
        },
      },
    }),
  };
}
