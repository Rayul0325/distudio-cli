/**
 * A server as the record of an apply keeps it: everything the web handles of its channels and roles, what is remembered of
 * the channels in the archive, and who stands where. Plain JSON, in the numbers of Discord and without what is usual, so
 * that a large server stays small and nothing is lost of permissions this app has no name for.
 *
 * The places are said by the order of the lists: channels from top to bottom, roles from the lowest to the highest.
 */
import { describeChannel, describeRole, describeRows } from './describe.mjs';
import { CHANNEL_TYPES, convertPermissions, permissionsToString } from './discord-values.mjs';
import { EVERYONE, diffDesign } from './editor-model.mjs';
import { readServer } from './design-views.mjs';
import { isHigher } from './standing.mjs';

/**
 * @typedef {[id: string, type: number, allow: string, deny: string]} KeptRow
 * @typedef {{ id: string, name: string, type: number, parentId?: string, rows?: number | KeptRow[], [setting: string]: any }} KeptChannel  `rows`: a number in `table`, or the rows
 * @typedef {{ id: string, name: string, permissions: string, colors?: [number, number | null, number | null], hoist?: true, mentionable?: true, managed?: true, unicodeEmoji?: string, icon?: true }} KeptRole
 * @typedef {{ id: string, archive: string | null, memory: any[], hidden: string[], table: KeptRow[][], channels: KeptChannel[], roles: KeptRole[], full?: string[] }} State  `full`: what of it is whole (see `needed`); without it all is
 */
const SETTINGS = ['topic', 'nsfw', 'bitrate', 'userLimit', 'rateLimitPerUser', 'rtcRegion', 'videoQualityMode'];
const BOARD = ['defaultAutoArchiveDuration', 'defaultThreadRateLimitPerUser', 'defaultSortOrder', 'defaultForumLayout', 'defaultReactionEmoji', 'availableTags'];
const isBoard = (type) => type === 15 || type === 16;
/** What the settings of a channel of this kind are called; the web handles no others. @param {number} type */
export const settingsOf = (type) => (type === 4 ? [] : isBoard(type) ? [...SETTINGS, ...BOARD] : SETTINGS);
/** What is not written down, because it is so when nobody has set it. */
export const isUsual = (f, v) => v === undefined || v === null || v === '' || v === false || (v === 0 && f !== 'defaultSortOrder') || (f === 'bitrate' && v === 64_000) || (f === 'videoQualityMode' && v === 1) || (Array.isArray(v) && !v.some(Boolean));
const emoji = (e) => (e ? { id: e.id ?? null, name: e.name ?? null } : null);

/** One value of a channel or role as it is kept, by the name core/apply.d.mts has for it. */
export function kept(f, v) {
  if (f === 'rows') return v.map((o) => [o.id, o.type, o.allow, o.deny]);
  if (f === 'colors') return [v.primaryColor ?? 0, v.secondaryColor ?? null, v.tertiaryColor ?? null];
  if (f === 'defaultReactionEmoji') return emoji(v);
  if (f === 'availableTags') return (v ?? []).map((t) => ({ id: t.id, name: t.name, moderated: !!t.moderated, emoji: emoji(t.emoji) }));
  return v ?? null;
}
/** @param {import('./apply.d.mts').PictureChannel} c @returns {KeptChannel} */
export function keptChannel(c) {
  const rows = kept('rows', c.rows);
  return { id: c.id, name: c.name, type: c.type, ...(c.parentId && { parentId: c.parentId }), ...(rows.length && { rows }), ...Object.fromEntries(settingsOf(c.type).map((f) => [f, kept(f, c[f])]).filter(([f, v]) => !isUsual(f, v))) };
}
/** @param {import('./apply.d.mts').PictureRole} r @returns {KeptRole} */
export function keptRole(r) {
  const colors = kept('colors', r.colors ?? { primaryColor: r.color });
  return { id: r.id, name: r.name, permissions: r.permissions, ...(!isUsual('colors', colors) && { colors }), ...(r.hoist && { hoist: true }), ...(r.mentionable && { mentionable: true }), ...(r.managed && { managed: true }), ...(r.unicodeEmoji && { unicodeEmoji: r.unicodeEmoji }), ...(r.iconUrl && { icon: true }) };
}

