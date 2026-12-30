/**
 * Members in the order somebody asked for, as the member list of the web has them: looked through and sorted as a whole
 * before a page is cut out, for a page sorted by itself is no ranking.
 * @typedef {{ userId: string, username: string, displayName: string, joinedAt: string | null, messages?: number, voiceMinutes?: number, level?: number, xp?: number, coins?: number }} Listed
 *   `joinedAt`: the Korean day (joinDay)
 */

/** The Korean day of a moment, like 2026-12-25. @param {number} ms */
export const joinDay = (ms) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);

/** @param {{ userId: string, nickname?: string | null, globalName?: string | null, username?: string | null }} m */
export const shownName = ({ userId, nickname, globalName, username }) => nickname || globalName || username || `User ${userId.slice(-4)}`;

/**
 * @template {Listed} T @param {T[]} members @param {{ q?: string, sort?: string, dir?: string, language?: string }} asked  `q` in small letters. An unknown `sort` is by messages
 * @returns {T[]}
 */
export function membersInOrder(members, { q = '', sort = 'messages', dir = 'desc', language }) {
  const sorters = {
    messages: (a, b) => b.messages - a.messages,
    level: (a, b) => (b.level !== a.level ? b.level - a.level : b.xp - a.xp),
    coins: (a, b) => b.coins - a.coins,
    voice: (a, b) => b.voiceMinutes - a.voiceMinutes,
    joinedAt: (a, b) => (b.joinedAt || '').localeCompare(a.joinedAt || '', language),
  };
  const found = q ? members.filter((m) => [m.displayName, m.username, m.userId].some((v) => v.toLowerCase().includes(q))) : [...members];
  const by = Object.hasOwn(sorters, sort) ? sorters[sort] : sorters.messages;
  return found.sort((a, b) => (dir === 'asc' ? -by(a, b) : by(a, b)) || a.displayName.localeCompare(b.displayName, language));
}
