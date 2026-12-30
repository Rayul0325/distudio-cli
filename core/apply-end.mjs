/** What an apply has done, for the log channel of the server: looked at once more when it is over, and written as one entry. */
import { createApplyRecord, isBroken } from './apply-record.mjs';
import { changedOptions, sameRole } from './apply-compare.mjs';
import { channelPlaces, roleLadder } from './apply-order.mjs';
import { kindOf } from './apply-tasks.mjs';
import { CHANNEL_TYPES } from './discord-values.mjs';

/** Discord writes the names of text channels small and without spaces. */
const sameName = (a, b) => { const flat = (x) => String(x ?? '').trim().toLowerCase().replace(/\s+/g, '-'); return flat(a) === flat(b); };

/**
 * Says what is true now: a refused edit may have come about by the order step, and after a broken line nobody knows but
 * the server itself. Gives everything there is to note, for `entry`.
 * @param {import('./apply.d.mts').Progress} progress @param {import('./apply.d.mts').Picture} picture @returns {import('./apply.d.mts').Note[]}
 */
export function lookAgain({ order, job, atFirst, movedTo, reordered, troubles, notes, enhanced }, picture) {
  const record = [...notes], note = (...a) => { record.push(a); };
  if (!atFirst) return record;
  const live = new Map(picture.channels.map((c) => [c.id, c])), liveRoles = new Map(picture.roles.map((r) => [r.id, r])), fresh = (now, first) => [...now.values()].filter((x) => !first.includes(x.id));
  const ours = new Set([...Object.values(job.channelIdMap), ...Object.values(job.roleIdMap)]);
  for (const [id, parent] of Object.entries(movedTo)) {
    const c = live.get(id);
    if (!c || ours.has(id)) continue;
    if (atFirst.archiveId && parent === atFirst.archiveId) note('archived', id, c.name, { fields: ['parent'] });
    else note('changed', kindOf(c), id, c.name, { fields: ['parent'] });
  }
  for (const { type, item, isCategory, wasSame, role, wanted, why } of troubles) {
    const [what, act] = type.split('_'), { id, name } = item;
    const kind = what === 'role' || what === 'everyone' ? what : isCategory ? 'category' : kindOf(live.get(id) ?? item);
    if (act === 'positions') { note('failed', { kind: `${what}Order`, why }); continue; }
    if (act === 'delete' && !(what === 'role' ? liveRoles : live).has(id)) { note('deleted', kind, id, name); continue; }
    if (act === 'create' && isBroken(why)) {
      const like = (what === 'role' ? fresh(liveRoles, atFirst.roles) : fresh(live, atFirst.channels).filter((c) => c.type === (CHANNEL_TYPES[item.type] ?? 0))).filter((x) => !ours.has(x.id) && sameName(x.name, name));
      if (like.length === 1) { ours.add(like[0].id); note('made', kind, like[0].id, like[0].name); continue; }
    }
    if (wasSame) continue; // written again as it was: nothing is missing
    if (act === 'update' && role && liveRoles.has(id) && sameRole(liveRoles.get(id), role, { enhanced, icons: picture.features.includes('ROLE_ICONS') })) { note('changed', 'role', id, name); continue; }
    let fields;
    const channel = act === 'update' && wanted && live.get(id);
    if (channel) {
      const now = Object.hasOwn(movedTo, id) ? { ...channel, parentId: movedTo[id] } : channel;
      fields = changedOptions(now, wanted.options);
      const came = wanted.changes.filter((f) => !fields.includes(f));
      if (came.length) {
        if (came.includes('parent') && atFirst.archiveId && wanted.options.parent === atFirst.archiveId) note('archived', id, channel.name, { was: wanted.was, fields: came });
        else note('changed', kind, id, channel.name, { was: wanted.was, fields: came });
      }
      if (!fields.length) continue;
    }
    note('failed', { kind, id, name, why, fields });
  }
  for (const r of job.results.success) {
    const what = r.type.startsWith('role') ? 'role' : 'channel', kind = r.id === 'everyone' ? 'everyone' : /_positions$/.test(r.type) ? `${what}Order` : what === 'role' ? what : kindOf(live.get(r.id) ?? order.channels.find((c) => c.id === r.id));
    if (r.code) note('failed', { kind, id: r.id, name: r.name, why: r.reason ?? '하지 못함' });
    else if (r.failed > 0) note('failed', { kind, why: '일부가 맞지 않을 수 있음' });
  }
  // Only those that were there before and stand in the same category still; new ones and those that left say nothing about the order.
  const places = channelPlaces(picture, movedTo);
  const parted = (before, after, list) => { const written = new Set(list), keep = (one, other) => one.filter((id) => written.has(id) && other.includes(id)); const x = keep(before, after), y = keep(after, before); return x.some((id, i) => id !== y[i]); };
  if (Object.entries(atFirst.places).some(([place, ids]) => parted(ids, places[place] ?? [], reordered.channel))) note('ordered', 'channel');
  if (parted(atFirst.ladder, roleLadder(picture), reordered.role)) note('ordered', 'role');
  return record;
}

/**
 * The entry for the log channel, or null when nothing was changed. `picture`: the server as it is when the entry is written.
 * @param {import('./apply.d.mts').Note[]} notes @param {import('./apply.d.mts').Picture} picture
 * @param {{ who?: string | null, names: boolean, stopped?: boolean, now: Date }} end
 */
export function entry(notes, picture, { who, names, stopped, now }) {
  const record = createApplyRecord(), called = (list) => new Map(list.map((x) => [x.id, x.name]));
  for (const [what, ...about] of notes) record[what](...about);
  const channels = called(picture.channels), roles = called(picture.roles);
  return record.entry({ who, names, stopped, now, nameOf: (kind, id) => (kind === 'role' ? roles : channels).get(id) });
}
