/**
 * What is saved in DIStudio is written by many hands: settings of old versions, words of members in the log. Before any of
 * it goes to an AI, what opens something or says where somebody lives is taken out, wherever it stands. What opens something
 * is taken out of every answer once more by the gate (server-utils/ai/gate.mjs). Emails and addresses of computers that
 * somebody wrote into a text stay: only where they are kept as a field of their own are they taken out.
 */
import { readValue } from './values.mjs';

export const HIDDEN = '[REDACTED]';
const NAMES = /^(ip|ip_?addr(ess)?|e_?mail|pass(word|code)?|(access|refresh|bot)?_?token|(client)?_?secret|api_?key|webhook_?(url|token)|authorization|cookies?)$/i;
/** What stands where a key of ours was. */
const HIDDEN_KEY = `dsk_${HIDDEN}`;

// ── what opens something, in any text ──
// The address of a webhook lets anybody who has it write into the channel; a key of ours (dsk_…) lets him in. Of an address
// the number and what follows it count, whatever stands before them: other sites pass such addresses on under their own name.
const KEY = 'dsk_[a-z0-9_-]{6,43}', HOOK = 'webhooks/\\d{15,20}/[\\w.-]{1,68}', OURS = 'discord(?:app)?\\.(?:com|media)(?::\\d+)?/api/(?:v\\d+/)?webhooks/\\d+/[\\w.-]{1,68}', PAIR = '(?<!\\d)\\d{15,20}/[\\w-]{60,68}';
// The key of a bot: its number in base64 (it begins with a digit, so with one of these), a time, a sum.
const BOT = '(?:M[TjzgD]|N[DTjz]|O[DT])[\\w-]{20,28}\\.[\\w-]{6}\\.[\\w-]{27,45}';
const OPENS = new RegExp(`${KEY}|${HOOK}|${OURS}|${PAIR}|${BOT}`, 'gi'), ONE = new RegExp(OPENS.source, 'i');
/** Line ends and signs nobody sees (controls, formats, the backslash of JSON) may stand in the middle of it, and any sign of it may be written as %2F. */
const GAP = '\\\\\\u0000-\\u001f\\u007f-\\u009f\\u00ad\\u0600-\\u0605\\u061c\\u06dd\\u070f\\u180e\\u200b-\\u200f\\u202a-\\u202e\\u2060-\\u206f\\udb40\\ufeff\\ufff9-\\ufffb';
const ODD = new RegExp(`[%${GAP}]`), GAPS = new RegExp(`\\udb40[\\udc00-\\udfff]|[${GAP}]`, 'g'), CODED = /%(?:25)*([2-7][0-9a-f])/gi;
const signOf = (_all, hex) => String.fromCharCode(Number.parseInt(hex, 16));
const plainOf = (text) => { const s = text.replace(GAPS, ''); return s.includes('%') ? s.replace(CODED, signOf) : s; };

