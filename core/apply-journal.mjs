/**
 * What an apply has really written, taken down while it runs: thing by thing and field by field, with the value it left
 * there. An undo needs exactly this. Held against the server of before it says what is ours, and what somebody else did
 * in the same minutes is not in it.
 *
 *   made    real id → the id it had in the order          gone    what was deleted
 *   wrote   id → { field: value }, all of it for what was made
 *   order   group of channels → who stands there, from top to bottom; only groups that were put in order
 *   ladder  the roles from the highest to the lowest, when those were put in order
 *   theirs  id → fields that an undo has found changed by others and left to them for good
 *   doubt   the line broke or Discord failed: nobody knows whether it came about before the server is looked at again
 *   refused what was to be made and Discord clearly refused, by the id it had in the order: that is never looked for
 *   open    what was to be made and nobody knows whether it was
 *   maybe   { what, sent, id, name }: something that looks like it and may be of somebody else. Nobody takes it for ours
 *
 * If the process ends in the middle, `catchUp` finds out from what was asked for and from the server of now what is
 * missing in the notes. That we have made something is only taken from proof: the answer of Discord to our own request, or
 * its own record of who made what. A like name is no proof, for an undo deletes what is ours.
 */
import { askedOf } from './apply-compare.mjs';
import { channelPlaces, roleLadder } from './apply-order.mjs';
import { designOf, groupsOf, isUsual, keptChannel, keptRole, movedBetween, rowsIn } from './apply-state.mjs';
import { CHANNEL_FIELDS, ROLE_FIELDS, insertMoved, sameOverwrites, storedName } from './design-rules.mjs';
import { CHANNEL_TYPES, bornAt, isLocalChannelId } from './discord-values.mjs';
import { EVERYONE } from './editor-model.mjs';

/** @typedef {import('./apply-state.mjs').State} State @typedef {{ made: { channels: Record<string, string>, roles: Record<string, string> }, gone: { channels: string[], roles: string[] }, wrote: Record<string, Record<string, any>>, order: Record<string, string[]>, ladder?: string[], theirs?: Record<string, string[]>, doubt?: true, refused?: string[], open?: string[], maybe?: { what: 'channel' | 'role', sent: string, id: string, name: string }[] }} Journal */
/** What Discord has written down of who made what: `ours` in this apply, by the name and kind it had then; `undo`: by undoing it, else by the apply; `others`: surely made by somebody else or for something else. null: it cannot be read.
 * @typedef {{ ours: { what: 'channel' | 'role', id: string, name: string, type?: number, undo?: true }[], others: string[] } | null} Proofs */
/** @returns {Journal} */
export const newJournal = () => ({ made: { channels: {}, roles: {} }, gone: { channels: [], roles: [] }, wrote: {}, order: {} });
const own = (table, key) => (Object.hasOwn(table, key) ? table[key] : undefined);

/** The server as the apply left it: the one of before with what is in the notes. @param {State} before @param {Journal} journal @returns {State} */
export function leftOf(before, journal) {
  const { made, wrote, order, ladder } = journal, goneC = new Set(journal.gone.channels), goneR = new Set(journal.gone.roles);
  const channels = [...before.channels, ...Object.keys(made.channels).map((id) => ({ id }))].filter((c) => !goneC.has(c.id)).map((c) => {
    const now = { ...c, ...own(wrote, c.id) };
    if (now.parentId && !goneC.has(now.parentId)) { /* stays inside */ } else delete now.parentId; // with a category its channels fall out of it
    // With a role goes what the channels say about it.
    if (goneR.size && now.rows !== undefined) { const rows = rowsIn(before, now), left = rows.filter((o) => o[1] !== 0 || !goneR.has(o[0])); if (left.length !== rows.length) now.rows = left; }
    return now;
  });
  // The youngest role stands lowest.
  const roles = [...Object.keys(made.roles).reverse().map((id) => ({ id })), ...before.roles].filter((r) => !goneR.has(r.id)).map((r) => ({ ...r, ...own(wrote, r.id) }));
  const all = new Map([...channels, ...roles].map((x) => [x.id, x])), sorted = (ids, wanted) => { const has = new Set(ids), first = (wanted ?? []).filter((id) => has.has(id)), put = new Set(first); return [...first, ...ids.filter((id) => !put.has(id))]; };
  const up = roles.map((r) => r.id).filter((id) => id !== before.id), high = ladder ? sorted([...up].reverse(), ladder).reverse() : up;
  return { ...before, channels: [...groupsOf(channels)].flatMap(([g, ids]) => sorted(ids, own(order, g)).map((id) => all.get(id))), roles: [all.get(before.id), ...high.map((id) => all.get(id))].filter(Boolean) };
}

