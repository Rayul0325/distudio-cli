/** What an order does to the people who are in the server now, counted from the server itself: see core/danger.mjs. */
import { askedOf, plainRole, plainRows, resolveOverwrites, wantedRows } from './apply-compare.mjs';
import { risksOf } from './danger.mjs';
import { describeChannel, describeRole } from './describe.mjs';
import { sameOverwrites } from './design-rules.mjs';
import { isLocalChannelId } from './discord-values.mjs';
import { judgeChannel, judgeRole, refuseRole } from './standing.mjs';

/**
 * The server before and after an order, in the words of core/danger.mjs. What this person may not do is not done, so it is no risk.
 * `kept`: the channels whose permissions were counted as staying what they are, and why; then nothing may write them either.
 * `ask`: who is here is not known, and it matters: everybody has to be asked for before `countRisks`.
 */
export function beforeAndAfter(guild, who, { roles, channels, deleteRoleIds }) {
  const { categoryId: archiveId, kept: remembered } = guild.archive;
  const kept = {};
  const theRoles = new Map(guild.roles.map((r) => [r.id, r])), theChannels = new Map(guild.channels.map((c) => [c.id, c]));
  const named = (id) => (id === guild.id ? 'everyone' : id);
  const rows = (list) => (list ?? []).map((o) => ({ id: named(o.id), allow: o.allow, deny: o.deny }));
  const live = { roles: guild.roles.map(describeRole), channels: guild.channels.filter((c) => !c.thread).map(describeChannel) };
  const memory = new Map(remembered.map((k) => [k.channelId, k.permissionOverwrites]));
  // In the archive a channel is hidden from all; what counts is what it was before it went there.
  const rowsBefore = new Map(live.channels.map((c) => [c.id, rows(archiveId && c.parentId === archiveId && memory.has(c.id) ? memory.get(c.id) : c.permissionOverwrites)]));
  const askedRoles = new Map(roles.map((r) => [named(r.id), askedOf(r)])), askedChannels = new Map(channels.map((c) => [c.id, askedOf(c)])), gone = new Set(deleteRoleIds.filter((id) => { const r = theRoles.get(id); return r && r.id !== guild.id && !refuseRole(who, plainRole(r)); }));
  const before = { roles: live.roles.map((r) => ({ id: named(r.id), name: r.name, permissions: r.permissions })), channels: live.channels.map((c) => ({ id: c.id, name: c.name, type: c.type, rows: rowsBefore.get(c.id) })) };
  const fresh = Object.fromEntries(roles.filter((r) => typeof r.id === 'string' && r.id.startsWith('role-')).map((r) => [r.id, r.id]));
  const after = {
    roles: before.roles.filter((r) => !gone.has(r.id)).map((r) => {
      const wants = askedRoles.get(r.id)?.permissions, is = theRoles.get(r.id === 'everyone' ? guild.id : r.id);
      if (!Array.isArray(wants) || is.managed) return r;
      const { no, without } = judgeRole(who, plainRole(is), wants);
      return no ? r : { ...r, permissions: wants.filter((p) => !without.includes(p)) };
    }),
    channels: before.channels.map((c, i) => {
      const wants = askedChannels.get(c.id)?.permissionOverwrites, is = live.channels[i];
      if (!Array.isArray(wants) || sameOverwrites(rows(wants), rows(is.permissionOverwrites))) return c;
      const channel = theChannels.get(c.id);
      if (resolveOverwrites(wants, { guildId: guild.id, hasRole: (id) => theRoles.has(id), roleIdMap: fresh, current: channel.rows }).unknown) return c;
      const to = askedChannels.get(c.id).parentId, parent = to && to !== channel.parentId ? theChannels.get(to) : null;
      // A category that is made in this very order is not in Discord yet; it will have the rows it is asked for with.
      const made = to && !theChannels.has(to) && isLocalChannelId(to) ? channels.find((x) => x.id === to) : null;
      const no = judgeChannel(who, { live: plainRows(channel), parent: parent ? plainRows(parent) : made && wantedRows(made.permissionOverwrites, guild.id, {}), rows: wantedRows(wants, guild.id, {}), everyone: guild.id });
      if (no.no || no.rows) { kept[c.id] = no.rows ?? 'rowsNeedRoles'; return c; }
      return { ...c, rows: rows(wants) };
    }).concat(channels.filter((c) => isLocalChannelId(c.id)).map((c) => ({ id: c.id, name: c.name, type: c.type, rows: rows(c.permissionOverwrites) }))),
  };
  const people = guild.people, managed = live.roles.filter((r) => r.managed).map((r) => r.id);
  // Only when it matters is everybody asked for; a large server answers for a while.
  const was = new Set([...before.roles, ...before.channels]);
  const moved = after.roles.length !== before.roles.length || after.roles.some((r) => !was.has(r)) || after.channels.some((c) => !was.has(c) && !isLocalChannelId(c.id));
  return { before, after, managed, people, kept, ask: !people.known && moved };
}

