import { CHANNEL_FIELDS, ROLE_FIELDS, insertMoved, insertRoles, madeAgain, sameKind, storedName, loose, sameOverwrites as sameRows } from "./design-rules.mjs";
import { risksOf } from "./danger.mjs";
import { areNames, readPermissions } from "./permission-bits.mjs";
import { shareableTemplate } from "./shareable-template.mjs";
import { channelTypeGroup, sortCategoriesByPosition, sortChannelsLikeDiscord } from "./sort.mjs";
import { newId } from "./new-id.mjs";
import { NEEDS, holds } from "./standing.mjs";

/**
 * What the editor does to a design, without any screen: move, delete, archive, compare, bring together with a
 * server that changed meanwhile, and make the order for Discord. Every function returns new lists and never
 * changes the ones it was given, so an undo step can simply keep the old ones.
 */

export const EVERYONE = "everyone";
/** Discord's own limits. */
export const LIMITS = { channels: 500, categories: 50, perCategory: 50 };

/** No id twice, ever: applied, the second one would undo the first. */
const once = (list) => {
  const seen = new Set();
  return list.every((x) => !seen.has(x.id) && !!seen.add(x.id)) ? list : [...new Map([...list].reverse().map((x) => [x.id, x])).values()].reverse();
};
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const isCategory = (c) => c.type === "category";

// --- Permissions ---------------------------------------------------------------------------------------------

export const sameOverwrites = (a, b) => sameRows(a, b);
/** The same answer, sooner: rows in the same order, or not as many that say something, are told apart at a glance. */
const alike = (a, b) => a === b || inOneOrder(a, b) || (saying(a) === saying(b) && sameOverwrites(a, b));
const saying = (rows) => (rows ?? []).reduce((n, o) => n + (o.allow?.length || o.deny?.length ? 1 : 0), 0);
const inOneOrder = (a, b) => !!a && !!b && a.length === b.length && a.every((o, i) => o.id === b[i].id && o.type === b[i].type && namesInOrder(o.allow, b[i].allow) && namesInOrder(o.deny, b[i].deny));
const namesInOrder = (a, b) => a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((n, i) => n === b[i]));

export const isPrivate = (c) =>
  !!c.permissionOverwrites?.some((o) => o.id === EVERYONE && o.deny?.includes("VIEW_CHANNEL"));

/** The "private channel" switch written the way Discord knows it: @everyone may not see the channel. */
export function withPrivacy(list, on) {
  const rows = list ?? [];
  const row = rows.find((o) => o.id === EVERYONE) ?? { id: EVERYONE, type: "role", allow: [], deny: [] };
  const without = (names) => names.filter((p) => p !== "VIEW_CHANNEL");
  const next = { ...row, allow: without(row.allow), deny: on ? [...without(row.deny), "VIEW_CHANNEL"] : without(row.deny) };
  return [next, ...rows.filter((o) => o.id !== EVERYONE)];
}

// --- Order ---------------------------------------------------------------------------------------------------

/**
 * The one order everything uses, the one Discord shows: channels without a category, then each category followed
 * by its channels, text above voice. Positions are numbered through it, a channel whose category is gone stands
 * outside, and the marks "private" and "same permissions as the category" say what the permissions say.
 */
export function arrange(all) {
  const list = once(all);
  const categories = sortCategoriesByPosition(list.filter(isCategory));
  const known = new Map(categories.map((c) => [c.id, c]));
  const inside = new Map();
  for (const c of list) if (!isCategory(c)) { const id = known.has(c.parentId) ? c.parentId : undefined, own = inside.get(id); if (own) own.push(c); else inside.set(id, [c]); }
  const childrenOf = (id) => sortChannelsLikeDiscord(inside.get(id) ?? []);
  const sorted = [...childrenOf(), ...categories.flatMap((c) => [c, ...childrenOf(c.id)])];
  return sorted.map((c, position) => {
    const parent = !isCategory(c) && c.parentId ? known.get(c.parentId) : undefined;
    // An old way to say "visible, but nobody writes here"; Discord only knows the rows.
    const legacy = !c.permissionOverwrites && c.permissions && (!c.permissions.view || !c.permissions.send);
    const permissionOverwrites = legacy
      ? [{ id: EVERYONE, type: "role", allow: [], deny: c.permissions.view ? ["SEND_MESSAGES"] : ["VIEW_CHANNEL"] }]
      : c.permissionOverwrites;
    const next = { ...c, position, parentId: parent?.id, permissionOverwrites, locked: isPrivate({ permissionOverwrites }) };
    if (parent) next.isSynced = alike(permissionOverwrites, parent.permissionOverwrites);
    else delete next.isSynced;
    if (!next.locked) delete next.locked;
    if (!next.parentId) delete next.parentId;
    if (!permissionOverwrites) delete next.permissionOverwrites;
    return next;
  });
}

/** Puts channels into a category (or outside, `null`) before the given index; text always ends up above voice. */
function place(list, ids, parentId, beforeId) {
  const moving = new Set(ids);
  const parent = parentId ? list.find((c) => c.id === parentId) : undefined;
  const moved = list.filter((c) => moving.has(c.id)).map((c) => {
    const from = c.parentId ? list.find((x) => x.id === c.parentId) : undefined;
    const changes = (c.parentId ?? null) !== parentId;
    // Discord: a channel that had its category's permissions takes those of the new one.
    const follows = changes && from && parent && sameOverwrites(c.permissionOverwrites, from.permissionOverwrites);
    return { ...c, parentId: parentId ?? undefined, ...(follows && { permissionOverwrites: clone(parent.permissionOverwrites ?? []) }) };
  });
  const rest = list.filter((c) => !moving.has(c.id));
  const at = beforeId ? rest.findIndex((c) => c.id === beforeId) : -1;
  const next = at < 0 ? [...rest, ...moved] : [...rest.slice(0, at), ...moved, ...rest.slice(at)];
  return arrange(next.map((c, position) => ({ ...c, position })));
}

