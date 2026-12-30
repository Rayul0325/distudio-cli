import { isArchiveName } from './archive-name.mjs';

/**
 * What of a server may go into a template that others get: the channels and roles somebody designed. Not what only this
 * server has: DIStudio's own category with the removed channels, the bot's record, the roles of bots, permissions of
 * single people, and the settings of the server. The editor calls it before it hands a template over, the server again
 * before it stores one, and the editor once more when an older template is used. `managementCategoryId` finds the area
 * when somebody has renamed it.
 */
const LOG = 'distudio-log';
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const isCategory = (c) => c.type === 'category' || c.type === 4;

export function shareableTemplate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return data;
  const { serverSettings: _settings, managementCategoryId = null, ...out } = data;
  if (Array.isArray(data.roles)) out.roles = list(data.roles).filter((r) => !r.managed && !r.tags?.botId);
  const kept = new Set(list(out.roles).map((r) => r.id));
  const gone = new Set(list(data.roles).map((r) => r.id).filter((id) => !kept.has(id)));
  if (Array.isArray(data.channels)) {
    const all = list(data.channels);
    const area = new Set(all.filter((c) => isCategory(c) && (c.id === managementCategoryId || isArchiveName(c.name))).flatMap((c) => [c.id, c.name]));
    const inArea = (c) => area.has(c.id) || [c.parentId, c.parent_id, c.parentName].some((p) => p && area.has(p));
    out.channels = all.filter((c) => !inArea(c) && !c.archived && c.name !== LOG).map((c) => ({
      ...c,
      ...(Array.isArray(c.permissionOverwrites) && {
        permissionOverwrites: list(c.permissionOverwrites).filter((o) => o.type !== 'member' && o.type !== 1 && !gone.has(o.id)),
      }),
    }));
    if (Array.isArray(data.botFeatures)) {
      const names = new Set(out.channels.map((c) => c.name));
      out.botFeatures = list(data.botFeatures).filter((b) => names.has(b.channelName));
    }
  }
  return out;
}