export function countRisks({ before, after, managed, people }) {
  return risksOf(before, after, people.known ? people.groups : [...people.groups, { roles: [], n: null }, ...before.roles.filter((r) => r.id !== 'everyone' && !managed.includes(r.id)).map((r) => ({ roles: [r.id], n: null }))]);
}

/** So large that counting would keep everybody waiting who shares the line with it. `groups`: combinations of roles that somebody holds. */
export const isLarge = ({ channels = 0, groups = 0 }) => channels > 100 || groups > 200;
export const sizeOf = (picture) => ({ channels: picture.channels.filter((c) => !c.thread).length, groups: picture.people.groups.length });

/**
 * What the count of a large server is made from, without the people: as text, so that it can be sent away and held against
 * the server again afterwards. All that `beforeAndAfter` reads has to be in it.
 */
export const serverText = ({ id, roles, channels, archive }, who, known) => JSON.stringify({
  id, known, who, archive: { categoryId: archive.categoryId, kept: archive.kept.map(({ channelId, permissionOverwrites }) => ({ channelId, permissionOverwrites })) },
  roles: roles.map(({ id, name, permissions, position, managed }) => ({ id, name, permissions, position, managed })),
  channels: channels.map(({ id, name, type, parentId, rows, thread }) => ({ id, name, type, parentId, rows, thread })),
});
/** Whether the same combinations of roles are held now as were counted. How many hold each changes the numbers that are shown, and no risk. */
export const sameGroups = (counted, groups) => { const had = new Set(counted.map((g) => g.roles.join())); return groups.length === had.size && groups.every((g) => had.has(g.roles.join())); };
/**
 * The whole count, wherever it is done. `asked`: everybody was asked for already, also without success.
 * @param {{ server: string, groups: { roles: string[], n: number }[], order: Pick<import('./apply.d.mts').Order, 'roles' | 'channels' | 'deleteRoleIds'>, asked: boolean }} what
 * @returns {{ kept: Record<string, string>, risks?: import('./danger.mjs').Risk[] }} without `risks` everybody has to be asked for first
 */
export function countOrder({ server, groups, order, asked }) {
  const { who, known, ...guild } = JSON.parse(server);
  const { kept, ask, ...sides } = beforeAndAfter({ ...guild, people: { known, groups } }, who, order);
  return ask && !asked ? { kept } : { kept, risks: countRisks(sides) };
}

/** While everybody is asked for, it waits as plain data. core/danger.mjs asks whether a thing is the very same as before: what stays is named by its place, and is the same thing again afterwards. */
export function lay({ before, after, managed, people }) {
  const places = (list, all) => { const at = new Map(all.map((x, i) => [x, i])); return list.map((x) => at.get(x) ?? x); };
  return { before, after: { roles: places(after.roles, before.roles), channels: places(after.channels, before.channels) }, managed, people };
}
export function takeUp({ before, after, managed, people }) {
  const things = (list, all) => list.map((x) => (typeof x === 'number' ? all[x] : x));
  return { before, after: { roles: things(after.roles, before.roles), channels: things(after.channels, before.channels) }, managed, people };
}
