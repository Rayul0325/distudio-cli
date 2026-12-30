/**
 * AN UNDO DELETES ONLY WHAT IS PROVEN OURS: what Discord itself has told us we made (`made` in core/apply-journal.mjs). What only
 * looks like it stays and is named; and where something may have been made again already, no second one is made beside it.
 *
 * Taking an apply back: its state of before, what it left (core/apply-journal.mjs) and the server of now are held against
 * each other, field by field. Only what is now as we left it goes back; whatever somebody has changed since stays and is
 * named. What comes out is an order for the same engine that applies a design (core/apply.mjs), so an undo is judged step by
 * step by what the person may do in Discord, as every apply is.
 *
 * It can be asked again at any time: what is back already needs nothing, and what was deleted and made again is known by
 * the notes under its new id. So an undo that was cut off is carried on by asking once more.
 */
import { askedOf } from './apply-compare.mjs';
import { askedBy, leftOf, sameTags } from './apply-journal.mjs';
import { readOrder } from './apply-read.mjs';
import { designOf, rowsIn } from './apply-state.mjs';
import { canonicalText } from './canonical.mjs';
import { yesTo } from './danger.mjs';
import { CHANNEL_FIELDS, ROLE_FIELDS } from './design-rules.mjs';
import { unknownPermissionBits } from './discord-values.mjs';
import { diffDesign, rebase, syncOrder, withIds } from './editor-model.mjs';
import { deletesIn, needsYes, recount } from './plan.mjs';
import { doing, touchesOf } from './plan-touches.mjs';

/** What is made again goes into the order under this name with its old id behind it. */
const AGAIN = { channels: 'c-again-', roles: 'role-again-' }, KINDS = ['channels', 'roles'], ONE = { channels: 'channel', roles: 'role' };
/** Old id → the one it has now, for what an undo has already made again. @param {import('./apply-journal.mjs').Journal} journal @returns {Map<string, string>} */
export function madeAgainIn(journal) {
  return new Map(KINDS.flatMap((k) => { const gone = new Set(journal.gone[k]); return Object.entries(journal.made[k]).flatMap(([id, sent]) => (sent?.startsWith(AGAIN[k]) && gone.has(sent.slice(AGAIN[k].length)) ? [[sent.slice(AGAIN[k].length), id]] : [])); }));
}