const byRank = (a, b) => a.rank - b.rank || (BigInt(a.id) < BigInt(b.id) ? -1 : 1);
/** @param {import('./apply.d.mts').Picture} picture @returns {State} */
export function stateOf(picture) {
  const table = [], at = new Map(), all = picture.channels.filter((c) => !c.thread);
  const place = (rows) => { const key = JSON.stringify(rows); if (!at.has(key)) at.set(key, table.push(rows) - 1); return at.get(key); };
  const raw = (rows) => rows?.map((o) => [o.id === EVERYONE ? picture.id : o.id, o.type === 'member' ? 1 : 0, permissionsToString(o.allow), permissionsToString(o.deny)]) ?? null;
  // Whoever hands the picture in may count a rank anew each time it is asked for.
  const seen = all.filter((c) => !c.hidden).map((c) => ({ c, id: c.id, rank: c.rank })).sort(byRank).map(({ c }) => { const k = keptChannel(c); return k.rows ? { ...k, rows: place(k.rows) } : k; });
  const inside = new Set(seen.filter((c) => picture.archive.categoryId && c.parentId === picture.archive.categoryId).map((c) => c.id));
  return {
    id: picture.id, archive: picture.archive.categoryId, hidden: all.filter((c) => c.hidden).map((c) => c.id), table, channels: seen,
    memory: picture.archive.kept.filter((k) => inside.has(k.channelId)).map((k) => ({ id: k.channelId, parentId: k.parentId ?? null, parentName: k.parentName ?? null, rows: raw(k.permissionOverwrites), parentRows: raw(k.parentOverwrites) })),
    roles: picture.roles.map((r) => ({ r, id: r.id, position: r.position })).sort((a, b) => (isHigher(a, b) ? 1 : -1)).map(({ r }) => keptRole(r)),
  };
}
/** @param {State} state @param {KeptChannel} c @returns {KeptRow[]} */
export const rowsIn = (state, c) => (typeof c.rows === 'number' ? state.table[c.rows] : c.rows ?? []);
const named = (rows) => rows.map(([id, type, allow, deny]) => ({ id, type, allow, deny }));

/** The same in the words of the editor, as core/design-views.mjs reads a server. @param {State} state */
export function designOf(state) {
  const words = new Map(), says = (rows) => { const key = JSON.stringify(rows); if (!words.has(key)) words.set(key, describeRows(named(rows))); return words.get(key); };
  const spoken = (rows) => rows && rows.map(([id, type, allow, deny]) => ({ id, type: type === 1 ? 'member' : 'role', allow: convertPermissions(allow), deny: convertPermissions(deny) }));
  return readServer({
    id: state.id, archive: state.archive, kept: state.memory.map((m) => ({ channelId: m.id, parentId: m.parentId, parentName: m.parentName, permissionOverwrites: spoken(m.rows) ?? [], parentOverwrites: spoken(m.parentRows) })),
    channels: state.channels.map((c, position) => ({ ...describeChannel({ ...c, position, rows: [] }), permissionOverwrites: says(rowsIn(state, c)) })),
    roles: state.roles.map((r, position) => { const [primaryColor, secondaryColor, tertiaryColor] = r.colors ?? [0, null, null]; return describeRole({ id: r.id, name: r.name, color: primaryColor, colors: { primaryColor, secondaryColor, tertiaryColor }, hoist: !!r.hoist, mentionable: !!r.mentionable, permissions: r.permissions, position, managed: !!r.managed, unicodeEmoji: r.unicodeEmoji ?? null, iconUrl: null }); }),
  });
}

/** Where a channel stands in an order of its own: the categories, and in each category text above voice (as `channelPlaces` in core/apply-order.mjs calls them). */
export const groupOf = (c) => (c.type === 4 ? 'categories' : `${c.parentId ?? ''}/${c.type === 2 || c.type === 13 ? 'voice' : 'text'}`);
/** Who stands in which group, from top to bottom. @param {KeptChannel[]} channels @returns {Map<string, string[]>} */
export function groupsOf(channels) {
  const out = new Map();
  for (const c of channels) { const g = groupOf(c), had = out.get(g); if (had) had.push(c.id); else out.set(g, [c.id]); }
  return out;
}

