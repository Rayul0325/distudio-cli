/**
 * A draft that was applied stands in Discord now: its new things get their real ids there, or whoever plans it again makes
 * them twice. For the applies of an AI and for those of the web that say which draft they are of.
 */
import { designOf } from './apply-state.mjs';
import { onServer, plainDesign } from './design-views.mjs';
import { withIds } from './editor-model.mjs';

/**
 * Writes the real ids into a draft and makes it from the server of now; what was not applied is still to be done in it.
 * Only the draft of this person, for this server, and only while it is at the version that was applied.
 * @param {{ get: (id: string, userId: string) => any, save: (draft: any) => any }} drafts  of the store
 * @param {{ guildId: string, userId: string | null, draft: { id: string, version: number } | null | undefined, names?: Record<string, string>, made: Record<string, Record<string, string>>, live: any }} applied
 *   `names`: what the draft calls its new things → what they were sent as; `made`: of the journal, real id → what it was sent as; `live`: stateOf the server now
 * @returns {{ draft: string, version: number } | null}  its new version, or null: nothing was changed in it
 */
export function carryDraftOn(drafts, { guildId, userId, draft, names = {}, made, live }) {
  if (!draft || !userId) return null;
  const had = drafts.get(draft.id, userId); if (had?.version !== draft.version || had.guildId !== guildId) return null;
  const real = new Map([...Object.entries(made.channels), ...Object.entries(made.roles)].map(([id, sent]) => [sent, id])), ids = Object.fromEntries(Object.entries(names).filter(([, sent]) => real.has(sent)).map(([own, sent]) => [own, real.get(sent)]));
  const server = plainDesign(designOf(live)), { design } = onServer({ design: withIds(had.design, ids), server: had.server }, server);
  const saved = drafts.save({ id: draft.id, userId, version: draft.version, design: plainDesign(design), server });
  return saved.ok ? { draft: draft.id, version: saved.version } : null;
}

/** What the web may say of the draft that it applies: { id, version, names }. Anything else is as if nothing had been said; the apply does not depend on it. @param {any} said */
export function draftSaid(said) {
  const { id, version, names = {} } = said && typeof said === 'object' ? said : {}; if (typeof id !== 'string' || !id || id.length > 64 || !Number.isSafeInteger(version) || !names || typeof names !== 'object' || Array.isArray(names)) return null;
  const all = Object.entries(names); if (all.length > 750 || all.some(([own, sent]) => !/^new-[\w-]{1,80}$/.test(own) || typeof sent !== 'string' || !sent || sent.length > 100)) return null;
  return { draft: { id, version }, names: Object.fromEntries(all) };
}