const FIELD = {
  name: '이름', topic: '주제', parentId: '카테고리', permissionOverwrites: '권한', permissions: '권한', nsfw: '연령 제한', rateLimitPerUser: '슬로우 모드', bitrate: '음질', userLimit: '인원', rtcRegion: '지역', videoQualityMode: '화질', availableTags: '태그',
  defaultReactionEmoji: '기본 반응', order: '차례', color: '색', secondaryColor: '색', tertiaryColor: '색', hoist: '따로 보이기', mentionable: '부를 수 있는지', unicodeEmoji: '역할 이모지',
};
const STAYS = {
  changed: '그 뒤에 누가 고쳐서 그대로 둡니다', gone: '그 뒤에 누가 지워서 되돌리지 않습니다.', hidden: '봇이 지금 볼 수 없는 채널이라 그대로 둡니다.', used: '그 뒤에 다른 채널이 들어와서 카테고리를 그대로 둡니다.', unseen: '봇이 볼 수 없는 채널이 안에 있을 수 있어서 카테고리를 그대로 둡니다.',
  maybe: '적용할 때 우리가 만든 것일 수도 있지만 증거가 없어서 그대로 둡니다. 직접 확인하고, 필요 없으면 디스코드에서 지우세요.', again: '전에 있던 것을 이미 다시 만든 것일 수도 있어서 새로 만들지 않았습니다. 아니라면 이것의 이름을 바꾼 뒤에 다시 되돌리세요.', notKept: '고치기 전의 값이 남아 있지 않아서 그대로 둡니다',
};
const LOST = {
  messages: '지운 채널은 새로 만듭니다. 안의 글과 그 채널에 둔 봇 설정, 초대, 웹후크는 되돌아오지 않습니다.', holders: '지운 역할은 새로 만듭니다. 누가 가지고 있었는지는 되돌아오지 않습니다.', settings: '새로 만든 채널의 슬로우 모드 같은 설정 일부는 되돌아오지 않습니다.',
  look: '역할의 그림이나 색 일부는 되돌아오지 않습니다.', tags: '지운 태그는 새로 만들지만 글에 붙어 있던 것은 되돌아오지 않습니다.', reaction: '포럼의 기본 반응은 없던 때로 되돌릴 수 없습니다.', bots: '봇이나 연동이 만든 역할은 옮길 수 없어서, 그 역할보다 위인지 아래인지는 전과 다를 수 있습니다.', place: '있던 카테고리가 그 뒤에 없어져서 그 자리로는 돌아가지 않습니다.', unknown: 'DIStudio가 아직 모르는 권한 일부는 되돌아오지 않습니다.',
};
/** What can be said when a channel is made (channelCreate in core/apply-tasks.mjs). */
const MADE_WITH = { 0: ['topic', 'nsfw', 'rateLimitPerUser'], 5: ['topic', 'nsfw', 'rateLimitPerUser'], 2: ['nsfw', 'bitrate', 'userLimit', 'rtcRegion', 'videoQualityMode'], 13: ['nsfw', 'bitrate', 'userLimit', 'rtcRegion'] }, KEPT = new Set(['id', 'name', 'type', 'parentId', 'rows']);
/** And what can be changed of one that is there (channelUpdate); besides its name, category and permissions nothing else is ever written. */
const TEXT = ['topic', 'nsfw', 'rateLimitPerUser'], VOICE = ['bitrate', 'userLimit', 'rtcRegion'], FORUM = ['topic', 'nsfw', 'defaultAutoArchiveDuration', 'defaultThreadRateLimitPerUser', 'defaultSortOrder', 'defaultReactionEmoji', 'availableTags'];
const WRITTEN = { text: TEXT, announcement: TEXT, voice: [...VOICE, 'videoQualityMode'], stage: VOICE, forum: [...FORUM, 'defaultForumLayout'], media: FORUM, category: [] };

/** What does not come back, whatever is done; the same before and after the undo. @returns {{ what: 'channel' | 'role', id: string, name: string, code: string, why: string }[]} */
function lostIn(before, journal, features) {
  const out = [], goneC = new Set(journal.gone.channels), goneR = new Set(journal.gone.roles), say = (what, x, code) => out.push({ what, id: x.id, name: x.name, code, why: LOST[code] });
  /** Rows with a permission this app has no name for, that is not in them any more. */
  const strange = (rows, is = []) => rows.some((o) => { const x = is.find((y) => y[0] === o[0]) ?? [0, 0, 0, 0]; return (unknownPermissionBits(o[2]) & ~BigInt(x[2])) | (unknownPermissionBits(o[3]) & ~BigInt(x[3])); });
  for (const c of before.channels) {
    if (goneC.has(c.id)) {
      if (c.type !== 4) say('channel', c, 'messages');
      if (MADE_WITH[c.type] ? Object.keys(c).some((f) => !KEPT.has(f) && !MADE_WITH[c.type].includes(f)) : c.rateLimitPerUser) say('channel', c, 'settings');
      if (strange(rowsIn(before, c))) say('channel', c, 'unknown');
      continue;
    }
    const w = Object.hasOwn(journal.wrote, c.id) ? journal.wrote[c.id] : null; if (!w) continue;
    if (w.defaultReactionEmoji && !c.defaultReactionEmoji) say('channel', c, 'reaction');
    if (Object.hasOwn(w, 'availableTags') && (c.availableTags ?? []).some((t) => !(w.availableTags ?? []).some((x) => x.id === t.id))) say('channel', c, 'tags');
    if (Object.hasOwn(w, 'rows') && strange(rowsIn(before, c).filter((o) => !goneR.has(o[0])), w.rows ?? [])) say('channel', c, 'unknown');
  }
  for (const c of before.channels) if (!goneC.has(c.id) && goneR.size && strange(rowsIn(before, c).filter((o) => goneR.has(o[0])))) say('channel', c, 'unknown');
  for (const r of before.roles) {
    const w = goneR.has(r.id) ? {} : Object.hasOwn(journal.wrote, r.id) ? journal.wrote[r.id] : null; if (!w) continue; const [grey, second, third] = r.colors ?? [];
    if (goneR.has(r.id)) { say('role', r, 'holders'); if (unknownPermissionBits(r.permissions)) say('role', r, 'unknown'); }
    const colours = goneR.has(r.id) || w.colors, emoji = goneR.has(r.id) || w.unicodeEmoji !== undefined;
    if ((goneR.has(r.id) && r.icon) || (colours && (grey === 0x99aab5 || ((second != null || third != null) && !features.includes('ENHANCED_ROLE_COLORS')))) || (emoji && r.unicodeEmoji && !features.includes('ROLE_ICONS'))) say('role', r, 'look');
  }
  return out;
}

