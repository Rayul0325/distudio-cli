/**
 * How much may be done through an AI: a server's shares are for all connections together, a few are for each person.
 * They are taken before the start, all or none, and what was surely not used is given back (server-utils/ai/tally.mjs keeps
 * them). Every feature that changes a server draws one that does not hang on a count (a test holds them to that).
 *
 * Shares of a server or its people protect them: they come back when surely nothing was done. Those of one person (`per`:
 * user) stand for the work that a call is for this computer: once it has begun they are paid, whatever comes of it.
 */
import { refusal } from './errors.mjs';

const MINUTE = 60_000, TEN = 10 * MINUTE, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

/** @typedef {{ most: number, window: number, per?: 'guild' | 'user' | 'all', what: string, unit?: string }} Limit  `unit`: what is counted, else times
 * @type {Record<string, Limit>} */
export const LIMITS = {
  delete: { most: 10, window: HOUR, what: '지우기' },
  ban: { most: 5, window: HOUR, what: '추방과 차단' },
  role: { most: 50, window: HOUR, what: '역할 주고 빼기' },
  message: { most: 20, window: HOUR, what: '봇 글' },
  invite: { most: 20, window: HOUR, what: '초대' },
  event: { most: 20, window: HOUR, what: '이벤트' },
  change: { most: 60, window: HOUR, what: '바꾸기' }, // for whatever changes a server and has no share of its own
  snapshot: { most: 2, window: DAY, what: '백업 사본' },
  preview: { most: 10, window: MINUTE, per: 'user', what: '미리보기' },
  edit: { most: 30, window: MINUTE, per: 'user', what: '초안 고치기' }, // the largest one there can be holds up the server for a third of a second
  // One is about 50 ms at half a million counted messages (scripts/core/heavy.mjs), during which nobody else has a turn: at most 5 s of a minute for one person.
  read: { most: 100, window: MINUTE, per: 'user', what: '무거운 읽기', unit: '점' },
  // Answers of Discord that said no to a call, whatever became of it, and changes that were begun and came to nothing. Discord shuts out the whole bot, on every server, after 10,000 requests in ten minutes that it had to refuse. One person comes to a fifth of what stops his server, and one server to a fiftieth of what stops all.
  refused: { most: 20, window: TEN, per: 'user', what: '되지 않은 일' }, 'refused.server': { most: 100, window: TEN, what: '되지 않은 일' }, 'refused.bot': { most: 5000, window: TEN, per: 'all', what: '모든 서버에서 되지 않은 일' },
};
/** Drawn for each of them (server-utils/ai/gate.mjs); while one of them is full no change is begun, and nothing more is read from Discord. */
export const REFUSED = { refused: 1, 'refused.server': 1, 'refused.bot': 1 };
/**
 * What one person may have at the same time. In bytes: a design of the largest server Discord allows (500 forums with topics
 * of 4,096 letters of three bytes and 20 tags each, 250 roles, 30 rows of permissions in a channel) has about 11 million, so
 * a draft, which holds the design and the server it was made from, may have twice 12 million; all of one person two such.
 */
export const KEPT = { drafts: 20, connections: 10, design: 12_000_000, designs: 48_000_000 };
/**
 * What is kept so that applies can be undone, in bytes: of one, of a server, of all. An ordinary apply takes one to five thousand,
 * the largest there can be about three million. Beyond it the oldest go first, of all servers those of the one that has the most:
 * nobody can push out what belongs to others. Such an apply cannot be undone any more; its record stays.
 */
export const STATES = { one: 8_000_000, server: 20_000_000, all: 2_000_000_000 };

