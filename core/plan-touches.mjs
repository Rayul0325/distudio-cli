/**
 * What a plan reads and what it changes, as it is in the server: a plain value, the same for the same server whatever else
 * goes on in it. It is worked out from what is sent, so the same question can be asked of the server later. Not in it:
 * everything the outcome does not hang on, like the name of another channel, a new one elsewhere, or how many people there are.
 * What new risks there are is not said by this; they are counted again (`recount` in core/plan.mjs).
 */
import { askedOf } from './apply-compare.mjs';
import { countedOf } from './bot-places.mjs';
import { CHANNEL_FIELDS, ROLE_FIELDS, plainOverwrites, sameKind, storedName } from './design-rules.mjs';
import { isLocalChannelId } from './discord-values.mjs';
import { EVERYONE, LIMITS, roleOrder } from './editor-model.mjs';
import { holds, isHigher, refuseRole } from './standing.mjs';

const sorted = (list) => [...list].sort(), none = (v) => (v === undefined || v === '' || v === false || v === 0 ? null : v);
/** Values that the editor takes for the same are the same here (CHANNEL_FIELDS, ROLE_FIELDS). */
const SAID = {
  permissionOverwrites: plainOverwrites, bitrate: (v) => v ?? 64_000, videoQualityMode: (v) => v ?? 'auto', defaultReactionEmoji: (v) => v?.emoji_id ?? v?.emoji_name ?? null, permissions: (v) => sorted(v ?? []),
  color: (v) => { const c = String(v ?? '').toLowerCase(); return c === '' || c === '#000000' ? '#99aab5' : c; },
};
const said = (fields, x) => Object.fromEntries(Object.keys(fields).map((f) => [f, SAID[f] ? SAID[f](x[f]) : none(x[f])]));
const isLocalRole = (id) => id.startsWith('role-'), VOICE = ['voice', 'stage'];
/** Where channels stand in an order of their own. */
const groupOf = (c) => (c.type === 'category' ? 'categories' : `${c.parentId ?? ''}/${VOICE.includes(c.type) ? 'voice' : 'text'}`);
const isNew = (x) => (x.type === undefined ? isLocalRole(x.id) : isLocalChannelId(x.id));
/** What is made, changed or moved in an order; the rest of it only stands there for the places. */
export const doing = (list) => list.filter((x) => isNew(x) || x.moved || Object.keys(x.was ?? {}).length > 0);

