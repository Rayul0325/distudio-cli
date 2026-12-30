/**
 * An apply tried out: the engine itself (core/apply.mjs) carries an order out on a copy of the server that is nothing but
 * a value, with a pretend Discord that refuses what the real one would refuse the bot. So a plan says what an apply does
 * because it has done it, and not because the rules are written down a second time.
 */
import { begin, next } from './apply.mjs';
import { plainRole, plainRows } from './apply-compare.mjs';
import { countOrder } from './apply-risks.mjs';
import { describeChannel, describeRole } from './describe.mjs';
import { CHANNEL_TYPES, convertPermissions, permissionsToString } from './discord-values.mjs';
import { EVERYONE, LIMITS, arrange } from './editor-model.mjs';
import { holds, isHigher, judgeChannel, judgeRole } from './standing.mjs';

/** Of two in one person: with a bot of his own nobody but the bot can lack anything. */
const HIMSELF = { id: '', isOwner: true, permissions: [], top: null };
const ROLES_MOST = 250; // with @everyone
const number = (hex) => (hex == null ? null : Number.parseInt(String(hex).slice(1), 16));
/** "No colour" is shown as this grey (decimalToHex). */
const colour = (hex) => (hex == null || String(hex).toLowerCase() === '#99aab5' ? 0 : number(hex));
const emoji = (e) => (e && (e.emoji_id || e.emoji_name) ? { id: e.emoji_id ?? null, name: e.emoji_name ?? null } : null);

/**
 * A server as a plan is given it, in the words of core/apply.mjs. What the editor's words leave out (permissions this app
 * has no name for) is written by no apply either.
 * @param {string} guildId @param {import('./ports.d.ts').ServerNow} server  with `may`
 */
export function pictureOf(guildId, server) {
  const { design, may } = server, real = (id) => (id === EVERYONE ? guildId : id), me = may.me ?? HIMSELF;
  const rows = (list) => (list ?? []).map((o) => ({ id: real(o.id), type: o.type === 'member' ? 1 : 0, allow: permissionsToString(o.allow), deny: permissionsToString(o.deny) }));
  const channels = design.channels.map((c, rank) => ({
    id: c.id, name: c.name, type: CHANNEL_TYPES[c.type] ?? 0, parentId: c.parentId ?? null, rank, rows: rows(c.permissionOverwrites), thread: false, hidden: false,
    topic: c.topic || null, nsfw: !!c.nsfw, bitrate: c.bitrate, userLimit: c.userLimit, rateLimitPerUser: c.rateLimitPerUser, rtcRegion: c.rtcRegion ?? null, videoQualityMode: c.videoQualityMode === 'full' ? 2 : c.videoQualityMode === 'auto' ? 1 : null,
    defaultAutoArchiveDuration: c.defaultAutoArchiveDuration ?? null, defaultThreadRateLimitPerUser: c.defaultThreadRateLimitPerUser ?? null, defaultSortOrder: c.defaultSortOrder ?? null, defaultForumLayout: c.defaultForumLayout,
    defaultReactionEmoji: emoji(c.defaultReactionEmoji), availableTags: (c.availableTags ?? []).map((t) => ({ id: t.id, name: t.name, moderated: !!t.moderated, emoji: emoji(t) })),
  }));
  const unseen = server.hidden.map((id) => ({ id, name: '', type: 0, parentId: null, rank: 0, rows: [], thread: false, hidden: true }));
  return {
    id: guildId, name: '', features: server.features, channels: [...channels, ...unseen],
    roles: design.roles.map((r) => ({
      id: real(r.id), name: r.name, color: colour(r.color), colors: { primaryColor: colour(r.color), secondaryColor: number(r.secondaryColor), tertiaryColor: number(r.tertiaryColor) }, hoist: !!r.hoist, mentionable: !!r.mentionable,
      permissions: permissionsToString(r.permissions), position: r.position, rawPosition: r.position, managed: !!r.managed, unicodeEmoji: r.unicodeEmoji ?? null, iconUrl: r.iconUrl ?? null,
    })),
    person: { ...me, roles: me.roles ?? [] }, botTop: may.bot.top?.position ?? 0, people: server.people,
    archive: { categoryId: server.archive, kept: design.channels.filter((c) => c.archived?.permissionOverwrites).map((c) => ({ channelId: c.id, permissionOverwrites: c.archived.permissionOverwrites })) },
  };
}

