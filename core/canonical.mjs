/**
 * One text for one value: whoever writes the same value down gets the same letters, whatever order its names came in. A
 * fingerprint is the SHA-256 of this text; the hash itself is handed in.
 *
 * Only plain JSON: a value that would be lost or turned into something else in JSON is an error, or two different
 * values had one fingerprint. A name without a value (undefined) is the same as one that is not there.
 * @param {unknown} value @returns {string}
 */
export function canonicalText(value) {
  if (value === null || typeof value === 'boolean') return String(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${Array.from(value, canonicalText).join()}]`;
  const kind = typeof value === 'object' ? Object.getPrototypeOf(value) : undefined;
  if (kind !== null && kind !== Object.prototype) throw new TypeError(`not plain JSON: ${typeof value}`);
  return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalText(value[k])}`).join()}}`;
}
