// Discord's permissions: names and bits, for the server and the screens alike.
export const PERMISSION_FLAGS = {
  'CREATE_INSTANT_INVITE': 1n << 0n,
  'KICK_MEMBERS': 1n << 1n,
  'BAN_MEMBERS': 1n << 2n,
  'ADMINISTRATOR': 1n << 3n,
  'MANAGE_CHANNELS': 1n << 4n,
  'MANAGE_GUILD': 1n << 5n,
  'ADD_REACTIONS': 1n << 6n,
  'VIEW_AUDIT_LOG': 1n << 7n,
  'PRIORITY_SPEAKER': 1n << 8n,
  'STREAM': 1n << 9n,
  'VIEW_CHANNEL': 1n << 10n,
  'SEND_MESSAGES': 1n << 11n,
  'SEND_TTS_MESSAGES': 1n << 12n,
  'MANAGE_MESSAGES': 1n << 13n,
  'EMBED_LINKS': 1n << 14n,
  'ATTACH_FILES': 1n << 15n,
  'READ_MESSAGE_HISTORY': 1n << 16n,
  'MENTION_EVERYONE': 1n << 17n,
  'USE_EXTERNAL_EMOJIS': 1n << 18n,
  'VIEW_GUILD_INSIGHTS': 1n << 19n,
  'CONNECT': 1n << 20n,
  'SPEAK': 1n << 21n,
  'MUTE_MEMBERS': 1n << 22n,
  'DEAFEN_MEMBERS': 1n << 23n,
  'MOVE_MEMBERS': 1n << 24n,
  'USE_VAD': 1n << 25n,
  'CHANGE_NICKNAME': 1n << 26n,
  'MANAGE_NICKNAMES': 1n << 27n,
  'MANAGE_ROLES': 1n << 28n,
  'MANAGE_WEBHOOKS': 1n << 29n,
  // 1n << 30n = MANAGE_GUILD_EXPRESSIONS (현 공식 이름) — 아래에서 정의
  // 레거시 'MANAGE_EMOJIS_AND_STICKERS' 키는 제거 (R1-4) — distudio 코드 어디서도 참조 안 함
  'USE_APPLICATION_COMMANDS': 1n << 31n,
  'REQUEST_TO_SPEAK': 1n << 32n,
  'MANAGE_EVENTS': 1n << 33n,
  'MANAGE_THREADS': 1n << 34n,
  'CREATE_PUBLIC_THREADS': 1n << 35n,
  'CREATE_PRIVATE_THREADS': 1n << 36n,
  'USE_EXTERNAL_STICKERS': 1n << 37n,
  'SEND_MESSAGES_IN_THREADS': 1n << 38n,
  'USE_EMBEDDED_ACTIVITIES': 1n << 39n,
  'MODERATE_MEMBERS': 1n << 40n,
  'VIEW_CREATOR_MONETIZATION_ANALYTICS': 1n << 41n,
  'USE_SOUNDBOARD': 1n << 42n,
  'USE_EXTERNAL_SOUNDS': 1n << 45n,
  'SEND_VOICE_MESSAGES': 1n << 46n,
  'MANAGE_GUILD_EXPRESSIONS': 1n << 30n,
  'CREATE_GUILD_EXPRESSIONS': 1n << 43n,
  'CREATE_EVENTS': 1n << 44n,
  'SET_VOICE_CHANNEL_STATUS': 1n << 48n,
  'SEND_POLLS': 1n << 49n,
  'USE_EXTERNAL_APPS': 1n << 50n,
  'PIN_MESSAGES': 1n << 51n,
  'BYPASS_SLOWMODE': 1n << 52n,
};

const BY_SHAPE = new Map(Object.keys(PERMISSION_FLAGS).map((k) => [k.replaceAll('_', ''), k]));
// What Discord called them before.
for (const [old, now] of [['USESLASHCOMMANDS', 'USE_APPLICATION_COMMANDS'], ['MANAGEEMOJISANDSTICKERS', 'MANAGE_GUILD_EXPRESSIONS'], ['MANAGEEMOJIS', 'MANAGE_GUILD_EXPRESSIONS'], ['STARTEMBEDDEDACTIVITIES', 'USE_EMBEDDED_ACTIVITIES'], ['READMESSAGES', 'VIEW_CHANNEL']]) BY_SHAPE.set(old, now);
const nameOf = (text) => BY_SHAPE.get(String(text).trim().replaceAll(/[\s_-]/g, '').toUpperCase());
/** A list of names exactly as this app writes them. @param {any} v */
export const areNames = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' && Object.hasOwn(PERMISSION_FLAGS, x));
const ofBits = (bits) => Object.keys(PERMISSION_FLAGS).filter((k) => bits & PERMISSION_FLAGS[k]);

/**
 * The names in something from outside: a list of names in any spelling, one name, or a number as Discord writes it
 * ("1024"). `unclear` when there is something in it that cannot be read.
 * @param {any} value @returns {{ names: string[], unclear: boolean }}
 */
export function readPermissions(value) {
  if (value === null || value === undefined || value === '' || value === false) return { names: [], unclear: false };
  if (Array.isArray(value)) {
    const all = value.map(readPermissions);
    return { names: [...new Set(all.flatMap((x) => x.names))], unclear: all.some((x) => x.unclear) };
  }
  if (typeof value === 'object') return 'bitfield' in value ? readPermissions(value.bitfield) : { names: [], unclear: Object.keys(value).length > 0 };
  if (typeof value === 'bigint' || typeof value === 'number' || /^\s*(\d+|0x[\da-f]+)\s*$/i.test(String(value))) {
    try { return { names: ofBits(BigInt(typeof value === 'string' ? value.trim() : value)), unclear: false }; } catch { return { names: [], unclear: true }; }
  }
  const parts = String(value).split(/[,|;]+/).filter((x) => x.trim()), known = parts.map(nameOf);
  return { names: known.filter(Boolean), unclear: known.some((x) => !x) };
}