/** The ids that had to move to come from the one order to the other: as few as possible, and where either of two could be the one, the one in `touched`. Ids that are only in one of them do not count. @param {string[]} before @param {string[]} after @param {Set<string>} [touched] */
export function movedBetween(before, after, touched) {
  const both = new Set(before.filter((id) => after.includes(id)));
  const ladder = (ids) => ({ channels: [], roles: ids.filter((id) => both.has(id)).map((id, i, all) => ({ id, name: id, position: all.length - i })) });
  return diffDesign(ladder(before), ladder(after), touched).roles.map((d) => d.after.id);
}

/**
 * Of a server only what taking this order back can need: whole what the order touches, and what says something about a role
 * that goes; of all others in the lists it puts in order who they are and where they stand. What is not in it was not
 * touched, so an undo leaves it as it is.
 * @param {State} state @param {{ channels: any[], roles: any[], goes: string[], goesRoles: string[] }} asked  askedBy in core/apply-journal.mjs @returns {State}
 */
export function needed(state, asked) {
  const by = new Map(state.channels.map((c) => [c.id, c])), full = new Set([...asked.channels.map((c) => c.id), ...asked.goes, ...asked.roles.map((r) => (r.id === EVERYONE ? state.id : r.id)), ...asked.goesRoles]), dead = new Set(asked.goesRoles), groups = new Set();
  const into = (parentId, type) => groups.add(groupOf({ parentId, type }));
  for (const x of asked.channels) { const c = by.get(x.id); if (!c) into(x.parentId, CHANNEL_TYPES[x.type] ?? 0); else if (x.moved || x.parentId !== undefined) { into(c.parentId, c.type); if (x.parentId !== undefined) into(x.parentId, c.type); } }
  // With a category its channels fall out of it.
  for (const id of asked.goes) { const c = by.get(id); if (!c) continue; into(c.parentId, c.type); if (c.type === 4) for (const type of [0, 2]) { into(id, type); into(null, type); } }
  const speaks = (c) => dead.size > 0 && rowsIn(state, c).some((o) => o[1] === 0 && dead.has(o[0])), stay = new Set(state.channels.filter((c) => full.has(c.id) || groups.has(groupOf(c)) || speaks(c)).map((c) => c.id));
  for (const id of [...[...stay].map((x) => by.get(x).parentId), ...asked.channels.map((x) => x.parentId)]) if (by.has(id)) stay.add(id);
  const ladder = dead.size > 0 || asked.roles.some((r) => r.moved || r.id.startsWith('role-')), table = [], at = new Map(), place = (n) => { if (!at.has(n)) at.set(n, table.push(state.table[n]) - 1); return at.get(n); };
  const short = (c) => { const whole = full.has(c.id), out = whole ? { ...c } : { id: c.id, name: c.name, type: c.type, ...(c.parentId && { parentId: c.parentId }), ...(speaks(c) && { rows: c.rows }) }; if (typeof out.rows === 'number') out.rows = place(out.rows); return out; };
  const channels = state.channels.filter((c) => stay.has(c.id)).map(short), memory = state.memory.filter((m) => full.has(m.id));
  // Whoever is spoken of has to be known, or a design is read without what is said of him.
  const named = new Set([...table.flat().map((o) => o[0]), ...memory.flatMap((m) => [...m.rows ?? [], ...m.parentRows ?? []].map((o) => o[0])), ...asked.channels.flatMap((c) => (c.permissionOverwrites ?? []).map((o) => o.id))]);
  return {
    ...state, memory, table, channels, full: [...full].filter((id) => /^\d+$/.test(id)),
    roles: state.roles.filter((r) => ladder || full.has(r.id) || named.has(r.id) || r.id === state.id).map((r) => (full.has(r.id) ? r : { id: r.id, name: r.name, permissions: '0', ...(r.managed && { managed: true }) })),
  };
}
