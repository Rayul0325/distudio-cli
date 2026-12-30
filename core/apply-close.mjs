/**
 * How an apply or an undo stands once it is over, was cut off, or is looked at once more: worked out from its record, the
 * server of now and what Discord has written down. Whoever keeps the records writes it down (server-utils/ai/apply.mjs,
 * program/alone/applies.mjs).
 *
 * @typedef {import('./apply-state.mjs').State} State @typedef {import('./apply-journal.mjs').Journal} Journal @typedef {import('./apply-journal.mjs').Proofs} Proofs
 */
import { catchUp, countChanged, newJournal } from './apply-journal.mjs';
import { missingIn, withMaybe } from './apply-said.mjs';
import { designOf } from './apply-state.mjs';
import { onServer, plainDesign } from './design-views.mjs';
import { withIds } from './editor-model.mjs';
import { isUndone } from './undo.mjs';

/** Clocks may differ by so much. */
const APART = 60_000;
export const madeIn = (/** @type {Journal} */ journal) => [...Object.keys(journal.made.channels), ...Object.keys(journal.made.roles)], goneIn = (/** @type {Journal} */ journal) => journal.gone.channels.length + journal.gone.roles.length;
/** What is in the notes, without what an undo has found out: the same while nothing was put back. @param {Journal} journal */
export const printOf = ({ theirs: _, doubt: _d, maybe: _m, open: _o, refused: _r, ...journal }) => JSON.stringify(journal);

/** An apply that was cut off: its notes are completed. @param {any} r  its record, with the state before @param {State} live @param {Proofs} proofs */
export function closedApply({ before, after, startedAt }, live, proofs) {
  const journal = catchUp({ before: before.state, journal: after?.journal ?? newJournal(), asked: before.asked, now: live, proofs, cut: true, since: startedAt - APART });
  return { journal, changed: countChanged(before.state, journal), failed: withMaybe(missingIn(before.state, before.asked, journal), journal) };
}
/** So far back Discord's record of it is read: is there only something of the undo to look for, no further than that. @param {any} r */
export const proofsSince = ({ startedAt, after }) => (after?.undo && !(after.journal.maybe ?? []).some((m) => !m.sent.includes('-again-')) ? after.undo.since ?? after.undo.at : startedAt);
/** The notes of an undo that was cut off. @param {any} r @param {State} live @param {Proofs} proofs */
export const caughtUndo = (r, live, proofs) => catchUp({ before: r.before.state, journal: r.after.journal, asked: r.after.undo.asked, now: live, proofs, cut: true, since: (r.after.undo.at ?? r.startedAt) - APART });

/** An undo begins: what is kept of it from its first request on. @param {any} r  the record it takes back @param {any} work  undoWork in core/undo.mjs @param {{ at: number, ref: string, features: string[], print?: (journal: any) => string }} how  `print`: how the notes are told apart later. `since`: when it was begun for the first time */
export function begunUndo(r, work, { at, ref, features, print = printOf }) {
  const { open: _o, refused: _r, ...had } = r.after.journal, journal = { ...had, theirs: work.theirs };
  return { ...r.after, journal, undo: { asked: work.asked, at, since: r.after.undo?.since ?? at, ref, features, open: true, was: r.after.undo && r.status === 'undone_partly' ? 'undone_partly' : r.status, from: print(journal) } };
}
/**
 * How an undo stands. @param {any} r @param {Journal} journal @param {any} rest  what is still to be undone (undoOf in core/undo.mjs) @param {any[]} failed @param {(journal: any) => string} [print]
 * @returns {{ status: string, nothing: boolean, failed: any[] }}  `nothing`: surely nothing was put back
 */
export function undoStands(r, journal, rest, failed, print = printOf) {
  const { undo } = r.after, done = print(journal) !== undo.from;
  return { nothing: !done && !rest.held && !journal.doubt, status: isUndone(rest, failed.some((f) => f.what.endsWith('Order'))) ? 'undone' : done || rest.held ? 'undone_partly' : undo.was, failed: [...failed, ...rest.untouched.filter((x) => ['maybe', 'again'].includes(x.code))] };
}
/** What was in doubt at the end, looked up once more. @param {any} r @param {State} live @param {Proofs} proofs @returns {{ status?: string, after: any, result: any }}  `status` only when it is another one now */
export function settledDoubt(r, live, proofs) {
  const journal = catchUp({ before: r.before.state, journal: r.after.journal, now: live, proofs }), changed = countChanged(r.before.state, journal), more = madeIn(journal).length > madeIn(r.after.journal).length;
  return { status: !more ? undefined : r.status === 'undone' ? 'undone_partly' : r.status === 'failed' ? 'partly' : undefined, after: { ...r.after, journal, failed: withMaybe((r.after.failed ?? []).filter((f) => f.code !== 'maybe'), journal) }, result: { ...r.result, ...(r.after.undo ? {} : { changed, done: changed }) } };
}

// ── the draft of an apply that is undone: it has everything still to do, or nobody could apply it a second time ──
/** The draft on the server right before the undo. @param {any} had  the draft as it is kept @param {{ draft: string, version: number } | null | undefined} draft  what stands of it in the record @param {State} live */
export const intentOf = (had, draft, live) => (had && draft && had.version === draft.version ? { draft, intent: onServer(had, plainDesign(designOf(live))).design } : null);
/** The draft after it: what was made and is gone by now is new in it again. @param {any} intent @param {{ before: any, after: any }} r @param {State} live @returns {{ design: any, server: any }} */
export function givenBack(intent, { before, after }, live) {
  const names = new Map(Object.entries(before.names ?? {}).map(([own, sent]) => [sent, own])), here = new Set([...live.channels, ...live.roles].map((x) => x.id)), { made } = after.journal;
  const own = Object.fromEntries([...Object.entries(made.channels), ...Object.entries(made.roles)].filter(([id, sent]) => !here.has(id) && names.has(sent)).map(([id, sent]) => [id, names.get(sent)]));
  return { design: plainDesign(withIds(intent, own)), server: plainDesign(designOf(live)) };
}
