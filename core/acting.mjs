/**
 * How a feature runs that is one act of core/manage.mjs, or one that DIStudio does for itself: `ready` looks whether it
 * could be done at all, before the owner is asked and a share is taken; `run` looks again and does it. Whatever goes
 * wrong becomes a refusal that says whether something was done.
 */
import { CONFIRMS, touchesText } from './confirm.mjs';
import { isRefusal, refusal } from './errors.mjs';
import { No, NotRead } from './manage.mjs';
import { botCannot } from './manage-words.mjs';
import { quoted } from './quote.mjs';

const say = (code, why, message, next, more) => refusal(code, { message, next, details: { why, ...more } });
/** What Discord answered with; undefined when it did not answer. */
const statusOf = (e) => e?.response?.status ?? (typeof e?.status === 'number' ? e.status : e?.cause ? statusOf(e.cause) : undefined);
/** Did Discord say that there is no such thing? */
export const notThere = (e) => statusOf(e) === 404;
const saidOf = (e) => { const said = e?.response?.data?.message ?? e?.rawError?.message; return typeof said === 'string' ? { said: quoted(said, 200) } : {}; };

/** The no of an act in the words for an AI. @param {No} e */
function noOf({ status, body: { error, code } }) {
  if (status === 403) return say('E_FORBIDDEN', 'person_may_not', `연결을 만든 사람은 할 수 없는 일입니다. ${error}`, '디스코드에서 그 사람의 권한과 역할의 높이를 확인하세요.', { who: 'person', ...(code && { rule: code }) });
  if (status === 404) return refusal('E_NOT_FOUND', { ...(code && { message: error }), next: '목록을 다시 읽고 번호를 확인하세요.' });
  if (status === 409) return refusal('E_CONFLICT', { message: error });
  if (status >= 500) return say('E_NOT_CONNECTED', 'discord_unknown', error, '잠시 뒤에 다시 하세요.');
  return refusal('E_BAD_PARAMS', { details: { problems: [{ path: '(전체)', message: error }] } });
}
/** Discord takes nothing more for a while, and longer than somebody can wait for: surely not done. */
export const later = (e) => refusal('E_BUSY', { message: '디스코드가 지금은 이 일을 더 받지 않아서 하지 않았습니다. 아무것도 바뀌지 않았습니다.', next: '조금 뒤에 같은 값으로 다시 부르세요.', details: { why: 'discord_busy', ...(Number.isFinite(e?.retryAfter) && { seconds: Math.ceil(e.retryAfter) }) } });
/** Trouble before anything was changed. */
export function before(e, handed) {
  if (isRefusal(e)) return e;
  if (e instanceof No) return noOf(e);
  const cause = e instanceof NotRead ? e.cause : e;
  if (cause?.isRateLimit) return later(cause);
  if (statusOf(cause) === 403) return botCannot('cannotSee');
  if (statusOf(cause) === 404) return refusal('E_NOT_FOUND', { message: '이 일이 다루는 것이 디스코드에 없습니다.', next: '목록을 다시 읽고 번호를 확인하세요.' });
  handed.report?.(cause, { feature: null });
  return say('E_NOT_CONNECTED', 'discord_unknown', '디스코드에서 확인하지 못해서 하지 않았습니다. 아무것도 바뀌지 않았습니다.', '잠시 뒤에 다시 하세요.');
}
/** Did Discord say no to a request? Then that request changed nothing. */
const refused = (e) => { const status = statusOf(e); return !!e?.isRateLimit || (status >= 400 && status < 500); };
/**
 * Trouble while it was being done. No answer at all is neither "done" nor "not done", and that is said.
 * @param {any} e @param {any} handed @param {boolean} [several]  more than one request: those before may have done something
 */