/** The notes as they can be held against the server of now. What was deleted and is still there was not deleted. Of what is not whole in `before` nobody knows what was changed. */
function known(before, notes, now) {
  const here = { channels: new Set(now.channels.map((c) => c.id)), roles: new Set(now.roles.map((r) => r.id)) }, journal = { ...notes, wrote: { ...notes.wrote }, gone: Object.fromEntries(KINDS.map((k) => [k, notes.gone[k].filter((id) => !here[k].has(id))])) }, bare = [];
  if (before.full) {
    const full = new Set(before.full), rows = new Set(before.channels.filter((c) => c.rows !== undefined).map((c) => c.id)), words = { rows: 'permissionOverwrites', colors: 'color' };
    for (const [id, w] of Object.entries(notes.wrote)) {
      if (full.has(id) || Object.hasOwn(notes.made.channels, id) || Object.hasOwn(notes.made.roles, id)) continue;
      const lost = Object.keys(w).filter((f) => f !== 'parentId' && !(f === 'rows' && rows.has(id))); if (!lost.length) continue;
      journal.wrote[id] = Object.fromEntries(Object.entries(w).filter(([f]) => !lost.includes(f))); bare.push([here.roles.has(id) ? 'roles' : 'channels', id, lost.map((f) => words[f] ?? f)]);
    }
  }
  return { journal, bare };
}
/** What is aimed at without these new things, and without what would have to be made inside of them. */
function without(aim, left, sent) {
  const ids = new Set(sent), there = new Map(left.channels.map((c) => [c.id, c])); if (!ids.size) return { aim, ids };
  for (const c of aim.channels) if (ids.has(c.parentId) && !there.has(c.id)) ids.add(c.id);
  const rows = withoutRowsOf(ids);
  return { ids, aim: { ...aim, roles: aim.roles.filter((r) => !ids.has(r.id)), channels: aim.channels.filter((c) => !ids.has(c.id)).map((c) => rows(ids.has(c.parentId) ? { ...c, parentId: there.get(c.id)?.parentId ?? null } : c)) } };
}
const withoutRowsOf = (dead) => (c) => (dead.size && c.permissionOverwrites?.some((o) => o.type !== 'member' && dead.has(o.id)) ? { ...c, permissionOverwrites: c.permissionOverwrites.filter((o) => o.type === 'member' || !dead.has(o.id)) } : c);
const SAME = { channels: { ...CHANNEL_FIELDS, parentId: (a, b) => (a ?? null) === (b ?? null) }, roles: ROLE_FIELDS };
const fail = () => { throw new Error('core/undo: everything new has its id'); };

/**
 * @param {{ before: import('./apply-state.mjs').State, journal: import('./apply-journal.mjs').Journal, now: import('./editor-model.d.mts').Design, hidden?: string[], features?: string[] }} from
 *   `now`: the server as it is, in the words of the editor, read by core/apply-state.mjs like the other two: who stands first of two with the same
 *   number has to be answered alike; `hidden`: channels of it the bot cannot see
 * @returns {{ sends: Record<string, any>, nothing: boolean, untouched: any[], theirs: Record<string, string[]>, lost: any[], goes: Record<'channels' | 'roles', string[]>, again: Record<'channels' | 'roles', string[]>, held: number }}
 *   `sends`: the order for the engine, without a yes to anything; `theirs`: what others have changed of ours, by id: goes into the notes when the undo begins, so that
 *   what is theirs now is not taken for ours again when it is carried on; `goes`: what we made and what goes away again; `again`: old ids of what is made again now; `held`: how many are not made again,
 *   for they may be there already
 */