const no = (code, message) => ({ error: { code, message } }), LACKS = no(50013, 'Missing Permissions');

/** The copy, and what a request does to it. The bot may do in it what core/standing.mjs says, as in Discord. */
function pretend(picture, server) {
  const world = { ...picture, channels: picture.channels.map((c) => ({ ...c })), roles: picture.roles.map((r) => ({ ...r })) }, all = picture.id;
  let bot = { ...server.may.bot, roles: server.may.bot.roles ?? [] }, last = 0;
  const edited = new Set(), fresh = () => `9${String((last += 1)).padStart(18, '0')}`; // younger than whatever is there
  const channel = (id) => world.channels.find((c) => c.id === id), role = (id) => world.roles.find((r) => r.id === id);
  const inside = (id) => world.channels.filter((c) => c.parentId === id).length, full = (id) => !!id && inside(id) >= LIMITS.perCategory;
  const names = (rows) => rows?.map((o) => ({ id: o.id, allow: convertPermissions(o.allow), deny: convertPermissions(o.deny) }));
  const barred = (about) => { const { no: whole, rows } = judgeChannel(bot, { ...about, everyone: all }); return !!(whole || rows); };
  const barredRole = (live, permissions) => { const { no: whole, without } = judgeRole(bot, live && plainRole(live), permissions === undefined ? undefined : convertPermissions(permissions)); return !!whole || without.length > 0; };
  /** Counts the places anew, from the bottom; whoever has a role on top stands where that role stands now. */
  const count = () => {
    [...world.roles].sort((a, b) => a.rawPosition - b.rawPosition || (isHigher({ id: a.id, position: 0 }, { id: b.id, position: 0 }) ? 1 : -1)).forEach((r, i) => { r.position = i; r.rawPosition = i; });
    const stand = (who) => { const top = who.top && role(who.top.id); return top ? { ...who, top: { id: top.id, position: top.position } } : who; };
    world.person = stand(world.person); bot = stand(bot); world.botTop = bot.top?.position ?? 0;
  };
  const write = (x, { parent, permissionOverwrites, permissions, colors, reason, lockPermissions, type, ...rest }) => {
    Object.assign(x, rest, parent !== undefined && { parentId: parent }, permissionOverwrites && { rows: permissionOverwrites }, permissions !== undefined && { permissions }, colors && { colors: { ...x.colors, ...colors }, color: colors.primaryColor });
    edited.add(x.id);
    return { id: x.id, name: x.name };
  };
  const DO = {
    'channels.create'({ options: o }) {
      const parent = o.parent ? channel(o.parent) : null;
      if (barred({ live: null, parent: parent && plainRows(parent), rows: names(o.permissionOverwrites) })) return LACKS;
      if (world.channels.length >= LIMITS.channels) return no(30013, 'Maximum number of guild channels reached');
      if (full(o.parent) || (o.type === CHANNEL_TYPES.category && world.channels.filter((c) => c.type === o.type).length >= LIMITS.categories)) return no(50035, 'Invalid Form Body');
      // Without rows of its own it gets those of its category.
      const it = { id: fresh(), type: o.type, parentId: null, rank: world.channels.length * 2, rows: parent?.rows ?? [], thread: false, hidden: false };
      world.channels.push(it);
      return write(it, o);
    },
    'channel.edit'({ id, options: o }) {
      const it = channel(id), parent = o.parent && o.parent !== it.parentId ? channel(o.parent) : null;
      if (barred({ live: plainRows(it), parent: parent && plainRows(parent), rows: names(o.permissionOverwrites) })) return LACKS;
      return parent && full(parent.id) ? no(50035, 'Invalid Form Body') : write(it, o);
    },
    'channel.delete'({ id }) {
      if (barred({ live: plainRows(channel(id)) })) return LACKS;
      if (server.needed.includes(id)) return no(50074, 'Cannot delete a channel required for Community guilds');
      world.channels = world.channels.filter((c) => c.id !== id);
      for (const c of world.channels) if (c.parentId === id) c.parentId = null;
      return {};
    },
    'channels.setPositions'({ places }) {
      if (!holds(bot, 'MANAGE_CHANNELS')) return LACKS;
      if (places.some((p) => p.parent && channel(p.channel).parentId !== p.parent && full(p.parent))) return no(50035, 'Invalid Form Body');
      for (const p of places) { const c = channel(p.channel); if (p.position !== undefined) c.rank = p.position; if (p.parent !== undefined) c.parentId = p.parent; }
      return {};
    },
    'roles.create'({ options: o }) {
      if (barredRole(null, o.permissions)) return LACKS;
      if (world.roles.length >= ROLES_MOST) return no(30005, 'Maximum number of guild roles reached');
      const it = { id: fresh(), color: 0, colors: { primaryColor: 0, secondaryColor: null, tertiaryColor: null }, managed: false, unicodeEmoji: null, iconUrl: null, rawPosition: 0.5 };
      world.roles.push(it); count();
      return write(it, o);
    },
    'role.edit'({ id, options: o }) { const it = role(id); return barredRole(it, o.permissions) ? LACKS : write(it, o); },
    'role.delete'({ id }) { if (barredRole(role(id))) return LACKS; world.roles = world.roles.filter((r) => r.id !== id); count(); return {}; },
    'roles.setPositions'({ places }) { if (!holds(bot, 'MANAGE_ROLES')) return LACKS; for (const p of places) role(p.role).rawPosition = p.position; count(); return {}; },
    'roles.renumber'() { count(); return {}; },
    'role.setPosition'({ id, position }) { if (barredRole(role(id))) return LACKS; const it = role(id); it.rawPosition = position + (position > it.position ? 0.5 : -0.5); count(); return {}; },
  };
  return { world, edited, answer: (r) => DO[r.call](r) };
}

