/**
 * How a feature is written down. The command line, the local API, MCP, the docs and the check of what is sent are all
 * made from this, so it is written once and nowhere else.
 * @typedef {'read' | 'draft' | 'write' | 'risky' | 'person' | 'shut'} Kind
 *   read; draft: touches nobody's server, only the caller's own draft;
 *   write; risky: only after a yes of the server's owner; person: not there for an AI;
 *   shut: opened to no AI at all, also not with a bot of one's own (core/call.mjs refuses it). It is written down so that the docs
 *   name it and the addresses of the web that belong to it.
 * @typedef {object} Feature
 * @property {string} name  group.act
 * @property {string} about  one line for people
 * @property {Kind} kind
 * @property {string} [riskyWhen]  a rule in risky-when.mjs: when it holds, the feature is risky and not `write`
 * @property {boolean} alone  does it work with a bot of one's own, without distudio.xyz?
 * @property {import('../values.mjs').Value} params @property {import('../values.mjs').Value} gives
 * @property {string[]} errors  every code it may answer with
 * @property {string[]} web  the addresses of the web that do the same
 * @property {(params: any, handed: any) => any} [run]  filled in by a later task
 * @property {(params: any, handed: any) => any} [ready]  could it be done at all? Throws a refusal when not, and changes
 *   nothing. The gate asks it before it asks the owner and before it takes a share; `run` looks again.
 */
import { CODES } from '../errors.mjs';
import { mine, obj } from './shapes.mjs';

const ALWAYS = ['E_BAD_PARAMS', 'E_NOT_CONNECTED', 'E_FORBIDDEN', 'E_OFF', 'E_LIMIT', 'E_FAILED'];
/** The yes may be needed, refused, or given for something that has changed since. */
const RISKY = ['E_CONFIRM_REQUIRED', 'E_BLOCKED', 'E_STALE'];
/** Another change of the same server runs, or Discord takes nothing more for a while. */
const BUSY = 'E_BUSY';

/** @param {{ name: string, about: string, kind: Kind, riskyWhen?: string, alone: boolean, params?: Record<string, any>, gives: Record<string, any>, errors?: string[], web?: string[], run?: Feature['run'], ready?: Feature['ready'], example?: Record<string, any> }} d  `example`: what is shown in the docs, without the server @returns {Feature} */
function complete({ params = {}, gives, errors = [], web = [], example, ...d }) {
  if (d.kind === 'shut') return { ...d, params: obj({}), gives: obj({}), errors: ['E_OFF'], web };
  const may = new Set([...ALWAYS, ...(d.kind === 'risky' || d.riskyWhen ? RISKY : []), ...(['write', 'risky'].includes(d.kind) ? [BUSY] : []), ...errors]);
  return { ...d, params: mine(obj(params, undefined, example && { example: { ...(params.server && { server: '123456789012345678' }), ...example } })), gives: obj(gives), errors: [...CODES.filter((c) => may.has(c)), ...errors.filter((c) => !CODES.includes(c))], web };
}

/** What no AI may do. It takes nothing and gives nothing. @param {string} name @param {string} about @param {string[]} web */
export const shut = (name, about, web) => ({ name, about, kind: /** @type {const} */ ('shut'), alone: false, gives: {}, web });
/** @param {string} name @param {string} title @param {Parameters<typeof complete>[0][]} features */
export const group = (name, title, features) => ({ name, title, features: features.map(complete) });