/** A draft is read whole, with the server it was made from. The largest there can be has 24 million bytes: 200 ms to open, 600 to change (scripts/core/heavy.mjs). An ordinary one costs nothing. */
export const draftPoints = (/** @type {number} */ bytes, weight = 1) => Math.floor((bytes * weight) / 5_000_000);
const byDraft = (p) => (p.draft === undefined ? 0 : true);
const STATS = { activity: 25, rankings: 8, levels: 5, hours: 5, channel: 5, roles: 10 };
/** Which shares a feature draws. A function says it from the values that were sent. `true`: only what is behind the call can tell how many (`counts` of the gate); without that nothing starts. @type {Record<string, Record<string, number | true | ((params: any) => number | true)>>} */
export const DRAWS = {
  'apply.run': { change: 1, delete: true }, 'apply.undo': { change: 1, delete: true },
  'archive.setup': { change: 1 }, 'automod.set': { change: 1 }, 'backup.import': { change: 1 }, 'emoji.add': { change: (p) => p.items.length }, 'hub.visibility': { change: 1 }, 'settings.set': { change: 1 }, 'template.publish': { change: 1 }, 'webhook.create': { change: 1 }, 'welcome.set': { change: 1 },
  'member.nick': { change: 1 }, 'member.timeout': { change: 1 }, 'member.untimeout': { change: 1 }, 'member.unban': { change: 1 },
  'apply.plan': { preview: 1, read: byDraft }, 'design.edit': { edit: 1, read: byDraft }, 'design.template': { edit: 1, read: byDraft }, 'design.save': { edit: 1, read: byDraft },
  'design.open': { read: byDraft }, 'design.show': { read: byDraft }, 'design.view': { read: byDraft }, 'design.check': { read: byDraft }, 'permission.explain': { read: (p) => byDraft(p) || (p.channel === undefined ? 0 : 1) }, // a channel nobody here knows is asked of Discord, which may refuse
  'member.kick': { ban: 1 }, 'member.ban': { ban: 1 }, 'member.role': { role: 1 },
  'bot.off': { delete: true }, 'automod.remove': { delete: 1 }, 'invite.remove': { delete: 1 }, 'webhook.remove': { delete: 1 }, 'event.remove': { delete: 1 }, 'emoji.remove': { delete: 1 },
  'stats.get': { read: (p) => STATS[p.stats.what] ?? 1 }, 'member.list': { read: (p) => (p.sort === 'joined' ? 1 : 8) },
  'bot.set': { change: 1, delete: true }, 'bot.deploy': { message: 1, delete: true }, 'invite.create': { invite: 1 }, 'event.set': { event: 1 }, 'backup.snapshot': { snapshot: 1 },
};
/** @param {string} feature @param {any} [params] @returns {Record<string, number | true>} */
export const drawsOf = (feature, params) => Object.fromEntries(Object.entries(Object.hasOwn(DRAWS, feature) ? DRAWS[feature] : {}).map(([kind, n]) => [kind, typeof n === 'function' ? n(params) : n]));

/**
 * What a call is for this computer before anybody can say whether it may be done, by how many channels and roles the server has: paid at once and not given back,
 * for somebody may ask the same again and again and never be allowed. Before an undo Discord is asked for some things as well. @param {string} feature @param {() => number} size @returns {Record<string, number>}
 */
export const workOf = (feature, size) => (feature === 'apply.run' || feature === 'apply.undo' ? { read: (feature === 'apply.undo' ? 3 : 1) + Math.floor(size() / 75) } : {});

/**
 * The shares to take, as the store wants them. `counted`: how many of those marked `true`.
 * @param {Record<string, number | true>} draws @param {Record<string, number>} [counted] @param {Record<string, Limit>} [limits]
 */
export function sharesOf(draws, counted = {}, limits = LIMITS) {
  return Object.entries(draws).map(([kind, n]) => {
    const count = n === true ? counted?.[kind] : n, { most, window, per = 'guild' } = limits[kind];
    if (!Number.isSafeInteger(count) || count < 0) throw new Error(`core/limits: how many of ${kind} is not known`);
    return { kind, count, most, window, per };
  }).filter((s) => s.count > 0);
}

/**
 * What the store's "too many" says to the caller: who used it, and when there is room again.
 * @param {{ kind: string, used: number, most: number, freeAt: number | null, by: { userId: string | null, count: number }[] }} full
 * @param {number} count how many were asked for @param {Record<string, Limit>} [limits]
 */
export function tooMany({ kind, used, most, freeAt, by }, count, limits = LIMITS) {
  const { what, window, unit = '번' } = limits[kind], span = window === DAY ? '하루' : window === HOUR ? '한 시간' : window === MINUTE ? '1분' : `${Math.round(window / MINUTE)}분`;
  const until = freeAt === null ? null : new Date(freeAt).toISOString();
  return refusal('E_LIMIT', {
    message: `${what} 한도를 넘어서 시작하지 않았습니다. ${span}에 ${most}${unit}까지인데 ${used}${unit}을 썼고 이번에 ${count}${unit}이 더 필요합니다.`,
    next: until ? 'details.freeAt에 적힌 때가 지난 뒤에 다시 하세요.' : '한 번에 할 수 있는 수보다 많습니다. 나누어 하세요.',
    details: { why: 'limit', kind, count, used, most, freeAt: until, by },
  });
}