/** Drops one or more channels, or one category, before, after or into something. The same list when nothing moves. */
export function moveChannels(list, ids, targetId, where) {
  const now = arrange(list);
  const target = now.find((c) => c.id === targetId);
  const picked = now.filter((c) => ids.includes(c.id));
  if (!target || !picked.length || ids.includes(targetId)) return list;
  const categories = now.filter(isCategory);
  let next;

  if (picked.every(isCategory)) {
    // A category goes between categories: over a channel means beside the category of that channel.
    const beside = isCategory(target) ? target : categories.find((c) => c.id === target.parentId);
    if (beside && ids.includes(beside.id)) return list;
    const rest = categories.filter((c) => !ids.includes(c.id));
    const at = beside ? rest.findIndex((c) => c.id === beside.id) + (where === "before" && isCategory(target) ? 0 : 1) : 0;
    const order = [...rest.slice(0, at), ...picked, ...rest.slice(at)].map((c) => c.id);
    next = arrange(now.map((c) => (isCategory(c) ? { ...c, position: order.indexOf(c.id) } : c)));
  } else {
    const channels = picked.filter((c) => !isCategory(c)).map((c) => c.id);
    const stays = (c) => !channels.includes(c.id);
    const childrenOf = (id) => now.filter((c) => !isCategory(c) && (c.parentId ?? null) === id && stays(c));
    if (isCategory(target)) {
      if (where === "inside") next = place(now, channels, target.id, null);
      else if (where === "after") next = place(now, channels, target.id, childrenOf(target.id)[0]?.id ?? null);
      else {
        // The line above a category is the end of what stands before it.
        const previous = categories[categories.findIndex((c) => c.id === target.id) - 1];
        next = place(now, channels, previous?.id ?? null, null);
      }
    } else {
      const siblings = childrenOf(target.parentId ?? null);
      const at = siblings.findIndex((c) => c.id === target.id);
      next = place(now, channels, target.parentId ?? null, where === "before" ? target.id : siblings[at + 1]?.id ?? null);
    }
  }
  return sameOrder(now, next) ? list : next;
}
const sameOrder = (a, b) => a.every((c, i) => c.id === b[i].id && c.parentId === b[i].parentId);

/** One step up or down for the keyboard and the menu; from the edge of a category into the next one. */
export function stepChannel(list, id, step, closed = () => false) {
  const now = arrange(list);
  const it = now.find((c) => c.id === id);
  if (!it) return list;
  const categories = now.filter(isCategory);
  const peers = isCategory(it)
    ? categories
    : now.filter((c) => !isCategory(c) && c.parentId === it.parentId && channelTypeGroup(c.type) === channelTypeGroup(it.type));
  const peer = peers[peers.indexOf(it) + step];
  if (peer) return closed(peer.id) ? list : moveChannels(list, [id], peer.id, step < 0 ? "before" : "after");
  if (isCategory(it)) return list;
  const places = [null, ...categories.map((c) => c.id)].filter((p) => p === null || !closed(p));
  const to = places[places.indexOf(it.parentId ?? null) + step];
  if (to === undefined) return list;
  const first = step > 0 ? now.find((c) => !isCategory(c) && (c.parentId ?? null) === to) : undefined;
  return place(now, [id], to, first?.id ?? null);
}

// --- Change, delete, archive ---------------------------------------------------------------------------------

/** Changes several channels at once, one after the other; the order and the marks are not worked out again (`arrange`). */
export function changeChannels(list, ids, updatesOf) {
  const now = new Map(list.map((c) => [c.id, c]));
  let inside;
  const childrenOf = (id) => {
    if (!inside) { inside = new Map(); for (const c of list) if (c.parentId) { const own = inside.get(c.parentId); if (own) own.push(c.id); else inside.set(c.parentId, [c.id]); } }
    return inside.get(id) ?? [];
  };
  for (const id of ids) {
    const before = now.get(id);
    if (!before) continue;
    const patch = { ...updatesOf(before) };
    // The decoration window keeps the plain name; after a new name the old one would come back with the next decoration.
    if (patch.name !== undefined && patch.name !== before.name && !("originalName" in patch)) patch.originalName = undefined;
    if (patch.locked !== undefined && !patch.permissionOverwrites) {
      patch.permissionOverwrites = withPrivacy(before.permissionOverwrites, patch.locked);
    }
    now.set(id, { ...before, ...patch });
    if (!isCategory(before) || !patch.permissionOverwrites) continue;
    for (const child of childrenOf(id)) {
      const c = now.get(child);
      if (alike(c.permissionOverwrites, before.permissionOverwrites)) now.set(child, { ...c, permissionOverwrites: [...patch.permissionOverwrites] });
    }
  }
  return list.map((c) => now.get(c.id));
}
export function updateChannel(list, id, updates) {
  if (!list.some((c) => c.id === id)) return list;
  const next = arrange(changeChannels(list, [id], () => updates));
  return JSON.stringify(next) === JSON.stringify(arrange(list)) ? list : next;
}

/** Channels of a deleted category stay and stand outside, as in Discord. */
export const removeChannels = (list, ids) => arrange(list.filter((c) => !ids.includes(c.id)));

/**
 * Moves channels into the archive, hidden from everyone, and remembers what they were. A category itself goes. Discord
 * allows 50 channels in a category: `left` are those that found no room and are taken out of the design instead.
 */
export function archiveChannels(list, ids, areaId) {
  const room = LIMITS.perCategory - list.filter((c) => c.parentId === areaId).length;
  const left = arrange(list).filter((c) => !isCategory(c) && ids.includes(c.id) && c.parentId !== areaId).slice(Math.max(0, room)).map((c) => c.id);
  const names = new Map(list.map((c) => [c.id, c.name]));
  const above = (c) => arrange(list).filter((x) => !isCategory(x) && x.parentId === c.parentId && channelTypeGroup(x.type) === channelTypeGroup(c.type) && (x.id === c.id || !ids.includes(x.id)));
  const channels = arrange(list.filter((c) => !(isCategory(c) && ids.includes(c.id)) && !left.includes(c.id)).map((c) => {
    if (!ids.includes(c.id)) return c;
    const archived = {
      parentId: c.parentId, parentName: c.parentId ? names.get(c.parentId) : undefined,
      afterId: above(c)[above(c).findIndex((x) => x.id === c.id) - 1]?.id ?? null,
      permissionOverwrites: clone(c.permissionOverwrites ?? []), botFeatures: clone(c.botFeatures),
      ...(c.parentId && { parentOverwrites: clone(list.find((x) => x.id === c.parentId)?.permissionOverwrites ?? []) }),
    };
    return { ...c, parentId: areaId, botFeatures: [], permissionOverwrites: withPrivacy([], true), archived };
  }));
  return { channels, left };
}