/** The same as `plainOf`, with where in the text each sign of it began and ended. */
function placed(text) {
  const plain = [], starts = new Uint32Array(text.length), ends = new Uint32Array(text.length), at = new Uint32Array(text.length + 1); let n = 0, size = 0, flat = '', from = 0;
  for (const m of text.matchAll(GAPS)) { for (let i = from; i < m.index; i += 1) at[n++] = i; flat += text.slice(from, m.index); from = m.index + m[0].length; }
  for (let i = from; i < text.length; i += 1) at[n++] = i;
  flat += text.slice(from); from = 0;
  const same = (to) => { for (let i = from; i < to; i += 1) { starts[size] = at[i]; ends[size++] = at[i] + 1; } plain.push(flat.slice(from, to)); };
  for (const m of flat.matchAll(CODED)) { same(m.index); from = m.index + m[0].length; plain.push(signOf('', m[1])); starts[size] = at[m.index]; ends[size++] = at[from - 1] + 1; }
  same(flat.length);
  return { plain: plain.join(''), starts, ends };
}
const instead = (found) => (/^dsk/i.test(found) ? HIDDEN_KEY : !/webhooks\//i.test(found) ? HIDDEN : found.replace(/(webhooks\/).*$/is, `$1${HIDDEN}`));

/** The text without what opens something; the same text when there is nothing. @param {string} text */
export function withoutAddresses(text) {
  if (text.length < 10) return text;
  const odd = ODD.test(text);
  if (!ONE.test(odd ? plainOf(text) : text)) return text;
  const { plain, starts, ends } = odd ? placed(text) : { plain: text, starts: null, ends: null };
  let out = '', at = 0;
  for (const m of plain.matchAll(OPENS)) {
    const start = starts ? starts[m.index] : m.index; let end = ends ? ends[m.index + m[0].length - 1] : m.index + m[0].length;
    if (start < at) continue;
    while (end < text.length && /[\w-]/.test(text[end])) end += 1; // some are longer; behind a line end it may be the next word
    out += text.slice(at, start) + instead(m[0]); at = end;
  }
  return out + text.slice(at);
}

/** An answer without what opens something: the very same object when there is nothing in it. @template T @param {T} value @returns {T} */
export function withoutOpeners(value) {
  if (typeof value === 'string') return /** @type {any} */ (withoutAddresses(value));
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    let out = null;
    for (let i = 0; i < value.length; i += 1) { const c = withoutOpeners(value[i]); if (c !== value[i]) (out ??= [...value])[i] = c; }
    return /** @type {any} */ (out ?? value);
  }
  let other = false;
  const pairs = Object.entries(value).map(([k, v]) => { const key = withoutAddresses(k), c = withoutOpeners(v); other ||= key !== k || c !== v; return [key, c]; });
  return other ? /** @type {any} */ (Object.fromEntries(pairs)) : value;
}

// ── what was hidden comes back ──
/**
 * An AI reads a topic with a hidden address in it, and sends the whole design back: what is there then stays, instead of
 * being replaced by our mark. `was`: the same thing with its real texts; parts with an id are found by it.
 * @template T @param {T} sent @param {any} was @returns {T}
 */
export function withHidden(sent, was) {
  if (typeof sent === 'string') return typeof was === 'string' && sent.includes(HIDDEN) && withoutAddresses(was) === sent ? /** @type {any} */ (was) : sent;
  if (!sent || typeof sent !== 'object' || !was || typeof was !== 'object') return sent;
  if (Array.isArray(sent)) return /** @type {any} */ (sent.map((x, i) => withHidden(x, x?.id === undefined ? was[i] : Array.isArray(was) ? was.find((w) => w?.id === x.id) : undefined)));
  return /** @type {any} */ (Object.fromEntries(Object.entries(sent).map(([k, v]) => [k, withHidden(v, Object.hasOwn(was, k) ? was[k] : undefined)])));
}
/** Where our mark stands in what was sent, for the refusal. @param {any} sent @returns {import('./values.mjs').Problem[]} */
export function marksIn(sent, path = '', found = []) {
  if (found.length >= 5) return found;
  if (typeof sent === 'string') { if (sent.includes(HIDDEN)) found.push({ path, message: `비밀이라 가려서 보여 준 자리(${HIDDEN})가 그대로 들어 있습니다. 이 값을 빼면 있던 것이 남습니다.` }); } else if (Array.isArray(sent)) sent.forEach((v, i) => marksIn(v, `${path}[${i}]`, found));
  else if (sent && typeof sent === 'object') for (const [k, v] of Object.entries(sent)) marksIn(v, path ? `${path}.${k.slice(0, 60)}` : k.slice(0, 60), found);
  return found;
}

/** A copy of plain data without them. @template T @param {T} value @returns {T} */
export function withoutHidden(value) {
  if (typeof value === 'string') return /** @type {any} */ (withoutAddresses(value));
  if (Array.isArray(value)) return /** @type {any} */ (value.map(withoutHidden));
  if (!value || typeof value !== 'object') return value;
  return /** @type {any} */ (Object.fromEntries(Object.entries(value).map(([k, v]) => [k, NAMES.test(k) && v !== null && v !== undefined && v !== '' ? HIDDEN : withoutHidden(v)])));
}

/** The same for an answer: null when it is not plain data or too much of it. @param {unknown} value @param {number} max  letters */
export const plainly = (value, max) => (value === undefined || value === null ? null : readValue({ kind: 'data', max }, withoutHidden(value)).value ?? null);
