/**
 * What an apply would do to people who are there now, and nobody would see in a list of changes: a role they hold gets a
 * permission that can hurt a server, or a channel that was closed to them stands open, with everything written in it.
 * The editor says it before, the server counts for itself (server-utils/routes/guilds-sync.mjs) and does nothing of it
 * without a yes to each.
 */
/** Permissions that can hurt a server. */
export const RISKY = ['ADMINISTRATOR', 'MANAGE_GUILD', 'MANAGE_ROLES', 'MANAGE_CHANNELS', 'MANAGE_WEBHOOKS', 'KICK_MEMBERS', 'BAN_MEMBERS', 'MODERATE_MEMBERS', 'MANAGE_MESSAGES', 'MANAGE_THREADS', 'MENTION_EVERYONE'];
/** What nobody should be able to do in a channel just by being on the server. */
const FOR_FEW = ['MANAGE_ROLES', 'MANAGE_WEBHOOKS', 'MANAGE_MESSAGES'];
const EVERYONE = 'everyone';

/** What somebody with these roles has on the whole server: 2 everything, 1 this permission, 0 not. */
function byRoles(ids, roles, what = 'VIEW_CHANNEL') {
  const own = [EVERYONE, ...ids].map((id) => roles.get(id)?.permissions ?? []);
  return own.some((p) => p.includes('ADMINISTRATOR')) ? 2 : own.some((p) => p.includes(what)) ? 1 : 0;
}
/** Whether somebody with these roles sees a channel with these rows (or may do something else there), as Discord counts. */
function sees(ids, roles, rows, what = 'VIEW_CHANNEL', has = byRoles(ids, roles, what)) {
  if (has === 2) return true;
  let view = has === 1;
  const say = (list) => {
    if (list.some((r) => r.deny?.includes(what))) view = false;
    if (list.some((r) => r.allow?.includes(what))) view = true;
  };
  say(rows.filter((r) => r.id === EVERYONE));
  say(rows.filter((r) => r.id !== EVERYONE && ids.includes(r.id)));
  return view;
}

/** Who holds a role, of everybody given, in their order. */
function holdersIn(people) {
  if (!people.every((p) => Array.isArray(p?.roles))) return (id) => people.filter((p) => id === EVERYONE || p.roles.includes(id));
  const by = new Map();
  people.forEach((p) => p.roles.forEach((id) => { const its = by.get(id); if (!its) by.set(id, [p]); else if (its.at(-1) !== p) its.push(p); }));
  return (id) => (id === EVERYONE ? people : by.get(id) ?? []);
}

const DENIED = 1, ALLOWED = 2, readable = (v) => v == null || Array.isArray(v) || typeof v === 'string';
/**
 * The same for thousands of people in hundreds of channels, without searching: what somebody has by his roles is worked
 * out once, and the rows of a channel are laid out by the number of their role.
 * @param {Map<string, R>} was @param {Map<string, R>} is @param {Set<string>} crowned
 */
function openings(was, is, crowned) {
  const numbers = new Map(), number = (id) => { if (!numbers.has(id)) numbers.set(id, numbers.size); return numbers.get(id); };
  /** Somebody who holds these roles. All of them have to be known before the first channel is laid out. */
  const someone = (ids) => {
    if (ids.some((id) => crowned.has(id))) return null;
    const left = ids.filter((id) => is.has(id));
    return { then: { roles: was, ids, at: ids.map(number), has: undefined }, now: { roles: is, ids: left, at: left.map(number), has: undefined } };
  };
  /** What the rows say about seeing. Rows of a shape nobody expects stay as they are, for `sees`. */
  const lay = (rows) => {
    if (!Array.isArray(rows) || !rows.every((r) => r && readable(r.deny) && readable(r.allow))) return { rows };
    const by = new Uint8Array(numbers.size); let all = 0;
    rows.forEach((r) => {
      const says = (r.deny?.includes('VIEW_CHANNEL') ? DENIED : 0) | (r.allow?.includes('VIEW_CHANNEL') ? ALLOWED : 0);
      if (r.id === EVERYONE) all |= says; else if (says && numbers.has(r.id)) by[numbers.get(r.id)] |= says;
    });
    return { by, all };
  };
  const looks = (who, { rows, by, all }) => {
    who.has ??= byRoles(who.ids, who.roles);
    if (!by) return sees(who.ids, who.roles, rows, 'VIEW_CHANNEL', who.has);
    if (who.has === 2) return true;
    let own = 0;
    for (const n of who.at) own |= by[n];
    // An allow counts more than a deny, and a role more than everybody.
    const says = own || all;
    return says ? (says & ALLOWED) !== 0 : who.has === 1;
  };
  return { someone, lay, opens: (who, before, after) => !!who && looks(who.now, after) && !looks(who.then, before) };
}

