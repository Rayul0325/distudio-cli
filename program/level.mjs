/** How far the connection reaches, so that MCP shows no tools that cannot be used: `server.list` says it of each server. */
import { ASKS, LEVELS } from '../core/access.mjs';
import { FEATURE_NEEDS } from '../core/features/needs.mjs';

/** Under this name the program asks for itself. */
export const CLIENT = 'distudio: 단계 확인';
const rank = (level) => LEVELS.indexOf(level);

/**
 * @typedef {{ level: string, servers: number, alone?: boolean, error?: any }} Reach  the highest on any of its servers. `off`: not even reading, and `error` says why;
 *   `alone`: only by a bot of one's own
 * @param {(feature: string, params?: any) => Promise<import('./way.mjs').Answer>} ask @returns {Promise<Reach>}
 */
export async function learnLevel(ask) {
  const list = await ask('server.list');
  if (!list.ok) return { level: 'off', servers: 0, error: list.error };
  const servers = (Array.isArray(list.result.servers) ? list.result.servers : []).filter((s) => typeof s?.id === 'string');
  // One that says nothing of it, or something nobody knows, can be read: it stands in the list.
  return { level: servers.reduce((best, s) => (rank(s.level) > rank(best) ? s.level : best), 'read'), servers: servers.length };
}

/** Can this feature be used so far? `server.list` always stands there: it says what is missing. @param {import('../core/features/declare.mjs').Feature} f @param {Reach} now */
export function reaches(f, { level, servers, alone }) {
  if (f.name === 'server.list') return true;
  if (alone && !f.alone) return false;
  const { open, each } = FEATURE_NEEDS[f.name] ?? {};
  return Object.hasOwn(ASKS, f.kind) && rank(level) >= rank(ASKS[f.kind]) && (servers > 0 || !!open || !!each);
}
