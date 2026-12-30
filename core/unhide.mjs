/**
 * A backup that an AI has read has a word of ours where a secret stood (core/hide.mjs). Brought back, that word must not
 * be stored as if it were a setting: what is saved now at the same place stays, and where nothing is known the field is
 * left out. Entries of a list are the same when they look the same hidden, or have the same name (SAME). Each saved entry
 * comes back once, and every one of a file is looked at once: a file may have a hundred thousand of them.
 */
import { HIDDEN, withoutHidden } from './hide.mjs';

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** Does the word stand anywhere in it? */
export const holdsHidden = (value) => (typeof value === 'string' ? value.includes(HIDDEN) : !!value && typeof value === 'object' && Object.values(value).some(holdsHidden));
/** Settings may lie in a file as a text of their own. */
const unpacked = (text) => { try { const v = JSON.parse(text); return v && typeof v === 'object' ? v : null; } catch { return null; } };
/** What makes a row the same one, by section; rows of others are the same only when all of it is. */
const SAME = { bot_configs: ['channel_id', 'feature_type'], bot_deployments: ['channel_id', 'feature_type'], custom_commands: ['name'], shop: ['item_name'] };

/** A number for every value, the same for the same value whatever the order of its keys; each object is counted once. */
function numbers() {
  const known = new Map(), of = new Map();
  const name = (text) => { let n = known.get(text); if (n === undefined) known.set(text, n = known.size); return n; };
  return function number(v) {
    if (!v || typeof v !== 'object') return name(JSON.stringify(v) ?? 'null');
    let n = of.get(v);
    if (n === undefined) of.set(v, n = name(Array.isArray(v) ? `[${v.map(number).join()}` : `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}${number(v[k])}`).join()}`));
    return n;
  };
}

/**
 * @param {string} section  its name in the file @param {any} sent @param {any} saved  the same section as it is saved now, nothing hidden
 * @returns {{ data: any, kept: number, left: number }}  how many places kept what is saved, and how many were left out
 */
export function unhidden(section, sent, saved) {
  let kept = 0, left = 0;
  const number = numbers(), marked = new Map();
  const holds = (v) => { if (!v || typeof v !== 'object') return holdsHidden(v); if (!marked.has(v)) marked.set(v, Object.values(v).map(holds).includes(true)); return marked.get(v); };
  /** Finds the saved entry of a list for one that was sent, and gives it only once. `seen`: the list as an AI reads it */
  function finder(was, seen, keys) {
    if (!was.length) return () => undefined;
    const used = new Set(), byForm = new Map(), byName = new Map(), nameOf = (v) => number(keys.map((k) => v[k] ?? null));
    const put = (map, key, i) => { const all = map.get(key); if (all) all.push(i); else map.set(key, [i]); };
    was.forEach((x, i) => { put(byForm, number(seen[i]), i); if (keys && isObject(x)) put(byName, nameOf(x), i); });
    for (const map of [byForm, byName]) for (const all of map.values()) all.reverse(); // the first one is taken first, from the end
    const first = (all) => { while (all?.length && used.has(all.at(-1))) all.pop(); return all?.at(-1); };
    return (v) => { const i = first(byForm.get(number(v))) ?? (keys && isObject(v) ? first(byName.get(nameOf(v))) : undefined); if (i !== undefined) used.add(i); return i; };
  }
  function filled(value, was, seen, name) {
    if (!holds(value)) return value;
    if (typeof value === 'string') {
      const inside = unpacked(value);
      if (inside) { const there = typeof was === 'string' ? unpacked(was) : was; return JSON.stringify(filled(inside, there, withoutHidden(there), name)); }
      if (typeof was === 'string' && was !== '') { kept += 1; return was; }
      left += 1; return undefined;
    }
    if (Array.isArray(value)) {
      const there = Array.isArray(was) ? was : [], find = finder(there, there.length ? seen : [], Object.hasOwn(SAME, name) ? SAME[name] : null);
      return value.map((v) => { if (!holds(v)) return v; const i = find(v); return filled(v, i === undefined ? undefined : there[i], i === undefined ? undefined : seen[i]); }).filter((v) => v !== undefined);
    }
    return Object.fromEntries(Object.entries(value).map(([k, v]) => { const known = isObject(was) && Object.hasOwn(was, k); return [k, filled(v, known ? was[k] : undefined, known ? seen?.[k] : undefined, k)]; }).filter(([, v]) => v !== undefined));
  }
  const data = filled(sent, saved, withoutHidden(saved), section);
  return { data, kept, left };
}
