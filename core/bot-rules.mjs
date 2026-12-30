/**
 * What the bot settings window (browser) and the bot itself (server) have to agree on.
 * Plain JS without imports, so both sides can read it.
 */

/**
 * Written into a config each time the window saves it. Settings the bot used to ignore only start to work
 * in configs that carry it: nothing old begins to delete, punish or hand out by itself after an update.
 */
export const WINDOW_VERSION = 2;

/** @param {any} config */
export const savedByNewWindow = (config) => Number(config?.windowVersion) >= WINDOW_VERSION;

/** Who reads a ticket. The panel, its preview and the ticket itself say it in the same words. */
export const TICKET_READERS = '연 사람, 담당 역할, 관리자만 볼 수 있습니다'; // i18n-data: bot message body (the bot posts in Korean)

/** Discord refuses a button whose hidden id is longer than 100 characters; these are the most role ids that fit. */
export const MAX_ROLES_PER_BUTTON = 4;
export const MAX_TICKET_ROLES = 3;
/** Five rows of five. */
export const MAX_BUTTONS = 25;

/** Words that do something else when typed after "!". */
export const RESERVED_COMMANDS = ['채팅밀기', 'clear', 'purge']; // i18n-data: built-in bot command names typed in Discord

/** @param {unknown} name */
export const commandName = (name) => String(name ?? '').toLowerCase().replace(/[^a-z0-9가-힣_]/g, ''); // i18n-data: command names keep Hangul (matched as typed)

/** A channel id, or a link that carries one. A handle (@name) does not hold the id, so it is returned as it is. @param {unknown} text */
export const youtubeChannelId = (text) => {
  const s = String(text ?? '').trim();
  return /(?:^|\/)(UC[\w-]{22})(?![\w-])/.exec(s)?.[1] ?? s;
};
export const YOUTUBE_ID = /^UC[\w-]{22}$/;

/** A whole number inside the limits, or the fallback when it is not a number at all. @param {unknown} value @param {number} min @param {number} max @param {number} fallback */
export const wholeNumber = (value, min, max, fallback) => {
  const n = typeof value === 'string' && value.trim() === '' ? NaN : Number(value ?? NaN);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
};

/** The calendar day ("2026-12-25") in a time zone. @param {string | undefined} timeZone @param {Date} [now] */
export const dayIn = (timeZone, now = new Date()) => {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
};
/** @param {string} day */
export const dayBefore = (day) => new Date(Date.parse(`${day}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

/** Level N needs N x N x 100 experience in total. @param {number} level */
export const expForLevel = (level) => level * level * 100;

/** Does the filter/level setting cover this channel? An empty list means the whole server. @param {any} config @param {string} channelId @param {string | null} [parentId] */
export const coversChannel = (config, channelId, parentId) => {
  const list = config?.targetChannels;
  if (!savedByNewWindow(config) || !Array.isArray(list) || list.length === 0) return true;
  return list.includes(channelId) || (!!parentId && list.includes(parentId));
};

/** The first of the owner's own rules that fits the text. @param {any[] | undefined} rules @param {string} text */
export const matchingRule = (rules, text) => {
  const body = String(text ?? '').trim().toLowerCase();
  return (Array.isArray(rules) ? rules : []).find((r) => {
    const word = String(r?.keyword ?? '').trim().toLowerCase();
    if (!word) return false;
    if (r.matchType === 'starts') return body.startsWith(word);
    if (r.matchType === 'ends') return body.endsWith(word);
    return body.includes(word);
  });
};
