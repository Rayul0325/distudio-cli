/** JSON-RPC 2.0 as POST /api/ai/rpc speaks it (server-utils/routes/ai.mjs): the same numbers, the same words. */
import { plainError, refusal } from '../core/errors.mjs';
import { findFeature } from '../core/features/index.mjs';
import { withoutOpeners } from '../core/hide.mjs';
import { isObject } from './read-json.mjs';

export const NO_JSON = -32700, NO_CALL = -32600, NO_METHOD = -32601, BAD_VALUES = -32602, OTHER = -32000;
const bad = (message, why) => plainError(refusal('E_BAD_PARAMS', { message, next: 'JSON-RPC 2.0 부름 하나를 JSON으로 보내세요.', details: { why } }));
export const WRONG = { json: bad('보낸 내용이 JSON이 아닙니다.', 'not_json'), large: bad('보낸 내용이 너무 큽니다.', 'too_large'), batch: bad('한 번에 부름 하나만 받습니다.', 'batch'), call: bad('JSON-RPC 2.0 부름이 아닙니다.', 'not_a_call') };

export const isId = (v) => v === null || (typeof v === 'string' && v.length <= 200 && withoutOpeners(v) === v) || Number.isSafeInteger(v);
export const numberOf = (method, { code }) => (code === 'E_BAD_PARAMS' ? BAD_VALUES : code === 'E_NOT_FOUND' && (findFeature(method)?.kind ?? 'person') === 'person' ? NO_METHOD : OTHER);
/** @param {string | number | null} id @param {import('../core/errors.mjs').plainError extends (e: any) => infer E ? E : never} error */
export const errorOf = (id, { code, message, next, details }, number = OTHER) => ({ jsonrpc: '2.0', id, error: { code: number, message, data: { code, next, ...(details && { details }) } } });

const FIELDS = ['jsonrpc', 'id', 'method', 'params', 'meta'];
/** What is wrong with it as a call, as the whole answer, or null. @param {any} sent */
export function notACall(sent) {
  if (Array.isArray(sent)) return errorOf(null, WRONG.batch, NO_CALL);
  const id = isObject(sent) && isId(sent.id) ? sent.id : null;
  return !isObject(sent) || sent.jsonrpc !== '2.0' || typeof sent.method !== 'string' || (Object.hasOwn(sent, 'id') && !isId(sent.id)) || Object.keys(sent).some((k) => !FIELDS.includes(k)) ? errorOf(id, WRONG.call, NO_CALL) : null;
}