/** Back to where they were. A category that is gone is made again; without a memory the channel stays hidden. */
export function restoreChannels(list, ids, fallbackCategory, makeId = newId) {
  const made = new Map();
  let unknown = 0, full = 0;
  const inside = new Map();
  for (const c of list) if (c.parentId && !ids.includes(c.id)) inside.set(c.parentId, (inside.get(c.parentId) ?? 0) + 1);
  const channels = list.map((c) => {
    if (!ids.includes(c.id)) return c;
    const { archived, ...rest } = c;
    if (!archived) { unknown++; return { ...rest, parentId: undefined }; }
    let parentId = archived.parentId;
    if (parentId) {
      const n = inside.get(parentId) ?? 0;
      // Discord would refuse it. It stays in the archive, as it is.
      if (n >= LIMITS.perCategory) { full++; return c; }
      inside.set(parentId, n + 1);
    }
    if (parentId && !list.some((x) => x.id === parentId)) {
      if (!made.has(parentId)) made.set(parentId, { id: makeId("c"), name: archived.parentName || fallbackCategory, type: "category", position: list.length + made.size,
        // As it was; when that is not known, no more open than what was in it.
        permissionOverwrites: clone(archived.parentOverwrites ?? (isPrivate(archived) ? archived.permissionOverwrites : [])) });
      parentId = made.get(parentId).id;
    }
    return { ...rest, parentId, permissionOverwrites: archived.permissionOverwrites, botFeatures: archived.botFeatures };
  });
  let back = arrange([...channels, ...made.values()]);
  // From the last to the first, so that several from behind the same neighbour keep their order.
  for (const c of arrange(list).filter((x) => ids.includes(x.id)).reverse()) {
    const now = back.find((x) => x.id === c.id);
    if (!c.archived || c.archived.afterId === undefined || now.archived) continue;
    const peers = back.filter((x) => !isCategory(x) && x.parentId === now.parentId && x.id !== c.id && channelTypeGroup(x.type) === channelTypeGroup(c.type));
    const neighbour = peers.find((x) => x.id === c.archived.afterId);
    if (neighbour) back = moveChannels(back, [c.id], neighbour.id, "after");
    else if (c.archived.afterId === null && peers[0]) back = moveChannels(back, [c.id], peers[0].id, "before");
  }
  return { channels: back, unknown, full };
}

/** Why there is no room for one more, or null. */
export function noRoom(list, type, parentId, more = 1) {
  if (list.length + more > LIMITS.channels) return "channels";
  if (type === "category") return list.filter(isCategory).length + more > LIMITS.categories ? "categories" : null;
  return parentId && list.filter((c) => c.parentId === parentId).length + more > LIMITS.perCategory ? "perCategory" : null;
}

// --- What a server or a file gives us ------------------------------------------------------------------------

const TYPES = { 0: "text", 2: "voice", 4: "category", 5: "announcement", 13: "stage", 15: "forum", 16: "media" };

/**
 * Everything that comes from outside goes through here before it is a design: what our server read from Discord, drafts
 * and saved states (also those of older versions), templates, products, files. @everyone comes under many names, the id
 * of the server above all; here it is always "everyone". A row left under another name would be a row for nobody, and
 * the private channel it closes would stand open. No id is there twice, and what is not what it should be is left out.
 */
export function cleanDesign(raw, guildId) {
  const d = (raw && typeof raw === "object" ? raw : {});
  const objects = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
  const given = objects(d.roles).filter((r) => r.id != null);
  const everyone = new Set([EVERYONE, "@everyone", "r-everyone", ...(guildId ? [guildId] : []), ...given.filter((r) => r.name === "@everyone").map((r) => String(r.id))]);
  const idOf = (v) => (everyone.has(String(v)) ? EVERYONE : String(v));
  const roles = once(given.map((r) => {
    const id = idOf(r.id), { permissions, ...rest } = r;
    return { ...rest, id, name: id === EVERYONE ? "@everyone" : String(r.name ?? ""), ...(permissions != null && { permissions: words(permissions) }) };
  }));
  const rows = (v) => {
    if (!Array.isArray(v)) return undefined;
    const byId = new Map();
    // Something is forbidden and nobody can say what: then the channel is closed, as in a template (rowsOf).
    const unclear = objects(v).some((o) => !areNames(o.deny) && readPermissions(o.deny).unclear);
    for (const o of [...objects(v), ...(unclear ? [{ id: EVERYONE, type: "role", allow: [], deny: ["VIEW_CHANNEL"] }] : [])]) {
      if (o.id == null) continue;
      const id = idOf(o.id), had = byId.get(id), deny = [...new Set([...(had?.deny ?? []), ...words(o.deny)])];
      // Two rows for the same one: what either forbids stays forbidden.
      const allow = [...new Set([...(had?.allow ?? []), ...words(o.allow)])].filter((p) => !deny.includes(p));
      byId.set(id, { id, type: o.type === "member" || o.type === 1 ? "member" : "role", allow, deny });
    }
    return [...byId.values()];
  };
  const channels = objects(d.channels).filter((c) => c.id != null).map((c, i) => {
    const { permissionOverwrites, archived, ...rest } = c, own = rows(permissionOverwrites);
    return {
      ...rest, id: String(c.id), name: String(c.name ?? ""), type: TYPES[c.type] ?? c.type ?? "text", position: Number(c.position ?? i), parentId: c.parentId == null ? undefined : String(c.parentId),
      ...(own && { permissionOverwrites: own }),
      ...(archived && typeof archived === "object" && { archived: { ...archived, ...(archived.permissionOverwrites && { permissionOverwrites: rows(archived.permissionOverwrites) }) } }),
    };
  });
  return { channels: arrange(channels), roles };
}
export const fromServer = (channels, roles, guildId) => cleanDesign({ channels, roles }, guildId);

const texts = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
/** A list of names stays as it is; anything else is read as Discord writes it. Our server refuses what it cannot read. */
const words = (v) => (areNames(v) ? v : readPermissions(v).names);

/**
 * A saved state calls things by the names they had when it was saved. What was new then has got another one from
 * Discord since: `made` knows it when it was applied from this browser. Without that, or when it was made again since,
 * it is what has the same name and kind, in the same category if there is such a one. Otherwise all of it would be made
 * a second time, and the real ones, with their messages, would look like something to delete.
 */
