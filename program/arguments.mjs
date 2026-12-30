/**
 * What stands behind `distudio <group> <act>`, read by the declaration of the feature. Only the form is read here: a
 * number out of its limits, an unknown name and a missing one go on as they are and are refused by core/values.mjs,
 * in the words that the local API and MCP give.
 *
 *   --name value        these letters, whatever they are: a text, a number or true/false; lists and named values as JSON
 *   --name=value        the same, also when they begin with --        --name    alone is true for a flag
 *   --name:file path    the value stands in this file                 --name:stdin    it comes from standard input
 *   --json '{…}'        several values at once                        --approval number
 *
 * Where a value comes from is said by the name of the option and never by the value: that may be the name of somebody in
 * Discord, and he would choose which file of this computer is sent.
 */
import { open } from 'node:fs/promises';
import { findFeature } from '../core/features/index.mjs';
import { words } from '../core/values.mjs';
import { isObject, readJson } from './read-json.mjs';
import { SAY } from './say.mjs';

/** Bytes of a file or of standard input. The server takes 32 MB. */
const MOST = 40 * 1024 * 1024;
const NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/, JSON_KINDS = ['list', 'object', 'map', 'either', 'data'];
const bad = (path, message) => { throw SAY.problem(path, message); };
const show = (name) => `--${name.length > 60 ? `${name.slice(0, 60)}…` : name}`;

async function all(stream, name) {
  const parts = []; let size = 0;
  for await (const part of stream) { if ((size += part.length) > MOST) bad(show(name), '내용이 너무 큽니다.'); parts.push(part); }
  return Buffer.concat(parts);
}
async function fromFile(path, name) {
  let file; try { file = await open(path, 'r'); } catch { return bad(show(name), '적은 길의 파일을 열 수 없습니다.'); }
  try { return await all(file.createReadStream({ autoClose: false }), name); } catch (e) { if (e?.name === 'Refusal') throw e; return bad(show(name), '적은 길의 파일을 읽을 수 없습니다.'); } finally { await file.close().catch(() => {}); }
}
const textOf = (bytes, name) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return bad(show(name), '내용이 UTF-8 글이 아닙니다.'); } };
const jsonIn = (text, name, d) => { try { return readJson(Buffer.from(text)); } catch { return bad(show(name), `JSON이 아닙니다. ${d ? `알맞은 모양: ${words(d)}, JSON으로` : '이름 붙은 값들을 JSON으로 적습니다'}. 파일에서 읽으려면 ${show(name)}:file 길, 표준 입력에서 읽으려면 ${show(name)}:stdin으로 적으세요.`); } };

/** The value that these letters mean. What they cannot mean stays a text and is refused later. @param {import('../core/values.mjs').Value | undefined} d @param {string} text */
export function valueOf(d, text, name = '') {
  if (!d) return text;
  if (JSON_KINDS.includes(d.kind)) return jsonIn(text, name, d);
  if (d.orNull && d.kind !== 'text' && text === 'null') return null;
  if (d.kind === 'flag') return text === 'true' ? true : text === 'false' ? false : text;
  if (['int', 'number'].includes(d.kind) || (d.kind === 'one' && typeof d.of[0] === 'number')) return NUMBER.test(text) ? Number(text) : text;
  return text;
}

/**
 * @param {string[]} args  group, act, and what follows @param {{ stdin: NodeJS.ReadableStream }} io
 * @returns {Promise<{ feature: string, params: Record<string, any>, meta: Record<string, any> }>}
 */
export async function readArguments([group, act, ...rest], io) {
  const feature = `${group}.${act ?? ''}`, there = findFeature(feature), fields = there?.params.fields ?? {}, params = Object.create(null), given = new Set(), meta = {}; let several = null, stdin = null;
  if (there?.kind === 'shut') return { feature, params, meta }; // whatever stands behind it, the answer is the same
  for (let i = 0; i < rest.length; i += 1) {
    const [, option, exact] = /^--([^=]+)(?:=([\s\S]*))?$/.exec(rest[i]) ?? bad('(전체)', `${i + 1}번째로 적은 값의 이름이 없습니다. 값은 --이름 값 으로 적습니다. 빈칸이 든 값은 따옴표로 묶으세요.`);
    const [, name, from] = /^([^:]+):(file|stdin)$/.exec(option) ?? [null, option], d = Object.hasOwn(fields, name) ? fields[name] : undefined, next = rest[i + 1];
    if (given.has(name)) bad(show(name), '두 번 적었습니다. 하나만 남기세요.');
    given.add(name);
    let text = exact;
    if (from === 'stdin') {
      if (exact !== undefined) bad(show(option), '값을 받지 않습니다. 값은 표준 입력에서 읽습니다.');
      if (stdin) bad(show(option), `표준 입력은 ${show(stdin)}에 이미 썼습니다.`);
      stdin = option; text = textOf(await all(io.stdin, option), option);
    } else if (exact === undefined) {
      // What begins with -- could be the next option: it is refused, and never taken for one or the other.
      if (next !== undefined && !next.startsWith('--')) { i += 1; text = next; } else if (d?.kind === 'flag' && !from) text = 'true'; else bad(show(option), from ? `파일의 길이 없습니다. 「--」로 시작하는 길은 ${show(option)}=길 로 적으세요.` : `값이 없습니다. 「--」로 시작하는 글을 보내려면 ${show(name)}=값 으로 적으세요.`);
    }
    if (from === 'file') text = textOf(await fromFile(text, option), option);
    if (name === 'json') { several = jsonIn(text, name); if (!isObject(several)) bad(show(name), '이름 붙은 값들을 JSON으로 적습니다.'); } else if (name === 'approval') meta.approval = text; else params[name] = valueOf(d, text, name);
  }
  for (const [k, v] of Object.entries(several ?? {})) { if (given.has(k) && Object.hasOwn(params, k)) bad(show(k), '--json에도 있습니다. 하나만 남기세요.'); params[k] = v; }
  return { feature, params, meta };
}
