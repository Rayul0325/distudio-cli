// Who may do what to whom in a server: Discord's own rule, in one place. The server refuses by it and the
// screens disable by it, so the two can never disagree.
//
// Plain .mjs on purpose, as utils/app-routes.mjs: Node imports it directly, Vite and tsc take it through `allowJs`.

/**
 * @typedef {{ id: string, position: number }} Place  a role's place in the list
 * @typedef {object} Standing  somebody in a server, as far as this rule needs to know
 * @property {string} id
 * @property {boolean} isOwner
 * @property {readonly string[]} permissions  names, from all roles together; ADMINISTRATOR is not spelled out
 * @property {Place | null} top  the highest role; null with @everyone only
 * @typedef {"kick"|"ban"|"unban"|"timeout"|"nick"|"roles"} Act
 */

/** The one permission each act needs. "Manage Server" is none of them. @type {Record<Act, string>} */
export const NEEDS = { kick: 'KICK_MEMBERS', ban: 'BAN_MEMBERS', unban: 'BAN_MEMBERS', timeout: 'MODERATE_MEMBERS', nick: 'MANAGE_NICKNAMES', roles: 'MANAGE_ROLES' };

/** Two roles can have the same number; then the older one (the smaller id) is the higher. @param {Place} a @param {Place} b */
export const isHigher = (a, b) => (a.position !== b.position ? a.position > b.position : a.id.length !== b.id.length ? a.id.length < b.id.length : a.id < b.id);

/** @param {Pick<Standing, "isOwner"|"permissions">} who @param {string} permission */
export const holds = (who, permission) => who.isOwner || who.permissions.includes('ADMINISTRATOR') || who.permissions.includes(permission);

/** An administrator does everything his permission allows, but only to those below him. @param {Standing} a @param {Pick<Standing, "isOwner"|"top">} b */
export const standsAbove = (a, b) => (b.isOwner ? false : a.isOwner || (!!a.top && (!b.top || isHigher(a.top, b.top))));

/**
 * Why `who` may not do this to `target`, or null when he may. `target` is null for somebody who is not in the server
 * (unbanning, or banning an id): then only the permission counts.
 * @param {Act} act @param {Standing} who @param {Pick<Standing, "id"|"isOwner"|"top"> | null} target
 * @returns {null|"lacksPermission"|"targetIsOwner"|"targetIsYou"|"targetNotBelow"}
 */
export function refuseAct(act, who, target) {
  const self = !!target && target.id === who.id;
  if (act === 'nick' && self) return holds(who, 'CHANGE_NICKNAME') || holds(who, NEEDS.nick) ? null : 'lacksPermission';
  if (!holds(who, NEEDS[act])) return 'lacksPermission';
  // Giving and taking roles asks nothing about the member, as in Discord: refuseRole asks about the role.
  if (!target || act === 'roles') return null;
  if (self) return 'targetIsYou';
  if (target.isOwner) return 'targetIsOwner';
  return standsAbove(who, target) ? null : 'targetNotBelow';
}

/** The permissions in `wanted` that `who` does not have himself. @param {Standing} who @param {readonly string[]} wanted */
export const beyond = (who, wanted) => wanted.filter((p) => !holds(who, p));

/**
 * Why `who` may not touch this role, or null when he may: give it to somebody, take it away, change it, delete it.
 * `grants` are the permissions somebody would gain by it. `role` is null for one that does not exist yet.
 * @param {Standing} who
 * @param {(Place & { managed?: boolean }) | null} role
 * @param {readonly string[]} [grants]
 * @returns {null|"lacksPermission"|"roleManaged"|"roleNotBelow"|"roleBeyondYou"}
 */
export function refuseRole(who, role, grants = []) {
  if (!holds(who, NEEDS.roles)) return 'lacksPermission';
  if (role?.managed) return 'roleManaged';
  if (role && !who.isOwner && !(who.top && isHigher(who.top, role))) return 'roleNotBelow';
  return beyond(who, grants).length ? 'roleBeyondYou' : null;
}

// --- A whole design at once: the sync refuses by these, and the comparison before applying says so by these --------

/** @typedef {{ id: string, allow?: readonly string[], deny?: readonly string[] }} Row  what a channel says about one role or member */