function recognise(saved, made, there) {
  const mine = withIds(saved, made), real = { channels: there.channels, roles: there.roles.filter((r) => !r.managed && r.id !== EVERYONE) };
  const is = new Set([...there.channels, ...there.roles].map((x) => x.id));
  const sure = { channels: mine.channels.filter((c) => is.has(c.id)), roles: mine.roles.filter((r) => is.has(r.id) || r.managed || r.id === EVERYONE) };
  const found = withIds(mine, guessMade(sure, mine, real));
  return { channels: once(found.channels), roles: once(found.roles) };
}

/**
 * A saved state in the place of the present design, `server` being what stands in Discord. The role of a bot comes and goes with its bot: one that has left
 * cannot be made again (it would become a plain role of that name), one that came since stays.
 */
export function openSaved(now, given, areaId, made = {}, server = now) {
  const saved = recognise(given, made, { channels: once([...server.channels, ...now.channels]), roles: once([...server.roles, ...now.roles]) });
  const here = new Set(now.roles.map((r) => r.id)), had = new Set(saved.roles.map((r) => r.id));
  const left = new Set(saved.roles.filter((r) => r.managed && !here.has(r.id)).map((r) => r.id));
  // The archive may be younger than what was saved.
  const area = !areaId || saved.channels.some((c) => c.id === areaId) ? [] : now.channels.filter((c) => c.id === areaId || c.parentId === areaId).map((c) => ({ ...c, position: c.position + saved.channels.length }));
  // Older versions could not read the emoji of forum tags; "none" in their states only means that.
  const live = new Map(now.channels.map((c) => [c.id, c]));
  const withEmoji = (c) => {
    const is = live.get(c.id), reaction = c.defaultReactionEmoji;
    if (!is || (!c.availableTags && !reaction)) return c;
    return {
      ...c,
      ...(c.availableTags && { availableTags: c.availableTags.map((x) => { const y = !x.emoji_id && !x.emoji_name && is.availableTags?.find((o) => o.id === x.id); return y ? { ...x, emoji_id: y.emoji_id, emoji_name: y.emoji_name } : x; }) }),
      ...(reaction && !reaction.emoji_id && !reaction.emoji_name && { defaultReactionEmoji: is.defaultReactionEmoji }),
    };
  };
  return {
    channels: arrange([...saved.channels.map(withEmoji), ...area].map((c) => (c.permissionOverwrites?.some((o) => left.has(o.id)) ? { ...c, permissionOverwrites: c.permissionOverwrites.filter((o) => !left.has(o.id)) } : c))),
    roles: [...saved.roles.filter((r) => !left.has(r.id)), ...now.roles.filter((r) => !had.has(r.id) && (r.managed || r.id === EVERYONE))],
  };
}

/**
 * Another design in the place of this one (a template, a saved state of another server). What only this server can
 * have stays: @everyone with its permissions, for they reach everybody in every channel, the roles of bots, and the
 * archive, where the old channels go when there is one. A channel that is also in the new design is not an old one.
 * The archive holds 50; `left` could not go there and is simply gone from the design.
 */
export function replaceDesign(now, next, areaId, fixed = new Set()) {
  const everyone = (r) => r.id === EVERYONE || r.name === "@everyone";
  const wanted = new Map(next.roles.filter((r) => !everyone(r) && !r.managed).map((r) => [r.id, r])), here = new Map(now.roles.map((r) => [r.id, r]));
  const at = (list) => { const all = new Map(list.map((r) => [r.id, r])); return roleOrder(list).map((id) => all.get(id)); };
  // What is here keeps its place, and what is new comes below it: a template must not put its roles over the people who
  // look after this server. A bot's role, and what stands too high to be touched (`fixed`), stays altogether as it is.
  const stay = at(now.roles).filter((r) => !everyone(r)).flatMap((r) => (r.managed || fixed.has(r.id) ? [r] : wanted.has(r.id) ? [wanted.get(r.id)] : []));
  const list = [...stay, ...at([...wanted.values()]).filter((r) => !here.has(r.id))];
  const roles = [...list.map((r, i) => ({ ...r, position: list.length - i })), ...now.roles.filter(everyone).slice(0, 1)];
  const mine = new Set(next.channels.map((c) => c.id));
  const old = now.channels.filter((c) => !mine.has(c.id) && c.id !== areaId && c.parentId !== areaId);
  if (!areaId) return { channels: arrange(next.channels), roles, left: 0 };
  const { channels, left } = archiveChannels(now.channels, old.map((c) => c.id), areaId);
  const area = channels.filter((c) => (c.id === areaId || c.parentId === areaId) && !mine.has(c.id));
  return { channels: arrange([...next.channels, ...area.map((c) => ({ ...c, position: c.position + next.channels.length }))]), roles, left: left.length };
}
/** New ids for everything, so that a design can stand beside the one it came from. */
export function withNewIds(design, makeId = newId) {
  const roleIds = new Map(design.roles.map((r) => [r.id, r.id === EVERYONE || r.name === "@everyone" ? EVERYONE : makeId("r")]));
  const ids = new Map(design.channels.map((c) => [c.id, makeId("c")]));
  return {
    channels: arrange(design.channels.map((c) => ({
      ...clone(c), id: ids.get(c.id), parentId: c.parentId ? ids.get(c.parentId) : undefined,
      // A row for one person means nothing on another server.
      permissionOverwrites: c.permissionOverwrites?.filter((o) => roleIds.has(o.id) || o.id === EVERYONE).map((o) => ({ ...clone(o), id: roleIds.get(o.id) ?? EVERYONE })),
    }))),
    roles: design.roles.map((r) => ({ ...clone(r), id: roleIds.get(r.id) })),
  };
}

// --- Roles ---------------------------------------------------------------------------------------------------

/** @everyone: "everyone" in drafts, "r-everyone" in new templates, the server's own id in a real one. The name is taken by Discord. */
export const isEveryone = (role) => role.id === EVERYONE || role.name === "@everyone";
/** Highest first, @everyone last. */
export const rolesInOrder = (roles) => roles.map((role, i) => ({ role, i }))
  .sort((a, b) => Number(isEveryone(a.role)) - Number(isEveryone(b.role)) || b.role.position - a.role.position || a.i - b.i)
  .map((x) => x.role);
/** Numbers that say the same as the order of the list, @everyone 0. */
export const renumberRoles = (ordered) => ordered.map((role, i) => (role.position === ordered.length - 1 - i ? role : { ...role, position: ordered.length - 1 - i }));
/**
 * Which roles of a list (highest first) cannot be edited, and why. The rule is the server's (core/standing.mjs), but
 * places are read from the list and not from the position numbers: those move as soon as a role is added in the
 * editor, and the server's answer does not.
 */
