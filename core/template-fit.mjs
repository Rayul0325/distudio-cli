import { withoutManagement } from "./channel-name.mjs";
import { CHANNEL_FIELDS, ROLE_FIELDS, sameKind, sameOverwrites, storedName } from "./design-rules.mjs";
import { cleanDesign, everyoneNames, replaceDesign, risksOfApply, rowsOf } from "./editor-model.mjs";
import { readPermissions } from "./permission-bits.mjs";

/** A template from storage, the hub or an old draft, with everything unusable left out; null when nothing is left. */
export function readTemplate(data) {
  const d = (data && typeof data === "object" ? data : {});
  const named = (list) => (Array.isArray(list) ? list.filter((x) => x && typeof x === "object" && typeof x.name === "string" && x.name.trim()) : []);
  const everyone = everyoneNames(data);
  const channels = named(d.channels).map((c) => ({
    ...c,
    id: String(c.id ?? c.name),
    type: c.type || "text",
    parentId: c.parentId ?? c.parentName ?? undefined, // hub templates name the category instead
    permissionOverwrites: (Array.isArray(c.permissionOverwrites) ? c.permissionOverwrites : []).filter((o) => o && typeof o === "object")
      .map((o) => { const id = String(o.id ?? o.roleId ?? o.roleName ?? "everyone"); return { type: "role", allow: [], deny: [], ...o, id: everyone.has(id) ? "everyone" : id }; }),
  }));
  const roles = named(d.roles).map((r) => ({ ...r, id: String(r.id ?? r.name), color: r.color || "#99aab5", permissions: readPermissions(r.permissions).names, hoist: !!r.hoist, mentionable: !!r.mentionable }));
  const usable = withoutManagement(channels);
  return usable.length ? { channels: usable, roles } : null;
}

const isEveryone = (r) => r.id === "everyone" || r.name === "@everyone";

const ROLE_LOOK = ["color", "secondaryColor", "tertiaryColor", "hoist", "mentionable", "unicodeEmoji"];
const SETTINGS = Object.keys(CHANNEL_FIELDS).filter((f) => !["name", "type", "permissionOverwrites"].includes(f));

/** Two templates one after the other within a millisecond must not share ids: the second would be taken for the first. */
let count = 0;
const newStamp = (now = Date.now()) => `${now}-${count++}`;

/**
 * The design after a template is put in place of the present one.
 * - A channel or role that is already here (the same one, or one of the same kind and name) stays exactly what it is,
 *   with its messages, its people, its permissions, colour and topic. Only the place of a channel among the others is
 *   the template's. What the template would like to be different about it is a wish.
 * - @everyone, the roles of bots, and what is too high to be touched (`fixed`) stay as they are, without a wish.
 */
