// Discord's own numbers in the words of this app: permissions by name, colours as #rrggbb.
import { PERMISSION_FLAGS } from './permission-bits.mjs';

// Bitfield -> flag names over the full PERMISSION_FLAGS table. This used to know
// only 8 flags, so the editor loaded roles/overwrites with every other bit
// dropped and the next sync wrote that truncated set back to Discord.
/** @param {string | number | bigint} bitfield @returns {string[]} */
export function convertPermissions(bitfield) {
  const permissions = BigInt(bitfield);
  const permsArray = [];
  for (const [key, val] of Object.entries(PERMISSION_FLAGS)) {
    if ((permissions & val) === val) permsArray.push(key);
  }
  return permsArray;
}

const KNOWN_PERMISSION_MASK = Object.values(PERMISSION_FLAGS).reduce((acc, v) => acc | v, 0n);

// Bits Discord sets that PERMISSION_FLAGS does not name yet (new flags ship
// before this table learns them). Writes OR these back so a sync never clears them.
export function unknownPermissionBits(bitfield) {
  return BigInt(bitfield) & ~KNOWN_PERMISSION_MASK;
}

/** Names of a bitfield or of a list of names. A bit this site has no name for keeps its number, so it is not overlooked. */
export function permissionNames(value) {
  if (Array.isArray(value)) return value;
  let bits;
  try { bits = BigInt(value?.bitfield ?? value ?? 0); } catch { return ['BIT_unreadable']; } // nobody has it, so it is refused
  const nameless = [];
  for (let rest = unknownPermissionBits(bits), n = 0; rest > 0n; rest >>= 1n, n += 1) if (rest & 1n) nameless.push(`BIT_${n}`);
  return [...convertPermissions(bits), ...nameless];
}

export function decimalToHex(decimal) {
  return decimal ? '#' + decimal.toString(16).padStart(6, '0') : '#99aab5';
}

const hexOrNull = (n) => (n == null ? null : '#' + Number(n).toString(16).padStart(6, '0'));

// Enhanced Role Styles (2025-07): a role carries colors {primary, secondary, tertiary}.
// secondary set = gradient, tertiary set = holographic. Legacy `color` is primary.
// Accepts a discord.js Role (colors.primaryColor) or a raw API role (colors.primary_color).
export function roleColorsToHex(role) {
  const c = role?.colors;
  if (!c) return { secondaryColor: null, tertiaryColor: null };
  return {
    secondaryColor: hexOrNull(c.secondaryColor ?? c.secondary_color),
    tertiaryColor: hexOrNull(c.tertiaryColor ?? c.tertiary_color),
  };
}

/** Does it look like an id of Discord's? */
export const isId = (v) => /^\d{15,20}$/.test(String(v));

/** What Discord calls the kinds of channels. */
export const CHANNEL_TYPES = { text: 0, voice: 2, category: 4, announcement: 5, news: 5, stage: 13, forum: 15, media: 16 };

/** Has it been given an id by the editor, because it is not in Discord yet? @param {string} id */
export const isLocalChannelId = (id) => {
  return id.startsWith('c-') || id.startsWith('ch-') || id.startsWith('new-') || id.startsWith('bot-');
};

/** Names of permissions as one number in text. */
export function permissionsToString(permissions) {
  if (!permissions) return '0';
  if (typeof permissions === 'string') return permissions;
  if (typeof permissions === 'number' || typeof permissions === 'bigint') return permissions.toString();
  if (!Array.isArray(permissions)) return '0';

  let result = 0n;
  for (const perm of permissions) {
    const flag = PERMISSION_FLAGS[perm];
    if (flag) {
      result |= flag;
    }
  }
  return result.toString();
}

/** SECURITY: permissions of a role in a request, always as a list of flag names, whatever shape they came in; undefined (leave the role as it is) when they cannot be read. */
export function permissionList(permissions) {
  if (Array.isArray(permissions)) return permissions.filter((p) => typeof p === 'string');
  if (!permissions || typeof permissions === 'object') return undefined;
  try { return convertPermissions(BigInt(permissions)); } catch { return undefined; }
}

const HEX6 = /^#?[0-9a-f]{6}$/i;
const hexToInt = (hex) => (hex && HEX6.test(String(hex)) ? parseInt(String(hex).replace('#', ''), 16) : null);

// discord.js colors option for a role write. Sending the legacy `color` makes
// discord.js null out secondary/tertiary, which flattened every gradient role on
// sync. Editor-provided secondary/tertiary win (null clears); when the editor did
// not send them, the role's current ones are kept. Without ENHANCED_ROLE_COLORS
// Discord rejects non-null secondary/tertiary, so they are dropped.
export function buildRoleColors(submitted, current, guildHasEnhancedColors) {
  // null/"" clears; a malformed value (e.g. "#fff") keeps the current color.
  const pick = (key, currentVal) => {
    if (!submitted || !Object.prototype.hasOwnProperty.call(submitted, key)) return currentVal ?? null;
    const v = submitted[key];
    if (v == null || v === '') return null;
    return HEX6.test(String(v)) ? hexToInt(v) : currentVal ?? null;
  };
  // decimalToHex shows "no color" (0) as #99aab5, so #99aab5 is ambiguous: keep
  // an explicit 0x99aab5 role as it is, otherwise write 0 so a sync does not turn
  // every uncolored role into an explicit gray one. Anything that is not a 6-digit
  // hex (e.g. a CSS var from a template) keeps the current color.
  const DEFAULT_GRAY = 0x99aab5;
  const submittedHex = submitted?.color ? String(submitted.color).toLowerCase() : null;
  let primaryColor;
  if (submittedHex === '#99aab5') primaryColor = current?.primaryColor === DEFAULT_GRAY ? DEFAULT_GRAY : 0;
  else if (submittedHex && HEX6.test(submittedHex)) primaryColor = hexToInt(submittedHex);
  else primaryColor = current?.primaryColor ?? 0;
  let secondaryColor = pick('secondaryColor', current?.secondaryColor);
  let tertiaryColor = pick('tertiaryColor', current?.tertiaryColor);
  if (!guildHasEnhancedColors) {
    secondaryColor = null;
    tertiaryColor = null;
  }
  return { primaryColor, secondaryColor, tertiaryColor };
}

/** When Discord gave out this number, in ms since 1970. @param {string} id */
export const bornAt = (id) => Number(BigInt(id) >> 22n) + 1_420_070_400_000;