export function roleLocks(ordered, may) {
  const locks = new Map();
  // A bot's role is Discord's, whoever asks: that needs no answer about rights.
  if (!may) { for (const r of ordered) if (r.managed) locks.set(r.id, "managed"); return locks; }
  const all = !holds(may.me, NEEDS.roles) ? "iMayNot" : !holds(may.bot, NEEDS.roles) ? "botMayNot" : null;
  // The role itself counts as "not below"; with no role at all, everything is above.
  const placeOf = (who) => (who.isOwner ? -1 : who.top ? ordered.findIndex((r) => r.id === who.top.id) : ordered.length);
  const botAt = placeOf(may.bot), meAt = placeOf(may.me);
  ordered.forEach((role, i) => {
    if (all) locks.set(role.id, all);
    else if (isEveryone(role)) return;
    else if (i <= botAt) locks.set(role.id, "aboveBot");
    else if (i <= meAt) locks.set(role.id, "aboveMe");
    else if (role.managed) locks.set(role.id, "managed");
  });
  return locks;
}
/** Why a permission cannot be given: I do not have it, or the bot does not. */
export const cannotGive = (permission, may) => (!may ? null : !holds(may.me, permission) ? "me" : !holds(may.bot, permission) ? "bot" : null);

// --- What changed --------------------------------------------------------------------------------------------

const none = (v) => v === undefined || v === null || v === "" || v === false || v === 0;
const bots = (c) => JSON.stringify((c.botFeatures ?? []).map((b) => [b.type, !!b.isEnabled, b.config ?? {}]).sort());

const changedFields = (fields, before, after) =>
  Object.keys(fields).filter((f) => after[f] !== undefined && !fields[f](before[f], after[f]));

/**
 * The ids that had to move to get from one order to the other: as few as possible, not everybody behind them. Of two
 * neighbours that changed places either could be the one; then it is the one somebody took hold of (`touched`).
 */
function movedIds(before, after, touched) {
  const worth = (id) => (touched?.has(id) ? 1000 : 1001);
  const rank = new Map(before.map((id, i) => [id, i]));
  const seq = after.filter((id) => rank.has(id));
  const best = seq.map(worth), prev = seq.map(() => -1);
  let end = -1;
  seq.forEach((id, i) => {
    for (let j = 0; j < i; j++) if (rank.get(seq[j]) < rank.get(id) && best[j] + worth(id) > best[i]) { best[i] = best[j] + worth(id); prev[i] = j; }
    if (end < 0 || best[i] > best[end]) end = i;
  });
  const stay = new Set();
  for (let i = end; i >= 0; i = prev[i]) stay.add(seq[i]);
  return seq.filter((id) => !stay.has(id));
}

/**
 * A row for a role that is neither on the server nor in the design is a row for nobody (the role was deleted after the
 * channel was archived or saved). Discord drops it with the role, so it is neither shown as a change nor sent.
 */
function withoutDeadRows(base, now) {
  const alive = new Set([EVERYONE, ...base.roles.map((r) => r.id), ...now.roles.map((r) => r.id), ...base.channels.flatMap((c) => c.permissionOverwrites?.map((o) => o.id) ?? [])]);
  const dead = (o) => o.type !== "member" && !alive.has(o.id);
  return now.channels.some((c) => c.permissionOverwrites?.some(dead)) ? { ...now, channels: now.channels.map((c) => (c.permissionOverwrites?.some(dead) ? { ...c, permissionOverwrites: c.permissionOverwrites.filter((o) => !dead(o)) } : c)) } : now;
}

export function diffDesign(base, given, touched) {
  const now = withoutDeadRows(base, given);
  const was = new Map(base.channels.map((c) => [c.id, c])), is = new Map(now.channels.map((c) => [c.id, c]));
  const group = (c) => (isCategory(c) ? "categories" : `${c.parentId ?? ""}/${channelTypeGroup(c.type)}`);
  const order = (list) => {
    const groups = new Map();
    for (const c of inOrder(list)) {
      const other = was.get(c.id), mine = is.get(c.id);
      // Only those that stood in the same place before and after can have changed their order in it.
      if (!other || !mine || group(other) !== group(mine)) continue;
      const key = group(mine);
      groups.set(key, [...(groups.get(key) ?? []), c.id]);
    }
    return groups;
  };
  const before = order(base.channels), after = order(now.channels);
  const moved = new Set([...after].flatMap(([key, ids]) => movedIds(before.get(key) ?? [], ids, touched)));

  const channels = [];
  for (const c of now.channels) {
    const b = was.get(c.id);
    if (!b) { channels.push({ kind: "added", after: c, fields: [] }); continue; }
    const fields = changedFields(CHANNEL_FIELDS, b, c);
    if ((b.parentId ?? null) !== (c.parentId ?? null)) fields.push("parentId");
    if (moved.has(c.id)) fields.push("order");
    if (bots(b) !== bots(c)) fields.push("botFeatures");
    const kept = !!c.archived && fields.includes("parentId");
    if (fields.length) channels.push({ kind: "changed", before: b, after: c, fields, ...(kept && { kept }) });
  }
  for (const b of base.channels) if (!is.has(b.id)) channels.push({ kind: "removed", before: b, fields: [] });

  const wasRole = new Map(base.roles.map((r) => [r.id, r])), isRole = new Map(now.roles.map((r) => [r.id, r]));
  // A bot's role is moved by nobody here; where it stands among the others is not something to apply.
  const free = (list) => roleOrder(list.filter((r) => !r.managed));
  const movedRoles = new Set(movedIds(free(base.roles), free(now.roles), touched));
  const roles = [];
  for (const r of now.roles) {
    const b = wasRole.get(r.id);
    if (!b) { roles.push({ kind: "added", after: r, fields: [] }); continue; }
    const fields = changedFields(ROLE_FIELDS, b, r);
    if (movedRoles.has(r.id)) fields.push("order");
    if (fields.length) roles.push({ kind: "changed", before: b, after: r, fields });
  }
  for (const b of base.roles) if (!isRole.has(b.id)) roles.push({ kind: "removed", before: b, fields: [] });

  const rank = { added: 0, changed: 1, removed: 2 };
  channels.sort((a, b) => rank[a.kind] - rank[b.kind]);
  roles.sort((a, b) => rank[a.kind] - rank[b.kind]);
  return { channels, roles, count: channels.length + roles.length };
}
/** Sorted for comparing only: positions alone, no marks and no parents touched. */
const inOrder = (list) => [
  ...sortCategoriesByPosition(list.filter(isCategory)),
  ...sortChannelsLikeDiscord(list.filter((c) => !isCategory(c))),
];
/** Highest first, without @everyone. */
export const roleOrder = (roles) => roles.map((r, i) => ({ r, i })).filter(({ r }) => r.id !== EVERYONE)
  .sort((a, b) => (b.r.position ?? 0) - (a.r.position ?? 0) || a.i - b.i).map(({ r }) => r.id);

