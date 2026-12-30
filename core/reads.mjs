/**
 * The features that only read a server out of Discord. They work also without DIStudio: everything they need is in
 * `ports.reads` (core/ports-reads.d.ts), `ports.servers` and `ports.things`. What Discord did not answer is said so and is
 * never an empty list; what is not in this server, or in another one, is not there.
 */
import { lacks } from './access.mjs';
import { archivedIn } from './archive-list.mjs';
import { cut } from './channel-name.mjs';
import { onServer } from './design-views.mjs';
import { AT, emojiView, eventView, inviteAny, inviteInto, inviteView, memberView, ruleView, settingsView, webhookView, widgetView } from './discord-says.mjs';
import { isId } from './discord-values.mjs';
import { EVERYONE, isEveryone } from './editor-model.mjs';
import { isRefusal, refusal } from './errors.mjs';
import { explain } from './explain.mjs';
import { draftOf, serverOf } from './features/design.mjs';
import { joinDay, membersInOrder, shownName } from './member-list.mjs';

// ── what they share, also with core/reads-kept.mjs ──
const said = (code, why, message, next) => refusal(code, { message, next, details: { why } });
const away = () => said('E_NOT_CONNECTED', 'discord_unknown', '디스코드에서 답을 받지 못해 읽지 못했습니다. 비어 있다는 뜻이 아닙니다.', '잠시 뒤에 다시 하세요.');
const notIn = () => said('E_NOT_CONNECTED', 'bot_not_in_server', '봇이 이 서버에 들어 있지 않습니다.', '봇이 서버에 들어 있는지 확인하세요.');
/** One answer, whether it was deleted, never was, or belongs to another server. @param {string} what  with its particle @param {string} where */
export const notHere = (what, where) => refusal('E_NOT_FOUND', { message: `${what} 없습니다.`, next: `${where}에서 번호를 다시 확인하세요.` });
export const badValue = (path, message) => refusal('E_BAD_PARAMS', { details: { problems: [{ path, message }] } });
export const onlyConnected = () => refusal('E_NOT_CONNECTED', { message: '이것은 distudio.xyz에 연결해야 쓸 수 있습니다.', next: 'distudio.xyz에서 만든 연결 키로 연결하세요.' });

/** What is looked for. A control mark would end the text for the database, and everything would seem to fit. @param {string | undefined} text */
export function sought(text, path = 'search') {
  if (text !== undefined && /\p{Cc}/u.test(text)) throw badValue(path, '찾을 말에 제어 문자를 넣을 수 없습니다.');
  return text;
}

/** Whatever goes wrong while Discord is asked: no answer. What it was is for our own log. */
export async function reached(handed, work) {
  try { return await work(); } catch (error) {
    if (isRefusal(error)) throw error;
    handed.report?.(error, {});
    throw away();
  }
}
/** What Discord says at this address, null when it knows no such thing. `right`: what the bot needs for it. */
async function ask(handed, path, right) {
  const a = await reached(handed, () => handed.ports.reads.ask(path));
  if (a.ok) return a.body;
  if (a.status === 404) return null;
  if (a.status !== 403) throw away();
  if (a.code === 50001) throw notIn();
  throw (right && lacks('bot', { ...(handed.grant?.bot ?? { id: '', top: null }), isOwner: false, permissions: [] }, [right])) || said('E_FORBIDDEN', 'bot_permission', '봇에게 이것을 읽을 권한이 없습니다.', '디스코드에서 DIStudio 역할의 권한을 확인하세요.');
}
/** The same for something every server has. */
async function mustHave(handed, path, right, fits = (v) => !!v && typeof v === 'object' && !Array.isArray(v)) {
  const body = await ask(handed, path, right);
  if (body === null) throw notIn();
  if (!fits(body)) throw away();
  return body;
}
const listAt = (handed, path, right) => mustHave(handed, path, right, Array.isArray);

