/**
 * What a channel was before it went into DIStudio's own category: the row that is kept of it, that row read back in the
 * words of the editor, and which category is the archive.
 */
import { isArchiveName } from './archive-name.mjs';
import { convertPermissions } from './discord-values.mjs';

/** The row for a channel; it and its category come in Discord's own words (permission_overwrites with numbers). @param {any} channel @param {any} [parent] */
export const archivedRow = (channel, parent = null) => ({
  channel_id: channel.id, original_name: channel.name, original_parent_id: channel.parent_id ?? null, original_parent_name: parent?.name ?? null,
  original_parent_overwrites: parent ? JSON.stringify(parent.permission_overwrites || []) : null, original_overwrites: JSON.stringify(channel.permission_overwrites || []),
});

/** Such rows in the words of the editor. @param {any[]} kept */
export const archivedWords = (kept) => kept.flatMap((r) => {
  const read = (text) => { try { const list = JSON.parse(text ?? 'null'); return Array.isArray(list) ? list : null; } catch { return null; } };
  const words = (list) => list && list.map((o) => ({ id: String(o.id), type: Number(o.type) === 1 ? 'member' : 'role', allow: convertPermissions(String(o.allow ?? 0)), deny: convertPermissions(String(o.deny ?? 0)) }));
  const rows = read(r.original_overwrites);
  // Archived before the permissions were written down: they are not known, and nothing is made up.
  if (!rows) return [];
  return [{
    channelId: r.channel_id, parentId: r.original_parent_id, parentName: r.original_parent_name ?? null,
    permissionOverwrites: words(rows), parentOverwrites: words(read(r.original_parent_overwrites)),
  }];
});

/** The category of the archive: the one written down, or the one with the name. @param {string | undefined} written @param {{ id: string, type: number, name: string }[]} channels */
export function archiveCategory(written, channels) {
  if (written && channels.find((c) => c.id === written)?.type === 4) return written;
  return channels.find((c) => c.type === 4 && isArchiveName(c.name))?.id ?? null;
}