/** What this would delete and make again under the same name: the messages of a channel, or who has a role, would be gone. */
export const lostByRemaking = (diff) => {
  const of = (list, kind) => list.filter((d) => d.kind === kind).map((d) => (d.after ?? d.before));
  return [...madeAgain(of(diff.channels, "removed"), of(diff.channels, "added")), ...madeAgain(of(diff.roles, "removed").map(({ id, name }) => ({ id, name })), of(diff.roles, "added").map(({ id, name }) => ({ id, name })))].map((x) => x.name);
};

/**
 * Channels that would go while one like them comes, in the same category with the same settings: perhaps only the name
 * was changed in Discord since a state was saved. Nobody can know, so it is asked.
 */
export function perhapsRenamed(diff) {
  const fresh = diff.channels.filter((d) => d.kind === "added" && !isCategory(d.after)).map((d) => d.after);
  return diff.channels.filter((d) => d.kind === "removed" && !isCategory(d.before)).flatMap((d) => {
    const c = d.before, i = fresh.findIndex((x) => sameKind(x.type, c.type) && storedName(x.name) !== storedName(c.name) && (x.parentId ?? null) === (c.parentId ?? null) && loose(x.topic, c.topic) && sameOverwrites(x.permissionOverwrites, c.permissionOverwrites));
    return i < 0 ? [] : [{ gone: c.name, fresh: fresh.splice(i, 1)[0].name }];
  });
}

/** What an apply would do to people who are there now (utils/danger.mjs), as far as the editor can count: role by role. */
export function risksOfApply(base, now, deleteToo) {
  const has = new Set(now.roles.map((r) => r.id));
  const seenBy = (c) => (c.archived?.permissionOverwrites ?? c.permissionOverwrites) || [];
  const rows = new Map(base.channels.map((c) => [c.id, c]));
  return risksOf(
    // A channel in the archive is hidden from all; what counts is what it was before.
    { roles: base.roles, channels: base.channels.map((c) => ({ id: c.id, name: c.name, type: c.type, rows: seenBy(c) })) },
    {
      roles: [...now.roles, ...(deleteToo ? [] : base.roles.filter((r) => !has.has(r.id)))],
      channels: now.channels.map((c) => { const old = rows.get(c.id); return { id: c.id, name: c.name, type: c.type, rows: old && sameOverwrites(old.permissionOverwrites, c.permissionOverwrites) ? seenBy(old) : c.permissionOverwrites ?? [] }; }),
    },
    [{ roles: [], n: null }, ...base.roles.filter((r) => r.id !== EVERYONE && !r.managed).map((r) => ({ roles: [r.id], n: r.people ?? null }))],
  ).map((r) => (r.kind === "channel" ? { ...r, people: null } : r)); // somebody with two of the roles would be counted twice
}

// --- A server that changed meanwhile -------------------------------------------------------------------------

/**
 * `mine` was made from `base`, and the server is now `theirs`. Field by field: what I changed stays mine, everything
 * else is the server's. What was made there meanwhile appears here, what was deleted there is gone here too.
 */
export function rebase(base, mine, theirs, moved) {
  const merge = (b, m, t, fields, same) => {
    const was = new Map(b.map((x) => [x.id, x])), my = new Map(m.map((x) => [x.id, x]));
    const kept = t.flatMap((x) => {
      const old = was.get(x.id), own = my.get(x.id);
      if (!own) return old ? [] : [x];
      if (!old) return [{ ...x, ...own }];
      const next = { ...own, ...x };
      // "In no category" is written by leaving the category out: that is an answer too, not a gap to be filled with mine.
      for (const f of fields) next[f] = same(f, old, own) ? x[f] : own[f];
      return [next];
    });
    // The role of a bot that has left cannot be made; as a plain role it would only look like it.
    return [...kept, ...m.filter((x) => !was.has(x.id) && !x.managed && !t.some((y) => y.id === x.id))];
  };
  const { channels: movedChannels, roles: movedRoles } = moved ?? { channels: placed(diffDesign(base, mine).channels), roles: placed(diffDesign(base, mine).roles) };
  const channels = merge(base.channels, mine.channels, theirs.channels, [...Object.keys(CHANNEL_FIELDS), "parentId", "botFeatures"], (f, a, b) =>
    f === "parentId" ? (a.parentId ?? null) === (b.parentId ?? null) : f === "botFeatures" ? bots(a) === bots(b)
      : b[f] === undefined || CHANNEL_FIELDS[f](a[f], b[f]));
  const roles = merge(base.roles, mine.roles, theirs.roles, Object.keys(ROLE_FIELDS), (f, a, b) =>
    b[f] === undefined || ROLE_FIELDS[f](a[f], b[f]));
  /** The server's order, and in it only what I moved myself, behind the same neighbour as on my side. */
  const order = (list, theirIds, myIds, moved, group) => {
    const all = new Map(list.map((x) => [x.id, x]));
    const at = (id) => group(all.get(id));
    const known = (ids) => ids.filter((id) => all.has(id));
    const groups = [...new Set([...known(theirIds), ...known(myIds)].map(at))];
    const strangers = known(myIds).filter((id) => !theirIds.includes(id));
    return groups.flatMap((g) => insertMoved(known(theirIds).filter((id) => at(id) === g), known(myIds).filter((id) => at(id) === g && (moved.has(id) || theirIds.includes(id) || strangers.includes(id))), new Set([...moved, ...strangers]))).map((id) => all.get(id));
  };
  const place = (c) => (isCategory(c) ? "categories" : `${c.parentId ?? ""}/${channelTypeGroup(c.type)}`);
  const ids = (list) => inOrder(list).map((c) => c.id);
  const known = new Map(roles.filter((r) => r.id !== EVERYONE).map((r) => [r.id, r])), up = (list) => roleOrder(list).filter((id) => known.has(id)).reverse();
  const strange = up(mine.roles).filter((id) => !theirs.roles.some((r) => r.id === id));
  const sortedRoles = insertRoles(up(theirs.roles), up(mine.roles), movedRoles, new Set(strange)).reverse().map((id) => known.get(id));
  return {
    channels: arrange(order(channels, ids(theirs.channels), ids(mine.channels), movedChannels, place).map((c, position) => ({ ...c, position }))),
    roles: [...sortedRoles.map((r, i) => ({ ...r, position: sortedRoles.length - i })), ...roles.filter((r) => r.id === EVERYONE)],
  };
}