// ── while it runs ──
const FIELD = { parent: 'parentId', permissionOverwrites: 'rows' };
/** What has to be looked at before a request is sent. @param {import('./apply.d.mts').Progress} progress  of the step that asks @param {import('./apply.d.mts').Request} request @param {import('./apply.d.mts').Picture} picture */
export function beforeSending(progress, request, picture) {
  const task = progress.tasks[progress.index] ?? {}, item = task.channel !== undefined ? progress.order.channels[task.channel] : task.role !== undefined ? progress.order.roles[task.role] : null;
  const channel = request.call === 'channel.edit' && picture.channels.find((c) => c.id === request.id), role = request.call === 'role.edit' && picture.roles.find((r) => r.id === request.id);
  return { sent: item?.id ?? null, movedTo: progress.movedTo, ...(channel && { thing: { ...keptChannel(channel), parentId: (Object.hasOwn(progress.movedTo, channel.id) ? progress.movedTo[channel.id] : channel.parentId) ?? null } }), ...(role && { thing: keptRole(role) }), ...(request.call === 'channels.setPositions' && { places: channelPlaces(picture, progress.movedTo) }), ...(/^roles?\.(set|re)/.test(request.call) && { ladder: roleLadder(picture) }) };
}
/** The rows of a channel after our request, without those that somebody else has given in the meantime: only what is other than right before the request is ours. */
function rowsNoted(before, journal, id, was, is) {
  const thing = before.channels.find((c) => c.id === id), left = own(journal.wrote, id)?.rows ?? (thing && (!before.full || before.full.includes(id) || thing.rows !== undefined) ? rowsIn(before, thing) : null); if (!left) return is;
  const of = (rows) => new Map(rows.map((o) => [o[0], o])), out = of(left), a = of(was), b = of(is);
  for (const who of new Set([...a.keys(), ...b.keys()])) if (JSON.stringify(a.get(who)) !== JSON.stringify(b.get(who))) { if (b.has(who)) out.set(who, b.get(who)); else out.delete(who); }
  return [...out.values()];
}
/** Discord has understood and said no, or we have not even asked: nothing came of it. A time that ran out, a line that broke and a fault of Discord say nothing. */
function isRefused(e) { const status = Number(e.status ?? e.httpStatus); return status ? status >= 400 && status < 500 && status !== 408 : e.reasonCode === 'inUse' || (Number.isInteger(e.code) && e.code >= 10_000); }
/** Writes into `journal` what came of a request. `picture`: the server right after the answer. @param {Journal} journal @param {State} before @param {ReturnType<typeof beforeSending>} was @param {import('./apply.d.mts').Request} request @param {import('./apply.d.mts').Answer} answer @param {import('./apply.d.mts').Picture} picture */
export function noteAnswer(journal, before, was, request, answer, picture) {
  if (answer.error) {
    const no = isRefused(answer.error), fresh = request.call.endsWith('.create') && was.sent;
    if (fresh) journal[no ? 'refused' : 'open'] = [...journal[no ? 'refused' : 'open'] ?? [], was.sent];
    if (!no) journal.doubt = true;
    return;
  }
  const channel = (id) => picture.channels.find((c) => c.id === id), role = (id) => picture.roles.find((r) => r.id === id);
  const write = (id, values) => { journal.wrote[id] = { ...own(journal.wrote, id), ...values }; };
  /** Discord has said its id, so it is ours; how it looks is read later. */
  const madeUnseen = (what) => { if (answer.id) journal.made[what][answer.id] = was.sent; else if (was.sent) journal.open = [...journal.open ?? [], was.sent]; journal.doubt = true; };
  switch (request.call) {
    case 'channels.create': { const c = channel(answer.id); if (!c) return madeUnseen('channels'); const { id, ...rest } = keptChannel(c); journal.made.channels[id] = was.sent; write(id, rest); return; }
    case 'roles.create': { const r = role(answer.id); if (!r) return madeUnseen('roles'); const { id, ...rest } = keptRole(r); journal.made.roles[id] = was.sent; write(id, rest); return; }
    // An edit says many things again that are so already, also what somebody else has just written: only what it has changed is ours.
    case 'channel.edit': case 'role.edit': {
      const isRole = request.call === 'role.edit', it = isRole ? role(request.id) : channel(request.id); if (!it) return;
      // discord.js hears of a changed role only later: what was sent is what it is now. A channel is read again, for Discord writes its name in its own way.
      const o = request.options, sent = () => ({ id: it.id, name: o.name ?? it.name, permissions: String(o.permissions ?? it.permissions), colors: { ...it.colors, ...o.colors }, hoist: o.hoist ?? it.hoist, mentionable: o.mentionable ?? it.mentionable, unicodeEmoji: o.unicodeEmoji === undefined ? it.unicodeEmoji : o.unicodeEmoji, managed: it.managed, iconUrl: it.iconUrl });
      const is = { ...(isRole ? keptRole(sent()) : keptChannel(it)), ...(request.options.parent !== undefined && { parentId: request.options.parent }) }, said = (x, f) => JSON.stringify(isUsual(f, x[f]) ? null : x[f]);
      const changed = Object.keys(request.options).map((k) => FIELD[k] ?? k).filter((f) => !['reason', 'lockPermissions'].includes(f) && said(is, f) !== said(was.thing ?? {}, f));
      if (changed.length) write(it.id, Object.fromEntries(changed.map((f) => [f, f === 'rows' ? rowsNoted(before, journal, it.id, was.thing?.rows ?? [], is.rows ?? []) : is[f] ?? null])));
      return;
    }
    case 'channel.delete': case 'role.delete': {
      const what = request.call === 'channel.delete' ? 'channels' : 'roles';
      if (own(journal.made[what], request.id) !== undefined) delete journal.made[what][request.id]; else journal.gone[what] = [...new Set([...journal.gone[what], request.id])];
      // What was made goes without a trace, but for what stood in it or was said of it.
      if (what === 'channels') for (const [id, w] of Object.entries(journal.wrote)) if (w.parentId === request.id) write(id, { parentId: null });
      if (what === 'roles') for (const [id, w] of Object.entries(journal.wrote)) if (Array.isArray(w.rows)) write(id, { rows: w.rows.filter((o) => o[0] !== request.id) });
      delete journal.wrote[request.id];
      return;
    }
    case 'channels.setPositions': {
      const goes = Object.fromEntries(request.places.filter((p) => p.parent !== undefined).map((p) => [p.channel, p.parent]));
      for (const [id, parentId] of Object.entries(goes)) write(id, { parentId });
      const now = channelPlaces(picture, { ...was.movedTo, ...goes }), left = groupsOf(leftOf(before, journal).channels), named = new Set(request.places.map((p) => p.channel));
      for (const [g, ids] of Object.entries(now)) if (ids.some((id) => named.has(id))) journal.order[g] = follow(left.get(g) ?? [], was.places[g] ?? [], ids);
      return;
    }
    default: journal.ladder = follow(leftOf(before, journal).roles.map((r) => r.id).filter((id) => id !== before.id).reverse(), was.ladder, roleLadder(picture));
  }
}
/** The order that was left before, after the same moves as those that made `now` of `was`. What others have moved in the meantime is not in it. */
function follow(left, was, now) {
  const here = left.filter((id) => now.includes(id)), moved = new Set([...movedBetween(was, now), ...now.filter((id) => !was.includes(id) || !here.includes(id))]);
  return insertMoved(here, now, moved);
}

