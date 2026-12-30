/**
 * Who made what, by Discord's own record (the audit log): only what our bot has made for this very apply is ours, and
 * nothing is taken for ours because it is called the same. Whoever asks Discord hands in `read`.
 */
import { bornAt } from './discord-values.mjs';

const MAKES = { 10: 'channel', 30: 'role' };
/** The clock of Discord and ours may differ by so much: so near to the beginning or the end of an apply that says no number nobody can tell whose it is. */
const APART = 10_000, A_PAGE = 100, MOST_PAGES = 5;

/**
 * @param {{ read: (asked: { action_type: string, limit: string, before?: string }) => Promise<{ audit_log_entries: any[] }>, bot: string, reasons: { apply: string, undo: string }, byNumber: boolean, from: number, until: number, since?: number }} of
 *   `reasons`: what stands behind what the apply makes, and behind what undoing it makes again, which always says its number; `byNumber`: so does the first; else what our bot has made for
 *   an apply between the two times counts, of which `until` is the last at which it surely lived; `since`: so far back it is read
 * @returns {Promise<import('./apply-journal.mjs').Proofs>} null: there is too much of it. Rejects with what `read` rejects with
 */
export async function proofsIn({ read, bot, reasons, byNumber, from, until, since: back = from }) {
  const ours = [], others = [], since = back - APART;
  /** 'apply' or 'undo', whose it is of the two; null: of somebody else or for something else; undefined: it cannot be told. */
  const whose = (e) => {
    if (e.user_id !== bot) return null; if (e.reason === reasons.undo) return 'undo'; if (e.reason !== reasons.apply) return null; if (byNumber) return 'apply';
    const at = bornAt(e.id); return at >= from && at <= until ? 'apply' : at >= from - APART && at <= until + APART ? undefined : null;
  };
  const all = await Promise.all(Object.keys(MAKES).map(async (type) => {
    for (let page = 0, before = ''; page < MOST_PAGES; page += 1) {
      const { audit_log_entries: list } = await read({ action_type: type, limit: String(A_PAGE), ...(before && { before }) });
      for (const e of list) { const by = whose(e); if (by === null) others.push(e.target_id); if (!by) continue; const of = (key) => e.changes?.find((c) => c.key === key)?.new_value; ours.push({ what: MAKES[type], id: e.target_id, ...(by === 'undo' && { undo: true }), name: String(of('name') ?? ''), ...(type === '10' && { type: Number(of('type') ?? 0) }) }); }
      if (list.length < A_PAGE || bornAt(list.at(-1).id) < since) return true;
      before = list.at(-1).id;
    }
    return false;
  }));
  return all.every(Boolean) ? { ours, others } : null;
}