export const words = (v, max) => (typeof v === 'string' ? cut(v.toWellFormed(), max) : '');
export const orNull = (v, max) => (typeof v === 'string' ? words(v, max) : null);
export const idOf = (v) => (isId(v) ? String(v) : null);
export const idsOf = (v, max) => [...new Set((Array.isArray(v) ? v : []).filter(isId).map(String))].slice(0, max);
export const whole = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.trunc(Number(v))) : 0);
const LAST = 253_402_300_799_999; // the year 9999
/** A moment as it goes out, from milliseconds, from Discord's words or from SQLite's, which are UTC without saying so; null when it is none. */
export function time(v) {
  const text = typeof v === 'string' && /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d([.]\d+)?)?$/.test(v) ? `${v.replace(' ', 'T')}Z` : v, ms = typeof text === 'string' ? Date.parse(text) : text;
  return typeof ms === 'number' && ms >= 0 && ms <= LAST ? new Date(ms).toISOString() : null;
}
/** When it has to be some moment: one nobody can take for a real one. */
export const moment = (v) => time(v) ?? new Date(0).toISOString();
export const person = (id, name) => (isId(id) ? { id: String(id), ...(typeof name === 'string' && name && { name: words(name, 100) }) } : null);
/** @template T @param {string} name @param {T[]} all @param {number} max */
export const upTo = (name, all, max) => ({ [name]: all.slice(0, max), more: all.length > max });

/** A thing of this server, by its number, or the answer that there is none. @param {'channels' | 'roles'} kind */
export async function mustBeHere(handed, server, kind, ids, path) {
  const all = await reached(handed, () => handed.ports.things.read(server, kind));
  if (ids.some((id) => !Object.hasOwn(all ?? {}, id))) throw notHere(kind === 'roles' ? '그런 역할이' : '봇이 볼 수 있는 그런 채널이', path);
}
// ── servers ──
export async function serverList(_params, handed) {
  const { there, unknown } = handed.grant.servers, { reads } = handed.ports, open = new Set(there.length ? await reads.inHub?.(there.map((s) => s.id)) : []);
  let lost = unknown;
  const servers = (await Promise.all(there.map(async ({ id, level }) => {
    let s;
    try { s = await reads.server(id); } catch (error) { handed.report?.(error, {}); lost += 1; return null; }
    return s && { id, name: words(s.name, 100), icon: s.icon, owner: s.ownerId === handed.who.userId, members: s.members, ...(reads.inHub && { public: open.has(id) }), level };
  }))).filter(Boolean);
  if (!servers.length && lost) throw away();
  return { ...upTo('servers', servers, 200), unknown: lost };
}

const standing = (s) => ({ id: s.id, owner: s.isOwner, permissions: s.permissions, top: s.top && { id: s.top.id, position: s.top.position } });
export async function serverGet({ server: id }, handed) {
  const [s, now] = await Promise.all([reached(handed, () => handed.ports.reads.server(id)), reached(handed, () => serverOf(handed, id, { userId: handed.who.userId }))]);
  if (!s) throw notIn();
  return {
    id, name: words(s.name, 100), icon: s.icon, description: orNull(s.description, 300), owner: s.ownerId, members: s.members, channels: now.design.channels.length + now.hidden.length, roles: now.design.roles.length,
    boostLevel: s.boostLevel, boosts: s.boosts, features: s.features.slice(0, 200), bot: standing(now.may.bot), me: now.may.me && standing(now.may.me),
  };
}

export async function inviteLink({ server }, handed) {
  const client = await handed.ports.reads.clientId();
  return { url: server === undefined ? inviteAny(client) : inviteInto(client, server) };
}