// --- The order for Discord -----------------------------------------------------------------------------------

const LOCAL = /^(c|ch|new|bot)-/;

/**
 * What the server is asked to do. Whatever Discord does not know yet gets an id the server recognises as new, whatever
 * it was called here (a copy, a template, a separator). In "changed" mode an existing channel carries only what
 * changed. `was` says what the editor had read there: the server writes a thing only while it is still so, and `moved`
 * marks what has to change its place, so that nobody's work of the last moment is written over.
 */
export function syncOrder(base, given, mode, deleteToo, makeId = newId) {
  const now = withoutDeadRows(base, given);
  const known = new Set([...base.channels.map((c) => c.id), ...base.roles.map((r) => r.id), EVERYONE]);
  const sentAs = new Map();
  for (const c of now.channels) if (!known.has(c.id)) sentAs.set(c.id, LOCAL.test(c.id) ? c.id : makeId("c"));
  for (const r of now.roles) if (!known.has(r.id)) sentAs.set(r.id, r.id.startsWith("role-") ? r.id : makeId("r"));
  const as = (id) => sentAs.get(id) ?? id;
  // Rows without a known name go along: they may hold a permission this app does not know, and leaving them out would delete it.
  const rows = (list) => (list ?? []).map((o) => ({ id: as(o.id), type: o.type, allow: o.allow ?? [], deny: o.deny ?? [] }));
  const diff = diffDesign(base, now);
  const changed = new Map([...diff.channels, ...diff.roles].map((d) => [d.after?.id, d.fields]));
  const old = new Map([...base.channels, ...base.roles].map((x) => [x.id, x]));
  const value = (x, f) => (f === "permissionOverwrites" ? rows(x[f]) : f === "parentId" ? (x.parentId ? as(x.parentId) : null) : x[f] ?? null);
  const send = (x, always, all) => {
    const isOld = old.has(x.id) && known.has(x.id), its = changed.get(x.id) ?? [];
    const fields = !isOld || mode === "all" ? all.filter((f) => f === "parentId" || x[f] !== undefined) : its.filter((f) => all.includes(f));
    return Object.fromEntries([
      ["id", as(x.id)], ["position", x.position], ...[...new Set([...always, ...fields])].map((f) => [f, value(x, f)]),
      ...(isOld ? [["was", Object.fromEntries(fields.map((f) => [f, value(old.get(x.id), f)]))]] : []),
      ...(!isOld || its.includes("order") || its.includes("parentId") ? [["moved", true]] : []),
    ]);
  };
  const channels = now.channels.map((c) => send(c, ["name", "type", "parentId"], [...Object.keys(CHANNEL_FIELDS), "parentId"]));
  return {
    sentAs,
    order: {
      channels,
      roles: now.roles.map((r) => ({ ...send(r, ["name"], Object.keys(ROLE_FIELDS)), ...(r.managed && { managed: true }) })),
      relative: true,
      seen: [...base.channels.map((c) => c.id), ...base.roles.map((r) => r.id)],
      skipUnchanged: mode === "changed",
      deleteChannelIds: deleteToo ? diff.channels.filter((d) => d.kind === "removed").map((d) => d.before.id) : [],
      deleteRoleIds: deleteToo ? diff.roles.filter((d) => d.kind === "removed" && !d.before.managed && d.before.id !== EVERYONE).map((d) => d.before.id) : [],
    },
  };
}

/** The same design with the ids Discord gave to what was made. */
export function withIds(design, made) {
  const real = (id) => made[id] ?? id;
  const rows = (list) => list?.map((o) => ({ ...o, id: real(o.id) }));
  return {
    channels: design.channels.map((c) => ({
      ...c, id: real(c.id), parentId: c.parentId && real(c.parentId), permissionOverwrites: rows(c.permissionOverwrites),
      ...(c.archived && { archived: { ...c.archived, parentId: c.archived.parentId && real(c.archived.parentId), afterId: c.archived.afterId && real(c.archived.afterId), permissionOverwrites: rows(c.archived.permissionOverwrites), parentOverwrites: rows(c.archived.parentOverwrites) } }),
    })),
    roles: design.roles.map((r) => ({ ...r, id: real(r.id) })),
  };
}

/**
 * Nobody said what was made (the connection was lost, or a saved state is older): what is new on the server and looks
 * like mine is mine. Of several with one name the one in the same category with the same permissions is meant, then the
 * one with the same permissions: a private channel must not be taken for an open one of the same name. A topic tells
 * them apart where a move in Discord has given both the permissions of their new category.
 */
export function guessMade(base, now, theirs) {
  const made = {}, here = (id) => made[id ?? ""] ?? id ?? null;
  const pair = (was, mine, live, ...rounds) => {
    const old = new Set(was.map((x) => x.id)), fresh = live.filter((x) => !old.has(x.id));
    for (const same of rounds) for (const m of mine) if (!old.has(m.id) && !made[m.id]) { const i = fresh.findIndex((x) => same(m, x)); if (i >= 0) made[m.id] = fresh.splice(i, 1)[0].id; }
  };
  const all = (...tests) => (a, b) => tests.every((t) => t(a, b));
  const name = (a, b) => a.name === b.name;
  pair(base.roles, now.roles, theirs.roles, all(name, (a, b) => ROLE_FIELDS.permissions(a.permissions, b.permissions) && ROLE_FIELDS.color(a.color, b.color)), all(name, (a, b) => ROLE_FIELDS.permissions(a.permissions, b.permissions)), name);
  const alike = (a, b) => sameKind(a.type, b.type) && storedName(a.name) === storedName(b.name);
  const rows = (a, b) => sameOverwrites(a.permissionOverwrites?.map((o) => ({ ...o, id: here(o.id) })), b.permissionOverwrites);
  const place = (a, b) => here(a.parentId) === (b.parentId ?? null);
  const pick = (d, category) => d.channels.filter((c) => isCategory(c) === category);
  pair(pick(base, true), pick(now, true), pick(theirs, true), all(alike, rows), alike);
  const topic = (a, b) => loose(a.topic, b.topic), told = (a, b) => !!a.topic && topic(a, b);
  pair(pick(base, false), pick(now, false), pick(theirs, false), all(alike, place, rows, topic), all(alike, rows, told), all(alike, place, rows), all(alike, rows), all(alike, told), all(alike, place), alike);
  return made;
}

