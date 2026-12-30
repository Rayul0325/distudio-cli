/**
 * Who sees and writes where before and after, role by role and person by person: what a plan says of it. Counted as showDesign
 * in core/design-views.mjs does, but only where something can be different, and quick enough for thousands of people in
 * hundreds of channels: roles are numbers here, and what somebody may do is a few bits.
 */
import { EVERYONE, isEveryone, rolesInOrder } from './editor-model.mjs';

const VIEW = 1, SEND = 2, CONNECT = 4, SPEAK = 8, ANY = 15, NAMES = [['VIEW_CHANNEL', VIEW], ['SEND_MESSAGES', SEND], ['CONNECT', CONNECT], ['SPEAK', SPEAK]];
/** An administrator is in every channel, whatever it says. */
const BOSS = 16;
const bits = (names) => NAMES.reduce((all, [name, bit]) => (names?.includes(name) ? all | bit : all), 0);

/** One side: what each role may do on the whole server, and what each channel that is no category says about roles. */
function sideOf({ channels, roles }, numbers) {
  const general = new Uint8Array(numbers.size);
  for (const r of roles) general[numbers.get(isEveryone(r) ? EVERYONE : r.id)] = bits(r.permissions) | (r.permissions?.includes('ADMINISTRATOR') ? BOSS : 0);
  const rooms = new Map();
  for (const c of channels) {
    if (c.type === 'category') continue;
    const room = { all: [0, 0], allow: new Uint8Array(numbers.size), deny: new Uint8Array(numbers.size), people: new Map(), voice: c.type === 'voice' || c.type === 'stage' };
    for (const o of c.permissionOverwrites ?? []) {
      if (o.id === EVERYONE) room.all = [bits(o.allow), bits(o.deny)];
      else if (o.type === 'member') { const says = [bits(o.allow) & VIEW, bits(o.deny) & VIEW]; if (says[0] || says[1]) room.people.set(o.id, says[0]); } else if (numbers.has(o.id)) { const n = numbers.get(o.id); room.allow[n] = bits(o.allow); room.deny[n] = bits(o.deny); }
    }
    rooms.set(c.id, room);
  }
  return { general, rooms, all: general[numbers.get(EVERYONE)] };
}
/** What somebody who has these roles may do there; without seeing it nothing. */
function may({ general, all }, roles, room) {
  if (!room) return 0;
  let has = all, allow = 0, deny = 0;
  for (let i = 0; i < roles.length; i += 1) { const n = roles[i]; has |= general[n]; allow |= room.allow[n]; deny |= room.deny[n]; }
  if (has & BOSS) return ANY;
  const now = (((has & ~room.all[1]) | room.all[0]) & ~deny) | allow;
  return now & VIEW ? now & ANY : 0;
}
const writes = (now, room) => !!room && (room.voice ? (now & CONNECT) !== 0 && (now & SPEAK) !== 0 : (now & SEND) !== 0);
const sameBytes = (a, b) => { for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false; return true; };
const sameRoom = (a, b) => !!a && !!b && a.voice === b.voice && a.all[0] === b.all[0] && a.all[1] === b.all[1] && sameBytes(a.allow, b.allow) && sameBytes(a.deny, b.deny);

/**
 * @param {{ channels: any[], roles: any[] }} before @param {{ channels: any[], roles: any[] }} after
 * @param {{ known: boolean, groups: { roles: string[], n: number }[] }} people
 * @returns {{ views: any[], newPeople: number | null }} `views`: the roles for which something is different, each as somebody has it who has only
 *   that one; `newPeople`: who sees any channel he did not see, null when nobody can say
 */
export function viewsOf(before, after, people) {
  const numbers = new Map([EVERYONE, ...before.roles.map((r) => r.id), ...after.roles.map((r) => r.id)].map((id) => [id, 0])); [...numbers.keys()].forEach((id, i) => numbers.set(id, i));
  const was = sideOf(before, numbers), is = sideOf(after, numbers), ids = [...new Set([...after.channels, ...before.channels].map((c) => c.id))].filter((id) => was.rooms.has(id) || is.rooms.has(id));
  const altered = ids.filter((id) => !sameRoom(was.rooms.get(id), is.rooms.get(id))), other = (n) => was.general[n] !== is.general[n], allOther = was.all !== is.all;
  const everybody = people.known ? people.groups.reduce((n, g) => n + g.n, 0) : null, views = [], had = new Map(before.roles.map((r) => [r.id, r])), has = new Set(after.roles.map((r) => r.id));
  for (const r of rolesInOrder([...after.roles, ...before.roles.filter((x) => !has.has(x.id))])) {
    const id = isEveryone(r) ? EVERYONE : r.id, n = numbers.get(id), mine = id === EVERYONE ? [] : [n], view = { sees: [], loses: [], writes: [], silent: [] };
    for (const c of allOther || other(n) ? ids : altered) {
      const a = was.rooms.get(c), b = is.rooms.get(c), then = may(was, mine, a), now = may(is, mine, b), wrote = writes(then, a), write = writes(now, b);
      if ((then & VIEW) !== (now & VIEW)) view[now & VIEW ? 'sees' : 'loses'].push(c);
      if (wrote !== write) view[write ? 'writes' : 'silent'].push(c);
    }
    // Nobody has a role yet that is only in the plan.
    if (Object.values(view).some((l) => l.length)) views.push({ role: id, name: r.name, people: id === EVERYONE ? everybody : had.has(id) ? had.get(id).people ?? null : 0, ...view });
  }

  // ── how many people ──
  const opens = (roles, c) => { const b = is.rooms.get(c); return !!b && (may(is, roles, b) & VIEW) !== 0 && (may(was, roles, was.rooms.get(c)) & VIEW) === 0; };
  // A role that is only being made is nobody's yet.
  const anywhere = allOther || before.roles.some((r) => other(numbers.get(isEveryone(r) ? EVERYONE : r.id))), where = anywhere ? [...altered, ...ids.filter((id) => !altered.includes(id))] : altered, asked = new Set(where);
  const groups = people.groups.map((g) => ({ n: g.n, roles: g.roles.filter((id) => numbers.has(id)).map((id) => numbers.get(id)) }));
  // A row for one person: which roles he has besides is not known here, so where it counts nobody can say how many there are.
  for (const c of ids) {
    const a = was.rooms.get(c)?.people ?? new Map(), b = is.rooms.get(c)?.people ?? new Map();
    if (!is.rooms.has(c) || (!a.size && !b.size)) continue;
    if (lets(a, b) || (asked.has(c) && (!people.known || groups.some((g) => opens(g.roles, c))))) return { views, newPeople: null };
  }
  if (!where.length) return { views, newPeople: 0 };
  if (!people.known) return { views, newPeople: null };
  return { views, newPeople: groups.reduce((n, g) => ((allOther || g.roles.some(other) ? where : altered).some((c) => opens(g.roles, c)) ? n + g.n : n), 0) };
}
/** Does a row for one person let him in, or no longer keep him out? */
const lets = (before, after) => [...after].some(([id, allow]) => allow && !before.get(id)) || [...before].some(([id, allow]) => !allow && !after.has(id));