// ── what was asked for, small ──
/** Fields of a channel or role in the words of the editor, with what is the same. */
const CHANNEL = { ...CHANNEL_FIELDS, parentId: (a, b) => (a ?? null) === (b ?? null) }, isNew = (x, role) => (role ? x.id.startsWith('role-') : isLocalChannelId(x.id));
delete CHANNEL.type; // no apply changes the kind of a channel that is there
/**
 * Of an order only what is not so already, for the record: enough to tell later what of it came about.
 * @param {import('./apply.d.mts').Order} order @param {State} left  the server as we know it
 */
export function askedBy(order, left) {
  const design = designOf(left), had = new Map([...design.channels, ...design.roles].map((x) => [x.id, x]));
  const list = (items, fields, role) => items.flatMap((x) => {
    if (typeof x?.id !== 'string') return [];
    const fresh = isNew(x, role), was = had.get(x.id), its = askedOf(x); if (!fresh && !was) return [];
    const out = { id: x.id, ...(fresh && { type: x.type }), ...Object.fromEntries(Object.keys(fields).filter((f) => its[f] !== undefined && (fresh || !fields[f](was[f], its[f]))).map((f) => [f, its[f]])), ...((x.moved || !order.relative) && { moved: true }) };
    return Object.keys(out).length > 1 ? [out] : [];
  });
  return { channels: list(order.channels, CHANNEL), roles: list(order.roles, ROLE_FIELDS, true), goes: [...order.deleteChannelIds], goesRoles: [...order.deleteRoleIds] };
}

