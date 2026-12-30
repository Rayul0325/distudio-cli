/**
 * What somebody comes to see or to be able to do when a role is given to him or taken from him. Discord counts the
 * roles together, so taking one can open a channel as well: the row that shut it goes with it.
 */
import { RISKY } from './danger.mjs';

const CATEGORY = 4, VOICE = [2, 13];
const own = (table, key) => (table && Object.hasOwn(table, key) ? table[key] : undefined);

// ── counted in bits: a feature may hand out 250 roles in a server of 500 channels ──
const LOOKED_AT = [...new Set(['ADMINISTRATOR', 'VIEW_CHANNEL', 'CONNECT', ...RISKY])], BIT = new Map(LOOKED_AT.map((p, i) => [p, 1 << i])), ALL = (1 << LOOKED_AT.length) - 1;
const [ADMIN, VIEW, CONNECT] = ['ADMINISTRATOR', 'VIEW_CHANNEL', 'CONNECT'].map((p) => BIT.get(p));
const bitsOf = (names) => (names ?? []).reduce((all, p) => all | (BIT.get(p) ?? 0), 0);
const laid = new WeakMap();
/** @param {import('./ports.d.ts').Things['rows']} rows */
function lay(rows) {
  if (!laid.has(rows)) laid.set(rows, Object.entries(rows.channels).filter(([, c]) => c.type !== CATEGORY).map(([id, c]) => ({ id, voice: VOICE.includes(c.type), says: new Map(c.rows.map((r) => [r.id, [bitsOf(r.allow), bitsOf(r.deny)]])) })));
  return laid.get(rows);
}
/** Somebody with these roles: what he may in the whole server, and from that in one channel. Who does not see it can do nothing in it. */
const someone = (ids, roles, server) => ({ ids, server, may: [server, ...ids].reduce((all, id) => all | bitsOf(own(roles, id)?.permissions), 0) });
function within({ ids, server, may }, { says }) {
  if (may & ADMIN) return ALL;
  const [allow, deny] = says.get(server) ?? [0, 0]; let yes = 0, no = 0;
  for (const id of ids) { const r = says.get(id); if (r) { yes |= r[0]; no |= r[1]; } }
  const has = (((may & ~deny) | allow) & ~no) | yes;
  return !(has & VIEW) ? 0 : has & ADMIN ? ALL : has;
}

/**
 * What opens for somebody whose roles change from the first of each pair to the second.
 * @param {[string[], string[]][]} steps  without @everyone @param {string} server @param {{ roles: import('./ports.d.ts').Things['roles'], rows: import('./ports.d.ts').Things['rows'] }} now
 * @returns {{ known: boolean, opens: string[], gains: string[] }}  `known` false: not all of it could be seen. `opens`: channels that were closed, or could not be entered by voice; `gains`: the permissions that can hurt a server
 */
export function openedBy(steps, server, { roles, rows }) {
  const opens = new Set(); let gains = 0;
  for (const [was, is] of steps.map((s) => s.map((ids) => someone(ids, roles, server)))) {
    for (const c of lay(rows)) {
      const more = within(is, c) & ~within(was, c);
      if (more & VIEW || (c.voice && more & CONNECT)) opens.add(c.id);
      gains |= more;
    }
  }
  return { known: rows.unseen === 0, opens: [...opens].sort(), gains: RISKY.filter((p) => gains & BIT.get(p)) };
}

/**
 * @param {{ server: string, role: string, do: 'give' | 'take' }} params
 * @param {{ member: Pick<import('./ports.d.ts').Things['member'], 'roles'> | null, roles: import('./ports.d.ts').Things['roles'] | null, rows?: import('./ports.d.ts').Things['rows'] | null, staff?: string[] | null }} now  `staff`: the roles that look after tickets
 * @returns {ReturnType<typeof openedBy> & { tickets?: true }}  `tickets`: he will read every ticket that is opened from then on
 */
export function reachOf({ server, role, do: what }, { member, roles, rows, staff }) {
  const it = own(roles, role);
  if (!member || !it || !rows) return { known: false, opens: [], gains: [] };
  const has = member.roles.filter((id) => id !== server), without = has.filter((id) => id !== role);
  // Given, it counts for itself too: what he has already by another role may be taken from him, and this one stays.
  const reach = openedBy(what === 'give' ? [[[], [role]], [without, [...without, role]]] : [[[...without, role], without]], server, { roles, rows });
  return { ...reach, gains: RISKY.filter((p) => reach.gains.includes(p) || (what === 'give' && it.permissions.includes(p))), ...(what === 'give' && staff?.includes(role) && { tickets: true }) };
}
/** Only what is surely harmless is not risky. @param {ReturnType<typeof reachOf>} reach */
export const isRisky = (reach) => !reach.known || reach.opens.length > 0 || reach.gains.length > 0 || !!reach.tickets;

/**
 * What each of these roles opens for somebody who has no other, for a yes to a feature that hands them out or takes them.
 * @param {string[]} ids @param {string} server @param {any} now @param {'give' | 'take'} [what] @returns {Record<string, ReturnType<typeof reachOf>>}
 */
export const reachOfEach = (ids, server, { roles, rows, staff }, what = 'give') => Object.fromEntries([...new Set(ids)].sort().map((role) => [role, reachOf({ server, role, do: what }, { member: { roles: what === 'take' ? [role] : [] }, roles, rows, staff })]));

/**
 * The onboarding as it will be, and whether it gives somebody a role that it does not give now: an answer that is new
 * with a role, one more role in an answer, or all of it when it is switched on. @param {any} sent `onboarding` of welcome.set
 * @param {import('./ports.d.ts').Things['onboarding'] | null} now @returns {{ gives: string[], handsOut: boolean }}
 */
export function onboardingAfter(sent, now) {
  if (!sent || !(sent.on ?? now?.on)) return { gives: [], handsOut: false };
  const had = new Map(now?.on ? now.questions.flatMap((q) => q.answers.map((a) => [a.id, a.roles])) : []);
  const answers = (sent.questions ?? now?.questions ?? []).flatMap((q) => q.answers);
  return { gives: [...new Set(answers.flatMap((a) => a.roles))].sort(), handsOut: answers.some((a) => a.roles.some((r) => !had.get(a.id)?.includes(r))) };
}