/**
 * The same person inside one channel: its rows add and take away. Who cannot see it can do nothing in it.
 * @param {Standing & { roles?: readonly string[] }} who @param {readonly Row[]} rows @param {string} everyone  the id of @everyone in these rows
 * @returns {Standing}
 */
export function inChannel(who, rows, everyone) {
  if (holds(who, 'ADMINISTRATOR') || !who.permissions.length) return who;
  const have = new Set(who.permissions);
  const put = (/** @type {readonly Row[]} */ list) => {
    for (const r of list) for (const p of r.deny ?? []) have.delete(p);
    for (const r of list) for (const p of r.allow ?? []) have.add(p);
  };
  put(rows.filter((r) => r.id === everyone));
  put(rows.filter((r) => r.id !== everyone && who.roles?.includes(r.id)));
  put(rows.filter((r) => r.id === who.id));
  return { ...who, permissions: have.has('VIEW_CHANNEL') ? [...have] : [] };
}

/** The permissions that say something else in the one list of rows than in the other. @param {readonly Row[]} before @param {readonly Row[]} after */
export function touched(before, after) {
  const table = (/** @type {readonly Row[]} */ rows) => new Map(rows.map((r) => [r.id, new Set([...(r.allow ?? []).map((p) => `+${p}`), ...(r.deny ?? []).map((p) => `-${p}`)])]));
  const a = table(before), b = table(after), names = new Set();
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(id) ?? new Set(), y = b.get(id) ?? new Set();
    for (const s of x) if (!y.has(s)) names.add(s.slice(1));
    for (const s of y) if (!x.has(s)) names.add(s.slice(1));
  }
  return [...names];
}

/**
 * Making (`live` null), changing or deleting a role. `no`: nothing of it is done. `without`: done, but these
 * permissions are left out, because they would be new to the role and `who` does not have them.
 * @param {Standing} who @param {(Place & { managed?: boolean, permissions?: readonly string[] }) | null} live @param {readonly string[]} [wanted]
 * @returns {{ no: ReturnType<typeof refuseRole>, without: string[] }}
 */
export function judgeRole(who, live, wanted) {
  const no = refuseRole(who, live);
  return { no, without: no || !wanted ? [] : beyond(who, wanted.filter((p) => !live?.permissions?.includes(p))) };
}

/**
 * Making (`live` null), changing or deleting a channel. `no`: nothing of it is done. `rows`: done, but its permissions
 * stay as they are. A new channel is never made without its permissions: it could be open to everybody. Taking over
 * the rows of the category it stands in or goes to is no act of its own.
 * @param {Standing & { roles?: readonly string[] }} who
 * @param {{ live: readonly Row[] | null, parent?: readonly Row[] | null, rows?: readonly Row[], everyone: string }} channel
 * @returns {{ no: null|"needChannels"|"newNeedsRoles"|"newBeyondYou", rows: null|"rowsNeedRoles"|"rowsBeyondYou" }}
 */
export function judgeChannel(who, { live, parent, rows, everyone }) {
  const from = live ?? parent ?? [];
  const here = inChannel(who, from, everyone);
  if (!holds(here, 'MANAGE_CHANNELS')) return { no: 'needChannels', rows: null };
  const other = rows ? touched(from, rows) : [];
  if (!rows || !other.length || (live && parent && !touched(parent, rows).length)) return { no: null, rows: null };
  const lacks = !holds(here, NEEDS.roles) ? 'Roles' : beyond(here, other).length ? 'Beyond' : null;
  if (!lacks) return { no: null, rows: null };
  if (live) return { no: null, rows: lacks === 'Roles' ? 'rowsNeedRoles' : 'rowsBeyondYou' };
  return { no: lacks === 'Roles' ? 'newNeedsRoles' : 'newBeyondYou', rows: null };
}

/**
 * The order that comes out when only some may be moved: the others keep their places, and those share the rest.
 * Both lists hold the same ids, both from the same end. @param {readonly string[]} live @param {readonly string[]} wanted @param {(id: string) => boolean} mayMove
 */
export function reorder(live, wanted, mayMove) {
  const moving = wanted.filter(mayMove);
  let i = 0;
  return live.map((id) => (mayMove(id) ? moving[i++] : id));
}
