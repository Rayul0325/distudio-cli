/**
 * The one way in for the command line, the local API and MCP: the values are read with the declaration by core/call.mjs,
 * in its words, and then the place is asked. A place is where the features run: distudio.xyz (remote.mjs), later one's
 * own bot.
 */
import { call } from '../core/call.mjs';
import { findFeature } from '../core/features/index.mjs';
import { withoutOpeners } from '../core/hide.mjs';

/**
 * @typedef {{ ok: true, result: any } | { ok: false, error: { code: string, message: string, next: string, details?: Record<string, unknown> } }} Answer
 * @typedef {(request: { feature: string, params?: any, meta?: any }, from: { via: 'cli' | 'api' | 'mcp', signal?: AbortSignal }) => Promise<Answer>} Ask
 * @typedef {{ run: (feature: import('../core/features/declare.mjs').Feature, params: any, about: { meta: any, signal?: AbortSignal }) => Promise<any> }} Place
 *   gives the result, or throws a refusal. Who may do what is decided there: this program is in the hands of whoever calls it.
 * @param {Place} place @returns {Ask}
 */
export function wayTo(place) {
  const find = (name) => { const f = findFeature(name); return f && { ...f, ready: undefined, run: (params, { meta, signal }) => place.run(f, params, { meta, signal }) }; };
  return async function ask(request, { via, signal }) {
    const answer = await call(request, { find, via, signal, enter: () => ({}), may: () => true });
    // An error may name what was sent, and somebody may have sent the secret in the wrong place. The server hides the same.
    return answer.ok ? { ok: true, result: withoutOpeners(answer.result) } : { ok: false, error: withoutOpeners(answer.error) };
  };
}