/**
 * @param {import('./apply.d.mts').Order} order  from core/apply-read.mjs, with a `yes` to all it needs one for
 * @param {ReturnType<typeof pictureOf>} picture @param {import('./ports.d.ts').ServerNow} server
 * @returns {{ after: { channels: any[], roles: any[] }, results: { success: any[], errors: any[] }, orders: { channel?: number, role?: number } }}
 *   the server as it is then, in the words of the editor and with the ids of the order for what was made; what the engine says of each thing; and
 *   with which number Discord would refuse to put the channels or the roles in order, for the engine only says that it did not come about
 */
export function tryOut(order, picture, server) {
  // Who is there was counted before; here nobody has to be.
  const { world, edited, answer } = pretend({ ...picture, people: { known: true, groups: [] } }, server);
  const orders = {}, send = (r) => { const got = answer(r); if (got.error && r.call.endsWith('.setPositions')) orders[r.call.startsWith('channel') ? 'channel' : 'role'] = got.error.code; return got; };
  let step = begin(order, world);
  while (!step.do.end) {
    const { ask, look, count } = step.do;
    step = next(step.progress, world, ask ? ask.map(send) : look ? { ids: world.channels.map((c) => c.id) } : count ? { counted: countOrder(count) } : undefined);
  }
  if (step.do.end.error) throw new Error(`core/plan-trial: the apply was not begun: ${step.do.end.code ?? step.do.end.error}`);

  const { results, channelIdMap, roleIdMap } = step.progress.job, sentAs = new Map(Object.entries({ ...channelIdMap, ...roleIdMap }).map(([sent, id]) => [id, sent]));
  const called = (id) => (id === picture.id ? EVERYONE : sentAs.get(id) ?? id), was = new Map([...server.design.channels, ...server.design.roles].map((x) => [x.id, x]));
  // With a role goes what the channels say about it.
  const roles = new Set(world.roles.map((r) => called(r.id))), dead = (o) => was.has(o.id) && !roles.has(o.id);
  return {
    results, orders,
    after: {
      channels: arrange(world.channels.filter((c) => !c.hidden).map((c) => {
        const { archived: _, ...said } = edited.has(c.id) ? describeChannel(c) : was.get(c.id);
        const rows = said.permissionOverwrites, same = !rows || (!edited.has(c.id) && !rows.some(dead));
        return { ...said, id: called(c.id), parentId: c.parentId ? called(c.parentId) : undefined, position: c.rank, ...(!same && { permissionOverwrites: rows.filter((o) => !dead(o)).map((o) => ({ ...o, id: called(o.id) })) }) };
      })),
      roles: world.roles.map((r) => { const id = called(r.id), old = was.get(id); return { ...(edited.has(r.id) ? { ...describeRole(r), people: old ? old.people : 0 } : old), id, position: r.position }; }),
    },
  };
}
