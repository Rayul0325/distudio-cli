/**
 * Three bot features keep a second copy of their settings: YouTube subscriptions, "!" commands and the shop. This says
 * what is to be written into that copy; the database is outside. For the first two the settings decide: a row counts
 * only while a switched-on setting names it (isSubscribed, isCommandOn).
 */
import { YOUTUBE_ID, commandName, wholeNumber, youtubeChannelId } from './bot-rules.mjs';

const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

/** The settings as they are stored, or {} when there are none to be read. @param {string | null | undefined} config */
export const readConfig = (config) => {
  try {
    return JSON.parse(config || '{}') || {};
  } catch {
    return {};
  }
};

/** Does this stored setting name the YouTube channel? @param {string | null | undefined} config @param {string} id */
export const isSubscribed = (config, id) => list(readConfig(config).youtubeChannels).some((y) => youtubeChannelId(y.channelId) === id);

/**
 * `rows` in the order they came: their name from now on, or null for one that goes. `add`: the new ones.
 * @param {any} config @param {{ id: number, yt: string }[]} rows
 */
export function youtubeWrites(config, rows) {
  const wanted = new Map(list(config.youtubeChannels).map((y) => [youtubeChannelId(y.channelId), String(y.name || '')]).filter(([id]) => YOUTUBE_ID.test(id)));
  const stay = rows.map((row) => {
    // A row that stays keeps the video it announced last: writing it anew made every "apply" announce the same video again.
    const name = wanted.get(row.yt) ?? null;
    wanted.delete(row.yt);
    return { id: row.id, name };
  });
  return { rows: stay, add: [...wanted].map(([id, name]) => ({ id, name })) };
}

/** The command that comes with every list of commands. */
export const CLEAN_UP = '채팅밀기';
/** As it is stored now, and as it was stored before names were cleaned the same way everywhere. */
const storedNames = (c) => [commandName(c.name), String(c.name ?? '').toLowerCase()];

/** Does a switched-on setting name this command? @param {any[]} configs the server's switched-on settings @param {string} name */
export const isCommandOn = (configs, name) => configs.some((c) => (name === CLEAN_UP && Array.isArray(c.commands)) || list(c.commands).some((x) => storedNames(x).includes(name)));

/**
 * `remove`: rows that go, `write`: commands to put in or over, in this order. `cleanUp`: what happens after that to the command of that name.
 * @param {any} config @param {any} before what was saved until now @param {string[]} others the switched-on settings of the server's other channels, as stored
 * @param {{ id: number, name: string }[]} rows every command stored for the server
 * @returns {{ remove: number[], write: { name: string, description: any, response: any, ephemeral: 0 | 1 }[], cleanUp: 'add' | 'remove' | 'keep' }}
 */
export function commandWrites(config, before, others, rows) {
  const theirs = others.map(readConfig);
  const usable = (commands) => list(commands).filter((c) => commandName(c.name) && c.response);
  const wanted = usable(config.commands);
  const names = new Set(wanted.map((c) => commandName(c.name)));
  const remove = rows.filter(({ name }) => !names.has(name) && name !== CLEAN_UP && !isCommandOn(theirs, name)).map(({ id }) => id);
  // What this channel no longer answers may be answered by another channel's settings of the same name.
  const left = new Set(list(before.commands).map((c) => commandName(c.name)).filter((n) => !names.has(n)));
  const back = theirs.flatMap((o) => usable(o.commands)).filter((c) => left.has(commandName(c.name)));
  return {
    remove, write: [...back, ...wanted].map((c) => ({ name: commandName(c.name), description: c.description || '', response: c.response, ephemeral: c.ephemeral ? 1 : 0 })),
    cleanUp: Array.isArray(config.commands) ? 'add' : isCommandOn(theirs, CLEAN_UP) ? 'keep' : 'remove',
  };
}

/**
 * The items as they shall be, and the names of those that go; null when the settings have no shop in them. `restock`:
 * also write the stock over one that is there.
 * @param {any} config @param {any} before what was saved until now
 */
export function shopWrites(config, before) {
  if (!Array.isArray(config.shopItems)) return null;
  const old = new Map(list(before.shopItems).map((i) => [String(i.name || '').trim(), i]));
  const wanted = new Set(), items = [];
  for (const item of list(config.shopItems)) {
    const name = String(item.name || '').trim();
    if (!name || wanted.has(name)) continue;
    wanted.add(name);
    const stock = wholeNumber(item.stock, -1, 999_999, -1);
    // What was sold stays sold, until the owner writes another number.
    const restock = wholeNumber(old.get(name)?.stock, -1, 999_999, -1) !== stock || !old.has(name);
    items.push({ name, desc: item.desc || '', price: wholeNumber(item.price, 1, 999_999_999, 100), role: item.roleId || null, stock, restock });
  }
  return { items, remove: [...old.keys()].filter((name) => !wanted.has(name)) };
}
