import { diffDesign, EVERYONE, risksOfApply, roleOrder } from "./editor-model.mjs";
import { holds, judgeChannel, judgeRole, refuseRole, reorder } from "./standing.mjs";

export const NOTHING_REFUSED = { channels: new Map(), roles: new Map(), channelOrder: null, roleOrder: null };

const BOT_LACKS = { code: "50013", whole: true };
const rows = (c) => (c ? c.permissionOverwrites ?? [] : null);
const others = (d) => d.fields.filter((f) => f !== "order" && f !== "botFeatures");

export function refusedChanges(diff, base, now, may) {
  if (!may) return NOTHING_REFUSED;
  const { me, bot } = may;
  const out = { channels: new Map(), roles: new Map(), channelOrder: null, roleOrder: null };

  const role = (d) => {
    if (d.kind === "changed" && !others(d).length) return null;
    const wanted = d.kind === "removed" ? undefined : d.after.permissions;
    const mine = judgeRole(me, d.before ?? null, wanted);
    if (mine.no) return { code: mine.no, whole: true };
    const given = wanted?.filter((p) => !mine.without.includes(p));
    const its = judgeRole(bot, d.before ?? null, given);
    if (its.no) return its.no === "roleNotBelow" ? { code: "aboveBot", whole: true } : BOT_LACKS;
    if (its.without.length) return BOT_LACKS;
    if (!mine.without.length) return null;
    // Were those permissions all that is new in it?
    const nothingLeft = d.kind === "changed" && others(d).join() === "permissions" && given.length === d.before.permissions.length && given.every((p) => d.before.permissions.includes(p));
    return { code: "roleBeyondYou", whole: nothingLeft, lacks: mine.without };
  };
  for (const d of diff.roles) { const r = role(d); if (r) out.roles.set((d.after ?? d.before).id, r); }

  const was = new Map(base.channels.map((c) => [c.id, c]));
  const channel = (d) => {
    if (d.kind === "changed" && !others(d).length) return null;
    const parentId = d.after?.parentId;
    if (parentId && out.channels.get(parentId)?.whole && !was.has(parentId)) return { code: "noParent", whole: true };
    const about = {
      live: rows(d.before), parent: d.kind !== "removed" && parentId && parentId !== d.before?.parentId ? rows(was.get(parentId) ?? now.channels.find((c) => c.id === parentId)) : null, // also one that is only being made
      rows: d.kind === "added" ? rows(d.after) : d.fields.includes("permissionOverwrites") ? rows(d.after) : undefined, everyone: EVERYONE,
    };
    const mine = judgeChannel(me, about);
    if (mine.no) return { code: mine.no, whole: true };
    const its = judgeChannel(bot, mine.rows ? { ...about, rows: undefined } : about);
    if (its.no || its.rows) return BOT_LACKS;
    return mine.rows ? { code: mine.rows, whole: others(d).join() === "permissionOverwrites" } : null;
  };
  // Categories first: a channel cannot be made in one that is not.
  for (const d of [...diff.channels].sort((a, b) => Number((b.after ?? b.before).type === "category") - Number((a.after ?? a.before).type === "category"))) {
    const r = channel(d);
    if (r) out.channels.set((d.after ?? d.before).id, r);
  }

  if (diff.channels.some((d) => d.fields.includes("order"))) {
    out.channelOrder = !holds(me, "MANAGE_CHANNELS") ? { code: "needChannels", whole: true } : !holds(bot, "MANAGE_CHANNELS") ? BOT_LACKS : null;
  }

  // The order Discord has now, with the new roles where it puts them: at the bottom.
  const free = (r) => !r.managed && !(out.roles.get(r.id)?.whole && !base.roles.some((b) => b.id === r.id));
  const mineById = new Map(now.roles.filter(free).map((r) => [r.id, r]));
  const wanted = roleOrder([...mineById.values()]);
  const live = roleOrder(base.roles.filter((r) => mineById.has(r.id)));
  const start = [...live, ...wanted.filter((id) => !live.includes(id))];
  const place = new Map(base.roles.map((r) => [r.id, r]));
  const below = (who) => (id) => { const r = place.get(id); return r ? !refuseRole(who, r) : holds(who, "MANAGE_ROLES"); };
  const differs = (order) => order.some((id, i) => id !== wanted[i]);
  if (differs(reorder(start, wanted, below(me)))) out.roleOrder = holds(me, "MANAGE_ROLES") ? { code: "roleNotBelow", whole: false } : { code: "lacksPermission", whole: true };
  else if (differs(reorder(start, wanted, (id) => below(me)(id) && below(bot)(id)))) out.roleOrder = holds(bot, "MANAGE_ROLES") ? { code: "aboveBot", whole: false } : BOT_LACKS;
  return out;
}

/** Is nothing of this item applied? A channel whose bot is new or changed still gets that. */
export function isLeftOut(d, own, order) {
  if (d.fields.includes("botFeatures")) return false;
  if (d.kind !== "changed") return !!own?.whole;
  const partOther = others(d).length > 0, partOrder = d.fields.includes("order");
  return (!partOther || !!own?.whole) && (!partOrder || !!order?.whole);
}

/** What an apply does to people who are there now, without what will be refused anyway. */
export function risksAhead(base, now, deleteToo, may) {
  const all = risksOfApply(base, now, deleteToo);
  if (!all.length || !may) return all;
  const { channels, roles } = refusedChanges(diffDesign(base, now), base, now, may);
  const doing = {
    roles: [
      ...now.roles.map((r) => { const no = roles.get(r.id), was = base.roles.find((b) => b.id === r.id); return no && was ? { ...r, permissions: no.whole ? was.permissions : r.permissions.filter((p) => !no.lacks?.includes(p)) } : r; }),
      ...base.roles.filter((b) => roles.has(b.id) && !now.roles.some((r) => r.id === b.id)), // may not be deleted
    ],
    channels: now.channels.map((c) => { const no = channels.get(c.id), was = base.channels.find((b) => b.id === c.id); return no && was ? { ...c, permissionOverwrites: was.permissionOverwrites } : c; }),
  };
  return risksOfApply(base, doing, deleteToo);
}
