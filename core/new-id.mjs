let copyCounter = 0;
/** The server only makes what carries one of its prefixes for "new": c- for channels, role- for roles (server-utils/shared/utils.mjs). */
export function newId(prefix = 'c', now = Date.now()) {
  copyCounter += 1;
  return `${prefix === 'r' ? 'role' : prefix}-${now}-${copyCounter}`;
}
