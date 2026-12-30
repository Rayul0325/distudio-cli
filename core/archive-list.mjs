/** The channels in DIStudio's archive, with what is remembered of them: GET /api/guilds/:guildId/archived-channels and the feature archive.list. */
import { archiveCategory } from './archive-memory.mjs';

/**
 * @param {any[]} channels  of the server, as Discord's address sends them @param {string | undefined} written  the category that is written down
 * @param {(id: string) => { original_name?: string | null, original_parent_id?: string | null, archived_at?: string | null } | null | undefined} rowOf  what is remembered of a channel
 */
export function archivedIn(channels, written, rowOf) {
  const category = archiveCategory(written, channels);
  return {
    category,
    channels: category === null ? [] : channels.filter((c) => c.parent_id === category && c.type !== 4).map((ch) => {
      const archived = rowOf(ch.id);
      return { id: ch.id, name: ch.name, originalName: archived?.original_name || ch.name.replace('archived-', ''), originalParentId: archived?.original_parent_id, archivedAt: archived?.archived_at, type: ch.type };
    }),
  };
}