// ── why somebody may ──
const THREADS = [10, 11, 12], PRIVATE_THREAD = 12;
export async function permissionExplain(params, handed) {
  const { server: guildId, who, channel: at, permission } = params, kept = params.draft === undefined ? null : await draftOf(handed, params);
  const server = await reached(handed, () => serverOf(handed, guildId)), { design } = kept ? onServer(kept, server.design) : server;
  const roleHere = (id) => design.roles.find((r) => (id === EVERYONE || id === guildId ? isEveryone(r) : r.id === id));

  let has, somebody = null, name;
  if (who.kind === 'role') {
    const role = roleHere(who.id);
    if (!role) throw notHere('그런 역할이', kept ? '초안(design.open)' : 'design.show');
    [has, name] = [[role.id], role.name];
  } else {
    const m = await reached(handed, () => handed.ports.things.read(guildId, 'member', who.id));
    if (!m) throw notHere('이 서버에 그런 멤버가', 'member.list');
    [has, name, somebody] = [m.roles, m.name, { id: who.id, name: words(m.name, 100), owner: m.owner, timedOut: (m.timeoutUntil ?? 0) > handed.ports.reads.now() }];
  }

  let channel, thread = null;
  if (at !== undefined) {
    const find = (id) => design.channels.find((c) => c.id === id), hidden = () => said('E_FORBIDDEN', 'hidden_channel', '봇이 볼 수 없는 채널이라 권한을 설명할 수 없습니다.', '디스코드에서 DIStudio 역할이 그 채널을 볼 수 있게 한 뒤에 다시 하세요.');
    if (server.hidden.includes(at)) throw hidden();
    channel = find(at);
    if (!channel && isId(at)) {
      // A thread goes by the channel it stands in. One the bot cannot look into and one of another server get the same answer.
      const a = await reached(handed, () => handed.ports.reads.ask(AT.channel(at))), it = a.ok ? a.body : null;
      if (!a.ok && ![403, 404].includes(a.status)) throw away();
      if (it?.guild_id === guildId && THREADS.includes(it.type)) {
        if (server.hidden.includes(it.parent_id)) throw hidden();
        channel = find(it.parent_id);
        thread = { closed: it.type === PRIVATE_THREAD && !(somebody && await ask(handed, AT.inThread(at, somebody.id))) };
      }
    }
    if (!channel) throw notHere('그런 채널이', kept ? '초안(design.open)' : 'design.show');
  }
  return { name: words(name, 100), answers: explain({ roles: design.roles, has, person: somebody, channel, thread, permission }).map((a) => ({ ...a, because: a.because.map((r) => ({ ...r, ...(r.name !== undefined && { name: words(r.name, 100) }) })) })) };
}

const TYPES = { 0: 'text', 2: 'voice', 4: 'category', 5: 'announcement', 13: 'stage', 15: 'forum', 16: 'media' };
export async function archiveList({ server }, handed) {
  const [channels, { category: written, log, rows }] = await Promise.all([listAt(handed, AT.channels(server)), handed.ports.reads.archive(server)]);
  const { category, channels: inside } = archivedIn(channels, written, (id) => (Object.hasOwn(rows, id) ? rows[id] : null));
  return {
    category, log: category !== null && category === written && channels.some((c) => c.id === log) ? log : null,
    ...upTo('channels', inside.map((c) => ({ id: c.id, name: words(c.name, 100), type: TYPES[c.type] ?? 'text', was: words(c.originalName, 100), parentId: idOf(c.originalParentId), archivedAt: time(c.archivedAt) })), 100),
  };
}

// ── members ──
const SORTS = { joined: 'joinedAt', messages: 'messages', voice: 'voice', level: 'level', coins: 'coins' };
export async function memberList({ server, search, role, sort, order, limit, offset }, handed) {
  const { reads } = handed.ports, q = sought(search)?.trim().toLowerCase();
  if (sort !== 'joined' && !reads.numbers) throw onlyConnected();
  if (role !== undefined && role !== server) await mustBeHere(handed, server, 'roles', [role], 'design.show');
  const everybody = await reached(handed, () => reads.members(server));
  if (!everybody) throw said('E_NOT_CONNECTED', 'members_unknown', '디스코드에서 멤버를 모두 받지 못해 목록을 만들 수 없습니다.', '1분쯤 뒤에 다시 하세요.');
  const some = role === undefined || role === server ? everybody : everybody.filter((m) => m.roles.includes(role));
  // Only when they decide the order are the numbers of everybody needed.
  const all = sort === 'joined' ? null : await reads.numbers(server), counted = (m, of) => ({ ...m, ...of(m.userId) });
  const found = membersInOrder(all ? some.map((m) => counted(m, all)) : some, { q, sort: SORTS[sort], dir: order }), page = found.slice(offset, offset + limit);
  const its = all ?? (page.length ? await reads.numbers?.(server, page.map((m) => m.userId)) : undefined);
  return {
    total: found.length,
    members: page.map((m) => {
      const n = its?.(m.userId);
      return {
        id: m.userId, username: words(m.username, 100), name: words(m.displayName, 100), avatar: m.avatar, roles: m.roles.slice(0, 250), joinedAt: time(m.joined),
        ...(n && { stats: { messages: whole(n.messages), voiceMinutes: whole(n.voiceMinutes), level: whole(n.level), xp: whole(n.xp), coins: Math.trunc(n.coins), streak: whole(n.dailyStreak) } }),
      };
    }),
    more: found.length > offset + limit,
  };
}
/** Members as Discord's address sends them, for `reads.members`. @param {any} m @param {(ids: string[]) => string[]} inOrder  puts roles in order, the highest first */
export const personFrom = (m, inOrder) => {
  const joined = m.joined_at ? Date.parse(m.joined_at) : null, { id, username, global_name: globalName, avatar } = m.user;
  return { userId: id, username: username || `User ${id.slice(-4)}`, displayName: shownName({ userId: id, nickname: m.nick, globalName, username }), avatar: avatar ? `https://cdn.discordapp.com/avatars/${id}/${avatar}.png?size=64` : null, bot: !!m.user.bot, roles: inOrder(m.roles), joined, joinedAt: joined === null ? null : joinDay(joined) };
};