export function during(e, handed, several = false) {
  if (isRefusal(e)) return e;
  if (e instanceof No) return noOf(e);
  const status = statusOf(e);
  if (refused(e) && several) return say('E_FAILED', 'partly', '디스코드가 받지 않아서 끝까지 하지 못했습니다. 앞의 일부는 됐을 수 있습니다.', '다시 하기 전에 목록을 읽어 무엇이 됐는지 먼저 확인하세요.', { status: status ?? 429, ...saidOf(e) });
  if (e?.isRateLimit) return later(e);
  if (refused(e)) return say('E_FAILED', 'discord_refused', '디스코드가 받지 않아서 하지 못했습니다.', '디스코드가 말한 까닭(details.said)을 보고 값이나 봇의 권한을 고치세요.', { status: status ?? 429, ...saidOf(e) });
  handed.report?.(e, { feature: null });
  return say('E_FAILED', 'unknown', '디스코드가 답하지 않아서 됐는지 알 수 없습니다.', '다시 하기 전에 목록을 읽어 이미 됐는지 먼저 확인하세요.');
}

/**
 * What Discord says it has made, once it says so: an answer without a number tells neither that it was done nor that it was not.
 * @template T @param {T} made @param {string} [key] @returns {T}
 */
export function sureOf(made, key = 'id') {
  if (typeof made?.[key] !== 'string' || !made[key]) throw new Error(`Discord did not say what it has made (${key})`);
  return made;
}

/** Is it sure that nothing was done? Only then does the share come back. What a run throws on its way counts as done, but for these. */
const undone = (e, several) => (isRefusal(e) ? ['E_BUSY', 'E_STALE'].includes(e.code) || ['not_kept', 'not_restored', 'not_begun'].includes(e.details?.why) : !several && (e instanceof No || refused(e)));

/**
 * @template P @param {(params: any, handed: any, how: { running: boolean }) => Promise<() => any>} look  says no by throwing, else gives what does it
 * @param {(made: any, params: any) => any} [answer]
 * @param {{ several?: boolean | ((params: any) => boolean) }} [how]  `several`: it is more than one request
 * @returns {{ ready: (params: any, handed: any) => Promise<void>, run: (params: any, handed: any) => Promise<any> }}
 */
export function doing(look, answer = () => ({ done: true }), { several = false } = {}) {
  const start = async (params, handed, how) => { try { return await look(params, handed, how); } catch (e) { throw before(e, handed); } };
  return {
    async ready(params, handed) { await start(params, handed, { running: false }); },
    async run(params, handed) {
      const more = typeof several === 'function' ? several(params) : several;
      let go; try { go = await start(params, handed, { running: true }); } catch (e) { handed.grant?.unused?.(); throw e; }
      try { return answer(await go(), params); } catch (e) {
        if (undone(e, more)) handed.grant?.unused?.(); else handed.grant?.settle?.({}); // what the run has given back itself stays given back
        throw during(e, handed, more);
      }
    },
  };
}
/** The server in hand for the person who asks. */
export const handsFor = (params, { ports, who }) => ports.hands(params.server, { userId: who.userId }, params.reason);
/** A feature that is one act. @param {(hands: any, values: any) => Promise<() => any>} act @param {(params: any) => any} [values] @param {(made: any, params: any) => any} [answer] */
export const acting = (act, values = (p) => p, answer) => doing(async (p, handed) => act(await handsFor(p, handed), values(p)), answer);

/** What of the server a call is about, by the names of `reads` in core/confirm.mjs. */
export async function nowFor(name, params, { ports }) {
  return Object.fromEntries(await Promise.all(Object.entries(CONFIRMS[name].reads(params)).map(async ([k, what]) => [k, await ports.things.read(params.server, ...what)])));
}
/**
 * Between the rule, the yes and the run what is there may change. What runs has to be what the owner saw, or, when he was
 * not asked, still harmless. @param {string} name @param {any} params @param {any} handed @param {any} now @param {boolean} risky
 */
export async function mustBeJudged(name, params, { ports, grant }, now, risky) {
  if (grant.approval ? grant.touches === await ports.fingerprint(touchesText(name, params, now)) : !risky) return;
  throw say('E_STALE', 'changed', '그 사이에 이 일이 다루는 것이 바뀌었습니다. 아무것도 바꾸지 않았습니다.', '지금 상태를 다시 읽고, 그래도 해야 하면 다시 부르세요.');
}