/**
 * @typedef {{ id: string, name: string, permissions?: string[] }} R
 * @typedef {{ id: string, name: string, type: string, rows: { id: string, allow?: string[], deny?: string[] }[] }} C
 * @typedef {{ key: string, kind: 'role' | 'channel', id: string, name: string, people: number | null, gains: string[], everyone: boolean, roles: string[], join?: boolean }} Risk
 * A channel stands open (no `gains`), lets everybody do what only few should (`gains`), or lets everybody `join` by voice.
 * `people`: who is there, by the roles they hold together; `n` null when that is not known. The owner and bots are not
 * among them.
 * @param {{ roles: R[], channels: C[] }} before @param {{ roles: R[], channels: C[] }} after
 * @param {{ roles: string[], n: number | null }[]} people
 * @returns {Risk[]}
 */
export function risksOf(before, after, people) {
  const was = new Map(before.roles.map((r) => [r.id, r])), is = new Map(after.roles.map((r) => [r.id, r]));
  const count = (list) => (list.some((p) => p.n === null) ? null : list.reduce((n, p) => n + p.n, 0));
  const holders = holdersIn(people), out = [], crowned = new Set();
  for (const r of before.roles) {
    const next = is.get(r.id)?.permissions, had = r.permissions ?? [];
    if (!next || had.includes('ADMINISTRATOR')) continue;
    const gains = RISKY.filter((p) => next.includes(p) && !had.includes(p)), n = count(holders(r.id));
    if (!gains.length || n === 0) continue;
    if (gains.includes('ADMINISTRATOR')) crowned.add(r.id); // who sees everything from now on need not be said for each channel
    out.push({ key: `role/${r.id}`, kind: 'role', id: r.id, name: r.name, people: n, gains, everyone: r.id === EVERYONE, roles: [] });
  }
  if (crowned.has(EVERYONE)) return out;
  const view = (r) => (r?.permissions ?? []).filter((p) => p === 'VIEW_CHANNEL' || p === 'ADMINISTRATOR').sort().join();
  const rolesMoved = before.roles.some((r) => view(r) !== view(is.get(r.id)));
  const next = new Map(after.channels.map((c) => [c.id, c]));
  /** What a channel's own rows newly give to everybody; what @everyone gets on the whole server is said above. */
  const forAll = (old, c) => {
    const newly = (what) => sees([], was, c.rows, what) && !(old && sees([], was, old.rows, what));
    const about = { kind: 'channel', id: c.id, name: old?.name ?? c.name, people: null, everyone: true, roles: [] };
    // One that is only being made has no id that both sides know.
    const key = `channel/${old ? c.id : `new:${c.name}`}`, gains = FOR_FEW.filter((p) => c.rows.some((r) => r.id === EVERYONE && r.allow?.includes(p)) ? newly(p) : old && newly(p));
    if (gains.length) out.push({ ...about, key, gains });
    if (old && ['voice', 'stage'].includes(c.type) && sees([], was, old.rows) && newly('CONNECT')) out.push({ ...about, key: `${key}/join`, gains: [], join: true });
  };
  const { someone, lay, opens } = openings(was, is, crowned);
  /** Nobody, everybody who is there, and one with each role alone. */
  let nobody, there, single;
  const known = new Set(before.channels.map((c) => c.id));
  for (const c of after.channels) if (!known.has(c.id)) forAll(null, c);
  for (const c of before.channels) {
    const now = next.get(c.id);
    if (now && c.rows !== now.rows) forAll(c, now);
    if (!now || c.type === 'category' || (!rolesMoved && c.rows === now.rows)) continue;
    nobody ??= someone([]);
    there ??= people.filter((p) => p.n !== 0).map((p) => ({ p, who: someone(p.roles) }));
    single ??= before.roles.filter((r) => r.id !== EVERYONE).map((r) => ({ name: r.name, who: someone([r.id]) }));
    const then = lay(c.rows), later = c.rows === now.rows ? then : lay(now.rows);
    const seen = there.filter(({ who }) => opens(who, then, later));
    if (!seen.length) continue;
    out.push({
      key: `channel/${c.id}`, kind: 'channel', id: c.id, name: c.name, people: count(seen.map(({ p }) => p)), gains: [], everyone: opens(nobody, then, later),
      roles: single.filter(({ who }) => opens(who, then, later)).map(({ name }) => name),
    });
  }
  return out;
}
/** What a yes has to name: each permission of each role, and each channel. */
export const yesTo = (risks) => risks.flatMap((r) => (r.gains.length ? r.gains.map((p) => `${r.key}/${p}`) : [r.key]));