const TEXTS = ['text', 'announcement', 'forum', 'media'], SETS = ['permissions'];
const sameName = (a, b, type) => a === b || (TEXTS.includes(type) && storedName(a) === storedName(b));
const tagsSay = (list) => JSON.stringify((list ?? []).map((t) => [t.name, !!t.moderated, t.emoji_id ?? null, t.emoji_name ?? null]));
/** Tags with the same words, whatever their numbers. */
export const sameTags = (a, b) => tagsSay(a) === tagsSay(b);
/** Is `now` what was asked for, or a part of the way there from `was`? A person who lacks some of the permissions gives only the others. */
function arrived(f, was, now, want, { type } = {}) {
  if (f === 'name') return sameName(now, want, type);
  if (f === 'availableTags') return sameTags(now, want);
  if (SETS.includes(f)) { const a = new Set(was ?? []), b = new Set(now ?? []), c = new Set(want ?? []); return [...new Set([...a, ...b])].filter((p) => a.has(p) !== b.has(p)).every((p) => b.has(p) === c.has(p)); }
  return (CHANNEL[f] ?? ROLE_FIELDS[f])(now, want);
}
/** What an undo makes again is called so in its order (core/undo.mjs). */
const AGAIN = /^(c|role)-again-/;
/**
 * The notes with what is missing in them: whatever of the things that were asked for is so by now and was not before.
 * What was made without a note is ours only by `proofs`; what merely looks like it is said in `maybe`. Without `asked` only what is in doubt is looked up.
 * @param {{ before: State, journal: Journal, asked?: ReturnType<typeof askedBy>, now: State, proofs?: Proofs, cut?: boolean, since?: number }} from
 *   `cut`: the process ended in the middle, so what was not noted may have been made as well; `since`: when it began: what is older is not ours
 * @returns {Journal}
 */