export function undoOf({ before, journal: notes, now, hidden = [], features = [] }) {
  const { journal, bare } = known(before, notes, now), sure = (notes.maybe ?? []).filter((m) => [...now.channels, ...now.roles].some((x) => x.id === m.id && x.name === m.name));
  const made = madeAgainIn(journal), unseen = new Set(hidden);
  const names = Object.fromEntries(KINDS.flatMap((k) => journal.gone[k].map((id) => [id, made.get(id) ?? `${AGAIN[k]}${id}`])));
  const nowBy = { channels: new Map(now.channels.map((c) => [c.id, c])), roles: new Map(now.roles.map((r) => [r.id, r])) };
  let left = designOf(leftOf(before, journal)), aim = withIds(designOf(before), names);
  const held = without(aim, left, sure.filter((m) => m.sent.includes('-again-')).map((m) => m.sent)); aim = held.aim;
  // With a role that somebody has deleted since went what the channels said about it: that is no change of the channels.
  const alive = withoutRowsOf(new Set(left.channels.flatMap((c) => (c.permissionOverwrites ?? []).filter((o) => o.type !== 'member' && !nowBy.roles.has(o.id)).map((o) => o.id)))); left = { ...left, channels: left.channels.map(alive) }; aim = { ...aim, channels: aim.channels.map(alive) };
  const leftBy = { channels: new Map(left.channels.map((c) => [c.id, c])), roles: new Map(left.roles.map((r) => [r.id, r])) };
  aim.channels = aim.channels.map((c) => {
    const l = leftBy.channels.get(c.id); if (!l) return c;
    // "Was not set" has to be said, or nothing is; and what nobody can write is as it is.
    const may = new Set(['name', 'permissionOverwrites', ...WRITTEN[l.type] ?? []]), other = Object.fromEntries(Object.keys(CHANNEL_FIELDS).flatMap((f) => (!may.has(f) ? [[f, l[f]]] : c[f] === undefined && l[f] !== undefined ? [[f, null]] : [])));
    // A tag that is made again has a new number.
    const tags = c.availableTags?.map((t) => (l.availableTags?.some((x) => x.id === t.id) ? t : l.availableTags?.find((x) => sameTags([x], [t]) && !c.availableTags.some((y) => y.id === x.id)) ?? t));
    return { ...c, ...other, ...(tags && { availableTags: tags }) };
  });

  const ours = diffDesign(left, aim), theirs = diffDesign(left, now), off = diffDesign(now, aim), untouched = [], lost = lostIn(before, journal, features), goes = { channels: [], roles: [] }, given = journal.theirs ?? {}, theirsNow = { ...given }, moved = { channels: new Set(), roles: new Set() }, mine = {};
  const stay = (what, x, code, fields = []) => { const which = [...new Set(fields.map((f) => FIELD[f] ?? '설정'))]; untouched.push({ what: ONE[what], id: x.id, name: x.name, code, why: `${STAYS[code]}${which.length ? `: ${which.join(', ')}` : ''}` }); };
  for (const m of sure) untouched.push({ what: m.what, id: m.id, name: m.name, code: m.sent.includes('-again-') ? 'again' : 'maybe', why: STAYS[m.sent.includes('-again-') ? 'again' : 'maybe'] });
  for (const [k, id, fields] of bare) if (nowBy[k].has(id)) stay(k, nowBy[k].get(id), 'notKept', fields);
  for (const k of KINDS) {
    const is = nowBy[k], was = leftBy[k], other = new Map(theirs[k].map((d) => [(d.after ?? d.before).id, d.fields])), wrong = new Set(off[k].filter((d) => d.fields.includes('order')).map((d) => d.after.id)), want = new Map(aim[k].map((x) => [x.id, x]));
    // As we left it, in the places of before; field by field it gets back what it had.
    const next = new Map(aim[k].map((x) => [x.id, was.has(x.id) ? { ...was.get(x.id), position: x.position, ...(x.archived && { archived: x.archived }) } : x])), kept = [];
    for (const d of ours[k]) {
      const { id } = d.after ?? d.before, l = was.get(id), n = is.get(id), a = want.get(id), changed = [...other.get(id) ?? [], ...(Object.hasOwn(given, id) ? given[id] : [])];
      if (d.kind === 'added') { // we have deleted it
        if (a.parentId && !is.has(a.parentId) && !String(a.parentId).startsWith(AGAIN.channels)) lost.push({ what: 'channel', id: before.channels.find((c) => names[c.id] === id).id, name: a.name, code: 'place', why: LOST.place });
        continue;
      }
      if (!n) { if (unseen.has(id)) stay(k, l, 'hidden'); else if (d.kind !== 'removed') stay(k, l, 'gone'); continue; }
      if (d.kind === 'removed') { // we have made it
        const its = changed.filter((f) => f !== 'order');
        if (its.length) { stay(k, n, 'changed', its); theirsNow[id] = its; kept.push(l); } else goes[k].push(id);
        continue;
      }
      const both = [];
      for (const f of d.fields) {
        if (f === 'order') { if (changed.includes('parentId')) both.push('parentId'); else if (!changed.includes(f)) moved[k].add(id); else if (wrong.has(id)) both.push(f); continue; }
        if (changed.includes(f)) { if (!SAME[k][f](n[f], a[f])) both.push(f); continue; } // or it is back already
        if (f === 'defaultReactionEmoji' && !a[f]) continue; // the engine cannot take one away; it is among what is lost
        if (f === 'parentId' && a.parentId && !is.has(a.parentId) && !String(a.parentId).startsWith(AGAIN.channels)) { lost.push({ what: 'channel', id, name: n.name, code: 'place', why: LOST.place }); continue; }
        next.get(id)[f] = a[f]; if (f === 'parentId') moved[k].add(id);
      }
      if (both.length) { stay(k, n, 'changed', both); theirsNow[id] = [...new Set([...theirsNow[id] ?? [], ...both])]; }
    }
    // Whoever came into a category by our hand and was cut off there before he was put in his place: Discord has put him somewhere.
    if (k === 'channels') {
      const place = (c) => (c.type === 'category' ? 'categories' : `${c.parentId ?? ''}/${['voice', 'stage'].includes(c.type) ? 'voice' : 'text'}`), amiss = new Set([...wrong].map((id) => place(want.get(id))));
      for (const [id, l] of was) { const n = is.get(id), a = want.get(id); if (n && a && journal.wrote[id]?.parentId !== undefined && !journal.order[place(l)]?.includes(id) && place(n) === place(l) && place(l) === place(a) && amiss.has(place(a))) moved[k].add(id); }
    }
    // A role that was only just made stands where Discord puts it.
    if (k === 'roles') for (const id of Object.keys(journal.made.roles)) if (wrong.has(id) && !journal.ladder?.includes(id)) moved[k].add(id);
    // A category of ours in which something else stands by now stays, and with it what holds it.
    if (k === 'channels') for (const id of [...goes.channels]) {
      if (was.get(id).type !== 'category') continue;
      const inside = now.channels.filter((c) => c.parentId === id && !goes.channels.includes(c.id) && !(moved.channels.has(c.id) && next.get(c.id).parentId !== id));
      if (hidden.length && !inside.length) { goes.channels = goes.channels.filter((x) => x !== id); stay(k, is.get(id), 'unseen'); kept.push(was.get(id)); } else if (inside.length) { goes.channels = goes.channels.filter((x) => x !== id); stay(k, is.get(id), 'used'); kept.push(was.get(id)); }
    }
    // What stays although we made it stands in the places of before right behind the one it stands behind now.
    const row = left[k].map((x) => x.id), up = k === 'channels' ? 1 : -1;
    for (const x of kept) { let at = row.indexOf(x.id) - 1; while (at >= 0 && !want.has(row[at])) at -= 1; next.set(x.id, { ...x, position: (at >= 0 ? want.get(row[at]).position : -1) + up * 0.5 }); }
    mine[k] = [...next.values()];
  }
  // Among roles only those count as neighbours that can be moved; a bot's role stays where it is and as it is.
  const free = (list) => list.filter((r) => !r.managed), target = rebase({ ...left, roles: free(left.roles) }, { channels: mine.channels, roles: free(mine.roles) }, now, moved), { seen: _, ...sends } = syncOrder(now, target, 'changed', true, fail).order;
  if (amongBots(before, journal, names, now, target, goes.roles)) lost.push({ what: 'roleOrder', code: 'bots', why: LOST.bots });
  const nothing = !doing(sends.channels).length && !doing(sends.roles).length && !sends.deleteChannelIds.length && !sends.deleteRoleIds.length;
  return { sends: JSON.parse(JSON.stringify({ ...sends, remake: true })), nothing, untouched, theirs: theirsNow, lost, goes: { channels: sends.deleteChannelIds, roles: sends.deleteRoleIds }, again: Object.fromEntries(KINDS.map((k) => [k, journal.gone[k].filter((id) => !made.has(id) && !held.ids.has(names[id]))])), held: held.ids.size };
}

