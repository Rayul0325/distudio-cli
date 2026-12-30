/**
 * What the editor and the server must judge alike about a design: when two values are the same, and where a moved thing
 * goes among things that somebody else may have moved. The editor uses it for "what changed" (utils/editor-model.ts),
 * the server to see whether something is still as the editor had read it (server-utils/routes/guilds-sync.mjs).
 */

/** Discord leaves out what is empty; "no topic", "" and 0 seconds are the same thing. */
const plain = (v) => (v === undefined || v === null || v === '' || v === false || v === 0 ? null : v);
export const loose = (a, b) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));
const names = (v) => [...(v ?? [])].sort();

/** Rows that say nothing are left out, and the order of rows and names does not matter. */
export const plainOverwrites = (list) => (list ?? [])
  .filter((o) => o.allow?.length || o.deny?.length)
  .map((o) => ({ id: o.id, type: o.type, allow: names(o.allow), deny: names(o.deny) }))
  .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
export const sameOverwrites = (a, b) => JSON.stringify(plainOverwrites(a)) === JSON.stringify(plainOverwrites(b));

export const CHANNEL_FIELDS = {
  name: loose, type: loose, topic: loose, nsfw: loose, rateLimitPerUser: loose, userLimit: loose,
  bitrate: (a, b) => (a ?? 64000) === (b ?? 64000),
  rtcRegion: loose, videoQualityMode: (a, b) => (a ?? 'auto') === (b ?? 'auto'),
  defaultAutoArchiveDuration: loose, defaultThreadRateLimitPerUser: loose, defaultSortOrder: loose, defaultForumLayout: loose,
  defaultReactionEmoji: (a, b) => loose(a?.emoji_id ?? a?.emoji_name, b?.emoji_id ?? b?.emoji_name), availableTags: loose,
  permissionOverwrites: sameOverwrites,
};
/** Discord has no black: 0 means "no colour", which is shown and read as this grey. */
const colour = (v) => { const c = String(v ?? '').toLowerCase(); return c === '' || c === '#000000' ? '#99aab5' : c; };
export const ROLE_FIELDS = {
  name: loose,
  color: (a, b) => colour(a) === colour(b),
  secondaryColor: loose, tertiaryColor: loose, hoist: loose, mentionable: loose, unicodeEmoji: loose,
  permissions: (a, b) => JSON.stringify(names(a)) === JSON.stringify(names(b)),
};

/** A name as Discord keeps it for text channels; for comparing it is taken for all kinds. */
export const storedName = (name) => String(name ?? '').trim().toLowerCase().replace(/\s+/g, '-');
/** Text and announcement channels are one kind that can be switched in Discord. */
export const sameKind = (a, b) => a === b || (['text', 'announcement'].includes(a) && ['text', 'announcement'].includes(b));
/**
 * What an apply would delete and make again under the same name: a channel would lose its messages, a role its people.
 * Each is `{ id, name, type }`, a role without a type. A category holds nothing of its own.
 */
export function madeAgain(gone, fresh) {
  const isCategory = (x) => x.type === 'category' || x.type === 4;
  // Of another kind it is another channel all the same: the messages of the old one are gone.
  const key = (x) => (x.type === undefined ? `role ${x.name}` : isCategory(x) ? '' : `channel ${storedName(x.name)}`);
  const left = fresh.map(key);
  return gone.filter((x) => { const i = isCategory(x) ? -1 : left.indexOf(key(x)); if (i >= 0) left.splice(i, 1); return i >= 0; });
}

/**
 * `theirs` with only the moved ones put where they stand in `mine`: behind the same neighbour. Everything else keeps the
 * place it has now, also when somebody else has just put it there.
 */
export function insertMoved(theirs, mine, moved) {
  const seq = theirs.filter((id) => !moved.has(id));
  for (const id of mine) {
    if (seq.includes(id)) continue;
    const at = mine.indexOf(id);
    // What I put last stays last, also when others have been moved about before it.
    const before = mine.slice(at + 1).some((x) => seq.includes(x)) ? mine.slice(0, at).reverse().find((x) => seq.includes(x)) : seq.at(-1);
    seq.splice(before === undefined ? 0 : seq.indexOf(before) + 1, 0, id);
  }
  return seq;
}

/**
 * The same for roles, lowest first. Whoever stands higher has power over those below, so nothing comes to stand above a
 * role without being told. A role that was moved goes right below the one it stands below in `mine`. A new one (`fresh`)
 * goes right above the one it was put above, and to the very bottom when it stands above none.
 */
export function insertRoles(theirs, mine, moved, fresh) {
  const seq = theirs.filter((id) => !moved.has(id) && !fresh.has(id));
  const beneath = (at) => { const id = mine.slice(0, at).reverse().find((x) => seq.includes(x)); return id === undefined ? 0 : seq.indexOf(id) + 1; };
  for (let at = mine.length - 1; at >= 0; at--) {
    const id = mine[at];
    if (seq.includes(id) || fresh.has(id)) continue;
    const above = mine.slice(at + 1).find((x) => seq.includes(x));
    seq.splice(above === undefined ? beneath(at) : seq.indexOf(above), 0, id);
  }
  mine.forEach((id, at) => { if (!seq.includes(id)) seq.splice(beneath(at), 0, id); });
  return seq;
}
