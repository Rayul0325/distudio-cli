/** Names for the ids in a tool call, so that the person who is asked to allow it reads "#공지" and "운영진" instead of two numbers. */

/** Everything in a call that looks like an id, once, in the order it is met. @param {unknown} args @returns {string[]} */
export function idsIn(args) {
  const ids = new Set();
  const look = (value) => {
    if (typeof value === 'string') {
      if (/^\d{15,20}$/.test(value)) ids.add(value);
    } else if (Array.isArray(value)) value.forEach(look);
    else if (value && typeof value === 'object') Object.values(value).forEach(look);
  };
  look(args);
  return [...ids];
}

/** @param {{ id: string, kind: 'channel' | 'role' | 'member', type?: number, name: string }[]} things @returns {Record<string, string>} */
export const namesFor = (things) => Object.fromEntries(things.map(({ id, kind, type, name }) => [
  id, kind === 'channel' ? (type === 4 ? name : `#${name}`) : kind === 'role' ? `@${name}`.replace('@@', '@') : name,
]));