/**
 * Whether an undo has come to its end, asked once more after it ran. Where others have moved things about as well there may be more than one way to
 * say who has moved, so an order that was taken by Discord is not asked for a second time. @param {ReturnType<typeof undoOf>} rest @param {boolean} orderFailed
 */
export function isUndone({ nothing, sends, held }, orderFailed) {
  if (held) return false;
  const onlyMoves = (list) => doing(list).every((x) => x.was && !Object.keys(x.was).length);
  return nothing || (!orderFailed && !sends.deleteChannelIds.length && !sends.deleteRoleIds.length && onlyMoves(sends.channels) && onlyMoves(sends.roles));
}

/**
 * The engine puts roles in order without touching those of bots: the others share the places they hold between them. So one
 * may come to stand on the other side of a bot's role than before. Is there one, and is it by what we did?
 */
function amongBots(before, journal, names, now, target, goes) {
  const up = (list) => [...list].sort((a, b) => a.position - b.position), bots = new Set(now.roles.filter((r) => r.managed).map((r) => r.id)); if (!bots.size) return false;
  const known = new Set(now.roles.map((r) => r.id)), free = up(target.roles).map((r) => r.id).filter((id) => !bots.has(id)), then = [...free.filter((id) => !known.has(id)), ...up(now.roles).map((r) => r.id).filter((id) => !goes.includes(id))].map((id) => (bots.has(id) ? id : free.shift()));
  const place = (ids) => new Map(ids.map((id, i) => [id, i])), was = place(before.roles.map((r) => names[r.id] ?? (r.id === before.id ? 'everyone' : r.id))), left = place(leftOf(before, journal).roles.map((r) => (r.id === before.id ? 'everyone' : r.id))), is = place(then), here = place(up(now.roles).map((r) => r.id)), above = (at, a, b) => at.get(a) > at.get(b);
  return [...bots].some((b) => was.has(b) && left.has(b) && [...was.keys()].some((f) => !bots.has(f) && is.has(f) && above(was, f, b) !== above(is, f, b) && (!known.has(f) || above(left, f, b) !== above(was, f, b) || above(here, f, b) !== above(is, f, b))));
}