export async function memberGet({ server, member }, handed) {
  const body = await ask(handed, AT.member(server, member));
  if (!body) throw notHere('이 서버에 그런 멤버가', 'member.list');
  const m = memberView(body), until = time(m.timeoutUntil);
  return {
    id: m.id, username: words(m.username, 100), name: words(m.nick || m.globalName || m.username, 100), bot: m.bot, nick: orNull(m.nick, 100), roles: idsOf(m.roleIds, 250),
    timeoutUntil: until && Date.parse(until) > handed.ports.reads.now() ? until : null, // Discord leaves one that is over where it is
  };
}

// ── settings ──
export async function settingsGet({ server }, handed) {
  const { name, description, systemChannelId, afkChannelId, rulesChannelId, publicUpdatesChannelId, features, premiumSubscriptionCount, ...rest } = settingsView(await mustHave(handed, AT.server(server)), server);
  return {
    ...rest, name: words(name, 100), description: orNull(description, 300), systemChannelId: idOf(systemChannelId), afkChannelId: idOf(afkChannelId), rulesChannelId: idOf(rulesChannelId), publicUpdatesChannelId: idOf(publicUpdatesChannelId),
    features: features.slice(0, 200), premiumSubscriptionCount: whole(premiumSubscriptionCount),
  };
}

const PRESETS = { 1: 'profanity', 2: 'sexual', 3: 'slurs' }, texts = (v, max, letters) => (Array.isArray(v) ? v : []).slice(0, max).map((x) => words(x, letters)).filter(Boolean);
const watches = (m) => ({ words: texts(m.keyword_filter, 1000, 60), regex: texts(m.regex_patterns, 10, 260), allow: texts(m.allow_list, 100, 60) });
/** What a rule looks for, by the number of its kind. */
const TRIGGER = {
  1: (m) => ({ type: 'keyword', ...watches(m) }), 3: () => ({ type: 'spam' }), 4: (m) => ({ type: 'preset', presets: (m.presets ?? []).map((n) => PRESETS[n]).filter(Boolean), allow: texts(m.allow_list, 1000, 60) }),
  5: (m) => ({ type: 'mentions', limit: m.mention_total_limit, raid: !!m.mention_raid_protection_enabled }), 6: (m) => ({ type: 'profile', ...watches(m) }),
};
const ACTION = {
  1: (m) => ({ type: 'block', ...(m.custom_message && { message: words(m.custom_message, 150) }) }), 2: (m) => ({ type: 'alert', channel: String(m.channel_id) }),
  3: (m) => ({ type: 'timeout', seconds: m.duration_seconds }), 4: () => ({ type: 'quarantine' }),
};
const named = (table, number, metadata) => (Object.hasOwn(table, number) ? table[number](metadata ?? {}) : { type: 'other', number: whole(number) });
export async function automodList({ server }, handed) {
  const rules = (await listAt(handed, AT.rules(server), 'MANAGE_GUILD')).map(ruleView);
  return {
    rules: rules.slice(0, 100).map((r) => ({
      rule: r.id, name: words(r.name, 100), on: !!r.enabled, creator: idOf(r.creator_id), trigger: named(TRIGGER, r.trigger_type, r.trigger_metadata),
      actions: (r.actions ?? []).slice(0, 10).map((a) => named(ACTION, a.type, a.metadata)), exemptRoles: idsOf(r.exempt_roles, 20), exemptChannels: idsOf(r.exempt_channels, 50),
    })),
  };
}