/** What stands in another place than before. */
const placed = (list) =>
  new Set(list.filter((d) => d.after && (d.kind === "added" || d.fields.includes("order") || d.fields.includes("parentId"))).map((d) => d.after.id));

const roleIds = (roles) => roleOrder(roles);

/**
 * After applying: the server as it is now, and only what did not get through still stands here as something to apply:
 * failed changes, failed deletions, places that were not taken. It is laid over what is there now, field by field, so
 * that what somebody else changed meanwhile in the same channel stays.
 */
export function afterApply(was, now, fresh, { failed, made, order, roleOrder }) {
  const named = withIds(now, made), undone = new Set([...failed].map((id) => made[id] ?? id));
  // Numbered anew: new roles share a number with others, and then only their place in the list said who is above.
  const top = roleIds(named.roles), mine = { ...named, roles: named.roles.map((r) => (r.id === EVERYONE ? r : { ...r, position: top.length - top.indexOf(r.id) })) };
  const left = (old, own, live) => {
    const my = new Map(own.map((x) => [x.id, x])), had = new Set(old.map((x) => x.id)), is = new Map(live.map((x) => [x.id, x]));
    return [
      // The places are mine for all of them, so that the neighbours are the ones I saw; which of them still count is said below.
      ...old.flatMap((x) => (!undone.has(x.id) ? [{ ...x, position: my.get(x.id)?.position ?? x.position }] : my.has(x.id) ? [my.get(x.id)] : [])),
      // What was made is as the server says; only its place may still be waiting.
      ...own.flatMap((x) => (had.has(x.id) ? [] : undone.has(x.id) ? [x] : is.has(x.id) ? [{ ...is.get(x.id), position: x.position, ...("parentId" in x && { parentId: x.parentId }) }] : [])),
    ];
  };
  const wanted = diffDesign(was, mine);
  // An order that failed halfway has also shaken those that were not to move, so then every place is said again.
  const still = (list, all) => new Set(all ? all.map((x) => x.id) : [...placed(list)].filter((id) => undone.has(id)));
  const rest = rebase(
    was, { channels: left(was.channels, mine.channels, fresh.channels), roles: left(was.roles, mine.roles, fresh.roles) }, fresh,
    { channels: still(wanted.channels, order ? mine.channels : null), roles: still(wanted.roles, roleOrder ? mine.roles : null) },
  );
  // What only the editor knows (bot features, where an archived channel was, the undecorated name) is carried over.
  const extra = new Map(mine.channels.map((c) => [c.id, c]));
  const live = new Map(fresh.channels.map((c) => [c.id, c]));
  return {
    channels: rest.channels.map((c) => {
      const own = extra.get(c.id);
      return own ? { ...c, botFeatures: undone.has(c.id) ? own.botFeatures : live.get(c.id)?.botFeatures ?? own.botFeatures, archived: c.archived ?? own.archived, originalName: own.originalName } : c;
    }),
    roles: rest.roles,
  };
}

/**
 * The rows of a template, for the roles it will have here. A row for a role nobody knows must not simply be dropped: if it
 * closed the channel, the channel would stand open. What it forbade is then forbidden to everyone, and `closed` says so.
 * Rows for single people belong to the server the template came from.
 */
export function rowsOf(list, roleHere) {
  const rows = new Map();
  const add = (id, allow, deny) => {
    const had = rows.get(id), no = [...new Set([...(had?.deny ?? []), ...deny])];
    rows.set(id, { id, type: "role", allow: [...new Set([...(had?.allow ?? []), ...allow])].filter((p) => !no.includes(p)), deny: no });
  };
  let closed = false;
  for (const o of list) {
    if (o.type === "member" || o.type === 1) continue;
    const id = [o.id, o.roleId, o.roleName, o.name].filter((x) => x != null).map((x) => roleHere(String(x))).find(Boolean) ?? (o.id == null && o.roleName == null && o.roleId == null ? EVERYONE : undefined);
    const allow = readPermissions(o.allow).names, no = readPermissions(o.deny);
    // Something is forbidden and nobody can say what: then the channel is closed.
    if (no.unclear) { closed = true; add(EVERYONE, [], ["VIEW_CHANNEL"]); }
    if (id) add(id, allow, no.names);
    else if (no.names.length) { closed = true; add(EVERYONE, [], no.names); }
  }
  return { rows: [...rows.values()], closed };
}
/** The names under which @everyone goes in a template; `guildId` is the server it came from. */
export const everyoneNames = (data) => new Set([EVERYONE, "@everyone", "r-everyone", ...[data?.guildId, data?.serverId, data?.guild?.id].filter(Boolean).map(String),
  ...(Array.isArray(data?.roles) ? data.roles : []).filter((r) => r?.name === "@everyone" && r.id != null).map((r) => String(r.id))]);

/** What a template from the marketplace or an old file holds: ids may be missing, and names stand in for them. */
export function fromTemplate(raw, makeId = newId) {
  const data = shareableTemplate(raw);
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
  const everyone = everyoneNames(raw), roles = list(data?.roles), byName = new Map(roles.flatMap((r) => [[String(r.name), String(r.id ?? r.name)], [String(r.id ?? r.name), String(r.id ?? r.name)]]));
  let closed = 0;
  const its = (c) => { const r = rowsOf(list(c.permissionOverwrites), (x) => (everyone.has(x) ? EVERYONE : byName.get(x))); if (r.closed) closed++; return r.rows; };
  const design = withNewIds({
    roles: roles.map((r, i) => ({ color: "#99aab5", hoist: false, mentionable: false, position: i + 1, ...r, id: String(r.id ?? r.name), name: String(r.name ?? ""), permissions: readPermissions(r.permissions).names })),
    channels: list(data?.channels).map((c, i) => ({
      ...c, id: String(c.id ?? c.name), name: String(c.name || "channel"), type: c.type ?? "text", parentId: c.parentId ?? c.parentName, position: c.position ?? i,
      permissionOverwrites: its(c),
    })),
  }, makeId);
  return { ...design, closed };
}