/**
 * What has to be written down again of the channels that are back in the archive: what they were before they first went
 * there. The engine writes down what they are when they go in, and that is only what we had made of them. Of one that
 * nothing was known about before nothing is known again.
 * @returns {({ remember: { channel: any, parent: any } } | { forget: string })[]} as `keep` in core/apply.d.mts
 */
export function memoriesOf(before, journal) {
  const made = madeAgainIn(journal), area = (state) => state.channels.filter((c) => before.archive && c.parentId === before.archive), inside = new Set(area(leftOf(before, journal)).map((c) => c.id)), memory = new Map(before.memory.map((m) => [m.id, m])), raw = (rows) => rows.map(([id, type, allow, deny]) => ({ id, type, allow, deny }));
  return area(before).flatMap((c) => {
    const id = made.get(c.id) ?? c.id, m = memory.get(c.id); if (!inside.has(id) || (id === c.id && journal.wrote[id]?.parentId === undefined)) return [];
    return m?.rows ? [{ remember: { channel: { id, name: c.name, parent_id: m.parentId, permission_overwrites: raw(m.rows) }, parent: m.parentRows && { id: m.parentId, name: m.parentName, permission_overwrites: raw(m.parentRows) } } }] : [{ forget: id }];
  });
}

/** Whoever undoes: with nobody named as if he might do everything, so that what is asked of the owner does not hang on who asks. */
export const asAnybody = (server) => ({ ...server, may: { ...server.may, me: null } });