export function fitTemplate(template, current, stamp = newStamp(), fixed = new Set()) {
  const present = withoutManagement(current.channels);
  const still = current.roles.filter((r) => isEveryone(r) || r.managed);
  const stillIds = new Set(still.map((r) => r.id));
  const wishes = [];
  const wish = (w) => {
    const roles = current.roles.map((r) => (w.what === "role" && r.id === w.id ? { ...r, ...w.patch } : r));
    const channels = current.channels.map((c) => (w.what === "channel" && c.id === w.id ? { ...c, ...w.patch } : c));
    const risk = w.about === "permissions" ? risksOfApply(current, { channels, roles }, false).find((r) => r.kind === w.what && r.id === w.id) ?? null : null;
    wishes.push({ ...w, key: `${w.what}/${w.id}/${w.about}`, risk, people: current.roles.find((r) => r.id === w.id)?.people ?? null });
  };
  const roleWishes = (is, r) => {
    if (fixed.has(is.id)) return;
    const wants = r.permissions ?? [], gains = wants.filter((p) => !is.permissions.includes(p)), loses = is.permissions.filter((p) => !wants.includes(p));
    if (gains.length || loses.length) wish({ what: "role", id: is.id, name: is.name, about: "permissions", fields: ["permissions"], gains, loses, patch: { permissions: wants } });
    if (isEveryone(is)) return;
    const look = ROLE_LOOK.filter((f) => r[f] !== undefined && !ROLE_FIELDS[f](is[f], r[f]));
    if (look.length) wish({ what: "role", id: is.id, name: is.name, about: "look", fields: look, gains: [], loses: [], patch: Object.fromEntries(look.map((f) => [f, r[f]])) });
  };

  const usedRoles = new Set();
  const roleId = new Map();
  const wanted = template.roles.filter((r) => {
    if (isEveryone(r)) roleId.set(r.id, "everyone");
    return !isEveryone(r) && !r.managed;
  });
  const roles = wanted.map((r, i) => {
    const free = (x) => !stillIds.has(x.id) && !usedRoles.has(x.id);
    const same = current.roles.find((x) => free(x) && x.id === r.id) ?? current.roles.find((x) => free(x) && x.name === r.name);
    const id = same?.id ?? `role-${stamp}-${i}`;
    usedRoles.add(id);
    roleId.set(r.id, id);
    if (!roleId.has(r.name)) roleId.set(r.name, id);
    if (same) roleWishes(same, r);
    return same ?? { ...r, id, position: 0 };
  });
  const all = current.roles.find(isEveryone), allWish = template.roles.find(isEveryone);
  if (all && allWish?.permissions?.length) roleWishes(all, { permissions: allWish.permissions });

  const usedChannels = new Set();
  const channelId = new Map();
  const taken = template.channels.map((c, i) => {
    const free = (x) => !usedChannels.has(x.id) && sameKind(x.type, c.type);
    const same = present.find((x) => free(x) && x.id === c.id) ?? present.find((x) => free(x) && storedName(x.name) === storedName(c.name));
    const id = same?.id ?? `c-${stamp}-${i}`;
    usedChannels.add(id);
    // Categories win: a channel may be named like the category it is in.
    for (const key of [c.id, c.name]) if (c.type === "category" || !channelId.has(key)) channelId.set(key, id);
    return { id, same };
  });
  const isCategory = new Set(template.channels.flatMap((c, i) => (c.type === "category" ? [taken[i].id] : [])));
  const known = new Set([...stillIds, ...usedRoles]);
  let closed = 0;
  const channels = template.channels.map((c, i) => {
    const { id, same } = taken[i];
    // Looked up after every channel has its id: a list in which the category came last lost its children.
    const parent = c.type !== "category" && c.parentId ? channelId.get(c.parentId) : undefined;
    const place = { parentId: parent && isCategory.has(parent) ? parent : undefined, position: i };
    const { rows, closed: shut } = rowsOf(c.permissionOverwrites ?? [], (x) => roleId.get(x) ?? (x === "everyone" || known.has(x) ? x : undefined));
    if (!same) {
      if (shut) closed++;
      return { ...c, id, ...place, permissionOverwrites: rows };
    }
    // Rows for single people mean something only in the channel they were made for.
    const wants = [...rows, ...(same.id === c.id ? (c.permissionOverwrites ?? []).filter((o) => o.type === "member") : [])];
    if (!sameOverwrites(same.permissionOverwrites, wants)) wish({ what: "channel", id, name: same.name, about: "permissions", fields: ["permissionOverwrites"], gains: [], loses: [], patch: { permissionOverwrites: wants } });
    const differ = SETTINGS.filter((f) => c[f] !== undefined && !CHANNEL_FIELDS[f](same[f], c[f]));
    if (differ.length) wish({ what: "channel", id, name: same.name, about: "settings", fields: differ, gains: [], loses: [], patch: Object.fromEntries(differ.map((f) => [f, c[f]])) });
    return { ...same, ...place };
  });

  // Highest first, as in the role window; the fixed ones below, @everyone always last.
  const order = [...roles, ...still.filter((r) => !isEveryone(r)), ...still.filter(isEveryone)];
  const kept = present.filter((c) => usedChannels.has(c.id)).length;
  return {
    channels,
    roles: order.map((r, i) => ({ ...r, position: order.length - 1 - i })),
    kept,
    closed,
    wishes,
    added: channels.length - kept,
    gone: present.length - kept,
    rolesGone: current.roles.length - still.length - roles.filter((r) => current.roles.some((x) => x.id === r.id)).length,
  };
}

/** Does what was turned on, and nothing else of what a template would like. */
export function takeWishes(design, wishes, keys) {
  const on = wishes.filter((w) => keys.has(w.key));
  const patch = (x, what) => on.filter((w) => w.what === what && w.id === x.id).reduce((y, w) => ({ ...y, ...w.patch }), x);
  return on.length ? cleanDesign({ channels: design.channels.map((c) => patch(c, "channel")), roles: design.roles.map((r) => patch(r, "role")) }) : design;
}

/**
 * A template in the place of the design, wherever it comes from: a preset, the hub, the marketplace, one's own, a state
 * of the example server. There is no other way for one into a design. `wishes` are what it was not allowed to do.
 */
export function putTemplate(now, template, areaId, fixed, stamp) {
  const usable = readTemplate(cleanDesign(template)), fit = usable ? fitTemplate(usable, now, stamp, fixed) : { channels: [], roles: template.roles, closed: 0, wishes: [] };
  return { ...replaceDesign(now, { channels: fit.channels, roles: fit.roles }, areaId, fixed), closed: fit.closed, wishes: fit.wishes };
}
