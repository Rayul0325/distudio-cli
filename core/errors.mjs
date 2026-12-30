/**
 * What the features of DIStudio say no with. Whoever calls, by whatever way, gets one of these twelve codes, a sentence
 * for a person and what to do next. What crosses a border is plain data: { code, message, next, details? }.
 */

/** `exit`: how the command line ends: 1 failed, 2 called wrongly, 3 needs a yes, 4 not connected, 5 blocked (0: done). */
export const ERRORS = {
  E_BAD_PARAMS: { exit: 2, message: '보낸 값이 맞지 않습니다.', next: 'details.problems가 짚은 값을 고쳐서 다시 부르세요.' },
  E_NOT_FOUND: { exit: 2, message: '찾는 것이 없습니다.', next: '번호와 이름을 목록에서 다시 확인하세요.' },
  E_CONFLICT: { exit: 1, message: '그 사이에 다른 곳에서 먼저 고쳤습니다.', next: '지금 것을 다시 읽고 그 위에서 고치세요.' },
  E_STALE: { exit: 1, message: '그 사이에 서버가 바뀌었습니다.', next: '계획을 새로 만든 뒤 다시 하세요.' },
  E_BUSY: { exit: 1, message: '이 서버에서 다른 일이 진행 중입니다.', next: '끝난 뒤에 다시 하세요.' },
  E_NOT_CONNECTED: { exit: 4, message: '연결되어 있지 않습니다.', next: '연결이 살아 있는지, 봇이 서버에 들어 있는지 확인하세요.' },
  E_CONFIRM_REQUIRED: { exit: 3, message: '서버 주인의 확인이 필요합니다. 아직 아무것도 바뀌지 않았습니다.', next: '서버 주인이 확인한 뒤 같은 값으로 다시 부르세요.' },
  E_FORBIDDEN: { exit: 5, message: '이 일을 할 권한이 없습니다.', next: '연결의 단계와 디스코드 권한을 확인하세요.' },
  E_OFF: { exit: 5, message: 'AI 연결이 꺼져 있습니다.', next: '서버 주인이 DIStudio에서 켜야 합니다.' },
  E_BLOCKED: { exit: 5, message: '서버 주인이 거절했습니다.', next: '다시 조르지 말고 서버 주인과 먼저 이야기하세요.' },
  E_LIMIT: { exit: 5, message: '정해진 한도를 넘어서 시작하지 않았습니다.', next: '한도가 풀린 뒤에 다시 하거나 나누어 하세요.' },
  E_FAILED: { exit: 1, message: '하지 못했습니다.', next: '잠시 뒤에 다시 해 보세요. 바꾸는 일이었다면 어디까지 됐는지 먼저 확인하세요.' },
};
export const CODES = Object.keys(ERRORS);

/** How the command line ends for a code; for one that nobody knows as for a failure. @param {string} code */
export const exitOf = (code) => (Object.hasOwn(ERRORS, code) ? ERRORS[code].exit : ERRORS.E_FAILED.exit);

/** Only what is made here is one: an error of a library may carry a `code` too, and its words are not for the caller. */
export class Refusal extends Error {
  /** @param {string} code @param {{ message?: string, next?: string, details?: Record<string, unknown> }} [say] */
  constructor(code, { message, next, details } = {}) {
    if (!Object.hasOwn(ERRORS, code)) throw new TypeError(`no such error: ${code}`);
    super(message ?? ERRORS[code].message);
    this.name = 'Refusal';
    this.code = code;
    this.next = next ?? ERRORS[code].next;
    this.details = details;
  }
}
/** @param {string} code @param {{ message?: string, next?: string, details?: Record<string, unknown> }} [say] */
export const refusal = (code, say) => new Refusal(code, say);
/** @param {unknown} e @returns {e is Refusal} */
export const isRefusal = (e) => e instanceof Refusal;

/**
 * The error as it leaves: a Refusal in its own words, anything else as E_FAILED without a word of what it was.
 * @param {unknown} e @returns {{ code: string, message: string, next: string, details?: Record<string, unknown> }}
 */
export function plainError(e) {
  if (!isRefusal(e)) return { code: 'E_FAILED', message: ERRORS.E_FAILED.message, next: ERRORS.E_FAILED.next };
  return { code: e.code, message: e.message, next: e.next, ...(e.details && { details: JSON.parse(JSON.stringify(e.details)) }) };
}
