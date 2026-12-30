/**
 * Takes notes of an apply while it runs (core/apply-journal.mjs) and hands them to whoever keeps them. For the site
 * (server-utils/shared/apply-notes.mjs) and for a bot of one's own (program/alone/applies.mjs).
 */
import { askedBy, beforeSending, catchUp, countChanged, newJournal, noteAnswer } from './apply-journal.mjs';
import { needed, stateOf } from './apply-state.mjs';

const plain = (v) => JSON.parse(JSON.stringify(v));
/** Keeping may take this part of the time an apply needs, not more; and between two times at least so long. */
const PART = 50, SOONEST_MS = 400;

/**
 * @param {{ order: any, before?: any, journal?: any, asked?: any, since: number, write?: (after: { journal: any }) => void, now: () => number }} from
 *   `before`: { state, asked }; without it, it is taken when the first request is about to go out. `write` keeps what there is so far; `since`: when it begins; `now`: a clock that only goes forward
 */
export function notesOf({ order, before = null, journal = newJournal(), asked = null, since, write, now }) {
  let was = [], open = false, last = { at: -Infinity, took: 0 };
  const it = {
    before, journal, asked: asked ?? before?.asked,
    /** Only what taking this order back can need. @param {import('./apply.d.mts').Picture} picture */
    take(picture) { const state = plain(stateOf(picture)); it.asked = plain(askedBy(order, state)); it.before = { state: plain(needed(state, it.asked)), asked: it.asked }; return it.before; },
    /** Requests are about to go out. */
    asking(progress, requests, picture) { open = true; was = requests.map((r) => plain(beforeSending(progress, r, picture))); },
    answered(requests, answers, picture) {
      open = false; requests.forEach((r, i) => noteAnswer(it.journal, it.before.state, was[i], r, answers[i], picture));
      const at = now(); if (!write || at - last.at < Math.max(SOONEST_MS, last.took * PART)) return;
      write({ journal: it.journal }); last = { at: now(), took: now() - at };
    },
    /** Something is to be looked up: a request went wrong, or was never answered. */
    get doubt() { return !!it.journal.doubt || open; },
    /** Looks at the server once more when something is in doubt. @param {any} picture @param {any} [proofs]  of core/apply-proofs.mjs @param {string[]} [hidden]  channels that are not in the picture and there all the same @returns the notes, and how much was changed */
    end(picture, proofs = null, hidden = []) {
      if (it.doubt) {
        // What is still under way may have come about.
        const waits = open ? was.flatMap((w) => (w.sent ? [w.sent] : [])) : [];
        const state = plain(stateOf(picture)), now2 = hidden.length ? { ...state, hidden: [...new Set([...state.hidden, ...hidden])] } : state;
        it.journal = plain(catchUp({ before: it.before.state, journal: { ...it.journal, open: [...it.journal.open ?? [], ...waits] }, asked: it.asked, now: now2, proofs, since: since - 60_000 }));
      }
      return { journal: it.journal, changed: countChanged(it.before.state, it.journal) };
    },
    /** An answer that comes when everything is over: written into the notes as they are by now. @param {any} journal @returns {any} */
    late(journal, requests, answers, picture) {
      const next = plain(journal); requests.forEach((r, i) => { if (!answers[i].error) noteAnswer(next, it.before.state, was[i], r, answers[i], picture); });
      return plain(catchUp({ before: it.before.state, journal: next, now: plain(stateOf(picture)) }));
    },
  };
  return it;
}

/** What was asked for is needed only until the end is written down. */
export const withoutAsked = ({ asked: _, ...before }) => before;
