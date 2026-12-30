/**
 * The one way in: the command line, the local API, MCP and distudio.xyz all call a feature here, and get the same answer
 * or the same error. It finds the feature, checks what was sent, asks whoever has to be asked, and runs it.
 *
 * `log` is told at the end, so a read is answered also when it cannot be written down: nothing was changed. Whatever changes
 * something is written down by the gate before it runs, or not done.
 */
import { isRefusal, plainError, refusal } from './errors.mjs';
import { findFeature } from './features/index.mjs';
import { marksIn } from './hide.mjs';
import { readValue } from './values.mjs';

/** What a program on somebody's own computer may call itself. `web`, `remote` and `core` are only ever written by the server (`handed.via`). */
export const VIAS = ['cli', 'api', 'mcp'];
const META = {
  kind: 'object', fields: {
    approval: { kind: 'text', min: 1, max: 80, pattern: '^[A-Za-z0-9_-]+$', about: '서버 주인이 확인해 준 번호', optional: true },
    via: { kind: 'one', of: VIAS, about: '부르는 프로그램의 종류. 참고로만 적는다', optional: true },
    client: { kind: 'text', min: 1, max: 80, about: '부르는 프로그램의 이름. 참고로만 적는다', optional: true },
  },
};
/** These know themselves what to do with the mark of something hidden. */
const OWN_MARKS = ['design.save', 'backup.import'];
const REQUEST = ['feature', 'params', 'meta'];
const NOT_THERE = { message: '그런 기능이 없습니다.', next: '기능 목록에서 이름을 확인하세요.' };
/** For a feature of the kind `shut`, whoever asks and whatever was sent. */
const NOT_OPENED = { message: '이 기능은 AI에게 열지 않습니다.', next: '사람이 DIStudio 웹이나 디스코드에서 직접 보고 다룹니다.', details: { why: 'not_opened' } };
const SERVER_ID = { kind: 'id' };
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const badParams = (problems) => refusal('E_BAD_PARAMS', { details: { problems } });
const fault = (message) => new Error(`core/call: ${message}`);

/**
 * @typedef {{ feature: string, params?: any, meta?: any }} Request  as it came from outside
 * @typedef {{ approval?: string, via: string, client?: string }} Meta
 *
 * What is handed in. Hooks say no by throwing a refusal (core/errors.mjs); an answer they are not known to give counts
 * as a fault, never as a yes, and so does a hook that is missing.
 * @typedef {object} Handed
 * @property {(at: { server?: string, meta: Meta }) => any} enter  the door, the connection, and whether this server is in
 *   it. Asked before a word is said about the feature, the values or the server. Answers who is calling (an object).
 * @property {(at: { feature: import('./features/index.mjs').Feature, params: any, meta: Meta, who: any }) => any} may  level,
 *   rights, limits, and the yes to something risky. Answers `true`, or an object that the feature is handed as `grant`.
 *   A feature with `riskyWhen` is risky as long as that rule has not said otherwise.
 * @property {(line: { feature: string | null, server?: string, via: string, client?: string, approval?: string, code: string, who?: any }) => any} [log]
 *   every call, also a refused one; never what was sent or read. `code` is OK or that of the error.
 * @property {(error: unknown, about: { feature: string | null }) => void} [report]  what went wrong inside, for ourselves
 * @property {string} [via]  written by the server itself; counts before what the caller says
 * @property {boolean} [person]  a person in the web is calling: features for persons only are there
 * @property {boolean} [alone]  without distudio.xyz, with a bot of one's own
 * @property {boolean} [strict]  an answer that is not as described is an error (tests)
 * @property {(name: string) => import('./features/index.mjs').Feature | undefined} [find]
 *
 * @param {Request} request @param {Handed & Record<string, any>} handed  everything in it reaches `run` as well
 * @returns {Promise<{ ok: true, result: any } | { ok: false, error: ReturnType<typeof plainError> }>}
 */