/**
 * The undo with what it does to people. `reasons`: why the owner has to say yes; empty when he need not.
 * @param {{ before: any, after: any }} record @param {import('./apply-state.mjs').State} now  @param {import('./ports.d.ts').ServerNow} server  the same moment, with `may` @param {string[] | null} handedOut  as in `makePlan`
 * @param {Record<string, boolean>} used  of the channels and roles we made: is there a message, a thread or somebody in it, does something speak of it? One that is not named counts as used
 * @param {number | null} [changedLately]  as in `needsYes` @param {boolean} [foreign]  did somebody else apply it, or the web?
 * @returns {null | (ReturnType<typeof undoOf> & { risks: any[], reasons: { code: string, why: string }[], used: Record<'channels' | 'roles', string[]> })} null: it cannot be asked for, for it would be more than a server holds
 */
export function workOutUndo({ before, after }, now, server, handedOut, used, changedLately = 0, foreign = false) {
  const u = undoOf({ before: before.state, journal: after.journal, now: designOf(now), hidden: now.hidden, features: server.features });
  if (u.sends.channels.length > 500 || u.sends.roles.length > 250) return null;
  const { risks } = recount({ guildId: before.state.id, sends: { ...u.sends, yes: [] }, kept: { risks: [] } }, server, handedOut), sends = { ...u.sends, yes: yesTo(risks) }, kinds = new Map(server.design.channels.map((c) => [c.id, c.type])), people = new Map(server.design.roles.map((r) => [r.id, r.people]));
  // Rows that channels have for a role and that this apply did not give it. What a hidden channel has nobody knows.
  const goes = new Set(u.goes.channels), left = leftOf(before.state, after.journal), had = new Map(left.channels.map((c) => [c.id, new Set(rowsIn(left, c).map((o) => o[0]))])), given = new Set(now.channels.flatMap((c) => (goes.has(c.id) ? [] : rowsIn(now, c).filter((o) => o[1] === 0 && (o[2] !== '0' || o[3] !== '0') && !had.get(c.id)?.has(o[0])).map((o) => o[0]))));
  const full = { channels: u.goes.channels.filter((id) => kinds.get(id) !== 'category' && used[id] !== false), roles: u.goes.roles.filter((id) => people.get(id) !== 0 || used[id] !== false || given.has(id) || now.hidden.length > 0) };
  return {
    ...u, sends, risks, used: full,
    reasons: [
      ...(full.channels.length ? [{ code: 'messages', why: `글이 있거나 비었는지 알 수 없는 채널 ${full.channels.length}개가 사라집니다.` }] : []), ...(full.roles.length ? [{ code: 'holders', why: `가진 사람이나 쓰는 곳이 있거나, 있는지 알 수 없는 역할 ${full.roles.length}개가 사라집니다.` }] : []),
      ...(foreign ? [{ code: 'others', why: '다른 사람이나 웹에서 적용한 것을 되돌립니다.' }] : []), ...needsYes({ sends, kept: { risks } }, changedLately).filter((r) => r.code !== 'deletes'),
    ],
  };
}
/**
 * All that is worked out before an undo, once for a call and away from the main thread (server-utils/shared/side.mjs). `work` counts what it does as if whoever asks
 * might do all of it: that is what the owner is asked, whoever undoes.
 * @param {{ id: string, before: import('./apply-state.mjs').State, journal: import('./apply-journal.mjs').Journal, now: import('./apply-state.mjs').State, server: import('./ports.d.ts').ServerNow, handedOut: string[] | null, used: Record<string, boolean>, changedLately: number | null, foreign: boolean }} from
 * @returns `changes`: what it counts for; `asked`: for the notes; `opensMore`: when he may do only a part, that part alone opens something that all of it together does not; `bound`: what a yes is bound to
 */
