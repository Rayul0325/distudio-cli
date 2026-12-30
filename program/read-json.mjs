/** JSON that comes from somebody else: looked through before it is taken apart. */
const QUOTE = 34, BACKSLASH = 92, OPEN = [91, 123], CLOSE = [93, 125];
/** As deep as the server takes (server-utils/ai/body.mjs). */
export const DEEP = 64;

/** @param {Uint8Array} bytes */
function tooDeep(bytes, deep) {
  let depth = 0, inText = false;
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (inText) { if (b === BACKSLASH) i += 1; else if (b === QUOTE) inText = false; } else if (b === QUOTE) inText = true; else if (OPEN.includes(b)) { if ((depth += 1) > deep) return true; } else if (CLOSE.includes(b)) depth -= 1;
  }
  return false;
}
/** Throws when it is not whole UTF-8, no JSON, or too deep. @param {Uint8Array} bytes @returns {any} */
export function readJson(bytes, deep = DEEP) {
  if (tooDeep(bytes, deep)) throw new Error('too deep');
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}
export const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