export async function call(request, handed) {
  const report = (error) => { try { handed.report?.(error, { feature: line.feature }); } catch { /* nobody is left to tell */ } };
  const line = { feature: null, via: handed.via ?? 'api', code: 'OK' };
  let answer;
  try {
    answer = { ok: true, result: await enterAndRun(request, handed, line, report) };
  } catch (error) {
    if (!isRefusal(error)) report(error);
    answer = { ok: false, error: outward(error, report) };
    line.code = answer.error.code;
  }
  try { await handed.log?.(line); } catch (error) { report(error); }
  return answer;
}
function outward(error, report) {
  try { return plainError(error); } catch (e) { report(e); return plainError(null); }
}

async function enterAndRun(request, handed, line, report) {
  const sent = isObject(request) ? request : {}, given = readValue(META, sent.meta === undefined ? {} : sent.meta);
  // The door is told only what can be read; what cannot is spoken of after it has let somebody in.
  const { via, ...rest } = given.value ?? {}, meta = { ...rest, via: handed.via ?? via ?? 'api' };
  const feature = typeof sent.feature === 'string' ? (handed.find ?? findFeature)(sent.feature) : undefined, there = feature && (feature.kind !== 'person' || handed.person === true) ? feature : undefined;
  const server = isObject(sent.params) && Object.hasOwn(sent.params, 'server') ? readValue(SERVER_ID, sent.params.server).value : undefined;
  Object.assign(line, meta, { feature: there?.name ?? null }, server && { server });

  if (typeof handed.enter !== 'function' || typeof handed.may !== 'function') throw fault('a hook is missing');
  const who = await handed.enter({ ...(server && { server }), meta });
  if (!isObject(who)) throw fault('enter did not say who is calling');
  line.who = who;
  // Here and not in the gate, so that it holds wherever a feature is called. The values are not even read.
  if (there?.kind === 'shut') throw refusal('E_OFF', NOT_OPENED);

  const strange = Object.keys(sent).filter((k) => !REQUEST.includes(k));
  if (sent !== request || strange.length) throw badParams([{ path: strange[0]?.slice(0, 60) ?? '(전체)', message: `부름에는 ${REQUEST.join(', ')}만 넣습니다.` }]);
  if (given.problems.length) throw badParams(given.problems.map((p) => ({ ...p, path: p.path === '(전체)' ? 'meta' : `meta.${p.path}` })));
  if (!there) throw refusal('E_NOT_FOUND', NOT_THERE);
  if (handed.alone && !there.alone) throw refusal('E_NOT_CONNECTED', { message: '이 기능은 distudio.xyz에 연결해야 쓸 수 있습니다.', next: 'distudio.xyz에서 만든 연결 키로 연결하세요.' });
  const { value: params, problems } = readValue(there.params, sent.params === undefined ? {} : sent.params);
  if (problems.length) throw badParams(problems);
  // What was hidden in an answer must not be written over what is there. A reason may quote it; a design finds its own again (design.save); a backup is put back as it was given.
  if (!['read', 'person'].includes(there.kind) && !OWN_MARKS.includes(there.name)) {
    const { reason: _, ...values } = params, marks = marksIn(values);
    if (marks.length) throw badParams(marks);
  }
  // Before anybody is asked for a yes, or a part of a limit is taken.
  if (typeof there.run !== 'function') throw refusal('E_FAILED', { message: '이 기능은 아직 준비되지 않았습니다.', next: '다른 기능을 쓰거나 distudio.xyz에서 직접 하세요.' });

  const grant = await handed.may({ feature: there, params, meta, who });
  if (grant !== true && !isObject(grant)) throw fault('may did not say yes');
  const result = await there.run(params, { ...handed, meta, who, grant });

  // The thing is done by now, so a crooked answer is told to us and still given.
  const crooked = readValue(there.gives, result).problems;
  if (crooked.length) {
    const error = fault(`${there.name} answered otherwise than described: ${crooked.map((p) => `${p.path}: ${p.message}`).join(' | ')}`);
    if (handed.strict) throw error;
    report(error);
  }
  return result;
}