export function catchUp({ before, journal: notes, asked = { channels: [], roles: [], goes: [], goesRoles: [] }, now, proofs = null, cut = false, since = 0 }) {
  const journal = JSON.parse(JSON.stringify(notes)); delete journal.doubt; delete journal.maybe; delete journal.open;
  const kinds = [['channels', asked.goes], ['roles', asked.goesRoles]], here = { channels: new Map(now.channels.map((c) => [c.id, c])), roles: new Map(now.roles.map((r) => [r.id, r])) }, unseen = new Set(now.hidden);
  for (const [what, ids] of kinds) for (const id of ids) if (!here[what].has(id) && !unseen.has(id)) {
    if (own(journal.made[what], id) !== undefined) { delete journal.made[what][id]; delete journal.wrote[id]; } else if (before[what].some((x) => x.id === id) && !journal.gone[what].includes(id)) journal.gone[what].push(id);
  }
  const is = designOf(now), nowC = new Map(is.channels.map((c) => [c.id, c])), nowR = new Map(is.roles.map((r) => [r.id, r]));

  // ── what was made ──
  const real = new Map(), of = (id) => (id == null ? null : real.get(id) ?? id), fill = (what, id) => { const { id: _, ...rest } = here[what].get(id); journal.wrote[id] = { ...rest, ...(what === 'channels' && { rows: rowsIn(now, rest) }) }; };
  const adopt = (what, id, sent) => { journal.made[what][id] = sent; real.set(sent, id); fill(what, id); };
  for (const what of ['channels', 'roles']) for (const [id, sent] of Object.entries(journal.made[what])) {
    // Discord has said that it made this, and nobody has seen it yet.
    if (own(journal.wrote, id)?.name === undefined) { if (here[what].has(id)) fill(what, id); else { delete journal.made[what][id]; delete journal.wrote[id]; continue; } }
    real.set(sent, id);
  }
  const rows = (list) => (list ?? []).map((o) => ({ ...o, id: of(o.id) })), refused = new Set(notes.refused), open = new Set(notes.open);
  const lost = (list, role) => list.filter((x) => isNew(x, role) && !real.has(x.id) && !refused.has(x.id) && (cut || open.has(x.id)));
  const mine = new Set([...before.channels, ...before.roles].map((x) => x.id)), elsewhose = new Set(proofs?.others), maybe = [];
  /** Made for this: by the undo what is made again, everything else by the apply itself. */
  const provenFor = (sent) => (proofs?.ours ?? []).filter((p) => !!p.undo === AGAIN.test(sent)), forElse = (sent) => new Set((proofs?.ours ?? []).filter((p) => !!p.undo !== AGAIN.test(sent)).map((p) => p.id));
  const seek = (what, item, isLike) => {
    const one = what === 'channels' ? 'channel' : 'role', at = here[what], free = (id) => at.has(id) && !mine.has(id) && own(journal.made[what], id) === undefined, parent = of(item.parentId);
    const other = forElse(item.id), ours = provenFor(item.id).filter((p) => p.what === one && free(p.id) && isLike(p)).sort((a, b) => Number((at.get(b.id).parentId ?? null) === parent) - Number((at.get(a.id).parentId ?? null) === parent));
    if (ours.length) { adopt(what, ours[0].id, item.id); return; }
    for (const x of at.values()) if (free(x.id) && isLike(x) && !elsewhose.has(x.id) && !other.has(x.id) && bornAt(x.id) >= since) maybe.push({ what: one, sent: item.id, id: x.id, name: x.name });
  };
  // What was in doubt before: Discord may say by now whose it is.
  for (const m of notes.maybe ?? []) { const what = `${m.what}s`; if (real.has(m.sent) || !here[what].has(m.id) || elsewhose.has(m.id)) continue; if (provenFor(m.sent).some((p) => p.what === m.what && p.id === m.id)) adopt(what, m.id, m.sent); else if (here[what].get(m.id).name === m.name) maybe.push(m); }
  for (const r of lost(asked.roles, true)) seek('roles', r, (x) => x.name === r.name);
  const fresh = lost(asked.channels, false), type = (c) => CHANNEL_TYPES[c.type] ?? 0;
  for (const c of [...fresh.filter((x) => x.type === 'category'), ...fresh.filter((x) => x.type !== 'category')]) seek('channels', c, (x) => x.type === type(c) && sameName(x.name, c.name, c.type));
  const rest = [...new Map(maybe.map((m) => [`${m.sent} ${m.id}`, m])).values()].filter((m) => !real.has(m.sent) && own(journal.made.channels, m.id) === undefined && own(journal.made.roles, m.id) === undefined);
  if (rest.length) Object.assign(journal, { doubt: true, maybe: rest, open: [...new Set(rest.map((m) => m.sent))] });

  // ── what was changed ──
  const left = designOf(leftOf(before, journal)), wasC = new Map(left.channels.map((c) => [c.id, c])), wasR = new Map(left.roles.map((r) => [r.id, r]));
  const RAW = { permissionOverwrites: 'rows', color: 'colors', secondaryColor: 'colors', tertiaryColor: 'colors' };
  const compare = (what, item, was, n, raw) => {
    for (const f of Object.keys(item)) {
      const same = what === 'channels' ? CHANNEL[f] : ROLE_FIELDS[f], want = f === 'parentId' ? of(item[f]) : f === 'permissionOverwrites' ? rows(item[f]).filter((o) => o.type === 'member' || nowR.has(o.id)) : item[f]; // with a role went its row
      if (!same || same(was[f], n[f]) || !arrived(f, was[f], n[f], want, n)) continue;
      const k = RAW[f] ?? f; journal.wrote[raw.id] = { ...own(journal.wrote, raw.id), [k]: k === 'rows' ? rowsIn(now, raw) : raw[k] ?? null };
    }
  };
  for (const c of asked.channels) { const id = of(c.id), n = nowC.get(id), was = wasC.get(id); if (n && was) compare('channels', c, was, n, here.channels.get(id)); }
  for (const r of asked.roles) { const id = of(r.id), n = nowR.get(id), was = wasR.get(id); if (n && was) compare('roles', r, was, n, here.roles.get(id === EVERYONE ? now.id : id)); }

  // ── what was put in order: only those that were to be moved ──
  const moved = new Set([...asked.channels, ...asked.roles].filter((x) => x.moved || real.has(x.id)).map((x) => of(x.id))), state = leftOf(before, journal), groups = groupsOf(now.channels);
  /** When all the others stand among themselves as they did, the whole order is ours: the fewest moves that explain it may be of one that nobody asked to move. */
  const took = (was, ids) => {
    const both = was.filter((id) => ids.includes(id)), stand = ids.filter((id) => both.includes(id)), others = (list) => list.filter((id) => !moved.has(id)).join(); if (both.join() === stand.join()) return null;
    if (others(both) === others(stand)) return stand;
    const go = movedBetween(both, stand, moved).filter((id) => moved.has(id)); return go.length ? insertMoved(both, stand, new Set(go)) : null;
  };
  for (const [g, ids] of groupsOf(state.channels)) { const next = took(ids, groups.get(g) ?? []); if (next) journal.order[g] = next; }
  // The engine lets the roles share the places they hold between them, so those of bots may come to stand elsewhere among them: when the others stand as asked for, all of it is ours.
  const bots = new Set(now.roles.filter((r) => r.managed).map((r) => r.id)), down = (list) => list.map((r) => r.id).filter((id) => id !== before.id).reverse(), was = down(state.roles), stands = down(now.roles), others = (ids) => ids.filter((id) => !bots.has(id));
  if (asked.roles.some((r) => r.moved || isNew(r, true))) { const all = movedBetween(others(was), others(stands), moved).every((id) => moved.has(id)), next = was.join() === stands.join() ? null : all ? stands : took(was, stands); if (next) journal.ladder = next; }
  return journal;
}

/** How many channels and roles are not as they were, by the notes: what an apply counts for. @param {State} before @param {Journal} journal */
export function countChanged(before, journal) {
  const left = leftOf(before, journal), had = new Map([...before.channels, ...before.roles].map((x) => [x.id, x])), ids = new Set([...Object.keys(journal.made.channels), ...Object.keys(journal.made.roles), ...journal.gone.channels, ...journal.gone.roles]);
  const say = (f, x) => JSON.stringify(f === 'rows' ? [...rowsIn(before, x)].sort((a, b) => (a[0] < b[0] ? -1 : 1)) : isUsual(f, x[f]) ? null : x[f]);
  for (const [id, values] of Object.entries(journal.wrote)) if (!ids.has(id) && had.has(id) && Object.keys(values).some((f) => say(f, had.get(id)) !== say(f, values))) ids.add(id);
  const was = groupsOf(before.channels), is = groupsOf(left.channels);
  for (const g of Object.keys(journal.order)) for (const id of movedBetween(was.get(g) ?? [], is.get(g) ?? [])) ids.add(id);
  if (journal.ladder) for (const id of movedBetween(before.roles.map((r) => r.id), left.roles.map((r) => r.id))) ids.add(id);
  return ids.size;
}