export function undoWork({ id, before, journal, now, server, handedOut, used, changedLately, foreign }) {
  const record = { before: { state: before }, after: { journal } }, work = workOutUndo(record, now, asAnybody(server), handedOut, used, changedLately, foreign); if (!work) return null;
  const mine = workOutUndo(record, now, server, handedOut, used), told = new Set(work.sends.yes), read = readOrder(JSON.parse(JSON.stringify(work.sends)), before.id); if ('refused' in read) throw new Error(`core/undo: this is no order: ${read.refused.message}`);
  return {
    ...work, changes: doing(work.sends.channels).length + doing(work.sends.roles).length + deletesIn(work), asked: askedBy(read.order, leftOf(before, journal)),
    opensMore: !mine || mine.sends.yes.some((k) => !told.has(k)), bound: canonicalText(boundTo(id, work, server)),
  };
}
/** The channels an undo may take away, so that somebody can look whether there is anything in them. @param {any} after @returns {string[]} */
export const channelsMade = (after) => Object.keys(after?.journal?.made?.channels ?? {});
/** And the roles. @param {any} after @returns {string[]} */
export const rolesMade = (after) => Object.keys(after?.journal?.made?.roles ?? {});

/** What a yes to an undo is bound to: which apply, what is sent, and the state of what it touches. Places are said by who stands above. @param {string} id @param {NonNullable<ReturnType<typeof workOutUndo>>} undo @param {import('./ports.d.ts').ServerNow} server */
export function boundTo(id, { sends, used }, server) {
  const above = (list, by) => { const last = new Map(), out = new Map(); for (const x of [...list].sort((a, b) => a.position - b.position)) { out.set(x.id, last.get(by(x)) ?? null); last.set(by(x), x.id); } return out; };
  const said = (list, by) => { const over = above(list, by); return doing(list).map((x) => { const { was: _, position: _p, moved, ...rest } = x.was ? { ...askedOf(x), moved: x.moved } : x; return { ...rest, ...(moved && { behind: over.get(x.id) }) }; }).sort((a, b) => (a.id < b.id ? -1 : 1)); };
  const places = (c) => (c.type === 'category' ? 'categories' : `${c.parentId ?? ''}/${['voice', 'stage'].includes(c.type)}`);
  return JSON.parse(JSON.stringify({ apply: id, does: { channels: said(sends.channels, places), roles: said(sends.roles, () => ''), deletes: [...sends.deleteChannelIds, ...sends.deleteRoleIds].sort(), yes: [...sends.yes].sort() }, used, touches: touchesOf(sends, asAnybody(server)) }));
}

/** The undo as the owner reads of it: names instead of numbers (`undo` of Things in core/ports.d.ts). @param {any} record @param {NonNullable<ReturnType<typeof undoWork>>} work @param {import('./ports.d.ts').ServerNow} server @param {string | null} by  the name of whoever applied it */
export function undoShown(record, { sends, risks, goes, again, used, untouched, lost, bound }, server, by) {
  const all = Object.fromEntries(KINDS.map((k) => [k, [...new Map([...record.before.state[k], ...server.design[k]].map((x) => [x.id, { id: x.id, name: x.name }])).values()]]));
  const names = new Map([...record.before.state.channels, ...record.before.state.roles, ...server.design.channels, ...server.design.roles].map((x) => [x.id, x.name])), called = (t) => Object.fromEntries(KINDS.map((k) => [k, t[k].map((id) => names.get(id) ?? id)])), old = (list) => list.filter((x) => x.was).length;
  return { bound, startedAt: record.startedAt, by, web: record.connectionId === null, sends, design: all, risks, goes: called(goes), again: called(again), used: called(used), back: old(doing(sends.channels)) + old(doing(sends.roles)), untouched: untouched.length, lost };
}