/** @param {Record<string, any>} sends  the order of a plan @param {import('./ports.d.ts').ServerNow} server  with `may` */
export function touchesOf(sends, server) {
  const { channels: here, roles } = server.design, C = new Map(here.map((c) => [c.id, c])), R = new Map(roles.map((r) => [r.id, r])), table = (ids, f) => Object.fromEntries(sorted(new Set(ids)).map((id) => [id, f(id)]));
  const channels = doing(sends.channels), theirRoles = doing(sends.roles), fresh = channels.filter(isNew), freshRoles = theirRoles.filter(isNew), goes = sends.deleteChannelIds, gone = new Set(goes);
  const known = new Set([...sends.channels.map((c) => c.id), ...goes]), knownRoles = new Set([...sends.roles.map((r) => r.id), ...sends.deleteRoleIds]);
  const old = [...channels.filter((c) => !isNew(c)).map((c) => c.id), ...goes], oldRoles = [...theirRoles.filter((r) => !isNew(r)).map((r) => r.id), ...sends.deleteRoleIds];
  // Channels that open for somebody because a role gets more: nothing of theirs is written, but what they say decides it.
  const opened = sends.yes.filter((k) => k.startsWith('channel/') && !k.startsWith('channel/new:')).map((k) => k.split('/')[1]);

  // ── categories: where something comes from and goes to ──
  const from = channels.filter((c) => c.was && 'parentId' in c.was), to = [...from, ...fresh].filter((c) => c.parentId), parents = [...to.map((c) => c.parentId), ...from.map((c) => c.was.parentId)].filter((id) => id && !isLocalChannelId(id));
  const inside = new Map(); for (const c of here) if (c.parentId) inside.set(c.parentId, [...(inside.get(c.parentId) ?? []), c.id]);
  const leaves = new Set([...goes, ...from.map((c) => c.id)]), room = (id) => (inside.get(id) ?? []).filter((c) => !leaves.has(c)).length + to.filter((c) => c.parentId === id).length <= LIMITS.perCategory;

  // ── order: only those the plan knew; somebody new among them is in nobody's way ──
  const places = new Set(channels.filter((c) => c.moved).map(groupOf).filter((g) => !isLocalChannelId(g))), ladder = theirRoles.some((r) => r.moved);

  // ── who is meant in the rows ──
  const rows = [...channels.flatMap((c) => [c.permissionOverwrites, c.was?.permissionOverwrites]), ...[...old, ...opened, ...parents].map((id) => C.get(id)?.permissionOverwrites)].flatMap((l) => l ?? []);
  const meant = new Set(rows.filter((o) => o.type !== 'member' && o.id !== EVERYONE && !isLocalRole(o.id)).map((o) => o.id));
  const stand = (who) => (!who ? null : who.isOwner ? { owner: true } : holds(who, 'ADMINISTRATOR') ? { admin: true } : { permissions: sorted(who.permissions), roles: sorted((who.roles ?? []).filter((id) => meant.has(id))) });
  const { me, bot } = server.may, below = (who, r) => !who || who.isOwner || (!!who.top && isHigher(who.top, r));
  const need = (yes, value) => (yes ? value : null), looks = theirRoles.length > 0;
  // What the bot does hangs on where channels lie, what they say and what roles may, and on nothing else that an order changes. And whoever applies it may have to be allowed to give what comes by it.
  const elsewhere = looks || goes.length > 0 || channels.some((c) => { const a = askedOf(c); return 'parentId' in a || 'permissionOverwrites' in a; }), brings = sends.yes.filter((k) => k.startsWith('bot/')).map((k) => k.split('/')[2]).filter((id) => R.has(id));

  return {
    channels: table(old, (id) => { const c = C.get(id); return c ? { ...said(CHANNEL_FIELDS, c), parentId: c.parentId ?? null, ...(gone.has(id) && { needed: server.needed.includes(id), ...(c.type === 'category' && { inside: sorted(inside.get(id) ?? []) }) }) } : null; }),
    opened: table(opened.filter((id) => !old.includes(id)), (id) => (C.has(id) ? { rows: plainOverwrites(C.get(id).permissionOverwrites) } : null)),
    parents: table(parents, (id) => { const c = C.get(id); return c ? { type: c.type, rows: plainOverwrites(c.permissionOverwrites), room: room(id) } : null; }),
    places: table(places, (g) => here.filter((c) => known.has(c.id) && groupOf(c) === g).map((c) => c.id)),
    roles: table(oldRoles, (id) => { const r = R.get(id); return r ? { ...said(ROLE_FIELDS, r), managed: !!r.managed, mine: below(me, r), bots: below(bot, r) } : null; }),
    ladder: need(ladder, { roles: roleOrder(roles).filter((id) => knownRoles.has(id)), me: me && !me.isOwner ? me.top?.id ?? null : null, bot: bot.top?.id ?? null }),
    rowRoles: table(meant, (id) => (R.has(id) ? sorted(R.get(id).permissions ?? []) : null)),
    everyone: sorted(R.get(EVERYONE)?.permissions ?? []),
    // Whoever holds one of these sees a channel that says nothing about him.
    sight: need(opened.length > 0, sorted(roles.filter((r) => r.permissions?.some((p) => p === 'VIEW_CHANNEL' || p === 'ADMINISTRATOR')).map((r) => r.id))),
    archive: need(parents.length > 0, server.archive), unseen: need(channels.some((c) => c.moved), server.hidden.length > 0),
    can: {
      colours: need(looks, server.features.includes('ENHANCED_ROLE_COLORS')), icons: need(looks, server.features.includes('ROLE_ICONS')), community: need(fresh.length > 0, server.features.includes('COMMUNITY')),
      level: need(channels.some((c) => 'bitrate' in askedOf(c)), server.level), channels: need(fresh.length > 0, here.length + server.hidden.length + fresh.length - goes.length <= LIMITS.channels), roles: need(freshRoles.length > 0, roles.length + freshRoles.length - sends.deleteRoleIds.length <= 250),
    },
    me: stand(me), bot: stand(bot), bots: need(elsewhere && server.bots, server.bots && countedOf(server.bots)), brings: table(brings, (id) => { const r = R.get(id); return me && refuseRole(me, { id, position: r.position, managed: r.managed }, r.permissions ?? []); }),
    // Perhaps somebody has made by hand what is to be made here.
    alike: { channels: Object.fromEntries(fresh.map((c) => [c.id, sorted(here.filter((x) => sameKind(x.type, c.type) && storedName(x.name) === storedName(c.name)).map((x) => x.id))])), roles: Object.fromEntries(freshRoles.map((r) => [r.id, sorted(roles.filter((x) => x.name === r.name).map((x) => x.id))])) },
  };
}

const differs = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
/**
 * What is not as it was, by what a person knows it by. Both sides are answers of `touchesOf` for the same order.
 * @returns {{ what: 'channel' | 'role' | 'channelOrder' | 'roleOrder' | 'person' | 'bot' | 'botSettings' | 'server', id?: string, field?: string }[]}
 */
export function changedBetween(was, now) {
  const out = [], say = (what, id, field) => out.push({ what, ...(id && { id }), ...(field && { field }) });
  const tables = (what, a, b) => { for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) if (differs(a[id], b[id])) { const x = a[id], y = b[id]; if (!x || !y || Array.isArray(x)) say(what, id, x && !y ? 'gone' : undefined); else for (const f of Object.keys(x)) if (differs(x[f], y[f])) say(what, id, f === 'rows' ? 'permissionOverwrites' : f); } };
  for (const k of ['channels', 'opened', 'parents']) tables('channel', was[k], now[k]);
  for (const k of ['roles', 'rowRoles']) tables('role', was[k], now[k]);
  for (const g of Object.keys(was.places)) if (differs(was.places[g], now.places[g])) say('channelOrder', g === 'categories' ? undefined : g.split('/')[0]);
  if (differs(was.ladder, now.ladder)) say('roleOrder');
  if (differs(was.everyone, now.everyone)) say('role', EVERYONE, 'permissions');
  if (differs(was.sight, now.sight)) say('role', undefined, 'permissions');
  if (differs(was.me, now.me)) say('person', undefined, 'permissions');
  if (differs(was.bot, now.bot)) say('bot', undefined, 'permissions');
  if (differs(was.bots, now.bots)) say('botSettings');
  if (differs(was.brings, now.brings)) say('person', undefined, 'roles');
  for (const k of ['archive', 'unseen', 'can']) if (differs(was[k], now[k])) say('server', undefined, k);
  for (const [k, what] of [['channels', 'channel'], ['roles', 'role']]) if (differs(was.alike[k], now.alike[k])) say(what, undefined, 'alike');
  return out;
}