const emojiFrom = (id, name, animated) => (id || name ? { id: idOf(id), name: orNull(name, 100), ...(typeof animated === 'boolean' && { animated }) } : null);
export async function welcomeGet({ server }, handed) {
  const [{ features }, w] = await Promise.all([mustHave(handed, AT.server(server)), mustHave(handed, AT.widget(server), 'MANAGE_GUILD')]), widget = widgetView(w);
  // No other server has them.
  const [screen, start] = features?.includes('COMMUNITY') ? await Promise.all([ask(handed, AT.welcome(server), 'MANAGE_GUILD'), ask(handed, AT.onboarding(server), 'MANAGE_GUILD')]) : [null, null];
  return {
    screen: screen && {
      on: screen.enabled ?? features.includes('WELCOME_SCREEN_ENABLED'), description: orNull(screen.description, 300),
      channels: (screen.welcome_channels ?? []).filter((c) => isId(c.channel_id)).slice(0, 5).map((c) => ({ channel: c.channel_id, description: words(c.description, 100) || '-', emoji: emojiFrom(c.emoji_id, c.emoji_name) })),
    },
    onboarding: start && {
      on: !!start.enabled, mode: start.mode === 1 ? 'advanced' : 'default', defaultChannels: idsOf(start.default_channel_ids, 500),
      questions: (start.prompts ?? []).slice(0, 50).map((p) => ({
        id: p.id, title: words(p.title, 100), type: p.type === 1 ? 'dropdown' : 'multiple_choice', single: !!p.single_select, required: !!p.required, first: !!p.in_onboarding,
        answers: (p.options ?? []).slice(0, 50).map((o) => ({ id: o.id, title: words(o.title, 50), description: orNull(o.description, 100), channels: idsOf(o.channel_ids, 500), roles: idsOf(o.role_ids, 250), emoji: emojiFrom(o.emoji?.id, o.emoji?.name, o.emoji?.animated) })),
      })),
    },
    widget: { on: !!widget.enabled, channel: idOf(widget.channelId) },
  };
}

// ── lists ──
export async function inviteList({ server }, handed) {
  const all = (await listAt(handed, AT.invites(server), 'MANAGE_GUILD')).map(inviteView);
  return upTo('invites', all.map((i) => ({
    code: i.code, url: `https://discord.gg/${i.code}`, channel: i.channel && { id: i.channel.id, name: words(i.channel.name, 100) }, maxUses: whole(i.max_uses), maxAge: whole(i.max_age), temporary: !!i.temporary, expiresAt: time(i.expires_at),
    by: person(i.inviter?.id, i.inviter?.global_name || i.inviter?.username), uses: whole(i.uses), createdAt: time(i.created_at),
  })), 1000);
}
export async function webhookList({ server }, handed) {
  const all = (await listAt(handed, AT.webhooks(server), 'MANAGE_WEBHOOKS')).map(webhookView);
  return upTo('webhooks', all.map((w) => ({ webhook: w.id, name: orNull(w.name, 100), channel: idOf(w.channelId), avatar: w.avatarUrl })), 1000);
}
const placeOf = (e) => {
  if (e.entityType === 'EXTERNAL') return e.location ? { kind: 'elsewhere', location: words(e.location, 100) } : null;
  return isId(e.channelId) ? { kind: e.entityType === 'VOICE' ? 'voice' : 'stage', channel: String(e.channelId) } : null;
};
export async function eventList({ server }, handed) {
  const all = (await listAt(handed, AT.eventsCounted(server))).map(eventView);
  return upTo('events', all.map((e) => ({
    event: e.id, name: words(e.name, 100), description: orNull(e.description, 1000), startsAt: moment(e.startTime), endsAt: time(e.endTime), status: e.status.toLowerCase(), place: placeOf(e), creator: idOf(e.creatorId), people: whole(e.userCount),
  })), 200);
}
export async function emojiList({ server }, handed) {
  const all = (await listAt(handed, AT.emojis(server))).map(emojiView);
  return upTo('emojis', all.map((e) => ({ emoji: e.id, name: words(e.name, 100), url: e.url, animated: !!e.animated, available: e.available !== false, creator: idOf(e.creatorId) })), 1000);
}
